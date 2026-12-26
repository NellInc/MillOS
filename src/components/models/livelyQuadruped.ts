import * as THREE from 'three';
import { sampleFootfall, type HoofStep } from '../../simulation/creatureMotion';
import { FARM_GAIT } from '../../simulation/farmDay';
import { easeFleece, lieDown, shapeTargets, type LyingShape, type LyingSkin } from './lyingShape';

/**
 * A small skeleton of its own for each four-legged animal: body, two neck
 * joints, head and four legs of three joints.
 *
 * The delivered rigs name a cow's forelegs `Clavicle` and `Hand`, give a
 * sheep's wool cap to its arms, and stop every neck short of the grass. Here
 * the same surface is weighted afresh from where it stands: legs by the walk
 * along the skin from each sole, the neck by three soft planes across it. The
 * animal can then lie down, turn its head on its neck, put its mouth in the
 * grass, and keep its feet where they stand while the body moves over them.
 *
 * Everything is in rest metres, facing +Z, so a reshaped copy of the surface
 * (a calf, a lamb) can be fitted by the same function with a scaled frame.
 * Shape, coat and pictures are the delivered ones, untouched.
 */

type Point = readonly [y: number, z: number];

export interface QuadrupedFrame {
  /** Neck root, mid neck and poll, each a joint with the soft plane across it. */
  neck: readonly {
    at: Point;
    /** The way along the neck at this joint (y, z). */
    along: Point;
    /** Half the width of the blend across the plane, in metres. */
    soft: number;
  }[];
  /** Height of the hip and knee joints above the sole's ground. */
  hip: number;
  knee: number;
  hoof: number;
  /** How far the knee stands off the straight line, fore (+z) and hind (-z). */
  bend: number;
  /** Leg skin: full to the first distance along the skin, gone by the second; then by height. */
  reach: readonly [number, number];
  rise: readonly [number, number];
  /** Belly height: how far the body sinks to lie on the ground. */
  belly: number;
  /**
   * Ground covered in one round of the feet, walking and hurrying, and how high they
   * lift; `sink` is how far the body comes down so that a longer step still reaches.
   */
  gait: { cycle: number; run: number; lift: number; sink?: number };
  graze: {
    /** Bend of each joint with the mouth in the grass, and how far the neck lengthens. */
    pitch: readonly [number, number, number];
    stretch: number;
    /** How far the shoulders sink, and how far forward the forefeet stand. */
    drop: number;
    step: number;
  };
  /** Bend of each joint when the animal lies with its head up. */
  lieNeck: readonly [number, number, number];
  /** The finished shape at rest, where folded joints alone would leave stumps. */
  rest?: LyingShape;
  /** Its neck is under a fleece, which gives over the whole back when it reaches down. */
  wool?: boolean;
  /** A long hanging tail: a point on it, its root, and the space it hangs in. */
  tail?: {
    on: readonly [number, number, number];
    root: readonly [number, number, number];
    tip: number;
    within: { x: Point; y: number; z: number };
  };
}

export type QuadrupedId = 'cow' | 'sheep' | 'pig' | 'horse';

