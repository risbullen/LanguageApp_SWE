import { useState } from 'react';
import { appConfig } from '../config/app';
import { useApp } from '../ctx';
import { currentUid } from '../engine/store';
import { useAuth } from '../services/auth';
import { privacyService } from '../services/privacy';
import { useBack } from './back';
import { ConfirmModal } from './ConfirmModal';
import { UpgradeModal } from './Upgrade';

const STATUS_LABEL = { guest: 'Guest (not signed in)', signed_in_free: 'Signed in · Free', signed_in_pro: 'Signed in · Pro' } as const;

/** Account & subscription status, plus the data rights (download, delete). Sign-in and payments are mocks for now. */
export function Account({ onBack }: { onBack: () => void }) {
  useBack(true, onBack);
  const { learner, onErased } = useApp();
  const auth = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const uid = currentUid();
  const s = appConfig.subscription;

  return (
    <div className="screen account">
      <button type="button" className="link back-link" onClick={onBack}>
        ← Settings
      </button>
      <h2>Account</h2>
      <p className="draft-tag">[DRAFT PLACEHOLDER] Sign-in and payments are not connected yet.</p>

      <div className="field">
        <span>Learner on this device</span>
        <p>👤 {learner ?? 'nobody picked yet'}</p>
      </div>

      <div className="field">
        <span>Plan</span>
        <p>
          {STATUS_LABEL[auth.status]}
          {auth.status === 'signed_in_pro' && <span className="muted small"> · everything unlocked</span>}
        </p>
        {auth.status !== 'signed_in_pro' && (
          <button type="button" className="primary" onClick={() => setUpgrade(true)}>
            Upgrade to {s.proName}
          </button>
        )}
        {auth.status === 'guest' ? (
          <button type="button" className="secondary" onClick={() => void auth.signIn()}>
            Sign in (mock)
          </button>
        ) : (
          <button type="button" className="secondary" onClick={() => void auth.signOut()}>
            Sign out (mock)
          </button>
        )}
      </div>

      <div className="field">
        <span>Your data</span>
        <p className="hint left">
          Everything {appConfig.name} keeps about {learner ?? 'you'} is stored on this device. Download a copy (JSON), or delete it for good.
        </p>
        <button
          type="button"
          className="secondary"
          disabled={!uid}
          onClick={async () => {
            if (!uid) return;
            await privacyService.exportUserData(uid);
            setNote('Your data was saved as a .json file.');
          }}
        >
          ⬇️ Download my data (JSON)
        </button>
        <button type="button" className="danger" disabled={!uid || !learner} onClick={() => setConfirm(true)}>
          🗑️ Delete my account &amp; data
        </button>
        {note && (
          <p className="muted small" role="status">
            {note}
          </p>
        )}
      </div>

      {upgrade && <UpgradeModal onClose={() => setUpgrade(false)} />}
      {confirm && uid && learner && (
        <ConfirmModal
          title="Delete account & data?"
          confirmWord={learner}
          confirmLabel="Delete for good"
          onClose={() => setConfirm(false)}
          onConfirm={async () => {
            await privacyService.deleteAccount(uid);
            auth.refresh();
            setConfirm(false);
            onErased();
          }}
        >
          <p>This permanently deletes, for {learner}:</p>
          <ul>
            <li>progress, XP, coins and bought mini-courses in every language</li>
            <li>the memory schedule of every word</li>
            <li>settings and translation flags</li>
          </ul>
          <p className="muted small">
            If {learner} is the last learner on this device, saved speech and app settings on this device are removed too. Download your data first if you
            want a copy. This can't be undone.
          </p>
        </ConfirmModal>
      )}
    </div>
  );
}
