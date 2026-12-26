/**
 * The ground behind the east row as people use it (endSquare): the stepping slabs run on from
 * the arch to the gap in the canal wall, with a dug bed on one side of them and the wash on the
 * other. It was a lawn with nothing on it. Village metres.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';
import { BACK_BED, BACK_PATH, BACK_WASH } from './squareWallsPlan';
import { washing } from './yardKit';

/** The slabs that lie before the arch already (`VillageArea.tsx`), and their beat. */
const SLAB = { long: 0.96, wide: 1.46, high: 0.032, colours: ['#9c9586', '#7d7769'] } as const;
const OAK = '#7d5a3a';
const SOIL = '#6a513d';
const CANE = '#b99a62';

/** The same slabs, on to the canal. */
function path(m: HouseMesh) {
  const { first, pitch, count, z } = BACK_PATH;
  for (let i = 0; i < count; i++) {
    const [x, side] = [first + i * pitch, i % 2 ? 0.06 : -0.06];
    m.block(
      x - SLAB.long / 2,
      x + SLAB.long / 2,
      0,
      SLAB.high,
      z - side - SLAB.wide / 2,
      z - side + SLAB.wide / 2,
      SLAB.colours[(i + 1) % 2],
      'b'
    );
  }
}

/** A sheet of `across` by `down`, bent by `place`, seen from its front, its back or both. */
function sheet(
  m: HouseMesh,
  across: number,
  down: number,
  colour: string,
  place: (u: number, v: number) => V3,
  sides: 'front' | 'back' | 'both' = 'front'
) {
  const g = new THREE.PlaneGeometry(1, 1, across, down);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...place(2 * p.getX(i), 0.5 + p.getY(i)));
  const back = sides === 'front' ? null : g.clone();
  if (back) {
    const index = back.index!;
    for (let i = 0; i < index.count; i += 3) {
      const c = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, c);
    }
    back.computeVertexNormals();
    m.add(back, `#${new THREE.Color(colour).multiplyScalar(0.8).getHexString()}`);
  }
  if (sides === 'back') return g.dispose();
  g.computeVertexNormals();
  m.add(g, colour);
}

/**
 * One leaf from a plant's middle: broad and rounded, cupped along its rib, with a waved edge.
 * `rise` is how high its rim stands and `reach` how far out.
 */
function leaf(
  m: HouseMesh,
  at: V3,
  o: {
    readonly yaw: number;
    readonly reach: number;
    readonly rise: number;
    readonly wide: number;
    readonly cup: number;
    readonly wave: number;
    readonly colour: string;
    readonly sides?: 'front' | 'back' | 'both';
    readonly seed: number;
  }
) {
  const [c, s] = [Math.cos(o.yaw), Math.sin(o.yaw)];
  sheet(
    m,
    4,
    3,
    o.colour,
    (u, v) => {
      // Narrow at the stalk, widest past its middle, round at the end.
      const w = o.wide * Math.sqrt(Math.max(0, 1 - ((v - 0.58) / 0.62) ** 2));
      const out = o.reach * (0.12 + 0.88 * Math.sin((v * Math.PI) / 2)) * (1 - 0.1 * u * u * v);
      const up =
        o.rise * v ** 1.6 +
        o.cup * w * u * u +
        o.wave * v * Math.sin(u * 5 + o.seed * 3 + v * 4) * Math.abs(u);
      return [at[0] + c * out - s * w * -u, at[1] + up, at[2] + s * out + c * w * -u];
    },
    o.sides
  );
}

