/**
 * THE VALLEY'S CARS, OPENED UP (art entry D7). The four car models are one
 * closed skin each, windows painted on. This takes a skin apart once and gives
 * back what a car on the road needs: a shell with a lining, seats and somebody
 * at the wheel behind real glass, a driver's door on its hinge, wheels that
 * turn, and a plain far shape.
 *
 * Frame: metres, REAR AXLE on z 0, bonnet toward +z, ground at y 0, the
 * driver's side (left, we keep right) at +x. The same as `valleyTraffic.ts`.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { mendPickup } from './pickupMends';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { carDetails } from './carDetails';
import { registration, strokedLetters } from './plateLetters';

export type CarKind = 'sedan' | 'hatchback' | 'suv' | 'pickup';

type Pair = readonly [number, number];
/** A half-plane in (z, y): kept where a*z + b*y <= c. */
type Side = readonly [a: number, b: number, c: number];

export interface CarPlan {
  /** From the model's unit box to metres: scale, height gain, width gain, lift, axle shift. */
  readonly fit: readonly [scale: number, tall: number, wide: number, lift: number, shift: number];
  readonly wheel: { readonly radius: number; readonly x: number; readonly front: number };
  /** The driver's door, as the piece of the +x side inside these edges. */
  readonly door: { readonly edges: readonly Side[]; readonly hinge: Pair; readonly rear: number };
  readonly cabin: {
    readonly half: number;
    readonly floor: number;
    readonly seatZ: number;
    readonly seatY: number;
    readonly dashZ: number;
    readonly dashY: number;
    /** Null in the pickup. */
    readonly bench: number | null;
  };
  /** Middles of the lamps on the +x side: x, y, z, half width, half height. */
  readonly lamps: Readonly<
    Record<'head' | 'tail', readonly [x: number, y: number, z: number, w: number, h: number]>
  >;
  readonly plates: Readonly<Record<'front' | 'rear', Pair>>;
}

const edges = (rear: number, front: number, sill: number, top: number): Side[] => [
  [-1, 0, -rear],
  [1, 0, front],
  [0, -1, -sill],
  [0, 1, top],
];

export const CAR_PLANS: Readonly<Record<CarKind, CarPlan>> = {
  sedan: {
    fit: [3.52, 1, 1, 0.761, 1.126],
    wheel: { radius: 0.27, x: 0.82, front: 2.165 },
    door: { edges: edges(0.965, 1.8, 0.22, 1.365), hinge: [0.8, 1.79], rear: 0.965 },
    cabin: {
      half: 0.72,
      floor: 0.27,
      seatZ: 0.92,
      seatY: 0.42,
      dashZ: 1.72,
      dashY: 0.86,
      bench: 0.22,
    },
    lamps: { head: [0.53, 0.47, 2.81, 0.09, 0.055], tail: [0.53, 0.47, -0.56, 0.09, 0.055] },
    plates: { front: [0.27, 2.895], rear: [0.27, -0.645] },
  },
  hatchback: {
    fit: [2.92, 1, 1, 0.711, 0.876],
    wheel: { radius: 0.27, x: 0.65, front: 1.752 },
    door: { edges: edges(0.495, 1.355, 0.25, 1.285), hinge: [0.74, 1.345], rear: 0.495 },
    cabin: {
      half: 0.65,
      floor: 0.3,
      seatZ: 0.55,
      seatY: 0.42,
      dashZ: 1.35,
      dashY: 0.84,
      bench: -0.08,
    },
    lamps: { head: [0.47, 0.62, 2.31, 0.062, 0.05], tail: [0.52, 0.66, -0.56, 0.05, 0.075] },
    plates: { front: [0.31, 2.345], rear: [0.31, -0.6] },
  },
  suv: {
    fit: [3.72, 0.8395, 0.9005, 0.8525, 1.116],
    wheel: { radius: 0.27, x: 0.77, front: 2.232 },
    door: { edges: edges(1.11, 1.865, 0.27, 1.515), hinge: [0.85, 1.855], rear: 1.11 },
    cabin: {
      half: 0.76,
      floor: 0.34,
      seatZ: 0.98,
      seatY: 0.52,
      dashZ: 1.8,
      dashY: 0.96,
      bench: 0.2,
    },
    lamps: { head: [0.54, 0.66, 2.93, 0.09, 0.07], tail: [0.6, 0.64, -0.7, 0.085, 0.1] },
    plates: { front: [0.32, 2.985], rear: [0.32, -0.75] },
  },
  pickup: {
    fit: [4.12, 1, 1, 0.834, 1.339],
    // ART endCars: at 0.8 the tyres stood 3 cm out past their arches
    wheel: { radius: 0.305, x: artOn('endCars') ? 0.742 : 0.8, front: 2.678 },
    door: { edges: edges(1.42, 2.385, 0.28, 1.425), hinge: [0.82, 2.375], rear: 1.42 },
    cabin: { half: 0.7, floor: 0.32, seatZ: 1.5, seatY: 0.5, dashZ: 2.2, dashY: 0.95, bench: null },
    lamps: { head: [0.56, 0.55, 3.375, 0.09, 0.065], tail: [0.66, 0.51, -0.7, 0.06, 0.1] },
    plates: { front: [0.26, 3.415], rear: [0.29, -0.735] },
  },
};

