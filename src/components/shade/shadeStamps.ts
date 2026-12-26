import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { WHEELCHAIR } from '../../constants/accessibilityLayout';
import { FORKLIFT_FRONT_AXLE, FORKLIFT_WHEELBASE } from '../../simulation/vehicles/forkliftTurn';
import { LORRY } from '../truckbay/millLorryBody';
import { YARD_TRACTOR_WHEELS } from '../truckbay/yardTractorGeometry';
import { TOOL_SIZE } from '../workers/workerToolCraft';
import type { SolidVehicle } from '../yardLife/valleyTrafficNow';
import { SHADE_LIFT, SMALL_FEET_LIFT } from './moverShadeMaterial';
import { SUN_TAKES, type ShadePatches } from './shadePatches';

/**
 * What shade each kind of body leaves (art entries A25 and G8). Sizes are half
 * sizes in metres with a soft edge; places are read from the drawn body, never
 * from the route it follows, so a patch cannot leave its wheel.
 */

const { smoothstep } = THREE.MathUtils;
const _at = new THREE.Vector3();
const _matrix = new THREE.Matrix4();

/** The floor under one body: a height and a slope at a point. */
export interface Floor {
  x: number;
  y: number;
  z: number;
  slopeX: number;
  slopeZ: number;
}

const LIFT_GONE = 0.14;
/** How much of a foot's shade is left when its sole is this far off the floor. */
export const footWeight = (lift: number): number =>
  lift < -0.12 ? 0 : 1 - smoothstep(lift, 0.012, LIFT_GONE);

const heightAt = (floor: Floor, x: number, z: number): number =>
  floor.y + (x - floor.x) * floor.slopeX + (z - floor.z) * floor.slopeZ;

/** Along each boot from the ankle: under the heel, and under the ball of the foot. */
const BOOT = [
  { along: 0.004, halfX: 0.026, halfZ: 0.03 },
  { along: 0.129, halfX: 0.032, halfZ: 0.058 },
] as const;

/** The share of a boot's shade that full sun takes away. */
const BOOT_SUN = 0.25;

/** Heel and toe of one boot; returns how firmly it stands. */
export function stampBoot(
  patches: ShadePatches,
  foot: THREE.Object3D,
  floor: Floor,
  gain: number
): number {
  foot.updateWorldMatrix(true, false);
  // Both authored boots point along local +Y, sole toward +Z.
  const m = foot.matrixWorld.elements;
  const length = Math.hypot(m[4], m[6]);
  if (length < 0.01) return 0;
  const sin = m[4] / length;
  const cos = m[6] / length;
  let firm = 0;
  for (const { along, halfX, halfZ } of BOOT) {
    const x = m[12] + along * m[4] + 0.023 * m[8];
    const z = m[14] + along * m[6] + 0.023 * m[10];
    const y = heightAt(floor, x, z);
    const lift = m[13] + along * m[5] + 0.023 * m[9] - y;
    const weight = footWeight(lift);
    firm = Math.max(firm, weight);
    patches.add(
      x,
      y,
      z,
      sin,
      cos,
      halfX,
      halfZ,
      // A lifted foot's shade spreads as it pales.
      0.115 + 0.5 * Math.max(0, lift),
      0.8 * weight * gain,
      floor.slopeX,
      floor.slopeZ,
      BOOT_SUN
    );
  }
  return firm;
}

/** Both boots and the soft dark under the whole body. */
export function stampPerson(
  patches: ShadePatches,
  root: THREE.Object3D,
  left: THREE.Object3D,
  right: THREE.Object3D,
  floor: Floor,
  gain: number
): void {
  const firm = Math.max(
    stampBoot(patches, left, floor, gain),
    stampBoot(patches, right, floor, gain)
  );
  if (firm < 0.05) return;
  const m = root.matrixWorld.elements;
  const length = Math.hypot(m[8], m[10]) || 1;
  patches.add(
    m[12],
    heightAt(floor, m[12], m[14]),
    m[14],
    m[8] / length,
    m[10] / length,
    0.1,
    0.08,
    0.42,
    0.44 * firm * gain,
    floor.slopeX,
    floor.slopeZ
  );
}

