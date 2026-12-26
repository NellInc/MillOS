/**
 * Where the churchyard's furniture goes round the new church (ART F4).
 *
 * `createChurchyardCraftGeometry` in `VillageArea.tsx` built every urn, tomb,
 * bed and lamp round the old square church, in one merged mesh. The longer
 * building needs some of that ground, so the pieces in its way are picked out by
 * the box each stands in and moved, whole, to a fitting place beside it. The
 * source geometry is left as it was.
 *
 * Working if no piece of the churchyard stands in a wall, a door or a path;
 * `churchyardMoves.test.ts` checks each of those.
 */
import * as THREE from 'three';
import { PARISH_CHURCH } from '../../../constants/parishChurchLayout';
import { artOn } from '../../../runtime/artSwitches';
import { carryGarden } from '../../garden/gardenPlot';
import { STREETS_CHURCHYARD } from '../../../constants/villageStreets';

export interface ChurchyardMove {
  readonly piece: string;
  /** The box the piece stands in now: x0, x1, z0, z1 and, where two share it, y0. */
  readonly from: readonly [number, number, number, number, number?];
  /** Metres to move by, and quarter turns about the box's middle first. */
  readonly by: readonly [number, number];
  readonly turns?: 1 | -1;
  /** What it grew on, or what it was, has gone. A lamp's lens can still move. */
  readonly drop?: 'all' | 'body';
}

const { nave, buttresses, buttressHalf } = PARISH_CHURCH;
/** Wall lanterns hung at x 5.32; the buttress above its first slope stands 0.4 out. */
const LANTERN_IN = 5.32 - (nave.half + 0.4);
const corner = nave.z0 + buttressHalf;

const MOVES: readonly ChurchyardMove[] = [
  // West front.
  { piece: 'door urn, yard side', from: [-2.6, -1.75, 6.95, 7.75], by: [0, 0.79] },
  { piece: 'door urn, street side', from: [1.75, 2.6, 6.95, 7.75], by: [0, 0.79] },
  { piece: 'boot scraper', from: [1.2, 1.7, 7.0, 7.4], by: [-0.05, 0.35] },
  { piece: 'doormat', from: [-0.75, 0.75, 6.4, 7.05], by: [0, 0.64] },
  { piece: 'rose trellis, yard side', from: [-4.3, -3.0, 6.15, 6.8], by: [0.7, -3.33] },
  { piece: 'rose trellis, street side', from: [3.0, 4.3, 6.15, 6.8], by: [-0.7, -3.33] },
  // Wall lanterns, on to the new buttresses. These come before the bed below one of them.
  {
    piece: 'yard lantern 1',
    from: [-5.9, -5.28, -1.7, -1.3, 2.5],
    by: [LANTERN_IN, buttresses.yard[1] + 1.5],
  },
  {
    piece: 'yard lantern 2',
    from: [-5.9, -5.28, 1.3, 1.7, 2.5],
    by: [LANTERN_IN, buttresses.yard[0] - 1.5],
  },
  {
    piece: 'street lantern 1',
    from: [5.28, 5.9, -1.7, -1.3, 2.5],
    by: [-LANTERN_IN, corner + 1.5],
  },
  {
    piece: 'street lantern 2',
    from: [5.28, 5.9, 1.3, 1.7, 2.5],
    by: [-LANTERN_IN, buttresses.street[0] - 1.5],
  },
  // Beds and troughs, under the new windows.
  { piece: 'east flank bed', from: [5.3, 6.6, 1.15, 3.55], by: [-10.3, -0.95] },
  { piece: 'window trough 1', from: [5.05, 5.9, -1.1, 1.1], by: [-1.38, -1.5] },
  { piece: 'window trough 2', from: [5.05, 5.9, -4.1, -1.9], by: [-1.38, -1.63] },
  // Chancel: its ivy, and the graves that stood where it stands.
  { piece: 'corner ivy, yard side', from: [-5.75, -4.85, -6.42, -5.55], by: [2.36, -0.71] },
  { piece: 'corner ivy, street side', from: [4.9, 5.75, -6.5, -5.6], by: [-2.41, -0.63] },
  { piece: 'apse ivy, yard side', from: [-2.65, -1.05, -7.1, -6.15], by: [0, 0], drop: 'all' },
  { piece: 'apse ivy, street side', from: [1.05, 2.7, -7.05, -6.05], by: [0, 0], drop: 'all' },
  { piece: 'chest tomb', from: [1.75, 4.75, -9.55, -7.6], by: [1.05, 0.5] },
  { piece: 'gothic cross', from: [-4.27, -2.65, -8.15, -6.6], by: [-2.55, 2.95] },
  { piece: 'headstone 1', from: [-2.9, -1.9, -9.45, -8.95], by: [-3.9, 6.5], turns: 1 },
  { piece: 'headstone 2', from: [-1.15, -0.15, -9.5, -9.0], by: [-5.6, 8.35], turns: 1 },
  { piece: 'headstone 3', from: [0.6, 1.6, -9.45, -8.95], by: [-7.25, 10.0], turns: 1 },
  { piece: 'rear lamp', from: [0.85, 1.45, -7.85, -7.25], by: [2.75, -2.05] },
  // The lychgate is built anew in the street wall opposite the porch
  // (`parishLychgate.ts`); its lantern's lens goes there, and the verge makes room.
  {
    piece: 'lychgate',
    from: [-2.6, 2.6, 9.9, 12.1],
    by: [9.4, PARISH_CHURCH.lychgateZ - 11],
    turns: 1,
    drop: 'body',
  },
  { piece: 'verge bed', from: [9.6, 10.6, 1.4, 4.3], by: [0, 2.55] },
  { piece: 'verge lamp', from: [9.95, 10.55, 0.65, 1.25], by: [0, -2.51] },
  // endStreet: turned round, it stands nearer the wall.
  {
    piece: 'verge bench',
    from: [artOn('endStreet') ? 9.6 : 10.15, 11.15, -1.25, 0.55],
    by: [0, -6.0],
  },
];

