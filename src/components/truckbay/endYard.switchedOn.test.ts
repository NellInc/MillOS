import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() =>
  window.history.replaceState(null, '', '/?terms=endYard,finYard,finPaving,finBrick,D7,D8,D14,D5')
);

import { protectedEgressApproaches } from '../../simulation/layoutPlanning';
import {
  createCrewPose,
  receivingTalkAt,
  sampleReceivingCrew,
  sampleWestCrew,
  YARD_TALK_SECONDS,
} from '../../simulation/yardCrew';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { FRONT_PARKLAND_BENCHES } from '../exterior/ExteriorVegetation';
import { PERIMETER_KERB_SECTION } from '../exterior/perimeterKerbLayout';
import { officeWindowLight } from '../exterior/litOfficePanes';
import { DOCK_CANOPY_IRON } from './dockCanopyIron';
import { DOCK_ROOF_BOARD, DOCK_ROOF_LAMPS, DOCK_ROOF_SIGN_AT } from './dockSignBoard';
import { APRON_STAGING_BAYS, SHIPPING_STAGING_LETTERING } from './dockYardDressingLayout';
import { createTruckController, stepTruckController } from './truckController';
import { shippingLaneDistance } from './yardGroundLayout';
import { WEST_YARD_SOLIDS } from '../../constants/westYardLayout';
import { getMillPalletSacks } from '../../utils/millSack';
import { createMotion } from '../yardLife/peopleOnFoot';
import { createYardTalk, talkInYard } from '../yardLife/yardTalk';
import { heldClipboard } from '../workers/heldClipboard';
import { WORKER_TOOL_GEOMETRIES } from '../workers/WorkerTools';
import { loadWrap, stagedWraps } from './stretchWrap';
import { REAR_CROSS_PATH } from '../../constants/accessibilityLayout';
import { RIVER_WALK } from '../../constants/stepFreePaths';
import { lorryPlan, planPose, type LorryPose } from './lorryVisitPlan';
import { RIVER_CROSSING } from './yardLaneDashes';
import { FEED_BAY_RECT, FEED_BIN_SOLIDS } from '../../constants/feedTankerLayout';

