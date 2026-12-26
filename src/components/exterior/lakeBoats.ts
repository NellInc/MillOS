/**
 * The lake's two rowing boats and the boards of its two decks (finWater).
 *
 * The boats were boxes with a cone laid against one end. A rowing boat is a clinker
 * hull: five planks a side, each lapped over the one below, drawn from an upright
 * transom out to the beam and in again to the stem in one curve, with a painted rail,
 * two thwarts and a pair of oars that have blades. Local frame: z runs from the transom
 * at 0 to the stem, y 0 is the keel.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

type V3 = readonly [number, number, number];
const linear = (hex: string) => new THREE.Color(hex).toArray() as [number, number, number];

export interface RowingBoat {
  length: number;
  beam: number;
  depth: number;
  hull: string;
  rail: string;
  wood: string;
  /** Height of the bottom boards: they must lie above the water. */
  floor: number;
}

/** endWater: the hull is closed at the bow. ART endWater: always, when it is on for good. */
const CLOSED = artOn('endWater');
const FRAMES = [0, 0.14, 0.3, 0.46, 0.62, 0.76, 0.87, 0.95, 1] as const;
const PLANKS = 5;
/** How far one plank stands out over the next below. */
const LAP = 0.015;

/** Half the beam at `t` of the length: broad at the transom, one curve to the stem. */
export function boatHalfBeam(boat: Pick<RowingBoat, 'beam'>, t: number): number {
  const widest = 0.42;
  const f =
    t < widest
      ? 1 - 0.27 * ((widest - t) / widest) ** 2
      : Math.max(0, 1 - ((t - widest) / (1 - widest)) ** 2.3) ** 0.8;
  return (boat.beam / 2) * f;
}
const sheer = (boat: RowingBoat, t: number) =>
  boat.depth *
  (1 + 0.3 * Math.max(0, (t - 0.4) / 0.6) ** 2 + 0.1 * Math.max(0, (0.4 - t) / 0.4) ** 2);
const keel = (boat: RowingBoat, t: number) =>
  boat.depth *
  (0.5 * Math.max(0, (t - 0.72) / 0.28) ** 2.4 + 0.12 * Math.max(0, (0.25 - t) / 0.25) ** 2);

/** The hull's skin at `t` along and `u` from keel (0) to rail (1), `out` proud of it. */
function skin(boat: RowingBoat, side: number, t: number, u: number, out: number): V3 {
  const half = boatHalfBeam(boat, t);
  const [k, h] = [keel(boat, t), sheer(boat, t)];
  const a = (u * Math.PI) / 2;
  const x = half * Math.sin(a) ** 0.82;
  const y = k + (h - k) * (1 - Math.cos(a) ** 0.9);
  // The planks' own way out: to the side low down is down, high up is outward.
  const lean = out * Math.min(1, half / 0.08);
  return [side * (x + lean * Math.sin(a)), y - lean * Math.cos(a) * 0.8, t * boat.length];
}

