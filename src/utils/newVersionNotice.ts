import { alertText, registerAlertCatalog } from '../i18n/alertCopy';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useUIStore } from '../stores/uiStore';
import { newVersionMessages } from './newVersionNotice.messages';
import { mayFetchQuietly } from './quietPanelFetch';
import { isNewestWorkerOurs, updateServiceWorker } from './serviceWorkerRegistration';

const CATALOG = 'newVersion';
registerAlertCatalog(CATALOG, newVersionMessages);

/** The bell row with this id carries a Reload button (StatusHUD). */
export const NEW_VERSION_ALERT_ID = 'new-version-ready';

/** A tab that stays open asks at most this often. */
export const VERSION_CHECK_MS = 60 * 60_000;

let filed = false;

/**
 * One row in the bell, once per page: information, so it never reaches the
 * HUD's notice line or the public address (D-054). Offline it waits: a reload
 * then could not fetch the new version.
 */
export function fileNewVersionNotice(): void {
  if (filed || isBenchmarkRuntime()) return;
  if (navigator.onLine === false) {
    window.addEventListener('online', fileNewVersionNotice, { once: true });
    return;
  }
  filed = true;
  const copy = { catalog: CATALOG, title: 'title', message: 'message' };
  useUIStore.getState().addAlert({
    id: NEW_VERSION_ALERT_ID,
    type: 'info',
    ...alertText({ title: '', message: '', copy }),
    timestamp: new Date(),
    acknowledged: false,
    copy,
  });
}

/**
 * File it, unless the version found is the one on this page: a player's first
 * start after a release already plays it.
 * Working if that start leaves nothing in the bell and a tab from before it does.
 */
export async function offerNewVersion(): Promise<void> {
  if (!(await isNewestWorkerOurs())) fileNewVersionNotice();
}

/**
 * Browsers look for a new version when a page loads, so a tab left open for
 * days was never told. Ask hourly, and on coming back to a tab that has not
 * asked for an hour; never on data-saver or offline. A saved shift restores its
 * bell, so the row the last page filed is dropped first: this page is the
 * reload it asked for. Returns the stop.
 * Working if the row appears after a release and is gone once it is reloaded.
 */
export function startNewVersionWatch(
  check: () => Promise<unknown> = updateServiceWorker
): () => void {
  filed = false;
  useUIStore.getState().removeAlert(NEW_VERSION_ALERT_ID);
  let askedAt = Date.now();
  const ask = (): void => {
    if (document.hidden || Date.now() - askedAt < VERSION_CHECK_MS || !mayFetchQuietly()) return;
    askedAt = Date.now();
    void check();
  };
  const timer = window.setInterval(ask, VERSION_CHECK_MS / 6);
  document.addEventListener('visibilitychange', ask);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', ask);
    window.removeEventListener('online', fileNewVersionNotice);
  };
}
