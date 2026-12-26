/**
 * THE TRUCK WASH'S SHAPES (art entry D8), in its own frame (`truckWashLayout`).
 *
 * An open drive-through frame in the mill's green and cream: columns on
 * concrete plinths, a sign board over each end, low splash panels, a pre-rinse
 * and a rinse arch, two upright brushes on trolleys and one that rides over
 * the roof, all on a drained pad. Geometry only; `MillTruckWash.tsx` draws it
 * and `truckWashMotion.ts` moves it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MILL_LIVERY } from '../../constants/millLivery';
import { TRUCK_WASH } from '../../constants/truckWashLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { bead } from '../../utils/coachwork';
import { lampLitCopy, type CopyLamp } from '../../utils/lampLitCopy';
import { artOn } from '../../runtime/artSwitches';
import { swanNeck } from './swanNeck';
import { WASH_GLYPHS } from './truckWashGlyphs';
import { BRISTLE_REST, SIDE_BRUSH, TOP_BRUSH } from './truckWashMotion';

type V3 = [number, number, number];

const { green, greenDeep, cream, gold, ink, steel } = MILL_LIVERY;
const DARK = '#23292a';
const CONCRETE = '#9a958a';
const W = TRUCK_WASH;

/** A fixed scatter in [0, 1) for a whole number: the same wash on every page. */
function hash01(n: number): number {
  let h = Math.imul(Math.trunc(n) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A round tube through points, its bends rounded off to `turn` metres. */
function pipe(points: readonly V3[], radius: number, turn = 0.12, segments = 8) {
  const curve = new THREE.CurvePath<THREE.Vector3>();
  const at = points.map((p) => new THREE.Vector3(...p));
  let from = at[0];
  for (let i = 1; i < at.length; i += 1) {
    const corner = at[i];
    if (i === at.length - 1) {
      curve.add(new THREE.LineCurve3(from, corner));
      break;
    }
    const inward = corner.clone().add(from.clone().sub(corner).setLength(turn));
    const onward = corner.clone().add(at[i + 1].clone().sub(corner).setLength(turn));
    curve.add(new THREE.LineCurve3(from, inward));
    curve.add(new THREE.QuadraticBezierCurve3(inward, corner, onward));
    from = onward;
  }
  const bends = points.length - 2;
  return new THREE.TubeGeometry(
    curve as unknown as THREE.Curve<THREE.Vector3>,
    Math.max(2, (bends * 2 + 1) * 5),
    radius,
    segments,
    false
  );
}

/** Half the sign boards' width, and their edge: low at the ends, arched between. */
export const WASH_SIGN = {
  halfWidth: 2.62,
  bottom: 4.24,
  shoulder: 4.96,
  crown: 5.24,
  z: 4.2,
} as const;
const signTop = (x: number) =>
  WASH_SIGN.shoulder +
  (WASH_SIGN.crown - WASH_SIGN.shoulder) * Math.cos((Math.PI * x) / (2 * WASH_SIGN.halfWidth)) ** 2;

function signOutline(inset: number): THREE.Vector2[] {
  const half = WASH_SIGN.halfWidth - inset;
  const top = Array.from({ length: 25 }, (_, i) => {
    const x = half - (2 * half * i) / 24;
    return new THREE.Vector2(x, signTop(x) - inset);
  });
  return [
    new THREE.Vector2(-half, WASH_SIGN.bottom + inset),
    new THREE.Vector2(half, WASH_SIGN.bottom + inset),
    ...top,
  ];
}

/** The boards' lamps, over their heads and out in front. ART endYard: `[]` goes when it is on for good. */
const SIGN_LAMPS: readonly { readonly at: V3; readonly way: 1 | -1 }[] = artOn('endYard')
  ? ([-1, 1] as const).flatMap((way) =>
      [-1.7, 1.7].map((x) => ({ at: [x, 5.5, way * (WASH_SIGN.z + 0.62)] as V3, way }))
    )
  : [];

/** A letter's outline (x, y, x, y ...) moved out by `by`: its holes run the other way, so they close up. */
function fattened(flat: readonly number[], by: number): THREE.Vector2[] {
  const points = Array.from(
    { length: flat.length / 2 },
    (_, i) => new THREE.Vector2(flat[i * 2], flat[i * 2 + 1])
  );
  const side = (a: THREE.Vector2, b: THREE.Vector2) =>
    new THREE.Vector2(a.y - b.y, b.x - a.x).normalize();
  return points.map((point, i) => {
    const before = side(points.at(i - 1)!, point);
    const after = side(point, points[(i + 1) % points.length]);
    const out = before.clone().add(after);
    return point.clone().addScaledVector(out, (by * 2) / Math.max(0.8, out.lengthSq()));
  });
}

/**
 * A line of painted capitals about x 0, `height` tall on its middle line `y`. The
 * face has one light weight, so a signwriter's `weight` goes on all round.
 */
export function lettering(
  words: string,
  height: number,
  y: number,
  spacing: number,
  weight: number,
  glyphs = WASH_GLYPHS
) {
  const gap = (letter: string) => (letter === ' ' ? 520 : glyphs[letter].advance) + spacing;
  let x = -([...words].reduce((sum, letter) => sum + gap(letter), 0) - spacing) / 2;
  return [...words].flatMap((letter) => {
    const from = x;
    x += gap(letter);
    if (letter === ' ') return [];
    const paths = glyphs[letter].contours.map((flat, i) => {
      const points = fattened(flat, weight).map((p) => p.set(from + p.x, p.y - 500));
      return i === 0 ? new THREE.Shape(points) : new THREE.Path(points);
    });
    const shape = paths[0] as THREE.Shape;
    shape.holes.push(...paths.slice(1));
    const scale = height / 1000;
    return [new THREE.ShapeGeometry(shape, 1).scale(scale, scale, 1).translate(0, y, 0)];
  });
}

function signBoard(paint: PlotGeometry, end: -1 | 1, small = true) {
  const turn = end > 0 ? 0 : Math.PI;
  const place = (g: THREE.BufferGeometry, z: number) =>
    g
      .translate(0, 0, z)
      .rotateY(turn)
      .translate(0, 0, end * WASH_SIGN.z);
  const slab = (inset: number, depth: number, z: number, colour: string) =>
    paint.add(
      place(
        new THREE.ExtrudeGeometry(new THREE.Shape(signOutline(inset)), {
          depth,
          bevelEnabled: false,
        }),
        z
      ),
      colour
    );
  slab(0, 0.09, -0.045, greenDeep);
  slab(0.05, 0.02, 0.045, cream);
  // A gold line painted a hand's breadth in from the edge.
  const line = signOutline(0.12).map((p) => new THREE.Vector3(p.x, p.y, 0.065));
  const out = line.map(() => new THREE.Vector3(0, 0, 1));
  paint.add(place(bead(line, out, 0.028, 0.008, true), 0), gold);
  // The words, in ink over a gold shade a brush's width down and to the right.
  for (const g of lettering('TRUCK WASH', 0.31, 4.735, 130, 28)) {
    paint.add(place(g.clone().translate(0.019, -0.019, 0), 0.069), '#d99a35');
    paint.add(place(g, 0.074), ink);
  }
  if (small)
    for (const g of lettering('FLEET ONLY', 0.115, 4.472, 300, 24))
      paint.add(place(g, 0.071), greenDeep);
}

function buildFrame() {
  const paint = new PlotGeometry();
  const matt = new PlotGeometry();
  const x = W.columnX;

  for (const side of [-1, 1] as const) {
    for (const z of W.columnsZ) {
      // Plinth, foot plate with four bolts, column, and a collar at the head.
      matt.rolled([0.5, 0.42, 0.5], [side * x, 0.2, z], CONCRETE, 0.035, 0.1);
      paint.box([0.36, 0.025, 0.36], [side * x, 0.42, z], greenDeep);
      for (const bx of [-0.13, 0.13])
        for (const bz of [-0.13, 0.13])
          matt.add(
            new THREE.CylinderGeometry(0.017, 0.017, 0.05, 6).translate(
              side * x + bx,
              0.45,
              z + bz
            ),
            steel
          );
      paint.rolled([0.2, W.beamY - 0.42, 0.2], [side * x, (W.beamY + 0.42) / 2, z], green, 0.025);
      paint.rolled([0.27, 0.07, 0.27], [side * x, 0.5, z], gold, 0.015);
      paint.rolled([0.28, 0.1, 0.28], [side * x, W.beamY - 0.05, z], greenDeep, 0.02);
      // Knee braces along the frame.
      for (const dz of [-1, 1]) {
        const foot = z + dz * 0.08;
        const head = z + dz * 0.62;
        if (Math.abs(head) > 4.2) continue;
        paint.beam([side * x, W.beamY - 0.66, foot], [side * x, W.beamY - 0.04, head], 0.07, green);
      }
    }
    // Head beam along the row, and the gutter pipe under it.
    paint.rolled([0.2, 0.28, 8.2], [side * x, W.beamY + 0.14, 0], green, 0.03);
    paint.rolled([0.05, 0.05, 8.22], [side * (x + 0.1), W.beamY + 0.2, 0], gold, 0.015);
    // Splash panels: cream boards in a green frame, between the columns.
    for (const [from, to] of [
      [W.columnsZ[0] + 0.1, W.columnsZ[1] - 0.1],
      [W.columnsZ[1] + 0.1, W.columnsZ[2] - 0.1],
    ]) {
      const middle = (from + to) / 2;
      const long = to - from;
      paint.rolled([0.05, 0.8, long], [side * x, 0.86, middle], cream, 0.012, 0.02);
      paint.rolled([0.1, 0.07, long], [side * x, 1.29, middle], green, 0.02);
      paint.rolled([0.1, 0.07, long], [side * x, 0.44, middle], green, 0.02);
      const boards = Math.round(long / 0.42);
      for (let i = 1; i < boards; i += 1)
        matt.box([0.058, 0.74, 0.012], [side * x, 0.86, from + (long * i) / boards], '#c9bf9f');
    }
    // Wheel rails: a tube on short feet, flared at both ends so tyres find the lane.
    const rail = W.laneHalfWidth + 0.06;
    matt.add(
      pipe(
        [
          [side * (rail + 0.42), 0.06, -5.5],
          [side * rail, 0.17, -4.5],
          [side * rail, 0.17, 4.5],
          [side * (rail + 0.42), 0.06, 5.5],
        ],
        0.055,
        0.3
      ),
      gold
    );
    for (const end of [-1, 1])
      matt.add(
        new THREE.SphereGeometry(0.056, 10, 8).translate(side * (rail + 0.42), 0.06, end * 5.5),
        gold
      );
    for (let i = 0; i < 9; i += 1)
      matt.box([0.07, 0.17, 0.07], [side * rail, 0.075, -4.4 + i * 1.1], DARK);
  }

  // Cross beams: one over each pair of columns, and the brushes' own track.
  for (const z of W.columnsZ)
    paint.rolled([2 * x + 0.1, 0.24, 0.16], [0, W.beamY + 0.13, z], green, 0.025);
  for (const dz of [-0.2, 0.2]) {
    paint.rolled([2 * x, 0.12, 0.07], [0, W.beamY - 0.1, W.sideBrushZ + dz], greenDeep, 0.02);
    for (const side of [-1, 1])
      paint.box([0.1, 0.2, 0.07], [side * (x - 0.03), W.beamY, W.sideBrushZ + dz], greenDeep);
  }
  signBoard(paint, 1);
  signBoard(paint, -1);
  // Two swan-necked lamps over each board, on short stems from its head.
  for (const { at, way } of SIGN_LAMPS) {
    const back = way * (WASH_SIGN.z + 0.02);
    const foot = signTop(at[0]) - 0.03;
    paint.box(
      [0.05, at[1] + 0.05 - foot, 0.04],
      [at[0], (at[1] + 0.05 + foot) / 2, back],
      greenDeep
    );
    swanNeck(paint, at, Math.abs(at[2] - back) - 0.02, way);
  }

  // Arches: a plated pipe up one side, over and down the other, with its nozzles.
  for (const [z, lean] of [
    [W.preRinseZ, 0.4],
    [W.rinseZ, -0.4],
  ] as const) {
    const half = 1.98;
    paint.add(
      pipe(
        [
          [-half, 0.1, z],
          [-half, 3.98, z],
          [half, 3.98, z],
          [half, 0.1, z],
        ],
        0.045,
        0.24
      ),
      steel
    );
    for (const nozzle of washNozzles(z)) {
      const from = new THREE.Vector3(...nozzle.at);
      const aim = new THREE.Vector3(...nozzle.aim);
      const tip = from.clone().addScaledVector(aim, 0.09);
      matt.beam([from.x, from.y, from.z], [tip.x, tip.y, tip.z], 0.034, DARK);
    }
    for (const side of [-1, 1]) {
      for (const y of [0.9, 3.1])
        paint.beam([side * half, y, z], [side * x, y, z - lean * 0.1], 0.04, greenDeep);
      matt.rolled([0.2, 0.1, 0.2], [side * half, 0.05, z], DARK, 0.02);
    }
  }

  // The two lamp battens' trays, on the cross beams at the rinse end.
  for (const side of [-1, 1])
    paint.rolled([0.16, 0.07, 3.9], [side * WASH_TUBES.x, W.beamY + 0.03, 2.05], greenDeep, 0.02);

  // The top brush's two guides, standing inside the frame, each on a foot.
  for (const side of [-1, 1]) {
    const gx = side * 2.12;
    paint.rolled([0.13, W.beamY - 0.1, 0.16], [gx, W.beamY / 2, W.topBrushZ], greenDeep, 0.02);
    paint.box([0.03, W.beamY - 0.5, 0.05], [gx - side * 0.075, W.beamY / 2, W.topBrushZ], steel);
    matt.rolled([0.26, 0.09, 0.34], [gx, 0.045, W.topBrushZ], DARK, 0.02);
    paint.box([0.34, 0.08, 0.1], [side * 2.3, W.beamY - 0.1, W.topBrushZ], greenDeep);
  }

  // Pump cabinet, its pipes, a hose on a reel and two drums of soap, on the west side.
  const cab: V3 = [-2.42, 0.95, 2.55];
  paint.rolled([0.46, 1.5, 1.0], [cab[0] - 0.02, cab[1] - 0.06, cab[2]], green, 0.04);
  paint.rolled([0.52, 0.06, 1.08], [cab[0] - 0.02, 1.68, cab[2]], cream, 0.02);
  for (const dz of [-0.25, 0.25]) {
    paint.rolled([0.02, 1.2, 0.44], [cab[0] - 0.255, 0.88, cab[2] + dz], greenDeep, 0.008);
    matt.box([0.03, 0.1, 0.02], [cab[0] - 0.275, 0.95, cab[2] + dz * 0.25], steel);
    for (let i = 0; i < 4; i += 1)
      matt.box([0.02, 0.018, 0.26], [cab[0] - 0.272, 1.24 + i * 0.045, cab[2] + dz], DARK);
  }
  paint.add(
    pipe(
      [
        [cab[0], 1.68, cab[2] + 0.3],
        [cab[0], 4.18, cab[2] + 0.3],
        [cab[0], 4.18, W.rinseZ],
        [-1.98, 3.98, W.rinseZ],
      ],
      0.04,
      0.14
    ),
    steel
  );
  paint.add(
    pipe(
      [
        [cab[0], 1.68, cab[2] - 0.3],
        [cab[0], 4.18, cab[2] - 0.3],
        [cab[0], 4.18, W.preRinseZ],
        [-1.98, 3.98, W.preRinseZ],
      ],
      0.04,
      0.14
    ),
    steel
  );
  for (const [z, colour] of [
    [-2.35, '#c9d7d4'],
    [-2.9, '#d9b45a'],
  ] as const) {
    matt.add(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 18).translate(-2.24, 0.32, z), colour);
    for (const y of [0.13, 0.32, 0.51])
      matt.add(new THREE.CylinderGeometry(0.208, 0.208, 0.03, 18).translate(-2.24, y, z), colour);
    matt.add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).translate(-2.16, 0.65, z), DARK);
  }
  const reel: V3 = [2.3, 1.75, 0.15];
  paint.add(
    new THREE.CylinderGeometry(0.27, 0.27, 0.03, 22)
      .rotateZ(Math.PI / 2)
      .translate(reel[0] - 0.02, reel[1], reel[2]),
    gold
  );
  for (let i = 0; i < 4; i += 1)
    matt.add(
      new THREE.TorusGeometry(0.19 - (i % 2) * 0.022, 0.02, 6, 24)
        .rotateY(Math.PI / 2)
        .translate(reel[0] - 0.05 - i * 0.03, reel[1], reel[2]),
      '#1c5f8a'
    );
  paint.add(
    new THREE.CylinderGeometry(0.25, 0.25, 0.02, 22)
      .rotateZ(Math.PI / 2)
      .translate(reel[0] - 0.18, reel[1], reel[2]),
    gold
  );
  // Its axle, from the inner plate into the post behind it.
  paint.add(
    new THREE.CylinderGeometry(0.03, 0.03, 0.32, 10)
      .rotateZ(Math.PI / 2)
      .translate(reel[0] - 0.03, reel[1], reel[2]),
    steel
  );

  // The signal at the way in: a post at the right of the lane, as on the road, with two round lamps.
  const post = WASH_SIGNAL;
  matt.rolled([0.34, 0.2, 0.34], [post.x, 0.09, post.z], CONCRETE, 0.03);
  paint.rolled([0.1, 1.9, 0.1], [post.x, 1.1, post.z], green, 0.02);
  matt.rolled([0.3, 0.62, 0.16], [post.x, 2.3, post.z], DARK, 0.03);
  for (const y of [post.redY, post.greenY])
    matt.add(
      new THREE.CylinderGeometry(
        0.115,
        0.115,
        0.13,
        18,
        1,
        true,
        Math.PI * 0.55,
        Math.PI * 1.1 + 0.4
      )
        .rotateX(Math.PI / 2)
        .translate(post.x, y, post.z - 0.12),
      DARK
    );
  return { paint: paint.finish({ keepIndices: true }), matt: matt.finish({ keepIndices: true }) };
}

