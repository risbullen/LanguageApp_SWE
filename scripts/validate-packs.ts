// Fails the build if any language pack does not match the schema.
import { Pack } from '../src/content/schema';
import { rawPacks } from './load-packs';

let failed = false;
for (const [file, raw] of rawPacks()) {
  const res = Pack.safeParse(raw);
  if (res.success) console.log(`✓ ${file}: ${res.data.lexicon.length} words, ${res.data.units.length} units`);
  else {
    failed = true;
    console.error(`✗ ${file}`);
    for (const i of res.error.issues) console.error(`   ${i.path.join('.')}: ${i.message}`);
  }
}
process.exit(failed ? 1 : 0);
