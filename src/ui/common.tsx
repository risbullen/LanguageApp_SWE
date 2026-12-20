import { createPortal } from 'react-dom';
import { Children, cloneElement, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Form, Lexeme, ScriptId } from '../content/schema';
import { formVisual, inScript, mixedPhonetic, phoneticFirst, phoneticOf, singlePicture } from '../content/index';
import { isGurmukhi } from '../content/translit';
import { devanagariToGurmukhi } from '../engine/match';
import { speak, stopSpeaking, whenQuiet } from '../audio/audioService';
import { myFlags, toggleFlag, type Settings } from '../engine/store';
import { listen, markRecorderConflict, recognitionSupported, type ListenResult } from '../audio/listen';
import { useApp } from '../ctx';
import { VisualContent } from './pics';

/** Text in a target-language script, with the right direction, font and line height. */
export function ScriptText({
  children,
  script,
  className = '',
  big,
}: {
  children: ReactNode;
  script: ScriptId;
  className?: string;
  big?: boolean;
}) {
  const { pack, settings } = useApp();
  if (phoneticFirst(pack, script)) {
    // phonetics first: the easy spelling big, the real script small underneath
    const original: string[] = [];
    const spelled = spell(children, (t) => {
      original.push(t);
      return isGurmukhi(t) ? phoneticOf(pack, t) : t;
    });
    const under = original.join('').trim();
    return (
      <span className={`script-text ph-first ${big ? 'big' : ''} ${className}`} data-script="Latin" dir="ltr" lang="en">
        <span className="ph-main">{spelled}</span>
        {under && isGurmukhi(under) && settings.gurmukhi !== false && (
          <small className="script-under" lang="pa-Guru" data-script={pack.script_metadata.primary_script}>
            {under}
          </small>
        )}
      </span>
    );
  }
  return (
    <span
      className={`script-text ${big ? 'big' : ''} ${className}`}
      data-script={script}
      dir="ltr"
      lang={script === 'Gurmukhi' ? 'pa-Guru' : undefined}
    >
      {children}
    </span>
  );
}

/** The same tree with every string in plain elements passed through `f` (components are left alone). */
function spell(node: ReactNode, f: (t: string) => string): ReactNode {
  if (typeof node === 'string') return f(node);
  if (Array.isArray(node)) return Children.map(node, (n) => spell(n, f));
  if (isValidElement<{ children?: ReactNode }>(node) && typeof node.type === 'string' && node.props.children !== undefined)
    return cloneElement(node, undefined, spell(node.props.children, f));
  return node;
}

/** English with target-language words in it (tips, feedback): phonetic-first packs spell those words out. */
export function Mixed({ text }: { text: string }) {
  const { pack, script } = useApp();
  return <>{phoneticFirst(pack, script) ? mixedPhonetic(pack, text) : text}</>;
}

/** What speech recognition heard, shown like the course text: in the easy spelling when that comes first
 *  (Chrome's Punjabi recogniser answers in Gurmukhi, sometimes in Hindi script). */
export function useHeardText() {
  const { pack, script } = useApp();
  return (t: string) => (phoneticFirst(pack, script) ? mixedPhonetic(pack, devanagariToGurmukhi(t)) : t);
}

/** Returns a function that plays an item and a flag for "currently playing". */
export function usePlayer() {
  const { pack, settings } = useApp();
  const [playing, setPlaying] = useState(false);
  // audioId is kept as a stable key for future recorded audio packs
  const [failed, setFailed] = useState(false);
  const play = async (_audioId: string, text: string) => {
    setPlaying(true);
    try {
      setFailed((await speak(text, pack.tts_lang, { rate: settings.rate })) === 'none');
    } finally {
      setPlaying(false);
    }
  };
  return { play, playing, failed };
}

