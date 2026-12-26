import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import {
  pigWallowColour,
  pigWallowNormal,
  pigWallowRoughness,
  WALLOW_SIZE,
  wallowHeight,
  wallowReach,
} from '../../textures/pigWallow';

const SPOKES = 56;
/** Rings as shares of the reach: close together where the rim stands. */
const RINGS = [0, 0.2, 0.4, 0.58, 0.72, 0.82, 0.89, 0.95, 1, 1.05, 1.11, 1.18, 1.27, 1.36];
const LAST = RINGS[RINGS.length - 1];

/** The wallow's bowl and rim, in the pen's own metres; about 1,450 triangles. */
export function createWallowGeometry(): THREE.BufferGeometry {
  const position: number[] = [0, wallowHeight(0, 0), 0];
  const index: number[] = [];
  for (let ring = 1; ring < RINGS.length; ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const angle = (spoke / SPOKES) * Math.PI * 2;
      const rim = wallowReach(angle);
      // Outside the rim the rings share what room the sheet leaves them.
      const skirt = Math.min(rim * LAST, WALLOW_SIZE / 2 - 0.02) - rim;
      const share = RINGS[ring];
      const reach = share <= 1 ? rim * share : rim + (skirt * (share - 1)) / (LAST - 1);
      const x = Math.cos(angle) * reach;
      const z = Math.sin(angle) * reach;
      position.push(x, wallowHeight(x, z), z);
    }
  const at = (ring: number, spoke: number) =>
    ring === 0 ? 0 : 1 + (ring - 1) * SPOKES + (spoke % SPOKES);
  for (let ring = 0; ring < RINGS.length - 1; ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const [a, b] = [at(ring, spoke), at(ring, spoke + 1)];
      const [c, d] = [at(ring + 1, spoke), at(ring + 1, spoke + 1)];
      index.push(a, d, c);
      if (ring) index.push(a, b, d);
    }
  const uv = new Float32Array((position.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    uv[i * 2] = position[i * 3] / WALLOW_SIZE + 0.5;
    uv[i * 2 + 1] = position[i * 3 + 2] / WALLOW_SIZE + 0.5;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'pig-wallow';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // The sheet lies with v along +z, so the bitangent is given rather than found
  // from the texture's own handedness.
  const normal = geometry.getAttribute('normal');
  const tangent = new Float32Array(normal.count * 4);
  for (let i = 0; i < normal.count; i++) {
    const length = Math.hypot(normal.getX(i), normal.getY(i)) || 1;
    tangent.set([normal.getY(i) / length, -normal.getX(i) / length, 0, -1], i * 4);
  }
  geometry.setAttribute('tangent', new THREE.BufferAttribute(tangent, 4));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Mud or water, never half of each: the picture's own filter mixed the two at the shore, and at
 * a gloss between them the sun drew every pool's outline in silver.
 */
const SHORE = /* glsl */ `#include <roughnessmap_fragment>
  roughnessFactor = roughnessFactor < 0.35 ? 0.09 : max(roughnessFactor, 0.6);`;

/** The wallow's sheet: churned mud with standing water in its hollows. */
export function createWallowMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    name: 'pig-wallow',
    map: pigWallowColour(),
    normalMap: pigWallowNormal(),
    roughnessMap: pigWallowRoughness(),
    roughness: 1,
    metalness: 0,
    envMapIntensity: 1.1,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      SHORE
    );
  };
  material.customProgramCacheKey = () => 'millos-pig-wallow-v1';
  return material;
}

/** The pigs' wallow, in the middle of their pen (art entry G8). */
export function PigWallow() {
  const { geometry, material } = useMemo(
    () => ({ geometry: createWallowGeometry(), material: createWallowMaterial() }),
    []
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  return (
    <mesh
      name="pig-wallow"
      geometry={geometry}
      material={material}
      receiveShadow
      // Under the soft shade of the pigs' own feet, which lies on it.
      renderOrder={RENDER_ORDER.vehicleGlass}
      dispose={null}
    />
  );
}
