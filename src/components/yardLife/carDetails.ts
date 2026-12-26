/**
 * WHAT MAKES A CAR A CAR CLOSE BY (art entry D9): round headlamps with a bowl
 * behind the glass, tail lamps in three colours, wipers on their spindles, a
 * badge, a mirror, an exhaust. They replace the flat white and red squares of
 * the four car models and go into every car taken apart by `valleyCars.ts`:
 * the parked ones, the crew's and those on the road.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { CarKind, CarPlan } from './valleyCars';

/** Position, normal and whatever follows, as `valleyCars.ts` keeps a corner. */
type Spot = readonly number[];

interface Fittings {
  /** Middle of the right headlamp and its radius. */
  readonly head: readonly [x: number, y: number, radius: number];
  /** Middle of the right tail lamp, half width, half height. */
  readonly tail: readonly [x: number, y: number, w: number, h: number];
  /** Where the badge sits on the nose, and on the tail. */
  readonly badge: readonly [front: number, rear: number];
  readonly rearWiper: boolean;
  readonly exhaust: readonly [x: number, y: number, z: number];
}
export const CAR_FITTINGS: Readonly<Record<CarKind, Fittings>> = {
  sedan: {
    head: [0.55, 0.475, 0.088],
    tail: [0.56, 0.475, 0.12, 0.062],
    badge: [0.6, 0.5],
    rearWiper: false,
    exhaust: [-0.42, 0.13, -0.6],
  },
  hatchback: {
    head: [0.475, 0.6, 0.08],
    tail: [0.535, 0.655, 0.058, 0.115],
    badge: [0.61, 0.62],
    rearWiper: true,
    exhaust: [-0.36, 0.19, -0.55],
  },
  suv: {
    head: [0.55, 0.64, 0.1],
    tail: [0.615, 0.65, 0.068, 0.14],
    badge: [0.775, 0.66],
    rearWiper: true,
    exhaust: [-0.44, 0.19, -0.7],
  },
  pickup: {
    head: [0.56, 0.55, 0.09],
    tail: [0.665, 0.52, 0.06, 0.12],
    badge: [0.655, 0.6],
    rearWiper: false,
    exhaust: [-0.46, 0.17, -0.68],
  },
};

const CHROME = '#c3c8c9';
const RUBBER = '#1b1c1c';

/** The farthest point of a skin toward `sign` z at (x, y), or null where there is none. */
function reach(corners: readonly Spot[], x: number, y: number, sign: 1 | -1): number | null {
  let best: number | null = null;
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const [a, b, c] = [corners[i], corners[i + 1], corners[i + 2]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
    const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
    if (v < 0 || w < 0 || v + w > 1) continue;
    const z = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w;
    if (best === null || z * sign > best * sign) best = z;
  }
  return best;
}

/** A turned shape about z, its open side toward `sign` z. */
const turned = (profile: readonly (readonly [number, number])[], sign: 1 | -1, around = 20) => {
  const g = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    around
  ).rotateX(Math.PI / 2);
  return sign > 0 ? g : g.rotateY(Math.PI);
};

/**
 * Everything opaque goes in `solid`, the lamps' glass in `glass`. `body` and `panes`
 * are the car's own skin and windows: the fittings are seated on them where they are.
 */