export function createRowingBoat(boat: RowingBoat): THREE.BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const quad = (
    q: readonly [V3, V3, V3, V3],
    toward: V3,
    colour: readonly number[],
    tone = 1,
    top = tone
  ) => {
    const [a, b, d] = [q[0], q[1], q[2]];
    const cross = (i: V3, j: V3, k: V3): V3 => {
      const [ux, uy, uz] = [j[0] - i[0], j[1] - i[1], j[2] - i[2]];
      const [vx, vy, vz] = [k[0] - i[0], k[1] - i[1], k[2] - i[2]];
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    };
    let m = cross(a, b, d);
    if (Math.hypot(...m) < 1e-9) m = cross(q[0], q[2], q[3]);
    const l = Math.hypot(...m) || 1;
    const right = m[0] * toward[0] + m[1] * toward[1] + m[2] * toward[2] >= 0;
    const w = right ? 1 / l : -1 / l;
    for (const i of right ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      p.push(...q[i]);
      n.push(m[0] * w, m[1] * w, m[2] * w);
      const t = i < 2 ? tone : top;
      c.push(colour[0] * t, colour[1] * t, colour[2] * t);
    }
  };
  const [paint, rail, wood] = [linear(boat.hull), linear(boat.rail), linear(boat.wood)];
  for (const side of [-1, 1] as const)
    for (let i = 0; i < FRAMES.length - 1; i++) {
      const [t0, t1] = [FRAMES[i], FRAMES[i + 1]];
      for (let k = 0; k < PLANKS; k++) {
        const [u0, u1] = [k / PLANKS, (k + 1) / PLANKS];
        const at = (t: number, u: number, out: number) => skin(boat, side, t, u, out);
        const out: V3 = [side, -0.35, t0 > 0.7 ? 0.5 : 0];
        quad(
          [at(t0, u0, LAP), at(t1, u0, LAP), at(t1, u1, 0), at(t0, u1, 0)],
          out,
          paint,
          0.98 + 0.03 * (k % 2),
          k < PLANKS - 1 ? 0.66 : 0.9
        );
        // The lap: a plank's lower edge, and the line of shade it throws.
        if (k)
          quad(
            [at(t0, u0, LAP), at(t1, u0, LAP), at(t1, u0, 0), at(t0, u0, 0)],
            [0, -1, 0],
            paint,
            0.42
          );
      }
      // Inside, varnished, from the bottom boards up.
      // endWater: forward, where the keel climbs over the bottom boards, from the keel up; the
      // water showed there between the boards and the planks.
      for (const [u0, u1] of [
        ...(CLOSED && t1 > 0.6 ? ([[0.02, 0.34]] as const) : []),
        [0.34, 0.7],
        [0.7, 1],
      ] as const)
        quad(
          [
            skin(boat, side, Math.max(t0, 0.01), u0, -0.012),
            skin(boat, side, t1, u0, -0.012),
            skin(boat, side, t1, u1, -0.012),
            skin(boat, side, Math.max(t0, 0.01), u1, -0.012),
          ],
          [-side, 0.3, 0],
          wood,
          u0 < 0.3 ? 0.42 : u0 < 0.5 ? 0.62 : 0.8
        );
      // The rail: a painted strake outside, its top, and its edge within.
      const [a, b] = [skin(boat, side, t0, 1, 0.026), skin(boat, side, t1, 1, 0.026)];
      const [d, e] = [skin(boat, side, t0, 1, -0.03), skin(boat, side, t1, 1, -0.03)];
      const lift = ([x, y, z]: V3, dy: number): V3 => [x, y + dy, z];
      quad([lift(a, 0.018), lift(b, 0.018), lift(e, 0.018), lift(d, 0.018)], [0, 1, 0], rail, 1.08);
      quad(
        [lift(a, 0.018), lift(b, 0.018), lift(b, -0.04), lift(a, -0.04)],
        [side, 0, 0.01],
        rail,
        0.9
      );
      quad(
        [lift(d, 0.018), lift(e, 0.018), lift(e, -0.03), lift(d, -0.03)],
        [-side, 0, 0],
        rail,
        0.75
      );
      // A rib at every other frame.
      if (i % 2 === 1 && t0 < 0.9)
        for (const [u0, u1] of [
          [0.4, 0.7],
          [0.7, 0.98],
        ] as const) {
          const [f, g] = [skin(boat, side, t0, u0, -0.03), skin(boat, side, t0, u1, -0.03)];
          const fore = ([x, y, z]: V3, dz: number): V3 => [x, y, z + dz];
          quad(
            [fore(f, -0.02), fore(f, 0.02), fore(g, 0.02), fore(g, -0.02)],
            [-side, 0.3, 0],
            wood,
            0.98
          );
        }
    }
  // The transom, outside and in, in steps up its curve, with the rail along its top.
  // endWater: it stands a little proud of the planks, which it used to leave open at the corner.
  const steps = CLOSED ? [0, 0.12, 0.25, 0.4, 0.55, 0.75, 1] : [0, 0.25, 0.5, 0.75, 1];
  for (let k = 0; k < steps.length - 1; k++) {
    const row = (u: number, side: number, z: number): V3 => {
      const [x, y] = skin(boat, side, 0, u, CLOSED && z <= 0 ? LAP + 0.007 : 0);
      return [x, y, z];
    };
    const [u0, u1] = [steps[k], steps[k + 1]];
    quad([row(u0, -1, 0), row(u0, 1, 0), row(u1, 1, 0), row(u1, -1, 0)], [0, 0, -1], paint, 0.96);
    if (CLOSED)
      for (const side of [-1, 1] as const)
        quad(
          [
            row(u0, side, 0),
            row(u1, side, 0),
            skin(boat, side, 0.012, u1, -0.002),
            skin(boat, side, 0.012, u0, -0.002),
          ],
          [side, -0.4, 0],
          paint,
          0.8
        );
    if (k)
      quad(
        [row(u0, -0.97, 0.03), row(u0, 0.97, 0.03), row(u1, 0.97, 0.03), row(u1, -0.97, 0.03)],
        [0, 0, 1],
        wood,
        0.7
      );
  }
  const box = (size: V3, at: V3, colour: readonly number[], tone = 1, yaw = 0, roll = 0) => {
    const g = new THREE.BoxGeometry(...size)
      .rotateX(roll)
      .rotateY(yaw)
      .translate(...at)
      .toNonIndexed();
    p.push(...g.getAttribute('position').array);
    n.push(...g.getAttribute('normal').array);
    const corners = g.getAttribute('position').count;
    for (let i = 0; i < corners; i++) c.push(colour[0] * tone, colour[1] * tone, colour[2] * tone);
    g.dispose();
  };
  const [L, D] = [boat.length, boat.depth];
  const half = (t: number) => boatHalfBeam(boat, t);
  box([half(0) * 2 + 0.05, 0.05, 0.05], [0, sheer(boat, 0) + 0.002, 0.01], rail);
  // Bottom boards, with a dark bed under them as wide as the hull is at their height.
  const within = (t: number, y: number) => {
    const [k, h] = [keel(boat, t), sheer(boat, t)];
    if (y <= k) return 0;
    const a = Math.acos(Math.max(0, 1 - (y - k) / (h - k)) ** (1 / 0.9));
    return half(t) * Math.sin(a) ** 0.82 * 0.93;
  };
  for (let i = 0; i < FRAMES.length - 1; i++) {
    const [t0, t1] = [FRAMES[i], FRAMES[i + 1]];
    const [a, b, y] = [within(t0, boat.floor), within(t1, boat.floor), boat.floor - 0.012];
    quad(
      [
        [-a, y, t0 * L],
        [a, y, t0 * L],
        [b, y, t1 * L],
        [-b, y, t1 * L],
      ],
      [0, 1, 0],
      wood,
      0.3
    );
  }
  for (const x of [-0.2, 0, 0.2])
    box([0.185, 0.02, L * 0.56], [x * (boat.beam / 1.3), boat.floor, L * 0.37], wood, 0.66);
  // Two thwarts and the stern sheets, each as long as the boat is wide there.
  for (const [t, deep] of [
    [0.07, 0.34],
    [0.36, 0.23],
    [0.64, 0.21],
  ] as const)
    box(
      [
        2 * Math.min(...[-1, 1].map((e) => within(t + 0.01 + (e * deep) / 2 / L, D * 0.7))),
        0.028,
        deep,
      ],
      [0, D * 0.72, (t + 0.01) * L],
      wood,
      1.05
    );
  // The stem: a post from the keel to a little over the rail.
  box([0.045, D * 0.98, 0.05], [0, keel(boat, 0.97) + D * 0.42, L - 0.005], paint, 0.9, 0, -0.1);
  box([0.05, 0.05, 0.12], [0, sheer(boat, 1) + 0.012, L - 0.05], rail);
  // endWater: a breasthook, the small knee of wood that ties the two rails at the stem.
  if (CLOSED) {
    const y = (t: number) => sheer(boat, t) - 0.004;
    const knee = (t: number, side: number): V3 => [side * (half(t) - 0.012), y(t), t * L];
    quad([knee(0.88, -1), knee(0.88, 1), knee(0.95, 1), knee(0.95, -1)], [0, 1, 0], wood, 0.98);
    quad([knee(0.95, -1), knee(0.95, 1), knee(1, 1), knee(1, -1)], [0, 1, 0], wood, 0.92);
    const drop = ([x, h, z]: V3): V3 => [x, h - 0.035, z];
    const [l, r] = [knee(0.88, -1), knee(0.88, 1)];
    quad([l, r, drop(r), drop(l)], [0, 0, -1], wood, 0.6);
  }
  // The oars, laid along the thwarts with their blades forward, and their rowlocks.
  for (const side of [-1, 1] as const) {
    const yaw = side * 0.07;
    const y = D * 0.72 + 0.045;
    const x = side * boat.beam * 0.17;
    box([0.034, 0.034, L * 0.56], [x, y, L * 0.4], wood, 1.32, yaw);
    box([0.026, 0.028, 0.18], [x - Math.sin(yaw) * L * 0.31, y, L * 0.09], wood, 1.32, yaw);
    box([0.12, 0.014, 0.5], [x + Math.sin(yaw) * L * 0.35, y, L * 0.75], paint, 0.98, yaw);
    box(
      [0.02, 0.09, 0.055],
      [side * (half(0.5) + 0.004), sheer(boat, 0.5) + 0.05, L * 0.5],
      linear('#3b4146')
    );
  }
  const g = new THREE.BufferGeometry();
  g.name = 'rowing-boat';
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/** Boards that have stood out in the weather: silver, no two alike, one here and there new. */
const SILVER = ['#97938a', '#87837b', '#a5a198', '#7c7870', '#928d83', '#9b9282'] as const;
/** Width of a deck board and the gap beside it, metres. */
const BOARD = 0.142;
const GAP = 0.016;

