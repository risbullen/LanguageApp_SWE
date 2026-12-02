import type { Pack, Lexeme, Unit } from '../content/schema';
import { lexMap } from '../content/index';
import type { Progress } from './store';
import { isDue } from './scheduler';
import { usableCombos } from './vocab';

/**
 * The session loop from the research, in order:
 *  1 priming (listen + look, no task)  2 referential / structured input
 *  3 scaffolded retrieval (tiles → cloze)  4 speaking  5 recast (inside each exercise)
 *  6 communicative capstone (dialogue)
 */
export type Exercise =
  | { kind: 'prime'; lexIds: string[] }
  | { kind: 'listen_pick'; lexId: string; tag: string; options: string[] } // options = lexIds
  | { kind: 'structured'; lexId: string; tags: [string, string]; answer: 0 | 1 }
  | { kind: 'rule'; unitId: string }
  | { kind: 'minimal_pair'; pair: number; answer: 0 | 1 }
  | { kind: 'tiles'; lexId: string; tag: string }
  | { kind: 'cloze'; lexId: string; tag: string; options: string[] } // options = suffixes
  | { kind: 'article'; lexId: string; options: string[] }
  | { kind: 'speak'; lexId: string; tag: string }
  | { kind: 'dialogue'; unitId: string; dialogueId?: string } // no id = the unit's capstone
  | { kind: 'song_line'; line: number; options: string[] } // hear a line, fill the missing word
  | { kind: 'song_full' } // whole song, karaoke-style
  | { kind: 'fluency' }
  | { kind: 'read'; lexId: string; options: string[] } // see the script, pick the phonetic spelling
  | { kind: 'combo_listen'; combo: number; options: number[] } // hear a combination sentence, pick its meaning
  | { kind: 'combo_build'; combo: number }; // English → build the sentence from word tiles

/** Speaking-sprint round lengths for A1/A2 learners (the 4:3:2 ratio, scaled down). */
export const FLUENCY_ROUNDS = [60, 45, 30] as const;

export type Step = Exercise & { key: string; retry?: boolean; unitId: string };

export const SCORED = new Set(['listen_pick', 'structured', 'minimal_pair', 'tiles', 'cloze', 'article', 'speak', 'read', 'combo_listen', 'combo_build']);

/** Phonetic (easy English) spelling of a lexeme's first form, if the pack has one. */
export const phoneticOf = (l: Lexeme) => l.forms[0].alt?.Phonetic;

/** "Read it": the word in its script, choose how it sounds among 3 phonetic spellings. */
function readIt(pack: Pack, lexId: string, rng: Rng): Exercise | null {
  const l = lexMap(pack).get(lexId)!;
  const right = phoneticOf(l);
  if (!right) return null;
  // wrong answers from the same unit first (letters vs letters you're learning together)
  const unit = pack.units.find((u) => u.lexicon_ids.includes(lexId));
  const lexs = lexMap(pack);
  const sameUnit = (unit?.lexicon_ids ?? []).map((id) => lexs.get(id)!).filter(Boolean);
  const pool = [...sameUnit, ...pack.lexicon.filter((o) => o.pos === l.pos)];
  const others = [...new Set(pool.filter((o) => o.id !== lexId).map(phoneticOf).filter((x): x is string => !!x && x !== right))];
  if (others.length < 2) return null;
  return { kind: 'read', lexId, options: shuffle([right, ...sample(others.slice(0, Math.max(2, sameUnit.length - 1)), 2, rng)], rng) };
}

/** Hear a combination sentence, pick its English meaning among 3 from the same unit. */
function comboListen(pack: Pack, unitId: string, combo: number, rng: Rng): Exercise | null {
  const unit = pack.units.find((u) => u.id === unitId)!;
  const others = unit.combos.map((_, i) => i).filter((i) => i !== combo && unit.combos[i].en !== unit.combos[combo].en);
  if (others.length < 2) return null;
  return { kind: 'combo_listen', combo, options: shuffle([combo, ...sample(others, 2, rng)], rng) };
}

/** How far back a failed item is re-inserted: far enough that it leaves working memory. */
export const STICKY_OFFSET = 4;

export type Rng = () => number;

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sample<T>(arr: T[], n: number, rng: Rng): T[] {
  return shuffle(arr, rng).slice(0, n);
}

const firstForm = (l: Lexeme) => l.forms[0];

/** Can this form be used for a suffix cloze? (stem known and the form actually starts with it) */
function clozeable(l: Lexeme, tag: string): boolean {
  const f = l.forms.find((x) => x.tag === tag);
  const base = firstForm(l);
  return !!f && f.stem !== undefined && f.stem < [...f.text].length && f.text.startsWith([...base.text].slice(0, f.stem).join(''));
}

