import * as THREE from 'three';

/**
 * The bones of a cat, in metres, and the one function that poses them.
 *
 * The cat stands facing +Z with +X on its left and its paws on y = 0. A pose is
 * a flat list of numbers (`P` names them), so any two can be blended, and
 * `solveCat` turns one into a matrix for each bone. The legs are solved from
 * the paws upwards: a paw is put where the ground is and the knee, hock and
 * elbow follow, which is what keeps a planted paw planted.
 *
 * Both cats use it. The mill cat is skinned to these bones; the cat asleep in
 * the farmyard is modelled once in its curled pose and never moves a bone.
 */
export const CAT_BONES = [
  'pelvis',
  'loin',
  'ribs',
  'chest',
  'neck',
  'nape',
  'head',
  'earL',
  'earR',
  'lidL',
  'lidR',
  'scapulaL',
  'scapulaR',
  'armL',
  'armR',
  'foreL',
  'foreR',
  'pawL',
  'pawR',
  'thighL',
  'thighR',
  'shankL',
  'shankR',
  'heelL',
  'heelR',
  'toeL',
  'toeR',
  'tail1',
  'tail2',
  'tail3',
  'tail4',
  'tail5',
  'tail6',
  'tail7',
] as const;
export type CatBone = (typeof CAT_BONES)[number];
export const BONE = Object.fromEntries(CAT_BONES.map((name, i) => [name, i])) as Record<
  CatBone,
  number
>;

type V3 = readonly [number, number, number];
/** The head is a little large for the body, as the old sitting cat's was (D-004). */
export const HEAD_SCALE = 1.19;
export const HEAD: V3 = [0, 0.3, 0.182];
/** A point given in the head's own unscaled metres. */
export const onHead = (x: number, y: number, z: number): V3 => [
  HEAD[0] + x * HEAD_SCALE,
  HEAD[1] + y * HEAD_SCALE,
  HEAD[2] + z * HEAD_SCALE,
];
export const EYE = { x: 0.0194, y: 0.0072, z: 0.0597, radius: 0.0108 } as const;
export const TAIL_LINK = 0.043;
/** How far a lid turns from open to shut. */
export const LID_TURN = 1.3;
/** How far a shut eye draws back into the head, in metres. */
export const LID_SINK = 0.0042;

const left = {
  scapula: [0.022, 0.255, 0.07],
  arm: [0.037, 0.192, 0.112],
  fore: [0.043, 0.13, 0.048],
  paw: [0.037, 0.04, 0.072],
  thigh: [0.034, 0.212, -0.15],
  shank: [0.046, 0.13, -0.102],
  heel: [0.04, 0.078, -0.198],
  toe: [0.04, 0.012, -0.166],
} as const satisfies Record<string, V3>;
const mirror = ([x, y, z]: V3): V3 => [-x, y, z];
const tail = (link: number): V3 => [0, 0.232, -0.198 - link * TAIL_LINK];

/** Where each bone turns, standing. Every bone's own axes are the world's there. */
export const JOINT: Record<CatBone, V3> = {
  pelvis: [0, 0.222, -0.15],
  loin: [0, 0.232, -0.085],
  ribs: [0, 0.234, -0.015],
  chest: [0, 0.23, 0.055],
  neck: [0, 0.238, 0.11],
  nape: [0, 0.27, 0.146],
  head: HEAD,
  earL: onHead(0.0265, 0.033, 0.02),
  earR: onHead(-0.0265, 0.033, 0.02),
  lidL: onHead(EYE.x, EYE.y, EYE.z),
  lidR: onHead(-EYE.x, EYE.y, EYE.z),
  scapulaL: left.scapula,
  scapulaR: mirror(left.scapula),
  armL: left.arm,
  armR: mirror(left.arm),
  foreL: left.fore,
  foreR: mirror(left.fore),
  pawL: left.paw,
  pawR: mirror(left.paw),
  thighL: left.thigh,
  thighR: mirror(left.thigh),
  shankL: left.shank,
  shankR: mirror(left.shank),
  heelL: left.heel,
  heelR: mirror(left.heel),
  toeL: left.toe,
  toeR: mirror(left.toe),
  tail1: tail(0),
  tail2: tail(1),
  tail3: tail(2),
  tail4: tail(3),
  tail5: tail(4),
  tail6: tail(5),
  tail7: tail(6),
};

