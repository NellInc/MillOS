import * as THREE from 'three';
import { MEADOW_ROW } from '../../constants/meadowWay';
import { artOn } from '../../runtime/artSwitches';
import { HouseMesh } from '../village/square/houseMesh';
import { coursedSlope, ridgeTiles } from '../village/square/tiledRoof';

const PANTILE = ['#9a4c36', '#8a4331', '#a85840', '#7e3b2c'] as const;
/**
 * Stone greys, blue only by a breath. The shared painted finish takes a strong
 * colour for a coat of paint and gives it a coat's gloss (`surfClsCoat` in
 * `worldSurface.ts`). The old blues crossed that line, and a whole roof mirrored
 * the low sun white.
 */
const STONE_SLATE = {
  slates: ['#474c50', '#3d4245', '#51565a', '#4a474c'],
  lead: '#53585b',
  ridge: '#5c6265',
} as const;
// ART finBrick: goes when finBrick is on for good.
const BLUE_SLATE = {
  slates: ['#36444f', '#2f3b46', '#414f5b', '#3a4651'],
  lead: '#4b565c',
  ridge: '#59636a',
} as const;
/** The roofs' stone, read once with the page's address. */
export const MEADOW_SLATE = artOn('finBrick') ? STONE_SLATE : BLUE_SLATE;
const { slates: SLATE, lead: LEAD, ridge: RIDGE } = MEADOW_SLATE;
/** The gables' parapets are 0.31 m thick, half of it inside the wall line. */
const PARAPET = 0.155;

/**
 * A roof of the Meadow row in laid courses (F2): both slopes, its ridge and a
 * lead gutter at each foot, between the front and the back gable. `half` is
 * measured across the row, from the ridge to a party wall.
 */
export function meadowRoofTiles(o: {
  readonly z: number;
  readonly eave: number;
  readonly rise: number;
  readonly half: number;
  readonly kind: 'pantile' | 'slate';
  readonly seed: number;
}): THREE.BufferGeometry {
  const m = new HouseMesh();
  const { z, eave, rise, half, seed } = o;
  const x0 = MEADOW_ROW.back + PARAPET,
    x1 = MEADOW_ROW.front - PARAPET;
  const slope = Math.hypot(rise, half);
  const [c, s] = [half / slope, rise / slope];
  const rolled = o.kind === 'pantile';
  const tiles = {
    length: x1 - x0,
    slope,
    tile: rolled ? 0.36 : 0.38,
    course: rolled ? 0.37 : 0.32,
    colours: rolled ? PANTILE : SLATE,
    rolled,
  };
  coursedSlope(m, { ...tiles, foot: [x0, eave, z + half], along: [1, 0, 0], up: [0, s, -c], seed });
  coursedSlope(m, {
    ...tiles,
    foot: [x1, eave, z - half],
    along: [-1, 0, 0],
    up: [0, s, c],
    seed: seed + 1,
  });
  ridgeTiles(
    m,
    [x0, eave + rise, z],
    [x1, eave + rise, z],
    0.12,
    rolled ? PANTILE[1] : RIDGE,
    seed
  );
  for (const side of [-1, 1]) {
    const Z = z + side * (half - 0.1);
    m.block(x0, x1, eave - 0.05, eave + 0.07, Z - 0.1, Z + 0.1, LEAD, 'lrb');
  }
  return m.finish(new THREE.Matrix4())!;
}