function suffixOf(l: Lexeme, tag: string): string {
  const f = l.forms.find((x) => x.tag === tag)!;
  return [...f.text].slice(f.stem).join('');
}

function listenPick(pack: Pack, lexId: string, rng: Rng): Exercise {
  const lex = lexMap(pack).get(lexId)!;
  const unit = pack.units.find((u) => u.lexicon_ids.includes(lexId));
  const pool = (unit?.lexicon_ids ?? pack.lexicon.map((l) => l.id)).filter((id) => id !== lexId);
  return { kind: 'listen_pick', lexId, tag: firstForm(lex).tag, options: shuffle([lexId, ...sample(pool, 3, rng)], rng) };
}

function cloze(pack: Pack, lexId: string, rng: Rng): Exercise | null {
  const lex = lexMap(pack).get(lexId)!;
  const tags = lex.forms.map((f) => f.tag).filter((t, i) => i > 0 && clozeable(lex, t));
  if (!tags.length) return null;
  const tag = tags[Math.floor(rng() * tags.length)];
  const right = suffixOf(lex, tag);
  // distractors: suffixes other words take, so the choice hinges on this word's pattern
  const others = new Set<string>();
  for (const l of pack.lexicon)
    for (const f of l.forms) if (l.id !== lexId && clozeable(l, f.tag)) others.add(suffixOf(l, f.tag));
  others.delete(right);
  return { kind: 'cloze', lexId, tag, options: shuffle([right, ...sample([...others], 2, rng)], rng) };
}

function article(pack: Pack, lexId: string, rng: Rng): Exercise | null {
  const lex = lexMap(pack).get(lexId)!;
  if (!lex.article) return null;
  const all = [...new Set(pack.lexicon.map((l) => l.article).filter(Boolean) as string[])];
  return { kind: 'article', lexId, options: shuffle(all, rng) };
}

/** Exercise ladder for reviews, easiest → hardest. */
const LADDER = ['listen_pick', 'tiles', 'cloze', 'speak'] as const;

/** Pick a review format: harder as memory gets stable, adjusted to keep success near 85%. */
export function reviewLevel(stability: number, recent: boolean[]): number {
  let lvl = stability < 2 ? 0 : stability < 7 ? 1 : 2;
  const last = recent.slice(-20);
  if (last.length >= 8) {
    const rate = last.filter(Boolean).length / last.length;
    if (rate > 0.92) lvl++;
    else if (rate < 0.75) lvl--;
  }
  return Math.max(0, Math.min(LADDER.length - 1, lvl));
}

function reviewExercise(pack: Pack, lexId: string, level: number, rng: Rng): Exercise {
  const lex = lexMap(pack).get(lexId)!;
  // letters: "which letter makes this sound?" or "how does this letter sound?" — never build a
  // letter from itself, and never say a lone letter (no word to recognise)
  if (lex.pos === 'letter') return (level > 0 ? readIt(pack, lexId, rng) : null) ?? listenPick(pack, lexId, rng);
  const kind = LADDER[level];
  if (kind === 'cloze') return cloze(pack, lexId, rng) ?? { kind: 'tiles', lexId, tag: firstForm(lex).tag };
  if (kind === 'tiles') return { kind: 'tiles', lexId, tag: firstForm(lex).tag };
  if (kind === 'speak') return { kind: 'speak', lexId, tag: firstForm(lex).tag };
  return listenPick(pack, lexId, rng);
}

export interface BuildOptions {
  maxNew?: number;
  maxReview?: number;
  now?: Date;
  rng?: Rng;
  /** false when only device voices are available — they can't render Swedish word accents */
  accentAudio?: boolean;
}

/** Short conversations whose words the learner knows; ones using today's new words first. */
export function eligibleMinis(unit: Unit, known: Set<string>, fresh: string[], done: Record<string, number> = {}) {
  return (unit.mini_dialogues ?? [])
    .filter((d) => d.requires.every((id) => known.has(id)))
    .sort((a, b) => {
      const fa = a.requires.some((id) => fresh.includes(id)) ? 0 : 1;
      const fb = b.requires.some((id) => fresh.includes(id)) ? 0 : 1;
      return fa - fb || (done[a.id] ?? 0) - (done[b.id] ?? 0);
    });
}

