import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MUSIC_SETTING,
  levelForMusicSetting,
  MUSIC_DUCK_LEVEL,
  musicLevel,
  musicSettingForLevel,
  stepMusicDuck,
} from './musicLevel';

describe('the music level', () => {
  it('follows Master over its whole travel and is silent at 0', () => {
    expect(musicLevel(1, 0)).toBe(0);
    expect(musicLevel(1, 0.25)).toBeCloseTo(0.5);
    expect(musicLevel(1, 0.75)).toBeLessThan(musicLevel(1, 1));
    expect(musicLevel(Number.NaN, 1)).toBe(0);
  });

  it('starts a new player where it did before', () => {
    expect(musicLevel(DEFAULT_MUSIC_SETTING, 0.5)).toBeCloseTo(0.3, 2);
  });

  it.each([
    [0.3, 0.5],
    [0.3, 1],
    [0.8, 0.5],
    [1, 0.05],
    [0, 0.5],
  ])('keeps an old level of %s with Master at %s as loud as it was', (level, master) => {
    const setting = musicSettingForLevel(level, master);
    expect(musicLevel(setting, master)).toBeCloseTo(level, 6);
    expect(levelForMusicSetting(setting, master)).toBeCloseTo(level, 6);
  });

  it('keeps an old level for later when Master was at 0', () => {
    expect(musicSettingForLevel(0.3, 0)).toBe(0.3);
    expect(levelForMusicSetting(0.3, 0)).toBe(0.3);
  });

  it('falls to a third under a voice even where an old loud setting fills the range', () => {
    // Loud music saved with Master low, then Master raised.
    const setting = musicSettingForLevel(1, 0.1);
    expect(musicLevel(setting, 1)).toBe(1);
    expect(musicLevel(setting, 1, MUSIC_DUCK_LEVEL)).toBeCloseTo(MUSIC_DUCK_LEVEL, 6);
  });

  it('falls, waits, then rises, and never leaves its range', () => {
    expect(stepMusicDuck(1, null, 10_000)).toBe(MUSIC_DUCK_LEVEL);
    expect(stepMusicDuck(MUSIC_DUCK_LEVEL, 100, 25)).toBe(MUSIC_DUCK_LEVEL);
    expect(stepMusicDuck(MUSIC_DUCK_LEVEL, 200, 25)).toBeGreaterThan(MUSIC_DUCK_LEVEL);
    expect(stepMusicDuck(0.9, 5_000, 1_000)).toBe(1);
    expect(stepMusicDuck(0.9, 5_000, -50)).toBe(0.9);
  });
});
