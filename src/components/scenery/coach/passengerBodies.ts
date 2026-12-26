import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlourTestState } from '../../workers/flourTest';
import { HallParts } from '../stationHallLight';
import { openBook, openNewspaper } from '../stationHallCompany';
import { lightInside, lightOf, saloonLight } from './coachLight';
import { COACH } from './coachLayout';
import { LUGGAGE, PASSENGERS, sitterRoot, type Passenger } from './passengerPlan';

/**
 * The passengers as one body to a coach (D15). Somebody drawn the game's usual
 * way is sixteen draws; ten of them behind glass would be a hundred and sixty.
 * So each is dressed and seated once by `WorkerModel`, and what stands there is
 * copied out: skin, coat, hair and all, with two joints to a person, the hips
 * and the neck, enough to breathe, sway and look about.
 */

/** What the hands do, in the sitter's own frame: +z ahead, +x to the left, y from the floor. */
type Vec = readonly [number, number, number];
interface Grip {
  at: Vec;
  fingers: Vec;
  palm: Vec;
  curl: number;
}
const LAP_LEFT: Grip = {
  at: [0.1, 0.6, 0.31],
  fingers: [-0.35, -0.12, 0.93],
  palm: [0, -1, 0],
  curl: 0.35,
};
const LAP_RIGHT: Grip = {
  at: [-0.1, 0.6, 0.29],
  fingers: [0.35, -0.12, 0.93],
  palm: [0, -1, 0],
  curl: 0.35,
};
const mirrored = ({ at, fingers, palm, curl }: Grip): Grip => ({
  at: [-at[0], at[1], at[2]],
  fingers: [-fingers[0], fingers[1], fingers[2]],
  palm: [-palm[0], palm[1], palm[2]],
  curl,
});
const HOLDS_LEFT: Grip = {
  at: [0.15, 0.93, 0.36],
  fingers: [-0.3, 0.62, 0.72],
  palm: [-0.85, 0, 0.5],
  curl: 0.6,
};
const ON_TABLE: Grip = {
  at: [0.14, 0.79, 0.47],
  fingers: [-0.45, -0.04, 0.89],
  palm: [0, -1, 0],
  curl: 0.28,
};

export function poseSitter({ doing, look, nod = 0, side, ahead }: Passenger, out: FlourTestState) {
  const put = (hand: FlourTestState['left'], { at, fingers, palm, curl }: Grip) => {
    [hand.x, hand.y, hand.z] = at;
    [hand.fx, hand.fy, hand.fz] = fingers;
    [hand.px, hand.py, hand.pz] = palm;
    hand.curl = curl;
  };
  // Which of their hands is the window's.
  const near = side * ahead > 0 ? 'left' : 'right';
  const far = near === 'left' ? 'right' : 'left';
  put(out.left, LAP_LEFT);
  put(out.right, LAP_RIGHT);
  out.lean = 0.02;
  out.twist = 0;
  if (doing === 'newspaper' || doing === 'book') {
    put(out.left, HOLDS_LEFT);
    put(out.right, mirrored(HOLDS_LEFT));
    out.lean = 0.05;
  } else if (doing === 'talk') {
    put(out[near], near === 'left' ? ON_TABLE : mirrored(ON_TABLE));
    out.lean = 0.12;
  } else if (doing === 'tea') {
    const cup: Grip = {
      at: [0.09, 0.93, 0.35],
      fingers: [-0.55, 0.3, 0.78],
      palm: [-0.8, 0.1, -0.5],
      curl: 0.75,
    };
    put(out[far], far === 'left' ? cup : mirrored(cup));
    put(out[near], near === 'left' ? ON_TABLE : mirrored(ON_TABLE));
    out.lean = 0.08;
  } else if (doing === 'window') {
    put(out[near], near === 'left' ? ON_TABLE : mirrored(ON_TABLE));
    out.twist = look * 0.3;
    out.lean = 0.05;
  }
  out.lookYaw = look - out.twist;
  out.lookPitch = nod;
}

