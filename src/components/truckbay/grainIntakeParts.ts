/**
 * WHAT STANDS AT THE RECEIVING DOCK FOR THE GRAIN LORRY (art entry D6): the
 * floor grate it tips over, and the mill's own store of sacks and film at the
 * dock door, where the receiving forklift fetches from.
 *
 * Everything is in the docked lorry's own metres: put it in a group at the
 * lorry's docked place, turned as the lorry is (`RECEIVING_STAND`). Shapes only.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { DockMarking } from './dockApronLayout';
import { HOLLOW_TRAILER, hollowTrailerLining, joinParts } from './hollowTrailerParts';

/** The docked lorry's origin: 11.76 m of trailer and 2 cm out from the dock wall's face at -50.5. */
export const RECEIVING_STAND = { x: 0, z: -62.28, yaw: Math.PI } as const;

/** The grate: middle, half sizes, and the height its bars are walked on. */
export const GRATE = {
  z: -4.42,
  halfLength: 1.38,
  halfWidth: 1.72,
  /** The dark below the bars, as deep as the ground lets it be drawn. */
  floorY: 0.012,
  barTop: 0.085,
  /** Flat bars across, on edge. */
  bars: 25,
  kerb: 0.2,
} as const;

/** The grate's outer kerb, in metres out from the dock line (`u` in `dockApronLayout.ts`). */
const GRATE_OUTER_U = -RECEIVING_STAND.z + GRATE.z + GRATE.halfLength + GRATE.kerb - 50;

/**
 * The receiving bay's painted lines, begun at the grate's outer kerb. Between
 * it and the dock stand the store's legs: nobody drives there.
 */
export function clearOfGrate(marks: readonly DockMarking[]): DockMarking[] {
  return marks.map((mark) => {
    // The yellow box may touch the kerb's foot.
    const beside = Math.abs(mark.x) - mark.width / 2 > GRATE.halfWidth + 0.1;
    if (beside || mark.u1 <= GRATE_OUTER_U) return mark;
    return { ...mark, u0: Math.max(mark.u0, GRATE_OUTER_U) };
  });
}

const named = (geometry: THREE.BufferGeometry, name: string) => {
  geometry.name = name;
  return geometry;
};
const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};

/** Kerb, bars and the dark under them: one draw. */
export const grateGeometry = once(() => {
  const g = new PlotGeometry();
  const { z, halfLength: l, halfWidth: w, floorY, barTop, kerb } = GRATE;
  const ground = -0.02;
  // The dark of the pit. It fades to the rust of the hopper's lip at the edge.
  g.box([2 * w, floorY - ground, 2 * l], [0, (floorY + ground) / 2, z], '#17130d');
  for (const side of [-1, 1]) {
    g.box(
      [0.09, floorY + 0.004 - ground, 2 * l],
      [side * (w - 0.045), (floorY + 0.004 + ground) / 2, z],
      '#4a3422'
    );
    g.box(
      [2 * w, floorY + 0.006 - ground, 0.09],
      [0, (floorY + 0.006 + ground) / 2, z + side * (l - 0.045)],
      '#40301f'
    );
  }
  // A concrete kerb with its outer edge sloped off, so nothing trips on it.
  const slope = (
    inner: number,
    outer: number,
    long: number,
    turn: number,
    x: number,
    at: number
  ) => {
    const shape = new THREE.BufferGeometry();
    const h = barTop + 0.012;
    const a = long / 2;
    const b = a + (outer - inner);
    // prettier-ignore
    const corners: [number, number, number][] = [
      [-a, ground, 0], [a, ground, 0], [a, h, 0], [-a, h, 0],
      [-a - 0.1, h, 0.1], [a + 0.1, h, 0.1],
      [-b, ground, outer - inner], [b, ground, outer - inner],
    ];
    const faces = [
      [1, 0, 3, 2],
      [3, 4, 5, 2],
      [4, 6, 7, 5],
    ];
    const positions: number[] = [];
    for (const [p, q, r, s] of faces)
      for (const k of [p, q, r, p, r, s]) positions.push(...corners[k]);
    shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shape.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
    );
    shape.rotateY(turn).translate(x, 0, at);
    shape.computeVertexNormals();
    g.add(shape, '#8f8d85');
  };
  slope(0, kerb, 2 * w, 0, 0, z + l);
  slope(0, kerb, 2 * w, Math.PI, 0, z - l);
  slope(0, kerb, 2 * l, Math.PI / 2, w, z);
  slope(0, kerb, 2 * l, -Math.PI / 2, -w, z);
  // Hazard blocks along the two edges a person walks beside.
  const blocks = 12;
  for (const side of [-1, 1])
    for (let i = 0; i < blocks; i += 1)
      g.box(
        [0.085, 0.006, (2 * l) / blocks - 0.012],
        [side * (w + 0.05), barTop + 0.014, z - l + ((i + 0.5) * 2 * l) / blocks],
        i % 2 ? '#1c1f20' : '#d9a520'
      );
  // Flat bars across, on edge, and the bearers they are welded to.
  const { bars } = GRATE;
  for (let i = 0; i < bars; i += 1) {
    const at = z - l + ((i + 0.5) * 2 * l) / bars;
    g.box(
      [2 * w, barTop - floorY, 0.02],
      [0, (barTop + floorY) / 2, at],
      i % 6 === 3 ? '#8b8478' : '#a39c8e'
    );
  }
  for (const x of [-1.72, -0.86, 0, 0.86, 1.72])
    g.box(
      [0.045, barTop + 0.004 - floorY, 2 * l],
      [x * 0.985, (barTop + 0.004 + floorY) / 2, z],
      '#7b7468'
    );
  return named(g.finish(), 'grain-intake-grate');
});

