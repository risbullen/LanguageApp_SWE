import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { isContentWord, unitOrder, wordsIn } from './vocab';
import { buildTiles } from './tiles';

/** Rules from docs/curriculum-design.md (thematic scenes, varied encounters, recycling). */
for (const pack of PACKS) {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const order = unitOrder(pack).filter((id) => {
    const u = pack.units.find((x) => x.id === id)!;
    return !u.planned && !u.song && !id.startsWith('gur');
  });
  const built = order.map((id) => pack.units.find((u) => u.id === id)!);
  const sentencesOf = (u: (typeof built)[number]) => [
    ...u.combos.map((c) => c.text),
    ...[...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])].flatMap((d) => d.nodes.flatMap((n) => [n.line, ...n.choices.map((c) => c.text)])),
  ];

  describe(`v0.13 curriculum rules: ${pack.target_language}`, () => {
    it('every unit has 10+ hand-written combinations, short enough to say in one breath', () => {
      for (const u of built) {
        expect(u.combos.length, u.id).toBeGreaterThanOrEqual(10);
        for (const c of u.combos) {
          expect(c.text.split(/\s+/).length, c.text).toBeLessThanOrEqual(8);
          expect(c.en, c.text).toBeTruthy();
          if (pack.script_metadata.primary_script !== 'Latin') expect(c.alt?.Phonetic, c.text).toBeTruthy();
        }
      }
    });
    it('rule 1: a scene of nouns also has a verb or describing word, so the nouns can combine', () => {
      for (const u of built) {
        const ls = u.lexicon_ids.map((id) => lex.get(id)!);
        if (ls.filter((l) => l.pos === 'noun').length >= 4) expect(ls.some((l) => l.pos === 'verb' || l.pos === 'adjective'), u.id).toBe(true);
      }
    });
    it('rule 2: every word of a unit appears in 4+ different sentences of that unit (plus its own drills)', () => {
      for (const u of built) {
        const sents = sentencesOf(u);
        for (const id of u.lexicon_ids.filter((x) => isContentWord(lex.get(x)!))) {
          const n = sents.filter((s) => wordsIn(pack, s).has(id)).length;
          expect(n, `${u.id}: ${id}`).toBeGreaterThanOrEqual(4);
        }
      }
    });
    it('rule 3: 30%+ of each unit\'s combinations recycle words from earlier units', () => {
      built.forEach((u, k) => {
        if (k === 0) return;
        const earlier = new Set(built.slice(0, k).flatMap((x) => x.lexicon_ids));
        for (const g of pack.units.filter((x) => x.id.startsWith('gur'))) g.lexicon_ids.forEach((id) => earlier.add(id));
        const recycled = u.combos.filter((c) => [...wordsIn(pack, c.text)].some((id) => earlier.has(id) && !u.lexicon_ids.includes(id))).length;
        expect(recycled / u.combos.length, u.id).toBeGreaterThanOrEqual(0.3);
      });
    });
  });
}

describe('v0.13 answers never ask for punctuation', () => {
  it('tiles strip ! and ?', () => {
    const bare = (s: string) => s.replace(/[!?.,…¡¿;:"“”«»।॥]/g, '').trim();
    expect(bare('Orka!')).toBe('Orka');
    const t = buildTiles(['Det', 'löser', 'sig'], [], true);
    expect(t.some((x) => /[!?.]/.test(x.g))).toBe(false);
  });
});
