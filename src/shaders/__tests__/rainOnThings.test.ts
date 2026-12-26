import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Rain on what stands, on flags and in the yard's puddles is chosen when the page loads.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=A8,finSky'));

const { TRUCK_WASH } = await import('../../constants/truckWashLayout');
const { SITE_LAYOUT } = await import('../../constants/siteLayout');
const { DOCK_ISLAND_ITEMS, DOCK_PALLET_ISLAND } =
  await import('../../components/truckbay/dockYardDressingLayout');
const { WASH_SIGN } = await import('../../components/truckbay/truckWashBody');
const { SIDE_BRUSH } = await import('../../components/truckbay/truckWashMotion');
const { LOADING_DOCK_CANOPY_GLB_EXTENT } = await import('../../simulation/rainShelters');
const { DOCK_CANOPY } = await import('../../constants/dockLoading');
const { setVisualTerm } = await import('../../runtime/visualTerms');
const { SURFACE_WETNESS } = await import('../surfaceWetness');
const { applyRainCoat, RAIN_EAVES, RAINED_WORK } = await import('../rainCoat');
const { WET_WASH, WET_YARD_BOTH, WET_YARD_FRONT } = await import('../wetYard');
const wet = await import('../wetGround');
const surface = await import('../../utils/worldSurface');
const { AUTHORED_PROP_TRIM_MATERIALS } = await import('../../components/scenery/AuthoredPropTrim');
const { collectStaticBatchCandidates, createStaticMeshBatches } =
  await import('../../components/performance/StaticMeshBatch');

const RAIN = 0.82;
const block = (material: THREE.Material) =>
  (material as unknown as import('../../utils/worldSurface').WorldSurfaceMaterial).userData
    .millosWorldSurface!;
const wetness = (material: THREE.Material) => block(material).uSurfWeatherWetness.value;
const board = () =>
  surface.applyWorldSurface(new THREE.MeshStandardMaterial(), 'masonry', { weatherWet: true });

beforeEach(() => {
  SURFACE_WETNESS.value = RAIN;
});
afterEach(() => {
  SURFACE_WETNESS.value = 0;
  setVisualTerm('artfinSky', 1);
  wet.setWetLookRain(0);
});

it('wets the walls and roofs that ask for it, and nothing that does not', () => {
  expect(wetness(board())).toBe(RAIN);
  expect(wetness(surface.applyWorldSurface(new THREE.MeshStandardMaterial(), 'masonry'))).toBe(0);
});

it('needs no program of its own for them', () => {
  expect(board().defines?.SURF_RAINED).toBeUndefined();
});

it('keeps the rain through a merge and a clone', () => {
  const source = board();
  const merged = source.clone();
  surface.applyBatchWorldSurface(merged, source);
  expect(wetness(merged)).toBe(RAIN);
  const again = merged.clone();
  surface.applyDeclinedWorldSurface(again);
  expect(wetness(again)).toBe(RAIN);
});

it('wets a loaded prop that its owner marked, and not the next one', () => {
  const hay = new THREE.MeshStandardMaterial({ color: '#c9a24a' });
  hay.userData.millosRained = true;
  expect(surface.applyDeclinedWorldSurface(hay)).not.toBeNull();
  expect(wetness(hay)).toBe(RAIN);
  const other = new THREE.MeshStandardMaterial({ color: '#c9a24a' });
  surface.applyDeclinedWorldSurface(other);
  expect(wetness(other)).toBe(0);
});

it('wets a whole merge whichever of its materials comes first', () => {
  const strap = AUTHORED_PROP_TRIM_MATERIALS.fence;
  const planter = surface.applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 }),
    'masonry',
    { lichen: 0, weatherWet: true }
  );
  const root = new THREE.Group();
  [strap, planter, planter, planter].forEach((material, i) => {
    const geometry = new THREE.BoxGeometry(1, 1 + i, 1);
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3)
    );
    root.add(new THREE.Mesh(geometry, material));
  });
  root.updateMatrixWorld(true);
  createStaticMeshBatches(
    root,
    collectStaticBatchCandidates(root),
    'rained',
    2,
    surface.applyBatchWorldSurface
  );
  const merged: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.userData.staticBatch) merged.push(o);
  });
  expect(merged).toHaveLength(1);
  expect(wetness(merged[0].material as THREE.Material)).toBe(RAIN);
});

it('wets a photographed board that keeps its own finish', () => {
  const fence = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  fence.normalMap = fence.roughnessMap = new THREE.Texture();
  const coat = (marked: boolean) => {
    fence.userData.millosRained = marked;
    const merged = fence.clone();
    expect(surface.applyBatchWorldSurface(merged, fence)).toBeNull();
    return Object.hasOwn(merged, 'customProgramCacheKey');
  };
  expect(coat(true)).toBe(true);
  expect(coat(false)).toBe(false);
  expect(Object.hasOwn(fence, 'onBeforeCompile')).toBe(false);
});

it('leaves a poured slab to the ground, and dries with the switch', () => {
  const slab = surface.applyWorldSurface(new THREE.MeshStandardMaterial(), 'exteriorSlab', {
    weatherWet: true,
  });
  expect(slab.defines?.SURF_RAINED).toBe(2);
  const wall = board();
  setVisualTerm('artfinSky', 0);
  expect(wetness(wall)).toBe(0);
  expect(RAINED_WORK.value).toBe(0);
});

