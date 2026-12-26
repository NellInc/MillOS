import type { Camera, Object3D } from 'three';
import { createCanalVoyageSample } from '../../simulation/canalVoyage';
import { createCanalCargo } from '../../simulation/canalWork';

/** What the boat and the lock are doing in the picture now, for the crew, the sound, the tests. */
export const canalVoyageNow = createCanalVoyageSample();

/** The cranes and the trays in the picture now (ART E8boat). */
export const canalCargoNow = createCanalCargo();
/** Whether the trays are drawn where `canalCargoNow` says; until then they have no place. */
export const canalCargoDrawn = { current: false };

export interface CanalFrame {
  /** The hour the canal shows, counted from day 0. */
  hour: number;
  /** False while the day is held. */
  moving: boolean;
  boat: Object3D;
  camera: Camera;
}
/** ART E8boat: whoever must be placed after the boat has been, in the same frame. */
export const canalFollowers = new Set<(frame: CanalFrame) => void>();
