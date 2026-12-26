/**
 * Authored production-worker renderer for MillOS v0.40.
 *
 * The two CC0 Quaternius worker bodies arrive with complete industrial
 * workwear, compatible rigs, and a curated semantic animation set. Runtime
 * material variants carry identity and role cues. Declared gloves colour the
 * original skin vertices without altering the cached asset or animation rig.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface, weaveOnlyBelow } from '../../utils/worldSurface';
import { lightInCoach } from '../scenery/coachLighting';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { consoleFingers } from '../workers/consoleFingers';
import { consoleForelock, roundConsoleJaw, tailorHands } from '../workers/consoleSculpt';
import { consolePortrait } from '../workers/consolePortrait';
import { consoleHeadset } from '../workers/consoleHeadset';
import { coachKeepsake } from '../workers/coachKeepsakes';
import { DISTANCE_LOD } from '../performance/DistanceLod';
import {
  civilianSpectacles,
  createAccessoryDetail,
  journeyFitting,
  journeyFace,
  journeyHands,
  shapeWorkerLikeness,
} from '../workers/workerTailoring';
import { makeCanopy, poseCanopy, showers, type RainKit } from '../workers/showerCanopy';
import { createWorkerHelmet } from '../workers/workerHelmet';
import { tailorWorkerShirt } from '../workers/workerOverShirt';
import {
  finishShirt,
  finishWorkerVest,
  fitEyes,
  fitEars,
  taperBrows,
  facePart,
  fitMoustache,
  groomHair,
  headFrame,
  portraitSkin,
  shapeCheeks,
} from '../workers/workerPortrait';
import { portraitLids } from '../workers/portraitLids';
import { createBaldFringe, isBareHeaded, roundBareCrown } from '../workers/workerBaldCrown';
import { createWorkerBeard, joinWhiskers } from '../workers/workerBeard';
import { withBag } from '../workers/workerJourney';
import { createWarehouseCoat, tuckUnderCoat } from '../workers/workerWarehouseCoat';
import { clearUnderWholeCoat, createWholeCoat } from '../workers/workerWholeCoat';
import { endPeople, wornCloth } from '../workers/endPeople';
import { clearUnderApron, createOnePieceApron } from '../workers/workerApron';
import { easeElbows, gloveHands } from '../workers/workerGloves';
import { helmetEarArms } from '../workers/workerEarDefenders';
import { GLOVE_BINDING, gloveCloth, shirtCut } from '../workers/workerWardrobe';
import {
  applyWorkerBuild,
  buildGirth,
  createWorkerCarriage,
  createWorkerOver,
} from '../workers/workerBuild';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { sculptWorkerProfile } from '../workers/workerFacialProfile';
import { createWorkerFace } from '../workers/face/workerFace';
import { sculptedSkin } from '../workers/face/faceFinish';
import { WORKER_ASSET_PATHS } from '../../constants/worldAssetUrls';
import type { WorkerAppearance, WorkerBodyType, WorkerWorkAction } from '../workers/workerTypes';
import {
  ToolAccessory,
  createWorkerHandheldMount,
  isWorkerHandheldTool,
} from '../workers/WorkerTools';
import {
  SHARED_WORKER_GEOMETRY,
  WORKER_EYE_CENTRES,
  WORKER_HEARING_FIT,
  WORKER_HAIR_GEOMETRIES,
  createWorkerHairMotion,
  createWorkerApronGeometry,
  createWorkerLabCoatGeometry,
  createWorkerShirtTrim,
} from '../workers/SharedWorkerGeometries';
import {
  CLEAR_LENS,
  SHARED_WORKER_ACCESSORY_MATERIALS,
  SHARED_WORKER_MATERIALS,
} from '../workers/SharedWorkerMaterials';
import { createWorkerBodyLod } from '../workers/workerBodyLod';
import { flourClothes } from '../workers/flourClothes';
import { createWorkerFootwear } from '../workers/workerFootwear';
import { createWorkerCuffSockets } from '../workers/workerCuffSockets';
import { createWorkerGarmentMotion } from '../workers/workerGarmentMotion';
import { createWorkerHeadClosure, WORKER_HAIR_FIT } from '../workers/workerHeadClosure';
import type { WorkerMotionState } from '../workers/workerTypes';
import { flourTestEase, lookAtFlourTest } from '../workers/flourTest';
import { wipesScreen, type PostCue } from '../workers/postJobs';
import { canCarry, createToolCarry, type CarryNow } from '../workers/workerCarry';
import {
  boardInUse,
  TOOL_SCREEN,
  toolBody,
  toolPen,
  toolScreen,
  type CarriedTool,
} from '../workers/workerToolCraft';
import { lookByBearing } from '../workers/bearing';
import { mixSteps } from '../workers/workerFootwork';
import { notePoseSettled, resumePose } from '../workers/poseHold';
import {
  createSeatedWorkerPose,
  SKIRT_OVER_LAP,
  validWorkerSeatCue,
  createWorkerHandPose,
  createWorkerGesture,
  easeWorkerGesture,
  createWorkerEyeBlink,
  createWorkerFaceExpression,
  sampleWorkerBlink,
  sampleWorkerGesture,
  sampleInspectionGesture,
  journeyMotion,
  passengerFocus,
  passengerGesture,
  sampleCoachDriverGesture,
  sampleConsoleGesture,
  sampleWorkerGreeting,
  sampleRecognition,
  visitorGreeting,
  WALK_VISITOR,
  createWorkerGaze,
  sampleWorkerGaze,
  WORKER_TRAY_MOUNT,
  WORKER_TROWEL_MOUNT,
  type WorkerEyeSurface,
} from '../workers/workerPose';
export type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';

/**
 * SkeletonUtils clones one Skeleton for each glTF primitive, even when they
 * use the same skin. Reuse compatible private copies within this one person.
 * Mesh bind matrices, materials and bones remain unchanged. Working if each
 * worker uploads one bone palette and independent people keep independent rigs.
 */
export function shareWorkerSkin(root: THREE.Object3D): THREE.Skeleton[] {
  const skins: THREE.Skeleton[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const skin = mesh.skeleton;
    const shared = skins.find(
      (candidate) =>
        candidate.bones.length === skin.bones.length &&
        candidate.boneInverses.length === skin.boneInverses.length &&
        candidate.bones.every((bone, i) => bone === skin.bones[i]) &&
        candidate.boneInverses.every((inverse, i) => inverse.equals(skin.boneInverses[i]))
    );
    if (shared) {
      mesh.skeleton = shared;
      if (shared !== skin) skin.dispose();
    } else skins.push(skin);
  });
  return skins;
}

/** Soften split face normals without welding the skinned topology. Skin-compatible
 * coincident vertices share a finish only across gentle (under 45 degree) edges.
 * Optional real arm joints receive a corner-angle weighted tube finish.
 * Working if faces/arms lose harsh shading seams while sharp ridges, hands and deformation stay exact.
 */
export function softenWorkerFaceNormals(
  source: THREE.BufferGeometry,
  armJoints: readonly number[] = []
) {
  const position = source.getAttribute('position'),
    normal = source.getAttribute('normal');
  if (!position || !normal) return null;
  const joints = source.getAttribute('skinIndex'),
    weights = source.getAttribute('skinWeight');
  const groups = new Map<string, number[]>();
  for (let i = 0; i < position.count; i++) {
    const key =
      [position.getX(i), position.getY(i), position.getZ(i)]
        .map((v) => Math.round(v * 100000))
        .join(',') +
      (joints && weights
        ? Array.from(
            { length: 4 },
            (_, c) => `${joints.getComponent(i, c)}:${weights.getComponent(i, c)}`
          ).join(',')
        : '');
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  // A rounded arm needs its exported 45..65 degree tube edges to meet. Keep
  // that finish local to actual arm influences: hands, face and cloth retain
  // the existing crease profile. Triangle corner angles avoid weighting a
  // corner twice merely because its flat quad was triangulated differently.
  // Finger vertices carry up to0.222 incidental arm weight in these exports;
  // begin above0.25 so fingers/knuckles keep the original finish exactly.
  const cornerAngles = new Float32Array(position.count);
  if (armJoints.length && joints && weights) {
    const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
      edgeA = new THREE.Vector3(),
      edgeB = new THREE.Vector3(),
      cross = new THREE.Vector3(),
      count = source.index?.count ?? position.count;
    for (let triangle = 0; triangle + 2 < count; triangle += 3) {
      const ids = [0, 1, 2].map((c) => source.index?.getX(triangle + c) ?? triangle + c);
      ids.forEach((id, c) => points[c].fromBufferAttribute(position, id));
      for (let c = 0; c < 3; c++) {
        edgeA.subVectors(points[(c + 1) % 3], points[c]);
        edgeB.subVectors(points[(c + 2) % 3], points[c]);
        cross.crossVectors(edgeA, edgeB);
        if (edgeA.lengthSq() > 1e-16 && edgeB.lengthSq() > 1e-16)
          cornerAngles[ids[c]] += Math.atan2(cross.length(), edgeA.dot(edgeB));
      }
    }
  }
  const values = new Float32Array(normal.count * 3);
  const original = new THREE.Vector3(),
    candidate = new THREE.Vector3(),
    sum = new THREE.Vector3(),
    rounded = new THREE.Vector3();
  for (const group of groups.values())
    for (const i of group) {
      original.fromBufferAttribute(normal, i).normalize();
      sum.set(0, 0, 0);
      for (const j of group) {
        candidate.fromBufferAttribute(normal, j).normalize();
        if (original.dot(candidate) >= Math.SQRT1_2) sum.add(candidate);
      }
      sum.normalize();
      let armWeight = 0;
      if (armJoints.length && joints && weights)
        for (let c = 0; c < 4; c++)
          if (armJoints.includes(joints.getComponent(i, c)))
            armWeight += weights.getComponent(i, c);
      rounded.set(0, 0, 0);
      if (armWeight > 0.25)
        for (const j of group) {
          candidate.fromBufferAttribute(normal, j).normalize();
          if (original.dot(candidate) >= Math.cos((68 * Math.PI) / 180))
            rounded.addScaledVector(candidate, cornerAngles[j]);
        }
      original.lerp(sum, 0.65).normalize();
      if (rounded.lengthSq() > 1e-12)
        original
          .lerp(rounded.normalize(), THREE.MathUtils.smoothstep(armWeight, 0.25, 0.85))
          .normalize();
      original.toArray(values, i * 3);
    }
  const geometry = source.clone();
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(values, 3));
  return geometry;
}

/**
 * Every worker clone of one body borrows the same skinned geometry, and its arm
 * joints come from the same bone names, so each softened the identical input
 * to the identical normals: ~1 s of main-thread startup across the crowd. The
 * first result is kept as a template (never handed out) per source geometry
 * and joint list, and each worker receives its own copy, which it owns and
 * disposes as before. The template is rebuilt if any attribute it read has
 * been replaced or re-uploaded since.
 * Working if a second worker's softening reads none of the source normals.
 */
const softenedWorkerTemplates = new WeakMap<
  THREE.BufferGeometry,
  Map<string, { inputs: unknown[]; template: THREE.BufferGeometry | null }>
>();

const softenInputs = (source: THREE.BufferGeometry): unknown[] =>
  [
    source.index,
    ...['position', 'normal', 'skinIndex', 'skinWeight'].map((name) => source.getAttribute(name)),
  ].flatMap((attribute) => [
    attribute,
    (attribute as THREE.InterleavedBufferAttribute | undefined)?.isInterleavedBufferAttribute
      ? (attribute as THREE.InterleavedBufferAttribute).data.version
      : (attribute as THREE.BufferAttribute | null | undefined)?.version,
  ]);

function softenedTemplate(
  source: THREE.BufferGeometry,
  armJoints: readonly number[]
): THREE.BufferGeometry | null {
  let byJoints = softenedWorkerTemplates.get(source);
  if (!byJoints) softenedWorkerTemplates.set(source, (byJoints = new Map()));
  const key = armJoints.join(',');
  const inputs = softenInputs(source);
  let entry = byJoints.get(key);
  if (
    !entry ||
    entry.inputs.length !== inputs.length ||
    !entry.inputs.every((value, i) => Object.is(value, inputs[i]))
  ) {
    entry?.template?.dispose();
    entry = { inputs, template: softenWorkerFaceNormals(source, armJoints) };
    byJoints.set(key, entry);
  }
  return entry.template;
}

export function softenSharedWorkerGeometry(
  source: THREE.BufferGeometry,
  armJoints: readonly number[] = []
): THREE.BufferGeometry | null {
  return softenedTemplate(source, armJoints)?.clone() ?? null;
}

const cuffWorkerTemplates = new WeakMap<
  THREE.BufferGeometry,
  WeakMap<
    THREE.BufferGeometry,
    { inputs: unknown[]; frame: string; template: THREE.BufferGeometry | null }
  >
>();

/** Reuse the existing validated-template/private-copy pattern for identical cuffs.
 * Working if a compatible second wearer repeats no geometric fitting, still
 * receives its own current softened normals, and warm-cache frame mismatches reject.
 */
export function createSharedWorkerCuffSockets(
  trousers: THREE.SkinnedMesh,
  ankle: THREE.SkinnedMesh,
  originalTrousers: THREE.BufferGeometry,
  originalAnkle: THREE.BufferGeometry
): THREE.BufferGeometry | null {
  if (
    trousers.skeleton !== ankle.skeleton ||
    trousers.bindMode !== ankle.bindMode ||
    !trousers.bindMatrix.equals(ankle.bindMatrix) ||
    !trousers.bindMatrixInverse.equals(ankle.bindMatrixInverse) ||
    !trousers.matrixWorld.equals(ankle.matrixWorld)
  )
    return null;
  const inputs: unknown[] = [];
  for (const [current, original] of [
    [trousers.geometry, originalTrousers],
    [ankle.geometry, originalAnkle],
  ]) {
    const names = Object.keys(original.attributes).sort();
    if (
      Object.keys(current.attributes).sort().join(',') !== names.join(',') ||
      JSON.stringify(current.groups) !== JSON.stringify(original.groups) ||
      current.drawRange.start !== original.drawRange.start ||
      current.drawRange.count !== original.drawRange.count ||
      Object.keys(current.morphAttributes).length ||
      Object.keys(original.morphAttributes).length ||
      current.index?.count !== original.index?.count
    )
      return null;
    for (let i = 0; i < (original.index?.count ?? 0); i++)
      if (current.index!.getX(i) !== original.index!.getX(i)) return null;
    for (const name of names) {
      const a = current.getAttribute(name),
        b = original.getAttribute(name);
      if (
        a.count !== b.count ||
        a.itemSize !== b.itemSize ||
        a.normalized !== b.normalized ||
        a.array.constructor !== b.array.constructor
      )
        return null;
      // Only normal softening may differ from the canonical borrowed skin.
      for (let i = 0; i < a.count; i++)
        for (let c = 0; c < a.itemSize; c++) {
          const value = a.getComponent(i, c);
          if (!Number.isFinite(value) || (name !== 'normal' && value !== b.getComponent(i, c)))
            return null;
        }
    }
    inputs.push(
      JSON.stringify([original.groups, original.drawRange, Object.keys(original.morphAttributes)])
    );
    for (const attribute of [original.index, ...names.map((name) => original.getAttribute(name))])
      inputs.push(
        attribute,
        attribute instanceof THREE.InterleavedBufferAttribute
          ? attribute.data.version
          : attribute?.version,
        attribute?.itemSize,
        attribute?.normalized,
        (attribute as THREE.BufferAttribute | undefined)?.gpuType
      );
  }
  const frame = [
    ...trousers.bindMatrix.elements,
    ...trousers.bindMatrixInverse.elements,
    ...trousers.matrixWorld.elements,
    ...trousers.skeleton.bones.map((bone) => bone.name),
  ].join(',');
  let byAnkle = cuffWorkerTemplates.get(originalTrousers);
  if (!byAnkle) cuffWorkerTemplates.set(originalTrousers, (byAnkle = new WeakMap()));
  let entry = byAnkle.get(originalAnkle);
  if (
    !entry ||
    entry.frame !== frame ||
    entry.inputs.length !== inputs.length ||
    !entry.inputs.every((value, i) => Object.is(value, inputs[i]))
  ) {
    entry?.template?.dispose();
    entry = { inputs, frame, template: createWorkerCuffSockets(trousers, ankle) };
    byAnkle.set(originalAnkle, entry);
  }
  if (!entry.template) return null;
  const copy = entry.template.clone();
  const normal = copy.getAttribute('normal') as THREE.BufferAttribute;
  const softened = trousers.geometry.getAttribute('normal');
  for (let i = 0; i < softened.count; i++)
    for (let c = 0; c < softened.itemSize; c++)
      normal.setComponent(i, c, softened.getComponent(i, c));
  copy.userData = {
    ...copy.userData,
    workerCuffSockets: structuredClone(copy.userData.workerCuffSockets),
  };
  return copy;
}

/** Subtle lit skin undertones in Head bind space, never a baked light/shadow.
 * Working if cheeks/ears warm on both bodies without changing vertices, skinning,
 * cached assets, mesh count or the existing per-person skin colour.
 */
export function createWorkerFaceColours(
  mesh: THREE.Mesh,
  head: THREE.Object3D,
  bodyType: WorkerBodyType
): THREE.BufferAttribute | null {
  const position = mesh.geometry.getAttribute('position');
  if (!position) return null;
  const intoHead = headFrame(mesh, head);
  if (!intoHead) return null;
  const colours = new Float32Array(position.count * 3),
    point = new THREE.Vector3();
  const cheekY = WORKER_EYE_CENTRES[bodyType][1] - 0.045;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(intoHead);
    const front = THREE.MathUtils.smoothstep(point.z, 0.035, 0.09);
    const cheek =
      Math.exp(-(((Math.abs(point.x) - 0.055) / 0.034) ** 2 + ((point.y - cheekY) / 0.045) ** 2)) *
      front;
    const ear = Math.exp(
      -(
        ((Math.abs(point.x) - 0.095) / 0.025) ** 2 +
        ((point.y - 0.055) / 0.05) ** 2 +
        ((point.z - 0.005) / 0.045) ** 2
      )
    );
    const nose =
      Math.exp(-((point.x / 0.018) ** 2 + ((point.y - (cheekY + 0.016)) / 0.028) ** 2)) *
      THREE.MathUtils.smoothstep(point.z, 0.075, 0.112);
    const warmth = Math.min(1, cheek * 1.22 + ear * 0.82 + nose * 0.42);
    const jaw = Math.exp(-(((point.y + 0.015) / 0.055) ** 2)) * front * 0.024;
    const browShadow =
      Math.exp(-(((point.y - (cheekY + 0.058)) / 0.016) ** 2)) *
      THREE.MathUtils.smoothstep(0.068 - Math.abs(point.x), 0, 0.025) *
      front *
      0.018;
    // Warm the lower cheek, but take light out of the eye sockets and
    // under the nose rather than flattening the whole head to one hue.
    const socket =
      Math.exp(
        -(((Math.abs(point.x) - 0.041) / 0.027) ** 2 + ((point.y - cheekY - 0.045) / 0.021) ** 2)
      ) * front;
    const lip = Math.exp(-((point.x / 0.027) ** 2 + ((point.y - 0.021) / 0.011) ** 2)) * front;
    // Shade the concha inside the warm outer rim.
    const fold = ear * ear * ear * THREE.MathUtils.smoothstep(Math.abs(point.x), 0.072, 0.092);
    const shadeDrop = Math.min(
      0.024,
      jaw + browShadow + 0.02 * socket + 0.014 * lip + 0.024 * fold
    );
    colours.set(
      [
        1 + warmth * 0.045 - shadeDrop,
        1 - warmth * 0.089 - shadeDrop - 0.063 * lip,
        1 - warmth * 0.066 - shadeDrop * 0.9,
      ],
      i * 3
    );
  }
  return new THREE.BufferAttribute(colours, 3);
}

