/**
 * THE GRAIN LORRY'S SHAPES (art entry D6): a rigid eight-wheel tipper on the
 * same tractor cab, drawn where the articulated box lorry stood.
 *
 * Lorry-local metres (origin on the ground, nose +z) for the chassis; the body
 * and its tailgate are each in the frame they turn in. Colours ride the
 * vertices, so a part is one draw. Nothing here is React, a store or a clock.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { FULL_DEPTH, TIPPER, type GrainTip } from './grainTipMotion';

/**
 * Two steered axles under the cab and a bogie under the body's tail. The
 * rearmost pair stands where the dock's chocks are laid (world z -60 to -61).
 * Same columns as `TRUCK_WHEEL_LAYOUT`.
 */
export const TIPPER_WHEEL_LAYOUT = [
  [-1.38, 0.58, 3.7, false, true, true],
  [1.38, 0.58, 3.7, false, true, true],
  [-1.38, 0.58, 1.72, false, true, true],
  [1.38, 0.58, 1.72, false, true, true],
  ...([-0.5, -1.78] as const).flatMap((z) =>
    ([-1.38, 1.38, -1.0, 1.0] as const).map(
      (x) => [x, 0.58, z, false, false, Math.abs(x) > 1.2] as const
    )
  ),
] as const;

const PAINT = {
  body: '#d3c9ae',
  bodyRib: '#dcd3ba',
  rail: '#93452f',
  inside: '#8d9290',
  insideLow: '#75705f',
  frame: '#2b3033',
  frameLight: '#434a4e',
  rubber: '#15181a',
  steel: '#9aa3a7',
  board: '#1f3d2f',
  gold: '#d5a429',
  amber: '#c77d18',
  red: '#8d1d1c',
  white: '#e6e3d8',
  sheet: '#3f4a45',
} as const;

const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};
const named = (geometry: THREE.BufferGeometry, name: string) => {
  geometry.name = name;
  return geometry;
};

/** Where the lorry's tail lamps stand, by the material each takes. */
export const TIPPER_LAMPS = [
  { lamp: 'brake', at: [0.78, 0.86] },
  { lamp: 'reverse', at: [0.55, 0.86] },
  { lamp: 'signal', at: [1.02, 0.86] },
] as const;
/** The chassis ends just past the pivot, so the wheat falls clear of it. */
const TAIL_Z = -3.42;
const LAMP_Z = TAIL_Z - 0.06;

