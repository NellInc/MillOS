/**
 * HOW A TOOL IS CARRIED (art entry C5).
 *
 * Every tool has one way to be held for each thing its owner does: walking or standing at
 * a post, reading, sitting, or with that hand wanted elsewhere. A way is a place for the
 * tool and a grip on it in the tool's own frame, so the hand always ends up on the tool and
 * never the tool in the hand. The board hangs flat at the left hip at the end of the arm, its
 * page to the leg and the fingers round its lower edge; the sample carrier hangs from its
 * handle and is set down beside its owner while both hands are in a sack.
 *
 * Places are in the body's rest pose, in the worker's own frame: +z ahead, +x to their left,
 * y from the soles. They follow the chest or the hips from there, so a tool sways with its
 * carrier and needs no clock of its own.
 *
 * Working if `workerCarry.test.tsx` finds the palm on the tool, and the tool clear of the
 * body, in every way of holding it.
 */
import * as THREE from 'three';
import { TOOL_SIZE, type CarriedTool } from './workerToolCraft';
import type { WorkerBodyType } from './workerTypes';

type V3 = readonly [number, number, number];
type Anchor = 'Chest' | 'Hips' | 'foot' | 'lap';

/** Where the palm lies on a tool, the way its fingers run and its palm faces, how far it closes. */
interface ToolGrip {
  readonly at: V3;
  readonly fingers: V3;
  readonly palm: V3;
  readonly curl: number;
}
interface Way {
  readonly anchor: Anchor;
  readonly at: V3;
  /** Out of the tool's face, and to its top. */
  readonly face: V3;
  readonly up: V3;
  /** Absent: nobody's hand is on it. */
  readonly grip?: ToolGrip;
}
/** In order: later ways lie over earlier ones, each as far as it is wanted. */
const WAYS = ['walk', 'read', 'aside', 'lap'] as const;
type WayName = (typeof WAYS)[number];

/** The hand hanging down the back of a flat thing, its fingers round the lower edge and up the
 * front. The edge lies across their roots (`WRAPPED_BAR`). */
const hung = (height: number, thick: number, curl: number): ToolGrip => ({
  at: [0, -height / 2 + 0.05, -thick / 2 - 0.02],
  fingers: [0, -1, 0],
  palm: [0, 0, 1],
  curl,
});
const [, BOARD, BOARD_THICK] = TOOL_SIZE.clipboard;
const [, SLATE, THICK] = TOOL_SIZE.tablet;
/** How far off the ground a hanging arm carries the lower edge of a board. */
const HANGS = 0.8;

export const CARRY: Readonly<Record<CarriedTool, Partial<Record<WayName, Way>>>> = {
  clipboard: {
    walk: {
      anchor: 'Chest',
      at: [0.226, HANGS + BOARD / 2, -0.06],
      face: [-1, 0.03, 0.05],
      up: [0, 1, 0.09],
      grip: hung(BOARD, BOARD_THICK, 1.7),
    },
    // The page to the eyes, the bottom edge at the belt; the other hand writes on it.
    read: {
      anchor: 'Chest',
      at: [0.045, 1.13, 0.34],
      face: [-0.08, 0.7, -0.7],
      up: [0, 0.7, 0.7],
      grip: {
        at: [-0.06, -0.05, -0.016],
        fingers: [0.9, 0.35, 0],
        palm: [0, 0, 1],
        curl: 0.24,
      },
    },
    aside: { anchor: 'Hips', at: [0.215, 0.95, 0.03], face: [-1, 0.03, 0.05], up: [0, 1, 0] },
    lap: { anchor: 'lap', at: [0, 0, 0], face: [0, 1, 0], up: [0, 0, 1] },
  },
  tablet: {
    walk: {
      anchor: 'Chest',
      at: [0.226, HANGS + SLATE / 2, -0.06],
      face: [-1, 0.03, 0.05],
      up: [0, 1, 0.09],
      grip: hung(SLATE, THICK, 1.7),
    },
    read: {
      anchor: 'Chest',
      at: [0.0, 1.05, 0.3],
      face: [-0.04, 0.9, -0.42],
      up: [0, 0.42, 0.9],
      grip: {
        at: [-0.045, -0.03, -THICK / 2 - 0.013],
        fingers: [0.9, 0.35, 0],
        palm: [0, 0, 1],
        curl: 0.24,
      },
    },
    aside: { anchor: 'Hips', at: [0.215, 0.95, 0.03], face: [-1, 0.03, 0.05], up: [0, 1, 0] },
    lap: { anchor: 'lap', at: [0, 0, 0], face: [0, 1, 0], up: [0, 0, 1] },
  },
  'sample-kit': {
    walk: {
      anchor: 'Hips',
      at: [0.285, 0.93, 0.05],
      face: [0.06, 0, 1],
      up: [0, 1, 0],
      // A closed fist: the rod across the roots of the fingers, the thumb over them.
      grip: { at: [0.031, 0.045, 0], fingers: [0, -1, 0], palm: [-1, 0, 0], curl: 2 },
    },
    // On the floor, so far from the left ankle: clear of a table's leg and of a bench.
    aside: { anchor: 'foot', at: [0.27, 0.272, 0.07], face: [0.1, 0, 1], up: [0, 1, 0] },
    lap: { anchor: 'foot', at: [0.23, 0.272, 0.12], face: [0.1, 0, 1], up: [0, 1, 0] },
  },
};