/** Everything under a passenger, copied out in their own frame. */
export interface PassengerBody {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  /** How far each corner belongs to the head, 0 to 1. */
  head: Float32Array;
  index: number[];
  neck: THREE.Vector3;
  /** Between the two hands, where a paper or a cup is. */
  hands: readonly [THREE.Vector3, THREE.Vector3];
}

const HEAD_BONES = new Set(['Head']);
/** Nothing below the knee can be seen past the sill and the table. */
const BELOW = 0.3;

/** Copies a posed `WorkerModel`, or null while it has not loaded. */
export function copyPassenger(root: THREE.Object3D): PassengerBody | null {
  const head = root.getObjectByName('Head');
  const left = root.getObjectByName('Middle1L');
  const right = root.getObjectByName('Middle1R');
  if (!head || !left || !right) return null;
  root.updateWorldMatrix(true, false);
  // Not `updateWorldMatrix(…, true)`: a skinned mesh only renews its binding in this one.
  root.updateMatrixWorld(true);
  const back = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const inRoot = (o: THREE.Object3D) =>
    new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(back);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const share: number[] = [];
  const index: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  const toRoot = new THREE.Matrix4();
  const instance = new THREE.Matrix4();
  const shownTo = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent)
      if (!p.visible) return false;
    return true;
  };
  const underHead = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent)
      if (p === head) return true;
    return false;
  };
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh & THREE.InstancedMesh;
    if (!mesh.isMesh || /distant/.test(mesh.name) || !shownTo(mesh)) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(mesh.material) || !material.visible || !material.color) return;
    if (material.transparent && material.opacity < 0.5) return;
    const g = mesh.geometry;
    const p = g.getAttribute('position');
    const q = g.getAttribute('normal');
    const paint = material.vertexColors ? g.getAttribute('color') : undefined;
    const joints = mesh.isSkinnedMesh ? g.getAttribute('skinIndex') : undefined;
    const weights = mesh.isSkinnedMesh ? g.getAttribute('skinWeight') : undefined;
    const ofHead = mesh.isSkinnedMesh
      ? new Set(mesh.skeleton.bones.flatMap((bone, i) => (HEAD_BONES.has(bone.name) ? [i] : [])))
      : null;
    const rigid = underHead(mesh) ? 1 : 0;
    const copies = mesh.isInstancedMesh ? mesh.count : 1;
    for (let k = 0; k < copies; k++) {
      toRoot.multiplyMatrices(back, mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(k, instance);
        toRoot.multiply(instance);
      }
      const first = position.length / 3;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        n.fromBufferAttribute(q, i).multiplyScalar(0.001).add(v);
        if (mesh.isSkinnedMesh) {
          mesh.applyBoneTransform(i, v);
          mesh.applyBoneTransform(i, n);
        }
        v.applyMatrix4(toRoot);
        n.applyMatrix4(toRoot).sub(v).normalize();
        position.push(v.x, v.y, v.z);
        normal.push(n.x, n.y, n.z);
        c.copy(material.color);
        if (paint) c.setRGB(c.r * paint.getX(i), c.g * paint.getY(i), c.b * paint.getZ(i));
        color.push(c.r, c.g, c.b);
        let own = rigid;
        if (joints && weights && ofHead)
          for (let j = 0; j < 4; j++)
            if (ofHead.has(joints.getComponent(i, j))) own += weights.getComponent(i, j);
        share.push(Math.min(1, own));
      }
      const count = Math.min(g.index?.count ?? p.count, g.drawRange.count);
      for (let i = g.drawRange.start; i + 2 < g.drawRange.start + count; i += 3) {
        const [a, b, d] = [0, 1, 2].map((j) => first + (g.index ? g.index.getX(i + j) : i + j));
        const top = Math.max(position[3 * a + 1], position[3 * b + 1], position[3 * d + 1]);
        if (top > BELOW) index.push(a, b, d);
      }
    }
  });
  if (index.length < 9000) return null;
  // Close up what the cut left unused.
  const seat = new Map<number, number>();
  const kept = index.map((i) => {
    let to = seat.get(i);
    if (to === undefined) seat.set(i, (to = seat.size));
    return to;
  });
  const pick = (from: number[], size: number) => {
    const to = new Float32Array(seat.size * size);
    for (const [was, now] of seat)
      for (let j = 0; j < size; j++) to[now * size + j] = from[was * size + j];
    return to;
  };
  return {
    position: pick(position, 3),
    normal: pick(normal, 3),
    color: pick(color, 3),
    head: pick(share, 1),
    index: kept,
    neck: inRoot(head),
    hands: [inRoot(left), inRoot(right)],
  };
}