export interface DriverLook {
  readonly hair: string;
  readonly skin: string;
  readonly coat: string;
}
export const DRIVER_LOOKS: readonly DriverLook[] = [
  { hair: '#3a2a20', skin: '#c99677', coat: '#51606e' },
  { hair: '#8d8a84', skin: '#d8ab90', coat: '#5d4a3a' },
  { hair: '#1d1a19', skin: '#7d5540', coat: '#6d3a3a' },
  { hair: '#7a5836', skin: '#dcae92', coat: '#41583f' },
  { hair: '#241d1a', skin: '#a87455', coat: '#8a8372' },
  { hair: '#b9b3a6', skin: '#e0b79c', coat: '#4c5468' },
];

/** A shape whose paint can be changed without making it again. */
export interface Paintable {
  readonly bare: THREE.BufferGeometry;
  /** Three numbers a corner: colour where it is not paint, how bright the paint is where it is. */
  readonly tones: Float32Array;
  readonly painted: Uint8Array;
}
/** One model taken apart: made once a kind, painted for each car. */
export interface CarAnatomy {
  readonly plan: CarPlan;
  /** All that is opaque and does not move, without the driver's door. */
  readonly shell: Paintable;
  /** The driver's door and its window, about its hinge. */
  readonly door: Paintable;
  readonly pane: THREE.BufferGeometry;
  /** Every window but the driver's own. */
  readonly glass: THREE.BufferGeometry;
  /** The whole car, wheels and dark windows and all, for far away. */
  readonly far: Paintable;
  /** The car as it drives: everything opaque with the door shut, no wheels; and all its windows. */
  readonly closed: Paintable;
  readonly windows: THREE.BufferGeometry;
}

/** What the model's nine colour squares stand for. */
const TYRE = 0;
const SILVER = 1;
const GLASS = 2;
const TRIM = 3;
const LAMP = 4;
const BUMPER = 5;
const PAINT = 6;
const TAIL = 7;
const GRILLE = 8;
const TONES: Readonly<Record<number, string>> = {
  [TYRE]: '#202120',
  [SILVER]: '#a4a9ab',
  [GLASS]: '#2b3a42',
  [TRIM]: '#2a2c2d',
  [LAMP]: '#dfe4e2',
  [BUMPER]: '#3b3f41',
  [TAIL]: '#7d1d19',
  [GRILLE]: '#1c1e1f',
};
const LINING = '#3a3936';
const HEADLINING = '#8f8b80';

/** One corner: position, normal, colour, and 1 where the colour is only how bright the paint is. */
type Corner = [number, number, number, number, number, number, number, number, number, number];
type Triangle = readonly [Corner, Corner, Corner];
interface Piece {
  swatch: number;
  part: number;
  corners: Triangle;
}

const scratch = new THREE.Vector3();
const tone = new THREE.Color();

