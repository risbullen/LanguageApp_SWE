import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { storageService } from './services/storage';
import { AuthProvider, syncDevModeFromUrl } from './services/auth';

// v0.16: the speech clips were re-made (silence at the start, 4 speakers): drop the old cached copies
if (typeof caches !== 'undefined') caches.delete('audio').catch(() => undefined);

// learner data is loaded (and migrated from older builds) before the first render
void storageService.ready().then(() => {
  syncDevModeFromUrl();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AuthProvider>
        <App />
      </AuthProvider>
    </StrictMode>,
  );
});
