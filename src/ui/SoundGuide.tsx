import { useEffect, useState } from 'react';
import { useApp } from '../ctx';
import { ScriptText, usePlayer } from './common';
import { useBack } from './back';

/** Open the sound guide from anywhere (the ⓘ next to a phonetic spelling, Settings, a tip). */
export const openSoundGuide = () => window.dispatchEvent(new Event('open-sound-guide'));

interface Row {
  ph: string;
  how: string;
  ex: string; // Gurmukhi example (a word the app has audio for)
  exPh: string;
}

/** How to read the easy phonetic spelling. Punjabi sounds are not English sounds. */
const PA_GUIDE: { title: string; rows: Row[] }[] = [
  {
    title: 'Vowels',
    rows: [
      { ph: 'aa', how: 'long, open, like a in “father”', ex: 'ਚਾਹ', exPh: 'chaah' },
      { ph: 'a', how: 'short and relaxed, like u in “cup”, never like a in “cat”', ex: 'ਘਰ', exPh: 'ghar' },
      { ph: 'i', how: 'short, like i in “sit”', ex: 'ਦਿਲ', exPh: 'dil' },
      { ph: 'ee', how: 'long, like ee in “see”', ex: 'ਧੀ', exPh: 'tee' },
      { ph: 'u', how: 'short, like u in “put”', ex: 'ਪੁੱਤਰ', exPh: 'puttar' },
      { ph: 'oo', how: 'long, like oo in “food”', ex: 'ਬੂਹਾ', exPh: 'boohaa' },
      { ph: 'e', how: 'like é in “café”, one pure sound (not “ay-ee”)', ex: 'ਘੋੜੇ', exPh: 'ghore' },
      { ph: 'ai', how: 'open e, like e in “bed” but longer: ਹੈ (hai) sounds like “heh”, not “high”', ex: 'ਭੈਣ', exPh: 'pain' },
      { ph: 'o', how: 'like o in “go” but pure, without the w at the end: ਹੋ (ho)', ex: 'ਘੋੜਾ', exPh: 'ghoraa' },
      { ph: 'au', how: 'like aw in “saw”, not “ow”', ex: 'ਪਕੌੜਾ', exPh: 'pakauraa' },
      { ph: 'n (nasal)', how: 'the vowel goes through the nose; no real n at the end: ਮਾਂ, ਹਾਂ, ਨਹੀਂ', ex: 'ਮਾਂ', exPh: 'maan' },
    ],
  },
  {
    title: 'Consonants',
    rows: [
      { ph: 't, d', how: 'soft: tongue on the back of the teeth (ਤ ਦ)', ex: 'ਤਾਲ', exPh: 'taal' },
      { ph: 'T, D', how: 'hard: tip of the tongue curled back (ਟ ਡ)', ex: 'ਟਾਲ', exPh: 'Taal' },
      { ph: 'r', how: 'a quick tap; ੜ (in ghoraa) is tapped with the tongue curled back', ex: 'ਘੋੜਾ', exPh: 'ghoraa' },
      { ph: 'kh, ph, th, chh', how: 'with a puff of air; th is t + air, never English “th”', ex: 'ਪੱਖਾ', exPh: 'pakkhaa' },
      { ph: 'k, p, t, ch', how: 'without a puff of air (hold a hand in front of your mouth: it shouldn’t move)', ex: 'ਕਮਰਾ', exPh: 'kamraa' },
      { ph: 'double letter', how: 'kk, tt, pp…: hold the sound a moment (ੱ). It changes the word: ਪਕਾ / ਪੱਕਾ', ex: 'ਪੱਕਾ', exPh: 'pakkaa' },
    ],
  },
  {
    title: 'Tones',
    rows: [
      { ph: '· low tone', how: 'ਘ ਝ ਢ ਧ ਭ at the start: say k, ch, T, t, p and let the voice dip low and rise. So ਘਰ is “kàr”, ਭਰਾ is “pràa”.', ex: 'ਭਰਾ', exPh: 'praa · low tone' },
      { ph: '· high tone', how: 'ਹ after a vowel (and ਘ ਝ ਢ ਧ ਭ in the middle) makes the voice rise and fall: ਚਾਹ', ex: 'ਚਾਹ', exPh: 'chaah · high tone' },
    ],
  },
];

export function SoundGuide() {
  const { pack } = useApp();
  const [open, setOpen] = useState(false);
  const { play } = usePlayer();
  useBack(open, () => setOpen(false));
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('open-sound-guide', on);
    return () => window.removeEventListener('open-sound-guide', on);
  }, []);
  if (!open || pack.target_language !== 'pa') return null;
  return (
    <div className="sheet-backdrop" onClick={() => setOpen(false)} role="dialog" aria-label="How to read the phonetic spelling">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>How to read 🗣 spellings</h3>
          <button type="button" className="link" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <p className="hint left">
          The 🗣 line is an easy spelling of how the Punjabi sounds, using English letters. The letters mean the sounds below, not their usual
          English sounds. Tap ▶ to hear each example.
        </p>
        {PA_GUIDE.map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            <table className="guide-table">
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.ph + r.ex}>
                    <td className="guide-ph">{r.ph}</td>
                    <td>{r.how}</td>
                    <td className="guide-ex">
                      <button type="button" className="voice-play" onClick={() => play(r.ex, r.ex)} aria-label={`Hear ${r.exPh}`}>
                        ▶
                      </button>
                      <ScriptText script="Gurmukhi">{r.ex}</ScriptText>
                      <small>{r.exPh}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
