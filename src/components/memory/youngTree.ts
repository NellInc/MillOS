/**
 * The rowan by the gate, planted when the first programme was delivered (art entry
 * B25): its first four weeks as a staked whip, leaf by leaf, and its bed. Later it
 * is one of the valley's own rowans (`TreeStand`), which cannot be drawn this small.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** Days until the valley's own rowan takes over, at `ROWAN_FROM` of its full size. */
export const WHIP_DAYS = 28;
const ROWAN_FROM = 0.42;
/** A rowan's full height, metres (`KIND_SIZE.rowan`). */
const ROWAN_FULL = 7.1;
const MOST = 0.76;

/** Its height in metres so many days after planting: always growing, ever more slowly. */
export function treeHeight(days: number): number {
  if (days < WHIP_DAYS)
    return 1.75 + (ROWAN_FULL * ROWAN_FROM - 1.75) * (Math.max(0, days) / WHIP_DAYS) ** 0.85;
  return ROWAN_FULL * (MOST - (MOST - ROWAN_FROM) * Math.exp(-(days - WHIP_DAYS) / 60));
}

/** Its scale once it is one of the valley's rowans. */
export function rowanScale(days: number): { up: number; out: number } {
  const up = treeHeight(days) / ROWAN_FULL;
  // Slender while it is young: at one scale all round it would come with an old tree's trunk.
  // Never wider than leaves the fingerpost beside it its arms to read (`marks.test.ts`).
  return { up, out: Math.min(0.38, up * (0.6 + (0.35 * (up - ROWAN_FROM)) / (MOST - ROWAN_FROM))) };
}

const hash = (n: number) => {
  const s = Math.sin(n * 91.7 + 3.1) * 24634.6345;
  return s - Math.floor(s);
};
const UP = new THREE.Vector3(0, 1, 0);

export interface LeafLook {
  /** Share of the leaves still on, and how far those have turned. */
  density: number;
  turn: number;
}
export const FULL_LEAF: LeafLook = { density: 1, turn: 0 };

const GREEN = ['#567a38', '#668b42', '#759749', '#4d6f33'].map((c) => new THREE.Color(c));
const TURNED = ['#a5432a', '#c07a35', '#8f3626', '#b9923f'].map((c) => new THREE.Color(c));

