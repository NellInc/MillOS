import { useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAKERY, WAY_LAMPS, WAY_TREES } from '../../constants/meadowWay';
import { MEADOW_SHELTER } from '../../constants/publicRealmLayout';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import { visualTerm } from '../../runtime/visualTerms';
import { applyWorldSurface } from '../../utils/worldSurface';
import { millFrontageMaps } from '../../textures/brick';
import { hallBrickMap } from '../../textures/hallBrick';
import { artOn } from '../../runtime/artSwitches';
import { EXTERIOR_LAMP_LENS_MATERIAL, EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { InstancedTreeField, type TreeInstance } from './InstancedFoliage';
import { meadowEnamel, meadowIronwork } from './meadowIronwork';
import { applySeasonGrowth, applySeasonTurf, SEASONS } from '../../shaders/seasonShade';
import { SURFACE_WETNESS } from '../../shaders/surfaceWetness';
import { valleyBorders, vergeAtlas } from './valleyBorders';
import { treeContact } from './treeContact';
import { footprint, roadLight, tyreShade } from './vehicleFootprint';
import { CIVIC_PRIVET_TEXTURE_URL } from '../../constants/worldAssetUrls';
import { hedgeGeometry, lamplight, vergeGround, roadOrder, wetGravel } from './waySurfaces';
import { pageStaticMerge } from '../performance/passBatches';
import { lightBothSides } from './bothSides';
import { applyWindShader } from './WindDriver';
import { MEADOW_FLOWERS } from './waysideSeason';
import { BakeryCounter } from './BakeryCounter';
import { MeadowWindows } from './MeadowWindows';
import { ValleyDoors } from '../village/doors/ValleyDoors';

const planting = visualTerm('journeyWay');
const lighting = visualTerm('journeyLight');
const trees: TreeInstance[] = WAY_TREES.map(([x, z, scale]) => ({
  position: [x, 0, z],
  scale,
  type: 'oak',
}));
const lamps: [number, number, number][] = WAY_LAMPS.map(([x, z, sign]) => [
  x + sign * 0.89,
  3.5,
  z,
]);
for (const side of [-1, 1])
  lamps.push([MEADOW_SHELTER.x + 1.35, 2.57, MEADOW_SHELTER.z + side * 1.26]);

// Both patches sample the same radial falloff. The lower patch widens as
// the light leaves the shade, then fades before it meets the ground spill.
function lanternVeil() {
  const g = new THREE.BufferGeometry();
  const positions = [-0.83, 0.83, 0, 0.83, 0.83, 0, -0.83, -0.83, 0, 0.83, -0.83, 0];
  const uv = [0, 1, 1, 1, 0, 0, 1, 0],
    rgba = Array<number>(16).fill(1),
    index = [0, 2, 1, 1, 2, 3];
  for (const [drop, width, alpha] of [
    [0, 0.19, 0],
    [0.28, 0.35, 0.68],
    [1, 0.71, 0.37],
    [2, 1.23, 0.16],
    [3.37, 1.78, 0],
  ]) {
    const j = positions.length / 3;
    for (const side of [-1, 1]) {
      positions.push(side * width, -drop, 0);
      uv.push((side + 1) / 2, 0.5);
      rgba.push(1, 0.88, 0.72, alpha);
    }
    if (drop > 0) index.push(j - 2, j, j - 1, j - 1, j, j + 1);
  }
  g.setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  return g;
}

function makeWay(source: THREE.Texture) {
  const clipped = hedgeGeometry(),
    ground = vergeGround();
  const foliage = source.clone();
  foliage.colorSpace = THREE.SRGBColorSpace;
  foliage.wrapS = foliage.wrapT = THREE.RepeatWrapping;
  foliage.anisotropy = 4;
  foliage.needsUpdate = true;
  const leaves = new THREE.MeshStandardMaterial({
    map: foliage,
    vertexColors: true,
    roughness: 0.86,
  });
  const { map, sign } = meadowEnamel();
  const nameplate = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.37,
    emissive: '#ffcc84',
    emissiveMap: map,
    emissiveIntensity: 0,
  });
  const stems = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: vergeAtlas(),
    alphaTest: 0.34,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  applyWindShader(stems, {
    heightRef: 0.76,
    strengthScale: 0.41,
    cacheKey: artOn('E15') ? 'meadow_stems_v1_sides' : 'meadow_stems_v1',
  });
  if (artOn('E15')) lightBothSides(stems);
  const iron = meadowIronwork();
  // Catch the recessed counter toe on the quarry tiles, in the same contact
  // pass as the rest of Meadow. Feather the ends inside the party walls.
  const toe = footprint(
    ...Array.from(
      { length: 8 },
      (_, i) => [BAKERY.counter - 0.08, BAKERY.left + 0.37 + i * 0.7, 0.48, 0.79, 0.58] as const
    )
  );
  // ART F7: the toe goes when F7 is on for good; that floor has its own shade in it.
  // finWater: the shade at the trees' feet has the trunks cut out of it.
  const feet = artOn('finWater') ? treeContact() : null;
  const contacts = mergeGeometries([
    iron.occlusion,
    ...(artOn('F7') ? [] : [toe]),
    ...(feet ? [feet] : []),
  ]);
  feet?.dispose();
  toe.dispose();
  iron.occlusion.dispose();
  const brick = new THREE.MeshStandardMaterial({
    ...millFrontageMaps(),
    ...(artOn('F2') && { map: hallBrickMap() }), // the calmer brick the square has
    vertexColors: true,
    roughness: 0.85,
  });
  const enamel = () =>
    applyWorldSurface(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: iron.grain,
        roughness: 0.75,
        metalness: 0.07,
      }),
      'painted'
    );
  const material = enamel();
  // The hanging pots, the vine and the roses: in the ironwork's own mesh without E17.
  const flowers = SEASONS ? new THREE.Mesh(mergeGeometries(MEADOW_FLOWERS)!, enamel()) : null;
  for (const g of MEADOW_FLOWERS.splice(0)) g.dispose();
  // Flare is a depth-tested radiance veil, using the same zero-slope mask as
  // the road spill. One instanced draw, no new light or full-screen pass.
  const glow = roadLight();
  glow.side = THREE.DoubleSide;
  glow.forceSinglePass = true;
  glow.color.set('#ffb559');
  const radiance = lanternVeil();
  const matrix = new THREE.Matrix4(),
    size = new THREE.Vector3();
  const points = lamps.map((p) => new THREE.Vector3(...p));
  const grasses = valleyBorders();
  const lit: Parameters<typeof lamplight>[1] = [
    [iron.frame, material],
    [grasses, stems],
    [clipped, leaves],
    [ground.g, ground.material],
  ];
  if (flowers) lit.push([flowers.geometry, flowers.material]);
  lamplight(points, lit);
  if (flowers) {
    flowers.name = 'meadow-flowers';
    flowers.receiveShadow = true;
    flowers.userData.noStaticBatch = true;
    applySeasonGrowth(flowers.material, 'planted');
  }
  // The year (E17): the clipped evergreens, the beds, and the turf they stand in.
  applySeasonGrowth(leaves, 'needle');
  applySeasonGrowth(stems, 'bed');
  applySeasonTurf(ground.material);
  // Lifetime matches the shared geometry. Register one shadow caster,
  // even if the React view is unmounted and mounted again.
  const frame = new THREE.Mesh(roadOrder(iron.frame), material);
  frame.castShadow = frame.receiveShadow = true;
  // Long, narrow batches cross the camera at close range. Trim their ends more finely.
  pageStaticMerge(frame, 0, 128);
  const bed = new THREE.Mesh(roadOrder(grasses), stems);
  bed.receiveShadow = true;
  bed.geometry.computeBoundingSphere();
  bed.geometry.boundingSphere!.radius += 0.55;
  pageStaticMerge(bed, 0.55, 128);
  return {
    ...iron,
    frame,
    occlusion: contacts,
    brick,
    ground,
    clipped,
    leaves,
    sign,
    nameplate,
    material,
    stems,
    flowers,
    bed,
    pools: roadLight(),
    glow,
    radiance,
    matrix,
    points,
    size,
  };
}

