// Collects every piece of target-language text the app can speak, for pre-generating audio.
// Output: audio-texts.json  [{ lang, key, text }]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectAudioTexts } from './audio-texts-lib';

const out = collectAudioTexts();
writeFileSync(join(import.meta.dirname, '../audio-texts.json'), JSON.stringify(out, null, 1));
const byLang = out.reduce<Record<string, number>>((a, x) => ((a[x.lang] = (a[x.lang] ?? 0) + 1), a), {});
console.log('audio texts:', byLang);