/** Dress the authored hands using their actual wrist/finger skin weights.
 * Working if cuffs blend continuously across shared triangles, no draw is added,
 * and all original positions, normals, joint weights and indices remain exact.
 */
export function dressWorkerHands(
  geometry: THREE.BufferGeometry,
  skeleton: THREE.Skeleton,
  skinColour: THREE.Color,
  gloveColour: THREE.Color,
  highCuff = false
) {
  const joints = geometry.getAttribute('skinIndex'),
    weights = geometry.getAttribute('skinWeight'),
    positions = geometry.getAttribute('position');
  if (!joints || !weights || !positions || skinColour.toArray().some((c) => c <= 0)) return null;
  const handBones = new Set<number>();
  skeleton.bones.forEach((bone, index) => {
    if (/^(Wrist|Index|Middle|Ring|Pinky|Thumb)\d*[LR]$/.test(bone.name.replace(/[._]/g, '')))
      handBones.add(index);
  });
  if (!handBones.size) return null;
  const colours = new Float32Array(positions.count * 3);
  const tint = [
    gloveColour.r / skinColour.r,
    gloveColour.g / skinColour.g,
    gloveColour.b / skinColour.b,
  ];
  for (let i = 0; i < positions.count; i++) {
    let influence = 0;
    for (let c = 0; c < 4; c++) {
      if (handBones.has(joints.getComponent(i, c))) influence += weights.getComponent(i, c);
    }
    const glove = highCuff
      ? THREE.MathUtils.smoothstep(influence, 0.52, 0.86)
      : THREE.MathUtils.smoothstep(influence, 0.72, 0.96);
    for (let c = 0; c < 3; c++) colours[i * 3 + c] = THREE.MathUtils.lerp(1, tint[c], glove);
  }
  const dressed = geometry.clone();
  dressed.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return dressed;
}

export interface WorkerModelProps {
  appearance: WorkerAppearance;
  /** Use saloon lighting and resolve the stop's kerb only on shuttle routes. */
  ridesShuttle?: boolean;
  rain?: RainKit | null;
  /** Mutable, read each frame after the simulation advances. */
  motion: WorkerMotionState;
}

type WorkerClipName =
  | 'worker-idle'
  | 'worker-walk'
  | 'worker-run'
  | 'worker-break'
  | 'worker-inspect'
  | 'worker-repair'
  | 'worker-supervise'
  | 'worker-radio'
  | 'worker-sample';

export const WORKER_CLIPS: WorkerClipName[] = [
  'worker-idle',
  'worker-walk',
  'worker-run',
  'worker-break',
  'worker-inspect',
  'worker-repair',
  'worker-supervise',
  'worker-radio',
  'worker-sample',
];

const TASK_CLIPS: Record<WorkerWorkAction, WorkerClipName> = {
  supervise: 'worker-supervise',
  inspect: 'worker-inspect',
  operate: 'worker-inspect',
  sample: 'worker-sample',
  repair: 'worker-repair',
  radio: 'worker-radio',
  garden: 'worker-break',
  bake: 'worker-break',
  // The shop's stock count keeps the inspect clip's stance; the arms are
  // re-solved onto the clipboard (workerPose applyWork).
  stocktake: 'worker-inspect',
  // The courier's cart check: same standing clip, arms re-solved onto the rail.
  cartcheck: 'worker-inspect',
  none: 'worker-idle',
};

/**
 * Ground speed that each locomotion clip depicts, in ARMATURE units per second,
 * measured offline from the contact-phase sweep of the FootL/FootR IK targets
 * in both GLBs (both clips are strictly in-place: Body translation Z is
 * constant across every key). The two files share identical foot keyframes; the
 * feminine clips are simply retimed 1.25x slower, so its speeds are exactly
 * 0.8x the masculine ones.
 *
 * These are NOT metres per second. The CharacterArmature node carries a 0.9215
 * (masculine) / 0.9244 (feminine) uniform scale, so the world figure is this
 * value times the rig scale read off the model at prepare time, times the
 * per-person bodyScale that the wrapper group applies to X/Z.
 *
 * The previous single pair of constants (1.35 / 2.25) was right for nothing:
 * the masculine walk was ~8% fast, the feminine walk ~25% slow (half the roster
 * moonwalked), and the masculine run ~30% slow so the feet skated forward.
 */
export const CLIP_GROUND_SPEED: Record<WorkerBodyType, { walk: number; run: number }> = {
  masculine: { walk: 1.352, run: 2.935 },
  feminine: { walk: 1.082, run: 2.348 },
};

/** Multiple of natural walk speed at which the run clip takes over. */
const RUN_CROSSOVER = 1.45;
/** A narrow speed band prevents alternating clip choices near the crossover.
 * Working if a real acceleration changes gait while small speed noise does not.
 */
export function selectWorkerLocomotion(speed: number, walkSpeed: number, previous?: string) {
  const threshold =
    RUN_CROSSOVER + (previous === 'worker-run' ? -0.08 : previous === 'worker-walk' ? 0.08 : 0);
  return speed > walkSpeed * threshold ? 'worker-run' : 'worker-walk';
}

/** Gait for a root whose clock runs `gaitScale` times faster than real time.
 * The gait is chosen from the speed the person would have at real time, so a
 * time-lapsed walker keeps walking; cadence follows the ground actually covered
 * so the feet stay planted, and the real-time ceilings scale with the clock.
 * Working if pace 120 shows a fast-cadence walk, never a run, and gaitScale 1
 * (or a missing value from an older save) is the previous behaviour exactly.
 */
export interface WorkerGaitRates {
  clip: 'worker-walk' | 'worker-run';
  walk: number;
  run: number;
}

const _gaitScratch: WorkerGaitRates = { clip: 'worker-walk', walk: 0, run: 0 };

export function workerGaitRates(
  speed: number,
  walkSpeed: number,
  runSpeed: number,
  gaitScale?: number,
  previous?: string,
  out?: WorkerGaitRates
): WorkerGaitRates {
  const scale = Number.isFinite(gaitScale) && gaitScale! > 0 ? gaitScale! : 1;
  const clip = selectWorkerLocomotion(speed / scale, walkSpeed, previous);
  const walk = THREE.MathUtils.clamp(speed / walkSpeed, 0, 1.9 * scale);
  const run = THREE.MathUtils.clamp(speed / runSpeed, 0, 2.4 * scale);
  if (out) {
    out.clip = clip;
    out.walk = walk;
    out.run = run;
    return out;
  }
  return { clip, walk, run };
}

/** Empty-handed standing listeners use the authored neutral stance. Seat cues
 * keep precedence, including an interrupted approach, with no rest semantics.
 * Working if mount and admitted frames choose the same base while ordinary
 * idle, walking, work and coupled props keep their original clips.
 */
