import * as THREE from 'three';

/**
 * The bones of the farm's collie, in metres, and the one function that poses them.
 *
 * It stands facing +Z with its left at +X and its feet on y = 0. A pose is a flat
 * list of numbers (`P` names them), so any two can be mixed; `solveCollie` turns
 * one into a matrix for each bone. The legs are solved from the ground upwards, so
 * a planted foot stays where it was put.
 */
export const COLLIE_BONES = [
  'pelvis',
  'loin',
  'ribs',
  'chest',
  'neck',
  'nape',
  'head',
  'earL',
  'earR',
  'armL',
  'armR',
  'foreL',
  'foreR',
  'pasternL',
  'pasternR',
  'pawL',
  'pawR',
  'thighL',
  'thighR',
  'shankL',
  'shankR',
  'hockL',
  'hockR',
  'toeL',
  'toeR',
  'tail1',
  'tail2',
  'tail3',
  'tail4',
] as const;
export type CollieBone = (typeof COLLIE_BONES)[number];
export const BONE = Object.fromEntries(COLLIE_BONES.map((name, i) => [name, i])) as Record<
  CollieBone,
  number
>;
export type V3 = readonly [number, number, number];
export const TAIL_LINK = 0.1;

const left = {
  ear: [0.036, 0.692, 0.325],
  arm: [0.07, 0.4, 0.165],
  fore: [0.078, 0.275, 0.095],
  pastern: [0.08, 0.105, 0.125],
  paw: [0.08, 0.022, 0.148],
  thigh: [0.065, 0.44, -0.275],
  shank: [0.085, 0.285, -0.2],
  hock: [0.08, 0.15, -0.335],
  toe: [0.08, 0.022, -0.29],
} as const satisfies Record<string, V3>;
type LegPart = keyof typeof left;

/** Where each bone turns, standing. Every bone's own axes are the world's there. */
export const JOINT = {
  pelvis: [0, 0.47, -0.27],
  loin: [0, 0.475, -0.17],
  ribs: [0, 0.475, -0.05],
  chest: [0, 0.47, 0.07],
  neck: [0, 0.475, 0.165],
  nape: [0, 0.555, 0.24],
  head: [0, 0.63, 0.305],
  ...(Object.fromEntries(
    (Object.keys(left) as LegPart[]).flatMap((part) => {
      const [x, y, z]: V3 = left[part];
      return [
        [`${part}L`, [x, y, z]],
        [`${part}R`, [-x, y, z]],
      ] as [string, V3][];
    })
  ) as Record<`${LegPart}${'L' | 'R'}`, V3>),
  tail1: [0, 0.455, -0.355],
  tail2: [0, 0.455, -0.355 - TAIL_LINK],
  tail3: [0, 0.455, -0.355 - TAIL_LINK * 2],
  tail4: [0, 0.455, -0.355 - TAIL_LINK * 3],
} as const satisfies Record<CollieBone, V3>;

/** Which bone carries which: also how near two bones are to sharing skin. */
export const PARENT: Record<CollieBone, CollieBone | null> = {
  pelvis: null,
  loin: 'pelvis',
  ribs: 'loin',
  chest: 'ribs',
  neck: 'chest',
  nape: 'neck',
  head: 'nape',
  earL: 'head',
  earR: 'head',
  armL: 'chest',
  armR: 'chest',
  foreL: 'armL',
  foreR: 'armR',
  pasternL: 'foreL',
  pasternR: 'foreR',
  pawL: 'pasternL',
  pawR: 'pasternR',
  thighL: 'pelvis',
  thighR: 'pelvis',
  shankL: 'thighL',
  shankR: 'thighR',
  hockL: 'shankL',
  hockR: 'shankR',
  toeL: 'hockL',
  toeR: 'hockR',
  tail1: 'pelvis',
  tail2: 'tail1',
  tail3: 'tail2',
  tail4: 'tail3',
};

/** Front left, front right, hind left, hind right. */
const FEET = ['fl', 'fr', 'hl', 'hr'] as const;
const NAMES = [
  // The pelvis, from which all else hangs. A positive pitch or bend is nose down.
  'y',
  'z',
  'pitch',
  'roll',
  'bend1',
  'bend2',
  'bend3',
  'turn',
  'neckBend',
  'napeBend',
  'headBend',
  'neckTurn',
  'headTurn',
  'headTilt',
  // Each foot's place, how far the shank above it leans back, and its own pitch.
  ...FEET.flatMap((f) => [`${f}x`, `${f}y`, `${f}z`, `${f}lean`, `${f}toe`] as const),
  'elbowOut',
  'kneeOut',
  // How far each link of the tail points up from level, by the ground.
  'tail1',
  'tail2',
  'tail3',
  'tail4',
  'wag',
  'curl',
  'ears',
  'breath',
] as const;
export type CollieParam = (typeof NAMES)[number];
export const P = Object.fromEntries(NAMES.map((name, i) => [name, i])) as Record<
  CollieParam,
  number