/** The model's triangles in metres, in our frame, each with its colour square and its part. */
function read(source: THREE.BufferGeometry, plan: CarPlan): Piece[] {
  const { position, normal, uv } = source.attributes;
  const [scale, tall, wide, lift, shift] = plan.fit;
  const index = source.index;
  const count = index ? index.count : position.count;
  const parent: number[] = [];
  const nodes = new Map<number, number>();
  const cell = (v: number) => Math.round(v * 2000) + 4096;
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const pieces: Piece[] = [];
  for (let i = 0; i < count; i += 3) {
    const triangle: Corner[] = [];
    let root = -1;
    for (let k = 0; k < 3; k++) {
      const j = index ? index.getX(i + k) : i + k;
      const [px, py, pz] = [position.getX(j), position.getY(j), position.getZ(j)];
      const key = (cell(px) * 8192 + cell(py)) * 8192 + cell(pz);
      let node = nodes.get(key);
      if (node === undefined) {
        nodes.set(key, (node = parent.length));
        parent.push(node);
      }
      if (root < 0) root = find(node);
      else parent[find(node)] = root;
      scratch.set(-normal.getZ(j) / wide, normal.getY(j) / tall, normal.getX(j)).normalize();
      triangle.push([
        -pz * scale * wide,
        py * scale * tall + lift,
        px * scale + shift,
        scratch.x,
        scratch.y,
        scratch.z,
        0,
        0,
        0,
        0,
      ]);
    }
    const j = index ? index.getX(i) : i;
    pieces.push({
      swatch: Math.min(8, Math.floor(uv.getX(j) * 9)),
      part: root,
      corners: triangle as unknown as Triangle,
    });
  }
  for (const piece of pieces) piece.part = find(piece.part);
  return pieces;
}

/** Cuts a triangle with a half-plane in (z, y): what is inside, and what is not. */
function cut(polygon: Corner[], [a, b, c]: Side): [inside: Corner[], outside: Corner[]] {
  const inside: Corner[] = [];
  const outside: Corner[] = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    const dp = a * p[2] + b * p[1] - c;
    const dq = a * q[2] + b * q[1] - c;
    (dp <= 0 ? inside : outside).push(p);
    if (dp <= 0 === dq <= 0) return;
    const t = dp / (dp - dq);
    const mid = p.map((v, k) => v + (q[k] - v) * t) as Corner;
    inside.push(mid);
    outside.push(mid);
  });
  return [inside, outside];
}

class Skin {
  readonly corners: Corner[] = [];
  fan(polygon: readonly Corner[]) {
    for (let i = 2; i < polygon.length; i++)
      this.corners.push(polygon[0], polygon[i - 1], polygon[i]);
  }
  /** Corners alike in every way become one. */
  weld(name: string, move: readonly [number, number, number] = [0, 0, 0]): Paintable {
    const { corners } = this;
    const mask = (1 << (32 - Math.clz32(corners.length * 2))) - 1;
    const table = new Int32Array(mask + 1);
    const codes = new Int32Array(corners.length * 10);
    const index = new Uint32Array(corners.length);
    const kept: Corner[] = [];
    const code = new Int32Array(10);
    corners.forEach((corner, i) => {
      let hash = 0;
      for (let k = 0; k < 10; k++) {
        code[k] = Math.round(corner[k] * (k < 3 ? 5000 : 200));
        hash = Math.imul(hash ^ code[k], 0x9e3779b1);
        hash ^= hash >>> 15;
      }
      for (let slot = hash & mask; ; slot = (slot + 1) & mask) {
        const found = table[slot] - 1;
        if (found < 0) {
          table[slot] = kept.length + 1;
          codes.set(code, kept.length * 10);
          index[i] = kept.length;
          kept.push(corner);
          return;
        }
        let same = true;
        for (let k = 0; k < 10 && same; k++) same = codes[found * 10 + k] === code[k];
        if (same) {
          index[i] = found;
          return;
        }
      }
    });
    const position = new Float32Array(kept.length * 3);
    const normal = new Float32Array(kept.length * 3);
    const tones = new Float32Array(kept.length * 3);
    const painted = new Uint8Array(kept.length);
    kept.forEach((corner, i) => {
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = corner[k] + move[k];
        normal[i * 3 + k] = corner[3 + k];
        tones[i * 3 + k] = corner[6 + k];
      }
      painted[i] = corner[9];
    });
    const bare = new THREE.BufferGeometry();
    bare.name = name;
    bare.setAttribute('position', new THREE.BufferAttribute(position, 3));
    bare.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    bare.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
    bare.computeBoundingBox();
    bare.computeBoundingSphere();
    return { bare, tones, painted };
  }
  /** A shape with no paint on it. */
  plain(name: string, move?: readonly [number, number, number]) {
    const { bare, tones } = this.weld(name, move);
    bare.setAttribute('color', new THREE.BufferAttribute(tones, 3));
    return bare;
  }
  /** Everything a `PlotGeometry` holds, taken in as it stands. */
  take(plot: PlotGeometry) {
    const g = plot.finish();
    const { position, normal, color } = g.attributes;
    const index = g.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) {
      const j = index ? index.getX(i) : i;
      this.corners.push([
        position.getX(j),
        position.getY(j),
        position.getZ(j),
        normal.getX(j),
        normal.getY(j),
        normal.getZ(j),
        color.getX(j),
        color.getY(j),
        color.getZ(j),
        0,
      ]);
    }
    g.dispose();
  }
}

