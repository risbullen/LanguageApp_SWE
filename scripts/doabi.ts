/**
 * v0.18: Punjabi course text from textbook (Majhi-leaning) to everyday spoken Doabi (Jalandhar,
 * Hoshiarpur, Kapurthala, diaspora). Kept in the repo so the rules are documented; it is idempotent.
 *
 *   npx tsx scripts/doabi.ts            rewrite the unit files, print a report
 *   npx tsx scripts/doabi.ts --dry      report only
 *
 * Rules (whole words only):
 *   ਹੈ → ਆ, ਹਨ → ਨੇ, ਹੈਂ → ਆਂ
 *   ਹਾਂ → ਆਂ when it is the copula ("I am"), never "yes" (sentence-initial ਹਾਂ, ਜੀ ਹਾਂ stay)
 *   ਹੋ → ਓ when it is the copula at the end of a clause ("tusi kitthon o?"); ਹੋ ਗਿਆ stays
 *   ਕਿਵੇਂ → ਕਿੱਦਾਂ; "ਤੁਸੀਂ ਕਿੱਦਾਂ ਓ?" → "ਤੁਸੀਂ ਕਿੱਦਾਂ?"
 *   ਇਸ ਦਾ/ਦੀ/ਦੇ/ਨੂੰ → ਇਹਦਾ/ਇਹਦੀ/ਇਹਦੇ/ਇਹਨੂੰ; ਉਸ ਦਾ/ਦੀ/ਦੇ/ਨੂੰ/ਨੇ → ਉਹਦਾ/ਉਹਦੀ/ਉਹਦੇ/ਉਹਨੂੰ/ਉਹਨੇ
 *   ਹੋਵੇਗਾ/ਹੋਵੇਗੀ → ਹੋਊਗਾ/ਹੋਊਗੀ
 * The same rules run on the hand-checked phonetic spelling next to each line; if both sides don't
 * change in step, the spelling is dropped and re-made by scripts/fill-phonetic.ts.
 *
 * Not converted: the news story of unit 16 (formal register on purpose), songs, sound pairs, the
 * Gurmukhi script course, and English text (tips and notes are edited by hand).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../src/content/packs/pa/units/', import.meta.url));
const dry = process.argv.includes('--dry');
const SKIP_FILES = new Set(['80-gurmukhi.json', '85-geet.json']);
const NEWS_UNIT = 'pa16_khabar';

const G = '\\u0A00-\\u0A7F';
const w = (s: string) => `(?<![${G}])${s}(?![${G}])`;
// Latin side: word boundaries that also respect the grave-accented letters
const L = "a-zàèìòùA-Z'";
const lw = (s: string) => `(?<![${L}])${s}(?![${L}])`;

type Rule = { name: string; g: [RegExp, string]; p: [RegExp, string] };
const R = (name: string, g: string, gTo: string, p: string, pTo: string): Rule => ({
  name,
  g: [new RegExp(g, 'gu'), gTo],
  p: [new RegExp(p, 'giu'), pTo],
});

const RULES: Rule[] = [
  R('ਕਿਵੇਂ→ਕਿੱਦਾਂ', w('ਕਿਵੇਂ'), 'ਕਿੱਦਾਂ', lw('kiven'), 'kiddaan'),
  R('ਇਸ ਦਾ→ਇਹਦਾ', w('ਇਸ (ਦਾ|ਦੀ|ਦੇ|ਨੂੰ)'), 'ਇਹ$1', lw('is (daa|di|de|nu)'), 'eh$1'),
  R('ਉਸ ਦਾ→ਉਹਦਾ', w('ਉਸ (ਦਾ|ਦੀ|ਦੇ|ਨੂੰ|ਨੇ)'), 'ਉਹ$1', lw('us (daa|di|de|nu|ne)'), 'oh$1'),
  R('ਹੋਵੇਗਾ→ਹੋਊਗਾ', w('ਹੋਵੇ(ਗਾ|ਗੀ)'), 'ਹੋਊ$1', lw('hove(gaa|gi)'), 'hou$1'),
  R('ਹੈਂ→ਆਂ', w('ਹੈਂ'), 'ਆਂ', lw('hain'), 'aan'),
  R('ਹੈ→ਆ', w('ਹੈ'), 'ਆ', lw('hai'), 'aa'),
  R('ਹਨ→ਨੇ', w('ਹਨ'), 'ਨੇ', lw('han'), 'ne'),
  // copula ਹਾਂ: right after a word (a single space, no punctuation), and not "ਜੀ ਹਾਂ" (yes)
  R('ਹਾਂ→ਆਂ', `(?<=[${G}] )(?<!ਜੀ )ਹਾਂ(?![${G}])`, 'ਆਂ', `(?<=[${L}] )(?<!ji )haan(?![${L}])`, 'aan'),
  // copula ਹੋ at the end of a clause (before punctuation, the end, or ਜੀ)
  R('ਹੋ→ਓ', `(?<=[${G}] )ਹੋ(?=\\s*([?.!,।]|$| ਜੀ(?![${G}])))`, 'ਓ', `(?<=[${L}] )ho(?=\\s*([?.!,।]|$| ji(?![${L}])))`, 'o'),
  R('ਕਿੱਦਾਂ ਓ?→ਕਿੱਦਾਂ?', 'ਤੁਸੀਂ ਕਿੱਦਾਂ ਓ\\?', 'ਤੁਸੀਂ ਕਿੱਦਾਂ?', `(tusi|tusin) kiddaan o\\?`, '$1 kiddaan?'),
];

const count = (re: RegExp, s: string) => (s.match(new RegExp(re.source, re.flags)) ?? []).length;

const stats: Record<string, number> = {};
const samples: [string, string][] = [];
let changedLines = 0;
let respelled = 0;

/** Convert one Gurmukhi string; returns the new text and, if given, the phonetic converted in step (or null). */
function convert(text: string, phonetic?: string): { text: string; phonetic: string | null | undefined } {
  let t = text;
  let p = phonetic;
  let inStep = true;
  for (const r of RULES) {
    const n = count(r.g[0], t);
    if (!n) continue;
    stats[r.name] = (stats[r.name] ?? 0) + n;
    t = t.replace(r.g[0], r.g[1]);
    if (p !== undefined) {
      if (count(r.p[0], p) === n) p = p.replace(r.p[0], r.p[1]);
      else inStep = false;
    }
  }
  if (t !== text) {
    changedLines++;
    if (samples.length < 400) samples.push([text, t]);
  }
  return { text: t, phonetic: phonetic === undefined ? undefined : inStep ? p! : null };
}

