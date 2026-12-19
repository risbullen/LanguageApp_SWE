// The Practice hub: review, mistakes, word bank and games, all built from words the learner has met.
import type { Card } from 'ts-fsrs';
import { lexMap } from '../content/index';
import type { Pack } from '../content/schema';
import { isDue, isMastered } from './scheduler';
import { matchPairs, practiceExercise, type Exercise, type Rng, type Step } from './session';
import type { Progress } from './store';

/** A practice session never asks about more words than this (about three minutes). */
export const PRACTICE_MAX = 8;
/** "Practise mistakes" looks back this far. */
export const MISTAKE_DAYS = 30;

const shuffle = <T,>(a: T[], rng: Rng): T[] => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const unitOfWord = (pack: Pack, id: string) => pack.units.find((u) => u.lexicon_ids.includes(id));

/** Met words (in this pack) that are due for review, most overdue first. */
export function dueWords(pack: Pack, p: Progress, now = new Date()): string[] {
  const inPack = new Set(pack.lexicon.map((l) => l.id));
  return p.introduced
    .filter((id) => inPack.has(id) && isDue(p.cards[id], now))
    .sort((a, b) => p.cards[a].due.getTime() - p.cards[b].due.getTime());
}

/** Words missed in the last 30 days and not yet put right, most recent first. */
export function mistakeWords(pack: Pack, p: Progress, now = new Date()): string[] {
  const inPack = new Set(pack.lexicon.map((l) => l.id));
  const since = now.getTime() - MISTAKE_DAYS * 864e5;
  return Object.entries(p.lapsedAt ?? {})
    .filter(([id, at]) => inPack.has(id) && p.introduced.includes(id) && Date.parse(at) >= since)
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .map(([id]) => id);
}

/** Missed words get a date; a word answered right later (without a miss) is put right again. */
export function updateLapses(prev: Record<string, string> | undefined, outcomes: Record<string, { lapsed: boolean; ratings: unknown[] }>, now = new Date()) {
  const next = { ...(prev ?? {}) };
  for (const [id, o] of Object.entries(outcomes)) {
    if (o.lapsed) next[id] = now.toISOString();
    else if (o.ratings.length) delete next[id];
  }
  return next;
}

export type Strength = 'new' | 'shaky' | 'solid';
/** For the word bank: solid once memory holds for a week, shaky after a recent miss or while it is weak. */
export function strength(card: Card | undefined, lapsed: boolean): Strength {
  if (!card || !card.reps) return 'new';
  if (lapsed) return 'shaky';
  if (isMastered(card)) return 'solid';
  return card.stability < 2 ? 'shaky' : 'new';
}

/**
 * A short practice session on the given words: a match-pairs board first (when there are four
 * or more), then one exercise per word in a format chosen by how well it is known.
 */
export function buildPractice(pack: Pack, p: Progress, ids: string[], rng: Rng = Math.random): Step[] {
  const lex = lexMap(pack);
  const known = new Set(p.introduced);
  const words = ids.filter((id) => known.has(id) && lex.has(id)).slice(0, PRACTICE_MAX);
  if (!words.length) return [];
  const ex: [Exercise, string][] = [];
  const first = unitOfWord(pack, words[0])!;
  const board = matchPairs(pack, first, known, rng, shuffle(words, rng));
  if (board && board.kind === 'match_pairs' && board.lexIds.filter((id) => words.includes(id)).length >= Math.min(4, words.length))
    ex.push([board, first.id]);
  for (const id of shuffle(words, rng)) {
    const u = unitOfWord(pack, id)!;
    ex.push([practiceExercise(pack, id, u.id, p, rng), u.id]);
  }
  return ex.map(([e, unitId], i) => ({ ...e, key: `p${i}`, unitId }));
}

/** Sound pairs from units the learner has played (spelled differently, so the voice can say them). */
export function soundPairSteps(pack: Pack, p: Progress, rng: Rng = Math.random, n = 6): Step[] {
  const pairs = pack.units.flatMap((u) =>
    (p.sessions[u.id] ?? 0) > 0 ? (u.minimal_pairs ?? []).map((pair, i) => [u.id, i, pair[0].text !== pair[1].text] as const) : [],
  );
  return shuffle(
    pairs.filter((x) => x[2]),
    rng,
  )
    .slice(0, n)
    .map(([unitId, pair], i) => ({ kind: 'minimal_pair' as const, pair, answer: rng() < 0.5 ? 0 : 1, key: `sp${i}`, unitId }));
}

export interface TalkAgain {
  unitId: string;
  dialogueId?: string;
  title: string;
  lines: number;
}
/** Conversations the learner has finished at least once, in path order. */
export function finishedTalks(pack: Pack, p: Progress): TalkAgain[] {
  const out: TalkAgain[] = [];
  for (const u of pack.units) {
    if (u.dialogue && p.dialogues[`${u.id}:capstone`]) out.push({ unitId: u.id, title: u.title, lines: u.dialogue.nodes.length });
    for (const m of u.mini_dialogues ?? [])
      if (p.dialogues[m.id]) out.push({ unitId: u.id, dialogueId: m.id, title: `${u.title} · short`, lines: m.nodes.length });
  }
  return out;
}

export const talkStep = (t: TalkAgain): Step => ({ kind: 'dialogue', unitId: t.unitId, dialogueId: t.dialogueId, key: 'talk', retry: false } as Step);

/** Word rush: words with their own picture, so four of them can stand side by side. */
export function rushPool(pack: Pack, p: Progress): string[] {
  const lex = lexMap(pack);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of p.introduced) {
    const l = lex.get(id);
    if (!l || l.pos === 'letter' || !l.visual.trim() || seen.has(l.visual)) continue;
    seen.add(l.visual);
    out.push(id);
  }
  return out;
}

/** One word-rush round: the word to hear and four pictures (the answer among three others). */
export function rushRound(pool: string[], rng: Rng, avoid?: string): { answer: string; options: string[] } | null {
  if (pool.length < 4) return null;
  const cands = pool.filter((id) => id !== avoid);
  const answer = cands[Math.floor(rng() * cands.length)];
  const others = shuffle(
    pool.filter((id) => id !== answer),
    rng,
  ).slice(0, 3);
  return { answer, options: shuffle([answer, ...others], rng) };
}