/** The same shape in a colour. It shares everything but its colours with the bare one. */
export function paintShape({ bare, tones, painted }: Paintable, hex: string): THREE.BufferGeometry {
  tone.set(hex);
  const colours = tones.slice();
  painted.forEach((is, i) => {
    if (!is) return;
    colours[i * 3] *= tone.r;
    colours[i * 3 + 1] *= tone.g;
    colours[i * 3 + 2] *= tone.b;
  });
  const g = new THREE.BufferGeometry();
  g.name = bare.name;
  g.setAttribute('position', bare.attributes.position);
  g.setAttribute('normal', bare.attributes.normal);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.setIndex(bare.index);
  g.boundingBox = bare.boundingBox;
  g.boundingSphere = bare.boundingSphere;
  return g;
}

/** Road film: the sills and the skirts are never as bright as the roof. */
const film = (y: number) => 0.72 + 0.28 * THREE.MathUtils.smoothstep(y, 0.12, 0.62);
/** `hex` null for the car's own paint. */
function paintIn(corners: Triangle, hex: string | null, weather: boolean): Corner[] {
  tone.set(hex ?? '#ffffff');
  return corners.map((corner) => {
    const gain = weather ? film(corner[1]) : 1;
    const out = corner.slice() as Corner;
    out[6] = tone.r * gain;
    out[7] = tone.g * gain;
    out[8] = tone.b * gain;
    out[9] = hex === null ? 1 : 0;
    return out;
  });
}
/** The same skin seen from inside, a hand's thickness in. */
function lined(corners: Corner[]): Corner[] {
  return corners
    .map((corner) => {
      const [x, y, z, nx, ny, nz] = corner;
      tone.set(ny > 0.55 && y > 1 ? HEADLINING : LINING);
      return [
        x - nx * 0.03,
        y - ny * 0.03,
        z - nz * 0.03,
        -nx,
        -ny,
        -nz,
        tone.r,
        tone.g,
        tone.b,
        0,
      ] as Corner;
    })
    .reverse();
}

/** Left-hand drive, because the valley keeps right (D-023): the same side as the door that opens. */
const DRIVER_X = 0.36;

