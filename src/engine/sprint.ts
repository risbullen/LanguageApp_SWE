import type { Lexeme, Pack } from '../content/schema';
import { lexMap, singlePicture } from '../content/index';

export interface SprintSentence {
  text: string;
  visual: string;
  /** one clear picture for the word, if it has one */
  pic?: string;
  en?: string;
  /** easy phonetic spelling (non-Latin scripts) */
  phonetic?: string;
}

function fill(template: string, l: Lexeme): string | null {
  let ok = true;
  const out = template.replace(/\{(en:|ph:)?([a-z_]+)\}/g, (_, mod: string | undefined, key: string) => {
    if (key === 'v') return l.visual;
    if (key === 'gloss') return l.gloss ?? ((ok = false), '');
    if (key === 'article') return l.article ?? ((ok = false), '');
    const f = l.forms.find((x) => x.tag === key);
    if (!f) return (ok = false), '';
    // drop study notes like "(now)" from the English, and "· low tone" from the phonetic spelling
    if (mod === 'en:') return f.en ? f.en.replace(/\s*\([^)]*\)\s*$/, '') : ((ok = false), '');
    if (mod === 'ph:') return f.alt?.Phonetic ? f.alt.Phonetic.replace(/\s*·.*$/, '').replace(/\s*\([^)]*\)/g, '') : ((ok = false), '');
    return f.text;
  });
  return ok ? out : null;
}

/** Short sentences for a unit's speaking sprint: frames filled with its words, plus its phrases. */
export function sprintSentences(pack: Pack, unitId: string): SprintSentence[] {
  const unit = pack.units.find((u) => u.id === unitId);
  if (!unit) return [];
  const lex = lexMap(pack);
  const out: SprintSentence[] = [];
  for (const id of unit.lexicon_ids) {
    const l = lex.get(id);
    if (!l) continue;
    if (l.pos === 'phrase') {
      out.push({ text: l.forms[0].text, visual: l.visual, pic: singlePicture(l) ?? undefined, en: l.forms[0].en, phonetic: l.forms[0].alt?.Phonetic });
      continue;
    }
    const tags = new Set(l.forms.map((f) => f.tag));
    for (const fr of pack.sprint_frames) {
      if (!fr.needs.every((t) => tags.has(t))) continue;
      const text = fill(fr.text, l);
      const visual = fill(fr.visual, l);
      if (!text || !visual) continue;
      out.push({
        text,
        visual,
        pic: singlePicture(l) ?? undefined,
        en: fr.en ? (fill(fr.en, l) ?? undefined) : undefined,
        phonetic: fr.ph ? (fill(fr.ph, l) ?? undefined) : undefined,
      });
    }
  }
  // hand-written combinations: real sentences that put the unit's words together
  for (const c of unit.combos)
    if (c.text.split(/\s+/).length <= 8)
      out.push({ text: c.text, visual: '', en: c.en, phonetic: c.alt?.Phonetic });
  return out;
}