>;
export const POSE_SIZE = NAMES.length;
export type ColliePose = Float32Array;

const lean = (foot: V3, above: V3) => Math.atan2(foot[2] - above[2], above[1] - foot[1]);
export const PASTERN_LEAN = lean(left.paw, left.pastern);
export const HOCK_LEAN = lean(left.toe, left.hock);
const FOOT_HIGH = left.paw[1];

const STAND: Partial<Record<CollieParam, number>> = {
  y: JOINT.pelvis[1],
  z: JOINT.pelvis[2],
  flx: left.paw[0],
  frx: -left.paw[0],
  hlx: left.toe[0],
  hrx: -left.toe[0],
  flz: left.paw[2],
  frz: left.paw[2],
  hlz: left.toe[2],
  hrz: left.toe[2],
  fllean: PASTERN_LEAN,
  frlean: PASTERN_LEAN,
  hllean: HOCK_LEAN,
  hrlean: HOCK_LEAN,
  tail1: -1.05,
  tail2: -1.2,
  tail3: -0.95,
  tail4: -0.35,
};
export function colliePose(values: Partial<Record<CollieParam, number>> = {}): ColliePose {
  const pose = new Float32Array(POSE_SIZE);
  for (const [name, value] of Object.entries({ ...STAND, ...values }))
    pose[P[name as CollieParam]] = value as number;
  return pose;
}

const span = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const way = (a: V3, b: V3) => new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
const SIDES = ([1, -1] as const).map((side) => {
  const at = (p: V3): V3 => [p[0] * side, p[1], p[2]];
  const part = (from: V3, to: V3) => ({ long: span(from, to), rest: way(at(from), at(to)) });
  return {
    side,
    name: side > 0 ? ('L' as const) : ('R' as const),
    front: {
      hip: left.arm,
      upper: part(left.arm, left.fore),
      lower: part(left.fore, left.pastern),
      shaft: part(left.pastern, left.paw),
      bones: ['arm', 'fore', 'pastern', 'paw'] as const,
      carrier: 'chest' as const,
      bends: -1,
    },
    hind: {
      hip: left.thigh,
      upper: part(left.thigh, left.shank),
      lower: part(left.shank, left.hock),
      shaft: part(left.hock, left.toe),
      bones: ['thigh', 'shank', 'hock', 'toe'] as const,
      carrier: 'pelvis' as const,
      bends: 1,
    },
  };
});

const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _hock = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _way = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _a = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

