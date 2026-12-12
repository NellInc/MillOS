import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  APARTMENT_GLASS_ROUGHNESS_LINE,
  APARTMENT_GLASS_SKY_LINE,
  applyApartmentFacade,
  applyApartmentWindows,
} from '../models/GeneratedOfficeModel';
import {
  createApartmentDressing,
  DRESSING_BAND_CENTRES,
  DRESSING_BAND_HALF,
  DRESSING_PANE_BANDS,
  DRESSING_ENTRANCE,
  DRESSING_FACES,
  DRESSING_SOUTH_PANES,
} from './apartmentDressing';
import { apartmentFacadeLayout } from './apartmentFacadeLayout';

const meshes = (floors: 3 | 4) => {
  const d = createApartmentDressing(floors);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  return {
    d,
    opaque: [d.stone, d.paint, d.metal].map((g) => new THREE.Mesh(g, material)),
    glass: new THREE.Mesh(d.glass, material),
  };
};

describe('apartment dressing', () => {
  it.each([3, 4] as const)('builds finite geometry for the %s-storey block', (floors) => {
    const { d } = meshes(floors);
    for (const g of [d.stone, d.paint, d.metal, d.glass]) {
      const p = g.getAttribute('position');
      expect(p.count).toBeGreaterThan(0);
      expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
      expect(g.getAttribute('color')).toBeDefined();
    }
    const box = new THREE.Box3();
    for (const g of [d.stone, d.paint, d.metal]) box.union(g.boundingBox!);
    const { stairTower } = apartmentFacadeLayout(floors);
    // Nothing rises over the tower's coping or reaches past the entrance steps.
    expect(box.max.y).toBeLessThanOrEqual(stairTower.top + 0.01);
    expect(box.max.x).toBeLessThan(DRESSING_ENTRANCE.landingMaxX + 0.4);
    // The ramp slab's low end is sunk into the ground so no edge shows.
    expect(box.min.y).toBeGreaterThanOrEqual(-0.35);
  });

  it.each([3, 4] as const)('leaves every -z pane of the %s-storey block open', (floors) => {
    const { opaque } = meshes(floors);
    const { windowBands } = apartmentFacadeLayout(floors);
    const half = DRESSING_SOUTH_PANES.width / 2;
    for (const [lo, hi] of windowBands)
      for (const x of DRESSING_SOUTH_PANES.centres)
        for (const [dx, dy] of [
          [0, 0.5],
          [-0.92, 0.08],
          [0.92, 0.92],
        ]) {
          const ray = new THREE.Raycaster(
            new THREE.Vector3(x + dx * half, lo + dy * (hi - lo), -9),
            new THREE.Vector3(0, 0, 1),
            0,
            9 + DRESSING_FACES.southWall - 0.001
          );
          expect(ray.intersectObjects(opaque)).toHaveLength(0);
        }
  });

  it.each([3, 4] as const)('keeps the %s-storey string courses clear of the panes', (floors) => {
    const reach = DRESSING_BAND_HALF + 0.03;
    for (const c of DRESSING_BAND_CENTRES[floors])
      for (const [lo, hi] of DRESSING_PANE_BANDS[floors])
        expect(c + reach < lo || c - reach > hi).toBe(true);
  });

  it('opens the stair entrance onto glass, not cladding', () => {
    const { opaque, glass } = meshes(4);
    const { stairTower } = apartmentFacadeLayout(4);
    const z = (DRESSING_ENTRANCE.doorMinZ + DRESSING_ENTRANCE.doorMaxZ) / 2 - 0.4;
    const ray = new THREE.Raycaster(
      new THREE.Vector3(14, 1.6, z),
      new THREE.Vector3(-1, 0, 0),
      0,
      14 - stairTower.maxX + 0.01
    );
    const first = ray.intersectObjects([...opaque, glass])[0];
    expect(first?.object).toBe(glass);
  });
});

describe('apartment facade rhythm', () => {
  it('finds its anchor in the window shader, so the bay rhythm runs', () => {
    const material = new THREE.MeshStandardMaterial();
    applyApartmentWindows(material, { value: 0 }, 4);
    applyApartmentFacade(material);
    const lib = THREE.ShaderLib.physical;
    const shader = {
      uniforms: THREE.UniformsUtils.clone(lib.uniforms),
      vertexShader: lib.vertexShader,
      fragmentShader: lib.fragmentShader,
    } as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain(APARTMENT_GLASS_ROUGHNESS_LINE);
    expect(shader.fragmentShader).toContain('float rhythm =');
    expect(shader.fragmentShader).toContain('uniform float frmFacadeRhythm;');
    expect(shader.uniforms.frmFacadeRhythm.value).toBe(1);
    // The deeper glass replaces the flat sky-albedo line, not adds to it.
    expect(shader.fragmentShader).not.toContain(APARTMENT_GLASS_SKY_LINE);
    expect(shader.fragmentShader).toContain('float frmSkyFilm =');
    expect(shader.uniforms.frmOfficeGlass.value).toBe(1);
    material.dispose();
  });
});
