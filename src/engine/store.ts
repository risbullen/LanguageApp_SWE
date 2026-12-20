import type { Card } from 'ts-fsrs';
import { emptyRoot, newUid, storageService, UNCLAIMED_UID, type UserRoot } from '../services/storage';

/** Per-pack learner progress, per learner name. Persisted via services/storage (one root per learner). */
export interface Progress {
  cards: Record<string, Card>;
  introduced: string[]; // lexeme ids that have been primed at least once
  rulesSeen: string[]; // unit ids whose micro-rule was revealed
  activeDays: string[]; // YYYY-MM-DD, for 30-day habit density (no streaks)
  recent: boolean[]; // last ~30 scored first attempts, to steer toward ~85% success
  sessions: Record<string, number>; // unit id → completed sessions
  dialogues: Record<string, number>; // dialogue id → times completed
  xp: number;
  coins: number; // earned by learning, spent on mini-courses
  owned: string[]; // bought mini-course ids
  daily: { day: string; xp: number }; // today's XP for the daily goal (no streak to lose)
  sprintBest: Record<string, number>; // unit id → best speaking-sprint score
  lapsedAt?: Record<string, string>; // lexeme id → when it was last missed (ISO); cleared once answered right
  rushBest?: number; // best word-rush score
}

export interface Settings {
  packId: string;
  mode: 'associative' | 'analytical';
  script: string; // ScriptId for current pack
  rate: number; // TTS speaking rate
  english?: boolean; // show the English meaning after answering (default on)
  hooks?: 'en' | 'sv'; // memory hooks ("sounds like…") in this language; off when unset
  autoMic?: boolean; // open the microphone by itself after the voice has spoken (default off)
  phonetic?: boolean; // easy English spelling under non-Latin scripts (default on)
  gurmukhi?: boolean; // phonetic-first packs: the original script shown small under the spelling (default on)
  scripts?: Record<string, string>; // script picked in Settings, per pack (else the pack's default_script)
  voicePicks?: Record<string, string[]>; // favourite voices per language, starred in Settings → Voices
  voicesOff?: Record<string, string[]>; // lesson speakers switched off, per language (full voice names)
}

/* ── Learners: "type your name" instead of a login. Everything is kept per learner, on this device,
   in one root object per learner (src/services/storage.ts). ── */
const idOf = (name: string) => name.trim().toLowerCase();
const device = () => storageService.device();
const findByName = (name: string) => device().learners.find((l) => idOf(l.name) === idOf(name));

export function listLearners(): string[] {
  return device().learners.map((l) => l.name);
}
export const lastLearner = () => {
  const d = device();
  return d.learners.find((l) => l.uid === d.active)?.name ?? null;
};
/** the active learner's uid (opaque id; never their name) */
export const currentUid = (): string | null => device().active;
export const currentLearner = () => lastLearner();

/** Switch to (or create) a learner. The very first one inherits progress made before names existed. */
export function selectLearner(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!clean) throw new Error('empty name');
  const d = device();
  let ref = findByName(clean);
  if (!ref) {
    ref = { uid: newUid(), name: clean };
    const unclaimed = !d.learners.length ? storageService.getState(UNCLAIMED_UID) : null;
    storageService.saveState(unclaimed ? { ...unclaimed, uid: ref.uid, profile: { name: clean, createdAt: new Date().toISOString() } } : emptyRoot(ref.uid, clean));
    if (unclaimed) void storageService.deleteState(UNCLAIMED_UID);
    storageService.saveDevice({ ...d, learners: [...d.learners, ref], active: ref.uid });
  } else storageService.saveDevice({ ...d, active: ref.uid });
  return ref.name;
}

/** Delete a learner and everything saved under them. */
export function eraseLearner(name: string) {
  const ref = findByName(name);
  if (!ref) return;
  void storageService.deleteState(ref.uid);
  const d = device();
  storageService.saveDevice({ ...d, learners: d.learners.filter((l) => l.uid !== ref.uid), active: d.active === ref.uid ? null : d.active });
}