describe('the yard after its last round (endYard)', () => {
  it('gives TRUCK STAGING concrete of its own at the head of the bays it names', () => {
    const { text, x, z, fontSize, stretch = 1 } = SHIPPING_STAGING_LETTERING;
    const half = (text.length * 0.66 * fontSize) / 2;
    const deep = fontSize * 0.36 * stretch;
    // Over the three bays and no wider than they are by more than a hand's breadth.
    expect(x).toBeCloseTo((APRON_STAGING_BAYS.xs[0] + APRON_STAGING_BAYS.xs[3]) / 2, 2);
    expect(z + deep).toBeLessThan(APRON_STAGING_BAYS.z0 - 0.3);
    for (let at = x - half; at <= x + half; at += 0.25)
      for (const edge of [z - deep, z + deep])
        expect(shippingLaneDistance(at, edge), `${at}, ${edge}`).toBeGreaterThan(0.5);
    for (const solid of [FEED_BAY_RECT, ...FEED_BIN_SOLIDS])
      expect(z - deep).toBeGreaterThan(solid.maxZ);
  });

  it('stands the dock’s name on the canopy, whole over its edge', () => {
    for (const dock of ['shipping', 'receiving'] as const) {
      const { height, width } = DOCK_ROOF_BOARD[dock];
      expect(DOCK_ROOF_SIGN_AT.y - height / 2).toBeGreaterThan(DOCK_CANOPY_IRON.lip.y + 0.1);
      expect(width / 2).toBeLessThan(DOCK_CANOPY_IRON.half);
    }
    for (const [, y, z] of DOCK_ROOF_LAMPS) {
      expect(y).toBeGreaterThan(DOCK_ROOF_SIGN_AT.y + DOCK_ROOF_BOARD.shipping.height / 2);
      expect(z).toBeGreaterThan(DOCK_ROOF_SIGN_AT.z);
    }
  });

  it('draws the film round the very sacks it holds, close and face outward', () => {
    const at = new THREE.Vector3();
    for (const sacks of [12, 7, 3]) {
      const { position, normal, cover, index } = loadWrap(sacks);
      expect(index.length / 3).toBeLessThan(480);
      const held = getMillPalletSacks('strong', sacks);
      const skin = held.getAttribute('position');
      const box = new THREE.Box3().setFromBufferAttribute(skin as THREE.BufferAttribute);
      const middle = box.getCenter(new THREE.Vector3());
      for (let i = 0; i < position.length / 3; i++) {
        at.fromArray(position, i * 3);
        expect(Number.isFinite(at.x + normal[i * 3] + cover[i * 4 + 3])).toBe(true);
        if (at.y < 0.1) continue;
        // Over the deck it stands a finger's breadth off the sacks, never a hand's.
        expect(at.x).toBeLessThan(box.max.x + 0.012);
        expect(at.x).toBeGreaterThan(box.min.x - 0.012);
        expect(Math.abs(at.z - middle.z)).toBeLessThan((box.max.z - box.min.z) / 2 + 0.012);
        // No thinner anywhere than the flat film, and never past what the picture can hold.
        expect(cover[i * 4 + 3]).toBeGreaterThanOrEqual(1);
      }
      const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      let inward = 0;
      for (let i = 0; i < index.length; i += 3) {
        a.fromArray(position, index[i] * 3);
        b.fromArray(position, index[i + 1] * 3).sub(a);
        c.fromArray(position, index[i + 2] * 3).sub(a);
        b.cross(c);
        if (b.y < Math.hypot(b.x, b.z) && b.x * a.x + b.z * a.z <= 0) inward += 1;
      }
      expect(inward, `${sacks} sacks`).toBeLessThanOrEqual(sacks === 12 ? 0 : 6);
    }
    // One mesh for the whole box, however many loads stand in it.
    const all = stagedWraps(31);
    expect(all.getAttribute('position').count).toBe(
      (2 * loadWrap(12).position.length + loadWrap(7).position.length) / 3
    );
    all.dispose();
  });

  it('lets no corner of a sack out through the film', () => {
    const { position } = loadWrap(12);
    const around = 17;
    const turn = (ring: number) =>
      Array.from({ length: around }, (_, k) =>
        new THREE.Vector3().fromArray(position, (ring * around + k) * 3)
      );
    // Up to the last turn but one: over that the film lies on the top sacks.
    const turns = Array.from({ length: position.length / 3 / around - 1 }, (_, ring) => turn(ring));
    const skin = getMillPalletSacks('strong', 12).getAttribute('position') as THREE.BufferAttribute;
    const corner = new THREE.Vector3();
    let measured = 0;
    let out = 0;
    for (let i = 0; i < skin.count; i++) {
      corner.fromBufferAttribute(skin, i);
      const high = turns.findIndex((line, ring) => ring > 1 && line[1].y >= corner.y);
      if (high < 0) continue;
      const share = (corner.y - turns[high - 1][1].y) / (turns[high][1].y - turns[high - 1][1].y);
      const line = turns[high].map((to, k) => turns[high - 1][k].clone().lerp(to, share));
      measured++;
      for (let k = 0; k + 1 < around; k++) {
        const along = line[k + 1].clone().sub(line[k]);
        const past = corner.clone().sub(line[k]);
        out = Math.max(out, (past.z * along.x - past.x * along.z) / Math.hypot(along.x, along.z));
      }
    }
    expect(measured).toBeGreaterThan(skin.count * 0.8);
    // Metres of the unit pallet: film this thin may lie on the paper, but no fold comes through.
    expect(out).toBeLessThan(0.003);
  });

  it('carries the same clipboard as before, in one shape', () => {
    const { board, clip, paper, line, pen } = WORKER_TOOL_GEOMETRIES.clipboard;
    const corners = (g: THREE.BufferGeometry) => g.index?.count ?? g.attributes.position.count;
    const { geometry } = heldClipboard(WORKER_TOOL_GEOMETRIES.clipboard);
    expect(geometry.attributes.position.count).toBe(
      corners(board) + corners(clip) + corners(paper) + 4 * corners(line) + corners(pen)
    );
  });

  it('seats the field gate’s benches on the paving, clear of the kerb', () => {
    for (const { position } of FRONT_PARKLAND_BENCHES)
      expect(position[2] + 0.5).toBeLessThan(90 + PERIMETER_KERB_SECTION.channelInner);
  });

  it('lights the offices with a few hundred triangles, all before their glass', () => {
    const lit = officeWindowLight();
    const triangles = (lit.index?.count ?? 0) / 3;
    expect(triangles).toBeGreaterThan(200);
    expect(triangles).toBeLessThan(2500);
    lit.dispose();
  });
});

