/** The valley walk's fingerposts, and the striped poles with their globes at its zebra (art entry E9). */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../../constants/renderLayers';
import { sampleTerrainGroundHeight } from '../../terrain/splatMapGenerator';
import { beaconGlobes, walkLetteringMap, walkPaint } from './walkFurniture';

const GLOBE = new THREE.MeshStandardMaterial({
  name: 'valley-walk-globes',
  color: '#e8891c',
  roughness: 0.32,
  emissive: '#ff8a14',
  emissiveIntensity: 0.55,
});

let paint: THREE.MeshStandardMaterial | undefined;
const postPaint = () =>
  (paint ??= new THREE.MeshStandardMaterial({
    name: 'valley-walk-paint',
    map: walkLetteringMap(),
    vertexColors: true,
    roughness: 0.58,
  }));

export function ValleyWalk({ segments }: { segments: number }) {
  const { posts, globes } = useMemo(() => {
    const ground = (x: number, z: number) =>
      EXTERIOR_LAYERS.ground + sampleTerrainGroundHeight(x, z, segments);
    return { posts: walkPaint(ground), globes: beaconGlobes(ground) };
  }, [segments]);
  useEffect(
    () => () => {
      posts.dispose();
      globes.dispose();
    },
    [posts, globes]
  );
  return (
    <group name="valley-walk" dispose={null}>
      <mesh
        name="valley-walk-posts"
        geometry={posts}
        material={postPaint()}
        castShadow
        receiveShadow
      />
      <mesh name="valley-walk-globes" geometry={globes} material={GLOBE} />
    </group>
  );
}
