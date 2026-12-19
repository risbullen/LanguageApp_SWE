import type { Pack } from '../content/schema';

import { picName } from '../content/pic';
export { picName, PIC_PREFIX } from '../content/pic';

const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemeCount = (s: string) => [...seg.segment(s)].length;

export interface WeakVisual {
  id: string;
  unit: string;
  text: string;
  en: string;
  visual: string;
  reasons: string[];
}

/**
 * Words whose picture probably doesn't carry the meaning: the same emoji as another word,
 * a row of emojis (a rebus to decode), or a lone emoji standing for a whole phrase.
 */
export function weakVisuals(pack: Pack): WeakVisual[] {
  const unitOf = new Map<string, string>();
  for (const u of pack.units) for (const id of u.lexicon_ids) if (!unitOf.has(id)) unitOf.set(id, u.id);
  const uses = new Map<string, number>();
  for (const l of pack.lexicon) uses.set(l.visual, (uses.get(l.visual) ?? 0) + 1);
  const out: WeakVisual[] = [];
  for (const l of pack.lexicon) {
    if (l.pos === 'letter' || picName(l.visual)) continue;
    const reasons: string[] = [];
    const n = graphemeCount(l.visual.trim());
    if ((uses.get(l.visual) ?? 0) > 1) reasons.push(`shared ×${uses.get(l.visual)}`);
    if (n > 1) reasons.push(`${n} emojis`);
    if (l.pos === 'phrase' || l.pos === 'particle' || l.pos === 'pronoun') reasons.push(l.pos);
    if (reasons.length >= 2 || reasons.some((r) => r.startsWith('shared')))
      out.push({ id: l.id, unit: unitOf.get(l.id) ?? '', text: l.forms[0].text, en: l.forms[0].en ?? l.gloss ?? '', visual: l.visual, reasons });
  }
  return out;
}

/** Pictures used by two words of the same unit (a listen-and-pick grid can't tell them apart). */
export function sameUnitDuplicates(pack: Pack): string[] {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const out: string[] = [];
  for (const u of pack.units) {
    const seen = new Map<string, string>();
    for (const id of u.lexicon_ids) {
      const l = lex.get(id);
      if (!l || l.pos === 'letter') continue;
      const other = seen.get(l.visual);
      if (other) out.push(`${u.id}: ${other} and ${id} share ${l.visual}`);
      else seen.set(l.visual, id);
    }
  }
  return out;
}
