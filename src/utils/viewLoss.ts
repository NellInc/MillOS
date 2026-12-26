import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useGraphicsStore } from '../stores/graphicsStore';
import { clearPageTrouble, showPageTrouble } from '../stores/pageTroubleStore';
import { useSavedShiftStore } from '../stores/savedShiftStore';
import { logger } from './logger';
import { getStartupSnapshot } from './startupReadiness';

/** How long the browser has to bring the 3D view back before the player is told. */
export const VIEW_RETURN_MS = 3000;

/** Reloads the page makes by itself in VIEW_RELOAD_WINDOW_MS before it asks instead. */
export const VIEW_RELOADS = 2;
export const VIEW_RELOAD_WINDOW_MS = 5 * 60_000;
const RELOADS_KEY = 'millos-view-reloads';

/** When this tab last reloaded for a returned view; null where nothing can be kept. */
function recentReloads(): number[] | null {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(RELOADS_KEY) ?? '[]');
    const age = (at: number) => Date.now() - at;
    return (Array.isArray(kept) ? kept : []).filter(
      (at) => typeof at === 'number' && age(at) >= 0 && age(at) < VIEW_RELOAD_WINDOW_MS
    );
  } catch {
    return null;
  }
}

/**
 * Counts one more reload by itself, or refuses. A device that cannot hold the
 * view loses it again soon after each reload, and would reload for ever.
 */
function mayReload(): boolean {
  const recent = recentReloads();
  if (!recent || recent.length >= VIEW_RELOADS) return false;
  try {
    sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...recent, Date.now()]));
    return true;
  } catch {
    return false;
  }
}

/** The view keeps going, and there is a lighter setting to offer. */
const keepsGoing = (): boolean =>
  (recentReloads()?.length ?? 0) >= VIEW_RELOADS &&
  useGraphicsStore.getState().graphics.quality !== 'low';

/** Save the mill now: true when a reload would lose nothing (or no save is kept at all). */
const savedNow = (): boolean => useSavedShiftStore.getState().saveNow?.() ?? true;

/** Behind the loading cover the clock is not running, and the cover has its own Reload. */
const inPlay = (): boolean => {
  const startup = getStartupSnapshot();
  return startup.opened || startup.ready;
};

/**
 * Watch the mill's canvas for a lost 3D view (WebGL context). The clock is held
 * the moment the view goes, since the picture has already stopped; if it is not
 * back within VIEW_RETURN_MS the player gets a card with Reload. When it does
 * return the page reloads at every quality setting: a returned view has none of
 * its textures, buffers or shaders. (High and Ultra used to stay on a dead
 * picture, and so did Medium after a spell on High, because the reload was
 * skipped while any shared material was tracked.) The shift is saved first; one
 * that cannot be (another tab has the save, the storage is full, a save was
 * refused) is never reloaded away: the page asks, and the card offers a copy.
 * After VIEW_RELOADS of them close together the page asks too, behind the
 * loading cover as well, and offers the Low setting. A benchmark run is never
 * reloaded: its figures would mix two page loads.
 *
 * React Three Fiber drops the view of a canvas it is removing, on purpose. That
 * canvas has left the page by the time the event arrives, so it is ignored.
 *
 * Returns the stop: call it when the canvas is replaced or removed.
 * Working if a lost view stops the clock, shows Reload within three seconds and
 * comes back to the same shift minute, and rebuilding the canvas shows nothing.
 */
export function watchView(
  canvas: HTMLElement,
  reload: () => void = () => window.location.reload()
): () => void {
  let timer: number | undefined;
  let holding = false;

  const settle = (): void => {
    window.clearTimeout(timer);
    timer = undefined;
    clearPageTrouble('viewLost');
    clearPageTrouble('viewUnsteady');
    if (!holding) return;
    holding = false;
    useGameSimulationStore.getState().releaseClock('viewLost');
  };

  const tell = (): void => showPageTrouble(keepsGoing() ? 'viewUnsteady' : 'viewLost', !savedNow());

  const lost = (event: Event): void => {
    // Without this the browser never offers the view back.
    event.preventDefault();
    if (!canvas.isConnected) return;
    if (holding || isBenchmarkRuntime() || !inPlay()) return;
    holding = true;
    useGameSimulationStore.getState().holdClock('viewLost');
    timer = window.setTimeout(() => {
      timer = undefined;
      if (canvas.isConnected) tell();
      else settle();
    }, VIEW_RETURN_MS);
  };

  const restored = (): void => {
    if (!canvas.isConnected) return;
    if (isBenchmarkRuntime()) {
      logger.error('[viewLoss] the 3D view was lost and came back empty: this run does not count');
      return;
    }
    if (savedNow() && mayReload()) {
      settle();
      reload();
      return;
    }
    window.clearTimeout(timer);
    timer = undefined;
    holding = true;
    useGameSimulationStore.getState().holdClock('viewLost');
    tell();
  };

  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
    settle();
  };
}