export function SpeakerButton({ audioId, text, auto, label }: { audioId: string; text: string; auto?: boolean; label?: string }) {
  const { play, playing, failed } = usePlayer();
  const done = useRef<string | null>(null);
  useEffect(() => {
    // plays by itself once per word (again when the same screen gets a new word)
    if (auto && done.current !== audioId) {
      done.current = audioId;
      const t = setTimeout(() => play(audioId, text), 250);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioId, auto]);
  return (
    <button
      type="button"
      className={`speaker ${playing ? 'playing' : ''} ${failed ? 'pulse' : ''}`}
      onClick={() => play(audioId, text)}
      aria-label={label ?? 'Listen'}
    >
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/** Written form in the learner's chosen script. */
export function useText() {
  const { pack, script } = useApp();
  return (f: { text: string; alt?: Form['alt'] }) => inScript(f, script, pack.script_metadata.primary_script);
}

/** Extra layer shown only on demand: transliteration + IPA + notes (progressive disclosure). */
export function Details({ lex, form }: { lex?: Lexeme; form: { text: string; alt?: Form['alt']; ipa?: string } }) {
  const { pack } = useApp();
  // how it sounds is always shown; it can be folded away
  const [open, setOpen] = useState(true);
  const latin = pack.script_metadata.primary_script !== 'Latin' ? form.alt?.Latin : undefined;
  const ipa = form.ipa ?? lex?.forms[0].ipa;
  if (!latin && !ipa && !lex?.note && !lex?.prosodic_class) return null;
  if (!open)
    return (
      <button type="button" className="link" onClick={() => setOpen(true)}>
        How it sounds
      </button>
    );
  return (
    <div className="details" onClick={() => setOpen(false)} title="Tap to hide">
      {latin && <span className="translit">{latin}</span>}
      {ipa && <span className="ipa">{ipa}</span>}
      {lex?.prosodic_class && <span className="tag">{lex.prosodic_class.replace('_', ' ')}</span>}
      {lex?.note && <p className="note">{lex.note}</p>}
    </div>
  );
}

export function Visual({ children, size = 'xl' }: { children: ReactNode; size?: 'xl' | 'lg' | 'md' }) {
  const fit = typeof children === 'string' ? visualClass(children) : '';
  return (
    <div className={`visual visual-${size} ${fit}`} aria-hidden="true">
      {typeof children === 'string' ? <VisualContent v={children} /> : children}
    </div>
  );
}

/** ⏪ for past-tense forms, ⏩ for future: time stays visible without a picture puzzle. */
export function tenseChip(tag: string): string | null {
  if (/^past/.test(tag)) return '⏪ past';
  if (/^fut/.test(tag)) return '⏩ future';
  return null;
}

/**
 * The prompt for a word or phrase: its English meaning with at most ONE picture (🐎, ☕),
 * plus ⏪/⏩ for tense. Letters are cued by their sound instead (never by the letter itself).
 * With "Show English" off, the old picture-only cue is used.
 */
export function Cue({
  lex,
  tag,
  size = 'lg',
  pictureOnly,
  enFirst,
}: {
  lex: Lexeme;
  tag?: string;
  size?: 'xl' | 'lg' | 'md';
  pictureOnly?: boolean;
  /** answer cards: the English is the answer, the picture a small reminder beside it */
  enFirst?: boolean;
}) {
  const { pack, settings } = useApp();
  const f = (tag && lex.forms.find((x) => x.tag === tag)) || lex.forms[0];
  if (lex.pos === 'letter')
    return (
      <div className={`cue cue-${size} cue-letter`}>
        {f.alt?.Phonetic && <span className="cue-sound">🗣 {f.alt.Phonetic}</span>}
        {f.en && (
          <span className="cue-en" lang="en">
            {f.en}
          </span>
        )}
      </div>
    );
  if (settings.english === false || pictureOnly) return <Visual size={size}>{formVisual(pack, lex, f.tag)}</Visual>;
  const pic = singlePicture(lex);
  const tense = tenseChip(f.tag);
  return (
    <div className={`cue cue-${size} ${enFirst ? 'cue-enfirst' : ''}`}>
      {pic && (
        <span className="cue-pic" aria-hidden="true">
          <VisualContent v={pic} />
        </span>
      )}
      <span className="cue-en" lang="en">
        {tense && <span className="cue-tense">{tense}</span>}
        {f.en ?? lex.gloss ?? ''}
      </span>
    </div>
  );
}

export function Continue({ onClick, label = 'Continue', tone }: { onClick: () => void; label?: string; tone?: 'good' | 'fix' }) {
  // rendered on <body>: a fixed bar inside the sliding lesson step would stick to the step, not the screen
  const bar = (
    <div className={`continue-bar ${tone ?? ''}`}>
      <button type="button" className="primary" onClick={onClick} autoFocus>
        {label}
      </button>
    </div>
  );
  return typeof document === 'undefined' ? bar : createPortal(bar, document.body);
}

/** Highlight the inflection ("bent form") after the stem. */
export function Inflected({ text, stem, script }: { text: string; stem?: number; script: ScriptId }) {
  const chars = [...text];
  if (stem === undefined || stem >= chars.length) return <ScriptText script={script}>{text}</ScriptText>;
  return (
    <ScriptText script={script}>
      {chars.slice(0, stem).join('')}
      <mark>{chars.slice(stem).join('')}</mark>
    </ScriptText>
  );
}

const BADGES: Record<string, [string, string]> = {
  prime: ['Listen', 'blue'],
  listen_pick: ['Listen & choose', 'yellow'],
  structured: ['Listen to the ending', 'yellow'],
  rule: ['Pattern', 'purple'],
  minimal_pair: ['Sound pairs', 'purple'],
  tiles: ['Build the word', 'blue'],
  cloze: ['Finish the word', 'purple'],
  article: ['En or ett?', 'purple'],
  speak: ['Say it', 'green'],
  dialogue: ['Conversation', 'green'],
  sentence: ['Build the sentence', 'blue'],
  song_line: ['Song', 'yellow'],
  song_full: ['Sing along', 'yellow'],
  fluency: ['Speaking sprint', 'green'],
  read: ['Read it', 'purple'],
  combo_listen: ['Words together', 'yellow'],
  combo_build: ['Build the sentence', 'blue'],
  transform: ['Say the form', 'green'],
  story: ['Story', 'yellow'],
  story_q: ['Answer out loud', 'green'],
  free_talk: ['Open talk', 'green'],
  match_pairs: ['Match pairs', 'yellow'],
  word_order: ['Word order', 'purple'],
};
export function Badge({ kind, retry, hard }: { kind: string; retry?: boolean; hard?: boolean }) {
  const [label, tone] = BADGES[kind] ?? [kind, 'blue'];
  return (
    <div className="badges">
      <span className={`badge ${tone}`}>{label}</span>
      {retry && <span className="badge amber">Again</span>}
      {hard && <span className="badge red">Hard</span>}
    </div>
  );
}

/**
 * Push-to-talk. Hold to speak and release to finish, or tap once to start (it stops by
 * itself when you go quiet; tap again to stop early).
 */
export function PushToTalk({
  onResult,
  label = 'Hold to talk',
  compact,
  autoStart,
}: {
  onResult: (r: ListenResult) => void;
  label?: string;
  compact?: boolean;
  /** open the mic by itself once the voice is done: if the setting is on, or 'always' */
  autoStart?: boolean | 'always';
}) {
  const { pack, settings } = useApp();
  // starting = mic is warming up (Android takes ~½ s); listening = speak now
  const [state, setStateRaw] = useState<'idle' | 'starting' | 'listening' | 'thinking'>('idle');
  const stateRef = useRef(state);
  const setState = (v: typeof state) => {
    stateRef.current = v;
    setStateRaw(v);
  };
  const [partial, setPartial] = useState('');
  const shown = useHeardText();
  const [retrying, setRetrying] = useState(false);
  const session = useRef<ReturnType<typeof listen> | null>(null);
  const pressedAt = useRef(0);
  const holdMode = useRef(false);

  useEffect(() => () => session.current?.stop(), []);

  // Auto-start: wait for the model voice to begin and finish, then listen (tap mode).
  useEffect(() => {
    if (!autoStart || (autoStart !== 'always' && !settings.autoMic) || !recognitionSupported()) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      await whenQuiet();
      if (!cancelled && stateRef.current === 'idle') {
        holdMode.current = false;
        begin();
      }
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!recognitionSupported()) return null;

  const begin = (isRetry = false) => {
    stopSpeaking();
    setPartial('');
    setState('starting');
    const s = listen(pack.tts_lang, setPartial, () => {
      if (stateRef.current === 'starting') setState('listening');
    });
    session.current = s;
    s.result.then((r) => {
      if (session.current !== s) return;
      session.current = null;
      // Heard nothing while also recording? The phone probably gave the mic to the
      // recorder. Remember that and listen once more without it.
      if (r.error === 'no-speech' && r.usedRecorder && !isRetry) {
        markRecorderConflict();
        setRetrying(true);
        holdMode.current = false;
        return begin(true);
      }
      setRetrying(false);
      setState('idle');
      onResult(r);
    });
  };
  const end = () => {
    if (!session.current) return;
    setState('thinking');
    session.current.stop();
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    if (stateRef.current === 'listening' || stateRef.current === 'starting') {
      // second tap in tap-mode
      holdMode.current = false;
      return end();
    }
    if (stateRef.current !== 'idle') return;
    pressedAt.current = Date.now();
    holdMode.current = true;
    begin();
  };
  const up = () => {
    if (!holdMode.current) return;
    holdMode.current = false;
    // A long press = push-to-talk. A short tap, or a release before the mic was even
    // ready, keeps listening until you go quiet (so early words are never cut off).
    if (stateRef.current === 'listening' && Date.now() - pressedAt.current > 400) end();
  };

  return (
    <div className={`ptt ${compact ? 'compact' : ''}`}>
      <button
        type="button"
        className={`ptt-btn ${state}`}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && stateRef.current === 'idle') {
            e.preventDefault();
            begin();
          }
        }}
        aria-label={state === 'listening' ? 'Listening. Release or tap to stop' : label}
      >
        <svg viewBox="0 0 24 24" width={compact ? 26 : 40} height={compact ? 26 : 40} aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      <span className="ptt-label" aria-live="polite">
        {state === 'starting'
          ? 'Starting the mic…'
          : state === 'listening'
            ? shown(partial) || (retrying ? 'Once more, speak now…' : 'Speak now…')
            : state === 'thinking'
              ? 'One moment…'
              : label}
      </span>
    </div>
  );
}

/** Target-language text where every word can be tapped to hear it on its own. */
export function TapWords({ text }: { text: string }) {
  const { script } = useApp();
  const { play } = usePlayer();
  const words = text.split(/(\s+)/);
  return (
    <ScriptText script={script} className="tap-words">
      {words.map((w, i) => {
        const clean = w.replace(/[^\p{L}\p{M}\p{N}'-]/gu, '');
        if (!clean) return <span key={i}>{w}</span>;
        return (
          <button type="button" key={i} className="tap-word" onClick={() => play(`word.${clean}`, clean)} title="Tap to hear">
            {w}
          </button>
        );
      })}
    </ScriptText>
  );
}

/** English meaning, shown only after an answer (setting can turn it off). */
export function English({ text }: { text?: string }) {
  const { settings } = useApp();
  if (!text || settings.english === false) return null;
  return (
    <p className="english" lang="en">
      <span aria-hidden="true">🇬🇧</span> {text}
    </p>
  );
}

/** Emoji strings get smaller as they get longer, so picture-sentences fit. */
export function visualClass(v: string): string {
  if (v.includes('pic:')) return 'v-pic';
  const n = graphemesCount(v);
  return n <= 2 ? '' : n <= 3 ? 'v-3' : n <= 4 ? 'v-4' : 'v-5';
}
function graphemesCount(v: string): number {
  const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(v)].length : Array.from(v).length;
}

/**
 * The Swedish word or sentence under a picture, faint: readable with a little effort,
 * so the picture stays the main cue. Tap to see it clearly (and anything else revealed).
 */
export function FaintText({ text, onReveal, form }: { text: string; onReveal?: () => void; form?: { alt?: { Phonetic?: string } } }) {
  const { script, settings } = useApp();
  const [full, setFull] = useState(settings.mode === 'analytical');
  return (
    <>
      <button
        type="button"
        className={`faint ${full ? 'full' : ''}`}
        onClick={() => {
          setFull(true);
          onReveal?.();
        }}
        title="Tap to see it clearly"
      >
        <ScriptText script={script}>{text}</ScriptText>
      </button>
      {/* how it sounds is always readable: the script can stay faint, the sound shouldn't */}
      <Phonetic form={form} />
    </>
  );
}

/**
 * Easy English spelling under Gurmukhi text (e.g. "ghoraa · low tone"), so a
 * learner can read it aloud before they know the script. Nothing for Latin-script packs.
 */
export function Phonetic({ form }: { form?: { alt?: { Phonetic?: string } } }) {
  const { pack, settings, script } = useApp();
  const ph = form?.alt?.Phonetic;
  // phonetic-first: the spelling is already the main text
  if (!ph || pack.script_metadata.primary_script === 'Latin' || settings.phonetic === false || phoneticFirst(pack, script)) return null;
  return (
    <span className="phonetic" lang="en">
      🗣 {ph}
      {/* how to read it: a span, not a button, because it can sit inside an answer button */}
      <span
        role="button"
        tabIndex={0}
        className="phonetic-help"
        aria-label="How to read this spelling"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          window.dispatchEvent(new Event('open-sound-guide'));
        }}
      >
        ⓘ
      </span>
    </span>
  );
}