function cabin(plan: CarPlan): PlotGeometry {
  const g = new PlotGeometry();
  const { half, floor, seatZ, seatY, dashZ, dashY, bench } = plan.cabin;
  const back = bench === null ? seatZ - 0.42 : bench - 0.34;
  const long = dashZ + 0.3 - back;
  g.box([half * 2, 0.04, long], [0, floor, back + long / 2], '#2c2b29');
  // Dashboard with a hood over the dials, and the wheel on its column.
  g.rolled([half * 2 - 0.02, 0.2, 0.36], [0, dashY - 0.12, dashZ + 0.06], '#2e2f30', 0.05);
  g.rolled([0.34, 0.07, 0.16], [DRIVER_X, dashY - 0.005, dashZ - 0.06], '#242526', 0.03);
  const [wx, wy, wz] = steeringWheel(plan);
  g.add(
    new THREE.TorusGeometry(0.165, 0.014, 6, 20).rotateX(0.42).translate(wx, wy, wz),
    '#1f2021'
  );
  g.box([0.3, 0.022, 0.018], [wx, wy, wz], '#2a2b2c');
  g.beam([wx, wy, wz], [wx, dashY - 0.14, dashZ + 0.02], 0.04, '#242526');
  const seat = (x: number, z: number, wide: number, high: boolean) => {
    g.rolled([wide, 0.13, 0.46], [x, seatY - 0.06, z + 0.04], '#55544f', 0.045);
    const rest = new PlotGeometry();
    rest.rolled([wide, 0.56, 0.11], [0, 0.28, 0], '#5b5a54', 0.045);
    if (high) {
      rest.rolled([0.24, 0.14, 0.08], [0, 0.66, 0], '#55544f', 0.035);
      for (const s of [-0.06, 0.06]) rest.box([0.012, 0.08, 0.012], [s, 0.58, 0], '#8b8d8c');
    }
    const shape = rest
      .finish()
      .rotateX(-0.2)
      .translate(x, seatY, z - 0.2);
    g.parts.push(shape);
  };
  for (const x of [-0.36, 0.36]) seat(x, seatZ, 0.44, true);
  if (bench !== null) seat(0, bench, half * 1.8, false);
  return g;
}
/** The middle of the steering wheel, for the hands that hold it. */
export const steeringWheel = ({ cabin: c }: CarPlan): [number, number, number] => [
  DRIVER_X,
  c.dashY - 0.03,
  c.dashZ - 0.24,
];

/** Somebody at the wheel, as much of them as a window shows. */
export const seatedDriver = (kind: CarKind, look: DriverLook): THREE.BufferGeometry => {
  const plan = CAR_PLANS[kind];
  const { seatY, seatZ } = plan.cabin;
  return figureAtWheel(
    [DRIVER_X, seatY, seatZ],
    steeringWheel(plan),
    look,
    `valley-${kind}-driver`
  );
};

/** A plain seated figure with both hands on a wheel, for a window or for far away. */
export function figureAtWheel(
  [x, seatY, seatZ]: readonly [number, number, number],
  [wx, wy, wz]: readonly [number, number, number],
  look: DriverLook,
  name: string
): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const ball = (r: readonly [number, number, number], at: [number, number, number], c: string) =>
    g.add(new THREE.SphereGeometry(1, 11, 7).scale(...r).translate(...at), c);
  const limb = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    r: number,
    c: string
  ) => {
    const from = new THREE.Vector3(...a);
    const along = new THREE.Vector3(...b).sub(from);
    g.add(
      new THREE.CapsuleGeometry(r, along.length(), 2, 7)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            along.clone().normalize()
          )
        )
        .translate(...from.addScaledVector(along, 0.5).toArray()),
      c
    );
  };
  const hip = seatY + 0.1;
  ball([0.17, 0.27, 0.125], [x, hip + 0.24, seatZ - 0.08], look.coat);
  ball([0.215, 0.09, 0.105], [x, hip + 0.42, seatZ - 0.1], look.coat);
  limb([x, hip + 0.44, seatZ - 0.09], [x, hip + 0.54, seatZ - 0.07], 0.05, look.skin);
  ball([0.083, 0.112, 0.1], [x, hip + 0.645, seatZ - 0.05], look.skin);
  ball([0.093, 0.105, 0.105], [x, hip + 0.685, seatZ - 0.075], look.hair);
  ball([0.013, 0.02, 0.018], [x, hip + 0.632, seatZ + 0.052], look.skin);
  for (const s of [-1, 1] as const) {
    const elbow = [x + s * 0.235, hip + 0.2, seatZ + 0.12] as const;
    limb([x + s * 0.185, hip + 0.42, seatZ - 0.08], elbow, 0.052, look.coat);
    const hand = [wx + s * 0.14, wy + 0.06, wz - 0.02] as const;
    limb(elbow, hand, 0.04, look.coat);
    ball([0.038, 0.045, 0.04], [...hand], look.skin);
    limb(
      [x + s * 0.1, hip + 0.02, seatZ - 0.02],
      [x + s * 0.12, hip + 0.06, seatZ + 0.34],
      0.075,
      '#33363c'
    );
  }
  return bareSkin(g, name);
}
/** Somebody else's boxes and balls as position, normal and colour, with nothing for a picture. */
function bareSkin(plot: PlotGeometry, name: string) {
  const skin = new Skin();
  skin.take(plot);
  return skin.plain(name);
}

