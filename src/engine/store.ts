import type { Card } from 'ts-fsrs';

/** Per-pack learner progress, per learner name. Kept in localStorage on this device (prototype). */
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

const safe = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode etc. — app keeps working, just doesn't persist */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  keys(): string[] {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  },
};

/* ── Learners: "type your name" instead of a login. Everything is kept per name, on this device. ── */
let learner: string | null = null;
const idOf = (name: string) => encodeURIComponent(name.trim().toLowerCase());
const prefix = () => (learner ? `lang:u:${idOf(learner)}:` : 'lang:');

export function listLearners(): string[] {
  try {
    const l = JSON.parse(safe.get('lang:learners') ?? '[]');
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export const lastLearner = () => {
  const n = safe.get('lang:learner');
  return n && listLearners().some((x) => idOf(x) === idOf(n)) ? n : null;
};
export const currentLearner = () => learner;

/** Switch to (or create) a learner. The very first one inherits progress made before names existed. */
export function selectLearner(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!clean) throw new Error('empty name');
  const list = listLearners();
  const existing = list.find((x) => idOf(x) === idOf(clean));
  if (!existing) {
    if (!list.length)
      for (const k of safe.keys())
        if (k.startsWith('lang:progress:') || k === 'lang:settings' || k === 'lang:flags')
          safe.set(`lang:u:${idOf(clean)}:${k.slice('lang:'.length)}`, safe.get(k) ?? '');
    safe.set('lang:learners', JSON.stringify([...list, clean]));
  }
  learner = existing ?? clean;
  safe.set('lang:learner', learner);
  return learner;
}

/** Delete a learner and everything saved under their name. */
export function eraseLearner(name: string) {
  const pre = `lang:u:${idOf(name)}:`;
  for (const k of safe.keys()) if (k.startsWith(pre)) safe.remove(k);
  safe.set('lang:learners', JSON.stringify(listLearners().filter((x) => idOf(x) !== idOf(name))));
  if (learner && idOf(learner) === idOf(name)) {
    learner = null;
    safe.remove('lang:learner');
  }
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
  const raw = safe.get(`${prefix()}progress:${packId}`);
  if (!raw) return emptyProgress();
  try {
    const p = { ...emptyProgress(), ...(JSON.parse(raw) as Progress) };
    for (const k of Object.keys(p.cards)) p.cards[k] = reviveCard(p.cards[k]);
    return p;
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(packId: string, p: Progress) {
  safe.set(`${prefix()}progress:${packId}`, JSON.stringify(p));
}

export function loadSettings(defaults: Settings): Settings {
  const raw = safe.get(`${prefix()}settings`);
  if (!raw) return defaults;
  try {
    return { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return defaults;
  }
}

export function saveSettings(s: Settings) {
  safe.set(`${prefix()}settings`, JSON.stringify(s));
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
const readFlags = (key: string): StoredFlag[] => {
  try {
    const v = JSON.parse(safe.get(key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
export const myFlags = () => readFlags(`${prefix()}flags`);
export function toggleFlag(f: Omit<StoredFlag, 'by' | 'at'>, on: boolean) {
  const rest = myFlags().filter((x) => !(x.id === f.id && x.pack === f.pack));
  safe.set(`${prefix()}flags`, JSON.stringify(on ? [...rest, { ...f, by: learner ?? '', at: new Date().toISOString() }] : rest));
}
/** Every learner's flags on this device, for one pack. */
export function allFlags(pack: string): StoredFlag[] {
  return safe
    .keys()
    .filter((k) => /^lang:(u:[^:]+:)?flags$/.test(k))
    .flatMap(readFlags)
    .filter((f) => f.pack === pack);
}
