/**
 * The forge, mended as it is loaded (ART finPub, village-6): a heap of coal on the
 * hearth where a flat panel stood for the fire, and an anvil with a waist, a round horn
 * and a bright face where four boxes stood. A lintel and a keystone close the joint between
 * the hearth's arch and its hood. The fire's light is in `forgeFire.ts`.
 */
import * as THREE from 'three';
import { solids } from '../../models/villageRoomLayout';
import { along, cross, MeshMend, sheetUv, sub, unit, type Corner, type Vec } from './meshMend';

const IRON = 13;
const INK = 14;
const OAK = 6;
const PLASTER = 0;
/** The heap's middle on the hearth, m in the forge's own frame, and the heart of the fire. */
export const HEAP = { x: -0.4, y: 0.785, z: 2.6 } as const;
export const HEART = [-0.4, 0.9, 2.655] as const;
/** The anvil's face, where the smith strikes. */
export const ANVIL = { x: 1.2, y: 1.215, z: 2.12, foot: 0.785 } as const;
/** The oak block it stands on, twelve-sided: it came without a top. */
export const BLOCK = { x: 1.2, z: 2.168, top: 0.807, r: 0.34 } as const;

/** Tints that take the blue out of the sheet's ink and iron. */
const COAL: Vec = [0.82, 0.52, 0.5];
const DARK: Vec = [1.15, 0.82, 0.8];
const STEEL: Vec = [8.6, 6.0, 5.6];

const chance = (n: number) => {
  const s = Math.sin(n * 91.345 + 4.7) * 47453.545;
  return s - Math.floor(s);
};

/** A lump of coal: an eight-sided block, each corner pushed about, flat faces. */
function lump(mesh: MeshMend, at: Vec, size: number, seed: number) {
  const corners = Array.from({ length: 6 }, (_, k): Vec => {
    const axis = k >> 1;
    const way = [0, 0, 0];
    way[axis] = k % 2 ? 1 : -1;
    const push = (n: number) => (chance(seed * 13 + k * 3 + n) - 0.5) * 0.5;
    const r = size * (0.8 + 0.45 * chance(seed + k));
    return [
      at[0] + (way[0] + push(0)) * r,
      at[1] + (way[1] * 0.8 + push(1)) * r,
      at[2] + (way[2] + push(2)) * r,
    ];
  });
  for (const x of [0, 1])
    for (const y of [2, 3])
      for (const z of [4, 5]) {
        const even = (x + (y - 2) + (z - 4)) % 2 === 1;
        const [a, b, c] = even
          ? [corners[x], corners[y], corners[z]]
          : [corners[y], corners[x], corners[z]];
        const normal = unit(cross(sub(b, a), sub(c, a)));
        const tone = 0.75 + 0.7 * chance(seed * 7 + x + y * 3 + z * 5);
        const uv = sheetUv(INK, 0.4 + 0.2 * chance(seed), 0.5);
        mesh.face(
          [a, b, c].map((p) => ({
            at: p,
            normal,
            uv,
            tint: [COAL[0] * tone, COAL[1] * tone, COAL[2] * tone],
          }))
        );
      }
}

/** The bed's height over the hearth: banked at the back and sides, hollow over the heart. */
function bed(x: number, z: number): number {
  const off = (x - HEART[0]) / 0.47;
  const back = Math.min(1, Math.max(0, (2.785 - z) / 0.13));
  const rough = 0.018 * Math.sin(x * 47 + z * 31) * Math.sin(z * 53 - x * 19);
  const heart = Math.exp(-((x - HEART[0]) ** 2 + (z - HEART[2]) ** 2) / 0.006);
  const rise = back * back * (3 - 2 * back);
  return rise * (0.135 * (1 - 0.6 * off * off) + rough - 0.035 * heart);
}