/** The active learner's root (or the unclaimed one before anyone typed a name). */
function root(): UserRoot {
  const uid = device().active ?? UNCLAIMED_UID;
  return storageService.getState(uid) ?? emptyRoot(uid, lastLearner() ?? '');
}

export const emptyProgress = (): Progress => ({
  cards: {},
  introduced: [],
  rulesSeen: [],
  activeDays: [],
  recent: [],
  sessions: {},
  dialogues: {},
  xp: 0,
  coins: 150,
  owned: [],
  daily: { day: '', xp: 0 },
  sprintBest: {},
});

/** Light progress points (no coins, no streaks). 200 XP per level. */
export const XP = { firstTry: 10, retry: 5, dialogue: 15, session: 20 };
export const COINS = { session: 10, dialogue: 5 };
export const DAILY_GOAL = 50;

/** Today's XP so far (resets each day). */
export const todayXp = (p: Progress, now = new Date()) => (p.daily.day === dayKey(now) ? p.daily.xp : 0);

/** Buy a mini-course. Returns the new progress, or null if not enough coins / already owned. */
export function buyCourse(p: Progress, courseId: string, price: number): Progress | null {
  if (p.owned.includes(courseId) || p.coins < price) return null;
  return { ...p, coins: p.coins - price, owned: [...p.owned, courseId] };
}
export const levelOf = (xp: number) => ({ level: Math.floor(xp / 200) + 1, into: xp % 200, per: 200 });

function reviveCard(c: Card): Card {
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined };
}

export function loadProgress(packId: string): Progress {
  const r = root();
  const prog = r.progress[packId];
  if (!prog) return emptyProgress();
  const p: Progress = { ...emptyProgress(), ...prog, cards: { ...(r.fsrs[packId] ?? {}) } };
  for (const k of Object.keys(p.cards)) p.cards[k] = reviveCard(p.cards[k]);
  return p;
}

export function saveProgress(packId: string, p: Progress) {
  const { cards, ...prog } = p;
  const r = root();
  storageService.saveState({ ...r, progress: { ...r.progress, [packId]: prog }, fsrs: { ...r.fsrs, [packId]: cards } });
}

export function loadSettings(defaults: Settings): Settings {
  const s = root().settings;
  return s ? { ...defaults, ...s } : defaults;
}

export function saveSettings(s: Settings) {
  storageService.saveState({ ...root(), settings: s });
}

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Active days in the last 30 — a forgiving habit metric instead of an all-or-nothing streak. */
export function habitDensity(p: Progress, now = new Date()): { active: number; days: boolean[] } {
  const set = new Set(p.activeDays);
  const days: boolean[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days.push(set.has(dayKey(d)));
  }
  return { active: days.filter(Boolean).length, days };
}

/* ── Translation flags: "this looks wrong", marked while playing, included in the review export ── */
export interface StoredFlag {
  id: string; // review row id, e.g. lex:sv_kopp:indef_sg
  pack: string;
  text: string;
  note: string;
  by: string;
  at: string;
}
export const myFlags = () => root().flags;
export function toggleFlag(f: Omit<StoredFlag, 'by' | 'at'>, on: boolean) {
  const r = root();
  const rest = r.flags.filter((x) => !(x.id === f.id && x.pack === f.pack));
  storageService.saveState({ ...r, flags: on ? [...rest, { ...f, by: lastLearner() ?? '', at: new Date().toISOString() }] : rest });
}
/** Every learner's flags on this device, for one pack. */
export function allFlags(pack: string): StoredFlag[] {
  return [...device().learners.map((l) => l.uid), UNCLAIMED_UID]
    .flatMap((uid) => storageService.getState(uid)?.flags ?? [])
    .filter((f) => f.pack === pack);
}
