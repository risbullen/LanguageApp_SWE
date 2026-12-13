import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// v0.16: the speech clips were re-made (silence at the start, 4 speakers): drop the old cached copies
if (typeof caches !== 'undefined') caches.delete('audio').catch(() => undefined);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