/** Frame, guards, tanks, tail bar and mudflaps: one draw of matt paint. */
export const tipperChassis = once(() => {
  const g = new PlotGeometry();
  const { frame, frameLight, rubber, steel } = PAINT;
  for (const side of [-1, 1]) {
    // The rails run from under the cab to the pivot.
    g.box([0.1, 0.3, 7.6], [side * 0.45, 0.86, 0.45], frame);
    g.box([0.16, 0.03, 7.6], [side * 0.43, 1.0, 0.45], frameLight);
    // The pivot's cheeks.
    g.box([0.09, 0.42, 0.44], [side * 0.62, 1.05, TIPPER.pivotZ + 0.03], frame);
    g.add(
      new THREE.CylinderGeometry(0.085, 0.085, 0.2, 14)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.66, TIPPER.pivotY, TIPPER.pivotZ),
      steel
    );
    // One long guard over the bogie, its ends turned down.
    g.box([0.62, 0.03, 1.9], [side * 1.2, 1.135, -1.14], rubber);
    g.box([0.62, 0.3, 0.03], [side * 1.2, 1.0, -0.19], rubber);
    g.box([0.62, 0.62, 0.03], [side * 1.2, 0.83, -2.46], rubber);
    g.box([0.56, 0.36, 0.022], [side * 1.2, 0.36, -2.47], rubber);
    g.box([0.62, 0.045, 0.045], [side * 1.2, 0.545, -2.45], steel);
    // Guards over both steered wheels, seven flats each.
    for (const [z, from, to] of [
      [3.7, 0.06, 0.98],
      [1.72, 0.02, 0.98],
    ] as const) {
      const n = 9;
      const r = 0.61;
      for (let i = 0; i < n; i += 1) {
        const a = (from + ((i + 0.5) / n) * (to - from)) * Math.PI;
        g.add(
          new THREE.BoxGeometry(
            0.44,
            0.025,
            2 * r * Math.sin(((to - from) * Math.PI) / n / 2) * 1.05
          )
            .rotateX(Math.PI / 2 - a)
            .translate(side * 1.37, 0.58 + r * Math.sin(a), z + r * Math.cos(a)),
          rubber
        );
      }
    }
    // Side rails between the axles, so nobody goes under.
    for (const y of [0.52, 0.78]) g.box([0.03, 0.1, 0.92], [side * 1.24, y, 0.56], steel);
    // Springs and axles.
    for (const z of [3.7, 1.72, -0.5, -1.78]) {
      g.box([0.08, 0.07, 1.1], [side * 0.62, 0.68, z], frame);
    }
    // The tail: bar, its hangers and the lamp boards.
    g.box([0.1, 0.42, 0.1], [side * 0.7, 0.72, TAIL_Z + 0.24], frame);
    g.box([0.86, 0.22, 0.07], [side * 0.79, 0.86, TAIL_Z], frame);
    for (let i = 0; i < 3; i += 1)
      g.box(
        [0.18, 0.13, 0.012],
        [side * (0.3 + 0.36 * i), 0.5, TAIL_Z - 0.071],
        i % 2 ? PAINT.white : PAINT.red
      );
  }
  g.box([2.3, 0.15, 0.1], [0, 0.5, TAIL_Z - 0.015], frameLight);
  // Barrel tank on the near side, battery and hydraulic boxes on the off side.
  g.add(
    new THREE.CylinderGeometry(0.3, 0.3, 0.84, 18)
      .rotateX(Math.PI / 2)
      .translate(-0.93, 0.74, 0.56),
    '#a9b1b4'
  );
  for (const z of [0.3, 0.82])
    g.add(
      new THREE.CylinderGeometry(0.308, 0.308, 0.04, 18)
        .rotateX(Math.PI / 2)
        .translate(-0.93, 0.74, z),
      frame
    );
  g.rolled([0.5, 0.5, 0.4], [0.95, 0.76, 0.76], frameLight, 0.03);
  g.rolled([0.46, 0.44, 0.34], [0.95, 0.74, 0.32], '#6b2f22', 0.03);
  // Axle tubes, crossmembers and the ram's cradle.
  for (const z of [3.7, 1.72, -0.5, -1.78])
    g.add(
      new THREE.CylinderGeometry(0.09, 0.09, 2.2, 10).rotateZ(Math.PI / 2).translate(0, 0.58, z),
      frame
    );
  for (const z of [2.8, 0.2, -1.14, -2.7, -3.3]) g.box([0.9, 0.2, 0.1], [0, 0.86, z], frame);
  g.box([0.8, 0.12, 0.34], [0, 0.74, 0.85], frameLight);
  // Behind the cab: the air cleaner, and one stack at the off side.
  g.add(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 14).translate(-0.86, 1.62, 1.24), frameLight);
  g.add(new THREE.CylinderGeometry(0.07, 0.085, 1.9, 12).translate(0.98, 1.95, 1.27), '#b7bec1');
  g.add(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 12).translate(0.98, 1.75, 1.27), '#6f777b');
  // The number plate, under the tail.
  g.box([0.6, 0.15, 0.02], [0, 0.72, TAIL_Z - 0.01], PAINT.gold);
  return named(g.finish(), 'tipper-chassis');
});