it('goes over a loaded model without losing the hook it has', () => {
  const material = new THREE.MeshStandardMaterial();
  const host = vi.fn();
  material.onBeforeCompile = host;
  material.customProgramCacheKey = () => 'host-key';
  applyRainCoat(material);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\n#include <project_vertex>',
    fragmentShader: '#include <common>\n#include <lights_physical_fragment>',
  };
  material.onBeforeCompile(shader as never, null as never);
  expect(host).toHaveBeenCalledOnce();
  expect(material.customProgramCacheKey()).toContain('host-key');
  expect(shader.uniforms.uRainCoat).toBe(RAINED_WORK);
  expect(shader.vertexShader).toContain('vRainAt =');
  expect(shader.fragmentShader).toContain('millosRainCoat( diffuseColor.rgb');
});

it('has the eaves over the farm as it stands', () => {
  const [x, , z] = SITE_LAYOUT.landmarks.farm.position;
  expect(SITE_LAYOUT.landmarks.farm.rotation[1]).toBeCloseTo(Math.PI);
  expect([RAIN_EAVES.barn.x, RAIN_EAVES.barn.z]).toEqual([x, z]);
  // Farmhouse at farm-local (-10, 12), windmill at (15, -15).
  expect([RAIN_EAVES.house.x, RAIN_EAVES.house.z]).toEqual([x + 10, z - 12]);
  expect([RAIN_EAVES.mill.x, RAIN_EAVES.mill.z]).toEqual([x - 15, z + 15]);
});

it('carries the rain beside the lamps in one value', () => {
  wet.setWetLookLamps(0.4);
  wet.setWetLookRain(1);
  expect(wet.WET_LOOK.value).toBeCloseTo(61.4);
  // As the shader takes it apart.
  const falls = Math.floor(wet.WET_LOOK.value * 0.25);
  expect(falls / 15).toBe(1);
  expect(wet.WET_LOOK.value - 4 * falls - 1).toBeCloseTo(0.4);
  wet.setWetLookLamps(1);
  wet.setWetLookRain(Number.NaN);
  expect(wet.WET_LOOK.value).toBe(2);
  setVisualTerm('artfinSky', 0);
  wet.setWetLookRain(1);
  expect(wet.WET_LOOK.value).toBe(2);
  wet.setWetLookLamps(0);
});

it('darkens pale stone to about half', () => {
  expect(wet.wetSoakKeep(0.35, RAIN)).toBeLessThan(0.55);
  expect(wet.wetSoakKeep(0.35, RAIN)).toBeGreaterThan(0.45);
});

it('stands water on a flag against its low joints, never in the middle of a dry one', () => {
  let some = 0;
  let water = 0;
  let all = 0;
  for (let row = 0; row < 60; row++) {
    const [x, z] = [-137, -48.35 + (row + 0.5) * 1.6];
    let edge = 0;
    let own = 0;
    for (let u = 0.02; u < 1; u += 0.06)
      for (let v = 0.02; v < 1; v += 0.03) {
        const lie = wet.flagLie(u, v, 0.8, 1.6, x, z, 1);
        expect(Math.floor(lie[0] / 4)).toBeGreaterThanOrEqual(1);
        const { pool } = wet.wetFlags(x + (u - 0.5) * 0.8, z + (v - 0.5) * 1.6, ...lie, 0.01, RAIN);
        own += pool;
        if (Math.min(u, 1 - u, v, 1 - v) < 0.07) edge += pool;
        water += pool;
        all++;
      }
    if (own > 3) {
      some++;
      expect(edge).toBeGreaterThan(0);
    }
  }
  expect(some).toBeGreaterThan(10);
  expect(some).toBeLessThan(55);
  expect(water / all).toBeGreaterThan(0.06);
  expect(water / all).toBeLessThan(0.35);
  expect(wet.wetFlags(0, 0, 8.2, 0.2, 0.01, 0).pool).toBe(0);
});

it('mirrors the yard where the yard stands', () => {
  expect([WET_WASH.x, WET_WASH.z]).toEqual([TRUCK_WASH.x, TRUCK_WASH.z]);
  expect(WET_WASH.boardZ).toBe(WASH_SIGN.z);
  expect(WET_WASH.board).toEqual({
    half: WASH_SIGN.halfWidth,
    bottom: WASH_SIGN.bottom,
    shoulder: WASH_SIGN.shoulder,
    crown: WASH_SIGN.crown,
  });
  expect(WET_WASH.brush.x).toBe(SIDE_BRUSH.idleX);
  const roof = WET_YARD_BOTH[0];
  expect(roof.half[0]).toBe(LOADING_DOCK_CANOPY_GLB_EXTENT.halfWidth);
  expect(roof.half[2]).toBe(LOADING_DOCK_CANOPY_GLB_EXTENT.halfDepth);
  expect(roof.at[1] + roof.half[1]).toBeCloseTo(LOADING_DOCK_CANOPY_GLB_EXTENT.roofY);
  expect(roof.at[2]).toBeCloseTo(50 + DOCK_CANOPY.u + DOCK_CANOPY.modelOffsetU);
  // Every pallet it shows is one that stands on the island.
  const stacks = WET_YARD_FRONT.filter(({ at }) => at[0] > DOCK_PALLET_ISLAND.minX);
  expect(stacks).toHaveLength(4);
  for (const { at, half } of stacks) {
    const under = DOCK_ISLAND_ITEMS.filter(
      ({ at: [x, z] }) => Math.abs(x - at[0]) < half[0] + 0.1 && Math.abs(z - at[2]) < half[2] + 0.1
    );
    expect(under.length).toBeGreaterThan(0);
  }
  expect(wet.WET_MIRROR_GLSL).toContain('millosWetYard( p, ray');
});
