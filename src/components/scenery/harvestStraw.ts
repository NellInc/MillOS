import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import {
  FIELD_CENTRE_Z,
  HALF_CROP,
  HARVEST_LANES,
  KNIFE_Z,
  type createHarvestSample,
} from '../../simulation/farmHarvest';
import { createColorDataTexture, hash } from '../../utils/textureGenerator';

/** One stool's three shoots: root x, root z, height, tip lean x, tip lean z.
 * The knife changes what grows from these roots, never their position. */
export const GRAIN_SHOOTS = [
  [0, 0, 1.5, 0.043, 0.065],
  [-0.08, 0.06, 1.36, -0.093, 0.038],
  [0.09, -0.06, 1.25, 0.063, -0.096],
] as const;
export const tillerReach = (j: number) => 0.19 + 0.165 * (0.5 + 0.5 * Math.sin(4.23 * j + 0.7));

type Stool = { x: number; z: number; seed: number };
export function placeStool(node: THREE.Object3D, { x, z, seed }: Stool) {
  node.position.set(x, 0, z);
  node.rotation.set(0, Math.abs(seed) % Math.PI, 0);
  node.scale.setScalar(0.8 + (Math.abs(seed) % 0.4));
}

// Match the live culms and the eleven tillers. Dark at the foot, angled
// pale cut across the hollow at the top. 43 triangles (formerly 54).
export function cutStool() {
  const points: number[] = [],
    colours: number[] = [],
    indices: number[] = [];
  const light = new THREE.Color();
  const tip = (x: number, y: number, z: number, color: string) => {
    light.set(color).toArray(colours, points.length);
    points.push(x, y, z);
  };
  for (const [x, z, , dx, dz] of GRAIN_SHOOTS) {
    const i = points.length / 3;
    for (let j = 0; j < 3; j++) {
      const a = j * ((Math.PI * 2) / 3),
        u = Math.sin(a),
        v = Math.cos(a);
      tip(x + 0.021 * u, 0, z + 0.021 * v, '#74522e');
      tip(
        x + 0.0165 * u + dx * 0.08,
        0.191 + dx * 0.21 + v * 0.015,
        z + 0.0165 * v + dz * 0.08,
        '#ebc676'
      );
      const s = i + 2 * j,
        t = i + 2 * ((j + 1) % 3);
      indices.push(s, t, s + 1, t, t + 1, s + 1);
    }
    indices.push(i + 1, i + 3, i + 5);
  }
  for (let j = 0; j < 11; j++) {
    const a = j * 2.39996,
      u = Math.sin(a),
      v = Math.cos(a),
      r = tillerReach(j) * 0.435;
    const i = points.length / 3;
    const lean = 0.015 + 0.049 * hash(j, 412);
    const h = 0.071 + 0.116 * hash(j, 413);
    for (const side of [-1, 1]) {
      tip(u * r + v * 0.015 * side, 0, v * r - u * 0.015 * side, '#785529');
      tip(
        u * (r + lean) + v * 0.009 * side,
        h + side * 0.011,
        v * (r + lean) - u * 0.009 * side,
        j % 2 ? '#dbaf63' : '#efce81'
      );
    }
    indices.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}

// A ribbon of loose straw from the chopper. The creased, jointed fibres
// overlap from dark underlayer to sunlit tips. A clear border keeps the
// outline ragged; the narrow white margin colours the free-standing wisps.
export function choppedStraw() {
  const w = 512,
    h = 256,
    data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (i % w < 8 && i < 8 * w) data.fill(255, i * 4, i * 4 + 4);
    else {
      data[i * 4] = 178;
      data[i * 4 + 1] = 125;
      data[i * 4 + 2] = 66;
    }
  }
  for (let i = 0; i < 1024; i++) {
    const a = (hash(i, 49) - 0.5) * Math.PI,
      dx = Math.sin(a),
      dz = Math.cos(a);
    const length = 21 + 66 * hash(i, 57),
      radius = 0.91 + 1.32 * hash(i, 32);
    const cx = 261 + (hash(i, 8) + hash(i, 9) - 1) * (236 - (Math.abs(dx) * length) / 2);
    const cz = 128 + (hash(i, 21) * 2 - 1) * (120 - (dz * length) / 2);
    const bend = (hash(i, 65) - 0.5) * 7;
    const shade = 0.57 + 0.29 * (i / 1024) + 0.22 * hash(i, 92);
    const joint = 0.18 + hash(i, 66) * 0.59;
    for (let k = 0; k < length; k += 0.57) {
      const t = k / length;
      const band = Math.abs(t - joint) * length;
      const ring = band < 1 ? 0.68 : band < 2 ? 1.19 : 1;
      const half = radius * (1 - 0.27 * t) * (band < 2 ? 1.18 : 1);
      for (let stripe = -half; stripe <= half; stripe += 0.71) {
        const cross = stripe + bend * 4 * t * (1 - t);
        const x = Math.floor(cx + dx * (k - length * 0.5) + dz * cross);
        const z = Math.floor(cz + dz * (k - length * 0.5) - dx * cross);
        const p = 4 * (x + w * z);
        const value = shade * ring * (1.08 - 0.31 * (stripe / half) ** 2 + 0.07 * t);
        data[p] = 249 * value;
        data[p + 1] = (183 + 20 * t) * value;
        data[p + 2] = (83 + 34 * t) * value;
        data[p + 3] = 255;
      }
    }
  }
  const map = createColorDataTexture(new Uint8Array(data.buffer), w, h);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 4;
  return map;
}

