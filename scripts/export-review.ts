// Writes the review export (every word, sentence, conversation line and reply) for each course:
// public/export/<lang>-review.csv and .json, published with the app at a fixed link.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pack } from '../src/content/schema';
import { reviewRows, toCsv, toJson } from '../src/engine/export';

const dir = join(import.meta.dirname, '../src/content/packs');
const out = join(import.meta.dirname, '../public/export');
mkdirSync(out, { recursive: true });
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const pack = Pack.parse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
  const rows = reviewRows(pack);
  writeFileSync(join(out, `${pack.target_language}-review.csv`), toCsv(rows));
  writeFileSync(join(out, `${pack.target_language}-review.json`), toJson(pack, rows));
  console.log(`${pack.target_language}: ${rows.length} review rows`);
}
