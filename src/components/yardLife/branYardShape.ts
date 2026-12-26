/**
 * What stands where the farm fetches its bran (art entry B24): the hopper and its
 * chute on the hall's east side, the trailer, the yard's field gate, and the
 * trough at the cattle's rail. Geometry only: build once, keep.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BRAN_HOPPER,
  BRAN_TRAILER,
  BRAN_TROUGH,
  branRoads,
  FIELD_GATE,
} from '../../constants/branLayout';
import { MILL_LIVERY } from '../../constants/millLivery';
import { createRoadPose, sampleRoad, type RoadPath } from '../../simulation/vehicles/roadPath';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { STOCK_METRES, STOCK_STRIP } from '../flow/grainPicture';
import { painted } from './feedLetters';
import { Paint } from './yardPaint';

type P3 = readonly [number, number, number];
const { green, greenDeep, cream, gold } = MILL_LIVERY;
const ZINC = '#a3adab';
const ZINC_DARK = '#7f8a89';
const DARK = '#22282a';
const TIMBER = '#8a7150';
const TIMBER_DARK = '#6a5539';
/** The farm's own red, faded: its barn's. */
const RED = '#8f3a2c';
const RED_DARK = '#6f2c22';
export const BRAN_TONE = '#b59468';

const luck = (n: number) => {
  const v = Math.sin(n * 91.7 + 47.3) * 24634.6345;
  return v - Math.floor(v);
};
const rod = (a: P3, b: P3, r: number, n = 6) => {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  return new THREE.CylinderGeometry(r, r, way.length(), n, 1, true)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
    )
    .translate(...from.addScaledVector(way, 0.5).toArray());
};
/** Four flat sides from one rectangle down to another. */
function funnel(
  [tx, ty, tz]: P3,
  topX: number,
  topZ: number,
  [lx, ly, lz]: P3,
  lowX: number,
  lowZ: number
) {
  const ring = (x: number, y: number, z: number, hx: number, hz: number): P3[] => [
    [x - hx, y, z - hz],
    [x - hx, y, z + hz],
    [x + hx, y, z + hz],
    [x + hx, y, z - hz],
  ];
  const top = ring(tx, ty, tz, topX, topZ);
  const low = ring(lx, ly, lz, lowX, lowZ);
  const position: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    position.push(...top[i], ...low[i], ...low[j], ...top[i], ...low[j], ...top[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
const done = (g: PlotGeometry, name: string) => {
  const whole = g.finish({ keepIndices: true });
  whole.deleteAttribute('uv');
  whole.name = name;
  return whole;
};

/** Heights over the yard: the bin's rim and foot, its gate, the end of the chute. */
const H = { roof: 7.42, high: 7.05, low: 5.55, gate: 4.62, lip: 3.02 } as const;
/** The canvas under the chute: from its collar to its hem, over the trailer's rim. */
export const SOCK = { top: 2.98, bottom: 2.62, radius: 0.24 } as const;
export const BRAN_LAMP = { y: H.low - 0.32, x: BRAN_HOPPER.postX, long: 1.2 } as const;

/** The hopper on its legs, about its own middle on the ground: +x to the lane. */
export function branHopper(near: boolean): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sides = [-1, 1] as const;
  const { postX: PX, postZ: PZ, spoutX } = BRAN_HOPPER;
  const reach = spoutX - BRAN_HOPPER.x;
  for (const sx of sides)
    for (const sz of sides) {
      const [x, z] = [sx * PX, sz * PZ];
      if (near) {
        g.box([0.17, H.low, 0.022], [x, H.low / 2, z - 0.08], green);
        g.box([0.17, H.low, 0.022], [x, H.low / 2, z + 0.08], green);
        g.box([0.022, H.low, 0.14], [x, H.low / 2, z], green);
        g.box([0.36, 0.03, 0.36], [x, 0.015, z], DARK);
        g.beam([x, H.low - 0.75, z], [x - sx * 0.55, H.low - 0.08, z], 0.06, green);
      } else g.box([0.17, H.low, 0.17], [x, H.low / 2, z], green);
      // Striped shoes on the lane's side, where a wheel would touch.
      if (sx > 0)
        for (let i = 0; i < (near ? 5 : 0); i += 1)
          g.box([0.21, 0.16, 0.21], [x, 0.11 + i * 0.16, z], i % 2 ? DARK : '#d8a62c');
    }
  for (const s of sides) {
    g.box([PX * 2 + 0.2, 0.2, 0.13], [0, H.low, s * PZ], green);
    g.box([0.13, 0.2, PZ * 2 + 0.2], [s * PX, H.low, 0], green);
    g.box([0.08, 0.1, PZ * 2], [s * PX, 2.6, 0], greenDeep);
    if (near) {
      g.add(rod([s * PX, 2.6, -PZ], [s * PX, H.low - 0.1, PZ], 0.018), ZINC_DARK);
      g.add(rod([s * PX, 2.6, PZ], [s * PX, H.low - 0.1, -PZ], 0.018), ZINC_DARK);
      g.add(rod([-PX, 2.6, s * PZ], [PX, H.low - 0.1, s * PZ], 0.018), ZINC_DARK);
    }
  }
  // ---- The bin: cream sheet, pressed ribs, a low roof with a vent ----
  const [bx, bz] = [PX + 0.06, PZ + 0.06];
  g.box([bx * 2, H.high - H.low, bz * 2], [0, (H.high + H.low) / 2 + 0.08, 0], cream);
  if (near) {
    for (const s of sides) {
      for (const y of [H.low + 0.16, H.high]) {
        g.box([bx * 2 + 0.08, 0.09, 0.05], [0, y, s * bz], green);
        g.box([0.05, 0.09, bz * 2 + 0.08], [s * bx, y, 0], green);
      }
      g.box([bx * 2 + 0.05, 0.025, 0.05], [0, H.low + 0.23, s * bz], gold);
      g.box([0.05, 0.025, bz * 2 + 0.05], [s * bx, H.low + 0.23, 0], gold);
      for (const e of sides)
        g.box([0.07, H.high - H.low, 0.07], [s * bx, (H.high + H.low) / 2 + 0.08, e * bz], green);
    }
    // The word where the lane and the front yard read it.
    for (const [turn, x, z] of [
      [Math.PI / 2, bx + 0.012, 0],
      [0, 0, bz + 0.012],
    ] as const)
      for (const letter of painted('BRAN', 0.38, 34))
        g.add(letter.rotateY(turn).translate(x, 6.36, z), greenDeep);
  }
  g.add(funnel([0, H.roof, 0], 0.22, 0.22, [0, H.high + 0.06, 0], bx + 0.1, bz + 0.1), greenDeep);
  g.add(
    new THREE.CylinderGeometry(0.24, 0.24, 0.3, near ? 16 : 6).translate(0, H.roof + 0.1, 0),
    ZINC
  );
  g.add(funnel([0, H.low, 0], bx - 0.06, bz - 0.06, [0.1, H.gate, 0], 0.22, 0.22), ZINC);
  // ---- The slide gate, the chute out over the lane, its collar ----
  g.box([0.56, 0.09, 0.56], [0.1, H.gate, 0], greenDeep);
  if (near) {
    g.box([0.05, 0.05, 0.7], [0.1, H.gate, 0.5], ZINC_DARK);
    g.add(
      new THREE.TorusGeometry(0.15, 0.016, 6, 18)
        .rotateX(Math.PI / 2)
        .translate(0.1, H.gate - 0.02, 0.92),
      '#a3201b'
    );
  }
  const run = new THREE.Vector3(reach, H.lip + 0.12, 0).sub(
    new THREE.Vector3(0.1, H.gate - 0.1, 0)
  );
  const trough = new PlotGeometry();
  trough.box([run.length(), 0.03, 0.44], [run.length() / 2, -0.2, 0], ZINC);
  for (const s of sides)
    trough.box([run.length(), 0.36, 0.025], [run.length() / 2, -0.02, s * 0.22], ZINC);
  if (near) {
    trough.box([run.length(), 0.025, 0.46], [run.length() / 2, 0.17, 0], ZINC_DARK);
    for (let i = 0; i <= 4; i += 1)
      trough.box([0.05, 0.44, 0.52], [0.05 + ((run.length() - 0.1) * i) / 4, -0.01, 0], green);
  }
  g.parts.push(
    trough
      .finish()
      .rotateZ(Math.atan2(run.y, run.x))
      .translate(0.1, H.gate - 0.1, 0)
  );
  g.add(
    new THREE.CylinderGeometry(0.27, 0.27, 0.34, near ? 18 : 7).translate(reach, SOCK.top + 0.1, 0),
    green
  );
  // Two stays from the beam hold the chute's end up.
  for (const s of sides)
    g.add(rod([PX, H.low, s * PZ * 0.9], [reach - 0.1, H.lip + 0.36, s * 0.24], 0.018), ZINC_DARK);
  // ---- The pipe the mill blows it out through: over the silos' pipes and down into the roof ----
  const line = new THREE.CurvePath<THREE.Vector3>();
  const wall = 40.1 - BRAN_HOPPER.x;
  const pipeZ = 25.72 - BRAN_HOPPER.z;
  const at = [
    [wall, 7.42, pipeZ],
    [-1.2, 7.42, pipeZ],
    [0, 7.98, pipeZ + 1.0],
    [0, 7.98, -0.5],
    [0, H.roof + 0.2, 0],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  let from = at[0];
  for (let i = 1; i < at.length - 1; i += 1) {
    const back = at[i - 1].clone().sub(at[i]).setLength(0.42).add(at[i]);
    const on = at[i + 1].clone().sub(at[i]).setLength(0.42).add(at[i]);
    line.add(new THREE.LineCurve3(from, back));
    line.add(new THREE.QuadraticBezierCurve3(back, at[i], on));
    from = on;
  }
  line.add(new THREE.LineCurve3(from, at[at.length - 1]));
  g.add(
    new THREE.TubeGeometry(
      line as unknown as THREE.Curve<THREE.Vector3>,
      near ? 44 : 14,
      0.1,
      near ? 10 : 5
    ),
    ZINC
  );
  if (near) {
    g.box([0.04, 0.46, 0.46], [wall + 0.32, 7.42, pipeZ], greenDeep);
    for (const z of [-3.2, -1.7])
      g.add(
        new THREE.CylinderGeometry(0.14, 0.14, 0.05, 12).rotateX(Math.PI / 2).translate(0, 7.98, z),
        ZINC_DARK
      );
    // Bran that missed: a low drift by the lane, and more under the chute.
    for (const [x, z, r, h] of [
      [reach - 1.3, 0.35, 0.5, 0.1],
      [reach - 1.15, -0.6, 0.3, 0.06],
    ] as const)
      g.add(new THREE.ConeGeometry(r, h, 14).translate(x, h / 2 + 0.01, z), BRAN_TONE);
  }
  return done(g, near ? 'bran-hopper' : 'bran-hopper-far');
}

/** The canvas sock on the chute. */
export function branSock(): THREE.BufferGeometry {
  const { top, bottom, radius: r } = SOCK;
  const g = new THREE.LatheGeometry(
    [
      [r + 0.02, top],
      [r - 0.02, top - 0.12],
      [r + 0.03, top - 0.17],
      [r - 0.01, top - 0.25],
      [r + 0.04, bottom + 0.05],
      [r + 0.05, bottom],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    18
  );
  g.translate(BRAN_HOPPER.spoutX - BRAN_HOPPER.x, 0, 0);
  return g;
}

/**
 * The sock one can look up into (endYard): seven soft folds, a steel ring at the lip with the
 * two cables that lift it, and inside them the canvas going up into the dark of the chute.
 */
export function openBranSock(): THREE.BufferGeometry {
  const { top, bottom, radius: r } = SOCK;
  const folds = 7;
  const steps = folds * 4;
  type Ring = readonly [radius: number, y: number, colour: THREE.Color];
  const cloth = new THREE.Color('#b9ab8a');
  const bran = new THREE.Color(BRAN_TONE);
  const rings: Ring[] = [];
  const outer = (i: number) => {
    const t = i / steps;
    const fold = 0.5 - 0.5 * Math.cos(t * folds * Math.PI * 2);
    return [
      r + 0.012 + 0.026 * t + 0.026 * fold ** 0.8,
      top - (top - bottom) * t,
      // Dust lies in the creases and thickly at the lip.
      cloth
        .clone()
        .lerp(bran, 0.2 + 0.5 * t * t)
        .multiplyScalar(0.62 + 0.42 * fold),
    ] as const;
  };
  for (let i = 0; i <= steps; i += 1) rings.push(outer(i));
  // Under the lip and up the inside: paler where day gets in, black at the chute.
  for (let i = steps; i >= 0; i -= 4) {
    const [radius, y] = outer(i);
    const t = i / steps;
    rings.push([radius - 0.012, y, bran.clone().multiplyScalar(0.05 + 0.4 * t ** 2.2)]);
  }
  rings.push([0.001, top, new THREE.Color('#0b0907')]);
  const g = new PlotGeometry();
  const sock = new THREE.LatheGeometry(
    rings.map(([x, y]) => new THREE.Vector2(x, y)),
    18
  );
  g.add(sock, '#ffffff');
  const paint = sock.getAttribute('color');
  for (let i = 0; i < paint.count; i += 1) {
    const { r: red, g: green_, b: blue } = rings[i % rings.length][2];
    paint.setXYZ(i, red, green_, blue);
  }
  const lip = r + 0.044;
  g.add(
    new THREE.TorusGeometry(lip, 0.015, 5, 18).rotateX(Math.PI / 2).translate(0, bottom, 0),
    ZINC
  );
  for (const s of [-1, 1]) {
    g.box([0.05, 0.07, 0.012], [0, bottom + 0.02, s * (lip + 0.014)], ZINC_DARK);
    g.box([0.06, 0.05, 0.05], [0, top + 0.16, s * 0.3], ZINC_DARK);
    g.beam([0, bottom + 0.05, s * (lip + 0.02)], [0, top + 0.16, s * 0.315], 0.011, '#2d3130');
  }
  return done(g, 'bran-sock-open').translate(BRAN_HOPPER.spoutX - BRAN_HOPPER.x, 0, 0);
}

// ---------------------------------------------------------------------------
// The trailer, about its axle on the ground, the pin toward +z
// ---------------------------------------------------------------------------

const { front: F, back: B, half: W, draw } = BRAN_TRAILER;
/** The bed's height, the rim's, and the hinge along its left side that it tips about. */
export const TRAILER = {
  bed: 0.94,
  rim: 1.72,
  hinge: { x: W - 0.12, y: 0.86 },
  over: 0.84,
  wheel: { radius: 0.42, x: 0.86 },
} as const;
/** How deep the bran lies at a place in the body, 0 to 1 loaded. */
export const LOAD = { half: W - 0.05, front: F - 0.05, back: B - 0.05, floor: TRAILER.bed + 0.03 };

/** The ram: its foot on the chassis, and its head on the body, from the hinge while that lies flat. */
const RAM = { z: 0.36, foot: [-0.12, 0.6], head: [-1.38, 0.05], first: 0.44 } as const;
const RAM_TUBES = [
  [0.064, '#33393b'],
  [0.05, '#8d9698'],
  [0.036, '#cfd6d8'],
] as const;
/** Three tubes, each drawing out of the one before it, about the pin at its foot. */
export function trailerRam(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  /** Which of the ram's four stations each corner stands at, and how far past it. */
  const stand: number[] = [];
  const put = (r: number, from: [number, number], to: [number, number], tone: string) => {
    const part = new THREE.CylinderGeometry(r, r, 1, 10, 1, true);
    const p = part.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) stand.push(...(p.getY(i) > 0 ? to : from));
    g.add(part, tone);
  };
  RAM_TUBES.forEach(([r, tone], i) => {
    put(r, [i, i ? -0.1 : 0], [i + 1, 0], tone);
    // The gland each tube comes out of.
    if (i < 2) put(r + 0.012, [i + 1, -0.05], [i + 1, 0.012], '#565f62');
  });
  const pins = [0, 3].map((station) => {
    const pin = new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10).rotateX(Math.PI / 2);
    const p = pin.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) stand.push(station, p.getY(i));
    return pin;
  });
  pins.forEach((pin) => g.add(pin, DARK));
  const whole = done(g, 'bran-trailer-ram');
  whole.setAttribute('stand', new THREE.Float32BufferAttribute(stand, 2));
  const p = whole.getAttribute('position') as THREE.BufferAttribute;
  p.setUsage(THREE.DynamicDrawUsage);
  whole.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1);
  return whole;
}
/** Reaches the ram from its foot to the body `over` radians up: its turn about z, to stand it by. */
export function shapeRam(g: THREE.BufferGeometry, over: number): number {
  const [sin, cos] = [Math.sin(over), Math.cos(over)];
  const [hx, hy] = RAM.head;
  const dx = TRAILER.hinge.x + hx * cos + hy * sin - RAM.foot[0];
  const dy = TRAILER.hinge.y - hx * sin + hy * cos - RAM.foot[1];
  const long = Math.hypot(dx, dy);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const stand = g.getAttribute('stand');
  for (let i = 0; i < p.count; i += 1) {
    const at = stand.getX(i);
    const first = Math.min(RAM.first, long);
    const y = at === 0 ? 0 : at === 1 ? first : at === 2 ? (first + long) / 2 : long;
    p.setY(i, y + stand.getY(i));
  }
  p.needsUpdate = true;
  return -Math.atan2(dx, dy);
}
export const RAM_FOOT = [RAM.foot[0], RAM.foot[1], RAM.z] as const;