/** Skin and cloth take a little more of the open sky than the paint does. */
const BODY_FILL = 0.5;

/** Bones to a person: the hips, then the neck. */
export const JOINTS = 2;

function skin(
  geometry: THREE.BufferGeometry,
  bones: (i: number) => readonly [number, number, number]
) {
  const { count } = geometry.attributes.position;
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const [a, b, share] = bones(i);
    index.set([a, b, 0, 0], 4 * i);
    weight.set([1 - share, share, 0, 0], 4 * i);
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Paper, cup or book, between the sitter's hands. */
function belongings({ doing }: Passenger, { hands }: PassengerBody): THREE.BufferGeometry | null {
  const middle = hands[0].clone().add(hands[1]).multiplyScalar(0.5);
  if (doing === 'newspaper' || doing === 'book') {
    const paper = doing === 'book' ? openBook() : openNewspaper();
    const [up, ahead, lean] = doing === 'book' ? [0.01, 0.05, -0.8] : [-0.05, 0.05, -0.36];
    return paper
      .rotateY(Math.PI)
      .rotateX(lean)
      .translate(middle.x, middle.y + up, middle.z + ahead);
  }
  if (doing !== 'tea') return null;
  const higher = hands[0].y > hands[1].y ? hands[0] : hands[1];
  const b = new HallParts();
  b.turned(
    [
      [0.018, 0],
      [0.03, 0.02],
      [0.037, 0.062],
      [0.034, 0.062],
      [0.026, 0.02],
      [0, 0.012],
    ],
    [higher.x, higher.y - 0.01, higher.z + 0.045],
    '#f4efe4',
    12
  );
  return lightInside(b, () => [0.32, 0.26], 'cup', BODY_FILL);
}

/** Leather, canvas and wicker for one coach, in the coach's metres. */
function luggage(coach: number): THREE.BufferGeometry {
  const b = new HallParts();
  const y = COACH.rack + 0.014;
  for (const item of LUGGAGE) {
    if (item.coach !== coach) continue;
    const { what, side, z, colour } = item;
    const x = side * 1.04;
    if (what === 'case' || what === 'trunk') {
      const [long, high] = what === 'case' ? [0.62, 0.19] : [0.82, 0.27];
      b.rolled([0.36, high, long], [x, y + high / 2, z], colour, 0.022);
      for (const e of [-1, 1]) {
        b.box([0.366, high + 0.006, 0.035], [x, y + high / 2, z + e * long * 0.3], '#3a2416');
        b.box(
          [0.012, 0.04, 0.05],
          [x - side * 0.186, y + high * 0.62, z + e * long * 0.3],
          '#d8b25a'
        );
      }
      b.box([0.02, 0.022, 0.13], [x - side * 0.19, y + high * 0.55, z], '#3a2416');
    } else if (what === 'hatbox') {
      b.cylinder(0.17, 0.17, 0.2, [x, y + 0.1, z], colour, 16);
      b.cylinder(0.177, 0.177, 0.05, [x, y + 0.19, z], '#e9dcc0', 16);
    } else if (what === 'bag') {
      b.rolled([0.3, 0.2, 0.52], [x, y + 0.1, z], colour, 0.07);
      b.rolled([0.06, 0.05, 0.44], [x, y + 0.215, z], '#2c211a', 0.015);
      b.add(
        new THREE.TorusGeometry(0.075, 0.011, 5, 10, Math.PI)
          .rotateY(Math.PI / 2)
          .translate(x, y + 0.23, z),
        '#2c211a'
      );
    } else if (what === 'basket') {
      b.rolled([0.32, 0.17, 0.46], [x, y + 0.085, z], colour, 0.03);
      for (const h of [0.03, 0.075, 0.12])
        b.rolled([0.33, 0.014, 0.47], [x, y + h, z], '#8a6233', 0.004);
      b.rolled([0.33, 0.045, 0.47], [x, y + 0.187, z], '#e3d8c0', 0.02);
    } else {
      // Two rods in a canvas case, longer than the bay.
      b.cylinder(0.045, 0.055, 1.5, [x, y + 0.055, z], colour, 8, 'z');
      for (const e of [-0.5, 0, 0.5])
        b.cylinder(0.056, 0.058, 0.05, [x, y + 0.055, z + e], '#5a4325', 8, 'z');
    }
  }
  // Something on the tables: cups, a flask, a paper left behind.
  for (const p of PASSENGERS) {
    if (p.coach !== coach) continue;
    const at = sitterRoot(p);
    const tz = at.z + p.ahead * 0.52;
    const tx = at.x - p.side * 0.17;
    if (p.doing === 'tea' || p.doing === 'talk') {
      b.cylinder(0.062, 0.05, 0.012, [tx, COACH.table.top + 0.016, tz], '#f4efe4', 14);
      if (p.doing === 'talk')
        b.cylinder(0.036, 0.026, 0.055, [tx, COACH.table.top + 0.045, tz], '#f4efe4', 12);
    } else if (p.doing === 'rest') {
      b.cylinder(0.034, 0.036, 0.19, [tx, COACH.table.top + 0.1, tz], '#3b6f63', 12);
      b.cylinder(0.026, 0.03, 0.05, [tx, COACH.table.top + 0.215, tz], '#c9ccc8', 12);
    }
  }
  return lightInside(b, saloonLight, 'luggage', 0.42);
}

/** Which of their coach's passengers somebody is, which says which joints are theirs. */
const placeAboard = (who: Passenger) =>
  PASSENGERS.filter((other) => other.coach === who.coach).indexOf(who);

export interface SeatedPassenger {
  readonly who: Passenger;
  readonly parts: readonly THREE.BufferGeometry[];
  /** Where they turn, in the coach's metres. */
  readonly hips: THREE.Vector3;
  readonly neck: THREE.Vector3;
}

/** Sits one copied body, with what they hold, in their own seat, in the light there. */
export function seatPassenger(who: Passenger, body: PassengerBody): SeatedPassenger {
  const { x, y, z, yaw } = sitterRoot(who);
  const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const first = placeAboard(who) * JOINTS;
  const g = new THREE.BufferGeometry().setIndex([...body.index]);
  g.setAttribute('position', new THREE.BufferAttribute(body.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(body.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(body.color, 3));
  const neck = body.neck.clone().applyMatrix4(place);
  const thing = belongings(who, body);
  g.applyMatrix4(place);
  g.setAttribute('uv1', lightOf(g, saloonLight, BODY_FILL));
  const parts = [skin(g, (v) => [first, first + 1, body.head[v]])];
  if (thing) parts.push(skin(thing.applyMatrix4(place), () => [first, first, 0]));
  return {
    who,
    parts,
    neck,
    hips: new THREE.Vector3(0, COACH.seat.height + 0.06, 0).applyMatrix4(place),
  };
}

export interface PassengerCompany {
  geometry: THREE.BufferGeometry;
  joints: readonly SeatedPassenger[];
}

/** One coach's people and their things as one geometry. */
export function gatherCompany(coach: number, seated: readonly SeatedPassenger[]): PassengerCompany {
  const joints = PASSENGERS.flatMap((who) =>
    who.coach === coach ? seated.filter((one) => one.who === who) : []
  );
  // The luggage has a joint of its own that never turns: the last.
  const still = joints.length * JOINTS;
  const parts = [
    ...joints.flatMap((one) => one.parts),
    skin(luggage(coach), () => [still, still, 0]),
  ];
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('The passengers and their things do not go together');
  geometry.name = `railway-passengers-${coach}`;
  return { geometry, joints };
}
