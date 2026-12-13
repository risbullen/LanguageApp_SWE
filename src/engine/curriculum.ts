import type { Dialogue, Lexeme, Pack, Unit } from '../content/schema';
import { tokens } from './vocab';

/**
 * Closed-loop curriculum checks (v0.14): every word a learner hears or says on the main path
 * must have been taught by then. "Taught" = a form, an `also` inflection or the article of a
 * lexeme in this unit or an earlier one, plus the pack's proper nouns and character names.
 * Language-neutral: works on any script the tokenizer splits (\p{L}\p{M}).
 */

const words = (s: string) => tokens(s.replace(/…/g, ' ')).filter((t) => /[\p{L}\p{N}]/u.test(t));

/** Main-path units in order (the levelled courses; not "extra" practice or mini-courses). */
export function pathUnits(pack: Pack): Unit[] {
  const levels = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
  const byId = new Map(pack.units.map((u) => [u.id, u]));
  const out: Unit[] = [];
  for (const lv of levels)
    for (const c of pack.courses.filter((x) => x.level === lv))
      for (const id of c.unit_ids) {
        const u = byId.get(id);
        if (u && !u.planned && !out.includes(u)) out.push(u);
      }
  return out;
}

export function lexTokens(l: Lexeme): Set<string> {
  const ts = new Set<string>();
  for (const f of l.forms) for (const t of words(f.text)) ts.add(t);
  for (const a of l.also ?? []) for (const t of words(a)) ts.add(t);
  if (l.article) ts.add(l.article.toLowerCase());
  return ts;
}

function baseTokens(pack: Pack): Set<string> {
  const ts = new Set<string>();
  for (const n of [...pack.proper_nouns, ...Object.values(pack.characters)]) for (const t of words(n)) ts.add(t);
  return ts;
}

/**
 * Runtime guard: words in a conversation the learner hasn't been taught yet, given the lexemes
 * they know (introduced + this lesson's new ones). Empty = safe to offer.
 * Conversations never introduce vocabulary.
 */
export function dialogueUnknown(pack: Pack, d: Dialogue, knownLexIds: Iterable<string>): string[] {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const known = baseTokens(pack);
  for (const id of knownLexIds) {
    const l = lex.get(id);
    if (l) for (const t of lexTokens(l)) known.add(t);
  }
  return [...new Set(dialogueTexts(d).flatMap((t) => words(t)).filter((t) => !known.has(t)))];
}

/**
 * Lexemes a learner is expected to know before starting a unit: the main-path units before it,
 * or, for Extra practice and mini-courses, the whole main path (plus a mini's `requires`).
 */
export function assumedKnown(pack: Pack, unitId: string): string[] {
  const path = pathUnits(pack);
  const at = path.findIndex((u) => u.id === unitId);
  if (at >= 0) return [...new Set(path.slice(0, at).flatMap((u) => u.lexicon_ids))];
  const extras = extraUnits(pack);
  const j = extras.findIndex((u) => u.id === unitId);
  const before = [...path, ...(j >= 0 ? extras.slice(0, j) : [])];
  return [...new Set(before.flatMap((u) => u.lexicon_ids))];
}

/** Tokens known after finishing main-path unit `index` (0-based). */
export function knownTokensUpTo(pack: Pack, index: number): Set<string> {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const known = baseTokens(pack);
  for (const u of pathUnits(pack).slice(0, index + 1))
    for (const id of u.lexicon_ids) for (const t of lexTokens(lex.get(id)!)) known.add(t);
  return known;
}

/** The ramp row for main-path unit `index` (0-based): max turns and words per line. */
export function rampFor(pack: Pack, index: number): { turns: number; words: number } | undefined {
  return pack.dialogue_ramp.find((r) => index + 1 <= r.upto);
}

export const dialogueTexts = (d: Dialogue) =>
  d.nodes.flatMap((n) => [n.line, ...n.choices.flatMap((c) => [c.text, ...(c.recast ? [c.recast] : [])])]);

/** Everything the learner hears or says in a unit, with where it comes from (mini-courses checked separately). */
export function unitTexts(u: Unit): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  const add = (where: string, text: string) => out.push({ where, text });
  for (const c of u.combos) add('combo', c.text);
  for (const ex of u.tip_examples ?? []) add('tip', ex[0]);
  if (u.dialogue) for (const t of dialogueTexts(u.dialogue)) add('capstone', t);
  if (u.story) {
    add('story title', u.story.title);
    for (const s of u.story.sentences) add('story', s.text);
    for (const q of u.story.questions) {
      add('question', q.text);
      for (const a of q.answers) add('answer', a);
    }
  }
  for (const p of u.prompts ?? []) {
    add('prompt', p.text);
    for (const m of p.models) add('model answer', m);
  }
  return out;
}

export type Untaught = { unit: string; where: string; text: string; words: string[] };

