/**
 * ART E1. Earth that runs into the lawn: the foot of the tunnel hills and the
 * banks over the river arches.
 *
 * The hills over the road and railway tunnels end in a slope of 30 to 60 degrees
 * cut off by the ground, and beside each portal in a bare upright wall of earth.
 * The river banks are an extruded slab. What is here is the ground a digger would
 * have left: fill that leaves the hill along its own slope, eases out over 6 to
 * 14 m, wanders, stands behind the portal's wing walls and spills round their
 * ends. Its last metre dives under the lawn, so nothing lies in the same plane,
 * and its colour there is the lawn's own (`lawnDrawnAt`).
 *
 * Only fill: the hill under it keeps every surface that its trees, rocks and
 * lining were placed on. It goes into the hill's own mesh, so there is no draw
 * more, and the one earth material carries it by vertex colour.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { lawnDrawnAt } from '../terrain/meadowColour';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { crownAt, RAIL_WING, type WingWall } from '../../constants/tunnelBanks';
import { artOn } from '../../runtime/artSwitches';
import { laneRibbon, underLane } from './riverCrossing';

export { RAIL_WING, ROAD_WING, type WingWall } from '../../constants/tunnelBanks';

type Vec2 = readonly [number, number];
export interface EarthPlace {
  readonly position: readonly [number, number, number];
  readonly rotation: number;
}

/** Mean linear albedo of the shared grass map the earth material multiplies (Tunnel.tsx). */
const EARTH_MAP_MEAN = [0.12, 0.15, 0.045] as const;
/**
 * The earth takes the sky a little differently from the lawn (its gloss and its
 * normal map): what its paint is multiplied by to look the same beside it.
 */
export const EARTH_LIGHT_MATCH = [1, 1.06, 0.72] as const;

const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A slow wander in -1..1, three sines deep; `seed` keeps the sides apart. */
const wander = (s: number, seed: number) =>
  0.5 * Math.sin((s / 31) * TAU + seed) +
  0.3 * Math.sin((s / 13) * TAU + seed * 2.7) +
  0.2 * Math.sin((s / 5.7) * TAU + seed * 5.1);

const seedOf = ({ position }: EarthPlace) => position[0] * 0.013 + position[2] * 0.007;

const _green = new THREE.Color();
/** The vertex colour that makes the earth material the lawn at a world place. */
export function lawnRatio(x: number, z: number, out: number[]) {
  lawnDrawnAt(x, z, _green);
  out[0] = (_green.r / EARTH_MAP_MEAN[0]) * EARTH_LIGHT_MATCH[0];
  out[1] = (_green.g / EARTH_MAP_MEAN[1]) * EARTH_LIGHT_MATCH[1];
  out[2] = (_green.b / EARTH_MAP_MEAN[2]) * EARTH_LIGHT_MATCH[2];
}

/** Height of the top of a mesh over a point in plan, and its colour there; -Infinity beside it. */
export type Surface = (x: number, z: number, colour?: number[]) => number;
/** Plan squares of this many metres: small ones, so that few triangles share one. */
const SQUARE = 1;
const surfaces = new WeakMap<THREE.BufferGeometry, Surface>();

/**
 * The foot asks some thousands of times, so the triangles are sorted into plan
 * squares first; within one they keep the mesh's order. The four tunnels share
 * one hill, which is sorted once.
 */
