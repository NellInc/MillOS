import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BAKERY } from '../../constants/meadowWay';
import { makeBakehouse } from './meadowBakehouse';

it('keeps the whole shop between its walls in one lit draw', () => {
  const { geometry, material, setLoaf } = makeBakehouse();
  try {
    setLoaf(true);
    expect(geometry.drawRange.count).toBe(geometry.index!.count);
    // The loaves have crusts and cuts since endSquare.
    expect(geometry.drawRange.count / 3).toBeLessThan(40_000);
    expect(geometry.groups).toHaveLength(0);
    const { position, uv1 } = geometry.attributes;
    expect(material.lightMap?.channel).toBe(1);
    expect(uv1.count).toBe(position.count);
    for (const attr of Object.values(geometry.attributes))
      expect(attr.array.every(Number.isFinite)).toBe(true);
    let minZ = Infinity,
      maxZ = -Infinity,
      minU = 1,
      maxU = 0;
    for (let i = 0; i < position.count; i++) {
      minU = Math.min(minU, uv1.getX(i));
      maxU = Math.max(maxU, uv1.getX(i));
      if (position.getY(i) > 2.1) continue;
      minZ = Math.min(minZ, position.getZ(i));
      maxZ = Math.max(maxZ, position.getZ(i));
    }
    // What stops a walker on its floor is in meadowShops.switchedOn.test.ts.
    expect(minZ).toBeGreaterThanOrEqual(BAKERY.left);
    expect(maxZ).toBeLessThanOrEqual(BAKERY.end);
    expect(maxU - minU).toBeGreaterThan(0.35);
  } finally {
    geometry.dispose();
    material.lightMap?.dispose();
    material.dispose();
  }
});

it('lifts only the handoff loaf off the board and restores it next day', () => {
  const { geometry, material, setLoaf } = makeBakehouse();
  const mesh = new THREE.Mesh(geometry, material);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1);
  function top(offset: number) {
    ray.ray.origin.set(BAKERY.counter - 0.23, 1.35, (BAKERY.left + BAKERY.end) / 2 + offset);
    return ray.intersectObject(mesh)[0].point.y;
  }
  try {
    setLoaf(true);
    const neighbour = top(-0.28),
      loaf = top(0.28);
    // A bloomer is nine centimetres high (endSquare).
    expect(loaf).toBeGreaterThan(0.9);
    setLoaf(false);
    expect(top(0.28)).toBeCloseTo(0.85, 5);
    expect(top(-0.28)).toBe(neighbour);
    setLoaf(true);
    expect(top(0.28)).toBe(loaf);
  } finally {
    geometry.dispose();
    material.lightMap?.dispose();
    material.dispose();
  }
});
