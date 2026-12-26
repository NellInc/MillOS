import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import {
  CANAL_FOOTBRIDGE_ACCESS as bridge,
  CANAL_BRIDGE_STEPS,
  MILL_GATE_SOLIDS,
} from '../../constants/publicRealmLayout';
import { SHELTER_STEP, shelterStepMetres } from '../../constants/stepFreePaths';
import { SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import type {
  WorkerBodyType,
  WorkerWorkAction,
  WorkerWorkVariant,
  WorkerMotionState,
  WorkerSeatCue,
  WorkerDriveCue,
  ToolType,
} from './workerTypes';
import {
  LONG_CANE_GRIP_CLOSE,
  WHEELCHAIR,
  WHEELCHAIR_PUSH,
  longCanePoints,
  wheelchairHandPoint,
} from '../../constants/accessibilityLayout';

const endPost = MILL_GATE_SOLIDS.find((s) => s.id === 'bus-shelter-post--1-1')!;

export function validWorkerSeatCue(cue: WorkerSeatCue | undefined): cue is WorkerSeatCue {
  return (
    !!cue &&
    Number.isFinite(cue.amount) &&
    Number.isFinite(cue.support) &&
    Number.isFinite(cue.x) &&
    Number.isFinite(cue.z) &&
    Number.isFinite(cue.yaw)
  );
}
import { flourTestEase, type FlourTestCue } from './flourTest';
import { clipPhase, createFootwork, walkShare, type WorkerSteps } from './workerFootwork';
import type { WorkerBearing } from './bearing';
import { WORKER_EYE_CENTRES } from './SharedWorkerGeometries';
import type { HeldGrip } from './workerCarry';
import { ROUNDS_ON } from '../../simulation/villageRounds';
import { ROUND_GRIPS } from '../village/rounds/roundsGrips';
import { createWorkerHandheldMount, isWorkerHandheldTool, workerPalmInWrist } from './WorkerTools';

/** Seat top and pelvis joint are different anchors: the fleshy underside is 9 cm below the joint. */
export const journeyMotion = visualTerm('journeyMotion');
const stridePlant = visualTerm('journeyStance');

// Art direction for the two authored rigs. Distances are model metres, angles
// are radians. Keep the stride clock and boot targets independent of styling.
const WALK_PROFILES = {
  masculine: {
    centre: 0.84,
    rise: 0.018,
    sway: 0.019,
    lead: 0.19,
    yaw: 0.053,
    roll: 0.028,
    shoulderTurn: 0.024,
  },
  feminine: {
    centre: 0.907,
    rise: 0.015,
    sway: 0.025,
    lead: 0.3,
    yaw: 0.079,
    roll: 0.049,
    shoulderTurn: 0.006,
  },
} satisfies Record<WorkerBodyType, Record<string, number>>;

/** A walking clip alone is no evidence of ground travel. Release the
 * contact smoothly through corners rather than sliding the boot laterally. */
export function forwardTransfer(dx: number, dz: number, yaw: number) {
  const length = Math.hypot(dx, dz);
  if (!(length > 0.00001)) return 0;
  const cosine = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / length;
  return THREE.MathUtils.smoothstep(cosine, 0.7, 0.98);
}
/** C5: how much further the pen goes on a full page than on the first, 10 cm wide one. */
const PAGE_REACH = 1.55;
export const WORKER_SEAT_HEIGHT = 0.46;
export const WORKER_SEAT_PELVIS_OFFSET = 0.09;
/** Tread top .0245 m plus the measured .022-.027 m ankle-to-sole depth. */
export const BICYCLE_FOOT_TARGET_CLEARANCE = 0.052;

const WORKER_BLINK_STARTS = [1.7, 6.4, 12.8, 13.13] as const;

/** Brief asymmetric closure, long open-eye dwells, and an occasional double blink.
 * Working if independently phased people close both real eye surfaces and pupils.
 */
export function sampleWorkerBlink(seconds: number): number {
  const t = Number.isFinite(seconds) ? ((seconds % 17.3) + 17.3) % 17.3 : 0;
  for (const start of WORKER_BLINK_STARTS) {
    const elapsed = t - start;
    if (elapsed >= 0 && elapsed < 0.18)
      return (
        THREE.MathUtils.smoothstep(elapsed, 0, 0.045) *
        (1 - THREE.MathUtils.smoothstep(elapsed, 0.07, 0.18))
      );
  }
  return 0;
}

export interface WorkerEyeSurface {
  centre: THREE.Vector3Tuple;
  right: THREE.Vector3Tuple;
  up: THREE.Vector3Tuple;
  normal: THREE.Vector3Tuple;
  halfWidth: number;
  halfHeight: number;
}

/** Measure the real front quad, in the same Head-rest frame as eye closure.
 * Working if fitted pupils follow the tilted inset instead of floating off it.
 */
function workerEyeSurface(points: THREE.Vector3[]): WorkerEyeSurface | null {
  if (points.length !== 4) return null;
  const centre = new THREE.Vector3();
  points.forEach((p) => centre.add(p));
  centre.multiplyScalar(0.25);
  const edges = points.slice(1).map((p) => p.clone().sub(points[0]));
  const right = edges.find((v) => Math.abs(v.x) > Math.abs(v.y) * 2)?.clone();
  const up = edges.find((v) => Math.abs(v.y) > Math.abs(v.x) * 2)?.clone();
  if (!right || !up) return null;
  if (right.x < 0) right.negate();
  if (up.y < 0) up.negate();
  const halfWidth = right.length() / 2,
    halfHeight = up.length() / 2;
  right.normalize();
  up.normalize();
  const normal = right.clone().cross(up).normalize();
  if (
    normal.z < 0.8 ||
    Math.abs(right.dot(up)) > 0.005 ||
    halfWidth < 0.009 ||
    halfWidth > 0.015 ||
    halfHeight < 0.009 ||
    halfHeight > 0.015
  )
    return null;
  // Exported quad corners carry up to tens of microns of skew, well inside
  // the pupil footprint's 0.6mm clearance. Retain that measured tiny shear.
  const difference = new THREE.Vector3();
  if (
    points.some((p) => {
      difference.copy(p).sub(centre);
      return (
        Math.abs(difference.dot(normal)) > 0.00005 ||
        Math.abs(Math.abs(difference.dot(right)) - halfWidth) > 0.00005 ||
        Math.abs(Math.abs(difference.dot(up)) - halfHeight) > 0.00005
      );
    })
  )
    return null;
  return {
    centre: centre.toArray(),
    right: right.toArray(),
    up: up.toArray(),
    normal: normal.toArray(),
    halfWidth,
    halfHeight,
  };
}

export const createWorkerGaze = () => ({ horizontal: 0, vertical: 0 });
/** Fast eyes lead the existing eased head cue, then share its quiet dwell.
 * No new clock/recipient: targets are the already resolved work/social gesture.
 * Working if eyes turn conjugately, settle, and admitted delta alone advances them.
 */
export function sampleWorkerGaze(
  target: WorkerGesture,
  head: WorkerGesture,
  delta: number,
  out: ReturnType<typeof createWorkerGaze>,
  seconds = 0,
  reading = 0
) {
  const yaw = Number.isFinite(target.lookYaw) ? target.lookYaw : 0;
  const pitch = Number.isFinite(target.lookPitch) ? target.lookPitch : 0;
  const headYaw = Number.isFinite(head.lookYaw) ? head.lookYaw : 0;
  const headPitch = Number.isFinite(head.lookPitch) ? head.lookPitch : 0;
  const amount = 1 - Math.exp(-28 * (Number.isFinite(delta) ? Math.max(0, delta) : 0));
  let scan = 0,
    line = 0;
  if (reading > 0 && Number.isFinite(seconds)) {
    const t = seconds % 2.86;
    const second = t >= 1.54;
    const beat = second ? t - 1.54 : t;
    scan = reading * (beat < 0.32 ? -0.24 : beat < 0.71 ? -0.09 : beat < 1.03 ? 0.08 : 0.21);
    line = reading * (second ? -0.08 : 0.08);
  }
  const horizontal = THREE.MathUtils.clamp((yaw - headYaw + yaw * 0.3) / 0.22 + scan, -1, 1);
  const vertical = THREE.MathUtils.clamp(-(pitch - headPitch + pitch * 0.65) / 0.16 + line, -1, 1);
  out.horizontal = THREE.MathUtils.lerp(
    Number.isFinite(out.horizontal) ? out.horizontal : 0,
    horizontal,
    amount
  );
  out.vertical = THREE.MathUtils.lerp(
    Number.isFinite(out.vertical) ? out.vertical : 0,
    vertical,
    amount
  );
  if (Math.abs(out.horizontal) < 1e-6) out.horizontal = 0;
  if (Math.abs(out.vertical) < 1e-6) out.vertical = 0;
  return out;
}

/** The authored eyes are dark inset surfaces, with no separate white sclera.
 * Close those vertices in Head rest space, together with the pupil fittings.
 * No morph shader or added draw: 48 private vertices update only while blinking.
 * Working if a blink narrows the entire eye and cached/other people's eyes stay intact.
 */
export function createWorkerEyeBlink(model: THREE.Object3D, bodyType: WorkerBodyType) {
  // This method refreshes SkinnedMesh.bindMatrixInverse; updateWorldMatrix
  // only refreshes transforms and can lift closing eyes 13 cm on a fresh clone.
  model.updateMatrixWorld(true);
  const head = model.getObjectByName('Head');
  const surfaces: WorkerEyeSurface[] = [];
  const entries: Array<{
    mesh: THREE.Mesh;
    source: THREE.BufferGeometry;
    geometry: THREE.BufferGeometry;
    open: Float32Array;
    closed: Float32Array;
  }> = [];
  if (head) {
    const intoHead = new THREE.Matrix4();
    const fromHead = new THREE.Matrix4();
    const point = new THREE.Vector3();
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (
        !mesh.isMesh ||
        !mesh.parent?.name.includes('Worker_Head') ||
        Array.isArray(mesh.material) ||
        ![
          bodyType === 'masculine' ? 'Eye' : 'Brown',
          `${bodyType === 'masculine' ? 'Eye' : 'Brown'}-${bodyType}`,
        ].includes(mesh.material.name)
      )
        return;
      const source = mesh.geometry;
      const geometry = source.clone();
      const position = geometry.getAttribute('position');
      const open = new Float32Array(position.count * 3);
      const closed = new Float32Array(position.count * 3);
      intoHead.copy(head.matrixWorld).invert().multiply(mesh.matrixWorld);
      const skin = mesh as THREE.SkinnedMesh;
      if (skin.isSkinnedMesh) {
        const joint = skin.skeleton.bones.indexOf(head as THREE.Bone);
        if (joint < 0) {
          geometry.dispose();
          return;
        }
        // Normalised exports retain nonidentity bind matrices. Include the
        // actual Head skin transform, not just the mesh's object transform.
        // Both authored eyes are entirely Head-weighted; unfamiliar weights
        // retain their open shape rather than guessing a deformation.
        const indices = source.getAttribute('skinIndex');
        const weights = source.getAttribute('skinWeight');
        for (let vertex = 0; vertex < position.count; vertex++) {
          for (let component = 0; component < 4; component++) {
            if (
              weights.getComponent(vertex, component) > 0.0001 &&
              indices.getComponent(vertex, component) !== joint
            ) {
              geometry.dispose();
              return;
            }
          }
        }
        intoHead
          .multiply(skin.bindMatrixInverse)
          .multiply(head.matrixWorld)
          .multiply(skin.skeleton.boneInverses[joint])
          .multiply(skin.bindMatrix);
      }
      fromHead.copy(intoHead).invert();
      const front = [new Map<string, THREE.Vector3>(), new Map<string, THREE.Vector3>()];
      const normal = new THREE.Vector3();
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(intoHead);
      const normals = source.getAttribute('normal');
      for (let index = 0; index < position.count; index++) {
        point.fromBufferAttribute(position, index).toArray(open, index * 3);
        point.applyMatrix4(intoHead);
        if (normals) {
          normal.fromBufferAttribute(normals, index).applyMatrix3(normalMatrix).normalize();
          if (normal.z > 0.8) {
            const key = `${point.x.toFixed(6)},${point.y.toFixed(6)},${point.z.toFixed(6)}`;
            front[point.x < 0 ? 0 : 1].set(key, point.clone());
          }
        }
        const centre = WORKER_EYE_CENTRES[bodyType][1];
        point.y = centre + (point.y - centre) * 0.08;
        point.applyMatrix4(fromHead).toArray(closed, index * 3);
      }
      for (const vertices of front) {
        const surface = workerEyeSurface([...vertices.values()]);
        if (surface) surfaces.push(surface);
      }
      // Project clean per-eye [0..1, 0..1] UVs onto a dedicated attribute on the
      // private cloned eye geometry so the eye shader can render sclera, radial
      // iris fibers, limbal ring, and corneal catchlight without touching `uv`.
      if (surfaces.length === 2) {
        const sorted = [...surfaces].sort((a, b) => a.centre[0] - b.centre[0]);
        const uvs = new Float32Array(position.count * 2);
        const rel = new THREE.Vector3();
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        const centreVec = new THREE.Vector3();
        for (let index = 0; index < position.count; index++) {
          point.fromArray(open, index * 3).applyMatrix4(intoHead);
          if (
            normals &&
            normal.fromBufferAttribute(normals, index).applyMatrix3(normalMatrix).normalize().z <=
              0.8
          ) {
            uvs[index * 2] = -1;
            continue;
          }
          const surface = point.x < 0 ? sorted[0] : sorted[1];
          centreVec.fromArray(surface.centre);
          right.fromArray(surface.right);
          up.fromArray(surface.up);
          rel.subVectors(point, centreVec);
          const u = 0.5 + rel.dot(right) / Math.max(2 * surface.halfWidth, 1e-4);
          const v = 0.5 + rel.dot(up) / Math.max(2 * surface.halfHeight, 1e-4);
          uvs[index * 2] = u;
          uvs[index * 2 + 1] = v;
        }
        geometry.setAttribute('aWorkerEyeUv', new THREE.BufferAttribute(uvs, 2));
      }
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(open.slice(), 3).setUsage(THREE.DynamicDrawUsage)
      );
      mesh.geometry = geometry;
      mesh.userData.workerBlink = true;
      entries.push({ mesh, source, geometry, open, closed });
    });
  }
  let previous = 0;
  return {
    surfaces: surfaces.length === 2 ? surfaces.sort((a, b) => a.centre[0] - b.centre[0]) : [],
    apply(amount: number) {
      const closure = Number.isFinite(amount) ? THREE.MathUtils.clamp(amount, 0, 1) : 0;
      if (closure === previous) return;
      previous = closure;
      for (const { geometry, open, closed } of entries) {
        const position = geometry.getAttribute('position') as THREE.BufferAttribute;
        const array = position.array;
        for (let index = 0; index < open.length; index++)
          array[index] =
            closure === 0 ? open[index] : open[index] + (closed[index] - open[index]) * closure;
        position.needsUpdate = true;
      }
    },
    dispose() {
      for (const { mesh, source, geometry } of entries) {
        if (mesh.geometry === geometry) mesh.geometry = source;
        geometry.dispose();
      }
    },
  };
}

/** A closed, skin-fitted crease and a restrained brow lift share the existing
 * greeting envelope. No speaking, new clock or body/eye deformation is implied.
 * Working if the actual facial surface supports every expression, scalp stays
 * exact, far LOD stays neutral and disposal touches only private resources.
 */
export function createWorkerFaceExpression(
  model: THREE.Object3D,
  bodyType: WorkerBodyType,
  skinTone: string
) {
  model.updateMatrixWorld(true);
  const head = model.getObjectByName('Head');
  type Vertex = {
    mesh: THREE.SkinnedMesh;
    index: number;
    rest: THREE.Vector3;
    posed: THREE.Vector3;
    stamp: number;
  };
  type Face = { triangle: THREE.Triangle; vertices: [Vertex, Vertex, Vertex] };
  const faces: Face[] = [],
    activeVertices: Vertex[] = [];
  const bindings: Array<{ face: Face; weights: THREE.Vector3 }> = [];
  const headInverse = new THREE.Matrix4();
  if (head) headInverse.copy(head.matrixWorld).invert();
  let epoch = 0;
  const brows: Array<{
    mesh: THREE.Mesh;
    source: THREE.BufferGeometry;
    geometry: THREE.BufferGeometry;
    base: Float32Array;
    intoLocal: THREE.Matrix3;
    islands: Array<{ indices: number[]; x: number; y: number; z: number }>;
  }> = [];
  const intoHead = (mesh: THREE.SkinnedMesh) => {
    const joint = mesh.skeleton.bones.indexOf(head as THREE.Bone);
    const matrix = new THREE.Matrix4()
      .copy(head!.matrixWorld)
      .invert()
      .multiply(mesh.matrixWorld)
      .multiply(mesh.bindMatrixInverse)
      .multiply(head!.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[joint])
      .multiply(mesh.bindMatrix);
    return { matrix, joint };
  };
  const headWeighted = (mesh: THREE.SkinnedMesh, vertex: number, joint: number) => {
    const weights = mesh.geometry.getAttribute('skinWeight');
    const indices = mesh.geometry.getAttribute('skinIndex');
    if (!weights || !indices || joint < 0) return false;
    let sum = 0;
    for (let component = 0; component < 4; component++) {
      const weight = weights.getComponent(vertex, component);
      if (
        !Number.isFinite(weight) ||
        weight < 0 ||
        (weight > 0.0001 && indices.getComponent(vertex, component) !== joint)
      )
        return false;
      sum += weight;
    }
    return Math.abs(sum - 1) < 0.0001;
  };
  if (head)
    model.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (
        !mesh.isSkinnedMesh ||
        !mesh.parent?.name.includes('Worker_Head') ||
        Array.isArray(mesh.material) ||
        !['Skin', `Skin-${bodyType}`].includes(mesh.material.name)
      )
        return;
      const geometry = mesh.geometry,
        position = geometry.getAttribute('position');
      const weights = geometry.getAttribute('skinWeight'),
        indices = geometry.getAttribute('skinIndex');
      if (!position || !weights || !indices) return;
      const compatible = (i: number) => {
        let sum = 0;
        for (let c = 0; c < 4; c++) {
          const w = weights.getComponent(i, c),
            joint = indices.getComponent(i, c);
          if (!Number.isFinite(w) || w < 0 || (w > 0 && !mesh.skeleton.bones[joint])) return false;
          sum += w;
        }
        return Math.abs(sum - 1) < 0.0001;
      };
      const cache = new Map<number, Vertex>();
      const vertex = (i: number) => {
        let value = cache.get(i);
        if (!value) {
          const rest = mesh
            .getVertexPosition(i, new THREE.Vector3())
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(headInverse);
          value = { mesh, index: i, rest, posed: new THREE.Vector3(), stamp: 0 };
          cache.set(i, value);
        }
        return value;
      };
      const at = (i: number) => geometry.index?.getX(i) ?? i;
      for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
        const ids = [at(i), at(i + 1), at(i + 2)];
        if (!ids.every(compatible)) continue;
        const points = ids.map(vertex) as [Vertex, Vertex, Vertex];
        const triangle = new THREE.Triangle(points[0].rest, points[1].rest, points[2].rest);
        if (triangle.getNormal(new THREE.Vector3()).z > 0.5)
          faces.push({ triangle, vertices: points });
      }
    });
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const hit = new THREE.Vector3(),
    selectedHit = new THREE.Vector3(),
    normal = new THREE.Vector3();
  let selectedFace: Face | undefined;
  const surface = (x: number, y: number) => {
    ray.origin.set(x, y, 0.4);
    let z = -Infinity;
    selectedFace = undefined;
    for (const face of faces)
      if (
        ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, hit) &&
        hit.z > z
      ) {
        z = hit.z;
        selectedFace = face;
        selectedHit.copy(hit);
        face.triangle.getNormal(normal);
      }
    return z;
  };
  let mouth: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null = null;
  const ivory = new THREE.Color('#f4dfbc');
  const seam = new THREE.Color(skinTone)
    .multiplyScalar(0.25)
    .lerp(new THREE.Color('#6f2826'), 0.38);
  const columns = 13,
    positions = new Float32Array(columns * 9),
    normals = new Float32Array(columns * 9);
  const fitMouth = (amount: number, opening = 0) => {
    for (let column = 0; column < columns; column++) {
      const u = (column / (columns - 1)) * 2 - 1;
      const male = bodyType === 'masculine';
      const x =
        WORKER_EYE_CENTRES[bodyType][0] +
        u * ((male ? 0.0235 : 0.022) + 0.0016 * amount - 0.0024 * opening);
      // The near corner leads the smile. Bow the upper lip either side of
      // the philtrum; the lower lip keeps its fullness at the centre.
      const centre =
        (male ? 0.018 : 0.024) +
        (0.0022 + amount * 0.00485) * u * u +
        (male ? -u : u) * (0.00032 + amount * 0.00074);
      const bow = 1 - THREE.MathUtils.smoothstep(Math.abs(Math.abs(u) - 0.32), 0, 0.33);
      for (let row = 0; row < 3; row++) {
        const y =
          centre +
          opening * (1 - u * u) * (row === 0 ? -0.0046 : row === 1 ? -0.0019 : 0.0006) +
          (row - 1) * (0.00031 + (row === 2 ? 0.00178 + 0.00108 * bow : 0.00326) * (1 - u * u));
        const z = surface(x, y);
        if (!Number.isFinite(z) || z < 0.075 || z > 0.145) return false;
        const index = column * 3 + row;
        if (!selectedFace) return false;
        const binding = (bindings[index] ??= { face: selectedFace, weights: new THREE.Vector3() });
        binding.face = selectedFace;
        if (!selectedFace.triangle.getBarycoord(selectedHit, binding.weights)) return false;
      }
    }
    activeVertices.length = 0;
    epoch++;
    for (const binding of bindings)
      for (const v of binding.face.vertices)
        if (v.stamp !== epoch) {
          v.stamp = epoch;
          activeVertices.push(v);
        }
    return true;
  };
  const nextPositions = new Float32Array(positions.length),
    nextNormals = new Float32Array(normals.length);
  const posedPoint = new THREE.Vector3(),
    edge = new THREE.Vector3();
  const sampleAttachment = () => {
    if (!head || bindings.length !== columns * 3) return false;
    model.updateMatrixWorld(true);
    headInverse.copy(head.matrixWorld).invert();
    for (const v of activeVertices)
      v.mesh
        .getVertexPosition(v.index, v.posed)
        .applyMatrix4(v.mesh.matrixWorld)
        .applyMatrix4(headInverse);
    for (let i = 0; i < bindings.length; i++) {
      const binding = bindings[i],
        a = binding.face.vertices[0].posed,
        b = binding.face.vertices[1].posed,
        c = binding.face.vertices[2].posed;
      normal.copy(b).sub(a).cross(edge.copy(c).sub(a));
      if (!Number.isFinite(normal.lengthSq()) || normal.lengthSq() < 1e-14) return false;
      normal.normalize();
      posedPoint
        .copy(a)
        .multiplyScalar(binding.weights.x)
        .addScaledVector(b, binding.weights.y)
        .addScaledVector(c, binding.weights.z)
        .addScaledVector(normal, 0.00065);
      if (!Number.isFinite(posedPoint.lengthSq())) return false;
      posedPoint.toArray(nextPositions, i * 3);
      normal.toArray(nextNormals, i * 3);
    }
    return true;
  };
  const refreshAttachment = () => {
    if (!mouth) return;
    if (!sampleAttachment()) {
      mouth.geometry.setDrawRange(0, 0);
      return;
    }
    let changed = false;
    for (let i = 0; i < positions.length; i++)
      if (positions[i] !== nextPositions[i] || normals[i] !== nextNormals[i]) {
        changed = true;
        break;
      }
    if (changed) {
      positions.set(nextPositions);
      normals.set(nextNormals);
      mouth.geometry.attributes.position.needsUpdate = true;
      mouth.geometry.attributes.normal.needsUpdate = true;
      mouth.geometry.computeBoundingBox();
      mouth.geometry.computeBoundingSphere();
      // A one-micron culling margin avoids sqrt/square endpoint roundoff.
      mouth.geometry.boundingSphere!.radius += 0.000001;
    }
    mouth.geometry.setDrawRange(0, mouth.geometry.index!.count);
  };
  // Dynamic depth fitting follows the actual facets, including intermediate
  // smiles. Endpoints alone cannot prove contact on a piecewise-planar face.
  if (faces.length && fitMouth(1) && fitMouth(0) && sampleAttachment()) {
    positions.set(nextPositions);
    normals.set(nextNormals);
    {
      const geometry = new THREE.BufferGeometry(),
        colours = new Float32Array(positions.length),
        indices: number[] = [];
      const skin = new THREE.Color(skinTone);
      const lower = skin.clone().lerp(new THREE.Color('#cc7967'), 0.26).multiplyScalar(1.18);
      const upper = skin.clone().lerp(new THREE.Color('#aa5347'), 0.32).multiplyScalar(0.88);
      const crease = seam;
      const pigment = new THREE.Color();
      for (let column = 0; column < columns; column++)
        for (let row = 0; row < 3; row++) {
          const span = Math.abs(column - 6) / 6;
          pigment.copy(row === 1 ? crease : row === 2 ? upper : lower);
          if (row !== 1) pigment.multiplyScalar((row === 0 ? 1.18 : 1.04) - 0.37 * span * span);
          pigment.toArray(colours, (column * 3 + row) * 3);
          if (column < columns - 1 && row < 2) {
            const i = column * 3 + row;
            indices.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
          }
        }
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
      );
      geometry.setAttribute(
        'normal',
        new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage)
      );
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      geometry.setIndex(indices);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius += 0.000001;
      mouth = {
        geometry,
        material: new THREE.MeshStandardMaterial({
          color: '#ffffff',
          vertexColors: true,
          roughness: 0.8,
          metalness: 0,
        }),
      };
    }
  }
  if (head && faces.length)
    model.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      const islands = mesh.geometry?.userData.workerBrowIslands as number[][] | undefined;
      if (!mesh.isSkinnedMesh || islands?.length !== 2) return;
      const joint = mesh.skeleton.bones.indexOf(head as THREE.Bone);
      if (
        joint < 0 ||
        !islands.every(
          (island) =>
            island.length >= 12 &&
            island.length <= 80 &&
            island.every(
              (i) =>
                Number.isInteger(i) &&
                i >= 0 &&
                i < mesh.geometry.attributes.position.count &&
                headWeighted(mesh, i, joint)
            )
        )
      )
        return;
      const { matrix } = intoHead(mesh),
        source = mesh.geometry;
      const position = source.getAttribute('position'),
        point = new THREE.Vector3();
      const measured = islands.map((indices) => {
        const centre = new THREE.Vector3();
        for (const i of indices)
          centre.add(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
        centre.multiplyScalar(1 / indices.length);
        return { indices, x: centre.x, y: centre.y, z: surface(centre.x, centre.y) };
      });
      if (
        !measured.every(
          (island) =>
            Number.isFinite(island.z) && Number.isFinite(surface(island.x, island.y + 0.0025))
        )
      )
        return;
      const base = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++)
        point.fromBufferAttribute(position, i).toArray(base, i * 3);
      const geometry = source.clone();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(base.slice(), 3).setUsage(THREE.DynamicDrawUsage)
      );
      mesh.geometry = geometry;
      brows.push({
        mesh,
        source,
        geometry,
        base,
        intoLocal: new THREE.Matrix3().setFromMatrix4(matrix.clone().invert()),
        islands: measured,
      });
    });
  const offset = new THREE.Vector3();
  let previous = 0,
    previousOpening = 0,
    previousAccent = 0;
  return {
    mouth,
    refreshAttachment,
    apply(value: number, near = true, speech = 0, inflection = 0) {
      const accent =
        near && Number.isFinite(inflection)
          ? Math.round(THREE.MathUtils.clamp(inflection, -1, 1) * 16) / 16
          : 0;
      const opening =
        near && Number.isFinite(speech)
          ? Math.round(THREE.MathUtils.clamp(speech, 0, 1) * 32) / 32
          : 0;
      const amount = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
      if (amount === previous && opening === previousOpening && accent === previousAccent) {
        if (near) refreshAttachment();
        return;
      }
      const changeBrow = previous !== amount || accent !== previousAccent;
      const changeMouth = previous !== amount || opening !== previousOpening;
      previousAccent = accent;
      previous = amount;
      previousOpening = opening;
      if (mouth && changeMouth && !fitMouth(amount, opening)) fitMouth(0);
      // The narrow oral seam parts into a glimpse of enamel only at
      // a full smile. Follow the existing fitted lip vertices, including
      // on the way back to rest, without adding a floating tooth card.
      if (mouth && changeMouth) {
        const c = mouth.geometry.attributes.color;
        const reveal = THREE.MathUtils.smoothstep(amount, 0.39, 0.83) * (1 - 0.94 * opening);
        for (let col = 3; col <= 9; col++) {
          const k = reveal * (1 - 0.065 * Math.abs(col - 6) ** 2) * (col === 6 ? 0.7 : 0.88);
          c.setXYZ(
            col * 3 + 1,
            seam.r + (ivory.r - seam.r) * k,
            seam.g + (ivory.g - seam.g) * k,
            seam.b + (ivory.b - seam.b) * k
          );
        }
        c.needsUpdate = true;
      }
      // A syllable alone changes no brow weights or vertices.
      if (changeBrow)
        for (const entry of brows) {
          const position = entry.geometry.attributes.position as THREE.BufferAttribute;
          position.array.set(entry.base);
          if (amount || accent)
            for (const island of entry.islands) {
              // A questioning brow leads on the side of attention. Refit
              // against the actual forehead, even when the mouth is still.
              const lift =
                  amount * 0.0025 + (island.x * accent > 0 ? 0.0022 : 0.00043) * Math.abs(accent),
                z = surface(island.x, island.y + lift);
              if (!Number.isFinite(z)) continue;
              offset.set(0, lift, z - island.z).applyMatrix3(entry.intoLocal);
              for (const i of island.indices) {
                position.array[i * 3] += offset.x;
                position.array[i * 3 + 1] += offset.y;
                position.array[i * 3 + 2] += offset.z;
              }
            }
          position.needsUpdate = true;
        }
      if (near) refreshAttachment();
    },
    dispose() {
      for (const { mesh, source, geometry } of brows) {
        if (mesh.geometry === geometry) mesh.geometry = source;
        geometry.dispose();
      }
      mouth?.geometry.dispose();
      mouth?.material.dispose();
    },
  };
}

