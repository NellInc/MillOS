import { describe, expect, it } from 'vitest';
import { PERSONNEL_DOORS, REAR_CROSS_PATH } from '../../constants/accessibilityLayout';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';
import { createCommunityPose, sampleCommunityPerson } from '../../simulation/communityLife';
import { STEP_FREE_CLEARANCE, STEP_FREE_EGRESS } from '../../systems/accessibleEgress';
import { artOn } from '../../runtime/artSwitches';
import { setVisualTerm } from '../../runtime/visualTerms';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { TRAILER_AXLE_Z } from './hollowTrailerParts';
import { createTruckController, stepTruckController } from './truckController';
import { createShuntPose, shuntPose, shuntRoundSeconds, YARD_TRACTOR } from './yardShunt';
import { buildYardLaneGeometry, buildYardPavingGeometry } from './yardGroundGeometry';
import { buildYardLaneWearGeometry, yardLaneWear } from './yardLaneWear';
import { windowSpillAt } from '../infrastructure/windowSpill';
import { buildMillFrontage } from '../infrastructure/MillFrontage';
import {
  SETT_RUNS,
  YARD_BEDS,
  YARD_CLEAR_AREAS,
  YARD_STRIP_TREES,
  bedSoilHeight,
  shippingLaneDistance,
  traceOutline,
  yardLaneLoops,
  type GroundRect,
} from './yardGroundLayout';
import { YARD_GROUND_DEPTH } from './yardSurfaces';
import { TRUCK_WHEEL_LINES, wheelLineContact } from './yardWear';
import { withYardStrips, yardStripPlants } from './yardStripPlanting';

const pieces = [...SETT_RUNS, ...YARD_BEDS];
/** Metres from a point to a rectangle, 0 inside. */
const gap = (r: GroundRect, x: number, z: number) =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
const overlap = (a: GroundRect, b: GroundRect) =>
  Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 0.001 &&
  Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 0.001;
const APRONS: GroundRect[] = [
  { minX: -10, maxX: 10, minZ: 50, maxZ: 66 },
  { minX: -10, maxX: 10, minZ: -66, maxZ: -50 },
];

