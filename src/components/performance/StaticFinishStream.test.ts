import { applyCivicLampShadows, CIVIC_SHADOW_ATLAS } from '../../shaders/civicLampShadows';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { applyBatchWorldSurface } from '../../utils/worldSurface';
import { collectStaticBatchCandidates, createStaticMeshBatches } from './StaticMeshBatch';

const hardware = () => {
  const root = new THREE.Group();
  const parts = [0.11, 0.29, 0.49, 0.71].map((roughness, i) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(i + 1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness, metalness: 0.1 * i, color: 0x345678 + i })
    );
    mesh.position.set(5 * i + 1, 1, 1);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });
  const batch = () =>
    createStaticMeshBatches(
      root,
      collectStaticBatchCandidates(root),
      'hardware',
      2,
      applyBatchWorldSurface
    );
  return { parts, batch };
};

it('submits four unrelated finishes together with exact indexed corners and material values', () => {
  const { parts, batch } = hardware();
  const batches = batch();
  expect(batches).toHaveLength(1);
  const mesh = batches[0].mesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
  const { geometry, material } = mesh;
  const finish = geometry.getAttribute('millFinish');
  const color = geometry.getAttribute('color');
  let vertex = 0;
  let corner = 0;
  for (const part of parts) {
    const source = part.geometry;
    expect(source.hasAttribute('millFinish')).toBe(false);
    for (const index of source.index!.array) {
      expect(geometry.index!.getX(corner++)).toBe(vertex + index);
    }
    for (let j = 0; j < source.attributes.position.count; j++, vertex++) {
      expect(finish.getX(vertex)).toBe(Math.fround(part.material.roughness));
      expect(finish.getY(vertex)).toBe(Math.fround(part.material.metalness));
      expect([color.getX(vertex), color.getY(vertex), color.getZ(vertex)]).toEqual(
        part.material.color.toArray().map(Math.fround)
      );
      expect(geometry.attributes.position.getX(vertex)).toBe(
        source.attributes.position.getX(j) + part.position.x
      );
    }
  }
  expect(geometry.index!.count).toBe(corner);
  expect(finish.count).toBe(vertex);
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(material.customProgramCacheKey()).toMatch(/_mill_finish_v1$/);
  expect(shader.vertexShader).toContain('vMillFinish = millFinish;');
  expect(shader.fragmentShader).toContain('float roughnessFactor = vMillFinish.x;');
  expect(shader.fragmentShader).toContain('float metalnessFactor = vMillFinish.y;');
  expect(shader.fragmentShader).toContain('uSurfStrength');
  batches[0].releaseControl?.();
});

it('keeps incompatible profiles, shadow flags, textures, spatial cells and mirrored geometry separate', () => {
  for (const change of [
    (mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>) => {
      mesh.material.metalness = 0.9;
    },
    (mesh: THREE.Mesh) => {
      mesh.receiveShadow = false;
    },
    (mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>) => {
      mesh.material.roughnessMap = new THREE.Texture();
    },
    (mesh: THREE.Mesh) => {
      mesh.position.x = 200;
    },
    (mesh: THREE.Mesh) => {
      mesh.scale.x = -1;
    },
  ]) {
    const { parts, batch } = hardware();
    change(parts[0]);
    expect(batch()).toHaveLength(0);
  }
});

it('keeps the civic wrapper outermost across repeated scene sweeps', () => {
  const old = CIVIC_SHADOW_ATLAS.value;
  const atlas = new THREE.Texture();
  try {
    CIVIC_SHADOW_ATLAS.value = atlas;
    const [output] = hardware().batch();
    const material = output.mesh.material as THREE.MeshStandardMaterial;
    expect(material.customProgramCacheKey()).toContain('_mill_finish_v1|');
    expect(applyCivicLampShadows(material)).toBe(false);
    output.releaseControl?.();
  } finally {
    CIVIC_SHADOW_ATLAS.value = old;
    atlas.dispose();
  }
});

it('samples a shared vertex stream once per scan and reads edits on the next scan', () => {
  const root = new THREE.Group();
  const box = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  const position = box.attributes.position;
  const get = position.getComponent.bind(position);
  let reads = 0;
  position.getComponent = (vertex, component) => {
    reads++;
    return get(vertex, component);
  };
  root.add(new THREE.Mesh(box, material));
  const [first] = collectStaticBatchCandidates(root);
  const single = reads;
  expect(single).toBeGreaterThan(0);
  for (let i = 1; i < 96; i++) root.add(new THREE.Mesh(box, material));
  reads = 0;
  const shared = collectStaticBatchCandidates(root);
  expect(shared).toHaveLength(96);
  expect(reads).toBe(single);
  expect(shared.every((c) => c.geometrySignature === first.geometrySignature)).toBe(true);
  position.setX(0, 5);
  position.needsUpdate = true;
  const edited = collectStaticBatchCandidates(root);
  expect(edited.every((c) => c.geometrySignature !== first.geometrySignature)).toBe(true);
});