/** The whip itself: stem, side shoots and feathered leaves. Drawn from both sides. */
export function buildWhip(days: number, look: LeafLook = FULL_LEAF): THREE.BufferGeometry {
  const height = treeHeight(Math.min(days, WHIP_DAYS));
  const age = Math.min(1, Math.max(0, days) / WHIP_DAYS);
  const at: number[] = [],
    normal: number[] = [],
    colour: number[] = [],
    faces: number[] = [];
  const point = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, k = 1) => {
    at.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    colour.push(c.r * k, c.g * k, c.b * k);
    return at.length / 3 - 1;
  };
  const bark = new THREE.Color('#75766a'),
    shoot = new THREE.Color('#6d5746');

  /** A round tapering stem along a curve. */
  const stem = (way: THREE.Curve<THREE.Vector3>, from: number, to: number, c: THREE.Color) => {
    const rings = 7,
      sides = from > 0.012 ? 7 : 4;
    const frames = way.computeFrenetFrames(rings);
    const p = new THREE.Vector3(),
      n = new THREE.Vector3();
    const first = at.length / 3;
    for (let i = 0; i <= rings; i++) {
      way.getPointAt(i / rings, p);
      const r = from + (to - from) * (i / rings);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        n.copy(frames.normals[i])
          .multiplyScalar(Math.cos(a))
          .addScaledVector(frames.binormals[i], Math.sin(a));
        point(p.clone().addScaledVector(n, r), n, c, 0.86 + 0.2 * hash(i * 3.3 + s));
      }
      if (i === 0) continue;
      for (let s = 0; s < sides; s++) {
        const [a, b] = [first + (i - 1) * sides + s, first + (i - 1) * sides + ((s + 1) % sides)];
        faces.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
  };

  /** One feathered leaf: a drooping rib with leaflets in pairs and one at its end. */
  const leaf = (root: THREE.Vector3, out: THREE.Vector3, long: number, seed: number) => {
    if (hash(seed * 1.9 + 0.7) > look.density) return;
    const c = GREEN[Math.floor(hash(seed) * 4)].clone();
    const turned = Math.min(1, Math.max(0, look.turn * 1.6 - 0.6 * hash(seed * 2.7)));
    c.lerp(TURNED[Math.floor(hash(seed * 3.7) * 4)], turned);
    // Each hangs at its own roll, or the whole tree would be edge on from the path.
    const side = new THREE.Vector3()
      .crossVectors(out, UP)
      .normalize()
      .applyAxisAngle(out, (hash(seed * 4.3) - 0.5) * 2.2);
    const lift = new THREE.Vector3().crossVectors(side, out).normalize();
    const along = (v: number) =>
      root
        .clone()
        .addScaledVector(out, long * v)
        .addScaledVector(UP, -0.62 * long * v * v);
    const blade = (base: THREE.Vector3, way: THREE.Vector3, size: number, k: number) => {
      // A folded lance: two flat halves, a shade apart, so that it has a midrib.
      const flat = new THREE.Vector3().crossVectors(way, lift).normalize();
      const tip = base.clone().addScaledVector(way, size);
      const belly = base.clone().addScaledVector(way, size * 0.45);
      for (const s of [-1, 1]) {
        const edge = belly
          .clone()
          .addScaledVector(flat, s * size * 0.2)
          .addScaledVector(lift, size * 0.05);
        const n = lift
          .clone()
          .addScaledVector(flat, -s * 0.35)
          .normalize();
        const shade = k * (s < 0 ? 0.9 : 1.08);
        faces.push(
          point(base, n, c, shade * 0.85),
          point(edge, n, c, shade),
          point(tip, n, c, shade)
        );
      }
    };
    const pairs = 5;
    for (let i = 0; i < pairs; i++) {
      const v = 0.28 + (i / pairs) * 0.62;
      const size = long * (0.42 - 0.14 * Math.abs(v - 0.55));
      for (const s of [-1, 1])
        blade(
          along(v),
          side
            .clone()
            .multiplyScalar(s)
            .addScaledVector(out, 0.55)
            .addScaledVector(UP, -0.12)
            .normalize(),
          size,
          0.88 + 0.24 * hash(seed + i * 5.1 + s)
        );
    }
    blade(along(0.92), out.clone().addScaledVector(UP, -0.55).normalize(), long * 0.32, 1);
  };

  const bend = 0.035;
  const trunk = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.02, 0),
    new THREE.Vector3(bend, height * 0.35, -bend * 0.4),
    new THREE.Vector3(-bend * 0.3, height * 0.7, bend * 0.5),
    new THREE.Vector3(bend * 0.6, height * 0.97, 0),
  ]);
  stem(trunk, 0.016 + 0.012 * age, 0.004, bark);
  // The shoots spiral up the stem, longest a third of the way from the top.
  const shoots = Math.round(8 + 7 * age);
  const start = 0.4 - 0.05 * age;
  let seed = 1;
  for (let i = 0; i < shoots; i++) {
    const v = start + ((i + 0.5) / shoots) * (0.97 - start);
    const root = trunk.getPointAt(v);
    const turn = i * 2.4 + hash(i) * 0.5;
    const long = (0.3 + 0.36 * age) * (1.15 - 0.85 * v) * (0.85 + 0.3 * hash(i * 1.3)) * 1.5;
    const out = new THREE.Vector3(Math.cos(turn), 0.95, Math.sin(turn)).normalize();
    const tip = root
      .clone()
      .addScaledVector(out, long)
      .addScaledVector(UP, 0.12 * long);
    const middle = root
      .clone()
      .addScaledVector(out, long * 0.5)
      .addScaledVector(UP, -0.04 * long);
    const way = new THREE.CatmullRomCurve3([root, middle, tip]);
    stem(way, 0.006 + 0.004 * age, 0.002, shoot);
    const leaves = Math.round(4 + 3 * age);
    for (let k = 0; k < leaves; k++) {
      const u = 0.3 + ((k + 0.7) / leaves) * 0.68;
      const around =
        turn + (k % 2 ? 1 : -1) * (0.7 + 0.5 * hash(seed)) * (k === leaves - 1 ? 0.2 : 1);
      const face = new THREE.Vector3(
        Math.cos(around),
        0.25 + 0.4 * hash(seed * 1.7),
        Math.sin(around)
      ).normalize();
      leaf(way.getPointAt(Math.min(1, u)), face, 0.23 + 0.07 * hash(seed * 2.1), seed++);
    }
  }
  // A tuft at the very top.
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + 0.4;
    leaf(
      trunk.getPointAt(1),
      new THREE.Vector3(Math.cos(a), 0.9, Math.sin(a)).normalize(),
      0.24,
      seed++
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.setIndex(faces);
  g.computeBoundingSphere();
  return g;
}

/** The bed: a round of dug earth in a ring of old bricks. */
export const BED_RADIUS = 0.62;