/**
 * Narrow boards across a deck from `from` to `to` along local z, `wide` metres long,
 * over a dark bed that shows in the gaps. `y` is the boards' middle.
 */
export function deckBoards(
  add: (geometry: THREE.BufferGeometry, colour: string) => void,
  from: number,
  to: number,
  y: number,
  wide: number
) {
  const count = Math.round((to - from) / (BOARD + GAP));
  const pitch = (to - from) / count;
  add(
    // Its top is a centimetre under the boards': from any side a gap is seen dark.
    new THREE.BoxGeometry(wide - 0.05, 0.05, to - from - 0.03).translate(
      0,
      y - 0.011,
      (from + to) / 2
    ),
    '#1b1712'
  );
  for (let i = 0; i < count; i++) {
    const v = Math.sin(i * 12.9898 + from * 7.3) * 43758.5453;
    const r = v - Math.floor(v);
    // Sawn by hand: a finger's breadth longer or shorter, a hair higher or lower.
    add(
      new THREE.BoxGeometry(wide + 0.036 * (r - 0.5), 0.05, pitch - GAP).translate(
        0.014 * (((r * 7) % 1) - 0.5),
        y + 0.004 * (((r * 13) % 1) - 0.5),
        from + pitch * (i + 0.5)
      ),
      SILVER[Math.floor(r * 5.999)]
    );
  }
}
