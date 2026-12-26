import { expect, it } from 'vitest';
import * as THREE from 'three';
import { batchLightBlocks, installCasterCache, pageStaticMerge } from './passBatches';
import { setVisualTerm } from '../../runtime/visualTerms';

/** How many faces a packet draws of each wall, by the wall's left edge. */
function facesDrawn({ geometry }: THREE.Mesh): Record<number, number> {
  const { index, drawRange, attributes } = geometry;
  const found: Record<number, number> = {};
  for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index!.getX(i + k));
    if (new Set(corners).size < 3) continue;
    const left = Math.min(...corners.map((v) => attributes.position.getX(v)));
    found[left] = (found[left] ?? 0) + 1;
  }
  return found;
}

it('packs exact stone streams and visible trees into the sun draw only, including a failed pass', () => {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.position.set(0, 0, 5);
  const camera = new THREE.PerspectiveCamera();
  const shadow = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(shadow.projectionMatrix);
  const walls = [-2, 0, 2].map((x) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([x, 0, -4, x + 1, 0, -4, x, 1, -4], 3)
    );
    g.setIndex(Array.from({ length: 1024 }, () => [0, 1, 2, 0, 2, 1]).flat());
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g);
    m.castShadow = true;
    scene.add(m);
    pageStaticMerge(m);
    return m;
  });
  const original = walls.map((m) => m.geometry);
  const forest = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ alphaTest: 0.5 }),
    2
  );
  forest.name = 'proc-flora-test';
  forest.castShadow = true;
  forest.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-20, 0, -4));
  forest.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, -4));
  scene.add(forest, sun, sun.target);
  scene.updateMatrixWorld();
  let visits = 0;
  const renderer = {
    info: { programs: [] },
    xr: { isPresenting: false },
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      type: THREE.PCFShadowMap,
      render() {
        const stone = scene.getObjectByName('architecture-depth') as THREE.Mesh;
        const grove = scene.getObjectByName('architecture-grove') as THREE.InstancedMesh;
        if (!visits++) {
          expect(stone).toBeUndefined();
          expect(grove).toBeUndefined();
          return;
        }
        expect(stone.intersectsFrustum(frustum)).toBe(true);
        // Both sides of each: the depth draw leaves out the one turned to the sun.
        expect(facesDrawn(stone)).toEqual(
          visits === 2 ? { [-2]: 2048, 0: 2048, 2: 2048 } : { [-2]: 2048, 2: 2048 }
        );
        expect(grove.intersectsFrustum(frustum)).toBe(true);
        expect(grove.count).toBe(1);
        expect(grove.material).toBe(forest.material);
        expect(grove.instanceMatrix.array[12]).toBe(2);
        expect(forest.castShadow).toBe(false);
        if (visits === 3) throw Error('interrupted');
      },
    },
  } as unknown as THREE.WebGLRenderer;
  const release = installCasterCache(renderer),
    batches = batchLightBlocks(renderer);
  const draw = () => renderer.shadowMap.render([sun], scene, camera);
  try {
    setVisualTerm('routeArchitecture', 0);
    draw();
    setVisualTerm('routeArchitecture', 1);
    batches.update(camera);
    draw();
    walls[1].visible = false;
    expect(draw).toThrow('interrupted');
    expect(scene.children).toHaveLength(6);
    expect(forest.castShadow).toBe(true);
    walls.forEach((w, i) => {
      expect(w.castShadow).toBe(true);
      expect(w.geometry).toBe(original[i]);
    });
  } finally {
    release();
    batches.dispose();
    for (const g of original) g.dispose();
    forest.dispose();
    forest.geometry.dispose();
  }
});
