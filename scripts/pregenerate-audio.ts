/**
 * Batch-generate the static speech files (public/audio/{lang}/{key}.{voice}.mp3) with Google Cloud TTS.
 *
 *   npx tsx scripts/pregenerate-audio.ts --dry-run                 count characters and estimate the cost
 *   npx tsx scripts/pregenerate-audio.ts --dry-run --lang pa       one language only
 *   npx tsx scripts/pregenerate-audio.ts --dry-run --manifest <file or URL of audio/manifest.json>
 *                                                                  …and only what is still missing
 *   GOOGLE_TTS_API_KEY=… npx tsx scripts/pregenerate-audio.ts      generate (runs scripts/gen_audio_google.py)
 *
 * CI already does the generating on every deploy (.github/workflows/deploy.yml); this script is for
 * estimating a batch first, or for running one by hand. Prices change: check
 * https://cloud.google.com/text-to-speech/pricing before relying on the estimate.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { collectAudioTexts, type AudioText } from './audio-texts-lib';

// USD per million characters, and free characters per month (Google Cloud TTS, late 2026 list prices)
const PRICING = {
  'Chirp 3 HD': { perMillion: 30, freePerMonth: 1_000_000 },
  'Neural2 / WaveNet': { perMillion: 16, freePerMonth: 1_000_000 },
  Standard: { perMillion: 4, freePerMonth: 4_000_000 },
} as const;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = flag('--dry-run');
const onlyLang = opt('--lang');
const voicesConfig = JSON.parse(readFileSync(join(import.meta.dirname, 'tts-voices.json'), 'utf8')) as Record<string, string[]>;
const requiredVoices = Number(process.env.TTS_REQUIRED_VOICES ?? 2);

type Manifest = Record<string, { voices: string[]; keys: string[]; partial?: Record<string, number[] | number> }>;
async function loadManifest(src: string | undefined): Promise<Manifest | null> {
  if (!src) return null;
  if (/^https?:\/\//.test(src)) {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`manifest: HTTP ${r.status}`);
    return (await r.json()) as Manifest;
  }
  return JSON.parse(readFileSync(src, 'utf8')) as Manifest;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const chars = (xs: AudioText[]) => xs.reduce((n, x) => n + x.text.length, 0);

async function main() {
  const texts = collectAudioTexts().filter((t) => !onlyLang || t.lang === onlyLang);
  const manifest = await loadManifest(opt('--manifest'));
  const langs = [...new Set(texts.map((t) => t.lang))];
  let total = 0;
  console.log(dryRun ? 'Dry run: nothing is generated, no key needed.\n' : '');
  for (const lang of langs) {
    const all = texts.filter((t) => t.lang === lang);
    const done = manifest?.[lang];
    const ready = new Set(
      (done?.keys ?? []).filter((k) => {
        const p = done?.partial?.[k];
        return p === undefined || (Array.isArray(p) ? p.length : p) >= requiredVoices;
      }),
    );
    const todo = all.filter((t) => !ready.has(t.key));
    const voices = Math.max(requiredVoices, 1);
    const billable = chars(todo) * voices;
    total += billable;
    console.log(`${lang}: ${all.length} texts, ${chars(all).toLocaleString('en')} characters`);
    if (manifest) console.log(`    still missing: ${todo.length} texts, ${chars(todo).toLocaleString('en')} characters`);
    console.log(`    × ${voices} required voices (${(voicesConfig[lang] ?? []).length} configured) = ${billable.toLocaleString('en')} characters to bill`);
  }
  console.log(`\nTotal: ${total.toLocaleString('en')} characters`);
  for (const [tier, p] of Object.entries(PRICING)) {
    const paid = Math.max(0, total - p.freePerMonth);
    console.log(`  ${tier.padEnd(18)} ${usd((total / 1e6) * p.perMillion)} list price · ${usd((paid / 1e6) * p.perMillion)} after the monthly free tier`);
  }
  if (dryRun) return;

  if (!process.env.GOOGLE_TTS_API_KEY) {
    console.error('\nSet GOOGLE_TTS_API_KEY to generate (or use --dry-run). The key is never stored in the repo.');
    process.exit(1);
  }
  const list = join(import.meta.dirname, '../audio-texts.json');
  writeFileSync(list, JSON.stringify(texts, null, 1));
  const r = spawnSync('python', ['-u', join(import.meta.dirname, 'gen_audio_google.py'), list, join(import.meta.dirname, '../public/audio')], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

void main();
