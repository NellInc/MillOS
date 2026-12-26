import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RAILWAY_PORTALS } from '../../constants/railwayLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { ROAD_TUNNEL_HILL } from '../scenery/Tunnel';
import {
  MILLOS_RIVER_CONFIG,
  getRiverCenterZ,
  sampleTerrainGroundHeight,
} from '../terrain/splatMapGenerator';
import {
  RAIL_WING,
  ROAD_WING,
  createRailWings,
  createRiverArchBank,
  footTunnelHill,
} from './earthFoot';

const tunnels = [
  ...Object.values(SITE_LAYOUT.roadTunnels).map((t) => ({
    id: t.id as string,
    place: { position: t.position, rotation: t.rotation },
    wing: ROAD_WING,
    clear: 8.6,
  })),
  ...RAILWAY_PORTALS.map((t) => ({
    id: t.id as string,
    place: { position: t.position, rotation: t.rotation },
    wing: RAIL_WING,
    clear: 6.4,
  })),
];
const old = ROAD_TUNNEL_HILL.getAttribute('position').count;

/** What the draw packer takes: Float32, indexed, and inside its limits. */
function packs(geometry: THREE.BufferGeometry) {
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const { array } = geometry.getAttribute(name);
    expect(array).toBeInstanceOf(Float32Array);
    expect(Array.from(array).every(Number.isFinite), name).toBe(true);
  }
  expect(geometry.index!.count).toBeLessThanOrEqual(24_000);
  expect(geometry.getAttribute('position').count).toBeLessThanOrEqual(32_767);
}

describe('the foot of the tunnel hills (E1)', () => {
  it.each(tunnels)('$id: keeps the hill, and leaves the way in clear', (tunnel) => {
    const geometry = footTunnelHill(ROAD_TUNNEL_HILL, tunnel.place, tunnel.wing);
    packs(geometry);
    const p = geometry.getAttribute('position');
    const before = ROAD_TUNNEL_HILL.getAttribute('position');
    for (let i = 0; i < before.count; i += 7)
      expect([p.getX(i), p.getY(i), p.getZ(i)]).toEqual([
        before.getX(i),
        before.getY(i),
        before.getZ(i),
      ]);
    // Nothing new stands over the way or in the bore under the crown.
    for (let i = old; i < p.count; i++)
      if (Math.abs(p.getX(i)) < tunnel.clear) expect(p.getY(i)).toBeGreaterThan(6.4);
    geometry.dispose();
  });

  it.each(tunnels)('$id: ends under the lawn, on a line that wanders', (tunnel) => {
    const { position, rotation } = tunnel.place;
    const geometry = footTunnelHill(ROAD_TUNNEL_HILL, tunnel.place, tunnel.wing);
    const p = geometry.getAttribute('position');
    const feet: { x: number; z: number; under: number }[] = [];
    const brow = 31 * 9;
    for (let i = old + 10; i < p.count - brow; i += 11) {
      const x = p.getX(i),
        z = p.getZ(i);
      const wx = position[0] + x * Math.cos(rotation) + z * Math.sin(rotation);
      const wz = position[2] - x * Math.sin(rotation) + z * Math.cos(rotation);
      const lawn = sampleSceneryGroundHeight(wx, wz, 256) - position[1];
      feet.push({ x, z, under: lawn - p.getY(i) });
    }
    const open = feet.filter(({ z }) => z < -8);
    expect(open.length).toBeGreaterThan(12);
    for (const { x, z, under } of open) expect(under, `${x}, ${z}`).toBeGreaterThan(0.2);
    for (const side of [-1, 1]) {
      const toe = open.filter(({ x }) => x * side > 0).map(({ x }) => Math.abs(x));
      expect(Math.max(...toe) - Math.min(...toe)).toBeGreaterThan(2);
    }
    geometry.dispose();
  });

  it('gives the railway portals wing walls that stand clear of the track', () => {
    const { brick, cap } = createRailWings();
    for (const wall of [brick, cap]) {
      const p = wall.getAttribute('position');
      let lowest = Infinity;
      for (let i = 0; i < p.count; i++) {
        expect(Math.abs(p.getX(i))).toBeGreaterThan(6.2);
        lowest = Math.min(lowest, p.getY(i));
      }
      if (wall === brick) expect(lowest).toBeLessThan(-0.3);
    }
  });
});

describe('the banks over the river arches (E1)', () => {
  const datum = SITE_LAYOUT.datum.terrain;
  const { position, length } = MILLOS_RIVER_CONFIG;
  // As `RiverTunnel` poses them: just past each end of the channel, facing it.
  const banks = ([-1, 1] as const).map((end) => {
    const x = position[0] + (end * length) / 2;
    return [x + end * 2, getRiverCenterZ(x, MILLOS_RIVER_CONFIG), (end * Math.PI) / 2] as const;
  });

  it.each(banks)('runs out under the meadow at %f, %f', (x, z, yaw) => {
    const geometry = createRiverArchBank(x, z, yaw, 256, datum);
    packs(geometry);
    const p = geometry.getAttribute('position');
    const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
    let crown = 0;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getX(i)) < 18) crown = Math.max(crown, p.getY(i));
    expect(crown).toBeGreaterThan(3.8); // covers the arch
    expect(crown).toBeLessThan(6);
    let rim = 0;
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (Math.abs(px) < box.max.x - 0.01 && pz < box.max.z - 0.01) continue;
      const wx = x + px * Math.cos(yaw) + pz * Math.sin(yaw);
      const wz = z - px * Math.sin(yaw) + pz * Math.cos(yaw);
      expect(py).toBeLessThan(datum + sampleTerrainGroundHeight(wx, wz, 256));
      rim++;
    }
    expect(rim).toBeGreaterThan(30);
    geometry.dispose();
  });

  it('goes down under the water round the ends of the wall, with no lip over it', () => {
    for (const [x, z, yaw] of banks) {
      const geometry = createRiverArchBank(x, z, yaw, 256, datum);
      const p = geometry.getAttribute('position');
      let front = Infinity;
      for (let i = 0; i < p.count; i++) front = Math.min(front, p.getZ(i));
      let seen = 0;
      for (let i = 0; i < p.count; i++)
        if (p.getZ(i) < front + 0.01 && Math.abs(p.getX(i)) < 19) {
          expect(p.getY(i)).toBeLessThan(-1.5);
          seen++;
        }
      expect(seen).toBeGreaterThan(1);
      geometry.dispose();
    }
  });

  it('leaves the arch open', () => {
    const [x, z, yaw] = banks[0];
    const geometry = createRiverArchBank(x, z, yaw, 256, datum);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    for (const [px, py] of [
      [0, 2],
      [-6, 0],
      [6, 0],
    ]) {
      const hits = new THREE.Raycaster(
        new THREE.Vector3(px, py, -6),
        new THREE.Vector3(0, 0, 1),
        0,
        11
      ).intersectObject(mesh);
      expect(hits.length, `${px}, ${py}`).toBe(0);
    }
    geometry.dispose();
  });
});
