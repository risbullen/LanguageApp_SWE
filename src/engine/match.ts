/**
 * Lenient matching of what speech recognition heard against what the learner should say.
 * Speech-to-text tends to "auto-correct" towards real words, so this checks that the
 * learner was understood, not fine pronunciation.
 */
import { toPhonetic } from '../content/translit';

const GURMUKHI = /[\u0A00-\u0A7F]/;
const DEVANAGARI = /[\u0900-\u097F]/;

/** Hindi script → Gurmukhi (the two Unicode blocks are laid out in parallel; Chrome's pa-IN sometimes answers in Hindi script). */
export function devanagariToGurmukhi(s: string): string {
  return s.replace(/[\u0900-\u097F]/g, (c) => {
    if (c === '\u0901') return '\u0A02'; // chandrabindu → bindi
    if (c === '\u0964' || c === '\u0965') return '।';
    const g = String.fromCharCode(c.charCodeAt(0) + 0x100);
    return /\p{L}|\p{M}|\p{N}/u.test(g) ? g : '';
  });
}

/**
 * A rough "sound key" for Punjabi words, so Gurmukhi, Hindi script and Latin transcripts compare by sound:
 * ਹਾਂ ਜੀ, हां जी and "haan ji" all become "han ji". Long/short vowels, aspiration, doubled letters and the
 * tone-letter voicing at the start of a word are ignored (beginner-lenient).
 */
export function soundKey(word: string): string {
  let w = word;
  if (DEVANAGARI.test(w)) w = devanagariToGurmukhi(w);
  if (GURMUKHI.test(w)) w = toPhonetic(w);
  return w
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/ph/g, 'f')
    .replace(/([kgcjtdpbsr])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(.)\1+/g, '$1')
    .replace(/^g/, 'k')
    .replace(/^b/, 'p')
    .replace(/^d/, 't')
    .replace(/^j/, 'c');
}

export function normalize(s: string): string[] {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}

const similarity = (a: string, b: string) => 1 - levenshtein(a, b) / Math.max([...a].length, [...b].length, 1);

export interface WordMatch {
  word: string;
  ok: boolean;
}
export interface MatchResult {
  score: number; // 0..1 share of target words heard
  words: WordMatch[];
  heard: string; // the transcript that matched best
}

/** Word is "heard" when some recognised word is close enough (beginner-lenient). */
const WORD_OK = 0.7;

function matchOne(target: string, transcript: string): MatchResult {
  const t = normalize(target);
  // Punjabi: compare by sound, whatever script the recogniser answered in
  const byKey = GURMUKHI.test(target);
  const key = byKey ? soundKey : (x: string) => x;
  const h = normalize(transcript).map(key);
  const joined = h.join('');
  const words = t.map((w) => {
    const k = key(w);
    return {
      word: w,
      // also accept when recognition glued/split words ("smörgås" vs "smör gås")
      ok: h.some((x) => similarity(k, x) >= WORD_OK) || ((byKey ? k.length > 2 : w.length > 4) && joined.includes(k)),
    };
  });
  return { score: words.length ? words.filter((w) => w.ok).length / words.length : 0, words, heard: transcript };
}

/**
 * Best match over all recognition alternatives. `target` may list several acceptable
 * forms (written + casual spoken, e.g. "Jag är trött" / "Ja e trött"): the best one counts.
 */
export function matchSpeech(target: string | string[], transcripts: string[]): MatchResult {
  const given = (Array.isArray(target) ? target : [target]).filter(Boolean);
  // Punjabi lines are written in spoken Doabi; the textbook way of saying them counts too
  const targets = [...given, ...given.filter((t) => GURMUKHI.test(t)).map(textbookPunjabi).filter((t) => !given.includes(t))];
  let best: MatchResult = { score: 0, words: normalize(targets[0] ?? '').map((word) => ({ word, ok: false })), heard: transcripts[0] ?? '' };
  for (const t of targets)
    for (const tr of transcripts) {
      const m = matchOne(t, tr);
      if (m.score > best.score) best = m;
    }
  return best;
}

/** Pass if every word of a short target was heard, or ~70 % of a longer phrase. */
export function passes(m: MatchResult): boolean {
  return m.words.length <= 2 ? m.score === 1 : m.score >= 0.7;
}

/** Which of several possible answers did the learner say? null if none clearly. */
export function pickChoice(choices: (string | string[])[], transcripts: string[]): { index: number; match: MatchResult } | null {
  const scored = choices.map((c, index) => ({ index, match: matchSpeech(c, transcripts) }));
  scored.sort((a, b) => b.match.score - a.match.score);
  const [first, second] = scored;
  if (!first || first.match.score < 0.5) return null;
  // if two answers are equally good (e.g. "En kaka" vs "Ett kaka"), prefer the exact-ish one
  if (second && second.match.score === first.match.score) {
    const exact = scored.filter((s) => s.match.score === first.match.score);
    const primary = (c: string | string[]) => (Array.isArray(c) ? c[0] : c);
    const best = exact.reduce((a, b) =>
      levenshtein(normalize(primary(choices[a.index])).join(' '), normalize(a.match.heard).join(' ')) <=
      levenshtein(normalize(primary(choices[b.index])).join(' '), normalize(b.match.heard).join(' '))
        ? a
        : b,
    );
    return best;
  }
  return first;
}

const G = '\u0A00-\u0A7F';
const word = (x: string) => new RegExp(`(?<![${G}])${x}(?![${G}])`, 'gu');
/** Doabi → textbook Punjabi (the reverse of scripts/doabi.ts), so either way of saying a line passes. */
const TEXTBOOK: [RegExp, string][] = [
  [/ਤੁਸੀਂ ਕਿੱਦਾਂ\?/gu, 'ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?'],
  [word('ਕਿੱਦਾਂ'), 'ਕਿਵੇਂ'],
  [word('ਇਹ(ਦਾ|ਦੀ|ਦੇ|ਨੂੰ)'), 'ਇਸ $1'],
  [word('ਉਹ(ਦਾ|ਦੀ|ਦੇ|ਨੂੰ|ਨੇ)'), 'ਉਸ $1'],
  [word('ਹੋਊ(ਗਾ|ਗੀ)'), 'ਹੋਵੇ$1'],
  [word('ਆਂ'), 'ਹਾਂ'],
  [word('ਆ'), 'ਹੈ'],
  [word('ਨੇ'), 'ਹਨ'],
  [word('ਓ'), 'ਹੋ'],
];
export function textbookPunjabi(s: string): string {
  return TEXTBOOK.reduce((t, [re, to]) => t.replace(re, to), s);
}
