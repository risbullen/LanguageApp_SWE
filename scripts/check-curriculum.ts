// Prints the difficulty curve of each pack's main path and fails if any word is used before it's taught.
// Usage: npx tsx scripts/check-curriculum.ts
import { Pack } from '../src/content/schema';
import { knownTokensUpTo, pathUnits, rampBreaches, rampFor, storyWords, untaught, untaughtOffPath } from '../src/engine/curriculum';
import { rawPacks } from './load-packs';

let failed = false;
for (const [name, raw] of rawPacks()) {
  const pack = Pack.parse(raw);
  if (!pack.dialogue_ramp.length) {
    console.log(`– ${name}: no dialogue_ramp, closed-loop check not enabled yet\n`);
    continue;
  }
  console.log(`${name} main path`);
  console.log('unit  id                 new  known  turns  ramp     longest  story');
  pathUnits(pack).forEach((u, i) => {
    const r = rampFor(pack, i);
    const ds = [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])];
    const longest = Math.max(0, ...ds.flatMap((d) => d.nodes.flatMap((n) => [n.line, ...n.choices.map((c) => c.text)])).map((t) => t.split(/\s+/).length));
    const cols = [
      `U${i + 1}`.padEnd(6),
      u.id.padEnd(19),
      String(u.lexicon_ids.length).padStart(3),
      String(knownTokensUpTo(pack, i).size).padStart(7),
      String(u.dialogue?.nodes.length ?? 0).padStart(7),
      `  ${r ? `${r.turns}t/${r.words}w` : '–'}`.padEnd(9),
      String(longest).padStart(7),
      u.story ? `  ${u.story.kind} ${storyWords(u)}w` : '',
    ];
    console.log(cols.join(''));
  });
  const bad = untaught(pack);
  const off = untaughtOffPath(pack);
  const ramp = rampBreaches(pack);
  for (const b of [...bad, ...off]) console.error(`✗ ${b.unit} ${b.where}: untaught ${b.words.join(', ')} in “${b.text}”`);
  for (const r of ramp) console.error(`✗ ramp ${r}`);
  console.log(`${bad.length} untaught, ${ramp.length} ramp breaches; extra practice & mini-courses: ${off.length} untaught\n`);
  if (bad.length || off.length || ramp.length) failed = true;
}
process.exit(failed ? 1 : 0);