function standingBriefing(motion: WorkerMotionState, moving: boolean): boolean {
  return (
    motion.briefing === true &&
    motion.activity === 'idle' &&
    !moving &&
    !motion.seated &&
    !motion.cycling &&
    !motion.cartGrip &&
    !validWorkerSeatCue(motion.seat)
  );
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

type WorkerAccessoryPairKind = 'glasses-temples' | 'hearing-cups' | 'vest-strips' | 'eye-pupils';
const ACCESSORY_PAIRS: Record<
  WorkerAccessoryPairKind,
  {
    x: number;
    z: number;
    scale: THREE.Vector3Tuple;
    rotationZ: number;
  }
> = {
  'glasses-temples': { x: 0.084, z: -0.052, scale: [1, 1, 1], rotationZ: 0 },
  'hearing-cups': { x: 0.104, z: 0, scale: [1, 1, 1], rotationZ: Math.PI / 2 },
  'eye-pupils': { x: 0.047, z: 0, scale: [0.005, 0.008, 0.0025], rotationZ: 0 },
  'vest-strips': { x: 0.078, z: 0, scale: [0.018, 0.135, 0.008], rotationZ: 0 },
};

/** Fixed pairs remain in their moving bone's local space.
 * Working if the pads face inward and other fittings retain their rest pose in one draw.
 */
export function createWorkerAccessoryPair(
  kind: WorkerAccessoryPairKind,
  material: THREE.Material,
  eyeSurfaces?: readonly WorkerEyeSurface[],
  bodyType?: WorkerBodyType
): THREE.InstancedMesh {
  const spec = ACCESSORY_PAIRS[kind];
  const geometry =
    kind === 'hearing-cups'
      ? SHARED_WORKER_GEOMETRY.hearingCup
      : kind === 'eye-pupils'
        ? SHARED_WORKER_GEOMETRY.eyePupil
        : kind === 'glasses-temples'
          ? SHARED_WORKER_GEOMETRY.glassesTemple
          : UNIT_BOX;
  const mesh = new THREE.InstancedMesh(geometry, material, 2);
  mesh.name = `worker-paired-${kind}`;
  mesh.matrixAutoUpdate = false;
  const transform = new THREE.Object3D();
  transform.scale.fromArray(spec.scale);
  transform.rotation.z = spec.rotationZ;
  const halfWidth =
    kind === 'hearing-cups' && bodyType ? WORKER_HEARING_FIT[bodyType].halfWidth : spec.x;
  [-halfWidth, halfWidth].forEach((x, index) => {
    if (kind === 'hearing-cups') transform.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    transform.position.set(x, 0, spec.z);
    if (kind === 'glasses-temples' && bodyType) {
      // Pivot the two arms out from their real hinges, then up over
      // the ears. The wider bob also needs the bend to turn inward.
      const male = bodyType === 'masculine';
      transform.rotation.set(
        male ? 0.184 : 0.088,
        -Math.sign(x) * (male ? 0.128 : 0.263),
        male ? 0 : -Math.sign(x) * 0.968
      );
      transform.scale.z = 1.135;
      transform.position
        .set(0, 0, (spec.z - 0.002) * transform.scale.z)
        .applyQuaternion(transform.quaternion);
      transform.position.x += x;
      transform.position.z += 0.002;
    }
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  if (kind === 'eye-pupils') {
    if (
      eyeSurfaces?.length === 2 &&
      bodyType &&
      eyeSurfaces.every(
        (s) =>
          [...s.centre, ...s.right, ...s.up, ...s.normal, s.halfWidth, s.halfHeight].every(
            Number.isFinite
          ) &&
          s.halfWidth >= 0.009 &&
          s.halfWidth <= 0.015 &&
          s.halfHeight >= 0.009 &&
          s.halfHeight <= 0.015
      )
    ) {
      const centre = new THREE.Vector3().fromArray(WORKER_EYE_CENTRES[bodyType]);
      const right = new THREE.Vector3(),
        up = new THREE.Vector3(),
        normal = new THREE.Vector3();
      const matrix = new THREE.Matrix4(),
        point = new THREE.Vector3();
      // The fitted aperture needs a round pupil; retain the original oval
      // on the narrow authored eyes and on rigs without a measured socket.
      if (eyeSurfaces.every((s) => s.halfWidth > 0.013))
        transform.scale.set(0.00455, 0.00545, 0.00236);
      // C6: a round pupil in the iris, not a bead that stands out through the lids.
      const flat = artOn('C6');
      if (flat) transform.scale.set(0.0042, 0.0042, 0.0004);
      eyeSurfaces.forEach((surface, index) => {
        right.fromArray(surface.right);
        up.fromArray(surface.up);
        normal.fromArray(surface.normal);
        point
          .fromArray(surface.centre)
          .sub(centre)
          .addScaledVector(normal, flat ? 0.0001 : 0.0012);
        matrix.makeBasis(right, up, normal).scale(transform.scale).setPosition(point);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.userData.workerEyeSurfaces = eyeSurfaces;
    }
    mesh.userData.workerPupilBase = new Float32Array(mesh.instanceMatrix.array);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  if (kind === 'eye-pupils') {
    mesh.boundingBox?.expandByScalar(0.006);
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.006;
  }
  return mesh;
}

/** One writer composes plane-constrained gaze and the eye's Head-Y closure.
 * Working if no transform accumulates, both eyes stay inside their inset quads,
 * and a full blink hides pupils without scaling or moving their bone mount.
 */
export function setWorkerPupilPose(
  mesh: THREE.InstancedMesh,
  amount: number,
  horizontal = 0,
  vertical = 0,
  dilation = 1
) {
  const closure = Number.isFinite(amount) ? THREE.MathUtils.clamp(amount, 0, 1) : 0;
  const surfaces = mesh.userData.workerEyeSurfaces as readonly WorkerEyeSurface[] | undefined;
  const x = surfaces && Number.isFinite(horizontal) ? THREE.MathUtils.clamp(horizontal, -1, 1) : 0;
  const y = surfaces && Number.isFinite(vertical) ? THREE.MathUtils.clamp(vertical, -1, 1) : 0;
  const radius =
    surfaces && Number.isFinite(dilation) ? THREE.MathUtils.clamp(dilation, 0.68, 1) : 1;
  if (
    (mesh.userData.workerPupilRadius ?? 1) === radius &&
    (mesh.userData.workerBlinkClosure ?? 0) === closure &&
    (mesh.userData.workerGazeX ?? 0) === x &&
    (mesh.userData.workerGazeY ?? 0) === y
  )
    return;
  mesh.userData.workerPupilRadius = radius;
  mesh.userData.workerBlinkClosure = closure;
  mesh.userData.workerGazeX = x;
  mesh.userData.workerGazeY = y;
  const array = mesh.instanceMatrix.array;
  const base = (mesh.userData.workerPupilBase ??= new Float32Array(array)) as Float32Array;
  array.set(base);
  const scale = 1 - closure * 0.92;
  for (let instance = 0; instance < 2; instance++) {
    const offset = instance * 16,
      surface = surfaces?.[instance];
    if (surface) {
      // Only scale the two tangents. The corneal mount and inset stay fixed.
      for (let axis = 0; axis < 3; axis++) {
        array[offset + axis] *= radius;
        array[offset + 4 + axis] *= radius;
      }
      const horizontalMetres = x * Math.max(0, Math.min(0.004, surface.halfWidth - 0.005 - 0.0006));
      const verticalMetres = y * Math.max(0, Math.min(0.0013, surface.halfHeight - 0.008 - 0.0006));
      for (let axis = 0; axis < 3; axis++)
        array[offset + 12 + axis] +=
          surface.right[axis] * horizontalMetres + surface.up[axis] * verticalMetres;
    }
    // Blink deforms the actual eye in Head Y, not along the fitted quad's up.
    array[offset + 1] *= scale;
    array[offset + 5] *= scale;
    array[offset + 9] *= scale;
    array[offset + 13] *= scale;
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.visible = closure < 0.5;
}

/** Old blink-only callers preserve their current gaze; neutral pairs stay exact. */
export function setWorkerPupilBlink(mesh: THREE.InstancedMesh, amount: number) {
  setWorkerPupilPose(mesh, amount, mesh.userData.workerGazeX ?? 0, mesh.userData.workerGazeY ?? 0);
}

const WorkerAccessoryPair: React.FC<{
  kind: WorkerAccessoryPairKind;
  material: THREE.Material;
  meshRef?: React.RefObject<THREE.InstancedMesh | null>;
  eyeSurfaces?: readonly WorkerEyeSurface[];
  bodyType?: WorkerBodyType;
}> = ({ kind, material, meshRef, eyeSurfaces, bodyType }) => {
  const mesh = useMemo(
    () => createWorkerAccessoryPair(kind, material, eyeSurfaces, bodyType),
    [kind, material, eyeSurfaces, bodyType]
  );
  // The rig borrows shared geometry/materials. Dispose only this pair's instance buffer.
  useEffect(
    () => () => {
      mesh.dispose();
    },
    [mesh]
  );
  return <primitive object={mesh} ref={meshRef} dispose={null} />;
};

/**
 * Conservative pose margin added to the bind-pose bounding volume, in metres.
 * The run clip swings FootL to y 0.560 / z 0.408 against a 1.87 m bind box, so
 * this covers the widest authored excursion without letting a mid-stride worker
 * pop out at a screen edge.
 */
const POSE_BOUNDS_MARGIN = 0.45;

// Scratch used only during instance preparation.
const _box = new THREE.Box3();
const _bindBox = new THREE.Box3();
const _center = new THREE.Vector3();
const _cameraWorld = new THREE.Vector3();

// A pressed brass sheaf, enamel name bars and spring clip. Shared by every
// wearer, one draw for all the print and fittings including the supervisor bars.
function badgeFace(supervisor: boolean) {
  const b = new PlotGeometry();
  // The spring clip straddles both the enamel holder and the cloth below it.
  b.box([0.016, 0.012, 0.019], [0, 0.041, -0.009], '#434c4e');
  b.box([0.019, 0.014, 0.007], [0, 0.042, 0.004], '#555955');
  b.box([0.012, 0.006, 0.002], [0, 0.044, 0.008], '#c7baa1');
  b.box([0.052, 0.009, 0.002], [0, 0.028, 0.005], '#205758');
  b.box([0.024, 0.036, 0.002], [-0.014, -0.007, 0.005], '#25404c');
  b.box([0.0015, 0.022, 0.001], [-0.014, -0.009, 0.0065], '#efbd59');
  for (let row = 0; row < 3; row++)
    for (const side of [-1, 1])
      b.add(
        new THREE.OctahedronGeometry(1)
          .scale(0.002, 0.004, 0.001)
          .rotateZ(-side * 0.66)
          .translate(-0.014 + side * 0.003, -0.011 + row * 0.005, 0.0068),
        '#ffda84'
      );
  for (let i = 0; i < (supervisor ? 3 : 2); i++)
    b.box(
      [0.02 - i * 0.002, 0.003, 0.002],
      [0.013, 0.005 - i * 0.009, 0.005],
      i === 2 ? '#d69224' : '#365567'
    );
  return b.finish();
}
const badgePrint = [badgeFace(false), badgeFace(true)];
const enamel = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.42,
  metalness: 0.16,
});

// Dye lives in the bind pose, so a bent knee or a reaching sleeve carries the
// same wear marks. Multiply the original stitching rather than painting over it.
export function shadeWorkerCloth(
  geometry: THREE.BufferGeometry,
  trousers: boolean,
  whole?: THREE.Box3 | null
) {
  const p = geometry.getAttribute('position'),
    prior = geometry.getAttribute('color');
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  // C7: a knee patch is shaded as the part of the leg it is, not as a garment of its own.
  const box = whole ?? geometry.boundingBox!;
  const span = box.max.y - box.min.y;
  if (!(span > 0.08)) return;
  const lighter = trousers && artOn('C7');
  const color = new THREE.BufferAttribute(new Float32Array(3 * p.count), 3);
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) - box.min.y) / span;
    const x = Math.abs(p.getX(i)),
      z = p.getZ(i);
    // Darker turns under the hems and belt, sun on shoulders, burnished knees.
    const edge = THREE.MathUtils.smoothstep(t, 0, 0.14);
    const fold = Math.sin(49 * t + 16 * x + 7 * z) * Math.sin(9 * t + 21 * z);
    const front = THREE.MathUtils.smoothstep(z, box.min.z, box.max.z);
    // C7: less of the dye goes into the belt and the inside leg, so the cloth has a colour.
    const tone = trousers
      ? 0.74 +
        (lighter ? 0.12 * THREE.MathUtils.smoothstep(t, 0.14, 0.3) : 0) +
        0.23 * edge -
        (lighter ? 0.12 : 0.22) * THREE.MathUtils.smoothstep(t, 0.81, 1) +
        0.24 * front * Math.exp(-(((t - 0.41) / 0.14) ** 2)) -
        0.18 * Math.exp(-((x / 0.064) ** 2)) +
        0.046 * fold
      : 0.71 +
        0.18 * edge +
        0.23 * THREE.MathUtils.smoothstep(t, 0.5, 0.94) -
        0.18 * Math.exp(-(((x - 0.16) / 0.075) ** 2 + ((t - 0.59) / 0.15) ** 2)) +
        0.048 * fold;
    // The lighter woven yoke returns down the arm in a dark cuff. On
    // trousers trace the outside leg and leave a worn crease above the boot.
    const seam = trousers
      ? 0.16 * Math.exp(-(((x - 0.166) / 0.014) ** 2)) +
        0.115 * Math.exp(-(((t - 0.115) / 0.04) ** 2))
      : 0.19 * THREE.MathUtils.smoothstep(x, box.max.x - 0.04, box.max.x) +
        0.12 * Math.exp(-(((t - 0.736 - 0.28 * x) / 0.029) ** 2));
    // Shape the broad folds with the garment's own rest-space normals.
    // A warm, worn edge on the shoulders and kneecaps reads against a cool
    // recessed pleat even in the diffuse light of the saloon.
    const facing = geometry.attributes.normal?.getY(i) ?? 0;
    const lit = THREE.MathUtils.smoothstep(facing, 0.08, 0.94);
    const tucked = THREE.MathUtils.smoothstep(-facing, 0.18, 0.86);
    const line = trousers ? 0.41 : 0.86;
    const wear = front * Math.exp(-(((t - line) / 0.09) ** 2));
    const fabric = tone * (1 - seam) * (1 + 0.06 * lit - 0.12 * tucked);
    color.setXYZ(
      i,
      (prior?.getX(i) ?? 1) * fabric * (1 + 0.055 * wear - 0.06 * tucked),
      (prior?.getY(i) ?? 1) * fabric,
      (prior?.getZ(i) ?? 1) * (fabric + (1 - fabric) * 0.14 + 0.044 * tucked)
    );
  }
  geometry.setAttribute('color', color);
}

interface AccessoryMaterials {
  glasses: THREE.MeshPhysicalMaterial;
  dark: THREE.MeshStandardMaterial;
  belt: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  badge: THREE.MeshStandardMaterial;
  reflective: THREE.MeshPhysicalMaterial;
}

function createAccessoryMaterials(appearance: WorkerAppearance): AccessoryMaterials {
  return {
    ...SHARED_WORKER_ACCESSORY_MATERIALS,
    ...(artOn('A3') ? { glasses: CLEAR_LENS } : null),
    accent: new THREE.MeshStandardMaterial({
      color: appearance.accentColor,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.06,
    }),
  };
}

/** C5: a tool at its real size, carried standing and walking (`workerCarry.ts`). */
const carriesTool = (tool: WorkerAppearance['tool']) => artOn('C5') && isWorkerHandheldTool(tool);
const PAGE = new THREE.Matrix4();
const PAGE_FIT = new THREE.Matrix4();
const pageScale = new THREE.Vector3(1, 1, 1);

const walkTransfer = visualTerm('walkTransfer');
const kitDetail = visualTerm('journeyNearKit');

interface BoneMountProps {
  detail?: React.RefCallback<THREE.Group>;
  bone: THREE.Object3D | null;
  name: string;
  position?: THREE.Vector3Tuple;
  rotation?: THREE.EulerTuple;
  scale?: THREE.Vector3Tuple;
  children: React.ReactNode;
}

const BoneMount: React.FC<BoneMountProps> = ({
  detail,
  bone,
  name,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  children,
}) => {
  if (!bone) return null;
  return createPortal(
    <group ref={detail} name={name} position={position} rotation={rotation} scale={scale}>
      {children}
    </group>,
    bone
  );
};

function shade(hex: string, multiplier: number): THREE.Color {
  const color = new THREE.Color(hex);
  color.multiplyScalar(multiplier);
  return color;
}

/**
 * Per-surface material semantics.
 *
 * The previous implementation was a regex else-if chain over lowercased source
 * names, which mis-resolved on the feminine body: its eye material is literally
 * called `Brown` (baseColor bit-identical to the masculine `Eye`), so the
 * head-hair branch matched first and painted all five feminine workers' irises
 * with their hair colour. Its trouser materials are `Brown_02` and `Brown2`, and
 * both matched `includes('2')`, so both took the 0.72 darkening and the cuff /
 * trouser tonal split was lost. An explicit table keyed on the exact names
 * dumped from each GLB removes the ambiguity entirely.
 */
type WorkerSurface =
  | 'skin'
  | 'hardHat'
  | 'hiVisStrap'
  | 'hiVis'
  | 'shirt'
  | 'denim'
  | 'denimDark'
  | 'bootUpper'
  | 'bootSole'
  | 'boot'
  | 'hair'
  | 'eye';

const SURFACE_BY_MATERIAL: Record<WorkerBodyType, Record<string, WorkerSurface>> = {
  masculine: {
    Skin: 'skin',
    Worker_Yellow: 'hardHat',
    Worker_Vest: 'hiVis',
    LightBrown: 'shirt',
    Grey: 'bootUpper',
    Black: 'bootSole',
    Eyebrows: 'hair',
    Moustache: 'hair',
    Eye: 'eye',
    Brown: 'denim',
    Brown2: 'denimDark',
  },
  feminine: {
    Skin: 'skin',
    Worker_Vest: 'hiVis',
    White: 'shirt',
    Worker_Yellow: 'hardHat',
    Black: 'boot',
    DarkBrown: 'hair',
    Brown: 'eye',
    Brown_02: 'denim',
    Brown2: 'denimDark',
  },
};

/**
 * Resolve the surface for one primitive. `Worker_Yellow` is the only material
 * that spans two body regions: the helmet shell on Worker_Head, and a narrow
 * pair of vertical torso straps on Worker_Body (208 verts, y 1.12-1.54,
 * x +/-0.13 on both bodies). The straps are hi-vis webbing, not moulded HDPE,
 * so they must not take the helmet's clearcoat.
 */
function resolveSurface(
  bodyType: WorkerBodyType,
  materialName: string,
  nodeName: string
): WorkerSurface | null {
  const surface = SURFACE_BY_MATERIAL[bodyType][materialName] ?? null;
  if (surface === 'hardHat' && !nodeName.includes('Worker_Head')) return 'hiVisStrap';
  return surface;
}

interface SurfaceProfile {
  /** MeshPhysicalMaterial is restricted to the surfaces whose read depends on it. */
  physical: boolean;
  roughness: number;
  metalness: number;
  envMapIntensity: number;
  sheen?: number;
  sheenColor?: string;
  sheenRoughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
}

/**
 * Every worker surface previously collapsed to `roughness = 0.72, metalness = 0`
 * (0.28 eyes, 0.86 feet), so skin, HDPE helmet, hi-vis polyester, cotton drill,
 * denim and rubber sole all reflected identically. With `scene.environment` now
 * present these values finally separate.
 */
const SURFACE_PROFILES: Record<WorkerSurface, SurfaceProfile> = {
  skin: {
    physical: true,
    roughness: 0.58,
    metalness: 0,
    envMapIntensity: 0.85,
    sheen: 0.18,
    sheenColor: '#ff9d7d',
    sheenRoughness: 0.72,
  },
  hardHat: {
    physical: true,
    roughness: 0.265,
    metalness: 0,
    envMapIntensity: 1.15,
    clearcoat: 0.35,
    clearcoatRoughness: 0.205,
  },
  hiVisStrap: {
    physical: true,
    roughness: 0.48,
    metalness: 0.04,
    envMapIntensity: 1.75,
    sheen: 0.85,
    sheenColor: '#ffffff',
    sheenRoughness: 0.24,
  },
  hiVis: {
    physical: true,
    roughness: 0.6,
    metalness: 0,
    envMapIntensity: 1.15,
    sheen: 0.24,
    sheenColor: '#f5f2e6',
    sheenRoughness: 0.65,
  },
  shirt: {
    physical: false,
    roughness: 0.86,
    metalness: 0,
    envMapIntensity: 0.9,
  },
  denim: {
    physical: false,
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.85,
  },
  denimDark: {
    physical: false,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.85,
  },
  bootUpper: { physical: false, roughness: 0.52, metalness: 0.02, envMapIntensity: 1.1 },
  bootSole: { physical: false, roughness: 0.88, metalness: 0, envMapIntensity: 0.7 },
  boot: { physical: false, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.9 },
  hair: {
    physical: true,
    roughness: 0.55,
    metalness: 0,
    envMapIntensity: 1.1,
    sheen: 0.45,
    sheenRoughness: 0.35,
  },
  eye: {
    physical: true,
    roughness: 0.06,
    metalness: 0,
    envMapIntensity: 2,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  },
};

const coatCloth = (a: WorkerAppearance) => {
  const cloth = a.coatColor ?? '#eef0e7';
  return endPeople('dark') ? wornCloth(cloth) : cloth;
};
/** C7: a coat has a shirt under it. ART C7: the coat's own colour goes when C7 is on for good. */
const underCoat = (a: WorkerAppearance) =>
  artOn('C7') && artOn('C8')
    ? new THREE.Color(a.uniformColor).lerp(new THREE.Color('#f4efe2'), a.coatColor ? 0.35 : 0.12)
    : new THREE.Color(coatCloth(a));

function surfaceColor(surface: WorkerSurface, appearance: WorkerAppearance): THREE.Color {
  switch (surface) {
    case 'skin':
      return new THREE.Color(appearance.skinTone);
    case 'hardHat':
      return new THREE.Color(appearance.hatColor);
    case 'hiVisStrap':
      if (appearance.hasLabCoat) return underCoat(appearance);
      return appearance.hasVest
        ? new THREE.Color(appearance.hatColor)
        : shade(appearance.uniformColor, 0.88);
    case 'hiVis':
      if (appearance.hasLabCoat) return underCoat(appearance);
      return new THREE.Color(appearance.hasVest ? appearance.accentColor : appearance.uniformColor);
    case 'shirt':
      return appearance.hasLabCoat
        ? underCoat(appearance)
        : new THREE.Color(appearance.uniformColor);
    case 'eye':
      return new THREE.Color(appearance.eyeColor);
    case 'hair':
      return new THREE.Color(appearance.hairColor);
    case 'denim':
      return new THREE.Color(appearance.pantsColor);
    case 'denimDark':
      return shade(appearance.pantsColor, artOn('C7') ? 0.95 : 0.86);
    case 'bootUpper':
      return new THREE.Color('#313b43');
    case 'bootSole':
      return new THREE.Color('#111820');
    case 'boot':
    default:
      return new THREE.Color('#232b33');
  }
}

/** The two authored pieces must deform together. Keep the complete rigid
 * fitting on a custom export, including an incomplete or static rig. */
function fitVest(model: THREE.Group, bodyType: WorkerBodyType) {
  const small = bodyType === 'feminine';
  const parts = model.getObjectByName('Worker_Body')?.children as THREE.SkinnedMesh[] | undefined;
  const panel = (name: string, bottom: number, top: number, width: number) => {
    const mesh = parts?.find(
      (m) => m.isSkinnedMesh && !Array.isArray(m.material) && m.material.name === name
    );
    if (
      !mesh ||
      !mesh.geometry.hasAttribute('skinWeight') ||
      !mesh.geometry.hasAttribute('skinIndex')
    )
      return;
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    if (
      Math.max(
        Math.abs(min.y - bottom),
        Math.abs(max.y - top),
        Math.abs(min.x + width),
        Math.abs(max.x - width)
      ) < 0.008
    )
      return mesh;
  };
  const vest = small
    ? panel('Worker_Vest', 1.168, 1.518, 0.115)
    : panel('Worker_Vest', 1.036, 1.557, 0.155);
  const strap = small
    ? panel('Worker_Yellow', 1.229, 1.528, 0.123)
    : panel('Worker_Yellow', 1.119, 1.539, 0.133);
  return vest &&
    strap &&
    vest.skeleton === strap.skeleton &&
    vest.bindMode === strap.bindMode &&
    vest.bindMatrix.equals(strap.bindMatrix) &&
    vest.matrixWorld.equals(strap.matrixWorld)
    ? { vest, strap }
    : null;
}

/** Print on the actual moulded shell. The normalized, undeformed coordinates
 * follow the head through every clip; no decal mesh, depth offset or texture.
 * Narrow bands and the sheaf resolve to their mean colour at distance. */
function enamelHelmet(
  material: THREE.MeshStandardMaterial,
  bounds: THREE.Box3,
  supervisor: boolean
) {
  const centre = bounds.getCenter(new THREE.Vector3());
  const scale = bounds.getSize(new THREE.Vector3());
  if (Math.min(scale.x, scale.y, scale.z) <= 0) return;
  scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hatCentre = { value: centre };
    shader.uniforms.hatScale = { value: scale };
    shader.uniforms.supervisorStripe = { value: supervisor ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 hatCentre, hatScale;
varying vec3 vHat;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vHat = (position-hatCentre)*hatScale;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float supervisorStripe;
varying vec3 vHat;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 fir = vec3(0.016,0.096,0.088);
vec3 brass = vec3(0.91,0.55,0.13);
float seam = abs(vHat.y+0.105);
float aa = max(0.002,fwidth(vHat.y));
float band = 1.0-smoothstep(0.038-aa,0.038+aa,seam);
float trim = 1.0-smoothstep(.008-aa,.008+aa,abs(seam-.054));
float mould = smoothstep(-.26,.16,vHat.y);
diffuseColor.rgb*=mix(vec3(.71,.77,.81),vec3(1.09),mould);
diffuseColor.rgb=mix(diffuseColor.rgb,fir,band*.92);
diffuseColor.rgb=mix(diffuseColor.rgb,brass,trim);
// Follow the actual crown, under the printed sheaf. A rigid extrusion
// through the dome left a broken stripe on the rolled shell.
float widthAA=max(.001,fwidth(vHat.x));
float crest=(1.-smoothstep(.041-widthAA,.041+widthAA,abs(vHat.x)))*
            smoothstep(-.06,-.032,vHat.y)*(1.-smoothstep(.04,.16,widthAA));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.94,.91),supervisorStripe*crest);
vec2 badge = vec2(vHat.x*2.04,vHat.y-0.132);
float radius=length(badge);
float edge=max(0.002,fwidth(radius));
float stamp=step(0.1,vHat.z)*(1.0-smoothstep(0.177-edge,0.177+edge,radius));
vec2 grain=vec2(abs(badge.x)-0.036,badge.y-abs(badge.x));
grain.y-=clamp(floor(grain.y/0.055+0.5),-1.0,1.0)*0.055;
float mark=min(length(grain*vec2(0.52,1.0))-0.017,
               max(abs(badge.x)-0.008,abs(badge.y+0.029)-0.096));
float ink=1.0-smoothstep(-edge,edge,min(mark,0.15-radius));
diffuseColor.rgb=mix(diffuseColor.rgb,mix(fir,brass,ink),stamp*(1.0-smoothstep(0.04,0.2,edge)));`
      );
  };
  material.customProgramCacheKey = () => 'millos-hat-enamel-v3';
}

function applyWorkerEyeShader(
  material: THREE.MeshPhysicalMaterial,
  irisOffset: THREE.Vector3
): THREE.MeshPhysicalMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.workerIrisOffset = { value: irisOffset };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aWorkerEyeUv;
varying vec2 vWorkerEyeUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vWorkerEyeUv = aWorkerEyeUv;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 workerIrisOffset;
varying vec2 vWorkerEyeUv;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// Take derivatives before neighbouring fragments can diverge at a UV seam.
vec2 eyeD = vWorkerEyeUv - vec2(0.5) - workerIrisOffset.xy;
float closedLid = smoothstep(.52,.94,workerIrisOffset.z);
// Hazel's globe, projected onto the fitted eye plane. Shorten the
// turning meridian only; keep the corneal reflection independent of it.
vec2 turn = workerIrisOffset.xy * vec2(2.7, 3.2);
vec2 stroma = (eyeD + .52 * turn * dot(turn, eyeD)) * vec2(1.43, 1.08);
float eyeR = length(stroma);
float eyePixel = clamp(fwidth(eyeR), 0.035, 0.22);
vec2 lid = vWorkerEyeUv - .5;
// A downcast gaze draws the upper lid after it. The lower rim barely
// travels, keeping a sliver of light below an upward glance.
float descent = clamp(-workerIrisOffset.y, -.055, .065);
lid.y += descent * mix(.22, 1.38, smoothstep(-.25, .24, lid.y));
float across = lid.x*lid.x;
float lidDist = lid.y + .43*across;
vec2 almond=vec2(lid.x*1.88,(lid.y+.014+.194*across)*(2.62+2.43*across));
float aperture = dot(almond,almond)+1.94*across*across;
float lidWidth = fwidth(lidDist);
// The authored skin closes the sockets. Cut the rectangular returns back
// to that skin, leaving an almond-shaped aperture on the original front.
if (vWorkerEyeUv.x < -.5 || aperture > 1.02 && dot(vWorkerEyeUv,vWorkerEyeUv) > .0001) discard;
if (dot(vWorkerEyeUv, vWorkerEyeUv) > 0.0001) {
  float eyeAngle = eyeR > 0.0001 ? atan(stroma.y, stroma.x) : 0.0;
  // At aisle distance the iris is only a few pixels across. Filter its
  // outline and retire individual fibres before they can crawl in motion.
  float irisMask = 1.0 - smoothstep(0.382 - eyePixel, 0.382 + eyePixel, eyeR);
  float limbal = smoothstep(0.292, 0.384, eyeR);
  float fibers = .96 + (.22*sin(eyeAngle*18.0 + eyeR*8.0)
    + .14*sin(eyeAngle*29.0 - eyeR*14.0))
    * smoothstep(0.14, 0.39, eyeR) * (1.0 - smoothstep(0.035, 0.085, eyePixel));
  vec3 irisBase = mix(
    diffuseColor.rgb * 1.88 + vec3(0.075, 0.052, 0.033),
    diffuseColor.rgb * 1.06,
    smoothstep(0.20, 0.38, eyeR)
  );
  // The lower arc gathers the window reflection under the pupil.
  float crescent = smoothstep(0.015, 0.31, -eyeD.y) * (1.0 - limbal);
  vec3 irisCol = irisBase * fibers * (1.0 - 0.72 * limbal)
    + (irisBase * 0.58 + vec3(0.034,0.045,0.052)) * crescent;
  float upperLid = 1.0 - .57*smoothstep(-.055,.32,lidDist+.31*across);
  irisCol *= upperLid;
  // Tear film catches a narrow line of sky along the lower margin.
  float waterline = smoothstep(.67,.91,aperture)*(1.-smoothstep(-.21,-.08,lid.y));
  float cornerShade = 1.0 - 0.18 * smoothstep(0.30, 0.52, abs(eyeD.x));
  vec3 scleraCol = mix(vec3(.84,.845,.8),vec3(.78,.59,.52),smoothstep(.29,.5,abs(lid.x))) * upperLid * cornerShade;
  vec3 eyeCol = mix(scleraCol, irisCol * mix(0.82, 1.0, upperLid), irisMask);
  // Lid and lash stay anchored to the socket as the iris moves.
  float fade = 1.0 - smoothstep(0.08, 0.34, lidWidth);
  float lash = smoothstep(.198,.30,lidDist+.38*across)*fade;
  lash = max(lash,.54*smoothstep(.71,1.01,aperture)*fade);
  float glintWidth = max(eyePixel, 0.034);
  float glint = (1.0 - smoothstep(0.02, 0.092 + glintWidth, length(eyeD + .54*workerIrisOffset.xy - vec2(-0.143, 0.19))))
    * 0.144 / (0.092 + glintWidth);
  float bounce = 1.0 - smoothstep(0.03, 0.088, length(eyeD - vec2(0.22, -0.18)));
  // At full closure the real quad still has an 8% return. Finish that
  // sliver as a lash instead of leaving a thin white glint in a closed eye.
  vec3 windowCol=vec3(1.28,1.43,1.51)*(glint + 0.36*bounce)*fade;
  diffuseColor.rgb = mix(eyeCol+windowCol+vec3(.18,.22,.24)*waterline*fade,vec3(.032,.019,.012),max(lash,closedLid));
}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
// The recess under a helmet brim loses the whole direct key. Let the
// cornea return the same diffuse sky as the skin, never an unlit white.
if (dot(vWorkerEyeUv,vWorkerEyeUv) > .0001) {
  float eyeShadow = 1.0-smoothstep(.02,.35,dot(reflectedLight.directDiffuse,vec3(.23,.67,.10)));
  reflectedLight.indirectDiffuse *= 1.+eyeShadow*(1.05-.28*aperture);
  reflectedLight.indirectSpecular *= 1.-closedLid;
  reflectedLight.directSpecular *= 1.-closedLid;
}`
      );
  };
  material.customProgramCacheKey = () => 'millos-worker-eye-v9';
  return material;
}

