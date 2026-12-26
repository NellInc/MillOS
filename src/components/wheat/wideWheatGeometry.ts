/**
 * The wide wheat's shapes (E7): each field is one sheet at the height of its
 * ears, laid over the valley's own ground, with a ragged rim of real sheaves
 * and a worn foot where it meets the lawn. All of it is one draw.
 *
 * Heights are left to the shader, which lifts everything by `aCrop.x` of the
 * season's crop: a position holds the GROUND under the plant.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { hash } from '../../utils/textureGenerator';
import { SHEAF_WIDTH, sheafUv } from './wheatAtlas';
import { edgeWays, insideField, STEP, type FieldEdge } from './wideFields';

/** `uv.x` of what is not a sheaf: the sheet of ears, and the foot of the rim. */
export const SHEET_UV = -1;
export const FOOT_UV = -3;
/** The dark face behind the sheaves, where the sheet comes down to the ground. */
export const FACE_UV = -5;
/** How far the worn foot reaches into the lawn, and under the crop. */
export const FOOT = { out: 0.8, under: 1.1 } as const;

class Sheet {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  /** Share of the crop's height, metres in from the edge, metres across and along the drills. */
  crop: number[] = [];
  light: number[] = [];
  index: number[] = [];
  private readonly cos: number;
  private readonly sin: number;
  constructor(
    readonly edge: FieldEdge,
    readonly segments: number
  ) {
    this.cos = Math.cos(edge.field.bearing);
    this.sin = Math.sin(edge.field.bearing);
  }
  add(
    x: number,
    z: number,
    rise: number,
    inside: number,
    normal: readonly [number, number, number],
    uv: readonly [number, number],
    light: number
  ) {
    this.position.push(x, sampleSceneryGroundHeight(x, z, this.segments), z);
    this.normal.push(...normal);
    this.uv.push(...uv);
    this.crop.push(rise, inside, z * this.cos - x * this.sin, x * this.cos + z * this.sin);
    this.light.push(light);
    return this.light.length - 1;
  }
  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCrop', new THREE.Float32BufferAttribute(this.crop, 4));
    g.setAttribute('aLight', new THREE.Float32BufferAttribute(this.light, 1));
    g.setIndex(this.index);
    return g;
  }
}

const UP = [0, 1, 0] as const;
/** The crop's top comes down over its last stride and a half: metres in, share of full height. */
const SHOULDER = [
  [0.35, 0.7],
  [0.8, 0.88],
  [1.3, 0.96],
  [1.9, 1],
] as const;
/** The sheet of ears runs out under the shoulder as far as this, so no corner shows a gap. */
const OVERLAP = 0.95;
/** The height of the sheet at a depth into the field, a finger under the shoulder. */
function under(inside: number): number {
  for (let k = 1; k < SHOULDER.length; k++) {
    const [a, low] = SHOULDER[k - 1],
      [b, high] = SHOULDER[k];
    if (inside < b) return low + ((high - low) * Math.max(0, inside - a)) / (b - a) - 0.035;
  }
  return 1;
}
/** Long low swells, as in the farm's own plots. */
export const swell = (x: number, z: number) =>
  1 + 0.05 * Math.sin(x * 0.31 + z * 0.23) + 0.035 * Math.sin(x * 0.17 - z * 0.41);

/** Side of the sheet's cells, metres: a third of a field's narrowest part, or less. */
const CELL = 3;

/** The ears: square cells, cut along a line `OVERLAP` metres in. */
function sheet(s: Sheet) {
  const { bounds } = s.edge;
  const nx = Math.ceil((bounds.maxX - bounds.minX) / CELL) + 1,
    nz = Math.ceil((bounds.maxZ - bounds.minZ) / CELL) + 1;
  const place = (i: number, j: number) => [bounds.minX + i * CELL, bounds.minZ + j * CELL] as const;
  const depth = new Float64Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      depth[j * (nx + 1) + i] = insideField(s.edge, ...place(i, j)) - OVERLAP;
    }
  const known = new Map<number, number>();
  const corner = (i: number, j: number) => {
    const key = (j * (nx + 1) + i) * 3;
    let at = known.get(key);
    if (at === undefined) {
      const [x, z] = place(i, j);
      const d = depth[key / 3];
      at = s.add(x, z, under(d + OVERLAP) * swell(x, z), d + OVERLAP, UP, [SHEET_UV, SHEET_UV], 1);
      known.set(key, at);
    }
    return at;
  };
  /** Where the edge crosses the side of a cell; `down` for a side along z. */
  const crossing = (i: number, j: number, down: boolean) => {
    const key = (j * (nx + 1) + i) * 3 + (down ? 2 : 1);
    let at = known.get(key);
    if (at === undefined) {
      const a = depth[j * (nx + 1) + i],
        b = depth[(j + Number(down)) * (nx + 1) + i + Number(!down)];
      const t = a / (a - b);
      const [x0, z0] = place(i, j);
      const x = x0 + (down ? 0 : t * CELL),
        z = z0 + (down ? t * CELL : 0);
      at = s.add(x, z, under(OVERLAP) * swell(x, z), OVERLAP, UP, [SHEET_UV, SHEET_UV], 1);
      known.set(key, at);
    }
    return at;
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const ring: number[] = [];
      const corners = [
        [i, j],
        [i, j + 1],
        [i + 1, j + 1],
        [i + 1, j],
      ] as const;
      corners.forEach(([a, b], k) => {
        const [c, d] = corners[(k + 1) % 4];
        const here = depth[b * (nx + 1) + a] > 0,
          next = depth[d * (nx + 1) + c] > 0;
        if (here) ring.push(corner(a, b));
        if (here !== next) ring.push(crossing(Math.min(a, c), Math.min(b, d), a === c));
      });
      for (let k = 2; k < ring.length; k++) s.index.push(ring[0], ring[k - 1], ring[k]);
    }
}