function heap(mesh: MeshMend) {
  const [left, right, back, front] = [-0.88, 0.1, 2.435, 2.785];
  const [COLS, ROWS] = [16, 6];
  const at = (i: number, k: number): Corner => {
    const x = left + ((right - left) * i) / COLS;
    const z = back + ((front - back) * k) / ROWS;
    const e = 0.02;
    return {
      at: [x, HEAP.y + 0.002 + bed(x, z), z],
      normal: unit([bed(x - e, z) - bed(x + e, z), 2 * e, bed(x, z - e) - bed(x, z + e)]),
      uv: sheetUv(INK, i / COLS, k / ROWS),
      tint: COAL,
    };
  };
  for (let i = 0; i < COLS; i += 1)
    for (let k = 0; k < ROWS; k += 1)
      mesh.face([at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), at(i, k)]);
  // Lumps bedded in it, none over the heart itself; a few rolled to the hearth's edge.
  for (let n = 0; n < 46; n += 1) {
    const x = left + 0.05 + (right - left - 0.1) * ((n * 0.618) % 1);
    const z = n < 40 ? back + 0.05 + 0.25 * chance(n + 3) : 2.75;
    if (Math.hypot(x - HEART[0], z - HEART[2]) < 0.075) continue;
    lump(mesh, [x, HEAP.y + bed(x, z) + 0.006, z], 0.026 + 0.018 * chance(n + 71), n);
  }
}

/** A body drawn through outlines: each a height and half sizes along and across. */
function anvil(mesh: MeshMend) {
  const { x, z, foot, y: face } = ANVIL;
  // Feet, the sweep up to the waist, the sweep out to the body, the face.
  const body: readonly (readonly [y: number, long: number, wide: number])[] = [
    [foot, 0.19, 0.13],
    [foot + 0.05, 0.185, 0.125],
    [foot + 0.095, 0.13, 0.078],
    [foot + 0.17, 0.095, 0.058],
    [foot + 0.235, 0.11, 0.064],
    [foot + 0.295, 0.225, 0.078],
    [face - 0.012, 0.25, 0.08],
    [face, 0.243, 0.073],
  ];
  const chamfer = 0.24;
  const outline = ([y, l, w]: (typeof body)[number]): Vec[] => {
    const c = Math.min(l, w) * chamfer;
    return (
      [
        [-l + c, w],
        [l - c, w],
        [l, w - c],
        [l, -w + c],
        [l - c, -w],
        [-l + c, -w],
        [-l, -w + c],
        [-l, w - c],
      ] as const
    ).map(([dx, dz]) => [x + dx, y, z + dz]);
  };
  for (let k = 0; k + 1 < body.length; k += 1) {
    const [low, high] = [outline(body[k]), outline(body[k + 1])];
    for (let c = 0; c < 8; c += 1) {
      const d = (c + 1) % 8;
      mesh.quad(low[c], low[d], high[d], high[c], IRON, [0.4, 0.4], k === 6 ? STEEL : DARK);
    }
  }
  const top = outline(body[body.length - 1]);
  const flat = (points: readonly Vec[], normal: Vec, tint: Vec) =>
    mesh.face(points.map((at) => ({ at, normal, uv: sheetUv(IRON, 0.5, 0.5), tint })));
  flat(top, [0, 1, 0], STEEL);

  // The horn: round, drooping under and level along its top, out to a blunt point.
  const rings = [0, 0.3, 0.6, 0.85, 1].map((t) => {
    const r = 0.066 * Math.sqrt(1 - 0.93 * t ** 1.7);
    return { x: x + 0.235 + 0.29 * t, r, y: face - 0.018 - r * 0.92 };
  });
  const SIDES = 10;
  const at = (n: number, k: number): Corner => {
    const ring = rings[n];
    const angle = (k / SIDES) * Math.PI * 2;
    const normal = unit([0.22, Math.cos(angle), Math.sin(angle)]);
    const bright = normal[1] > 0.5 ? 2.6 : 1;
    return {
      at: along([ring.x, ring.y, z], [0, Math.cos(angle), Math.sin(angle)], ring.r),
      normal,
      uv: sheetUv(IRON, 0.5, 0.5),
      tint: [DARK[0] * bright, DARK[1] * bright, DARK[2] * bright],
    };
  };
  for (let n = 0; n + 1 < rings.length; n += 1)
    for (let k = 0; k < SIDES; k += 1)
      mesh.face([at(n, k), at(n, k + 1), at(n + 1, k + 1), at(n + 1, k)]);
  mesh.face(Array.from({ length: SIDES }, (_, k) => ({ ...at(4, k), normal: [1, 0, 0] as Vec })));
}