/** Plates as this country has them: pale in front, yellow behind. */
export function carPlates(kind: CarKind, seed: number): THREE.BufferGeometry {
  const { plates: at } = CAR_PLANS[kind];
  const g = new PlotGeometry();
  if (artOn('D9')) {
    const number = registration(seed);
    for (const [[y, z], s, c] of [
      [at.front, 1, '#e6e6dc'],
      [at.rear, -1, '#dcb53c'],
    ] as const) {
      g.rolled([0.46, 0.108, 0.018], [0, y, z], c, 0.005);
      const ink = strokedLetters(number, 0.072);
      if (s < 0) ink.rotateY(Math.PI);
      g.add(ink.translate(0, y, z + s * 0.0105), '#17181a');
    }
    return bareSkin(g, `valley-${kind}-plates`);
  }
  // ART D9: the strokes below, which spell nothing, go when D9 is on for good.
  for (const [[y, z], s, c] of [
    [at.front, 1, '#e4e4da'],
    [at.rear, -1, '#dcb53c'],
  ] as const) {
    g.box([0.42, 0.095, 0.012], [0, y, z], c);
    let x = -0.165;
    for (let k = 0; k < 7; k++) {
      const wide = 0.026 + 0.012 * ((seed * 7 + k * 5) % 3 === 0 ? 0 : 1);
      if (k === 4) x += 0.026;
      // A letter is a stroke or two at this size, never a smudge.
      g.box([wide, 0.012, 0.004], [s * (x + wide / 2), y + 0.024, z + s * 0.007], '#1d1e1f');
      g.box([0.011, 0.056, 0.004], [s * (x + 0.006), y, z + s * 0.007], '#1d1e1f');
      if ((seed + k) % 2)
        g.box([wide, 0.012, 0.004], [s * (x + wide / 2), y - 0.022, z + s * 0.007], '#1d1e1f');
      if ((seed + k * 3) % 4)
        g.box([0.011, 0.056, 0.004], [s * (x + wide - 0.006), y, z + s * 0.007], '#1d1e1f');
      x += wide + 0.012;
    }
  }
  return bareSkin(g, `valley-${kind}-plates`);
}

/** The same shape on a coarse grid: a few hundred faces with the true outline. */
function coarse(corners: readonly Corner[], cell: number): Skin {
  const cells = new Map<number, { id: number; sum: number[]; count: number }>();
  const near = (corner: Corner) => {
    const at = (k: number) => Math.round(corner[k] / cell) + 64;
    const key = (at(0) * 128 + at(1)) * 128 + at(2);
    let found = cells.get(key);
    if (!found) cells.set(key, (found = { id: cells.size, sum: [0, 0, 0, 0, 0, 0], count: 0 }));
    return found;
  };
  for (const corner of corners) {
    const found = near(corner);
    for (let k = 0; k < 6; k++) found.sum[k] += corner[k];
    found.count += 1;
  }
  const skin = new Skin();
  const seen = new Set<number>();
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < corners.length; i += 3) {
    const three = [corners[i], corners[i + 1], corners[i + 2]];
    const at = three.map(near);
    if (at[0] === at[1] || at[1] === at[2] || at[0] === at[2]) continue;
    const placed = at.map(({ sum, count }, k) => {
      const out = three[k].slice() as Corner;
      for (let q = 0; q < 3; q++) out[q] = sum[q] / count;
      return out;
    });
    const [low, middle, high] = at.map((c) => c.id).sort((p, q) => p - q);
    const key = (low * 8192 + middle) * 8192 + high;
    if (seen.has(key)) continue;
    seen.add(key);
    a.fromArray(placed[0]);
    b.fromArray(placed[1]).sub(a);
    c.fromArray(placed[2]).sub(a);
    b.cross(c).normalize();
    // Between the true face and the soft old normals: panels stay flat, edges stay round.
    placed.forEach((p, k) => {
      const [nx, ny, nz] = at[k].sum.slice(3);
      const length = Math.hypot(nx, ny, nz) || 1;
      a.set(nx / length, ny / length, nz / length)
        .addScaledVector(b, 1.4)
        .normalize();
      [p[3], p[4], p[5]] = [a.x, a.y, a.z];
    });
    skin.fan(placed);
  }
  return skin;
}