/**
 * 🚩 "This translation looks wrong": marks an item while playing. Saved per learner, and
 * included in Settings → Review & export so it can be checked with a native speaker.
 */
export function FlagButton({ id, text }: { id: string; text: string }) {
  const { pack } = useApp();
  const [on, setOn] = useState(() => myFlags().some((f) => f.id === id && f.pack === pack.pack_id));
  return (
    <button
      type="button"
      className={`flag-btn ${on ? 'on' : ''}`}
      onClick={() => {
        if (on) {
          toggleFlag({ id, pack: pack.pack_id, text, note: '' }, false);
          return setOn(false);
        }
        const note = window.prompt('What looks wrong? (optional: a better translation or a note)', '');
        if (note === null) return;
        toggleFlag({ id, pack: pack.pack_id, text, note }, true);
        setOn(true);
      }}
      aria-label={on ? 'Flagged as looking wrong. Tap to unflag' : 'Flag: the translation looks wrong'}
      title={on ? 'Flagged' : 'Translation looks wrong?'}
    >
      {on ? '🚩 Flagged' : '⚑ Flag'}
    </button>
  );
}

/** "I don't know": no points, shows the answer, and the item comes back later in the lesson. */
export function DontKnow({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="link dont-know" onClick={onClick}>
      I don’t know
    </button>
  );
}

/** The word's memory hook ("sounds like…") in the learner's chosen language; nothing when hooks are off. */
export function hookFor(lex: Lexeme, lang: Settings['hooks']): string | null {
  if (!lang || !lex.hooks) return null;
  return lex.hooks[lang] ?? lex.hooks.en ?? null;
}
export function MemoryHook({ lex }: { lex: Lexeme }) {
  const { settings } = useApp();
  const h = hookFor(lex, settings.hooks);
  if (!h) return null;
  return (
    <p className="memory-hook">
      <span aria-hidden="true">💡</span> {h}
    </p>
  );
}