/**
 * What is round it: the bed, a stake with its strap while it needs one, and in the
 * first days the watering can somebody left.
 */
export function buildTreeCare(days: number): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const bricks = 19;
  const clay = ['#8d4a35', '#a05a40', '#7c4030', '#96533c', '#a8674b'];
  for (let i = 0; i < bricks; i++) {
    const a = (i / bricks) * Math.PI * 2;
    const r = BED_RADIUS;
    const brick = new PlotGeometry();
    brick.rolled(
      [0.186, 0.11, 0.1],
      [0, 0, 0],
      clay[Math.floor(hash(i * 1.7) * clay.length)],
      0.008
    );
    g.parts.push(
      brick
        .finish({ keepIndices: true })
        .rotateX((hash(i * 2.9) - 0.5) * 0.1)
        .rotateY(-a + Math.PI / 2 + (hash(i) - 0.5) * 0.07)
        .translate(Math.cos(a) * r, 0.038 + hash(i * 3.1) * 0.01, Math.sin(a) * r)
    );
  }
  // Dug earth, higher round the stem, darker where it was watered.
  const rings: number[] = [],
    shade: number[] = [],
    index: number[] = [];
  const dry = new THREE.Color('#5c4a38'),
    wet = new THREE.Color('#33271d');
  const around = 20,
    steps = [0.02, 0.16, 0.32, 0.46, BED_RADIUS - 0.045];
  steps.forEach((r, ring) => {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      const rough = hash(ring * 17 + i * 1.3);
      rings.push(
        Math.cos(a) * r,
        0.034 + 0.05 * Math.exp(-((r / 0.24) ** 2)) + rough * 0.018,
        Math.sin(a) * r
      );
      const c = wet.clone().lerp(dry, Math.min(1, r / 0.5) * 0.7 + rough * 0.3);
      shade.push(c.r, c.g, c.b);
      if (ring === 0) continue;
      const [p, q] = [(ring - 1) * around + i, (ring - 1) * around + ((i + 1) % around)];
      index.push(p, q, q + around, p, q + around, p + around);
    }
  });
  const soil = new THREE.BufferGeometry();
  soil.setAttribute('position', new THREE.Float32BufferAttribute(rings, 3));
  soil.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((rings.length / 3) * 2), 2));
  soil.setIndex(index);
  soil.computeVertexNormals();
  g.add(soil, '#ffffff');
  soil.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));

  if (days < WHIP_DAYS + 12) {
    // A round chestnut stake driven at a lean, sawn at the top, and its strap.
    const top = 1.16;
    const stake = new THREE.CylinderGeometry(0.026, 0.031, top + 0.05, 9, 1).translate(
      0,
      (top + 0.05) / 2 - 0.05,
      0
    );
    g.add(stake.rotateZ(0.045).translate(0.155, 0, 0.03), '#a98a62');
    g.add(
      new THREE.TorusGeometry(0.052, 0.011, 5, 12)
        .scale(1.55, 1, 1.9)
        .rotateX(Math.PI / 2)
        .translate(0.055, 0.98, 0.012),
      '#2a2b2b'
    );
  }
  if (days < 3) {
    // Galvanised can: body, spout with its rose, and one looped handle.
    const can = new PlotGeometry();
    const zinc = '#9aa3a5';
    can.add(new THREE.CylinderGeometry(0.1, 0.112, 0.24, 14, 1).translate(0, 0.12, 0), zinc);
    can.add(new THREE.CylinderGeometry(0.086, 0.086, 0.004, 14).translate(0, 0.2405, 0), '#22282a');
    for (const y of [0.03, 0.2])
      can.add(
        new THREE.TorusGeometry(0.109 - y * 0.03, 0.006, 4, 14)
          .rotateX(Math.PI / 2)
          .translate(0, y, 0),
        '#b4bcbd'
      );
    can.beam([0.1, 0.06, 0], [0.33, 0.29, 0], 0.026, zinc);
    can.add(
      new THREE.CylinderGeometry(0.045, 0.018, 0.05, 10).rotateZ(-0.78).translate(0.345, 0.305, 0),
      '#b08d4a'
    );
    can.add(
      new THREE.TorusGeometry(0.115, 0.009, 5, 14, Math.PI * 1.05)
        .rotateZ(0.5)
        .translate(-0.035, 0.2, 0),
      zinc
    );
    g.parts.push(can.finish().rotateY(2.5).translate(-0.62, 0, 0.72));
  }
  const parts = g.parts.map((part) => (part.index ? part.toNonIndexed() : part));
  g.parts = parts;
  return g.finish();
}