/** The two tube lamps under the head beams: their middle, and how long they are. */
export const WASH_TUBES = { x: 1.7, y: W.beamY - 0.03, z: 2.4, length: 1.5 } as const;
/**
 * One side's tube about its own middle, and with it (endYard) the glass of the two sign lamps
 * over it: they hang on the tubes' own x, so one shape does for both sides.
 */
export function washLampGlass(): THREE.BufferGeometry {
  const tube = new THREE.BoxGeometry(0.1, 0.05, WASH_TUBES.length);
  const over = SIGN_LAMPS.filter(({ at }) => at[0] > 0);
  if (!over.length) return tube;
  return mergeGeometries([
    tube,
    ...over.map(({ at }) =>
      new THREE.SphereGeometry(0.075, 8, 6).translate(
        at[0] - WASH_TUBES.x,
        at[1] - WASH_TUBES.y,
        at[2] - WASH_TUBES.z
      )
    ),
  ])!;
}

/** Each tube as three burners, for the light it throws on the frame, the pad and the lorry. */
const BURNERS: readonly CopyLamp[] = [
  ...[-1, 1].flatMap((side) =>
    [-0.55, 0, 0.55].map((dz) => ({
      at: [side * WASH_TUBES.x, WASH_TUBES.y - 0.08, WASH_TUBES.z + dz] as const,
      power: 0.42,
    }))
  ),
  ...SIGN_LAMPS.map(({ at }) => ({ at, power: 0.6 })),
];

