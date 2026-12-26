import { beforeEach, expect, it } from 'vitest';
import { safeJSONStorage } from '../storage';
import { useUIStore } from '../uiStore';

// A phone held upright plays the overview once the player has said so, and this
// device remembers it. Working if the choice survives a reload, and a save from
// before the choice, or with nonsense in its place, opens on the cover.

const reloadWith = async (state: Record<string, unknown>) => {
  useUIStore.setState({ playUpright: false });
  safeJSONStorage.setItem('millos-ui', { state, version: 2 } as never);
  await useUIStore.persist.rehydrate();
  return useUIStore.getState().playUpright;
};

beforeEach(() => {
  safeJSONStorage.removeItem('millos-ui');
  useUIStore.setState({ playUpright: false });
});

it('keeps the choice across a reload', async () => {
  useUIStore.getState().setPlayUpright(true);
  const saved = (await safeJSONStorage.getItem('millos-ui')) as unknown as {
    state: Record<string, unknown>;
  };
  expect(saved.state.playUpright).toBe(true);
  expect(await reloadWith(saved.state)).toBe(true);
});

it('opens an older save, or a damaged value, on the cover', async () => {
  expect(await reloadWith({ hasSeenIntro: true })).toBe(false);
  expect(await reloadWith({ playUpright: 'yes' })).toBe(false);
});
