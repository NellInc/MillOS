import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useLogisticsLayoutStore } from '../../stores/logisticsLayoutStore';
import {
  FLOUR_SACK_PRINT_GEOMETRY,
  FLOUR_STRIPE_MATERIAL,
  getFlourPalletGeometry,
  getFlourSackGeometry,
  getFlourSackMaterial,
  PALLET_PRINT_ALPHA_TEST,
  PALLET_SACK_LAYOUT,
} from '../../utils/flourSacks';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { applyWorldSurface } from '../../utils/worldSurface';
import { SceneText } from '../shared/SceneText';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { StagedMillSacks } from './StagedMillSacks';
import { StagedHoods } from './StagedHoods';
import { stagedPalletSettle } from './stagedSettle';
import { DOCK_LINE_WIDTH } from './dockApronLayout';
import {
  getStagedFlourBagCount,
  stagedPalletPosition,
  STAGING_BAG_CAPACITY,
  STAGING_LAYOUT,
  STAGING_PALLET_CAPACITY,
} from './palletStagingLayout';

const TIMBER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'staged-pallet-timber',
    color: '#90704b',
    roughness: 0.78,
    // The pallet's timbers carry their own tone as a vertex colour.
    vertexColors: true,
  }),
  'masonry',
  { grime: 0.12, edge: 0, lichen: 0, weatherWet: true }
);
// The shared ink plate is white so conveyor instances can supply their own
// colour. Staging uses the established dark pallet ink and small-print cutoff.
const INK_MATERIAL = FLOUR_STRIPE_MATERIAL.clone();
INK_MATERIAL.name = 'staged-flour-ink';
INK_MATERIAL.color.set('#39352d');
INK_MATERIAL.alphaTest = PALLET_PRINT_ALPHA_TEST;
INK_MATERIAL.transparent = true;

const STAGING_OUTLINE_GEO = new THREE.PlaneGeometry(1, 1);

/**
 * The bay's name on the ground. At a hand's height and three quarters worn it was a brown smear on
 * wet concrete from the lorries' side (finPaving): larger, a bolder brush, and as fresh as its line.
 * ART finPaving: the small label goes when finPaving is on for good.
 */
const BAY_LABEL = artOn('finPaving')
  ? {
      out: 0.72,
      paint: {
        fontSize: 0.52,
        outlineWidth: '3.5%',
        outlineColor: '#c2a24d',
        fillOpacity: 0.95,
        outlineOpacity: 0.95,
      },
    }
  : { out: 0.6, paint: { fontSize: 0.35 } };
const STAGING_OUTLINE_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'staged-bay-outline',
  color: '#c2a24d',
  roughness: 0.58,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  depthWrite: false,
});

/** endYard: the long lines run to the outer corner and the short ones stop at them. ART endYard: the test goes. */
const MITRE = artOn('endYard') ? DOCK_LINE_WIDTH : 0;

/** Three instanced draws, with no simulation writes or per-frame subscriptions.
 * Working if an empty mill has no outbound sacks, a partial load stays partial,
 * and the yard's enabled tiers share stock and fork-entry geometry. The scene's
 * existing low-tier TruckBay omission still applies to this detail.
 */
