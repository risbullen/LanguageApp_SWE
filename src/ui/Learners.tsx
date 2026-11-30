import { useState } from 'react';
import { listLearners } from '../engine/store';

/** "Who's learning?": pick your name or type a new one. Progress is kept per name on this device. */
export function Learners({ onPick, current }: { onPick: (name: string) => void; current?: string | null }) {
  const [names] = useState(listLearners);
  const [name, setName] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) onPick(name);
  };
  return (
    <div className="screen learners">
      <h2>Who’s learning?</h2>
      {names.length > 0 && (
        <div className="learner-list">
          {names.map((n) => (
            <button type="button" key={n} className={`learner ${n === current ? 'on' : ''}`} onClick={() => onPick(n)}>
              <span className="learner-initial" aria-hidden="true">
                {n.slice(0, 1).toUpperCase()}
              </span>
              {n}
            </button>
          ))}
        </div>
      )}
      <form className="learner-new" onSubmit={submit}>
        <label htmlFor="learner-name">{names.length ? 'Someone new? Type your name' : 'Type your name to start'}</label>
        <input
          id="learner-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Justine"
          autoComplete="given-name"
          maxLength={40}
          autoFocus={!names.length}
        />
        <button type="submit" className="primary" disabled={!name.trim()}>
          Start
        </button>
      </form>
      <p className="muted small">No password: your progress is saved under your name on this device until you erase it (Settings).</p>
    </div>
  );
}