/** Finger-only overlay sampled from this body's authored closed hand. Palm
 * bases and wrists never move, preserving the existing prop/IK attachment.
 * Working if shapes differ by task, locomotion stays exact, and restore removes
 * every overlay before the next mixer sample. No per-frame allocation or clock.
 */
/** Preserve authored float32 quaternions at exact pose endpoints. Three r186
 * normalizes slerp results even for zero/full weight; those endpoints are copies
 * in our pose ownership contract. Working if walking fingers and full seats
 * retain exact authored components while intermediate poses still use slerp.
 */
function blendWorkerRotation(
  out: THREE.Quaternion,
  from: THREE.Quaternion,
  to: THREE.Quaternion,
  weight: number
) {
  if (weight <= 0) return out.copy(from);
  if (weight >= 1) return out.copy(to);
  return out.slerpQuaternions(from, to, weight);
}

/** How far each joint of a finger bends in a fist, radians, from the knuckle out. */
const FIST = [1.38, 1.62, 1.05] as const;
const ROUND_RIM = artOn('A10');
/** C3: how far a palm's centre stands over the line of a seated thigh, metres; 0 for the old arms. */
const LAP_HANDS = artOn('C3') ? 0.1 : 0;
/** What a coat's skirt or an apron over a lap adds to that. */
export const SKIRT_OVER_LAP = 0.056;
/** And in a hand closed round a bar as thick as a thumb: a rim, a handle, a pole. The palm
 * only cups; the fingers go round. */
const WRAP = [0.14, 1.25, 1.35] as const;
/** Where that bar lies, metres from the palm's centre: towards the fingers, and out of the palm
 * to the bar's skin. */
export const WRAPPED_BAR = { along: 0.045, out: 0.02 } as const;

export function createWorkerHandPose(
  model: THREE.Object3D,
  clips: THREE.AnimationClip[],
  ridesShuttle = false
) {
  const reference = clips.find((clip) => clip.name === 'worker-run');
  const entries: Array<{
    bone: THREE.Object3D;
    closed: THREE.Quaternion;
    saved: THREE.Quaternion;
    side: string;
    finger: string;
    weight: number;
  }> = [];
  for (const track of reference?.tracks ?? []) {
    const match = /^(Index[23]|Middle[23]|Ring[23]|Pinky[23]|Thumb[12])([LR])\.quaternion$/.exec(
      track.name
    );
    if (!match || track.getValueSize() !== 4 || !Array.from(track.values).every(Number.isFinite))
      continue;
    const bone = model.getObjectByName(match[1] + match[2]);
    if (!bone) continue;
    const sample = new THREE.QuaternionLinearInterpolant(track.times, track.values, 4).evaluate(
      reference!.duration * 0.35
    );
    const closed = new THREE.Quaternion().fromArray(sample).normalize();
    entries.push({
      bone,
      closed,
      saved: bone.quaternion.clone(),
      side: match[2],
      finger: match[1],
      weight: 0,
    });
  }
  // C14: a fist. The clips close a hand no further than a runner's, so every joint is
  // turned about the line of the knuckles instead, the way the clip turns it.
  const fist: {
    bone: THREE.Object3D;
    side: string;
    closed: THREE.Quaternion;
    wrapped: THREE.Quaternion;
    saved: THREE.Quaternion;
  }[] = [];
  for (const side of ['L', 'R']) {
    const [near, far] = ['Index1', 'Pinky1'].map((name) => model.getObjectByName(name + side));
    if (!near || !far) continue;
    const across = far
      .getWorldPosition(new THREE.Vector3())
      .sub(near.getWorldPosition(new THREE.Vector3()))
      .normalize();
    // The four bones of the palm start at one point; the knuckles proper stand in a row.
    const [first, last] = ['Index2', 'Pinky2'].map((name) => model.getObjectByName(name + side));
    if (!first || !last) continue;
    const knuckles = last
      .getWorldPosition(new THREE.Vector3())
      .sub(first.getWorldPosition(new THREE.Vector3()))
      .normalize();
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const bent = entries.find((entry) => entry.side === side && entry.finger === `${finger}2`);
      if (!bent) continue;
      const turn = bent.saved.clone().invert().multiply(bent.closed);
      const about = (bone: THREE.Object3D, line: THREE.Vector3) =>
        line.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
      const way = (line: THREE.Vector3) =>
        Math.sign(about(bent.bone, line).dot(new THREE.Vector3(turn.x, turn.y, turn.z)) * turn.w);
      FIST.forEach((angle, joint) => {
        const bone = model.getObjectByName(`${finger}${joint + 1}${side}`);
        if (!bone) return;
        const bend = (by: number, line: THREE.Vector3) =>
          new THREE.Quaternion()
            .setFromAxisAngle(about(bone, line), by * way(line))
            .premultiply(bone.quaternion);
        fist.push({
          bone,
          side,
          closed: bend(angle, across),
          wrapped: bend(WRAP[joint], knuckles),
          saved: bone.quaternion.clone(),
        });
      });
    }
  }
  let applied = false,
    fisted = false,
    initialised = false;
  /** How far each hand is closed round a bar: what a curl has over 1. */
  const round = { L: 0, R: 0 };
  return {
    jointCount: entries.length,
    restore() {
      if (!applied) return;
      if (fisted) for (const { bone, saved } of fist) bone.quaternion.copy(saved);
      fisted = false;
      for (const entry of entries) entry.bone.quaternion.copy(entry.saved);
      applied = false;
    },
    apply(
      motion: WorkerMotionState,
      tool: ToolType,
      gesture: WorkerGesture,
      delta = 0,
      carrier = 0,
      held?: { share: number; curl: number },
      pen = 0
    ) {
      const walking = motion.activity === 'walking' && !motion.cycling && !motion.cartGrip;
      let left = 0.14 + gesture.breath * 0.02,
        right = left,
        fold = 0;
      // ART C12: 0.52 goes for a rider when C12 is on for good; their hands close round the grips.
      if (motion.cycling || motion.cartGrip)
        left = right = ROUNDS_ON && motion.cycling ? 0.9 : 0.52;
      // A long cane's grip closes the right hand, walking or standing.
      if (motion.mobility === 'long-cane' && !motion.seated) right = LONG_CANE_GRIP_CLOSE;
      else if (ridesShuttle && motion.drive && journeyMotion.value > 0) {
        // Close the distal joints around the rim; the inside hand leads.
        const load = THREE.MathUtils.clamp(motion.drive.rimTurn, -0.52, 0.52);
        left = 0.62 + Math.max(0, load) * 0.26;
        right = 0.62 - Math.min(0, load) * 0.26;
        // A10: the rim's thickness is known, so the hands close right round it.
        if (motion.drive.tube) left = right = 2;
      } else if (motion.drive?.tube && motion.seated) {
        // Both hands closed round the rim (art D1), and right round it (A10).
        left = right = ROUND_RIM ? 2 : 0.94;
      } else if (motion.passenger && journeyMotion.value > 0) {
        // The index leads the turn. Tuck the other fingers clear of the leaf.
        const post = motion.passenger.side > 0;
        // Brace the supporting hand on a bend; release before the
        // page turns so the index can still reach its authored target.
        const brace =
          (1 - gesture.point) *
          THREE.MathUtils.clamp(
            Math.abs(motion.passenger.bend) * 0.14 +
              Math.max(0, motion.passenger.brake) * 0.17 +
              (motion.passenger.arrival ?? 0) * 0.11,
            0,
            0.24
          );
        left = (post ? 0.19 : 0.32) + gesture.breath * 0.025 + brace;
        right = THREE.MathUtils.lerp(left, 0.17, gesture.point);
        fold = (post ? 0.065 : 0.43) * gesture.point;
      } else if (motion.seat?.coach && motion.seat.side) {
        const grip =
          motion.seat.support * (1 - THREE.MathUtils.smoothstep(motion.seat.amount, 0.42, 0.96));
        const curl = 0.16 + 0.55 * grip + 0.18 * (motion.seat.bellReach ?? 0);
        left = motion.seat.side < 0 ? curl : 0.15;
        right = motion.seat.side > 0 ? curl : 0.15;
      } else if (motion.consoleSide) {
        left = 0.13 + gesture.toolX * 0.15;
        right = 0.13 + gesture.toolY * 0.15;
        fold = gesture.point * 0.58;
        right *= 1 - gesture.point;
      } else if (motion.seated || motion.activity === 'break')
        left = right = (LAP_HANDS && motion.seated ? 0.24 : 0.1) + gesture.breath * 0.02;
      else if (motion.activity === 'working') {
        left =
          tool === 'none'
            ? 0.14
            : tool === 'bread-tray' || tool === 'sample-kit'
              ? 0.2
              : tool === 'clipboard' || tool === 'tablet'
                ? 0.3
                : 0.58;
        right = tool === 'bread-tray' ? 0.18 : 0.12;
      }
      if (motion.labTest) {
        const at = flourTestEase(motion.labTest);
        const { left: onLeft = 1, right: onRight = 1 } = motion.labTest;
        left = THREE.MathUtils.lerp(left, motion.labTest.state.left.curl, at * onLeft);
        right = THREE.MathUtils.lerp(right, motion.labTest.state.right.curl, at * onRight);
      }
      // C5: the left hand has a tool in it, standing or walking.
      const onTool = held ? held.share : 0;
      if (held) left = THREE.MathUtils.lerp(left, held.curl, onTool);
      // And the right one a pen: the fingers are drawn in, clear of the page.
      right = THREE.MathUtils.lerp(right, 0.9, pen);
      const dt = Number.isFinite(delta) ? THREE.MathUtils.clamp(delta, 0, 0.15) : 0;
      const thumb = motion.labTest?.thumb ?? 0;
      for (const entry of entries) {
        entry.saved.copy(entry.bone.quaternion);
        const factor = entry.finger.startsWith('Thumb')
          ? 0.85
          : entry.finger.startsWith('Index')
            ? 0.8
            : entry.finger.startsWith('Pinky')
              ? 1.08
              : 1;
        // As the palm settles, the outer fingers wrap before the index.
        // Preserve both thumb/index targets throughout the page turn.
        const settle =
          motion.passenger && journeyMotion.value > 0
            ? (1 - gesture.point) * (motion.passenger.side < 0 ? 1 : 0.7)
            : motion.consoleSide
              ? 1 - gesture.workStroke
              : 0;
        const outer = entry.finger.startsWith('Ring')
          ? 0.072
          : entry.finger.startsWith('Pinky')
            ? 0.12
            : 0;
        const wave = entry.side === 'R' ? 1 - THREE.MathUtils.clamp(gesture.greetingLift, 0, 1) : 1;
        const caneHand = entry.side === 'R' && motion.mobility === 'long-cane' && !motion.seated;
        const holding = entry.side === 'L' ? carrier > 0 : carrier < 0;
        const curl =
          fold && !entry.finger.startsWith('Index') && !entry.finger.startsWith('Thumb')
            ? right + fold
            : right;
        const target = holding
          ? 0.72 * factor
          : walking && !caneHand && !motion.labTest?.carries
            ? entry.side === 'L' && onTool
              ? Math.min(1, left) * factor
              : 0
            : (Math.min(1, entry.side === 'L' ? left : curl) * factor + outer * settle) * wave;
        entry.weight =
          walking || !initialised || !motion.enabled
            ? target
            : THREE.MathUtils.damp(entry.weight, target, 8, dt);
        const stands = entry.side === 'R' && entry.finger.startsWith('Thumb') ? thumb : 0;
        blendWorkerRotation(
          entry.bone.quaternion,
          entry.bone.quaternion,
          entry.closed,
          entry.weight * (1 - stands)
        );
      }
      for (const side of ['L', 'R'] as const) {
        const over = THREE.MathUtils.clamp((side === 'L' ? left : right) - 1, 0, 1);
        const wanted = !walking || (side === 'L' && onTool) || motion.labTest?.carries ? over : 0;
        round[side] =
          walking || !initialised || !motion.enabled
            ? wanted
            : THREE.MathUtils.damp(round[side], wanted, 8, dt);
      }
      // C14: the thumb stands out of a fist closed all the way.
      if (thumb > 0 || round.L > 0.001 || round.R > 0.001) {
        fisted = true;
        for (const { bone, side, closed, wrapped, saved } of fist) {
          saved.copy(bone.quaternion);
          if (side === 'R' && thumb > 0) bone.quaternion.slerp(closed, thumb);
          else bone.quaternion.slerp(wrapped, round[side as 'L' | 'R']);
        }
      }
      applied = true;
      initialised = true;
    },
  };
}

/** Shared metre-space targets keep hands and held props on the same motion. */
export const createWorkerGesture = () => ({
  toolY: 0,
  toolZ: 0,
  lookYaw: 0,
  lookPitch: 0,
  restReach: 0,
  workStroke: 0,
  workCheck: 0,
  breath: 0,
  articulation: 0,
  greetingLift: 0,
  greetingWave: 0,
  idleSettle: 0,
  /** Held-prop offset across the body and its turn (radians, YXZ order). */
  toolX: 0,
  toolPitch: 0,
  toolYaw: 0,
  toolRoll: 0,
  /** Torso pitch from the hips and turn about the spine, radians. */
  lean: 0,
  twist: 0,
  /** Pelvis shift across the stance and drop into the knees, metres. */
  sway: 0,
  dip: 0,
  /** The free hand's reach away from its brace, metres (gardener's right hand). */
  offX: 0,
  offY: 0,
  offZ: 0,
  /** The supporting hand's offset from its rest on a station (courier's left hand). */
  holdX: 0,
  holdY: 0,
  holdZ: 0,
  /** The free hand's brief point away from the work, 0-1 (toward the look). */
  point: 0,
});
export type WorkerGesture = ReturnType<typeof createWorkerGesture>;

/** A normal layover lasts 96 seconds. The movement of the doors and a
 * passenger coming aboard each draw a glance, not the whole layover. */
export function noticeDoor(
  state: { open: boolean; inside: boolean; doorAge: number },
  progress: number,
  inside: boolean,
  dt: number
) {
  if (dt === 0) return;
  const open = progress > 0.05;
  state.doorAge =
    dt < 0
      ? 4
      : (open && !state.open) || (inside && !state.inside)
        ? 0
        : Math.min(4, state.doorAge + dt);
  state.open = open;
  state.inside = inside;
}

export const COACH_PHASE = { post: 1.42, reader: 8.39 } as const;

/** Short mirror and instrument checks on a straight. The same target drives
 * the fast eye response and the slower neck. The boarding mirror and the
 * direction of travel always displace the incidental checks. */
export function sampleCoachDriverGesture(
  out: WorkerGesture,
  drive: WorkerDriveCue,
  seconds: number
) {
  if (journeyMotion.value <= 0) return;
  const t = Number.isFinite(seconds) ? ((seconds % 18.7) + 18.7) % 18.7 : 0;
  const turn = THREE.MathUtils.clamp(drive.rimTurn / 0.52, -1, 1);
  const yaw = THREE.MathUtils.clamp(drive.lookYaw, -0.93, 0.32);
  const clear =
    1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(turn), Math.abs(yaw) * 2), 0.04, 0.32);
  const near = workWindow(t, 1.38, 1.75, 2.08, 2.49) * clear;
  const speed = workWindow(t, 6.25, 6.55, 6.75, 7.13) * clear;
  const far = workWindow(t, 11.32, 11.75, 12.15, 12.56) * clear;
  const check = 0.39 * near - 0.47 * far;
  out.twist = 0.15 * yaw + 0.04 * check;
  out.lookYaw = yaw + check - out.twist;
  // The seated rig already pitches forward. Level the eyes with the road
  // and brace into a bend before the arm solver finds the moving rim.
  out.lean = 0.025 * Math.abs(turn) + 0.016 * speed;
  out.sway = -0.044 * turn;
  out.lookPitch = -0.086 - out.lean + 0.22 * speed - 0.075 * (near + far);
}

function paperTurn(t: number) {
  return workWindow(t, 15.64, 16.89, 18.54, 19.82);
}

/** Near response follows the held paper, never a glance at a distant sail.
 * A raised envelope is close even when the chin has already come up. */
export function passengerFocus(g: WorkerGesture) {
  if (journeyMotion.value <= 0) return 0;
  const near = THREE.MathUtils.smoothstep(g.lookPitch, 0.11, 0.41);
  const across = THREE.MathUtils.smoothstep(Math.abs(g.lookYaw), 0.31, 0.82);
  const raised = g.holdY * THREE.MathUtils.smoothstep(g.lookPitch, 0.12, 0.25);
  return Math.max(near, raised) * (1 - across);
}

export function welcomeAboard(age: number, side: number) {
  if (journeyMotion.value <= 0) return 1;
  // The reader looks up from the book a beat after the post carrier.
  return workWindow(age - (side < 0 ? 0.29 : 0), 0, 0.26, 1.12, 1.93);
}

// The sails shown by FarmArea, through the left-hand glazing on the run in.
const [sailX, , sailZ] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.farm, [15, 0, -15]);
export function passingSails(x: number, z: number, yaw: number, side: number) {
  const bearing = yaw - Math.atan2(sailX - x, sailZ - z);
  if (bearing <= 0 || bearing >= 1.44) return 0;
  const ahead = z - sailZ;
  // First the window seat, then the rider across the aisle. Stop following
  // before the tower disappears behind the seat back.
  return bearing * (side < 0 ? workWindow(ahead, 6, 17, 51, 59) : workWindow(ahead, 5, 13, 43, 52));
}

/** Eyes find the opening leaves before the shoulders follow. Hips and
 * soles remain fixed; the outside hand steadies the body on a bend.
 * The smile is a face cue only; neither hand lets go of its load. */
export function passengerGesture(
  out: WorkerGesture,
  cue: NonNullable<WorkerMotionState['passenger']>,
  seconds = 0
) {
  const side = cue.side;
  const attend = cue.door;
  // A view out of the side window, then an answering look across the
  // aisle. Different phases; neither steals attention from opening doors.
  const t = Number.isFinite(seconds) ? ((seconds % 21.6) + 21.6) % 21.6 : 0;
  const windowLook =
    THREE.MathUtils.smoothstep(t, 0.76, 1.72) * (1 - THREE.MathUtils.smoothstep(t, 5.9, 6.86));
  const across =
    THREE.MathUtils.smoothstep(t, 11.4, 12.14) * (1 - THREE.MathUtils.smoothstep(t, 13.87, 14.7));
  const settle =
    THREE.MathUtils.smoothstep(t, 12.32, 12.81) * (1 - THREE.MathUtils.smoothstep(t, 12.88, 13.44));
  out.articulation = 0;
  const glimpse = (1 - attend) * side * (0.39 * windowLook - 0.5 * across);
  out.lookYaw =
    glimpse +
    out.lookYaw * 0.55 +
    0.23 * cue.bend +
    side * 0.17 * (1 - attend) -
    attend * (side > 0 ? 0.54 : 0.22);
  out.lookPitch +=
    attend * 0.085 - 0.05 * cue.brake + (1 - attend) * (0.104 * settle - 0.055 * windowLook);
  out.twist = 0.24 * out.lookYaw;
  out.lean = 0.085 * cue.brake + 0.021 * attend;
  out.sway = cue.bend * (side > 0 ? -0.064 : -0.052) + glimpse * 0.05;
  out.restReach += cue.bend * 0.16 + side * cue.brake * 0.14;
  if (journeyMotion.value > 0) {
    // A second beat after the eyes turn: look down to settle a hand, then
    // straighten. Each side leads with a different shoulder and timing.
    const glance =
      THREE.MathUtils.smoothstep(t, 7.1, 7.85) *
      (1 - THREE.MathUtils.smoothstep(t, 9.7, 10.82)) *
      (1 - attend);
    // The reader brings the album up to meet the gaze. The post carrier
    // keeps the parcel weighted on the thighs and checks its string.
    const post = side > 0;
    const read = (post ? 0 : 1) * glance;
    out.toolX = (post ? 0.004 : 0.017) * cue.bend;
    out.toolY = (post ? 0.747 : 0.781) + 0.129 * read + 0.006 * cue.brake;
    // The satchel stays on the knees. The book travels with the reader's
    // shoulders as the bus brakes, keeping the spine in the supporting hand.
    out.toolZ = (post ? 0.355 : 0.351 + 0.042 * cue.brake) + 0.066 * read;
    out.toolPitch = post ? -0.018 : -0.19 - 0.48 * read;
    // Find the string or drawing before moving the shoulders. The reader
    // checks the facing page; the carrier traces the tie back to its knot.
    const find = workWindow(t, 6.78, 7.38, 9.68, 10.53) * (1 - attend);
    const trace = post
      ? workWindow(t, 7.65, 8.27, 8.54, 9.03)
      : workWindow(t, 8.08, 8.39, 9.19, 9.51);
    out.lookPitch += (post ? 0.41 : 0.54) * find;
    out.lookYaw = THREE.MathUtils.lerp(
      out.lookYaw,
      post ? 0.06 - 0.15 * trace : -0.13 + 0.26 * trace,
      find
    );
    out.lean += 0.11 * glance + 0.056 * settle;
    out.twist += side * (0.08 * glance - 0.12 * across);
    out.restReach += side * (0.21 * glance - 0.14 * across);
    // The reader lifts a leaf, compares the two drawings and turns it
    // back. Across the aisle the post carrier checks the top envelope.
    // Reach the paper before moving it. A door opening calls the eyes
    // away but never pulls a page through the hand.
    const take = workWindow(t, 14.76, 15.51, 19.92, 20.73);
    const paper = paperTurn(t);
    out.point = take;
    out.holdY = paper;
    out.toolPitch -= post ? 0 : 0.22 * take;
    if (!post) {
      // Offer the near corner to the turning hand, then draw the book
      // back as the hand crosses the spine. A fixed reach forces the
      // elbow up past the shoulder on the near side of the turn.
      const acrossSpine = THREE.MathUtils.smoothstep(paper, 0.31, 0.94);
      out.toolZ += (0.18 - 0.055 * acrossSpine) * take;
      out.toolY += 0.094 * take;
    }
    // Leave the final downward glance to the pupils. The envelope rises
    // towards the face; the page rolls away and settles on the far side.
    out.lookPitch += (1 - attend) * take * (post ? 0.793 - 0.51 * paper : 0.61 + 0.13 * paper);
    out.lookYaw = THREE.MathUtils.lerp(
      out.lookYaw,
      post ? -0.055 - 0.068 * paper : (paper - 0.56) * 0.34,
      take * (1 - attend)
    );
    out.lean += (0.085 - 0.044 * paper) * take;
    out.twist += (post ? -0.061 : -0.067 + 0.21 * paper) * take;

    const sails = cue.sails ?? 0;
    const notice = THREE.MathUtils.smoothstep(sails, 0, 0.42) * (1 - attend) * (1 - take);
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -0.78 * sails, notice);
    out.twist = THREE.MathUtils.lerp(out.twist, -0.22 * sails, notice);
    out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, -0.245, notice);
    // These clocks start 6.97 s apart. The reader turns first, then the
    // post carrier tips her head in reply. Let the eyes lead the torso.
    const shared = (t + (post ? COACH_PHASE.reader - COACH_PHASE.post : 0)) % 21.6;
    const beat = shared - (post ? 0.48 : 0);
    const free = (1 - notice) * (1 - attend) * (1 - take);
    // Follow the other passenger's page across the spine, then lift the
    // gaze to its owner. Use the reader's clock even across the loop seam.
    // Leave the carrier's arms and the satchel anchored throughout.
    const answer = workWindow(shared, 16.58, 17.25, 19.36, 20.35) * (1 - attend) * (1 - notice);
    let recognition = 0;
    if (post) {
      const study = workWindow(shared, 16.18, 16.96, 19.58, 20.62) * free;
      const page = paperTurn(shared);
      const lift = workWindow(shared, 19.02, 19.49, 20.21, 20.62);
      out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -0.84 - 0.13 * page - 0.19 * lift, study);
      out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.41 - 0.11 * page - 0.44 * lift, study);
    } else {
      // The envelope rises in the row ahead. Catch its movement first,
      // then turn a shoulder, look up at the carrier and settle back.
      // Both actors use the carrier's clock across the reader's loop seam.
      const letterTime = (shared + 21.6 + COACH_PHASE.post - COACH_PHASE.reader) % 21.6;
      const catchLetter = workWindow(letterTime, 16.03, 16.91, 18.92, 20.11) * free;
      const turn = workWindow(letterTime, 16.34, 17.22, 19.18, 20.45) * free;
      const lift = workWindow(letterTime, 17.98, 18.46, 19.74, 20.16);
      out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, 0.57 + 0.11 * lift, catchLetter);
      out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.15 - 0.27 * lift, catchLetter);
      out.twist = THREE.MathUtils.lerp(out.twist, 0.116, turn);
      out.sway -= 0.056 * turn;
      out.lean += 0.039 * turn * (1 - lift);
      recognition = 0.53 * lift * turn;
    }
    const meet = workWindow(beat, 11.16, 11.83, 13.4, 14.16) * free;
    const follow = workWindow(beat, 11.41, 12.13, 13.6, 14.31) * free;
    const nod = workWindow(beat, 12.04, 12.32, 12.42, 12.81) * free;
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -side * (post ? 1.04 : 0.84), meet);
    // The reader holds eye contact for the reply, then lifts the chin
    // as the carrier's nod lands, before returning to the illustration.
    const received = post ? 0 : workWindow(beat, 12.86, 13.12, 13.19, 13.55) * free;
    out.lookPitch += 0.16 * nod - 0.095 * meet + 0.05 * settle * free - 0.08 * received;
    out.twist = THREE.MathUtils.lerp(out.twist, -side * 0.24, follow);
    out.sway += side * (0.075 * follow - 0.042 * nod);
    out.lean += 0.054 * nod - 0.04 * follow;
    // A breath drawn while watching the scenery, released on the turn
    // back inside. Keep the lap, book hinge and both feet registered.
    const breath = Math.sin((t / 21.6) * Math.PI * 2 * (post ? 5 : 6) + side * 0.7);
    out.lean += free * (0.012 * breath + 0.029 * windowLook);
    out.lookPitch -= free * (0.009 * breath + 0.036 * windowLook);
    out.twist +=
      side *
      0.042 *
      windowLook *
      free *
      (1 - recognition) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(out.lookYaw), 0.32, 0.52));
    // Follow the actual crossing through the doorway, even after the
    // initial welcome has faded. Keep the two occupied hands registered.
    const passing = cue.crossing ?? 0;
    // Occasionally check the person across the aisle before resuming.
    // The road still owns the pose at a stop and the page hinge never moves.
    const onset = post ? 8.46 : 8.07;
    const glanceBack =
      workWindow(shared, onset, onset + 0.38, onset + 1.07, onset + 1.58) * free * (1 - passing);
    const replyDip = workWindow(shared, 8.85, 9.11, 9.19, 9.49) * glanceBack;
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -side * 0.85, glanceBack);
    out.twist -= side * 0.119 * glanceBack;
    out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, post ? 0.14 * replyDip : -0.08, glanceBack);
    out.sway += side * 0.037 * glanceBack;
    recognition = Math.max(recognition, glanceBack * (post ? 0.48 : 0.34));
    // Brief, staggered responses: the reader speaks first, the carrier
    // nods and answers. Drive lips and chin from the same held clock.
    const reply = shared - (post ? 9.27 : 8.32);
    const voice =
      glanceBack *
      (workWindow(reply, 0, 0.09, 0.17, 0.28) +
        0.78 * workWindow(reply, 0.29, 0.39, 0.45, 0.62) +
        0.51 * workWindow(reply, 0.66, 0.71, 0.76, 0.85));
    recognition = Math.max(recognition, (0.28 + 0.51 * voice) * glanceBack);
    // A brief listening pause, then a second, softer response. Finish
    // before attention returns to the window. Neither hand leaves its prop.
    const listenDip = workWindow(shared, 9.33, 9.55, 9.63, 9.93) * free * (1 - passing);
    if (!post) {
      out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, 0.76, listenDip);
      out.lookPitch += 0.105 * listenDip;
      out.twist += 0.088 * listenDip;
      recognition = Math.max(recognition, 0.52 * listenDip);
    }
    // Breath before speech, a turn towards the listener, then a
    // smaller recoil. Both are interrupted by a boarding passenger.
    const intake = workWindow(reply, -0.42, -0.15, -0.03, 0.21) * free * (1 - passing) * glanceBack;
    const release = workWindow(reply, 0.42, 0.68, 0.83, 1.24) * free * (1 - passing) * glanceBack;
    // Keep the answering nod readable through the breath before speech.
    out.lookPitch += (-0.064 * intake + 0.035 * release) * (1 - replyDip);
    out.sway += side * (0.032 * intake - 0.023 * release);
    out.lean += 0.028 * intake - 0.019 * release;
    // The listener waits for the other rider's last syllable. Their
    // weight settles after the nod, without breaking the page grip.
    const listening =
      (post
        ? workWindow(shared, 8.22, 8.54, 8.96, 9.24)
        : workWindow(shared, 9.19, 9.46, 9.86, 10.2)) *
      free *
      (1 - passing);
    const nodTime = shared - (post ? 8.61 : 9.55);
    const assent =
      workWindow(nodTime, 0, 0.16, 0.2, 0.45) - 0.38 * workWindow(nodTime, 0.24, 0.38, 0.42, 0.59);
    const listeningHead = listening * (1 - replyDip);
    out.lookPitch += listeningHead * (0.102 * assent - 0.038);
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -side * 0.81, listeningHead * 0.63);
    out.lean += 0.041 * listening;
    out.sway -= side * 0.029 * listening;
    recognition = Math.max(recognition, listening * (post ? 0.58 : 0.47));
    out.articulation = voice;
    // The jaw leads the little answering dip; the shoulders settle last.
    const answerDip =
      workWindow(reply, 0.09, 0.26, 0.34, 0.58) - 0.48 * workWindow(reply, 0.46, 0.62, 0.71, 0.92);
    out.lookPitch += voice * 0.036 + glanceBack * answerDip * (post ? 0.082 : 0.054);
    out.twist += side * glanceBack * 0.043 * workWindow(reply, 0.08, 0.36, 0.55, 0.91);
    out.lean += voice * 0.027;
    const collect = (cue.arrival ?? 0) * free * (1 - passing) * (1 - glanceBack);
    // Hold the satchel or album against the chest as the bus slows.
    // These same anchors drive the fingers and the actual props.
    out.toolZ -= collect * (post ? 0.056 : 0.039);
    out.toolY += collect * (post ? 0.061 : 0.034);
    out.toolPitch -= collect * 0.13;
    out.lean += 0.064 * collect;
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, -side * 0.31, collect);
    out.lookPitch += 0.095 * collect;
    // Follow a passing landmark through the pane, then reset to the
    // next sightline. The post carrier catches up later than the reader.
    // The carrier's window cue overlaps the reader's greeting. Fade the
    // scenery tracking out as their eyes meet, just like the base gaze.
    const outside =
      windowLook * free * (1 - passing) * (1 - collect) * (1 - meet) * (1 - glanceBack);
    const track = (t + (post ? 0.48 : 0)) % 2.21;
    const sweep =
      THREE.MathUtils.smoothstep(track, 0.08, 1.84) - THREE.MathUtils.smoothstep(track, 1.88, 2.21);
    out.lookYaw += side * 0.245 * outside * sweep;
    out.lookPitch += outside * (0.055 * sweep - 0.026);
    out.twist += side * 0.052 * outside * sweep;
    out.sway += side * 0.068 * passing;
    out.lean -= 0.054 * passing;
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, post ? -0.63 : -0.31, passing);
    out.lookPitch += 0.095 * passing;
    return Math.max(
      0.38 * passing,
      recognition,
      0.8 * follow,
      0.66 * attend,
      0.42 * notice,
      (post ? 0.57 : 0.63) * answer
    );
  }
  return 0;
}

