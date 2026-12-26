/**
 * HAY IN A RACK (art report G10).
 *
 * One rough heap that rests on the tray from end to end, sags where it has been
 * eaten into, and leans out against the bars as the V of the rack widens. Loose
 * stalks lie over it, poke through between the bars and hang over the top rail.
 *
 * It was three to five smooth balls in each rack. All three racks of the farm use
 * this heap, in their own sizes, and it joins their plot's one mesh.
 */
import * as THREE from 'three';

export interface HayRack {
  /** The rack's middle, on the ground, and how it is turned. */
  at: readonly [x: number, z: number];
  yaw: number;
  /** Clear length inside the end posts. */
  length: number;
  /** The tray's top and the top rail's middle. */
  trayY: number;
  railY: number;
  /** Half the clear width at the tray and at the rail, to the middle of the bars. */
  trayHalf: number;
  railHalf: number;
  /** Middles of the bars along the rack. */
  bars: readonly number[];
  seed: number;
}

/** Cured meadow hay: a little greener than straw, and never one colour. */
const HAY = ['#d0ad58', '#b99a48', '#e0c274', '#a59046', '#ecd28a'].map((h) => new THREE.Color(h));
const STATIONS = 16;
const RIB = 10;

function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    let t = Math.imul(s ^ (s >>> 13), 0x297a2d39);
    t ^= t >>> 16;
    return (t >>> 0) / 4294967296;
  };
}

/** How high the heap stands `t` along the rack (-1 to 1), above the tray, in metres. */
export function hayHeight(rack: HayRack, t: number): number {
  const full = rack.railY - rack.trayY;
  const p = rack.seed * 1.7;
  const lumps =
    0.86 + 0.13 * Math.sin(t * 3.1 + p) + 0.07 * Math.sin(t * 8.3 + p * 2.1) - 0.05 * t * t;
  // Eaten into from one side of the middle.
  const bite = 0.27 * Math.exp(-(((t - 0.34 * Math.sin(p)) / 0.2) ** 2));
  // It rounds off at the ends, and still covers the tray there.
  const end = Math.max(0.09, Math.sqrt(1 - Math.max(0, (Math.abs(t) - 0.52) / 0.48) ** 2));
  return full * (lumps - bite) * end;
}

/** Closer steps towards the ends, where the heap comes down to the tray. */
const endwise = (u: number) => Math.sin((u * Math.PI) / 2);

/** The rack's clear half width at a height. */
const halfAt = (rack: HayRack, y: number) =>
  THREE.MathUtils.lerp(
    rack.trayHalf,
    rack.railHalf,
    THREE.MathUtils.clamp((y - rack.trayY) / (rack.railY - rack.trayY), 0, 1.15)
  );

/** A point of the heap's skin: `t` along it, `round` from one foot (0) over the top to the other (1). */
function skin(rack: HayRack, t: number, round: number, out: THREE.Vector3): THREE.Vector3 {
  const a = round * Math.PI;
  const up = Math.sin(a) ** 0.62;
  const y = rack.trayY + hayHeight(rack, t) * up;
  const across = -Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8;
  return out.set((t * rack.length) / 2, y, across * (halfAt(rack, y) - 0.03));
}

