import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { keepInsideTheEdge } from '../../shaders/insideTheEdge';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { yardPavingMaps } from '../../textures/yardPaving';
import { applyBatchWorldSurface, composeWorldSurface } from '../../utils/worldSurface';
import {
  LOW_WINDOW_LIGHT,
  WINDOW_LIGHT_GAIN,
  lightFromWindows,
} from '../infrastructure/windowSpill';
import { buildYardLaneGeometry, buildYardPavingGeometry } from './yardGroundGeometry';
import { buildYardLaneWearGeometry } from './yardLaneWear';
import { ROAD_TARMAC_SURFACE, YARD_GROUND_DEPTH, YARD_WEAR_DEPTH } from './yardSurfaces';

/**
 * THE YARD'S OLD AND NEW GROUND (art entry D20): granite setts and a brick
 * gutter along the hall's walls, tarmac where the lorries drive, planted strips
 * along the fences. Three draws for both yards: the paving, the tarmac in the
 * valley road's own material, and the wear on it.
 *
 * All of it lies on the road's own ground layer (`exteriorTop`), in front of
 * the poured yard. The plan (`yardGroundLayout.ts`) keeps every piece out of
 * every other piece, the apron and the road, so nothing on that layer overlaps.
 */
/** endGround: thin strips a long way off are lines, not black and white dots. */
const farAway = <T extends THREE.Material>(material: T): T =>
  artOn('endGround') ? keepInsideTheEdge(material) : material;

function yardPavingMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    ...yardPavingMaps(),
    normalScale: new THREE.Vector2(1, 1),
    roughness: 1,
    metalness: 0,
    ...YARD_GROUND_DEPTH.road,
  });
  material.name = 'yard-paving';
  // Stone that soaks and holds a little water in its joints when it rains.
  return farAway(
    composeWorldSurface(lightFromWindows(material), 'paving', {
      cacheKey: 'yard-paving-window-light-v1',
      overrides: { macro: 0.14, weatherWet: true, wetPools: 0.3 },
    })
  );
}

/** Both yards' tarmac in one piece. */
function yardLanes(): THREE.BufferGeometry {
  const sides = [buildYardLaneGeometry('shipping'), buildYardLaneGeometry('receiving')];
  const both = mergeGeometries(sides, false);
  for (const side of sides) side.dispose();
  return both;
}

/**
 * The valley road's tarmac with the finish the batcher gives the road. The lanes
 * are one piece with nothing beside it to merge with, and left to the batcher
 * they came out a good deal paler than the road they run into.
 */
function yardLaneMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ ...ROAD_TARMAC_SURFACE });
  material.name = 'yard-lanes';
  applyBatchWorldSurface(material, material);
  return material;
}

export function YardGround() {
  // The brick walls let less of the windows' light out (B15).
  const solidWalls = useArtSwitch('B15');
  const shapes = useArtSwitch('B16');
  const low = useGraphicsStore((state) => state.graphics.quality === 'low');
  useEffect(() => {
    // ART B16: the setts take the windows' shapes with every other ground, not twice.
    WINDOW_LIGHT_GAIN.value = shapes ? 0 : low ? LOW_WINDOW_LIGHT : 1;
  }, [low, shapes]);
  const paving = useMemo(() => buildYardPavingGeometry(solidWalls), [solidWalls]);
  const { lanes, laneMaterial, wear, material, wearMaterial } = useMemo(
    () => ({
      lanes: yardLanes(),
      laneMaterial: yardLaneMaterial(),
      wear: buildYardLaneWearGeometry(),
      material: yardPavingMaterial(),
      wearMaterial: farAway(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.88,
          metalness: 0,
          ...YARD_WEAR_DEPTH,
        })
      ),
    }),
    []
  );
  useEffect(() => () => paving.dispose(), [paving]);
  useEffect(
    () => () => {
      lanes.dispose();
      laneMaterial.dispose();
      wear.dispose();
      material.dispose();
      wearMaterial.dispose();
    },
    [lanes, laneMaterial, wear, material, wearMaterial]
  );
  return (
    <group name="yard-ground">
      <mesh name="yard-paving" geometry={paving} material={material} receiveShadow />
      <mesh name="yard-lanes" geometry={lanes} material={laneMaterial} receiveShadow />
      {/* Under the yard's paint and the mends, which are drawn after it. */}
      <mesh
        name="yard-lane-wear"
        position-y={EXTERIOR_LAYERS.groundOverlay}
        geometry={wear}
        material={wearMaterial}
        renderOrder={-2}
        receiveShadow
      />
    </group>
  );
}