export interface CarryNow {
  /** Each 0 to 1: reading it, the hand wanted elsewhere, sitting. */
  read: number;
  aside: number;
  lap: number;
}
/** What the arm has to do: the palm's place in the worker's metres, and how much of it is asked. */
export interface HeldGrip {
  readonly at: THREE.Vector3;
  readonly fingers: THREE.Vector3;
  readonly palm: THREE.Vector3;
  share: number;
  curl: number;
}

const X = new THREE.Vector3(),
  Y = new THREE.Vector3(),
  Z = new THREE.Vector3();
/** A turn that takes the tool's face to `face` and its top as near `up` as that allows. */
function facing(face: V3, up: V3, out: THREE.Quaternion) {
  Z.set(...face).normalize();
  X.set(...up)
    .cross(Z)
    .normalize();
  Y.crossVectors(Z, X);
  return out.setFromRotationMatrix(BASIS.makeBasis(X, Y, Z));
}
const BASIS = new THREE.Matrix4(),
  FRAME = new THREE.Matrix4(),
  SPOT = new THREE.Matrix4();
const place = new THREE.Vector3(),
  turn = new THREE.Quaternion(),
  size = new THREE.Vector3(),
  joint = new THREE.Vector3();

/** The bones a tool goes by. A body without them carries nothing. */
const CARRIERS = 'Chest Hips UpperLegL UpperLegR LowerLegL LowerLegR FootL'.split(' ');
export const canCarry = (model: THREE.Object3D) =>
  CARRIERS.every((name) => !!model.getObjectByName(name));

/**
 * One person's hold on one tool. `weigh` settles which ways count before the fingers close;
 * `solve`, once the body has its pose, puts the tool and says where the palm must be.
 */