/** What stays on its wheels while the body goes over. */
export function trailerChassis(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sides = [-1, 1] as const;
  for (const s of sides) {
    g.beam([s * 0.38, 0.72, -B + 0.1], [s * 0.38, 0.72, 1.5], 0.11, RED_DARK);
    g.beam([s * 0.38, 0.72, 1.45], [0, 0.44, draw - 0.12], 0.09, RED_DARK);
  }
  for (const z of [-B + 0.15, -0.5, 0.5, 1.45]) g.box([0.86, 0.09, 0.09], [0, 0.72, z], RED_DARK);
  g.add(
    new THREE.CylinderGeometry(0.055, 0.055, 1.62, 10).rotateZ(Math.PI / 2).translate(0, 0.42, 0),
    DARK
  );
  for (const s of sides) g.box([0.12, 0.26, 0.16], [s * 0.4, 0.56, 0], DARK);
  // The eye, a jack beside it, and the two cheeks that the ram's foot turns between.
  g.add(
    new THREE.TorusGeometry(0.075, 0.024, 6, 14).rotateX(Math.PI / 2).translate(0, 0.44, draw),
    DARK
  );
  g.add(rod([0.16, 0.24, draw - 0.75], [0.16, 0.82, draw - 0.75], 0.03, 8), ZINC_DARK);
  g.box([0.16, 0.02, 0.16], [0.16, 0.24, draw - 0.75], DARK);
  for (const s of sides)
    g.box([0.24, 0.16, 0.03], [RAM.foot[0], RAM.foot[1] + 0.03, RAM.z + s * 0.085], RED_DARK);
  g.box([0.24, 0.05, 0.2], [RAM.foot[0], RAM.foot[1] + 0.09, 0.44], RED_DARK);
  // Mudguards.
  for (const s of sides) {
    g.box([0.24, 0.02, 0.74], [s * TRAILER.wheel.x, 0.89, 0], RED_DARK);
    for (const e of sides)
      g.beam(
        [s * TRAILER.wheel.x, 0.88, e * 0.36],
        [s * TRAILER.wheel.x, 0.74, e * 0.52],
        0.02,
        RED_DARK
      );
  }
  g.box([0.44, 0.1, 0.014], [-0.42, 0.7, -B - 0.012], '#dcb53c');
  g.box([1.76, 0.06, 0.04], [0, 0.72, -B + 0.02], RED_DARK);
  for (const s of sides) g.box([0.1, 0.07, 0.03], [s * 0.8, 0.7, -B - 0.01], '#8f241c');
  return done(g, 'bran-trailer-chassis');
}
const boardTone = (i: number) => (i === BOARDS - 1 ? cream : i % 2 ? RED : '#97402f');
const BOARDS = 4;
const TALL = (TRAILER.rim - TRAILER.bed) / BOARDS;
const LONG = F + B;
const MID = (F - B) / 2;
/** One long side, standing at x `side`: boards, irons, capping and the farm's name. */
function longSide(g: PlotGeometry, side: 1 | -1) {
  const { bed, rim } = TRAILER;
  for (let i = 0; i < BOARDS; i += 1)
    g.box(
      [0.036, TALL - 0.012, LONG - 0.02],
      [side * W, bed + TALL * (i + 0.5), MID],
      boardTone(i)
    );
  for (let i = 0; i <= 4; i += 1)
    g.box(
      [0.06, rim - bed + 0.08, 0.05],
      [side * (W + 0.02), (rim + bed) / 2, -B + 0.03 + ((LONG - 0.06) * i) / 4],
      RED_DARK
    );
  g.box([0.075, 0.03, LONG], [side * W, rim + 0.012, MID], RED_DARK);
  for (const letter of painted('MILLBROOK FARM', 0.2, 34))
    g.add(
      letter.rotateY((side * Math.PI) / 2).translate(side * (W + 0.052), bed + TALL * 1.95, MID),
      cream
    );
}
/** The body that tips, about its hinge: boards in the farm's red, its name along both sides. */
export function trailerBody(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { bed, rim, hinge } = TRAILER;
  g.box([W * 2, 0.05, LONG], [0, bed, MID], TIMBER_DARK);
  longSide(g, -1);
  // The bracket the ram pushes at.
  g.box([0.2, 0.09, 0.16], [hinge.x + RAM.head[0], bed - 0.06, RAM.z], RED_DARK);
  for (const end of [F, -B]) {
    const out = end > 0 ? 0.02 : -0.02;
    for (let i = 0; i < BOARDS; i += 1)
      g.box([W * 2, TALL - 0.012, 0.036], [0, bed + TALL * (i + 0.5), end], boardTone(i));
    for (const x of [-W + 0.03, -0.45, 0.45, W - 0.03])
      g.box([0.05, rim - bed + 0.06, 0.06], [x, (rim + bed) / 2, end + out], RED_DARK);
    g.box([W * 2, 0.03, 0.075], [0, rim + 0.012, end], RED_DARK);
  }
  return done(g, 'bran-trailer-body').translate(-hinge.x, -hinge.y, 0);
}
/** The side it tips over, about the hinges along its top: it hangs plumb as the body goes. */
export function trailerSide(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  longSide(g, 1);
  return done(g, 'bran-trailer-side').translate(-W, -TRAILER.rim, 0);
}
export const SIDE_HINGE = {
  x: W - TRAILER.hinge.x,
  y: TRAILER.rim - TRAILER.hinge.y,
} as const;
/**
 * Gives a level sheet the moving stock's picture of bran, lying still: `columns`
 * vertices apart by half the picture's width, there and back again, so no seam.
 */