/** Which bone carries which; also how far two bones are from sharing skin. */
export const PARENT: Record<CatBone, CatBone | null> = {
  pelvis: null,
  loin: 'pelvis',
  ribs: 'loin',
  chest: 'ribs',
  neck: 'chest',
  nape: 'neck',
  head: 'nape',
  earL: 'head',
  earR: 'head',
  lidL: 'head',
  lidR: 'head',
  scapulaL: 'chest',
  scapulaR: 'chest',
  armL: 'scapulaL',
  armR: 'scapulaR',
  foreL: 'armL',
  foreR: 'armR',
  pawL: 'foreL',
  pawR: 'foreR',
  thighL: 'pelvis',
  thighR: 'pelvis',
  shankL: 'thighL',
  shankR: 'thighR',
  heelL: 'shankL',
  heelR: 'shankR',
  toeL: 'heelL',
  toeR: 'heelR',
  tail1: 'pelvis',
  tail2: 'tail1',
  tail3: 'tail2',
  tail4: 'tail3',
  tail5: 'tail4',
  tail6: 'tail5',
  tail7: 'tail6',
};

/** The four paws in the order of their numbers: front left, front right, hind left, hind right. */
export const PAWS = ['fl', 'fr', 'hl', 'hr'] as const;
/** Where the paws stand, as [x, z]. */
export const PAW_REST: readonly (readonly [number, number])[] = [
  [0.036, 0.094],
  [-0.036, 0.094],
  [0.038, -0.158],
  [-0.038, -0.158],
];

const PARAMS = [
  // The pelvis: where it is and which way it lies. Everything else hangs from it.
  'x',
  'y',
  'z',
  'yaw',
  'pitch',
  'roll',
  // The back. A positive bend rounds it, nose to belly; a turn is to the left.
  'bend1',
  'bend2',
  'bend3',
  'turn1',
  'turn2',
  'turn3',
  'neckBend',
  'napeBend',
  'neckTurn',
  'napeTurn',
  'headBend',
  'headTurn',
  'headTilt',
  // Each paw's place on the ground and how far its heel is off it.
  ...PAWS.flatMap((paw) => [`${paw}x`, `${paw}y`, `${paw}z`, `${paw}lift`] as const),
  // How far back each hock leans from upright, and how far the joints splay.
  'heelL',
  'heelR',
  'kneeOut',
  'elbowOut',
  'frontTurn',
  'hindTurn',
  // Which way each link of the tail points, root to tip, by the ground and not by
  // the link before it: up from level, and round to the cat's right from straight back.
  'tailUp1',
  'tailUp2',
  'tailUp3',
  'tailUp4',
  'tailUp5',
  'tailUp6',
  'tailUp7',
  'tailTurn1',
  'tailTurn2',
  'tailTurn3',
  'tailTurn4',
  'tailTurn5',
  'tailTurn6',
  'tailTurn7',
  'earTurnL',
  'earTurnR',
  'earBack',
  'lid',
  'breath',
] as const;
export type CatParam = (typeof PARAMS)[number];
export const P = Object.fromEntries(PARAMS.map((name, i) => [name, i])) as Record<CatParam, number>;
export const POSE_SIZE = PARAMS.length;
export type CatPose = Float32Array;

const HEEL_REST = Math.atan2(left.toe[2] - left.heel[2], left.heel[1] - left.toe[1]);

/** Standing square, and the default for anything a pose does not mention. */
const STAND: Partial<Record<CatParam, number>> = {
  y: JOINT.pelvis[1],
  z: JOINT.pelvis[2],
  ...Object.fromEntries(
    PAWS.flatMap((paw, i) => [
      [`${paw}x`, PAW_REST[i][0]],
      [`${paw}z`, PAW_REST[i][1]],
    ])
  ),
  heelL: HEEL_REST,
  heelR: HEEL_REST,
  tailUp1: -0.55,
  tailUp2: -0.8,
  tailUp3: -0.75,
  tailUp4: -0.5,
  tailUp5: -0.15,
  tailUp6: 0.25,
  tailUp7: 0.65,
};