/** The same hinge drives the illustrated paper and the index pad.
 * Distances are in the local coordinates of the satchel or open book. */
export function coachPaper(matrix: THREE.Matrix4, post: boolean, progress: number) {
  if (post)
    return matrix
      .makeRotationX(-1.08 * progress)
      .setPosition(-0.046 * progress, 0.081 + 0.199 * progress, 0.012 + 0.084 * progress);
  return matrix.makeRotationZ(-0.16 - (Math.PI - 0.32) * progress).setPosition(0, 0.022, 0);
}

/** Held props on the actor root, in unscaled metres facing +Z. The prop group
 * sits here, offset by the gesture's tool channels; the hands are solved to the
 * grips this module computes from the same channels, so prop and palms share
 * one transform. Working if the tray and trowel never slide out of the hands.
 */
export const WORKER_TRAY_MOUNT = Object.freeze([0, 1.09, 0.28] as const);
export const WORKER_TROWEL_MOUNT = Object.freeze([0.12, 0.326, 0.5205] as const);
/** Palm centres under the tray's two ends (0.38 m wide, 0.025 m board): the
 * board rests on the palms, the fingers reach in under it. */
const TRAY_GRIP_X = 0.15;
const TRAY_GRIP_Y = -0.03;
const TRAY_GRIP_Z = -0.03;
const _toolEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _toolRotation = new THREE.Quaternion();

/** The held prop's rotation about its own origin, from the gesture. */
export function workerHeldToolRotation(
  gesture: WorkerGesture | undefined,
  out: THREE.Quaternion
): THREE.Quaternion {
  if (!gesture) return out.identity();
  _toolEuler.set(gesture.toolPitch, gesture.toolYaw, gesture.toolRoll, 'YXZ');
  return out.setFromEuler(_toolEuler);
}

/** A palm centre on the held prop, in unscaled actor metres. The trowel is
 * gripped at its origin by the left hand; the tray at both ends. */
export function workerHeldToolGrip(
  task: 'bake' | 'garden',
  side: 'L' | 'R',
  gesture: WorkerGesture | undefined,
  out: THREE.Vector3
): THREE.Vector3 {
  const mount = task === 'bake' ? WORKER_TRAY_MOUNT : WORKER_TROWEL_MOUNT;
  if (task === 'bake') out.set(side === 'L' ? TRAY_GRIP_X : -TRAY_GRIP_X, TRAY_GRIP_Y, TRAY_GRIP_Z);
  else out.set(0, 0, 0);
  out.applyQuaternion(workerHeldToolRotation(gesture, _toolRotation));
  out.x += mount[0] + (gesture?.toolX ?? 0);
  out.y += mount[1] + (gesture?.toolY ?? 0);
  out.z += mount[2] + (gesture?.toolZ ?? 0);
  return out;
}

const workWindow = (t: number, a: number, b: number, c: number, d: number) =>
  THREE.MathUtils.smoothstep(t, a, b) * (1 - THREE.MathUtils.smoothstep(t, c, d));
const wrapTime = (t: number, period: number) => ((t % period) + period) % period;
const TAU = Math.PI * 2;

/** The baker's 13.7 s loop at the counter: carry, lean in and lower the tray
 * toward the counter with two small forward slides of the bread, straighten,
 * then turn to offer the tray to one side and settle, with a slow weight shift
 * throughout. The side alternates irregularly from loop to loop.
 */
export const WORKER_BAKE_PERIOD = 13.7;
function sampleBakeLoop(t: number, out: WorkerGesture) {
  const bt = wrapTime(t, WORKER_BAKE_PERIOD);
  const side = Math.sin(Math.floor(t / WORKER_BAKE_PERIOD) * 2.39996 + 0.7) >= 0 ? 1 : -1;
  const setOut = workWindow(bt, 2.2, 3.5, 6.4, 7.7);
  const slide = setOut * (workWindow(bt, 3.8, 4.2, 4.45, 4.9) + workWindow(bt, 5, 5.4, 5.65, 6.1));
  const offer = workWindow(bt, 8.4, 9.6, 10.9, 12.1);
  const shift = Math.sin((t * TAU) / 9.3);
  const twist = 0.2 * side * offer;
  // The tray swings with the shoulders about the body's own vertical axis.
  const reach = WORKER_TRAY_MOUNT[2] + 0.1 * setOut + 0.04 * offer + 0.035 * slide;
  out.twist = twist;
  out.lean = 0.2 * setOut + 0.05 * offer;
  out.dip = 0.03 * setOut + 0.006 * offer;
  out.sway = 0.012 * shift * (1 - setOut) * (1 - offer) + 0.018 * side * offer;
  out.toolYaw = twist;
  out.toolX = reach * Math.sin(twist);
  out.toolZ = reach * Math.cos(twist) - WORKER_TRAY_MOUNT[2];
  out.toolY = -0.085 * setOut + 0.03 * offer + (out.breath - 0.5) * 0.006;
  out.toolPitch = 0.09 * setOut + 0.06 * slide;
  out.toolRoll = -0.05 * side * offer;
  // Pick the landing spot before lowering the bread, then find the
  // customer before swinging the full tray round.
  const counter = workWindow(bt, 1.84, 2.59, 6.48, 7.52);
  const customer = workWindow(bt, 7.94, 8.65, 11.12, 12.26);
  out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.3, counter) - 0.08 * customer;
  out.lookYaw = THREE.MathUtils.lerp(out.lookYaw * (1 - counter), 0.21 * side, customer);
  out.offX = out.offY = out.offZ = 0;
}

/** The baker's 12.7 s loop at the street stop, where there is no counter:
 * hold the tray at the chest, turn and hold it out to someone passing with a
 * small nod, draw it back in and tidy the loaves with two little shakes, then
 * offer it the other way, smaller. Feet stay planted; the tray turns with the
 * shoulders about the body's own vertical axis.
 */
export const WORKER_SERVE_PERIOD = 12.7;
function sampleServeLoop(t: number, out: WorkerGesture) {
  const vt = wrapTime(t, WORKER_SERVE_PERIOD);
  const side = Math.sin(Math.floor(t / WORKER_SERVE_PERIOD) * 2.39996 + 0.3) >= 0 ? 1 : -1;
  const offerA = workWindow(vt, 1.6, 2.7, 4.6, 5.7);
  const tidy = workWindow(vt, 6.4, 7.1, 8.8, 9.5);
  const offerB = workWindow(vt, 9.6, 10.5, 11.5, 12.4);
  const offer = offerA + 0.7 * offerB;
  const turn = 0.24 * side * offerA - 0.16 * side * offerB;
  const nod =
    offerA * workWindow(vt, 3, 3.3, 3.5, 3.9) + offerB * workWindow(vt, 10.7, 10.95, 11.1, 11.4);
  const shake =
    tidy * (workWindow(vt, 7.4, 7.55, 7.65, 7.85) - workWindow(vt, 7.9, 8.05, 8.15, 8.35));
  const shift = Math.sin((t * TAU) / 8.7);
  const reach = WORKER_TRAY_MOUNT[2] + 0.14 * offer - 0.04 * tidy;
  out.twist = turn;
  out.toolYaw = turn;
  out.toolX = reach * Math.sin(turn);
  out.toolZ = reach * Math.cos(turn) - WORKER_TRAY_MOUNT[2];
  out.toolY = 0.04 * offer - 0.05 * tidy + (out.breath - 0.5) * 0.006;
  out.toolPitch = 0.12 * offer + 0.05 * tidy;
  out.toolRoll = 0.06 * shake;
  out.lean = 0.07 * offer + 0.1 * tidy + 0.06 * nod;
  out.dip = 0.012 * offer + 0.008 * tidy;
  out.sway = 0.015 * Math.sign(turn) * Math.min(1, offer) + 0.01 * shift * (1 - Math.min(1, offer));
  const first = workWindow(vt, 1.12, 1.84, 4.83, 5.76);
  const second = workWindow(vt, 9.21, 9.82, 11.59, 12.43);
  const loaves = workWindow(vt, 6.02, 6.65, 8.91, 9.39);
  out.lookPitch = out.lookPitch * 0.4 + 0.12 * nod + 0.3 * loaves - 0.04 * offer;
  out.lookYaw =
    side * (0.21 * first - 0.17 * second) + out.lookYaw * (1 - first - second - loaves) * 0.4;
}

/** The courier's 13.3 s check of the empty return cart: lean in with both
 * hands on the near rail and look over the bed, run the right hand along the
 * rail to its end and back, rap it twice, then straighten, dust the hands off
 * at the waist and look along the street. The cart stays empty: this is a
 * check, never an unload (the cart carries no order).
 */
export const WORKER_CARTCHECK_PERIOD = 13.3;
function sampleCartCheckLoop(t: number, out: WorkerGesture) {
  const ct = wrapTime(t, WORKER_CARTCHECK_PERIOD);
  const side = Math.sin(Math.floor(t / WORKER_CARTCHECK_PERIOD) * 2.39996 + 2.6) >= 0 ? 1 : -1;
  const over = workWindow(ct, 0, 0.9, 8.4, 9.4);
  const dust = 1 - over;
  const slide = workWindow(ct, 3, 3.4, 6.2, 6.6);
  const along = Math.sin(THREE.MathUtils.clamp((ct - 3.2) / 3.2, 0, 1) * Math.PI);
  const raps = workWindow(ct, 6.9, 7.05, 7.15, 7.35) + workWindow(ct, 7.5, 7.65, 7.75, 7.95);
  const rub = dust * Math.sin(t * 9) * 0.018;
  out.lean = 0.55 * over + 0.03 * dust;
  out.twist = 0.06 * side * dust;
  out.holdX = dust * -0.15 + rub;
  out.holdY = dust * 0.16;
  out.holdZ = dust * -0.07;
  out.offX = over * -0.2 * slide * along + dust * 0.15 - rub;
  out.offY = over * 0.04 * raps + dust * 0.16;
  out.offZ = dust * -0.07;
  out.lookPitch = 0.3 * over - 0.04 * dust;
  // Sight along the rail just ahead of the sliding hand. Watch the
  // contact point for both knocks before looking back to the street.
  const rail = workWindow(ct, 2.6, 4.18, 4.89, 6.17);
  const street = workWindow(ct, 9.2, 9.95, 12.44, 13.24);
  out.lookYaw = over * (-0.04 - 0.17 * rail) + street * 0.2 * side;
}

/** The shopkeeper's 11.9 s stock count, with the clipboard held close: the
 * board hand low at the ribs, elbow tucked, the board tilted up to the face and
 * the head down over it. The right hand ticks down three lines on the sheet (a
 * stroke along each line, a lift and return to the next), then he looks up and
 * turns toward the shelves with a brief, bent-armed point, comes back and taps
 * twice at an item. Writing offsets are in the clipboard's own frame (x across
 * the sheet, y up it, z off the paper); `hold*` nudges the board hand.
 */
export const WORKER_STOCKTAKE_PERIOD = 11.9;
function sampleStocktakeLoop(t: number, out: WorkerGesture) {
  const st = wrapTime(t, WORKER_STOCKTAKE_PERIOD);
  const side = Math.sin(Math.floor(t / WORKER_STOCKTAKE_PERIOD) * 2.39996 + 1.9) >= 0 ? 1 : -1;
  const write = workWindow(st, 0, 0.45, 5.15, 5.7);
  const lookUp = workWindow(st, 5.5, 6.3, 8.3, 9.1);
  const tick = workWindow(st, 8.9, 9.35, 11.3, 11.85);
  const lineTime = Math.min(st, 5.1) / 1.7;
  const lineIndex = Math.min(2, Math.floor(lineTime));
  const line = lineTime - lineIndex;
  const back = THREE.MathUtils.smoothstep(line, 0.84, 1);
  const across = THREE.MathUtils.smoothstep(line, 0.05, 0.8) - back;
  const scribble = write * (1 - back);
  const taps =
    tick * workWindow(st, 9.6, 9.75, 9.8, 10) + tick * workWindow(st, 10.3, 10.45, 10.5, 10.7);
  out.offX = write * (-0.035 + 0.07 * across) + 0.02 * tick + scribble * 0.004 * Math.sin(t * 11);
  out.offY =
    write * (0.03 - 0.03 * (lineIndex + (lineIndex < 2 ? back : 0))) -
    0.012 * tick +
    scribble * 0.003 * Math.sin(t * 13.7);
  out.offZ =
    write * 0.016 * workWindow(line, 0.78, 0.86, 0.94, 1) +
    0.03 * lookUp +
    tick * (0.014 - 0.014 * taps) +
    // Between the three phases the hand hovers just clear of the sheet.
    0.03 * Math.max(0, 1 - write - tick - lookUp);
  out.point = workWindow(st, 6.2, 6.75, 7.4, 8);
  // Looking up, the board drops a little toward the waist.
  out.holdY = -0.04 * lookUp;
  out.holdZ = -0.02 * lookUp;
  out.twist = 0.1 * side * lookUp;
  out.lean = 0.05 * (write + tick) - 0.02 * lookUp;
  out.sway = out.dip = 0;
  // Follow the three rows, including the quick return to the left margin.
  const row = lineIndex + (lineIndex < 2 ? back : 0);
  out.lookPitch = (0.29 + 0.05 * row) * write + 0.34 * tick - 0.03 * lookUp;
  out.lookYaw =
    0.22 * side * lookUp + (1 - lookUp) * out.lookYaw * 0.3 + write * (across - 0.5) * 0.14;
}

/** The gardener's 12.3 s loop in the bed: three trowel strokes (stab in, lever
 * the soil up, tip it aside), then the free hand pats the soil three times,
 * then a sit back on the heels to look up. The digging spot drifts slowly
 * along the row. Feet stay on their fixed kneeling marks.
 */
export const WORKER_GARDEN_PERIOD = 12.3;
function sampleGardenLoop(t: number, out: WorkerGesture) {
  const gt = wrapTime(t, WORKER_GARDEN_PERIOD);
  const digging = workWindow(gt, 0, 0.35, 6.05, 6.55);
  const s = Math.min(gt, 6.15) / 2.05;
  const stroke = s - Math.floor(s);
  const stab =
    THREE.MathUtils.smoothstep(stroke, 0.04, 0.2) *
    (1 - THREE.MathUtils.smoothstep(stroke, 0.3, 0.52));
  const lever =
    THREE.MathUtils.smoothstep(stroke, 0.3, 0.52) *
    (1 - THREE.MathUtils.smoothstep(stroke, 0.72, 0.96));
  const tip = workWindow(stroke, 0.5, 0.6, 0.68, 0.82);
  const pat = workWindow(gt, 6.6, 7.1, 8.95, 9.45);
  const beat = THREE.MathUtils.clamp((gt - 7.1) / 1.8, 0, 1);
  const patLift = pat * (0.5 + 0.5 * Math.cos(beat * TAU * 3));
  const sitBack = workWindow(gt, 9.4, 10.1, 11.5, 12.2);
  const spot = 0.04 * Math.sin((t * TAU) / (WORKER_GARDEN_PERIOD * 2.6));
  out.toolX = spot;
  // Sitting back lifts the trowel out of the soil and rests it near the knee.
  out.toolY = digging * (-0.03 * stab + 0.07 * lever) + 0.07 * sitBack;
  out.toolZ = digging * (0.025 * stab - 0.045 * lever) - 0.09 * sitBack;
  out.toolPitch = digging * (0.32 * stab - 0.5 * lever) - 0.35 * sitBack;
  out.toolYaw = 0;
  out.toolRoll = digging * 0.5 * tip;
  out.lean = digging * (0.06 * stab - 0.02 * lever) + 0.03 * pat - 0.08 * sitBack;
  out.dip = digging * 0.01 * stab - 0.02 * sitBack;
  out.sway = spot * 0.35 - 0.015 * pat;
  out.twist = -0.08 * pat;
  out.offX = pat * 0.03 + spot * 0.5;
  out.offY = pat * (-0.12 + 0.035 * patLift);
  out.offZ = pat * 0.2;
  out.lookPitch =
    digging * (0.12 + 0.05 * stab) +
    pat * 0.2 -
    sitBack * 0.1 +
    (1 - digging) * out.lookPitch * 0.4;
  out.lookYaw = -0.14 * pat + sitBack * 0.2 * Math.sin(t * 0.37 + 1.1) + digging * out.lookYaw;
}

const consoleSample = createWorkerGesture();
function consoleDwell(t: number, a: number, b: number, ramp = 0.42) {
  return (
    THREE.MathUtils.smoothstep(t, a, a + ramp) * (1 - THREE.MathUtils.smoothstep(t, b - ramp, b))
  );
}
function consoleBeat(seconds: number, sign: number) {
  return seconds * (sign > 0 ? 14 : 17) + sign + 0.94 * Math.sin(seconds * 4.1 + sign);
}

// One short spoken phrase, followed by a shorter readback. Use the age of
// the actual event: a held alarm must never restart a conversation.
function reportPhrase(t: number, reply = false) {
  const start = workWindow(t, 0, 0.063, 0.118, 0.21);
  const stress = workWindow(t, 0.18, 0.285, 0.34, 0.48);
  return reply
    ? 0.75 * start + 0.49 * stress
    : 0.53 * start + 0.93 * stress + 0.61 * workWindow(t, 0.49, 0.56, 0.64, 0.77);
}

