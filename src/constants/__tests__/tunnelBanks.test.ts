import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { footTunnelHill } from '../../components/exterior/earthFoot';
import { ROAD_TUNNEL_HILL } from '../../components/scenery/Tunnel';
import { isWithinWalkingDomain, sampleWalkingGroundHeight } from '../../utils/castleNavigation';
import { moveWalkingPosition, walkingBlocks } from '../../utils/stepFreeNavigation';
import { railRidgeAt } from '../railRidge';
import { RAILWAY_PORTALS } from '../railwayLayout';
import { roadRidgeAt } from '../roadRidge';
import { SITE_LAYOUT } from '../siteLayout';
import { RAIL_WING, ROAD_WING } from '../tunnelBanks';

const mouths = [
  ...Object.values(SITE_LAYOUT.roadTunnels).map((t) => ({ ...t, wing: ROAD_WING, clear: 8 })),
  ...RAILWAY_PORTALS.map((t) => ({ ...t, wing: RAIL_WING, clear: 6 })),
];
type Mouth = (typeof mouths)[number];
const toWorld = ({ position: [px, , pz], rotation }: Mouth, x: number, z: number) =>
  [
    px + x * Math.cos(rotation) + z * Math.sin(rotation),
    pz - x * Math.sin(rotation) + z * Math.cos(rotation),
  ] as const;

/** The top of the drawn earth over each metre of plan, in the portal's own frame. */
function heights(geometry: BufferGeometry) {
  const p = geometry.getAttribute('position'),
    index = geometry.getIndex()!;
  const tops = new Map<string, number>();
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index.getX(t + k));
    for (let i = 0; i <= 24; i++)
      for (let j = 0; i + j <= 24; j++) {
        const [u, v] = [i / 24, j / 24];
        const at = (get: (n: number) => number) => get(a) * (1 - u - v) + get(b) * u + get(c) * v;
        const key = `${Math.round(at((n) => p.getX(n)))},${Math.round(at((n) => p.getZ(n)))}`;
        tops.set(
          key,
          Math.max(
            tops.get(key) ?? -99,
            at((n) => p.getY(n))
          )
        );
      }
  }
  return tops;
}

describe.each(mouths)('on foot at $id (E1)', (mouth) => {
  const { wing, clear, position, rotation } = mouth;

  it('keeps a walker out of the earth, and off no ground far from it', () => {
    const drawn = footTunnelHill(ROAD_TUNNEL_HILL, { position, rotation }, wing);
    const tops = heights(drawn);
    drawn.dispose();
    let stopped = 0;
    for (let x = -30; x <= 30; x++)
      for (let z = -34; z <= 9; z++) {
        const [wx, wz] = toWorld(mouth, x, z);
        if (Math.abs(x) < wing.start[0] + 0.5 || !isWithinWalkingDomain(wx, wz)) continue;
        const ground = sampleWalkingGroundHeight(wx, wz, 128);
        // The heap at the portal, or the hillside it is joined to (endHills, endFarm).
        const earth = (dx: number, dz: number) => {
          const at = toWorld(mouth, x + dx, z + dz);
          const top = Math.max(
            tops.get(`${x + dx},${z + dz}`) ?? -99,
            railRidgeAt(...at) ?? -99,
            roadRidgeAt(...at) ?? -99
          );
          return top - ground;
        };
        if (!walkingBlocks(wx, wz, ground)) {
          // Where a walker may go the earth is hardly up to the waist.
          expect(earth(0, 0), `${x}, ${z}`).toBeLessThan(1.1);
          continue;
        }
        stopped++;
        const near = [-3, -2, -1, 0, 1, 2, 3].flatMap((d) => [earth(d, 0), earth(0, d)]);
        expect(Math.max(...near), `${x}, ${z}`).toBeGreaterThan(0.25);
      }
    expect(stopped).toBeGreaterThan(300);
  });

  it('stops a walker at the wing wall and leaves the way in open', () => {
    const [ax, az] = toWorld(mouth, wing.start[0] + 2, 9);
    const [bx, bz] = toWorld(mouth, wing.start[0] + 2, -9);
    const walker = { x: ax, y: 1.68, z: az };
    moveWalkingPosition(walker, bx - ax, bz - az, 128, true, 1.7, () => false);
    expect(Math.hypot(walker.x - bx, walker.z - bz)).toBeGreaterThan(8);
    for (let x = -clear; x <= clear; x++)
      for (let z = -20; z <= 9; z++) {
        const [wx, wz] = toWorld(mouth, x, z);
        // The lining and the piers of the arch hold a walker; the way between them is open (endWater).
        const wall = Math.abs(x) > wing.bore - 0.4;
        const before = z - wing.pier - 0.4;
        if (wall && Math.abs(before) < 0.01) continue; // On its very edge.
        expect(walkingBlocks(wx, wz, -0.02), `${x}, ${z}`).toBe(wall && before < 0);
      }
    // A flight over the hill passes.
    expect(walkingBlocks(...toWorld(mouth, 12, -10), 16)).toBe(false);
  });
});