/** Faces the lorry as it waits to the south. Red until the brushes are up to speed. */
export const WASH_SIGNAL = { x: -2.05, z: -4.75, redY: 2.43, greenY: 2.17, radius: 0.085 } as const;

export interface WashNozzle {
  readonly at: V3;
  readonly aim: V3;
}

/** The jets of the arch at `z`: up both legs and along the head, aimed at the lorry. */
export function washNozzles(z: number): WashNozzle[] {
  const jets: WashNozzle[] = [];
  const lean = z < 0 ? 0.35 : -0.35;
  const push = (at: V3, aim: V3) => {
    const long = Math.hypot(...aim);
    jets.push({ at, aim: [aim[0] / long, aim[1] / long, aim[2] / long] });
  };
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i += 1) push([side * 1.95, 0.5 + i * 0.55, z], [-side, 0.08, lean]);
  for (let i = 0; i < 6; i += 1) push([-1.4 + i * 0.56, 3.95, z], [0, -1, lean]);
  return jets;
}

/**
 * One bristle brush, a metre long along y about its shaft and one metre in
 * radius, to be scaled: overlapping rows of soft flat bristles, swept back from
 * the way it turns, in the mill's green with a cream line winding up it. The
 * line is what shows that it turns.
 */
function buildBrush() {
  const rows = 40;
  const around = 34;
  /** Along the shaft a blade's width shrinks with the brush's scale; this undoes it. */
  const along = 1 / 2.9;
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const deep = new THREE.Color('#123f3d');
  const body = new THREE.Color('#2f8f88');
  const line = new THREE.Color('#f3ead0');
  const lineDeep = new THREE.Color('#a89a72');
  const c = new THREE.Color();
  for (let row = 0; row < rows; row += 1)
    for (let k = 0; k < around; k += 1) {
      const seed = row * around + k;
      const angle = ((k + (row % 2) * 0.5 + (hash01(seed) - 0.5) * 0.8) / around) * Math.PI * 2;
      const y = ((row + 0.5 + (hash01(seed + 7919) - 0.5) * 1.1) / rows - 0.5) * 0.985;
      const reach = 0.88 + hash01(seed + 15485) * 0.14;
      const winding = (((angle / (Math.PI * 2) + y * 1.6) % 1) + 1) % 1;
      const pale = winding < 0.17;
      const shade = 0.84 + hash01(seed + 104729) * 0.3;
      // Mostly flat to the side, some turned: a soft pile rather than a comb.
      const turn = (hash01(seed + 31337) - 0.5) * 2.2;
      const base = positions.length / 3;
      // Root, bend and tip: the tip trails, and droops.
      for (let j = 0; j < 3; j += 1) {
        const r = [0.24, 0.62, reach][j];
        const a = angle - [0, 0.09, 0.3][j];
        const half = [0.075, 0.078, 0.034][j];
        const drop = [0, 0.002, 0.009][j];
        for (const s of [-1, 1]) {
          const round = (s * half * Math.sin(turn)) / Math.max(0.35, r);
          const up = s * half * Math.cos(turn) * along;
          positions.push(Math.cos(a + round) * r, y - drop + up, Math.sin(a + round) * r);
          // Lit as one soft round body, not as thirty hard blades.
          const lift = [0.02, 0.1, 0.22][j];
          const n = Math.hypot(1, lift);
          normals.push(Math.cos(a) / n, lift / n, Math.sin(a) / n);
          uv.push(0, 0);
          c.copy(pale ? lineDeep : deep).lerp(pale ? line : body, [0, 0.45, 1][j]);
          c.multiplyScalar(shade);
          colours.push(c.r, c.g, c.b);
        }
      }
      for (const j of [0, 2]) {
        const p = base + j;
        index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      }
    }
  const bristles = new THREE.BufferGeometry();
  bristles.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bristles.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  bristles.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bristles.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  bristles.setIndex(index);
  const whole = new PlotGeometry();
  whole.parts.push(bristles);
  whole.add(new THREE.CylinderGeometry(0.3, 0.3, 0.985, 14), '#0f3533');
  for (const end of [-1, 1])
    whole.add(
      new THREE.CylinderGeometry(0.34, 0.34, 0.012, 18).translate(0, end * 0.497, 0),
      steel
    );
  return whole.finish({ keepIndices: true });
}