const isG = (s: unknown): s is string => typeof s === 'string' && new RegExp(`[${G}]`, 'u').test(s);

type Obj = Record<string, unknown>;
/** Text-bearing object (form, combo, line, choice, story sentence, question, prompt). */
function convertNode(o: Obj) {
  for (const key of ['text', 'line'] as const) {
    if (!isG(o[key])) continue;
    const alt = o.alt as Record<string, string> | undefined;
    const r = convert(o[key] as string, alt?.Phonetic);
    o[key] = r.text;
    if (alt && r.phonetic === null) {
      delete alt.Phonetic;
      respelled++;
      if (!Object.keys(alt).length) delete o.alt;
    } else if (alt && r.phonetic != null) alt.Phonetic = r.phonetic;
  }
  if (isG(o.recast)) {
    const ra = o.recast_alt as Record<string, string> | undefined;
    const r = convert(o.recast as string, ra?.Phonetic);
    o.recast = r.text;
    if (ra && r.phonetic === null) delete o.recast_alt;
    else if (ra && r.phonetic != null) ra.Phonetic = r.phonetic;
  }
  // quoted target text inside feedback ("Say it with ji: ਹਾਂ ਜੀ")
  if (isG(o.feedback)) o.feedback = convert(o.feedback as string).text;
  for (const key of ['also', 'models'] as const) if (Array.isArray(o[key])) o[key] = (o[key] as unknown[]).map((s) => (isG(s) ? convert(s).text : s));
  if (Array.isArray(o.answers))
    o.answers = (o.answers as unknown[]).map((a) => (Array.isArray(a) ? a.map((s) => (isG(s) ? convert(s).text : s)) : isG(a) ? convert(a).text : a));
}

function walk(x: unknown, skip: (o: unknown) => boolean) {
  if (!x || typeof x !== 'object' || skip(x)) return;
  if (Array.isArray(x)) return x.forEach((v) => walk(v, skip));
  const o = x as Obj;
  convertNode(o);
  for (const [k, v] of Object.entries(o)) if (k !== 'alt' && k !== 'recast_alt') walk(v, skip);
}

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && !SKIP_FILES.has(f))) {
  const path = dir + file;
  const data = JSON.parse(readFileSync(path, 'utf8'));
  for (const u of [data.unit, ...(data.units ?? [])].filter(Boolean)) {
    if (u.song) continue;
    // tip examples: [text, english, phonetic?]
    for (const ex of u.tip_examples ?? []) {
      if (!isG(ex[0])) continue;
      const r = convert(ex[0], ex[2]);
      ex[0] = r.text;
      if (ex.length > 2) {
        if (r.phonetic === null) (ex.length = 2), respelled++;
        else if (r.phonetic !== undefined) ex[2] = r.phonetic;
      }
    }
    // word-order glosses: [chunk, english]
    // (each chunk is converted with the last word before it, so a lone copula chunk is seen in context)
    for (const c of u.combos ?? [])
      (c.gloss?.pairs ?? []).forEach((pair: [string, string], i: number, all: [string, string][]) => {
        if (!isG(pair[0])) return;
        const before = i ? all[i - 1][0].trim().split(/\s+/).pop()! : '';
        const out = convert(before ? `${before} ${pair[0]}` : pair[0]).text;
        pair[0] = before ? out.slice(out.indexOf(' ') + 1) : out;
      });
    const news = u.id === NEWS_UNIT;
    walk(u, (o) => o === u.minimal_pairs || (news && o === u.story) || o === u.song);
    // the news story itself stays formal, but its questions are asked in everyday speech
    if (news) for (const q of u.story?.questions ?? []) walk(q, () => false);
  }
  // the word "news" also carries the news register's textbook forms (ਹੈ, ਹਨ, ਹੋਵੇਗੀ): left as they are
  walk(data.lexicon ?? [], (o) => (o as Obj).id === 'pa16_khabar');
  if (!dry) writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

console.log(`changed ${changedLines} strings; ${respelled} phonetic spellings to re-make (run scripts/fill-phonetic.ts)`);
console.log(stats);
if (process.argv.includes('--samples')) for (const [a, b] of samples) console.log(`${a}\n  → ${b}`);
