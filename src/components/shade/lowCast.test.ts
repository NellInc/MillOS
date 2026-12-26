import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { castsOnLow } from '../environment/sunReachBake';
import { LowCast } from './lowCast';
import { ShadePatches } from './shadePatches';

const scene = () => {
  const root = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.name = 'sun-key-light';
  // 30 degrees up, in the east.
  sun.position.set(Math.sqrt(3), 1, 0);
  root.add(sun);
  root.updateMatrixWorld(true);
  return root;
};

describe('the shade movers throw on Low (B13)', () => {
  it('lies away from the sun, as long as the body is high', () => {
    const cast = new LowCast();
    const patches = new ShadePatches();
    patches.begin();
    patches.add(10, 0, 5, 0, 1, 0.8, 1.9, 0.4, 0.6);
    // A tyre: it keeps its dark in the sun and throws nothing.
    patches.add(10, 0, 6, 0, 1, 0.1, 0.1, 0.2, 0.8, 0, 0, 0.1);
    cast.aim(scene(), true);
    cast.add(patches, 0, 1.45, 1);
    expect(patches.count).toBe(3);
    const long = 1.45 * Math.sqrt(3);
    expect(patches.place.getX(2)).toBeCloseTo(10 - long / 2, 5);
    expect(patches.place.getZ(2)).toBeCloseTo(5, 5);
    // From the body's near side to the shade's far end.
    expect(patches.box.getY(2)).toBeGreaterThan(long / 2);
    expect(patches.box.getX(2)).toBeGreaterThan(1.8);
    patches.dispose();
  });

  it('is laid on no other tier', () => {
    const cast = new LowCast();
    const patches = new ShadePatches();
    patches.begin();
    patches.add(0, 0, 0, 0, 1, 0.8, 1.9, 0.4, 0.6);
    cast.aim(scene(), false);
    cast.add(patches, 0, 1.45, 1);
    expect(patches.count).toBe(1);
    patches.dispose();
  });
});

describe('what the sun survey takes back', () => {
  it('takes a cut hedge, and leaves a crop, glass and whatever casts nowhere', () => {
    const hedge = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ alphaTest: 0.4 })
    );
    expect(castsOnLow(hedge)).toBe(false);
    hedge.castShadow = true;
    expect(castsOnLow(hedge)).toBe(true);
    hedge.name = 'wide-wheat-field';
    expect(castsOnLow(hedge)).toBe(false);
    hedge.name = '';
    hedge.material.transparent = true;
    expect(castsOnLow(hedge)).toBe(false);
  });
});