/** The trolley over a side brush, its motor, shaft and foot: x 0 is the shaft. */
function buildSideCarriage() {
  const b = new PlotGeometry();
  const top = SIDE_BRUSH.baseY + SIDE_BRUSH.length;
  b.rolled([0.42, 0.14, 0.56], [0, W.beamY - 0.13, 0], gold, 0.025);
  b.rolled([0.26, 0.26, 0.26], [0, W.beamY - 0.31, 0], green, 0.03);
  b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 16).translate(0, W.beamY + 0.05, 0), greenDeep);
  for (let i = 0; i < 5; i += 1)
    b.add(
      new THREE.CylinderGeometry(0.115, 0.115, 0.012, 16).translate(
        0,
        W.beamY - 0.03 + i * 0.04,
        0
      ),
      greenDeep
    );
  b.add(
    new THREE.CylinderGeometry(0.045, 0.045, W.beamY - 0.4 - top + 0.06, 12).translate(
      0,
      (W.beamY - 0.4 + top) / 2,
      0
    ),
    steel
  );
  b.add(
    new THREE.CylinderGeometry(0.04, 0.04, 0.2, 12).translate(0, SIDE_BRUSH.baseY - 0.09, 0),
    steel
  );
  for (const dz of [-0.2, 0.2])
    for (const dx of [-0.13, 0.13])
      b.add(
        new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12)
          .rotateX(Math.PI / 2)
          .translate(dx, W.beamY - 0.02, dz),
        DARK
      );
  return b.finish({ keepIndices: true });
}

