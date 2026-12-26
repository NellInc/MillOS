import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FIELD_SHELTER, FIELD_SHELTER_WALLS } from '../../../simulation/farmDay';
import { CATTLE_SHELTER } from '../../../simulation/rainShelters';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { createFieldShelterGeometry } from '../FieldShelter';

describe('the cattle shelter', () => {
  const geometry = createFieldShelterGeometry();
  const position = geometry.getAttribute('position');
  const local = new THREE.Vector3();
  const points = Array.from({ length: position.count }, (_, i) =>
    local.fromBufferAttribute(position, i).clone()
  );

  it('is one plain mesh of modest size, the same each time', () => {
    expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
    expect(position.count / 3).toBeLessThan(16_000);
    expect([...position.array].every(Number.isFinite)).toBe(true);
    const again = createFieldShelterGeometry();
    expect(again.getAttribute('position').array).toEqual(position.array);
  });

  it('stands inside the paddock fence, which runs along z = 9', () => {
    const { min, max } = geometry.boundingBox!;
    expect(FIELD_SHELTER.z + min.z).toBeGreaterThan(9.05);
    expect(FIELD_SHELTER.x + max.x).toBeLessThan(15);
    expect(min.y).toBeLessThan(-0.02);
  });

  it('leaves every bay open and high enough for a cow to walk into', () => {
    const front = FIELD_SHELTER.depth / 2,
      wide = FIELD_SHELTER.width / FIELD_SHELTER.bays;
    for (let n = 0; n < FIELD_SHELTER.bays; n += 1) {
      const middle = -FIELD_SHELTER.width / 2 + wide * (n + 0.5);
      const inWay = points.filter(
        (p) =>
          Math.abs(p.x - middle) < 0.75 && Math.abs(p.z - front) < 0.3 && p.y > 0.25 && p.y < 1.9
      );
      expect(inWay).toEqual([]);
    }
  });

  it('keeps the rain off the straw, under the whole roof and nowhere else', () => {
    const [farmX, , farmZ] = SITE_LAYOUT.landmarks.farm.position;
    const roof = new THREE.Box3().setFromPoints(points.filter((p) => p.y > 1.7));
    // The farm stands turned half round.
    expect(CATTLE_SHELTER.maxX).toBeCloseTo(farmX - FIELD_SHELTER.x - roof.min.x, 0);
    expect(CATTLE_SHELTER.minX).toBeCloseTo(farmX - FIELD_SHELTER.x - roof.max.x, 0);
    expect(CATTLE_SHELTER.maxZ).toBeCloseTo(farmZ - FIELD_SHELTER.z - roof.min.z, 0);
    expect(CATTLE_SHELTER.minZ).toBeCloseTo(farmZ - FIELD_SHELTER.z - roof.max.z, 0);
    // Higher than a cow, lower than the iron, which gets wet.
    expect(CATTLE_SHELTER.maxY).toBeGreaterThan(1.7);
    expect(CATTLE_SHELTER.maxY).toBeLessThan(roof.max.y);
  });

  it('stops a walker at its stone walls, which stand where the walls are drawn, and lets them in', () => {
    for (const box of FIELD_SHELTER_WALLS) {
      const x = (box.minX + box.maxX) / 2 - FIELD_SHELTER.x,
        z = (box.minZ + box.maxZ) / 2 - FIELD_SHELTER.z;
      const near = points.filter(
        (p) => Math.abs(p.x - x) < 0.3 && Math.abs(p.z - z) < 0.3 && p.y > 0.2 && p.y < 0.6
      );
      expect(near.length).toBeGreaterThan(0);
      expect(box.minZ).toBeLessThan(FIELD_SHELTER.z);
    }
    const front = FIELD_SHELTER.z + FIELD_SHELTER.depth / 2;
    expect(FIELD_SHELTER_WALLS.some((b) => b.maxZ >= front - 0.1 && b.maxX - b.minX > 0.3)).toBe(
      false
    );
  });
});