// The eyes take the incoming target first. The normal gesture filter lets
// the head and the shoulders follow, while the seat and keybed stay fixed.
export function sampleConsoleGesture(
  seconds: number,
  wing: number,
  out: WorkerGesture,
  watch?: WorkerMotionState['consoleWatch']
) {
  out.point = 0;
  out.holdY = 0;
  out.articulation = 0;
  if (watch && watch.state !== 'ordinary') {
    // Stop keying. Levels looks over first; Packing meets the look, dips
    // once, then checks the floor while Levels reads the instruments.
    // No replay of the exchange while a stop holds or restart is owed.
    const lead = wing > 0;
    const stop = watch.state === 'stop';
    const age = watch.age;
    const start = lead ? 0.53 : 0.95;
    const end = lead ? 2.7 : 2.33;
    const across = stop ? consoleDwell(age, start, end, 0.36) : 0;
    const reply = stop && !lead ? consoleDwell(age, 1.52, 2.05, 0.22) : 0;
    const scan = (age + (stop ? 0 : 3.2)) % 10.6;
    const floor = lead ? consoleDwell(scan, 6, 9.2, 0.64) : consoleDwell(scan, 2.48, 5.7, 0.56);
    const read = lead ? consoleDwell(scan, 3.4, 5.8) : consoleDwell(scan, 6.3, 9.6);
    if (stop) out.articulation = reportPhrase(age - (lead ? 0.72 : 1.61), !lead) * across;
    const turn = wing * (1.02 * floor - 0.96 * across);
    // Let the shoulders catch up after the eyes find their mark.
    const follow = stop ? consoleDwell(age - 0.14, start, end, 0.4) : 0;
    out.workStroke = out.toolX = out.toolY = out.greetingLift = 0;
    out.twist = wing * (0.24 * floor - 0.23 * follow);
    out.sway = wing * (0.037 * follow - 0.043 * floor);
    out.lean = 0.07 * floor + 0.08 * read - 0.026 * (1 - across);
    out.lookYaw = turn - out.twist + 0.055 * Math.sin(2.1 * seconds);
    out.lookPitch = -0.24 * (1 - across - floor) + 0.31 * floor + 0.19 * reply + 0.34 * read;
    return out;
  }
  if (watch?.alarm) {
    const alarm = watch.alarm;
    const a = watch.alarmAge ?? 0;
    const lead = (alarm.wing || 1) === wing;
    // Stop typing, identify the face, confer once and continue monitoring
    // the active transmitter until the real service clears or acknowledges it.
    const confer = consoleDwell(a, lead ? 0.9 : 1.3, lead ? 2.38 : 2.85, 0.36);
    const nod = lead ? 0 : consoleDwell(a, 1.85, 2.38, 0.22);
    const check = consoleDwell((a + (lead ? 0 : 3)) % 8, 5.3, 7.4, 0.46);
    out.articulation = reportPhrase(a - (lead ? 1.18 : 2.04), !lead) * confer;
    const aim = alarm.wing === wing ? 0 : alarm.wing === 0 ? 0.52 : 0.89;
    const turn = -wing * THREE.MathUtils.lerp(aim * (1 - check), 1.03, confer);
    out.workStroke = out.toolX = out.toolY = out.greetingLift = 0;
    // Indicate the instrument once, then withdraw before reading
    // back. A held alarm never performs a second acknowledgement.
    const indicate = lead ? consoleDwell(a, 0.14, 1.39, 0.32) : 0;
    const compare = consoleDwell((a + (lead ? 0 : 3)) % 8, 5.54, 7.16, 0.39);
    out.point = indicate * (alarm.upper ? 1 : 0.66);
    out.twist = turn * 0.24 - wing * 0.064 * indicate;
    out.sway = turn * 0.041 - wing * 0.028 * indicate;
    out.lean = 0.068 + 0.036 * (1 - confer) - 0.062 * check + 0.043 * indicate;
    out.lookYaw = turn - out.twist;
    out.lookPitch =
      (alarm.upper ? -0.28 : 0.23) * (1 - confer - check) +
      0.16 * nod +
      (alarm.upper ? 0.19 : -0.21) * compare;
    return out;
  }
  const t = (seconds * (wing > 0 ? 1 : 0.87) + (wing > 0 ? 0 : 4.1)) % 12;
  const keys = consoleDwell(t, 0, 3.5) + consoleDwell(t, 6, 8.75);
  const across = consoleDwell(t, 4.4, 6.3),
    floor = consoleDwell(t, 9.4, 11.9);
  const up = consoleDwell(t, 3.15, 4.68);
  const check = consoleDwell(t, 1.3, 2.28, 0.25) + consoleDwell(t, 7.3, 8.08, 0.22);
  // Finish the keystroke after looking up; return eyes to the keys before
  // the hands start again. The body stays leaned in throughout the check.
  const typing = keys * (1 - consoleDwell(t, 1.48, 2.49, 0.19) - consoleDwell(t, 7.48, 8.21, 0.17));
  const nod = consoleDwell(t, 5.05, 5.58, 0.22);
  const turn = wing * (floor * 1.02 - across * 0.88);
  out.workStroke = typing;
  // No handheld prop at the desk: its two travel channels carry key depression.
  out.toolX = typing * (0.5 - 0.5 * Math.cos(consoleBeat(seconds, 1)));
  out.toolY = typing * (0.5 - 0.5 * Math.cos(consoleBeat(seconds, -1)));
  const shoulderAcross = consoleDwell(t, 4.53, 6.43);
  const shoulderFloor = consoleDwell(t, 9.52, 12);
  out.twist = 0.24 * wing * (shoulderFloor * 1.02 - shoulderAcross * 0.88);
  out.lean = 0.1 * keys + 0.071 * shoulderFloor - 0.026 * up;
  out.sway = wing * (0.037 * shoulderAcross - 0.043 * shoulderFloor);
  // Read the display in two fixations, then drop to the next line.
  // The gaze filter leads the slower head through each small saccade.
  const secondColumn = consoleDwell(t, 1.77, 2.26, 0.085) + consoleDwell(t, 7.66, 8.06, 0.085);
  out.lookYaw =
    turn -
    out.twist +
    0.043 * Math.sin(seconds * 2.4) +
    wing * (0.153 * secondColumn - 0.071 * check);
  out.lookPitch =
    0.3 * keys - 0.34 * check + 0.33 * floor - 0.32 * up + 0.13 * nod + 0.042 * secondColumn;
  out.greetingLift = 0.65 * consoleDwell(t, 4.74, 6.11, 0.37);
  if (watch?.reporter && watch.age < 6.4) {
    // Find the reading, catch the other's eye and point back at the display.
    // The reply is a nod, never a control action.
    const a = watch.age;
    const reporting = wing === watch.reporter;
    const exchange = reporting ? consoleDwell(a, 0.44, 1.68) : consoleDwell(a, 0.91, 3.36);
    const reply = reporting ? 0 : consoleDwell(a, 2.22, 2.8, 0.23);
    const verify = reporting ? consoleDwell(a, 3.44, 5.1) : consoleDwell(a, 3.62, 5.9);
    const weight = workWindow(a, 0, 0.25, 5.7, 6.4);
    const bearing = wing * ((reporting ? 0.86 * verify : 0) - 1.02 * exchange);
    out.articulation = reportPhrase(a - (reporting ? 0.68 : 2.21), !reporting) * exchange;
    out.point = reporting ? workWindow(a, 1.23, 1.84, 2.63, 3.28) : 0;
    out.toolX *= 1 - weight;
    out.toolY *= 1 - weight;
    out.workStroke *= 1 - weight;
    out.greetingLift *= 1 - weight;
    out.twist = THREE.MathUtils.lerp(out.twist, bearing * 0.23, weight);
    out.sway = THREE.MathUtils.lerp(out.sway, -bearing * 0.038, weight);
    out.lean = THREE.MathUtils.lerp(out.lean, 0.055 + out.point * 0.045, weight);
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, bearing * 0.77, weight);
    out.lookPitch = THREE.MathUtils.lerp(
      out.lookPitch,
      0.19 * reply + (reporting ? 0.29 : -0.26) * verify,
      weight
    );
  } else if (watch && !watch.reporter && watch.handoverMinute != null && watch.handoverMinute < 5) {
    // Five plant minutes, ten seconds at standard pace. The outgoing lead
    // offers the floor with an open hand. Both check the centre board, then
    // the listener reads back and takes the keys before the lead returns.
    const a = watch.handoverMinute;
    const lead = wing === watch.handoverLead;
    const weight = workWindow(a, 0, 0.29, lead ? 4.54 : 4.08, lead ? 5 : 4.52);
    const first = consoleDwell(a, lead ? 0.12 : 0.48, lead ? 1.62 : 1.94, 0.29);
    const second = consoleDwell(a, lead ? 2.94 : 2.61, lead ? 4.56 : 4.06, 0.32);
    const board = consoleDwell(a, 1.46, 3.12, 0.41);
    const listen = lead ? second : first;
    out.articulation = reportPhrase(2 * (a - (lead ? 0.57 : 3.08))) * (lead ? first : second);
    const dip = lead ? consoleDwell(a, 3.56, 3.92, 0.15) : consoleDwell(a, 1.07, 1.41, 0.14);
    const bearing = -wing * (0.99 * (first + second) + 0.51 * board);
    out.holdY = lead
      ? workWindow(a, 0.51, 0.91, 1.34, 1.79)
      : workWindow(a, 2.91, 3.19, 3.43, 3.89);
    out.workStroke *= 1 - weight;
    out.toolX *= 1 - weight;
    out.toolY *= 1 - weight;
    out.twist = THREE.MathUtils.lerp(out.twist, 0.25 * bearing, weight);
    out.sway = THREE.MathUtils.lerp(out.sway, wing * (0.04 * listen - 0.024 * out.holdY), weight);
    out.lean = THREE.MathUtils.lerp(out.lean, 0.09 * board - 0.035 * listen, weight);
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, 0.75 * bearing, weight);
    out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.17 * dip - 0.08 * board, weight);
    out.greetingLift = THREE.MathUtils.lerp(out.greetingLift, 0.57 * second, weight);
    if (!lead && a > 4) {
      const take = workWindow(a, 4.03, 4.34, 4.64, 5);
      out.workStroke = THREE.MathUtils.lerp(out.workStroke, 1, take);
      out.lookYaw *= 1 - take;
      out.twist *= 1 - take;
      out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.28, take);
      out.toolX = THREE.MathUtils.lerp(
        out.toolX,
        0.5 - 0.5 * Math.cos(consoleBeat(seconds, 1)),
        take
      );
      out.toolY = THREE.MathUtils.lerp(
        out.toolY,
        0.5 - 0.5 * Math.cos(consoleBeat(seconds, -1)),
        take
      );
    }
  } else if (watch?.service && !watch.reporter && watch.service !== 'returned_to_service') {
    // One exchange per change of service phase, then watch the line.
    const a = watch.serviceAge ?? 0;
    const verify = watch.service === 'verification';
    const lead = watch.serviceWing ? wing === watch.serviceWing : wing > 0 !== verify;
    const turn = consoleDwell(a, lead ? 0.2 : 0.72, lead ? 2.32 : 2.85, 0.35);
    const nod = lead ? 0 : consoleDwell(a, 1.4, 1.98, 0.21);
    out.articulation = reportPhrase(a - (lead ? 0.51 : 1.52), !lead) * turn;
    const floor = consoleDwell(a % 9, 3.1, verify ? 7.4 : 5.1);
    const monitor =
      watch.serviceWing === 0
        ? -wing * 0.54
        : watch.serviceWing && watch.serviceWing !== wing
          ? -wing * 0.88
          : 0;
    out.lookYaw = -wing * 0.79 * turn + wing * 0.31 * floor + monitor * (1 - turn) * (1 - floor);
    out.twist = out.lookYaw * 0.32;
    out.lookPitch = 0.18 * nod + 0.27 * floor - 0.12 * (1 - turn);
    out.lean = 0.083 * floor - 0.029 * turn;
    out.workStroke = out.point = out.toolX = out.toolY = 0;
  }
  return out;
}

// Observe from the marked post. The order controls attention only;
// the technician never authorises a restart or advances the repair.
export function sampleInspectionGesture(
  out: WorkerGesture,
  phase: NonNullable<WorkerMotionState['inspection']>,
  seconds: number
) {
  if (phase === 'returned_to_service') return out;
  const t = seconds % 8;
  const verify = phase === 'verification';
  const waiting =
    phase === 'awaiting_parts' || phase === 'ready_to_restart' || phase === 'restart_requested';
  const check =
    workWindow(t, 0.65, 1.21, 2.76, 3.25) + (verify ? workWindow(t, 4.05, 4.53, 5.65, 6.24) : 0);
  const glance = workWindow(t, 3.4, 3.94, 4.48, 5.22);
  out.lookYaw =
    (waiting ? 0.59 : 0.37) * glance - (phase === 'repairing' ? 0.42 : 0.21) * (1 - check);
  out.lookPitch = (waiting ? 0.035 : 0.38) * check - 0.11 * (1 - check);
  out.twist = out.lookYaw * 0.33;
  // Verification is a second reading. Shift weight only after the head
  // settles, then look back up before leaving the instrument.
  const settle = workWindow(t, 1.12, 1.66, 2.43, 3.02);
  const recheck = verify ? workWindow(t, 4.47, 4.96, 5.53, 6.03) : 0;
  out.lean = waiting ? 0 : 0.094 * check;
  out.sway = waiting ? 0 : 0.042 * settle - 0.038 * recheck;
  out.lookYaw += recheck * 0.16;
  out.lookPitch += 0.083 * recheck;
  out.dip = waiting ? 0 : 0.024 * settle;
  if (phase === 'repairing') {
    // Compare two entries on the handheld, then look back at the
    // equipment. The work order, not this gesture, advances the repair.
    const first = workWindow(t, 0.86, 1.34, 1.49, 1.81);
    const second = workWindow(t, 1.97, 2.41, 2.61, 2.95);
    const effort = first + 0.83 * second;
    out.workStroke = effort;
    out.lean += 0.043 * effort;
    out.twist -= 0.115 * effort;
    out.dip += 0.018 * effort;
    out.lookPitch += 0.066 * effort;
  } else if (phase === 'diagnosed' || verify) out.workStroke *= check;
  out.workCheck = waiting ? 0 : check;
  if (waiting) {
    out.workStroke = out.point = 0;
    // A parts hold looks down the aisle. Once the restart has been
    // requested, follow the machine instead. Neither pose operates it.
    const aisle = phase === 'awaiting_parts';
    const observe = workWindow(t, 0.32, 1.19, 5.94, 6.89);
    const follow = workWindow(t, 2.25, 3.14, 4.46, 5.42);
    out.lookYaw += observe * (aisle ? 0.49 : -0.23) - follow * (aisle ? 0.17 : 0.38);
    out.twist += observe * (aisle ? 0.16 : -0.086);
    out.lookPitch += aisle ? -0.083 * follow : 0.14 * follow;
    out.idleSettle = (aisle ? 0.017 : -0.012) * workWindow(t, 1.3, 2.12, 5.03, 6.55);
    if (phase === 'restart_requested') out.lean = 0.065 * follow;
  }
  return out;
}

const GESTURE_CHANNELS = Object.keys(createWorkerGesture()) as Array<keyof WorkerGesture>;
/** One eased sample drives both the pose and held prop. Paused semantic changes
 * snap to their deterministic target without advancing an animation clock.
 * Working if task/greeting transitions soften while palms and props stay coupled.
 */
export function easeWorkerGesture(
  out: WorkerGesture,
  target: WorkerGesture,
  delta: number,
  immediate = false
) {
  const amount = immediate
    ? 1
    : 1 - Math.exp(-12 * (Number.isFinite(delta) ? Math.max(0, delta) : 0));
  for (const key of GESTURE_CHANNELS) {
    const value = Number.isFinite(target[key]) ? target[key] : 0;
    out[key] = THREE.MathUtils.lerp(out[key], value, amount);
  }
  return out;
}

/** Read, dip, recover and release. One answer per encounter, even if
 * two people stand together for a long time. Kept off the prop channels. */
export function sampleRecognition(seconds: number, yaw: number, pitch: number, out: WorkerGesture) {
  const t = Number.isFinite(seconds) ? seconds : 0;
  const hold =
    THREE.MathUtils.smoothstep(t, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(t, 1.05, 1.8));
  if (!hold) return 0;
  const dip =
    THREE.MathUtils.smoothstep(t, 0.16, 0.36) * (1 - THREE.MathUtils.smoothstep(t, 0.36, 0.64));
  const rebound =
    THREE.MathUtils.smoothstep(t, 0.41, 0.63) * (1 - THREE.MathUtils.smoothstep(t, 0.63, 0.92));
  out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, THREE.MathUtils.clamp(yaw, -0.58, 0.58), hold);
  out.lookPitch =
    THREE.MathUtils.lerp(out.lookPitch, THREE.MathUtils.clamp(pitch, -0.26, 0.26), hold) +
    0.141 * dip -
    0.043 * rebound;
  return (
    0.76 *
    THREE.MathUtils.smoothstep(t, 0.08, 0.34) *
    (1 - THREE.MathUtils.smoothstep(t, 0.85, 1.59))
  );
}

export const WALK_VISITOR = '@first-person';
const meet = visualTerm('journeyHello');

/** Only a real greeting, with the visitor in a comfortable eyeline.
 * Empty hands may wave; a passenger, pedestrian or chair user can nod
 * without interrupting the mechanical task of moving or holding a prop. */
export function acknowledgeVisitor(
  motion: WorkerMotionState,
  root: THREE.Object3D,
  height: number,
  visitor: THREE.Vector3
) {
  if (
    !meet.value ||
    !motion.enabled ||
    motion.drive ||
    motion.cartGrip ||
    motion.briefing ||
    motion.activity === 'working' ||
    (motion.cycling && motion.mobility !== 'wheelchair')
  )
    return false;
  const dx = visitor.x - root.position.x,
    dz = visitor.z - root.position.z;
  const distance = Math.hypot(dx, dz);
  const theta = Math.atan2(dx, dz) - root.rotation.y;
  const angle = Math.atan2(Math.sin(theta), Math.cos(theta));
  if (
    distance < 0.25 ||
    distance > 4.2 ||
    Math.abs(angle) > 1.48 ||
    !Number.isFinite(distance + angle + visitor.y)
  )
    return false;
  const seated =
    motion.seated || motion.mobility === 'wheelchair' || (motion.seat?.support ?? 0) > 0.6;
  const eye = root.position.y + height * (seated ? 1.19 : 1.59);
  if (Math.abs(eye - visitor.y) > 1.5) return false;
  motion.encounterId = WALK_VISITOR;
  motion.attentionYaw = THREE.MathUtils.clamp(angle, -0.88, 0.88);
  motion.encounterPitch = THREE.MathUtils.clamp(Math.atan2(eye - visitor.y, distance), -0.44, 0.44);
  motion.walkingAside = undefined;
  return true;
}

export function visitorGreeting(
  t: number,
  motion: WorkerMotionState,
  freeHand: boolean,
  out: WorkerGesture
) {
  // Glance up, acknowledge, then look away without a wave on loop.
  const nod = workWindow(t, 0.2, 0.4, 0.46, 0.72) - 0.22 * workWindow(t, 0.48, 0.71, 0.79, 1.02);
  const look = workWindow(t, 0, 0.26, 2.4, 3.46);
  out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, motion.attentionYaw ?? 0, look);
  out.lookPitch =
    THREE.MathUtils.lerp(out.lookPitch, motion.encounterPitch ?? 0, look) + 0.127 * nod;
  if (
    freeHand &&
    motion.activity === 'idle' &&
    !motion.mobility &&
    !motion.seat &&
    !motion.seated
  ) {
    sampleWorkerGreeting(t - 0.18, out);
    out.idleSettle += 0.021 * look;
  }
  return 0.78 * workWindow(t, 0.1, 0.46, 1.24, 2.1);
}

/** One hello per arrival, with a quiet hand-down dwell while the neighbour stays.
 * Working if the wave ends after 2.1 seconds and never repeats on its own clock.
 */
export function sampleWorkerGreeting(seconds: number, out: WorkerGesture) {
  const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  out.greetingLift =
    THREE.MathUtils.smoothstep(t, 0, 0.45) * (1 - THREE.MathUtils.smoothstep(t, 1.65, 2.1));
  out.greetingWave = Math.sin(t * 8) * 0.18 * out.greetingLift;
  return out;
}

/** Bounded, staggered gestures, with no world-clock or per-frame allocations.
 * Working if tools follow the same sampled offset as palms and feet stay planted.
 */
export function sampleWorkerGesture(
  kind: WorkerWorkAction | WorkerWorkVariant | 'rest' | 'idle' | 'greet' | 'briefing',
  seconds: number,
  out: WorkerGesture
) {
  const t = Number.isFinite(seconds) ? seconds : 0;
  const tempo = t + Math.sin(t * 0.41) * 0.18;
  out.breath = Math.sin(t * (kind === 'rest' ? (Math.PI * 2) / 6.8 : 1.45)) * 0.5 + 0.5;
  out.articulation = 0;
  out.greetingLift = 0;
  out.greetingWave = 0;
  if (kind === 'greet') sampleWorkerGreeting(t, out);
  // Two small changes of standing posture, each with a held position and quiet
  // dwell. Work and seated poses keep their own incoming posture.
  // Working if waiting people gently settle, with stationary boots and no accumulated lean.
  const idleTime = ((t % 19.7) + 19.7) % 19.7;
  const settleLeft =
    THREE.MathUtils.smoothstep(idleTime, 1.4, 3.1) *
    (1 - THREE.MathUtils.smoothstep(idleTime, 5.5, 7.2));
  const settleRight =
    THREE.MathUtils.smoothstep(idleTime, 10.5, 12.2) *
    (1 - THREE.MathUtils.smoothstep(idleTime, 14.3, 15.7));
  out.idleSettle =
    kind === 'idle' || kind === 'greet' ? 0.018 * (settleLeft - settleRight * 0.65) : 0;
  // Held-prop work (bake, garden) is written by its own loop below.
  out.toolY = 0;
  out.toolZ = 0;
  // A glance has a quiet dwell and a smooth return, rather than continuous
  // clockwork nodding. The shared time already carries each person's phase.
  // Working if head gestures pause and seated/tool contact stays unchanged.
  const glanceTime = ((t % 16.9) + 16.9) % 16.9;
  const left =
    THREE.MathUtils.smoothstep(glanceTime, 1.1, 1.9) *
    (1 - THREE.MathUtils.smoothstep(glanceTime, 3.2, 4.15));
  const right =
    THREE.MathUtils.smoothstep(glanceTime, 8.8, 9.6) *
    (1 - THREE.MathUtils.smoothstep(glanceTime, 11.4, 12.5));
  const glance = left + right;
  out.lookYaw = (left - right * 0.82) * (kind === 'garden' ? 0.05 : 0.22);
  out.lookPitch = (left * 0.7 - right) * (kind === 'garden' ? 0.07 : 0.035);
  // Work attention has its own direction; walking/rest use the unmodified glance.
  // Working if inspectors read their held work, gardeners look into the bed,
  // and radio users remain forward-facing without changing hand/boot targets.
  const attentionPitch =
    kind === 'inspect' || kind === 'sample'
      ? 0.16
      : kind === 'repair'
        ? 0.12
        : kind === 'garden'
          ? 0.12
          : kind === 'bake'
            ? 0.1
            : kind === 'operate' || kind === 'supervise'
              ? 0.06
              : 0;
  if (attentionPitch > 0) {
    out.lookYaw *= 0.35;
    out.lookPitch = attentionPitch * (1 - glance * 0.45) + out.lookPitch * 0.4;
  }
  if (kind === 'radio') {
    out.lookYaw *= 0.3;
    out.lookPitch *= 0.4;
  }
  // A hand settles once, holds, then returns. The other hand answers much later.
  // Working if seated people have long quiet dwells rather than repeated fidgeting.
  const restTime = ((t % 31.7) + 31.7) % 31.7;
  const restLeft =
    THREE.MathUtils.smoothstep(restTime, 4, 5.8) *
    (1 - THREE.MathUtils.smoothstep(restTime, 8.1, 10.2));
  const restRight =
    THREE.MathUtils.smoothstep(restTime, 20.5, 22.1) *
    (1 - THREE.MathUtils.smoothstep(restTime, 24, 25.9));
  out.restReach = kind === 'rest' ? restLeft * 0.075 - restRight * 0.055 : 0;
  // A small repeated stroke within a slower attention cycle leaves natural pauses.
  const workTime = ((t % 9.8) + 9.8) % 9.8;
  const attention =
    THREE.MathUtils.smoothstep(workTime, 0.3, 0.9) *
    (1 - THREE.MathUtils.smoothstep(workTime, 5.2, 6));
  // Roles share the established quiet dwell, with different measured rhythms.
  // Working if reading/supervision stay restrained and sampling never looks like wrench turning.
  const strokeRate =
    kind === 'repair'
      ? 2.3
      : kind === 'sample'
        ? 1.65
        : kind === 'inspect'
          ? 1.1
          : kind === 'supervise'
            ? 0.9
            : 2;
  const strokeRange =
    kind === 'inspect' ? 0.45 : kind === 'supervise' ? 0.4 : kind === 'operate' ? 0.7 : 1;
  const checkRate =
    kind === 'sample' ? 0.75 : kind === 'supervise' ? 0.65 : kind === 'repair' ? 0.9 : 1.15;
  out.workStroke = Math.sin(t * strokeRate) * attention * strokeRange;
  out.workCheck = attention === 0 ? 0 : Math.sin(t * checkRate) * attention;
  // Locate the work before the first stroke. A repair stays on the
  // fastening; inspection and sampling return to the result after the hand stops.
  if (kind === 'repair' || kind === 'inspect' || kind === 'sample') {
    const focus = workWindow(workTime, 0, 0.29, 5.63, 6.29);
    const result = kind === 'repair' ? 0 : workWindow(workTime, 5.77, 6.24, 7.15, 7.78);
    const read = kind === 'inspect' ? workWindow(workTime, 1.17, 2.74, 3.18, 3.52) : 0;
    out.lookYaw = THREE.MathUtils.lerp(out.lookYaw, 0.17 - 0.12 * read, Math.max(focus, result));
    out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, attentionPitch + 0.09, focus);
    out.lookPitch = THREE.MathUtils.lerp(out.lookPitch, 0.31, result);
    if (kind === 'inspect') {
      // Sight along the machine, lean in to read, then compare.
      const sight = workWindow(workTime, 0.16, 0.62, 0.88, 1.49);
      const confirm = workWindow(workTime, 6.12, 6.38, 6.49, 6.87);
      out.twist += 0.11 * sight - 0.063 * read;
      out.sway += 0.039 * sight - 0.031 * read;
      out.lean += 0.069 * read - 0.019 * result;
      out.lookPitch += 0.093 * confirm - 0.075 * sight;
      out.lookYaw += 0.19 * sight - 0.13 * result;
    }
  }
  // One attentive dip and two held glances, phased by the existing body clock.
  // Working if listeners have quiet dwells, planted feet and no work/wave cue.
  if (kind === 'briefing') {
    const briefingTime = ((t % 18.4) + 18.4) % 18.4;
    const near =
      THREE.MathUtils.smoothstep(briefingTime, 0.9, 1.8) *
      (1 - THREE.MathUtils.smoothstep(briefingTime, 4.8, 5.7));
    const far =
      THREE.MathUtils.smoothstep(briefingTime, 9.7, 10.6) *
      (1 - THREE.MathUtils.smoothstep(briefingTime, 12.7, 13.6));
    const dip =
      THREE.MathUtils.smoothstep(briefingTime, 2.25, 2.75) *
      (1 - THREE.MathUtils.smoothstep(briefingTime, 3.05, 3.8));
    out.lookYaw = near * 0.13 - far * 0.09;
    out.lookPitch = 0.018 + dip * 0.085 + far * 0.025;
    out.idleSettle = near * 0.006 - far * 0.004;
    out.workStroke = 0;
    out.workCheck = 0;
  }
  out.toolX = out.toolPitch = out.toolYaw = out.toolRoll = 0;
  out.lean = out.twist = out.sway = out.dip = 0;
  out.offX = out.offY = out.offZ = 0;
  out.holdX = out.holdY = out.holdZ = 0;
  out.point = 0;
  if (kind === 'bake') sampleBakeLoop(tempo, out);
  else if (kind === 'serve') sampleServeLoop(tempo, out);
  else if (kind === 'garden') sampleGardenLoop(tempo, out);
  else if (kind === 'stocktake') sampleStocktakeLoop(tempo, out);
  else if (kind === 'cartcheck') sampleCartCheckLoop(tempo, out);
  return out;
}

/**
 * The Quaternius rig has independent root-mounted foot targets. Rotating only
 * the thighs leaves the boots on the standing mark. Pose both chains and feet,
 * in model coordinates, so a parent rotation still makes the person face +Z.
 * All temporary vectors are per instance and reused; shared geometry is untouched.
 */
