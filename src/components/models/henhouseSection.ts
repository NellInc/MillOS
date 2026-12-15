import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLinearDataTexture } from '../../utils/textureGenerator';

export const HENHOUSE_FLOOR_Y = Math.fround(-0.28);
export const HENHOUSE_ROOM = { backX: -0.446, frontX: 0.083, halfZ: 0.27 } as const;
export const FLOOR_HEN = [-0.246, HENHOUSE_FLOOR_Y, 0.069] as const;
const BOWLS = [-0.3, -0.14] as const;
const BOWL_Z = 0.155;
const POSTS = [-0.35, -0.03] as const;

/** Section the real room above the floor, retaining the complete deck and supports.
 * Working if upper positive-Z triangles disappear, lower triangles survive and
 * crossing UV/normal attributes interpolate without modifying cached resources.
 */
export function createHenhouseSection(source: THREE.BufferGeometry): THREE.BufferGeometry {
  if (
    !source.getAttribute('position') ||
    !source.getAttribute('normal') ||
    !source.getAttribute('uv')
  )
    throw new Error('Henhouse section requires authored position, normal and UV attributes');
  const fields = Object.entries(source.attributes).map(([name, attribute]) => ({
    name,
    attribute,
    offset: 0,
    size: attribute.itemSize,
    values: [] as number[],
  }));
  let stride = 0;
  for (const field of fields) {
    field.offset = stride;
    stride += field.size;
  }
  const p = fields.find((field) => field.name === 'position')!.offset;
  const n = fields.find((field) => field.name === 'normal')!.offset;
  const read = (id: number) => {
    const result = new Array<number>(stride);
    for (const field of fields)
      for (let k = 0; k < field.size; k++)
        result[field.offset + k] = field.attribute.getComponent(id, k);
    return result;
  };
  const clip = (polygon: number[][], axis: number, plane: number, sign: number) => {
    const output: number[][] = [];
    if (!polygon.length) return output;
    let a = polygon.at(-1)!;
    let insideA = sign * (a[p + axis] - plane) <= 0;
    for (const b of polygon) {
      const insideB = sign * (b[p + axis] - plane) <= 0;
      if (insideA !== insideB) {
        const t = (plane - a[p + axis]) / (b[p + axis] - a[p + axis]);
        const v = a.map((value, k) => value + (b[k] - value) * t);
        for (let k = 0; k < 3; k++) v[p + k] = Math.fround(v[p + k]);
        v[p + axis] = plane;
        const length = Math.hypot(v[n], v[n + 1], v[n + 2]);
        if (length) for (let k = 0; k < 3; k++) v[n + k] /= length;
        output.push(v);
      }
      if (insideB) output.push(b);
      a = b;
      insideA = insideB;
    }
    return output;
  };
  const emit = (polygon: number[][]) => {
    for (let i = 1; i + 1 < polygon.length; i++) {
      const [a, b, c] = [polygon[0], polygon[i], polygon[i + 1]];
      const ab = [b[p] - a[p], b[p + 1] - a[p + 1], b[p + 2] - a[p + 2]];
      const ac = [c[p] - a[p], c[p + 1] - a[p + 1], c[p + 2] - a[p + 2]];
      if (
        Math.hypot(
          ab[1] * ac[2] - ab[2] * ac[1],
          ab[2] * ac[0] - ab[0] * ac[2],
          ab[0] * ac[1] - ab[1] * ac[0]
        ) < 1e-12
      )
        continue;
      for (const vertex of [a, b, c])
        for (const field of fields)
          for (let k = 0; k < field.size; k++) field.values.push(vertex[field.offset + k]);
    }
  };
  const count = source.index?.count ?? source.getAttribute('position').count;
  for (let i = 0; i < count; i += 3) {
    const triangle = [0, 1, 2].map((k) => read(source.index?.getX(i + k) ?? i + k));
    if (triangle.every((v) => v[p + 1] <= HENHOUSE_FLOOR_Y + 1e-7)) {
      emit(triangle);
      continue;
    }
    if (triangle.every((v) => v[p + 1] >= HENHOUSE_FLOOR_Y)) {
      emit(clip(triangle, 2, 0, 1));
      continue;
    }
    emit(clip(triangle, 1, HENHOUSE_FLOOR_Y, 1));
    emit(clip(clip(triangle, 1, HENHOUSE_FLOOR_Y, -1), 2, 0, 1));
  }
  const geometry = new THREE.BufferGeometry();
  for (const field of fields)
    geometry.setAttribute(field.name, new THREE.Float32BufferAttribute(field.values, field.size));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'henhouse-real-architectural-section';
  return geometry;
}