function hang(
  out: THREE.Matrix4,
  parent: THREE.Matrix4,
  bone: CollieBone,
  from: CollieBone,
  bend: number,
  turn: number,
  tilt = 0
) {
  const a: V3 = JOINT[bone],
    b: V3 = JOINT[from];
  _m.makeRotationFromEuler(_e.set(bend, turn, tilt, 'YXZ'));
  _m.setPosition(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  out.multiplyMatrices(parent, _m);
}
/** A limb at `at`, turned from the way it lay at rest to the way it goes now. */
function lay(out: THREE.Matrix4, at: THREE.Vector3, rest: THREE.Vector3, to: THREE.Vector3) {
  out.compose(at, _q.setFromUnitVectors(rest, _a.subVectors(to, at).normalize()), one);
}

export const collieBones = (): THREE.Matrix4[] => COLLIE_BONES.map(() => new THREE.Matrix4());
const TAILS = ['tail1', 'tail2', 'tail3', 'tail4'] as const;
const TAIL_GIRTH = [0.028, 0.034, 0.032, 0.018];

/** Every bone's matrix in the dog's own frame, its feet on y = 0, for a pose. */
export function solveCollie(pose: ColliePose, out: THREE.Matrix4[]): THREE.Matrix4[] {
  const v = (name: CollieParam) => pose[P[name]];
  const b = (name: CollieBone) => out[BONE[name]];
  const turn = v('turn');
  b('pelvis')
    .makeRotationFromEuler(_e.set(v('pitch'), 0, v('roll'), 'YXZ'))
    .setPosition(0, v('y'), v('z'));
  hang(b('loin'), b('pelvis'), 'loin', 'pelvis', v('bend1'), turn);
  hang(b('ribs'), b('loin'), 'ribs', 'loin', v('bend2'), turn);
  hang(b('chest'), b('ribs'), 'chest', 'ribs', v('bend3'), turn);
  hang(b('neck'), b('chest'), 'neck', 'chest', v('neckBend'), v('neckTurn') * 0.5);
  hang(b('nape'), b('neck'), 'nape', 'neck', v('napeBend'), v('neckTurn') * 0.5);
  hang(b('head'), b('nape'), 'head', 'nape', v('headBend'), v('headTurn'), v('headTilt'));
  hang(b('earL'), b('head'), 'earL', 'head', -v('ears'), 0, -0.35 * v('ears'));
  hang(b('earR'), b('head'), 'earR', 'head', -v('ears'), 0, 0.35 * v('ears'));

  let from: CollieBone = 'pelvis';
  for (let i = 0; i < 4; i += 1) {
    const name = TAILS[i];
    const [a, c]: V3[] = [JOINT[name], JOINT[from]];
    _a.set(a[0] - c[0], a[1] - c[1], a[2] - c[2]).applyMatrix4(b(from));
    // A tail that would go through the ground lies along it.
    const least = Math.asin(THREE.MathUtils.clamp((TAIL_GIRTH[i] - _a.y) / TAIL_LINK, -1, 1));
    const up = Math.max(pose[P.tail1 + i], least);
    const side = v('wag') * (0.5 + 0.3 * i) + v('curl') * (i + 1) * 0.4;
    b(name)
      .makeRotationFromEuler(_e.set(up, side, 0, 'YXZ'))
      .setPosition(_a);
    from = name;
  }

  for (let i = 0; i < 4; i += 1) {
    const own = SIDES[i % 2];
    const leg = i < 2 ? own.front : own.hind;
    const at = P.flx + i * 5;
    const back = pose[at + 3];
    const [upper, lower, shaft, foot] = leg.bones;
    const carrier = b(leg.carrier);
    const c: V3 = JOINT[leg.carrier];
    _hip
      .set(own.side * leg.hip[0] - c[0], leg.hip[1] - c[1], leg.hip[2] - c[2])
      .applyMatrix4(carrier);
    _foot.set(pose[at], pose[at + 1] + FOOT_HIGH, pose[at + 2]);
    _hock.set(0, Math.cos(back) * leg.shaft.long, -Math.sin(back) * leg.shaft.long).add(_foot);
    // Two bones between hip and hock, the joint towards the pole; never stretched.
    _way.subVectors(_hock, _hip);
    const far = Math.max(1e-6, _way.length());
    _way.divideScalar(far);
    const [u, l] = [leg.upper.long, leg.lower.long];
    const d = THREE.MathUtils.clamp(far, Math.abs(u - l) + 0.004, (u + l) * 0.997);
    if (d !== far) {
      _a.copy(_hock);
      _hock.copy(_hip).addScaledVector(_way, d);
      _foot.add(_hock).sub(_a);
    }
    _pole.set(
      own.side * (i < 2 ? v('elbowOut') : v('kneeOut')),
      // Folded under a dog that lies down, the knee stands up beside its flank.
      leg.bends > 0
        ? 0.35 * (1 - Math.min(1, v('kneeOut') * 2)) + 5 * Math.max(0, v('kneeOut') - 0.5)
        : -0.35,
      leg.bends
    );
    _pole.addScaledVector(_way, -_pole.dot(_way)).normalize();
    const along = (u * u - l * l + d * d) / (2 * d);
    _knee
      .copy(_hip)
      .addScaledVector(_way, along)
      .addScaledVector(_pole, Math.sqrt(Math.max(0, u * u - along * along)));
    lay(b(`${upper}${own.name}`), _hip, leg.upper.rest, _knee);
    lay(b(`${lower}${own.name}`), _knee, leg.lower.rest, _hock);
    lay(b(`${shaft}${own.name}`), _hock, leg.shaft.rest, _foot);
    b(`${foot}${own.name}`)
      .makeRotationX(pose[at + 4])
      .setPosition(_foot);
  }

  const breath = v('breath');
  if (breath) {
    b('ribs').multiply(_m.makeScale(1 + breath, 1 + breath * 0.5, 1));
    b('loin').multiply(_m.makeScale(1 + breath * 0.7, 1 + breath * 0.4, 1));
  }
  return out;
}
