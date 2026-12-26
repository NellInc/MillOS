import { describe, expect, it } from 'vitest';
import {
  BRAN_HOPPER,
  BRAN_TRAILER,
  BRAN_TROUGH,
  branRoads,
  FARM_BRAN_SHARE,
  FARM_TRACTOR,
  FIELD_GATE,
  merchantBran,
} from '../constants/branLayout';
import {
  BRAN_LOAD_KG,
  branPose,
  branRoundAt,
  createBranPose,
  inHopper,
  stepBranRound,
  tipped,
  type BranRound,
  type BranStage,
} from './branTractorRound';
import { createRoadPose, sampleRoad } from './vehicles/roadPath';

const FRAME = 1 / 30;
const nobody = { bodies: [], walkers: [] };
/** Runs `seconds` with the plant making `rate` kilos a second for the farm. */
function run(round: BranRound, seconds: number, rate: number, each: () => void = () => {}) {
  let { made } = round;
  for (let t = 0; t < seconds; t += FRAME) {
    made += rate * FRAME;
    stepBranRound(round, FRAME, { made, ...nobody });
    each();
  }
}

describe("the farm's round for bran (B24)", () => {
  it('leaves the merchant all of the bran but the farm’s share, which is under half', () => {
    // Since B24 is on for everybody.
    expect(merchantBran(1234.5)).toBeCloseTo(1234.5 * (1 - FARM_BRAN_SHARE), 9);
    expect(FARM_BRAN_SHARE).toBeLessThan(0.5);
  });

  it('accounts for every kilo: tipped, on board or in the hopper', () => {
    const round = branRoundAt(1000);
    expect(round.trips * BRAN_LOAD_KG + round.board).toBe(1000);
    const seen = new Set<BranStage>();
    run(round, 420, 2.1, () => {
      seen.add(round.stage);
      expect(round.trips * BRAN_LOAD_KG + round.board + inHopper(round)).toBeCloseTo(round.made, 6);
      expect(round.board).toBeLessThanOrEqual(BRAN_LOAD_KG + 1e-6);
    });
    expect(seen.size).toBe(6);
    expect(round.trips).toBeGreaterThan(1);
  });

  it('stays under the chute, half full, while the line makes nothing', () => {
    const round = branRoundAt(900);
    run(round, 200, 0);
    expect(round.stage).toBe('fill');
    expect(round.board).toBe(300);
    expect(round.pouring).toBe(false);
  });

  it('keeps the trailer on its pin, and stands it under the spout and beside the trough', () => {
    const round = branRoundAt(1000);
    const pose = createBranPose();
    const stood: Partial<Record<BranStage, [number, number]>> = {};
    let fold = 0;
    run(round, 420, 2.1, () => {
      branPose(round, pose);
      const pinX = pose.x - Math.sin(pose.yaw) * BRAN_TRAILER.hitch;
      const pinZ = pose.z - Math.cos(pose.yaw) * BRAN_TRAILER.hitch;
      expect(Math.hypot(pinX - pose.trailerX, pinZ - pose.trailerZ)).toBeCloseTo(BRAN_TRAILER.draw);
      const angle = pose.trailerYaw - pose.yaw;
      fold = Math.max(fold, Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))));
      stood[round.stage] = [pose.trailerX, pose.trailerZ];
      if (round.stage !== 'tip') expect(tipped(round)).toBe(0);
    });
    // The drawbar never folds against the tractor's wheel.
    expect(fold).toBeLessThan(1.35);
    const [x, z] = stood.fill!;
    expect(Math.abs(x - BRAN_HOPPER.spoutX)).toBeLessThan(0.15);
    expect(Math.abs(z - BRAN_HOPPER.z)).toBeLessThan(0.3);
    const [tipX, tipZ] = stood.tip!;
    expect(BRAN_TROUGH.minX - (tipX + BRAN_TRAILER.half)).toBeGreaterThan(0.2);
    expect(BRAN_TROUGH.minX - (tipX + BRAN_TRAILER.half)).toBeLessThan(0.75);
    expect(tipZ + BRAN_TRAILER.front).toBeLessThan(BRAN_TROUGH.maxZ + 0.6);
    expect(tipZ - BRAN_TRAILER.back).toBeGreaterThan(BRAN_TROUGH.minZ - 0.6);
  });

  it('crosses the railing by the field gate alone, with room on either side', () => {
    const pose = createRoadPose();
    for (const road of Object.values(branRoads()))
      for (let s = 0; s < road.length; s += 0.2) {
        const { x, z } = sampleRoad(road, s, pose);
        if (Math.abs(z - FIELD_GATE.z) > 2) continue;
        expect(x - FARM_TRACTOR.half).toBeGreaterThan(FIELD_GATE.from + 0.5);
        expect(x + FARM_TRACTOR.half).toBeLessThan(FIELD_GATE.to - 0.5);
      }
  });

  it('stops for somebody in its way', () => {
    const round = Object.assign(branRoundAt(0), { stage: 'toMill' as const, s: 90, t: 9, v: 3 });
    const ahead = sampleRoad(branRoads().toMill, 104, createRoadPose());
    const walker = { x: ahead.x, z: ahead.z, vx: 0, vz: 0 };
    for (let t = 0; t < 15; t += FRAME)
      stepBranRound(round, FRAME, { made: 0, bodies: [], walkers: [walker] });
    expect(round.v).toBe(0);
    expect(round.s + FARM_TRACTOR.front).toBeLessThan(104 - 0.5);
  });
});
