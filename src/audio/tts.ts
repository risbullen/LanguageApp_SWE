/**
 * Speech output (use it through src/audio/audioService.ts). Order of preference:
 *  1. A pre-generated file: ./audio/{lang}/{key}.{voice}.mp3 (scripts/gen_audio_google.py, in CI).
 *     The service worker keeps played files in Cache Storage ("audio-v2"), so they work offline.
 *  2. The TTS proxy, only when VITE_TTS_PROXY_URL is set (a future /api/tts backend): the mp3 is kept
 *     in memory and in Cache Storage ("tts-proxy").
 *  3. Google Translate voice (always the right language; needs internet). Requires the
 *     page to send no referrer (see <meta name="referrer"> in index.html). Unofficial: replace it with
 *     the proxy before charging money.
 *  4. A device voice that really is for this language.
 *  5. Nothing — never let an English voice read Swedish. The UI shows a warning instead.
 */
import { audioKey } from './key';

export type VoiceSource = 'file' | 'proxy' | 'google' | 'device' | 'none';

/* ── pre-generated audio files (built by scripts/gen_audio.py with Piper) ── */
type Manifest = Record<string, { voices: string[]; keys: string[]; partial?: Record<string, number[] | number> }>;
let rawManifest: Promise<Manifest> | null = null;
const fetchManifest = () =>
  (rawManifest ??= fetch('./audio/manifest.json')
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : ({} as Manifest)))
    .catch(() => ({}) as Manifest));
let manifest: Promise<Map<string, { voices: number; names: string[]; keys: Set<string>; partial: Record<string, number[] | number> }>> | null = null;
function loadManifest() {
  manifest ??= fetchManifest().then(
    (m) =>
      new Map(
        Object.entries(m).map(([lang, v]) => [lang, { voices: v.voices.length, names: v.voices, keys: new Set(v.keys), partial: v.partial ?? {} }]),
      ),
  );
  return manifest;
}

/** Speakers the learner switched off in Settings → Voices (full voice names). */
let voicesOff = new Set<string>();
export function setVoicesOff(names: string[]) {
  voicesOff = new Set(names);
}
const lastIndex: Record<string, number> = {};

/** A random speaker for this line, among the ones it has and that are switched on; never the same twice in a row. */
export function pickSpeaker(names: string[], available: number | number[], last: number | undefined, off: Set<string>, rnd = Math.random): number {
  // available: the voice indices this line has (or a count: the first n voices)
  const all = Array.isArray(available) ? available.filter((i) => i < names.length) : Array.from({ length: Math.min(available, names.length) }, (_, i) => i);
  let pool = all.filter((i) => !off.has(names[i]));
  if (!pool.length) pool = all; // everyone switched off: better a voice than none
  if (pool.length > 1 && last !== undefined) pool = pool.filter((i) => i !== last);
  return pool[Math.floor(rnd() * pool.length)];
}

/** Which built-in speaker said the last line: they take turns, so each replay is a new voice. */
let lastSpeakerInfo: { index: number; total: number; name: string } | null = null;
export const lastSpeaker = () => lastSpeakerInfo;

/** Which engine made the built-in voices for a language, e.g. "Google Chirp 3 HD", and the speakers' short names. */
export async function builtInVoices(lang: string): Promise<{ engine: string; speakers: string[]; names: string[]; lines: number } | null> {
  const v = (await fetchManifest())[lang.split('-')[0]];
  if (!v?.voices.length) return null;
  return { engine: engineName(v.voices[0]), speakers: v.voices.map(shortVoiceName), names: v.voices, lines: v.keys.length };
}
export function engineName(voice: string): string {
  if (voice.includes('Chirp3-HD')) return 'Google Chirp 3 HD';
  if (voice.includes('Chirp-HD')) return 'Google Chirp HD';
  for (const k of ['Neural2', 'Wavenet', 'Standard']) if (voice.includes(`-${k}-`)) return `Google ${k === 'Wavenet' ? 'WaveNet' : k}`;
  if (/^[a-z]{2}_[A-Z]{2}-/.test(voice)) return 'Piper';
  return 'built-in';
}
/** "sv-SE-Chirp3-HD-Aoede" → "Aoede", "sv_SE-nst-medium" → "nst" */
export const shortVoiceName = (voice: string) =>
  /^[a-z]{2}_[A-Z]{2}-/.test(voice) ? voice.split('-')[1] : voice.split('-').slice(-1)[0];

/** Play one audio file (voice samples in Settings). */
export function playClip(url: string, rate = 1): Promise<boolean> {
  stopSpeaking();
  return playUrl(url, rate, 5000);
}
if (typeof window !== 'undefined') loadManifest();
let fileFailures = 0;
let fileSkips = 0; // after 3 failures in a row, files are still tried every 4th time (the network may be back)