/**
 * The course the hood stands on, over the arch: the wall ended a centimetre above the hood's
 * foot, which showed as a broken line with daylight at one end, and a small block hung below
 * the crown like a notch in it. One dressed stone from side to side, and a wedge over the block.
 */
function lintel(mesh: MeshMend) {
  /** A block with a front, a top, a foot and two ends, narrower at the foot by `taper`. */
  const stone = (from: Vec, to: Vec, taper: number, tint: Vec) => {
    const [[x0, y0, z0], [x1, y1, z1]] = [from, to];
    const at = (x: number, y: number, z: number): Vec => [x, y, z];
    const [a, b, c, d] = [x0 + taper, x1 - taper, x1, x0];
    const size = [Math.min(1, x1 - x0), 0.2] as const;
    mesh.quad(at(a, y0, z1), at(b, y0, z1), at(c, y1, z1), at(d, y1, z1), PLASTER, size, tint);
    const under: Vec = [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.8];
    mesh.quad(at(a, y0, z0), at(b, y0, z0), at(b, y0, z1), at(a, y0, z1), PLASTER, size, under);
    mesh.quad(at(d, y1, z1), at(c, y1, z1), at(c, y1, z0), at(d, y1, z0), PLASTER, size, tint);
    mesh.quad(at(b, y0, z1), at(b, y0, z0), at(c, y1, z0), at(c, y1, z1), PLASTER, size, tint);
    mesh.quad(at(a, y0, z0), at(a, y0, z1), at(d, y1, z1), at(d, y1, z0), PLASTER, size, tint);
  };
  stone([-1.125, 1.338, 2.5], [0.325, 1.5, 2.735], 0, [0.76, 0.6, 0.42]);
  stone([-0.52, 1.258, 2.6], [-0.28, 1.5, 2.76], 0.042, [0.84, 0.67, 0.47]);
}

/** The block's sawn top: pale wood with a dark edge of bark. */
function blockTop(mesh: MeshMend) {
  const { x, z, top, r } = BLOCK;
  const at = (k: number, far: number, tint: Vec): Corner => {
    const [across, along] = [Math.cos((k * Math.PI) / 6) * far, -Math.sin((k * Math.PI) / 6) * far];
    return {
      at: [x + across, top, z + along],
      normal: [0, 1, 0],
      uv: sheetUv(OAK, 0.5 + across / 0.8, 0.5 + along / 0.8),
      tint,
    };
  };
  const [bark, pale]: Vec[] = [
    [0.6, 0.55, 0.5],
    [1.9, 1.8, 1.65],
  ];
  mesh.face(Array.from({ length: 12 }, (_, k) => at(k, r - 0.03, pale)));
  for (let k = 0; k < 12; k += 1)
    mesh.face([
      at(k, r - 0.03, bark),
      at(k, r, bark),
      at(k + 1, r, bark),
      at(k + 1, r - 0.03, bark),
    ]);
}

export function mendForge(source: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!source.index || !source.getAttribute('uv')) return source;
  // The foot, waist, face and horn that stood on the block.
  const old = solids(source).filter(
    ({ slot, box }) => slot === IRON && box.min.y > 0.7 && box.max.y < 1.3 && box.min.x > 0.7
  );
  if (old.length !== 4) return source;
  const mesh = new MeshMend(source);
  for (const { triangles } of old) mesh.drop(triangles);
  heap(mesh);
  lintel(mesh);
  blockTop(mesh);
  anvil(mesh);
  return mesh.finish(source);
}
