import { appConfig } from '../config/app';
import { useBack } from './back';

export type LegalPage = 'privacy' | 'terms' | 'refund';
export const LEGAL_TITLES: Record<LegalPage, string> = { privacy: 'Privacy Policy', terms: 'Terms of Service', refund: 'Refund Policy' };

/** Placeholder legal pages: the layout and links are real, the text is a draft to be replaced by a lawyer-checked version. */
export function Legal({ page, onBack }: { page: LegalPage; onBack: () => void }) {
  useBack(true, onBack);
  const { name, supportEmail } = appConfig;
  return (
    <div className="screen legal">
      <button type="button" className="link back-link" onClick={onBack}>
        ← Settings
      </button>
      <h2>{LEGAL_TITLES[page]}</h2>
      <p className="draft-tag">[DRAFT PLACEHOLDER] Not legal advice and not yet in force.</p>
      {page === 'privacy' && (
        <>
          <h3>What we store</h3>
          <p>
            {name} stores your learning progress, settings and the name you type, on this device only. There is no account and nothing is sent to our
            servers yet. The full list is in the data inventory (docs/DATA_INVENTORY.md in the source).
          </p>
          <h3>Your voice</h3>
          <p>
            Speech recognition is done by your browser. In Chrome, your browser sends the audio to Google to turn it into text. {name} never stores or
            uploads your recordings; the "hear yourself" copy lives in memory until the next attempt.
          </p>
          <h3>Other services</h3>
          <p>The voice that reads lessons may come from Google (only the lesson text is sent). Fonts come from Google Fonts.</p>
          <h3>Your rights</h3>
          <p>
            Download all your data or delete it at any time in Settings → Account. Questions: <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
          </p>
        </>
      )}
      {page === 'terms' && (
        <>
          <h3>Using {name}</h3>
          <p>{name} is a learning prototype, offered as is. Content may contain mistakes; corrections are welcome.</p>
          <h3>Subscriptions</h3>
          <p>Paid plans are not available yet. When they are, prices, billing and cancellation will be described here.</p>
          <h3>Contact</h3>
          <p>
            <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
          </p>
        </>
      )}
      {page === 'refund' && (
        <>
          <h3>Refunds</h3>
          <p>
            Nothing can be bought yet. When subscriptions open, refunds will be handled by our payment provider (the merchant of record) under the terms
            shown at checkout, including the EU 14-day right of withdrawal where it applies.
          </p>
          <p>
            Questions: <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
          </p>
        </>
      )}
    </div>
  );
}
