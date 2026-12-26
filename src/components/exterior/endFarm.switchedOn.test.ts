import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,E1,E2,E8,finFields,endFarm'));

import { roadRidgeAt, roadRidgeHeight } from '../../constants/roadRidge';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { tunnelBankBlocks } from '../../constants/tunnelBanks';
import { CUTTING_STONE, ROAD_TUNNEL_HILL } from '../scenery/Tunnel';
import { roundBale } from '../farm/farmStraw';
import { createRoadRidge, joinRoadRidge, roadRidgeTrees, setRoadCrags } from './roadRidge';
// The trees' own rules hold for the boughs and the willow of endFarm as well.
import '../scenery/valleyTrees/treeKinds.test';

const { south, north } = SITE_LAYOUT.roadTunnels;

describe('the hillside at the road tunnels', () => {
  it('is several times as wide as the portal, higher than it, and leaves the bore open', () => {
    for (const index of [0, 1]) {
      const g = createRoadRidge(index);
      const p = g.getAttribute('position');
      let wide = 0,
        top = 0;
      for (const i of g.index!.array) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        top = Math.max(top, y);
        if (y > 5) wide = Math.max(wide, Math.abs(x));
        if (Math.abs(x) < 6.3 && z > -92) expect(y, `${x}, ${z}`).toBeGreaterThan(7.3);
      }
      expect(wide).toBeGreaterThan(40);
      expect(top).toBeGreaterThan(14);
    }
  });

  it('gives up the old heap behind the portal', () => {
    const g = joinRoadRidge(ROAD_TUNNEL_HILL, 0);
    expect(g.index!.count).toBeGreaterThan(ROAD_TUNNEL_HILL.index!.count);
    expect(g.index!.count / 3).toBeLessThan(9000);
  });

  it('keeps what is left of the heap under the new slope', () => {
    const down = new THREE.Vector3(0, -1, 0);
    for (const index of [0, 1]) {
      const joined = joinRoadRidge(ROAD_TUNNEL_HILL, index);
      const old = (joined.index!.count - createRoadRidge(index).index!.count) / 3;
      const hill = new THREE.Mesh(joined, new THREE.MeshBasicMaterial());
      const out: string[] = [];
      for (let x = -20.3; x < 21; x += 0.7)
        for (let z = -24.1; z < -1.4; z += 0.7) {
          const hits = new THREE.Raycaster(new THREE.Vector3(x, 60, z), down).intersectObject(hill);
          const ridge = hits.find(({ faceIndex }) => faceIndex! >= old);
          if (ridge && hits[0].point.y - ridge.point.y > 0.02)
            out.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${(hits[0].point.y - ridge.point.y).toFixed(2)}`); // prettier-ignore
        }
      expect(out, `tunnel ${index}`).toEqual([]);
    }
  });

  it('stands off the road, the strip under the plough and the lane to the castle', () => {
    const level = (x: number, z: number) => (roadRidgeAt(x, z) ?? -1) < 0;
    for (let d = 0; d < 26; d += 2)
      for (let a = -13; a <= 13; a++) {
        expect(level(south.position[0] + a, south.position[2] - d - 2), `${a}, ${d}`).toBe(true);
        expect(level(north.position[0] + a, north.position[2] + d + 2), `${a}, ${d}`).toBe(true);
      }
    for (const [
      x,
      z,
    ] of [[60, 205], [60, 227], [73, 227], [86, 227], [1, -202], [15, -207], [52, -222], [91, -235]]) // prettier-ignore
      expect(level(x, z), `${x}, ${z}`).toBe(true);
  });

  it('holds a walker at its foot and lets the road through', () => {
    const [x, , z] = south.position;
    expect(tunnelBankBlocks(x, z - 4, 0)).toBe(false);
    expect(tunnelBankBlocks(x - 40, z + 8, 0)).toBe(true);
    expect(tunnelBankBlocks(x - 40, z - 30, 0)).toBe(false);
  });

  it('roots its trees and beds its crags in the slope', () => {
    for (const index of [0, 1]) {
      const trees = roadRidgeTrees(index);
      expect(trees.length).toBeGreaterThan(60);
      for (const {
        position: [x, y, z],
      } of trees) // prettier-ignore
        expect(Math.abs(y - roadRidgeHeight(index, x, z)), `${x}, ${z}`).toBeLessThan(1.2);
      const crags = setRoadCrags(CUTTING_STONE, () => 0, index);
      expect(Array.from(crags.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('the straw stack by the barn', () => {
  /** Corners of the bale's faces, each with the light it takes as seen from its own side. */
  const faces = (g: THREE.BufferGeometry) => {
    const { position, normal } = g.attributes;
    const at = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
      new THREE.Vector3().fromBufferAttribute(a, i);
    return Array.from({ length: g.index!.count / 3 }, (_, t) => {
      const ids = [0, 1, 2].map((n) => g.index!.getX(t * 3 + n));
      const [a, b, c] = ids.map((i) => at(position, i));
      const looks = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      return { corners: [a, b, c], looks, lit: at(normal, ids[0]) };
    });
  };

  it('lights every straw of the fringe from the side it is seen from', () => {
    for (const stacked of [false, true]) {
      // Whatever stands out past the wound end, along the bale's own length, is fringe.
      const out = faces(roundBale(stacked)).filter(
        ({ corners }) =>
          Math.max(...corners.map((p) => Math.abs(p.z))) > 0.745 && corners[0].y > 0.5
      );
      expect(out.length).toBeGreaterThan(80);
      // The heart of the coil is one point: the slivers there have no side.
      expect(out.filter(({ looks, lit }) => looks.length() > 0.5 && looks.dot(lit) <= 0)).toEqual(
        []
      );
    }
  });

  it('strews loose straw round the bales on the ground, and none in the air under the top one', () => {
    const reach = (stacked: boolean) => {
      const { position } = roundBale(stacked).attributes;
      let far = 0;
      for (let i = 0; i < position.count; i++)
        if (position.getY(i) < 0.12) far = Math.max(far, Math.abs(position.getZ(i)));
      return far;
    };
    expect(reach(false)).toBeGreaterThan(0.85);
    expect(reach(true)).toBeLessThan(0.8);
  });
});
