/** Art entry F1: on the real page every store loads before the film asks whether anybody was here. */
import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?terms=F1');
});

it('still finds a newcomer once the whole game has loaded, and nobody new on the next visit', async () => {
  await import('../../App');
  const { useOpeningFilm } = await import('./openingScene');
  expect(Object.keys(window.localStorage)).not.toContain('millos-ui');
  expect(useOpeningFilm.getState().stage).toBe('waiting');

  const { UI_STORAGE_KEY } = await import('../../stores/uiStore');
  window.localStorage.setItem(UI_STORAGE_KEY, '{}');
  vi.resetModules();
  const again = await import('./openingScene');
  expect(again.useOpeningFilm.getState().stage).toBe('off');
}, 60000);
