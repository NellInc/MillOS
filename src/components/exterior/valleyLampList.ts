/**
 * THE VALLEY'S LAMPS, FOUND IN THE SCENE (E11).
 *
 * Every lamp in the valley is a lit glass drawn with a lamp-glass material, and most have a painted
 * disc on the ground under them. Three hundred fittings in thirty files, and no list of them. So
 * they are read from the scene itself once it has settled: a lamp somebody adds tomorrow lights
 * what stands beside it without a line written here.
 *
 * Many files merge the glass of several lamps into one mesh (the town hall's pair, a whole
 * platform's row). `glassParts` takes such a mesh apart again, so each lamp gets its own place in
 * the order of lighting, its own light and its own halo.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { FieldLamp } from '../../shaders/lampField';

/** One lit glass, in the world. */
export interface LampGlass {
  object: THREE.Object3D;
  /** Instance index, or -1. */
  index: number;
  x: number;
  y: number;
  z: number;
  /** Half its widest side, in metres. */
  half: number;
  /** A yard head's flat lens, which shines down, not a lantern's glass, which shines round. */
  flat: boolean;
  /** Drawn when it was found: a fitting can be hidden with distance. */
  drawn: boolean;
}

export interface LampPool {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Lux straight under it and the age of its glass, where a place needs its own (`lampLook`). */
  lux?: number;
  warmth?: number;
}
/** What a pool's mesh may carry in `userData.lampLook`. */
export type LampLook = Readonly<Pick<LampPool, 'lux' | 'warmth'>>;

/** Glass closer than this belongs to one lamp: the panes of a lantern. */
const PANE_GAP = 0.14;
const parts = new WeakMap<THREE.BufferGeometry, THREE.Box3[]>();

/** The separate pieces of a merged lens, as boxes in the geometry's own space. */
export function glassParts(geometry: THREE.BufferGeometry): readonly THREE.Box3[] {
  const known = parts.get(geometry);
  if (known) return known;
  const position = geometry.getAttribute('position');
  if (!position) return [];
  const index = geometry.getIndex();
  const count = index?.count ?? position.count;
  const start = Math.max(0, geometry.drawRange.start);
  const end = Math.min(count, start + geometry.drawRange.count);
  // Vertices that share a place are one vertex: flat-shaded faces do not share indices.
  const places = new Map<string, number>();
  const parent: number[] = [];
  const point = new THREE.Vector3();
  const spots: THREE.Vector3[] = [];
  const root = (i: number): number => {
    let at = i;
    while (parent[at] !== at) at = parent[at] = parent[parent[at]];
    return at;
  };
  const spot = (corner: number): number => {
    point.fromBufferAttribute(position, index ? index.getX(corner) : corner);
    const key = `${Math.round(point.x * 1000)},${Math.round(point.y * 1000)},${Math.round(point.z * 1000)}`;
    let at = places.get(key);
    if (at === undefined) {
      at = parent.length;
      places.set(key, at);
      parent.push(at);
      spots.push(point.clone());
    }
    return at;
  };
  for (let i = start; i + 2 < end; i += 3) {
    const a = root(spot(i));
    for (const other of [spot(i + 1), spot(i + 2)]) parent[root(other)] = a;
  }
  const byRoot = new Map<number, THREE.Box3>();
  spots.forEach((place, i) => {
    const at = root(i);
    const box = byRoot.get(at) ?? new THREE.Box3();
    byRoot.set(at, box.expandByPoint(place));
  });
  let boxes = [...byRoot.values()];
  for (let joined = true; joined; ) {
    joined = false;
    const kept: THREE.Box3[] = [];
    for (const box of boxes) {
      const near = kept.find((other) => box.clone().expandByScalar(PANE_GAP).intersectsBox(other));
      if (near) {
        near.union(box);
        joined = true;
      } else kept.push(box);
    }
    boxes = kept;
  }
  parts.set(geometry, boxes);
  return boxes;
}

