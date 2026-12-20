import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { emptyProgress, listLearners, loadProgress, loadSettings, myFlags, saveProgress, selectLearner, currentUid, toggleFlag, lastLearner, type Settings } from './store';
import { canAccessUnit, tierOf } from './entitlements';
import { storageService, UNCLAIMED_UID } from '../services/storage';
import { parsePacks } from '../config/app';

/** A fresh in-memory localStorage (Object.keys must list the keys, like the browser's). */
function fakeStorage(seed: Record<string, string> = {}) {
  const mem = new Map(Object.entries(seed));
  const ls = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  const proxy = new Proxy(ls, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  (globalThis as unknown as { localStorage: unknown }).localStorage = proxy;
  return mem;
}
afterEach(() => {
  delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
  storageService.resetMemory();
});
const DEF: Settings = { packId: 'pk', mode: 'associative', script: 'Latin', rate: 0.9, english: true };
const card = { due: '2026-12-20T10:00:00.000Z', stability: 3, difficulty: 5, elapsed_days: 0, scheduled_days: 1, reps: 2, lapses: 0, learning_steps: 0, state: 2 };

describe('v0.19 storage: one root per learner', () => {
  it('migrates the old scattered keys without losing anything, and only once', () => {
    const mem = fakeStorage({
      'lang:learners': JSON.stringify(['Johan', 'Justine']),
      'lang:learner': 'Justine',
      'lang:u:johan:progress:en-pa-0.1.0': JSON.stringify({ ...emptyProgress(), xp: 120, cards: { pa_x: card } }),
      'lang:u:johan:settings': JSON.stringify({ ...DEF, packId: 'en-pa-0.1.0', rate: 0.7 }),
      'lang:u:johan:flags': JSON.stringify([{ id: 'lex:a', pack: 'en-pa-0.1.0', text: 'a', note: 'odd', by: 'Johan', at: 'x' }]),
      'lang:u:justine:progress:en-sv-0.1.0': JSON.stringify({ ...emptyProgress(), xp: 33 }),
      'lang:progress:en-sv-0.1.0': JSON.stringify({ ...emptyProgress(), xp: 5 }), // pre-names copy (already inherited)
      'lang:recorderConflicts': '1',
    });
    expect(listLearners()).toEqual(['Johan', 'Justine']);
    expect(lastLearner()).toBe('Justine');
    expect(loadProgress('en-sv-0.1.0').xp).toBe(33);
    expect(storageService.pref('recorderConflicts')).toBe(true);
    selectLearner('johan');
    const p = loadProgress('en-pa-0.1.0');
    expect(p.xp).toBe(120);
    expect(p.cards.pa_x.due).toBeInstanceOf(Date);
    expect(p.cards.pa_x.reps).toBe(2);
    expect(loadSettings(DEF).rate).toBe(0.7);
    expect(myFlags()).toHaveLength(1);
    // old keys gone, new shape in place
    const keys = [...mem.keys()].sort();
    expect(keys.filter((k) => !k.startsWith('lang:user:') && k !== 'lang:device')).toEqual([]);
    expect(keys.filter((k) => k.startsWith('lang:user:'))).toHaveLength(2);
    const root = JSON.parse(mem.get(`lang:user:${currentUid()}`)!);
    expect(Object.keys(root).sort()).toEqual(['flags', 'fsrs', 'profile', 'progress', 'schemaVersion', 'settings', 'uid']);
    expect(root.schemaVersion).toBe(1);
    expect(root.progress['en-pa-0.1.0'].cards).toBeUndefined(); // memory cards live under fsrs
    expect(root.fsrs['en-pa-0.1.0'].pa_x.reps).toBe(2);
    // running again (a new visit) changes nothing
    const before = JSON.stringify([...mem.entries()].sort());
    storageService.resetMemory();
    expect(listLearners()).toEqual(['Johan', 'Justine']);
    expect(JSON.stringify([...mem.entries()].sort())).toBe(before);
  });

  it('keeps pre-name progress for the first learner, as before', () => {
    fakeStorage({ 'lang:progress:pk': JSON.stringify({ ...emptyProgress(), xp: 42 }) });
    expect(listLearners()).toEqual([]);
    expect(storageService.getState(UNCLAIMED_UID)).not.toBeNull();
    selectLearner('Ann');
    expect(loadProgress('pk').xp).toBe(42);
    expect(storageService.getState(UNCLAIMED_UID)).toBeNull();
  });

  it('stores no names in keys: only opaque ids', () => {
    const mem = fakeStorage();
    selectLearner('Harpreet Kaur');
    saveProgress('pk', { ...emptyProgress(), xp: 1 });
    expect([...mem.keys()].join(' ')).not.toMatch(/harpreet/i);
    expect(currentUid()).toMatch(/^local_[a-z0-9]+$/);
  });
});

describe('v0.19 entitlements', () => {
  for (const pack of PACKS) {
    it(`${pack.target_language}: the first two spoken units, the script course and the songs are free`, () => {
      const free = pack.units.filter((u) => !u.planned && tierOf(pack, u) === 'free');
      const spokenFree = free.filter((u) => !u.song && pack.courses.find((c) => c.unit_ids.includes(u.id))?.level !== 'A0');
      expect(spokenFree).toHaveLength(2);
      for (const u of pack.units.filter((x) => x.song)) expect(tierOf(pack, u)).toBe('free');
      expect(pack.units.some((u) => tierOf(pack, u) === 'pro')).toBe(true);
    });
  }
  it('guest and free see only free units; pro sees all', () => {
    const pack = PACKS.find((p) => p.target_language === 'pa')!;
    const pro = pack.units.find((u) => tierOf(pack, u) === 'pro')!;
    const free = pack.units.find((u) => tierOf(pack, u) === 'free')!;
    expect(canAccessUnit(pack, pro, { status: 'signed_in_pro' })).toBe(true);
    expect(canAccessUnit(pack, pro, { status: 'signed_in_free' })).toBe(false);
    expect(canAccessUnit(pack, pro, { status: 'guest' })).toBe(false);
    expect(canAccessUnit(pack, free, { status: 'guest' })).toBe(true);
    expect(canAccessUnit(pack, { ...pro, tier: 'free' }, { status: 'guest' })).toBe(true);
  });
  it('a build can include one language only', () => {
    expect(parsePacks('pa')).toEqual(['pa']);
    expect(parsePacks('')).toEqual(['pa', 'sv']);
    expect(parsePacks('xx')).toEqual(['pa', 'sv']);
  });
});

describe('v0.19 privacy: export and delete (GDPR Art. 17, 20)', () => {
  it('the export holds the whole root and nothing about other learners', async () => {
    fakeStorage();
    selectLearner('Other');
    saveProgress('pk', { ...emptyProgress(), xp: 9 });
    selectLearner('Me');
    saveProgress('pk', { ...emptyProgress(), xp: 77, cards: { w: card as never } });
    toggleFlag({ id: 'lex:w', pack: 'pk', text: 'w', note: '' }, true);
    const data = await storageService.buildExport(currentUid()!, { name: 'App', version: 't' });
    expect(data.schemaVersion).toBe(1);
    expect(data.user.profile.name).toBe('Me');
    expect(data.user.progress.pk.xp).toBe(77);
    expect(data.user.fsrs.pk.w).toBeTruthy();
    expect(data.user.flags).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('Other');
  });

  it('deleting one learner removes exactly their data', async () => {
    const mem = fakeStorage();
    selectLearner('Stay');
    saveProgress('pk', { ...emptyProgress(), xp: 5 });
    const stay = currentUid()!;
    selectLearner('Go');
    saveProgress('pk', { ...emptyProgress(), xp: 6 });
    const go = currentUid()!;
    const r = await storageService.deleteAllUserData(go);
    expect(r.deviceWiped).toBe(false);
    expect(mem.has(`lang:user:${go}`)).toBe(false);
    expect(mem.has(`lang:user:${stay}`)).toBe(true);
    expect(listLearners()).toEqual(['Stay']);
    expect(currentUid()).toBeNull();
  });

  it('deleting the last learner wipes every app key, speech cache and database on the device', async () => {
    const mem = fakeStorage({ 'other-site-key': 'kept' });
    const deleted: string[] = [];
    (globalThis as unknown as { caches: unknown }).caches = {
      keys: async () => ['audio-v2', 'tts-proxy', 'fonts', 'workbox-precache-v2-x'],
      delete: async (n: string) => (deleted.push(n), true),
    };
    selectLearner('Only');
    saveProgress('pk', { ...emptyProgress(), xp: 1 });
    storageService.setPref('recorderConflicts', true);
    const r = await storageService.deleteAllUserData(currentUid()!);
    expect(r.deviceWiped).toBe(true);
    expect([...mem.keys()]).toEqual(['other-site-key']);
    expect(deleted.sort()).toEqual(['audio-v2', 'fonts', 'tts-proxy']);
    expect(listLearners()).toEqual([]);
    delete (globalThis as unknown as { caches?: unknown }).caches;
  });
});

describe('v0.19 privacy rules in code', () => {
  const root = join(import.meta.dirname, '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
    });
  const src = files(root).map((p) => ({ p: p.slice(root.length + 1), text: readFileSync(p, 'utf8') }));

  it('no console.* outside services/log.ts (no names or emails in logs)', () => {
    expect(src.filter((f) => f.p !== 'services/log.ts' && /\bconsole\.(log|info|warn|error|debug)\(/.test(f.text)).map((f) => f.p)).toEqual([]);
  });
  it('only services/storage.ts touches localStorage, sessionStorage or IndexedDB', () => {
    expect(src.filter((f) => f.p !== 'services/storage.ts' && /\b(localStorage|sessionStorage|indexedDB)\b/.test(f.text)).map((f) => f.p)).toEqual([]);
  });
  it('voice recordings are never stored or uploaded', () => {
    const recFiles = src.filter((f) => /recording|recordClip|MediaRecorder/.test(f.text));
    for (const f of recFiles) {
      expect(f.text, f.p).not.toMatch(/(storageService|setItem|caches\.put|fetch\()[^\n]*(recording|blob|mine)/i);
    }
    // the only network calls with a body are the TTS proxy (course text) and the API stubs
    const posts = src.filter((f) => /method:\s*'POST'/.test(f.text)).map((f) => f.p);
    expect(posts).toEqual(['audio/tts.ts']);
  });
});