export function createSeatedWorkerPose(
  model: THREE.Object3D,
  heightScale = 1,
  bodyScale = 1,
  referenceClip?: THREE.AnimationClip,
  handheldTool: ToolType = 'none',
  ridesShuttle = false,
  /** How far a coat's skirt stands off the thighs of its wearer, sitting, metres. */
  skirt = 0
) {
  const names = [
    'Body',
    'Hips',
    'Abdomen',
    'Chest',
    'Head',
    'WristL',
    'WristR',
    'UpperLegL',
    'LowerLegL',
    'FootL',
    'UpperLegR',
    'LowerLegR',
    'FootR',
    'UpperArmL',
    'LowerArmL',
    'UpperArmR',
    'LowerArmR',
  ];
  const bones = new Map(names.map((name) => [name, model.getObjectByName(name)]));
  const saved = [...bones.values()]
    .filter((bone): bone is THREE.Object3D => !!bone)
    .map((bone) => ({
      bone,
      position: bone.position.clone(),
      quaternion: bone.quaternion.clone(),
      scale: bone.scale.clone(),
    }));
  const dutyRest = saved.map((entry) => ({
    bone: entry.bone,
    position: entry.position.clone(),
    quaternion: entry.quaternion.clone(),
    scale: entry.scale.clone(),
  }));
  let applied = false;
  let gardenStance = false;
  let gardenAmount = 0;
  const paperHinge = new THREE.Matrix4();
  const paperEdge = new THREE.Vector3();
  const restingWrist = new THREE.Vector3();
  const restingWristRotation = new THREE.Quaternion();
  const inverse = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const parentInverse = new THREE.Matrix4();
  const deltaRotation = new THREE.Quaternion();
  const scale = Number.isFinite(heightScale) && heightScale > 0 ? heightScale : 1;
  const widthScale = Number.isFinite(bodyScale) && bodyScale > 0 ? bodyScale : 1;
  const supportedPalm = isWorkerHandheldTool(handheldTool) ? workerPalmInWrist(model) : null;
  // Both delivered rigs have a wrist-local -Z palm, opposite the knuckles.
  const supportedFrame = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, -1, 0)
  );
  const supportedRotation = new THREE.Quaternion().setFromRotationMatrix(supportedFrame),
    supportedLocal = new THREE.Matrix4(),
    supportedScale = new THREE.Vector3(),
    supportedOffset = new THREE.Vector3();
  const pelvisHeight = (WORKER_SEAT_HEIGHT + WORKER_SEAT_PELVIS_OFFSET) / scale;
  // Palm centres in each wrist's own frame (the distal-finger overlay never
  // moves Middle1/Middle2), so an absolute hand orientation can put the palm,
  // not the wrist joint, on a held prop's grip.
  model.updateWorldMatrix(true, true);
  const palmInWrist = ['L', 'R'].map((side) => {
    const wrist = model.getObjectByName(`Wrist${side}`),
      first = model.getObjectByName(`Middle1${side}`),
      second = model.getObjectByName(`Middle2${side}`);
    if (!wrist || !first || !second) return null;
    return wrist.worldToLocal(
      first
        .getWorldPosition(new THREE.Vector3())
        .lerp(second.getWorldPosition(new THREE.Vector3()), 0.5)
    );
  });
  // The clipboard's frame on the left wrist, for the writing hand.
  const boardMount =
    handheldTool === 'clipboard' ? createWorkerHandheldMount(model, 'clipboard') : null;
  const boardPosition = boardMount ? new THREE.Vector3(...boardMount.position) : null;
  const boardRotation = boardMount
    ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...boardMount.rotation))
    : null;
  const boardScale = boardMount?.scale[0] ?? 1;
  /** C5: the pen's nib and its way up, in the model's frame, as the right hand has it. */
  const penAt = new THREE.Vector3(),
    penUp = new THREE.Vector3(),
    penLong = new THREE.Vector3(0, 1, 0);
  const penHand = ['Index4R', 'Thumb3R', 'Index2R', 'Thumb2R'].map((name) =>
    model.getObjectByName(name)
  );
  /** Between the tips of finger and thumb, and up over the root of the finger. */
  function placePen() {
    const [index, thumb, root, web] = penHand;
    if (!index || !thumb || !root || !web) return false;
    modelPosition(index, penAt).lerp(modelPosition(thumb, p), 0.45);
    modelPosition(root, penUp).lerp(modelPosition(web, p), 0.35).sub(penAt).normalize();
    penAt.addScaledVector(penUp, -0.046 / scale);
    return true;
  }
  /** C5: the page in the model's frame while `writeOnPage` has the pen. */
  let pageFrame: THREE.Matrix4 | null = null;
  const boardRotationInverse = boardRotation ? boardRotation.clone().invert() : null;
  const boardNormal = new THREE.Vector3(),
    boardUp = new THREE.Vector3(),
    boardSide = new THREE.Vector3(),
    boardHand = new THREE.Quaternion();
  // Rigid pad vertices in distal-bone space, measured on this person's
  // hand. The exported Index4 joint itself stops well short of the skin.
  const tracingTip = boardMount || ridesShuttle ? model.getObjectByName('Index4R') : undefined;
  const pad: THREE.Vector3[] = [];
  const writingKnuckles = [model.getObjectByName('Middle1R'), model.getObjectByName('Middle2R')];
  const leftKnuckles = [model.getObjectByName('Middle1L'), model.getObjectByName('Middle2L')];
  const gripPalm = new THREE.Vector3(),
    gripFingers = new THREE.Vector3(),
    gripNormal = new THREE.Vector3(),
    gripSide = new THREE.Vector3(),
    gripBasis = new THREE.Matrix4(),
    gripRotation = new THREE.Quaternion(),
    spine = new THREE.Vector3(),
    xAxis = new THREE.Vector3(1, 0, 0);
  const kneeHeight = 0.46 / scale;

  function modelPosition(bone: THREE.Object3D, target: THREE.Vector3) {
    return bone.getWorldPosition(target).applyMatrix4(inverse);
  }
  function setPosition(bone: THREE.Object3D, point: THREE.Vector3) {
    point.applyMatrix4(model.matrixWorld);
    if (bone.parent) bone.parent.worldToLocal(point);
    bone.position.copy(point);
    bone.updateWorldMatrix(false, true);
  }
  function aim(bone: THREE.Object3D, child: THREE.Object3D | undefined, direction: THREE.Vector3) {
    // Solve in the bone parent's coordinates, preserving nonuniform person scale.
    if (child)
      from.copy(child.position).multiply(bone.scale).applyQuaternion(bone.quaternion).normalize();
    else from.set(0, 1, 0).applyQuaternion(bone.quaternion).normalize();
    to.copy(direction).transformDirection(model.matrixWorld);
    if (bone.parent) {
      parentInverse.copy(bone.parent.matrixWorld).invert();
      to.transformDirection(parentInverse);
    }
    deltaRotation.setFromUnitVectors(from, to);
    bone.quaternion.premultiply(deltaRotation);
    bone.updateWorldMatrix(false, true);
  }
  const direction = new THREE.Vector3();
  const sides = ['L', 'R'] as const;
  const armBefore = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const armOf = (side: 'L' | 'R') =>
    [`UpperArm${side}`, `LowerArm${side}`, `Wrist${side}`].map((name) => bones.get(name));
  const armBones = { L: armOf('L'), R: armOf('R') };
  const shinLengths = [0.43, 0.43];
  const upperPoint = new THREE.Vector3();
  const endPoint = new THREE.Vector3();
  const kneePoint = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const target = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const feet = [new THREE.Vector3(), new THREE.Vector3()];
  const palmLengths = [0.09, 0.09];
  const lengths = { legL: [0, 0], legR: [0, 0], armL: [0, 0], armR: [0, 0] };
  const standingLegLengths = [
    [0, 0],
    [0, 0],
  ];

  const incomingFeet = [new THREE.Vector3(), new THREE.Vector3()];

  const seatedFeet = [new THREE.Vector3(), new THREE.Vector3()];
  const referenceFeet = [new THREE.Vector3(), new THREE.Vector3()];
  const referenceFootRotation = [new THREE.Quaternion(), new THREE.Quaternion()];
  const referenceFootScale = [new THREE.Vector3(), new THREE.Vector3()];
  const incomingFootRotation = [new THREE.Quaternion(), new THREE.Quaternion()];
  const seatedFootRotation = [new THREE.Quaternion(), new THREE.Quaternion()];
  const incomingFootScale = [new THREE.Vector3(), new THREE.Vector3()];
  const seatedFootScale = [new THREE.Vector3(), new THREE.Vector3()];
  const incomingPoles = [new THREE.Vector3(), new THREE.Vector3()];
  const footMatrix = new THREE.Matrix4(),
    footLocal = new THREE.Matrix4();
  const poseQuaternion = new THREE.Quaternion(),
    footQuaternion = new THREE.Quaternion();
  const footScale = new THREE.Vector3(),
    seatHips = new THREE.Vector3();
  model.updateWorldMatrix(true, true);
  inverse.copy(model.matrixWorld).invert();
  let standingHeight = bones.get('Hips') ? modelPosition(bones.get('Hips')!, p).y : 0.9 / scale;
  // Bound each real boot in its Foot bind frame once. A tilted toe can be
  // below the floor even when its ankle clears the planned lift arc.
  const soleBoxes = [new THREE.Box3(), new THREE.Box3()];
  // Bake each boot's skin weights and inverse bind poses once. A bounding
  // box invents a low corner under a rounded toe, lifting a tipped shoe
  // up to 15 mm. The support query needs only the Y rows of two bones.
  const bindPoints: number[][] = [[], []];
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    if (tracingTip && mesh.parent?.name.includes('Worker_Body')) {
      const joint = mesh.skeleton.bones.indexOf(tracingTip as THREE.Bone);
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
      if (joint >= 0 && skinIndex && skinWeight) {
        for (let i = 0; i < position.count; i++)
          for (let k = 0; k < 4; k++)
            if (skinIndex.getComponent(i, k) === joint && skinWeight.getComponent(i, k) > 0.9999) {
              pad.push(
                new THREE.Vector3()
                  .fromBufferAttribute(position, i)
                  .applyMatrix4(mesh.bindMatrix)
                  .applyMatrix4(mesh.skeleton.boneInverses[joint])
              );
              break;
            }
      }
    }
    if (!mesh.parent?.name.includes('Worker_Feet')) return;
    const position = mesh.geometry.attributes.position,
      indices = mesh.geometry.attributes.skinIndex,
      weights = mesh.geometry.attributes.skinWeight;
    if (!indices || !weights) return;
    for (let side = 0; side < 2; side++) {
      const foot = bones.get(`Foot${sides[side]}`),
        joint = mesh.skeleton.bones.indexOf(foot as THREE.Bone),
        calfJoint = mesh.skeleton.bones.indexOf(bones.get(`LowerLeg${sides[side]}`) as THREE.Bone);
      if (joint < 0) continue;
      const points = bindPoints[side];
      for (let vertex = 0; vertex < position.count; vertex++) {
        let footWeight = 0,
          calfWeight = 0;
        for (let k = 0; k < 4; k++) {
          const index = indices.getComponent(vertex, k);
          if (index === joint) footWeight += weights.getComponent(vertex, k);
          if (index === calfJoint) calfWeight += weights.getComponent(vertex, k);
        }
        if (footWeight <= 0.001) continue;
        q.fromBufferAttribute(position, vertex).applyMatrix4(mesh.bindMatrix);
        p.copy(q).applyMatrix4(mesh.skeleton.boneInverses[joint]);
        soleBoxes[side].expandByPoint(p);
        if (calfJoint < 0 || Math.abs(footWeight + calfWeight - 1) > 0.00001) continue;
        q.applyMatrix4(mesh.skeleton.boneInverses[calfJoint]);
        points.push(
          p.x * footWeight,
          p.y * footWeight,
          p.z * footWeight,
          footWeight,
          q.x * calfWeight,
          q.y * calfWeight,
          q.z * calfWeight,
          calfWeight
        );
      }
    }
  });
  const boxCorners = (box: THREE.Box3) => {
    const points: THREE.Vector3[] = [];
    if (!box.isEmpty())
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) points.push(new THREE.Vector3(x, y, z));
    return points;
  };
  const soleCorners = soleBoxes.map(boxCorners);
  const soles = bindPoints.map((points) => new Float32Array(points));

  function seatPoint(point: THREE.Vector3, cue: WorkerSeatCue, cosine: number, sine: number) {
    const x = point.x;
    point.x = cosine * x + sine * point.z + cue.x / widthScale;
    point.z = -sine * x + cosine * point.z + cue.z / widthScale;
    return point;
  }
  const seatCalves = sides.map((side) =>
    saved.find((entry) => entry.bone === bones.get(`LowerLeg${side}`))
  );
  const seatArms = saved.filter((entry) => /^(UpperArm|LowerArm|Wrist)/.test(entry.bone.name));

  const priorArm = seatArms.map(() => new THREE.Quaternion());
  function capture() {
    for (const entry of saved) {
      entry.position.copy(entry.bone.position);
      entry.quaternion.copy(entry.bone.quaternion);
      entry.scale.copy(entry.bone.scale);
    }
    model.updateWorldMatrix(true, true);
    inverse.copy(model.matrixWorld).invert();
  }
  function chainLengths(
    upper: THREE.Object3D,
    lower: THREE.Object3D,
    end: THREE.Object3D,
    into: number[]
  ) {
    modelPosition(upper, p);
    modelPosition(lower, q);
    modelPosition(end, from);
    into[0] = p.distanceTo(q);
    into[1] = q.distanceTo(from);
  }
  function solveChain(
    upper: THREE.Object3D,
    lower: THREE.Object3D,
    end: THREE.Object3D,
    endpoint: THREE.Vector3,
    lengths: number[],
    poleDirection: THREE.Vector3,
    independentFoot: boolean,
    fixedLengths = false
  ) {
    modelPosition(upper, upperPoint);
    axis.copy(endpoint).sub(upperPoint);
    const distance = Math.max(axis.length(), 0.0001);
    axis.divideScalar(distance);
    const upperLength = lengths[0];
    const lowerLength = fixedLengths
      ? lengths[1]
      : Math.max(lengths[1], distance - upperLength + 0.004);
    if (
      fixedLengths &&
      (distance > upperLength + lowerLength + 0.00001 ||
        distance < Math.abs(upperLength - lowerLength) - 0.00001)
    )
      return false;
    const along = THREE.MathUtils.clamp(
      (upperLength * upperLength + distance * distance - lowerLength * lowerLength) /
        (2 * distance),
      -upperLength,
      upperLength
    );
    const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
    bend.copy(poleDirection).addScaledVector(axis, -poleDirection.dot(axis));
    if (fixedLengths && bend.lengthSq() < 1e-10) {
      bend.set(0, 0, 1).addScaledVector(axis, -axis.z);
      if (bend.lengthSq() < 1e-10) bend.set(1, 0, 0).addScaledVector(axis, -axis.x);
    }
    bend.normalize();
    kneePoint.copy(upperPoint).addScaledVector(axis, along).addScaledVector(bend, height);
    aim(upper, lower, direction.copy(kneePoint).sub(upperPoint));
    modelPosition(lower, endPoint);
    aim(lower, independentFoot ? undefined : end, direction.copy(endpoint).sub(endPoint));
    lower.scale.y *= lowerLength / Math.max(lengths[1], 0.0001);
    lower.updateWorldMatrix(false, true);
    if (independentFoot && !fixedLengths) setPosition(end, p.copy(endpoint));
    return true;
  }

  /** Support the real tool with a fixed-length left arm and a palm-up wrist.
   * Working if the tray stays level and the original boots/restore stay exact.
   */
  function supportHandheld(gesture: WorkerGesture) {
    const upper = bones.get('UpperArmL'),
      lower = bones.get('LowerArmL'),
      wrist = bones.get('WristL'),
      hips = bones.get('Hips');
    if (!supportedPalm || !upper || !lower || !wrist || !hips || !wrist.parent) return;
    model.updateWorldMatrix(false, true);
    chainLengths(upper, lower, wrist, lengths.armL);
    supportedLocal
      .copy(inverse)
      .multiply(wrist.matrixWorld)
      .decompose(p, poseQuaternion, supportedScale);
    supportedOffset.copy(supportedPalm).multiply(supportedScale).applyQuaternion(supportedRotation);
    const hipY = modelPosition(hips, p).y;
    target.set(
      0.17 / widthScale,
      hipY + (handheldTool === 'sample-kit' ? 0.22 : 0.27) / scale,
      0.31 / widthScale
    );
    target.y += (gesture.workCheck * 0.006) / scale;
    target.z += (gesture.workStroke * 0.006) / widthScale;
    target.sub(supportedOffset);
    if (!solveChain(upper, lower, wrist, target, lengths.armL, pole.set(1, -0.2, 0), false, true))
      return;
    supportedLocal
      .copy(wrist.parent.matrixWorld)
      .invert()
      .multiply(model.matrixWorld)
      .multiply(supportedFrame);
    supportedLocal.decompose(p, poseQuaternion, supportedScale);
    wrist.quaternion.copy(poseQuaternion);
    wrist.updateWorldMatrix(false, true);
  }

  function look(gesture?: WorkerGesture, strength = 1) {
    const head = bones.get('Head');
    if (!head || !gesture) return;
    head.rotateY(gesture.lookYaw * strength);
    head.rotateX(gesture.lookPitch * strength);
  }

  /** Rotate a bone about a model-space axis through its own pivot. */
  function turnBone(bone: THREE.Object3D, axisInModel: THREE.Vector3, angle: number) {
    if (!angle) return;
    to.copy(axisInModel).transformDirection(model.matrixWorld);
    if (bone.parent) to.transformDirection(parentInverse.copy(bone.parent.matrixWorld).invert());
    deltaRotation.setFromAxisAngle(to, angle);
    bone.quaternion.premultiply(deltaRotation);
    bone.updateWorldMatrix(false, true);
  }
  /** Fingers along `fingers`, palm facing `palm` (model space, unit-ish). Both
   * rigs point the wrist's +Y down the fingers and its -Z out of the palm. */
  function orientHand(wrist: THREE.Object3D, fingers: THREE.Vector3, palm: THREE.Vector3) {
    if (!wrist.parent) return;
    gripNormal.copy(palm).addScaledVector(fingers, -palm.dot(fingers)).normalize().negate();
    gripSide.crossVectors(fingers, gripNormal).normalize();
    gripBasis.makeBasis(gripSide, fingers, gripNormal);
    supportedLocal
      .copy(wrist.parent.matrixWorld)
      .invert()
      .multiply(model.matrixWorld)
      .multiply(gripBasis);
    supportedLocal.decompose(p, poseQuaternion, supportedScale);
    wrist.quaternion.copy(poseQuaternion);
    wrist.updateWorldMatrix(false, true);
  }
  /** Carry a tray on both palms under its ends: palms up, fingers reaching in
   * and forward under the board, elbows down beside the body. Solved twice so the
   * measured palm centre, not the wrist joint, lands on the grip.
   * Working if both palms stay on the tray ends through every tilt and turn.
   */
  function gripTray(
    index: number,
    upper: THREE.Object3D,
    lower: THREE.Object3D,
    wrist: THREE.Object3D,
    gesture: WorkerGesture | undefined
  ) {
    const side = sides[index] as 'L' | 'R',
      sign = side === 'L' ? 1 : -1,
      armLengths = lengths[side === 'L' ? 'armL' : 'armR'],
      palmLocal = palmInWrist[index];
    workerHeldToolGrip('bake', side, gesture, gripPalm);
    gripPalm.set(gripPalm.x / widthScale, gripPalm.y / scale, gripPalm.z / widthScale);
    workerHeldToolRotation(gesture, gripRotation);
    gripFingers
      .set(-sign * 0.55, 0, 0.84)
      .normalize()
      .applyQuaternion(gripRotation);
    direction.set(sign * 0.12, 1, 0).applyQuaternion(gripRotation);
    target.copy(gripPalm).addScaledVector(gripFingers, -palmLengths[index]);
    for (let pass = 0; pass < 2; pass++) {
      solveChain(upper, lower, wrist, target, armLengths, pole.set(sign * 0.5, -1, -0.45), false);
      orientHand(wrist, gripFingers, direction);
      if (!palmLocal) break;
      // Correct by the measured palm error; the absolute hand frame is unchanged.
      q.copy(palmLocal).applyMatrix4(wrist.matrixWorld).applyMatrix4(inverse);
      target.add(from.copy(gripPalm).sub(q));
    }
  }

  /** One hand's palm centre to a point in unscaled actor metres, fingers along
   * `fingers` (model space), the elbow out, down and back. A point beyond the
   * arm's reach is held at full reach along the same line, never stretched.
   */
  function placeHand(
    side: 'L' | 'R',
    x: number,
    y: number,
    z: number,
    fingers: THREE.Vector3,
    seated = false,
    elbow = 0.44
  ) {
    const upper = bones.get(`UpperArm${side}`),
      lower = bones.get(`LowerArm${side}`),
      wrist = bones.get(`Wrist${side}`),
      [first, second] = side === 'L' ? leftKnuckles : writingKnuckles,
      armLengths = lengths[side === 'L' ? 'armL' : 'armR'];
    if (!upper || !lower || !wrist) return;
    // Refresh the shoulder ancestry and this arm through the fingertips.
    // Neither the other hand nor any leg participates in this solve.
    upper.updateWorldMatrix(true, true);
    chainLengths(upper, lower, wrist, armLengths);
    let palmLength = 0.085 / scale;
    if (first && second) {
      modelPosition(first, p);
      modelPosition(second, q);
      palmLength = p.lerp(q, 0.5).distanceTo(modelPosition(wrist, q));
    }
    gripFingers.copy(fingers).normalize();
    target.set(x / widthScale, y / scale, z / widthScale).addScaledVector(gripFingers, -palmLength);
    modelPosition(upper, p);
    gripSide.copy(target).sub(p);
    const reach = armLengths[0] + armLengths[1] - 0.004;
    if (gripSide.length() > reach) target.copy(p).addScaledVector(gripSide.normalize(), reach);
    const sign = side === 'L' ? 1 : -1;
    // Resting elbows tuck in. Leafing through a book needs room to turn.
    if (seated) pole.set(elbow * sign, -1, -0.84);
    else pole.set(sign, -0.6, -0.25);
    solveChain(upper, lower, wrist, target, armLengths, pole, false);
    aim(wrist, undefined, direction.copy(gripFingers));
  }

  /** C3: a hand lies on its thigh, each a little differently, and slides with the breath.
   * `cosine` and `sine` are the turn of the seat. */
  function layHand(
    side: 'L' | 'R',
    gesture: WorkerGesture | undefined,
    cosine: number,
    sine: number
  ) {
    const knee = bones.get(`LowerLeg${side}`),
      hip = bones.get(`UpperLeg${side}`),
      hand = bones.get(`Wrist${side}`);
    if (!knee || !hip || !hand) return false;
    const sign = side === 'L' ? 1 : -1;
    const reach = THREE.MathUtils.clamp((gesture?.restReach ?? 0) * sign, -0.32, 0.32);
    modelPosition(hip, from);
    modelPosition(knee, to).sub(from);
    from.addScaledVector(to, 0.56 + (sign > 0 ? 0.07 : 0) + 0.25 * reach);
    placeHand(
      side,
      from.x * widthScale + sign * 0.012 * cosine,
      from.y * scale + LAP_HANDS + skirt,
      from.z * widthScale - sign * 0.012 * sine,
      direction
        .copy(to)
        .normalize()
        .add(axis.set(-sign * 0.32 * cosine, -0.12, sign * 0.32 * sine)),
      true
    );
    orientHand(hand, gripFingers, direction.set(-0.2 * sign * cosine, -1, 0.2 * sign * sine));
    return true;
  }

  /** Rest the album on the fingers or the palms on the straps. At the turn
   * the right index pad leads the near edge. The envelope rolls with the
   * hand, caught between the pad at its side and the thumb on its face. */
  function holdPaper(side: 'L' | 'R', post: boolean, reach: number, gesture: WorkerGesture) {
    const wrist = bones.get(`Wrist${side}`);
    if (!wrist) return;
    const sign = side === 'L' ? 1 : -1;
    const pinch = side === 'R' && gesture.point > 0.0001 ? gesture.point : 0;
    const turn = gesture.holdY;
    const c = Math.cos(gesture.toolPitch),
      s = Math.sin(gesture.toolPitch);
    if (pinch) {
      coachPaper(paperHinge, post, turn);
      if (post) paperEdge.set(-0.0869, 0.0008 - 0.0022 * turn, 0.033);
      else paperEdge.set(-0.113, 0.001, -0.117);
      paperEdge.applyMatrix4(paperHinge);
      // Come out from below the binding before sweeping across the lap.
      paperEdge.y += (post ? 0.13 : 0.25 * pinch) * (1 - pinch);
      if (!post) paperEdge.x -= 0.38 * (1 - pinch);
    }
    const px = THREE.MathUtils.lerp(
      sign * (post ? 0.141 - reach * 0.014 : 0.181),
      paperEdge.x,
      pinch
    );
    const py = THREE.MathUtils.lerp(post ? 0.124 : -0.006, paperEdge.y, pinch);
    const pz = THREE.MathUtils.lerp(
      post ? 0.012 + reach * 0.077 : -0.034 + reach * 0.05,
      paperEdge.z,
      pinch
    );
    if (post) {
      const cp = pinch ? paperHinge.elements[5] : 1,
        sp = pinch ? -paperHinge.elements[6] : 0;
      boardUp.set(-sign * (0.06 - 0.59 * pinch), -cp, sp);
      direction.set(
        -sign * 0.12 + 0.1 * pinch,
        -s + 0.1 + (sp - 0.2 * cp - 0.1) * pinch,
        1 + pinch * (cp + 0.2 * sp - 1)
      );
    } else {
      boardUp.set(-sign * (0.72 - 0.42 * pinch), 0.62 - 1.62 * pinch, 0);
      direction.set(
        -sign * 0.12 + (0.9 * turn - 0.05) * pinch,
        -s - 0.08 + (-0.45 + 0.22 * turn + 0.38 * Math.sin(Math.PI * turn)) * pinch,
        c
      );
    }
    placeHand(
      side,
      gesture.toolX + px,
      gesture.toolY + py * c - pz * s,
      gesture.toolZ + py * s + pz * c,
      direction,
      true,
      0.93
    );
    orientHand(wrist, gripFingers, boardUp);
    if (!pinch || !tracingTip || !pad.length) return;
    const upper = bones.get('UpperArmR'),
      lower = bones.get('LowerArmR');
    if (!upper || !lower) return;
    // Which part of the curled pad actually touches the sheet? Project
    // onto its near edge (+Z in the book) or left edge (+X on the bag).
    supportedLocal.multiplyMatrices(inverse, tracingTip.matrixWorld);
    let extent = -Infinity;
    for (const vertex of pad) {
      p.copy(vertex).applyMatrix4(supportedLocal);
      const d = post ? p.x : p.z * c * widthScale - p.y * s * scale;
      if (d > extent) {
        extent = d;
        q.copy(p);
      }
    }
    gripPalm.set(
      (gesture.toolX + paperEdge.x) / widthScale,
      (gesture.toolY + paperEdge.y * c - paperEdge.z * s) / scale,
      (gesture.toolZ + paperEdge.y * s + paperEdge.z * c) / widthScale
    );
    // Repeat the arm solve with the same wrist frame and elbow pole.
    target.addScaledVector(from.copy(gripPalm).sub(q), pinch);
    solveChain(upper, lower, wrist, target, lengths.armR, pole, false);
    orientHand(wrist, gripFingers, boardUp);
  }

  /** Hold the clipboard close for reading: palm at the lower chest, elbow
   * bent and tucked against the ribs, the board's paper tilted up and back to
   * the eyes. The wrist frame is whatever puts the mounted board in that
   * frame; the palm centre is solved onto its mark in two passes.
   * Working if the board hand never reaches out and the sheet faces the head.
   */
  function holdBoard(gesture: WorkerGesture) {
    const upper = bones.get('UpperArmL'),
      lower = bones.get('LowerArmL'),
      wrist = bones.get('WristL'),
      hips = bones.get('Hips'),
      palmLocal = palmInWrist[0];
    if (!boardRotationInverse || !upper || !lower || !wrist || !hips || !palmLocal) {
      supportHandheld(gesture);
      return;
    }
    model.updateWorldMatrix(false, true);
    chainLengths(upper, lower, wrist, lengths.armL);
    const hipY = modelPosition(hips, p).y;
    gripPalm.set(
      (0.1 + gesture.holdX) / widthScale,
      hipY + (0.3 + gesture.holdY) / scale,
      (0.15 + gesture.holdZ) / widthScale
    );
    // Paper (+Z) steeply up and back toward the eyes, a touch inward; clip (+Y)
    // away and up, so the board leans back against the reading line.
    boardNormal.set(-0.2, 0.55, -0.8).normalize();
    boardUp.set(0, 0, 1).addScaledVector(boardNormal, -boardNormal.z).normalize();
    boardSide.crossVectors(boardUp, boardNormal);
    gripBasis.makeBasis(boardSide, boardUp, boardNormal);
    boardHand.setFromRotationMatrix(gripBasis).multiply(boardRotationInverse);
    gripBasis.makeRotationFromQuaternion(boardHand);
    from.set(0, 1, 0).applyQuaternion(boardHand);
    target.copy(gripPalm).addScaledVector(from, -palmLengths[0]);
    for (let pass = 0; pass < 2; pass++) {
      solveChain(upper, lower, wrist, target, lengths.armL, pole.set(0.35, -1, -0.7), false);
      supportedLocal
        .copy(wrist.parent!.matrixWorld)
        .invert()
        .multiply(model.matrixWorld)
        .multiply(gripBasis);
      supportedLocal.decompose(p, poseQuaternion, supportedScale);
      wrist.quaternion.copy(poseQuaternion);
      wrist.updateWorldMatrix(false, true);
      q.copy(palmLocal).applyMatrix4(wrist.matrixWorld).applyMatrix4(inverse);
      target.add(from.copy(gripPalm).sub(q));
    }
  }

  /** The right hand works down the clipboard held in the left: fingertips on
   * the sheet (the board's own frame, so it follows the supporting hand),
   * elbow bent and down. A brief point toward where the head turns reaches out
   * to about four fifths of the arm, never straight.
   * Working if the fingers touch the paper while writing and lift between lines.
   */
  function writeOnBoard(gesture: WorkerGesture) {
    const upper = bones.get('UpperArmR'),
      lower = bones.get('LowerArmR'),
      wrist = bones.get('WristR'),
      board = bones.get('WristL'),
      [first, second] = writingKnuckles;
    if (!boardPosition || !boardRotation || !upper || !lower || !wrist || !board) return;
    // C5: a full page, held as `workerCarry` has it.
    const reach = pageFrame ? PAGE_REACH : 1;
    model.updateWorldMatrix(false, true);
    chainLengths(upper, lower, wrist, lengths.armR);
    let palmLength = 0.085 / scale;
    if (first && second) {
      modelPosition(first, p);
      modelPosition(second, q);
      palmLength = p.lerp(q, 0.5).distanceTo(modelPosition(wrist, q));
    }
    // Fingertips meet the paper (its face is 8.5 mm off the board's centre).
    gripPalm
      .set(gesture.offX * reach, gesture.offY * reach, (pageFrame ? 0.0065 : 0.0095) + gesture.offZ)
      .multiplyScalar(pageFrame ? 1 : boardScale);
    if (pageFrame) gripPalm.applyMatrix4(pageFrame);
    else
      gripPalm
        .applyQuaternion(boardRotation)
        .add(boardPosition)
        .applyMatrix4(board.matrixWorld)
        .applyMatrix4(inverse);
    // Trace across the rows from the near edge. Reaching down from above
    // folded the hand back on its own forearm while the fingers crossed
    // the paper. Let the wrist follow the stroke, on the reader's side.
    if (pageFrame) boardNormal.set(0, 0, 1).transformDirection(pageFrame);
    else {
      boardNormal.set(0, 0, 1).applyQuaternion(boardRotation).transformDirection(board.matrixWorld);
      boardNormal.transformDirection(inverse);
    }
    gripFingers.set(1, 0.22, 0.18);
    gripFingers
      .addScaledVector(boardNormal, -gripFingers.dot(boardNormal))
      .normalize()
      .addScaledVector(boardNormal, pageFrame ? -0.12 : -0.48)
      .normalize();
    boardUp
      .copy(boardNormal)
      .negate()
      .applyAxisAngle(gripFingers, pageFrame ? 0.45 : -1.08);
    target.copy(gripPalm).addScaledVector(gripFingers, -(palmLength + 0.09 / scale));
    const point = THREE.MathUtils.clamp(gesture.point, 0, 1);
    if (point > 0) {
      // Toward the look, at shelf height, about 80% of the arm's reach.
      const yaw = gesture.lookYaw + gesture.twist;
      boardSide.set(
        (-0.119 + Math.sin(yaw) * 0.155) / widthScale,
        gripPalm.y + 0.088 / scale,
        (Math.cos(yaw) * 0.226) / widthScale
      );
      target.lerp(boardSide, point);
      gripFingers.lerp(direction.set(Math.sin(yaw), 0.035, Math.cos(yaw)), point).normalize();
      boardUp.lerp(direction.set(0, -1, 0), point).normalize();
    }
    for (let pass = 0; pass < 2; pass++) {
      solveChain(upper, lower, wrist, target, lengths.armR, pole.set(-1, -0.86, -0.16), false);
      orientHand(wrist, gripFingers, boardUp);
      if (pass || !pad.length || !tracingTip || point >= 1) break;
      let depth = Infinity;
      // C5: the nib meets the paper, and no finger does.
      if (pageFrame && placePen()) q.copy(penAt);
      else
        for (const v of pad) {
          p.copy(v).applyMatrix4(tracingTip.matrixWorld).applyMatrix4(inverse);
          const d = p.dot(boardNormal);
          if (d < depth) {
            depth = d;
            q.copy(p);
          }
        }
      if (point) {
        // Pull off the row, clear the near edge, then point along the shelf.
        // The return stroke follows the same arc in reverse.
        target.lerp(boardSide, point);
        const arc = 4 * point * (1 - point);
        target.x -= (0.038 * arc) / widthScale;
        target.y += (0.063 * arc) / scale;
      }
      target.addScaledVector(from.copy(gripPalm).sub(q), 1 - point);
    }
  }

  function applyTask(
    task: 'push' | 'pull' | 'bake' | 'garden',
    gesture?: WorkerGesture,
    gardenWeight = 1
  ) {
    // A walking courier already captured the unmodified clip before the leg solve.
    const walkingCart = applied && (task === 'push' || task === 'pull');
    if (!walkingCart) capture();
    const body = bones.get('Body'),
      hips = bones.get('Hips'),
      abdomen = bones.get('Abdomen');
    if (!body || !hips) return;
    for (let index = 0; index < sides.length; index++) {
      const side = sides[index];
      const thigh = bones.get(`UpperLeg${side}`),
        calf = bones.get(`LowerLeg${side}`),
        foot = bones.get(`Foot${side}`);
      const upper = bones.get(`UpperArm${side}`),
        lower = bones.get(`LowerArm${side}`),
        wrist = bones.get(`Wrist${side}`);
      if (!walkingCart && thigh && calf && foot) {
        chainLengths(thigh, calf, foot, lengths[side === 'L' ? 'legL' : 'legR']);
        modelPosition(foot, feet[index]);
      }
      if (upper && lower && wrist) {
        chainLengths(upper, lower, wrist, lengths[side === 'L' ? 'armL' : 'armR']);
        const m1 = model.getObjectByName(`Middle1${side}`),
          m2 = model.getObjectByName(`Middle2${side}`);
        if (m1 && m2) {
          modelPosition(m1, p);
          modelPosition(m2, q);
          p.lerp(q, 0.5);
          palmLengths[index] = p.distanceTo(modelPosition(wrist, q));
        }
      }
    }
    modelPosition(hips, p);
    // Keep the natural standing pelvis for carry/push poses; props meet the
    // hands, rather than forcing every task into a permanent squat.
    const hipTarget =
      task === 'garden' ? THREE.MathUtils.lerp(p.y * scale, 0.44, gardenWeight) : p.y * scale;
    const lift = hipTarget / scale - p.y;
    // Held-prop work shifts weight and bends into the knees; the feet below
    // are solved back onto their marks, so only the legs take it up.
    const held = !!gesture && (task === 'bake' || task === 'garden');
    const bodyWeight = task === 'garden' ? gardenWeight : 1;
    modelPosition(body, p);
    p.y += lift - (held ? (gesture.dip * bodyWeight) / scale : 0);
    p.x += held ? (gesture.sway * bodyWeight) / widthScale : 0;
    setPosition(body, p);
    if (abdomen) {
      spine
        .set(
          0,
          task === 'garden' ? THREE.MathUtils.lerp(1, 0.68, gardenWeight) : 1,
          task === 'garden' ? 0.73 * gardenWeight : task === 'pull' ? -0.05 : 0.15
        )
        .normalize();
      if (held) spine.applyAxisAngle(xAxis, gesture.lean * bodyWeight);
      aim(hips, abdomen, direction.copy(spine));
      if (held) turnBone(abdomen, spine, gesture.twist * bodyWeight);
    }
    const head = bones.get('Head');
    if (head)
      aim(head, undefined, direction.set(0, 1, task === 'garden' ? 0.35 * gardenWeight : 0));
    look(gesture);
    for (let index = 0; index < sides.length; index++) {
      const side = sides[index],
        sign = side === 'L' ? 1 : -1;
      const thigh = bones.get(`UpperLeg${side}`),
        calf = bones.get(`LowerLeg${side}`),
        foot = bones.get(`Foot${side}`);
      if (!walkingCart && thigh && calf && foot) {
        target.copy(feet[index]);
        if (task === 'garden')
          target.set((sign * 0.15) / widthScale, 0.028 / scale, -0.1 / widthScale);
        solveChain(
          thigh,
          calf,
          foot,
          target,
          lengths[side === 'L' ? 'legL' : 'legR'],
          pole.set(0, 0, 1),
          true
        );
      }
      const upper = bones.get(`UpperArm${side}`),
        lower = bones.get(`LowerArm${side}`),
        wrist = bones.get(`Wrist${side}`);
      if (upper && lower && wrist) {
        if (task === 'garden' && gardenWeight === 0) continue;
        if (task === 'garden' && gardenWeight < 1) {
          modelPosition(wrist, restingWrist);
          restingWristRotation.copy(wrist.quaternion);
        }
        if (task === 'bake') {
          gripTray(index, upper, lower, wrist, gesture);
          continue;
        }
        // The trowel turns about the left palm; the hand turns with it. The
        // right hand braces on the knee and leaves it only to pat the soil.
        direction.set(0, -1, 0);
        if (task === 'garden' && side === 'L') {
          workerHeldToolGrip('garden', 'L', gesture, target);
          direction.applyQuaternion(workerHeldToolRotation(gesture, gripRotation));
        } else if (task === 'garden')
          target.set(
            -0.12 + (gesture?.offX ?? 0),
            0.4 + (gesture?.offY ?? 0),
            0.26 + (gesture?.offZ ?? 0)
          );
        else target.set(sign * 0.32, 1.05, task === 'push' ? 0.2 : -0.2);
        target.set(target.x / widthScale, target.y / scale, target.z / widthScale);
        // Grip denotes the centre of the palm, not the wrist joint above it.
        target.addScaledVector(direction, -palmLengths[index]);
        if (task === 'garden' && gardenWeight < 1) {
          target.lerp(restingWrist, 1 - gardenWeight);
          modelPosition(upper, p);
          gripFingers.copy(target).sub(p);
          const armLengths = lengths[side === 'L' ? 'armL' : 'armR'];
          const reach = armLengths[0] + armLengths[1] - 0.004;
          // Intermediate reaches carry no tool. Keep them anatomically reachable
          // rather than stretching a forearm to a linear blend of two endpoints.
          if (gripFingers.length() > reach)
            target.copy(p).addScaledVector(gripFingers.normalize(), reach);
        }
        gripPalm.copy(direction);
        solveChain(
          upper,
          lower,
          wrist,
          target,
          lengths[side === 'L' ? 'armL' : 'armR'],
          pole.set(sign, -0.2, 0),
          false
        );
        aim(wrist, undefined, direction.copy(gripPalm));
        if (task === 'garden' && gardenWeight < 1)
          blendWorkerRotation(
            wrist.quaternion,
            wrist.quaternion,
            restingWristRotation,
            1 - gardenWeight
          );
      }
    }
    applied = true;
    model.updateWorldMatrix(false, true);
  }

  const transitionThigh = new THREE.Quaternion(),
    transitionCalf = new THREE.Quaternion();
  const wheelHand = { x: 0, y: 0, z: 0, onRim: true },
    caneGrip = { x: 0, y: 0, z: 0 },
    caneTip = { x: 0, y: 0, z: 0 };
  // Ten and two on a steering rim, radians either side of its top.
  const DRIVE_GRIP_ANGLE = 1.05;
  // A palm's centre ahead of its wrist joint, actor metres.
  const DRIVE_PALM_METRES = 0.085;
  // A closed grip sits nearer a quarter to three, in reach from lock to lock.
  const DRIVE_WRAP_ANGLE = 1.3;
  /** From a closed hand's palm centre to the skin on a tube, actor metres. */
  const DRIVE_PALM_DEPTH = 0.018;
  const driveFingers = new THREE.Vector3();
  const driveShoulder = new THREE.Vector3();
  const driveReach = new THREE.Vector3();
  /** One palm onto a point of the rim (actor metres), fingers along driveFingers,
   * elbow out and down; a point past the arm's reach is held at full reach. */
  function gripRim(side: 'L' | 'R', x: number, y: number, z: number) {
    const upper = bones.get(`UpperArm${side}`),
      lower = bones.get(`LowerArm${side}`),
      wrist = bones.get(`Wrist${side}`),
      armLengths = lengths[side === 'L' ? 'armL' : 'armR'];
    if (!upper || !lower || !wrist) return;
    // Refresh the shoulder ancestry and this arm through the fingertips.
    // Neither the other hand nor any leg participates in this solve.
    upper.updateWorldMatrix(true, true);
    chainLengths(upper, lower, wrist, armLengths);
    driveFingers.normalize();
    // The coach pose scales the hand. Measure its actual reach rather
    // than applying the full-sized forklift palm to a smaller wrist.
    const palm = ridesShuttle && journeyMotion.value > 0 ? palmInWrist[side === 'L' ? 0 : 1] : null;
    const reachToPalm = palm
      ? from.copy(palm).multiply(wrist.scale).length()
      : DRIVE_PALM_METRES / scale;
    target
      .set(x / widthScale, y / scale, z / widthScale)
      .addScaledVector(driveFingers, -reachToPalm);
    modelPosition(upper, driveShoulder);
    driveReach.copy(target).sub(driveShoulder);
    const reach = armLengths[0] + armLengths[1] - 0.004;
    if (driveReach.length() > reach)
      target.copy(driveShoulder).addScaledVector(driveReach.normalize(), reach);
    const sign = side === 'L' ? 1 : -1;
    solveChain(upper, lower, wrist, target, armLengths, pole.set(sign, -0.6, -0.25), false);
    aim(wrist, undefined, driveFingers);
  }
  const rimPalm = new THREE.Vector3();
  const rimInward = new THREE.Vector3();
  /** One hand closed round the rim's tube (art D1): the palm on its outside,
   * the fingers over the top and away, the thumb along it. `angle` is round
   * the rim from its top; the measured palm, not the wrist, lands on it.
   * Working if both palms stay on the tube through the whole steering range.
   */
  function wrapRim(side: 'L' | 'R', cue: WorkerDriveCue, tube: number, angle: number) {
    const upper = bones.get(`UpperArm${side}`),
      lower = bones.get(`LowerArm${side}`),
      wrist = bones.get(`Wrist${side}`),
      palmLocal = palmInWrist[side === 'L' ? 0 : 1],
      armLengths = lengths[side === 'L' ? 'armL' : 'armR'];
    if (!upper || !lower || !wrist || !palmLocal) return;
    upper.updateWorldMatrix(true, true);
    chainLengths(upper, lower, wrist, armLengths);
    const across = Math.sin(angle),
      up = Math.cos(angle),
      cos = Math.cos(cue.tilt),
      sin = Math.sin(cue.tilt);
    // In from the rim to its hub, and through the wheel away from the driver.
    rimInward.set(-across, -up * cos, up * sin);
    driveFingers.set(0, sin, cos);
    rimPalm
      .set(cue.wheelX, cue.wheelY, cue.wheelZ)
      .addScaledVector(rimInward, -(cue.radius + (tube + DRIVE_PALM_DEPTH) * 0.72))
      .addScaledVector(driveFingers, -(tube + DRIVE_PALM_DEPTH) * 0.62);
    rimPalm.set(rimPalm.x / widthScale, rimPalm.y / scale, rimPalm.z / widthScale);
    // The palm faces the tube; the fingers go over it and curl under.
    direction.copy(rimInward).multiplyScalar(0.75).addScaledVector(driveFingers, 0.6).normalize();
    gripFingers.copy(driveFingers).multiplyScalar(0.8).addScaledVector(rimInward, 0.25).normalize();
    if (ROUND_RIM) {
      // The rim lies across the roots of the fingers, not under the wrist.
      const size = wrist.scale.y;
      direction.copy(rimInward).addScaledVector(gripFingers, -rimInward.dot(gripFingers));
      direction.normalize();
      rimPalm
        .set(cue.wheelX, cue.wheelY, cue.wheelZ)
        .addScaledVector(rimInward, -cue.radius)
        .addScaledVector(gripFingers, -WRAPPED_BAR.along * size)
        .addScaledVector(direction, -(tube + WRAPPED_BAR.out * size));
      rimPalm.set(rimPalm.x / widthScale, rimPalm.y / scale, rimPalm.z / widthScale);
    }
    rimInward.copy(direction);
    driveReach.copy(gripFingers);
    target.copy(rimPalm).addScaledVector(gripFingers, -DRIVE_PALM_METRES / scale);
    const sign = side === 'L' ? 1 : -1;
    const reach = armLengths[0] + armLengths[1] - 0.004;
    for (let pass = 0; pass < 3; pass += 1) {
      // A rim past the arm's reach is held out toward, never stretched to.
      modelPosition(upper, driveShoulder);
      direction.copy(target).sub(driveShoulder);
      if (direction.length() > reach)
        target.copy(driveShoulder).addScaledVector(direction.normalize(), reach);
      solveChain(upper, lower, wrist, target, armLengths, pole.set(sign * 0.8, -1, -0.3), false);
      orientHand(wrist, driveReach, rimInward);
      q.copy(palmLocal).applyMatrix4(wrist.matrixWorld).applyMatrix4(inverse);
      target.add(from.copy(rimPalm).sub(q));
    }
  }
  // The root follows the continuous line between landings. Resolve the actual
  // contacts in world metres, including a seek into the middle of the flight.
  // Never run this solver for a wheelchair, a seated actor or a coupled prop.
  const neutralBody = new THREE.Vector3();
  const flatFeet = sides.map(() => ({
    position: new THREE.Vector3(),
    rotation: new THREE.Quaternion(),
  }));
  const relaxedArms = sides.map(() => [new THREE.Quaternion(), new THREE.Quaternion()]);
  function stairTop(side: number, index: number) {
    if (index < 0) return SITE_LAYOUT.datum.terrain;
    if (side === 0) return SHELTER_STEP.top;
    if (index >= bridge.steps) return bridge.deckY;
    return CANAL_BRIDGE_STEPS[(side < 0 ? 0 : bridge.steps) + index].top;
  }

  function applyFlight(x: number) {
    const body = bones.get('Body')!;
    const matrix = model.matrixWorld.elements,
      z = matrix[14];
    const kerb = ridesShuttle && z > SHELTER_STEP.z;
    const edge = x < (bridge.maxX + bridge.minX) * 0.5 ? bridge.minX : bridge.maxX;
    const side = kerb ? 0 : edge === bridge.minX ? -1 : 1;
    const going = kerb ? SHELTER_STEP.going : bridge.going;
    const dxDoor = x - SHELTER_STEP.x,
      dzDoor = z - SHELTER_STEP.z;
    const length = kerb ? Math.hypot(dxDoor, dzDoor) : 1;
    // Unit direction up the steps. The four door rays and both bridge
    // flights share the same foot plant in either direction.
    const u = kerb ? dxDoor / length : -side,
      v = kerb ? dzDoor / length : 0;
    const r = kerb ? shelterStepMetres(x, z) / going : bridge.steps + ((edge - x) * side) / going;
    const step = Math.floor(r),
      t = r - step;
    const strength = kerb
      ? THREE.MathUtils.smoothstep(r, -SHELTER_STEP.approachSteps, -0.81) *
        (1 - THREE.MathUtils.smoothstep(r, 1, SHELTER_STEP.landingSteps))
      : THREE.MathUtils.smoothstep(r, -2.1, -0.8) *
        (1 - THREE.MathUtils.smoothstep(r, bridge.steps, bridge.steps + 3.2));
    const climb = matrix[8] * u + matrix[10] * v < 0 ? -1 : 1;
    // Give the near screen upright shoulder room. Keep the supporting
    // ankle on a fixed mark while the weight passes over it.
    const sidestep = kerb
      ? Math.max(0, 0.34 - Math.abs((endPost.minX - x) * v - (endPost.maxZ - z) * u))
      : 0;
    const low = stairTop(side, step - 1),
      high = stairTop(side, step);
    // Take the oblique kerb with the nearer foot first. Leading with the
    // other foot would leave the trailing toe inside the corner of the slab.
    const lead = kerb && climb > 0 ? 1 : 0;
    const sway = Math.sin(Math.PI * (r + lead));
    const lift = THREE.MathUtils.smoothstep(t, 0, 1);
    const stance = THREE.MathUtils.lerp(low, high, lift);
    const base = matrix[13];
    modelPosition(body, p);
    q.set(
      neutralBody.x + 0.031 * sway - (climb * sidestep) / widthScale,
      neutralBody.y + (stance - base - 0.047) / scale,
      neutralBody.z
    );
    const dx = strength * (q.x - p.x),
      dz = strength * (q.z - p.z);
    let dy = strength * (q.y - p.y);
    for (let i = 0; i < 2; i++) {
      const foot = bones.get(`Foot${sides[i]}`)!,
        thigh = bones.get(`UpperLeg${sides[i]}`)!;
      const support = ((step + lead) & 1) === i;
      const forward = support ? 0 : 2 * THREE.MathUtils.smoothstep(t, 0.185, 1) - 1;
      // The toe rises before going forward. At the next nosing the full
      // sole must already clear the higher of the two intervening risers.
      const top = support
        ? high
        : THREE.MathUtils.lerp(low, high, THREE.MathUtils.smoothstep(t, 0, 0.3)) +
          (stairTop(side, step + 1) - high) * THREE.MathUtils.smoothstep(t, 0.21, 0.56) +
          0.046 * sway * sway;
      const ankle = flatFeet[i].position;
      const along = (step + 0.5 + forward - r) * going - climb * 0.071;
      const across = climb * ankle.x * widthScale - sidestep;
      const worldX = x + along * u + across * v;
      const worldZ = (kerb ? z : bridge.z) + along * v - across * u;
      const goal = feet[i].set(worldX, top + 0.002 + ankle.y * scale, worldZ).applyMatrix4(inverse);
      footMatrix
        .copy(inverse)
        .multiply(foot.matrixWorld)
        .decompose(incomingFeet[i], incomingFootRotation[i], incomingFootScale[i]);
      goal.lerpVectors(incomingFeet[i], goal, strength);
      modelPosition(thigh, q);
      const leg = standingLegLengths[i];
      const reach = leg[0] + leg[1] - 0.006 * strength;
      const vertical = Math.sqrt(
        Math.max(0, reach * reach - (goal.x - q.x - dx) ** 2 - (goal.z - q.z - dz) ** 2)
      );
      dy = Math.min(dy, goal.y + vertical - q.y);
    }
    modelPosition(body, p);
    p.x += dx;
    p.y += dy;
    p.z += dz;
    setPosition(body, p);
    // Lean into the climb, watch the landing on the descent. The arms
    // counter the leading knee rather than an unrelated flat-walk phase.
    const lean = climb > 0 ? 0.15 : 0.048;
    bones.get('Abdomen')?.rotateX(strength * lean);
    bones.get('Head')?.rotateX(strength * (climb > 0 ? -0.065 : 0.15));
    body.updateWorldMatrix(false, true);
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        thigh = bones.get(`UpperLeg${s}`)!,
        calf = bones.get(`LowerLeg${s}`)!,
        foot = bones.get(`Foot${s}`)!;
      const upper = bones.get(`UpperArm${s}`),
        lower = bones.get(`LowerArm${s}`);
      if (upper && lower) {
        const swing = (i ? -1 : 1) * climb * Math.cos(Math.PI * (r + lead));
        upper.quaternion.slerp(relaxedArms[i][0], strength);
        lower.quaternion.slerp(relaxedArms[i][1], strength);
        turnBone(upper, xAxis, strength * (0.24 * swing + 0.023 - lean));
        turnBone(lower, xAxis, strength * (-0.26 + 0.11 * swing));
      }
      modelPosition(calf, pole)
        .sub(modelPosition(thigh, p))
        .normalize()
        .lerp(direction.set(0, 0, 1), strength);
      if (!solveChain(thigh, calf, foot, feet[i], standingLegLengths[i], pole, true, true))
        return undefined;
      blendWorkerRotation(footQuaternion, incomingFootRotation[i], flatFeet[i].rotation, strength);
      footMatrix.compose(feet[i], footQuaternion, incomingFootScale[i]);
      footLocal
        .copy(foot.parent!.matrixWorld)
        .invert()
        .multiply(model.matrixWorld)
        .multiply(footMatrix);
      footLocal.decompose(foot.position, foot.quaternion, foot.scale);
    }
    applied = true;
    model.updateWorldMatrix(false, true);
    return strength === 1;
  }

  // Rotate about model axes, even when a joint has a different bind orientation.
  const basis = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  function turnJoint(joint: THREE.Object3D, yaw: number, roll: number) {
    parentInverse.copy(inverse).multiply(joint.parent!.matrixWorld);
    parentInverse.extractRotation(parentInverse);
    basis.setFromRotationMatrix(parentInverse).invert();
    joint.quaternion.premultiply(
      turn.setFromAxisAngle(axis.set(0, 1, 0).applyQuaternion(basis), yaw)
    );
    joint.quaternion.premultiply(
      turn.setFromAxisAngle(axis.set(0, 0, 1).applyQuaternion(basis), roll)
    );
    joint.updateWorldMatrix(false, true);
  }

  // Both clips swing about 0.61 radians each way. Trim the extremes
  // in phase with the stride, preserving elbow flex and shoulder turn.
  function softenArms(advance: number) {
    const left = bones.get('UpperArmL');
    const right = bones.get('UpperArmR');
    const armTrim = 0.09 * advance;
    if (left) turnBone(left, xAxis, -armTrim);
    if (right) turnBone(right, xAxis, armTrim);
  }

  // Independent foot targets stay on the authored path. Hip centres are in
  // unscaled model metres, measured at contact on the two walking clips.
  // Weight moves over the stance leg just before the opposite hip drops.
  function transferWeight(phase: number, weight: number, bodyType: WorkerBodyType) {
    const body = bones.get('Body')!;
    const t = phase * 2 * Math.PI;
    const profile = WALK_PROFILES[bodyType];
    const advance = Math.cos(t) * weight;
    const yaw = -profile.yaw * advance;
    const roll = profile.roll * Math.sin(t) * weight;
    turnJoint(body, yaw, roll);
    turnJoint(bones.get('Abdomen')!, -yaw * 0.55, -roll * 0.55);
    // Finish unwinding the pelvis, then add the shoulder swing to the clip.
    turnJoint(bones.get('Chest')!, -yaw * 0.45 + profile.shoulderTurn * advance, -roll * 0.45);
    softenArms(advance);
    modelPosition(bones.get('UpperLegL')!, p).lerp(modelPosition(bones.get('UpperLegR')!, q), 0.5);
    const dx = (profile.sway * Math.sin(t + profile.lead) - p.x) * weight;
    const dy = (profile.centre - profile.rise * Math.cos(2 * t - 0.65) - p.y) * weight;
    modelPosition(body, p);
    p.x += dx;
    p.y += dy;
    setPosition(body, p);
  }

  const footwork = createFootwork({
    bone: (name) => bones.get(name),
    model,
    inverse,
    scale,
    widthScale,
    neutralBody,
    flatFeet,
    seatedFeet: referenceFeet,
    seatedRotation: referenceFootRotation,
    soles,
    legLengths: standingLegLengths,
    modelPosition,
    setPosition,
    turnJoint,
    turnBone,
    solveChain,
  });

  const controller = {
    /** C2: boots on their planned prints (workerFootwork.ts), then on any stair.
     * False leaves the clip's own feet to `applyGroundContact`. */
    applyFootwork(
      steps: WorkerSteps,
      stairX?: number,
      bearing?: WorkerBearing,
      walkingBody?: WorkerBodyType
    ) {
      if (!applied) capture();
      const profile = stairX === undefined && walkingBody ? WALK_PROFILES[walkingBody] : undefined;
      if (!footwork(steps, stairX === undefined ? bearing : undefined, profile)) return false;
      if (profile && steps.walk > 0) {
        softenArms(Math.cos(2 * Math.PI * clipPhase(steps)) * walkShare(steps));
      }
      applied = true;
      model.updateWorldMatrix(false, true);
      if (stairX !== undefined) applyFlight(stairX);
      return true;
    },
    /** All four passenger walks and both flights progress in X. Keep feet
     * planted even on a paused seek or a distant low-frequency pose. */
    stairPosition() {
      const m = model.matrixWorld.elements;
      const x = m[12];
      if (
        !referenceClip ||
        !bones.get('Body') ||
        !standingLegLengths[0][0] ||
        !standingLegLengths[1][0]
      )
        return undefined;
      if (
        ridesShuttle &&
        x > SHELTER_STEP.x &&
        x < endPost.minX + 1 &&
        m[14] > SHELTER_STEP.z &&
        m[14] < endPost.maxZ + 1.65 &&
        m[13] <= SHELTER_STEP.top + 0.01
      ) {
        const r = shelterStepMetres(x, m[14]) / SHELTER_STEP.going;
        return r > -SHELTER_STEP.approachSteps && r < SHELTER_STEP.landingSteps ? x : undefined;
      }
      if (Math.abs(m[14] - bridge.z) > 0.05 || Math.abs(m[8]) < 0.3) return undefined;
      const away = Math.max(bridge.minX - x, x - bridge.maxX);
      if (away <= -3.2 * bridge.going || away >= (bridge.steps + 2.1) * bridge.going)
        return undefined;
      return x;
    },

    applyTask,
    // Alternate bursts of keying with a check of the upper instrument,
    // the centre operator's display and the mill through the side glass.
    applyConsole(seconds: number, wing: number, gesture?: WorkerGesture) {
      if (!applied) return;
      const stroke = gesture ?? sampleConsoleGesture(seconds, wing, consoleSample);
      const typing = stroke.workStroke;
      for (const side of sides) {
        const sign = side === 'L' ? 1 : -1;
        const beat = consoleBeat(seconds, sign);
        const tap = typing * (0.5 + 0.5 * Math.cos(beat));
        const point = side === 'R' ? stroke.point : 0;
        const offer = sign === -wing ? stroke.holdY : 0;
        placeHand(
          side,
          sign * (0.124 + 0.213 * offer) + typing * 0.048 * Math.sin(beat * 0.28) + 0.046 * point,
          0.932 + tap * 0.032 + 0.224 * point + 0.13 * point * (1 - point) + 0.173 * offer,
          0.395 + 0.029 * typing * Math.sin(beat * 0.19) + 0.126 * point - 0.054 * offer,
          direction.set(sign * (0.94 * offer - 0.17), -0.29 + 0.47 * point + 0.55 * offer, 1),
          true
        );
        const wrist = bones.get('Wrist' + side);
        if (wrist)
          orientHand(
            wrist,
            gripFingers,
            direction.set(-sign * (0.08 + offer), -1 + 1.65 * offer, 0)
          );
      }
      if (!gesture) look(stroke);
      const head = bones.get('Head');
      head?.rotateZ(stroke.sway * 0.75 - 0.043 * stroke.lookYaw);
      head?.updateWorldMatrix(true, true);
    },
    /** Seated at a vehicle's controls (after applySeat): both palms on the
     * wheel's rim at ten and two, going round with it as it turns, and the
     * head toward the way the vehicle goes. A forklift operator used to sit
     * in the rest pose, hands in the lap, and read as a passenger.
     * Working if both palms stay on the rim through the whole steering range.
     */
    applyDrive(cue: WorkerDriveCue, gazeAlreadyApplied = false) {
      if (
        !applied ||
        !Number.isFinite(cue.wheelY) ||
        !Number.isFinite(cue.radius) ||
        !Number.isFinite(cue.rimTurn)
      )
        return;
      // A10: a rim too far off for a hand to close round it is leant to, from the hips.
      let lean = 0;
      const waist = ROUND_RIM && cue.tube ? bones.get('Abdomen') : undefined;
      const [near, , far] = waist
        ? ['UpperArmL', 'LowerArmL', 'WristL'].map((name) => bones.get(name))
        : [];
      if (waist && near && far) {
        waist.updateWorldMatrix(true, true);
        modelPosition(near, driveShoulder);
        const tall = Math.max(0.1, driveShoulder.y - modelPosition(waist, p).y);
        chainLengths(near, bones.get('LowerArmL')!, far, lengths.armL);
        const across = Math.sin(DRIVE_WRAP_ANGLE) * cue.radius;
        q.set((cue.wheelX + across) / widthScale, cue.wheelY / scale, cue.wheelZ / widthScale).sub(
          driveShoulder
        );
        // An elbow keeps a bend: this much of the arm, less the hand that goes over the rim.
        const spare = (lengths.armL[0] + lengths.armL[1]) * 0.92 - q.length();
        lean = THREE.MathUtils.clamp(-spare / tall, 0, 0.3);
        if (lean) turnBone(waist, xAxis, lean);
      }
      for (const side of sides) {
        const sign = side === 'L' ? 1 : -1;
        const angle = sign * DRIVE_GRIP_ANGLE + cue.rimTurn;
        if (cue.tube) {
          wrapRim(side as 'L' | 'R', cue, cue.tube, sign * DRIVE_WRAP_ANGLE + cue.rimTurn);
          continue;
        }
        const across = Math.sin(angle) * cue.radius;
        const up = Math.cos(angle) * cue.radius;
        // Fingers over the rim, forward and in toward the hub.
        driveFingers.set(-across * 1.5, -0.35, 1);
        gripRim(
          side as 'L' | 'R',
          cue.wheelX + across,
          cue.wheelY + up * Math.cos(cue.tilt),
          cue.wheelZ - up * Math.sin(cue.tilt)
        );
      }
      const head = bones.get('Head');
      if (head && !gazeAlreadyApplied && Number.isFinite(cue.lookYaw)) {
        head.rotateY(cue.lookYaw);
        // Eyes down the forks a touch, at the way ahead.
        head.rotateX(0.06 + (cue.lookPitch ?? 0) - lean * 0.8);
      }
      model.updateWorldMatrix(false, true);
    },
    /** Quaternion crossfades and independent foot translations follow different
     * curves. Close a standing duty/neutral handover using measured anatomy.
     * Working if ankles meet calves while feet, steady gait and restore stay exact.
     */
    closeDutyTransition(amount: number) {
      const influence =
        THREE.MathUtils.smoothstep(amount, 0.00001, 0.02) *
        (1 - THREE.MathUtils.smoothstep(amount, 0.98, 0.99999));
      if (!Number.isFinite(influence) || influence <= 0) return true;
      if (!applied) capture();
      let closed = true;
      for (let i = 0; i < sides.length; i++) {
        const thigh = bones.get(`UpperLeg${sides[i]}`),
          calf = bones.get(`LowerLeg${sides[i]}`),
          foot = bones.get(`Foot${sides[i]}`);
        if (!thigh || !calf || !foot || standingLegLengths[i][0] <= 0) continue;
        modelPosition(foot, target);
        modelPosition(calf, pole).sub(modelPosition(thigh, p));
        transitionThigh.copy(thigh.quaternion);
        transitionCalf.copy(calf.quaternion);
        closed =
          solveChain(thigh, calf, foot, target, standingLegLengths[i], pole, true, true) && closed;
        blendWorkerRotation(thigh.quaternion, thigh.quaternion, transitionThigh, 1 - influence);
        blendWorkerRotation(calf.quaternion, calf.quaternion, transitionCalf, 1 - influence);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
      return closed;
    },
    /** Walking transfers weight over the supporting leg. Other clips retain
     * their body path and use the same sole clearance and anatomical closure.
     */
    applyGroundContact(
      stairX?: number,
      phase = 0,
      stride = 0,
      run = false,
      mix = 0,
      walkingBody?: WorkerBodyType
    ) {
      if (!applied) capture();
      if (stairX !== undefined) {
        const planted = applyFlight(stairX);
        if (planted === undefined) return false;
        if (planted) return true;
      }
      const transfer = walkingBody && !run && stairX === undefined && stride > 0 ? mix : 0;
      if (transfer && walkingBody) transferWeight(phase, transfer, walkingBody);
      let closed = true;
      for (let i = 0; i < sides.length; i++) {
        const foot = bones.get(`Foot${sides[i]}`),
          thigh = bones.get(`UpperLeg${sides[i]}`),
          calf = bones.get(`LowerLeg${sides[i]}`);
        if (!foot || !thigh || !calf || !soleCorners[i].length) continue;
        // At full support the raw FK ankle skates fore and aft even at
        // exact root speed. Pin to a station on this stride, then release
        // into the toe roll. No world history: seeking, turning or resuming
        // at a different scale cannot leave a leg pinned to the old path.
        const cycle = (phase + i * 0.5) % 1;
        const stance =
          mix > 0 && stride > 0 && stridePlant.value > 0
            ? mix *
              (run
                ? workWindow(cycle, 0.46, 0.51, 0.658, 0.738)
                : workWindow(cycle, 0.049, 0.103, 0.322, 0.395))
            : 0;
        const coords = soles[i];
        if (!coords.length) continue;
        for (let pass = 0; pass < 6; pass++) {
          let bottom = Infinity;
          const f = footMatrix.copy(inverse).multiply(foot.matrixWorld).elements;
          const c = footLocal.copy(inverse).multiply(calf.matrixWorld).elements;
          for (let j = 0; j < coords.length; j += 8) {
            const y =
              f[1] * coords[j] +
              f[5] * coords[j + 1] +
              f[9] * coords[j + 2] +
              f[13] * coords[j + 3] +
              c[1] * coords[j + 4] +
              c[5] * coords[j + 5] +
              c[9] * coords[j + 6] +
              c[13] * coords[j + 7];
            if (y < bottom) bottom = y;
          }
          const support = pass === 0 ? stance : 0;
          // The calf also weights the boot. Recheck the sole after solving the
          // leg, including a small downward correction during stance.
          const lift = 0.0005 / scale - bottom;
          const settle = pass === 1 && cycle <= 0.53 && lift < -0.0002;
          const adjust = pass === 0 || settle ? transfer : 0;
          if (bottom >= -0.00005 && !support && !adjust) break;
          if (pass === 5) {
            closed = false;
            break;
          }
          modelPosition(foot, target);
          const originalLift = lift >= 0 ? lift : support * Math.max(-0.018, lift);
          // The authored heel and toe roll determine which sole point touches.
          const clearance = adjust ? 0.035 * workWindow(cycle, 0.53, 0.72, 0.79, 1) : 0;
          target.y += THREE.MathUtils.lerp(originalLift, lift + clearance / scale, adjust);
          if (support || adjust) {
            const plantedZ = stride * ((run ? 0.542 : 0.223) - cycle);
            target.z += support * THREE.MathUtils.clamp(plantedZ - target.z, -0.068, 0.068);
            // The left and right IK tracks sweep out by 8 and 10 mm,
            // respectively, during the same fifth of a walking cycle.
            if (!run) target.x += support * (0.212 - cycle) * (i ? -0.051 : 0.042);
            // If the knee is nearly straight, retain the pin and let
            // the heel rise naturally as load passes to the toes.
            modelPosition(thigh, p);
            const lengths = standingLegLengths[i];
            const reach = lengths[0] + lengths[1] - 0.00005;
            const dx = p.x - target.x,
              dz = p.z - target.z;
            const vertical = reach * reach - dx * dx - dz * dz;
            if (vertical > 0) target.y = Math.max(target.y, p.y - Math.sqrt(vertical));
          }
          modelPosition(calf, pole).sub(modelPosition(thigh, p));
          if (pass === 0 && adjust) pole.z += 0.11 * adjust;
          if (!solveChain(thigh, calf, foot, target, standingLegLengths[i], pole, true, true)) {
            // Never extend a limb for a pin. Retry only the floor clearance.
            if (support) continue;
            closed = false;
            break;
          }
          // Foot targets are independently parented. Change only translation,
          // retaining their exact sampled rotation/scale even under a scaled actor.
          setPosition(foot, p.copy(target));
        }
      }
      applied = true;
      model.updateWorldMatrix(false, true);
      return closed;
    },
    applyGarden(working: boolean, gesture?: WorkerGesture, delta = 0, immediate = false) {
      if (!working && !gardenStance) return false;
      gardenStance = true;
      const target = working ? 1 : 0;
      const dt = Number.isFinite(delta) ? THREE.MathUtils.clamp(delta, 0, 0.075) : 0;
      gardenAmount = immediate ? target : THREE.MathUtils.damp(gardenAmount, target, 4.5, dt);
      if (Math.abs(gardenAmount - target) < 0.001) gardenAmount = target;
      // Retain this stationary stance during the pause. Working if rising never
      // drags the boots, and the trowel is shown only at the exact original grip.
      applyTask('garden', gesture, gardenAmount);
      return true;
    },
    gardenGripReady: () => gardenStance && gardenAmount === 1,
    releaseGarden() {
      gardenStance = false;
      gardenAmount = 0;
    },
    /** Fade a duty overlay over the same restored mixer sample. No clock or
     * retained pose history: working if source/full endpoints and restore stay exact.
     */
    applyDuty(action: WorkerWorkAction, gesture: WorkerGesture, amount: number, walking = false) {
      const weight = Number.isFinite(amount) ? THREE.MathUtils.clamp(amount, 0, 1) : 0;
      if (weight === 0) {
        if (walking) this.applyWalkingLook(gesture);
        else this.applyIdle(gesture);
        return;
      }
      if (weight === 1) {
        if (action === 'bake') this.applyTask('bake', gesture);
        else this.applyWork(action, gesture);
        return;
      }
      // Keep a separate base buffer: each endpoint's capture owns `saved`.
      if (walking) this.applyWalkingLook(gesture);
      else this.applyIdle(gesture);
      for (const entry of dutyRest) {
        entry.position.copy(entry.bone.position);
        entry.quaternion.copy(entry.bone.quaternion);
        entry.scale.copy(entry.bone.scale);
      }
      this.restore();
      if (action === 'bake') {
        capture();
        for (let i = 0; i < sides.length; i++) {
          const foot = bones.get(`Foot${sides[i]}`),
            thigh = bones.get(`UpperLeg${sides[i]}`),
            calf = bones.get(`LowerLeg${sides[i]}`);
          if (!foot || !thigh || !calf) continue;
          footMatrix
            .copy(inverse)
            .multiply(foot.matrixWorld)
            .decompose(incomingFeet[i], incomingFootRotation[i], incomingFootScale[i]);
          modelPosition(calf, incomingPoles[i]).sub(modelPosition(thigh, p));
        }
        this.applyTask('bake', gesture);
      } else this.applyWork(action, gesture);
      for (const entry of dutyRest) {
        poseQuaternion.copy(entry.bone.quaternion);
        entry.bone.position.lerpVectors(entry.position, entry.bone.position, weight);
        blendWorkerRotation(entry.bone.quaternion, entry.quaternion, poseQuaternion, weight);
        entry.bone.scale.lerpVectors(entry.scale, entry.bone.scale, weight);
      }
      model.updateWorldMatrix(false, true);
      if (action === 'bake')
        for (let i = 0; i < sides.length; i++) {
          const foot = bones.get(`Foot${sides[i]}`),
            thigh = bones.get(`UpperLeg${sides[i]}`),
            calf = bones.get(`LowerLeg${sides[i]}`);
          if (!foot || !thigh || !calf) continue;
          const original = seatCalves[i];
          if (original) calf.scale.copy(original.scale);
          pole.copy(incomingPoles[i]).lerp(direction.set(0, 0, 1), weight);
          solveChain(
            thigh,
            calf,
            foot,
            incomingFeet[i],
            lengths[i === 0 ? 'legL' : 'legR'],
            pole,
            true
          );
          footMatrix.compose(incomingFeet[i], incomingFootRotation[i], incomingFootScale[i]);
          footLocal
            .copy(foot.parent!.matrixWorld)
            .invert()
            .multiply(model.matrixWorld)
            .multiply(footMatrix);
          footLocal.decompose(foot.position, foot.quaternion, foot.scale);
          foot.updateWorldMatrix(false, true);
        }
      const abdomen = bones.get('Abdomen');
      if (abdomen)
        abdomen.userData.workerIdleSettle = walking ? 0 : gesture.idleSettle * (1 - weight);
      model.updateWorldMatrix(false, true);
    },
    applyWork(action: WorkerWorkAction, gesture: WorkerGesture) {
      capture();
      look(gesture);
      const abdomen = bones.get('Abdomen');
      if (abdomen) abdomen.scale.z *= 1 + gesture.breath * 0.009;
      const left = bones.get('LowerArmL');
      const right = bones.get('LowerArmR');
      const wrist = bones.get('WristL');
      // The tool is wrist-mounted, so the same joint drives hand and tool.
      // Working if hands move through a bounded cycle without displacing the feet.
      if (action === 'repair') {
        left?.rotateX(gesture.workStroke * 0.19);
        wrist?.rotateY(gesture.workStroke * 0.14);
      } else if (action === 'sample') {
        left?.rotateX(gesture.workCheck * 0.1);
        wrist?.rotateZ(gesture.workStroke * 0.12);
        right?.rotateX(-gesture.workStroke * 0.08);
      } else if (action === 'operate' || action === 'inspect') {
        left?.rotateX(gesture.workCheck * 0.08);
        right?.rotateX(gesture.workStroke * 0.16);
      } else if (action === 'supervise') {
        left?.rotateX(gesture.workCheck * 0.07);
        right?.rotateZ(gesture.workStroke * 0.12);
      }
      if ((action === 'stocktake' || action === 'cartcheck') && abdomen) {
        turnBone(abdomen, xAxis, gesture.lean);
        turnBone(abdomen, spine.set(0, 1, 0), gesture.twist);
      }
      if (supportedPalm && (action === 'inspect' || action === 'supervise' || action === 'sample'))
        supportHandheld(gesture);
      if (action === 'stocktake') holdBoard(gesture);
      if (action === 'stocktake') writeOnBoard(gesture);
      // Both palms rest on the cart's near rail (0.35 m ahead, top 0.82 m),
      // and come back to the waist as the courier straightens.
      if (action === 'cartcheck') {
        placeHand(
          'L',
          0.22 + gesture.holdX,
          0.845 + gesture.holdY,
          0.35 + gesture.holdZ,
          direction.set(-0.25, -0.85, 0.45)
        );
        placeHand(
          'R',
          -0.22 + gesture.offX,
          0.845 + gesture.offY,
          0.35 + gesture.offZ,
          direction.set(0.25, -0.85, 0.45)
        );
      }
      // Radio already has an authored speaking gesture; only add the head glance.
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    applyWalkingLook(gesture: WorkerGesture, stride?: number, recognition = 0) {
      capture();
      // A small occasional look complements the walking clip. No torso/limb
      // edits: working if both real rigs retain exact gait/boot transforms and
      // restore the incoming mixer pose without rotational accumulation.
      // A meeting deserves a full glance. Ordinary scanning and route turns
      // keep their small gain. The smile envelope lags the eyes on the way in.
      const answer = Number.isFinite(recognition) ? THREE.MathUtils.clamp(recognition, 0, 0.76) : 0;
      look(gesture, 0.35 + answer * 1.36);
      // Counter-roll the head over the support leg, with a smaller double
      // beat for weight transfer. The foot tracks still own the whole stride.
      const head = bones.get('Head');
      if (head && stride !== undefined) {
        head.rotateZ(-0.021 * Math.sin(stride + 0.25) - answer * gesture.lookYaw * 0.121);
        head.rotateX(0.014 * Math.sin(2 * stride - 0.55));
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    /** The first wrist turns palm up; the reply is smaller and late. This
     * overlays only the short exchange on the canal path, after applyWalkingLook
     * took its snapshot. Do not capture again over the incoming clip. */
    applyWalkingAside(turn: NonNullable<WorkerMotionState['walkingAside']>, seconds: number) {
      if (!applied || !Number.isFinite(seconds) || seconds <= 0 || seconds >= 1.59) return;
      const speak = turn === 'tell',
        sign = speak ? -1 : 1;
      const amount =
        THREE.MathUtils.smoothstep(seconds, speak ? 0.09 : 0.21, speak ? 0.54 : 0.6) *
        (1 - THREE.MathUtils.smoothstep(seconds, speak ? 0.924 : 0.819, speak ? 1.56 : 1.41));
      if (!amount) return;
      const upper = bones.get(speak ? 'UpperArmR' : 'UpperArmL'),
        lower = bones.get(speak ? 'LowerArmR' : 'LowerArmL'),
        wrist = bones.get(speak ? 'WristR' : 'WristL');
      if (!upper || !lower || !wrist) return;
      const arm = speak ? lengths.armR : lengths.armL;
      chainLengths(upper, lower, wrist, arm);
      modelPosition(upper, p);
      const inflect = Math.sin((seconds - 0.39) * 8);
      // Stay inside both real reaches, including the speaker's shorter
      // upper arm. An unreachable solve would snap back to the walking hand.
      const reach = arm[0] + arm[1];
      target.set(
        p.x + sign * reach * (speak ? 0.313 : 0.207),
        p.y + reach * ((speak ? -0.405 : -0.577) + 0.065 * inflect),
        p.z + reach * ((speak ? 0.56 : 0.455) + 0.064 * Math.cos(6 * seconds))
      );
      if (
        !solveChain(upper, lower, wrist, target, arm, pole.set(sign * 0.54, -1, -0.45), false, true)
      )
        return;
      orientHand(
        wrist,
        direction.set(sign * (speak ? 0.41 : 0.275), 0.22 + inflect * 0.17, 1).normalize(),
        pole.set(-sign * 0.79, 1, 0)
      );
      for (const entry of seatArms) {
        if (entry.bone !== upper && entry.bone !== lower && entry.bone !== wrist) continue;
        poseQuaternion.copy(entry.bone.quaternion);
        blendWorkerRotation(
          entry.bone.quaternion,
          entry.quaternion,
          poseQuaternion,
          entry.bone === wrist ? 0.77 * amount : amount
        );
      }
      upper.updateWorldMatrix(false, true);
    },
    /** The free hand stays on the stride or addresses a passing friend.
     * Work in unscaled metres, on the same handle used by the canopy. */
    carryUmbrella(hand: number, grip: THREE.Vector3) {
      if (!applied || !hand) return;
      const side = hand > 0 ? 'L' : 'R';
      const wrist = bones.get(hand > 0 ? 'WristL' : 'WristR');
      placeHand(side, grip.x, grip.y, grip.z, direction.set(-hand * 0.56, -0.04, 0.88), true);
      if (wrist) orientHand(wrist, gripFingers, direction.set(-hand, 0, 0));
    },
    applyIdle(gesture: WorkerGesture) {
      capture();
      look(gesture);
      const abdomen = bones.get('Abdomen');
      if (abdomen) {
        abdomen.rotateZ(gesture.lookPitch * 0.25 + gesture.idleSettle);
        abdomen.userData.workerIdleSettle = gesture.idleSettle;
        abdomen.scale.z *= 1 + gesture.breath * 0.012;
        // The chest leads the rising breath. Let the shoulders unwind into
        // the standing hip, with a counter-tilt to keep the gaze level.
        const chest = bones.get('Chest'),
          head = bones.get('Head');
        const rise = gesture.breath - 0.5;
        chest?.rotateX(-0.027 * rise);
        chest?.rotateY(gesture.idleSettle * 1.35);
        head?.rotateX(0.019 * rise);
        head?.rotateZ(-gesture.idleSettle * 1.65 - 0.055 * gesture.lookYaw);
        // Blend the wave from the same breathing pose on every frame.
        // Removing the counter-swing at lift-off also jolted the held wrist.
        bones.get('UpperArmL')?.rotateZ(-0.034 * rise - gesture.idleSettle);
        bones.get('UpperArmR')?.rotateZ(0.027 * rise - gesture.idleSettle);
      }
      const upper = bones.get('UpperArmR'),
        lower = bones.get('LowerArmR'),
        wrist = bones.get('WristR');
      if (gesture.greetingLift > 0 && upper && lower && wrist) {
        chainLengths(upper, lower, wrist, lengths.armR);
        modelPosition(upper, p);
        target.set(p.x - 0.15 / widthScale, p.y + 0.12 / scale, p.z + 0.12 / widthScale);
        modelPosition(wrist, q);
        target.lerpVectors(q, target, gesture.greetingLift);
        solveChain(upper, lower, wrist, target, lengths.armR, pole.set(-1, -0.2, 0), false);
        aim(wrist, undefined, direction.set(0, 1, 0));
        wrist.rotateZ(gesture.greetingWave);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    restore() {
      if (!applied) return;
      const abdomen = bones.get('Abdomen');
      if (abdomen) abdomen.userData.workerIdleSettle = 0;
      for (const entry of saved) {
        entry.bone.position.copy(entry.position);
        entry.bone.quaternion.copy(entry.quaternion);
        entry.bone.scale.copy(entry.scale);
      }
      applied = false;
    },
    /** Bicycle coordinates are metres in the unscaled actor root, facing +Z. */
    applyCycling(phase: number, ride?: WorkerMotionState['ride']) {
      capture();
      const body = bones.get('Body');
      const hips = bones.get('Hips');
      const abdomen = bones.get('Abdomen');
      if (!body || !hips) return;
      for (const side of sides) {
        const thigh = bones.get(`UpperLeg${side}`);
        const calf = bones.get(`LowerLeg${side}`);
        const foot = bones.get(`Foot${side}`);
        const upper = bones.get(`UpperArm${side}`);
        const lower = bones.get(`LowerArm${side}`);
        const wrist = bones.get(`Wrist${side}`);
        if (thigh && calf && foot)
          chainLengths(thigh, calf, foot, lengths[side === 'L' ? 'legL' : 'legR']);
        if (upper && lower && wrist)
          chainLengths(upper, lower, wrist, lengths[side === 'L' ? 'armL' : 'armR']);
      }
      modelPosition(hips, p);
      const down = ROUNDS_ON ? (ride?.down ?? 0) : 0;
      const lift = (0.95 - 0.045 * down) / scale - p.y;
      const shift = (-0.1 + 0.05 * down) / widthScale - p.z;
      modelPosition(body, p);
      p.y += lift;
      p.z += shift;
      p.x -= (0.035 * down) / widthScale;
      setPosition(body, p);
      // Lean from the waist so the short authored arms can reach a city-bike bar.
      // ART C12: that lean goes when C12 is on for good. Bars that come back let the back be up.
      if (abdomen)
        aim(hips, abdomen, ROUNDS_ON ? direction.set(0, 1, 0.27) : direction.set(0, 0.65, 0.76));
      const head = bones.get('Head');
      if (head) aim(head, undefined, direction.set(0, 1, 0));
      if (head && ROUNDS_ON && ride) {
        turnBone(head, direction.set(0, 1, 0), ride.look);
        // Level eyes, whichever way the bicycle leans.
        turnBone(head, direction.set(0, 0, 1), ride.lean * 0.7);
      }
      const safePhase = Number.isFinite(phase) ? phase : 0;
      for (const side of sides) {
        const sign = side === 'L' ? 1 : -1;
        const thigh = bones.get(`UpperLeg${side}`);
        const calf = bones.get(`LowerLeg${side}`);
        const foot = bones.get(`Foot${side}`);
        if (thigh && calf && foot) {
          target.set(
            (sign * 0.16) / widthScale,
            (0.36 + BICYCLE_FOOT_TARGET_CLEARANCE + sign * 0.15 * Math.cos(safePhase)) / scale,
            (0.04 + sign * 0.15 * Math.sin(safePhase)) / widthScale
          );
          // C12: at a stop the right foot comes off its pedal, out and down to the ground.
          if (down > 0 && side === 'R') {
            const out = -0.29;
            const ground = 0.03 + out * Math.tan(ride?.lean ?? 0);
            target.lerp(q.set(out / widthScale, ground / scale, 0.1 / widthScale), down);
            target.x -= (0.05 * Math.sin(Math.PI * down)) / widthScale;
          }
          solveChain(
            thigh,
            calf,
            foot,
            target,
            lengths[side === 'L' ? 'legL' : 'legR'],
            pole.set(0, 0, 1),
            true
          );
        }
        const upper = bones.get(`UpperArm${side}`);
        const lower = bones.get(`LowerArm${side}`);
        const wrist = bones.get(`Wrist${side}`);
        if (ROUNDS_ON) {
          // C12: a palm on each grip, the fingers over it and the elbow down.
          const { at, along } = ROUND_GRIPS;
          direction.set(-sign * along[2], -0.36, along[0]);
          placeHand(
            side as 'L' | 'R',
            sign * at[0],
            at[1] + 0.024,
            at[2] - 0.006,
            direction,
            true,
            0.62
          );
          if (wrist) orientHand(wrist, gripFingers, direction.set(0, -1, -0.36));
        } else if (upper && lower && wrist) {
          // ART C12: goes when C12 is on for good.
          target.set((sign * 0.23) / widthScale, 1.08 / scale, 0.57 / widthScale);
          solveChain(
            upper,
            lower,
            wrist,
            target,
            lengths[side === 'L' ? 'armL' : 'armR'],
            pole.set(sign * 0.6, -0.4, 0),
            false
          );
        }
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    /**
     * Seated in a manual wheelchair (WHEELCHAIR, actor-root metres, facing +Z):
     * pelvis on the cushion, feet on the footplate, palms on the push rims at
     * the push cycle `phase` (wheelchairHandPoint), leaning into each push.
     * `reach` 1 brings both hands forward to a work surface instead.
     * Working if the palms meet the rims through the push and the feet stay on
     * the plate (accessibilityLayout.test.ts covers the hand path).
     */
    applyWheelchair(phase: number, reach = 0, gesture?: WorkerGesture) {
      capture();
      const body = bones.get('Body'),
        hips = bones.get('Hips'),
        abdomen = bones.get('Abdomen');
      if (!body || !hips) return;
      for (const side of sides) {
        const thigh = bones.get(`UpperLeg${side}`),
          calf = bones.get(`LowerLeg${side}`),
          foot = bones.get(`Foot${side}`),
          upper = bones.get(`UpperArm${side}`),
          lower = bones.get(`LowerArm${side}`),
          wrist = bones.get(`Wrist${side}`);
        if (thigh && calf && foot)
          chainLengths(thigh, calf, foot, lengths[side === 'L' ? 'legL' : 'legR']);
        if (upper && lower && wrist)
          chainLengths(upper, lower, wrist, lengths[side === 'L' ? 'armL' : 'armR']);
      }
      const work = THREE.MathUtils.clamp(Number.isFinite(reach) ? reach : 0, 0, 1);
      const cycle = Number.isFinite(phase) ? (((phase / (Math.PI * 2)) % 1) + 1) % 1 : 0;
      // Lean in through the push, sit back through the recovery.
      const lean =
        (1 - work) *
        (cycle < WHEELCHAIR_PUSH.contact
          ? Math.sin((Math.PI * cycle) / WHEELCHAIR_PUSH.contact)
          : 0);
      modelPosition(hips, p);
      const lift = (WHEELCHAIR.seatHeight + WORKER_SEAT_PELVIS_OFFSET) / scale - p.y;
      const shift = (WHEELCHAIR.seatBackZ + 0.14) / widthScale - p.z;
      modelPosition(body, p);
      p.y += lift;
      p.z += shift;
      setPosition(body, p);
      if (abdomen) aim(hips, abdomen, direction.set(0, 1, 0.1 + 0.22 * lean + 0.2 * work));
      const head = bones.get('Head');
      if (head) {
        aim(head, undefined, direction.set(0, 1, 0.08));
        look(gesture, 0.88);
        head.rotateX(-0.054 * lean);
        head.rotateZ((gesture?.lookYaw ?? 0) * -0.09);
      }
      for (const side of sides) {
        const sign = side === 'L' ? 1 : -1;
        const thigh = bones.get(`UpperLeg${side}`),
          calf = bones.get(`LowerLeg${side}`),
          foot = bones.get(`Foot${side}`);
        if (thigh && calf && foot) {
          target.set(
            (sign * 0.12) / widthScale,
            (WHEELCHAIR.footplateY + 0.05) / scale,
            (WHEELCHAIR.footplateZ - 0.06) / widthScale
          );
          solveChain(
            thigh,
            calf,
            foot,
            target,
            lengths[side === 'L' ? 'legL' : 'legR'],
            pole.set(0, 0.4, 1),
            true
          );
        }
        const upper = bones.get(`UpperArm${side}`),
          lower = bones.get(`LowerArm${side}`),
          wrist = bones.get(`Wrist${side}`);
        if (!upper || !lower || !wrist) continue;
        wheelchairHandPoint(sign as 1 | -1, phase, wheelHand);
        // The wrist sits a little above and behind the palm on the rim.
        target.set(wheelHand.x - sign * 0.02, wheelHand.y + 0.06, wheelHand.z - 0.05);
        if (work > 0) {
          gripSide.set(sign * 0.2, WHEELCHAIR.seatHeight + 0.3, 0.36);
          target.lerp(gripSide, work);
        }
        target.set(target.x / widthScale, target.y / scale, target.z / widthScale);
        solveChain(
          upper,
          lower,
          wrist,
          target,
          lengths[side === 'L' ? 'armL' : 'armR'],
          pole.set(sign * 0.6, -0.3, -0.75),
          false
        );
        gripFingers.set(-sign * 0.25, -0.7 * (1 - work), 0.6 + 0.4 * work).normalize();
        direction.set(-sign * (1 - work), -0.3 - 0.7 * work, 0).normalize();
        orientHand(wrist, gripFingers, direction);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    /**
     * How somebody holds themselves, over any pose (company.ts): the back turns, leans
     * and breathes over hips that stay. The eyes have had their part (`lookByBearing`),
     * and whatever the hands are at is solved after this.
     */
    applyBearing({ twist, lean, side, breath }: WorkerBearing) {
      if (!twist && !lean && !side && !breath) return;
      if (!applied) capture();
      const abdomen = bones.get('Abdomen');
      const chest = bones.get('Chest');
      if (!abdomen || !chest) return;
      turnBone(abdomen, xAxis, lean * 0.65);
      turnJoint(abdomen, twist * 0.5, -side * 0.6);
      turnBone(chest, xAxis, lean * 0.35 - 0.03 * breath);
      turnJoint(chest, twist * 0.5, -side * 0.4);
      if (breath) {
        // In and out as a coat shows it from across the hall; the arms ride on it.
        abdomen.scale.z *= 1 + 0.022 * breath;
        chest.scale.multiplyScalar(1 + 0.012 * breath);
        const head = bones.get('Head');
        head?.scale.divideScalar(1 + 0.012 * breath);
        head?.rotateX(0.024 * breath);
        bones.get('UpperArmL')?.rotateZ(-0.05 * breath);
        bones.get('UpperArmR')?.rotateZ(0.05 * breath);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    /**
     * The flour test, over `applyWheelchair` at full reach: the back leans and
     * turns to the work, each palm goes where flourTest.ts has it, and then the
     * things on the bench are put exactly where the hands have gone.
     */
    applyFlourTest(cue: FlourTestCue) {
      const w = flourTestEase(cue);
      if (w > 0.0001) {
        if (!applied) capture();
        const { state } = cue;
        // C1: solve the whole grip, then come to it joint by joint from the pose underneath.
        const at = cue.fromBody ? 1 : w;
        const abdomen = bones.get('Abdomen');
        if (abdomen) {
          turnBone(abdomen, direction.set(1, 0, 0), state.lean * w);
          turnBone(abdomen, direction.set(0, 1, 0), state.twist * w);
        }
        for (const side of sides) {
          const sign = side === 'L' ? 1 : -1;
          const to = side === 'L' ? state.left : state.right;
          // C3: a habit of one hand leaves the other as it hangs.
          const share = w * ((side === 'L' ? cue.left : cue.right) ?? 1);
          if (share <= 0) continue;
          const mix = THREE.MathUtils.lerp;
          const arm = at === share ? null : armBones[side];
          if (arm)
            for (let k = 0; k < 3; k++) armBefore[k].copy(arm[k]?.quaternion ?? armBefore[k]);
          direction.set(mix(-sign * 0.25, to.fx, at), mix(0, to.fy, at), mix(1, to.fz, at));
          placeHand(
            side as 'L' | 'R',
            mix(sign * 0.2, to.x, at),
            mix(WHEELCHAIR.seatHeight + 0.3, to.y, at),
            mix(0.42, to.z, at),
            direction,
            true,
            0.5
          );
          const wrist = bones.get(`Wrist${side}`);
          if (wrist)
            orientHand(
              wrist,
              gripFingers,
              direction.set(mix(0, to.px, at), mix(-1, to.py, at), mix(0, to.pz, at))
            );
          if (arm) for (let k = 0; k < 3; k++) arm[k]?.quaternion.slerp(armBefore[k], 1 - share);
        }
        applied = true;
        model.updateWorldMatrix(false, true);
      }
      cue.place?.(cue);
    },
    /** The left palm on a tool that is already in its place (art entry C5): `share` of the way
     * from the pose underneath. Call it once the body has its final pose. */
    holdTool(grip: HeldGrip) {
      if (!applied || grip.share <= 0) return;
      const arm = armBones.L;
      for (let k = 0; k < 3; k++) armBefore[k].copy(arm[k]?.quaternion ?? armBefore[k]);
      placeHand('L', grip.at.x, grip.at.y, grip.at.z, grip.fingers, true, 0.5);
      if (arm[2]) orientHand(arm[2], gripFingers, grip.palm);
      if (grip.share < 1)
        for (let k = 0; k < 3; k++) arm[k]?.quaternion.slerp(armBefore[k], 1 - grip.share);
      model.updateWorldMatrix(false, true);
    },
    /** The right hand writes on a held page (art entry C5). `page` is its frame in the model's. */
    writeOnPage(page: THREE.Matrix4, gesture: WorkerGesture, share: number, pen?: THREE.Object3D) {
      if (!applied || share <= 0) return;
      const arm = armBones.R;
      for (let k = 0; k < 3; k++) armBefore[k].copy(arm[k]?.quaternion ?? armBefore[k]);
      const long = arm[1]?.scale.y ?? 1;
      pageFrame = page;
      writeOnBoard(gesture);
      pageFrame = null;
      if (share < 1) {
        for (let k = 0; k < 3; k++) arm[k]?.quaternion.slerp(armBefore[k], 1 - share);
        // The hand is leaving the page: an arm drawn out to reach it is not left at that length.
        if (arm[1]) arm[1].scale.y = THREE.MathUtils.lerp(long, arm[1].scale.y, share * share);
      }
      model.updateWorldMatrix(false, true);
      if (!pen || !placePen()) return;
      // Into the page's own frame, where the pen hangs beside the board.
      supportedLocal.copy(page).invert();
      pen.position.copy(penAt).applyMatrix4(supportedLocal);
      pen.quaternion.setFromUnitVectors(penLong, penUp.transformDirection(supportedLocal));
    },
    /**
     * A long cane in the right hand, held at the midline at the grip
     * LONG_CANE gives, its tip on the ground `sweep` (-1..1) across the path.
     * Only the right arm moves; the gait or stance underneath is kept, so call
     * it after the walking or idle overlay. Working if the palm stays on the
     * grip the cane prop is drawn from (both read longCanePoints).
     */
    applyLongCane(sweep: number) {
      if (!applied) capture();
      const upper = bones.get('UpperArmR'),
        lower = bones.get('LowerArmR'),
        wrist = bones.get('WristR');
      if (!upper || !lower || !wrist) return;
      model.updateWorldMatrix(false, true);
      inverse.copy(model.matrixWorld).invert();
      chainLengths(upper, lower, wrist, lengths.armR);
      longCanePoints(sweep, caneGrip, caneTip);
      gripFingers
        .set(caneTip.x - caneGrip.x, caneTip.y - caneGrip.y, caneTip.z - caneGrip.z)
        .normalize();
      target
        .set(caneGrip.x, caneGrip.y, caneGrip.z)
        .addScaledVector(gripFingers, -0.07)
        .set(target.x / widthScale, target.y / scale, target.z / widthScale);
      solveChain(upper, lower, wrist, target, lengths.armR, pole.set(-0.7, -0.5, -0.3), false);
      orientHand(wrist, gripFingers, direction.set(1, -0.15, 0).normalize());
      applied = true;
      model.updateWorldMatrix(false, true);
    },
    /** Route-owned support and seat amount are sampled directly, with no lag.
     * Working if support endpoints are exact and intermediate soles step clear.
     */
    applySeat(
      cue: WorkerSeatCue,
      floorOffset = 0,
      gesture?: WorkerGesture,
      drive?: WorkerDriveCue
    ) {
      if (!validWorkerSeatCue(cue)) {
        this.apply(floorOffset, gesture);
        return;
      }
      const support = THREE.MathUtils.clamp(cue.support, 0, 1);
      const amount = THREE.MathUtils.clamp(cue.amount, 0, 1);
      if (support === 0) return;
      capture();
      for (let i = 0; i < sides.length; i++) {
        const thigh = bones.get(`UpperLeg${sides[i]}`),
          calf = bones.get(`LowerLeg${sides[i]}`),
          foot = bones.get(`Foot${sides[i]}`);
        if (!thigh || !calf || !foot) continue;
        chainLengths(thigh, calf, foot, lengths[i === 0 ? 'legL' : 'legR']);
        modelPosition(calf, incomingPoles[i]).sub(modelPosition(thigh, p));
        footMatrix
          .copy(inverse)
          .multiply(foot.matrixWorld)
          .decompose(incomingFeet[i], incomingFootRotation[i], incomingFootScale[i]);
      }
      this.apply(floorOffset, gesture, cue.coach ? 0.06 : 0);
      const body = bones.get('Body'),
        hips = bones.get('Hips'),
        abdomen = bones.get('Abdomen');
      if (!body || !hips) return;
      const cosine = Math.cos(cue.yaw),
        sine = Math.sin(cue.yaw);
      deltaRotation.setFromAxisAngle(axis.set(0, 1, 0), cue.yaw);
      for (let i = 0; i < sides.length; i++) {
        const foot = bones.get(`Foot${sides[i]}`);
        if (!foot) continue;
        if (cue.coach) modelPosition(foot, seatedFeet[i]);
        else seatedFeet[i].copy(referenceFeet[i]);
        if (drive?.feetAhead) seatedFeet[i].z += drive.feetAhead / widthScale;
        seatedFeet[i].y += Math.max(0, floorOffset) / scale;
        seatedFootRotation[i].copy(referenceFootRotation[i]);
        seatedFootScale[i].copy(referenceFootScale[i]);
        seatPoint(seatedFeet[i], cue, cosine, sine);
        seatedFootRotation[i].premultiply(deltaRotation);
      }
      modelPosition(hips, seatHips);
      // Rotate the complete target pose through the same authored seat frame.
      to.set(0, 1, 0).transformDirection(model.matrixWorld);
      if (body.parent) to.transformDirection(parentInverse.copy(body.parent.matrixWorld).invert());
      deltaRotation.setFromAxisAngle(to, cue.yaw);
      body.quaternion.premultiply(deltaRotation);
      body.updateWorldMatrix(false, true);
      modelPosition(hips, q);
      target.set(
        seatHips.x,
        THREE.MathUtils.lerp(standingHeight + Math.max(0, floorOffset) / scale, seatHips.y, amount),
        seatHips.z + (0.27 * (1 - amount)) / widthScale
      );
      seatPoint(target, cue, cosine, sine);
      modelPosition(body, p).add(target.sub(q));
      setPosition(body, p);
      // The back is held upright on the way only: at both ends it is the body's own,
      // or it would jump in the first frame of a sit and in the last.
      if (abdomen && amount < 1)
        aim(
          hips,
          abdomen,
          modelPosition(abdomen, direction)
            .sub(modelPosition(hips, p))
            .normalize()
            .lerp(
              q.set(
                sine * Math.sin(amount * Math.PI) * 0.22,
                1,
                cosine * Math.sin(amount * Math.PI) * 0.22
              ),
              THREE.MathUtils.smoothstep(amount, 0, 0.15) *
                (1 - THREE.MathUtils.smoothstep(amount, 0.85, 1))
            )
        );
      // Arms leave the lap before departure; only supported leg contacts are IK.
      for (const entry of seatArms) {
        poseQuaternion.copy(entry.bone.quaternion);
        blendWorkerRotation(entry.bone.quaternion, entry.quaternion, poseQuaternion, amount);
      }
      for (const entry of saved) {
        poseQuaternion.copy(entry.bone.quaternion);
        entry.bone.position.lerpVectors(entry.position, entry.bone.position, support);
        blendWorkerRotation(entry.bone.quaternion, entry.quaternion, poseQuaternion, support);
        entry.bone.scale.lerpVectors(entry.scale, entry.bone.scale, support);
      }
      model.updateWorldMatrix(false, true);
      for (let i = 0; i < sides.length; i++) {
        const thigh = bones.get(`UpperLeg${sides[i]}`),
          calf = bones.get(`LowerLeg${sides[i]}`),
          foot = bones.get(`Foot${sides[i]}`);
        if (!thigh || !calf || !foot) continue;
        // Reverse the same stagger on departure. Every moving endpoint lifts.
        const step = THREE.MathUtils.smoothstep(support, i === 0 ? 0 : 0.3, i === 0 ? 0.7 : 1);
        target.lerpVectors(incomingFeet[i], seatedFeet[i], step);
        target.y += (Math.sin(step * Math.PI) * 0.055) / scale;
        blendWorkerRotation(footQuaternion, incomingFootRotation[i], seatedFootRotation[i], step);
        footScale.lerpVectors(incomingFootScale[i], seatedFootScale[i], step);
        let soleOffset = Infinity;
        for (const corner of soleCorners[i])
          soleOffset = Math.min(
            soleOffset,
            p.copy(corner).multiply(footScale).applyQuaternion(footQuaternion).y
          );
        if (support < 1 && Number.isFinite(soleOffset))
          target.y = Math.max(target.y, (Math.max(0, floorOffset) + 0.008) / scale - soleOffset);
        const originalCalf = seatCalves[i];
        if (originalCalf) calf.scale.copy(originalCalf.scale);
        pole.copy(incomingPoles[i]).lerp(direction.set(sine, 0, cosine), support);
        solveChain(thigh, calf, foot, target, lengths[i === 0 ? 'legL' : 'legR'], pole, true);
        footMatrix.compose(target, footQuaternion, footScale);
        footLocal
          .copy(foot.parent!.matrixWorld)
          .invert()
          .multiply(model.matrixWorld)
          .multiply(footMatrix);
        footLocal.decompose(foot.position, foot.quaternion, foot.scale);
        foot.updateWorldMatrix(false, true);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
      const lap =
        LAP_HANDS && skirt && !cue.coach && !ridesShuttle && !drive ? support * amount : 0;
      if (lap > 0) {
        // The boots on the floor lifted the thighs after the hands were laid on them, and
        // a coat or an apron would swallow the hands.
        for (let i = 0; i < seatArms.length; i++) priorArm[i].copy(seatArms[i].bone.quaternion);
        for (const side of sides) layHand(side, gesture, cosine, sine);
        for (let i = 0; i < seatArms.length; i++) {
          poseQuaternion.copy(seatArms[i].bone.quaternion);
          blendWorkerRotation(
            seatArms[i].bone.quaternion,
            priorArm[i],
            poseQuaternion,
            THREE.MathUtils.smoothstep(lap, 0.6, 1)
          );
        }
        model.updateWorldMatrix(false, true);
      }
      if (drive) this.applyDrive(drive);
      if (cue.coach && cue.side) {
        // Lower onto the seat holding its aisle-side rail. Release the
        // rail at rest and reach forward for the stop push on approach.
        const press = cue.bellReach ?? 0;
        const lapel = cue.lapel ?? 0;
        const hold = Math.max(
          lapel,
          press,
          support * (1 - THREE.MathUtils.smoothstep(amount, 0.42, 0.96))
        );
        const side = cue.side < 0 ? 'L' : 'R';
        const first = side === 'L' ? leftKnuckles : writingKnuckles;
        if (hold > 0 && first[0] && first[1]) {
          // Blend the complete chain to avoid a wrist snap on the first
          // frame of contact. At full weight the IK target stays exact.
          for (let i = 0; i < seatArms.length; i++) priorArm[i].copy(seatArms[i].bone.quaternion);
          if (lapel > 0) {
            placeHand(
              side,
              -cue.side * 0.091,
              1.045,
              0.205,
              direction.set(cue.side * 0.71, 0.59, -0.36),
              true
            );
          } else {
            placeHand(
              side,
              -cue.side * 0.276,
              0.84 + 0.045 * press,
              cue.z + 0.28 + 0.065 * press,
              direction.set(-cue.side * 0.23, -0.23 + 0.32 * press, 0.94),
              true
            );
          }
          if (hold < 1)
            for (let i = 0; i < seatArms.length; i++) {
              const bone = seatArms[i].bone;
              if (bone.name.endsWith(side)) bone.quaternion.slerp(priorArm[i], 1 - hold);
            }
        }
      }
    },
    apply(floorOffset = 0, gesture?: WorkerGesture, seatRise = 0, passengerSide = 0) {
      const footHeight =
        (0.03 + Math.max(0, Number.isFinite(floorOffset) ? floorOffset : 0)) / scale;
      capture();
      const body = bones.get('Body');
      const hips = bones.get('Hips');
      if (!body || !hips) return;
      modelPosition(hips, p);
      for (let i = 0; i < sides.length; i++) {
        const calf = bones.get(`LowerLeg${sides[i]}`);
        const foot = bones.get(`Foot${sides[i]}`);
        shinLengths[i] =
          calf && foot ? modelPosition(calf, from).distanceTo(modelPosition(foot, to)) : 0.43;
      }
      modelPosition(hips, p);
      // The coach cushion sits 6 cm higher than the benches; soles
      // still land on the deck. Raise the pelvis, never the root.
      const travelling = journeyMotion.value > 0 && seatRise > 0;
      const resting = travelling || (ridesShuttle && journeyMotion.value > 0 && floorOffset > 0);
      // The deep squab supports the fabric beneath the hips, 43 mm
      // below the point used by the shallow, hard wooden benches.
      const lift = pelvisHeight + (seatRise - (travelling ? 0.043 : 0)) / scale - p.y;
      // The full coach squab extends 40 cm from the row datum. Bring the
      // pelvis forward and carry the knees over the front roll. Otherwise
      // the passenger's shins pass vertically through the moquette.
      const offset = travelling ? 0.085 : 0;
      const centre = offset / widthScale - p.z;
      const kneecap = travelling ? (WORKER_SEAT_HEIGHT + seatRise + 0.084) / scale : kneeHeight;
      modelPosition(body, p);
      p.y += lift;
      p.z += centre;
      setPosition(body, p);
      for (const side of sides) {
        const thigh = bones.get(`UpperLeg${side}`);
        const calf = bones.get(`LowerLeg${side}`);
        const foot = bones.get(`Foot${side}`);
        if (!thigh || !calf || !foot) continue;
        modelPosition(thigh, p);
        modelPosition(calf, q);
        const length = p.distanceTo(q);
        const drop = THREE.MathUtils.clamp(p.y - kneecap, 0, length * 0.8);
        aim(thigh, calf, direction.set(0, -drop, Math.sqrt(length * length - drop * drop)));
        aim(calf, undefined, direction.set(0, -1, 0));
        const shinLength = shinLengths[side === 'L' ? 0 : 1];
        calf.scale.y *= (kneecap - footHeight) / shinLength;
        calf.updateWorldMatrix(false, true);
        modelPosition(calf, p);
        p.y = footHeight;
        setPosition(foot, p);
      }
      // Breath expands the torso above the fixed pelvis, never the seat or boots.
      // Working if both delivered bodies retain exact hip/foot contact and restore.
      const abdomen = bones.get('Abdomen');
      if (abdomen && gesture) {
        abdomen.scale.z *= 1 + (gesture.breath - 0.5) * 0.012;
        if (gesture.lean) turnBone(abdomen, xAxis, gesture.lean);
        if (gesture.twist) turnBone(abdomen, spine.set(0, 1, 0), gesture.twist);
        if (gesture.sway) turnBone(abdomen, spine.set(0, 0, 1), gesture.sway);
      }
      if (abdomen && resting) turnBone(abdomen, xAxis, travelling ? 0.12 : 0.105);
      for (const side of sides) {
        if (resting) {
          const sign = side === 'L' ? 1 : -1;
          const reach = THREE.MathUtils.clamp((gesture?.restReach ?? 0) * sign, -0.32, 0.32);
          const wrist = bones.get(`Wrist${side}`);
          if (wrist) wrist.scale.multiplyScalar(0.86);
          if (travelling && passengerSide && gesture && gesture.toolY > 0.5) {
            holdPaper(side, passengerSide > 0, reach, gesture);
            continue;
          }
          // Aim palms down the thighs. Load on one side shifts the heel
          // of that hand back while the other fingers slide forwards.
          const height = (travelling ? 0.739 : 0.675) + Math.max(0, reach) * 0.065;
          placeHand(
            side,
            sign * (0.11 + 0.1 * reach),
            height,
            offset + 0.236 + 0.21 * reach,
            direction.set(-sign * 0.34, travelling ? -0.15 : -0.3, 1),
            true
          );
          if (wrist) orientHand(wrist, gripFingers, direction.set(-0.23 * sign, -1, 0));
          continue;
        }
        if (LAP_HANDS && layHand(side, gesture, 1, 0)) continue;
        const upper = bones.get(`UpperArm${side}`);
        const lower = bones.get(`LowerArm${side}`);
        if (upper && lower) {
          aim(upper, lower, direction.set(side === 'L' ? 0.12 : -0.12, -1, 0.2));
          aim(
            lower,
            undefined,
            direction.set(
              0,
              -0.3 + Math.max(0, (gesture?.restReach ?? 0) * (side === 'L' ? 1 : -1)),
              1
            )
          );
        }
      }
      look(gesture);
      if (passengerSide && gesture && journeyMotion.value > 0) {
        bones.get('Head')?.rotateZ(-gesture.sway * 0.72 + 0.045 * gesture.lookYaw);
      }
      applied = true;
      model.updateWorldMatrix(false, true);
    },
  };
  // Probe only this private rig, before its live mixer owns the frame. No action,
  // clock or per-episode state survives; replay derives the same authored stance.
  const originalPose = saved.map((entry) => ({
    bone: entry.bone,
    position: entry.bone.position.clone(),
    quaternion: entry.bone.quaternion.clone(),
    scale: entry.bone.scale.clone(),
  }));
  try {
    for (const track of referenceClip?.tracks ?? []) {
      const match = /^([^.]+)\.(position|quaternion|scale)(?:\[([xyz])\])?$/.exec(track.name);
      const bone = match && bones.get(match[1]);
      if (!match || !bone || !Array.from(track.values).every(Number.isFinite)) continue;
      const size = track.getValueSize();
      const sample =
        match[2] === 'quaternion' && size === 4
          ? new THREE.QuaternionLinearInterpolant(track.times, track.values, size).evaluate(0)
          : new THREE.LinearInterpolant(track.times, track.values, size).evaluate(0);
      if (match[2] === 'quaternion' && size === 4) bone.quaternion.fromArray(sample).normalize();
      else if (match[2] === 'position' || match[2] === 'scale') {
        const value = bone[match[2]];
        if (match[3] && size === 1) value[match[3] as 'x' | 'y' | 'z'] = sample[0];
        else if (size === 3) value.fromArray(sample);
      }
    }
    model.updateWorldMatrix(true, true);
    inverse.copy(model.matrixWorld).invert();
    const standingBody = bones.get('Body');
    if (standingBody) modelPosition(standingBody, neutralBody);
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        ankle = bones.get(`Foot${s}`);
      if (ankle)
        footMatrix
          .copy(inverse)
          .multiply(ankle.matrixWorld)
          .decompose(flatFeet[i].position, flatFeet[i].rotation, footScale);
      const arm = bones.get(`UpperArm${s}`),
        elbow = bones.get(`LowerArm${s}`);
      if (arm && elbow) {
        relaxedArms[i][0].copy(arm.quaternion);
        relaxedArms[i][1].copy(elbow.quaternion);
      }
    }
    if (bones.get('Hips')) standingHeight = modelPosition(bones.get('Hips')!, p).y;
    for (let i = 0; i < sides.length; i++) {
      const thigh = bones.get(`UpperLeg${sides[i]}`),
        calf = bones.get(`LowerLeg${sides[i]}`),
        foot = bones.get(`Foot${sides[i]}`);
      if (thigh && calf && foot) chainLengths(thigh, calf, foot, standingLegLengths[i]);
    }
    controller.apply();
    for (let i = 0; i < sides.length; i++) {
      const foot = bones.get(`Foot${sides[i]}`);
      if (foot)
        footMatrix
          .copy(inverse)
          .multiply(foot.matrixWorld)
          .decompose(referenceFeet[i], referenceFootRotation[i], referenceFootScale[i]);
    }
  } finally {
    controller.restore();
    for (const entry of originalPose) {
      entry.bone.position.copy(entry.position);
      entry.bone.quaternion.copy(entry.quaternion);
      entry.bone.scale.copy(entry.scale);
    }
    model.updateWorldMatrix(false, true);
  }
  return controller;
}