/** Finished shapes, each moved to its place, as one coarse shape for far away. */
export function farShape(
  parts: readonly (readonly [shape: THREE.BufferGeometry, x: number, y: number, z: number])[],
  cell: number,
  name: string
): THREE.BufferGeometry {
  const corners: Corner[] = [];
  for (const [{ attributes, index }, x, y, z] of parts) {
    const { position: p, normal: n, color: c } = attributes;
    const count = index ? index.count : p.count;
    for (let i = 0; i < count; i++) {
      const j = index ? index.getX(i) : i;
      corners.push([
        p.getX(j) + x,
        p.getY(j) + y,
        p.getZ(j) + z,
        n.getX(j),
        n.getY(j),
        n.getZ(j),
        c.getX(j),
        c.getY(j),
        c.getZ(j),
        0,
      ]);
    }
  }
  return coarse(corners, cell).plain(name);
}

/** One wheel at the origin, axle along x, hub cap toward +x, from the hatchback's own. */
export function carWheel(hatchback: THREE.BufferGeometry): THREE.BufferGeometry {
  const plan = CAR_PLANS.hatchback;
  const pieces = read(hatchback, plan);
  const tyres = new Set(pieces.filter((p) => p.swatch === TYRE).map((p) => p.part));
  const skin = new Skin();
  const { x: wx, radius } = plan.wheel;
  for (const { swatch, part, corners } of pieces)
    if (tyres.has(part) && corners[0][0] > 0 && corners[0][2] < 1)
      skin.fan(paintIn(corners, TONES[swatch], false));
  return skin.plain('valley-car-wheel', [-wx, -radius, 0]);
}

/**
 * The model's own lamps, flat squares, and its wipers, one of which hung in the air:
 * whole parts, which `carDetails` makes again.
 */
function lampsAndWipers(pieces: readonly Piece[], main: number): Set<number> {
  const found = new Set<number>();
  const spans = new Map<number, THREE.Box3>();
  for (const { part, swatch, corners } of pieces) {
    if (part === main) continue;
    if (swatch === LAMP || swatch === TAIL) found.add(part);
    if (swatch !== TRIM) continue;
    let span = spans.get(part);
    if (!span) spans.set(part, (span = new THREE.Box3()));
    for (const [x, y, z] of corners) span.expandByPoint(scratch.set(x, y, z));
  }
  for (const [part, { min, max }] of spans)
    if (min.y > 0.9 && max.y < 1.4 && Math.abs(min.x + max.x) < 0.7) found.add(part);
  return found;
}