// The planks are single spans. Bake the contact field in their own plane
// instead of subdividing the deck or laying transparent discs over it.
function deckOcclusion(geometry: THREE.BufferGeometry) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const p = geometry.getAttribute('position');
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) === HENHOUSE_FLOOR_Y) uv.setXY(i, p.getX(i) + 0.68, p.getZ(i) + 0.5);
  }
  geometry.setAttribute('uv1', uv);
  for (let j = 0; j < size; j++) {
    const z = (j + 0.5) / size - 0.5;
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.68;
      let ao = 1;
      for (const bx of BOWLS) {
        const radius2 = ((x - bx) ** 2 + (z - BOWL_Z) ** 2) / 0.0015;
        ao *= 1 - 0.86 * Math.exp(-radius2 * radius2);
      }
      for (const px of POSTS)
        ao *= 1 - 0.86 * Math.exp(-((x - px) ** 2 + (z + 0.045) ** 2) / 0.00045);
      ao *= 1 - 0.77 * Math.exp(-((x - FLOOR_HEN[0]) ** 2 + (z - FLOOR_HEN[2]) ** 2) / 0.0028);
      ao *= 1 - 0.65 * Math.exp(-((x + 0.25) ** 2 / 0.033 + (z + 0.199) ** 2 / 0.013));
      data.fill(Math.round(255 * ao), 4 * (j * size + i), 4 * (j * size + i + 1));
    }
  }
  const texture = createLinearDataTexture(data, size, size);
  texture.channel = 1;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** The cached source graph, maps and geometry remain untouched. */
export function prepareHenhouseSection(source: THREE.Object3D) {
  const model = source.clone(true);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const maps: THREE.Texture[] = [];
  let frame: THREE.Matrix4 | null = null;
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (frame) throw new Error('Henhouse section expects the single authored CoopBody mesh');
    frame = mesh.matrixWorld.clone();
    mesh.geometry = createHenhouseSection(mesh.geometry);
    geometries.push(mesh.geometry);
    const ao = deckOcclusion(mesh.geometry);
    maps.push(ao);
    const cloneMaterial = (sourceMaterial: THREE.Material) => {
      const material = sourceMaterial.clone();
      if (material instanceof THREE.MeshStandardMaterial) material.aoMap = ao;
      material.side = THREE.FrontSide;
      materials.push(material);
      return material;
    };
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(cloneMaterial)
      : cloneMaterial(mesh.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  if (!frame) throw new Error('Henhouse needs a loaded generated CoopBody');
  return {
    model,
    frame: frame as THREE.Matrix4,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      maps.forEach((m) => m.dispose());
    },
  };
}