function branny(g: THREE.BufferGeometry, columns: number) {
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const colour = new Float32Array(p.count * 3);
  const strip = new Float32Array(p.count * 2);
  const tint = new THREE.Color();
  for (let i = 0; i < p.count; i += 1) {
    const u = [0.16, 0.5, 0.84, 0.5][(i % (columns + 1)) % 4] + 0.28 * (luck(i + 61) - 0.5);
    // Tumbled, so that the picture's own fall is not seen going to and fro.
    uv.setXY(i, u, p.getZ(i) / STOCK_METRES.down + 0.5 * luck(i + 113));
    strip[i * 2] = STOCK_STRIP.meal;
    tint
      .set('#b79e80')
      .multiplyScalar(0.86 + 0.24 * luck(i + 7))
      .toArray(colour, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setAttribute('stockRun', new THREE.BufferAttribute(strip, 2));
}
/** Its load: a sheet the size of the body, that `shapeLoad` heaps up. */
export function branLoad(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(LOAD.half * 2, LOAD.front + LOAD.back, 10, 20)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, (LOAD.front - LOAD.back) / 2);
  branny(g, 10);
  g.name = 'bran-load';
  return g;
}
const DEEP = TRAILER.rim - 0.06 - LOAD.floor;
/** How high the bran stands under the sock: over the boards from three fifths full on. */
export const loadPeak = (full: number) =>
  Math.min(DEEP + 0.5, DEEP * (1.3 * full + 0.55 * Math.sqrt(Math.max(0, full))));
/**
 * Lays the load `full` of the way up its body, 0 to 1: a cone under the sock that
 * runs out to the boards as it rises. `slid` of it has gone over the left side: it
 * draws down from the high side with a ragged edge and lies against the low one.
 */
export function shapeLoad(g: THREE.BufferGeometry, full: number, slid: number) {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const peak = loadPeak(full);
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const z = p.getZ(i) - 0.12;
    const far = Math.hypot(x / 0.95, z / 1.35);
    // At its angle of rest: high in the middle, and level with the boards at the last.
    const heap = Math.max(0.012, Math.min(peak - far * 0.62, DEEP + 0.5 * (1 - far * far)));
    const ragged = 0.12 * Math.sin(z * 4.1 + 1) + 0.09 * Math.sin(z * 9.7) + 0.1 * luck(i + 5);
    const edge = -1.15 + 2.2 * slid + ragged * Math.min(1, slid * 4) * (1 - slid);
    const lies = (x / LOAD.half - edge) * LOAD.half * (0.85 + 5 * (1 - slid) ** 6);
    const rough = (0.018 + 0.05 * slid * (1 - slid)) * luck(i + 31) * Math.min(1, full * 4);
    p.setY(
      i,
      LOAD.floor + Math.max(0.008, Math.min(heap * (1 - 0.45 * slid), lies) + rough * (1 - slid))
    );
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}
/** Tractor's plain partner from afar. */
export function trailerFar(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const mid = (F - B) / 2;
  g.box([W * 2, TRAILER.rim - TRAILER.bed, F + B], [0, (TRAILER.rim + TRAILER.bed) / 2, mid], RED);
  g.box([W * 2 + 0.03, 0.18, F + B + 0.03], [0, TRAILER.rim - 0.1, mid], cream);
  g.box([W * 2 - 0.14, 0.04, F + B - 0.14], [0, TRAILER.rim + 0.01, mid], BRAN_TONE);
  g.box([0.84, 0.12, F + B], [0, 0.74, mid], RED_DARK);
  g.beam([0, 0.72, F], [0, 0.44, draw], 0.12, RED_DARK);
  for (const s of [-1, 1])
    g.add(
      new THREE.CylinderGeometry(TRAILER.wheel.radius, TRAILER.wheel.radius, 0.2, 14)
        .rotateZ(Math.PI / 2)
        .translate(s * TRAILER.wheel.x, TRAILER.wheel.radius, 0),
      '#222321'
    );
  return done(g, 'bran-trailer-far');
}

// ---------------------------------------------------------------------------
// The field gate and the trough, in world metres
// ---------------------------------------------------------------------------

export function fieldGate(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { from, to, z, leaf } = FIELD_GATE;
  for (const x of [from, to]) {
    // Two iron posts stouter than the railing's, with its own turned cap.
    g.box([0.24, 2.55, 0.24], [x, 1.275, z], greenDeep);
    g.box([0.32, 0.1, 0.32], [x, 0.05, z], greenDeep);
    g.box([0.32, 0.07, 0.32], [x, 2.55, z], green);
    g.add(new THREE.SphereGeometry(0.1, 12, 8).translate(x, 2.68, z), gold);
    // Its leaf, folded back along the railing on the yard's side.
    const s = x === from ? -1 : 1;
    const [a, b] = [x + s * 0.16, x + s * (leaf + 0.04)];
    const zz = z - 0.26;
    for (const y of [0.28, 1.12, 2.0])
      g.box([leaf - 0.1, 0.05, 0.045], [(a + b) / 2, y, zz], greenDeep);
    for (const end of [a, b]) g.box([0.06, 1.95, 0.06], [end, 1.12, zz], greenDeep);
    for (let i = 1; i < 14; i += 1)
      g.box([0.02, 1.8, 0.02], [a + ((b - a) * i) / 14, 1.12, zz], greenDeep);
    g.beam([a, 0.3, zz + 0.03], [b, 1.98, zz + 0.03], 0.04, green);
    for (const y of [0.4, 1.9]) g.add(rod([x, y, z - 0.1], [a, y, zz], 0.028), green);
  }
  return done(g, 'bran-field-gate');
}

export function branTrough(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { minX, maxX, minZ, maxZ } = BRAN_TROUGH;
  const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const [w, l] = [maxX - minX, maxZ - minZ];
  // Its near side is a board lower, so that the trailer can tip over it.
  for (const [at, boards] of [
    [minX, 2],
    [maxX, 3],
  ] as const) {
    for (let i = 0; i < boards; i += 1)
      g.box([0.045, 0.21, l], [at, 0.16 + i * 0.225, z], i % 2 ? TIMBER : '#94795a');
    for (let i = 0; i <= 4; i += 1)
      g.box(
        [0.09, 0.24 + boards * 0.225, 0.09],
        [
          at + (at === minX ? -0.05 : 0.05),
          0.12 + boards * 0.1125,
          minZ + 0.06 + ((l - 0.12) * i) / 4,
        ],
        TIMBER_DARK
      );
  }
  for (const end of [minZ, maxZ])
    for (let i = 0; i < 2; i += 1)
      g.box([w, 0.21, 0.045], [x, 0.16 + i * 0.225, end], i ? TIMBER : '#94795a');
  g.box([w, 0.05, l], [x, 0.05, z], TIMBER_DARK);
  // What the heap lies on, and all that is seen of it from afar.
  g.box([w - 0.06, 0.06, l - 0.06], [x, 0.09, z], '#80694a');
  // And the way over the kerb at the field gate, in the same paint: four cast slabs, edged.
  const { from, to, z: gate } = FIELD_GATE;
  const wide = (to - from + 0.6) / 2;
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i += 1)
      g.box(
        [wide - 0.03, 0.05, 3.08],
        [(from + to) / 2 + (s * wide) / 2, 0.004, gate + 1.62 + i * 3.1],
        s > 0 === i > 0 ? '#77746d' : '#7f7c74'
      );
  return done(g, 'bran-trough');
}
/** What lies in the trough, a whole load's height; `shapeTrough` lays it as deep as it is. */
export function troughLoad(): THREE.BufferGeometry {
  const { minX, maxX, minZ, maxZ } = BRAN_TROUGH;
  const g = new THREE.PlaneGeometry(maxX - minX - 0.05, maxZ - minZ - 0.05, 8, 22).rotateX(
    -Math.PI / 2
  );
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const [x, z] = [p.getX(i) / 0.8, p.getZ(i) / 2.5];
    const hump = 0.16 + 0.42 * (1 - x * x) * (1 - z * z * z * z);
    // Muzzles have been at the paddock's side of it.
    const bitten = x > 0.35 ? 0.1 * luck(Math.round(z * 6) + 3) : 0;
    // Never down to the boards it lies on: their edge showed as a pale strip.
    p.setY(i, Math.max(0.13, hump - bitten) + 0.03 * luck(i));
  }
  branny(g, 8);
  g.computeVertexNormals();
  g.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  g.name = 'bran-in-trough';
  return g;
}