/** Things that move carry their own light with them; the field holds only lamps that stand still. */
const MOVING = /^railway-train$|forklift|^truck|^canal-boat-under-way$/i;

function drawnInTree(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent)
    if (!node.visible) return false;
  return true;
}
export function moves(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent)
    if (MOVING.test(node.name)) return true;
  return false;
}

/** Every lamp glass and every ground disc now in the scene. */
export function findLamps(
  scene: THREE.Object3D,
  isGlass: (mesh: THREE.Mesh) => boolean,
  poolMaterial: THREE.Material
): { glasses: LampGlass[]; pools: LampPool[] } {
  const glasses: LampGlass[] = [];
  const pools: LampPool[] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const world = new THREE.Matrix4();
  scene.traverse((object) => {
    // A lamp whose glass is part of a larger mesh marks its burner instead.
    const burner = object.userData?.lampBurner;
    if (typeof burner === 'number' && !moves(object)) {
      const { x, y, z } = centre.setFromMatrixPosition(object.matrixWorld);
      const drawn = drawnInTree(object);
      glasses.push({ object, index: -1, x, y, z, half: burner, flat: false, drawn });
      return;
    }
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pool = mesh.material === poolMaterial;
    if ((!pool && !isGlass(mesh)) || moves(mesh)) return;
    const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh
      ? (mesh as THREE.InstancedMesh)
      : null;
    const drawn = drawnInTree(mesh);
    const pieces = glassParts(mesh.geometry);
    for (let i = 0; i < (instanced?.count ?? 1); i += 1) {
      world.copy(mesh.matrixWorld);
      if (instanced) {
        const own = new THREE.Matrix4();
        instanced.getMatrixAt(i, own);
        world.multiply(own);
      }
      for (const piece of pieces) {
        box.copy(piece).applyMatrix4(world);
        box.getSize(size);
        box.getCenter(centre);
        const { x, y, z } = centre;
        const wide = Math.max(size.x, size.z);
        if (!(Math.max(wide, size.y) > 0.004)) continue;
        if (pool)
          pools.push({
            x,
            y,
            z,
            radius: wide / 2,
            ...(mesh.userData?.lampLook as LampLook | undefined),
          });
        else
          glasses.push({
            object: mesh,
            index: instanced ? i : -1,
            x,
            y,
            z,
            half: Math.max(wide, size.y) / 2,
            flat: size.y < 0.4 * wide,
            drawn,
          });
      }
    }
  });
  return { glasses, pools };
}

export type LampPlace = Readonly<Record<'x' | 'y' | 'z', number>>;

/** Whether two lists name the same places, to a tenth of a metre, in any order and however often. */
export function samePlaces(a: readonly LampPlace[], b: readonly LampPlace[]): boolean {
  const inside = (list: readonly LampPlace[], { x, y, z }: LampPlace) =>
    list.some((p) => Math.abs(p.x - x) < 0.1 && Math.abs(p.z - z) < 0.1 && Math.abs(p.y - y) < 0.1);
  return a.every((place) => inside(b, place)) && b.every((place) => inside(a, place));
}

