import * as registration from '../serviceWorkerRegistration';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alertText } from '../../i18n/alertCopy';
import { useLocaleStore } from '../../i18n';
import { useUIStore } from '../../stores/uiStore';
import {
  fileNewVersionNotice,
  offerNewVersion,
  NEW_VERSION_ALERT_ID,
  startNewVersionWatch,
  VERSION_CHECK_MS,
} from '../newVersionNotice';

const online = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
const rows = () => useUIStore.getState().alerts.filter((a) => a.id === NEW_VERSION_ALERT_ID);

describe('the bell row for a new version', () => {
  let stop: () => void;
  const check = vi.fn(() => Promise.resolve(true));

  beforeEach(() => {
    vi.useFakeTimers();
    check.mockClear();
    online(true);
    useUIStore.setState({ alerts: [] });
    stop = startNewVersionWatch(check);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'onLine');
    useLocaleStore.getState().setLocale('en');
  });

  it('is filed once, as quiet information, and follows the language', () => {
    fileNewVersionNotice();
    fileNewVersionNotice();
    expect(rows()).toHaveLength(1);
    // Information reaches neither the HUD's notice line nor the voice, and it
    // is not read out.
    expect(rows()[0]).toMatchObject({ type: 'info', acknowledged: false });
    expect(rows()[0].announce).toBeUndefined();
    expect(alertText(rows()[0])).toEqual({
      title: 'A new version is ready',
      message: 'Reload to play it.',
    });
    useLocaleStore.getState().setLocale('pt-BR');
    expect(alertText(rows()[0]).title).toBe('Há uma nova versão pronta');
  });

  // The first visit after a release is served the new page before its worker has
  // installed: the row then offered the version already on screen.
  it('is not filed on a page the new worker was built with', async () => {
    const ours = vi.spyOn(registration, 'isNewestWorkerOurs').mockResolvedValue(true);
    await offerNewVersion();
    expect(rows()).toHaveLength(0);
    ours.mockResolvedValue(false);
    await offerNewVersion();
    expect(rows()).toHaveLength(1);
    ours.mockRestore();
  });

  it('is not filed again once dismissed', () => {
    fileNewVersionNotice();
    useUIStore.getState().removeAlert(NEW_VERSION_ALERT_ID);
    fileNewVersionNotice();
    expect(rows()).toHaveLength(0);
  });

  it('waits for the connection when the player is offline', () => {
    online(false);
    fileNewVersionNotice();
    expect(rows()).toHaveLength(0);
    online(true);
    window.dispatchEvent(new Event('online'));
    expect(rows()).toHaveLength(1);
  });

  it('is dropped by the reload it asked for, though the saved bell brings it back', () => {
    fileNewVersionNotice();
    stop();
    stop = startNewVersionWatch(check);
    expect(rows()).toHaveLength(0);
  });

  it('asks about a new version hourly, and never offline', () => {
    vi.advanceTimersByTime(VERSION_CHECK_MS - 1);
    expect(check).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledOnce();
    online(false);
    vi.advanceTimersByTime(VERSION_CHECK_MS * 3);
    expect(check).toHaveBeenCalledOnce();
  });
});
