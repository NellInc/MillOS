/**
 * One of the farm's two wheat plots with E7 on: the standing crop, its combine
 * and stubble, and the ground of both plots.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { useValleySeasonName, valleySeason } from '../../runtime/valleyYear';
import type { Season } from '../../simulation/valleySeason';
import { hash } from '../../utils/textureGenerator';
import { DistanceLod } from '../performance/DistanceLod';
import { FarmHarvester, type SeasonalPlot } from '../scenery/FarmHarvester';
import { CornStraws } from './CornStraws';
import { cornGroundGeometry } from './cornStubble';
import { ploughed } from './harvestRest';
import {
  cropHeight,
  drilledStubble,
  fringeRoots,
  lateness,
  marginClumps,
  outer,
  placePatch,
  ploughFront,
  wheatRoots,
  type FringeRoot,
  type WheatRoot,
} from './wheatFields';
import { BALE_COUNT, baleMaterial, placeBale, strawBale, strawRow } from './strawBale';
import { WHEAT_RIPE, WHEAT_SWAY, wheatDepthMaterial, wheatMaterial } from './wheatMaterial';
import {
  castSheavesOnly,
  fringeGeometry,
  fringeRise,
  MARGIN_GRASS,
  marginGeometry,
  wheatGeometry,
  wheatStageAt,
  wheatTint,
} from './wheatPlants';
import { GROUND, TILLAGE, wheatGroundGeometry, wheatGroundMaterial } from './wheatSoil';

/** The whole plot changes to its far patches here, metres from its middle. */
const FAR = 45;
/** Red winter wheat is a hand shorter. */
const RED_HEIGHT = 0.9;

let roots: readonly WheatRoot[] | undefined;
let fringe: readonly FringeRoot[] | undefined;
let seasonal: SeasonalPlot | undefined;
const farmPlot = () => ({
  roots: (roots ??= wheatRoots()),
  fringe: (fringe ??= fringeRoots()),
  seasonal: (seasonal ??= {
    stubble: drilledStubble(),
    place: placePatch as SeasonalPlot['place'],
    row: strawRow(),
    bale: strawBale(),
    baleMaterial: baleMaterial(),
    bales: BALE_COUNT,
    placeBale,
  }),
});

