import * as THREE from 'three';
import { headFrame } from '../workerPortrait';
import { applyWorkerBuild } from '../workerBuild';
import type { WorkerAppearance } from '../workerTypes';
import { FACES, faceFor, MOODS, shapeOf } from './faceLooks';
import {
  brows,
  freckles,
  looseLocks,
  mergeHair,
  scalpHair,
  spectacles,
  tailHair,
  whiskers,
  workGlasses,
  type HairPart,
  type HeadRoom,
  type Merged,
} from './faceHair';
import { createHeadForm, EYE_LEAN, EYE_TURN, REST, type V3 } from './headForm';
import { createHeadSkin } from './headSkin';

/**
 * One person's own head (C6), fitted to the rig in place of the exported one: skin with
 * lids, lips and ears in one drawing; hair, brows, whiskers and the frame of any glasses
 * in a second. Both hold three runs of the same vertices, one for each distance.
 */
export interface WorkerFaceWants {
  /** Headset or ear defenders: no ears are drawn under the cups. */
  cups: boolean;
  /** Spectacles by the wearer's own rule (workerTailoring.ts). */
  spectacles: 'none' | 'round' | 'square';
  /** A cap, a straw hat or the coach's hat. */
  hat: boolean;
}

/** The near run is for conversation: this many metres at the game's own lens. */
const CLOSE = 3.9;
/** From here a face is a few pixels, and the whole head takes some seven hundred triangles. */
const YARD = 20;
const USUAL_LENS = 2.1445;

const linear = (hex: string): V3 => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

function geometryOf(m: Merged): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(m.colour, 3));
  g.setIndex(m.index);
  g.setDrawRange(0, m.near);
  return g;
}