export function surfaceOf(geometry: THREE.BufferGeometry): Surface {
  const known = surfaces.get(geometry);
  if (known) return known;
  const p = geometry.getAttribute('position').array;
  const c = geometry.getAttribute('color');
  const index = geometry.getIndex()!.array;
  const square = (v: number) => Math.floor(v / SQUARE);
  const key = (i: number, j: number) => i * 4096 + j;
  const squares = new Map<number, number[]>();
  // Corners in plan and twice the area, seven numbers a triangle.
  const plan = new Float64Array((index.length / 3) * 7);
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ax, az, bx, bz, cx, cz] = [p[i], p[i + 2], p[j], p[j + 2], p[k], p[k + 2]];
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-7) continue; // upright: nothing lies over it
    plan.set([ax, az, bx, bz, cx, cz, area], (t / 3) * 7);
    // A hair wider than the triangle, for a point right on its edge.
    const [i1, j1] = [Math.max(ax, bx, cx) + 1e-3, Math.max(az, bz, cz) + 1e-3].map(square);
    for (let u = square(Math.min(ax, bx, cx) - 1e-3); u <= i1; u++)
      for (let v = square(Math.min(az, bz, cz) - 1e-3); v <= j1; v++) {
        const at = squares.get(key(u, v));
        if (at) at.push(t);
        else squares.set(key(u, v), [t]);
      }
  }
  const surface: Surface = (x, z, colour) => {
    let best = -Infinity;
    const here = squares.get(key(square(x), square(z)));
    if (!here) return best;
    for (let n = 0; n < here.length; n++) {
      const t = here[n],
        q = (t / 3) * 7;
      const ax = plan[q],
        az = plan[q + 1],
        area = plan[q + 6];
      const v = ((x - ax) * (plan[q + 5] - az) - (plan[q + 4] - ax) * (z - az)) / area;
      const w = ((plan[q + 2] - ax) * (z - az) - (x - ax) * (plan[q + 3] - az)) / area;
      const u = 1 - v - w;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const i = index[t],
        j = index[t + 1],
        k = index[t + 2];
      const y = u * p[i * 3 + 1] + v * p[j * 3 + 1] + w * p[k * 3 + 1];
      if (y <= best) continue;
      best = y;
      if (colour)
        for (let ch = 0; ch < 3; ch++)
          colour[ch] =
            u * c.getComponent(i, ch) + v * c.getComponent(j, ch) + w * c.getComponent(k, ch);
    }
    return best;
  };
  surfaces.set(geometry, surface);
  return surface;
}

/** Where a ray in plan meets the wing's middle line: distance, and the wall's top there. */
function meetWing(wing: WingWall, from: Vec2, dir: Vec2): { reach: number; top: number } | null {
  const det = dir[0] * -wing.dir[1] + wing.dir[0] * dir[1];
  if (Math.abs(det) < 1e-6) return null;
  const dx = wing.start[0] - from[0],
    dz = wing.start[1] - from[1];
  const reach = (dx * -wing.dir[1] + wing.dir[0] * dz) / det;
  const along = (dir[0] * dz - dir[1] * dx) / det;
  if (reach <= 0 || along < 0 || along > wing.length) return null;
  return { reach, top: lerp(wing.high, wing.low, along / wing.length) };
}

/** Columns of fill, the first of them tucked inside the hill. */
const ACROSS = 10;

/**
 * The hill with its foot. `hill` is in the tunnel's own frame (valley at +z) and
 * is not changed. Returns one indexed geometry with position, normal, colour, uv.
 */