const FABRIC_SURFACES = new Set<WorkerSurface>([
  'shirt',
  'hiVis',
  'hiVisStrap',
  'denim',
  'denimDark',
  'bootUpper',
  'boot',
]);

/** Cloth, or something soft that is not woven: boot leather and reflective tape. */
function wearCloth<T extends THREE.Material>(
  material: T,
  surface: WorkerSurface,
  appearance: WorkerAppearance
): T {
  const cloth = applyWorldSurface(material, 'fabric');
  const plain =
    surface === 'boot' ||
    surface === 'bootUpper' ||
    (surface === 'hiVisStrap' && appearance.hasVest);
  return plain ? weaveOnlyBelow(cloth) : cloth;
}

/**
 * Build the runtime material for one primitive.
 *
 * Constructed rather than cloned, because half these surfaces need to be a
 * MeshPhysicalMaterial and the GLB ships MeshStandardMaterial. `side` is
 * deliberately carried over from the source: every material in both files is
 * authored `doubleSided: true`, and flipping to FrontSide without being able to
 * inspect the result risks an inside-out vest or hair for a shadow-pass saving
 * these scenes do not need.
 */
function createSurfaceMaterial(
  source: THREE.Material,
  surface: WorkerSurface,
  appearance: WorkerAppearance,
  irisOffset: THREE.Vector3,
  portrait: THREE.Matrix4 | null,
  fittedPanel: boolean
): THREE.MeshStandardMaterial {
  const profile =
    SURFACE_PROFILES[
      (!appearance.hasVest || (artOn('C8') && appearance.hasLabCoat)) &&
      (surface === 'hiVis' || surface === 'hiVisStrap')
        ? 'shirt'
        : surface
    ];
  const base = {
    color: surfaceColor(surface, appearance),
    roughness: profile.roughness,
    metalness: profile.metalness,
    envMapIntensity: profile.envMapIntensity,
    side: (source as THREE.MeshStandardMaterial).side ?? THREE.FrontSide,
    transparent: (source as THREE.MeshStandardMaterial).transparent ?? false,
    opacity: (source as THREE.MeshStandardMaterial).opacity ?? 1,
    flatShading: false,
  };

  // C8: the top of a coat is the same cloth as its skirt and sleeves.
  if (artOn('C8') && appearance.hasLabCoat && profile === SURFACE_PROFILES.shirt)
    Object.assign(base, { roughness: 0.94, envMapIntensity: 0.8 });

  if (!profile.physical) {
    const standard = new THREE.MeshStandardMaterial(base);
    if (
      !appearance.hasLabCoat &&
      (!appearance.hasVest || (fittedPanel && surface === 'shirt')) &&
      (surface === 'hiVis' || surface === 'hiVisStrap' || surface === 'shirt')
    )
      return finishShirt(standard, appearance);
    return FABRIC_SURFACES.has(surface) ? wearCloth(standard, surface, appearance) : standard;
  }

  const physical = new THREE.MeshPhysicalMaterial(base);
  if (profile.sheen !== undefined) {
    physical.sheen = profile.sheen;
    physical.sheenRoughness = profile.sheenRoughness ?? 0.5;
    // Hair catches a lighter version of its own colour rather than a fixed tint.
    if (surface === 'hair' && endPeople('hair')) {
      // ART endPeople: a wide soft bloom made a moulded cap of it.
      Object.assign(physical, { roughness: 0.7, envMapIntensity: 0.75, sheen: 0.2 });
      physical.sheenRoughness = 0.6;
    }
    if (profile.sheenColor) {
      physical.sheenColor.set(profile.sheenColor);
    } else {
      physical.sheenColor.copy(shade(appearance.hairColor, 1.6));
    }
  }
  if (profile.clearcoat !== undefined) {
    physical.clearcoat = profile.clearcoat;
    physical.clearcoatRoughness = profile.clearcoatRoughness ?? 0.1;
  }
  // C6: the features are shape and vertex colour, so nothing of them is painted on.
  if (surface === 'skin' && portrait && artOn('C6'))
    return sculptedSkin(physical, portrait, !!appearance.coachRole, appearance.hasHardHat ? 1 : 0);
  if (surface === 'skin')
    return portrait
      ? portraitSkin(
          physical,
          portrait,
          appearance.bodyType,
          !!appearance.coachRole,
          artOn('A11') && isBareHeaded(appearance)
        )
      : applyWorldSurface(physical, 'skin');
  if (surface === 'hair' && portrait) return groomHair(physical, portrait);
  if (surface === 'eye') return applyWorkerEyeShader(physical, irisOffset);
  if (fittedPanel && (surface === 'hiVis' || surface === 'hiVisStrap'))
    return finishWorkerVest(physical, appearance.bodyType);
  if (FABRIC_SURFACES.has(surface)) return wearCloth(physical, surface, appearance);
  return physical;
}

/** The original hair primitive also carries eyebrows. Keep its measured
 * two whole front brow islands and all skin attributes; only the private index changes.
 * Working if civilian cuts replace scalp silhouettes without erasing eyebrows,
 * while original exports, unknown materials and helmeted workers remain intact.
 */
export function retainWorkerBrows(mesh: THREE.Mesh, head: THREE.Object3D, preserveScalp = false) {
  const source = mesh.geometry;
  const position = source.getAttribute('position');
  if (!position || Array.isArray(mesh.material)) return null;
  mesh.updateWorldMatrix(true, false);
  const inverse = head.matrixWorld.clone().invert();
  const point = new THREE.Vector3();
  const centres = new Float32Array(position.count * 3);
  for (let vertex = 0; vertex < position.count; vertex++) {
    point.fromBufferAttribute(position, vertex);
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh)
      (mesh as THREE.SkinnedMesh).applyBoneTransform(vertex, point);
    point
      .applyMatrix4(mesh.matrixWorld)
      .applyMatrix4(inverse)
      .toArray(centres, vertex * 3);
  }
  // The actual exports contain two disconnected brow islands (24/40 vertices
  // each). Weld coincident corners, then classify complete islands so clipping
  // never leaves sharp triangles from the old fringe beside a new haircut.
  const parents = Uint32Array.from({ length: position.count }, (_, index) => index);
  const root = (vertex: number): number => {
    let index = vertex;
    while (parents[index] !== index) index = parents[index];
    while (parents[vertex] !== vertex) {
      const next = parents[vertex];
      parents[vertex] = index;
      vertex = next;
    }
    return index;
  };
  const join = (a: number, b: number) => {
    parents[root(a)] = root(b);
  };
  const welded = new Map<string, number>();
  for (let vertex = 0; vertex < position.count; vertex++) {
    const key = [0, 1, 2].map((c) => Math.round(centres[vertex * 3 + c] * 100000)).join(',');
    const other = welded.get(key);
    if (other === undefined) welded.set(key, vertex);
    else join(vertex, other);
  }
  const count = source.index?.count ?? position.count;
  const indexAt = (index: number) => source.index?.getX(index) ?? index;
  for (let triangle = 0; triangle < count; triangle += 3) {
    join(indexAt(triangle), indexAt(triangle + 1));
    join(indexAt(triangle), indexAt(triangle + 2));
  }
  const islands = new Map<number, THREE.Box3>();
  for (let vertex = 0; vertex < position.count; vertex++) {
    const id = root(vertex);
    let box = islands.get(id);
    if (!box) {
      box = new THREE.Box3();
      islands.set(id, box);
    }
    box.expandByPoint(point.fromArray(centres, vertex * 3));
  }
  const brows = new Set(
    [...islands]
      .filter(
        ([, box]) =>
          box.min.y > 0.105 &&
          box.max.y < 0.135 &&
          box.min.z > 0.095 &&
          box.max.z < 0.135 &&
          box.max.x - box.min.x < 0.07
      )
      .map(([id]) => id)
  );
  if (brows.size !== 2) return null;
  const indices: number[] = [];
  for (let triangle = 0; triangle < count; triangle += 3) {
    if (brows.has(root(indexAt(triangle))))
      indices.push(indexAt(triangle), indexAt(triangle + 1), indexAt(triangle + 2));
  }
  const geometry = source.clone();
  if (!preserveScalp) geometry.setIndex(indices);
  geometry.userData.workerBrowIslands = [...brows].map((id) =>
    [...new Set(indices)].filter((vertex) => root(vertex) === id)
  );
  return geometry;
}

/** Quiet civilian fibre finish, independent of the original glossy PPE export.
 * Working if cut vertices are coloured, nonmetallic and softly lit, not polished.
 */
export function createWorkerHairMaterial(hairColor: string) {
  return groomHair(
    new THREE.MeshStandardMaterial({
      name: 'worker-authored-hair-material',
      color: hairColor,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0,
      envMapIntensity: 0.8,
    })
  );
}

/** A root-mounted prop's base point in the scaled actor's own units: the mount
 * group undoes the person's scale, so the shared metre constants stay exact. */
function heldMountPosition(
  mount: readonly [number, number, number],
  appearance: Pick<WorkerAppearance, 'bodyScale' | 'heightScale'>
): [number, number, number] {
  return [
    mount[0] / appearance.bodyScale,
    mount[1] / appearance.heightScale,
    mount[2] / appearance.bodyScale,
  ];
}

const WorkerAccessories: React.FC<{
  atConsole: boolean;
  smallKit: React.RefCallback<THREE.Group>;
  appearance: WorkerAppearance;
  model: THREE.Group;
  materials: AccessoryMaterials;
  toolRef: React.RefObject<THREE.Group | null>;
  hair: {
    motion: ReturnType<typeof createWorkerHairMotion>;
    material: THREE.MeshStandardMaterial;
  } | null;
  faceRef: React.RefObject<THREE.Group | null>;
  pupilRef: React.RefObject<THREE.InstancedMesh | null>;
  eyeSurfaces: readonly WorkerEyeSurface[];
  fittedVest: boolean;
  over: ReturnType<typeof createWorkerOver>;
  highBelt: boolean;
  mouth: ReturnType<typeof createWorkerFaceExpression>['mouth'];
  /** C6: the curved shield of this person's glasses, null without; absent on the old heads. */
  shield?: THREE.BufferGeometry | null;
}> = ({
  appearance,
  model,
  materials,
  toolRef,
  atConsole,
  smallKit,
  faceRef,
  pupilRef,
  hair,
  eyeSurfaces,
  mouth,
  shield,
  fittedVest,
  over,
  highBelt,
}) => {
  const head = model.getObjectByName('Head') ?? null;
  const chest = model.getObjectByName('Chest') ?? null;
  const hips = model.getObjectByName('Hips') ?? null;
  const wrist = model.getObjectByName('WristL') ?? null;
  const isSupervisor = appearance.workAction === 'supervise';
  const small = appearance.bodyType === 'feminine';
  // ART C5: the small tools on the wrist go when C5 is on for good.
  const lifeSize = useMemo(
    () => carriesTool(appearance.tool) && canCarry(model),
    [model, appearance.tool]
  );
  const handheldMount = useMemo(
    () => (carriesTool(appearance.tool) ? null : createWorkerHandheldMount(model, appearance.tool)),
    [model, appearance.tool]
  );
  const eyeCentre = WORKER_EYE_CENTRES[appearance.bodyType];
  const hearingFit = WORKER_HEARING_FIT[appearance.bodyType];
  const headset = useMemo(
    () => (atConsole ? consoleHeadset(appearance.bodyType) : null),
    [atConsole, appearance.bodyType]
  );
  useEffect(() => () => headset?.dispose(), [headset]);
  // C6: a tail made for this head needs no fitting.
  const hairScale =
    appearance.hairStyle === 'bald' || shield !== undefined
      ? 1
      : WORKER_HAIR_FIT[appearance.bodyType][appearance.hairStyle];
  return (
    <>
      {hair && (
        <BoneMount bone={head} name="worker-hair-mount">
          <mesh
            name="worker-authored-hair"
            geometry={hair.motion.geometry}
            material={hair.material}
            position={[0, shield === undefined ? WORKER_HAIR_FIT.offsetY : 0, 0]}
            scale={[
              hairScale * (appearance.bodyType === 'feminine' && shield === undefined ? 0.92 : 1),
              hairScale,
              hairScale,
            ]}
            castShadow
            receiveShadow
            dispose={null}
          />
        </BoneMount>
      )}
      <BoneMount bone={head} name="worker-eye-detail" position={[...eyeCentre]}>
        <group ref={faceRef}>
          {mouth && (
            <mesh
              name="worker-authored-mouth"
              receiveShadow
              geometry={mouth.geometry}
              material={mouth.material}
              position={[-eyeCentre[0], -eyeCentre[1], -eyeCentre[2]]}
              dispose={null}
            />
          )}
          <WorkerAccessoryPair
            kind="eye-pupils"
            material={SHARED_WORKER_MATERIALS.pupil}
            meshRef={pupilRef}
            eyeSurfaces={eyeSurfaces}
            bodyType={appearance.bodyType}
          />
        </group>
      </BoneMount>
      {shield && (
        <BoneMount bone={head} name="worker-safety-glasses" detail={smallKit}>
          <mesh
            geometry={shield}
            material={materials.glasses}
            receiveShadow
            renderOrder={4}
            dispose={null}
          />
        </BoneMount>
      )}
      {appearance.hasSafetyGlasses && shield === undefined && (
        <BoneMount
          bone={head}
          name="worker-safety-glasses"
          detail={smallKit}
          position={[
            eyeCentre[0],
            eyeCentre[1],
            eyeCentre[2] + (appearance.bodyType === 'feminine' ? 0.01695 : 0.0177),
          ]}
        >
          {[-0.047, 0.047].map((x) => (
            <mesh
              key={x}
              position={[x, 0, 0]}
              geometry={SHARED_WORKER_GEOMETRY.glassesLens}
              material={materials.glasses}
              renderOrder={4}
            />
          ))}
          <mesh
            name="worker-fitted-glasses-frame"
            geometry={SHARED_WORKER_GEOMETRY.glassesBridge}
            material={materials.dark}
          />
          <WorkerAccessoryPair
            kind="glasses-temples"
            material={materials.dark}
            bodyType={appearance.bodyType}
          />
        </BoneMount>
      )}

      {headset && (
        <BoneMount bone={head} detail={smallKit} name="console-intercom">
          <mesh geometry={headset} material={enamel} receiveShadow dispose={null} />
        </BoneMount>
      )}
      {appearance.hasHearingProtection && (
        <BoneMount
          bone={head}
          detail={smallKit}
          name="worker-hearing-protection"
          position={[...hearingFit.centre]}
        >
          <WorkerAccessoryPair
            kind="hearing-cups"
            material={materials.accent}
            bodyType={appearance.bodyType}
          />
          {/* ART C7: under a hard hat the band goes when C7 is on for good. */}
          {artOn('C7') && appearance.hasHardHat ? (
            <mesh
              geometry={helmetEarArms(appearance.bodyType)}
              material={materials.dark}
              dispose={null}
            />
          ) : (
            <mesh
              position={[0, 0.002, 0]}
              geometry={SHARED_WORKER_GEOMETRY.hearingBand}
              scale={[1, hearingFit.bandScaleY, 1]}
              material={materials.dark}
            />
          )}
        </BoneMount>
      )}

      {(appearance.hasHardHat ||
        appearance.hatOff ||
        appearance.hasVest ||
        (appearance.hasLabCoat && appearance.badge !== false)) && (
        <BoneMount
          bone={chest}
          name="worker-identity-badge"
          detail={smallKit}
          position={over.point('Chest', small ? [0.068, 0.066, 0.122] : [0.084, 0.072, 0.111])}
          rotation={small ? [-0.62, 0.06, 0] : [-0.34, 0.18, 0]}
        >
          <mesh geometry={SHARED_WORKER_GEOMETRY.identityBadge} material={materials.badge} />
          <mesh geometry={badgePrint[isSupervisor ? 1 : 0]} material={enamel} dispose={null} />
        </BoneMount>
      )}

      {isSupervisor && (
        <BoneMount
          bone={chest}
          name="supervisor-radio-and-lanyard"
          detail={smallKit}
          position={over.point('Chest', small ? [-0.066, 0.071, 0.131] : [-0.082, 0.02, 0.129])}
          rotation={small ? [-0.62, -0.06, 0] : [-0.02, -0.22, 0]}
        >
          <mesh geometry={SHARED_WORKER_GEOMETRY.chestRadio} material={materials.dark} />
        </BoneMount>
      )}

      {appearance.hasVest && !fittedVest && (
        <>
          <BoneMount
            bone={chest}
            name="worker-reflective-vest-chest"
            position={[0, 0.018, appearance.bodyType === 'feminine' ? 0.11 : 0.098]}
          >
            <WorkerAccessoryPair kind="vest-strips" material={materials.reflective} />
          </BoneMount>
          <BoneMount
            bone={hips}
            name="worker-reflective-vest-waist"
            position={[0, 0.146, appearance.bodyType === 'feminine' ? 0.1 : 0.106]}
          >
            <mesh
              geometry={UNIT_BOX}
              material={materials.reflective}
              scale={[appearance.bodyType === 'feminine' ? 0.152 : 0.148, 0.018, 0.008]}
            />
          </BoneMount>
        </>
      )}

      {/* A seated engineer wears the pouches at the waist, above the lap
          and clear of both push strokes. Roster mobility is fixed at mount. */}
      {appearance.hasToolBelt && (
        <BoneMount
          bone={hips}
          name="worker-tool-belt"
          detail={smallKit}
          {...over.belt(
            highBelt
              ? small
                ? [0, 0.247, 0.095]
                : [0, 0.239, 0.132]
              : small
                ? [0, 0.107, 0.094]
                : [0, 0.118, 0.119],
            highBelt
              ? small
                ? [0.69, 0.68, 1.155]
                : [0.73, 0.72, 1.2]
              : small
                ? [0.686, 0.84, 1.548]
                : [0.777, 0.91, 1.42]
          )}
        >
          <mesh
            name="worker-utility-belt"
            geometry={SHARED_WORKER_GEOMETRY.toolBelt}
            material={materials.belt}
          />
        </BoneMount>
      )}

      {lifeSize && (
        <BoneMount
          bone={model}
          name={`worker-tool-${appearance.tool}`}
          detail={smallKit}
          scale={[1 / appearance.bodyScale, 1 / appearance.heightScale, 1 / appearance.bodyScale]}
        >
          <group name="worker-held-tool" ref={toolRef} dispose={null}>
            <mesh
              geometry={toolBody(appearance.tool as CarriedTool)}
              material={enamel}
              castShadow
              receiveShadow
            />
            {appearance.tool === 'tablet' && (
              <mesh geometry={toolScreen()} material={TOOL_SCREEN} />
            )}
            {appearance.tool === 'clipboard' && appearance.workAction === 'stocktake' && (
              <mesh name="held-pen" geometry={toolPen()} material={enamel} visible={false} />
            )}
          </group>
        </BoneMount>
      )}
      {appearance.tool !== 'none' && !lifeSize && (
        <BoneMount
          bone={appearance.tool === 'bread-tray' || appearance.tool === 'trowel' ? model : wrist}
          name={`worker-tool-${appearance.tool}`}
          detail={
            appearance.tool === 'clipboard' || appearance.tool === 'tablet' ? smallKit : undefined
          }
          position={
            handheldMount?.position ??
            (appearance.tool === 'bread-tray' || appearance.tool === 'trowel'
              ? heldMountPosition(
                  appearance.tool === 'bread-tray' ? WORKER_TRAY_MOUNT : WORKER_TROWEL_MOUNT,
                  appearance
                )
              : [0, 0.035, 0.025])
          }
          rotation={
            handheldMount?.rotation ??
            (appearance.tool === 'trowel'
              ? [0, 0, 0]
              : appearance.tool === 'bread-tray'
                ? [0, 0, 0]
                : [0, Math.PI / 2, 0])
          }
          scale={
            handheldMount?.scale ??
            (appearance.tool === 'bread-tray' || appearance.tool === 'trowel'
              ? [1 / appearance.bodyScale, 1 / appearance.heightScale, 1 / appearance.bodyScale]
              : [0.88, 0.88, 0.88])
          }
        >
          <group name="worker-held-tool" ref={toolRef} dispose={null}>
            <ToolAccessory tool={appearance.tool} />
          </group>
        </BoneMount>
      )}
    </>
  );
};

