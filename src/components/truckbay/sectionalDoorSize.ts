/**
 * The sectional dock door's sizes, metres. `sectionalDoor.ts` paints two pictures as it is
 * read; `dockDoorParts.ts` loads with the first file and wants only these numbers.
 */
export const SECTIONAL_DOOR = {
  width: 9,
  height: 4,
  depth: 0.15,
  /** Seven panels of 0.57 m: a 4 m dock door's usual stack. */
  sections: 7,
  /** Joint line height. 2 px or more from the milling camera. */
  jointHeight: 0.06,
  /** Pressed bands: two per panel. */
  ribHeight: 0.11,
} as const;