const CABBAGE = ['#6f9468', '#5f8760', '#7d9f6d'] as const;
/** A cabbage: open leaves round a tight heart that its last leaves are folded over. */
function cabbage(m: HouseMesh, x: number, y: number, z: number, r: number, seed: number) {
  const heart = new THREE.SphereGeometry(r * 0.56, 11, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
  m.add(heart.scale(1, 0.92, 1).translate(x, y + r * 0.46, z), '#a4bb7c');
  // Folded close over it: only their outsides show.
  for (let i = 0; i < 3; i++)
    leaf(m, [x, y + 0.01, z], {
      yaw: seed + i * 2.1,
      reach: r * 0.67,
      rise: r * 0.86,
      wide: r * 0.62,
      cup: 0.05,
      wave: 0.01,
      colour: ['#8fae74', '#9ab67c', '#86a66e'][i],
      sides: 'back',
      seed: seed + i,
    });
  for (let i = 0; i < 6; i++)
    leaf(m, [x, y, z], {
      yaw: seed * 1.3 + i * 1.047 + 0.25 * chance(i, seed),
      reach: r * (1.18 + 0.2 * chance(i, seed + 1)),
      rise: r * (0.34 + 0.2 * chance(i, seed + 2)),
      wide: r * 0.6,
      cup: 0.32,
      wave: r * 0.16,
      colour: CABBAGE[i % 3],
      sides: 'both',
      seed: seed + i,
    });
}

/** A lettuce: no heart, soft leaves one inside the other, pale in the middle. */
function lettuce(m: HouseMesh, x: number, y: number, z: number, r: number, seed: number) {
  const red = chance(seed, 58) > 0.62;
  for (let i = 0; i < 9; i++) {
    const inner = i > 4;
    leaf(m, [x, y, z], {
      yaw: seed + i * 2.4,
      reach: r * (inner ? 0.52 : 1),
      rise: r * (inner ? 0.82 : 0.42),
      wide: r * (inner ? 0.4 : 0.6),
      cup: 0.35,
      wave: r * 0.3,
      colour: (red ? ['#7d4a3c', '#8c5a40', '#a8ab5c'] : ['#86b04e', '#98bd58', '#bcd07a'])[
        inner ? 2 : i % 2
      ],
      sides: 'both',
      seed: seed + i,
    });
  }
}

/** A leek: a thick white shank, and strap leaves one over the other, each folded along its rib. */
function leek(m: HouseMesh, x: number, y: number, z: number, high: number, seed: number) {
  const shank = new THREE.CylinderGeometry(0.019, 0.024, high * 0.36, 7, 1, true);
  m.add(shank.translate(x, y + high * 0.18, z), '#dde3c6');
  const fan = 0.5 + 2.1 * chance(seed, 61);
  for (let i = 0; i < 6; i++) {
    const yaw = fan + (i % 2 ? Math.PI : 0) + 0.5 * (chance(i, seed + 62) - 0.5);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    // The outer leaves are the longest and hang over; the last stands nearly straight.
    const old = 1 - i / 6;
    const long = high * (0.62 + 0.3 * old);
    const lean = 0.05 + 0.13 * old * (0.7 + 0.6 * chance(i, seed + 63));
    const foot = high * (0.2 + 0.025 * i);
    const at = (t: number): V3 => [
      lean * t ** 1.5,
      foot + long * (t - (0.12 + 0.3 * old) * t ** 3),
      0,
    ];
    const wide = (t: number) => 0.021 * (1 - t ** 3) + 0.0015;
    const put = (t: number, side: number): V3 => {
      const [out, up] = at(t);
      const w = wide(t);
      // The two halves stand up from the rib.
      const fold = Math.abs(side) * w * 0.7;
      return [
        x + c * (out - fold * 0.6) - s * side * w,
        y + up + fold * 0.5,
        z + s * (out - fold * 0.6) + c * side * w,
      ];
    };
    const colour = ['#5b8a72', '#6b9a7c', '#4f7d68'][(i + seed) % 3];
    const steps = [0, 0.35, 0.68, 1];
    for (let k = 0; k < 3; k++)
      for (const side of [-1, 1]) {
        const [a, b] = [steps[k], steps[k + 1]];
        const face: [V3, V3, V3, V3] = [put(a, 0), put(a, side), put(b, side), put(b, 0)];
        const [p, q, r, t] = side > 0 ? face : [face[1], face[0], face[3], face[2]];
        const light = side > 0 ? 1.08 : 0.94;
        m.quad(p, q, r, t, colour, light);
        m.quad(q, p, t, r, colour, light * 0.82);
      }
  }
}

const BEAN = ['#3f7a3c', '#4f8c45', '#5f9a4e', '#37693a'] as const;
/** Beans up two lines of canes that lean on a ridge pole: three leaflets to a leaf, and red flowers. */
function beans(m: HouseMesh, x0: number, x1: number, y: number, z: number) {
  const top = 1.92;
  m.bar([x0 - 0.1, top - 0.1, z], [x1 + 0.1, top - 0.1, z], 0.022, CANE);
  const canes = 7;
  const on = (i: number, side: number, t: number): V3 => {
    const x = x0 + ((x1 - x0) * i) / (canes - 1);
    return [x + side * (0.02 - 0.05 * t), y + t * (top + 0.06 - y), z + side * (0.3 - 0.35 * t)];
  };
  for (let i = 0; i < canes; i++)
    for (const side of [-1, 1]) m.bar(on(i, side, 0), on(i, side, 1), 0.014, CANE);
  let g = m;
  if (m.growing) {
    m.growing.frame.copy(m.frame);
    g = m.growing;
  }
  // One quad folded along its rib, which is all that the season's shader takes for a leaf.
  const leaflet = (root: V3, yaw: number, droop: number, long: number, colour: string) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const to = (u: number, v: number, lift: number): V3 => [
      root[0] + c * u * Math.cos(droop) - s * v,
      root[1] - u * Math.sin(droop) + lift,
      root[2] + s * u * Math.cos(droop) + c * v,
    ];
    const up: V3 = [c * Math.sin(droop), Math.cos(droop), s * Math.sin(droop)];
    const lean = (v: number): V3 => [up[0] + s * v, up[1], up[2] - c * v];
    g.quad(
      to(0, 0, 0),
      to(long * 0.34, -long * 0.46, 0.012),
      to(long, 0, 0),
      to(long * 0.34, long * 0.46, 0.012),
      colour,
      1,
      undefined,
      [up, lean(0.35), up, lean(-0.35)]
    );
  };
  for (let i = 0; i < canes; i++)
    for (const side of [-1, 1]) {
      const tall = 0.74 + 0.24 * chance(i, 66 + side);
      const n = 24;
      for (let k = 0; k < n; k++) {
        const seed = i * 40 + k + (side + 1) * 300;
        const t = 0.05 + ((k + 0.7 * chance(seed, 67)) / n) * tall;
        const [cx, cy, cz] = on(i, side, t);
        // Round the cane, but never to the inside, where no light falls.
        const yaw = (side * Math.PI) / 2 + 2.9 * (chance(seed, 68) - 0.5);
        const [ox, oz] = [Math.cos(yaw), Math.sin(yaw)];
        const reach = 0.015 + 0.05 * chance(seed, 69);
        const root: V3 = [cx + ox * reach, cy, cz + oz * reach];
        const long = 0.145 * (1.1 - 0.35 * t) * (0.8 + 0.35 * chance(seed, 70));
        const colour = BEAN[Math.floor(4 * chance(seed, 71))];
        const droop = 0.85 + 0.4 * chance(seed, 72);
        for (const turn of [-1.25, 0, 1.25])
          leaflet(root, yaw + turn, droop + (turn ? 0 : 0.15), long * (turn ? 0.86 : 1), colour);
        if (k % 5 === 2 && t > 0.3)
          for (const drop of [0, 0.035])
            leaflet(
              [cx + ox * 0.11, cy - drop, cz + oz * 0.11],
              yaw + 1.4 - drop * 40,
              0.9,
              0.042,
              drop ? '#e4694a' : '#d2432c'
            );
      }
    }
}