/** Under a bottle carrier on the floor; none while it is carried. Its own middle is its handle. */
export function stampCarrier(
  patches: ShadePatches,
  carrier: THREE.Object3D,
  floor: Floor,
  gain: number
): void {
  carrier.updateWorldMatrix(true, false);
  const m = carrier.matrixWorld.elements;
  const y = heightAt(floor, m[12], m[14]);
  const drop = TOOL_SIZE['sample-kit'][1];
  const firm = footWeight(m[13] - drop * Math.hypot(m[4], m[5], m[6]) - y);
  if (firm < 0.05) return;
  const length = Math.hypot(m[8], m[10]) || 1;
  const [sin, cos] = [m[8] / length, m[10] / length];
  patches.add(m[12], y, m[14], sin, cos, 0.05, 0.12, 0.09, 0.8 * firm * gain, 0, 0, BOOT_SUN);
}

/** The soft dark under somebody seated, chair and all: their boots may hang clear of the floor. */
export function stampSeated(
  patches: ShadePatches,
  root: THREE.Object3D,
  floor: Floor,
  gain: number
): void {
  const m = root.matrixWorld.elements;
  const length = Math.hypot(m[8], m[10]) || 1;
  const [sin, cos] = [m[8] / length, m[10] / length];
  // The lap is before the hips, so the middle of the dark is a little forward.
  const x = m[12] + sin * 0.12;
  const z = m[14] + cos * 0.12;
  patches.add(
    x,
    heightAt(floor, x, z),
    z,
    sin,
    cos,
    0.13,
    0.2,
    0.34,
    0.62 * gain,
    floor.slopeX,
    floor.slopeZ
  );
}

/** Somebody in their own wheelchair: the soft dark under the seat, and each tyre on the floor. */
export function stampWheelchair(
  patches: ShadePatches,
  root: THREE.Object3D,
  floor: Floor,
  gain: number
): void {
  const m = root.matrixWorld.elements;
  const length = Math.hypot(m[8], m[10]) || 1;
  const [sin, cos] = [m[8] / length, m[10] / length];
  const put = (
    across: number,
    along: number,
    halfX: number,
    halfZ: number,
    feather: number,
    strength: number
  ) => {
    const x = m[12] + across * cos + along * sin;
    const z = m[14] - across * sin + along * cos;
    patches.add(
      x,
      heightAt(floor, x, z),
      z,
      sin,
      cos,
      halfX,
      halfZ,
      feather,
      strength * gain,
      floor.slopeX,
      floor.slopeZ
    );
  };
  put(0, 0.1, 0.14, 0.2, 0.32, 0.55);
  const { wheelX, axleZ, casterX, casterAxleZ } = WHEELCHAIR;
  for (const side of [-1, 1]) {
    put(side * wheelX, axleZ, 0.008, 0.05, 0.075, 0.75);
    put(side * casterX, casterAxleZ, 0.008, 0.012, 0.055, 0.7);
  }
}

export interface CreatureShade {
  /** Half size of one foot, its soft edge, and how dark. */
  foot: readonly [half: number, feather: number, strength: number];
  /** The soft dark under the body: half width, half length, edge, how dark. */
  body: readonly [halfX: number, halfZ: number, feather: number, strength: number];
  /** Metres at which it has faded out. */
  far: number;
  /** Feet a finger thick: the patch lies just under the toes' tops. */
  smallFeet?: true;
}

/** Ducks swim and crows perch, so neither is here. */
export const CREATURE_SHADE: Readonly<Record<string, CreatureShade>> = {
  chicken: {
    foot: [0.026, 0.095, 0.88],
    body: [0.045, 0.07, 0.17, 0.62],
    far: 26,
    smallFeet: true,
  },
  cat: { foot: [0.014, 0.06, 0.8], body: [0.035, 0.12, 0.14, 0.55], far: 24, smallFeet: true },
  pig: { foot: [0.03, 0.1, 0.72], body: [0.14, 0.34, 0.3, 0.45], far: 48 },
  dog: { foot: [0.018, 0.07, 0.78], body: [0.06, 0.24, 0.17, 0.5], far: 32, smallFeet: true },
  sheep: { foot: [0.026, 0.1, 0.72], body: [0.12, 0.3, 0.32, 0.45], far: 48 },
  // Their own sun shadow falls on the same grass: with more than this their hooves go black.
  cow: { foot: [0.05, 0.12, 0.48], body: [0.2, 0.62, 0.45, 0.32], far: 70 },
  horse: { foot: [0.05, 0.12, 0.48], body: [0.18, 0.6, 0.45, 0.32], far: 70 },
};

/** Legs a finger thick leave nothing in the sun map: the patch stands in for it. */
const SMALL_FEET_SUN = 0.12;

