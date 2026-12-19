// Lists words whose emoji probably doesn't carry the meaning: candidates for a drawn picture
// (src/ui/pics.tsx, used as `"visual": "pic:<name>"`). Run: npx tsx scripts/audit-visuals.ts
import { Pack } from '../src/content/schema';
import { picName, sameUnitDuplicates, weakVisuals } from '../src/engine/visuals';
import { PIC_NAMES } from '../src/ui/pics';
import { rawPacks } from './load-packs';

const drawn = new Set(PIC_NAMES);
let problems = 0;
for (const [name, raw] of rawPacks()) {
  const pack = Pack.parse(raw);
  const pics = pack.lexicon.filter((l) => picName(l.visual));
  const unknown = pics.filter((l) => !drawn.has(picName(l.visual)!));
  const dups = sameUnitDuplicates(pack);
  const weak = weakVisuals(pack);
  console.log(`\n## ${name}  ${pics.length} drawn, ${weak.length} weak emoji, ${dups.length} same-unit duplicates`);
  for (const l of unknown) console.log(`  ✗ ${l.id}: no drawing called ${l.visual}`);
  for (const d of dups) console.log(`  ✗ ${d}`);
  for (const w of weak) console.log(`  · ${w.unit.padEnd(16)} ${w.visual.padEnd(6)} ${w.text} — ${w.en}  (${w.reasons.join(', ')})`);
  problems += unknown.length + dups.length;
}
if (problems) process.exit(1);
