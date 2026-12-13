/**
 * Push-to-talk: browser speech recognition, plus (where the browser allows both at
 * once) an in-memory recording of the attempt so the learner can hear native vs. self.
 * Nothing is stored: the recording lives only until the next attempt.
 */

// Minimal typing for the Web Speech API (not in TS's DOM lib everywhere).
interface RecAlternative {
  transcript: string;
  confidence: number;
}
interface RecEvent {
  results: ArrayLike<ArrayLike<RecAlternative> & { isFinal: boolean }>;
}
interface Rec {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecEvent) => void) | null;
  onstart: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecCtor = new () => Rec;

const Ctor = (): RecCtor | undefined =>
  typeof window === 'undefined'
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecCtor }).webkitSpeechRecognition);

export const recognitionSupported = () => !!Ctor();

export interface ListenResult {
  transcripts: string[]; // best first
  recording: Blob | null;
  error?: 'no-speech' | 'not-allowed' | 'network' | 'other';
  rawError?: string; // the browser's own error code, shown for diagnosis
  usedRecorder: boolean;
}

export interface Listening {
  /** Stop listening and get the result (also resolves on its own when the user goes quiet). */
  stop: () => void;
  result: Promise<ListenResult>;
  /** Live partial transcript callback. */
  onPartial?: (t: string) => void;
}

const CONFLICT_KEY = 'lang:recorderConflicts';
const recorderConflicts = () => {
  try {
    return localStorage.getItem(CONFLICT_KEY) === '1';
  } catch {
    return false;
  }
};
export function markRecorderConflict() {
  try {
    localStorage.setItem(CONFLICT_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Can we record the attempt (for "▶ You") while recognising it? Not on Android: Chrome
 * there gives the microphone to only one of them, and recognition then hears silence.
 */
export function canRecordAlongside(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return !/Android/i.test(ua) && !recorderConflicts();
}

async function startRecorder(): Promise<{ stop: () => Promise<Blob | null> } | null> {
  if (!canRecordAlongside() || typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start();
    return {
      stop: () =>
        new Promise((resolve) => {
          const finish = () => {
            stream.getTracks().forEach((t) => t.stop());
            resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null);
          };
          if (rec.state === 'inactive') return finish();
          rec.onstop = finish;
          rec.stop();
        }),
    };
  } catch {
    return null;
  }
}

/** How long the mic waits for the learner to start talking, and how long a pause ends the answer. */
export const LISTEN_WAIT_MS = 8000;
export const LISTEN_PAUSE_MS = 1600;
export const LISTEN_MAX_MS = 15000;

/**
 * Listen for one answer. Phones end recognition by themselves after a very short silence (often before a
 * learner has started), so recognition runs continuously and restarts if it ends early; the answer ends
 * after a pause of LISTEN_PAUSE_MS once something was heard, after LISTEN_WAIT_MS of nothing, or on stop().
 */
export function listen(lang: string, onPartial?: (t: string) => void, onStart?: () => void): Listening {
  const C = Ctor();
  let stopFn = () => {};
  const result = new Promise<ListenResult>((resolve) => {
    if (!C) return resolve({ transcripts: [], recording: null, error: 'other', rawError: 'unsupported', usedRecorder: false });
    const finals: string[] = []; // best alternatives of the last final result
    const said: string[] = []; // best transcript of each finished stretch of speech, in order
    let partial = '';
    let error: ListenResult['error'];
    let rawError: string | undefined;
    const recorderP = startRecorder();
    const t0 = Date.now();
    let done = false; // no more restarts
    let ended = false;
    let started = false;
    let rec: InstanceType<RecCtor> | null = null;
    let pauseTimer: ReturnType<typeof setTimeout> | null = null;
    const heardSomething = () => said.length > 0 || partial.trim() !== '';

    const finish = async () => {
      if (ended) return;
      ended = true;
      done = true;
      if (pauseTimer) clearTimeout(pauseTimer);
      clearTimeout(waitTimer);
      clearTimeout(maxTimer);
      try {
        rec?.abort();
      } catch {
        /* already stopped */
      }
      const recorder = await recorderP;
      const recording = recorder ? await recorder.stop() : null;
      // whole answer = every stretch joined; its alternatives vary only the last stretch
      const head = said.slice(0, -1).join(' ');
      const lastAlts = finals.length ? finals : partial ? [partial] : said.length ? [said[said.length - 1]] : [];
      const extra = partial && finals.length ? [partial] : [];
      // an empty "final" result means nothing was heard: treat it as no speech, not as a wrong answer
      const transcripts = [...new Set([...lastAlts, ...extra].map((x) => `${head} ${x}`.trim()).filter(Boolean))];
      resolve({
        transcripts,
        recording,
        error: transcripts.length ? undefined : (error ?? 'no-speech'),
        rawError: transcripts.length ? undefined : (rawError ?? 'no-result'),
        usedRecorder: !!recorder,
      });
    };
    const stopSoon = () => {
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = setTimeout(finish, LISTEN_PAUSE_MS);
    };
    const waitTimer = setTimeout(() => !heardSomething() && finish(), LISTEN_WAIT_MS);
    const maxTimer = setTimeout(finish, LISTEN_MAX_MS);

    const startOne = () => {
      if (done) return;
      const r = new C();
      rec = r;
      r.lang = lang;
      r.interimResults = true;
      r.maxAlternatives = 5;
      r.continuous = true;
      r.onstart = () => {
        if (!started) {
          started = true;
          onStart?.();
        }
      };
      r.onresult = (e) => {
        partial = '';
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) {
            const alts: string[] = [];
            for (let k = 0; k < res.length; k++) alts.push(res[k].transcript.trim());
            const best = alts[0];
            // continuous mode re-reports earlier finals on some browsers: keep each once
            if (best && said[said.length - 1] !== best && !said.includes(best)) {
              said.push(best);
              finals.splice(0, finals.length, ...alts.filter(Boolean));
            }
          } else partial += res[0].transcript;
        }
        onPartial?.([...said, partial].filter(Boolean).join(' '));
        stopSoon(); // a pause after this ends the answer
      };
      r.onerror = (e) => {
        rawError = e.error;
        error = e.error === 'no-speech' ? 'no-speech' : e.error === 'not-allowed' ? 'not-allowed' : e.error === 'network' ? 'network' : 'other';
        // Some phones can't share the mic between recognition and a recorder.
        if (e.error === 'audio-capture') markRecorderConflict();
        if (e.error === 'not-allowed' || e.error === 'network' || e.error === 'audio-capture') done = true;
      };
      r.onend = () => {
        if (rec !== r) return;
        // ended early (phones stop after a short silence): carry on listening until the learner is done
        if (partial.trim() && !said.includes(partial.trim())) {
          said.push(partial.trim());
          finals.splice(0, finals.length);
          partial = '';
        }
        if (done || ended) return void finish();
        if (heardSomething()) return; // the pause timer finishes the answer
        if (Date.now() - t0 < LISTEN_WAIT_MS - 300) setTimeout(startOne, 100);
        else finish();
      };
      try {
        r.start();
      } catch {
        done = true;
        if (!said.length) {
          rawError = rawError ?? 'start-failed';
          error = error ?? 'other';
        }
        finish();
      }
    };
    stopFn = () => {
      done = true;
      try {
        rec?.stop(); // gives the last words as a final result, then onend finishes
      } catch {
        /* already stopped */
      }
      setTimeout(finish, 1200); // safety net
    };
    startOne();
  });
  return { stop: () => stopFn(), result };
}