/** Only the vertices of the smallest run, for the distant body to copy. */
function farCopy(g: THREE.BufferGeometry, start: number, count: number) {
  const map = new Map<number, number>(),
    order: number[] = [];
  const index: number[] = [];
  const source = g.index!.array;
  for (let i = start; i < start + count; i++) {
    let to = map.get(source[i]);
    if (to === undefined) {
      to = order.length;
      map.set(source[i], to);
      order.push(source[i]);
    }
    index.push(to);
  }
  const out = new THREE.BufferGeometry().setIndex(index);
  for (const [name, attribute] of Object.entries(g.attributes)) {
    const a = attribute as THREE.BufferAttribute;
    const Type = a.array.constructor as { new (n: number): THREE.TypedArray };
    const array = new Type(order.length * a.itemSize);
    order.forEach((from, k) => {
      for (let q = 0; q < a.itemSize; q++)
        array[k * a.itemSize + q] = a.array[from * a.itemSize + q];
    });
    out.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  return out;
}

export function createWorkerFace(
  model: THREE.Object3D,
  appearance: WorkerAppearance,
  parts: readonly THREE.SkinnedMesh[],
  wants: WorkerFaceWants
) {
  const head = model.getObjectByName('Head');
  const named = (names: readonly string[]) =>
    parts.find((m) =>
      names.includes((m.material as THREE.Material).name.replace(/-(masculine|feminine)$/, ''))
    );
  const skinMesh = named(['Skin']),
    hairMesh = named(['Eyebrows', 'DarkBrown']),
    lipMesh = named(['Moustache']),
    eyeMesh = named(['Eye', 'Brown']);
  if (!head || !skinMesh?.isSkinnedMesh || !hairMesh?.isSkinnedMesh || !eyeMesh?.isSkinnedMesh)
    return null;
  const frames = [skinMesh, hairMesh, eyeMesh].map((m) => headFrame(m, head));
  if (frames.some((f) => !f || Math.abs(f.determinant()) < 1e-10)) return null;
  const [skinFrame, hairFrame, eyeFrame] = frames as THREE.Matrix4[];
  const joint = (name: string) => skinMesh.skeleton.bones.findIndex((b) => b.name === name);
  const bones = { head: joint('Head'), neck: joint('Neck'), chest: joint('Chest') };
  if (Object.values(bones).some((b) => b < 0)) return null;

  const { bodyType } = appearance;
  const look = appearance.face ?? faceFor(appearance);
  const mood = MOODS[look.mood];
  const mouth = { ...REST, ...mood.mouth };
  const form = createHeadForm(bodyType, shapeOf(look), mouth);
  const helmet = !!appearance.hasHardHat;
  // Cuts that cover the ears.
  const long = look.cut === 'bob' || look.cut === 'waves' || look.cut === 'pixie';
  const skin = createHeadSkin(form, {
    lids: mood,
    mouth,
    ears: !wants.cups && !long,
    ruddy: look.ruddy,
    stubble: look.stubble,
    bones,
  });

  const man = bodyType === 'masculine';
  const room: HeadRoom | undefined = helmet
    ? { top: man ? 152 : 150, side: wants.cups ? (man ? 95 : 88) : 95, back: man ? 113 : 108 }
    : wants.hat
      ? { top: 400, side: 113, back: 116 }
      : wants.cups
        ? { top: 400, side: man ? 106 : 104, back: 400 }
        : undefined;
  // The blackest hair still shows its locks.
  const hairTone = new THREE.Color(appearance.hairColor).multiplyScalar(1.24).addScalar(0.014);
  // The frame shares the hair's drawing: its colour is what the hair's dye leaves of it.
  const ink = (hex: string): V3 => {
    const c = linear(hex);
    return [c[0] / hairTone.r, c[1] / hairTone.g, c[2] / hairTone.b];
  };
  const bare = linear(appearance.skinTone);
  const pieces: HairPart[] = [
    scalpHair(form, look.cut, room, !!appearance.beard, [
      bare[0] / hairTone.r,
      bare[1] / hairTone.g,
      bare[2] / hairTone.b,
    ]),
    brows(form, mood, look.brows),
    whiskers(form, skin, skin.grid, appearance.moustache, appearance.beard, [
      hairTone.r / bare[0],
      hairTone.g / bare[1],
      hairTone.b / bare[2],
    ]),
  ];
  const tied = look.cut === 'bun' || look.cut === 'ponytail';
  if (!man && tied) pieces.push(looseLocks(form));
  if (look.freckles)
    pieces.push(
      freckles(form, [
        (0.6 * bare[0]) / hairTone.r,
        (0.46 * bare[1]) / hairTone.g,
        (0.4 * bare[2]) / hairTone.b,
      ])
    );
  let shield: THREE.BufferGeometry | null = null;
  if (appearance.hasSafetyGlasses) {
    const glasses = workGlasses(form, ink('#2a3138'));
    pieces.push(glasses.frame);
    shield = geometryOf(mergeHair([glasses.shield]));
  } else if (wants.spectacles !== 'none')
    pieces.push(
      spectacles(
        form,
        ink(wants.spectacles === 'round' ? '#7a5130' : '#2b2a30'),
        wants.spectacles === 'round'
      )
    );
  const merged = mergeHair(pieces);
  const hair = geometryOf(merged);
  const count = hair.getAttribute('position').count;
  const joints = new Uint8Array(count * 4),
    weights = new Float32Array(count * 4);
  const skinJoints = skin.geometry.getAttribute('skinIndex').array,
    skinWeights = skin.geometry.getAttribute('skinWeight').array;
  for (let i = 0; i < count; i++) {
    const from = merged.skin[i];
    if (from < 0) {
      joints[i * 4] = bones.head;
      weights[i * 4] = 1;
    } else
      // Every skin vertex names the same bones in the same order, so shares can be summed.
      for (let q = 0; q < 4; q++) {
        joints[i * 4 + q] = skinJoints[from * 4 + q];
        for (let c = 0; c < 3; c++)
          weights[i * 4 + q] +=
            merged.share[i * 3 + c] * skinWeights[merged.from[i * 3 + c] * 4 + q];
      }
  }
  hair.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  hair.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));

  let tail: THREE.BufferGeometry | null = null;
  if (look.cut === 'ponytail') {
    const part = tailHair(helmet || wants.hat);
    tail = geometryOf(mergeHair([part]));
    tail.setAttribute('hairFlex', new THREE.Float32BufferAttribute(part.flex, 1));
    tail.computeBoundingBox();
    tail.computeBoundingSphere();
  }

  // Two flat fronts that lean with the face, behind the lids' openings.
  const eyes = new THREE.BufferGeometry();
  {
    const { eye, eyeX, eyeZ } = form.marks;
    const at: number[] = [],
      facing: number[] = [],
      index: number[] = [];
    const n = new THREE.Vector3();
    for (const [k, side] of [-1, 1].entries()) {
      // Square corners in the plane z = eyeZ - turn * out + lean * up.
      const right = new THREE.Vector3(1, 0, -EYE_TURN * side).normalize();
      n.set(EYE_TURN * side, -EYE_LEAN, 1).normalize();
      const up = n.clone().cross(right);
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        at.push(
          (side * eyeX + right.x * u * 14.4 + up.x * v * 10.9) * 0.001,
          (eye + right.y * u * 14.4 + up.y * v * 10.9) * 0.001,
          (eyeZ + right.z * u * 14.4 + up.z * v * 10.9) * 0.001
        );
        facing.push(n.x, n.y, n.z);
      }
      index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3);
    }
    eyes.setIndex(index);
    eyes.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    eyes.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
    eyes.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(16), 2));
    const j = new Uint8Array(32),
      w = new Float32Array(32);
    for (let i = 0; i < 8; i++) {
      j[i * 4] = bones.head;
      w[i * 4] = 1;
    }
    eyes.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4));
    eyes.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
  }

  // From the head's own space into each mesh's, with the wearer's figure (C8) at the neck.
  const place = (g: THREE.BufferGeometry, frame: THREE.Matrix4, mesh: THREE.SkinnedMesh) => {
    g.applyMatrix4(frame.clone().invert());
    if (appearance.build && g !== eyes)
      applyWorkerBuild(g, mesh.bindMatrix, appearance.build, bodyType);
    g.computeBoundingBox();
    g.computeBoundingSphere();
  };
  place(skin.geometry, skinFrame, skinMesh);
  place(hair, hairFrame, hairMesh);
  place(eyes, eyeFrame, eyeMesh);
  const runs = [skin, merged].map(({ near, far, tiny }) => [
    [0, near],
    [near, far],
    [near + far, tiny],
  ]);
  const far = [
    farCopy(skin.geometry, runs[0][2][0], skin.tiny),
    farCopy(hair, runs[1][2][0], merged.tiny),
  ];
  skinMesh.geometry = far[0];
  hairMesh.geometry = far[1];
  eyeMesh.geometry = eyes;
  if (lipMesh) lipMesh.visible = false;
  if (lipMesh) (lipMesh.material as THREE.Material).visible = false;
  const hairMaterial = hairMesh.material as THREE.MeshStandardMaterial;
  hairMaterial.vertexColors = true;
  hairMaterial.color.copy(hairTone);
  (skinMesh.material as THREE.MeshStandardMaterial).vertexColors = true;

  // What moves, turned into the meshes' own axes once.
  const turnInto = (list: Float32Array, frame: THREE.Matrix4) => {
    const m = new THREE.Matrix3().setFromMatrix4(frame.clone().invert());
    const v = new THREE.Vector3();
    for (let i = 0; i < list.length; i += 3) v.fromArray(list, i).applyMatrix3(m).toArray(list, i);
    return list;
  };
  const { moving } = skin;
  for (const list of [
    moving.smile,
    moving.open,
    moving.smileNormal,
    moving.openNormal,
    moving.blink,
  ])
    turnInto(list, skinFrame);
  const lift = turnInto(new Float32Array([0, 0.0024, 0.0003]), hairFrame);
  const skinAt = skin.geometry.getAttribute('position') as THREE.BufferAttribute,
    skinTurn = skin.geometry.getAttribute('normal') as THREE.BufferAttribute,
    hairAt = hair.getAttribute('position') as THREE.BufferAttribute;
  hairAt.setUsage(THREE.DynamicDrawUsage);
  const rest = skinAt.array.slice(),
    restTurn = skinTurn.array.slice(),
    restHair = hairAt.array.slice();
  // Whisker vertices that ride on a moving part of the lip or cheek.
  const order = new Map<number, number>();
  moving.ids.forEach((id, k) => order.set(id, k));
  const riders: number[] = [];
  merged.skin.forEach((from, i) => {
    if (from < 0) return;
    const on = [0, 1, 2].map((c) => [
      order.get(merged.from[i * 3 + c]) ?? 0,
      order.has(merged.from[i * 3 + c]) ? merged.share[i * 3 + c] : 0,
    ]);
    if (on.some(([, much]) => much > 0)) riders.push(i, ...on.flat());
  });
  const raised: number[] = [];
  merged.raise.forEach((r, i) => r > 0 && raised.push(i));

  let last = 0,
    level = 0;
  const apply = (blink: number, smile: number, open: number) => {
    // Quantised, so a held or finished gesture uploads nothing.
    const b = Math.round(THREE.MathUtils.clamp(blink, 0, 1) * 48),
      s = Math.round(THREE.MathUtils.clamp(smile, 0, 1) * 24),
      o = Math.round(THREE.MathUtils.clamp(open, 0, 1) * 24);
    const key = (b * 25 + s) * 25 + o;
    if (key === last || !Number.isFinite(key)) return;
    const lids = Math.floor(key / 625) !== Math.floor(last / 625),
      mouthMoves = key % 625 !== last % 625;
    last = key;
    const at = skinAt.array,
      turn = skinTurn.array;
    if (lids) {
      const { lidIds, blink: down } = moving;
      for (let k = 0; k < lidIds.length; k++)
        for (let q = 0; q < 3; q++)
          at[lidIds[k] * 3 + q] = rest[lidIds[k] * 3 + q] + (down[k * 3 + q] * b) / 48;
    }
    if (mouthMoves) {
      const { ids, smile: up, open: drop, smileNormal, openNormal } = moving;
      const sm = s / 24,
        op = o / 24;
      for (let k = 0; k < ids.length; k++)
        for (let q = 0; q < 3; q++) {
          const i = ids[k] * 3 + q,
            j = k * 3 + q;
          at[i] = rest[i] + up[j] * sm + drop[j] * op;
          turn[i] = restTurn[i] + smileNormal[j] * sm + openNormal[j] * op;
        }
      skinTurn.needsUpdate = true;
      const hairs = hairAt.array;
      for (let k = 0; k < riders.length; k += 7)
        for (let q = 0; q < 3; q++) {
          const i = riders[k] * 3 + q;
          let by = 0;
          for (let c = 1; c < 7; c += 2) {
            const j = riders[k + c] * 3 + q;
            by += riders[k + c + 1] * (up[j] * sm + drop[j] * op);
          }
          hairs[i] = restHair[i] + by;
        }
      for (const i of raised)
        for (let q = 0; q < 3; q++)
          hairs[i * 3 + q] =
            restHair[i * 3 + q] + lift[q] * merged.raise[i] * Math.max(sm, op * 0.4);
      hairAt.needsUpdate = true;
    }
    skinAt.needsUpdate = true;
  };

  return {
    tail,
    shield,
    /** The distant body has copied the light geometry; these two are drawn from now on. */
    showNear() {
      skinMesh.geometry = skin.geometry;
      hairMesh.geometry = hair;
    },
    /** Pick the run for this distance (squared metres) and lens (projection's own number). */
    detail(distanceSq: number, lens: number) {
      const scale = lens > 0 ? lens / USUAL_LENS : 1;
      const near = (CLOSE + (level === 0 ? 0.5 : 0)) * scale,
        yard = (YARD + (level < 2 ? 2 : 0)) * scale;
      const next = distanceSq < near * near ? 0 : distanceSq < yard * yard ? 1 : 2;
      if (next === level) return;
      level = next;
      skin.geometry.setDrawRange(runs[0][level][0], runs[0][level][1]);
      hair.setDrawRange(runs[1][level][0], runs[1][level][1]);
    },
    apply,
    dispose() {
      for (const g of [skin.geometry, hair, eyes, tail, shield, ...far]) g?.dispose();
    },
  };
}

export type WorkerFace = NonNullable<ReturnType<typeof createWorkerFace>>;
/** The look written for an id, if there is one. */
export const faceOf = (id: string) => (Object.hasOwn(FACES, id) ? FACES[id] : undefined);
