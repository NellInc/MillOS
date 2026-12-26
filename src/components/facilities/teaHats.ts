/**
 * HATS OFF FOR TEA (C4). Whoever sits down takes the gloves off, lifts the hard hat from
 * their head and rests it on their lap; before they get up the same things go back on.
 *
 * A person is one body made for what they wear, hair and ears included, so there are two of
 * them: dressed for the hall and bareheaded. The one gives way to the other while the hand
 * is at the brim and the hat still sits where it sat. `TeaGuest.tsx` draws both.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlourTestState, TestHand } from '../workers/flourTest';
import { ramp, type Side } from '../workers/sip';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';

/** Seconds from sitting down (and, the other way round, to getting up). */
const DOFF = { gloves: 1.15, reach: 1.9, brim: 2.6, off: 2.75, lap: 4.05, away: 4.3, done: 4.9 };
export const DOFF_SECONDS = DOFF.done;

/** The same person without what the hall asks for, but for the glasses they keep on. */
export const bareheaded = (look: WorkerAppearance): WorkerAppearance => ({
  ...look,
  hatOff: true,
  kerchief: null,
  hasHardHat: false,
  hasHearingProtection: false,
  hasGloves: false,
});

export interface Outfit {
  readonly dressed: THREE.Group;
  readonly bare: THREE.Group;
  readonly bareMotion: WorkerMotionState;
  /** A head for the hat to be on once it is off theirs. */
  readonly hat: THREE.Object3D;
  readonly gloves: { mesh: THREE.Mesh; on: THREE.BufferGeometry; off: THREE.BufferGeometry } | null;
  readonly dispose: () => void;
  /** Middle of the foot of the hat and where the hand takes its brim, in the head's frame. */
  readonly foot: THREE.Vector3;
  readonly brim: THREE.Vector3;
}

const m = new THREE.Matrix4();
const toHead = new THREE.Matrix4();
const child = new THREE.Matrix4();

/**
 * The hat off the body that wears it: its very shell and enamel, skinned to a head of its
 * own that goes where the hand takes it, and the ear defenders as one plain mesh on that.
 * `like` and `finish` are a mesh of the room's, whose attributes the defenders take on.
 */
export function hatOf(body: THREE.Object3D, like: THREE.BufferGeometry, finish: THREE.Material) {
  body.updateWorldMatrix(true, true);
  const head = body.getObjectByName('Head');
  if (!head) return null;
  toHead.copy(head.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  const add = (mesh: THREE.Mesh, at: THREE.Matrix4) => {
    const from = mesh.geometry;
    const count = from.getAttribute('position').count;
    const part = new THREE.BufferGeometry();
    for (const [name, wanted] of Object.entries(like.attributes)) {
      const own = from.getAttribute(name);
      const array = new Float32Array(count * wanted.itemSize).fill(name === 'uv' ? 0 : 1);
      if (own && name !== 'glow')
        for (let i = 0; i < count; i++)
          for (let k = 0; k < Math.min(wanted.itemSize, own.itemSize); k++)
            array[i * wanted.itemSize + k] = own.getComponent(i, k);
      part.setAttribute(name, new THREE.BufferAttribute(array, wanted.itemSize));
    }
    const colour = part.getAttribute('color');
    const dye = (mesh.material as THREE.MeshStandardMaterial).color;
    for (let i = 0; colour && i < count; i++)
      colour.setXYZ(i, colour.getX(i) * dye.r, colour.getY(i) * dye.g, colour.getZ(i) * dye.b);
    part.setIndex(from.index ? Array.from(from.index.array) : [...Array(count).keys()]);
    parts.push(part.applyMatrix4(at));
  };
  let worn: THREE.SkinnedMesh | null = null;
  body.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    const shell = mesh.isSkinnedMesh && (mesh.material as THREE.MeshPhysicalMaterial);
    // The hard hat is the one lacquered thing on a head (SURFACE_PROFILES.hardHat).
    if (
      !shell ||
      !shell.visible ||
      shell.clearcoat !== 0.35 ||
      !(mesh.parent?.name ?? '').includes('Worker_Head')
    )
      return;
    worn = mesh;
  });
  const source = worn as THREE.SkinnedMesh | null;
  const bone = source ? source.skeleton.bones.indexOf(head as THREE.Bone) : -1;
  if (!source || bone < 0) return null;
  const hat = new THREE.Bone();
  hat.name = 'tea-hard-hat';
  hat.matrixAutoUpdate = false;
  hat.visible = false;
  const shell = new THREE.SkinnedMesh(source.geometry, source.material);
  const { bones, boneInverses } = source.skeleton;
  shell.bind(
    new THREE.Skeleton(
      bones.map(() => hat),
      boneInverses
    ),
    source.bindMatrix
  );
  const shellBox = new THREE.Box3()
    .setFromBufferAttribute(source.geometry.getAttribute('position') as THREE.BufferAttribute)
    .applyMatrix4(m.multiplyMatrices(boneInverses[bone], source.bindMatrix));
  // In the hat's own frame, and wide enough for the lift it is given.
  shell.boundingSphere = shellBox.getBoundingSphere(new THREE.Sphere());
  shell.boundingSphere.radius *= 1.2;
  hat.add(shell);
  body.getObjectByName('worker-hearing-protection')?.traverse((object) => {
    const mesh = object as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    m.multiplyMatrices(toHead, mesh.matrixWorld);
    if (!mesh.isInstancedMesh) add(mesh, m);
    else
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, child);
        add(mesh, child.premultiply(m));
      }
  });
  const geometry = parts.length ? mergeGeometries(parts) : null;
  for (const part of parts) part.dispose();
  if (geometry) {
    geometry.computeBoundingSphere();
    hat.add(new THREE.Mesh(geometry, finish));
  }
  for (const mesh of hat.children) mesh.castShadow = mesh.receiveShadow = true;
  const { min, max } = shellBox;
  return {
    hat,
    dispose() {
      hat.removeFromParent();
      geometry?.dispose();
      shell.skeleton.dispose();
    },
    foot: new THREE.Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2),
    brim: new THREE.Vector3((max.x - min.x) * 0.45, min.y + 0.022, max.z - (max.z - min.z) * 0.4),
  };
}