export function createToolCarry(
  model: THREE.Object3D,
  tool: CarriedTool,
  person: {
    bodyType: WorkerBodyType;
    bodyScale: number;
    heightScale: number;
    /** How much wider and further forward this figure is than the rig, at the belt. */
    wide?: number;
    front?: number;
  }
) {
  const bones = new Map<string, THREE.Object3D>();
  for (const name of CARRIERS) {
    const bone = model.getObjectByName(name);
    if (!bone) return null;
    bones.set(name, bone);
  }
  model.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4();
  /** A bone in the worker's metres. */
  const body = (name: string, out: THREE.Matrix4) =>
    out.multiplyMatrices(inverse, bones.get(name)!.matrixWorld);
  inverse.copy(model.matrixWorld).invert();

  const { bodyScale, heightScale, wide = 1 } = person;
  const front = Math.max(0, person.front ?? 0);
  const small = person.bodyType === 'feminine' ? 0.018 : 0;
  const ways = WAYS.flatMap((name) => {
    const way = CARRY[tool][name];
    if (!way) return [];
    const [x, y, z] = way.at;
    const local = new THREE.Matrix4();
    facing(way.face, way.up, turn);
    if (way.anchor === 'Chest' || way.anchor === 'Hips') {
      // The other hand comes to a thing being read by the worker's own metres.
      if (name === 'read') place.set(x / bodyScale, y / heightScale, z / bodyScale + front);
      // At the end of the arm, beside the hip, whatever stands out in front.
      else place.set(x - small + 0.15 * (wide - 1), y, z);
      local.compose(place, turn, size.set(1, 1, 1));
      local.premultiply(body(way.anchor, FRAME).invert());
    } else local.compose(place.set(x, y, z), turn, size.set(1, 1, 1));
    return [{ name, way, local }];
  });

  const held: HeldGrip = {
    at: new THREE.Vector3(),
    fingers: new THREE.Vector3(),
    palm: new THREE.Vector3(),
    share: 0,
    curl: 0,
  };
  const weights: Record<WayName, number> = { walk: 1, read: 0, aside: 0, lap: 0 };

  /** On the thighs, the top towards the knees. */
  function onLap(out: THREE.Matrix4) {
    place.set(0, 0, 0);
    joint.set(0, 0, 0);
    for (const side of ['L', 'R']) {
      place.add(X.setFromMatrixPosition(body(`UpperLeg${side}`, FRAME)));
      joint.add(X.setFromMatrixPosition(body(`LowerLeg${side}`, FRAME)));
    }
    Y.copy(joint).sub(place).normalize();
    Z.set(0, 1, 0).addScaledVector(Y, -Y.y).normalize();
    X.crossVectors(Y, Z);
    place.lerp(joint, 0.6).multiplyScalar(0.5).addScaledVector(Z, 0.094);
    return out.makeBasis(X, Y, Z).setPosition(place);
  }

  return {
    held,
    weigh(now: CarryNow) {
      weights.read = now.read;
      weights.aside = now.aside;
      weights.lap = now.lap;
      held.share = 1;
      held.curl = 0;
      for (const { name, way } of ways) {
        const w = weights[name];
        held.share += ((way.grip ? 1 : 0) - held.share) * w;
        if (way.grip) held.curl += (way.grip.curl - held.curl) * w;
      }
      return held;
    },
    /** Put the tool in the worker's own metres, and the grip with it. */
    solve(tool: THREE.Object3D) {
      inverse.copy(model.matrixWorld).invert();
      let first = true;
      for (const { name, way, local } of ways) {
        const w = first ? 1 : weights[name];
        if (w <= 0) continue;
        if (way.anchor === 'lap') onLap(SPOT);
        else if (way.anchor === 'foot') {
          joint.setFromMatrixPosition(body('FootL', FRAME));
          SPOT.copy(local);
          SPOT.elements[12] += joint.x * bodyScale;
          SPOT.elements[14] += joint.z * bodyScale;
        } else SPOT.multiplyMatrices(body(way.anchor, FRAME), local);
        SPOT.decompose(place, turn, size);
        if (way.anchor !== 'foot')
          place.set(place.x * bodyScale, place.y * heightScale, place.z * bodyScale);
        if (first) {
          tool.position.copy(place);
          tool.quaternion.copy(turn);
        } else {
          tool.position.lerp(place, w);
          tool.quaternion.slerp(turn, w);
        }
        const { grip } = way;
        if (grip) {
          // Copied, not eased from the last frame's: a bad number must not outlive its frame.
          if (first) {
            held.at.set(...grip.at);
            held.fingers.set(...grip.fingers);
            held.palm.set(...grip.palm);
          } else {
            held.at.lerp(place.set(...grip.at), w);
            held.fingers.lerp(place.set(...grip.fingers), w);
            held.palm.lerp(place.set(...grip.palm), w);
          }
        }
        first = false;
      }
      held.at.applyQuaternion(tool.quaternion).add(tool.position);
      held.fingers.applyQuaternion(tool.quaternion).normalize();
      held.palm.applyQuaternion(tool.quaternion).normalize();
      return held;
    },
  };
}
export type ToolCarry = NonNullable<ReturnType<typeof createToolCarry>>;
