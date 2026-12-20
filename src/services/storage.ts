/**
 * storageService: the one place that persists learner data.
 *
 * Shape (schemaVersion 1), chosen to map 1:1 onto a cloud database later:
 *   lang:device          DeviceIndex  which learners exist on this device, who is active, device-only prefs
 *   lang:user:{uid}      UserRoot     everything about one learner  →  later Firestore users/{uid}
 *
 * The active driver is localStorage. All driver calls are async so a cloud driver (Firestore, Supabase…)
 * can replace it; the app reads from an in-memory snapshot, so screens stay synchronous.
 * Old builds (before v0.19) kept scattered keys (lang:learners, lang:u:{name}:progress:{pack}…):
 * migrateLegacy() moves them into this shape once, verifying before it removes anything.
 *
 * Privacy rules (docs/DATA_INVENTORY.md): only learning data is stored here. Voice recordings are never
 * stored, and nothing here is logged.
 */
import type { Card } from 'ts-fsrs';
import type { Progress, Settings, StoredFlag } from '../engine/store';
import { api } from './api';
import { download } from './download';

export const SCHEMA_VERSION = 1;
export const KEY_PREFIX = 'lang:';
const DEVICE_KEY = 'lang:device';
const userKey = (uid: string) => `lang:user:${uid}`;
/** progress made before anyone typed a name; the first learner adopts it */
export const UNCLAIMED_UID = 'local_unclaimed';

export type DevTier = 'guest' | 'free' | 'pro';
export interface DevicePrefs {
  /** this phone can't record and recognise speech at the same time */
  recorderConflicts?: boolean;
  /** developer mode (?dev=1): shows the tier switcher in Settings */
  devMode?: boolean;
  /** tier the mock auth pretends to be (developer mode); default pro */
  devTier?: DevTier;
}
export interface LearnerRef {
  uid: string;
  name: string;
}
export interface DeviceIndex {
  schemaVersion: number;
  learners: LearnerRef[];
  active: string | null; // uid
  prefs: DevicePrefs;
}
export type PackProgress = Omit<Progress, 'cards'>;
export interface UserRoot {
  schemaVersion: number;
  uid: string;
  profile: { name: string; createdAt: string };
  settings: Settings | null;
  progress: Record<string, PackProgress>; // by pack id
  fsrs: Record<string, Record<string, Card>>; // by pack id → lexeme id → memory card
  flags: StoredFlag[];
}

/* ── drivers ─────────────────────────────────────────────────────────────── */

export interface StorageDriver {
  readonly name: string;
  getDevice(): Promise<DeviceIndex | null>;
  saveDevice(d: DeviceIndex): Promise<void>;
  getState(uid: string): Promise<UserRoot | null>;
  saveState(root: UserRoot): Promise<void>;
  deleteState(uid: string): Promise<void>;
  /** remove every key this app owns on this device; returns the keys removed */
  wipe(): Promise<string[]>;
}

