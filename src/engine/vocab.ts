import type { Lexeme, Pack, Unit } from '../content/schema';

/**
 * Which taught words a sentence uses. A word counts when one of its forms' content tokens
 * appears in the sentence (so "Kaffet är varmt" uses kaffe and varm; "ਉਸ ਨੇ ਚਾਹ ਪੀਤੀ" uses ਚਾਹ).
 * Tokens shared by many words' forms (ਉਹ, ਹੈ, ਨੇ, ਮੇਰਾ, jag, är…) say nothing and are ignored.
 */
export const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

const cache = new WeakMap<Pack, Map<string, string[]>>();

/**
 * token → lexeme ids. A token that is a whole form by itself (kaffe, ਚਾਹ, koppar) belongs to
 * that word only. Other tokens of longer forms (verb phrases, set phrases) count for their word
 * unless they're shared by 3+ words (ਉਹ, ਹੈ, jag, är…). Lexemes can list extra inflections in `also`.
 */
function index(pack: Pack): Map<string, string[]> {
  let m = cache.get(pack);
  if (m) return m;
  const strong = new Map<string, Set<string>>();
  const weak = new Map<string, Set<string>>();
  const put = (map: Map<string, Set<string>>, t: string, id: string) => {
    if (!map.has(t)) map.set(t, new Set());
    map.get(t)!.add(id);
  };
  for (const l of pack.lexicon) {
    for (const f of l.forms) {
      const ts = tokens(f.text);
      if (ts.length === 1) put(strong, ts[0], l.id);
      else for (const t of ts) put(weak, t, l.id);
    }
    for (const a of l.also ?? []) for (const t of tokens(a)) put(strong, t, l.id);
  }
  m = new Map<string, string[]>();
  for (const [t, ids] of strong) m.set(t, [...ids]);
  for (const [t, ids] of weak) if (!m.has(t) && ids.size < 3) m.set(t, [...ids]);
  cache.set(pack, m);
  return m;
}

/** Lexeme ids a sentence uses. */
export function wordsIn(pack: Pack, sentence: string): Set<string> {
  const idx = index(pack);
  const out = new Set<string>();
  for (const t of tokens(sentence)) for (const id of idx.get(t) ?? []) out.add(id);
  return out;
}

/** A content word (noun, verb, describing word) rather than a whole phrase or a letter. */
export const isContentWord = (l: Lexeme) => l.pos !== 'phrase' && l.pos !== 'letter';

/** Units in learning order: the tracks first (A0 → C1), then the mini-courses. */
export function unitOrder(pack: Pack): string[] {
  const levels = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'extra', 'mini'];
  const seen: string[] = [];
  for (const lv of levels)
    for (const c of pack.courses.filter((x) => x.level === lv)) for (const id of c.unit_ids) if (!seen.includes(id)) seen.push(id);
  return seen;
}

/**
 * Combination sentences of a unit the learner can take on now. To build: every unit word in it is known.
 * To listen: at least one known unit word and at most one new one (heard in context, like real life).
 */
/** Every word (token) a learner who knows these lexemes has met: their forms, `also` and article, plus names. */
export function knownTokens(pack: Pack, known: Iterable<string>): Set<string> {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const out = new Set<string>();
  const add = (s: string) => tokens(s.replace(/…/g, ' ')).forEach((t) => out.add(t));
  for (const n of [...pack.proper_nouns, ...Object.values(pack.characters)]) add(n);
  for (const id of known) {
    const l = lex.get(id);
    if (!l) continue;
    l.forms.forEach((f) => add(f.text));
    (l.also ?? []).forEach(add);
    if (l.article) out.add(l.article.toLowerCase());
  }
  return out;
}

/** Words of a text the learner hasn't met yet (empty = safe to show or test). */
export function unknownWords(text: string, known: Set<string>): string[] {
  return tokens(text.replace(/…/g, ' ')).filter((t) => /[\p{L}\p{N}]/u.test(t) && !known.has(t));
}

/**
 * Combination sentences a lesson can use: at least one of the unit's own words, and every word
 * already met (v0.16: not even one new word in a sentence to hear; a sentence never teaches).
 * (`mode` is kept for callers; both modes now need every word known.)
 */
export function usableCombos(pack: Pack, unit: Unit, known: Set<string>, mode: 'build' | 'listen' = 'build'): number[] {
  void mode;
  const own = new Set(unit.lexicon_ids);
  const tok = knownTokens(pack, known);
  return unit.combos
    .map((c, i) => [c, i] as const)
    .filter(([c]) => {
      const used = [...wordsIn(pack, c.text)].filter((id) => own.has(id));
      return used.length > 0 && used.every((id) => known.has(id)) && unknownWords(c.text, tok).length === 0;
    })
    .map(([, i]) => i);
}