export function buildSession(pack: Pack, unitId: string, progress: Progress, opts: BuildOptions = {}): Step[] {
  const { maxNew = 3, maxReview = 5, now = new Date(), rng = Math.random, accentAudio = true } = opts;
  const unit = pack.units.find((u) => u.id === unitId)!;
  const lex = lexMap(pack);
  const introduced = new Set(progress.introduced);

  // songs: line by line, then the whole song
  if (unit.song) {
    const gaps = unit.song.lines.map((l) => l.gap);
    const steps: Exercise[] = unit.song.lines.map((l, line) => ({
      kind: 'song_line',
      line,
      options: shuffle([l.gap, ...sample(gaps.filter((g) => g !== l.gap), 2, rng)], rng),
    }));
    // the grammar "aha" comes after the first line, once
    if (unit.tip && !progress.rulesSeen.includes(unit.id)) steps.splice(1, 0, { kind: 'rule', unitId: unit.id });
    steps.push({ kind: 'song_full' });
    return steps.map((e, i) => ({ ...e, key: `s${i}`, unitId }));
  }

  const fresh = unit.lexicon_ids.filter((id) => !introduced.has(id)).slice(0, maxNew);
  let due = pack.lexicon
    .map((l) => l.id)
    .filter((id) => !fresh.includes(id) && isDue(progress.cards[id], now))
    .sort((a, b) => progress.cards[a].due.getTime() - progress.cards[b].due.getTime())
    .slice(0, maxReview);
  // nothing new or due → free practice on this unit (learner autonomy: always allowed)
  if (!fresh.length && !due.length) due = sample(unit.lexicon_ids, Math.min(4, unit.lexicon_ids.length), rng);

  const ex: Exercise[] = [];

  // 1 · priming
  if (fresh.length) ex.push({ kind: 'prime', lexIds: fresh });

  // 2 · referential input: hear → pick the picture (new words)
  for (const id of shuffle(fresh, rng)) ex.push(listenPick(pack, id, rng));

  // 2b · structured input on the unit's grammar contrast, then the micro-rule (once)
  const gf = unit.grammar_focus;
  if (gf) {
    const cands = unit.lexicon_ids.filter((id) => {
      const l = lex.get(id)!;
      return (introduced.has(id) || fresh.includes(id)) && gf.contrast.every((t) => l.forms.some((f) => f.tag === t));
    });
    // a sound-pair drill also counts as language focus, so keep grammar focus to one item then
    const hasPair = (unit.minimal_pairs ?? []).some((p) => p[0].text !== p[1].text);
    for (const id of sample(cands, hasPair ? 1 : 2, rng))
      ex.push({ kind: 'structured', lexId: id, tags: gf.contrast, answer: rng() < 0.5 ? 0 : 1 });
    if (cands.length && !progress.rulesSeen.includes(unit.id)) ex.push({ kind: 'rule', unitId: unit.id });
  } else if (unit.tip && !progress.rulesSeen.includes(unit.id)) {
    ex.push({ kind: 'rule', unitId: unit.id });
  }

  // pitch accent / tone minimal pairs (perception before production)
  // (one pair per session, and only with a voice that can actually produce the accent)
  // Sound pairs. Pairs spelled differently (väg/vägg, ਘਰ/ਕਰ) can be voiced by text-to-speech;
  // pairs spelled the same (anden/anden: pitch accent) need real recordings.
  const usable = (unit.minimal_pairs ?? [])
    .map((p, i) => [p, i] as const)
    .filter(([p]) => (p[0].text !== p[1].text ? true : accentAudio && p.every((side) => side.audio)));
  // (not in the lesson that shows the grammar tip, to keep explicit language focus ≤ 25%)
  if (usable.length && !ex.some((e) => e.kind === 'rule'))
    ex.push({ kind: 'minimal_pair', pair: usable[Math.floor(rng() * usable.length)][1], answer: rng() < 0.5 ? 0 : 1 });

  // reviews, format chosen by memory stability + recent success
  for (const id of due) {
    const card = progress.cards[id];
    ex.push(reviewExercise(pack, id, reviewLevel(card?.stability ?? 0, progress.recent), rng));
  }

  // 3 · scaffolded retrieval: one word built from tiles, one ending/article cloze.
  //     (Kept small on purpose: the learner wants more talking, less tapping.)
  const shuffled = shuffle(fresh, rng);
  const isLetter = (id: string) => lex.get(id)?.pos === 'letter';
  const tileable = shuffled.filter((id) => !isLetter(id));
  // the unit's words in combination: hear a sentence that combines them, then build another one
  // (a built sentence takes the place of the single-word tiles, so lessons don't get longer)
  const knownNow = new Set([...introduced, ...fresh]);
  const toBuild = shuffle(usableCombos(pack, unit, knownNow, 'build'), rng);
  const toHear = shuffle(usableCombos(pack, unit, knownNow, 'listen'), rng).filter((i) => i !== toBuild[0]);
  const heard = toHear.length ? comboListen(pack, unit.id, toHear[0], rng) : null;
  if (heard) ex.push(heard);
  if (toBuild.length) ex.push({ kind: 'combo_build', combo: toBuild[0] });
  else if (tileable.length) ex.push({ kind: 'tiles', lexId: tileable[0], tag: firstForm(lex.get(tileable[0])!).tag });
  // reading the script: for packs whose script isn't Latin, read each new word into its phonetic spelling
  if (pack.script_metadata.primary_script !== 'Latin')
    for (const id of shuffled) {
      const r = readIt(pack, id, rng);
      if (r) ex.push(r);
    }
  // (not in the lesson that shows the grammar tip: keeps explicit grammar ≤ 25% of the time)
  const tipShown = ex.some((e) => e.kind === 'rule');
  for (const id of tipShown ? [] : shuffled) {
    const c = (unit.article_cloze ? article(pack, id, rng) : null) ?? cloze(pack, id, rng);
    if (c) {
      ex.push(c);
      break; // one cloze per session keeps it short
    }
  }

  // conversations: the capstone needs every word of the unit; otherwise a short one.
  // Two per session whenever two different ones are possible.
  const known = new Set([...introduced, ...fresh]);
  const capstoneReady = !!unit.dialogue && unit.lexicon_ids.every((id) => known.has(id));
  const minis = eligibleMinis(unit, known, fresh, progress.dialogues);
  const endDialogue: Exercise | null = capstoneReady
    ? { kind: 'dialogue', unitId: unit.id }
    : minis.length
      ? { kind: 'dialogue', unitId: unit.id, dialogueId: minis[0].id }
      : null;
  // 4 · speaking: every new word is said out loud on its own first (or two review words) …
  const speakPool = (fresh.length ? shuffle(fresh, rng) : sample(due, 2, rng)).filter((id) => !isLetter(id));
  for (const id of speakPool) ex.push({ kind: 'speak', lexId: id, tag: firstForm(lex.get(id)!).tag });

  // … and only then used in a conversation
  const midMini = capstoneReady ? minis[0] : minis[1];
  if (midMini) ex.push({ kind: 'dialogue', unitId: unit.id, dialogueId: midMini.id });

  // fluency: once every word of the unit is known, a timed speaking sprint (no corrections)
  if (capstoneReady && unit.lexicon_ids.length >= 4) ex.push({ kind: 'fluency' });

  // 6 · end with a conversation
  if (endDialogue) ex.push(endDialogue);

  // keep lessons short (≤ 15 steps): the combination-listening step gives way first
  if (ex.length > 15) {
    const at = ex.findIndex((e) => e.kind === 'combo_listen');
    if (at >= 0) ex.splice(at, 1);
  }
  return ex.map((e, i) => ({ ...e, key: `s${i}`, unitId }));
}

