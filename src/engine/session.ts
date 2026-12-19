import type { Pack, Lexeme, Unit } from '../content/schema';
import { lexMap } from '../content/index';
import type { Progress } from './store';
import { isDue } from './scheduler';
import { knownTokens, unknownWords, usableCombos } from './vocab';
import { sprintSentences } from './sprint';
import { dialogueUnknown } from './curriculum';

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
  | { kind: 'combo_build'; combo: number } // English → build the sentence from word tiles
  | { kind: 'transform'; lexId: string; from: string; to: string } // see one form + a picture cue, SAY the other form
  | { kind: 'story'; unitId: string } // graded story / easy news, sentence by sentence
  | { kind: 'story_q'; unitId: string; q: number; options: string[] } // hear a question, answer out loud (pick after a miss)
  | { kind: 'free_talk'; unitId: string; prompt: number } // open question, unscored, model answers after
  | { kind: 'match_pairs'; lexIds: string[] } // game: tap a word, then its picture (met words only)
  | { kind: 'word_order'; combo: number }; // see how the words move between English and the target order

/** Speaking-sprint round lengths for A1/A2 learners (the 4:3:2 ratio, scaled down). */
export const FLUENCY_ROUNDS = [60, 45, 30] as const;

export type Step = Exercise & { key: string; retry?: boolean; unitId: string };

export const SCORED = new Set(['listen_pick', 'structured', 'minimal_pair', 'tiles', 'cloze', 'article', 'speak', 'read', 'combo_listen', 'combo_build', 'transform', 'story_q']);

/** Exercise families for the lesson mix (pack.exercise_mix): listen / speak / build / talk. */
export type Family = 'listen' | 'speak' | 'build' | 'talk';
const FAMILY: Partial<Record<Exercise['kind'], Family>> = {
  listen_pick: 'listen',
  structured: 'listen',
  minimal_pair: 'listen',
  combo_listen: 'listen',
  read: 'listen',
  song_line: 'listen',
  match_pairs: 'listen',
  speak: 'speak',
  transform: 'speak',
  fluency: 'speak',
  story_q: 'speak',
  tiles: 'build',
  combo_build: 'build',
  cloze: 'build',
  article: 'build',
  dialogue: 'talk',
  free_talk: 'talk',
};
/** prime, rule, story and the song are input, not counted in the mix. */
export const familyOf = (e: Pick<Exercise, 'kind'>): Family | null => FAMILY[e.kind] ?? null;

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

/**
 * Match pairs: 4–5 words the learner has met, each with its own picture and its own spelling.
 * This unit's words first (today's new ones before older ones), then earlier units' words.
 */
export function matchPairs(pack: Pack, unit: Unit, known: Set<string>, rng: Rng, prefer: string[] = [], n = 5): Exercise | null {
  const lexs = lexMap(pack);
  const ok = (id: string) => known.has(id) && lexs.get(id)?.pos !== 'letter';
  const own = unit.lexicon_ids.filter(ok);
  const tiers = [prefer.filter(ok), shuffle(own, rng), shuffle([...known].filter((id) => ok(id) && !own.includes(id)), rng)];
  const picked: string[] = [];
  const pics = new Set<string>();
  const texts = new Set<string>();
  for (const tier of tiers)
    for (const id of tier) {
      if (picked.length >= n) break;
      const l = lexs.get(id)!;
      const t = l.forms[0].text;
      if (picked.includes(id) || pics.has(l.visual) || texts.has(t) || !l.visual.trim()) continue;
      pics.add(l.visual);
      texts.add(t);
      picked.push(id);
    }
  return picked.length >= 4 ? { kind: 'match_pairs', lexIds: shuffle(picked, rng) } : null;
}