/** Dresses a shape in moving bran, and hands back how to move it on by so many metres. */
function flowing(
  geometry: THREE.BufferGeometry,
  stripOf: (i: number) => number = () => STOCK_STRIP.meal
) {
  const n = geometry.getAttribute('position').count;
  const colour = new Float32Array(n * 3);
  const tint = new THREE.Color('#c4aa8a');
  for (let i = 0; i < n; i += 1) tint.toArray(colour, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  const moved = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
  moved.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < n; i += 1) moved.setX(i, stripOf(i));
  geometry.setAttribute('stockRun', moved);
  return {
    geometry,
    run(metres: number) {
      const by = (metres / STOCK_METRES.down) % 1;
      for (let i = 0; i < n; i += 1) moved.setY(i, by);
      moved.needsUpdate = true;
    },
  };
}
/** Across the picture's strip and back again, so that nothing is drawn out and no seam shows. */
const toAndFro = (i: number) => [0.1, 0.35, 0.6, 0.85, 0.6, 0.35][i % 6];
/**
 * Bran on its way down: a rope of it one metre long, hanging from y 0, and how it is moved
 * on. It widens and frays as it falls, in a mantle of loose flakes that spreads where it lands.
 */
export function branRope(radius: number) {
  const sides = 12;
  const shell = (rows: number, wide: (down: number) => number, ragged: number, seed: number) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, sides, rows, true).translate(0, -0.5, 0);
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 1) {
      const column = (i % (sides + 1)) % sides;
      const down = -p.getY(i);
      const torn = luck(column * 7 + Math.floor(i / (sides + 1)) * 31 + seed) - 0.5;
      const r = radius * wide(down) * (1 + ragged * down * torn);
      p.setXYZ(i, p.getX(i) * r, p.getY(i), p.getZ(i) * r);
      uv.setXY(i, toAndFro(column), -down / STOCK_METRES.down + seed);
    }
    return g;
  };
  const core = shell(6, (d) => 0.95 + 0.4 * d + 0.5 * d ** 7, 0.6, 0);
  const solid = core.getAttribute('position').count;
  const loose = shell(6, (d) => 1.04 + 0.9 * d * d + 0.9 * d ** 7, 0.8, 3);
  const both = mergeGeometries([core, loose])!;
  core.dispose();
  loose.dispose();
  both.computeVertexNormals();
  both.computeBoundingSphere();
  return flowing(both, (i) => (i < solid ? STOCK_STRIP.meal : STOCK_STRIP.looseMeal));
}
/**
 * What slides off the tipped body into the trough, from the hinge's height down: thick
 * where it leaves the bed, thinner as it lands, and closed at both its ends.
 */
