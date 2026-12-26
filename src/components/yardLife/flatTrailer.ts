/**
 * THE FLAT TRAILER in the front yard (art entry D7): a low timber-decked
 * trailer standing on its legs, with the empties still to come off it.
 *
 * Its own metres: origin on the ground under its middle, nose toward +z. Paint,
 * steel, rubber and deck are one shape in vertex colours, so the whole trailer
 * is one draw; the pallets on it are another, with a plain version for far away.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { DECK_ROW, FLAT_TRAILER, FLAT_TRAILER_STACKS } from '../../constants/yardLifeLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wearHash, wornBox, type WornPaint } from '../props/wornPaint';
import { EMPTY_PALLET, type PlacedStack } from './palletStacks';

type Point = readonly [number, number, number];

export const FLAT_TRAILER_Z = (FLAT_TRAILER.tailZ + FLAT_TRAILER.noseZ) / 2;
const HALF = (FLAT_TRAILER.noseZ - FLAT_TRAILER.tailZ) / 2;
const DECK = FLAT_TRAILER.deckY;
const SIDE = FLAT_TRAILER.halfWidth;

const RUBBER = '#1d1d1c';
const STEEL = '#6b7274';
const FRAME = '#2d3a3b';
const DECK_TONES = ['#6d5a45', '#77634c', '#665443', '#7f6a50', '#6f6050'] as const;

export const TRAILER_WHEEL = { radius: 0.44, width: 0.27, axles: [-2.95, -1.92] } as const;
const LEG_Z = 2.35;

/** A tyre and its dished wheel, axle along x, outer face toward +x. */
function wheel(g: PlotGeometry, x: number, z: number, out: 1 | -1) {
  const { radius: r, width: w } = TRAILER_WHEEL;
  const profile = [
    [0.24, -w / 2 + 0.02],
    [r - 0.09, -w / 2],
    [r - 0.02, -w / 2 + 0.035],
    [r, -w / 4],
    [r, w / 4],
    [r - 0.02, w / 2 - 0.035],
    [r - 0.09, w / 2],
    [0.25, w / 2 - 0.02],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  const place = (shape: THREE.BufferGeometry) =>
    shape.rotateZ((-out * Math.PI) / 2).translate(x, r, z);
  g.add(place(new THREE.LatheGeometry(profile, 26)), RUBBER);
  const dish = [
    [0.25, w / 2 - 0.02],
    [0.235, w / 2 - 0.045],
    [0.16, w / 2 - 0.1],
    [0.105, w / 2 - 0.1],
    [0.095, w / 2 - 0.02],
    [0.055, w / 2],
    [0, w / 2],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  g.add(place(new THREE.LatheGeometry(dish.reverse(), 20)), '#b9bbb4');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.box(
      [0.03, 0.028, 0.028],
      [x + out * (w / 2 - 0.09), r + Math.cos(a) * 0.132, z + Math.sin(a) * 0.132],
      '#5b5e5c'
    );
  }
}

/** Trailer, deck and everything bolted to it. */
export function flatTrailerGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const worn = (size: Point, at: Point, paint: WornPaint) => {
    const shape = wornBox(size, paint, at[1] - size[1] / 2);
    g.parts.push(shape.translate(...at));
  };
  const green = (seed: number): WornPaint => ({
    colour: MILL_LIVERY.green,
    wear: '#8d8f86',
    chips: 0.2,
    grime: 0.3,
    grimeHeight: 1.2,
    chamfer: 0.012,
    seed,
  });

  // Two long rails, an I in section, stepping down behind the legs.
  for (const x of [-0.45, 0.45]) {
    g.box([0.022, 0.24, 2 * HALF - 0.3], [x, 0.88, 0], FRAME);
    for (const y of [0.77, 0.995]) g.box([0.15, 0.024, 2 * HALF - 0.3], [x, y, 0], FRAME);
  }
  for (let z = -HALF + 0.35; z < HALF; z += 0.86)
    g.box([2 * SIDE - 0.16, 0.09, 0.07], [0, 1.05, z], '#39494a');
  // Side raves, painted, with a rope hook every so often and reflective tape.
  for (const s of [-1, 1] as const) {
    worn([0.07, 0.15, 2 * HALF], [s * (SIDE - 0.035), DECK - 0.075, 0], green(3 + s));
    for (let i = 0; i < 9; i++) {
      const z = -HALF + 0.55 + i * 0.94;
      g.box(
        [0.012, 0.045, 0.3],
        [s * (SIDE + 0.004), DECK - 0.075, z],
        i % 2 ? '#d9d2bd' : '#a83428'
      );
      g.box([0.024, 0.05, 0.024], [s * (SIDE - 0.01), DECK - 0.17, z + 0.4], STEEL);
      g.box([0.024, 0.024, 0.09], [s * (SIDE - 0.01), DECK - 0.19, z + 0.4], STEEL);
    }
  }
  worn([2 * SIDE, 0.17, 0.09], [0, DECK - 0.085, -HALF + 0.045], green(9));
  worn([2 * SIDE, 0.17, 0.09], [0, DECK - 0.085, HALF - 0.045], green(10));
  // The deck: planks end to end, each its own tone, a few newer than the rest.
  const planks = 11;
  const pitch = (2 * SIDE - 0.14) / planks;
  for (let i = 0; i < planks; i++) {
    const x = -SIDE + 0.07 + (i + 0.5) * pitch;
    const joint = -HALF * 0.5 + HALF * wearHash(i, 4, 1);
    [
      [-HALF + 0.09, joint],
      [joint, HALF - 0.09],
    ].forEach(([a, b], k) => {
      const tone = new THREE.Color(DECK_TONES[Math.floor(wearHash(i, k, 6) * DECK_TONES.length)]);
      if (wearHash(i, k, 8) > 0.86) tone.set('#a68a60');
      g.box(
        [pitch - 0.012, 0.035, b - a - 0.008],
        [x, DECK - 0.0175, (a + b) / 2],
        `#${tone.getHexString()}`
      );
    });
  }
  // The headboard: posts, a boarded panel in the mill's cream, a green cap.
  const board = HALF - 0.07;
  for (const x of [-SIDE + 0.05, -0.42, 0.42, SIDE - 0.05])
    g.box([0.08, 1.28, 0.07], [x, DECK + 0.64, board], FRAME);
  for (let i = 0; i < 5; i++)
    worn([2 * SIDE - 0.06, 0.225, 0.03], [0, DECK + 0.13 + i * 0.236, board - 0.05], {
      colour: i === 4 ? MILL_LIVERY.green : MILL_LIVERY.cream,
      wear: '#8b7a60',
      chips: 0.24,
      grime: 0.25,
      grimeHeight: DECK + 0.7,
      chamfer: 0.008,
      seed: 20 + i,
    });
  worn([2 * SIDE + 0.02, 0.06, 0.1], [0, DECK + 1.3, board], green(31));
  // Air and electric couplings on its front, with their lines tied up.
  g.box([0.5, 0.12, 0.06], [0, DECK + 0.2, HALF + 0.02], '#3c4648');
  for (const [x, tone] of [
    [-0.16, '#b4382c'],
    [0, '#d7a92e'],
    [0.16, '#1f2426'],
  ] as const)
    g.add(
      new THREE.CylinderGeometry(0.035, 0.035, 0.08, 10)
        .rotateX(Math.PI / 2)
        .translate(x, DECK + 0.2, HALF + 0.08),
      tone
    );
  // Coupling plate and pin, with the yellow lock a dropped trailer wears.
  g.box([1.0, 0.03, 0.9], [0, 0.755, HALF - 0.95], STEEL);
  g.add(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12).translate(0, 0.69, HALF - 0.95), STEEL);
  g.rolled([0.2, 0.13, 0.2], [0, 0.66, HALF - 0.95], '#e0ac2b', 0.02);
  // Landing legs on their timbers, the shaft between them and its crank.
  for (const s of [-1, 1] as const) {
    g.box([0.13, 0.5, 0.13], [s * 0.72, 0.76, LEG_Z], '#39494a');
    g.box([0.095, 0.42, 0.095], [s * 0.72, 0.36, LEG_Z], STEEL);
    g.box([0.26, 0.035, 0.26], [s * 0.72, 0.135, LEG_Z], STEEL);
    g.box([0.42, 0.11, 0.42], [s * 0.72, 0.055, LEG_Z], '#7b6950', s * 0.12);
    g.beam([s * 0.72, 0.7, LEG_Z - 0.06], [s * 0.45, 0.8, LEG_Z - 0.75], 0.045, '#39494a');
  }
  g.box([1.44, 0.04, 0.04], [0, 0.82, LEG_Z], STEEL);
  g.beam([-0.79, 0.82, LEG_Z], [-1.12, 0.82, LEG_Z], 0.028, STEEL);
  g.beam([-1.12, 0.82, LEG_Z], [-1.12, 0.58, LEG_Z + 0.05], 0.028, STEEL);
  g.beam([-1.12, 0.58, LEG_Z + 0.05], [-1.24, 0.58, LEG_Z + 0.05], 0.034, '#b4382c');
  // Tandem: axles, springs, twin tyres, and a rolled guard over each pair.
  for (const z of TRAILER_WHEEL.axles) {
    g.add(
      new THREE.CylinderGeometry(0.06, 0.06, 2.1, 12)
        .rotateZ(Math.PI / 2)
        .translate(0, TRAILER_WHEEL.radius, z),
      FRAME
    );
    for (const s of [-1, 1] as const) {
      wheel(g, s * (SIDE - 0.155), z, s);
      wheel(g, s * (SIDE - 0.46), z, s);
      g.box([0.07, 0.05, 0.9], [s * 0.45, 0.58, z], '#4a5556');
      g.box([0.07, 0.03, 0.62], [s * 0.45, 0.545, z], '#4a5556');
      g.beam([s * 0.45, 0.58, z - 0.44], [s * 0.45, 0.78, z - 0.46], 0.05, FRAME);
      g.beam([s * 0.45, 0.58, z + 0.44], [s * 0.45, 0.78, z + 0.46], 0.05, FRAME);
      g.add(
        new THREE.CylinderGeometry(0.5, 0.5, 0.6, 14, 1, true, -1.15, 2.3)
          .rotateZ(Math.PI / 2)
          .rotateX(-Math.PI / 2)
          .translate(s * (SIDE - 0.31), TRAILER_WHEEL.radius + 0.005, z),
        '#26302f'
      );
    }
  }
  for (const s of [-1, 1] as const) {
    // Flaps, side rails, and the wedge under the back wheel.
    g.box([0.58, 0.42, 0.012], [s * (SIDE - 0.31), 0.5, -HALF + 0.72], RUBBER);
    for (const y of [0.42, 0.66]) g.box([0.03, 0.1, 2.9], [s * (SIDE - 0.03), y, 0.1], '#c9ccc4');
    for (const z of [-1.2, 0.1, 1.4])
      g.beam([s * (SIDE - 0.06), 0.4, z], [s * (SIDE - 0.14), 1.0, z], 0.045, FRAME);
    const chock = new THREE.CylinderGeometry(0.17, 0.17, 0.2, 3)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.85, 1)
      .translate(s * (SIDE - 0.155), 0.09, TRAILER_WHEEL.axles[1] + 0.53);
    g.add(chock, '#e0ac2b');
  }
  // The back: lamps, the red triangles a trailer carries, a striped bumper.
  const back = -HALF - 0.012;
  g.box([2 * SIDE - 0.1, 0.13, 0.05], [0, 0.63, -HALF + 0.05], '#dcd6c4');
  for (let i = 0; i < 10; i++)
    g.box([0.13, 0.1, 0.01], [-1.1 + i * 0.245, 0.63, -HALF + 0.02], '#b4382c');
  for (const s of [-1, 1] as const) {
    g.box([0.34, 0.11, 0.045], [s * 0.94, 0.85, -HALF + 0.03], '#24292a');
    g.box([0.13, 0.08, 0.02], [s * 1.03, 0.85, back + 0.01], '#c23b2c');
    g.box([0.09, 0.08, 0.02], [s * 0.9, 0.85, back + 0.01], '#d9862c');
    g.box([0.06, 0.08, 0.02], [s * 0.81, 0.85, back + 0.01], '#e4e0d2');
    const triangle = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 3)
      .rotateX(Math.PI / 2)
      .rotateZ(Math.PI)
      .translate(s * 0.62, 0.85, back + 0.01);
    g.add(triangle, '#c23b2c');
    g.beam([s * 0.45, 0.76, -HALF + 0.16], [s * 0.45, 0.6, -HALF + 0.07], 0.05, FRAME);
  }
  // The dunnage box between the legs and the wheels, and its latch.
  worn([0.5, 0.42, 0.95], [-0.86, 0.72, 1.35], green(40));
  g.box([0.02, 0.07, 0.13], [-1.115, 0.75, 1.35], STEEL);
  return g.finish();
}