export const QUADRUPED_FRAMES: Record<QuadrupedId, QuadrupedFrame> = {
  cow: {
    neck: [
      { at: [0.8, 0.26], along: [0.25, 0.97], soft: 0.13 },
      { at: [0.9, 0.42], along: [0.5, 0.87], soft: 0.09 },
      { at: [1.0, 0.51], along: [0.2, 0.98], soft: 0.06 },
    ],
    hip: 0.68,
    knee: 0.33,
    hoof: 0.06,
    bend: 0.07,
    reach: [0.4, 0.74],
    rise: [0.42, 0.76],
    belly: 0.42,
    gait: { ...FARM_GAIT.cow, lift: 0.065 },
    graze: { pitch: [1.15, 0.22, -0.6], stretch: 0.19, drop: 0.06, step: 0.2 },
    lieNeck: [-0.12, -0.08, 0.16],
    rest: {
      press: 0.055,
      spread: 0.16,
      thigh: 0.07,
      sag: 0.12,
      round: 0.125,
      leg: [0.36, 0.54],
      tail: {
        tip: 0.27,
        root: 0.92,
        way: [
          [0.05, 0.4, -0.19],
          [0.1, 0.18, -0.165],
          [0.17, 0.035, -0.19],
          [0.29, 0.025, -0.19],
          [0.4, 0.025, -0.12],
        ],
      },
      fore: [
        [0.15, 0.12, -0.02],
        [0.18, 0.085, 0.15],
        [0.16, 0.06, 0.22],
        [0.1, 0.05, 0.12],
        [0.08, 0.045, -0.06],
      ],
      foreFree: [
        [0.15, 0.13, 0],
        [0.19, 0.09, 0.17],
        [0.22, 0.06, 0.23],
        [0.255, 0.05, 0.15],
        [0.26, 0.045, -0.02],
      ],
      hind: [
        [0.17, 0.2, 0.1],
        [0.24, 0.1, -0.06],
        [0.28, 0.06, -0.08],
        [0.32, 0.05, 0.02],
        [0.34, 0.045, 0.2],
      ],
      under: [
        [0.15, 0.16, 0.1],
        [0.2, 0.08, -0.02],
        [0.22, 0.055, -0.03],
        [0.22, 0.05, 0.08],
        [0.2, 0.045, 0.26],
      ],
    },
    tail: {
      on: [0.12, 0.34, -0.87],
      root: [0.11, 0.94, -0.84],
      tip: 0.27,
      within: { x: [0.04, 0.25], y: 0.95, z: -0.8 },
    },
  },
  sheep: {
    neck: [
      { at: [0.52, 0.24], along: [0.45, 0.89], soft: 0.14 },
      { at: [0.62, 0.33], along: [0.6, 0.8], soft: 0.08 },
      { at: [0.74, 0.39], along: [0.35, 0.94], soft: 0.045 },
    ],
    hip: 0.4,
    knee: 0.2,
    hoof: 0.05,
    bend: 0.05,
    reach: [0.2, 0.42],
    rise: [0.2, 0.46],
    belly: 0.2,
    gait: { ...FARM_GAIT.sheep, lift: 0.04 },
    graze: { pitch: [1.3, 0.3, -0.72], stretch: 0.17, drop: 0.07, step: 0.12 },
    lieNeck: [-0.1, -0.05, 0.12],
    wool: true,
    rest: {
      press: 0.05,
      spread: 0.12,
      thigh: 0.05,
      sag: 0.05,
      round: 0,
      leg: [0.17, 0.27],
      fore: [
        [0.11, 0.07, 0],
        [0.14, 0.045, 0.1],
        [0.13, 0.035, 0.13],
        [0.1, 0.03, 0.07],
        [0.09, 0.03, -0.02],
      ],
      foreFree: [
        [0.12, 0.07, 0.01],
        [0.16, 0.045, 0.11],
        [0.18, 0.035, 0.14],
        [0.21, 0.03, 0.09],
        [0.21, 0.03, 0],
      ],
      hind: [
        [0.13, 0.1, 0.06],
        [0.2, 0.05, 0],
        [0.24, 0.035, -0.01],
        [0.27, 0.03, 0.04],
        [0.28, 0.03, 0.13],
      ],
      under: [
        [0.12, 0.09, 0.06],
        [0.17, 0.045, 0.01],
        [0.2, 0.035, 0],
        [0.2, 0.03, 0.06],
        [0.19, 0.03, 0.15],
      ],
    },
  },
  pig: {
    neck: [
      { at: [0.42, 0.2], along: [0, 1], soft: 0.1 },
      { at: [0.42, 0.29], along: [0, 1], soft: 0.08 },
      { at: [0.42, 0.36], along: [0, 1], soft: 0.06 },
    ],
    hip: 0.3,
    knee: 0.16,
    hoof: 0.04,
    bend: 0.05,
    reach: [0.12, 0.3],
    rise: [0.14, 0.34],
    belly: 0.13,
    gait: { ...FARM_GAIT.pig, lift: 0.022 },
    graze: { pitch: [0.4, 0.3, 0.06], stretch: 0.05, drop: 0.05, step: 0.03 },
    lieNeck: [0.06, 0.02, 0.02],
    rest: {
      press: 0.04,
      spread: 0.14,
      thigh: 0.05,
      sag: 0.05,
      round: 0,
      leg: [0.09, 0.2],
      fore: [
        [0.13, 0.08, 0],
        [0.16, 0.05, 0.07],
        [0.17, 0.04, 0.16],
      ],
      foreFree: [
        [0.13, 0.08, 0],
        [0.18, 0.05, 0.06],
        [0.22, 0.04, 0.15],
      ],
      hind: [
        [0.14, 0.09, 0],
        [0.22, 0.055, 0.02],
        [0.28, 0.04, 0.1],
      ],
      under: [
        [0.13, 0.08, 0],
        [0.18, 0.05, 0.03],
        [0.2, 0.04, 0.12],
      ],
    },
  },
  horse: {
    neck: [
      { at: [1.18, 0.24], along: [0.62, 0.78], soft: 0.16 },
      { at: [1.38, 0.5], along: [0.72, 0.69], soft: 0.13 },
      { at: [1.54, 0.74], along: [0.25, 0.97], soft: 0.07 },
    ],
    hip: 0.98,
    knee: 0.48,
    hoof: 0.08,
    bend: 0.08,
    reach: [0.6, 1.0],
    rise: [0.6, 1.02],
    belly: 0.66,
    gait: { ...FARM_GAIT.horse, lift: 0.09 },
    graze: { pitch: [1.2, 0.1, -0.75], stretch: 0.2, drop: 0.07, step: 0.3 },
    lieNeck: [-0.1, 0, 0.1],
    tail: {
      on: [0, 0.4, -1.12],
      root: [0, 1.16, -1.08],
      tip: 0.39,
      within: { x: [-0.31, 0.31], y: 1.2, z: -1.02 },
    },
  },
};