/** One private garment, same bind frame and palette as the existing body.
 * Working if near cloth deforms and its colours survive the two-draw far body.
 */
export function createBakerApron(model: THREE.Object3D, bodyType?: WorkerBodyType) {
  let source: THREE.SkinnedMesh | undefined;
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!source && mesh.isSkinnedMesh && mesh.parent?.name === 'Worker_Body') source = mesh;
  });
  if (!source) return null;
  // ART C7: the first apron, slit up the middle, goes when C7 is on for good.
  const geometry =
    (artOn('C7') && bodyType && createOnePieceApron(source, bodyType)) ||
    createWorkerApronGeometry(source);
  if (!geometry) return null;
  const material = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'baker-linen-apron',
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      envMapIntensity: 0.8,
      side: (Array.isArray(source.material) ? source.material[0] : source.material).side,
    }),
    'fabric'
  );
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'baker-authored-apron';
  mesh.position.copy(source.position);
  mesh.quaternion.copy(source.quaternion);
  mesh.scale.copy(source.scale);
  mesh.bindMode = source.bindMode;
  mesh.bind(source.skeleton, source.bindMatrix);
  mesh.bindMatrixInverse.copy(source.bindMatrixInverse);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  source.parent?.add(mesh);
  return mesh;
}

/** The coat shares this person's existing bind frame, never the cached rig.
 * Working if one owned garment follows the original clips and joins the far LOD.
 */
export function createWorkerLabCoat(
  model: THREE.Object3D,
  wearer?: Pick<WorkerAppearance, 'bodyType' | 'coatColor' | 'coatCut'>
) {
  let source: THREE.SkinnedMesh | undefined;
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!source && mesh.isSkinnedMesh && mesh.parent?.name === 'Worker_Body') source = mesh;
  });
  if (!source) return null;
  // ART C8: the first coat, whose skirt was cut like shorts, goes when C8 is on for good.
  // ART C7: `createWarehouseCoat` goes when C7 is on for good.
  const geometry =
    (artOn('C7') &&
      artOn('C8') &&
      wearer &&
      createWholeCoat(source, wearer.bodyType, wearer.coatCut === 'jacket')) ||
    (artOn('C8') &&
      wearer &&
      createWarehouseCoat(source, wearer.bodyType, wearer.coatCut === 'jacket')) ||
    createWorkerLabCoatGeometry(source);
  if (!geometry) return null;
  const material = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'quality-ivory-lab-coat',
      color: endPeople('dark')
        ? wornCloth(wearer?.coatColor ?? '#eef0e7')
        : (wearer?.coatColor ?? '#eef0e7'),
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      envMapIntensity: 0.8,
      side: (Array.isArray(source.material) ? source.material[0] : source.material).side,
    }),
    'fabric',
    // ART endPeople: patches a hand wide, made for a shirt broken by a vest and straps, read
    // as fur on a plain coat. Twill is even. The old finish goes when endPeople is on for good.
    endPeople('coat') ? { macro: 0.05, meso: 0.07, reliefMetres: 0.0012, grime: 0.1 } : {}
  );
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'quality-authored-lab-coat';
  mesh.position.copy(source.position);
  mesh.quaternion.copy(source.quaternion);
  mesh.scale.copy(source.scale);
  mesh.bindMode = source.bindMode;
  mesh.bind(source.skeleton, source.bindMatrix);
  mesh.bindMatrixInverse.copy(source.bindMatrixInverse);
  mesh.castShadow = mesh.receiveShadow = true;
  source.parent?.add(mesh);
  return mesh;
}

