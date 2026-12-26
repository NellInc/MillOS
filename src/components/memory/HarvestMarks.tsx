import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { useMillMemory } from '../../runtime/millMemoryNow';
import { DistanceLod } from '../performance/DistanceLod';
import { buildHarvestChalk, MOST_HARVESTS, MOST_SHIFTS } from './harvestChalk';

const noPick = () => {};
/** Metres beyond which a stroke is thinner than a pixel and only its share of white shows, and where it goes. */
const THIN = 10;
const SEEN = 32;
const DOOR: [number, number, number] = [0, 1.7, 4.4];
const AWAY: [number, number, number] = [-DOOR[0], -DOOR[1], -DOOR[2]];

const newChalk = (opacity: number) =>
  new THREE.MeshStandardMaterial({
    name: 'barn-door-chalk',
    opacity,
    vertexColors: true,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  });
let chalks: [near: THREE.Material, far: THREE.Material] | null = null;
const chalkMaterials = () => (chalks ??= [newChalk(1), newChalk(0.5)]);

/**
 * The mill's shifts and harvests, chalked on the barn door (art entry B25). Goes
 * inside the barn's own group; one draw, and none while the door is bare.
 */
export function HarvestMarks() {
  const memory = useMillMemory();
  const shifts = Math.min(memory.shifts, MOST_SHIFTS);
  const harvests = Math.min(memory.harvests, MOST_HARVESTS);
  const geometry = useMemo(() => buildHarvestChalk(shifts, harvests), [shifts, harvests]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <DistanceLod
      distances={[0, THIN, SEEN]}
      hysteresis={0.08}
      position={DOOR}
      userData={{ noStaticBatch: true }}
    >
      {chalkMaterials().map((material, i) => (
        <mesh
          key={i}
          name="barn-harvest-marks"
          position={AWAY}
          geometry={geometry}
          material={material}
          receiveShadow
          raycast={noPick}
          dispose={null}
        />
      ))}
      <group />
    </DistanceLod>
  );
}