/** The tail lamps of one kind, both sides (or one side's signal). */
export function tipperLamps(lamp: 'brake' | 'reverse' | 'left-signal' | 'right-signal') {
  const kind = lamp.endsWith('signal') ? 'signal' : lamp;
  const place = TIPPER_LAMPS.find((entry) => entry.lamp === kind);
  if (!place) throw new Error(`No tipper lamp for ${lamp}`);
  const g = new PlotGeometry();
  for (const side of [-1, 1]) {
    if (lamp === 'left-signal' && side > 0) continue;
    if (lamp === 'right-signal' && side < 0) continue;
    g.box([0.19, 0.13, 0.05], [side * place.at[0], place.at[1], LAMP_Z], '#ffffff');
  }
  const merged = g.finish();
  merged.deleteAttribute('color');
  return named(merged, `tipper-lamp-${lamp}`);
}

/** The signwriter's board on each side of the body, in the body's own frame. */
export const TIPPER_BOARD = { y: 1.02, z: 2.08, width: 3.5, height: 0.92, x: 1.318 } as const;

/** The body: floor, sides with their stakes, headboard, cap rail and rolled sheet. */
export const tipperBox = once(() => {
  const g = new PlotGeometry();
  const { halfWidth: w, wall, floorY: f, tailZ, frontZ, sideHeight: h } = TIPPER;
  const long = frontZ - tailZ;
  const mid = (frontZ + tailZ) / 2;
  // Floor on its cross-bearers and two runners that sit on the chassis.
  g.box([2 * w - 0.02, 0.05, long], [0, f - 0.026, mid], PAINT.insideLow);
  for (const side of [-1, 1])
    g.box([0.13, 0.27, long - 0.1], [side * 0.43, f - 0.186, mid], PAINT.frame);
  for (let z = tailZ + 0.3; z < frontZ - 0.1; z += 0.56)
    g.box([2 * w - 0.12, 0.06, 0.07], [0, f - 0.08, z], PAINT.frameLight);
  for (const side of [-1, 1] as const) {
    const x = side * (w - wall / 2);
    // Three planks high: the seams catch the light, and the rows are not one flat sheet.
    for (let row = 0; row < 3; row += 1)
      g.box(
        [wall, h / 3 - 0.012, long],
        [x + side * (row === 1 ? 0.004 : 0), f + (h * (row + 0.5)) / 3, mid],
        row === 1 ? PAINT.bodyRib : PAINT.body
      );
    // The lining, a skin inside the planks: grey, and worn bright where the wheat runs.
    for (const [y0, y1, hex] of [
      [0, 0.5, '#a3a49b'],
      [0.5, 1.05, '#8f938f'],
      [1.05, h, '#7c817f'],
    ] as const)
      g.box(
        [0.008, y1 - y0, long - 0.02],
        [side * (w - wall - 0.004), f + (y0 + y1) / 2, mid],
        hex
      );
    // Stakes, with a wide post at each end.
    for (let i = 0; i <= 8; i += 1) {
      const z = tailZ + 0.05 + (i * (long - 0.1)) / 8;
      const post = i === 0 || i === 8;
      // The board covers the middle ones.
      const behind = Math.abs(z - TIPPER_BOARD.z) < TIPPER_BOARD.width / 2 + 0.03;
      g.box(
        [0.05, h, post ? 0.13 : 0.075],
        [side * (w + 0.024), f + h / 2, z],
        behind ? PAINT.body : post ? PAINT.rail : PAINT.bodyRib
      );
    }
    // Cap rail and sill, in the cab's red.
    g.box([0.13, 0.09, long + 0.02], [side * (w - 0.005), f + h + 0.035, mid], PAINT.rail);
    g.box([0.075, 0.13, long], [side * (w + 0.012), f - 0.02, mid], PAINT.rail);
    // The haulier's board, a gold line round it.
    const { y, z, width, height, x: face } = TIPPER_BOARD;
    g.box([0.03, height + 0.07, width + 0.07], [side * (face - 0.022), y, z], PAINT.gold);
    g.box([0.03, height, width], [side * (face - 0.015), y, z], PAINT.board);
    // Side lamps along the sill.
    for (const at of [0.3, 2.08, 3.88])
      g.box([0.025, 0.06, 0.12], [side * (w + 0.06), f - 0.02, at], PAINT.amber);
  }
  // Headboard: a pressed panel, taller than the sides, with a grid to look through.
  g.box([2 * w, h + 0.06, wall], [0, f + (h + 0.06) / 2, frontZ - wall / 2], PAINT.body);
  g.box([2 * w - 0.12, h - 0.02, 0.008], [0, f + h / 2, frontZ - wall - 0.006], PAINT.inside);
  g.box([2 * w + 0.1, 0.09, 0.09], [0, f + h + 0.075, frontZ - 0.03], PAINT.rail);
  for (const x of [-0.98, -0.5, 0.5, 0.98])
    g.box([0.09, h, 0.05], [x, f + h / 2, frontZ + 0.02], PAINT.bodyRib);
  // Where the ram stands up into the body: a steel casing at the headboard.
  g.box([0.44, 1.36, 0.62], [0, f + 0.68, frontZ - wall - 0.32], '#8f9592');
  // The sheet's roll across the headboard, with its straps (its arms and cloth: `loadSheet.ts`).
  g.add(
    new THREE.CylinderGeometry(0.1, 0.1, 2 * w - 0.05, 14)
      .rotateZ(Math.PI / 2)
      .translate(0, f + h + 0.21, frontZ - 0.02),
    PAINT.sheet
  );
  for (const x of [-0.8, 0, 0.8])
    g.add(
      new THREE.CylinderGeometry(0.107, 0.107, 0.05, 14)
        .rotateZ(Math.PI / 2)
        .translate(x, f + h + 0.21, frontZ - 0.02),
      PAINT.gold
    );
  // A ladder up the headboard's near side.
  for (const x of [-1.12, -0.84])
    g.box([0.03, h, 0.03], [x, f + h / 2, frontZ + 0.075], PAINT.steel);
  for (let i = 0; i < 5; i += 1)
    g.box([0.28, 0.025, 0.03], [-0.98, f + 0.2 + i * 0.3, frontZ + 0.075], PAINT.steel);
  // The tail: a steel lip the wheat runs over, and the gate's top rail.
  g.box([2 * w - 0.1, 0.03, 0.16], [0, f - 0.012, tailZ - 0.05], '#b9bdb8');
  g.box([2 * w + 0.06, 0.1, 0.1], [0, f + h + 0.035, tailZ + 0.04], PAINT.rail);
  return named(g.finish(), 'tipper-box');
});