export const WorkerModel: React.FC<WorkerModelProps> = ({
  appearance,
  motion,
  ridesShuttle = false,
  rain,
}) => {
  const canopy = useMemo(() => (rain ? makeCanopy(rain) : null), [rain]);
  useEffect(() => () => canopy?.geometry.dispose(), [canopy]);
  const modelPath =
    appearance.bodyType === 'feminine' ? WORKER_ASSET_PATHS.feminine : WORKER_ASSET_PATHS.masculine;
  // The normalized v0.40 worker bodies use KHR_draco_mesh_compression. Keep
  // the decoder explicit here so a cold load never depends on another model
  // having configured Drei's shared GLTFLoader first.
  const { scene, animations } = useDracoGLTF(modelPath);
  const actionsRef = useRef<Partial<Record<WorkerClipName, THREE.AnimationAction>>>({});
  const toolRef = useRef<THREE.Group>(null);
  const smallKit = useMemo(createAccessoryDetail, []);
  const faceRef = useRef<THREE.Group>(null);
  const pupilRef = useRef<THREE.InstancedMesh>(null);
  const keepsake = useRef<THREE.Mesh>(null);
  const passengerSide = motion.passenger?.side;
  const keepsakeAsset = useMemo(
    () => (passengerSide ? coachKeepsake(passengerSide > 0) : null),
    [passengerSide]
  );
  useEffect(() => () => keepsakeAsset?.geometry.dispose(), [keepsakeAsset]);
  const gesture = useMemo(createWorkerGesture, []);
  const sampledGesture = useMemo(createWorkerGesture, []);
  const gaze = useMemo(createWorkerGaze, []);
  const gestureTime = useRef(Number.isFinite(motion.phase) ? motion.phase : 0);
  const pendingDelta = useRef(0);
  const greetingElapsed = useRef(0);
  const pupilRadius = useRef(1);
  const recognition = useRef({ id: null as string | null, elapsed: 0, smile: 0 });
  const greetingYaw = useRef(0);
  const attentionYaw = useRef(0);
  // Break/idle clips are shared by duties and rest. A cosmetic duty blend must
  // have separate ownership, using admitted delta and the garden fade pattern.
  const dutyWeight = useRef(0);
  const lastPose = useRef<{
    clip?: WorkerClipName;
    cuePosed?: number;
    stride?: number;
    journey?: number;
    steering?: number;
    mirror?: number;
    canopy?: number;
    stairX?: number;
    stairFacing?: number;
    seated?: boolean;
    cycling?: boolean;
    greeting?: boolean;
    briefing?: boolean;
    greetingTargetId?: string | null;
    cyclePhase?: number;
    cartGrip?: 'push' | 'pull';
    seatFloorOffset?: number;
    bellReach?: number;
    lapel?: number;
    seatAmount?: number;
    seatSupport?: number;
    seatX?: number;
    seatZ?: number;
    seatYaw?: number;
    activity?: WorkerMotionState['activity'];
  }>({});
  const actionWeights = useRef<Record<WorkerClipName, number>>(
    Object.fromEntries(
      WORKER_CLIPS.map((clip) => [clip, clip === 'worker-idle' ? 1 : 0])
    ) as Record<WorkerClipName, number>
  );

  const bareCrown = useArtSwitch('A11') && isBareHeaded(appearance);
  const prepared = useMemo(() => {
    const model = cloneSkeleton(scene) as THREE.Group;
    const skeletons = shareWorkerSkin(model);
    model.updateMatrixWorld(true);
    const fittedVest =
      appearance.hasVest && !appearance.hasLabCoat ? fitVest(model, appearance.bodyType) : null;
    const materials: THREE.MeshStandardMaterial[] = [];
    const irisOffset = new THREE.Vector3();
    const skinned: THREE.Mesh[] = [];
    const gloveSources: THREE.SkinnedMesh[] = [];
    const footwearSources: { mesh: THREE.SkinnedMesh; kind: 'boot' | 'shoe' }[] = [];
    const clothSources: { mesh: THREE.SkinnedMesh; region: WorkerSurface }[] = [];
    const cuffSources: { mesh: THREE.SkinnedMesh; original: THREE.BufferGeometry }[] = [];
    const ankleSources: { mesh: THREE.SkinnedMesh; original: THREE.BufferGeometry }[] = [];
    const ownedGeometry: THREE.BufferGeometry[] = [];
    const headSkins: THREE.SkinnedMesh[] = [];
    const moustaches: THREE.SkinnedMesh[] = [];
    const helmets: { mesh: THREE.Mesh; near: THREE.BufferGeometry }[] = [];
    const scalpDonors: { mesh: THREE.SkinnedMesh; brows: THREE.BufferGeometry }[] = [];
    let civilianHairAllowed = true;
    let fringe: THREE.BufferGeometry | null = null;
    // C6: the exported head's meshes, but for the helmet, take one sculpted head instead.
    const sculpted = artOn('C6');
    const headParts: THREE.SkinnedMesh[] = [];

    _bindBox.makeEmpty();

    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Boots contribute nothing to a silhouette shadow at ~5 cm shadow-map
      // texel density; the contact patch under the worker replaces them.
      const isFeet = (mesh.parent?.name ?? '').includes('Worker_Feet');
      mesh.castShadow = !isFeet;
      mesh.receiveShadow = true;
      skinned.push(mesh);

      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) _bindBox.union(_box.copy(geometry.boundingBox));

      const sources = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // glTFLoader splits multi-material nodes into generated Cube* primitives,
      // so the authored node name is the only remaining region cue.
      const nodeName = mesh.parent?.name ?? mesh.name;
      const portrait =
        nodeName.includes('Worker_Head') &&
        sources.some(
          (s) =>
            s.name === 'Skin' ||
            s.name === 'Moustache' ||
            ((appearance.hasHardHat || sculpted) &&
              resolveSurface(appearance.bodyType, s.name, nodeName) === 'hair')
        )
          ? headFrame(mesh, model.getObjectByName('Head'))
          : null;
      const built = sources.map((sourceMaterial) => {
        const surface = resolveSurface(appearance.bodyType, sourceMaterial.name, nodeName);
        if (!surface) return sourceMaterial as THREE.MeshStandardMaterial;
        // The low shoe leaves a band of bare ankle on the second rig. Use
        // the dark trouser knit here, retaining the skin region for the
        // cuff fitting. The far body takes the same dye from this draw.
        const stocking =
          surface === 'skin' &&
          nodeName === 'Worker_Feet' &&
          appearance.bodyType === 'feminine' &&
          geometry.boundingBox &&
          geometry.boundingBox.min.y > 0 &&
          geometry.boundingBox.max.y < 0.21;
        const material = createSurfaceMaterial(
          sourceMaterial,
          stocking ? 'denimDark' : surface,
          appearance,
          irisOffset,
          portrait,
          !!fittedVest &&
            (fittedVest.vest === mesh ||
              fittedVest.strap === mesh ||
              (surface === 'shirt' && mesh.parent === fittedVest.vest.parent))
        );
        material.name = `${sourceMaterial.name}-${appearance.bodyType}`;
        materials.push(material);
        if (surface === 'hardHat' && !appearance.hasHardHat) material.visible = false;
        else if (surface === 'hardHat' && geometry.boundingBox)
          enamelHelmet(material, geometry.boundingBox, appearance.workAction === 'supervise');
        return material;
      });
      mesh.material = Array.isArray(mesh.material) ? built : built[0];
      if (
        sculpted &&
        nodeName.includes('Worker_Head') &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh &&
        sources.length === 1 &&
        resolveSurface(appearance.bodyType, sources[0].name, nodeName) !== 'hardHat'
      ) {
        headParts.push(mesh as THREE.SkinnedMesh);
        return;
      }
      if (
        nodeName.includes('Worker_Head') &&
        sources.length === 1 &&
        resolveSurface(appearance.bodyType, sources[0].name, nodeName) === 'eye' &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh
      ) {
        const eyes = fitEyes(mesh, model.getObjectByName('Head'), appearance.bodyType);
        if (eyes) {
          mesh.geometry = eyes;
          ownedGeometry.push(eyes);
        }
      }
      const region =
        sources.length === 1
          ? resolveSurface(appearance.bodyType, sources[0].name, nodeName)
          : null;
      if (
        isFeet &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh &&
        (region === 'bootUpper' || region === 'boot')
      )
        footwearSources.push({
          mesh: mesh as THREE.SkinnedMesh,
          kind: region === 'boot' ? 'shoe' : 'boot',
        });
      if (
        region === 'hair' &&
        nodeName.includes('Worker_Head') &&
        (sources[0].name === 'Eyebrows' || sources[0].name === 'DarkBrown')
      ) {
        const head = model.getObjectByName('Head');
        const brows = head ? retainWorkerBrows(mesh, head, appearance.hasHardHat) : null;
        if (brows) {
          if (!appearance.hasHardHat && (mesh as THREE.SkinnedMesh).isSkinnedMesh)
            scalpDonors.push({ mesh: mesh as THREE.SkinnedMesh, brows });
          else {
            mesh.geometry = brows;
            ownedGeometry.push(brows);
          }
        }
      }
      if (
        region === 'skin' &&
        nodeName.includes('Worker_Head') &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh
      )
        headSkins.push(mesh as THREE.SkinnedMesh);
      if (
        region === 'hair' &&
        sources[0].name === 'Moustache' &&
        nodeName === 'Worker_Head' &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh
      )
        moustaches.push(mesh as THREE.SkinnedMesh);
      if (
        region &&
        ['shirt', 'hiVis', 'hiVisStrap', 'denim', 'denimDark'].includes(region) &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh
      )
        clothSources.push({ mesh: mesh as THREE.SkinnedMesh, region });
      if (
        region &&
        ([
          'skin',
          'shirt',
          'hiVis',
          'hiVisStrap',
          'denim',
          'denimDark',
          'hardHat',
          'boot',
          'bootUpper',
        ].includes(region) ||
          (region === 'hair' && appearance.hasHardHat && sources[0].name !== 'Moustache'))
      ) {
        const tubeJoints: number[] = [];
        const isArmSkin =
          region === 'skin' &&
          nodeName === 'Worker_Body' &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isTrouserLeg =
          (region === 'denim' || region === 'denimDark') &&
          nodeName === 'Worker_Legs' &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isHardHatShell =
          region === 'hardHat' &&
          nodeName.includes('Worker_Head') &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isHelmetHair =
          region === 'hair' &&
          appearance.hasHardHat &&
          nodeName.includes('Worker_Head') &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isFootwear =
          (region === 'boot' || region === 'bootUpper') &&
          nodeName === 'Worker_Feet' &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isHeadSkin =
          region === 'skin' &&
          nodeName.includes('Worker_Head') &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isAnkleSkin =
          region === 'skin' &&
          nodeName === 'Worker_Feet' &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        const isTorsoCloth =
          (region === 'shirt' || region === 'hiVis' || region === 'hiVisStrap') &&
          nodeName === 'Worker_Body' &&
          (mesh as THREE.SkinnedMesh).isSkinnedMesh;
        if (isArmSkin)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (
              /^(Chest|Neck|(Shoulder|UpperArm|LowerArm|Wrist|Hand|Thumb|Index|Middle|Ring|Pinky)\d*[.]?[LR])$/.test(
                bone.name
              )
            )
              tubeJoints.push(index);
          });
        else if (isTrouserLeg)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (/^(Body|Hips|Abdomen|(UpperLeg|LowerLeg)[.]?[LR])$/.test(bone.name))
              tubeJoints.push(index);
          });
        else if (isHardHatShell || isHelmetHair)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (/^(Head|Neck)$/.test(bone.name)) tubeJoints.push(index);
          });
        else if (isHeadSkin)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (/^(Head|Neck|Chest)$/.test(bone.name)) tubeJoints.push(index);
          });
        else if (isAnkleSkin || isFootwear)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (/^(LowerLeg|Foot)[.]?[LR]$/.test(bone.name)) tubeJoints.push(index);
          });
        else if (isTorsoCloth)
          (mesh as THREE.SkinnedMesh).skeleton.bones.forEach((bone, index) => {
            if (
              /^(Body|Hips|Abdomen|Torso|Chest|Neck|(Shoulder|UpperArm)[.]?[LR])$/.test(bone.name)
            )
              tubeJoints.push(index);
          });
        const template = softenedTemplate(mesh.geometry, tubeJoints);
        const headBone =
          isHardHatShell && appearance.hasHardHat ? model.getObjectByName('Head') : null;
        const frame = headBone ? headFrame(mesh, headBone) : null;
        const helmet =
          frame && template && headBone
            ? createWorkerHelmet(
                template,
                frame,
                (mesh as THREE.SkinnedMesh).skeleton.bones.indexOf(headBone as THREE.Bone),
                appearance.hasHearingProtection
                  ? WORKER_HEARING_FIT[appearance.bodyType].centre[2]
                  : undefined
              )
            : null;
        if (helmet) {
          helmets.push({ mesh, near: helmet.near });
          ownedGeometry.push(helmet.near);
        }
        const softened = helmet?.far ?? template?.clone();
        if (softened) {
          mesh.geometry = softened;
          ownedGeometry.push(softened);
          if (isArmSkin && tubeJoints.length) {
            mesh.userData.workerSoftArms = true;
            if (motion.consoleSide || appearance.coachRole) {
              tailorHands(mesh as THREE.SkinnedMesh);
              (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
            }
          }
          if (isTrouserLeg && tubeJoints.length) mesh.userData.workerSoftLegs = true;
          if (nodeName.includes('Worker_Head') && region === 'skin') {
            mesh.userData.workerSoftFace = true;
            if (portrait && (mesh as THREE.SkinnedMesh).isSkinnedMesh) {
              shapeCheeks(softened, portrait);
              sculptWorkerProfile(softened, portrait, appearance.bodyType);
              shapeWorkerLikeness(softened, portrait, appearance);
              if (motion.consoleSide || appearance.coachRole)
                roundConsoleJaw(
                  softened,
                  portrait,
                  appearance.bodyType === 'feminine',
                  appearance.coachRole
                );
            }
            const head = model.getObjectByName('Head');
            const colours = head ? createWorkerFaceColours(mesh, head, appearance.bodyType) : null;
            if (colours) {
              softened.setAttribute('color', colours);
              (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
            }
          }
        }
      }
      if (appearance.bodyType === 'feminine' && (mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        if (region === 'denim' && nodeName === 'Worker_Legs')
          cuffSources.push({ mesh: mesh as THREE.SkinnedMesh, original: geometry });
        if (region === 'skin' && nodeName === 'Worker_Feet')
          ankleSources.push({ mesh: mesh as THREE.SkinnedMesh, original: geometry });
      }
      if (
        appearance.hasGloves &&
        (mesh as THREE.SkinnedMesh).isSkinnedMesh &&
        nodeName.includes('Worker_Body') &&
        sources.length === 1 &&
        sources[0].name === 'Skin'
      )
        gloveSources.push(mesh as THREE.SkinnedMesh);
    });

    // Recess the closed trouser undersides around the real ankles before the
    // distant body is copied. Feet, rig and authored outer cloth stay unchanged.
    if (cuffSources.length === 1 && ankleSources.length === 1) {
      const cuff = cuffSources[0],
        ankle = ankleSources[0];
      const geometry = createSharedWorkerCuffSockets(
        cuff.mesh,
        ankle.mesh,
        cuff.original,
        ankle.original
      );
      if (geometry) {
        cuff.mesh.geometry = geometry;
        ownedGeometry.push(geometry);
        if (geometry.boundingBox) _bindBox.union(geometry.boundingBox);
      }
    }

    // Finish the original face first, then append only its complementary scalp.
    // Working if the softened/coloured face prefix stays exact, and an unfamiliar
    // donor retains its original scalp rather than becoming an open head.
    if (scalpDonors.length) {
      const head = model.getObjectByName('Head');
      const closed =
        head && scalpDonors.length === 1 && headSkins.length === 1
          ? createWorkerHeadClosure(headSkins[0], scalpDonors[0].mesh, head, bareCrown)
          : null;
      civilianHairAllowed = !!closed;
      if (closed) {
        headSkins[0].geometry = closed;
        const crown = bareCrown && head ? roundBareCrown(headSkins[0], head) : null;
        if (crown) {
          headSkins[0].geometry = crown;
          ownedGeometry.push(crown);
          // Before the ears go on: it is fitted to the side of the skull itself.
          fringe = createBaldFringe(headSkins[0], head!, appearance.bodyType);
          if (fringe) ownedGeometry.push(fringe);
        }
        if (head && !appearance.hasHearingProtection)
          fitEars(headSkins[0], head, appearance.bodyType);
        ownedGeometry.push(closed);
        scalpDonors[0].mesh.geometry = scalpDonors[0].brows;
        ownedGeometry.push(scalpDonors[0].brows);
      } else scalpDonors.forEach(({ brows }) => brows.dispose());
    }
    const browMesh = skinned.find(
      (m): m is THREE.SkinnedMesh =>
        (m as THREE.SkinnedMesh).isSkinnedMesh &&
        m.geometry.userData.workerBrowIslands &&
        ownedGeometry.includes(m.geometry)
    );
    const portraitHead = model.getObjectByName('Head');
    if (headSkins.length === 1 && portraitHead && browMesh)
      taperBrows(browMesh, portraitHead, appearance.bodyType, headSkins[0]);
    if (
      appearance.bodyType === 'masculine' &&
      portraitHead &&
      headSkins.length === 1 &&
      moustaches.length === 1
    ) {
      const mesh = moustaches[0];
      const lip = fitMoustache(mesh, portraitHead, headSkins[0], appearance.moustache);
      const beard =
        appearance.beard && createWorkerBeard(headSkins[0], mesh, portraitHead, appearance.beard);
      const fit = beard ? joinWhiskers(lip === 'clean' ? null : lip, beard) : lip;
      if (fit === 'clean') (mesh.material as THREE.Material).visible = false;
      else if (fit) {
        mesh.geometry = fit;
        ownedGeometry.push(fit);
      }
    }

    // Colour the original skin rather than splitting triangles into jagged
    // material islands. This expresses the existing flag, with no extra draw,
    // separate skeleton, mesh, surface shader or safety-policy change.
    for (const source of gloveSources) {
      const material = source.material as THREE.MeshStandardMaterial;
      // ART C7: `dressWorkerHands` goes when C7 is on for good.
      const dressed = artOn('C7')
        ? gloveHands(
            source.geometry,
            source.skeleton,
            appearance.bodyType,
            material.color,
            new THREE.Color(gloveCloth(appearance)),
            new THREE.Color(GLOVE_BINDING),
            appearance.hasLabCoat
          )
        : dressWorkerHands(
            source.geometry,
            source.skeleton,
            material.color,
            new THREE.Color(appearance.hasLabCoat && !appearance.coatColor ? '#e6e8df' : '#435365'),
            appearance.hasLabCoat
          );
      if (!dressed) continue;
      source.geometry = dressed;
      source.userData.workerGloves = true;
      ownedGeometry.push(dressed);
      material.vertexColors = true;
      material.needsUpdate = true;
    }

    if (artOn('C7'))
      for (const mesh of skinned as THREE.SkinnedMesh[])
        if (mesh.userData.workerSoftArms && ownedGeometry.includes(mesh.geometry))
          easeElbows(mesh.geometry, mesh.skeleton);

    // Civilian tailoring is cut for uncovered shirts. Leave PPE alone even
    // on a hard-hatted role without a vest. The lab coat has its own fitting.
    // Build the complete fitting before assigning either private garment buffer.
    // Working if the original body buffers/skin and near/far draw counts survive.
    if (
      (!appearance.hasHardHat && !appearance.hatOff && !appearance.hasVest) ||
      appearance.hasLabCoat
    ) {
      const tailored = clothSources
        .filter(({ region }) => region === 'hiVis' || region === 'shirt')
        .map(({ mesh, region }) => ({
          mesh,
          geometry: createWorkerShirtTrim(mesh, region === 'hiVis' ? 'collar' : 'shirt'),
        }));
      const complete = tailored.length === 2 && tailored.every(({ geometry }) => geometry);
      for (const { mesh, geometry } of tailored) {
        if (!geometry) continue;
        if (!complete) {
          geometry.dispose();
          continue;
        }
        mesh.geometry = geometry;
        mesh.userData.workerTailoredCloth = geometry.userData.workerTailoring;
        ownedGeometry.push(geometry);
        const material = mesh.material as THREE.MeshStandardMaterial;
        material.vertexColors = true;
        material.needsUpdate = true;
        _bindBox.union(geometry.boundingBox!);
      }
    }

    const legs = artOn('C7') ? clothSources.find(({ region }) => region === 'denim') : undefined;
    legs?.mesh.geometry.computeBoundingBox();
    for (const { mesh, region } of clothSources) {
      if (!ownedGeometry.includes(mesh.geometry)) continue;
      shadeWorkerCloth(
        mesh.geometry,
        region === 'denim' || region === 'denimDark',
        region === 'denimDark' ? legs?.mesh.geometry.boundingBox : undefined
      );
      if (mesh.geometry.hasAttribute('color'))
        (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
    }

    // C7: a vest goes over a shirt with a collar and turned-up sleeves too.
    const plain = artOn('C7') ? shirtCut(appearance) : undefined;
    if ((plain || !appearance.hasVest) && !appearance.hasLabCoat) {
      const panels = clothSources.filter(
        ({ mesh, region }) =>
          ownedGeometry.includes(mesh.geometry) &&
          (region === 'shirt' || region === 'hiVis' || region === 'hiVisStrap')
      );
      const sleeve = panels.find(({ region }) => region === 'shirt')?.mesh;
      if (sleeve) {
        const cut = tailorWorkerShirt(
          sleeve,
          panels.map(({ mesh }) => mesh),
          appearance.bodyType,
          (appearance.hasHardHat || !!appearance.hatOff) && !appearance.hasVest,
          plain
        );
        if (cut) {
          ownedGeometry.push(cut);
          sleeve.geometry = cut;
          _bindBox.union(cut.boundingBox!);
        }
      }
    }

    const apron =
      appearance.workAction === 'bake' || appearance.apron
        ? createBakerApron(model, appearance.bodyType)
        : null;
    if (apron) {
      if (appearance.apron) apron.material.color.set(appearance.apron);
      ownedGeometry.push(apron.geometry);
      materials.push(apron.material);
      skinned.push(apron);
      if (apron.geometry.boundingBox) _bindBox.union(apron.geometry.boundingBox);
      if (apron.geometry.userData.onePiece)
        for (const { mesh, region } of clothSources)
          if (
            (region === 'denim' || region === 'denimDark') &&
            ownedGeometry.includes(mesh.geometry)
          )
            clearUnderApron(mesh.geometry, appearance.bodyType);
    }
    // B4: the packing crew's flour, before the far body takes a copy of their clothes.
    if (appearance.flour) {
      const { flour } = appearance;
      if (apron) flourClothes(apron, 'apron', flour);
      for (const { mesh, region } of clothSources)
        if (mesh.isSkinnedMesh && ownedGeometry.includes(mesh.geometry))
          flourClothes(
            mesh,
            region === 'denim' || region === 'denimDark' ? 'trousers' : 'sleeves',
            flour
          );
      for (const mesh of skinned as THREE.SkinnedMesh[])
        if (mesh.userData.workerSoftArms && !clothSources.some((cloth) => cloth.mesh === mesh))
          if (ownedGeometry.includes(mesh.geometry)) flourClothes(mesh, 'arms', flour);
    }

    // C8: the finished clothes and the skin take the wearer's figure together, last
    // of all, so every fitting above has met the two bodies it was made for.
    const { build, bodyType } = appearance;
    if (build)
      for (const mesh of skinned as THREE.SkinnedMesh[]) {
        const part = mesh.parent?.name ?? '';
        if (!mesh.isSkinnedMesh || !ownedGeometry.includes(mesh.geometry)) continue;
        if (part.includes('Worker_Feet') || (part.includes('Worker_Head') && mesh !== headSkins[0]))
          continue;
        applyWorkerBuild(mesh.geometry, mesh.bindMatrix, build, bodyType);
        if (mesh.geometry.boundingBox) _bindBox.union(mesh.geometry.boundingBox);
      }

    const coat = appearance.hasLabCoat ? createWorkerLabCoat(model, appearance) : null;
    if (coat) {
      ownedGeometry.push(coat.geometry);
      materials.push(coat.material);
      skinned.push(coat);
      if (coat.geometry.boundingBox) _bindBox.union(coat.geometry.boundingBox);
      if (coat.geometry.userData.wholeCoat) {
        const { hem } = coat.geometry.userData.labCoatFit;
        for (const mesh of skinned) {
          const part = mesh.parent?.name;
          if (mesh === coat || !ownedGeometry.includes(mesh.geometry)) continue;
          if (part === 'Worker_Body') clearUnderWholeCoat(mesh.geometry, 'body', hem, bodyType);
          if (part === 'Worker_Legs') clearUnderWholeCoat(mesh.geometry, 'legs', hem);
        }
      } else if (artOn('C8'))
        for (const mesh of skinned)
          if (
            mesh !== coat &&
            mesh.parent?.name === 'Worker_Body' &&
            ownedGeometry.includes(mesh.geometry)
          )
            tuckUnderCoat(mesh.geometry, bodyType);
    }

    const face = sculpted
      ? createWorkerFace(model, appearance, headParts, {
          cups: appearance.hasHearingProtection || !!motion.consoleSide,
          spectacles:
            appearance.hasHardHat || !civilianSpectacles(appearance)
              ? 'none'
              : appearance.workAction === 'stocktake' || appearance.bodyType === 'feminine'
                ? 'round'
                : 'square',
          hat:
            !!appearance.hat ||
            appearance.workAction === 'garden' ||
            appearance.coachRole === 'driver' ||
            appearance.coachRole === 'post' ||
            (!appearance.hasHardHat &&
              appearance.workAction === 'none' &&
              appearance.hairStyle === 'ponytail' &&
              bodyType === 'masculine'),
        })
      : null;

    // One conservative bind-pose volume shared by every primitive: all meshes
    // live in the same armature space, so a single character-sized sphere is
    // both correct and generous. Recompute-then-inflate (never scale in place)
    // so a remount cannot compound the margin.
    _bindBox.getCenter(_center);
    const radius = _bindBox.isEmpty() ? 1.6 : _center.distanceTo(_bindBox.max) + POSE_BOUNDS_MARGIN;
    for (const mesh of skinned) {
      // SkinnedMesh culling prefers `object.boundingSphere` and would otherwise
      // derive one from whatever pose happened to be current on first cull.
      (mesh as THREE.SkinnedMesh).boundingSphere = new THREE.Sphere(_center.clone(), radius);
      mesh.frustumCulled = true;
    }

    // Uniform armature scale. Stride length scales with it, so the clip's world
    // ground speed does too; reading it here keeps the constants valid if the
    // asset is ever re-exported at a different scale.
    const armatureScale = model.getObjectByName('CharacterArmature')?.scale.x ?? 1;
    const rigScale = Number.isFinite(armatureScale) && armatureScale > 0 ? armatureScale : 1;

    const eyeBlink = createWorkerEyeBlink(model, appearance.bodyType);
    // Same real clearances as the fitted black pupil, expressed in eye UVs.
    const surface = eyeBlink.surfaces[0];
    const irisTravel = surface
      ? new THREE.Vector2(
          Math.max(0, Math.min(0.004, surface.halfWidth - 0.0056)) / (2 * surface.halfWidth),
          Math.max(0, Math.min(0.0013, surface.halfHeight - 0.0086)) / (2 * surface.halfHeight)
        )
      : new THREE.Vector2();
    // C6: the lips and brows move with the skin they are part of, in `face`.
    const faceExpression: ReturnType<typeof createWorkerFaceExpression> = face
      ? { mouth: null, refreshAttachment() {}, apply() {}, dispose: face.dispose }
      : createWorkerFaceExpression(model, appearance.bodyType, appearance.skinTone);
    // ART A3: the plain lip paint goes when A3 is on for good. It took the hall's and
    // the control room's light, which skin does not, and stood out from the face.
    if (artOn('A3') && faceExpression.mouth)
      faceExpression.mouth.material = facePart(!!appearance.coachRole);
    // The ear cups and headband remain visible at distance. Copy the fitted
    // shell into the far body before giving its near draw the rolled lip.
    const bodyLod = createWorkerBodyLod(model);
    face?.showNear();
    for (const { mesh, near } of helmets) {
      mesh.geometry = near;
      (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
    }
    // Copy the original far skin first. Fitted near shoes stay in their existing
    // draw, preserving the exact distant geometry and contact-box inputs.
    for (const { mesh, kind } of footwearSources) {
      const geometry = createWorkerFootwear(mesh, kind);
      if (!geometry) continue;
      mesh.geometry = geometry;
      (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
      ownedGeometry.push(geometry);
      if (appearance.flour) flourClothes(mesh, 'boots', appearance.flour);
    }
    // Far copies keep the neutral fitted cloth. Only the existing private near
    // garments receive follow-through; no extra mesh, clock or palette upload.
    const garments = [apron, coat].flatMap((mesh) => {
      const garment = mesh && createWorkerGarmentMotion(mesh);
      return garment ? [garment] : [];
    });
    const style = face
      ? face.tail
      : !appearance.hasHardHat && civilianHairAllowed
        ? (WORKER_HAIR_GEOMETRIES[appearance.hairStyle] ?? fringe)
        : null;
    const hair = style
      ? {
          motion: createWorkerHairMotion(style),
          material: createWorkerHairMaterial(appearance.hairColor),
        }
      : null;
    if (hair) {
      materials.push(hair.material);
    }
    // Near portrait finishes belong to the wearer, never the shared asset
    // or the two-draw distant copy. A held frame can restore the exact dyes.
    const arms = skinned.find(
      (mesh): mesh is THREE.SkinnedMesh =>
        mesh.userData.workerSoftArms && ownedGeometry.includes(mesh.geometry)
    );
    const shirt =
      ridesShuttle || motion.consoleSide || appearance.workAction === 'stocktake'
        ? clothSources
            .filter(
              ({ region }) => region === 'shirt' || region === 'hiVis' || region === 'hiVisStrap'
            )
            .map(({ mesh }) => mesh)
        : undefined;
    const fitting =
      arms && civilianHairAllowed
        ? journeyFitting(arms, appearance, shirt, !!motion.consoleSide)
        : null;
    if (fitting) {
      if (build)
        applyWorkerBuild(
          fitting.geometry,
          fitting.bindMatrix,
          build,
          bodyType,
          fitting.geometry.userData.cutAsWorn
        );
      if (appearance.bag) fitting.geometry = withBag(fitting, skinned, appearance);
      ownedGeometry.push(fitting.geometry);
      materials.push(fitting.material);
    }
    const hands = arms && journeyHands(arms, appearance);
    const faceSkin = headSkins.length === 1 ? headSkins[0] : undefined;
    const frame = faceSkin && portraitHead && headFrame(faceSkin, portraitHead);
    const portrait =
      frame && faceSkin && ownedGeometry.includes(faceSkin.geometry)
        ? journeyFace(faceSkin.geometry, frame, appearance)
        : null;
    const lids =
      faceSkin && portraitHead
        ? portraitLids(
            faceSkin,
            portraitHead,
            eyeBlink.surfaces,
            appearance.skinTone,
            !!appearance.coachRole
          )
        : undefined;
    if (lids && portraitHead) {
      portraitHead.add(lids.mesh);
      ownedGeometry.push(lids.mesh.geometry);
      materials.push(lids.mesh.material);
    }
    const forelock =
      !face && (motion.consoleSide || appearance.coachRole) && hair && style && portraitHead
        ? consoleForelock(style, appearance, hair.material)
        : null;
    if (forelock && portraitHead) {
      portraitHead.add(forelock);
      ownedGeometry.push(forelock.geometry);
    }
    const splats =
      (motion.consoleSide || appearance.coachRole) && faceSkin && portraitHead && style
        ? consolePortrait(faceSkin, portraitHead, appearance, style)
        : null;
    if (splats && portraitHead) {
      portraitHead.add(splats);
      ownedGeometry.push(splats.geometry);
      materials.push(splats.material);
    }
    const eye = materials.find(
      (m) => m.name === (appearance.bodyType === 'feminine' ? 'Brown-feminine' : 'Eye-masculine')
    );
    const finish = (value: number) => {
      const on = value > 0;
      if (forelock) forelock.visible = on;
      if (splats) splats.material.visible = on;
      if (lids) lids.mesh.material.visible = on;
      hands?.(on);
      if (on && hands && arms && appearance.flour) flourClothes(arms, 'gloves', appearance.flour);
      portrait?.(on);
      if (fitting) fitting.material.visible = on;
      if (hair) {
        hair.material.color.set(appearance.hairColor);
        if (on) hair.material.color.multiplyScalar(1.24).addScalar(0.005);
      }
      if (eye) {
        eye.color.set(appearance.eyeColor);
        if (on) eye.color.multiplyScalar(1.48).add(new THREE.Color(0.021, 0.015, 0.006));
      }
    };
    if (ridesShuttle) {
      for (const material of materials) lightInCoach(material);
      if (faceExpression.mouth) lightInCoach(faceExpression.mouth.material);
    }
    return {
      model,
      materials,
      ownedGeometry,
      rigScale,
      skeletons,
      bodyLod,
      garments,
      eyeBlink,
      irisOffset,
      irisTravel,
      faceExpression,
      face,
      finish,
      splats,
      forelock,
      lids,
      fitting,
      fittedVest: !!fittedVest,
      over: createWorkerOver(skeletons[0], appearance),
      hair,
    };
  }, [appearance, scene, ridesShuttle, motion.consoleSide, bareCrown]);

  const accessoryMaterials = useMemo(() => createAccessoryMaterials(appearance), [appearance]);
  useLayoutEffect(() => onVisualTerm('journeyPortraits', prepared.finish), [prepared]);
  const mixer = useMemo(() => new THREE.AnimationMixer(prepared.model), [prepared.model]);
  const carriage = useMemo(
    () => (appearance.stoop ? createWorkerCarriage(prepared.model, appearance.stoop) : null),
    [prepared.model, appearance.stoop]
  );
  const carry = useMemo(() => {
    if (!carriesTool(appearance.tool)) return null;
    const { build, bodyType, bodyScale, heightScale } = appearance;
    const girth = build ? buildGirth(build, bodyType, 1.1) : undefined;
    const person = { bodyType, bodyScale, heightScale, ...girth };
    return createToolCarry(prepared.model, appearance.tool as CarriedTool, person);
  }, [prepared.model, appearance]);
  const carryNow = useRef<CarryNow>({ read: 0, aside: 0, lap: 0 });
  const fingers = useMemo(
    () => (motion.consoleSide ? consoleFingers(prepared.model, appearance.heightScale) : null),
    [prepared.model, motion.consoleSide, appearance.heightScale]
  );
  const handPose = useMemo(
    () => createWorkerHandPose(prepared.model, animations, ridesShuttle),
    [prepared.model, animations, ridesShuttle]
  );
  const seatedPose = useMemo(
    () =>
      createSeatedWorkerPose(
        prepared.model,
        appearance.heightScale,
        appearance.bodyScale,
        animations.find((clip) => clip.name === 'worker-break'),
        appearance.tool,
        ridesShuttle,
        (appearance.hasLabCoat && appearance.coatCut !== 'jacket') ||
          appearance.apron ||
          appearance.workAction === 'bake'
          ? SKIRT_OVER_LAP
          : 0
      ),
    [
      prepared.model,
      appearance.heightScale,
      appearance.bodyScale,
      appearance.tool,
      appearance.hasLabCoat,
      appearance.coatCut,
      appearance.apron,
      appearance.workAction,
      animations,
      ridesShuttle,
    ]
  );

  useEffect(() => {
    const actions: Partial<Record<WorkerClipName, THREE.AnimationAction>> = {};
    const speed = Number.isFinite(motion.groundSpeed) ? Math.max(0, motion.groundSpeed) : 0;
    const moving =
      (speed > 0.05 || motion.activity === 'walking') && !motion.seated && !motion.cycling;
    const initialScale = prepared.rigScale * appearance.bodyScale;
    const initialClip: WorkerClipName = moving
      ? workerGaitRates(
          speed,
          CLIP_GROUND_SPEED[appearance.bodyType].walk * initialScale,
          CLIP_GROUND_SPEED[appearance.bodyType].run * initialScale,
          motion.gaitScale
        ).clip
      : motion.seated ||
          motion.cycling ||
          motion.activity === 'break' ||
          standingBriefing(motion, moving)
        ? 'worker-break'
        : motion.activity === 'working'
          ? TASK_CLIPS[appearance.workAction]
          : 'worker-idle';
    dutyWeight.current =
      motion.activity === 'working' &&
      !moving &&
      !motion.seated &&
      !motion.cycling &&
      !motion.cartGrip
        ? 1
        : 0;
    for (const clipName of WORKER_CLIPS) {
      const clip = animations.find((candidate) => candidate.name === clipName);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      action.reset().setLoop(THREE.LoopRepeat, Number.POSITIVE_INFINITY).play();
      const phase = Number.isFinite(motion.phase) ? motion.phase : 0;
      const normalizedPhase = ((phase % (Math.PI * 2)) / (Math.PI * 2) + 1) % 1;
      action.time = clip.duration * normalizedPhase;
      action.setEffectiveWeight(clipName === initialClip ? 1 : 0);
      actions[clipName] = action;
      actionWeights.current[clipName] = clipName === initialClip ? 1 : 0;
    }
    actionsRef.current = actions;
    lastPose.current = {};
    mixer.update(0);
    if (!motion.seated && !motion.cycling) carriage?.apply();
    if (motion.cycling) {
      // A wheelchair user is a seated, wheeled, self-propelled rider too.
      if (motion.mobility === 'wheelchair')
        seatedPose.applyWheelchair(motion.cyclePhase ?? 0, motion.wheelReach ?? 0, gesture);
      else seatedPose.applyCycling(motion.cyclePhase ?? 0, motion.ride);
      if (motion.labTest) seatedPose.applyFlourTest(motion.labTest);
    } else if (
      validWorkerSeatCue(motion.seat) &&
      !motion.cartGrip &&
      (motion.seated || motion.activity === 'walking')
    )
      seatedPose.applySeat(motion.seat, motion.seatFloorOffset ?? 0, undefined, motion.drive);
    else if (motion.seated) {
      seatedPose.apply(
        motion.seatFloorOffset ?? 0,
        undefined,
        motion.passenger || (ridesShuttle && motion.drive) ? 0.06 : 0
      );
      if (motion.consoleSide)
        seatedPose.applyConsole(gestureTime.current, motion.consoleSide, gesture);
      else if (ridesShuttle && motion.drive) seatedPose.applyDrive(motion.drive);
    } else if (motion.cartGrip) seatedPose.applyTask(motion.cartGrip);
    else if (motion.activity === 'working' && !moving && appearance.workAction === 'garden')
      seatedPose.applyGarden(true, undefined, 0, true);
    else if (motion.activity === 'working' && !moving)
      seatedPose.applyDuty(appearance.workAction, gesture, 1);
    else if (moving) seatedPose.applyWalkingLook(gesture);
    else seatedPose.applyIdle(gesture);
    if (motion.mobility === 'long-cane' && !motion.seated && !motion.cycling)
      seatedPose.applyLongCane(motion.caneSweep ?? 0);
    if (
      !motion.seated &&
      !motion.cycling &&
      !motion.cartGrip &&
      !validWorkerSeatCue(motion.seat) &&
      (moving || (appearance.workAction !== 'garden' && appearance.workAction !== 'bake'))
    )
      seatedPose.applyGroundContact(motion.mobility ? undefined : seatedPose.stairPosition());
    handPose.apply(motion, appearance.tool, gesture);
    if (carry && toolRef.current) {
      const now = carryNow.current;
      now.read = now.aside = 0;
      now.lap = motion.seated ? 1 : 0;
      const held = carry.weigh(now);
      carry.solve(toolRef.current);
      const carried = !motion.cycling && !motion.cartGrip;
      if (carried) seatedPose.holdTool(held);
      toolRef.current.visible = carried;
    } else if (toolRef.current)
      toolRef.current.visible =
        !moving &&
        !motion.cartGrip &&
        !motion.seated &&
        !motion.cycling &&
        motion.activity === 'working' &&
        !motion.labTest?.bare;

    return () => {
      fingers?.restore();
      handPose.restore();
      seatedPose.restore();
      carriage?.restore();
      actionsRef.current = {};
      mixer.stopAllAction();
      mixer.uncacheRoot(prepared.model);
    };
  }, [
    animations,
    mixer,
    prepared.model,
    motion,
    seatedPose,
    handPose,
    fingers,
    carriage,
    carry,
    gesture,
    appearance.workAction,
    appearance.tool,
    appearance.bodyType,
    appearance.bodyScale,
    prepared.rigScale,
  ]);

  useEffect(
    () => () => {
      prepared.bodyLod?.dispose();
      prepared.eyeBlink.dispose();
      prepared.faceExpression.dispose();
      prepared.hair?.motion.dispose();
      prepared.ownedGeometry.forEach((geometry) => geometry.dispose());
      prepared.materials.forEach((material) => material.dispose());
      prepared.skeletons.forEach((skeleton) => skeleton.dispose());
      // Only the individual accent is owned here; fixed fittings are shared.
      accessoryMaterials.accent.dispose();
    },
    [accessoryMaterials, prepared]
  );

  // A commit can change transform props inside a held body, which a held matrix
  // would not show: release, and wait for a settled frame (poseHold.ts).
  useLayoutEffect(() => resumePose(motion));

  useFrame((state, delta) => {
    // This is the shared parent visibility, never a main-camera frustum
    // guess. Leave the pose clock held until the vehicle returns.
    if (motion.saloonHidden) {
      pendingDelta.current = 0;
      return;
    }
    // Camera changes must update the body draw LOD even while the simulation
    // is paused or a distant animation sample is being throttled.
    prepared.model.getWorldPosition(_center);
    if (state.camera) {
      smallKit.update(
        state.camera,
        _center,
        state.gl?.domElement?.height ?? 0,
        DISTANCE_LOD.enabled && kitDetail.value > 0
      );
      if (faceRef.current) {
        const eye = state.camera.parent
          ? state.camera.getWorldPosition(_cameraWorld)
          : state.camera.position;
        const distanceSq = eye.distanceToSquared(_center);
        prepared.bodyLod?.update(state.camera, distanceSq * (motion.farSooner ?? 1) ** 2);
        prepared.face?.detail(distanceSq, state.camera.projectionMatrix.elements[5]);
        if (keepsake.current)
          keepsake.current.visible = journeyMotion.value > 0 && distanceSq < 26 * 26;
        if (prepared.fitting) {
          // C9: a hat and a bag tell who is coming from the far side of the yard.
          const kit = appearance.hat || appearance.bag ? 30 : 0;
          const reach = kit + (prepared.fitting.visible ? 35 : 30);
          prepared.fitting.visible = distanceSq < reach * reach;
        }
        if (prepared.lids) {
          const mesh = prepared.lids.mesh;
          const reveal = distanceSq < (mesh.visible ? 36 : 25);
          if (reveal && !mesh.visible)
            prepared.lids.pose(prepared.irisOffset.z, gaze.vertical, gesture.greetingLift);
          mesh.visible = reveal;
        }
        if (prepared.forelock) {
          const reach = prepared.forelock.visible ? 13 : 11;
          prepared.forelock.visible =
            (prepared.splats?.material.visible ?? prepared.fitting?.material.visible) === true &&
            distanceSq < reach * reach;
        }
        if (prepared.splats) {
          const reach = prepared.splats.visible ? 6 : 5;
          prepared.splats.visible = distanceSq < reach * reach;
        }
        const wasVisible = faceRef.current.visible;
        // Out at 22 m, back inside 19 m: the face is ~9 px tall there on 1080
        // rows at fov 50, its eyes about a pixel, and a camera on the line
        // cannot blink it on and off (it was a bare 18 m test).
        const faceReach = wasVisible ? 22 : 19;
        faceRef.current.visible = distanceSq < faceReach * faceReach;
        // A paused hidden worker may have resolved a new semantic pose. Reveal
        // its real skin attachment without advancing any expression clock.
        if (!wasVisible && faceRef.current.visible) prepared.faceExpression.refreshAttachment();
      } else {
        prepared.bodyLod?.update(state.camera);
      }
    }
    let safeDelta =
      motion.enabled && Number.isFinite(delta) ? THREE.MathUtils.clamp(delta, 0, 0.075) : 0;
    const speed = Number.isFinite(motion.groundSpeed) ? Math.max(0, motion.groundSpeed) : 0;
    const clipSpeed = CLIP_GROUND_SPEED[appearance.bodyType];
    const scale = prepared.rigScale * appearance.bodyScale;
    const moving =
      (speed > 0.05 || motion.activity === 'walking') && !motion.seated && !motion.cycling;
    const previousLocomotion =
      lastPose.current.clip === 'worker-run' || lastPose.current.clip === 'worker-walk'
        ? lastPose.current.clip
        : undefined;
    const briefing = standingBriefing(motion, moving);
    const gait = workerGaitRates(
      speed,
      clipSpeed.walk * scale,
      clipSpeed.run * scale,
      motion.gaitScale,
      previousLocomotion,
      _gaitScratch
    );
    const activeClip: WorkerClipName = moving
      ? !motion.enabled && previousLocomotion
        ? previousLocomotion
        : gait.clip
      : motion.seated || motion.cycling || motion.activity === 'break' || briefing
        ? 'worker-break'
        : motion.activity === 'working'
          ? TASK_CLIPS[appearance.workAction]
          : 'worker-idle';

    const seat =
      validWorkerSeatCue(motion.seat) &&
      !motion.cycling &&
      !motion.cartGrip &&
      (motion.seated || motion.activity === 'walking')
        ? motion.seat
        : undefined;
    const seatChanged =
      lastPose.current.seatAmount !== seat?.amount ||
      lastPose.current.seatSupport !== seat?.support ||
      lastPose.current.seatX !== seat?.x ||
      lastPose.current.seatZ !== seat?.z ||
      lastPose.current.seatYaw !== seat?.yaw ||
      lastPose.current.bellReach !== seat?.bellReach ||
      lastPose.current.lapel !== seat?.lapel;
    const stairX =
      !seat &&
      !motion.seated &&
      !motion.cycling &&
      !motion.cartGrip &&
      !motion.mobility &&
      (motion.activity === 'walking' || motion.activity === 'idle')
        ? seatedPose.stairPosition()
        : undefined;
    const stairFacing = stairX === undefined ? undefined : prepared.model.matrixWorld.elements[8];
    const open = rain ? rain.open * showers.value : undefined;
    const semanticChanged =
      lastPose.current.canopy !== open ||
      (ridesShuttle &&
        (lastPose.current.journey !== journeyMotion.value ||
          lastPose.current.steering !== motion.drive?.rimTurn ||
          lastPose.current.mirror !== motion.drive?.lookYaw)) ||
      stairX !== lastPose.current.stairX ||
      stairFacing !== lastPose.current.stairFacing ||
      seatChanged ||
      lastPose.current.clip !== activeClip ||
      lastPose.current.seated !== motion.seated ||
      lastPose.current.cycling !== motion.cycling ||
      lastPose.current.greeting !== motion.greeting ||
      lastPose.current.briefing !== briefing ||
      lastPose.current.greetingTargetId !== motion.greetingTargetId ||
      lastPose.current.cartGrip !== motion.cartGrip ||
      lastPose.current.seatFloorOffset !== motion.seatFloorOffset ||
      lastPose.current.activity !== motion.activity;
    // C2: planned steps, for anybody whose own feet carry them.
    const steps = seat || motion.seated || motion.cycling ? undefined : motion.steps;
    const stride = steps && steps.stride + steps.grip * 1e4 + steps.carried * 1e6;
    const poseChanged =
      semanticChanged ||
      lastPose.current.stride !== stride ||
      lastPose.current.cuePosed !== motion.labTest?.posed ||
      (motion.cycling && lastPose.current.cyclePhase !== motion.cyclePhase);
    if (!motion.enabled && !poseChanged) {
      pendingDelta.current = 0;
      notePoseSettled(motion);
      return;
    }
    // About to write bones: no held matrix may be drawn with them (poseHold.ts).
    resumePose(motion);
    // Too far off for motion, people still walk: their steps keep the same interval.
    pendingDelta.current += motion.enabled
      ? safeDelta
      : Number.isFinite(delta)
        ? Math.max(0, delta)
        : 0;
    const interval = Number.isFinite(motion.animationInterval)
      ? THREE.MathUtils.clamp(motion.animationInterval ?? 0, 0, 1 / 15)
      : 0;
    // Pedals update every frame, so their rider must use the identical phase.
    if (!semanticChanged && !motion.cycling && pendingDelta.current + 1e-6 < interval) return;
    if (motion.enabled) safeDelta = pendingDelta.current;
    pendingDelta.current = 0;
    gestureTime.current += safeDelta;
    prepared.hair?.motion.apply(
      gestureTime.current,
      safeDelta,
      speed,
      motion.seated || motion.activity === 'break'
    );
    sampleWorkerGesture(
      motion.seated
        ? 'rest'
        : briefing
          ? 'briefing'
          : motion.activity === 'working'
            ? appearance.workAction === 'bake' && motion.workVariant === 'serve'
              ? 'serve'
              : appearance.workAction
            : 'idle',
      gestureTime.current,
      sampledGesture
    );
    if (motion.inspection)
      sampleInspectionGesture(sampledGesture, motion.inspection, gestureTime.current);
    if (ridesShuttle && motion.drive)
      sampleCoachDriverGesture(sampledGesture, motion.drive, gestureTime.current);
    if (motion.consoleSide)
      sampleConsoleGesture(
        gestureTime.current,
        motion.consoleSide,
        sampledGesture,
        motion.consoleWatch
      );
    const passengerSmile = motion.passenger
      ? passengerGesture(sampledGesture, motion.passenger, gestureTime.current)
      : 0;
    if (rain && canopy) {
      poseCanopy(canopy, rain, open ?? 0, gestureTime.current, appearance.heightScale);
      if (open) sampledGesture.lookPitch += 0.18 * open;
    }
    if (lastPose.current.greetingTargetId !== motion.greetingTargetId) greetingElapsed.current = 0;
    const greetingActive =
      !briefing && motion.greeting && motion.activity === 'idle' && !motion.seated;
    if (greetingActive) {
      greetingElapsed.current += safeDelta;
      sampleWorkerGreeting(greetingElapsed.current, sampledGesture);
    }
    greetingYaw.current = THREE.MathUtils.damp(
      greetingYaw.current,
      greetingActive ? (motion.greetingYaw ?? 0) : 0,
      7,
      safeDelta
    );
    if (motion.activity === 'idle' && !briefing)
      sampledGesture.lookYaw = greetingActive
        ? greetingYaw.current
        : sampledGesture.lookYaw + greetingYaw.current;
    attentionYaw.current = THREE.MathUtils.damp(
      attentionYaw.current,
      !motion.encounterId && Number.isFinite(motion.attentionYaw)
        ? THREE.MathUtils.clamp(
            motion.attentionYaw ?? 0,
            moving ? -0.6 : -0.26,
            moving ? 0.6 : 0.26
          )
        : 0,
      7,
      safeDelta
    );
    if (motion.activity === 'idle' && !motion.seated && !greetingActive && !briefing)
      sampledGesture.lookYaw += attentionYaw.current;
    // Walking uses the same admitted attention channel. Only the existing head
    // overlay consumes it; authored torso, limbs, cadence and foot contacts stay exact.
    // Working if people acknowledge their route turn without steering their gait.
    if ((moving || motion.mobility === 'wheelchair') && !motion.cartGrip && !seat)
      sampledGesture.lookYaw += attentionYaw.current;
    // Eyes meet first, a small dip answers the wave, then the chin settles.
    if (greetingActive)
      sampledGesture.lookPitch +=
        0.115 * Math.exp(-(((greetingElapsed.current - 0.48) / 0.18) ** 2));
    if (motion.mobility === 'wheelchair' && motion.activity === 'working')
      sampledGesture.lookPitch += 0.13 * (motion.wheelReach ?? 0);
    if (motion.labTest) lookAtFlourTest(sampledGesture, motion.labTest);
    // C3, B6: over the job, whoever came up, or what has stopped.
    const { bearing } = motion;
    if (bearing) lookByBearing(sampledGesture, bearing);
    // Let the eyes lead, the face answer, then release rather than stare.
    const encounter = recognition.current;
    const id = motion.encounterId ?? null;
    if (id !== encounter.id) {
      encounter.id = id;
      encounter.elapsed = 0;
    }
    // Give the operator's sideways acknowledgement a delayed cheek lift.
    // The stop/drill pose explicitly clears greetingLift.
    let answer = motion.consoleSide ? gesture.greetingLift * 0.86 : passengerSmile;
    // Acknowledge the other operator's report on the return nod. The
    // reporter stays intent; a safety hold clears either expression.
    const watch = motion.consoleWatch;
    if (
      motion.consoleSide &&
      watch?.state === 'ordinary' &&
      !watch.alarm &&
      watch.reporter &&
      watch.reporter !== motion.consoleSide
    ) {
      answer = Math.max(
        answer,
        0.43 *
          THREE.MathUtils.smoothstep(watch.age, 2.26, 2.59) *
          (1 - THREE.MathUtils.smoothstep(watch.age, 2.64, 3.2))
      );
    }
    if (id && !greetingActive && !briefing) {
      encounter.elapsed += safeDelta;
      answer =
        id === WALK_VISITOR
          ? visitorGreeting(encounter.elapsed, motion, !open, sampledGesture)
          : sampleRecognition(
              encounter.elapsed,
              motion.attentionYaw ?? 0,
              motion.encounterPitch ?? 0,
              sampledGesture
            );
    }
    if (bearing) answer = Math.max(answer, bearing.smile);
    encounter.smile = THREE.MathUtils.damp(encounter.smile, answer, 11, safeDelta);
    if (encounter.smile < 0.002) encounter.smile = 0;
    easeWorkerGesture(gesture, sampledGesture, safeDelta, !motion.enabled);
    // Facial detail is omitted at the existing near-face cutoff. Far body LOD
    // retains the open-eye bind shape; it never needs a third body draw.
    // The lids briefly narrow as the gaze jumps across the aisle
    // or the desk. Ease out with the actual turn, including on pause.
    const turnSquint =
      motion.enabled && (motion.passenger || motion.consoleSide)
        ? 0.34 *
          THREE.MathUtils.smoothstep(Math.abs(sampledGesture.lookYaw - gesture.lookYaw), 0.11, 0.47)
        : 0;
    const blink =
      faceRef.current?.visible === false
        ? 0
        : Math.max(sampleWorkerBlink(gestureTime.current), encounter.smile * 0.135, turnSquint);
    if (!prepared.face) prepared.eyeBlink.apply(blink);
    if (faceRef.current?.visible === false) gaze.horizontal = gaze.vertical = 0;
    else if (motion.enabled) {
      // Close work: brief fixations cross the page or instrument row. The
      // head keeps its own slower arc and the fingers keep their targets.
      const reading = motion.passenger
        ? passengerFocus(gesture) * (1 - motion.passenger.door)
        : motion.consoleSide && watch?.state === 'ordinary'
          ? watch.alarm
            ? 0.72 * (1 - gesture.articulation)
            : gesture.workStroke
          : 0;
      sampleWorkerGaze(sampledGesture, gesture, safeDelta, gaze, gestureTime.current, reading);
    }
    if (prepared.lids?.mesh.visible)
      prepared.lids.pose(blink, gaze.vertical, Math.max(gesture.greetingLift, encounter.smile));
    prepared.irisOffset.set(
      gaze.horizontal * prepared.irisTravel.x,
      gaze.vertical * prepared.irisTravel.y,
      blink
    );
    if (pupilRef.current?.isInstancedMesh) {
      // Near focus constricts the pupil more slowly than the eyes turn.
      const nearFocus = motion.consoleSide
        ? THREE.MathUtils.smoothstep(gesture.lookPitch, -0.12, 0.27)
        : motion.passenger
          ? passengerFocus(gesture)
          : 0;
      pupilRadius.current = THREE.MathUtils.damp(
        pupilRadius.current,
        0.86 - 0.17 * nearFocus,
        5,
        safeDelta
      );
      setWorkerPupilPose(
        pupilRef.current,
        blink,
        gaze.horizontal,
        gaze.vertical,
        Math.round(pupilRadius.current * 100) / 100
      );
    }
    lastPose.current = {
      clip: activeClip,
      stride,
      cuePosed: motion.labTest?.posed,
      journey: ridesShuttle ? journeyMotion.value : undefined,
      steering: motion.drive?.rimTurn,
      mirror: motion.drive?.lookYaw,
      canopy: open,
      stairX,
      stairFacing,
      seated: motion.seated,
      cycling: motion.cycling,
      greeting: motion.greeting,
      briefing,
      greetingTargetId: motion.greetingTargetId,
      cyclePhase: motion.cyclePhase,
      cartGrip: motion.cartGrip,
      seatFloorOffset: motion.seatFloorOffset,
      bellReach: seat?.bellReach,
      lapel: seat?.lapel,
      seatAmount: seat?.amount,
      seatSupport: seat?.support,
      seatX: seat?.x,
      seatZ: seat?.z,
      seatYaw: seat?.yaw,
      activity: motion.activity,
    };

    // Restore overlays before the mixer samples its authored joints.
    fingers?.restore();
    handPose.restore();
    seatedPose.restore();
    carriage?.restore();
    const ordinaryDuty =
      !motion.seated &&
      !motion.cycling &&
      !motion.cartGrip &&
      !seat &&
      appearance.workAction !== 'garden' &&
      appearance.workAction !== 'none';
    const dutyClip = TASK_CLIPS[appearance.workAction];
    const dutyHandover =
      ordinaryDuty &&
      appearance.workAction !== 'bake' &&
      (activeClip === dutyClip || actionWeights.current[dutyClip] > 0.00001);
    for (const clipName of WORKER_CLIPS) {
      if (steps) break; // `mixSteps`, below, weighs them.
      const action = actionsRef.current[clipName];
      if (!action) continue;
      const weight = motion.enabled
        ? THREE.MathUtils.damp(
            actionWeights.current[clipName],
            clipName === activeClip ? 1 : 0,
            // A short, softer handover gives the planted duty stance time to
            // meet the moving foot. Settled clips and stride cadence stay exact.
            dutyHandover ? 8 : 11,
            safeDelta
          )
        : clipName === activeClip
          ? 1
          : 0;
      actionWeights.current[clipName] = weight;
      action.setEffectiveWeight(weight);
    }
    const walk = actionsRef.current['worker-walk'];
    const run = actionsRef.current['worker-run'];
    if (walk) walk.timeScale = gait.walk;
    if (run) run.timeScale = gait.run;
    if (steps)
      mixSteps(
        actionsRef.current,
        actionWeights.current,
        steps,
        moving ? 'worker-idle' : activeClip,
        motion.enabled ? safeDelta : Infinity
      );
    mixer.update(safeDelta);
    // A seat takes the stoop away as it takes the body, and gives it back the same way.
    if (!motion.cycling && (seat || !motion.seated)) carriage?.apply(seat ? 1 - seat.amount : 1);
    const strideAction = actionsRef.current[steps && moving ? 'worker-walk' : activeClip];
    const stridePhase = strideAction
      ? (strideAction.time * Math.PI * 2) / Math.max(strideAction.getClip().duration, 0.001)
      : 0;
    for (const garment of prepared.garments)
      if (garment.mesh.visible)
        garment.apply(
          safeDelta,
          speed,
          stridePhase,
          !moving || motion.seated || motion.cycling || !!motion.cartGrip,
          seat ? seat.amount : motion.seated || motion.cycling ? 1 : 0
        );
    const dutyTarget = ordinaryDuty && motion.activity === 'working' && !moving ? 1 : 0;
    dutyWeight.current = !ordinaryDuty
      ? 0
      : motion.enabled
        ? THREE.MathUtils.damp(dutyWeight.current, dutyTarget, 4.5, safeDelta)
        : dutyTarget;
    const dutyAmount = THREE.MathUtils.smoothstep(dutyWeight.current, 0.002, 0.98);
    const stationaryGarden =
      appearance.workAction === 'garden' &&
      !moving &&
      !motion.seated &&
      !motion.cycling &&
      !motion.cartGrip &&
      (motion.activity === 'working' || motion.activity === 'idle');
    // The stock count lands the index pad on a row of the real clipboard.
    // Sample its finger curl before solving the arm and wrist.
    const carrier = canopy?.visible && rain && !rain.mounted ? rain.side : 0;
    const cue = motion.labTest;
    if (carry) {
      const now = carryNow.current;
      // A hand the job wants puts the tool down; a carrier is on the floor before the hand is there.
      const wanted = cue ? flourTestEase(cue) * (cue.left ?? 1) : 0;
      now.aside =
        appearance.tool === 'sample-kit' ? THREE.MathUtils.smoothstep(wanted, 0.45, 0.95) : wanted;
      now.read =
        appearance.workAction === 'stocktake'
          ? dutyAmount
          : cue && 'job' in cue
            ? wipesScreen(cue as PostCue)
            : 0;
      // A seat is eased already, and so is getting up from one.
      now.lap = seat ? THREE.MathUtils.clamp(seat.amount, 0, 1) : motion.seated ? 1 : 0;
    }
    const held = carry?.weigh(carryNow.current);
    const pen = held && appearance.workAction === 'stocktake' ? dutyAmount : 0;
    handPose.apply(motion, appearance.tool, gesture, safeDelta, carrier, held, pen);
    if (!stationaryGarden) seatedPose.releaseGarden();
    if (motion.cycling) {
      // A wheelchair user is a seated, wheeled, self-propelled rider too.
      if (motion.mobility === 'wheelchair')
        seatedPose.applyWheelchair(motion.cyclePhase ?? 0, motion.wheelReach ?? 0, gesture);
      else seatedPose.applyCycling(motion.cyclePhase ?? 0, motion.ride);
      if (bearing) seatedPose.applyBearing(bearing);
      if (motion.labTest) seatedPose.applyFlourTest(motion.labTest);
    } else if (seat) seatedPose.applySeat(seat, motion.seatFloorOffset ?? 0, gesture, motion.drive);
    else if (motion.seated) {
      seatedPose.apply(
        motion.seatFloorOffset ?? 0,
        gesture,
        motion.passenger || (ridesShuttle && motion.drive) ? 0.06 : 0,
        passengerSide
      );
      if (motion.consoleSide)
        seatedPose.applyConsole(gestureTime.current, motion.consoleSide, gesture);
      else if (ridesShuttle && motion.drive)
        seatedPose.applyDrive(motion.drive, journeyMotion.value > 0);
    } else if (
      stationaryGarden &&
      seatedPose.applyGarden(motion.activity === 'working', gesture, safeDelta, !motion.enabled)
    ) {
      // Contact-aware garden overlay already applied.
    } else if (ordinaryDuty && (motion.activity === 'working' || dutyAmount > 0))
      seatedPose.applyDuty(appearance.workAction, gesture, dutyAmount, moving);
    else if (motion.activity === 'walking' && !motion.cartGrip) {
      seatedPose.applyWalkingLook(
        gesture,
        motion.enabled ? stridePhase : undefined,
        encounter.smile
      );
      if (
        motion.walkingAside &&
        id &&
        activeClip === 'worker-walk' &&
        stairX === undefined &&
        !motion.mobility &&
        !motion.passenger &&
        !motion.drive &&
        !ridesShuttle &&
        !briefing
      )
        seatedPose.applyWalkingAside(motion.walkingAside, encounter.elapsed);
    } else if (!motion.cartGrip && (motion.activity === 'idle' || motion.activity === 'break'))
      seatedPose.applyIdle(gesture);
    // Neutral standing and the walk have independent Foot tracks too. Reuse
    // the existing anatomical closure for this handover, preserving both foot
    // targets and pure-clip endpoints. Seated/coupled and special bake/garden
    // poses keep their own contact solvers.
    const dutyMix = actionWeights.current[dutyClip];
    const neutralMix = actionWeights.current['worker-break'];
    const closureMix = dutyMix > 0.00001 && dutyMix < 0.99999 ? dutyMix : neutralMix;
    const onPrints =
      !!steps &&
      seatedPose.applyFootwork(
        steps,
        stairX,
        bearing,
        walkTransfer.value > 0 ? appearance.bodyType : undefined
      );
    if (
      !onPrints &&
      ordinaryDuty &&
      appearance.workAction !== 'bake' &&
      closureMix > 0.00001 &&
      closureMix < 0.99999
    )
      seatedPose.closeDutyTransition(closureMix);
    const walking = activeClip === 'worker-walk' && walkTransfer.value > 0;
    if (
      !onPrints &&
      !motion.seated &&
      !motion.cycling &&
      (!motion.cartGrip || walking) &&
      !seat &&
      !stationaryGarden &&
      (moving || appearance.workAction !== 'bake')
    ) {
      const running = activeClip === 'worker-run';
      const length =
        strideAction && moving && (walking || faceRef.current?.visible)
          ? strideAction.getClip().duration *
            prepared.rigScale *
            (running ? clipSpeed.run : clipSpeed.walk)
          : 0;
      seatedPose.applyGroundContact(
        stairX,
        stridePhase / (Math.PI * 2),
        length,
        running,
        length
          ? (motion.forwardTransfer ?? 0) *
              THREE.MathUtils.smoothstep(actionWeights.current[activeClip], 0.92, 0.998)
          : 0,
        walking ? appearance.bodyType : undefined
      );
    }
    if (bearing && !motion.cycling) seatedPose.applyBearing(bearing);
    // Solve external grips from the final shoulder positions after weight transfer.
    if (!motion.seated && !motion.cycling && !seat) {
      if (motion.cartGrip) seatedPose.applyTask(motion.cartGrip);
      else if (motion.mobility === 'long-cane') seatedPose.applyLongCane(motion.caneSweep ?? 0);
    }
    // Hands on something held or fixed, for a person who is not on the wheels (the engine's crew).
    // C1: `fromBody` hands also lie over somebody getting up from a chair.
    if (motion.labTest && !motion.cycling && (!seat || motion.labTest.fromBody))
      seatedPose.applyFlourTest(motion.labTest);
    if (carry && held && toolRef.current && !motion.cycling && !motion.cartGrip) {
      const tool = toolRef.current;
      carry.solve(tool);
      seatedPose.holdTool(held);
      const share = dutyAmount * (1 - (cue?.offPage ?? 0));
      const [board, nib] = tool.children as THREE.Mesh[];
      if (nib?.name === 'held-pen' && nib.visible !== share > 0.5) {
        // Out of the clip and into the hand, as the hand comes to the board.
        nib.visible = share > 0.5;
        board.geometry = nib.visible ? boardInUse() : toolBody('clipboard');
      }
      if (appearance.workAction === 'stocktake' && dutyAmount > 0) {
        const { bodyScale: wide, heightScale: tall } = appearance;
        PAGE.compose(tool.position, tool.quaternion, pageScale).premultiply(
          PAGE_FIT.makeScale(1 / wide, 1 / tall, 1 / wide)
        );
        // C14: a hand that has gone up from the page is not brought back to it.
        seatedPose.writeOnPage(PAGE, gesture, share, nib);
      }
    }
    if (keepsake.current && journeyMotion.value > 0) {
      keepsake.current.position.set(gesture.toolX, gesture.toolY, gesture.toolZ);
      keepsake.current.rotation.x = gesture.toolPitch;
      keepsakeAsset?.animate(gesture.holdY);
    }
    if (canopy && carrier) seatedPose.carryUmbrella(carrier, canopy.position);
    fingers?.apply(gestureTime.current, sampledGesture);
    // Mixed Head/Neck weights require the final admitted pose, even when the
    // expression envelope is unchanged. Never sample the previous mixer frame.
    prepared.faceExpression.apply(
      faceRef.current?.visible === false
        ? 0
        : Math.max(gesture.greetingLift, Math.round(encounter.smile * 18) / 18),
      faceRef.current?.visible !== false,
      motion.mouth ?? (motion.passenger || motion.consoleSide ? sampledGesture.articulation : 0),
      motion.passenger || motion.consoleSide
        ? gesture.lookYaw *
            (0.6 * gesture.articulation + 0.72 * gesture.greetingLift + 0.5 * gesture.point)
        : 0
    );
    prepared.face?.apply(
      // The upper lid follows a downward look a little way.
      Math.max(prepared.irisOffset.z, faceRef.current?.visible ? -0.22 * gaze.vertical : 0),
      faceRef.current?.visible === false ? 0 : Math.max(gesture.greetingLift, encounter.smile),
      motion.mouth ?? (motion.passenger || motion.consoleSide ? sampledGesture.articulation : 0)
    );
    if (toolRef.current && !carry) {
      const heldTask =
        motion.activity === 'working' &&
        (appearance.workAction === 'bake' || appearance.workAction === 'garden');
      // The same channels place both palms (workerHeldToolGrip), so the prop
      // follows the hands through every tilt and turn.
      toolRef.current.position.set(
        heldTask ? gesture.toolX : 0,
        heldTask ? gesture.toolY : 0,
        heldTask ? gesture.toolZ : 0
      );
      toolRef.current.rotation.set(
        heldTask ? gesture.toolPitch : 0,
        heldTask ? gesture.toolYaw : 0,
        heldTask ? gesture.toolRoll : 0,
        'YXZ'
      );
    }
    if (carry && toolRef.current) toolRef.current.visible = !motion.cycling && !motion.cartGrip;
    else if (toolRef.current)
      toolRef.current.visible =
        !motion.seated &&
        !motion.cycling &&
        motion.activity === 'working' &&
        !moving &&
        !motion.labTest?.bare &&
        (appearance.workAction === 'garden' ? seatedPose.gardenGripReady() : dutyAmount === 1);
  });

  return (
    <group
      name="authored-worker"
      dispose={null}
      scale={[appearance.bodyScale, appearance.heightScale, appearance.bodyScale]}
    >
      <primitive object={prepared.model} />
      {canopy && (
        <group
          scale={[1 / appearance.bodyScale, 1 / appearance.heightScale, 1 / appearance.bodyScale]}
        >
          <primitive object={canopy} />
        </group>
      )}
      {keepsakeAsset && (
        <group
          scale={[1 / appearance.bodyScale, 1 / appearance.heightScale, 1 / appearance.bodyScale]}
        >
          <mesh
            ref={keepsake}
            name={passengerSide === 1 ? 'postbag' : 'sketchbook'}
            geometry={keepsakeAsset.geometry}
            material={keepsakeAsset.material}
            receiveShadow
          />
        </group>
      )}
      {prepared.fitting && <primitive object={prepared.fitting} dispose={null} />}
      <WorkerAccessories
        atConsole={!!motion.consoleSide}
        hair={prepared.hair}
        fittedVest={prepared.fittedVest}
        over={prepared.over}
        highBelt={motion.mobility === 'wheelchair'}
        appearance={appearance}
        model={prepared.model}
        materials={accessoryMaterials}
        toolRef={toolRef}
        smallKit={smallKit.attach}
        faceRef={faceRef}
        pupilRef={pupilRef}
        eyeSurfaces={prepared.eyeBlink.surfaces}
        shield={prepared.face?.shield}
        mouth={prepared.faceExpression.mouth}
      />
    </group>
  );
};

export default WorkerModel;