export function carDetails(
  kind: CarKind,
  plan: CarPlan,
  body: readonly Spot[],
  panes: readonly Spot[]
): { solid: PlotGeometry; glass: PlotGeometry } {
  const g = new PlotGeometry();
  const glass = new PlotGeometry();
  const { head, tail, badge, rearWiper, exhaust } = CAR_FITTINGS[kind];

  // Headlamps: a chrome ring, a bowl that darkens to its middle, a bulb, domed glass.
  const [hx, hy, r] = head;
  for (const side of [1, -1]) {
    const x = side * hx;
    // The nose curves away: the ring stands on its highest point and reaches back to the lowest.
    const seat = Math.max(
      ...[0, 1, 2, 3].map((k) => {
        const a = (k * Math.PI) / 2;
        return reach(body, x + Math.cos(a) * r, hy + Math.sin(a) * r, 1) ?? -9;
      }),
      reach(body, x, hy, 1) ?? -9
    );
    const at = [x, hy, seat] as const;
    g.add(
      turned(
        [
          [r * 1.13, -0.07],
          [r * 1.13, 0.004],
          [r * 1.06, 0.018],
          [r * 0.94, 0.018],
          [r * 0.9, 0.006],
        ],
        1
      ).translate(...at),
      CHROME
    );
    g.add(
      turned(
        [
          [r * 0.92, 0.012],
          [r * 0.72, 0.005],
          [r * 0.4, 0.002],
          [0, 0.0015],
        ],
        1
      ).translate(...at),
      '#ffffff'
    );
    const bowl = g.parts[g.parts.length - 1].getAttribute('color');
    const spots = g.parts[g.parts.length - 1].getAttribute('position');
    for (let i = 0; i < bowl.count; i++) {
      const out = Math.hypot(spots.getX(i) - x, spots.getY(i) - hy) / r;
      // Silvered at the rim, dark in the depth, and the top in its own shade.
      const up = (spots.getY(i) - hy) / r;
      const v = 0.1 + 0.5 * out * out - 0.16 * up;
      bowl.setXYZ(i, v, v * 1.03, v * 1.05);
    }
    g.add(new THREE.SphereGeometry(r * 0.24, 10, 6).translate(x, hy, seat + 0.004), '#efe6cf');
    glass.add(
      turned(
        [
          [r * 0.95, 0.014],
          [r * 0.7, 0.026],
          [r * 0.36, 0.033],
          [0, 0.035],
        ],
        1,
        16
      ).translate(...at),
      '#ffffff'
    );
    // The flasher, a small amber glass beside it.
    const fx = side * (hx + r * 1.13 + 0.045);
    const fz = reach(body, fx, hy, 1) ?? seat;
    g.rolled([0.052, r * 1.25, 0.05], [fx, hy, fz - 0.013], '#c97a22', 0.014);
  }

  // Tail lamps: a dark tray with amber, red and white glass in it.
  const [tx, ty, tw, th] = tail;
  for (const side of [1, -1]) {
    const x = side * tx;
    const deepest = Math.min(
      ...[-1, 0, 1].flatMap((i) =>
        [-1, 1].map((j) => reach(body, x + i * tw * 0.8, ty + j * th * 0.8, -1) ?? 9)
      )
    );
    g.rolled([tw * 2, th * 2, 0.06], [x, ty, deepest + 0.018], '#26282a', 0.016);
    const long = th > tw;
    const [span, across] = long
      ? [th * 2 - 0.022, tw * 2 - 0.022]
      : [tw * 2 - 0.022, th * 2 - 0.022];
    let from = span / 2;
    for (const [share, colour] of [
      [0.27, '#d5862a'],
      [0.46, '#a81f19'],
      [0.27, '#d6d5cb'],
    ] as const) {
      const size = span * share;
      const middle = from - size / 2;
      from -= size;
      const z = deepest - 0.014;
      if (long) g.rolled([across, size - 0.005, 0.02], [x, ty + middle, z], colour, 0.008);
      else g.rolled([size - 0.005, across, 0.02], [x + side * middle, ty, z], colour, 0.008);
    }
  }

  // Wipers: spindle, arm and blade, parked along the foot of the glass.
  const lie = (x: number, y: number, sign: 1 | -1) => {
    const z = reach(panes, x, y, sign);
    return z === null ? null : ([x, y, z + sign * 0.012] as const);
  };
  /** The lowest glass over x. */
  const foot = (x: number, sign: 1 | -1) => {
    for (let y = plan.cabin.dashY - 0.12; y < plan.cabin.dashY + 0.5; y += 0.01)
      if (reach(panes, x, y, sign) !== null) return y;
    return null;
  };
  const wiper = (x: number, long: number, sign: 1 | -1) => {
    const low = foot(x, sign);
    const tip = low === null ? null : lie(x + long, low + 0.075, sign);
    const near = low === null ? null : lie(x + long * 0.08, low + 0.035, sign);
    const root = low === null ? null : lie(x, low + 0.006, sign);
    if (!tip || !near || !root) return;
    const middle = near.map((v, i) => (v + tip[i]) / 2) as [number, number, number];
    middle[2] += sign * 0.014;
    g.beam(near, tip, 0.011, RUBBER);
    g.beam(root, middle, 0.009, '#2c2e2f');
    g.add(
      new THREE.CylinderGeometry(0.014, 0.018, 0.026, 8)
        .rotateX(Math.PI / 2)
        .translate(root[0], root[1] - 0.012, root[2]),
      '#2c2e2f'
    );
  };
  const wide = plan.cabin.half * 0.72;
  wiper(0.02, wide, 1);
  wiper(-wide * 0.98, wide * 0.94, 1);
  if (rearWiper) wiper(0, wide * 0.72, -1);

  // The mirror inside the windscreen, on its stalk.
  for (let y = plan.cabin.dashY + 0.9; y > plan.cabin.dashY; y -= 0.02) {
    const z = reach(panes, 0, y, 1);
    if (z === null) continue;
    g.rolled([0.19, 0.058, 0.022], [0, y - 0.055, z - 0.05], '#242628', 0.01);
    g.beam([0, y - 0.045, z - 0.045], [0, y + 0.01, z - 0.012], 0.012, '#242628');
    break;
  }

  // A round badge on the nose, a bar of chrome letters on the tail.
  const [front, rear] = badge;
  const nose = reach(body, 0, front, 1);
  if (nose !== null) {
    g.add(
      new THREE.CylinderGeometry(0.036, 0.04, 0.014, 18)
        .rotateX(Math.PI / 2)
        .translate(0, front, nose + 0.004),
      CHROME
    );
    g.add(
      new THREE.CylinderGeometry(0.026, 0.026, 0.004, 16)
        .rotateX(Math.PI / 2)
        .translate(0, front, nose + 0.012),
      '#7f2b26'
    );
  }
  const back = reach(body, -0.27, rear, -1);
  if (back !== null)
    for (let i = 0; i < 5; i++)
      g.box([0.018, i % 2 ? 0.018 : 0.026, 0.008], [-0.21 - i * 0.026, rear, back - 0.003], CHROME);

  const [ex, ey, ez] = exhaust;
  g.add(
    new THREE.CylinderGeometry(0.024, 0.024, 0.2, 10, 1).rotateX(Math.PI / 2).translate(ex, ey, ez),
    '#6d6f6d'
  );
  g.add(
    new THREE.CircleGeometry(0.018, 10).rotateY(Math.PI).translate(ex, ey, ez - 0.1015),
    '#0f1010'
  );
  return { solid: g, glass };
}
