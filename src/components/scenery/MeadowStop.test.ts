// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  MEADOW_SHELTER,
  MEADOW_SOLIDS,
  MEADOW_CROSSING,
  busShelterBlocks,
  clampShelterVerticalMovement,
  MEADOW_WALK,
} from '../../constants/publicRealmLayout';
import { SITE_LAYOUT, GAS_STATION_SITE } from '../../constants/siteLayout';
import { createStationAccessMarkings } from '../exterior/stationAccessGeometry';
import { nearbyStop } from '../../simulation/route42';
import { buildMeadowStop } from './MeadowStop';
import { moveWalkingPosition, walkingBlocks } from '../../utils/stepFreeNavigation';
import { SEATED_EYE } from '../../stores/wheelchairMode';

describe('Meadow, Route 42', () => {
  it('fits the delivered frame, glazing and lamps inside the collision envelopes', () => {
    const { x, z } = MEADOW_SHELTER;
    const ground = SITE_LAYOUT.datum.terrain;
    const parts = buildMeadowStop();
    const tolerance = 1e-5;
    let vertices = 0;
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    const t = new THREE.Triangle(a, b, c);
    try {
      for (const g of Object.values(parts)) {
        const p = g.getAttribute('position');
        vertices += p.count;
        for (let i = 0; i < p.count; i++) {
          const X = p.getX(i) + x,
            Z = p.getZ(i) + z,
            Y = p.getY(i) + ground;
          if (
            !MEADOW_SOLIDS.some(
              (o) =>
                X >= o.minX - tolerance &&
                X <= o.maxX + tolerance &&
                Z >= o.minZ - tolerance &&
                Z <= o.maxZ + tolerance &&
                Y >= o.minY - tolerance &&
                Y <= o.maxY + tolerance
            )
          )
            throw Error('Outside contacts at ' + [X, Y, Z]);
          if (i % 3 === 2) {
            a.fromBufferAttribute(p, i - 2);
            b.fromBufferAttribute(p, i - 1);
            c.fromBufferAttribute(p, i);
            if (!(t.getArea() > 1e-9)) throw Error('Collapsed face ' + i);
          }
        }
      }
    } finally {
      for (const g of Object.values(parts)) g.dispose();
    }
    expect(vertices / 3).toBeLessThan(4500);
    expect(busShelterBlocks(7.84, 178.34, ground)).toBe(true);
    expect(busShelterBlocks(8.7, 180.4, ground, 0.82)).toBe(false);
    expect(nearbyStop(8.7, 180.4)).toBe('meadow');
    expect(nearbyStop(8, 178.34)).toBeNull();
    expect(clampShelterVerticalMovement(8.7, 180.4, ground, 20)).toBeCloseTo(0.51, 6);
    expect(clampShelterVerticalMovement(8.7, 180.4, 4, 0)).toBeCloseTo(3.132, 6);
  });
  it('breaks the walk at both edges of the station road and carries the crossing in its paint', () => {
    const { centreZ, halfWidth } = GAS_STATION_SITE.access;
    const [, north, south] = MEADOW_WALK;
    const { x } = MEADOW_CROSSING;
    expect(north.end).toEqual([x, centreZ - halfWidth]);
    expect(south.start).toEqual([x, centreZ + halfWidth]);
    const markings = createStationAccessMarkings();
    const mesh = new THREE.Mesh(markings, new THREE.MeshBasicMaterial());
    try {
      for (let i = -3; i <= 3; i++) {
        const ray = new THREE.Raycaster(
          new THREE.Vector3(x + 0.12, 1, centreZ + 0.88 * i),
          new THREE.Vector3(0, -1, 0)
        );
        expect(ray.intersectObject(mesh, false)).toHaveLength(1);
        ray.ray.origin.z += 0.44;
        expect(ray.intersectObject(mesh, false)).toHaveLength(0);
      }
    } finally {
      markings.dispose();
      mesh.material.dispose();
    }
  });
  it('reaches the free bay and returns to the apron by chair in either direction', () => {
    const way = [
      [-25, 121],
      [-2, 121],
      [-2, 175],
      [10.2, 175],
      [10.2, 180.4],
      [8.7, 180.4],
      [12.42, 180.4],
    ];
    for (const grid of [64, 128])
      for (const points of [way, [...way].reverse()]) {
        const [x, z] = points[0],
          p = { x, z, y: SEATED_EYE + SITE_LAYOUT.datum.terrain };
        for (const [X, Z] of points.slice(1)) {
          moveWalkingPosition(
            p,
            X - p.x,
            Z - p.z,
            grid,
            true,
            SEATED_EYE,
            (u, v) => walkingBlocks(u, v, p.y - SEATED_EYE),
            1.48,
            true
          );
          expect(p.x).toBeCloseTo(X, 5);
          expect(p.z).toBeCloseTo(Z, 5);
        }
      }
  });
});
