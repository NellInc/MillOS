import * as THREE from 'three';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { WORKER_HAIR_FIT } from './workerHeadClosure';
import { WORKER_EYE_CENTRES } from './SharedWorkerGeometries';
import { skinDepth } from './workerPortrait';
import type { WorkerAppearance } from './workerTypes';

// Atelier's oriented-disc variant: a shared three-sigma kernel, projected
// by the real surface tangent frame. Sampled once, lit in the room, no
// screen-facing sprites, camera sort per strand or per-frame CPU skinning.
let kernel: THREE.DataTexture | undefined;
function gaussian() {
  if (kernel) return kernel;
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5;
    const y = (Math.floor(i / size) + 0.5) / size - 0.5;
    pixels[i * 4 + 1] = Math.round(255 * Math.exp(-18 * (x * x + y * y)));
  }
  kernel = createLinearDataTexture(pixels, size, size);
  kernel.wrapS = kernel.wrapT = THREE.ClampToEdgeWrapping;
  return kernel;
}

export function consolePortrait(
  skin: THREE.SkinnedMesh,
  head: THREE.Object3D,
  appearance: WorkerAppearance,
  hair: THREE.BufferGeometry
) {
  const { bodyType, hairStyle } = appearance;
  if (!skin.geometry.index || hairStyle === 'bald') return null;
  const small = bodyType === 'feminine';
  const positions: number[] = [],
    normals: number[] = [],
    colours: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const centre = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const along = new THREE.Vector3(),
    across = new THREE.Vector3(),
    corner = new THREE.Vector3();
  // Dimensions below are standard deviations in millimetres. Keep the
  // long axis on the triangle, including at the return around the temple.
  function dab(angle: number, length: number, width: number, dye: THREE.Color, opacity: number) {
    along.set(Math.cos(angle), Math.sin(angle), 0).projectOnPlane(normal).normalize();
    across.crossVectors(normal, along);
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const u = i & 1,
        v = i >> 1;
      corner
        .copy(centre)
        .addScaledVector(normal, 0.00065)
        .addScaledVector(along, (2 * u - 1) * 0.003 * length)
        .addScaledVector(across, (2 * v - 1) * 0.003 * width);
      positions.push(corner.x, corner.y, corner.z);
      normals.push(normal.x, normal.y, normal.z);
      colours.push(dye.r, dye.g, dye.b, opacity);
      uv.push(u, v);
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }

  const depth = skinDepth(skin, head, 0.035, 0.135);
  const eye = WORKER_EYE_CENTRES[bodyType][1] * 1000;
  function seat(x: number, y: number) {
    x *= 0.001;
    y *= 0.001;
    const z = depth(x, y);
    if (!(z > 0.084 && z < 0.14)) return false;
    centre.set(x, y, z);
    const d = 0.0005;
    normal.set(depth(x - d, y) - depth(x + d, y), depth(x, y - d) - depth(x, y + d), 2 * d);
    if (!Number.isFinite(normal.lengthSq())) return false;
    normal.normalize();
    return true;
  }
  const rose = new THREE.Color(small ? '#af433c' : '#d6634c');
  const ink = new THREE.Color(small ? '#3e1d24' : '#75382c');
  const pearl = new THREE.Color(small ? '#edaa78' : '#ffdbac');
  for (const s of [-1, 1]) {
    // The moving aperture owns the lash. Sculpt a second, still contour
    // below the lid and a warm canthus just outside its swept envelope.
    for (let i = -2; i <= 2; i++) {
      const depth =
        appearance.coachRole === 'driver' ? 1.8 : appearance.coachRole === 'reader' ? 0.9 : 0;
      const y = eye - 13 + 0.9 * i * i - depth * (1 - 0.18 * i * i);
      if (seat(s * (40 + 6 * i), y))
        dab(s * i * 0.23, 4, 1.45 + 0.22 * depth, ink, 0.49 + 0.1 * depth);
      if (seat(s * (40 + 6 * i), y - 2.7)) dab(s * i * 0.23, 3.8, 1.2, pearl, 0.4);
    }
    if (seat(s * 57, eye - 1)) dab(s * 0.37, 3.2, 1.3, ink, 0.59);
    if (seat(s * 22, eye - 2)) dab(-s * 0.68, 2.5, 1.8, rose, 0.56);
    for (const x of [36, 48, 60]) {
      if (seat(s * x, eye - 33 + (x - 36) * 0.24)) dab(s * 0.32, 8, 6, rose, 0.28);
    }
    if (seat(s * 56, eye - 20)) dab(s * 0.36, 7, 2.8, pearl, 0.32);
    // Lower lid fold, orbit and the two peaks of the upper lip. The
    // moving mouth and eyelid surfaces stay clear of the painted planes.
    const lips = eye > 105 ? 18 : 24;
    if (seat(s * 7, lips + 4.8)) dab(-s * 0.31, 5, 1.6, rose, 0.54);
    if (seat(s * 6, lips - 4.6)) dab(s * 0.13, 4.8, 1.05, pearl, 0.51);
    if (seat(s * 17, lips + 2.6)) dab(-s * 0.22, 4.8, 1.3, ink, 0.36);
    if (seat(s * 55, eye - 8)) dab(s * 0.56, 5.4, 1.25, ink, 0.43);
    if (seat(s * 62, eye - 6)) dab(s * 0.4, 4.8, 0.84, ink, 0.32);
    if (seat(s * 28, eye - 12)) dab(-s * 0.34, 4.7, 1.2, rose, 0.43);
    // Soft ridge of the nose and the shadow just under each nostril.
    if (seat(s * 11, lips + 21)) dab(s * 0.25, 3.4, 1.52, ink, 0.55);
    if (seat(s * 13, lips + 25)) dab(-s * 0.32, 2.9, 2.31, rose, 0.47);
    if (seat(s * 5, lips + 30)) dab(-s * 0.2, 2.6, 4.7, pearl, 0.47);
    // The cheek rolls into the side of the nose and then out again
    // above the mouth. Break the crease at the moving corner of the lip.
    const weathered = appearance.coachRole === 'reader' || (!small && !appearance.coachRole);
    for (let j = 0; j < 4; j++) {
      const x = 17 + j * 3.6 + (s > 0 ? 0.75 : 0);
      const y = lips + 20 - j * 4;
      if (seat(s * x, y)) dab(-s * 0.95, 3.4, 1.16, ink, weathered ? 0.36 : 0.16);
      if (seat(s * (x + 2.8), y + 0.8)) dab(-s * 0.87, 3.1, 1.08, pearl, weathered ? 0.29 : 0.2);
    }
    // Broken asymmetric arc of sun freckles across the cheekbone.
    for (let i = 0; i < (small ? 8 : 13); i++) {
      const x = 19 + i * 3.6 + 2 * Math.sin(i * 17 + s);
      if (seat(s * x, eye - 28 + 0.14 * x + 4 * Math.cos(i * 8 + s))) {
        dab(s * 0.29, 0.78 + 0.25 * Math.cos(i * 4), 0.68, ink, 0.58);
      }
    }
  }

  // Trace the actual fitted cap and its ridges. The flexible tail is
  // behind the skull and never contributes a sample.
  const scale = WORKER_HAIR_FIT[bodyType][hairStyle];
  const shell = new THREE.Mesh(hair, skin.material);
  shell.scale.set(scale * (small ? 0.92 : 1), scale, scale);
  shell.position.y = WORKER_HAIR_FIT.offsetY;
  shell.updateMatrixWorld();
  const transform = new THREE.Matrix3().getNormalMatrix(shell.matrixWorld);
  const ray = new THREE.Raycaster();
  const silk = new THREE.Color(small ? '#95604a' : '#cc9060');
  const root = new THREE.Color(appearance.hairColor).multiplyScalar(0.24);
  for (let strand = -11; strand <= 11; strand++) {
    const slope = small ? -strand * 0.055 : 0.68;
    for (let row = 0; row < 5; row++) {
      const x = strand * 9 + row * 9 * slope;
      const y = (small ? 174 : 184) - 0.0032 * x * x + row * 10 + 3 * Math.sin(strand * 4);
      ray.ray.origin.set(x * 0.001, y * 0.001, 0.32);
      ray.ray.direction.set(0, 0, -1);
      const hit = ray.intersectObject(shell, false)[0];
      if (!hit?.face || hit.point.z < 0.045) continue;
      centre.copy(hit.point);
      normal.copy(hit.face.normal).applyNormalMatrix(transform);
      const lit = strand % 3 !== 0;
      dab(
        Math.atan2(1, slope) + 0.15 * Math.sin(row + strand),
        5.8,
        lit ? 0.91 : 1.8,
        lit ? silk : root,
        lit ? 0.29 : 0.62
      );
    }
  }
  if (!indices.length) return null;
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
  g.setAttribute('uv', new THREE.Uint8BufferAttribute(uv, 2));
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    alphaMap: gaussian(),
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'console-portrait-splats';
  mesh.receiveShadow = true;
  return mesh;
}