/** The tailgate's hinge line, in the body's frame. */
export const TIPPER_GATE = {
  y: TIPPER.floorY + TIPPER.sideHeight - 0.02,
  z: TIPPER.tailZ - 0.045,
  height: TIPPER.sideHeight - 0.04,
} as const;

/** The tailgate hanging from its hinge (origin on the hinge line, outside toward -z). */
export const tipperGate = once(() => {
  const g = new PlotGeometry();
  const h = TIPPER_GATE.height;
  const w = TIPPER.halfWidth;
  g.box([2 * w - 0.02, h, 0.04], [0, -h / 2, 0], PAINT.body);
  g.box([2 * w - 0.14, h - 0.08, 0.008], [0, -h / 2, 0.025], PAINT.inside);
  for (const y of [-0.12, -h / 2, -h + 0.08])
    g.box([2 * w - 0.04, 0.1, 0.05], [0, y, -0.042], PAINT.rail);
  for (const x of [-1.17, -0.6, 0, 0.6, 1.17])
    g.box([0.08, h - 0.04, 0.045], [x, -h / 2, -0.04], PAINT.bodyRib);
  // Hinge straps, latch pins, and the grain slide every bulk gate has.
  for (const side of [-1, 1]) {
    g.box([0.05, 0.16, 0.16], [side * (w + 0.02), -0.03, 0.02], PAINT.steel);
    g.box([0.05, 0.1, 0.12], [side * (w + 0.02), -h + 0.07, 0], PAINT.steel);
  }
  g.box([0.5, 0.42, 0.03], [0, -h + 0.38, -0.072], PAINT.steel);
  g.box([0.1, 0.1, 0.03], [0, -h + 0.5, -0.095], PAINT.frame);
  for (const [x, hex] of [
    [-0.95, PAINT.red],
    [0.95, PAINT.red],
  ] as const)
    g.box([0.3, 0.1, 0.01], [x, -h + 0.08, -0.07], hex);
  return named(g.finish(), 'tipper-gate');
});

