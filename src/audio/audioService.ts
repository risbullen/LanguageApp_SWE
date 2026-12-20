/**
 * audioService: the one entry point for speech the app plays. Screens import from here, not from tts.ts.
 *
 * Fallback chain for speak() (details in tts.ts):
 *   1. static pre-generated file  ./audio/{lang}/{key}.{voice}.mp3   (+ Cache Storage via the service worker)
 *   2. TTS proxy  VITE_TTS_PROXY_URL  (dormant until set; cached in memory and Cache Storage "tts-proxy")
 *   3. Google Translate voice   4. a device voice for the language   5. none (the UI warns)
 *
 * Static files are made by scripts/gen_audio_google.py in CI; estimate a batch first with
 * `npx tsx scripts/pregenerate-audio.ts --dry-run`.
 */
import {
  builtInVoices,
  deviceVoicesFor,
  getVoiceSource,
  lastSpeaker,
  onVoiceSource,
  playClip,
  prefetchTexts,
  setVoicesOff,
  shortVoiceName,
  speak,
  stopSpeaking,
  TTS_PROXY_CACHE,
  unlockAudio,
  whenQuiet,
  type VoiceSource,
} from './tts';

export {
  builtInVoices,
  deviceVoicesFor,
  getVoiceSource,
  lastSpeaker,
  onVoiceSource,
  playClip,
  prefetchTexts,
  setVoicesOff,
  shortVoiceName,
  speak,
  stopSpeaking,
  unlockAudio,
  whenQuiet,
  type VoiceSource,
};

/** Cache Storage buckets holding speech (the privacy wipe and "clear audio" use this list). */
export const AUDIO_CACHES = ['audio', 'audio-v2', TTS_PROXY_CACHE];

export const audioService = { speak, stop: stopSpeaking, whenQuiet, prefetch: prefetchTexts, unlock: unlockAudio, playClip };
