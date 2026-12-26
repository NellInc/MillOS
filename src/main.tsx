import { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { WayBackButton } from './components/WayBackButton';
import './index.css';
import {
  registerServiceWorkerWithUpdatePolicy,
  reportBuildOpened,
} from './utils/serviceWorkerRegistration';
import { offerNewVersion, startNewVersionWatch } from './utils/newVersionNotice';
import { getStartupSnapshot, subscribeStartup } from './utils/startupReadiness';
import { logger } from './utils/logger';
import { isBenchmarkRuntime } from './runtime/runtimeMode';
import { installPhysicalSession } from './utils/physicalSession';
import { installFocusRescue } from './utils/focusRescue';
import { installChronicleFunnel } from './chronicle/funnel';
import { useChronicleStore } from './stores/chronicleStore';
import { CarriageHost, RiversidePlayer } from './components/scenery/riverside/boarding';

performance.mark('millos:bootstrap');

// Suppress harmless warnings from third-party libraries
const originalWarn = console.warn;
console.warn = (...args: unknown[]): void => {
  const message = args[0];
  if (typeof message === 'string') {
    // Troika font warnings (drei's Text component) - don't affect rendering
    if (message.includes('unsupported GPOS table') || message.includes('unsupported GSUB table')) {
      return;
    }
    // Rapier WASM init deprecation (internal to @react-three/rapier, awaiting library fix)
    if (message.includes('deprecated parameters for the initialization')) {
      return;
    }
  }
  originalWarn.apply(console, args);
};

// Global async error logging. React's ErrorBoundary only catches render-phase
// errors; it does NOT see unhandled promise rejections (e.g. the Rapier prewarm
// above, dynamic imports, audio resume) or errors thrown outside the React tree.
// Without these listeners such failures are completely silent in the field.
window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent): void => {
  logger.error('[unhandledrejection]', event.reason);
});
window.addEventListener('error', (event: ErrorEvent): void => {
  logger.error('[window.error]', event.error ?? event.message);
});

// StrictMode disabled for 3D app - causes double-renders that tank performance in dev
// Production builds are unaffected (StrictMode only runs in development)
// Standalone screenings don't start the simulation. The in-game dialog
// retains the existing shift. Benchmarks always go straight to the mill.
const journey =
  !isBenchmarkRuntime() && new URLSearchParams(location.search).get('journey') === 'riverside';
const RootComponent = journey ? RiversidePlayer : App;

if (!isBenchmarkRuntime() && !journey) installPhysicalSession();
// Local-only playtest record of how far each Chronicle charter got; observes, never writes play state.
if (!isBenchmarkRuntime() && !journey) installChronicleFunnel(useChronicleStore);
// A control that disables itself while focused would drop focus to <body>.
installFocusRescue();

ReactDOM.createRoot(document.getElementById('root')!, {
  // An error a boundary caught reaches neither listener above. React's own
  // handler only prints it; this prints it through the logger, which also keeps
  // it for a note the player may choose to send (utils/lastError.ts).
  onCaughtError: (error, info) => {
    logger.error('[caught]', error, info.componentStack);
  },
}).render(
  <ErrorBoundary wayBack={!journey && !isBenchmarkRuntime() && <WayBackButton />}>
    <Suspense fallback={null}>
      <RootComponent />
      {!journey && !isBenchmarkRuntime() && <CarriageHost />}
    </Suspense>
  </ErrorBoundary>
);

// A deterministic benchmark must never install or become controlled by the
// production service worker. Reusing a preview origin across fixed-camera
// captures can otherwise mix chunks from adjacent builds and invalidate both
// visual and performance evidence.
if (!isBenchmarkRuntime() && !journey) {
  // Register service worker for offline caching (production only by default).
  // Set VITE_ENABLE_SW=true in .env to enable during development.
  // A new worker used to park in `waiting` until every tab closed, so a deploy
  // never reached open tabs. A waiting build is now activated, with one
  // guarded reload, only before the scene opens: at this startup, or at the
  // next one if the update arrived mid-session. Working if a deploy never
  // reloads an open scene and still reaches the tab on its next load.
  startNewVersionWatch();
  void registerServiceWorkerWithUpdatePolicy({
    isSessionActive: () => {
      const startup = getStartupSnapshot();
      return startup.opened || startup.ready;
    },
    reload: () => window.location.reload(),
    warn: (message) => logger.warn(message),
    onNewVersion: () => void offerNewVersion(),
  });
  const stopWaiting = subscribeStartup(() => {
    if (!getStartupSnapshot().opened) return;
    stopWaiting();
    void reportBuildOpened();
  });
}
