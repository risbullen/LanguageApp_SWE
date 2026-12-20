import { useEffect, useRef, useState } from 'react';
import type { Step } from '../engine/session';
import { useApp } from '../ctx';
import { graphemes } from '../content/index';
import { Continue, English, FlagButton, Mixed, Phonetic, PushToTalk, ScriptText, SpeakerButton, TapWords, useHeardText, usePlayer, useText } from './common';
import type { Done } from './exercises';
import { speak } from '../audio/audioService';
import { recognitionSupported, type ListenResult } from '../audio/listen';
import { pickChoice } from '../engine/match';

interface Line {
  who: 'them' | 'me';
  text: string;
  shown: string;
  audio: string;
  visual?: string;
  speaker?: string;
  note?: string;
  heard?: string;
  register?: string;
  fit?: 'ok' | 'meh' | 'no';
  en?: string;
  spoken?: string;
  phonetic?: string;
  /** review-export id, for the 🚩 flag */
  rowId: string;
}

/* ───────────── 6 · Communicative capstone: a short branching conversation ───────────── */
export function Dialogue({ step, onDone }: { step: Extract<Step, { kind: 'dialogue' }>; onDone: Done }) {
  const shown = useHeardText();
  const { pack, script, settings } = useApp();
  const t = useText();
  const { play } = usePlayer();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const dlg = (step.dialogueId ? unit.mini_dialogues?.find((d) => d.id === step.dialogueId) : undefined) ?? unit.dialogue!;
  const dlgKey = step.dialogueId ?? unit.id;
  const nodes = new Map(dlg.nodes.map((n) => [n.id, n]));
  const [nodeId, setNodeId] = useState<string | null>(dlg.start);
  const [log, setLog] = useState<Line[]>([]);
  const [revealed, setRevealed] = useState(settings.mode === 'analytical');
  const [turn, setTurn] = useState(0); // re-run the speaker's line even when a choice loops back
  const [miss, setMiss] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); // while your reply and their answer are playing
  const [hinted, setHinted] = useState<Set<string>>(new Set()); // nodes where a grammar hint was already given
  const canTalk = recognitionSupported();
  // the newest bubble (or the reply buttons) glides into view by itself
  const bottom = useRef<HTMLDivElement>(null);
  const node = nodeId ? nodes.get(nodeId) : undefined;
  const nodeAudio = (id: string) => `dlg.${dlgKey}.${id}`;
  const rowId = (nid: string, choice?: number) => `dlg:${unit.id}:${step.dialogueId ?? 'final'}:${nid}${choice === undefined ? '' : `:${choice}`}`;

  // interlocutor speaks when a node becomes active
  useEffect(() => {
    if (!node) return;
    setLog((l) => [...l, { who: 'them', text: node.line, shown: t({ text: node.line, alt: node.alt }), audio: nodeAudio(node.id), visual: node.visual, speaker: node.speaker, en: node.en, spoken: node.spoken, phonetic: node.alt?.Phonetic, rowId: rowId(node.id) }]);
    setRevealed(settings.mode === 'analytical');
    const tm = setTimeout(() => play(nodeAudio(node.id), node.line), 300);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, turn]);

  const choose = async (i: number, heard?: string) => {
    if (busy) return;
    setBusy(true);
    const c = node!.choices[i];
    setMiss(null);
    // A grammar slip ("understood, but…") gets a hint and one more try first; the partner
    // only recasts it if it happens again. Prompts lead to more self-repair than recasts.
    const giveHint = c.fit === 'meh' && !!c.recast && !hinted.has(node!.id);
    const me: Line = {
      who: 'me',
      text: c.text,
      shown: t(c),
      spoken: c.spoken,
      audio: `${nodeAudio(node!.id)}.${i}`,
      note: giveHint ? `💡 ${c.feedback ?? 'Almost!'} Try once more.` : c.feedback,
      fit: c.fit,
      heard,
      register: c.register,
      en: giveHint ? undefined : c.en,
      phonetic: c.alt?.Phonetic,
      rowId: rowId(node!.id, i),
    };
    setLog((l) => [...l, me]);
    if (giveHint) {
      setHinted((h) => new Set(h).add(node!.id));
      setBusy(false);
      return; // same question, answer again
    }
    // your reply is spoken aloud too, so every turn of the conversation is heard
    await play(me.audio, c.text);
    if (c.recast) {
      // the interlocutor reformulates correctly, as a real person would (corrective recast)
      setLog((l) => [
        ...l,
        { who: 'them', text: c.recast!, shown: t({ text: c.recast!, alt: c.recast_alt }), phonetic: c.recast_alt?.Phonetic, audio: `recast.${dlgKey}.${node!.id}.${i}`, speaker: node!.speaker, en: c.recast_en, rowId: `${rowId(node!.id, i)}:recast` },
      ]);
      await speak(c.recast, pack.tts_lang, { rate: settings.rate });
    }
    setBusy(false);
    setNodeId(c.next);
    setTurn((n) => n + 1);
  };

  /** Spoken answer → whichever offered reply it matches best. */
  const onSpoken = (r: ListenResult) => {
    if (r.error === 'not-allowed') return setMiss('The microphone is blocked. Tap an answer instead.');
    if (r.error && r.error !== 'no-speech') return setMiss('Speech recognition isn’t working right now. Tap an answer instead.');
    const picked = pickChoice(
      node!.choices.map((c) => (c.spoken ? [c.text, c.spoken] : c.text)),
      r.transcripts,
    );
    if (!picked) return setMiss(r.transcripts[0] ? `Heard “${shown(r.transcripts[0])}”. That's not one of the answers. Try again, or tap one.` : 'Didn’t catch that. Try again, or tap an answer.');
    choose(picked.index, picked.match.heard);
  };

  const finished = nodeId === null;
  useEffect(() => {
    if (log.length < 2) return; // the first line is already in view
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => bottom.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' }), 120);
    return () => clearTimeout(t);
  }, [log.length, busy, finished, miss]);
  const lastMine = [...log].reverse().find((l) => l.who === 'me');

  return (
    <div className="exercise dialogue">
      <p className="scene">{dlg.scene}</p>
      <div className="chat" aria-live="polite">
        {log.map((line, i) => {
          const isCurrent = line.who === 'them' && i === log.length - 1 && !finished;
          const hide = isCurrent && !revealed;
          return (
            <div key={i} className={`bubble-row ${line.who}`}>
              {line.who === 'them' && <span className="avatar" aria-hidden="true">{line.speaker ?? dlg.nodes[0].speaker}</span>}
              <div className={`bubble ${line.fit ?? ''}`}>
                {line.visual && graphemes(line.visual).length <= 2 && <div className="bubble-visual" aria-hidden="true">{line.visual}</div>}
                {hide ? (
                  <button type="button" className="link" onClick={() => setRevealed(true)}>
                    Show text
                  </button>
                ) : (
                  <>
                    {line.who === 'them' && pack.characters[line.speaker ?? dlg.nodes[0].speaker] && (
                      <span className="speaker-name">{pack.characters[line.speaker ?? dlg.nodes[0].speaker]}</span>
                    )}
                    {line.who === 'them' ? <TapWords text={line.shown} /> : <ScriptText script={script}>{line.shown}</ScriptText>}
                  </>
                )}
                {line.who === 'them' && <SpeakerButton audioId={line.audio} text={line.text} />}
                {!hide && <Phonetic form={{ alt: { Phonetic: line.phonetic } }} />}
                {line.spoken && !hide && <p className="spoken-form">🗣️ {line.spoken}</p>}
                {/* English once that turn is over, to confirm what was said (right away for a hard new language) */}
                {(!isCurrent || (pack.dialogue_support === 'english' && !hide)) && <English text={line.en} />}
                {line.heard && <p className="bubble-note">🎤 “{shown(line.heard)}”</p>}
                {line.register && <span className="register-tag">{line.register}</span>}
                {line.note && (
                  <p className="bubble-note">
                    <Mixed text={line.note} />
                  </p>
                )}
                {!isCurrent && <FlagButton id={line.rowId} text={line.text} />}
              </div>
            </div>
          );
        })}
      </div>
      {node && !busy && (
        <div className="choices">
          {canTalk && <PushToTalk key={`${nodeId}-${turn}-${log.length}`} onResult={onSpoken} label="Hold and say your answer" autoStart />}
          {miss && (
            <p className="mismatch" role="alert" key={miss + turn + log.length}>
              <span aria-hidden="true">✋</span> {miss}
            </p>
          )}
          <p className="choices-label">{canTalk ? 'Say one of these, or tap it:' : 'Tap your answer:'}</p>
          {node.choices.map((c, i) => (
            <div key={i} className="choice-row">
              <button type="button" className="option choice" onClick={() => choose(i)}>
                <ScriptText script={script}>{t(c)}</ScriptText>
                <Phonetic form={c} />
                {pack.dialogue_support === 'english' && c.en && (
                  // (the note on a deliberate slip, e.g. "(wrong: rotiaan)", would give the answer away)
                  <span className="choice-en">{c.fit === 'meh' ? c.en.replace(/\s*\([^)]*\)\s*$/, '') : c.en}</span>
                )}
              </button>
              <SpeakerButton audioId={`${nodeAudio(node.id)}.${i}`} text={c.text} label="Hear this answer" />
            </div>
          ))}
        </div>
      )}
      <div ref={bottom} className="chat-bottom" />
      {finished && (
        <>
          <p className="center-text done-line">{lastMine?.fit === 'ok' ? 'Conversation complete 🎉' : 'Conversation complete. Nice work getting through it.'}</p>
          <Continue onClick={() => onDone(null)} />
        </>
      )}
    </div>
  );
}
