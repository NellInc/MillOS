import { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary, { RecoverableFeatureBoundary } from '../ErrorBoundary';
import { setLocale } from '../../i18n';
import { recoverableLazy } from '../../utils/recoverableLazy';

const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });

// How Chrome, Firefox and Safari each word a module file that is not there.
const WORDINGS = [
  'Failed to fetch dynamically imported module: https://millos.net/assets/SCADAPanel-1.js',
  'error loading dynamically imported module: https://millos.net/assets/SCADAPanel-1.js',
  'Importing a module script failed.',
];

async function openPanel(wording: string) {
  const Panel = recoverableLazy(() => Promise.reject<never>(new TypeError(wording)), {
    attempts: 1,
  });
  await act(async () => {
    render(
      <RecoverableFeatureBoundary featureName="SCADA" onDismiss={() => {}}>
        <Suspense fallback={null}>
          <Panel />
        </Suspense>
      </RecoverableFeatureBoundary>
    );
  });
}
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent);

describe('a panel whose file could not be loaded', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'onLine');
    act(() => setLocale('en'));
  });

  it.each(WORDINGS)('offers Reload first when online, in plain words: %s', async (wording) => {
    setOnline(true);
    await openPanel(wording);
    expect(buttons()).toEqual(['Reload', 'Retry feature', 'Close panel']);
    expect(screen.getByRole('alert')).toHaveTextContent('Reload the game to get it.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('https://');
  });

  it('says a player is offline, without Reload and without a word of a new version', async () => {
    setOnline(false);
    await openPanel(WORDINGS[0]);
    expect(buttons()).toEqual(['Retry feature', 'Close panel']);
    expect(screen.getByRole('alert')).toHaveTextContent('You are offline');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/version|reload/i);
    // Back online, Reload is what fetches it.
    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(buttons()[0]).toBe('Reload');
  });

  // Reload is the cure; a save must not be given up for a file.
  it('keeps the way back to an older save off both cards', async () => {
    setOnline(true);
    const Panel = recoverableLazy(() => Promise.reject<never>(new TypeError(WORDINGS[0])), {
      attempts: 1,
    });
    const wayBack = <button type="button">Go back</button>;
    const panel = (
      <Suspense fallback={null}>
        <Panel />
      </Suspense>
    );
    await act(async () => {
      render(<ErrorBoundary wayBack={wayBack}>{panel}</ErrorBoundary>);
    });
    expect(buttons()).toEqual(['Reload']);
    cleanup();
    await act(async () => {
      render(
        <RecoverableFeatureBoundary featureName="Controls" wayBack={wayBack}>
          {panel}
        </RecoverableFeatureBoundary>
      );
    });
    expect(buttons()).toEqual(['Reload', 'Retry feature']);
  });

  it('reads in Brazilian Portuguese', async () => {
    setLocale('pt-BR');
    setOnline(true);
    await openPanel(WORDINGS[0]);
    expect(buttons()).toEqual(['Recarregar', 'Tentar novamente', 'Fechar painel']);
  });

  it('keeps Retry and the error’s own words for a fault in the panel itself', () => {
    const Broken = () => {
      throw new Error('Trend history is unreadable');
    };
    render(
      <RecoverableFeatureBoundary featureName="SCADA">
        <Broken />
      </RecoverableFeatureBoundary>
    );
    expect(buttons()).toEqual(['Retry feature']);
    expect(screen.getByRole('alert')).toHaveTextContent('Trend history is unreadable');
  });
});