/** Raw key access for the localStorage driver (and the one-time migration). Never throws. */
const ls = {
  store(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  },
  get(key: string): string | null {
    try {
      return ls.store()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key: string, value: string): boolean {
    try {
      const s = ls.store();
      if (!s) return false;
      s.setItem(key, value);
      return true;
    } catch {
      return false; // private mode, quota: the app keeps working, it just doesn't persist
    }
  },
  remove(key: string) {
    try {
      ls.store()?.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  keys(): string[] {
    try {
      const s = ls.store();
      return s ? Object.keys(s) : [];
    } catch {
      return [];
    }
  },
};
const parse = <T>(raw: string | null): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export class LocalStorageDriver implements StorageDriver {
  readonly name = 'localStorage';
  // sync versions, used to hydrate the snapshot without making the whole app async
  peekDevice = () => parse<DeviceIndex>(ls.get(DEVICE_KEY));
  peekState = (uid: string) => parse<UserRoot>(ls.get(userKey(uid)));
  writeDevice = (d: DeviceIndex) => ls.set(DEVICE_KEY, JSON.stringify(d));
  writeState = (r: UserRoot) => ls.set(userKey(r.uid), JSON.stringify(r));

  async getDevice() {
    return this.peekDevice();
  }
  async saveDevice(d: DeviceIndex) {
    this.writeDevice(d);
  }
  async getState(uid: string) {
    return this.peekState(uid);
  }
  async saveState(root: UserRoot) {
    this.writeState(root);
  }
  async deleteState(uid: string) {
    ls.remove(userKey(uid));
  }
  async wipe() {
    const gone = ls.keys().filter((k) => k.startsWith(KEY_PREFIX));
    gone.forEach(ls.remove);
    return gone;
  }
}

/* ── the snapshot ────────────────────────────────────────────────────────── */

const driver = new LocalStorageDriver();
let cache: { for: Storage | null; device: DeviceIndex; roots: Map<string, UserRoot | null> } | null = null;

const emptyDevice = (): DeviceIndex => ({ schemaVersion: SCHEMA_VERSION, learners: [], active: null, prefs: {} });
export const emptyRoot = (uid: string, name: string): UserRoot => ({
  schemaVersion: SCHEMA_VERSION,
  uid,
  profile: { name, createdAt: new Date().toISOString() },
  settings: null,
  progress: {},
  fsrs: {},
  flags: [],
});

function snapshot() {
  const store = ls.store();
  // a different storage object (tests swap it) means a different device: start over
  if (!cache || cache.for !== store) {
    let device = driver.peekDevice();
    if (!device) device = migrateLegacy() ?? emptyDevice();
    cache = { for: store, device, roots: new Map() };
  }
  return cache;
}

export const newUid = () => `local_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ── one-time migration from the pre-v0.19 keys ──────────────────────────── */

const legacyId = (name: string) => encodeURIComponent(name.trim().toLowerCase());
const isLegacyKey = (k: string) =>
  k === 'lang:learners' ||
  k === 'lang:learner' ||
  k === 'lang:settings' ||
  k === 'lang:flags' ||
  k === 'lang:recorderConflicts' ||
  k.startsWith('lang:progress:') ||
  k.startsWith('lang:u:');

/** Move learner data from the old scattered keys into the device index + one root per learner. */
export function migrateLegacy(): DeviceIndex | null {
  const keys = ls.keys().filter(isLegacyKey);
  if (!keys.length) return null;
  const device = emptyDevice();
  if (ls.get('lang:recorderConflicts') === '1') device.prefs.recorderConflicts = true;

  const fill = (root: UserRoot, pre: string) => {
    for (const k of keys) {
      if (!k.startsWith(pre)) continue;
      const rest = k.slice(pre.length);
      if (rest.startsWith('progress:')) {
        const p = parse<Progress>(ls.get(k));
        if (!p) continue;
        const { cards, ...prog } = p;
        root.progress[rest.slice('progress:'.length)] = prog;
        root.fsrs[rest.slice('progress:'.length)] = cards ?? {};
      } else if (rest === 'settings') root.settings = parse<Settings>(ls.get(k));
      else if (rest === 'flags') root.flags = parse<StoredFlag[]>(ls.get(k)) ?? [];
    }
    return root;
  };

  const names = (parse<unknown[]>(ls.get('lang:learners')) ?? []).filter((x): x is string => typeof x === 'string');
  const roots: UserRoot[] = [];
  for (const name of names) {
    const uid = newUid();
    roots.push(fill(emptyRoot(uid, name), `lang:u:${legacyId(name)}:`));
    device.learners.push({ uid, name });
  }
  const activeName = ls.get('lang:learner');
  device.active = device.learners.find((l) => activeName && legacyId(l.name) === legacyId(activeName))?.uid ?? null;
  // progress from before names existed: only kept while nobody has a name yet (the first learner got a copy)
  if (!names.length) {
    const pre = fill(emptyRoot(UNCLAIMED_UID, ''), 'lang:');
    if (Object.keys(pre.progress).length || pre.settings || pre.flags.length) roots.push(pre);
  }

  // write, read back, and only then remove the old keys
  const ok = roots.every((r) => driver.writeState(r) && JSON.stringify(driver.peekState(r.uid)) === JSON.stringify(r)) && driver.writeDevice(device);
  if (ok) keys.forEach(ls.remove);
  return device;
}

/* ── the service ─────────────────────────────────────────────────────────── */

export const storageService = {
  driver: driver as StorageDriver,

  /** Load what's needed before the first render (instant for localStorage; a cloud driver awaits here). */
  async ready(): Promise<void> {
    snapshot();
  },

  device(): DeviceIndex {
    return snapshot().device;
  },
  saveDevice(d: DeviceIndex) {
    snapshot().device = d;
    void driver.saveDevice(d);
  },
  pref<K extends keyof DevicePrefs>(key: K): DevicePrefs[K] {
    return snapshot().device.prefs[key];
  },
  setPref<K extends keyof DevicePrefs>(key: K, value: DevicePrefs[K]) {
    const d = snapshot().device;
    storageService.saveDevice({ ...d, prefs: { ...d.prefs, [key]: value } });
  },

  /** A learner's whole state (null if none is stored). */
  getState(uid: string): UserRoot | null {
    const s = snapshot();
    if (!s.roots.has(uid)) s.roots.set(uid, driver.peekState(uid));
    return s.roots.get(uid) ?? null;
  },
  saveState(root: UserRoot) {
    snapshot().roots.set(root.uid, root);
    void driver.saveState(root);
  },
  async deleteState(uid: string) {
    snapshot().roots.set(uid, null);
    await driver.deleteState(uid);
  },

  /**
   * Later: after the first real sign-in, upload this device's learner (or merge it with what the account
   * already has) and switch the driver to the cloud one. Stub: nothing to merge yet.
   */
  async mergeLocalToCloud(_uid: string): Promise<{ merged: boolean }> {
    return { merged: false };
  },

  /** Forget the in-memory copy (after a wipe, or when the driver changes). */
  resetMemory() {
    cache = null;
  },

  /** Remove every key this app owns on this device. */
  async wipeDevice(): Promise<string[]> {
    const gone = await driver.wipe();
    cache = null;
    return gone;
  },

  /** GDPR Art. 20: everything stored about one learner, as plain JSON. */
  async buildExport(uid: string, app: { name: string; version: string }): Promise<UserExport> {
    const root = storageService.getState(uid) ?? emptyRoot(uid, storageService.device().learners.find((l) => l.uid === uid)?.name ?? '');
    return {
      format: 'user-data-export',
      exportedAt: new Date().toISOString(),
      app,
      schemaVersion: SCHEMA_VERSION,
      user: root,
      device: { prefs: storageService.device().prefs },
      server: await api.exportAccount(),
    };
  },
  /** Download that export as a .json file. */
  async exportUserData(uid: string, app: { name: string; version: string }): Promise<UserExport> {
    const data = await storageService.buildExport(uid, app);
    const slug = app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    download(`${slug}-my-data-${data.exportedAt.slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
    return data;
  },

  /**
   * GDPR Art. 17: delete one learner and everything about them. The server cascade (cloud data, auth user,
   * subscription) runs first through api.deleteAccount(); then the local copy goes. When nobody is left on
   * this device, every app key, speech cache and IndexedDB database is removed too.
   */
  async deleteAllUserData(uid: string): Promise<DeleteReport> {
    await api.deleteAccount();
    await storageService.deleteState(uid);
    const d = storageService.device();
    const learners = d.learners.filter((l) => l.uid !== uid);
    const report: DeleteReport = { learner: true, keys: [`lang:user:${uid}`], caches: [], databases: [], deviceWiped: false };
    if (learners.length) {
      storageService.saveDevice({ ...d, learners, active: d.active === uid ? null : d.active });
    } else {
      report.keys.push(...(await driver.wipe()));
      report.caches = await clearCaches();
      report.databases = await clearDatabases();
      report.deviceWiped = true;
    }
    cache = null;
    return report;
  },
};

export interface UserExport {
  format: 'user-data-export';
  exportedAt: string;
  app: { name: string; version: string };
  schemaVersion: number;
  user: UserRoot;
  device: { prefs: DevicePrefs };
  server: Record<string, unknown> | null;
}
export interface DeleteReport {
  learner: boolean;
  keys: string[];
  caches: string[];
  databases: string[];
  deviceWiped: boolean;
}

/** Speech and font caches (Cache Storage). The service worker's own app files (workbox-precache) stay: they hold no user data. */
async function clearCaches(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  try {
    const names = (await caches.keys()).filter((n) => !n.startsWith('workbox-precache'));
    await Promise.all(names.map((n) => caches.delete(n)));
    return names;
  } catch {
    return [];
  }
}
/** The app uses no IndexedDB today; anything found (an older build, a future cache) is deleted. */
async function clearDatabases(): Promise<string[]> {
  if (typeof indexedDB === 'undefined' || !('databases' in indexedDB)) return [];
  try {
    const names = (await indexedDB.databases()).map((d) => d.name).filter((n): n is string => !!n);
    await Promise.all(
      names.map(
        (n) =>
          new Promise<void>((res) => {
            const r = indexedDB.deleteDatabase(n);
            r.onsuccess = r.onerror = r.onblocked = () => res();
          }),
      ),
    );
    return names;
  } catch {
    return [];
  }
}