export function catPose(values: Partial<Record<CatParam, number>> = {}): CatPose {
  const pose = new Float32Array(POSE_SIZE);
  for (const [name, value] of Object.entries({ ...STAND, ...values }))
    pose[P[name as CatParam]] = value as number;
  return pose;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _hip = new THREE.Vector3();
const _end = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _way = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _basis = new THREE.Matrix4();
const _foot = new THREE.Matrix4();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();

const clamp = THREE.MathUtils.clamp;

/** Set `out` to turn by (bend, turn, tilt) and sit where `parent` carries `bone`. */
function hang(
  out: THREE.Matrix4,
  parent: THREE.Matrix4,
  bone: CatBone,
  from: CatBone,
  bend: number,
  turn: number,
  tilt = 0
) {
  const a = JOINT[bone];
  const b = JOINT[from];
  _m.makeRotationFromEuler(_e.set(bend, turn, tilt, 'YXZ'));
  _m.setPosition(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  out.multiplyMatrices(parent, _m);
}

/** The turn that takes a limb from along `rest` to along `way`, its joint kept in the plane of `pole`. */
function limb(out: THREE.Matrix4, at: THREE.Vector3, rest: THREE.Matrix4, way: THREE.Vector3) {
  Z.copy(way).normalize();
  X.crossVectors(_axis, Z).normalize();
  // `_axis` is the hinge: square to the limb already, so this only tidies rounding.
  Y.copy(_axis);
  _basis.makeBasis(X, Y, Z);
  out.multiplyMatrices(_basis, rest).setPosition(at);
}
const restLimb = (from: V3, to: V3, hinge: V3) => {
  const z = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
  const y = new THREE.Vector3(...hinge).projectOnPlane(z).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).transpose();
};
/** The hinge of a joint between two bones, square to both. */
const hingeOf = (a: V3, b: V3, c: V3): V3 => {
  const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const v = new THREE.Vector3(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
  return u.cross(v).normalize().toArray() as unknown as V3;
};
/** The way a joint points at rest, square to the line between its ends: its knee or its elbow. */
const poleOf = (a: V3, b: V3, c: V3): V3 => {
  const way = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
  const off = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return off.addScaledVector(way, -off.dot(way)).normalize().toArray() as unknown as V3;
};
const length = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const LEGS = ([1, -1] as const).map((side) => {
  const at = (p: V3): V3 => [p[0] * side, p[1], p[2]];
  const [arm, fore, paw] = [at(left.arm), at(left.fore), at(left.paw)];
  const [thigh, shank, heel] = [at(left.thigh), at(left.shank), at(left.heel)];
  const elbow = hingeOf(arm, fore, paw);
  const knee = hingeOf(thigh, shank, heel);
  return {
    front: {
      upper: length(arm, fore),
      lower: length(fore, paw),
      pole: poleOf(arm, fore, paw),
      upperRest: restLimb(arm, fore, elbow),
      lowerRest: restLimb(fore, paw, elbow),
    },
    hind: {
      upper: length(thigh, shank),
      lower: length(shank, heel),
      pole: poleOf(thigh, shank, heel),
      upperRest: restLimb(thigh, shank, knee),
      lowerRest: restLimb(shank, heel, knee),
    },
  };
});
const PAW_LIFT = left.paw[1];
/** How far the wrist stands behind the paw's place on the ground. */
const PAW_BACK = PAW_REST[0][1] - left.paw[2];
/** The ball of the paw, ahead of its middle: a lifting heel turns about it. */
const PAW_BALL = 0.012;
const HEEL_LENGTH = Math.hypot(left.heel[1] - left.toe[1], left.heel[2] - left.toe[2]);

/**
 * Two bones between `_hip` and `_end`, the joint towards `_pole`. Leaves the joint
 * in `_mid` and the hinge in `_axis`, and draws `_end` in when it is out of reach:
 * a limb is never stretched.
 */
function reach(upper: number, lower: number) {
  _way.subVectors(_end, _hip);
  const far = Math.max(1e-6, _way.length());
  _way.divideScalar(far);
  const d = clamp(far, Math.abs(upper - lower) + 0.002, (upper + lower) * 0.998);
  if (d !== far) _end.copy(_hip).addScaledVector(_way, d);
  _pole.addScaledVector(_way, -_pole.dot(_way)).normalize();
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  _mid.copy(_hip).addScaledVector(_way, along).addScaledVector(_pole, off);
  // Turning from the upper bone to the lower one.
  _axis.crossVectors(_pole, _way).normalize();
}

/** Half the thickness of the tail at the end of each link. */
const TAIL_GIRTH = [0.0162, 0.0152, 0.0146, 0.0142, 0.0136, 0.0122, 0.0088] as const;
export const catBones = (): THREE.Matrix4[] => CAT_BONES.map(() => new THREE.Matrix4());

const SIDES = ['L', 'R'] as const;
const TAILS = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'] as const;

/** Every bone's matrix in the cat's own frame (paws on y = 0), for a pose. */
export function solveCat(pose: CatPose, out: THREE.Matrix4[]): THREE.Matrix4[] {
  const v = (name: CatParam) => pose[P[name]];
  const pelvis = out[BONE.pelvis];
  pelvis.makeRotationFromEuler(_e.set(v('pitch'), v('yaw'), v('roll'), 'YXZ'));
  pelvis.setPosition(v('x'), v('y'), v('z'));
  const breath = v('breath');
  hang(out[BONE.loin], pelvis, 'loin', 'pelvis', v('bend1'), v('turn1'));
  hang(out[BONE.ribs], out[BONE.loin], 'ribs', 'loin', v('bend2'), v('turn2'));
  hang(out[BONE.chest], out[BONE.ribs], 'chest', 'ribs', v('bend3'), v('turn3'));
  hang(out[BONE.neck], out[BONE.chest], 'neck', 'chest', v('neckBend'), v('neckTurn'));
  hang(out[BONE.nape], out[BONE.neck], 'nape', 'neck', v('napeBend'), v('napeTurn'));
  hang(out[BONE.head], out[BONE.nape], 'head', 'nape', v('headBend'), v('headTurn'), v('headTilt'));
  const head = out[BONE.head];
  hang(out[BONE.earL], head, 'earL', 'head', -v('earBack'), v('earTurnL'));
  hang(out[BONE.earR], head, 'earR', 'head', -v('earBack'), -v('earTurnR'));
  for (const name of ['lidL', 'lidR'] as const) {
    const lid = out[BONE[name]];
    hang(lid, head, name, 'head', v('lid') * LID_TURN, 0);
    // Shut, the eye settles back and the lid lies flat over it.
    _a.set(0, 0, -v('lid') * LID_SINK).applyMatrix4(_basis.extractRotation(head));
    lid.elements[12] += _a.x;
    lid.elements[13] += _a.y;
    lid.elements[14] += _a.z;
  }

  let from: CatBone = 'pelvis';
  for (let i = 0; i < TAILS.length; i += 1) {
    const link = out[BONE[TAILS[i]]];
    const [a, b] = [JOINT[TAILS[i]], JOINT[from]];
    _a.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]).applyMatrix4(out[BONE[from]]);
    // A tail that would go through the ground lies along it.
    const least = Math.asin(clamp((TAIL_GIRTH[i] - _a.y) / TAIL_LINK, -1, 1));
    const up = Math.max(pose[P.tailUp1 + i], least);
    link.makeRotationFromEuler(_e.set(up, pose[P.tailTurn1 + i], 0, 'YXZ')).setPosition(_a);
    from = TAILS[i];
  }

  const chest = out[BONE.chest];
  for (let i = 0; i < 2; i += 1) {
    const side = i === 0 ? 1 : -1;
    const name = SIDES[i];
    // --- Front: the paw, then the shoulder blade that goes with it, then the arm.
    const p = P.flx + i * 4;
    const lift = pose[p + 3];
    _foot.makeRotationFromEuler(_e.set(lift, v('frontTurn') * side, 0, 'YXZ'));
    _end.set(0, PAW_LIFT, -PAW_BACK - PAW_BALL).applyMatrix4(_foot);
    _a.set(0, 0, PAW_BALL).applyAxisAngle(THREE.Object3D.DEFAULT_UP, v('frontTurn') * side);
    _end.add(_a);
    _end.x += pose[p];
    _end.y += pose[p + 1];
    _end.z += pose[p + 2];
    // The paw as the chest sees it, against where it stands at rest.
    _b.copy(_end).applyMatrix4(_m.copy(chest).invert());
    const bladeName = `scapula${name}` as const;
    const ahead = clamp((_b.z + JOINT.chest[2] - left.paw[2]) * 1.7, -0.5, 0.42);
    const pushed = clamp((_b.y + JOINT.chest[1] - left.paw[1]) * 0.2, -0.006, 0.016);
    const blade = out[BONE[bladeName]];
    hang(blade, chest, bladeName, 'chest', -ahead, 0);
    _c.set(0, pushed, 0).applyMatrix4(_basis.extractRotation(chest));
    blade.elements[12] += _c.x;
    blade.elements[13] += _c.y;
    blade.elements[14] += _c.z;
    const s = JOINT[bladeName];
    _hip.set(side * left.arm[0] - s[0], left.arm[1] - s[1], left.arm[2] - s[2]).applyMatrix4(blade);
    _pole.set(...LEGS[i].front.pole);
    _pole.x += side * v('elbowOut');
    _pole.applyMatrix4(_basis.extractRotation(chest));
    // Under a raised paw the elbow hangs.
    _pole.y -= clamp(pose[p + 1] * 9, 0, 1.6);
    reach(LEGS[i].front.upper, LEGS[i].front.lower);
    limb(out[BONE[`arm${name}`]], _hip, LEGS[i].front.upperRest, _a.subVectors(_mid, _hip));
    limb(out[BONE[`fore${name}`]], _mid, LEGS[i].front.lowerRest, _a.subVectors(_end, _mid));
    out[BONE[`paw${name}`]].copy(_foot).setPosition(_end);

    // --- Hind: the toes, the hock above them, then thigh and shank.
    const h = P.hlx + i * 4;
    _foot.makeRotationFromEuler(_e.set(pose[h + 3], v('hindTurn') * side, 0, 'YXZ'));
    const back = i === 0 ? v('heelL') : v('heelR');
    const rest = PAW_REST[2][1] - left.toe[2];
    _b.set(0, left.toe[1], -rest - PAW_BALL).applyMatrix4(_foot);
    _a.set(0, 0, PAW_BALL).applyAxisAngle(THREE.Object3D.DEFAULT_UP, v('hindTurn') * side);
    _b.add(_a);
    _b.x += pose[h];
    _b.y += pose[h + 1];
    _b.z += pose[h + 2];
    _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, v('hindTurn') * side);
    _end
      .set(0, Math.cos(back) * HEEL_LENGTH, -Math.sin(back) * HEEL_LENGTH)
      .applyQuaternion(_q)
      .add(_b);
    _hip
      .set(side * left.thigh[0], left.thigh[1] - JOINT.pelvis[1], left.thigh[2] - JOINT.pelvis[2])
      .applyMatrix4(pelvis);
    _pole.set(...LEGS[i].hind.pole);
    _pole.x += side * v('kneeOut');
    _pole.applyMatrix4(_basis.extractRotation(pelvis));
    _c.copy(_end);
    reach(LEGS[i].hind.upper, LEGS[i].hind.lower);
    // A hock that had to come nearer the hip brings its toes with it.
    _b.add(_c.subVectors(_end, _c));
    limb(out[BONE[`thigh${name}`]], _hip, LEGS[i].hind.upperRest, _a.subVectors(_mid, _hip));
    limb(out[BONE[`shank${name}`]], _mid, LEGS[i].hind.lowerRest, _a.subVectors(_end, _mid));
    _m.makeRotationFromEuler(_e.set(HEEL_REST - back, v('hindTurn') * side, 0, 'YXZ'));
    out[BONE[`heel${name}`]].copy(_m).setPosition(_end);
    out[BONE[`toe${name}`]].copy(_foot).setPosition(_b);
  }

  // A breath widens the ribs a little and lifts nothing else.
  if (breath) {
    _m.makeScale(1 + breath, 1 + breath * 0.6, 1);
    out[BONE.ribs].multiply(_m);
    _m.makeScale(1 + breath * 0.6, 1 + breath * 0.3, 1);
    out[BONE.loin].multiply(_m);
  }
  return out;
}

export const REST_POSE = catPose();