let assets: ReturnType<typeof makeWay> | undefined;

export function MeadowWay() {
  const main = useRef<THREE.Group>(null),
    occlusion = useRef<THREE.Mesh>(null),
    lit = useRef<THREE.Group>(null),
    halo = useRef<THREE.InstancedMesh>(null);
  const source = useLoader(THREE.TextureLoader, CIVIC_PRIVET_TEXTURE_URL);
  const a = (assets ??= makeWay(source));
  useFrame(({ camera }) => {
    if (!main.current || !lit.current || !halo.current || !occlusion.current) return;
    main.current.visible = planting.value > 0;
    if (!main.current.visible) return;
    const { x, y, z } = camera.position;
    // Only the low blades disappear in the distance. Keep the avenue itself
    // visible from the crane, and the trunks in every quality tier.
    const dx = Math.max(0, Math.abs(x - 24) - 23),
      dz = Math.max(0, Math.abs(z - 149) - 49);
    a.bed.visible = dx * dx + dz * dz + y * y < 86 * 86;
    // From further off a petal's shadow is under a pixel, and then the petal is.
    if (a.flowers) {
      const off = dx * dx + dz * dz + y * y;
      a.flowers.castShadow = off < 30 * 30;
      a.flowers.visible = off < 150 * 150;
    }
    occlusion.current.visible = lighting.value > 0;
    const wet = wetGravel(a.ground.material, SURFACE_WETNESS.value);
    const level = EXTERIOR_LAMP_LEVEL.value * lighting.value;
    a.nameplate.emissiveIntensity = level * 0.79;
    a.material.lightMapIntensity = level * 3.35;
    if (a.flowers) a.flowers.material.lightMapIntensity = level * 3.35;
    a.leaves.lightMapIntensity = level * 3.58;
    a.ground.material.lightMapIntensity = level * 2.86;
    a.stems.lightMapIntensity = level * 3.75;
    lit.current.visible = level > 0.001;
    if (!lit.current.visible) return;
    a.pools.opacity = level;
    a.glow.opacity = level * (0.28 + 0.1 * wet);
    const width = 1 + 0.24 * wet;
    for (let i = 0; i < a.points.length; i++) {
      const point = a.points[i];
      a.size.set(width, point.y / 3.5, 1);
      a.matrix
        .makeRotationY(Math.atan2(x - point.x, z - point.z))
        .scale(a.size)
        .setPosition(point);
      halo.current.setMatrixAt(i, a.matrix);
    }
    halo.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group ref={main} name="meadow-way" position-y={EXTERIOR_LAYERS.ground} dispose={null}>
      <InstancedTreeField trees={trees} />
      <mesh geometry={a.ground.g} material={a.ground.material} receiveShadow />
      <mesh geometry={a.clipped} material={a.leaves} receiveShadow castShadow />
      <primitive object={a.frame} />
      <ValleyDoors set="meadow" />
      <mesh name="meadow-shops" geometry={a.row} material={a.brick} castShadow receiveShadow />
      <BakeryCounter />
      {(artOn('F7') || artOn('F10')) && <MeadowWindows sheet={a.nameplate.map} />}
      <mesh geometry={a.sign} material={a.nameplate} receiveShadow />
      <primitive object={a.bed} />
      {a.flowers && <primitive object={a.flowers} />}
      <mesh geometry={a.lens} material={EXTERIOR_LAMP_LENS_MATERIAL} />
      <mesh
        ref={occlusion}
        geometry={a.occlusion}
        material={tyreShade}
        position-y={EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground}
        renderOrder={RENDER_ORDER.floorEffects}
      />
      <group ref={lit} visible={false}>
        <mesh
          geometry={a.spill}
          material={a.pools}
          position-y={EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground}
          renderOrder={RENDER_ORDER.floorEffects + 1}
        />
        <instancedMesh ref={halo} args={[a.radiance, a.glow, lamps.length]} frustumCulled={false} />
      </group>
    </group>
  );
}