/** What carries the top brush on its guides: y 0 is the shaft. */
function buildTopCarriage() {
  const b = new PlotGeometry();
  const end = TOP_BRUSH.length / 2;
  for (const side of [-1, 1]) {
    b.add(
      new THREE.CylinderGeometry(0.045, 0.045, 2.0 - end + 0.05, 12)
        .rotateZ(Math.PI / 2)
        .translate(side * (end + (2.0 - end) / 2), 0, 0),
      steel
    );
    b.rolled([0.26, 0.4, 0.32], [side * 2.1, 0, 0], gold, 0.03);
    b.rolled([0.1, 0.24, 0.24], [side * 1.93, 0, 0], green, 0.02);
  }
  b.add(
    new THREE.CylinderGeometry(0.11, 0.11, 0.24, 16).rotateZ(Math.PI / 2).translate(2.33, 0, 0),
    greenDeep
  );
  return b.finish({ keepIndices: true });
}

/**
 * The drained pad: poured concrete falling to a channel down the lane, darker
 * where it stays damp, with the channel's grating let into it.
 */
function buildPad() {
  const { minX, maxX, minZ, maxZ, top } = W.pad;
  const across = [minX, -2.2, -1.5, -1.1, -0.7, -0.32, -0.2, 0.2, 0.32, 0.7, 1.1, 1.5, 2.2, maxX];
  const rows = 34;
  const positions: number[] = [];
  const uv: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  // Tints over the dock apron's own concrete, laid at the apron's own scale.
  const dry = new THREE.Color('#f4efe4');
  const damp = new THREE.Color('#8d8c86');
  const c = new THREE.Color();
  const at = (i: number, j: number) => j * across.length + i;
  for (let j = 0; j <= rows; j += 1)
    for (let i = 0; i < across.length; i += 1) {
      const z = minZ + ((maxZ - minZ) * j) / rows;
      const x = across[i];
      const fall = 0.012 * Math.max(0, 1 - Math.abs(x) / 1.6);
      const inner = i > 0 && i < across.length - 1 && j > 0 && j < rows;
      const jitter = inner ? (hash01(j * 31 + i) - 0.5) * 0.09 : 0;
      positions.push(x, top - fall, z + jitter);
      uv.push(x / 20, z / 16);
      const lane = Math.max(0, 1 - Math.abs(Math.abs(x) - 0.55) / 1.5);
      const along =
        Math.min(1, Math.max(0, (z + 5.2) / 1.6)) * Math.min(1, Math.max(0, (6.9 - z) / 2.6));
      c.copy(dry).lerp(damp, Math.min(1, lane * along * (0.72 + hash01(j * 97 + i * 13) * 0.5)));
      colours.push(c.r, c.g, c.b);
    }
  for (let j = 0; j < rows; j += 1)
    for (let i = 0; i + 1 < across.length; i += 1) {
      const a = at(i, j);
      const d = at(i, j + 1);
      index.push(a, d, a + 1, a + 1, d, d + 1);
    }
  const slab = new THREE.BufferGeometry();
  slab.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  slab.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  slab.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  slab.setIndex(index);
  slab.computeVertexNormals();
  const b = new PlotGeometry();
  b.parts.push(slab);
  // Its edge: a flush kerb of paler concrete, and expansion joints across it.
  const edge = '#ffffff';
  const long = maxZ - minZ;
  const middle = (minZ + maxZ) / 2;
  for (const side of [-1, 1])
    b.box([0.14, 0.05, long + 0.14], [side * maxX, top - 0.02, middle], edge);
  for (const z of [minZ, maxZ]) b.box([maxX - minX, 0.05, 0.14], [0, top - 0.02, z], edge);
  for (const z of [-2.6, 1.6, 5.2])
    b.box([maxX - minX - 0.14, 0.004, 0.018], [0, top - 0.0005, z], '#4d4b46');
  // The channel: a dark trench with an iron grating over it, end to end.
  const from = -5.0;
  const to = 5.9;
  b.box([0.4, 0.012, to - from], [0, top - 0.011, (from + to) / 2], '#101414');
  for (const side of [-1, 1])
    b.box([0.04, 0.02, to - from], [side * 0.2, top - 0.003, (from + to) / 2], '#7f8a8a');
  const bars = Math.round((to - from) / 0.085);
  for (let i = 0; i <= bars; i += 1)
    b.box([0.36, 0.014, 0.03], [0, top - 0.002, from + ((to - from) * i) / bars], '#8d9896');
  return b.finish({ keepIndices: true });
}