export function strawCrest() {
  const g = new THREE.PlaneGeometry(2.08, 1.13, 6, 3).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  const points = Array.from(p.array),
    tex = Array.from(uv.array),
    colours: number[] = [];
  const indices = Array.from(g.index!.array);
  for (let i = 0; i < p.count; i++) {
    const peak = Math.max(0, 1 - Math.abs(p.getX(i)) / 0.963) ** 2 * (1 - 3.14 * p.getZ(i) ** 2);
    points[i * 3 + 1] = 0.09 * peak - 0.004;
    tex[i * 2] = 0.033 + 0.967 * uv.getX(i);
    const occlusion = 0.59 + 0.41 * peak;
    colours.push(occlusion, occlusion, occlusion);
  }
  for (let j = 0; j < 4; j++) {
    const i = points.length / 3;
    const x = (j - 1.5) * 0.154,
      z = 0.392 * Math.sin(j * 4.31 + 0.17);
    for (const t of [-1, 0, 1])
      for (const side of [-1, 1]) {
        points.push(
          x + t * (0.088 + 0.029 * j) + side * 0.007,
          0.127 - 0.009 * j - 0.134 * t * t,
          z + t * 0.15 - side * 0.01
        );
        colours.push(1, 0.74, 0.33);
        tex.push(0.007, 0.015);
      }
    for (const v of [i, i + 2]) indices.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}

const STATIONS = 20;
const STEP = 0.66;
const FALL = 3.75; // metres aft: discharge at -2.42, then about 1.33 m of flight
export const SWATH_COUNT = STATIONS * HARVEST_LANES.length;
export function populateResidue(
  stubble: THREE.InstancedMesh,
  swath: THREE.InstancedMesh,
  roots: readonly (Stool & { cut: number })[],
  winter: boolean,
  // E7 drills its stubble. ART E7: `placeStool` goes when E7 is on for good
  place: (node: THREE.Object3D, root: Stool & { cut: number }) => void = placeStool
) {
  const node = new THREE.Object3D(),
    tint = new THREE.Color();
  const pale = new THREE.Color(winter ? '#ffa066' : '#fff6cc');
  roots.forEach((root, i) => {
    place(node, root);
    const lane = HARVEST_LANES[Math.floor(root.cut * HARVEST_LANES.length)];
    const pressed = Math.abs(root.x - lane) > 0.8;
    node.scale.y = (pressed ? 0.38 : 0.86) + 0.22 * Math.sin(root.seed * 1.71);
    node.updateMatrix();
    const index = roots.length - 1 - i;
    stubble.setMatrixAt(index, node.matrix);
    stubble.setColorAt(index, tint.set('#fff6df').lerp(pale, 0.54 + 0.45 * Math.cos(root.seed)));
  });
  for (let i = 0; i < SWATH_COUNT; i++) {
    const lane = Math.floor(i / STATIONS),
      sign = lane % 2 ? -1 : 1;
    const x = HARVEST_LANES[lane] + 0.076 * Math.sin(i * 0.68) + 0.112 * (hash(i, 5) - 0.5);
    const z = FIELD_CENTRE_Z + sign * (((i % STATIONS) + 0.5) * STEP - HALF_CROP);
    node.position.set(x, 0, z);
    node.rotation.y = (hash(i, 82) < 0.5 ? 0 : Math.PI) + 0.26 * (hash(i, 74) - 0.5);
    node.scale.set(0.76 + 0.35 * hash(i, 37), 0.82 + 0.53 * hash(i, 43), 0.87 + 0.19 * hash(i, 71));
    node.updateMatrix();
    swath.setMatrixAt(i, node.matrix);
    swath.setColorAt(
      i,
      tint
        .set('#ffefd1')
        .lerp(pale, hash(i, 28))
        .multiplyScalar(0.81 + 0.32 * hash(i, 27))
    );
    // E7: the rows are straw of the crop they came from, not orange beside it.
    if (place !== placeStool) {
      swath.getColorAt(i, tint);
      swath.setColorAt(i, tint.setRGB(tint.r * 0.74, tint.g * 0.93, tint.b * 1.45));
    }
  }
  swath.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (const layer of [stubble, swath]) {
    layer.position.y = EXTERIOR_LAYERS.ground;
    layer.count = layer.instanceMatrix.count;
    layer.instanceMatrix.needsUpdate = true;
    layer.instanceColor!.needsUpdate = true;
    layer.computeBoundingSphere();
  }
}

type Pose = ReturnType<typeof createHarvestSample>;

// The last drawn instance is next through the head. Each crop publishes
// only its final handful of standing stools: first ID, local cut Z, signed
// engagement and the field origin in world Z. No per-root uploads.
export const GRAIN_FEED = {
  north: { value: new THREE.Vector4() },
  south: { value: new THREE.Vector4() },
};
export const FEED_REACH = 0.8;

export function presentFeed(
  out: THREE.Vector4,
  roots: readonly Stool[],
  standing: number,
  pose: Pose,
  fieldZ: number,
  reduced: boolean
) {
  if (reduced || pose.returning || !standing) return out.set(roots.length, 0, 0, fieldZ);
  const dir = pose.pass % 2 ? 1 : -1;
  const z = pose.z + dir * KNIFE_Z;
  let first = standing;
  while (first > 0) {
    const root = roots[first - 1];
    if (Math.abs(root.z - z) >= FEED_REACH || Math.abs(root.x - pose.x) >= 1.5) break;
    first--;
  }
  // Fade in on the short approach, before the first root is cut. The next
  // lane is sorted directly beside this one, but faces the opposite way.
  const approach = THREE.MathUtils.smoothstep(dir * (z - FIELD_CENTRE_Z) + HALF_CROP, -0.42, 0);
  return out.set(first, z, dir * approach, fieldZ);
}

// Only the leading patch changes height. Re-seat the old leader on a seek;
// a held frame writes no buffer, and the whole layer subsides at regrowth.
// The chopper continues beyond the last cut until it reaches the headland.
export function updateWindrow(mesh: THREE.InstancedMesh, pose: Pose) {
  const along = (pose.z - FIELD_CENTRE_Z) * (pose.pass % 2 ? 1 : -1);
  const station = (along + HALF_CROP - FALL) / STEP;
  const poured = pose.returning
    ? SWATH_COUNT
    : (pose.pass - 1) * STATIONS + THREE.MathUtils.clamp(station, 0, STATIONS);
  const count = pose.growth === 1 ? 0 : Math.ceil(poured);
  const matrices = mesh.instanceMatrix;
  if (mesh.count && count !== mesh.count) {
    const old = (mesh.count - 1) * 16 + 13;
    if (matrices.array[old] !== 0) {
      matrices.array[old] = 0;
      matrices.needsUpdate = true;
    }
  }
  if (count) {
    const y = (count - 1) * 16 + 13;
    const depth = Math.fround(-0.175 * (count - poured) ** 2);
    if (matrices.array[y] !== depth) {
      matrices.array[y] = depth;
      matrices.needsUpdate = true;
    }
  }
  mesh.count = count;
  mesh.position.y = EXTERIOR_LAYERS.ground - 0.175 * pose.growth;
  return !pose.returning && station >= -0.65 && station < STATIONS;
}
