import { getStartupSnapshot } from './startupReadiness';

/**
 * The parts of the interface kept in files of their own and fetched on first
 * use. The same modules their owners load (ContextSidebar, GameInterface,
 * SafetyPanel, OverviewPanel, MillOSMusicPlayer), so each is one shared file.
 */
const PANEL_FILES: readonly (() => Promise<unknown>)[] = [
  () => import('../components/AICommandCenter'),
  () => import('../components/ui/SafetyMetricsDisplay'),
  () => import('../components/ui/SafetyAnalyticsPanel'),
  () => import('../components/ui/IncidentHistoryPanel'),
  () => import('../components/ui/SafetyConfigPanel'),
  () => import('../components/ui/ZoneCustomizationPanel'),
  () => import('../components/ui/PredictiveMaintenancePanel'),
  () => import('../components/ui-new/widgets/LayoutPlanner'),
  () => import('../components/SCADAPanel'),
  () => import('../audio/millosSoundtrackLyrics'),
];

/** The scene is left alone this long after the cover opens. */
export const QUIET_SETTLE_MS = 20_000;
/** No key, press, wheel or pointer movement for this long counts as idle. */
export const QUIET_IDLE_MS = 5_000;
/** At most one file per step. */
export const QUIET_STEP_MS = 2_000;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/** Offline, on data-saver, or slower than 4G: fetch nothing nobody asked for. */
export function mayFetchQuietly(): boolean {
  if (typeof navigator === 'undefined' || navigator.onLine === false) return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (connection?.saveData) return false;
  return !connection?.effectiveType || connection.effectiveType === '4g';
}

const INPUTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'] as const;

/**
 * Fetch the panel files while nobody is doing anything, one at a time. A new
 * release takes the old files off the server, so a tab that was open through it
 * could not open a panel for the first time. A file is asked for once: a miss
 * is left for the panel's own load, which retries and says what happened.
 * Working if a tab left open for a minute opens SCADA after the release that
 * replaced it, and no file is asked for twice or on data-saver.
 */
export function startQuietPanelFetch(files = PANEL_FILES): () => void {
  const waiting = [...files];
  let openedAt: number | null = null;
  let lastInput = Date.now();
  let fetching = false;
  const onInput = (): void => {
    lastInput = Date.now();
  };
  const step = (): void => {
    const startup = getStartupSnapshot();
    if (!(startup.opened || startup.ready)) return;
    const now = Date.now();
    openedAt ??= now;
    if (fetching || now - openedAt < QUIET_SETTLE_MS || now - lastInput < QUIET_IDLE_MS) return;
    if (!mayFetchQuietly()) return;
    const next = waiting.shift();
    if (!next) {
      stop();
      return;
    }
    fetching = true;
    next()
      .catch(() => undefined)
      .finally(() => {
        fetching = false;
      });
  };
  const timer = window.setInterval(step, QUIET_STEP_MS);
  for (const name of INPUTS)
    window.addEventListener(name, onInput, { capture: true, passive: true });
  function stop(): void {
    window.clearInterval(timer);
    for (const name of INPUTS) window.removeEventListener(name, onInput, { capture: true });
  }
  return stop;
}
