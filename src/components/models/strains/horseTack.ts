import * as THREE from 'three';
import { sampleAmbientSequence } from '../../../simulation/ambientWorld';
import type { AnimalParts, Hold } from './animalParts';
import { mendNormals, type Skin } from './bodyShape';
import { SWATCH } from './coats';

/**
 * A mane that falls to one side, a forelock, a tail that hangs in locks, and a
 * leather head collar with brass rings (art entry G7). All of it is laid over
 * the delivered horse's own skin, whose saw-edged crest and flat tail are drawn
 * in to be the root that the hair grows from.
 */
const chance = (n: number) => sampleAmbientSequence(7300, n);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** The line the mane grows from: height over the ground, by how far forward. */
const CREST = [
  [-0.12, 1.36],
  [0, 1.39],
  [0.12, 1.43],
  [0.3, 1.485],
  [0.42, 1.545],
  [0.6, 1.59],
  [0.72, 1.66],
  [0.84, 1.69],
] as const;
/** The brow under the delivered forelock, which is a square block of hair on it. */
const BROW = [
  [0.84, 1.672],
  [0.87, 1.65],
  [0.9, 1.615],
  [0.93, 1.59],
  [0.966, 1.566],
  [0.984, 1.543],
  [1.005, 1.505],
] as const;
function along(line: readonly (readonly [number, number])[], z: number) {
  for (let n = 1; n < line.length; n += 1) {
    const [z0, y0] = line[n - 1],
      [z1, y1] = line[n];
    if (z <= z1 || n === line.length - 1) return lerp(y0, y1, clamp((z - z0) / (z1 - z0), 0, 1));
  }
  return line[0][1];
}
const crestAt = (z: number) => along(CREST, z);

/** The saw-edged crest becomes a low roll, and the tail's slab a dock under the hair. */
export function slimHair(skin: Skin, index: THREE.BufferAttribute) {
  const mane = new Set<number>();
  let first = -1;
  skin.points.forEach((p, v) => {
    if (first < 0 && skin.at[v] === v && p.y > 1.7 && p.z < 0.76) first = v;
  });
  if (first >= 0) {
    mane.add(first);
    for (const v of mane) for (const w of skin.near.get(v)!) mane.add(w);
  }
  const moved = new Set<number>();
  skin.points.forEach((p, v) => {
    if (mane.has(skin.at[v]) && mane.size < 700) {
      const root = crestAt(p.z);
      p.x *= 0.34;
      p.y = root - 0.012 + (p.y - root) * 0.3;
      moved.add(v);
    } else if (p.z > 0.84 && p.z < 1.006 && Math.abs(p.x) < 0.0765 && p.y > along(BROW, p.z)) {
      const brow = along(BROW, p.z);
      p.y = brow + (p.y - brow) * 0.15;
      moved.add(v);
    } else if (p.z < -1.02 && p.y < 1.12 && p.y > 0.3) {
      const free = 1 - smoothstep(p.y, 0.98, 1.12);
      p.x *= lerp(1, 0.22, free);
      p.z = Math.min(-1.022, lerp(p.z, -1.1, 0.6 * free));
      moved.add(v);
    }
  });
  mendNormals(skin, index, moved);
}