let lastSource: VoiceSource | null = null;
let googleFailures = 0;
const listeners = new Set<(s: VoiceSource) => void>();
export const onVoiceSource = (fn: (s: VoiceSource) => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const getVoiceSource = () => lastSource;
function report(s: VoiceSource) {
  lastSource = s;
  listeners.forEach((f) => f(s));
}

/* ── one shared <audio> element: once unlocked by a tap, iOS lets it play later ── */
let player: HTMLAudioElement | null = null;
function getPlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio();
    player.preload = 'auto';
  }
  return player;
}
function silentWav(): string {
  // 0.05 s of 8 kHz 8-bit mono silence
  const n = 400;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const str = (o: number, t: string) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  return 'data:audio/wav;base64,' + btoa(String.fromCharCode(...b));
}
let unlocked = false;
export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  const p = getPlayer();
  p.src = silentWav();
  p.play().catch(() => (unlocked = false));
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices();
}

/* ── device voices ── */
function loadVoices(timeout = 1200): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === 'undefined') return resolve([]);
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener?.('voiceschanged', done, { once: true });
    setTimeout(done, timeout);
  });
}

/** Device voices whose language really matches, e.g. sv-SE / sv_SE / sv. */
export async function deviceVoicesFor(lang: string): Promise<SpeechSynthesisVoice[]> {
  const base = lang.split('-')[0].toLowerCase();
  return (await loadVoices()).filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === base);
}

/** Ends whatever is currently speaking (so a new word never waits behind an old one). */
let cancelCurrent: (() => void) | null = null;

let rotation = 0;
async function speakDevice(text: string, lang: string, rate: number): Promise<boolean> {
  const voices = await deviceVoicesFor(lang);
  if (!voices.length) return false;
  return new Promise((resolve) => {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voices[rotation++ % voices.length]; // several voices → more speaker variety
    u.lang = u.voice.lang;
    u.rate = rate;
    let settled = false;
    const end = () => !settled && ((settled = true), resolve(true));
    u.onend = end;
    u.onerror = end;
    cancelCurrent = () => {
      speechSynthesis.cancel();
      end();
    };
    speechSynthesis.speak(u);
    setTimeout(end, 1500 + text.length * 150);
  });
}

const planned = new Map<string, number>();
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const clipUrl = (base: string, key: string, i: number) => `./audio/${base}/${key}.${i}.mp3`;

async function cachedVoice(base: string, key: string, avail: number | number[]): Promise<number | null> {
  if (typeof caches === 'undefined') return null;
  const list = Array.isArray(avail) ? avail : [...Array(avail).keys()];
  for (const i of list) if (await caches.match(new URL(clipUrl(base, key, i), location.href).href)) return i;
  return null;
}

/**
 * Fetch a lesson's clips up front, in the voice each line will be played in, so the lesson
 * also works if the connection drops halfway (the service worker keeps them in its cache).
 */