export function branSlide() {
  // Down its face and up again behind, so that it is seen from the drawbar's side as well.
  const [columns, rows] = [24, 9];
  const g = new THREE.PlaneGeometry(1, 1, columns, rows);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) {
    const along = (F - B) / 2 - p.getX(i) * (F + B - 0.3);
    const way = 1 - 2 * p.getY(i);
    const face = way < 1;
    const down = face ? way / 0.9 : (2 - way) / 0.9;
    const column = i % (columns + 1);
    const thick = (0.26 - 0.17 * down) * (1 - Math.abs(2 * p.getX(i)) ** 6) * (face ? 1 : -0.15);
    const lump = 0.05 * (luck(i + 17) - 0.5) + 0.07 * (luck(column + 3) - 0.5) * down;
    uv.setXY(i, toAndFro(column), (-1.15 * down) / STOCK_METRES.down + 0.3 * luck(column + 40));
    // Off the bed's edge, then a short fall, wider and thinner as it lands.
    p.setXYZ(
      i,
      W - 0.06 + 1.02 * down + lump,
      0.84 - 0.36 * down * down - 0.12 * down + thick + lump,
      along * (1 + 0.08 * down) + lump
    );
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return flowing(g);
}

// ---------------------------------------------------------------------------
// On the ground
// ---------------------------------------------------------------------------

