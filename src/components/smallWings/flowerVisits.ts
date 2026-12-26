/**
 * Butterflies and bumble bees on the valley's own flowers (art entry G9). The flower beds
 * are found through `allGardens()`, so a bed somebody plants tomorrow has its butterflies
 * too. Where an insect is at any second is worked out from the second alone.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import type { Garden } from '../garden/gardens';
import { WIDEST_HEAD } from '../garden/plantHabits';
import { MARK_STRIDE, PLANT } from '../garden/plantMarks';
import { chance, smoother, wrap } from '../birds/birdAir';
import type { WingKind } from './insectAtlas';
import type { InsectPose } from './insectMesh';

/** Where an insect stands on a flower, and which way the flower looks. */
export interface Flower {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}
export interface Patch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly flowers: readonly Flower[];
  readonly seed: number;
  readonly butterflies: number;
  readonly bees: number;
}

/** Metres across one patch: an insect keeps to it, so it never flies through a wall. */
const PATCH = 2.2;
const FEWEST = 5,
  MOST = 28;
const HIGHEST = 2.6;

const _at = new THREE.Vector3(),
  _up = new THREE.Vector3();

export function findPatches(gardens: Iterable<Garden>): Patch[] {
  const cells = new Map<string, Flower[]>();
  // As wide as `GardenField` draws them.
  const head = artOn('finShops') ? WIDEST_HEAD : Infinity;
  for (const { marks, place } of gardens)
    for (let m = 0; m < marks.length; m += MARK_STRIDE) {
      const kind = marks[m];
      if (kind === PLANT.leaf || kind === PLANT.far) continue;
      _up.set(marks[m + 11], marks[m + 12], marks[m + 13]).normalize();
      const rise =
        kind === PLANT.spike
          ? marks[m + 6] * 0.85
          : 0.43 * Math.min(head, 1.12 * Math.max(marks[m + 5], marks[m + 6], marks[m + 7]));
      _at.set(marks[m + 2], marks[m + 3], marks[m + 4]).addScaledVector(_up, rise);
      _at.applyMatrix4(place);
      _up.transformDirection(place);
      if (_at.y > HIGHEST || _up.y < -0.2) continue;
      const key = `${Math.floor(_at.x / PATCH)},${Math.floor(_at.z / PATCH)}`;
      const cell = cells.get(key) ?? [];
      cells.set(key, cell);
      cell.push({ x: _at.x, y: _at.y, z: _at.z, nx: _up.x, ny: _up.y, nz: _up.z });
    }
  const patches: Patch[] = [];
  for (const all of cells.values()) {
    if (all.length < FEWEST) continue;
    // The order in which beds were found may differ from one visit to the next.
    all.sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
    const every = Math.max(1, all.length / MOST);
    const flowers: Flower[] = [];
    for (let i = 0; i < all.length; i += every) flowers.push(all[Math.floor(i)]);
    const middle = flowers.reduce(
      (sum, f) => [sum[0] + f.x, sum[1] + f.y, sum[2] + f.z],
      [0, 0, 0]
    );
    const [x, y, z] = middle.map((n) => n / flowers.length);
    const seed = Math.floor(chance(Math.round(x * 10), Math.round(z * 10)) * 1e5);
    const lucky = chance(seed, 1);
    patches.push({
      x,
      y,
      z,
      flowers,
      seed,
      butterflies: lucky < 0.1 ? 0 : lucky < 0.45 ? 1 : lucky < 0.8 ? 2 : 3,
      bees: 1 + Math.floor(chance(seed, 2) * 2.4),
    });
  }
  return patches;
}

