// Loads every raw pack in src/content/packs (single files and pack folders) for Node scripts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemblePack } from '../src/content/assemble';

export const PACK_DIR = join(import.meta.dirname, '../src/content/packs');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function rawPacks(dir = PACK_DIR): [name: string, raw: unknown][] {
  const out: [string, unknown][] = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isFile() && e.name.endsWith('.json')) out.push([e.name, read(join(dir, e.name))]);
    else if (e.isDirectory() && existsSync(join(dir, e.name, 'pack.json'))) {
      const ud = join(dir, e.name, 'units');
      const units = existsSync(ud) ? readdirSync(ud).filter((f) => f.endsWith('.json')).map((f) => [f, read(join(ud, f))] as [string, never]) : [];
      out.push([`${e.name}/`, assemblePack(read(join(dir, e.name, 'pack.json')), units)]);
    }
  }
  return out;
}
