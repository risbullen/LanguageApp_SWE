/**
 * A pack can be one JSON file, or a folder: `pack.json` (meta + courses) plus one file per unit
 * in `units/` ({ unit, lexicon } or { units, lexicon }), sorted by file name.
 * This builds the single raw pack object the schema parses, so the engine never sees the split.
 */
type Raw = Record<string, unknown> & { lexicon?: unknown[]; units?: unknown[] };
type UnitFile = { unit?: unknown; units?: unknown[]; lexicon?: unknown[] };

export function assemblePack(meta: Raw, unitFiles: [name: string, data: UnitFile][]): Raw {
  const lexicon: unknown[] = [...(meta.lexicon ?? [])];
  const units: unknown[] = [...(meta.units ?? [])];
  for (const [, f] of [...unitFiles].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (f.unit) units.push(f.unit);
    units.push(...(f.units ?? []));
    lexicon.push(...(f.lexicon ?? []));
  }
  return { ...meta, lexicon, units };
}