/** The stacks still aboard, in the trailer's own metres. */
export const DECK_STACKS: readonly PlacedStack[] = FLAT_TRAILER_STACKS.flatMap((row, i) =>
  row.flatMap((count, side) =>
    count
      ? [
          {
            x: side ? 0.63 : -0.63,
            y: DECK,
            z: -HALF + DECK_ROW.first + i * DECK_ROW.pitch,
            count,
            seed: 40 + i * 7 + side * 3,
          },
        ]
      : []
  )
);

/**
 * A strap over every row, with its ratchet. In the row coming off it holds the stack that is
 * left, and a spare lies rolled up where the other stood.
 */
export function strapGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const webbing = '#d99a26';
  FLAT_TRAILER_STACKS.forEach((row, i) => {
    const z = -HALF + DECK_ROW.first + i * DECK_ROW.pitch + 0.1;
    const half = !row[0] || !row[1];
    // The side the ratchet hangs on: west, but for a stack left alone on the east.
    const s = row[0] ? -1 : 1;
    if (half) {
      // Where the empty half of the row stood: a flat roll, its tail, and the ratchet on the end.
      const at = (row[0] ? 1 : -1) * 0.7;
      const roll = (r: number, high: number, colour: string) =>
        g.add(
          new THREE.CylinderGeometry(r, r, high, 18).translate(at, DECK + high / 2 + 0.002, z),
          colour
        );
      roll(0.115, 0.055, webbing);
      roll(0.085, 0.057, '#a8741a');
      roll(0.06, 0.059, webbing);
      roll(0.025, 0.061, '#5f4316');
      g.box([0.055, 0.006, 0.42], [at + 0.09, DECK + 0.005, z + 0.27], webbing, 0.14);
      g.box([0.075, 0.035, 0.16], [at + 0.125, DECK + 0.02, z + 0.52], STEEL, 0.14);
      g.box([0.09, 0.03, 0.03], [at + 0.135, DECK + 0.04, z + 0.6], '#b4382c', 0.14);
    }
    const [left, right] = row.map((count) => DECK + count * EMPTY_PALLET.height + 0.006);
    const x = EMPTY_PALLET.width + 0.02;
    const points: [number, number][] = half
      ? [
          [s * (SIDE - 0.01), DECK - 0.1],
          [s * x, DECK + 0.2],
          [s * x, Math.max(left, right)],
          [-s * 0.02, Math.max(left, right)],
          [-s * 0.02, DECK],
        ]
      : [
          [-SIDE + 0.01, DECK - 0.1],
          [-x, DECK + 0.2],
          [-x, left],
          [-0.02, left],
          [0.02, right],
          [x, right],
          [x, DECK + 0.2],
          [SIDE - 0.01, DECK - 0.1],
        ];
    for (let k = 1; k < points.length; k++) {
      const [ax, ay] = points[k - 1];
      const [bx, by] = points[k];
      const length = Math.hypot(bx - ax, by - ay);
      if (length < 0.03) continue;
      g.add(
        new THREE.BoxGeometry(length + 0.004, 0.005, 0.055)
          .rotateZ(Math.atan2(by - ay, bx - ax))
          .translate((ax + bx) / 2, (ay + by) / 2, z),
        webbing
      );
    }
    g.box([0.04, 0.16, 0.075], [s * (SIDE + 0.005), DECK + 0.1, z], STEEL);
    g.beam(
      [s * (SIDE + 0.02), DECK + 0.14, z - 0.045],
      [s * (SIDE + 0.02), DECK + 0.14, z + 0.045],
      0.03,
      '#b4382c'
    );
  });
  return g.finish();
}
