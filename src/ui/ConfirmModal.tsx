import { useState, type ReactNode } from 'react';
import { Sheet } from './Sheet';

/** A destructive action, confirmed by typing a word (e.g. the learner's name). */
export function ConfirmModal({
  title,
  children,
  confirmWord,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmWord: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = typed.trim().toLowerCase() === confirmWord.trim().toLowerCase();
  return (
    <Sheet title={title} onClose={busy ? () => undefined : onClose}>
      {children}
      <label className="field">
        <span>
          Type <strong>{confirmWord}</strong> to confirm
        </span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
      </label>
      <div className="sheet-actions">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="danger"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
