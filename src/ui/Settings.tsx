import { useEffect, useState } from 'react';
import { Account } from './Account';
import { Legal, LEGAL_TITLES, type LegalPage } from './Legal';
import { devMode, useAuth } from '../services/auth';
import { appConfig } from '../config/app';
import { PACKS, phoneticFirst } from '../content/index';
import { emptyProgress, saveProgress, type Settings } from '../engine/store';
import { builtInVoices, deviceVoicesFor, getVoiceSource, lastSpeaker, playClip, shortVoiceName, speak, type VoiceSource } from '../audio/audioService';
import { canRecordAlongside, recognitionSupported, type ListenResult } from '../audio/listen';
import { PushToTalk } from './common';
import { Review } from './Review';
import { openSoundGuide } from './SoundGuide';
import { versionLabel } from '../version';
import { useApp } from '../ctx';

const SAMPLE: Record<string, string> = { sv: 'Hej! Välkommen.', pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ' };

interface SampleVoice {
  name: string;
  kind: string;
  gender: string;
  file: string;
  inUse: boolean;
}
type Samples = { text: Record<string, string>; voices: Record<string, SampleVoice[]> };
let samplesP: Promise<Samples | null> | null = null;
const loadSamples = () =>
  (samplesP ??= fetch('./audio/samples/samples.json')
    .then((r) => (r.ok ? (r.json() as Promise<Samples>) : null))
    .catch(() => null));

/** Settings → Voices: hear every available speaker and star favourites. */
function VoicePicker({ lang }: { lang: string }) {
  const { settings, setSettings } = useApp();
  const [samples, setSamples] = useState<Samples | null>(null);
  const [builtIn, setBuiltIn] = useState<Awaited<ReturnType<typeof builtInVoices>>>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    loadSamples().then(setSamples);
    builtInVoices(lang).then(setBuiltIn);
  }, [lang]);
  const list = samples?.voices[lang] ?? [];
  const picks = settings.voicePicks?.[lang] ?? [];
  const toggle = (name: string) => {
    const next = picks.includes(name) ? picks.filter((n) => n !== name) : [...picks, name];
    setSettings({ ...settings, voicePicks: { ...settings.voicePicks, [lang]: next } });
  };
  const play = async (v: SampleVoice) => {
    setPlaying(v.name);
    await playClip(`./audio/samples/${v.file}`, settings.rate + 0.1);
    setPlaying((p) => (p === v.name ? null : p));
  };
  const pickText = picks.length ? `Voices for ${lang}: ${picks.join(', ')}` : '';
  const kinds = [...new Set(list.map((v) => v.kind))];

  return (
    <div className="field voices">
      <span>Voices</span>
      <p className="hint left">
        {builtIn
          ? `Lessons use ${builtIn.engine}, ${builtIn.speakers.length} speakers picked at random for each line (${builtIn.lines} lines, works offline). Switch off any you don't like:`
          : 'No built-in voices for this language yet: lessons use the online voice.'}
      </p>
      {builtIn && (
        <div className="voice-group">
          {builtIn.names.map((name) => {
            const off = (settings.voicesOff?.[lang] ?? []).includes(name);
            const sample = list.find((v) => v.name === name);
            return (
              <div key={name} className={`voice-row${off ? ' off' : ''}${playing === name ? ' playing' : ''}`}>
                <button type="button" className="voice-play" disabled={!sample} onClick={() => sample && play(sample)} aria-label={`Play ${name}`}>
                  {playing === name ? '🔊' : '▶'}
                </button>
                <span className="voice-name">
                  {shortVoiceName(name)} <small>{sample?.gender === 'FEMALE' ? '♀' : sample?.gender === 'MALE' ? '♂' : ''}</small>
                </span>
                <label className="voice-switch">
                  <input
                    type="checkbox"
                    checked={!off}
                    onChange={(e) => {
                      const now = settings.voicesOff?.[lang] ?? [];
                      const next = e.target.checked ? now.filter((n) => n !== name) : [...now, name];
                      setSettings({ ...settings, voicesOff: { ...settings.voicesOff, [lang]: next } });
                    }}
                  />
                  <span>{off ? 'off' : 'on'}</span>
                </label>
              </div>
            );
          })}
        </div>
      )}
      {list.length > 0 && (
        <p className="hint left voice-count">
          <strong>{list.length} voices available</strong>
          {kinds.length > 1 && ` (${kinds.map((k) => `${list.filter((v) => v.kind === k).length} ${k === 'Chirp3-HD' ? 'Chirp 3 HD' : k}`).join(', ')})`}.
        </p>
      )}
      {list.length > 0 && (
        <>
          <button type="button" className="secondary" onClick={() => setOpen(!open)}>
            {open ? 'Hide other speakers' : `🎧 Hear all ${list.length} available speakers`}
          </button>
          {open && (
            <>
              <p className="hint left">
                Tap ▶ to hear a speaker. ⭐ any you'd like in your lessons, then copy your picks and send them to Claude: they get swapped in at the next update.
                <br />
                <em>“{samples!.text[lang]}”</em>
              </p>
              {kinds.map((k) => (
                <div key={k} className="voice-group">
                  <p className="voice-kind">{k === 'Chirp3-HD' ? 'Chirp 3 HD (most natural)' : k}</p>
                  {list
                    .filter((v) => v.kind === k)
                    .map((v) => (
                      <div key={v.name} className={`voice-row${playing === v.name ? ' playing' : ''}`}>
                        <button type="button" className="voice-play" onClick={() => play(v)} aria-label={`Play ${v.name}`}>
                          {playing === v.name ? '🔊' : '▶'}
                        </button>
                        <span className="voice-name">
                          {shortVoiceName(v.name)} <small>{v.gender === 'FEMALE' ? '♀' : v.gender === 'MALE' ? '♂' : ''}</small>
                          {v.inUse && <small className="voice-inuse"> in use</small>}
                        </span>
                        <button
                          type="button"
                          className={`voice-star${picks.includes(v.name) ? ' on' : ''}`}
                          onClick={() => toggle(v.name)}
                          aria-label={`Favourite ${v.name}`}
                        >
                          {picks.includes(v.name) ? '⭐' : '☆'}
                        </button>
                      </div>
                    ))}
                </div>
              ))}
              {pickText && (
                <div className="voice-picks">
                  <code>{pickText}</code>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      navigator.clipboard
                        ?.writeText(pickText)
                        .then(() => setCopied(true))
                        .catch(() => setCopied(false))
                    }
                  >
                    {copied ? '✅ Copied' : '📋 Copy my picks'}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function SettingsScreen() {
  const { pack, settings, setSettings, setProgress, script, learner, switchLearner } = useApp();
  const [deviceVoices, setDeviceVoices] = useState<string[]>([]);
  const [tested, setTested] = useState<VoiceSource | null>(getVoiceSource());
  const [mic, setMic] = useState<ListenResult | null>(null);
  const [review, setReview] = useState(false);
  const [page, setPage] = useState<'account' | LegalPage | null>(null);
  const auth = useAuth();
  useEffect(() => {
    deviceVoicesFor(pack.tts_lang).then((v) => setDeviceVoices(v.map((x) => x.name)));
  }, [pack.tts_lang]);

  const voiceText: Record<VoiceSource, string> = {
    file: 'Built-in voices (several speakers). Works offline.',
    proxy: 'Online voice (our server). Works.',
    google: 'Online voice (Google). Works.',
    device: `This device's ${pack.tts_lang} voice. The online voice didn't load.`,
    none: `No ${pack.tts_lang} voice found. Check your internet connection.`,
  };

  if (review) return <Review onBack={() => setReview(false)} />;
  if (page === 'account') return <Account onBack={() => setPage(null)} />;
  if (page) return <Legal page={page} onBack={() => setPage(null)} />;

  return (
    <div className="screen settings">
      <h2>Settings</h2>
      {learner && (
        <div className="field learner-field">
          <span>Learner</span>
          <p className="hint left">
            Learning as <strong>{learner}</strong>. Progress is saved under this name on this device.
          </p>
          <button type="button" className="secondary" onClick={switchLearner}>
            👤 Switch learner
          </button>
        </div>
      )}
      <div className="field">
        <span>Account &amp; privacy</span>
        <p className="hint left">Plan, download your data, or delete it.</p>
        <button type="button" className="secondary" onClick={() => setPage('account')}>
          🔐 Account &amp; my data
        </button>
      </div>
      {devMode() && (
        <fieldset className="field dev-box">
          <legend>Developer (preview the plans)</legend>
          <div className="seg">
            {(['guest', 'free', 'pro'] as const).map((t) => (
              <label key={t}>
                <input type="radio" name="dev-tier" checked={auth.status === ({ guest: 'guest', free: 'signed_in_free', pro: 'signed_in_pro' } as const)[t]} onChange={() => auth.setDevTier(t)} />{' '}
                {t === 'guest' ? 'Guest' : t === 'free' ? 'Free' : 'Pro'}
              </label>
            ))}
          </div>
          <p className="hint left">Mock sign-in only. Open the app with ?dev=0 to hide this box.</p>
        </fieldset>
      )}
      <label className="field">
        <span>Language</span>
        <select
          value={settings.packId}
          onChange={(e) => {
            const p = PACKS.find((x) => x.pack_id === e.target.value)!;
            setSettings({ ...settings, packId: p.pack_id, script: p.script_metadata.default_script ?? p.script_metadata.primary_script });
          }}
        >
          {PACKS.map((p) => (
            <option key={p.pack_id} value={p.pack_id}>
              {p.flag} {p.name}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="field">
        <legend>Learning style</legend>
        <label className="radio">
          <input type="radio" checked={settings.mode === 'associative'} onChange={() => setSettings({ ...settings, mode: 'associative' })} />
          <span>
            <strong>Listen first</strong>
            <small>Pictures and sound. Text stays hidden until you ask for it.</small>
          </span>
        </label>
        <label className="radio">
          <input type="radio" checked={settings.mode === 'analytical'} onChange={() => setSettings({ ...settings, mode: 'analytical' })} />
          <span>
            <strong>Read along</strong>
            <small>Spelling, pronunciation symbols and notes shown right away.</small>
          </span>
        </label>
      </fieldset>

      <label className="radio">
        <input
          type="checkbox"
          checked={settings.english !== false}
          onChange={(e) => setSettings({ ...settings, english: e.target.checked })}
        />
        <span>
          <strong>Show English</strong>
          <small>Words and sentences are shown in English with one picture, and the English is confirmed after you answer. Off: pictures only.</small>
        </span>
      </label>

      <label className="field">
        <span>Memory hooks (“sounds like…”)</span>
        <select
          value={settings.hooks ?? ''}
          onChange={(e) => setSettings({ ...settings, hooks: (e.target.value || undefined) as Settings['hooks'] })}
        >
          <option value="">Off</option>
          <option value="en">On, in English</option>
          <option value="sv">På, på svenska</option>
        </select>
        <small className="muted">A playful link from a hard word to a word you already know. Helps some people, distracts others.</small>
      </label>

      {pack.script_metadata.supported_scripts.length > 1 && (
        <label className="field">
          <span>Script</span>
          <select value={script} onChange={(e) => setSettings({ ...settings, script: e.target.value, scripts: { ...settings.scripts, [pack.pack_id]: e.target.value } })}>
            {pack.script_metadata.supported_scripts.map((s) => (
              <option key={s} value={s}>
                {s === 'Latin' && pack.script_metadata.primary_script !== 'Latin' ? 'Easy spelling first (e.g. kàr)' : s === pack.script_metadata.primary_script ? `${s} first (e.g. ਘਰ)` : s}
              </option>
            ))}
          </select>
        </label>
      )}

      {phoneticFirst(pack, script) && (
        <label className="radio">
          <input type="checkbox" checked={settings.gurmukhi !== false} onChange={(e) => setSettings({ ...settings, gurmukhi: e.target.checked })} />
          <span>
            <strong>Show {pack.script_metadata.primary_script} under the spelling</strong>
            <small>The real script, small, under each easy spelling: kàr with ਘਰ underneath. Turn off to see only the spelling.</small>
          </span>
        </label>
      )}

      <label className="radio">
        <input type="checkbox" checked={!!settings.autoMic} onChange={(e) => setSettings({ ...settings, autoMic: e.target.checked })} />
        <span>
          <strong>Start the microphone automatically</strong>
          <small>After the voice has spoken, the mic opens by itself and stops when you go quiet. Off: hold or tap the mic button.</small>
        </span>
      </label>

      {pack.script_metadata.primary_script !== 'Latin' && !phoneticFirst(pack, script) && (
        <label className="radio">
          <input type="checkbox" checked={settings.phonetic !== false} onChange={(e) => setSettings({ ...settings, phonetic: e.target.checked })} />
          <span>
            <strong>Show phonetic spelling</strong>
            <small>
              An easy English-style spelling under the {pack.script_metadata.primary_script} script, e.g. ਘੋੜਾ → ghoraa.{' '}
              <button type="button" className="link" onClick={(e) => (e.preventDefault(), openSoundGuide())}>
                How to read it
              </button>
            </small>
          </span>
        </label>
      )}

      <label className="field">
        <span>Speech speed: {settings.rate.toFixed(2)}×</span>
        <input type="range" min="0.6" max="1.1" step="0.05" value={settings.rate} onChange={(e) => setSettings({ ...settings, rate: Number(e.target.value) })} />
      </label>

      <div className="field">
        <span>Voice</span>
        <button
          type="button"
          className="secondary"
          onClick={async () => setTested(await speak(SAMPLE[pack.target_language] ?? 'Hello', pack.tts_lang, { rate: settings.rate }))}
        >
          🔊 Test voice
        </button>
        {tested && (
          <p className={tested === 'none' ? 'banner' : 'hint left'}>
            {tested === 'file' && lastSpeaker()
              ? `Speaker ${lastSpeaker()!.index + 1} of ${lastSpeaker()!.total}: ${lastSpeaker()!.name}, picked at random. Press again for another. ${voiceText.file}`
              : voiceText[tested]}
          </p>
        )}
        <p className="hint left">
          Backup voices on this device: {deviceVoices.length ? deviceVoices.join(', ') : 'none'}
        </p>
      </div>

      <VoicePicker lang={pack.target_language} />

      <div className="field">
        <span>Check the translations</span>
        <p className="hint left">The whole course as CSV, JSON or a printable list, to check with AI tools or a native speaker. Includes 🚩 flags from lessons.</p>
        <button type="button" className="secondary" onClick={() => setReview(true)}>
          📋 Review &amp; export
        </button>
      </div>

      <div className="field">
        <span>Speaking</span>
        {recognitionSupported() ? (
          <div className="mic-test">
            <p className="hint left">Test the microphone: hold the button, wait for “Speak now…”, then say something in {pack.name}.</p>
            <PushToTalk onResult={setMic} label="Test microphone" compact />
            {mic && (
              <p className="mic-result">
                {mic.transcripts.length ? (
                  <>
                    ✅ Heard: “{mic.transcripts[0]}”
                  </>
                ) : (
                  <>❌ Nothing recognised. Error code: {mic.rawError ?? mic.error}</>
                )}
                <br />
                <span className="muted small">
                  Your-voice playback: {canRecordAlongside() ? 'on' : 'off on this device (it would block the microphone)'}
                </span>
              </p>
            )}
          </div>
        ) : (
          <p className="hint left">This browser can’t check speech. Use Chrome (Android or computer) for push-to-talk.</p>
        )}
      </div>

      <button
        type="button"
        className="danger"
        onClick={() => {
          if (confirm(`Reset all progress for ${pack.name}?`)) {
            const p = emptyProgress();
            saveProgress(pack.pack_id, p);
            setProgress(p);
          }
        }}
      >
        Reset progress for {pack.name}
      </button>
      {learner && (
        <button type="button" className="danger" onClick={() => setPage('account')}>
          Erase {learner}…
        </button>
      )}
      <p className="muted small">
        {appConfig.name} · pack {pack.pack_id}. Progress is stored on this device only.
      </p>
      <p className="legal-links small">
        {(['privacy', 'terms', 'refund'] as const).map((l, i) => (
          <span key={l}>
            {i > 0 && ' · '}
            <button type="button" className="link-btn" onClick={() => setPage(l)}>
              {LEGAL_TITLES[l]}
            </button>
          </span>
        ))}
      </p>
      <p className="version">{versionLabel()}</p>
    </div>
  );
}