describe('the two in the receiving yard (endYard)', () => {
  const [fitter, clerk] = [createCrewPose(), createCrewPose()];
  const HOUR = 120;

  it('keeps them apart, on open ground, off the doors’ ways and out of the sweeper’s', () => {
    let closest = Infinity;
    let talking = 0;
    const wrong = new Set<string>();
    const ways = protectedEgressApproaches();
    for (let t = 12 * HOUR; t < 12 * HOUR + 900; t += 0.5) {
      sampleReceivingCrew(0, t, fitter);
      sampleReceivingCrew(1, t, clerk);
      const apart = Math.hypot(fitter.x - clerk.x, fitter.z - clerk.z);
      closest = Math.min(closest, apart);
      if (apart < 1.3 && fitter.speed === 0 && clerk.speed === 0) talking += 0.5;
      // Hands and heads talk while both stand there, and at no other time.
      if (receivingTalkAt(t) > 0 && !(apart < 1.3)) wrong.add(`talks alone at ${t}`);
      // On the paved way, not where vehicles go, and with a chair's width left beside them.
      if (receivingTalkAt(t) > 0)
        for (const { z } of [fitter, clerk]) {
          const off = REAR_CROSS_PATH.z - z;
          if (off > REAR_CROSS_PATH.halfWidth - 0.2) wrong.add(`talks off the way, ${z}`);
          if (REAR_CROSS_PATH.halfWidth + off - 0.3 < 1.5) wrong.add(`stands in the way, ${z}`);
        }
      for (const { x, z } of [fitter, clerk]) {
        if (walkingObstacleBlocks(x, z, 0.35)) wrong.add(`solid at ${x}, ${z}`);
        if (x > -4.6 && x < -1.5 && z < -57 && z > -60.2) wrong.add(`sweeper ${x}, ${z}`);
        if (shippingLaneDistance(-x, -z, false) < 0.6) wrong.add(`tarmac ${x}, ${z}`);
        for (const way of ways)
          if (x > way.minX - 0.3 && x < way.maxX + 0.3 && z > way.minZ && z < way.maxZ)
            wrong.add(`${way.id} ${x}, ${z}`);
      }
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
    expect(closest).toBeGreaterThan(0.95);
    // They meet and talk on every round.
    expect(talking).toBeGreaterThan(60);
  });

  it('gives the hands back to the round when the talk is over', () => {
    const talk = createYardTalk();
    const motion = createMotion(0);
    talkInYard(talk, motion, 'tells', 9);
    expect(motion.labTest?.weight).toBe(1);
    expect(motion.bearing).toBe(talk.bearing);
    for (const into of [-1, 0, YARD_TALK_SECONDS]) {
      talkInYard(talk, motion, 'tells', into);
      expect(motion.labTest ?? motion.bearing).toBeUndefined();
    }
  });

  it('leaves the grain lorry its room, coming, docked and going', () => {
    let truck = createTruckController('receiving', false);
    let nearest = Infinity;
    const places: { x: number; z: number }[] = [];
    for (let t = 0; t < 400; t += 1)
      for (const who of [0, 1] as const) {
        const { x, z } = sampleReceivingCrew(who, t, createCrewPose());
        places.push({ x, z });
      }
    for (let t = 0; t < 200; t += 0.2) {
      truck = stepTruckController(truck, {
        deltaSeconds: 0.2,
        arrivalReady: t < 1,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      }).state;
      if (!truck.active) continue;
      for (const [yaw, from, to] of [
        [truck.tractorYaw, -1, 5],
        [truck.trailerYaw, -11.8, 0],
      ])
        for (let s = from; s <= to; s += 1)
          for (const side of [-1.35, 0, 1.35]) {
            const x = truck.x + Math.sin(yaw) * s + Math.cos(yaw) * side;
            const z = truck.z + Math.cos(yaw) * s - Math.sin(yaw) * side;
            for (const p of places) nearest = Math.min(nearest, Math.hypot(p.x - x, p.z - z));
          }
    }
    expect(nearest).toBeGreaterThan(1.2);
  });
});

describe('the west yard (endYard)', () => {
  it('keeps its four clear of what stands there and of each other', () => {
    const who = [0, 1, 2, 3] as const;
    const poses = who.map(createCrewPose);
    const wrong = new Set<string>();
    let closest = Infinity;
    for (let t = 0; t < 1800; t += 0.4) {
      for (const i of who) sampleWestCrew(i, t, poses[i]);
      poses.forEach(({ x, z }, i) => {
        if (walkingObstacleBlocks(x, z, 0.32))
          wrong.add(`${i} in a solid at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        for (const other of poses.slice(i + 1))
          closest = Math.min(closest, Math.hypot(other.x - x, other.z - z));
      });
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
    expect(closest).toBeGreaterThan(0.62);
  });

  it('leaves the paved way, the west door and the setts free', () => {
    for (const { id, minX, maxX, minZ, maxZ } of WEST_YARD_SOLIDS) {
      expect(minX, id).toBeGreaterThan(-63);
      expect(maxX, id).toBeLessThan(-47.5);
      for (const way of protectedEgressApproaches())
        expect(
          minX < way.maxX && maxX > way.minX && minZ < way.maxZ && maxZ > way.minZ,
          `${id} / ${way.id}`
        ).toBe(false);
    }
  });
});

describe('the river ramp (endYard)', () => {
  it('comes down on the paving behind the lorry lane, no steeper than one in twelve', () => {
    const [{ x, y, z, Y, length, halfWidth }] = RIVER_WALK;
    // The lane's rounded corner comes a little nearer (endGround).
    expect(shippingLaneDistance(-x, -z, false)).toBeGreaterThan(1.3);
    expect((Y - y) / length).toBeLessThan(1 / 12);
    // The bars run from one side of the lane to the other, and end before the ramp.
    expect(-RIVER_CROSSING.to).toBeGreaterThan(z + 1);
    expect(RIVER_CROSSING.x).toBe(-x);
    // Every slab of it is 0.8 m clear of the lorry, whichever way the visit goes. The plan's
    // frame is the shipping yard's: the world turned half round.
    const pose = {} as LorryPose;
    const met = new Set<string>();
    for (const stops of [true, false]) {
      const plan = lorryPlan('receiving', stops);
      for (let t = 0; t < plan.gone; t += 0.1) {
        planPose(plan, t, pose);
        for (const [yaw, from, to] of [
          [pose.yaw, -1, 5.1],
          [pose.trailerYaw, -11.76, -0.2],
        ])
          for (let along = from; along <= to; along += 0.6)
            for (const side of [-1.35, 0, 1.35]) {
              const px = -(pose.x + Math.sin(yaw) * along + Math.cos(yaw) * side);
              const pz = -(pose.z + Math.cos(yaw) * along - Math.sin(yaw) * side);
              for (const [i, slab] of RIVER_WALK.entries()) {
                const u = (px - slab.x) * slab.u + (pz - slab.z) * slab.v;
                const v = (px - slab.x) * slab.v - (pz - slab.z) * slab.u;
                if (u > -0.8 && u < slab.length + 0.8 && Math.abs(v) < halfWidth + 0.8)
                  met.add(`slab ${i}`);
              }
            }
      }
    }
    expect([...met]).toEqual([]);
  });
});
