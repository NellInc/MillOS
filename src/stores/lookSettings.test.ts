import { afterEach, expect, it } from 'vitest';
import {
  LOOK_SETTINGS_STORAGE_KEY,
  lookPitchScale,
  lookYawScale,
  sanitizeLookSpeed,
  useLookSettings,
} from './lookSettings';

const storage = useLookSettings.persist.getOptions().storage!;
const save = (state: unknown) =>
  storage.setItem(LOOK_SETTINGS_STORAGE_KEY, { state, version: 1 } as never);

afterEach(() => {
  useLookSettings.setState({ speed: 1, invertVertical: false });
  storage.removeItem(LOOK_SETTINGS_STORAGE_KEY);
});

it('starts at the look speed the game always had, up being up', () => {
  expect([lookYawScale(), lookPitchScale()]).toEqual([1, 1]);
});

it('keeps both choices across a reload', async () => {
  useLookSettings.getState().setSpeed(0.5);
  useLookSettings.getState().setInvertVertical(true);
  const saved = await storage.getItem(LOOK_SETTINGS_STORAGE_KEY);
  expect(saved?.state).toEqual({ speed: 0.5, invertVertical: true });
  // A new page: the defaults, then the saved record.
  useLookSettings.setState({ speed: 1, invertVertical: false });
  save(saved!.state);
  await useLookSettings.persist.rehydrate();
  expect(useLookSettings.getState()).toMatchObject({ speed: 0.5, invertVertical: true });
  expect([lookYawScale(), lookPitchScale()]).toEqual([0.5, -0.5]);
});

it.each([
  [{ speed: 40, invertVertical: 'yes' }, 2, false],
  [{ speed: -3 }, 0.5, false],
  [{ speed: null, invertVertical: true }, 1, true],
  [{}, 1, false],
  [null, 1, false],
])('reads a damaged record %j as a usable one', async (record, speed, invertVertical) => {
  save(record);
  await useLookSettings.persist.rehydrate();
  expect(useLookSettings.getState()).toMatchObject({ speed, invertVertical });
});

it('never takes a speed that would stop or reverse the view', () => {
  expect([0, NaN, Infinity, 1.25].map(sanitizeLookSpeed)).toEqual([0.5, 1, 1, 1.25]);
});