/** Metre-authored joinery and dry nesting material, kept below 4,000 triangles. */
export function createHenhouseInterior(scale: number) {
  const parts = {
    wood: [] as THREE.BufferGeometry[],
    straw: [] as THREE.BufferGeometry[],
    egg: [] as THREE.BufferGeometry[],
    metal: [] as THREE.BufferGeometry[],
    water: [] as THREE.BufferGeometry[],
    lens: [] as THREE.BufferGeometry[],
  };
  type Kind = keyof typeof parts;
  const add = (
    kind: Kind,
    geometry: THREE.BufferGeometry,
    position: THREE.Vector3Tuple,
    rotation: THREE.Vector3Tuple = [0, 0, 0],
    tint = 0xffffff
  ) => {
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)));
    geometry.translate(...position);
    geometry.scale(scale, scale, scale);
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    if (plain !== geometry) geometry.dispose();
    if (kind === 'wood' || kind === 'metal' || kind === 'straw') {
      const p = plain.getAttribute('position');
      const normal = plain.getAttribute('normal');
      const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
      const c = new THREE.Color(tint);
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / scale;
        const z = p.getZ(i) / scale;
        const shade =
          kind === 'wood'
            ? (0.68 + 0.32 * THREE.MathUtils.smoothstep(y, -0.28, -0.14)) *
              (0.54 + 0.46 * THREE.MathUtils.smoothstep(z, -0.25, -0.108)) *
              (0.76 + 0.24 * normal.getY(i))
            : 1;
        colors.setXYZ(i, c.r * shade, c.g * shade, c.b * shade);
      }
      plain.setAttribute('color', colors);
    }
    parts[kind].push(plain);
  };
  const box = (kind: Kind, p: THREE.Vector3Tuple, size: THREE.Vector3Tuple, tint?: number) =>
    add(kind, new THREE.BoxGeometry(...size), p, undefined, tint);
  // Genuine back-wall lining and cut returns stop just inside the existing shell.
  const boards = [0xf2d9b8, 0xb89d86, 0xeacda6, 0xf9ebc0, 0xd6b79a];
  box('wood', [-0.433, -0.06, -0.128], [0.009, 0.44, 0.25], 0x735449);
  box('wood', [-0.18, -0.06, -0.257], [0.49, 0.44, 0.009], 0x735449);
  for (let i = 0; i < 11; i++) {
    const y = -0.26 + i * 0.04;
    box('wood', [-0.18, y, -0.249], [0.49, 0.0385, 0.008], boards[(i * 3) % 5]);
    box('wood', [-0.425, y, -0.126], [0.008, 0.0385, 0.24], boards[i % 5]);
  }
  for (const x of [-0.412, 0.042]) box('wood', [x, -0.06, -0.232], [0.018, 0.44, 0.022], 0xad806d);
  box('wood', [-0.18, 0.147, -0.221], [0.47, 0.023, 0.04], 0xb39980);
  box('wood', [-0.435, 0.061, -0.004], [0.014, 0.682, 0.014]);
  // Front return begins above the real entrance lintel, never through its opening.
  box('wood', [0.073, 0.237, -0.004], [0.014, 0.344, 0.014]);
  box('wood', [-0.18, 0.402, -0.004], [0.52, 0.014, 0.018]);
  // Two sheltered nest boxes against the back wall, open toward the section.
  for (const x of [-0.335, -0.17]) {
    box('wood', [x, -0.26, -0.177], [0.145, 0.04, 0.13], 0xb1927c);
    box('wood', [x, -0.145, -0.173], [0.159, 0.012, 0.14]);
    for (const side of [-1, 1])
      box('wood', [x + side * 0.073, -0.196, -0.177], [0.009, 0.1, 0.135]);
    box('wood', [x, -0.231, -0.108], [0.15, 0.02, 0.009], 0xeaa374);
    box('wood', [x, -0.219, -0.107], [0.151, 0.004, 0.011], 0xffe4b1);
    for (const side of [-1, 1]) {
      const pin = x + side * 0.067;
      box('metal', [pin, -0.23, -0.103], [0.005, 0.014, 0.002]);
      add(
        'metal',
        new THREE.CylinderGeometry(0.0018, 0.0018, 0.002, 6),
        [pin, -0.23, -0.1015],
        [Math.PI / 2, 0, 0],
        0xffcf77
      );
    }
    add(
      'straw',
      new THREE.TorusGeometry(0.043, 0.009, 4, 16),
      [x, -0.233, -0.176],
      [Math.PI / 2, 0, 0]
    );
    for (let i = 0; i < 68; i++) {
      const a = i * 2.399963;
      const radius = 0.012 + (i % 6) * 0.008;
      add(
        'straw',
        new THREE.PlaneGeometry(0.031, 0.0032).rotateX(-Math.PI / 2),
        [
          x + Math.cos(a) * radius,
          -0.23 + radius * 0.18 + (i % 3) * 0.001,
          -0.176 + Math.sin(a) * radius,
        ],
        [0, -a + 1.1, Math.sin(2 * a) * 0.36],
        boards[i % 5]
      );
    }
  }
  for (const [x, z] of [
    [-0.347, -0.175],
    [-0.322, -0.16],
    [-0.17, -0.175],
  ])
    add(
      'egg',
      new THREE.SphereGeometry(0.011, 10, 6).scale(0.83, 1.14, 0.83),
      [x, -0.215, z],
      [0, 0, Math.sin(x * 70) * 0.71]
    );
  // A supported narrow perch occupies the rear half, leaving the +X exit clear.
  box('wood', [-0.19, -0.126, -0.04], [0.36, 0.018, 0.053], 0xeecc94);
  for (const x of POSTS) {
    box('wood', [x, -0.2075, -0.045], [0.016, 0.145, 0.018], 0xbd987d);
    box('metal', [x, -0.138, -0.045], [0.019, 0.009, 0.025]);
    add(
      'metal',
      new THREE.CylinderGeometry(0.0032, 0.0032, 0.003, 8),
      [x, -0.126, -0.013],
      [Math.PI / 2, 0, 0]
    );
  }
  // A continuous lip, inside face and flat base, resting on the retained GLB deck.
  const bowl = [
    [0, 0],
    [0.024, 0],
    [0.027, 0.003],
    [0.035, 0.031],
    [0.037, 0.032],
    [0.037, 0.034],
    [0.033, 0.034],
    [0.025, 0.006],
    [0, 0.006],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  for (const x of BOWLS) {
    const feed = x === BOWLS[0];
    add(
      'metal',
      new THREE.LatheGeometry(bowl, 20),
      [x, HENHOUSE_FLOOR_Y, BOWL_Z],
      undefined,
      feed ? 0xe0a269 : 0x6daec0
    );
    add(
      feed ? 'straw' : 'water',
      new THREE.CircleGeometry(0.032, 20),
      [x, -0.251, BOWL_Z],
      [-Math.PI / 2, 0, 0]
    );
  }
  const litter = [0xd79851, 0xfadd91, 0xb98055, 0xfff5b4, 0xd5af78];
  for (let i = 0; i < 46; i++) {
    const a = i * 2.399963,
      r = Math.sqrt(i / 46) * 0.028;
    add(
      'straw',
      new THREE.OctahedronGeometry(0.0031).scale(1.4, 0.8, 0.8),
      [BOWLS[0] + Math.cos(a) * r, -0.25 + 0.003 * (1 - r / 0.028), BOWL_Z + Math.sin(a) * r],
      [0, a, 0],
      litter[i % 5]
    );
  }
  // Broken lengths cluster round the boxes; keep the door and the pan bases clear.
  for (let i = 1; i <= 300; i++) {
    const x = -0.401 + 0.41 * ((i * 0.754877666) % 1);
    const z = -0.095 + 0.323 * ((i * 0.569840291) % 1) ** 1.7;
    if (BOWLS.some((bx) => Math.hypot(x - bx, z - BOWL_Z) < 0.043)) continue;
    add(
      'straw',
      new THREE.PlaneGeometry(0.012 + (i % 7) * 0.0026, 0.002).rotateX(-Math.PI / 2),
      [x, HENHOUSE_FLOOR_Y + 0.001 + (i % 5) * 0.0002, z],
      [0, i * 2.399963, 0.053 * Math.sin(i)],
      litter[i % 5]
    );
  }
  box('metal', [-0.18, 0.111, -0.233], [0.018, 0.012, 0.025]);
  box('metal', [-0.18, 0.11, -0.21], [0.045, 0.018, 0.025]);
  box('lens', [-0.18, 0.098, -0.21], [0.034, 0.005, 0.018]);
  return Object.fromEntries(
    Object.entries(parts).map(([name, items]) => {
      const geometry = mergeGeometries(items, false)!;
      items.forEach((item) => item.dispose());
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return [name, geometry];
    })
  ) as Record<Kind, THREE.BufferGeometry>;
}

export interface HenhouseTime {
  source: number;
  admitted: number;
}
/** Uses only admitted simulation seconds; holds never accumulate catch-up motion. */
export function sampleHenhouseTime(
  previous: HenhouseTime,
  source: number,
  running: boolean
): number {
  return previous.admitted + (running ? Math.max(0, source - previous.source) : 0);
}
export function sampleHenhouseGrain(t: number, out: THREE.Vector3): THREE.Vector3 {
  const u = ((t % 1) + 1) % 1;
  return out.set(BOWLS[0] + u * 0.018, -0.247 + Math.sin(u * Math.PI) * 0.009, BOWL_Z - u * 0.025);
}
