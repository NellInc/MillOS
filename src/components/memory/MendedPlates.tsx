import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useMillMemory } from '../../runtime/millMemoryNow';
import { useProductionStore } from '../../stores/productionStore';
import { applyWorldSurface } from '../../utils/worldSurface';
import { buildMendedPlates, mendsOf, MOST_PLATES } from './plateShapes';

const noPick = () => {};
let paint: THREE.Material | null = null;
const plateMaterial = () =>
  (paint ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'mended-plates',
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.1,
    }),
    'painted',
    { indoorBounce: 0.85, dust: 0.05 }
  ));

/**
 * The plates and sleeves on machines that broke down and were mended (art entry
 * B25), one draw for the whole hall. They go where a machine is moved to.
 */
export function MendedPlates() {
  const { mended } = useMillMemory();
  // As text, so that a machine's changing load or status does not draw this again.
  const places = useProductionStore((s) =>
    s.machines
      .filter(({ id }) => mended.has(id) && mendsOf(id).length > 0)
      .map((m) => `${m.id} ${m.position.join(' ')} ${Math.min(MOST_PLATES, mended.get(m.id)!)}`)
      .join('|')
  );
  const geometry = useMemo(
    () =>
      places
        ? buildMendedPlates(
            places.split('|').map((text) => {
              const [id, x, y, z, times] = text.split(' ');
              return { id, position: [Number(x), Number(y), Number(z)], times: Number(times) };
            })
          )
        : null,
    [places]
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh
      name="mended-plates"
      geometry={geometry}
      material={plateMaterial()}
      castShadow
      receiveShadow
      raycast={noPick}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
  );
}