/** Can this device record a clip on its own (for self-check when speech recognition is missing)? */
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/** Record without recognition: start now, stop() gives the clip (or null if the mic was refused). */
export async function recordClip(maxMs = 8000): Promise<{ stop: () => Promise<Blob | null> } | null> {
  if (!canRecord()) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start();
    let result: Promise<Blob | null> | null = null;
    const stop = () =>
      (result ??= new Promise((resolve) => {
        const finish = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null);
        };
        if (rec.state === 'inactive') return finish();
        rec.onstop = finish;
        rec.stop();
      }));
    setTimeout(stop, maxMs);
    return { stop };
  } catch {
    return null;
  }
}

/** iPhone/iPad home-screen app: Safari gives web apps there no speech recognition. */
export const isIosStandalone = () =>
  typeof navigator !== 'undefined' &&
  /iPhone|iPad|iPod/i.test(navigator.userAgent) &&
  ((navigator as unknown as { standalone?: boolean }).standalone === true || (typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches));

export function playBlob(blob: Blob): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    const done = () => (URL.revokeObjectURL(url), resolve());
    a.onended = done;
    a.onerror = done;
    a.play().catch(done);
  });
}

/**
 * Continuous listening for a timed speaking round. Android ends recognition after a
 * short silence, so it restarts automatically until stop() is called. No recorder.
 */
export function listenContinuous(lang: string, onText: (text: string) => void): { stop: () => Promise<string> } {
  const C = Ctor();
  const finals: string[] = [];
  let partial = '';
  let active = true;
  let rec: Rec | null = null;
  let endedResolve: (() => void) | null = null;
  const emit = () => onText([...finals, partial].filter(Boolean).join(' '));

  const startOne = () => {
    if (!C || !active) return;
    const r = new C();
    rec = r;
    r.lang = lang;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.continuous = true;
    r.onresult = (e) => {
      partial = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          // continuous mode re-reports earlier finals on some browsers: keep each once
          const t = res[0].transcript.trim();
          if (t && finals[finals.length - 1] !== t) finals.push(t);
        } else partial += res[0].transcript;
      }
      emit();
    };
    r.onerror = () => {
      /* no-speech etc.: just restart on end */
    };
    r.onend = () => {
      if (partial) finals.push(partial.trim());
      partial = '';
      if (active) setTimeout(startOne, 120);
      else endedResolve?.();
    };
    try {
      r.start();
    } catch {
      /* ignore */
    }
  };
  startOne();

  return {
    stop: () =>
      new Promise((resolve) => {
        active = false;
        const done = () => resolve([...finals, partial].filter(Boolean).join(' '));
        endedResolve = done;
        try {
          rec?.stop();
        } catch {
          done();
        }
        setTimeout(done, 1500); // safety net
      }),
  };
}