/** Radians the gate stands open from the body, for a body up by `tip.tilt`. */
export function gateAngle(tip: Pick<GrainTip, 'tilt' | 'gate'>): number {
  // Let go, it hangs plumb; its arms then hold it out clear of the wheat.
  return tip.gate * (tip.tilt + TIPPER.gateThrow);
}

/** The ram: its foot in the chassis, its head in the casing, and four tubes that slide out. */
export const TIPPER_RAM = {
  foot: [0, 0.82, 0.86],
  /** In the body's frame. */
  head: [0, TIPPER.floorY + 1.2, 4.3],
  tubes: 4,
  tube: 1.3,
  radii: [0.12, 0.098, 0.078, 0.06],
} as const;
export const ramTube = once(() => {
  const g = new THREE.CylinderGeometry(1, 1, TIPPER_RAM.tube, 16);
  return named(g.translate(0, TIPPER_RAM.tube / 2, 0), 'tipper-ram-tube');
});

const head = new THREE.Vector3();
const foot = new THREE.Vector3();
const along = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4();
/** Places the ram's tubes for a body up by `tilt`. */
export function poseRam(tubes: THREE.InstancedMesh, tilt: number): void {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const [, hy, hz] = TIPPER_RAM.head;
  head.set(0, TIPPER.pivotY + hy * c + hz * s, TIPPER.pivotZ + hz * c - hy * s);
  foot.set(...TIPPER_RAM.foot);
  along.copy(head).sub(foot);
  const reach = along.length();
  turn.setFromUnitVectors(UP, along.normalize());
  const slide = Math.max(0, reach - TIPPER_RAM.tube) / (TIPPER_RAM.tubes - 1);
  for (let i = 0; i < TIPPER_RAM.tubes; i += 1) {
    const r = TIPPER_RAM.radii[i];
    head.copy(foot).addScaledVector(along, slide * i);
    tubes.setMatrixAt(i, matrix.compose(head, turn, size.set(r, 1, r)));
  }
  tubes.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// THE WHEAT ABOARD
// ---------------------------------------------------------------------------

const ACROSS = 13;
const ALONG = 27;
const LOAD = {
  halfWidth: TIPPER.halfWidth - TIPPER.wall - 0.01,
  tail: TIPPER.tailZ + 0.02,
  front: TIPPER.frontZ - TIPPER.wall - 0.012,
} as const;
/** The slope wheat still stands at while it runs, below its angle of rest. */
const SLIP = (25 * Math.PI) / 180;
const CROWN = 0.62;

/** A small fixed unevenness, so the top of the load is not a ruled surface. */
const lumps = (x: number, z: number): number =>
  0.035 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(z * 3.7 - x * 1.9) +
  0.022 * Math.sin(x * 11.3 - z * 7.9);

/**
 * Depth of the wheat along the body, metres above the floor at `z`, for a
 * share `fill` still aboard in a body up by `tilt`: level while the body is
 * down, and slid to the tail with a slope of its own as it lifts.
 */
export function loadDepth(z: number, fill: number, tilt: number): number {
  const length = LOAD.front - LOAD.tail;
  const area = Math.max(0, fill) * FULL_DEPTH * length;
  const m = Math.tan(Math.max(0, tilt - SLIP));
  const at = z - LOAD.tail;
  if (m < 1e-4) return area / length;
  // Reaches the headboard, or ends short of it.
  const full = area / length + (m * length) / 2;
  const tail = full - m * length >= 0 ? full : Math.sqrt(2 * area * m);
  return Math.max(0, tail - m * at);
}

/** The load as a heap that is written again as it runs out. */
export function createLoadGeometry(): THREE.BufferGeometry {
  const n = ACROSS * ALONG;
  const g = new THREE.BufferGeometry();
  const place = (size: number) => {
    const attribute = new THREE.BufferAttribute(new Float32Array(n * size), size);
    return attribute;
  };
  g.setAttribute('position', place(3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', place(3).setUsage(THREE.DynamicDrawUsage));
  const uv = place(2);
  for (let j = 0; j < ALONG; j += 1)
    for (let i = 0; i < ACROSS; i += 1) {
      const u = i / (ACROSS - 1);
      const v = j / (ALONG - 1);
      uv.setXY(j * ACROSS + i, u * 2 * LOAD.halfWidth, v * (LOAD.front - LOAD.tail));
    }
  g.setAttribute('uv', uv);
  const index: number[] = [];
  for (let j = 0; j + 1 < ALONG; j += 1)
    for (let i = 0; i + 1 < ACROSS; i += 1) {
      const a = j * ACROSS + i;
      // Wound to face up, with +x across and +z along.
      index.push(a, a + ACROSS, a + 1, a + 1, a + ACROSS, a + ACROSS + 1);
    }
  g.setIndex(index);
  g.name = 'tipper-load';
  // Never worked out again: it holds the full heap and every slide of it.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 2.08), 3.4);
  writeLoad(g, 1, 0);
  return g;
}

/** How deep the wheat goes over the lip, and how steeply it stands up behind it, while it runs. */
const LIP_DEPTH = 0.3;
const FACE = 0.85;
/** The heap runs out to the lip's edge once the gate is off it. */
const LIP_REACH = 0.11;
/** Below the top of the tailgate the wheat keeps this much, and stands up from there no steeper. */
const UNDER_THE_RAIL = 0.16;
const TAIL_SLOPE = 0.62;

/**
 * Writes the heap for `fill` and `tilt` into `geometry`. `open` is how far the
 * tailgate has swung, 0..1: let go, the wheat's end is no longer a wall of the
 * body but a slope that runs down to the lip.
 */
export function writeLoad(
  geometry: THREE.BufferGeometry,
  fill: number,
  tilt: number,
  open = 0
): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const w = LOAD.halfWidth;
  const floor = TIPPER.floorY;
  const loose = Math.min(1, fill * 1.6);
  const height = (x: number, z: number): number => {
    let mean = loadDepth(z, fill, tilt);
    if (open > 0.01)
      mean = Math.min(
        mean,
        LIP_DEPTH + ((z - LOAD.tail + 0.1) * FACE) / Math.min(1, open * 1.6) ** 2
      );
    if (mean <= 0) return -0.03;
    const across = 1 - (x / w) ** 2;
    const share = Math.min(1, mean / 0.7);
    // The crown along the middle, and the hollow the run draws down it as it empties.
    const hollow = tilt > SLIP ? -0.55 * Math.exp(-(((z - LOAD.tail) / 1.3) ** 2)) : 0;
    return Math.max(
      -0.03,
      Math.min(
        TIPPER.sideHeight - UNDER_THE_RAIL + (z - LOAD.tail) * TAIL_SLOPE + loose * lumps(x, z),
        mean + share * (CROWN * (across - 0.667) * (1 + hollow) + loose * lumps(x, z))
      )
    );
  };
  const e = 0.06;
  for (let j = 0; j < ALONG; j += 1) {
    const z =
      LOAD.tail +
      (j / (ALONG - 1)) * (LOAD.front - LOAD.tail) -
      // Not before the gate has let the wheat down: a high end would hang out as a shelf.
      (j === 0 ? LIP_REACH * Math.max(0, Math.min(1, (open - 0.2) * 5)) : 0);
    for (let i = 0; i < ACROSS; i += 1) {
      const x = -w + (2 * w * i) / (ACROSS - 1);
      const k = j * ACROSS + i;
      position.setXYZ(k, x, floor + height(x, z), z);
      const nx = height(x - e, z) - height(x + e, z);
      const nz = height(x, z - e) - height(x, z + e);
      const length = Math.hypot(nx, 2 * e, nz);
      normal.setXYZ(k, nx / length, (2 * e) / length, nz / length);
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
}