/** Takes one model apart. */
export function openCar(kind: CarKind, source: THREE.BufferGeometry): CarAnatomy {
  const plan = CAR_PLANS[kind];
  const pieces = read(source, plan);
  const sizes = new Map<number, number>();
  const tyres = new Set<number>();
  for (const { part, swatch } of pieces) {
    sizes.set(part, (sizes.get(part) ?? 0) + 1);
    if (swatch === TYRE) tyres.add(part);
  }
  const main = [...sizes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  if (kind === 'pickup' && artOn('endCars')) mendPickup(pieces, main);
  const { radius, front, x: wheelX } = plan.wheel;
  const detailed = artOn('D9');
  const replaced = detailed ? lampsAndWipers(pieces, main) : null;
  const body: Corner[] = [];
  const shell = new Skin();
  const glass = new Skin();
  const door = new Skin();
  const pane = new Skin();
  const whole = new Skin();

  /** Sorts a polygon into the driver's door or the rest of the car. */
  const sort = (polygon: Corner[], inDoor: Skin, rest: Skin, fixed = false) => {
    // Only the side of the car: never the roof's middle, the floor or the far side.
    if (fixed || polygon.some(([x]) => x < 0.47)) {
      rest.fan(polygon);
      return;
    }
    let left = polygon;
    for (const side of plan.door.edges) {
      const [inside, outside] = cut(left, side);
      if (outside.length > 2) rest.fan(outside);
      left = inside;
      if (left.length < 3) return;
    }
    inDoor.fan(left);
  };

  for (const { swatch, part, corners } of pieces) {
    const [x, y, z] = corners[0];
    if (tyres.has(part)) {
      whole.fan(paintIn(corners, TONES[swatch], false));
      continue;
    }
    // Wheel nuts: they would stand still beside a turning wheel.
    if (
      Math.abs(x) > wheelX + 0.06 &&
      sizes.get(part)! < 14 &&
      Math.min(Math.hypot(y - radius, z), Math.hypot(y - radius, z - front)) < radius * 0.7
    )
      continue;
    const window = swatch === GLASS && part === main;
    if (detailed && part === main && !window) body.push(...corners);
    let hex = swatch === PAINT ? null : TONES[swatch];
    if (swatch === LAMP && z < 0) hex = TONES[TAIL];
    if (swatch === GLASS && !window) hex = '#9fb0b5';
    const painted = paintIn(corners, hex, swatch !== LAMP && !window);
    whole.fan(painted);
    // The far shape keeps the squares; close by `carDetails` has the lamps themselves.
    if (replaced?.has(part)) continue;
    if (window) sort(painted, pane, glass);
    else {
      // The mirror stays with the pillar; the handle goes with the door.
      sort(painted, door, shell, part !== main && swatch !== SILVER);
      if (part === main && corners.every((c) => c[1] > 0.3)) sort(lined(painted), door, shell);
    }
  }
  shell.take(cabin(plan));
  if (detailed) {
    const { solid, glass: domes } = carDetails(kind, plan, body, [
      ...glass.corners,
      ...pane.corners,
    ]);
    shell.take(solid);
    glass.take(domes);
  }
  // The door has a thickness: a trimmed inner panel with a pocket and a grab.
  const [hingeX, hingeZ] = plan.door.hinge;
  const { rear, edges: doorEdges } = plan.door;
  const card = new PlotGeometry();
  const middle = (rear + hingeZ) / 2;
  const long = hingeZ - rear - 0.05;
  const low = -doorEdges[2][2] + 0.05;
  const high = plan.cabin.dashY - 0.02;
  card.rolled([0.045, high - low, long], [hingeX - 0.1, (low + high) / 2, middle], '#4a4844', 0.02);
  card.rolled([0.06, 0.05, long * 0.6], [hingeX - 0.14, high - 0.16, middle], '#33322f', 0.02);
  door.take(card);

  const closed = new Skin();
  const windows = new Skin();
  for (const part of [shell, door]) for (const corner of part.corners) closed.corners.push(corner);
  windows.corners.push(...glass.corners, ...pane.corners);

  const about = [-hingeX, 0, -hingeZ] as const;
  return {
    plan,
    shell: shell.weld(`valley-${kind}-shell`),
    glass: glass.plain(`valley-${kind}-glass`),
    door: door.weld(`valley-${kind}-door`, about),
    pane: pane.plain(`valley-${kind}-pane`, about),
    far: coarse(whole.corners, 0.17).weld(`valley-${kind}-far`),
    closed: closed.weld(`valley-${kind}-closed`),
    windows: windows.plain(`valley-${kind}-windows`),
  };
}