const SHARE: readonly (readonly [WingKind, number])[] = [
  ['tortoiseshell', 0.22],
  ['white', 0.42],
  ['peacock', 0.6],
  ['blue', 0.75],
  ['admiral', 0.88],
  ['brimstone', 1],
];
/** Half the spread of its wings, beats a second, whether it basks with them open. */
const HABIT: Record<WingKind, { size: number; beats: number; basks: number; glides: number }> = {
  peacock: { size: 0.054, beats: 8.2, basks: 1, glides: 0.4 },
  tortoiseshell: { size: 0.046, beats: 9.4, basks: 1, glides: 0.25 },
  admiral: { size: 0.056, beats: 8, basks: 0.9, glides: 0.45 },
  white: { size: 0.054, beats: 7.6, basks: 0.12, glides: 0 },
  brimstone: { size: 0.051, beats: 8, basks: 0, glides: 0.1 },
  blue: { size: 0.033, beats: 12, basks: 0.6, glides: 0 },
  moth: { size: 0.033, beats: 13, basks: 0, glides: 0 },
};
export const habitOf = (kind: WingKind) => HABIT[kind];
export function butterflyKind(patch: Patch, i: number): WingKind {
  const c = chance(patch.seed + i * 17, 3);
  return SHARE.find(([, until]) => c < until)![0];
}

/** Which flower it goes to on its `k`th visit; two of a patch never share one. */
function flowerFor(patch: Patch, i: number, of: number, k: number): Flower {
  const { flowers, seed } = patch;
  const own = Math.max(1, Math.floor(flowers.length / of));
  const pick = Math.floor(chance(seed + i * 31 + k * 7, 4) * own);
  return flowers[(pick * of + i) % flowers.length];
}

const place = { x: 0, y: 0, z: 0 },
  ahead = { x: 0, y: 0, z: 0 };
type Spot = typeof place;

function fly(a: Flower, b: Flower, e: number, high: number, wide: number, out: Spot): void {
  const lift = 4 * e * (1 - e);
  out.x = a.x + (b.x - a.x) * e + (a.nx + b.nx) * wide * lift;
  out.y = a.y + (b.y - a.y) * e + high * lift;
  out.z = a.z + (b.z - a.z) * e + (a.nz + b.nz) * wide * lift;
}

/** Each beat throws it off its line, this way and that. */
function stray(s: number, at: number, to: Spot, by: number): void {
  const v = at * 6.283;
  to.x += by * 0.085 * (Math.sin(v * 0.83 + s) + 0.55 * Math.sin(v * 2.1 + s * 1.7));
  to.y += by * 0.05 * (Math.sin(v * 1.31 + s * 2.3) + 0.5 * Math.sin(v * 2.7 + s));
  to.z += by * 0.085 * (Math.sin(v * 0.71 + s * 3.1) + 0.55 * Math.sin(v * 1.9 + s * 0.6));
}