/** Reads places on the skin that lie between its points. */
function surfaceOf(skin: Skin, index: THREE.BufferAttribute) {
  const tris: THREE.Vector3[][] = [];
  for (let t = 0; t < index.count; t += 3) {
    const own = [0, 1, 2].map((n) => skin.points[index.getX(t + n)]);
    if (own.some((p) => p.z > -0.2 && p.y > 0.95)) tris.push(own);
  }
  return {
    /** How far out the skin lies on the left (+) or right (-) at this height and length. */
    out(y: number, z: number, side: 1 | -1) {
      let best = 0;
      for (const [a, b, c] of tris) {
        const area = (b.y - a.y) * (c.z - a.z) - (c.y - a.y) * (b.z - a.z);
        if (Math.abs(area) < 1e-10) continue;
        const wb = ((y - a.y) * (c.z - a.z) - (c.y - a.y) * (z - a.z)) / area,
          wc = ((b.y - a.y) * (z - a.z) - (y - a.y) * (b.z - a.z)) / area;
        if (wb < -0.01 || wc < -0.01 || wb + wc > 1.01) continue;
        best = Math.max(best, side * (a.x + (b.x - a.x) * wb + (c.x - a.x) * wc));
      }
      return best;
    },
    /** The height of the head's upper side on its middle line. */
    top(z: number) {
      let best = 0;
      for (const [a, b, c] of tris) {
        const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
        if (Math.abs(area) < 1e-10) continue;
        const wb = (-a.x * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area,
          wc = ((b.x - a.x) * (z - a.z) + a.x * (b.z - a.z)) / area;
        if (wb < -0.01 || wc < -0.01 || wb + wc > 1.01) continue;
        best = Math.max(best, a.y + (b.y - a.y) * wb + (c.y - a.y) * wc);
      }
      return best;
    },
    /** The skin's outline in a plane, one point for each of `steps` directions round its middle. */
    slice(on: THREE.Vector3, way: THREE.Vector3, steps: number) {
      const side = new THREE.Vector3(1, 0, 0),
        up = new THREE.Vector3().crossVectors(way, side).normalize();
      const far = new Float32Array(steps);
      const flat = new THREE.Vector3();
      for (const tri of tris) {
        const d = tri.map((p) => flat.subVectors(p, on).dot(way));
        for (let n = 0; n < 3; n += 1) {
          const [a, b] = [tri[n], tri[(n + 1) % 3]],
            [da, db] = [d[n], d[(n + 1) % 3]];
          const e = d[(n + 2) % 3];
          if (da * db >= 0) continue;
          // Walk the chord of this triangle, not its ends alone.
          const other = da * e < 0 ? [a, tri[(n + 2) % 3], da, e] : [b, tri[(n + 2) % 3], db, e];
          const p0 = a.clone().lerp(b, da / (da - db));
          const [f, g, df, dg] = other as [THREE.Vector3, THREE.Vector3, number, number];
          if (df * dg >= 0) continue;
          const p1 = f.clone().lerp(g, df / (df - dg));
          for (let s = 0; s <= 6; s += 1) {
            flat.lerpVectors(p0, p1, s / 6).sub(on);
            const [u, v] = [flat.dot(side), flat.dot(up)];
            const long = Math.hypot(u, v);
            if (long > 0.36) continue;
            const slot = Math.round(((Math.atan2(v, u) / (Math.PI * 2) + 1) % 1) * steps) % steps;
            far[slot] = Math.max(far[slot], long);
          }
        }
      }
      return Array.from(far, (r, k) => {
        let long = r;
        for (let n = 1; long === 0 && n < steps; n += 1)
          long = far[(k + n) % steps] || far[(k - n + steps) % steps];
        const turn = (k / steps) * Math.PI * 2;
        return on
          .clone()
          .addScaledVector(side, Math.cos(turn) * long)
          .addScaledVector(up, Math.sin(turn) * long);
      });
    },
  };
}

/**
 * One lock: a flat strand that swells and runs to a point. `flat` is the way
 * its broad side looks.
 */
function lock(
  parts: AnimalParts,
  path: readonly THREE.Vector3[],
  wide: number,
  flat: THREE.Vector3,
  swatch: number,
  hold: (p: THREE.Vector3) => Hold
) {
  const along = new THREE.Vector3(),
    across = new THREE.Vector3(),
    out = new THREE.Vector3(),
    p = new THREE.Vector3();
  const rows = path.map((at, n) => {
    along.subVectors(path[Math.min(path.length - 1, n + 1)], path[Math.max(0, n - 1)]).normalize();
    across.crossVectors(along, flat).normalize();
    out.crossVectors(across, along).normalize();
    if (out.dot(flat) < 0) out.negate();
    const t = n / (path.length - 1);
    const w = wide * Math.sin(Math.PI * (0.2 + 0.79 * t ** 0.8)) ** 0.8;
    const own = hold(at);
    const point = (u: number, v: number) =>
      parts.point(
        p
          .copy(at)
          .addScaledVector(across, u * w)
          .addScaledVector(out, v * w * 0.42),
        across
          .clone()
          .multiplyScalar(u)
          .addScaledVector(out, v * 1.1)
          .normalize(),
        swatch,
        own
      );
    return [point(1, 0), point(0.1, 1), point(-1, 0), point(0, -1)];
  });
  parts.sheet(rows, true);
}

/** A strap between two edges that both lie on the skin. */
function strap(
  parts: AnimalParts,
  low: readonly THREE.Vector3[],
  high: readonly THREE.Vector3[],
  outward: (k: number) => THREE.Vector3,
  closed: boolean,
  hold: (p: THREE.Vector3) => Hold
) {
  const p = new THREE.Vector3();
  const rows = low.map((a, k) => {
    const b = high[k],
      out = outward(k),
      side = new THREE.Vector3().subVectors(b, a).normalize(),
      own = hold(a);
    const edge = (from: THREE.Vector3, lift: number, n: THREE.Vector3) =>
      parts.point(p.copy(from).addScaledVector(out, lift), n, SWATCH.leather, own);
    return [
      edge(a, -0.004, side.clone().negate()),
      edge(a, 0.008, out.clone().addScaledVector(side, -0.5).normalize()),
      edge(b, 0.008, out.clone().addScaledVector(side, 0.5).normalize()),
      edge(b, -0.004, side),
    ];
  });
  if (closed) rows.push(rows[0]);
  parts.sheet(rows);
}

function ring(
  parts: AnimalParts,
  at: THREE.Vector3,
  face: THREE.Vector3,
  size: number,
  hold: Hold
) {
  const u = new THREE.Vector3(0, 1, 0).cross(face).normalize(),
    v = new THREE.Vector3().crossVectors(face, u);
  const rows = Array.from({ length: 12 }, (_, k) => {
    const turn = (k / 12) * Math.PI * 2;
    const out = u.clone().multiplyScalar(Math.cos(turn)).addScaledVector(v, Math.sin(turn));
    return Array.from({ length: 5 }, (_n, j) => {
      const round = (j / 5) * Math.PI * 2;
      const n = out.clone().multiplyScalar(Math.cos(round)).addScaledVector(face, Math.sin(round));
      const p = at
        .clone()
        .addScaledVector(out, size)
        .addScaledVector(n, size * 0.2);
      return parts.point(p, n, SWATCH.brass, hold);
    });
  });
  rows.push(rows[0]);
  parts.sheet(rows, true);
}

const HAIRS = [SWATCH.hair, SWATCH.hair, SWATCH.hairDark, SWATCH.hairLight, SWATCH.hair];

export function addHorseTack(
  parts: AnimalParts,
  skin: Skin,
  index: THREE.BufferAttribute,
  /** The joints that move the skin at the place nearest to this one. */
  like: (p: THREE.Vector3) => Hold
) {
  const surface = surfaceOf(skin, index);
  const head: Hold = [['head', 1]];
  // The mane, over the left side of the neck: two layers, the upper one shorter.
  const flat = new THREE.Vector3();
  for (let layer = 0; layer < 2; layer += 1) {
    const count = layer ? 27 : 34;
    for (let n = 0; n < count; n += 1) {
      const seed = layer * 100 + n;
      const t = (n + 0.5 + (chance(seed) - 0.5) * 0.7) / count;
      const z = lerp(-0.1, 0.79, t);
      const y = crestAt(z);
      const long =
        (layer ? 0.17 : 0.27) *
        (0.8 + 0.4 * chance(seed + 40)) *
        (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.18)));
      const back = 0.09 + 0.1 * chance(seed + 60);
      const path: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k += 1) {
        const u = k / 6;
        const down = y + 0.012 - long * u ** 1.35;
        const at = z - back * u * u + 0.012 * Math.sin(u * 5 + seed);
        const lie = surface.out(Math.min(down, y - 0.03), at, 1);
        path.push(
          new THREE.Vector3(
            lerp(-0.012, Math.max(0.03, lie) + 0.014 + layer * 0.008, smoothstep(u, 0, 0.3)),
            down + 0.022 * Math.sin(Math.PI * Math.min(1, u * 2.4)),
            at
          )
        );
      }
      lock(parts, path, layer ? 0.021 : 0.025, flat.set(1, 0.45, 0), HAIRS[seed % 5], (p) =>
        like(p)
      );
    }
  }
  // The forelock, between the ears and down over the brow, a little to one side.
  for (let n = 0; n < 11; n += 1) {
    const x = (n - 5) * 0.013;
    const long = 0.15 + 0.07 * chance(n + 300) + 0.03 * Math.cos((n - 5) * 0.4);
    const path = Array.from({ length: 8 }, (_, k) => {
      const u = k / 7;
      const z = 0.79 + long * u;
      return new THREE.Vector3(
        x * (1 + 0.05 * u) + 0.012 * u * u + 0.006 * Math.sin(u * 5 + n),
        surface.top(z) + 0.012 + (n % 2) * 0.006 + 0.01 * Math.sin(Math.PI * u),
        z
      );
    });
    lock(parts, path, 0.017, flat.set(0, 0.8, 0.6), HAIRS[(n * 2) % 5], () => head);
  }
  // The tail: locks from all round the dock, the outer ones shorter.
  const free = (p: THREE.Vector3): Hold => {
    const loose = 1 - smoothstep(p.y, 1.02, 1.16),
      low = 1 - smoothstep(p.y, 0.66, 0.88);
    return [
      ['body', 1 - loose],
      ['sway-1', loose * (1 - low)],
      ['sway-2', loose * low],
    ];
  };
  for (let n = 0; n < 30; n += 1) {
    const turn = (n * 2.399963) % (Math.PI * 2);
    const from = 1.17 - 0.24 * (n / 30) * (0.6 + 0.4 * chance(n + 400));
    const tip = 0.3 + 0.2 * chance(n + 440) + 0.12 * (n / 30);
    const out = 0.045 + 0.05 * chance(n + 480);
    const path = Array.from({ length: 8 }, (_, k) => {
      const u = k / 7;
      const swell = 0.35 + 0.9 * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.1));
      return new THREE.Vector3(
        Math.sin(turn) * out * swell + 0.01 * Math.sin(u * 6 + n),
        lerp(from, tip, u),
        -1.075 - 0.075 * smoothstep(u, 0, 0.35) - Math.max(-0.4, Math.cos(turn)) * out * swell * 0.8
      );
    });
    lock(
      parts,
      path,
      0.03 + 0.008 * chance(n + 500),
      flat.set(Math.sin(turn), 0.05, -Math.max(0.15, Math.cos(turn) + 0.6)).normalize(),
      HAIRS[n % 5],
      free
    );
  }
  parts.joints.push(
    { name: 'sway-1', parent: 'tail-1', at: new THREE.Vector3(0, 1.16, -1.08) },
    { name: 'sway-2', parent: 'tail-2', at: new THREE.Vector3(0, 0.775, -1.1) }
  );

  // The head collar: noseband, headpiece behind the ears and round the throat, cheek straps.
  const STEPS = 28;
  const loop = (on: THREE.Vector3, way: THREE.Vector3, wide: number) => {
    const at = (d: number) => surface.slice(on.clone().addScaledVector(way, d), way, STEPS);
    const [low, high] = [at(-wide / 2), at(wide / 2)];
    const out = (k: number) =>
      low[k]
        .clone()
        .sub(on)
        .addScaledVector(way, wide / 2)
        .normalize();
    return { low, high, out };
  };
  const nose = loop(new THREE.Vector3(0, 1.31, 1.03), new THREE.Vector3(0, -0.78, 0.626), 0.028);
  strap(parts, nose.low, nose.high, nose.out, true, () => head);
  const poll = loop(
    new THREE.Vector3(0, 1.48, 0.772),
    new THREE.Vector3(0, 0.06, 0.998).normalize(),
    0.028
  );
  strap(parts, poll.low, poll.high, poll.out, true, like);
  for (const side of [1, -1] as const) {
    const [from, to] = [new THREE.Vector2(1.325, 1.045), new THREE.Vector2(1.47, 0.785)];
    const edge = new THREE.Vector2()
      .subVectors(to, from)
      .normalize()
      .rotateAround(new THREE.Vector2(), Math.PI / 2);
    const line = (off: number) =>
      Array.from({ length: 9 }, (_, k) => {
        const c = from
          .clone()
          .lerp(to, k / 8)
          .addScaledVector(edge, off);
        return new THREE.Vector3(side * surface.out(c.x, c.y, side), c.x, c.y);
      });
    strap(
      parts,
      line(-0.012),
      line(0.012),
      () => new THREE.Vector3(side, 0, 0),
      false,
      () => head
    );
    for (const [y, z] of [
      [1.325, 1.045],
      [1.47, 0.785],
    ])
      ring(
        parts,
        new THREE.Vector3(side * (surface.out(y, z, side) + 0.014), y, z),
        new THREE.Vector3(side, 0, 0),
        0.021,
        head
      );
  }
}
