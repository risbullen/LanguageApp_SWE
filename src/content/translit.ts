/**
 * Gurmukhi → easy English-style phonetic spelling (the "Phonetic" line), e.g.
 * ਤੁਸੀਂ ਕਿੱਦਾਂ? → "tusi kiddaan?", ਮੈਂ ਠੀਕ ਆਂ। → "main theek aan."
 *
 * Rules: long vowels doubled (aa, ee, oo), ੱ doubles the next sound (ਪੁੱਤ putt), ਂ/ੰ add n (m before p/b/m),
 * the short "a" after a consonant is dropped at the end of a word and between a vowel and a consonant
 * that has its own vowel (ਕਰਦਾ kardaa, ਸਮਝ samajh). Words the rules get wrong are in EXCEPTIONS.
 */

const CONS: Record<string, string> = {
  ਕ: 'k', ਖ: 'kh', ਗ: 'g', ਘ: 'gh', ਙ: 'ng', ਚ: 'ch', ਛ: 'chh', ਜ: 'j', ਝ: 'jh', ਞ: 'ny',
  ਟ: 't', ਠ: 'th', ਡ: 'd', ਢ: 'dh', ਣ: 'n', ਤ: 't', ਥ: 'th', ਦ: 'd', ਧ: 'dh', ਨ: 'n',
  ਪ: 'p', ਫ: 'ph', ਬ: 'b', ਭ: 'bh', ਮ: 'm', ਯ: 'y', ਰ: 'r', ਲ: 'l', ਵ: 'v', ੜ: 'r',
  ਸ: 's', ਹ: 'h', ਸ਼: 'sh', ਖ਼: 'kh', ਗ਼: 'gh', ਜ਼: 'z', ਫ਼: 'f', ਲ਼: 'l',
};
const NUKTA: Record<string, string> = { ਸ: 'sh', ਖ: 'kh', ਗ: 'gh', ਜ: 'z', ਫ: 'f', ਲ: 'l' };
const SIGN: Record<string, string> = { 'ਾ': 'aa', 'ਿ': 'i', 'ੀ': 'ee', 'ੁ': 'u', 'ੂ': 'oo', 'ੇ': 'e', 'ੈ': 'ai', 'ੋ': 'o', 'ੌ': 'au' };
const INDEP: Record<string, string> = { ਅ: 'a', ਆ: 'aa', ਇ: 'i', ਈ: 'ee', ਉ: 'u', ਊ: 'oo', ਏ: 'e', ਐ: 'ai', ਓ: 'o', ਔ: 'au' };
const ADDAK = 'ੱ';
const TIPPI = 'ੰ';
const BINDI = 'ਂ';
const HALANT = '੍';
const NUKTA_SIGN = '਼';
const LABIAL = /^(p|ph|b|bh|m)/;
/** Tone letters: at the start of a word said voiceless with a low tone (ਭਰਾ pràa), inside a word plain voiced (ਠੰਢਾ thandaa). */
const TONE_START: Record<string, string> = { gh: 'k', jh: 'ch', dh: 't', bh: 'p' };
const TONE_MID: Record<string, string> = { gh: 'g', jh: 'j', dh: 'd', bh: 'b' };
const GRAVE: Record<string, string> = { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' };

/** Common words the rules don't spell the way people write them. */
export const EXCEPTIONS: Record<string, string> = {
  ਸਤਿ: 'sat',
  ਸ੍ਰੀ: 'sri',
  ਹੈ: 'hai',
  ਹੈਂ: 'hain',
  // v0.18 spoken Doabi and one spelling per word
  ਆ: 'aa',
  ਆਂ: 'aan',
  ਓ: 'o',
  ਨੇ: 'ne',
  ਤੁਸੀਂ: 'tusi', // said with a light nasal at the end: tusi(n)
  ਕਿੱਦਾਂ: 'kiddaan',
  ਇਹਦਾ: 'ehdaa',
  ਇਹਦੀ: 'ehdi',
  ਇਹਦੇ: 'ehde',
  ਇਹਨੂੰ: 'ehnu',
  ਉਹਦਾ: 'ohdaa',
  ਉਹਦੀ: 'ohdi',
  ਉਹਦੇ: 'ohde',
  ਉਹਨੂੰ: 'ohnu',
  ਉਹਨੇ: 'ohne',
  ਹੋਊਗਾ: 'hougaa',
  ਹੋਊਗੀ: 'hougi',
  ਪੀਈਏ: 'pee-iye',
  ਗਈ: 'gayi',
  ਆਈ: 'aayi',
  ਪਈ: 'payi',
  ਵਧਾਈਆਂ: 'vadhaaiaan',
  ਜਲੰਧਰ: 'Jalandhar',
  ਹੁਸ਼ਿਆਰਪੁਰ: 'Hoshiarpur',
  ਮਾਨੋ: 'Maano',
  ਘਰਵਾਲੀ: 'kàrvaali',
  ਕੀ: 'ki',
  ਵੀ: 'vi',
  ਜੀ: 'ji',
  ਹੀ: 'hi',
  ਨੀ: 'ni',
  ਪਹਿਲਾਂ: 'pehlaan',
  ਰਹਿੰਦਾ: 'rehndaa',
  ਰਹਿੰਦੀ: 'rehndi',
  ਰਹਿੰਦੇ: 'rehnde',
  ਕਹਿੰਦਾ: 'kehndaa',
  ਕਹਿੰਦੀ: 'kehndi',
  ਕਹਿੰਦੇ: 'kehnde',
  ਬਹੁਤ: 'bahut',
  ਮਹਿੰਗਾ: 'mehngaa',
  ਮਹਿੰਗੀ: 'mehngi',
  ਸ਼ਹਿਰ: 'shehar',
  ਪਹਿਨ: 'pehan',
  ਵਿਆਹ: 'viaah',
  ਚਾਹ: 'chaah',
  ਮੀਂਹ: 'meenh',
  ਕੱਲ੍ਹ: 'kallh',
  ਪੜ੍ਹ: 'parh',
  ਪੜ੍ਹਦਾ: 'parhdaa',
  ਪੜ੍ਹਦੀ: 'parhdi',
  ਪੜ੍ਹੀ: 'parhi',
  ਤਰ੍ਹਾਂ: 'tarhaan',
  ਨੂੰ: 'nu',
  ਭਰਾ: 'pràa',
  ਅੰਮ੍ਰਿਤਸਰ: 'Amritsar',
  ਪੰਜਾਬ: 'Punjab',
  ਪੰਜਾਬੀ: 'Punjabi',
  ਤੂੰ: 'toon',
  ਮੂੰਹ: 'moonh',
  ਸਿਮਰਨ: 'Simran',
  ਗੁਰਪ੍ਰੀਤ: 'Gurpreet',
  ਅਰਜੁਨ: 'Arjun',
  ਜਸਲੀਨ: 'Jasleen',
  ਬਿੱਟੂ: 'Bittu',
  ਬੀਜੀ: 'Biji',
  ਮੰਮੀ: 'Mummy',
  // v0.17 family track
  ਪਾਪਾ: 'Papa',
  ਬੱਚੇ: 'bachche',
  ਬੱਚਾ: 'bachchaa',
  ਜਿਊਂਦੇ: 'jeonde',
  ਜਿਊਂਦਾ: 'jeondaa',
  ਜਿਊਂਦੀ: 'jeondi',
  ਰਹਿ: 'reh',
  ਸਿਹਤ: 'sehat',
  ਦਰਦ: 'dard',
  ਠੰਢ: 'thand',
  ਹੈਲੋ: 'hello',
  ਨੈੱਟ: 'net',
  ਉੱਚੀ: 'uchchi',
  ਦੀਵਾਲੀ: 'divaali',
  ਸਭ: 'sabh',
  ਲੁਧਿਆਣਾ: 'Ludhiana',
  ਦਿੱਲੀ: 'Delhi',
  ਸਵੀਡਨ: 'Sweden',
  ਕੈਨੇਡਾ: 'Canada',
  ਇੰਗਲੈਂਡ: 'England',
  ਮੋਤੀ: 'Moti',
  ਸਟੇਸ਼ਨ: 'station',
  ਸਕੂਲ: 'school',
  ਹੋਟਲ: 'hotel',
  ਕਾਰਡ: 'card',
  ਟੈਨਸ਼ਨ: 'tension',
  ਫ਼ੋਨ: 'phone',
  ਲੇਟ: 'late',
  ਟਾਈਮ: 'time',
  ਲਾਈਨ: 'line',
  ਮੀਟਿੰਗ: 'meeting',
  ਮੀਟਿੰਗਾਂ: 'meetingaan',
  ਸਹਿਮਤ: 'sehmat',
  ਮਹਿੰਗੇ: 'mehnge',
  ਮਹਿੰਗੀਆਂ: 'mehngiaan',
  ਸ਼ਾਇਦ: 'shaayad',
  ਕਿਉਂਕਿ: 'kyonki',
  ਕਿਉਂ: 'kyon',
  ਰਿਹਾ: 'rehaa',
  ਕੁਝ: 'kujh',
  ਸਮਝ: 'samajh',
  ਵਧੀਆ: 'vadhiaa',
  ਨਵੀਂ: 'naveen',
  ਪਿਆਰ: 'pyaar',
  ਉਹ: 'oh',
  ਇਹ: 'eh',
};

interface Syl {
  c: string; // consonant cluster (romanized), '' for an independent vowel
  tone?: boolean; // starts with a tone letter (ਘ ਝ ਢ ਧ ਭ)
  v: string | null; // vowel; 'a' = inherent; null = none (halant)
  inherent: boolean;
  nasal: string; // '' | 'n' (bindi/tippi)
  gem: boolean; // ੱ before this consonant
}

function word(w: string): string {
  if (EXCEPTIONS[w]) return EXCEPTIONS[w];
  const s = w.normalize('NFD');
  const syl: Syl[] = [];
  let gem = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === ADDAK) {
      gem = true;
      continue;
    }
    if (CONS[ch] !== undefined) {
      let c = CONS[ch];
      if (s[i + 1] === NUKTA_SIGN) {
        c = NUKTA[ch] ?? c;
        i++;
      }
      const prev = syl[syl.length - 1];
      // subjoined consonant (ਸ੍ਰ, ੍ਹ): join the cluster
      if (prev && prev.v === null && prev.c && s[i - 1] === HALANT) {
        prev.c += c;
        prev.v = 'a';
        prev.inherent = true;
        continue;
      }
      syl.push({ c, v: 'a', inherent: true, nasal: '', gem, tone: 'ਘਝਢਧਭ'.includes(ch) });
      gem = false;
      continue;
    }
    if (INDEP[ch] !== undefined) {
      syl.push({ c: '', v: INDEP[ch], inherent: false, nasal: '', gem: false });
      continue;
    }
    const last = syl[syl.length - 1];
    if (!last) continue;
    if (SIGN[ch] !== undefined) {
      last.v = SIGN[ch];
      last.inherent = false;
    } else if (ch === HALANT) {
      last.v = null;
      last.inherent = false;
    } else if (ch === BINDI || ch === TIPPI) {
      last.nasal = 'n';
    }
  }
  // drop the short a: at the end of the word, and in V C(a) C V (right to left)
  const hasVowel = (k: number) => k >= 0 && k < syl.length && syl[k].v !== null;
  for (let k = syl.length - 1; k >= 0; k--) {
    const x = syl[k];
    if (!x.inherent || x.nasal) continue;
    if (k === syl.length - 1) {
      if (syl.length > 1) x.v = null;
      continue;
    }
    if (k > 0 && hasVowel(k - 1) && hasVowel(k + 1) && syl[k + 1].c) x.v = null;
  }
  let out = '';
  let toneMark = false;
  syl.forEach((x, k) => {
    let c = x.c;
    if (x.tone) {
      if (k === 0) {
        c = c.replace(/^(gh|jh|dh|bh)/, (m) => TONE_START[m]);
        toneMark = true;
      } else c = c.replace(/^(gh|jh|dh|bh)/, (m) => TONE_MID[m]);
    }
    if (x.gem && c && !c.startsWith('ch')) c = c[0] + c; // ਪੁੱਤ putt (but ਵਿੱਚ vich)
    let v = x.v ?? '';
    const end = k === syl.length - 1;
    const next = syl[k + 1];
    const prevV = k > 0 ? syl[k - 1].v : null;
    if (!x.c) {
      // vowel letters after another vowel: ਕੋਈ koi, ਚੱਲੀਏ challiye, ਵਾਅਦਾ vaadaa
      if (prevV && v === 'ee') v = 'i';
      else if (prevV && v === 'e' && /(i|ee)$/.test(prevV)) v = 'ye';
      else if (prevV && v === 'a') v = '';
    }
    if (v === 'ee' && next && !next.c) v = 'i'; // ਰੋਟੀਆਂ rotiaan
    if (end && v === 'ee' && x.c) v = x.nasal ? 'ee' : 'i'; // ਰੋਟੀ roti
    let n = x.nasal;
    if (n) {
      if (next && LABIAL.test(next.c)) n = 'm';
      if (end && v === 'ee') v = 'i'; // ਤੁਸੀਂ tusin, ਨਹੀਂ nahin
      if (end && v === 'oo' && syl.length > 1) {
        v = 'u'; // ਮੈਨੂੰ mainu
        n = '';
      }
    }
    if (toneMark && v) {
      v = GRAVE[v[0]] ? GRAVE[v[0]] + v.slice(1) : v;
      toneMark = false;
    }
    out += c + v + n;
  });
  return out;
}

/** Phonetic spelling of a Gurmukhi text (Latin letters, names and punctuation are kept). */
export function toPhonetic(text: string): string {
  return text
    .replace(/।/g, '.')
    .replace(/[਀-੿]+/g, (w) => word(w))
    .replace(/\s+/g, ' ')
    .trim();
}

export const isGurmukhi = (s: string) => /[਀-੿]/.test(s);