/** The store at the dock door: as the back of a box trailer, standing on its own legs. */
export const GOODS_STORE = {
  /** Its closed end, toward the grate. */
  front: -7,
  /** Where its doorway frame stands; the dock's shelter and plate were built to it. */
  rear: -11.35,
  halfWidth: 1.275,
  bottom: 0.69,
  top: 4.5,
  /** The lettering's panel: on the length the dock's shelter leaves in view. */
  board: { z: -8.2, width: 2.0, y: 2.93, height: 1.0 },
  /** Pallets waiting inside, clear of where the forklift's own stands (z -9.98). */
  pallets: [
    [-0.475, -7.56],
    [0.475, -7.56],
    [-0.475, -8.44],
    [0.475, -8.44],
  ],
} as const;

/** Steel box, corner posts, legs and roof: one draw of paint, colours in the vertices. */
export const goodsStoreGeometry = once(() => {
  const g = new PlotGeometry();
  const { front, rear, halfWidth: w, bottom, top, board } = GOODS_STORE;
  const { green, greenDeep, cream, gold } = MILL_LIVERY;
  const long = front - rear;
  const mid = (front + rear) / 2;
  const height = top - bottom;
  for (const side of [-1, 1] as const) {
    g.box([0.03, height, long], [side * (w - 0.015), bottom + height / 2, mid], green);
    // Pressed ribs, as on a container's side, stopping for the lettering's panel.
    const ribs = 18;
    for (let i = 0; i < ribs; i += 1) {
      const z = rear + 0.2 + ((i + 0.5) * (long - 0.4)) / ribs;
      const over = Math.abs(z - board.z) < board.width / 2 + 0.02;
      if (!over)
        g.box([0.036, height - 0.3, 0.12], [side * (w + 0.016), bottom + height / 2, z], green);
      else
        for (const [y0, y1] of [
          [bottom + 0.15, board.y - board.height / 2 - 0.04],
          [board.y + board.height / 2 + 0.04, top - 0.15],
        ])
          g.box([0.036, y1 - y0, 0.12], [side * (w + 0.016), (y0 + y1) / 2, z], green);
    }
    // The panel the lettering is painted on, with a gold line under it.
    g.box([0.02, board.height, board.width], [side * (w + 0.008), board.y, board.z], cream);
    for (const edge of [-1, 1])
      g.box(
        [0.024, 0.035, board.width],
        [side * (w + 0.01), board.y + edge * (board.height / 2 + 0.0175), board.z],
        gold
      );
    // Rails top and bottom, posts at the corners.
    g.box([0.1, 0.16, long], [side * (w + 0.005), bottom + 0.07, mid], greenDeep);
    g.box([0.1, 0.13, long], [side * (w + 0.005), top - 0.05, mid], greenDeep);
    for (const z of [front - 0.07, rear + 0.1])
      g.box([0.13, height + 0.06, 0.2], [side * (w + 0.01), bottom + height / 2, z], greenDeep);
    // Legs: square tubes on wide feet, braced along and across.
    for (const z of [front - 0.35, -9.3, rear + 0.62]) {
      g.box([0.15, bottom, 0.15], [side * 1.08, bottom / 2 - 0.02, z], '#5b6468');
      g.box([0.36, 0.03, 0.36], [side * 1.08, 0.005, z], '#3f4649');
    }
    g.beam([side * 1.08, 0.12, front - 0.35], [side * 1.08, 0.6, -9.25], 0.05, '#5b6468');
    g.beam([side * 1.08, 0.12, rear + 0.62], [side * 1.08, 0.6, -9.35], 0.05, '#5b6468');
  }
  // The closed end: three pressed panels between deep frames, and lifting eyes.
  g.box([2 * w - 0.02, height, 0.03], [0, bottom + height / 2, front - 0.015], green);
  for (const x of [-0.84, 0, 0.84])
    g.box([0.66, height - 0.5, 0.03], [x, bottom + height / 2, front + 0.012], green);
  g.box([2 * w, 0.16, 0.1], [0, bottom + 0.07, front - 0.02], greenDeep);
  g.box([2 * w, 0.13, 0.1], [0, top - 0.05, front - 0.02], greenDeep);
  // Roof: a sheet with cross corrugations, 5 cm of overhang each side.
  g.box([2 * w + 0.12, 0.05, long + 0.08], [0, top + 0.03, mid], '#7f8a87');
  for (let z = rear + 0.25; z < front; z += 0.42)
    g.box([2 * w - 0.1, 0.03, 0.16], [0, top + 0.06, z], '#8b9692');
  // Under-frame and the doorway's frame, where the dock's shelter closes on it.
  g.box([2 * w, 0.12, long], [0, bottom - 0.05, mid], '#4b5356');
  for (let z = front - 0.7; z > rear; z -= 0.9)
    g.box([2.3, 0.1, 0.09], [0, bottom - 0.15, z], '#434a4d');
  for (const side of [-1, 1])
    g.box([0.1, 3.66, 0.05], [side * 1.238, 2.525, HOLLOW_TRAILER.mouthZ], '#5b6468');
  g.box([2.44, 0.198, 0.05], [0, 4.451, HOLLOW_TRAILER.mouthZ], '#5b6468');
  g.box([2.62, 0.2, 0.12], [0, 0.575, -11.41], '#5b6468');
  return named(g.finish(), 'goods-store');
});