/** Standing water, as a film whose edge thins out: rgba, the alpha soft and broken. */
function buildFilm() {
  const columns = 26;
  const rows = 64;
  const minZ = -5.2;
  const maxZ = 6.9;
  const half = 2.3;
  const g = new THREE.PlaneGeometry(2 * half, maxZ - minZ, columns, rows).rotateX(-Math.PI / 2);
  g.translate(0, W.pad.top + 0.006, (minZ + maxZ) / 2);
  const p = g.getAttribute('position');
  const rgba = new Float32Array(p.count * 4);
  const field = (x: number, z: number) => {
    // Smooth value noise on a 0.7 m lattice.
    const gx = x / 0.7 + 40;
    const gz = z / 0.7 + 40;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const h = (a: number, b: number) => hash01(a * 157 + b * 311);
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    return (
      (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) +
      (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz
    );
  };
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const edge =
      Math.min(1, (half - Math.abs(x)) / 0.9) *
      Math.min(1, (z - minZ) / 1.4) *
      Math.min(1, (maxZ - z) / 1.6);
    // Pools with an edge to them, on concrete that is dark and wet all over.
    const lie = Math.max(0, Math.min(1, (field(x, z) * (0.6 + 0.4 * edge) - 0.4) * 6));
    rgba.set([1, 1, 1, Math.max(0, Math.min(1, edge * 1.6)) * (0.5 + 0.5 * lie)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  return g;
}

/**
 * The spray off one arch's nozzles: each jet a sheaf of soft streaks, close
 * together in its middle and straying at its edge, so that it ends nowhere.
 */
function buildSpray(z: number) {
  const STREAKS = 13;
  const positions: number[] = [];
  const rgba: number[] = [];
  const index: number[] = [];
  const turn = new THREE.Quaternion();
  const way = new THREE.Vector3();
  const across = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.Vector3(0, 0, 1);
  const point = new THREE.Vector3();
  washNozzles(z).forEach((nozzle, k) => {
    turn.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...nozzle.aim));
    for (let i = 0; i < STREAKS; i += 1) {
      const chance = (n: number) => hash01(k * 97 + i * 7 + n);
      const stray = ((i + 0.5) / STREAKS) ** 0.8;
      const angle = i * 2.4 + k;
      way
        .set(Math.cos(angle) * stray * 0.36, Math.sin(angle) * stray * 0.36, 1)
        .normalize()
        .applyQuaternion(turn);
      const reach = (0.78 + 0.34 * chance(1)) * (1 - 0.25 * stray);
      const strength = (1 - 0.72 * stray) * (0.7 + 0.5 * chance(2));
      // Two bands across each other, so that it has a width from every side.
      for (const plane of [0, 1]) {
        across.crossVectors(way, Math.abs(way.y) > 0.9 ? along : up).normalize();
        if (plane) across.cross(way);
        const base = positions.length / 3;
        for (const [far, half, alpha] of [
          [0.05, 0.006, 0.8],
          [0.4, 0.034, 0.42],
          [0.75, 0.066, 0.17],
          [1, 0.09, 0],
        ])
          for (const side of [-1, 0, 1]) {
            point
              .set(...nozzle.at)
              .addScaledVector(way, far * reach)
              .addScaledVector(across, side * half);
            positions.push(point.x, point.y - 0.12 * far * far, point.z);
            rgba.push(1, 1, 1, side ? 0 : Math.min(1, alpha * strength));
          }
        for (let ring = 0; ring < 3; ring += 1)
          for (const half of [0, 1]) {
            const a = base + ring * 3 + half;
            index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
          }
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  // Drops have no side of their own: all are lit as the open air is.
  const normal = new Float32Array(positions.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** All of it in one plain shape for a camera across the yard: no small parts. */
function buildFar() {
  const b = new PlotGeometry();
  const x = W.columnX;
  for (const side of [-1, 1]) {
    for (const z of W.columnsZ) {
      b.box([0.5, 0.42, 0.5], [side * x, 0.2, z], CONCRETE);
      b.box([0.2, W.beamY - 0.4, 0.2], [side * x, (W.beamY + 0.4) / 2, z], green);
    }
    b.box([0.2, 0.28, 8.2], [side * x, W.beamY + 0.14, 0], green);
    b.box([0.07, 0.92, 7.7], [side * x, 0.86, 0], cream);
    b.box([0.1, 0.07, 7.7], [side * x, 1.32, 0], green);
    b.box([0.1, 0.12, 9], [side * (W.laneHalfWidth + 0.06), 0.15, 0], gold);
    b.box([0.13, W.beamY, 0.16], [side * 2.12, W.beamY / 2, W.topBrushZ], greenDeep);
    b.box([0.42, 0.3, 0.5], [side * SIDE_BRUSH.idleX, W.beamY - 0.2, W.sideBrushZ], gold);
    const r = SIDE_BRUSH.radius * BRISTLE_REST;
    b.add(
      new THREE.CylinderGeometry(r, r, SIDE_BRUSH.length, 10).translate(
        side * SIDE_BRUSH.idleX,
        SIDE_BRUSH.baseY + SIDE_BRUSH.length / 2,
        W.sideBrushZ
      ),
      '#2a807a'
    );
  }
  for (const z of W.columnsZ) b.box([2 * x, 0.24, 0.16], [0, W.beamY + 0.13, z], green);
  const r = TOP_BRUSH.radius * BRISTLE_REST;
  b.add(
    new THREE.CylinderGeometry(r, r, TOP_BRUSH.length, 10)
      .rotateZ(Math.PI / 2)
      .translate(0, TOP_BRUSH.idleY, W.topBrushZ),
    '#2a807a'
  );
  for (const z of [W.preRinseZ, W.rinseZ]) {
    b.box([4, 0.08, 0.08], [0, 3.98, z], steel);
    for (const side of [-1, 1]) b.box([0.08, 3.9, 0.08], [side * 1.98, 2, z], steel);
  }
  b.box([0.5, 1.6, 1], [-2.44, 0.9, 2.55], green);
  signBoard(b, 1, false);
  signBoard(b, -1, false);
  return b.finish({ keepIndices: true });
}

const made: Record<string, THREE.BufferGeometry> = {};
const once = (key: string, build: () => THREE.BufferGeometry) => (made[key] ??= build());
let frame: ReturnType<typeof buildFrame> | null = null;

/** Shared shapes, built on first use; never dispose. */
export const truckWashShapes = {
  frame: () => (frame ??= buildFrame()),
  brush: () => once('brush', buildBrush),
  sideCarriage: () => once('side', buildSideCarriage),
  topCarriage: () => once('top', buildTopCarriage),
  pad: () => once('pad', buildPad),
  film: () => once('film', buildFilm),
  far: () => once('far', buildFar),
  sprayIn: () => once('sprayIn', () => buildSpray(W.preRinseZ)),
  sprayOut: () => once('sprayOut', () => buildSpray(W.rinseZ)),
  /** The frame and the pad as their two tubes light them after dark. */
  lit: () =>
    once('lit', () => {
      const { paint, matt } = (frame ??= buildFrame());
      return lampLitCopy([paint, matt, once('pad', buildPad)], BURNERS);
    }),
  /** Light from above on anything of the lorry's, wherever it stands under the tubes. */
  litOn: (parts: readonly THREE.BufferGeometry[]) =>
    once('litOn', () =>
      lampLitCopy(
        parts,
        [-1, 1].flatMap((side) =>
          [-3, -1, 1, 3].map((z) => ({ at: [side * 1.8, 4.3, z] as const, power: 0.42 }))
        )
      )
    ),
};