// ART finStreets: the three headstones above go when it is on for good (`yardStones.ts`).
export const CHURCHYARD_MOVES = STREETS_CHURCHYARD
  ? MOVES.filter(({ piece }) => !piece.startsWith('headstone'))
  : MOVES;

/** Which move, if any, carries a point of the old churchyard. */
export function churchyardMoveAt(x: number, y: number, z: number): ChurchyardMove | undefined {
  return CHURCHYARD_MOVES.find(
    ({ from: [x0, x1, z0, z1, y0] }) =>
      x > x0 && x < x1 && z > z0 && z < z1 && (y0 === undefined || y > y0)
  );
}

/** A copy of a churchyard mesh with every piece moved to its new place. */
export function arrangeChurchyard(
  source: THREE.BufferGeometry,
  part: 'body' | 'lens' = 'body'
): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source;
  const position = flat.getAttribute('position');
  const names = Object.keys(flat.attributes);
  const kept: Record<string, number[]> = Object.fromEntries(names.map((name) => [name, []]));
  const p = [0, 0, 0];
  for (let i = 0; i < position.count; i += 3) {
    let [x, y, z] = [0, 0, 0];
    for (let k = i; k < i + 3; k++) {
      x += position.getX(k) / 3;
      y += position.getY(k) / 3;
      z += position.getZ(k) / 3;
    }
    const move = churchyardMoveAt(x, y, z);
    if (move?.drop === 'all' || (move?.drop && move.drop === part)) continue;
    for (const name of names) {
      const values = flat.getAttribute(name);
      const place = name === 'position';
      for (let k = i; k < i + 3; k++) {
        for (let c = 0; c < values.itemSize; c++) p[c] = values.getComponent(k, c);
        if (move && (place || name === 'normal')) {
          const cx = place ? (move.from[0] + move.from[1]) / 2 : 0;
          const cz = place ? (move.from[2] + move.from[3]) / 2 : 0;
          if (move.turns) {
            const [dx, dz] = [p[0] - cx, p[2] - cz];
            p[0] = cx + dz * move.turns;
            p[2] = cz - dx * move.turns;
          }
          if (place) {
            p[0] += move.by[0];
            p[2] += move.by[1];
          }
        }
        for (let c = 0; c < values.itemSize; c++) kept[name].push(p[c]);
      }
    }
  }
  const result = new THREE.BufferGeometry();
  result.name = source.name;
  for (const name of names)
    result.setAttribute(
      name,
      new THREE.Float32BufferAttribute(kept[name], flat.getAttribute(name).itemSize)
    );
  result.computeBoundingBox();
  result.computeBoundingSphere();
  carryGarden(result, source, (x, y, z) => {
    const move = churchyardMoveAt(x, y, z);
    if (!move) return [x, y, z];
    if (move.drop) return null;
    const { from, by, turns = 0 } = move;
    const [cx, cz] = [(from[0] + from[1]) / 2, (from[2] + from[3]) / 2];
    const [dx, dz] = [x - cx, z - cz];
    return turns
      ? [cx + dz * turns + by[0], y, cz - dx * turns + by[1]]
      : [x + by[0], y, z + by[1]];
  });
  return result;
}

/** Lamp pools that follow their moved lamps: x, y, z, radius. */
export const CHURCHYARD_POOLS: readonly (readonly [number, number, number, number])[] = [
  [-6.7, 0.03, -9.7, 3.8],
  [5.85, 0.03, 4.95, 3.6],
  [7.65, 0.03, -7.85, 3.6],
  [9.4, 0.03, PARISH_CHURCH.lychgateZ, 4],
  [3.9, 0.04, -9.6, 4],
  [10.24, 0.04, -1.55, 3.8],
  [-4.83, 0.04, buttresses.yard[1], 4],
  [-4.83, 0.04, buttresses.yard[0], 4],
  [4.83, 0.04, corner, 4],
  [4.83, 0.04, buttresses.street[0], 4],
  [-10.05, 0.04, 6.95, 4.2],
];
