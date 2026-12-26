import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { SURFACE_WETNESS } from '../../shaders/surfaceWetness';
import {
  applyBatchWorldSurface,
  applyDeclinedWorldSurface,
  applyWorldSurface,
  hasWorldSurface,
  markSurfaceSubstrate,
  markWetGround,
  soakGround,
  WET_GROUND_KEY,
  type WorldSurfaceMaterial,
} from '../worldSurface';

const RAIN = 0.82;
const block = (material: THREE.Material) =>
  (material as unknown as WorldSurfaceMaterial).userData.millosWorldSurface!;
const wetness = (material: THREE.Material) => block(material).uSurfWeatherWetness.value;
const pools = (material: THREE.Material) => block(material).uSurfBevel.value.w;
const rained = (material: THREE.Material) => material.defines?.SURF_RAINED;
const path = () =>
  new THREE.MeshStandardMaterial({
    map: markWetGround(new THREE.Texture(), 0.75),
    roughness: 0.95,
  });

beforeEach(() => {
  setVisualTerm('artA8', 0);
  SURFACE_WETNESS.value = RAIN;
});
afterEach(() => {
  SURFACE_WETNESS.value = 0;
  setVisualTerm('artA8', 0);
});

describe('with A8 off', () => {
  it('leaves a marked path exactly as it was: no treatment at all', () => {
    const source = path();
    const merged = source.clone();
    expect(applyBatchWorldSurface(merged, source)).toBeNull();
    expect(applyDeclinedWorldSurface(source)).toBeNull();
    soakGround(source);
    expect(hasWorldSurface(source)).toBe(false);
    expect(hasWorldSurface(merged)).toBe(false);
  });

  it('keeps ground that asks for rain dry, as it has always been', () => {
    const material = applyWorldSurface(new THREE.MeshStandardMaterial(), 'masonry', {
      weatherWet: true,
      wetPools: 0.75,
    });
    expect(wetness(material)).toBe(0);
    expect(rained(material)).toBeUndefined();
  });
});

describe('with A8 on', () => {
  beforeEach(() => {
    setVisualTerm('artA8', 1);
  });

  it('gives a marked path the rain, merged, left alone or drawn on its own', () => {
    const source = path();
    const merged = source.clone();
    expect(applyBatchWorldSurface(merged, source)).toBe('paving');
    const alone = path();
    applyDeclinedWorldSurface(alone);
    const outside = path();
    soakGround(outside);
    for (const material of [merged, alone, outside]) {
      expect(wetness(material)).toBe(RAIN);
      expect(pools(material)).toBe(0.75);
    }
  });

  it('gives it nothing else, so the dry path keeps its look', () => {
    const material = path();
    applyBatchWorldSurface(material, material);
    const u = block(material);
    expect(u.uSurfMask.value.toArray()).toEqual([0, 0, 0, 0]);
    expect(u.uSurfDetail.value.x).toBe(0);
    expect(u.uSurfDetail.value.z).toBe(0);
    expect(u.uSurfFinish.value.toArray()).toEqual([0, 0, 0, 0]);
    expect(u.uSurfSlab.value.x).toBe(0);
  });

  it('keeps the finish of a tarmac that already had one', () => {
    const map = markWetGround(markSurfaceSubstrate(new THREE.Texture(), 'paving'), 0.62);
    const road = new THREE.MeshStandardMaterial({ map });
    expect(applyBatchWorldSurface(road, road)).toBe('paving');
    expect(block(road).uSurfMask.value.w).toBeGreaterThan(0);
    expect(wetness(road)).toBe(RAIN);
  });

  it('carries the rain of finished paving into a merge', () => {
    const source = applyWorldSurface(
      new THREE.MeshStandardMaterial({ roughness: 0.84 }),
      'masonry',
      {
        weatherWet: true,
        wetPools: 0.75,
      }
    );
    const merged = source.clone();
    applyBatchWorldSurface(merged, source);
    expect(wetness(merged)).toBe(RAIN);
    expect(pools(merged)).toBe(0.75);
  });

  it('treats every material of one shared definition, not only the first', () => {
    const userData = { [WET_GROUND_KEY]: 0 };
    const edges = [0, 1].map(() => {
      const edge = new THREE.MeshStandardMaterial({ roughness: 0.92 });
      edge.userData = userData;
      applyBatchWorldSurface(edge, edge);
      return edge;
    });
    for (const edge of edges) expect(Object.hasOwn(edge, 'onBeforeCompile')).toBe(true);
  });

  it('wets a wall that stands in the rain, and leaves other walls and unmarked maps dry', () => {
    const wall = applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted', {
      weatherWet: true,
    });
    expect(wetness(wall)).toBe(RAIN);
    expect(wetness(applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted'))).toBe(0);
    const atlas = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    expect(applyBatchWorldSurface(atlas, atlas)).toBeNull();
  });

  it('gives the long rain text to ground alone, for a driver compiles it every time', () => {
    const slab = applyWorldSurface(new THREE.MeshStandardMaterial(), 'exteriorSlab');
    expect(rained(slab)).toBe(2);
    const merged = path();
    applyBatchWorldSurface(merged, merged);
    expect(rained(merged)).toBe(2);
    const grass = applyWorldSurface(new THREE.MeshStandardMaterial(), 'vegetation', {
      weatherWet: true,
    });
    expect(rained(grass)).toBe(1);
    const door = applyWorldSurface(new THREE.MeshStandardMaterial(), 'painted', {
      weatherWet: true,
    });
    expect(rained(door)).toBeUndefined();
  });

  it('dries again when A8 is switched off on the same page', () => {
    const material = path();
    applyBatchWorldSurface(material, material);
    setVisualTerm('artA8', 0);
    expect(wetness(material)).toBe(0);
  });
});
