import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import AppBackground from './components/AppBackground.jsx';
import { AuthProvider } from './AuthContext.jsx';
import './styles.css';
import './mobile.css';
import './royal.css';
import './premium.css';
import './frames.css';
import './stickies.css';
import './life.css';
import './learn/learn.css';
import './responsive.css';
import './games/games3d.css';
import './polish.css';
import './tailwind.css';
import './compact.css';
import './gestures/gestures.css';   // smart gestures: quick-send circle, voice search, settings card
import './orbit/orbit.css';   // CHEX Orbit: 3D glass launcher (double-tap any screen)
import './glassnav.css';   // floating glass bottom bar + launcher menu
import './chexai.css';
import './snap.css';   // CHEX Snap camera page
import './perf/perf.css';   // adaptive 60/120 FPS: lighter visuals only on slow devices
import './moremenu.css';   // launcher menu: round glass orbs + line icons (matches Orbit)
import './premiumglass.css';   // all glass: cards, posts, reels, games, buttons (must stay last)
import './solidnav.css';   // no blur anywhere: solid surfaces + advanced navigation buttons (must stay last)
import { getStoredTheme, applyTheme } from './theme.js';
import { initPremium } from './premiumThemes.js';
import { apply3D } from './ui3d.js';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { initKeyboardAware } from './keyboard.js';
import { applyCompact, startCompactLayer } from './compact.js';
import { initPerf } from './perf/perfProfile.js';
import { initRuntimePerf } from './perf/runtime.js';

// Applied before first paint so there's no flash of the wrong theme.
applyTheme(getStoredTheme());
initPremium();
apply3D();
initKeyboardAware();
applyCompact();       // compact mode (icons + short text), on unless switched off in Settings
startCompactLayer();
initRuntimePerf();    // data-scrolling / data-page-hidden flags: pause decorative loops + live blur while content moves
initPerf();           // detect screen Hz + device power, pick 60/120 FPS, adapt live (remembered on this device)

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <AppBackground />
    <ErrorBoundary full title="CHEX hit an unexpected problem.">
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

// Offline-capable, installable app (production builds only, so dev hot-reload is unaffected).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