/** Lexeme id an exercise trains (for scheduling), if any. */
export function lexOf(e: Exercise): string | null {
  return 'lexId' in e ? e.lexId : null;
}

/**
 * After a failure, the item comes back in a DIFFERENT format (constrained / receptive),
 * so the retry is real retrieval and not pattern-matching on the same screen.
 */
export function mutateForRetry(pack: Pack, e: Exercise, rng: Rng = Math.random): Exercise {
  if ('lexId' in e && lexMap(pack).get(e.lexId)?.pos === 'letter')
    return e.kind === 'listen_pick' ? (readIt(pack, e.lexId, rng) ?? e) : listenPick(pack, e.lexId, rng);
  switch (e.kind) {
    case 'cloze':
    case 'article':
      return { kind: 'tiles', lexId: e.lexId, tag: e.kind === 'cloze' ? e.tag : firstForm(lexMap(pack).get(e.lexId)!).tag };
    case 'tiles':
      return listenPick(pack, e.lexId, rng);
    case 'speak':
      return { kind: 'tiles', lexId: e.lexId, tag: e.tag };
    case 'read':
      return listenPick(pack, e.lexId, rng);
    case 'listen_pick': {
      const l = lexMap(pack).get(e.lexId)!;
      return { kind: 'tiles', lexId: e.lexId, tag: firstForm(l).tag };
    }
    case 'structured':
      return { ...e, answer: e.answer === 0 ? 1 : 0 };
    case 'combo_build':
      return e; // same sentence again: building it is the point
    case 'combo_listen':
      return e;
    case 'minimal_pair':
      return { ...e, answer: e.answer === 0 ? 1 : 0 };
    default:
      return e;
  }
}

/**
 * Insert a retry STICKY_OFFSET steps after the current one — but always before the
 * capstone dialogue. The session can't end until every retry has been answered right.
 */
export function insertRetry(queue: Step[], index: number, retry: Exercise): Step[] {
  const q = [...queue];
  const last = q.length - 1;
  const limit = q[last]?.kind === 'dialogue' && last > index ? last : q.length;
  const at = Math.min(index + 1 + STICKY_OFFSET, limit);
  q.splice(at, 0, { ...retry, key: `${queue[index].key}r${index}`, retry: true, unitId: queue[index].unitId });
  return q;
}
