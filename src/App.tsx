import { useEffect, useMemo, useState } from 'react';
import { getPack, PACKS } from './content/index';
import type { ScriptId } from './content/schema';
import { lastLearner, loadProgress, loadSettings, saveSettings, selectLearner, type Progress, type Settings } from './engine/store';
import { Learners } from './ui/Learners';
import { SoundGuide } from './ui/SoundGuide';
import { Ctx } from './ctx';
import { Home } from './ui/Home';
import { Session } from './ui/Session';
import { UnitIntro } from './ui/UnitIntro';
import { nextUnit } from './engine/progress';
import { SettingsScreen } from './ui/Settings';
import { Shop } from './ui/Shop';
import { onVoiceSource, setVoicesOff, unlockAudio, type VoiceSource } from './audio/audioService';
import { sfx } from './audio/sfx';
import { useBack } from './ui/back';
import { Practice, type PracticeRun } from './ui/Practice';
import { appConfig } from './config/app';

type Tab = 'home' | 'practice' | 'shop' | 'settings';

const DEFAULTS: Settings = { packId: (PACKS.find((p) => p.target_language === appConfig.defaultPack) ?? PACKS[0]).pack_id, mode: 'associative', script: 'Latin', rate: 0.9, english: true };

export default function App() {
  // the last learner on this device carries on; otherwise ask "who's learning?"
  const [learner, setLearner] = useState<string | null>(() => {
    const last = lastLearner();
    return last ? selectLearner(last) : null;
  });
  const [picking, setPicking] = useState(false);
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(DEFAULTS));
  const pack = getPack(settings.packId);
  const [progress, setProgress] = useState<Progress>(() => loadProgress(pack.pack_id));
  const [tab, setTab] = useState<Tab>('home');
  const [unit, setUnit] = useState<string | null>(null);
  // a unit opens on its intro page (all its words), then runs lesson after lesson
  const [inLesson, setInLesson] = useState(false);
  const [run, setRun] = useState(0);
  // a Practice-hub run (review, mistakes, sound pairs, a conversation again)
  const [practiceRun, setPracticeRun] = useState<PracticeRun | null>(null);
  const openUnit = (id: string | null) => {
    setUnit(id);
    setInLesson(false);
  };

  const [voice, setVoice] = useState<VoiceSource | null>(null);
  // the phone's back button steps back inside the app (a lesson handles its own back: save and leave)
  useBack(!!unit && !inLesson, () => openUnit(null));
  useBack(!unit && tab !== 'home', () => setTab('home'));
  useBack(picking && !!learner, () => setPicking(false));

  useEffect(() => {
    setProgress(loadProgress(pack.pack_id));
    setPracticeRun(null);
  }, [pack.pack_id, learner]);
  const pickLearner = (name: string) => {
    const n = selectLearner(name);
    const s = loadSettings(DEFAULTS);
    setSettingsState(s);
    setProgress(loadProgress(getPack(s.packId).pack_id));
    setLearner(n);
    setPicking(false);
    setTab('home');
  };
  useEffect(() => onVoiceSource(setVoice), []);
  useEffect(() => setVoicesOff(settings.voicesOff?.[pack.target_language] ?? []), [settings.voicesOff, pack.target_language]);
  // phones only allow sound after a tap: unlock audio on the first one
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      sfx.unlock();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const sm = pack.script_metadata;
  const chosen = settings.scripts?.[pack.pack_id];
  const script = (chosen && sm.supported_scripts.includes(chosen as ScriptId)
    ? chosen
    : (sm.default_script ?? (sm.supported_scripts.includes(settings.script as ScriptId) ? settings.script : sm.primary_script))) as ScriptId;

  const ctx = useMemo(
    () => ({
      pack,
      settings,
      script,
      progress,
      setProgress,
      learner,
      switchLearner: () => setPicking(true),
      onErased: () => {
        setLearner(null);
        setPicking(true);
      },
      setSettings: (s: Settings) => {
        saveSettings(s);
        setSettingsState(s);
      },
    }),
    [pack, settings, script, progress, learner],
  );

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <SoundGuide />
        {voice === 'none' && (
          <p className="banner voice-warning" role="alert">
            No {pack.name} voice available. The online voice didn’t load and this device has no {pack.tts_lang} voice. Check your internet connection.
          </p>
        )}
        {!learner || picking ? (
          <Learners onPick={pickLearner} current={learner} />
        ) : practiceRun ? (
          <Session
            key={`p${run}`}
            unitId={practiceRun.steps[0].unitId}
            practice={practiceRun}
            onExit={() => setPracticeRun(null)}
            onNextLesson={() => setPracticeRun(null)}
          />
        ) : unit && !inLesson ? (
          <UnitIntro
            unitId={unit}
            onBack={() => openUnit(null)}
            onStart={() => {
              setRun((r) => r + 1);
              setInLesson(true);
            }}
          />
        ) : unit ? (
          <Session
            key={run}
            unitId={unit}
            onExit={() => openUnit(null)}
            onNextLesson={() => setRun((r) => r + 1)}
            onNextUnit={nextUnit(pack, unit) ? () => openUnit(nextUnit(pack, unit)) : undefined}
          />
        ) : (
          <>
            {tab === 'home' && <Home onStart={openUnit} onShop={() => setTab('shop')} />}
            {tab === 'shop' && (
              <Shop onOpen={() => setTab('home')} />
            )}
            {tab === 'practice' && (
              <Practice
                onRun={(r) => {
                  setRun((n) => n + 1);
                  setPracticeRun(r);
                }}
              />
            )}
            {tab === 'settings' && <SettingsScreen />}
            <nav className="tabs">
              {(
                [
                  ['home', '🏠', 'Learn'],
                  ['practice', '🎯', 'Practice'],
                  ['shop', '🛍️', 'Shop'],
                  ['settings', '⚙️', 'Settings'],
                ] as const
              ).map(([id, icon, label]) => (
                <button type="button" key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}>
                  <span aria-hidden="true">{icon}</span>
                  {label}
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
    </Ctx.Provider>
  );
}