/** Butterfly `i` of a patch at `t` seconds. Returns its kind. */
export function butterflyAt(
  patch: Patch,
  i: number,
  t: number,
  still: boolean,
  out: InsectPose
): WingKind {
  const kind = butterflyKind(patch, i);
  const { size, beats, basks, glides } = HABIT[kind];
  const s = patch.seed + i * 101;
  const every = 8 + 4.5 * chance(s, 5);
  const n = still ? 0.8 : t / every + chance(s, 6);
  const k = Math.floor(n),
    into = (n - k) * every;
  const to = flowerFor(patch, i, patch.butterflies, k),
    from = flowerFor(patch, i, patch.butterflies, k - 1);
  const far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const flight = 1.9 + far * 0.75;
  const yaw = (m: number) => chance(s + m, 7) * Math.PI * 2;
  out.size = size * (0.92 + 0.16 * chance(s, 8));
  out.light = 1;
  out.sweep = 0;
  out.flex = 0;
  // On the flower: it turns a little, opens to the sun and shuts again.
  const sat = into - flight;
  const slow = 0.5 - 0.5 * Math.cos((sat + 4 * chance(s + k, 9)) * (1.1 + 0.8 * chance(s, 10)));
  const open = basks > 0.5 || chance(s + k, 11) < basks ? 1 : 0;
  const rest = 1.42 - open * (1.18 * smoother(sat / 1.4)) * (0.35 + 0.65 * slow);
  const facing = yaw(k) + 0.5 * smoother((sat - 2.2) / 0.7) * (chance(s + k, 12) - 0.5);
  if (still || into >= flight) {
    out.x = to.x;
    out.y = to.y + out.size * 0.16;
    out.z = to.z;
    out.yaw = facing;
    // It sits along the flower: level on one that looks up, head up on one that looks out.
    out.pitch = 0.12 + (1 - Math.max(0, to.ny)) * 0.5;
    out.roll = 0;
    out.wing = still ? 0.4 : rest;
    return kind;
  }
  const u = into / flight;
  const high = 0.22 + 0.4 * chance(s + k, 13),
    wide = 0.1 + 0.16 * chance(s + k, 14);
  fly(from, to, smoother(u), high, wide, place);
  fly(from, to, smoother(Math.min(1, u + 0.07)), high, wide, ahead);
  // It never holds a line: each beat throws it up, and it sideslips between.
  const loose = Math.sin(Math.PI * u) ** 0.7;
  const w = t * 6.283;
  stray(s, t, place, loose);
  stray(s, t + 0.07 * flight, ahead, Math.sin(Math.PI * Math.min(1, u + 0.07)) ** 0.7);
  const phase = w * beats + s;
  // Bursts of beats, and between them a moment on open wings.
  const glide = glides * smoother((Math.sin(w * 0.55 + s) - 0.55) / 0.25) * loose;
  out.x = place.x;
  out.y = place.y + out.size * 0.16 + 0.35 * out.size * Math.sin(phase + 2.2) * loose * (1 - glide);
  out.z = place.z;
  const way = Math.atan2(ahead.x - place.x, ahead.z - place.z);
  const settle = smoother((u - 0.8) / 0.2),
    leave = smoother(u / 0.15);
  const first = yaw(k - 1) + 0.5 * (chance(s + k - 1, 12) - 0.5);
  let heading = first + wrap(way - first) * leave;
  heading += wrap(facing - heading) * settle;
  out.yaw = heading;
  out.pitch = 0.3 + 0.12 * Math.sin(phase + 1);
  out.roll = 0.3 * Math.sin(w * 0.7 + s) * loose;
  const beat = 0.42 + 0.98 * Math.sin(phase);
  const flying = beat * (1 - glide) + 0.24 * glide;
  // From shut over its back to the first stroke, and to shut again as its feet touch.
  const held = smoother(u / 0.05) * smoother((1 - u) / 0.05);
  out.wing = 1.42 + (flying - 1.42) * held;
  out.flex = -0.32 * Math.cos(phase) * held * (1 - glide);
  return kind;
}

/** Bumble bee `i` of a patch: a short visit to one flower after another, buzzing between. */
export function bumbleAt(
  patch: Patch,
  i: number,
  t: number,
  still: boolean,
  out: InsectPose
): void {
  const s = patch.seed + 5000 + i * 77;
  const every = 2.6 + 1.6 * chance(s, 20);
  const n = still ? 0.8 : t / every + chance(s, 21);
  const k = Math.floor(n),
    u = n - k;
  // It works along the patch: the next flower is a near one.
  const { flowers } = patch;
  const at = (m: number) =>
    flowers[
      (((m * 2 + Math.floor(chance(s + m, 22) * 4) + i * 9) % flowers.length) + flowers.length) %
        flowers.length
    ];
  const from = at(k - 1),
    to = at(k);
  const air = 0.42;
  const e = smoother(Math.min(1, u / air));
  fly(from, to, e, 0.1 + 0.12 * chance(s + k, 23), 0.05, place);
  const up = u < air ? Math.sin((Math.PI * u) / air) : 0;
  const buzz = t * 31 + s;
  out.size = 0.029 * (0.9 + 0.25 * chance(s, 24));
  out.x = place.x + 0.012 * up * Math.sin(buzz * 0.7);
  out.y = place.y + out.size * 0.12 + 0.01 * up * Math.sin(buzz);
  out.z = place.z + 0.012 * up * Math.cos(buzz * 0.6);
  const way = Math.atan2(to.x - from.x, to.z - from.z);
  const walk = u > air ? Math.sin((u - air) * 9) * 0.6 : 0;
  out.yaw = way + walk;
  out.pitch = 0.18 * up - (u > air ? 0.25 : 0);
  out.roll = 0.12 * up * Math.sin(buzz * 0.3);
  out.light = 1;
  out.flex = 0;
  const flies = smoother(up * 5);
  out.sweep = 1.2 * (1 - flies);
  out.wing = 0.1 + flies * (0.25 + 0.3 * Math.sin(t * 97 + s));
}
