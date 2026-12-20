/**
 * Fills in the easy phonetic spelling (alt.Phonetic) for every Gurmukhi text in the Punjabi pack's unit files:
 * word forms, combos, tip examples, conversation lines and replies, stories and prompts.
 * Hand-written spellings are kept; run it again after editing content. Fix words it spells wrong in
 * EXCEPTIONS in src/content/translit.ts.
 *   npx tsx scripts/fill-phonetic.ts
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isGurmukhi, toPhonetic } from '../src/content/translit';

const dir = fileURLToPath(new URL('../src/content/packs/pa/units/', import.meta.url));
type Alt = { alt?: Record<string, string> };
let added = 0;
const fill = (o: { text?: string; line?: string } & Alt | undefined, text = o?.text ?? o?.line) => {
  if (!o || !text || !isGurmukhi(text) || o.alt?.Phonetic) return;
  o.alt = { ...o.alt, Phonetic: toPhonetic(text) };
  added++;
};

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const data = JSON.parse(readFileSync(dir + file, 'utf8'));
  for (const l of data.lexicon ?? []) for (const f of l.forms) fill(f);
  for (const u of [data.unit, ...(data.units ?? [])].filter(Boolean)) {
    if (u.song) continue; // songs keep their own spellings
    for (const c of u.combos ?? []) fill(c);
    for (const ex of u.tip_examples ?? []) if (ex.length === 2 && isGurmukhi(ex[0])) (ex.push(toPhonetic(ex[0])), added++);
    for (const d of [u.dialogue, ...(u.mini_dialogues ?? [])].filter(Boolean))
      for (const n of d.nodes) {
        fill(n);
        for (const c of n.choices) {
          fill(c);
          // the partner's corrective recast
          if (c.recast && isGurmukhi(c.recast) && !c.recast_alt?.Phonetic) (c.recast_alt = { ...c.recast_alt, Phonetic: toPhonetic(c.recast) }), added++;
        }
      }
    for (const s of u.story?.sentences ?? []) fill(s);
    if (u.story && isGurmukhi(u.story.title) && !u.story.title_alt?.Phonetic) (u.story.title_alt = { ...u.story.title_alt, Phonetic: toPhonetic(u.story.title) }), added++;
    for (const q of u.story?.questions ?? []) fill(q);
    for (const p of u.prompts ?? []) fill(p);
  }
  writeFileSync(dir + file, JSON.stringify(data, null, 2) + '\n');
}
console.log(`added ${added} phonetic spellings`);