export function createHayHeap(rack: HayRack): THREE.BufferGeometry {
  const rand = random(rack.seed * 7919 + 17);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const paint = new THREE.Color();
  const corner = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, shade: number) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(c.r * shade, c.g * shade, c.b * shade);
    uvs.push(p.x * 2, p.z * 2 + p.y);
  };
  /** The way the skin faces, from its neighbours. */
  const [e0, e1, e2, e3] = Array.from({ length: 4 }, () => new THREE.Vector3());
  const facing = (t: number, round: number) => {
    skin(rack, Math.min(1, t + 0.03), round, e0).sub(skin(rack, Math.max(-1, t - 0.03), round, e1));
    skin(rack, t, Math.min(1, round + 0.03), e2).sub(skin(rack, t, Math.max(0, round - 0.03), e3));
    return new THREE.Vector3().crossVectors(e2, e0).normalize();
  };
  const shadeOf = (p: THREE.Vector3) =>
    0.42 +
    0.58 * THREE.MathUtils.smoothstep((p.y - rack.trayY) / (rack.railY - rack.trayY), 0, 0.7);

  // The body, soft and in shadow: what shows between the stalks that cover it.
  const grid: { p: THREE.Vector3; n: THREE.Vector3; c: THREE.Color }[][] = [];
  for (let i = 0; i <= STATIONS; i++) {
    const t = endwise(-1 + (2 * i) / STATIONS);
    grid.push(
      Array.from({ length: RIB + 1 }, (_, j) => {
        const n = facing(t, j / RIB);
        const p = skin(rack, t, j / RIB, new THREE.Vector3());
        if (j > 0 && j < RIB) p.addScaledVector(n, (rand() - 0.6) * 0.024);
        n.x += (rand() - 0.5) * 0.5;
        n.y += (rand() - 0.5) * 0.3;
        return {
          p,
          n: n.normalize(),
          c: HAY[Math.floor(rand() * 4)].clone().multiplyScalar(0.76 * shadeOf(p)),
        };
      })
    );
  }
  type Knot = (typeof grid)[number][number];
  const facet = (...knots: Knot[]) => knots.forEach((k) => corner(k.p, k.n, k.c, 1));
  for (let i = 0; i < STATIONS; i++)
    for (let j = 0; j < RIB; j++) {
      const [a, b, c, d] = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      facet(a, b, c);
      facet(a, c, d);
    }
  // Its two ends, closed down to the tray.
  for (const end of [0, STATIONS]) {
    const n = new THREE.Vector3(end ? 1 : -1, 0.25, 0).normalize();
    const row = grid[end].map((k) => ({ ...k, n }));
    const foot = { p: new THREE.Vector3(row[0].p.x, rack.trayY, 0), n, c: row[0].c };
    for (let j = 0; j < RIB; j++)
      if (end) facet(foot, row[j + 1], row[j]);
      else facet(foot, row[j], row[j + 1]);
  }

  // Stalks lie over it like thatch that nobody combed: flat blades, faces outward.
  const side = new THREE.Vector3();
  const lift = new THREE.Vector3();
  const along = new THREE.Vector3();
  const area = rack.length * (rack.railY - rack.trayY + rack.railHalf);
  const lying = Math.round(640 * area);
  for (let i = 0; i < lying; i++) {
    const u = rand() * 2 - 1;
    const t = THREE.MathUtils.lerp(u, endwise(u), 0.35);
    const round = 0.03 + rand() * 0.94;
    const turn = (rand() - 0.5) * 3 + (rand() < 0.3 ? 0.9 : 0);
    const long = 0.09 + rand() * 0.2;
    const width = 0.0035 + rand() * 0.004;
    const proud = 0.004 + rand() * 0.014;
    const curl = rand() < 0.25 ? 0.03 * rand() : 0.004;
    paint.copy(HAY[Math.floor(rand() * HAY.length)]).multiplyScalar(0.82 + rand() * 0.24);
    // A short one is straight; a long one bends over the heap.
    const knots = (long < 0.18 ? [-0.5, 0.5] : [-0.5, 0, 0.5]).map((f) => {
      const at = THREE.MathUtils.clamp(t + (Math.cos(turn) * long * f * 2) / rack.length, -1, 1);
      const over = THREE.MathUtils.clamp(round + (Math.sin(turn) * long * f) / 1.1, 0.02, 0.98);
      const n = facing(at, over);
      const p = skin(rack, at, over, new THREE.Vector3());
      p.addScaledVector(n, proud + (f > 0 ? curl : 0));
      // Never below the tray's boards.
      p.y = Math.max(p.y, rack.trayY + 0.008);
      return { p, n };
    });
    along.subVectors(knots[knots.length - 1].p, knots[0].p).normalize();
    const rim = knots.map(({ p, n }, k) => {
      side.crossVectors(along, n).normalize();
      const w = width * (k === knots.length - 1 ? 0.5 : 1);
      // A little of the sky and of its neighbours in each blade's light.
      const light = n
        .clone()
        .addScaledVector(side, (i % 3) * 0.35 - 0.35)
        .normalize();
      return {
        a: p.clone().addScaledVector(side, w),
        b: p.clone().addScaledVector(side, -w),
        light,
        shade: shadeOf(p),
      };
    });
    for (let k = 0; k + 1 < rim.length; k++) {
      const [q, r] = [rim[k], rim[k + 1]];
      corner(q.a, q.light, paint, q.shade);
      corner(r.a, r.light, paint, r.shade);
      corner(r.b, r.light, paint, r.shade);
      corner(q.a, q.light, paint, q.shade);
      corner(r.b, r.light, paint, r.shade);
      corner(q.b, q.light, paint, q.shade);
    }
  }

  // A stalk in the open: a bent three-sided straw through the given points.
  const stalk = (points: readonly THREE.Vector3[], width: number, colour: THREE.Color) => {
    along.subVectors(points[points.length - 1], points[0]).normalize();
    side.set(-along.z, 0.02, along.x).normalize();
    lift.crossVectors(side, along).normalize();
    if (lift.y < 0) lift.negate();
    const ring = (k: number) => {
      const w = width * (k === points.length - 1 ? 0.45 : 1);
      return [0, 1, 2].map((n) => {
        const a = (n * Math.PI * 2) / 3 + Math.PI / 2;
        const out = new THREE.Vector3()
          .addScaledVector(side, Math.cos(a))
          .addScaledVector(lift, Math.sin(a));
        return { p: points[k].clone().addScaledVector(out, w), n: out };
      });
    };
    for (let k = 0; k + 1 < points.length; k++) {
      const [from, to] = [ring(k), ring(k + 1)];
      for (let n = 0; n < 3; n++) {
        const m = (n + 1) % 3;
        for (const q of [from[n], to[m], to[n], from[n], from[m], to[m]])
          corner(q.p, q.n, colour, 1);
      }
    }
  };
  const tone = () => HAY[Math.floor(rand() * HAY.length)];
  const p0 = new THREE.Vector3();

  // Out between the bars, and down under their own weight.
  const gaps = rack.bars.slice(1).map((x, i) => [rack.bars[i], x] as const);
  for (const [from, to] of gaps)
    for (const way of [-1, 1])
      for (let n = 0; n < 5; n++) {
        const x = THREE.MathUtils.lerp(from, to, 0.24 + rand() * 0.52);
        const t = THREE.MathUtils.clamp((2 * x) / rack.length, -1, 1);
        const y = rack.trayY + hayHeight(rack, t) * (0.16 + rand() * 0.6);
        const half = halfAt(rack, y);
        const reach = 0.05 + rand() * 0.11;
        p0.set(x + (rand() - 0.5) * 0.05, y, way * (half - 0.07));
        stalk(
          [
            p0.clone(),
            new THREE.Vector3(x, y + 0.012 * rand(), way * (half + reach * 0.45)),
            new THREE.Vector3(
              x + (rand() - 0.5) * 0.07,
              y - 0.03 - rand() * 0.09,
              way * (half + reach)
            ),
          ],
          0.004 + rand() * 0.002,
          tone()
        );
      }
  // Over the top rail, wherever the heap is as high as the rail.
  for (let i = 0; i < 40; i++) {
    const t = (rand() * 2 - 1) * 0.9;
    const way = rand() < 0.5 ? -1 : 1;
    const top = rack.trayY + hayHeight(rack, t);
    if (top < rack.railY - 0.16) continue;
    const x = (t * rack.length) / 2;
    const lean = (rand() - 0.5) * 0.16;
    stalk(
      [
        new THREE.Vector3(x, Math.min(top - 0.02, rack.railY + 0.02), way * (rack.railHalf - 0.13)),
        new THREE.Vector3(x + lean * 0.5, rack.railY + 0.042, way * (rack.railHalf + 0.005)),
        new THREE.Vector3(
          x + lean,
          rack.railY - 0.03 - rand() * 0.11,
          way * (rack.railHalf + 0.05 + rand() * 0.04)
        ),
      ],
      0.004 + rand() * 0.002,
      tone()
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry.rotateY(rack.yaw).translate(rack.at[0], 0, rack.at[1]);
}

const bars = (count: number, step: number) =>
  Array.from({ length: 2 * count + 1 }, (_, i) => (i - count) * step);

/** The crib by the barn, the covered feeder and the sheep's creep feeder, in farm metres. */
export const HAY_RACKS = {
  crib: {
    at: [0.8, 9.72],
    yaw: 0,
    length: 1.8,
    trayY: 0.54,
    railY: 1.12,
    trayHalf: 0.24,
    railHalf: 0.42,
    bars: bars(4, 0.22),
    seed: 3,
  },
  covered: {
    at: [11.35, 14.35],
    yaw: -0.22,
    length: 1.52,
    trayY: 0.605,
    railY: 1.18,
    trayHalf: 0.26,
    railHalf: 0.46,
    bars: bars(3, 0.23),
    seed: 5,
  },
  sheep: {
    at: [13.15, 5.25],
    yaw: 0.22,
    length: 1.24,
    trayY: 0.3725,
    railY: 0.88,
    trayHalf: 0.18,
    railHalf: 0.34,
    bars: bars(3, 0.2),
    seed: 8,
  },
} as const satisfies Record<string, HayRack>;
