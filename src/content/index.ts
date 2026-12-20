import { Pack, type Lexeme, type Form, type ScriptId } from './schema';
import { assemblePack } from './assemble';
import { appConfig } from '../config/app';
import { isGurmukhi, toPhonetic } from './translit';
import svMeta from './packs/sv/pack.json';
import paMeta from './packs/pa/pack.json';

const svUnits = import.meta.glob<{ default: object }>('./packs/sv/units/*.json', { eager: true });
const sv = assemblePack(svMeta, Object.entries(svUnits).map(([name, m]) => [name, m.default]));
const paUnits = import.meta.glob<{ default: object }>('./packs/pa/units/*.json', { eager: true });
const pa = assemblePack(paMeta, Object.entries(paUnits).map(([name, m]) => [name, m.default]));

/** The language packs this build includes (appConfig.enabledPacks; both by default). */
export const PACKS: Pack[] = [Pack.parse(sv), Pack.parse(pa)].filter((p) =>
  appConfig.enabledPacks.includes(p.target_language as (typeof appConfig.enabledPacks)[number]),
);

export function getPack(id: string): Pack {
  return PACKS.find((p) => p.pack_id === id) ?? PACKS[0];
}

export function lexMap(pack: Pack): Map<string, Lexeme> {
  return new Map(pack.lexicon.map((l) => [l.id, l]));
}

/** Text of a form (or anything with text/alt) in the chosen script. */
export function inScript(f: { text: string; alt?: Form['alt'] }, script: ScriptId, primary: ScriptId): string {
  if (script === primary) return f.text;
  return f.alt?.[script as 'Latin'] ?? f.text;
}

/** Phonetic-first: the pack's own script is not Latin, but the learner reads the easy Latin spelling (Gurmukhi small underneath). */
export function phoneticFirst(pack: Pack, script: ScriptId): boolean {
  return pack.script_metadata.primary_script !== 'Latin' && script === 'Latin';
}

const phonCache = new WeakMap<Pack, Map<string, string>>();
/** Every hand-checked spelling in the pack (alt.Phonetic, tip examples), by its target text. */
function phoneticIndex(pack: Pack): Map<string, string> {
  let m = phonCache.get(pack);
  if (m) return m;
  const idx = new Map<string, string>();
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) {
      // tip example: [target, English, phonetic]
      if (o.length === 3 && o.every((x) => typeof x === 'string') && isGurmukhi(o[0]) && !isGurmukhi(o[2])) idx.set(o[0], o[2]);
      o.forEach(walk);
    } else if (o && typeof o === 'object') {
      const r = o as { text?: unknown; line?: unknown; alt?: { Phonetic?: string } };
      const t = typeof r.text === 'string' ? r.text : typeof r.line === 'string' ? r.line : undefined;
      const ph = r.alt?.Phonetic;
      // letters keep their "ka (kakka)" style hint out of running text
      if (t && ph && !idx.has(t) && !(o as { tag?: string }).tag?.startsWith('letter')) idx.set(t, ph);
      Object.values(o).forEach(walk);
    }
  };
  walk(pack.units);
  walk(pack.lexicon);
  phonCache.set(pack, (m = idx));
  return m;
}

/** The easy spelling of a target-language text: the pack's own when it has one, else spelled by rule. */
export function phoneticOf(pack: Pack, text: string): string {
  if (!isGurmukhi(text)) return text;
  const own = phoneticIndex(pack).get(text.trim());
  if (own) return own;
  // a leading/trailing punctuation or a single word inside a sentence: spell it by rule
  return toPhonetic(text);
}

/** A unit of a script course (letters, vowel signs, first words to read): always shown in the pack's own script. */
export function isScriptUnit(pack: Pack, unitId: string): boolean {
  const course = pack.courses.find((c) => c.unit_ids.includes(unitId));
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  return !!course?.unit_ids.some((id) => pack.units.find((u) => u.id === id)?.lexicon_ids.some((l) => lex.get(l)?.pos === 'letter'));
}

/** The language's name as the learner reads it (ਪੰਜਾਬੀ → Punjabi when spelling comes first). */
export function languageName(pack: Pack, script: ScriptId): string {
  return phoneticFirst(pack, script) ? phoneticOf(pack, pack.name) : pack.name;
}

/** English text with target-language words in it (tips, feedback): those words spelled phonetically. */
export function mixedPhonetic(pack: Pack, text: string): string {
  return text.replace(/[\u0A00-\u0A7F][\u0A00-\u0A7F\s।?!,]*[\u0A00-\u0A7F।?!]?/g, (run) => {
    const lead = run.match(/^\s*/)![0];
    const trail = run.match(/\s*$/)![0];
    return lead + phoneticOf(pack, run.trim()) + trail;
  });
}

export function formVisual(pack: Pack, lex: Lexeme, tag: string): string {
  return (pack.form_visuals[tag] ?? '{v}').split('{v}').join(lex.visual);
}

/** The text the voice reads for a form. */
export const sayOf = (f: { text: string; say?: string }) => f.say ?? f.text;

/** One picture for a word: its emoji if it's a single picture and not just the word in its own script. */
export function singlePicture(lex: Lexeme): string | null {
  const v = lex.visual.trim();
  if (/^pic:[a-z0-9-]+$/.test(v)) return v; // a drawing (src/ui/pics.tsx)
  if (!v || lex.pos === 'letter' || lex.forms.some((f) => f.text === v)) return null;
  if (/\p{L}/u.test(v)) return null; // script, not a picture
  return graphemes(v).length === 1 ? v : null;
}

/** Split text into user-perceived characters (keeps Gurmukhi akhar+matra together). */
export function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Seg) return [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  return Array.from(text);
}

/** Stable id for the audio of a specific form — used as key for user recordings. */
export const audioId = (lexId: string, tag: string) => `${lexId}.${tag}`;