export function footTunnelHill(
  hill: THREE.BufferGeometry,
  place: EarthPlace,
  wing: WingWall
): THREE.BufferGeometry {
  const over = surfaceOf(hill);
  const cos = Math.cos(place.rotation),
    sin = Math.sin(place.rotation);
  const world = (x: number, z: number): Vec2 => [
    place.position[0] + x * cos + z * sin,
    place.position[2] - x * sin + z * cos,
  ];
  const ground = (x: number, z: number) => {
    const [wx, wz] = world(x, z);
    return sampleSceneryGroundHeight(wx, wz, 256) - place.position[1];
  };

  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const bare = [0, 0, 0],
    green = [0, 0, 0];

  for (const side of [-1, 1] as const) {
    const seed = seedOf(place) + side * 1.9;
    // The line the fill leaves the hill on: along the top of the upright cut
    // beside the portal, round the corner, then down the flank.
    const line: { from: Vec2; out: Vec2; top?: number }[] = [];
    const first = wing.start[0] + 0.3;
    for (let i = 0; i <= 11; i++) {
      const u = i / 11;
      const x = lerp(first, CUT_END, u);
      const turn = lerp(0.1, 1.05, u * u);
      line.push({
        from: [x, cutAt(x) + PROUD],
        out: [Math.sin(turn), Math.cos(turn)],
        top: Math.min(CUT_TOP, crownAt(x)),
      });
    }
    for (let i = 1; i <= 3; i++) {
      const turn = lerp(1.05, Math.PI / 2, i / 3);
      line.push({
        from: [CUT_END + i * 0.13, -5.66 - i * 1.25],
        out: [Math.sin(turn), Math.cos(turn)],
      });
    }
    for (let z = -12.5; z > -150; z -= z > -60 ? 2.6 : 5) {
      // The flank leaves the hill at 2.4 to 5.2 m, wherever that is on this row.
      const rise = 3.8 + 1.4 * wander(z, seed);
      let x = 20.6;
      while (x > 8 && over(side * x, z) - ground(side * x, z) < rise) x -= 0.35;
      if (x <= 8) break; // the foothills have it from here
      line.push({ from: [x, z], out: [1, 0] });
    }

    const rows = line.length;
    const start = positions.length / 3;
    let past = 0; // metres since the wing's end
    let reach = 0; // how far the last held ray went
    line.forEach(({ from, out, top: cut }, row) => {
      const before = line[Math.max(0, row - 1)].from;
      const x0 = from[0],
        z0 = from[1];
      const top = cut ?? Math.max(over(side * x0, z0), 0);
      const inside = cut ? top + 0.6 : over(side * (x0 - out[0] * 0.6), z0 - out[1] * 0.6);
      const base = ground(side * x0, z0);
      const fall = Math.max(0.05, top - base);
      const held = meetWing(wing, from, out);
      const slope = THREE.MathUtils.clamp((inside - top) / 0.6, 0.45, 1.15);
      if (!held) past += Math.hypot(x0 - before[0], z0 - before[1]) + 0.35;
      const free = clamp01(past / 2.2);
      if (held) reach = held.reach;
      // How far the foot runs. It grows once round the wall, and never evens out.
      const s = z0 + x0 * 0.6;
      const natural = Math.max(1.6, fall * (1.75 + 0.55 * free + 0.6 * free * wander(s, seed + 3)));
      const run = held ? held.reach : lerp(reach + 0.5, natural, smooth(past, 0, 6.5));
      const end = held ? held.top - 0.24 : lerp(0.3, base - 0.3, clamp01(past / 1.1));
      const bend = held ? 0.45 : THREE.MathUtils.clamp(fall / slope / run, 0.2, 0.5);
      for (let k = 0; k <= ACROSS; k++) {
        // Closer together near the foot, where the ground turns.
        const t = Math.max(0, k - 1) / (ACROSS - 1);
        const d = run * (2 * t * (1 - t) * bend + t * t);
        const x = side * (x0 + out[0] * d),
          z = z0 + out[1] * d;
        let y: number;
        if (held) {
          y = lerp(top, end, Math.pow(d / run, 0.85));
        } else {
          const g = ground(x, z);
          const settle = smooth(t, 0.55, 1);
          y =
            lerp(base, g, settle) + fall * (1 - t) ** 2 - (g - end + base - g) * smooth(t, 0.78, 1);
          // Hummocks of slipped turf, none at either edge.
          y +=
            4 * t * (1 - t) * 0.17 * Math.min(1, fall / 2) *
            (wander(s + d * 1.3, seed + 7) + 0.7 * Math.sin(z * 0.9 + x * 0.6 + seed)); // prettier-ignore
        }
        if (k <= 1) y = cut === undefined ? top - 0.03 : top + 0.02;
        if (k === 0) positions.push(x - side * out[0] * 1.1, y - 0.25, z - out[1] * 1.1);
        else positions.push(x, y, z);
        const [wx, wz] = world(x, z);
        lawnRatio(wx, wz, green);
        if (k === 0) {
          if (cut !== undefined) cutColour(x, top, seedOf(place), bare);
          else if (over(x, z, bare) < -1) ROUGH.forEach((c, ch) => (bare[ch] = c));
        }
        // The hill's own rough grass, then the lawn, in tongues.
        const mix = held
          ? 0.2 + 0.3 * t
          : smooth(t + 0.16 * wander(s * 1.1 + 9, seed + 5), 0.18, 0.86);
        // Rain gathers at the foot of a bank: a shade richer just above the lawn.
        const damp = 1 - 0.13 * Math.sin(Math.PI * smooth(t, 0.35, 1)) * free;
        for (let ch = 0; ch < 3; ch++) colours.push(lerp(bare[ch], green[ch], mix) * damp);
        uvs.push(x0 + d, -z);
      }
    });
    for (let row = 0; row < rows - 1; row++)
      for (let k = 0; k < ACROSS; k++) {
        const a = start + row * (ACROSS + 1) + k,
          b = a + ACROSS + 1;
        if (side > 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }

  const feet = positions.length / 3;
  layBrow(place, positions, colours, uvs, indices);

  const fill = new THREE.BufferGeometry();
  fill.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  fill.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  fill.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  fill.setIndex(indices);
  fill.computeVertexNormals();
  levelTheEdge(fill, ACROSS + 1, feet);
  // The slope's own rows likewise: the tucked edges must not shade it.
  const n = fill.getAttribute('normal');
  for (let i = feet; i < n.count; i++) {
    const k = (i - feet) % BROW_ROWS;
    const from = k < 2 ? i - k + 2 : k === BROW_ROWS - 1 ? i - 1 : i;
    n.setXYZ(i, n.getX(from), n.getY(from), n.getZ(from));
  }
  const joined = mergeGeometries([hill, fill]);
  fill.dispose();
  if (!joined) throw new Error('Could not join the tunnel hill and its foot');
  joined.name = 'footed-tunnel-hill';
  joined.computeBoundingBox();
  joined.computeBoundingSphere();
  return joined;
}

/** The cut beside the portal: where it stands, how high, how far out it reaches. */
const cutAt = (x: number) => -0.65 * Math.max(0, Math.abs(x) - 6.3);
const CUT_TOP = 7.3;
const CUT_END = 14.7;
const BROW_ROWS = 9;
/** Rough grass with the earth showing through where it slips, above and below one line. */
function cutColour(x: number, y: number, seed: number, out: number[]) {
  const slip = clamp01(
    0.34 + 0.5 * wander(x * 2.3 - y * 1.7, seed) - 0.05 * Math.max(0, y - CUT_TOP)
  );
  const shade = 0.95 + 0.06 * Math.sin(x * 1.1 + y * 0.8);
  for (let ch = 0; ch < 3; ch++) out[ch] = lerp(ROUGH[ch], SOIL[ch], slip * 0.7) * shade;
}
/** How far the new earth stands in front of the old. */
const PROUD = 0.22;

/**
 * The slope over the portal. The hill's own is a fan of long triangles that sinks
 * behind the plane it was meant to lie in, and drew a dark groove down each side of
 * the crown. This lies a hand in front of it, on that plane, and is grassed over.
 */
function layBrow(
  place: EarthPlace,
  positions: number[],
  colours: number[],
  uvs: number[],
  indices: number[]
) {
  const start = positions.length / 3;
  const across = 30,
    up = BROW_ROWS - 1;
  const seed = seedOf(place);
  const tint = [0, 0, 0];
  for (let i = 0; i <= across; i++) {
    const x = lerp(-CUT_END, CUT_END, i / across);
    const crown = crownAt(x);
    const foot = Math.min(CUT_TOP, crown);
    for (let k = 0; k <= up; k++) {
      // First and last rows are tucked into the hill, below and behind the slope.
      const v = clamp01((k - 1) / (up - 2));
      const rise = lerp(foot, crown, v);
      const swell =
        Math.sin(Math.PI * v) *
        Math.min(1, (crown - foot) / 3) *
        (0.3 + 0.2 * wander(x * 1.9, seed));
      let y = rise + swell * 0.4;
      let z = cutAt(x) - (rise - foot) * 1.25 + PROUD + swell;
      // Nothing hangs into the bore's own opening.
      if (k === 0) [y, z] = [y - (Math.abs(x) > 7.4 ? 0.5 : 0), z - 0.35];
      if (k === up) [y, z] = [y - 0.3, z - 1.5];
      positions.push(x, y, z);
      cutColour(x, y, seed, tint);
      colours.push(tint[0], tint[1], tint[2]);
      uvs.push(x, y * 1.6);
    }
  }
  for (let i = 0; i < across; i++)
    for (let k = 0; k < up; k++) {
      const a = start + i * (up + 1) + k,
        b = a + up + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
}

/** The last two columns take the lawn's light: their normals turn upright. */
function levelTheEdge(geometry: THREE.BufferGeometry, columns: number, count: number) {
  const n = geometry.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // The tucked column and the one on the hill take the open slope's normal.
    const column = i % columns;
    const t = column / (columns - 1);
    v.fromBufferAttribute(n, column < 2 ? i - column + 2 : i)
      .lerp(UP, smooth(t, 0.5, 0.95) * 0.85)
      .normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Splayed brick wings for the railway portals, which had none: the hill's cut
 * face stood bare on either side of the arch. A battered wall with a stone cap,
 * stepping down from the pier into the fill. Clear of the line (|x| above 6.6)
 * and of the boundary fence, which starts further out along the track.
 */
export function createRailWings(): { brick: THREE.BufferGeometry; cap: THREE.BufferGeometry } {
  const { start, dir, length, high, low } = RAIL_WING;
  const angle = Math.atan2(dir[1], dir[0]);
  const bricks: THREE.BufferGeometry[] = [],
    caps: THREE.BufferGeometry[] = [];
  const steps = 5;
  for (const side of [-1, 1] as const) {
    const pose = (g: THREE.BufferGeometry) => {
      g.rotateY(side > 0 ? -angle : Math.PI + angle);
      g.translate(side * start[0], 0, start[1]);
      return g;
    };
    const shape = new THREE.Shape();
    shape.moveTo(-0.2, -0.5);
    shape.lineTo(length, -0.5);
    // Stepped courses, each under its own stone.
    for (let i = steps - 1; i >= 0; i--) {
      const y = lerp(high, low, (i + 0.5) / steps);
      shape.lineTo(((i + 1) / steps) * length, y);
      shape.lineTo((i / steps) * length - (i === 0 ? 0.2 : 0), y);
      const cap = new THREE.BoxGeometry(length / steps + 0.16, 0.2, 0.98);
      cap.translate(((i + 0.5) / steps) * length, y + 0.09, 0);
      const uv = cap.getAttribute('uv');
      for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * 0.4, uv.getY(v) * 0.3);
      caps.push(pose(cap.toNonIndexed()));
      cap.dispose();
    }
    shape.closePath();
    const wall = new THREE.ExtrudeGeometry(shape, { depth: 0.8, steps: 1, bevelEnabled: false });
    wall.translate(0, 0, -0.4);
    const uv = wall.getAttribute('uv');
    // The portal's brick map is laid at 3 m a repeat.
    for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) / 3, uv.getY(v) / 3);
    bricks.push(pose(wall));
  }
  const brick = mergeGeometries(bricks)!;
  const cap = mergeGeometries(caps)!;
  [...bricks, ...caps].forEach((g) => g.dispose());
  brick.name = 'railway-portal-wings';
  cap.name = 'railway-portal-wing-caps';
  for (const g of [brick, cap]) g.computeBoundingSphere();
  return { brick, cap };
}

const smoothMax = (a: number, b: number, k: number) => {
  const h = clamp01(0.5 + (a - b) / (2 * k));
  return lerp(b, a, h) + k * h * (1 - h);
};

/** The headwall's top line (riverGeometry.ts `wall`), a hand under the coping. */
const headwallTop = (x: number) => {
  const a = Math.abs(x);
  return (a <= 12 ? 4.46 : lerp(4.46, 0.3, (a - 12) / 6)) - 0.22;
};
const BANK = { half: 40, back: 42, bore: 10.18, spring: -7, face: 0.75 } as const;

/**
 * The mound over a river arch: a broad, uneven bank that leaves the headwall just
 * under its coping, spreads as it goes back, and settles into the meadow and the
 * channel's own sloping sides wherever it meets them. In the culvert's frame
 * (water at -z), for one scale of 1 (`width` 20).
 */
export function createRiverArchBank(
  worldX: number,
  worldZ: number,
  rotation: number,
  segments: number,
  datum: number
): THREE.BufferGeometry {
  const cos = Math.cos(rotation),
    sin = Math.sin(rotation);
  const seed = worldX * 0.031 + worldZ * 0.017;
  const world = (x: number, z: number): Vec2 => [
    worldX + x * cos + z * sin,
    worldZ - x * sin + z * cos,
  ];
  const ground = (x: number, z: number) => {
    const [wx, wz] = world(x, z);
    return datum + sampleTerrainGroundHeight(wx, wz, segments);
  };
  const mound = (x: number, z: number) => {
    const back = Math.max(0, z - BANK.face);
    const broad = 4.35 * Math.exp(-((Math.abs(x) / (15.5 + 1.8 * wander(z * 1.6, seed))) ** 2.6));
    const wall = Math.abs(x) <= 18 ? headwallTop(x) : 0.08 - (Math.abs(x) - 18) * 0.42;
    const top = lerp(wall, broad - 0.3, smooth(back, 0.4, 9));
    // One long shoulder and a hollow, so the back is no roll of turf.
    const end = 27 + 5 * wander(x * 1.1 + 20, seed + 2);
    const fall = 1 - smooth(z, 6, end);
    const lumps =
      0.3 * wander(x * 1.3 + z * 0.8, seed + 4) + 0.18 * Math.sin(z * 0.7 - x * 0.35 + seed);
    return lerp(-1.5, top, fall) + lumps * smooth(back, 1, 6) * fall;
  };

  const xs: number[] = [];
  for (let x = -BANK.half; x < -18; x += 2.2) xs.push(x);
  xs.push(-18.06, -18, -15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15, 18, 18.06);
  for (let x = BANK.half; x > 18; x -= 2.2) xs.push(x);
  xs.sort((a, b) => a - b);
  const deep = 23,
    lip = 6; // rows that only the ends beyond the wall have, coming forward round it
  const positions: number[] = [],
    colours: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const green = [0, 0, 0];
  const crossed = artOn('finWater');
  for (const x of xs) {
    // Past the wall's ends the bank comes forward round them, down to the water.
    const outside = Math.abs(x) > 18.03;
    for (let k = 0; k <= deep; k++) {
      const z =
        k < lip
          ? lerp(BANK.face, outside ? -3.4 : BANK.face, 1 - k / lip)
          : lerp(BANK.face, BANK.back, ((k - lip) / (deep - lip)) ** 1.35);
      const g = ground(x, z);
      let m = mound(x, z);
      // Round the wall's end it falls away faster and faster, to well under the water.
      const front = Math.max(0, BANK.face - z);
      const fall = front * 0.5 + front ** 2 * 0.3;
      m -= fall;
      const covered = Math.abs(x) < 19 && z < 23;
      // Over the channel's hidden end there is no lawn to meet, only the mound.
      const lawn = covered ? lerp(-6, g, smooth(Math.max(Math.abs(x) - 14, z - 15), 0, 6)) : g;
      let y = smoothMax(m, lawn, 0.9);
      // Below the lawn wherever the mound has run out, never in its plane.
      const proud = smooth(m - g, -0.75, 0.35);
      y -= (1 - proud) * 0.62;
      if (Math.abs(x) <= 18 && z < 3)
        y = Math.min(y, lerp(headwallTop(x), 9, (z - BANK.face) / 2.25));
      if (crossed) y = underLane(x, z, y, g, fall);
      const edge = Math.max(Math.abs(x) / BANK.half, z / BANK.back);
      if (edge > 0.98) y = Math.min(y, g - 0.4);
      positions.push(x, y, z);
      const [wx, wz] = world(x, z);
      lawnRatio(wx, wz, green);
      // Rough grass on the mound; worn earth along the top of the wall.
      const rough = smooth(m - g, 0.5, 3) * (0.75 + 0.25 * wander(x + z, seed + 6));
      const worn = 0.5 * (1 - smooth(z - BANK.face, 0.2, 1.6)) * (Math.abs(x) < 18 ? 1 : 0);
      const shade = 0.96 + 0.06 * Math.sin(wx * 0.31 - wz * 0.13);
      for (let ch = 0; ch < 3; ch++) {
        const sward = lerp(green[ch], ROUGH[ch], rough * 0.7);
        colours.push(lerp(sward, SOIL[ch], worn) * shade);
      }
      uvs.push(x, -z);
    }
  }
  const rows = deep + 1;
  for (let c = 0; c < xs.length - 1; c++)
    for (let k = 0; k < deep; k++) {
      if (k < lip && Math.max(Math.abs(xs[c]), Math.abs(xs[c + 1])) < 18.03) continue;
      const a = c * rows + k,
        b = a + rows;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roof.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roof.setIndex(indices);
  roof.computeVertexNormals();
  const lining = boreLining();
  const lane = crossed
    ? laneRibbon(ground, (x, z) => {
        lawnRatio(...world(x, z), green);
        return green.map((g, k) => lerp(g, ROUGH[k], 0.45));
      })
    : null;
  const bank = mergeGeometries(lane ? [roof, lining, lane] : [roof, lining]);
  lane?.dispose();
  roof.dispose();
  lining.dispose();
  if (!bank) throw new Error('Could not assemble the river bank');
  bank.name = 'river-arch-bank';
  bank.computeBoundingBox();
  bank.computeBoundingSphere();
  return bank;
}
/** Rough grass and bare earth over the same map (Tunnel.tsx's own two). */
const ROUGH = [0.7, 0.93, 0.35] as const;
const SOIL = [1.2, 0.68, 1.3] as const;

/** The inside of the arch between the headwall and the dark: seen from the water. */
function boreLining(): THREE.BufferGeometry {
  const { bore, spring, face } = BANK;
  const low = Math.asin((-5 - spring) / bore);
  const positions: number[] = [],
    colours: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const a = lerp(low, Math.PI - low, i / steps);
    // It closes in as it goes back, past the edge of the dark it ends on.
    for (const z of [face, 3.7]) {
      const r = z > face ? bore - 0.32 : bore;
      positions.push(Math.cos(a) * r, spring + Math.sin(a) * r, z);
      colours.push(0.42, 0.34, 0.5);
      uvs.push(a * bore, z);
    }
    if (i < steps) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
