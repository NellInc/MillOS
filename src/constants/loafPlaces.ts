/**
 * WHERE A LOAF GOES (art entry C13): the few places in the village's square that
 * flour and bread pass through, in world metres. Plain data: the baker's day, the
 * people of `simulation/loafTrail.ts`, the drawn things and the tests read it.
 */
import { artOn } from '../runtime/artSwitches';
import type { Vec3Tuple } from './siteLayout';

/** Read once, as a page loads. */
export const LOAF_ON = artOn('C13');

const WEST = -Math.PI / 2;

/** The bakery's counter in the street: its middle, its height, and half its length and depth. */
export const BREAD_COUNTER = { x: -174.2, z: 6.8, top: 0.825, halfX: 0.29, halfZ: 0.625 } as const;

/** Behind it, face to the square, between the counter and the shop's own stand. */
export const BAKER_STAND: { readonly stand: Vec3Tuple; readonly facing: number } = {
  stand: [-173.5, 0, 6.8],
  facing: WEST,
};
/** The way there from the shop's door, clear of the sacks. */
export const BAKER_WAY: Vec3Tuple = [-173.55, 0, 4.7];

/** Where somebody stands to buy. */
export const CUSTOMER_STAND = [-174.98, 6.8] as const;

/** The sacks lie beside the door, their length along the wall. */
export const SACK_PILE = { x: -172.56, z: 4.36, count: 4 } as const;

/** Trays stand on the counter side by side; where each one's middle is. */
export const TRAYS = [
  { x: -174.2, z: 7.09 },
  { x: -174.2, z: 6.52 },
] as const;

/** Bread on the tables: the pub's, in front of its south seat, and the tea rooms'. */
export const PUB_TABLE = { x: -207, z: -13.1, top: 0.825 } as const;
export const TEA_TABLE = { x: -206.62, z: 1.67, top: 0.745 } as const;
