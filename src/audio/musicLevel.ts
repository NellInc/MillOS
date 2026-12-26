/**
 * How loud the music plays: its own setting times the square root of Master
 * Volume, lowered while the PA speaks or an emergency stop's alarm sounds.
 * The root keeps Master useful over its whole travel: it reaches silence at 0
 * without dropping the music as steeply as the hall, which is linear in Master.
 */

/** What the music falls to while someone speaks or the stop alarm sounds. */
export const MUSIC_DUCK_LEVEL = 1 / 3;
/** The fall is done within a fifth of a second. */
const MUSIC_DUCK_FALL_MS = 180;
/**
 * Held low this long after the last line ends, so a line that takes the
 * place of another does not lift the music between them.
 */
const MUSIC_DUCK_HOLD_MS = 200;
/** Hold and rise together end inside half a second. */
const MUSIC_DUCK_RISE_MS = 240;
export const MUSIC_DUCK_STEP_MS = 25;

/** A new player's music setting: 0.3 heard at the default Master of 0.5, as before. */
export const DEFAULT_MUSIC_SETTING = 0.42;
/** The level an old record without a music level played at. */
export const OLD_DEFAULT_MUSIC_LEVEL = 0.3;
/**
 * The slider ends at 1. A record converted from before this rule may sit above
 * it (loud music kept with Master low), so that its music is not made quieter;
 * the first move of the Music slider brings it back into range.
 */
export const MUSIC_SETTING_LIMIT = 5;

const clamp = (value: number, max: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;

export function musicLevel(setting: number, master: number, duck = 1): number {
  // Ducked last: a setting kept above 1 fills the range, and must still fall from there.
  return (
    clamp(clamp(setting, MUSIC_SETTING_LIMIT) * Math.sqrt(clamp(master, 1)), 1) * clamp(duck, 1)
  );
}

/**
 * The setting that plays a level saved before Master reached the music just as
 * loud as it was. With Master at 0 there is no such setting (0 is now silence),
 * so the level is kept as it is, for when Master is raised.
 */
export function musicSettingForLevel(level: number, master: number): number {
  const safeMaster = clamp(master, 1);
  return clamp(safeMaster > 0 ? level / Math.sqrt(safeMaster) : level, MUSIC_SETTING_LIMIT);
}

/** The reverse, for the record: the level an older release should play at. */
export function levelForMusicSetting(setting: number, master: number): number {
  return clamp(master, 1) > 0 ? musicLevel(setting, master) : clamp(setting, 1);
}

/**
 * One step of the lowering. `releasedMs` is the time since the last line or
 * alarm ended, null while one sounds.
 */
export function stepMusicDuck(
  current: number,
  releasedMs: number | null,
  elapsedMs: number
): number {
  const elapsed = Math.max(0, elapsedMs);
  const range = 1 - MUSIC_DUCK_LEVEL;
  if (releasedMs === null)
    return Math.max(MUSIC_DUCK_LEVEL, current - (range * elapsed) / MUSIC_DUCK_FALL_MS);
  if (releasedMs < MUSIC_DUCK_HOLD_MS) return current;
  return Math.min(1, current + (range * elapsed) / MUSIC_DUCK_RISE_MS);
}