/** Dust and spillage at the chute, and two worn wheel tracks over the farm's grass. */
export function branGround(): THREE.BufferGeometry {
  const paint = new Paint();
  const { spoutX, z } = BRAN_HOPPER;
  const blob = (x: number, at: number, r: number, squash: number, tone: string, alpha: number) =>
    paint.shape(
      Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2;
        const far = r * (0.72 + 0.4 * luck(i + r * 90));
        return [x + Math.cos(a) * far, at + Math.sin(a) * far * squash] as const;
      }),
      tone,
      alpha
    );
  blob(spoutX, z, 1.35, 1.5, '#c9ab7c', 0.3);
  blob(spoutX - 0.9, z + 0.2, 0.62, 1.3, BRAN_TONE, 0.6);
  blob(spoutX + 1.15, z - 0.4, 0.34, 1.9, BRAN_TONE, 0.5);
  for (let i = 0; i < 26; i += 1)
    blob(
      spoutX + (luck(i) - 0.5) * 3.4,
      z + (luck(i + 60) - 0.4) * 6,
      0.05 + 0.1 * luck(i + 9),
      1.4,
      BRAN_TONE,
      0.5
    );
  const tracks = (road: RoadPath, from: number, to: number) => {
    const pose = createRoadPose();
    for (const side of [-0.74, 0.74]) {
      const left: (readonly [number, number])[] = [];
      const right: (readonly [number, number])[] = [];
      for (let s = from; s <= to; s += 1.2) {
        const { x, z: at, yaw } = sampleRoad(road, s, pose);
        const edge = (o: number) => [x + Math.cos(yaw) * o, at - Math.sin(yaw) * o] as const;
        left.push(edge(side - 0.17));
        right.push(edge(side + 0.17));
      }
      paint.band(left, right, '#6b5638', 0.46);
    }
  };
  const { toTrough, toStand, toMill } = branRoads();
  const pose = createRoadPose();
  let grass = toTrough.length;
  while (grass > 0) {
    const { x, z: at } = sampleRoad(toTrough, grass, pose);
    if (at > 131 && x < 48.6) break;
    grass -= 0.5;
  }
  tracks(toTrough, grass, toTrough.length);
  tracks(toStand, 0, toStand.length);
  tracks(toMill, 0, 5);
  return paint.finish('bran-ground');
}