/** One foot of an animal: the skinned mesh, and the vertex in the middle of its sole. */
export interface Sole {
  mesh: THREE.SkinnedMesh;
  vertex: number;
}

/**
 * The middle of each sole of a standing animal: the lowest vertices of the body
 * as it was modelled, sorted into left and right (and front and back on four
 * legs), and in each group the one nearest its middle.
 */
export function findSoles(root: THREE.Object3D, fourLegs: boolean): Sole[] {
  const soles: Sole[] = [];
  let body: THREE.SkinnedMesh | undefined;
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    if (!body || mesh.geometry.attributes.position.count > body.geometry.attributes.position.count)
      body = mesh;
  });
  if (!body) return soles;
  const position = body.geometry.attributes.position;
  const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
  const low = box.min.y + (box.max.y - box.min.y) * 0.035;
  const groups = Array.from({ length: fourLegs ? 4 : 2 }, () => [] as number[]);
  let middleX = 0;
  let middleZ = 0;
  const lowest: number[] = [];
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > low) continue;
    lowest.push(i);
  }
  const span = (axis: 'getX' | 'getZ') => {
    let min = Infinity;
    let max = -Infinity;
    for (const i of lowest) {
      min = Math.min(min, position[axis](i));
      max = Math.max(max, position[axis](i));
    }
    return (min + max) / 2;
  };
  middleX = span('getX');
  middleZ = span('getZ');
  for (const i of lowest) {
    const side = position.getX(i) > middleX ? 1 : 0;
    const end = fourLegs && position.getZ(i) > middleZ ? 2 : 0;
    groups[side + end].push(i);
  }
  for (const group of groups) {
    if (!group.length) continue;
    let x = 0;
    let z = 0;
    for (const i of group) {
      x += position.getX(i) / group.length;
      z += position.getZ(i) / group.length;
    }
    let best = group[0];
    let least = Infinity;
    for (const i of group) {
      const away = (position.getX(i) - x) ** 2 + (position.getZ(i) - z) ** 2;
      if (away < least) {
        least = away;
        best = i;
      }
    }
    soles.push({ mesh: body, vertex: best });
  }
  return soles;
}

export function stampCreature(
  patches: ShadePatches,
  root: THREE.Object3D,
  soles: readonly Sole[],
  shade: CreatureShade,
  gain: number
): void {
  const m = root.matrixWorld.elements;
  const length = Math.hypot(m[8], m[10]) || 1;
  const sin = m[8] / length;
  const cos = m[10] / length;
  // Animals stand two centimetres over the turf. Beside a hen that gap shows, so
  // her shade lies at her soles; a heavy foot hides it, and its shade is the turf's.
  const small = shade.smallFeet === true;
  const y = small ? m[13] : m[13] + EXTERIOR_LAYERS.ground;
  const rise = small ? SMALL_FEET_LIFT : SHADE_LIFT;
  // A calf's shade is a calf's (`strains/youngHerd.ts`), not a cow's under a calf.
  const size: number = root.userData.shadeSize ?? 1;
  const [half, feather, strength] = [shade.foot[0] * size, shade.foot[1] * size, shade.foot[2]];
  for (const { mesh, vertex } of soles) {
    // As last drawn: an animal moves under a centimetre between two pictures.
    _at.fromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute, vertex);
    mesh.applyBoneTransform(vertex, _at).applyMatrix4(mesh.matrixWorld);
    const lift = Math.max(0, _at.y - m[13]);
    const weight = 1 - smoothstep(lift, 0.01, feather * 1.4);
    const dark = strength * weight * gain;
    patches.add(_at.x, y, _at.z, sin, cos, half, half, feather, dark, 0, 0, SMALL_FEET_SUN, rise);
  }
  const [halfX, halfZ, edge] = [shade.body[0] * size, shade.body[1] * size, shade.body[2] * size];
  const under = shade.body[3];
  // ART G4: the collie, which lies down: no light gets under it, sun or no sun.
  const lying: number = root.userData.lying ?? 0;
  const wide = halfX + 0.05 * lying;
  const dark = (under + (0.9 - under) * lying) * gain;
  const sunTakes = SUN_TAKES + (SMALL_FEET_SUN - SUN_TAKES) * lying;
  patches.add(m[12], y, m[14], sin, cos, wide, halfZ, edge, dark, 0, 0, sunTakes, rise);
}