/** Combos of a unit that carry a word-order picture and whose every word is known. */
export function wordOrderCombos(pack: Pack, unit: Unit, known: Set<string>): number[] {
  const ok = new Set(usableCombos(pack, unit, known, 'listen'));
  return unit.combos.map((c, i) => (c.gloss && ok.has(i) ? i : -1)).filter((i) => i >= 0);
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

/**
 * Hear a word, pick its picture among 4. The grid shows pictures only, so every option needs a
 * different picture: same-unit words first, then words from earlier units, then any.
 */
/**
 * Hear a word, pick its picture. The other pictures are words the learner has already met
 * (`known`), so a choice never shows a word that hasn't been taught. Only if fewer than two
 * met words have a different picture does it borrow the unit's (or earlier units') other words.
 */
function listenPick(pack: Pack, lexId: string, rng: Rng, known?: Set<string>): Exercise {
  const lexs = lexMap(pack);
  const lex = lexs.get(lexId)!;
  const unit = pack.units.find((u) => u.lexicon_ids.includes(lexId));
  const order = pack.units.map((u) => u.id);
  const ui = unit ? order.indexOf(unit.id) : -1;
  const earlier = pack.units.slice(0, Math.max(0, ui)).flatMap((u) => u.lexicon_ids);
  const all = pack.lexicon.map((l) => l.id);
  const known_ = (id: string) => !known || known.has(id);
  // met words first (up to 3 others); words not met yet only if fewer than 2 could be found
  const tiers: [string[], number][] = [
    [(unit?.lexicon_ids ?? []).filter(known_), 3],
    [earlier.filter(known_), 3],
    [all.filter(known_), 3],
    [unit?.lexicon_ids ?? [], 2],
    [earlier, 2],
  ];
  const pics = new Set([lex.visual]);
  const picked: string[] = [];
  for (const [tier, upTo] of tiers)
    for (const id of shuffle(tier, rng)) {
      if (picked.length >= upTo) break;
      const o = lexs.get(id);
      if (!o || id === lexId || picked.includes(id) || pics.has(o.visual) || (o.pos === 'letter') !== (lex.pos === 'letter')) continue;
      pics.add(o.visual);
      picked.push(id);
    }
  return { kind: 'listen_pick', lexId, tag: firstForm(lex).tag, options: shuffle([lexId, ...picked], rng) };
}

const listenPickKnown = (pack: Pack, lexId: string, rng: Rng, known?: Set<string>) => listenPick(pack, lexId, rng, known);

/** Say the other form: "en hund" + 🐕🐕 → "hundar". Needs both forms and a picture cue for the target. */
function transform(pack: Pack, lexId: string, tags: [string, string] | undefined, rng: Rng): Exercise | null {
  const l = lexMap(pack).get(lexId)!;
  const has = (t: string) => l.forms.some((f) => f.tag === t) && !!pack.form_visuals[t];
  let pair = tags && tags.every(has) ? [...tags] : l.forms.map((f) => f.tag).filter(has).slice(0, 2);
  if (pair.length < 2 || l.forms.find((f) => f.tag === pair[0])!.text === l.forms.find((f) => f.tag === pair[1])!.text) return null;
  if (rng() < 0.5) pair = [pair[1], pair[0]];
  return { kind: 'transform', lexId, from: pair[0], to: pair[1] };
}

/** Story question: options are this answer plus answers to the other questions (for after a miss). */
function storyQ(unit: Unit, q: number, rng: Rng): Exercise {
  const qs = unit.story!.questions;
  const others = qs.filter((_, i) => i !== q).map((x) => x.answers[0]);
  return { kind: 'story_q', unitId: unit.id, q, options: shuffle([qs[q].answers[0], ...sample(others, 2, rng)], rng) };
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

/**
 * Phonetics-first packs (Punjabi: easy Latin spelling shown, Gurmukhi small) don't build words from
 * script letters or read the script, except in their script course.
 */
export function spellsInScript(pack: Pack, unitId: string): boolean {
  const sm = pack.script_metadata;
  if (sm.primary_script === 'Latin' || !sm.default_script || sm.default_script === sm.primary_script) return true;
  const lex = lexMap(pack);
  const course = pack.courses.find((c) => c.unit_ids.includes(unitId));
  return !!course?.unit_ids.some((id) => pack.units.find((u) => u.id === id)?.lexicon_ids.some((l) => lex.get(l)?.pos === 'letter'));
}

function reviewExercise(pack: Pack, lexId: string, level: number, rng: Rng, spell = true, known?: Set<string>): Exercise {
  const listenPick = (p: Pack, id: string, r: Rng) => listenPickKnown(p, id, r, known);
  const lex = lexMap(pack).get(lexId)!;
  // letters: "which letter makes this sound?" or "how does this letter sound?" — never build a
  // letter from itself, and never say a lone letter (no word to recognise)
  if (lex.pos === 'letter') return (level > 0 ? readIt(pack, lexId, rng) : null) ?? listenPick(pack, lexId, rng);
  const kind = LADDER[level];
  if (!spell && kind === 'tiles') return listenPick(pack, lexId, rng);
  if (!spell && kind === 'cloze') return { kind: 'speak', lexId, tag: firstForm(lex).tag };
  if (kind === 'cloze') return cloze(pack, lexId, rng) ?? { kind: 'tiles', lexId, tag: firstForm(lex).tag };
  if (kind === 'tiles') return { kind: 'tiles', lexId, tag: firstForm(lex).tag };
  if (kind === 'speak') return { kind: 'speak', lexId, tag: firstForm(lex).tag };
  return listenPick(pack, lexId, rng);
}

/** One practice exercise for a met word, in a format chosen by how well it is known (Practice hub). */
export function practiceExercise(pack: Pack, lexId: string, unitId: string, progress: Progress, rng: Rng): Exercise {
  const level = reviewLevel(progress.cards[lexId]?.stability ?? 0, progress.recent);
  return reviewExercise(pack, lexId, level, rng, spellsInScript(pack, unitId), new Set(progress.introduced));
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

  const spell = spellsInScript(pack, unit.id);
  const fresh = unit.lexicon_ids.filter((id) => !introduced.has(id)).slice(0, maxNew);
  // everything the learner will have met once this lesson's new words are primed
  const metNow = new Set([...introduced, ...fresh]);
  const metTokens = knownTokens(pack, metNow);
  // the grammar tip shows example sentences: only once every word in them has been met
  const tipReady = (unit.tip_examples ?? []).every((e) => unknownWords(e[0], metTokens).length === 0);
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
  for (const id of shuffle(fresh, rng)) ex.push(listenPick(pack, id, rng, metNow));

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
    if (cands.length && tipReady && !progress.rulesSeen.includes(unit.id)) ex.push({ kind: 'rule', unitId: unit.id });
  } else if (unit.tip && tipReady && !progress.rulesSeen.includes(unit.id)) {
    ex.push({ kind: 'rule', unitId: unit.id });
  }

  // word order: right after the tip, show how a sentence's words move (target ↔ English)
  const ruleAt = ex.findIndex((e) => e.kind === 'rule');
  const orderable = wordOrderCombos(pack, unit, metNow);
  if (ruleAt >= 0 && orderable.length) ex.splice(ruleAt + 1, 0, { kind: 'word_order', combo: orderable[Math.floor(rng() * orderable.length)] });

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
    ex.push(reviewExercise(pack, id, reviewLevel(card?.stability ?? 0, progress.recent), rng, spell, metNow));
  }

  // play: match today's words (and a few older ones) to their pictures
  if (fresh.length || due.length) {
    const m = matchPairs(pack, unit, metNow, rng, shuffle([...fresh, ...due], rng));
    if (m) ex.push(m);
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
  else if (tileable.length && spell) ex.push({ kind: 'tiles', lexId: tileable[0], tag: firstForm(lex.get(tileable[0])!).tag });
  // reading the script: for packs whose script isn't Latin, read each new word into its phonetic spelling
  if (pack.script_metadata.primary_script !== 'Latin' && spell)
    for (const id of shuffled) {
      const r = readIt(pack, id, rng);
      if (r) ex.push(r);
    }
  // (not in the lesson that shows the grammar tip: keeps explicit grammar ≤ 25% of the time)
  const tipShown = ex.some((e) => e.kind === 'rule');
  for (const id of tipShown || !spell ? [] : shuffled) {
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
  // guard: a conversation is only offered when every word in it has been taught
  const capstoneSafe = capstoneReady && dialogueUnknown(pack, unit.dialogue!, known).length === 0;
  const minis = eligibleMinis(unit, known, fresh, progress.dialogues).filter((m) => dialogueUnknown(pack, m, known).length === 0);
  const endDialogue: Exercise | null = capstoneSafe
    ? { kind: 'dialogue', unitId: unit.id }
    : minis.length
      ? { kind: 'dialogue', unitId: unit.id, dialogueId: minis[0].id }
      : null;
  // 4 · speaking: every new word is said out loud on its own first (or two review words) …
  const speakPool = (fresh.length ? shuffle(fresh, rng) : sample(due, 2, rng)).filter((id) => !isLetter(id));
  for (const id of speakPool) ex.push({ kind: 'speak', lexId: id, tag: firstForm(lex.get(id)!).tag });

  // active grammar: say the bent form yourself (one in the lesson that shows the rule, then two)
  if (gf) {
    const n = progress.rulesSeen.includes(unit.id) ? 2 : 1;
    const cands = shuffle(unit.lexicon_ids.filter((id) => known.has(id)), rng);
    for (const id of cands) {
      if (ex.filter((e) => e.kind === 'transform').length >= n) break;
      const t = transform(pack, id, gf.contrast, rng);
      if (t) ex.push(t);
    }
  }

  // … and only then used in a conversation
  const midMini = capstoneSafe ? minis[0] : minis[1];
  if (midMini) ex.push({ kind: 'dialogue', unitId: unit.id, dialogueId: midMini.id });

  // (sprint, open talk and story also need every word in them met: a learner who skipped ahead
  //  to this unit gets them once the earlier words are known)
  const allMet = (texts: string[]) => texts.every((t) => unknownWords(t, metTokens).length === 0);

  // fluency: once every word of the unit is known, a timed speaking sprint (no corrections)
  if (capstoneReady && unit.lexicon_ids.length >= 4 && !unit.story && allMet(sprintSentences(pack, unit.id).map((x) => x.text))) ex.push({ kind: 'fluency' });

  // open talk: a question to answer freely (only once the whole unit is known)
  const talkable = (unit.prompts ?? []).map((pr, i) => [pr, i] as const).filter(([pr]) => allMet([pr.text, ...pr.models]));
  if (capstoneReady && talkable.length) ex.push({ kind: 'free_talk', unitId: unit.id, prompt: talkable[Math.floor(rng() * talkable.length)][1] });

  // 6 · end with a conversation
  if (endDialogue) ex.push(endDialogue);

  // story units: once every word is known, the story comes first, then questions answered out loud
  if (capstoneReady && unit.story && allMet([...unit.story.sentences.map((x) => x.text), ...unit.story.questions.flatMap((q) => [q.text, ...q.answers.flat()])])) {
    const qs = shuffle(unit.story.questions.map((_, i) => i), rng).slice(0, 4);
    const at = ex[0]?.kind === 'prime' ? 1 : 0;
    ex.splice(at, 0, { kind: 'story', unitId: unit.id }, ...qs.map((q) => storyQ(unit, q, rng)));
  }

  balanceMix(pack, unit, ex, { known, fresh, minis: minis.map((m) => m.id), rng, max: 15 });
  return ex.map((e, i) => ({ ...e, key: `s${i}`, unitId }));
}

/**
 * Nudge a lesson toward the pack's exercise mix (default 40% listen, 30% speak, 20% build,
 * 10% talk) without making it longer than `max` steps: add a step to the family furthest
 * under its share, or, at the length limit, drop one from the family furthest over it.
 * Input steps (prime, rule, story) and the closing conversation are never removed.
 */
export function balanceMix(
  pack: Pack,
  unit: Unit,
  ex: Exercise[],
  ctx: { known: Set<string>; fresh: string[]; minis: string[]; rng: Rng; max: number },
): void {
  const mix = pack.exercise_mix;
  const lex = lexMap(pack);
  const words = unit.lexicon_ids.filter((id) => ctx.known.has(id) && lex.get(id)?.pos !== 'letter');
  if (!words.length) return;
  const used = (kind: string, id: string) => ex.some((e) => e.kind === kind && 'lexId' in e && e.lexId === id);
  const tail = () => {
    // additions go before the closing conversation / sprint block
    let i = ex.length;
    while (i > 0 && (ex[i - 1].kind === 'dialogue' || ex[i - 1].kind === 'fluency' || ex[i - 1].kind === 'free_talk')) i--;
    return i;
  };
  const make: Record<Family, () => Exercise | null> = {
    listen: () => {
      const id = shuffle(words, ctx.rng).find((w) => !used('listen_pick', w));
      if (id) return listenPick(pack, id, ctx.rng, ctx.known);
      const c = usableCombos(pack, unit, ctx.known, 'listen').find((i) => !ex.some((e) => e.kind === 'combo_listen' && e.combo === i));
      return c === undefined ? null : comboListen(pack, unit.id, c, ctx.rng);
    },
    speak: () => {
      if (unit.grammar_focus)
        for (const id of shuffle(words, ctx.rng)) {
          const t = used('transform', id) ? null : transform(pack, id, unit.grammar_focus.contrast, ctx.rng);
          if (t) return t;
        }
      const id = shuffle(words, ctx.rng).find((w) => !used('speak', w));
      return id ? { kind: 'speak', lexId: id, tag: firstForm(lex.get(id)!).tag } : null;
    },
    build: () => {
      const c = usableCombos(pack, unit, ctx.known, 'build').find((i) => !ex.some((e) => e.kind === 'combo_build' && e.combo === i));
      // a whole sentence first: building meaning beats spelling single words
      if (c !== undefined) return { kind: 'combo_build', combo: c };
      // single-word spelling is explicit language focus: not in the lesson that shows a grammar tip
      if (ex.some((e) => e.kind === 'rule') || !spellsInScript(pack, unit.id)) return null;
      const id = shuffle(words, ctx.rng).find((w) => !used('tiles', w));
      return id ? { kind: 'tiles', lexId: id, tag: firstForm(lex.get(id)!).tag } : null;
    },
    talk: () => {
      const m = ctx.minis.find((id) => !ex.some((e) => e.kind === 'dialogue' && e.dialogueId === id));
      return m ? { kind: 'dialogue', unitId: unit.id, dialogueId: m } : null;
    },
  };
  const fams: Family[] = ['listen', 'speak', 'build', 'talk'];
  const removable = (e: Exercise, i: number) =>
    familyOf(e) && e.kind !== 'free_talk' && e.kind !== 'story_q' && !(e.kind === 'dialogue' && i === ex.length - 1) && !(e.kind === 'listen_pick' && ctx.fresh.includes(e.lexId)) && !(e.kind === 'speak' && ctx.fresh.includes(e.lexId));
  for (let round = 0; round < 12; round++) {
    const count = (f: Family) => ex.filter((e) => familyOf(e) === f).length;
    const n = ex.filter((e) => familyOf(e)).length || 1;
    const gap = (f: Family) => mix[f] * n - count(f); // > 0: under its share
    const under = [...fams].sort((a, b) => gap(b) - gap(a));
    if (gap(under[0]) < 0.75) break;
    if (ex.length < ctx.max) {
      const add = under.map((f) => (gap(f) >= 0.75 ? make[f]() : null)).find(Boolean);
      if (!add) break;
      ex.splice(tail(), 0, add);
    } else {
      const over = [...fams].sort((a, b) => gap(a) - gap(b))[0];
      let at = -1;
      for (let i = ex.length - 1; i >= 0; i--) if (familyOf(ex[i]) === over && removable(ex[i], i)) { at = i; break; }
      if (at < 0 || gap(over) > -0.75) break;
      ex.splice(at, 1);
    }
  }
  // hard cap: drop combination listening first, then anything removable from the fullest family
  while (ex.length > ctx.max) {
    let at = ex.findIndex((e) => e.kind === 'combo_listen');
    if (at < 0) {
      const n = ex.filter((e) => familyOf(e)).length;
      const over = [...fams].sort((a, b) => ex.filter((e) => familyOf(e) === b).length / n - mix[b] - (ex.filter((e) => familyOf(e) === a).length / n - mix[a]))[0];
      at = ex.findLastIndex((e, i) => familyOf(e) === over && removable(e, i));
    }
    if (at < 0) break;
    ex.splice(at, 1);
  }
}

/** Lexeme id an exercise trains (for scheduling), if any. */
export function lexOf(e: Exercise): string | null {
  return 'lexId' in e ? e.lexId : null;
}

/**
 * After a failure, the item comes back in a DIFFERENT format (constrained / receptive),
 * so the retry is real retrieval and not pattern-matching on the same screen.
 */
/** A failed step comes back in another format; `known` = the words met so far (for picture choices). */
export function mutateForRetry(pack: Pack, e: Exercise, rng: Rng = Math.random, unitId?: string, known?: Set<string>): Exercise {
  const listenPick = (p: Pack, id: string, r: Rng) => listenPickKnown(p, id, r, known);
  if ('lexId' in e && lexMap(pack).get(e.lexId)?.pos === 'letter')
    return e.kind === 'listen_pick' ? (readIt(pack, e.lexId, rng) ?? e) : listenPick(pack, e.lexId, rng);
  // phonetics-first path: nothing is spelled from script letters, so retries use sound instead
  if (unitId && !spellsInScript(pack, unitId) && 'lexId' in e) {
    const l = lexMap(pack).get(e.lexId)!;
    if (e.kind === 'listen_pick') return { kind: 'speak', lexId: e.lexId, tag: firstForm(l).tag };
    if (e.kind === 'speak' || e.kind === 'tiles' || e.kind === 'cloze' || e.kind === 'article' || e.kind === 'read') return listenPick(pack, e.lexId, rng);
    if (e.kind === 'transform') return { kind: 'speak', lexId: e.lexId, tag: e.to };
  }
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
    case 'transform':
      // said the wrong form → build it from tiles (the ending is what matters)
      return { kind: 'tiles', lexId: e.lexId, tag: e.to };
    case 'story_q':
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

/** Every target-language text a lesson can play (for prefetching its audio). */
export function stepTexts(pack: Pack, steps: Step[]): string[] {
  const lex = lexMap(pack);
  const out: string[] = [];
  const forms = (id: string) => lex.get(id)?.forms.forEach((f) => out.push(f.say ?? f.text));
  for (const s of steps) {
    const unit = pack.units.find((u) => u.id === s.unitId);
    if ('lexId' in s) forms(s.lexId);
    if (s.kind === 'prime') s.lexIds.forEach(forms);
    if (s.kind === 'listen_pick') s.options.forEach(forms);
    if ((s.kind === 'combo_listen' || s.kind === 'combo_build') && unit?.combos[s.combo]) out.push(unit.combos[s.combo].text);
    if (s.kind === 'dialogue' && unit) {
      const d = s.dialogueId ? unit.mini_dialogues?.find((m) => m.id === s.dialogueId) : unit.dialogue;
      d?.nodes.forEach((n) => out.push(n.line, ...n.choices.flatMap((c) => [c.text, ...(c.recast ? [c.recast] : [])])));
    }
    if (s.kind === 'story' && unit?.story) unit.story.sentences.forEach((x) => out.push(x.text));
    if (s.kind === 'story_q' && unit?.story) out.push(unit.story.questions[s.q].text, ...unit.story.questions[s.q].answers);
    if (s.kind === 'free_talk' && unit?.prompts) out.push(unit.prompts[s.prompt].text, ...unit.prompts[s.prompt].models);
  }
  return out;
}
