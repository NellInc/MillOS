/**
 * The opening film (art entry F1): the first thing a newcomer sees is the wheat,
 * the windmill and the mill in the late afternoon. Then the picture melts into
 * the working view at the plant's own hour.
 *
 * This holds who sees it, how far it has got and where its camera stands.
 * `OpeningFilm` plays it. The plant's clock runs as if there were no film: only
 * the hour the picture shows is the film's own (`runtime/openingHour.ts`).
 */
import type { PerspectiveCamera } from 'three';
import { create } from 'zustand';
import { artOn } from '../../runtime/artSwitches';
import { showHour } from '../../runtime/openingHour';
import { getRuntimeMode } from '../../runtime/runtimeMode';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';

/** Late sun that is still on the whole field: by 16:45 the near half of it lies in shade. */
export const FILM_HOUR = 16.4;
/** The combine has just set in and the crop is whole. At the film's own hour half of it is down. */
const CROP_HOUR = 17.5;
export const FILM_SECONDS = 9;
/** Long enough for a picture that stands still. */
export const STILL_SECONDS = 4;

/** Any of these on the record, and the visitor has been here before. */
const RECORDS = ['millos-ui', 'millos-autonomous-simulation'];
/** A link that asks for anything beyond these is let straight through to it. */
const PLAIN = /^(terms|lang|opening|utm_\w+)$/;

export function isNewcomer(
  search: string,
  storage: Pick<Storage, 'getItem'> | undefined,
  automated: boolean
): boolean {
  const params = new URLSearchParams(search);
  const asked = params.get('opening');
  if (asked !== null) return asked === '1';
  if (automated || [...params.keys()].some((key) => !PLAIN.test(key))) return false;
  try {
    return !!storage && RECORDS.every((name) => storage.getItem(name) === null);
  } catch {
    return false;
  }
}

/** `waiting` behind the loading cover, `playing`, then `melting` into the working view. */
type OpeningStage = 'off' | 'waiting' | 'playing' | 'melting';

function firstStage(): OpeningStage {
  if (typeof window === 'undefined' || !artOn('F1') || getRuntimeMode().benchmark) return 'off';
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    // Storage is refused: nobody can say whether this is a first visit.
  }
  return isNewcomer(window.location.search, storage, navigator.webdriver) ? 'waiting' : 'off';
}

// Read as the page loads, before anything has been saved.
export const useOpeningFilm = create<{ stage: OpeningStage }>(() => ({ stage: firstStage() }));

/** The page is the player's, at the plant's own hour. */
export function endOpening(): void {
  showHour(null);
  if (useOpeningFilm.getState().stage !== 'off') useOpeningFilm.setState({ stage: 'off' });
}

export function showFilmHour(seconds: number): void {
  const later = (seconds * STANDARD_GAME_SPEED) / 3600;
  showHour(FILM_HOUR + later, CROP_HOUR + later);
}

interface Pose {
  readonly eye: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fov: number;
}
/** Among the ears, then back and up until the field path and its scarecrow are in. */
export const FILM_FROM: Pose = { eye: [71, 1.5, 168.5], target: [58, 7.5, 115], fov: 42 };
export const FILM_TO: Pose = { eye: [70.5, 3.9, 181], target: [58, 7.5, 115], fov: 37 };
/** It draws back in a bow to the west, so the scarecrow comes in small and stays right of the barn. */
const FILM_BOW = -4.75;

/** Puts the camera where the film has it. Eases in and out, so neither end jerks. */
export function frameOpening(camera: PerspectiveCamera, seconds: number): void {
  const t = Math.max(0, Math.min(1, seconds / FILM_SECONDS));
  const s = t * t * (3 - 2 * t);
  const mix = (from: number, to: number) => from + (to - from) * s;
  const { eye, target } = FILM_FROM;
  camera.position.set(
    mix(eye[0], FILM_TO.eye[0]) + FILM_BOW * 2 * s * (1 - s),
    mix(eye[1], FILM_TO.eye[1]),
    mix(eye[2], FILM_TO.eye[2])
  );
  camera.lookAt(
    mix(target[0], FILM_TO.target[0]),
    mix(target[1], FILM_TO.target[1]),
    mix(target[2], FILM_TO.target[2])
  );
  camera.fov = mix(FILM_FROM.fov, FILM_TO.fov);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