/** The small bird on the fountain's coping: its two feet, in its own metres. */
export function stampPerchedBird(patches: ShadePatches, root: THREE.Object3D, gain: number): void {
  root.updateWorldMatrix(true, false);
  const m = root.matrixWorld.elements;
  // `root` hops inside its perch, whose place is the parent's.
  const perch = root.parent?.matrixWorld.elements[13] ?? m[13];
  const weight = 1 - smoothstep(m[13] - perch, 0, 0.06);
  for (let side = -1; side <= 1; side += 2) {
    _at.set(side * 0.035, 0, 0.012).applyMatrix4(root.matrixWorld);
    const dark = 0.85 * weight * gain;
    patches.add(_at.x, perch, _at.z, m[8], m[10], 0.01, 0.028, 0.05, dark, 0, 0, SMALL_FEET_SUN);
  }
  const under = 0.62 * weight * gain;
  patches.add(m[12], perch, m[14], m[8], m[10], 0.03, 0.05, 0.11, under, 0, 0, SMALL_FEET_SUN);
}

/** One bird of a flock (art entry G2), standing at the origin of its own frame `m`. */
export function stampFlockBird(
  patches: ShadePatches,
  m: ArrayLike<number>,
  standing: number,
  gain: number
): void {
  const length = Math.hypot(m[8], m[10]) || 1;
  const sin = m[8] / length;
  const cos = m[10] / length;
  const x = m[12],
    y = m[13],
    z = m[14];
  const feet = 0.8 * standing * gain;
  const body = 0.6 * standing * gain;
  const rise = SMALL_FEET_LIFT;
  patches.add(x, y, z, sin, cos, 0.03, 0.012, 0.045, feet, 0, 0, SMALL_FEET_SUN, rise);
  patches.add(x, y, z, sin, cos, 0.02, 0.07, 0.13, body, 0, 0, SMALL_FEET_SUN, rise);
}

/**
 * One sheep of the flock (art entry G4), at the origin of its own frame: a pair of
 * feet fore and aft and the soft dark between them, or all of it dark when it lies.
 */
export function stampFlockSheep(
  patches: ShadePatches,
  m: ArrayLike<number>,
  standing: number,
  gain: number
): void {
  const scale = Math.hypot(m[8], m[10]) || 1;
  const y = m[13] + EXTERIOR_LAYERS.ground;
  const down = 1 - standing;
  const feet = 0.5 * standing * gain;
  for (const z of [-0.24, 0.25])
    put(patches, m, y, 0, z * scale, 0.1 * scale, 0.02, 0.11, feet, SMALL_FEET_SUN);
  const wide = (0.12 + 0.2 * down) * scale,
    long = (0.3 + 0.14 * down) * scale;
  put(patches, m, y, 0, 0, wide, long, 0.32 - 0.12 * down, (0.45 + 0.4 * down) * gain);
}

// --- vehicles -------------------------------------------------------------

const TYRE_EDGE = 0.2;
/** Where rubber meets the ground it is dark even in the sun, or the tyre hovers. */
const TYRE_SUN = 0.1;

/** A patch at a point of a vehicle's own frame (+z forward). */
function put(
  patches: ShadePatches,
  m: ArrayLike<number>,
  y: number,
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  feather: number,
  strength: number,
  sunTakes = SUN_TAKES
): void {
  const length = Math.hypot(m[8], m[10]) || 1;
  const sin = m[8] / length;
  const cos = m[10] / length;
  patches.add(
    m[12] + x * cos + z * sin,
    y,
    m[14] - x * sin + z * cos,
    sin,
    cos,
    halfX,
    halfZ,
    feather,
    strength,
    0,
    0,
    sunTakes
  );
}

export interface ForkliftParts {
  /** The four rolling wheels of the drawn body (art D3), when they are there. */
  wheels: THREE.Object3D[];
  pallet?: THREE.Object3D;
}

const FORKLIFT_WHEELS = [
  [-0.5, FORKLIFT_FRONT_AXLE],
  [0.5, FORKLIFT_FRONT_AXLE],
  [-0.44, FORKLIFT_FRONT_AXLE - FORKLIFT_WHEELBASE],
  [0.44, FORKLIFT_FRONT_AXLE - FORKLIFT_WHEELBASE],
] as const;