/** The lining of the trailer's last two thirds, its wheel boxes left out and an end wall put in. */
export const goodsStoreLining = once(() => {
  const source = hollowTrailerLining();
  const cut = GOODS_STORE.front - 0.04;
  const from = source.attributes;
  const position: number[] = [];
  const keep: number[] = [];
  for (let i = 0; i < from.position.count; i += 3) {
    const corners = [i, i + 1, i + 2];
    if (corners.every((c) => from.position.getZ(c) >= cut)) continue;
    // Every face of a wheel box has a corner on its inner side.
    if (corners.some((c) => Math.abs(Math.abs(from.position.getX(c)) - 0.77) < 1e-4)) continue;
    keep.push(...corners);
  }
  keep.forEach((c) =>
    position.push(
      from.position.getX(c),
      from.position.getY(c),
      Math.min(cut, from.position.getZ(c))
    )
  );
  const pick = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const values = new Float32Array(keep.length * attribute.itemSize);
    keep.forEach((c, to) => {
      for (let k = 0; k < attribute.itemSize; k += 1)
        values[to * attribute.itemSize + k] = attribute.getComponent(c, k);
    });
    return new THREE.BufferAttribute(values, attribute.itemSize);
  };
  const lining = new THREE.BufferGeometry();
  lining.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  for (const name of ['normal', 'uv', 'color'] as const)
    lining.setAttribute(name, pick(from[name]));
  const end = new PlotGeometry();
  const { halfWidth: w, floorY: f, ceilingY: c } = HOLLOW_TRAILER;
  end.box([2 * w, 1.24, 0.01], [0, f + 0.62, cut + 0.004], '#6f5d41');
  end.box([2 * w, c - f - 1.24, 0.01], [0, (c + f + 1.24) / 2, cut + 0.004], '#85867f');
  for (const x of [-0.6, 0.6])
    end.box([0.08, c - f, 0.03], [x, (c + f) / 2, cut - 0.01], '#565c5f');
  return joinParts([lining, end.finish()], 'goods-store-lining');
});