/** A lamp's own number from 0 to 1, from the half metre it stands on. */
function habit(x: number, z: number): number {
  let n = Math.imul(Math.round(x * 2), 374761393) + Math.imul(Math.round(z * 2), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** The square, where dusk begins. */
const [HOME_X, , HOME_Z] = SITE_LAYOUT.cameras.square.target;
/** Lamps this far off are the last to come on. */
const LAST_AT = 330;
/** How much of the order is the way out from the square; the rest is each lamp's own habit. */
const OUTWARD = 0.72;

/**
 * When a lamp comes on, from 0 (first) to 1 (last). Mostly by its distance from the square, so
 * dusk is seen to run out along the lanes, with enough of its own habit that a row does not light
 * like a string of beads. From its place alone: the same lamp is always the same one to light.
 */
export function lampPhase(x: number, z: number): number {
  const way = Math.min(1, Math.hypot(x - HOME_X, z - HOME_Z) / LAST_AT);
  return OUTWARD * way + (1 - OUTWARD) * habit(x, z);
}

/** Lamps of one height this close together, in metres, come on together. */
const PAIR = 4.5;

/** Lux straight under a lamp. A square lamp's own light is 78 cd at 3.3 m, which is 7. */
export const LAMP_GROUND_LUX = 5;

/**
 * What each lamp gives. A lamp with a disc keeps the disc's reach. A lamp that already has one of
 * the renderer's own lights gives nothing here: it is listed only so that its glass and halo know
 * their turn.
 */
export function valleyLamps(
  glasses: readonly LampGlass[],
  pools: readonly LampPool[],
  lights: readonly { x: number; y: number; z: number }[],
  sight: (x: number, z: number, range: number) => Float32Array | null = () => null
): FieldLamp[] {
  const out: FieldLamp[] = [];
  const twin = (x: number, y: number, z: number, within: number) =>
    out.some((l) => Math.hypot(l.x - x, l.z - z) < within && Math.abs(l.y - y) < within * 2);
  const litAlready = (x: number, y: number, z: number) =>
    lights.some((l) => Math.hypot(l.x - x, l.z - z) < 1.5 && Math.abs(l.y - y) < 2.5);
  const used = new Set<LampGlass>();
  for (const pool of pools) {
    let best: LampGlass | null = null;
    let least = Math.max(1.4, 0.32 * pool.radius);
    for (const glass of glasses) {
      const rise = glass.y - pool.y;
      if (rise < 0.4 || rise > 18) continue;
      const aside = Math.hypot(glass.x - pool.x, glass.z - pool.z);
      if (aside < least) {
        least = aside;
        best = glass;
      }
    }
    const height = best ? best.y - pool.y : Math.min(8, Math.max(1.6, 0.72 * pool.radius));
    const [x, y, z] = [best?.x ?? pool.x, pool.y + height, best?.z ?? pool.z];
    if (twin(x, y, z, 0.35)) continue;
    if (best) used.add(best);
    const range = Math.min(40, Math.max(4, 2.1 * pool.radius));
    out.push({
      x,
      y,
      z,
      candela: litAlready(x, y, z) ? 0 : (pool.lux ?? LAMP_GROUND_LUX) * height * height,
      range,
      near: Math.min(7, Math.max(0.35, 0.55 * height)),
      up: best && !best.flat ? 0.4 : 0.03,
      warmth: pool.warmth ?? -1,
      phase: lampPhase(x, z),
      sight: null,
      glass: Math.min(1.2, best?.half ?? 0.15),
    });
  }
  for (const glass of glasses) {
    if (used.has(glass) || twin(glass.x, glass.y, glass.z, 0.35)) continue;
    const lantern = glass.half > 0.05 && glass.half < 0.45;
    out.push({
      x: glass.x,
      y: glass.y,
      z: glass.z,
      candela:
        lantern && !litAlready(glass.x, glass.y, glass.z) ? 45 * Math.min(0.3, glass.half) : 0,
      range: 5,
      near: 0.95,
      up: glass.flat ? 0.03 : 0.5,
      warmth: 0,
      phase: lampPhase(glass.x, glass.z),
      sight: null,
      glass: Math.min(1.2, glass.half),
    });
  }
  // The pair either side of a door is on one switch.
  out.forEach((lamp, i) => {
    const partner = out
      .slice(0, i)
      .find((l) => Math.abs(l.y - lamp.y) < 0.3 && Math.hypot(l.x - lamp.x, l.z - lamp.z) < PAIR);
    if (partner) lamp.phase = partner.phase;
  });
  for (const lamp of out) {
    // A run of glasses from new to old: no two lamps in a lane are quite the same colour.
    if (!(lamp.warmth > 0)) lamp.warmth = 0.2 + 0.7 * habit(lamp.z + 91, lamp.x - 37);
    if (lamp.candela > 0) lamp.sight = sight(lamp.x, lamp.z, lamp.range);
  }
  return out;
}