function plant(mesh: THREE.InstancedMesh, field: readonly WheatRoot[], red: boolean) {
  const node = new THREE.Object3D();
  field.forEach((root, i) => {
    placePatch(node, root);
    node.scale.y = cropHeight(root) * (red ? RED_HEIGHT : 1);
    // The outermost lean a little, and not all one way.
    const free = outer(root.x, root.z);
    node.rotation.x = free * 0.22 * (hash(i, 881) - 0.5);
    node.rotation.z = free * 0.22 * (hash(i, 883) - 0.5);
    node.updateMatrix();
    mesh.setMatrixAt(i, node.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  // Rooted on the ground: an offset in the patches would shrink as they regrow.
  mesh.position.y = EXTERIOR_LAYERS.ground;
  mesh.customDepthMaterial = wheatDepthMaterial();
  mesh.computeBoundingSphere();
  mesh.boundingSphere!.radius += WHEAT_SWAY;
  mesh.computeBoundingBox();
  mesh.boundingBox!.expandByScalar(WHEAT_SWAY);
}

function plantFringe(mesh: THREE.InstancedMesh, field: readonly FringeRoot[], red: boolean) {
  const node = new THREE.Object3D();
  field.forEach(({ x, z, yaw, seed }, i) => {
    node.position.set(x, 0, z);
    node.rotation.y = yaw;
    node.scale.setScalar(0.86 + 0.26 * seed);
    node.scale.y = (0.74 + 0.36 * hash(i, 885)) * (red ? RED_HEIGHT : 1);
    node.updateMatrix();
    mesh.setMatrixAt(i, node.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.position.y = EXTERIOR_LAYERS.ground;
  mesh.computeBoundingSphere();
  mesh.boundingSphere!.radius += WHEAT_SWAY;
}

export const WheatPlot = React.memo(({ redWinter = false }: { redWinter?: boolean }) => {
  const near = useRef<THREE.InstancedMesh>(null),
    far = useRef<THREE.InstancedMesh>(null),
    edge = useRef<THREE.InstancedMesh>(null);
  const plot = useMemo(farmPlot, []);
  const parts = useMemo(() => [near, far], []);
  /** The crop as last coloured. */
  const shown = useRef({ stage: '', height: -1, ripeness: -1, ears: -1 });
  const tint = useMemo(() => new THREE.Color(), []);

  useLayoutEffect(() => {
    const crop = [near.current, far.current];
    if (!crop[0] || !crop[1]) return;
    crop.forEach((mesh) => plant(mesh!, plot.roots, redWinter));
    castSheavesOnly(crop[0]);
    if (edge.current) plantFringe(edge.current, plot.fringe, redWinter);
    shown.current.stage = '';
    // The plants and the material are shared; only the patches are this plot's.
    const all = [...crop, edge.current];
    return () => all.forEach((mesh) => mesh?.dispose());
  }, [plot, redWinter]);

  useFrame(() => {
    if (!near.current || !far.current) return;
    const { wheat } = valleySeason();
    const last = shown.current;
    // The last circuit may run on into the stubble: it cuts the crop as last coloured.
    const over = wheat.state === 'stubble' || wheat.state === 'ploughed';
    const ears = over ? last.ears : wheat.ears;
    if (edge.current) {
      // The edge falls with the drills beside it; the combine's own frame came first.
      const { count, scale } = near.current;
      const cut = count === plot.roots.length ? -1 : count ? plot.roots[count - 1].cut : 2;
      let standing = plot.fringe.length;
      while (standing && plot.fringe[standing - 1].cut < cut) standing--;
      edge.current.count = ears > 0.02 ? standing : 0;
      edge.current.visible = edge.current.count > 0;
      edge.current.scale.y = scale.y * fringeRise(ears);
    }
    const stage = wheatStageAt(wheat.height, wheat.ears);
    // An empty field keeps its last crop, which is not drawn.
    if (over) {
      if (last.stage) return;
    } else if (
      last.stage === stage &&
      Math.abs(wheat.height - last.height) < 0.012 &&
      Math.abs(wheat.ripeness - last.ripeness) < 0.012 &&
      Math.abs(wheat.ears - last.ears) < 0.012
    )
      return;
    if (stage !== last.stage) {
      near.current.geometry = wheatGeometry(stage, true, redWinter);
      far.current.geometry = wheatGeometry(stage, false, redWinter);
      last.stage = stage;
    }
    last.height = wheat.height;
    last.ripeness = wheat.ripeness;
    last.ears = wheat.ears;
    WHEAT_RIPE.value = wheat.ripeness;
    for (let i = 0; i < plot.roots.length; i++) {
      wheatTint(tint, wheat, lateness(plot.roots[i]), redWinter);
      near.current.setColorAt(i, tint);
      far.current.setColorAt(i, tint);
    }
    if (edge.current) {
      plot.fringe.forEach((root, i) => {
        wheatTint(tint, wheat, 0.75 * root.seed, redWinter);
        edge.current!.setColorAt(i, tint);
      });
      edge.current.instanceColor!.needsUpdate = true;
    }
    near.current.instanceColor!.needsUpdate = true;
    far.current.instanceColor!.needsUpdate = true;
  });

  return (
    <group name={redWinter ? 'south-red-winter-wheat' : 'rooted-cereal-field'} dispose={null}>
      <FarmHarvester
        roots={plot.roots}
        parts={parts}
        leadHours={redWinter ? 0.65 : 0}
        seasonal={plot.seasonal}
      />
      <DistanceLod name="grain-field-lod" distances={[0, FAR]} hysteresis={0.1}>
        <group>
          <instancedMesh
            ref={near}
            name="wheat-near"
            args={[wheatGeometry('eared', true, redWinter), wheatMaterial(), plot.roots.length]}
            castShadow
            receiveShadow
          />
          {/* A hand off the plot's middle, which keeps it out of the combine's reel. */}
          <instancedMesh
            ref={edge}
            name="wheat-fringe"
            position={[0, 0, 0.05]}
            args={[fringeGeometry(), wheatMaterial(), plot.fringe.length]}
            receiveShadow
          />
        </group>
        <instancedMesh
          ref={far}
          name="wheat-far"
          args={[wheatGeometry('eared', false, redWinter), wheatMaterial(), plot.roots.length]}
          castShadow
          receiveShadow
        />
      </DistanceLod>
      <WheatMargin />
    </group>
  );
});
WheatPlot.displayName = 'WheatPlot';

const MARGIN: Record<Season, { tint: string; height: number; flowers: boolean }> = {
  spring: { tint: '#dfffc8', height: 0.62, flowers: false },
  summer: { tint: '#fff6df', height: 1, flowers: true },
  autumn: { tint: '#e6cfa0', height: 0.8, flowers: false },
  winter: { tint: '#c2ab86', height: 0.42, flowers: false },
};

/** Grass and poppies where the drills stop, close to. Beyond 60 m the lawn's own edge does. */
const WheatMargin = React.memo(() => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const clumps = useMemo(marginClumps, []);
  const season = useValleySeasonName();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const { tint, height, flowers } = MARGIN[season];
    const node = new THREE.Object3D(),
      colour = new THREE.Color();
    clumps.forEach(({ x, z, seed }, i) => {
      node.position.set(x, 0, z);
      node.rotation.y = seed * Math.PI * 2;
      node.scale.setScalar(0.72 + 0.5 * hash(i, 861));
      node.scale.y *= height;
      node.updateMatrix();
      mesh.setMatrixAt(i, node.matrix);
      mesh.setColorAt(i, colour.set(tint).multiplyScalar(0.84 + 0.3 * hash(i, 863)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += WHEAT_SWAY;
    // Both plots share the shape and stand in the same season.
    mesh.geometry.setDrawRange(0, flowers ? Infinity : MARGIN_GRASS);
    return () => void mesh.dispose();
  }, [clumps, season]);
  return (
    <DistanceLod name="wheat-margin-lod" distances={[0, 60]} hysteresis={0.1}>
      {/* 5 cm off the plot's middle, which keeps it out of the combine's reel. */}
      <instancedMesh
        ref={ref}
        name="wheat-margin"
        position={[0, EXTERIOR_LAYERS.ground, 0.05]}
        args={[marginGeometry(), wheatMaterial(), clumps.length]}
        receiveShadow
      />
      <group />
    </DistanceLod>
  );
});
WheatMargin.displayName = 'WheatMargin';

/** The ground of both plots in one draw. `offsets` are their middles, farm-local z. */
export const WheatGround = React.memo(({ offsets }: { offsets: readonly number[] }) => {
  const mesh = useMemo(() => {
    if (artOn('finFields')) {
      // Out to the hedges round the first plot, in the same one draw.
      const field = new THREE.Mesh(cornGroundGeometry(offsets), wheatGroundMaterial());
      field.name = 'wheat-ground';
      field.receiveShadow = true;
      return field;
    }
    // ART finFields: the instanced oblongs go when finFields is on for good.
    const beds = new THREE.InstancedMesh(
      wheatGroundGeometry(),
      wheatGroundMaterial(),
      offsets.length
    );
    beds.name = 'wheat-ground';
    offsets.forEach((z, i) => beds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, z)));
    beds.receiveShadow = true;
    beds.computeBoundingSphere();
    return beds;
  }, [offsets]);
  useEffect(
    () => () => {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      else mesh.geometry.dispose();
    },
    [mesh]
  );
  useFrame(() => {
    const season = valleySeason();
    const turned = ploughed(season);
    const { state, within, height } = season.wheat;
    // The plough goes from the last lane back to the first, as the stubble does.
    // The furrows weather to a seedbed, and the summer's ground shows once the
    // crop has closed over it.
    TILLAGE.value.set(
      turned === 1 ? -99 : turned ? ploughFront(1 - turned) - GROUND.x : 99,
      state === 'ploughed' ? 1 - THREE.MathUtils.smoothstep(within, 0.6, 1) * 0.85 : 0.15,
      turned ? 1 - THREE.MathUtils.smoothstep(height, 0.4, 0.75) : 0
    );
  });
  return (
    <>
      <primitive object={mesh} dispose={null} />
      {artOn('finFields') && artOn('endFarm') && <CornStraws offsets={offsets} />}
    </>
  );
});
WheatGround.displayName = 'WheatGround';