/** The arms without gloves: their own skin again, and the cuffs left out. */
export function bareArms(body: THREE.Object3D): Outfit['gloves'] {
  let found: Outfit['gloves'] = null;
  body.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (found || !mesh.isMesh || !mesh.userData.workerGloves) return;
    const on = mesh.geometry;
    const colour = on.getAttribute('color');
    const off = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(on.attributes))
      off.setAttribute(name, attribute);
    off.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array(colour.count * colour.itemSize).fill(1),
        colour.itemSize
      )
    );
    // The skin is one closed run of triangles; a cuff's own points come after all of its.
    const index = on.index;
    if (index) {
      const cuffs = (on.userData.gloveCuffs as number | undefined) ?? 0;
      off.setIndex(new THREE.BufferAttribute(index.array.slice(0, index.count - cuffs), 1));
    }
    off.boundingBox = on.boundingBox;
    off.boundingSphere = on.boundingSphere;
    found = { mesh, on, off };
  });
  return found;
}

const headAt = new THREE.Vector3();
const lapAt = new THREE.Vector3();
const scale = new THREE.Vector3();
const turnHead = new THREE.Quaternion();
const turnLap = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const at = new THREE.Vector3();
const v = new THREE.Vector3();
const euler = new THREE.Euler();
/** On the thigh, clear of the table's edge; in a wheelchair on the armrest beside it, for
 * the lap there is under the table. */
const LAP = { x: 0.085, y: 0.655, z: 0.235, tilt: 0.1, turn: 0.3 };
const ARMREST = { x: 0.27, y: 0.705, z: 0.2, tilt: 0.04, turn: 0.25 };

const ROOMIER = 0.05;

const near = (hand: TestHand, x: number, y: number, z: number, s: number) => {
  hand.x += (x - hand.x) * s;
  hand.y += (y - hand.y) * s;
  hand.z += (z - hand.z) * s;
};
const point = (hand: TestHand, f: THREE.Vector3Tuple, p: THREE.Vector3Tuple, s: number) => {
  hand.fx += (f[0] - hand.fx) * s;
  hand.fy += (f[1] - hand.fy) * s;
  hand.fz += (f[2] - hand.fz) * s;
  hand.px += (p[0] - hand.px) * s;
  hand.py += (p[1] - hand.py) * s;
  hand.pz += (p[2] - hand.pz) * s;
};