export async function prefetchTexts(texts: string[], lang: string): Promise<number> {
  if (offline() || typeof fetch === 'undefined') return 0;
  const base = lang.split('-')[0];
  const entry = (await loadManifest()).get(base);
  if (!entry) return 0;
  const urls: string[] = [];
  let last = lastIndex[base];
  for (const text of new Set(texts.map((t) => t.normalize('NFC').trim()).filter(Boolean))) {
    const key = audioKey(lang, text);
    if (!entry.keys.has(key) || planned.has(key)) continue;
    const i = pickSpeaker(entry.names, entry.partial[key] ?? entry.voices, last, voicesOff);
    last = i;
    planned.set(key, i);
    urls.push(clipUrl(base, key, i));
  }
  let n = 0;
  const worker = async () => {
    while (urls.length) {
      const url = urls.shift()!;
      try {
        if ((await fetch(url)).ok) n++;
      } catch {
        /* offline or missing: played later from another source */
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return n;
}

/** Play a pre-generated file in a random speaker's voice (different speakers = better ear). */
async function speakFile(text: string, lang: string, rate: number): Promise<boolean> {
  const base = lang.split('-')[0];
  const entry = (await loadManifest()).get(base);
  const key = audioKey(lang, text);
  if (!entry || !entry.keys.has(key)) return false;
  const avail = entry.partial[key] ?? entry.voices;
  // a voice picked when the lesson was prefetched (already cached); offline: any cached voice
  const index = planned.get(key) ?? (offline() ? await cachedVoice(base, key, avail) : null) ?? pickSpeaker(entry.names, avail, lastIndex[base], voicesOff);
  lastIndex[base] = index;
  const url = `./audio/${base}/${key}.${index}.mp3`;
  lastSpeakerInfo = { index, total: entry.voices, name: shortVoiceName(entry.names[index] ?? '') };
  // slow phone networks: give a clip time to load (a slow load is not a broken file)
  const ok = await playUrl(url, rate, 7000);
  if (ok) fileFailures = 0;
  else fileFailures++;
  return ok;
}

/** Shared player for any audio URL; resolves true when it played to the end. */
function playUrl(url: string, rate: number, loadTimeout: number): Promise<boolean> {
  return new Promise((resolve) => {
    const p = getPlayer();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      p.onended = p.onerror = null;
      resolve(ok);
    };
    p.onended = () => finish(true);
    p.onerror = () => finish(false);
    cancelCurrent = () => {
      p.pause();
      finish(true);
    };
    p.src = url;
    p.playbackRate = Math.max(0.5, Math.min(1.5, rate));
    p.play().catch(() => finish(false));
    setTimeout(() => {
      if (!settled && (p.readyState < 2 || p.error)) finish(false);
    }, loadTimeout);
    setTimeout(() => finish(true), 20000);
  });
}

/* ── TTS proxy (dormant until VITE_TTS_PROXY_URL is set) ── */
const PROXY_URL: string = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_TTS_PROXY_URL ?? '').trim();
export const TTS_PROXY_CACHE = 'tts-proxy';
const proxyClips = new Map<string, string>(); // audio key → object URL (this visit only)
async function proxyClip(text: string, lang: string): Promise<string | null> {
  if (!PROXY_URL) return null;
  const key = audioKey(lang, text);
  const hit = proxyClips.get(key);
  if (hit) return hit;
  // a stable GET-style address for the cache, even though the request itself is a POST
  const cacheUrl = new URL(`${PROXY_URL.replace(/\/$/, '')}/${lang.split('-')[0]}/${key}.mp3`, location.href).href;
  try {
    const cache = typeof caches !== 'undefined' ? await caches.open(TTS_PROXY_CACHE) : null;
    let res = (await cache?.match(cacheUrl)) ?? null;
    if (!res) {
      // only the course text and its language are sent: never anything about the learner
      const r = await fetch(PROXY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) });
      if (!r.ok) return null;
      await cache?.put(cacheUrl, r.clone());
      res = r;
    }
    const url = URL.createObjectURL(await res.blob());
    if (proxyClips.size > 200) {
      const [oldKey, oldUrl] = proxyClips.entries().next().value as [string, string];
      URL.revokeObjectURL(oldUrl);
      proxyClips.delete(oldKey);
    }
    proxyClips.set(key, url);
    return url;
  } catch {
    return null;
  }
}
async function speakProxy(text: string, lang: string, rate: number): Promise<boolean> {
  const url = await proxyClip(text, lang);
  return url ? playUrl(url, rate, 7000) : false;
}

/* ── Google Translate voice ── */
function speakGoogle(text: string, lang: string, rate: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tl = lang.split('-')[0];
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${tl}&q=${encodeURIComponent(text.slice(0, 200))}`;
    const p = getPlayer();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      p.onended = p.onerror = null;
      resolve(ok);
    };
    p.onended = () => finish(true);
    p.onerror = () => finish(false);
    cancelCurrent = () => {
      p.pause();
      finish(true);
    };
    p.src = url;
    p.playbackRate = Math.max(0.5, Math.min(1.2, rate + 0.1)); // Google is a bit slow already
    p.play().catch(() => finish(false));
    // if nothing has loaded within 4 s, treat as failed; otherwise allow time to finish
    setTimeout(() => {
      if (!settled && (p.readyState < 2 || p.error)) finish(false);
    }, 4000);
    setTimeout(() => finish(true), 4000 + text.length * 200);
  });
}

/** Speak text in the target language. Resolves when finished (or on failure). */
export function speak(text: string, lang: string, opts: { rate?: number } = {}): Promise<VoiceSource> {
  const rate = opts.rate ?? 0.9;
  const run = async (): Promise<VoiceSource> => {
    if (fileFailures < 3 || ++fileSkips % 4 === 0) {
      if (await speakFile(text, lang, rate + 0.1)) {
        report('file');
        return 'file';
      }
    }
    if (PROXY_URL && (await speakProxy(text, lang, rate))) {
      report('proxy');
      return 'proxy';
    }
    if (googleFailures < 3 && (await speakGoogle(text, lang, rate))) {
      googleFailures = 0;
      report('google');
      return 'google';
    }
    googleFailures++;
    if (await speakDevice(text, lang, rate)) {
      report('device');
      return 'device';
    }
    report('none');
    return 'none';
  };
  stopSpeaking();
  const p = run();
  current = p;
  return p;
}

let current: Promise<unknown> | null = null;
/** Resolves once nothing is being spoken (used to open the mic right after the voice). */
export async function whenQuiet(): Promise<void> {
  let seen: Promise<unknown> | null = null;
  // keep waiting while a new utterance started during the wait
  while (current && current !== seen) {
    seen = current;
    await seen.catch(() => undefined);
  }
}

/** Stop anything currently playing. */
export function stopSpeaking() {
  const c = cancelCurrent;
  cancelCurrent = null;
  c?.();
}
