import { appConfig } from '../config/app';
import { useAuth } from '../services/auth';
import { Sheet } from './Sheet';

/** Shown when a locked unit is tapped. [DRAFT PLACEHOLDER]: no real sign-in or payment yet (mock auth). */
export function UpgradeModal({ unitTitle, onClose }: { unitTitle?: string; onClose: () => void }) {
  const auth = useAuth();
  const s = appConfig.subscription;
  const guest = auth.status === 'guest';
  return (
    <Sheet title={guest ? 'Sign in to keep going' : `Unlock ${appConfig.name} ${s.proName}`} onClose={onClose}>
      <p className="draft-tag">[DRAFT PLACEHOLDER]</p>
      {unitTitle && (
        <p>
          <strong>{unitTitle}</strong> is part of {s.proName}.
        </p>
      )}
      <p>{s.pitch}</p>
      <p className="muted small">
        {s.freeName}: {s.freeIncludes}
      </p>
      <ul className="plan-list">
        <li>
          {s.proName} monthly · {s.priceMonthly}
        </li>
        <li>
          {s.proName} yearly · {s.priceYearly}
        </li>
      </ul>
      <div className="sheet-actions">
        {guest && (
          <button type="button" className="secondary" onClick={() => void auth.signIn()}>
            Sign in (mock)
          </button>
        )}
        <button
          type="button"
          className="primary"
          onClick={() => {
            void auth.upgrade();
            onClose();
          }}
        >
          Upgrade to {s.proName} (mock)
        </button>
      </div>
      <p className="muted small">Nothing is charged: sign-in and payments are not connected yet.</p>
    </Sheet>
  );
}