export function stampForklift(
  patches: ShadePatches,
  root: THREE.Object3D,
  parts: ForkliftParts,
  gain: number
): void {
  root.updateWorldMatrix(true, false);
  const m = root.matrixWorld.elements;
  const y = m[13];
  put(patches, m, y, 0, -0.24, 0.4, 0.8, 0.34, 0.72 * gain);
  if (parts.wheels.length === 4) {
    for (const wheel of parts.wheels) {
      wheel.updateWorldMatrix(true, false);
      const w = wheel.matrixWorld.elements;
      const length = Math.hypot(m[8], m[10]) || 1;
      patches.add(
        w[12],
        y,
        w[14],
        m[8] / length,
        m[10] / length,
        0.09,
        0.09,
        TYRE_EDGE,
        0.82 * gain,
        0,
        0,
        TYRE_SUN
      );
    }
  } else {
    for (const [x, z] of FORKLIFT_WHEELS)
      put(patches, m, y, x, z, 0.09, 0.09, TYRE_EDGE, 0.82 * gain, TYRE_SUN);
  }
  const { pallet } = parts;
  if (!pallet || !shown(pallet, root)) return;
  pallet.updateWorldMatrix(true, false);
  const p = pallet.matrixWorld.elements;
  const lift = Math.max(0, p[13] - y);
  const near = 1 - smoothstep(lift, 0.05, 1.1);
  put(patches, p, y, 0, 0, 0.4, 0.36, 0.16 + 0.35 * lift, 0.66 * near * gain);
}

/** Whether a part shows inside its vehicle. */
function shown(part: THREE.Object3D, root: THREE.Object3D): boolean {
  let at: THREE.Object3D | null = part;
  while (at && at !== root) {
    if (!at.visible) return false;
    at = at.parent;
  }
  return at === root;
}

/** The outer wheel of each pair and its inner one, in `TRUCK_WHEEL_LAYOUT`. */
const TRUCK_PAIRS = [
  [0, 0],
  [1, 1],
  [2, 4],
  [3, 5],
  [6, 8],
  [7, 9],
  [10, 12],
  [11, 13],
] as const;
const _outer = new THREE.Vector3();
const _inner = new THREE.Vector3();

/** The same for the rigid grain lorry (art entry D6), in `TIPPER_WHEEL_LAYOUT`. */
const TIPPER_PAIRS = [
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 3],
  [4, 6],
  [5, 7],
  [8, 10],
  [9, 11],
] as const;

/** The grain lorry: one strip from its bumper to its tail, and each tyre or pair. */
export function stampTipper(
  patches: ShadePatches,
  root: THREE.Object3D,
  wheels: THREE.InstancedMesh,
  gain: number
): void {
  wheels.updateWorldMatrix(true, false);
  const m = wheels.matrixWorld.elements;
  const y = root.matrixWorld.elements[13] + EXTERIOR_LAYERS.ground;
  put(patches, m, y, 0, 0.55, 0.95, 4.2, 0.55, 0.6 * gain);
  for (let i = 0; i < TIPPER_PAIRS.length; i++) {
    const [outer, inner] = TIPPER_PAIRS[i];
    wheels.getMatrixAt(outer, _matrix);
    _outer.setFromMatrixPosition(_matrix);
    wheels.getMatrixAt(inner, _matrix);
    _inner.setFromMatrixPosition(_matrix);
    _outer.add(_inner).multiplyScalar(0.5);
    const half = outer === inner ? 0.14 : 0.34;
    put(patches, m, y, _outer.x, _outer.z, half, 0.13, 0.3, 0.8 * gain, TYRE_SUN);
  }
}

/** An articulated lorry: every tyre from its drawn matrix, cab and box as two strips. */
export function stampTruck(
  patches: ShadePatches,
  root: THREE.Object3D,
  wheels: THREE.InstancedMesh,
  gain: number
): void {
  wheels.updateWorldMatrix(true, false);
  const m = wheels.matrixWorld.elements;
  const y = root.matrixWorld.elements[13] + EXTERIOR_LAYERS.ground;
  const length = Math.hypot(m[8], m[10]) || 1;
  let sin = m[8] / length;
  let cos = m[10] / length;
  put(patches, m, y, 0, 2.05, 0.95, 2.2, 0.55, 0.6 * gain);
  // The box behind turns on its own: its middle line runs through its two axles.
  wheels.getMatrixAt(6, _matrix);
  _outer.setFromMatrixPosition(_matrix);
  wheels.getMatrixAt(7, _matrix);
  _inner.setFromMatrixPosition(_matrix);
  _outer.add(_inner).multiplyScalar(0.5);
  const reach = Math.hypot(_outer.x, _outer.z) || 1;
  const backX = _outer.x / reach;
  const backZ = _outer.z / reach;
  const trailerSin = -(backX * cos + backZ * sin);
  const trailerCos = -(-backX * sin + backZ * cos);
  patches.add(
    m[12] - trailerSin * 6.3,
    y,
    m[14] - trailerCos * 6.3,
    trailerSin,
    trailerCos,
    0.95,
    5.1,
    0.55,
    0.6 * gain
  );
  for (let i = 0; i < TRUCK_PAIRS.length; i++) {
    const [outer, inner] = TRUCK_PAIRS[i];
    wheels.getMatrixAt(outer, _matrix);
    _outer.setFromMatrixPosition(_matrix);
    wheels.getMatrixAt(inner, _matrix);
    _inner.setFromMatrixPosition(_matrix);
    _outer.add(_inner).multiplyScalar(0.5).applyMatrix4(wheels.matrixWorld);
    if (i === 4) {
      sin = trailerSin;
      cos = trailerCos;
    }
    const pair = outer !== inner;
    patches.add(
      _outer.x,
      y,
      _outer.z,
      sin,
      cos,
      pair ? 0.34 : 0.14,
      0.13,
      0.3,
      0.8 * gain,
      0,
      0,
      TYRE_SUN
    );
  }
}