/** What is off, `u` seconds from sitting down or to getting up, whichever is nearer. */
export const glovesOff = (u: number) => u >= DOFF.gloves;
export const hatOff = (u: number) => u >= DOFF.off;
/** How far the hat goes with the hand rather than resting on the head or the lap. */
export const hatInHand = (u: number) =>
  Math.min(ramp(u, DOFF.off, DOFF.off + 0.25), 1 - ramp(u, DOFF.lap - 0.2, DOFF.lap));

/**
 * The hat in the person's frame at `u`: from where the head has it (`worn`, a matrix from
 * the hat's frame to the person's) round in front of the face and down to the lap.
 */
export function hatWay(
  outfit: Outfit,
  worn: THREE.Matrix4,
  u: number,
  side: Side,
  out: THREE.Matrix4
) {
  worn.decompose(headAt, turnHead, scale);
  const rest = outfit.bareMotion.mobility === 'wheelchair' ? ARMREST : LAP;
  turnLap.setFromEuler(euler.set(rest.tilt, -side * rest.turn, 0));
  v.copy(outfit.foot).multiply(scale).applyQuaternion(turnLap);
  lapAt.set(-side * rest.x, rest.y, rest.z).sub(v);
  turn.slerpQuaternions(turnHead, turnLap, ramp(u, DOFF.off + 0.3, DOFF.lap));
  // Up off the crown first, then out in front of the face, down past the chin, and in.
  const up = ramp(u, DOFF.off, DOFF.off + 0.35);
  const clear = ramp(u, DOFF.off + 0.15, DOFF.off + 0.65);
  const down = ramp(u, DOFF.off + 0.5, DOFF.lap);
  const home = ramp(u, DOFF.off + 0.85, DOFF.lap);
  at.lerpVectors(headAt, lapAt, home);
  at.y = headAt.y + (lapAt.y - headAt.y) * down + 0.15 * up * (1 - down);
  at.z += 0.29 * clear * (1 - home);
  // Bare hair is fuller than what is worn under a hat: a little room, until it is clear.
  scale.multiplyScalar(1 + ROOMIER * (1 - ramp(u, DOFF.off + 0.2, DOFF.off + 0.6)));
  return out.compose(at, turn, scale);
}

/** The two hands while the gloves and the hat come off. Returns how far they are at it. */
export function doffHands(
  hands: FlourTestState,
  outfit: Outfit,
  hat: THREE.Matrix4,
  u: number,
  side: Side
) {
  if (u >= DOFF.done) return 0;
  const takes = side > 0 ? hands.right : hands.left;
  // First the gloves: one hand draws at the other's fingers, over the lap.
  const pulls = Math.min(ramp(u, 0.1, 0.75), 1 - ramp(u, 1.45, 2));
  if (pulls > 0) {
    const draw = 0.035 * ramp(u, 0.7, 1.3);
    const { left, right } = hands;
    near(left, 0.04 + draw, 0.86, 0.33, pulls);
    near(right, -0.03 - draw, 0.88, 0.35, pulls);
    point(left, [-0.8, 0.05, 0.55], [0, -0.75, -0.6], pulls);
    point(right, [0.8, -0.05, 0.55], [0, -0.8, -0.55], pulls);
    left.curl += (0.45 - left.curl) * pulls;
    right.curl += (0.6 - right.curl) * pulls;
  }
  const holds = Math.min(ramp(u, DOFF.reach, DOFF.brim), 1 - ramp(u, DOFF.away, DOFF.done));
  if (holds > 0) {
    at.copy(outfit.brim);
    at.x = Math.abs(at.x) * -side;
    at.applyMatrix4(hat);
    near(takes, at.x, at.y + 0.028, at.z, holds);
    point(takes, [side * 0.72, 0.12, -0.6], [side * 0.1, -0.98, -0.15], holds);
    takes.curl += (0.5 - takes.curl) * holds;
  }
  const busy = Math.max(pulls, holds);
  hands.lookPitch += (0.3 * pulls + 0.12 * holds - hands.lookPitch) * busy;
  hands.lookYaw *= 1 - busy;
  hands.twist *= 1 - busy;
  // A wheelchair's back lets them sit further forward: they straighten up for it.
  const upright = outfit.bareMotion.mobility === 'wheelchair' ? -0.2 : 0.03;
  hands.lean += (upright - hands.lean) * busy;
  return busy;
}