export const PalletStaging: React.FC<{ dock: 'shipping' | 'receiving' }> = ({ dock }) => {
  const origin = useLogisticsLayoutStore((state) => state.layout.staging[dock]);
  const bagCount = useMaterialFlowStore((state) => getStagedFlourBagCount(state.productionBatches));
  const timber = useRef<THREE.InstancedMesh>(null);
  const sacks = useRef<THREE.InstancedMesh>(null);
  const ink = useRef<THREE.InstancedMesh>(null);
  const scratch = useMemo(() => new THREE.Object3D(), []);
  const geometry = getFlourPalletGeometry();
  const shipping = dock === 'shipping';
  const count = shipping ? bagCount : 0;
  const palletCount = shipping ? Math.ceil(count / STAGING_LAYOUT.bagsPerPallet) : 12;
  const scale = STAGING_LAYOUT.scale;
  const printed = useArtSwitch('B2');
  const settled = useArtSwitch('finYard') && shipping;

  useLayoutEffect(() => {
    if (!timber.current) return;
    for (let i = 0; i < palletCount; i++) {
      // Inbound grain arrives in bulk. These are plainly empty return pallets,
      // not a second set of flour stacks duplicated at the receiving dock.
      const position = shipping ? stagedPalletPosition(i) : stagedPalletPosition(Math.floor(i / 6));
      scratch.position.set(
        position[0],
        position[1] + (shipping ? 0 : (i % 6) * 0.12 * scale),
        position[2]
      );
      scratch.rotation.set(0, 0, 0);
      // ART finYard: set down by hand and fork, not on a grid.
      if (settled) {
        const { turn, dx, dz } = stagedPalletSettle(i);
        scratch.position.x += dx;
        scratch.position.z += dz;
        scratch.rotation.y = turn;
      }
      scratch.scale.setScalar(scale);
      scratch.updateMatrix();
      timber.current.setMatrixAt(i, scratch.matrix);
    }
    // ART B2: this loop goes when B2 is on for good, with the sack and ink sets
    for (let i = 0; i < count && sacks.current && ink.current; i++) {
      const pallet = stagedPalletPosition(Math.floor(i / STAGING_LAYOUT.bagsPerPallet));
      const bag = PALLET_SACK_LAYOUT[i % STAGING_LAYOUT.bagsPerPallet];
      scratch.position.set(
        pallet[0] + bag.position[0] * scale,
        pallet[1] + bag.position[1] * scale,
        pallet[2] + bag.position[2] * scale
      );
      scratch.rotation.set(0, bag.rotationY, 0);
      scratch.scale.set(bag.scale[0] * scale, bag.scale[1] * scale, bag.scale[2] * scale);
      scratch.updateMatrix();
      sacks.current.setMatrixAt(i, scratch.matrix);
      ink.current.setMatrixAt(i, scratch.matrix);
    }
    for (const [mesh, instances] of [
      [timber.current, palletCount],
      [sacks.current, count],
      [ink.current, count],
    ] as const) {
      if (!mesh) continue;
      mesh.count = instances;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
    }
  }, [count, palletCount, printed, scale, scratch, settled, shipping]);

  const width = shipping ? (STAGING_LAYOUT.columns - 1) * STAGING_LAYOUT.pitchX + 2 : 4.2;
  const depth = shipping ? (STAGING_LAYOUT.rows - 1) * STAGING_LAYOUT.pitchZ + 2 : 2;
  const centreX = shipping ? ((STAGING_LAYOUT.columns - 1) * STAGING_LAYOUT.pitchX) / 2 : 1.1;
  const centreZ = shipping ? -((STAGING_LAYOUT.rows - 1) * STAGING_LAYOUT.pitchZ) / 2 : 0;
  return (
    <group name={`${dock}-pallet-staging`} position={origin}>
      <instancedMesh
        ref={timber}
        name={`${dock}-staged-pallets`}
        args={[geometry.pallet, TIMBER_MATERIAL, STAGING_PALLET_CAPACITY]}
        castShadow
        receiveShadow
        dispose={null}
      />
      {printed && shipping && <StagedMillSacks count={count} />}
      {settled && <StagedHoods count={count} />}
      {!printed && (
        <>
          <instancedMesh
            ref={sacks}
            name={`${dock}-staged-flour`}
            args={[getFlourSackGeometry(), getFlourSackMaterial(), STAGING_BAG_CAPACITY]}
            castShadow
            receiveShadow
            dispose={null}
          />
          <instancedMesh
            ref={ink}
            name={`${dock}-staged-flour-print`}
            args={[FLOUR_SACK_PRINT_GEOMETRY, INK_MATERIAL, STAGING_BAG_CAPACITY]}
            receiveShadow
            dispose={null}
          />
        </>
      )}
      {/* A perimeter, rather than a translucent fill over the whole apron. Yard
          paint, so it takes the exterior overlay datum rather than an interior
          floor layer that left it floating ~10 cm over the tarmac. */}
      {/* 0.25 m lines: at 0.08 m the perimeter resolved to under a pixel at
          review distance and broke into dashes. */}
      {[
        [centreX, centreZ - depth / 2, width + MITRE, DOCK_LINE_WIDTH],
        [centreX, centreZ + depth / 2, width + MITRE, DOCK_LINE_WIDTH],
        [centreX - width / 2, centreZ, DOCK_LINE_WIDTH, depth - MITRE],
        [centreX + width / 2, centreZ, DOCK_LINE_WIDTH, depth - MITRE],
      ].map(([x, z, w, d], index) => (
        <mesh
          key={index}
          position={[x, EXTERIOR_LAYERS.groundOverlay, z]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[w, d, 1]}
          renderOrder={RENDER_ORDER.floorMarkings}
          receiveShadow={artOn('finPaving')}
          geometry={STAGING_OUTLINE_GEO}
          material={STAGING_OUTLINE_MATERIAL}
          dispose={null}
        />
      ))}
      {/* Biased paint: receiving's label lies partly on the dock apron. */}
      <SceneText
        surface="painted-ground"
        position={[centreX, EXTERIOR_LAYERS.groundOverlay, centreZ + depth / 2 + BAY_LABEL.out]}
        rotation={[-Math.PI / 2, 0, 0]}
        {...BAY_LABEL.paint}
        color="#c2a24d"
        anchorX="center"
        anchorY="middle"
      >
        {shipping ? 'FLOUR DISPATCH' : 'EMPTY PALLETS'}
      </SceneText>
    </group>
  );
};