export interface QuadrupedPose {
  /** 0 head up, 1 mouth in the grass; `nibble` lifts it again by a few centimetres. */
  graze: number;
  nibble: number;
  /** Turn of the head to the animal's left (+) in radians, and up (+). */
  look: number;
  lift: number;
  /** Gait angle and how much of it shows. */
  phase: number;
  stride: number;
  /** 0 a walk, 1 hurrying: longer steps, higher feet, and a rock from end to end. */
  run: number;
  /** 0 standing to 1 on the ground, for the shoulders and the rump apart. */
  lieFront: number;
  lieRear: number;
  /** The hip that is uppermost when it lies: 1 left, -1 right. */
  side: number;
}

export const createQuadrupedPose = (): QuadrupedPose => ({
  graze: 0,
  nibble: 0,
  look: 0,
  lift: 0,
  phase: 0,
  stride: 0,
  run: 0,
  lieFront: 0,
  lieRear: 0,
  side: 1,
});

const smooth = THREE.MathUtils.smoothstep;

/** Rest positions of a mesh in its model's own metres. */
export function restPoints(model: THREE.Object3D, mesh: THREE.Mesh): THREE.Vector3[] {
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(mesh.matrixWorld);
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, v) =>
    mesh.getVertexPosition(v, new THREE.Vector3()).applyMatrix4(toModel)
  );
}

interface Fit {
  soles: THREE.Vector3[];
  skinIndex: THREE.BufferAttribute;
  skinWeight: THREE.BufferAttribute;
  /** The finished shapes, at rest and grazing, worked out by the first of its kind. */
  shapes?: THREE.BufferGeometry['morphAttributes'];
}
const fits = new WeakMap<THREE.BufferGeometry, Fit>();

/** The skin of a hanging tail, reached from one point on it without crossing the rump. */
function tailOf(
  points: readonly THREE.Vector3[],
  at: readonly number[],
  near: readonly number[][],
  tail: NonNullable<QuadrupedFrame['tail']>
) {
  const { x, y, z } = tail.within;
  const inside = (v: number) => {
    const p = points[v];
    return p.x > x[0] && p.x < x[1] && p.y < y && p.z < z;
  };
  const on = new THREE.Vector3(...tail.on);
  let start = -1;
  points.forEach((p, v) => {
    if (at[v] !== v || !inside(v)) return;
    if (start < 0 || p.distanceToSquared(on) < points[start].distanceToSquared(on)) start = v;
  });
  const found = new Set<number>(start < 0 ? [] : [start]);
  for (const v of found) for (const w of near[v]) if (inside(w)) found.add(w);
  return found;
}