function bed(m: HouseMesh) {
  const { minX, maxX, minZ, maxZ } = BACK_BED;
  const rows = 4,
    pitch = (maxZ - minZ) / rows,
    top = 0.125;
  // Earthed up in soft ridges, and crumbled: one skin, so that no facet shows.
  const height = (x: number, z: number) => {
    const across = (z - minZ) / pitch;
    const ridge = 0.5 - 0.5 * Math.cos(2 * Math.PI * across);
    const edge = Math.min(1, (x - minX) / 0.15, (maxX - x) / 0.15);
    const crumb = 0.016 * Math.sin(x * 9.1 + z * 4.3) * Math.sin(z * 11.7 - x * 5.2);
    return 0.055 + (top - 0.06) * ridge * (0.55 + 0.45 * edge) + crumb;
  };
  const [nx, nz] = [22, 24];
  const node = (i: number, j: number): V3 => {
    const [x, z] = [minX + ((maxX - minX) * i) / nx, minZ + ((maxZ - minZ) * j) / nz];
    return [x, height(x, z), z];
  };
  const slope = ([x, , z]: V3): V3 => [
    height(x - 0.02, z) - height(x + 0.02, z),
    0.04,
    height(x, z - 0.02) - height(x, z + 0.02),
  ];
  for (let j = 0; j < nz; j++) {
    // Damp and darker in the furrows, dry on the crests.
    const [far, near] = [j, j + 1].map(
      (k) => 0.8 + 0.2 * (0.5 - 0.5 * Math.cos((k / nz) * 8 * Math.PI))
    );
    for (let i = 0; i < nx; i++) {
      const at: [V3, V3, V3, V3] = [node(i, j + 1), node(i + 1, j + 1), node(i + 1, j), node(i, j)];
      m.quad(...at, SOIL, [near, far], undefined, at.map(slope));
    }
  }
  for (let i = 0; i < 26; i++) {
    const [x, z] = [
      minX + 0.12 + (maxX - minX - 0.24) * chance(i, 31),
      minZ + 0.1 + (maxZ - minZ - 0.2) * chance(i, 32),
    ];
    const r = 0.012 + 0.018 * chance(i, 33);
    m.add(
      new THREE.IcosahedronGeometry(r, 0).scale(1.3, 0.7, 1).translate(x, height(x, z), z),
      ['#7d6450', '#5c4635', '#8a7a67'][i % 3]
    );
  }
  for (const [x0, x1, z0, z1] of [
    [minX - 0.05, maxX + 0.05, minZ - 0.05, minZ],
    [minX - 0.05, maxX + 0.05, maxZ, maxZ + 0.05],
    [minX - 0.05, minX, minZ, maxZ],
    [maxX, maxX + 0.05, minZ, maxZ],
  ])
    m.block(x0, x1, 0, 0.12, z0, z1, '#8d7759', 'b');
  const row = (r: number) => minZ + (r + 0.5) * pitch;
  const along = (n: number, i: number) => minX + 0.26 + ((maxX - minX - 0.52) * i) / (n - 1);
  for (let i = 0; i < 7; i++) {
    // Two have been cut already.
    if (i === 2 || i === 5) continue;
    const [x, z] = [along(7, i), row(0) + 0.05 * (chance(i, 50) - 0.5)];
    cabbage(m, x, height(x, z) - 0.01, z, 0.17 + 0.05 * chance(i, 51), 1 + i * 1.7);
  }
  for (let i = 0; i < 14; i++) {
    const [x, z] = [along(14, i) + 0.03 * chance(i, 55), row(1) + 0.04 * (chance(i, 56) - 0.5)];
    leek(m, x, height(x, z) - 0.02, z, 0.42 + 0.12 * chance(i, 52), i);
  }
  for (let i = 0; i < 11; i++) {
    if (i === 7) continue;
    const [x, z] = [along(11, i), row(2) + 0.05 * (chance(i, 53) - 0.5)];
    lettuce(m, x, height(x, z) - 0.01, z, 0.105 + 0.035 * chance(i, 54), 3 + i * 1.3);
  }
  beans(m, minX + 0.3, maxX - 0.3, top - 0.05, row(3));
}

export function backGarden(m: HouseMesh) {
  path(m);
  bed(m);
  // The wash: two posts with a cross-piece.
  const { minX, maxX, z } = BACK_WASH;
  for (const x of [minX, maxX]) {
    m.block(x - 0.045, x + 0.045, 0, 2.2, z - 0.045, z + 0.045, OAK, 'b');
    m.block(x - 0.035, x + 0.035, 2.06, 2.14, z - 0.32, z + 0.32, OAK, '');
  }
  washing(
    m,
    [minX + 0.02, 2.1, z],
    [maxX - 0.02, 2.1, z],
    ['#f2ede2', '#7f9fb6', '#e6cf9a', '#f2ede2', '#f2ede2', '#b85c50', '#dfe6e2']
  );
}