/** Light reaching a height in the crop, as in the farm's patches. */
const depthOf = (t: number) => 0.24 + 0.76 * Math.min(1, t) ** 1.35;

/**
 * The rim: the sheet's shoulder and the shaded face under it, and three rows of
 * sheaves standing through them, the outer one short and leaning out.
 */
function rim(s: Sheet) {
  const ways = edgeWays(s.edge);
  const n = ways.length;
  const foot: number[] = [];
  const brow: number[][] = [];
  for (let i = 0; i < n; i++) {
    const [x, z, ox, oz] = ways[i];
    const tx = -oz,
      tz = ox;
    // The shoulder, a section to every other point, and its face down to the soil.
    if (i % 2 === 0) {
      const tilt = [ox * 0.55, 1, oz * 0.55] as const;
      const section = SHOULDER.map(([inset, share], k) => {
        const sx = x - ox * inset,
          sz = z - oz * inset;
        const n = k > 2 ? UP : tilt;
        return s.add(sx, sz, share * swell(sx, sz), inset, n, [SHEET_UV, SHEET_UV], 1);
      });
      const [inset, share] = SHOULDER[0];
      const wx = x - ox * inset,
        wz = z - oz * inset;
      const out = [ox, 0.6, oz] as const;
      for (const up of [share * swell(wx, wz), 0])
        section.push(s.add(wx, wz, up, up, out, [FACE_UV, FACE_UV], i * STEP));
      brow.push(section);
    }
    // Two to a stride in every row by the walks, turned across one another.
    for (let k = 0; k < s.edge.field.rim; k++) {
      const row = k % 3;
      const id = i * 6 + k;
      const weak = hash(id, 1901);
      // Here and there the outer row fails, and a gap shows the one behind.
      if (!row && weak < 0.2) continue;
      const inset = [-0.12, 0.2, 0.6][row] + 0.3 * weak;
      const slip = (k < 3 ? -0.2 : 0.2) + (hash(id, 1903) - 0.5) * 0.3;
      const cx = x - ox * inset + tx * slip,
        cz = z - oz * inset + tz * slip;
      const yaw = (k < 3 ? 0.3 : -0.3) + (hash(id, 1907) - 0.5) * 0.7;
      const ax = tx * Math.cos(yaw) + ox * Math.sin(yaw),
        az = tz * Math.cos(yaw) + oz * Math.sin(yaw);
      const tall = [0.6, 0.8, 0.92][row] + [0.32, 0.22, 0.14][row] * hash(id, 1911);
      const lean = [0.06, 0.05, 0.03][row] + [0.26, 0.12, 0.05][row] * hash(id, 1913) ** 2;
      const flip = hash(id, 1917) > 0.5 ? 1 : -1;
      const corners = [0, 1].flatMap((up) =>
        [-1, 1].map((end) =>
          s.add(
            cx + (ax * end * SHEAF_WIDTH) / 2 + ox * lean * up,
            cz + (az * end * SHEAF_WIDTH) / 2 + oz * lean * up,
            // A sheaf stands to the tips of its ears, above the sheet.
            up * tall * 1.2,
            0,
            [ox * 0.35, 1, oz * 0.35],
            sheafUv(0.5 + end * flip * 0.5, up),
            up ? 1 : depthOf(0)
          )
        )
      );
      s.index.push(corners[0], corners[1], corners[3], corners[0], corners[3], corners[2]);
    }
    // The foot: soil and straw under the rim, fraying into the grass.
    foot.push(
      s.add(x - ox * FOOT.under, z - oz * FOOT.under, 0, FOOT.under, UP, [FOOT_UV, FOOT_UV], 1),
      s.add(x + ox * FOOT.out, z + oz * FOOT.out, 0, -FOOT.out, UP, [FOOT_UV, FOOT_UV], 1)
    );
  }
  const strip = (a: number, b: number, c: number, d: number) => s.index.push(a, b, d, a, d, c);
  brow.forEach((section, i) => {
    const next = brow[(i + 1) % brow.length];
    for (let k = 1; k < SHOULDER.length; k++)
      strip(section[k - 1], section[k], next[k - 1], next[k]);
    strip(section[5], section[4], next[5], next[4]);
  });
  for (let i = 0; i < n; i++) {
    const a = foot[i * 2],
      b = foot[i * 2 + 1],
      c = foot[((i + 1) % n) * 2],
      d = foot[((i + 1) % n) * 2 + 1];
    strip(b, a, d, c);
  }
}

/** One draw for some of the fields, on the ground of a terrain grid. Bounds hold a full crop. */
export function wideWheatGeometry(edges: readonly FieldEdge[], segments: number) {
  const parts = edges.map((edge) => {
    const s = new Sheet(edge, segments);
    sheet(s);
    rim(s);
    return s.finish();
  });
  const g = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  g.name = 'wide-wheat';
  g.computeBoundingBox();
  g.boundingBox!.max.y += 1.4;
  g.boundingBox!.expandByScalar(0.4);
  g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
  return g;
}