/** Which joint moves which part of the skin. Joints: body, neck 1, neck 2, head, 3 a leg, 2 of tail. */
export function fitQuadruped(
  geometry: THREE.BufferGeometry,
  points: readonly THREE.Vector3[],
  frame: QuadrupedFrame
): Fit {
  const soles = [0, 1, 2, 3].map((leg) => {
    const sole = new THREE.Vector3();
    let n = 0;
    for (const p of points)
      if (p.y < frame.hoof * 0.8 && p.x > 0 === (leg % 2 === 0) && p.z > 0 === leg < 2) {
        sole.add(p);
        n += 1;
      }
    if (!n) throw new Error('No foot in one corner of this animal');
    return sole.divideScalar(n).setY(0);
  });
  // Neighbours along the skin; a coat seam is one place, not two.
  const place = new Map<string, number>();
  const at = points.map((p, v) => {
    const key = `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
    const seen = place.get(key);
    if (seen !== undefined) return seen;
    place.set(key, v);
    return v;
  });
  const near: number[][] = points.map(() => []);
  const index = geometry.index!;
  for (let t = 0; t < index.count; t += 3)
    for (let n = 0; n < 3; n += 1) {
      const a = at[index.getX(t + n)],
        b = at[index.getX(t + ((n + 1) % 3))];
      near[a].push(b);
      near[b].push(a);
    }
  const far = frame.reach[1];
  const walks = soles.map((sole, leg) => {
    const walk = new Float64Array(points.length).fill(Infinity);
    let ring: number[] = [];
    points.forEach((p, v) => {
      if (at[v] !== v || p.y >= frame.hoof * 1.3) return;
      if (soles.some((s, i) => i !== leg && s.distanceToSquared(p) < sole.distanceToSquared(p)))
        return;
      walk[v] = 0;
      ring.push(v);
    });
    while (ring.length) {
      const next = new Set<number>();
      for (const v of ring)
        for (const w of near[v]) {
          const d = walk[v] + points[v].distanceTo(points[w]);
          if (d < far && d < walk[w] - 1e-9) {
            walk[w] = d;
            next.add(w);
          }
        }
      ring = [...next];
    }
    return walk;
  });
  const hang = frame.tail && tailOf(points, at, near, frame.tail);
  const joints = new Uint16Array(points.length * 4),
    weights = new Float32Array(points.length * 4);
  const share = new Float64Array(18);
  points.forEach((p, v) => {
    share.fill(0);
    const field = walks.map(
      (walk) =>
        (1 - smooth(walk[at[v]], frame.reach[0], frame.reach[1])) *
        (1 - smooth(p.y, frame.rise[0], frame.rise[1]))
    );
    if (hang?.has(at[v])) field.fill(0);
    const total = field.reduce((sum, f) => sum + f, 0);
    const legs = Math.max(...field);
    if (total > 0) {
      // Ankle to calf to thigh, one soft step after the other up the leg.
      const foot = 1 - smooth(p.y, frame.hoof * 1.6, frame.hoof * 3);
      const thigh = smooth(p.y, frame.knee * 0.78, frame.knee * 1.3);
      field.forEach((f, leg) => {
        const w = (f / total) * legs;
        share[4 + leg * 3] += w * thigh;
        share[5 + leg * 3] += w * (1 - thigh) * (1 - foot);
        share[6 + leg * 3] += w * (1 - thigh) * foot;
      });
    }
    let rest = 1 - legs;
    frame.neck.forEach(({ at: [y, z], along: [dy, dz], soft }, n) => {
      const past = smooth((p.y - y) * dy + (p.z - z) * dz, -soft, soft);
      share[n] += rest * (1 - past);
      rest *= past;
    });
    share[3] += rest;
    if (frame.tail && hang?.has(at[v])) {
      const [, root] = frame.tail.root;
      const long = root - frame.tail.tip;
      const free = 1 - smooth(p.y, root - long * 0.2, root);
      const low = 1 - smooth(p.y, root - long * 0.62, root - long * 0.38);
      for (let joint = 0; joint < 4; joint += 1) share[joint] *= 1 - free;
      share[16] = free * (1 - low);
      share[17] = free * low;
    }
    const best = Array.from(share.keys())
      .sort((a, b) => share[b] - share[a])
      .slice(0, 4);
    const sum = best.reduce((n, joint) => n + share[joint], 0);
    best.forEach((joint, n) => {
      joints[v * 4 + n] = joint;
      weights[v * 4 + n] = share[joint] / sum;
    });
  });
  return {
    soles,
    skinIndex: new THREE.BufferAttribute(joints, 4),
    skinWeight: new THREE.BufferAttribute(weights, 4),
  };
}

/** Which point belongs to which leg, to the neck or to the tail, as the joints share it out. */
function lyingSkin(points: readonly THREE.Vector3[], { soles, skinIndex, skinWeight }: Fit) {
  const share = () => new Float32Array(points.length);
  const skin: LyingSkin = {
    points,
    soles,
    legs: soles.map(share),
    neck: share(),
    head: share(),
    tail: share(),
  };
  points.forEach((_, v) => {
    for (let n = 0; n < 4; n += 1) {
      const joint = skinIndex.getComponent(v, n),
        weight = skinWeight.getComponent(v, n);
      if (joint >= 16) skin.tail[v] += weight;
      else if (joint >= 4) skin.legs[Math.floor((joint - 4) / 3)][v] += weight;
      else if (joint > 0) skin.neck[v] += weight;
      if (joint === 3) skin.head[v] += weight;
    }
  });
  return skin;
}

/** The matrix that takes each point of the skin from its file to the animal's metres, as now posed. */
function skinMatrices(model: THREE.Object3D, mesh: THREE.SkinnedMesh) {
  model.updateMatrixWorld(true);
  const { skeleton, geometry, bindMatrix } = mesh;
  const { skinIndex, skinWeight } = geometry.attributes;
  const out = new THREE.Matrix4()
    .copy(model.matrixWorld)
    .invert()
    .multiply(mesh.matrixWorld)
    .multiply(mesh.bindMatrixInverse);
  const bones = skeleton.bones.map((bone, n) =>
    new THREE.Matrix4()
      .multiplyMatrices(out, bone.matrixWorld)
      .multiply(skeleton.boneInverses[n])
      .multiply(bindMatrix)
  );
  return (vertex: number, matrix: THREE.Matrix4) => {
    const e = matrix.elements.fill(0);
    for (let n = 0; n < 4; n += 1) {
      const weight = skinWeight.getComponent(vertex, n);
      if (weight === 0) continue;
      const own = bones[skinIndex.getComponent(vertex, n)].elements;
      for (let k = 0; k < 16; k += 1) e[k] += own[k] * weight;
    }
    return matrix;
  };
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const ease = (t: number) => {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/**
 * Put the small skeleton into a cloned model and take the delivered joints out.
 * Returns null for a model that is not one skinned surface.
 */
export function createLivelyQuadruped(model: THREE.Group, frame: QuadrupedFrame) {
  const skins: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh);
  });
  const mesh = skins[0];
  if (skins.length !== 1 || !mesh.geometry.index) return null;
  model.updateMatrixWorld(true);
  const source = mesh.geometry;
  const delivered = mesh.skeleton;
  let fit = fits.get(source);
  if (!fit) {
    fit = fitQuadruped(source, restPoints(model, mesh), frame);
    fits.set(source, fit);
  }
  const { soles } = fit;
  // The delivered file carries its metres in the rest skin, not in the bind matrix.
  const restSkin = new THREE.Matrix4().multiplyMatrices(
    delivered.bones[0].matrixWorld,
    delivered.boneInverses[0]
  );

  const root = new THREE.Group();
  root.name = 'lively-joints';
  model.add(root);
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  const middle = (soles[0].z + soles[2].z) / 2;
  const waist = frame.hip;
  const body = bone('body', root, 0, waist, middle);
  const neckAt = frame.neck.map((n) => n.at);
  const neck = [bone('neck-1', body, 0, neckAt[0][0] - waist, neckAt[0][1] - middle)];
  for (let n = 1; n < 3; n += 1)
    neck.push(
      bone(
        n === 1 ? 'neck-2' : 'head',
        neck[n - 1],
        0,
        neckAt[n][0] - neckAt[n - 1][0],
        neckAt[n][1] - neckAt[n - 1][1]
      )
    );
  const neckRest = neck.map((b) => b.position.clone());
  const legs = soles.map((sole, leg) => {
    const fore = leg < 2;
    const pole = fore ? 1 : -1;
    const hip = new THREE.Vector3(sole.x, frame.hip, sole.z + (fore ? 0 : frame.bend * 0.4));
    const knee = new THREE.Vector3(sole.x, frame.knee, sole.z + pole * frame.bend);
    const ankle = new THREE.Vector3(sole.x, frame.hoof, sole.z);
    const upper = bone(`leg-${leg}-upper`, root, hip.x, hip.y, hip.z);
    const lower = bone(`leg-${leg}-lower`, upper, 0, knee.y - hip.y, knee.z - hip.z);
    const hoof = bone(`leg-${leg}-hoof`, lower, 0, ankle.y - knee.y, ankle.z - knee.z);
    return {
      upper,
      lower,
      hoof,
      hip,
      ankle,
      pole,
      side: Math.sign(sole.x),
      u: knee.clone().sub(hip),
      l: ankle.clone().sub(knee),
    };
  });
  const [tailX, tailY, tailZ] = frame.tail?.root ?? [0, waist, soles[2].z];
  const tailHalf = frame.tail ? (tailY - frame.tail.tip) / 2 : 0;
  const tail = [bone('tail-1', body, tailX, tailY - waist, tailZ - middle)];
  tail.push(bone('tail-2', tail[0], 0, -tailHalf, 0));
  // Lying, the tail hangs to the ground from its root and trails along it.
  const tailDrop = 0.14;
  const tailLeft = tailY - frame.belly + 0.02 - tailHalf * Math.cos(tailDrop);
  const tailTrail = tailHalf
    ? Math.acos(THREE.MathUtils.clamp(tailLeft / tailHalf, 0, 1)) - tailDrop
    : 0;
  model.updateMatrixWorld(true);
  const bones = [
    body,
    ...neck,
    ...legs.flatMap((leg) => [leg.upper, leg.lower, leg.hoof]),
    ...tail,
  ];
  const skeleton = new THREE.Skeleton(
    bones,
    bones.map((b) => b.matrixWorld.clone().invert().multiply(restSkin))
  );
  const geometry = source.clone();
  geometry.setAttribute('skinIndex', fit.skinIndex);
  geometry.setAttribute('skinWeight', fit.skinWeight);
  mesh.geometry = geometry;
  mesh.bind(skeleton, mesh.bindMatrix);
  // Forty idle joints less to walk through for every animal, every frame.
  for (const b of delivered.bones)
    if (b.parent && !(b.parent as THREE.Bone).isBone) b.parent.remove(b);

  const press = frame.rest?.press ?? 0;
  const step: HoofStep = { forward: 0, lift: 0 };
  const gait = { cycle: 0, lift: 0 };
  const sinks = frame.gait.sink ? 1 : 0;
  const hip = new THREE.Vector3(),
    target = new THREE.Vector3(),
    way = new THREE.Vector3(),
    pole = new THREE.Vector3(),
    knee = new THREE.Vector3(),
    across = new THREE.Vector3(),
    up = new THREE.Vector3(),
    from = new THREE.Vector3(),
    to = new THREE.Vector3(),
    held = new THREE.Quaternion(),
    turn = new THREE.Quaternion(),
    bodyMatrix = new THREE.Matrix4(),
    one = new THREE.Vector3(1, 1, 1);
  const zFore = soles[0].z - middle,
    zHind = soles[2].z - middle;

  const lively = {
    model,
    /** Mouth, poll and feet can be asked for in tests through these. */
    joints: { body, neck, legs },
    apply(pose: QuadrupedPose) {
      const graze = THREE.MathUtils.clamp(pose.graze, 0, 1);
      const down = ease(graze);
      const front = ease(pose.lieFront),
        rear = ease(pose.lieRear);
      const lying = Math.min(front, rear);
      const walking = THREE.MathUtils.clamp(pose.stride, 0, 1) * (1 - Math.max(front, rear));
      const haste = THREE.MathUtils.clamp(pose.run, 0, 1) * walking;
      gait.cycle = THREE.MathUtils.lerp(frame.gait.cycle, frame.gait.run, haste);
      gait.lift = frame.gait.lift * (1 + 0.6 * haste);
      const settle = (frame.gait.sink ?? frame.bend * 0.32) * walking * (1 + 0.4 * haste * sinks);
      const rock = Math.sin(pose.phase + 0.6) * frame.gait.lift * 0.42 * haste;
      const reachDown = down * (1 - front);
      const sinkFore =
        front * frame.belly + press * lying + reachDown * frame.graze.drop + settle + rock;
      const sinkHind = rear * frame.belly + press * lying + settle - rock;
      const pitch = Math.atan2(sinkFore - sinkHind, zFore - zHind);
      const sink = sinkFore + ((0 - zFore) * (sinkHind - sinkFore)) / (zHind - zFore);
      body.position.set(0, waist - sink, middle);
      body.quaternion.setFromAxisAngle(X, pitch);
      // A lying animal leans on one hip; a walking one rolls a little over its feet.
      turn.setFromAxisAngle(
        way.set(0, 0, 1),
        pose.side * 0.14 * lying + Math.sin(pose.phase) * 0.012 * walking
      );
      body.quaternion.multiply(turn);
      const nod = Math.sin(pose.phase * 2) * 0.035 * walking;
      for (let n = 0; n < 3; n += 1) {
        const bend =
          frame.graze.pitch[n] * (down - pose.nibble * 0.05 * down) * (1 - front * 0.35) +
          frame.lieNeck[n] * lying -
          (n === 0 ? pitch * 0.6 : 0) * (1 - reachDown) +
          nod * (n === 2 ? -1 : 1) -
          pose.lift * (n === 2 ? 0.5 : 0.25);
        const share = n === 0 ? 0.3 : 0.35;
        neck[n].quaternion.setFromAxisAngle(Y, pose.look * share);
        neck[n].quaternion.multiply(turn.setFromAxisAngle(X, bend));
        neck[n].position.copy(neckRest[n]);
        if (n > 0)
          neck[n].position.addScaledVector(
            way.copy(neckRest[n]).normalize(),
            (frame.graze.stretch / 2) * reachDown
          );
      }
      tail[0].quaternion.setFromAxisAngle(X, tailDrop * rear);
      tail[0].quaternion.multiply(
        turn.setFromAxisAngle(way.set(0, 0, 1), Math.sin(pose.phase) * 0.07 * walking)
      );
      tail[1].quaternion.setFromAxisAngle(Y, pose.side * -1.1 * rear);
      tail[1].quaternion.multiply(turn.setFromAxisAngle(X, tailTrail * rear));
      bodyMatrix.compose(body.position, body.quaternion, one);
      const shown = mesh.morphTargetInfluences;
      if (shown?.length) {
        shown[0] = pose.side > 0 ? lying : 0;
        shown[1] = pose.side > 0 ? 0 : lying;
        if (shown.length > 2) shown[2] = reachDown;
      }
      for (let i = 0; i < 4; i += 1) {
        const leg = legs[i];
        const fore = i < 2;
        const fold = fore ? front : rear;
        hip.set(leg.hip.x, leg.hip.y - waist, leg.hip.z - middle).applyMatrix4(bodyMatrix);
        sampleFootfall(gait, i, pose.phase, step);
        target.copy(leg.ankle);
        target.z += step.forward * walking;
        target.y += step.lift * walking;
        if (fore) target.z += frame.graze.step * reachDown * (i === 0 ? 1 : -0.6);
        // Folded: the foreleg kneels with its foot back under the brisket, the hind
        // legs lay their shanks forward: the upper one beside the belly, the one it
        // rests on tucked in under the rump.
        const tuck = ease(fold);
        const under = !fore && leg.side !== pose.side;
        const full = frame.hip - frame.hoof;
        target.x += tuck * (fore ? 0.02 : under ? -0.12 : 0.17) * leg.side * full;
        target.y -= tuck * frame.hoof * 0.35;
        target.z += tuck * (fore ? -0.12 : 0.34) * full;
        way.subVectors(target, hip);
        const u = leg.u.length(),
          l = leg.l.length();
        const span = THREE.MathUtils.clamp(way.length(), Math.abs(u - l) * 1.02, (u + l) * 0.9995);
        way.normalize();
        pole.set(leg.side * tuck * (fore ? 0.12 : under ? 0.05 : 0.4), 0, leg.pole);
        pole.addScaledVector(way, -pole.dot(way)).normalize();
        const a = (u * u - l * l + span * span) / (2 * span);
        const h = Math.sqrt(Math.max(0, u * u - a * a));
        knee.copy(hip).addScaledVector(way, a).addScaledVector(pole, h);
        // A folded knee comes to rest on the ground beside the body, not in it.
        if (tuck > 0 && knee.y < frame.hoof) {
          across.crossVectors(way, Y).normalize();
          if (across.dot(pole) < 0) across.negate();
          up.crossVectors(across, way).normalize();
          if (up.y < 0) up.negate();
          const rise = THREE.MathUtils.clamp(
            (frame.hoof - hip.y - way.y * a) / Math.max(1e-6, h * up.y),
            -1,
            1
          );
          knee
            .copy(hip)
            .addScaledVector(way, a)
            .addScaledVector(up, h * rise)
            .addScaledVector(across, h * Math.sqrt(1 - rise * rise));
        }
        target.copy(hip).addScaledVector(way, span);
        leg.upper.position.copy(hip);
        leg.upper.quaternion.setFromUnitVectors(
          from.copy(leg.u).normalize(),
          to.subVectors(knee, hip).normalize()
        );
        held.copy(leg.upper.quaternion).invert();
        leg.lower.quaternion.setFromUnitVectors(
          from.copy(leg.l).normalize(),
          to.subVectors(target, knee).normalize().applyQuaternion(held)
        );
        // Flat on the ground while it stands, trailing the shank once folded.
        held.copy(leg.upper.quaternion).multiply(leg.lower.quaternion).invert();
        leg.hoof.quaternion.copy(held).slerp(turn.identity(), tuck);
        if (step.lift > 0)
          leg.hoof.quaternion.multiply(
            turn.setFromAxisAngle(X, (step.lift / gait.lift) * (0.35 + 0.35 * haste) * walking)
          );
      }
    },
    dispose() {
      mesh.geometry = source;
      geometry.dispose();
      skeleton.dispose();
      model.remove(root);
    },
  };
  const { rest, wool } = frame;
  if (rest) {
    if (!fit.shapes) {
      const skin = lyingSkin(restPoints(model, mesh), fit);
      const as = (pose: Partial<QuadrupedPose>) => {
        lively.apply({ ...createQuadrupedPose(), ...pose });
        return skinMatrices(model, mesh);
      };
      const lying = (side: number) => ({
        matrix: as({ lieFront: 1, lieRear: 1, side }),
        goal: (joints: readonly THREE.Vector3[]) => lieDown(skin, joints, rest, side),
      });
      fit.shapes = shapeTargets(geometry, skin.points, as({}), [
        lying(1),
        lying(-1),
        ...(wool
          ? [
              {
                matrix: as({ graze: 1 }),
                goal: (joints: readonly THREE.Vector3[]) =>
                  easeFleece(skin, joints, geometry.index!),
              },
            ]
          : []),
      ]);
    }
    geometry.morphAttributes = { ...fit.shapes };
    geometry.morphTargetsRelative = true;
    mesh.updateMorphTargets();
    lively.apply(createQuadrupedPose());
  }
  return lively;
}
export type LivelyQuadruped = NonNullable<ReturnType<typeof createLivelyQuadruped>>;