/** Extra-practice units in course order (they build on the whole main path, and on each other). */
export function extraUnits(pack: Pack): Unit[] {
  const byId = new Map(pack.units.map((u) => [u.id, u]));
  return pack.courses
    .filter((c) => c.level === 'extra')
    .flatMap((c) => c.unit_ids.map((id) => byId.get(id)!))
    .filter((u) => u && !u.planned);
}

/** Mini-course units (each builds on the main path only). Songs are fixed lyrics and are skipped. */
export function miniUnits(pack: Pack): Unit[] {
  const byId = new Map(pack.units.map((u) => [u.id, u]));
  return pack.courses
    .filter((c) => c.level === 'mini')
    .flatMap((c) => c.unit_ids.map((id) => byId.get(id)!))
    .filter((u) => u && !u.planned && !u.song);
}

/**
 * Every untaught word in Extra practice and mini-courses. Extra unit k may use the main path,
 * Extra units before it and its own words; a mini-course the main path and its own words.
 * Short conversations inside them: the same, but only the unit words they `require`.
 */
export function untaughtOffPath(pack: Pack): Untaught[] {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const out: Untaught[] = [];
  const path = pathUnits(pack);
  const pathKnown = path.length ? knownTokensUpTo(pack, path.length - 1) : baseTokens(pack);
  const add = (k: Set<string>, ids: string[]) => {
    for (const id of ids) {
      const l = lex.get(id);
      if (l) for (const t of lexTokens(l)) k.add(t);
    }
  };
  const checkUnit = (u: Unit, before: string[]) => {
    const base = new Set(pathKnown);
    add(base, before);
    const own = new Set(base);
    add(own, u.lexicon_ids);
    const check = (where: string, text: string, k: Set<string>) => {
      const bad = words(text).filter((t) => !k.has(t));
      if (bad.length) out.push({ unit: u.id, where, text, words: bad });
    };
    for (const { where, text } of unitTexts(u)) check(where, text, own);
    for (const m of u.mini_dialogues ?? []) {
      const k = new Set(base);
      add(k, m.requires);
      for (const t of dialogueTexts(m)) check(m.id, t, k);
    }
  };
  // a script course (letters, sounds, words to read) teaches reading, not vocabulary: not checked
  const letters = new Set(pack.lexicon.filter((l) => l.pos === 'letter').map((l) => l.id));
  const scriptCourse = new Set(
    pack.courses.filter((c) => c.unit_ids.some((id) => pack.units.find((u) => u.id === id)?.lexicon_ids.some((l) => letters.has(l)))).flatMap((c) => c.unit_ids),
  );
  const extras = extraUnits(pack).filter((u) => !scriptCourse.has(u.id));
  extras.forEach((u, j) => checkUnit(u, extras.slice(0, j).flatMap((x) => x.lexicon_ids)));
  for (const u of miniUnits(pack)) checkUnit(u, []);
  return out;
}

/** Every untaught word on the main path. Empty = closed loop. */
export function untaught(pack: Pack): Untaught[] {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const out: Untaught[] = [];
  const path = pathUnits(pack);
  path.forEach((u, i) => {
    const known = knownTokensUpTo(pack, i);
    const before = i > 0 ? knownTokensUpTo(pack, i - 1) : baseTokens(pack);
    const check = (where: string, text: string, k: Set<string>) => {
      const bad = words(text).filter((t) => !k.has(t));
      if (bad.length) out.push({ unit: u.id, where, text, words: bad });
    };
    for (const { where, text } of unitTexts(u)) check(where, text, known);
    // short conversations come mid-unit: earlier units plus only the words they require
    for (const m of u.mini_dialogues ?? []) {
      const k = new Set(before);
      for (const id of m.requires) for (const t of lexTokens(lex.get(id)!)) k.add(t);
      for (const t of dialogueTexts(m)) check(m.id, t, k);
    }
  });
  return out;
}

/** Ramp breaches: too many turns or too long a line for the unit's position. */
export function rampBreaches(pack: Pack): string[] {
  const out: string[] = [];
  pathUnits(pack).forEach((u, i) => {
    const r = rampFor(pack, i);
    if (!r) return;
    for (const d of [...(u.dialogue ? [{ id: 'capstone', ...u.dialogue }] : []), ...(u.mini_dialogues ?? [])]) {
      if (d.nodes.length > r.turns) out.push(`${u.id}/${d.id}: ${d.nodes.length} turns > ${r.turns}`);
      for (const t of dialogueTexts(d)) if (words(t).length > r.words) out.push(`${u.id}/${d.id}: ${words(t).length} words > ${r.words}: ${t}`);
    }
  });
  return out;
}

/** Word count of a story (for the 100–150 word check). */
export const storyWords = (u: Unit) => (u.story ? u.story.sentences.reduce((n, s) => n + words(s.text).length, 0) : 0);