export function stampMillLorry(patches: ShadePatches, root: THREE.Object3D, gain: number): void {
  root.updateWorldMatrix(true, false);
  const m = root.matrixWorld.elements;
  const y = m[13] + EXTERIOR_LAYERS.ground;
  put(patches, m, y, 0, 0, LORRY.halfWidth - 0.2, LORRY.halfLength - 0.2, 0.5, 0.62 * gain);
  for (let side = -1; side <= 1; side += 2) {
    put(
      patches,
      m,
      y,
      side * LORRY.frontTrack,
      LORRY.frontAxleZ,
      0.12,
      0.11,
      0.26,
      0.8 * gain,
      TYRE_SUN
    );
    put(
      patches,
      m,
      y,
      side * LORRY.rearTrack,
      LORRY.rearAxleZ,
      0.16,
      0.11,
      0.26,
      0.8 * gain,
      TYRE_SUN
    );
  }
}

const TRACTOR_WHEELS = YARD_TRACTOR_WHEELS.map(([x, z]) => [x, z] as const);
const TRACTOR_AXLE = Math.max(...TRACTOR_WHEELS.map(([, z]) => z));

export function stampYardTractor(patches: ShadePatches, root: THREE.Object3D, gain: number): void {
  root.updateWorldMatrix(true, false);
  const m = root.matrixWorld.elements;
  const y = m[13] + EXTERIOR_LAYERS.ground;
  put(patches, m, y, 0, TRACTOR_AXLE / 2, 0.9, TRACTOR_AXLE / 2 + 0.6, 0.45, 0.6 * gain);
  for (const [x, z] of TRACTOR_WHEELS)
    put(patches, m, y, x, z, 0.12, 0.12, 0.24, 0.72 * gain, TYRE_SUN);
}

/** Shade between the rails, on the sleepers, under one railway vehicle. */
export function stampRailVehicle(
  patches: ShadePatches,
  m: ArrayLike<number>,
  length: number,
  gain: number
): void {
  // Vehicles stand on the rail, 16 cm over the sleepers and 28 over the stones.
  put(patches, m, m[13] - 0.2, 0, 0, 0.92, length / 2 - 0.35, 0.62, 0.72 * gain);
}

/** A car, the farm tractor or the bicycle on the valley road. */
export function stampRoadVehicle(
  patches: ShadePatches,
  v: SolidVehicle,
  y: number,
  gain: number
): void {
  const sin = Math.sin(v.yaw);
  const cos = Math.cos(v.yaw);
  const narrow = v.halfWidth < 0.5;
  const edge = narrow ? 0.22 : 0.46;
  patches.add(
    v.x,
    y,
    v.z,
    sin,
    cos,
    Math.max(0.02, v.halfWidth - 0.12),
    v.halfLength - 0.16,
    edge,
    (narrow ? 0.4 : 0.66) * gain
  );
  if (narrow) return;
  for (let i = 0; i < 4; i++) {
    const x = (i & 1 ? 1 : -1) * (v.halfWidth - 0.14);
    const z = (i & 2 ? 1 : -1) * v.halfLength * 0.62;
    patches.add(
      v.x + x * cos + z * sin,
      y,
      v.z - x * sin + z * cos,
      sin,
      cos,
      0.08,
      0.09,
      0.2,
      0.78 * gain,
      0,
      0,
      TYRE_SUN
    );
  }
}