describe('the yard underfoot (D20)', () => {
  it('lays no new ground on other new ground, an apron or the hall', () => {
    for (const [i, a] of pieces.entries()) {
      for (const b of pieces.slice(i + 1)) expect(overlap(a, b), `${a.id} on ${b.id}`).toBe(false);
      for (const apron of APRONS) expect(overlap(a, apron), a.id).toBe(false);
      expect(overlap(a, { minX: -40.2, maxX: 40.2, minZ: -50.2, maxZ: 50.2 }), a.id).toBe(false);
    }
  });

  it('keeps the tarmac off the setts and beds, both sides of the hall', () => {
    for (const piece of pieces)
      for (let x = piece.minX; x <= piece.maxX; x += 0.5)
        for (let z = piece.minZ; z <= piece.maxZ; z += 0.5) {
          const near =
            z > 0 ? shippingLaneDistance(x, z, true) : shippingLaneDistance(-x, -z, false);
          expect(near, `${piece.id} at ${x}, ${z}`).toBeGreaterThan(0.05);
        }
  });

  it('leaves every step-free way, refuge and door on smooth ground', () => {
    const ways: { x: number; z: number; clear: number }[] = [];
    for (const { route, refuge } of STEP_FREE_EGRESS) {
      ways.push({ x: refuge[0], z: refuge[1], clear: STEP_FREE_CLEARANCE });
      route.slice(1).forEach(([bx, bz], i) => {
        const [ax, az] = route[i];
        for (let t = 0; t <= 1; t += 0.02)
          ways.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, clear: STEP_FREE_CLEARANCE });
      });
    }
    for (const { marker, refuge, assembly } of PERSONNEL_DOORS)
      for (let t = 0; t <= 1; t += 0.05) {
        ways.push({
          x: marker[0] + (assembly[0] - marker[0]) * t,
          z: marker[1] + (assembly[1] - marker[1]) * t,
          clear: 1.2,
        });
        ways.push({ x: refuge[0], z: refuge[1], clear: 0.9 });
      }
    for (let x = REAR_CROSS_PATH.minX; x <= REAR_CROSS_PATH.maxX; x += 0.5)
      ways.push({ x, z: REAR_CROSS_PATH.z, clear: REAR_CROSS_PATH.halfWidth });
    for (const { x, z, clear } of ways)
      for (const piece of pieces)
        expect(gap(piece, x, z), `${piece.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(
          clear
        );
  });

  it('is walked round, not over: nobody’s day crosses a sett or a bed', () => {
    const pose = createCommunityPose();
    for (const person of COMMUNITY_ROSTER) {
      let inYard = false;
      const step = (hour: number) => {
        sampleCommunityPerson(person, hour, pose);
        const [x, , z] = pose.position;
        if (!pose.visible || Math.abs(x) > 96 || Math.abs(z) > 90) return;
        if (Math.abs(x) < 40.2 && Math.abs(z) < 50.2) return;
        inYard = true;
        for (const piece of pieces)
          if (gap(piece, x, z) === 0) throw new Error(`${person.id} is on ${piece.id} at ${hour}`);
      };
      for (let hour = 0; hour < 24; hour += 1 / 20) step(hour);
      if (inYard) for (let hour = 0; hour < 24; hour += 1 / 240) step(hour);
    }
  }, 120_000);

  it('carries every wheel of a lorry’s visit on tarmac, apron or road', () => {
    let state = createTruckController('shipping', true, 'slowing');
    let counted = 0;
    for (let frame = 0; frame < 240 * 30; frame += 1) {
      const result = stepTruckController(state, {
        deltaSeconds: 1 / 30,
        arrivalReady: false,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      });
      state = result.state;
      if (!state.active || state.phase === 'leaving') break;
      for (const line of TRUCK_WHEEL_LINES) {
        const { x, z } = wheelLineContact(result.pose, line);
        if (gap(APRONS[0], x, z) < 0.3 || z > 104) continue;
        counted += 1;
        // The receiving side lacks the tractor's way, so it is the stricter one.
        expect(shippingLaneDistance(x, z, false), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(
          -0.15
        );
      }
    }
    expect(counted).toBeGreaterThan(5000);
  });

  it('wears only the tarmac, faces up, and costs little', () => {
    for (const side of ['shipping', 'receiving'] as const)
      for (const { points, width } of yardLaneWear(side))
        for (const [x, z] of points)
          expect(shippingLaneDistance(x, z, side === 'shipping')).toBeLessThan(-width / 2);
    const geometry = buildYardLaneWearGeometry();
    const at = geometry.getAttribute('position');
    const index = geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const up =
        (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) -
        (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
      expect(up).toBeGreaterThan(-1e-4);
    }
    // The lorry park's wear lies in the same mesh.
    // 5,500 of these are the west yard's tracks and recast slabs (endGround).
    expect(index.count / 3).toBeLessThan(17_500);
  });

  it('lights the setts as the hall’s windows light the ground beside them', () => {
    const solid = artOn('B15');
    const { spill } = buildMillFrontage(undefined, {
      whole: artOn('A2gables'),
      lifted: artOn('A6'),
      walls: solid,
    });
    const at = spill.getAttribute('position');
    const color = spill.getAttribute('color');
    let checked = 0;
    // The front wall's first bay, where no neighbour's light overlaps it.
    for (let i = 0; i < at.count; i += 1) {
      const [x, z] = [at.getX(i), at.getZ(i)];
      if (at.getY(i) > 0.5 || z < 50 || z > 54 || x < -38 || x > -22) continue;
      checked += 1;
      expect(windowSpillAt(x, z, solid)).toBeCloseTo(color.getW(i), 4);
    }
    expect(checked).toBeGreaterThan(60);
    const paving = buildYardPavingGeometry(solid);
    const light = paving.getAttribute('windowLight').array;
    expect(Math.max(...light)).toBeGreaterThan(0.05);
    expect(paving.index!.count / 3).toBeLessThan(9000);
  });

  it('carries the yard tractor and its trailer wherever they leave the drop yard’s pad', () => {
    const pose = createShuntPose();
    for (let t = 0; t < shuntRoundSeconds(); t += 0.25) {
      shuntPose(t, pose);
      const wheels = [
        ...[0, YARD_TRACTOR.wheelbase].map((along) => ({ ...pose, along })),
        ...pose.trailers.map((trailer) => ({ ...trailer, along: TRAILER_AXLE_Z })),
      ];
      for (const { x, z, yaw, along } of wheels)
        for (const side of [-1, 1]) {
          const wx = x + Math.cos(yaw) * side + Math.sin(yaw) * along - 78;
          const wz = z - Math.sin(yaw) * side + Math.cos(yaw) * along + 35;
          if (wz > 50.4) expect(shippingLaneDistance(wx, wz), `${wx}, ${wz}`).toBeLessThan(0);
        }
    }
  });

  it('plants nothing where the yard is worked', () => {
    for (const bed of YARD_BEDS)
      for (const area of YARD_CLEAR_AREAS)
        expect(overlap(bed, area), `${bed.id} in ${area.id}`).toBe(false);
    for (const { position } of YARD_STRIP_TREES)
      expect(YARD_BEDS.some((bed) => gap(bed, position[0], position[2]) === 0)).toBe(true);
  });

  it('traces the tarmac to closed loops that follow its true edge', () => {
    for (const side of ['shipping', 'receiving'] as const) {
      const loops = yardLaneLoops(side);
      // The outline, and the island the lorries go round.
      expect(loops).toHaveLength(2);
    }
    const [circle] = traceOutline((x, z) => Math.hypot(x, z) - 5, {
      minX: -8,
      maxX: 8,
      minZ: -8,
      maxZ: 8,
    });
    for (const [x, z] of circle) expect(Math.hypot(x, z)).toBeCloseTo(5, 1);
  });

  it('shares the road’s ground layer and stays within its triangles', () => {
    expect(YARD_GROUND_DEPTH.road.polygonOffsetFactor).toBe(POLYGON_OFFSET.exteriorTop.factor);
    const built = [
      buildYardPavingGeometry(),
      buildYardLaneGeometry('shipping'),
      buildYardLaneGeometry('receiving'),
    ];
    let triangles = 0;
    for (const geometry of built) {
      const position = geometry.getAttribute('position');
      for (const value of position.array) expect(Number.isFinite(value)).toBe(true);
      triangles += geometry.index!.count / 3;
      // Everything lies face up or stands: no triangle looks at the ground.
      const normal = geometry.getAttribute('normal');
      for (let i = 0; i < normal.count; i += 1) expect(normal.getY(i)).toBeGreaterThan(-0.01);
      geometry.dispose();
    }
    // With rounded corners and a channel of setts (endGround).
    expect(triangles).toBeLessThan(5300);
  });

  it('is absent with D20 off, and its plants stay inside their kerbs with it on', () => {
    const was = artOn('D20') ? 1 : 0;
    setVisualTerm('artD20', 0);
    expect(artOn('D20')).toBe(false);
    const layout = {} as Parameters<typeof withYardStrips>[0];
    expect(withYardStrips(layout, 1)).toBe(layout);
    setVisualTerm('artD20', was);
    for (const plants of Object.values(yardStripPlants(1)))
      for (const { position } of plants) {
        const bed = YARD_BEDS.find((b) => gap(b, position[0], position[2]) === 0);
        expect(bed).toBeDefined();
        expect(position[1]).toBeCloseTo(bedSoilHeight(bed!, position[0], position[2]) - 0.03, 5);
      }
  });
});
