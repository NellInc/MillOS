import { Sphere, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityPerson,
} from '../../simulation/communityLife';
import { PARKED_TRAILER_HALF } from './dockYardDressingLayout';
import { trailerBounds } from './HollowTrailer';
import { TRAILER_KINGPIN } from './hollowTrailerParts';
import { YARD_CLEAR_AREAS } from './yardGroundLayout';
import {
  createShuntPose,
  SHUNT_BAYS,
  SHUNT_FIRST_BAYS,
  shuntActs,
  shuntFirstSecond,
  shuntPose,
  shuntRoundSeconds,
  YARD_TRACTOR,
  type ShuntPose,
} from './yardShunt';
import { metresToMovingShunt, yardShuntBlocks, yardShuntNow } from './yardShuntNow';

type Point = readonly [number, number];
interface Body {
  readonly name: string;
  readonly corners: readonly Point[];
}
const [PAD_X, , PAD_Z] = SITE_LAYOUT.serviceYard.trailerDropYard.position;
const { front, back, halfWidth } = YARD_TRACTOR;
const ROUND = shuntRoundSeconds();

const outline = (
  name: string,
  x: number,
  z: number,
  yaw: number,
  ahead: number,
  behind: number,
  half: number
): Body => ({
  name,
  corners: [
    [ahead, half],
    [ahead, -half],
    [-behind, -half],
    [-behind, half],
  ].map(([along, over]) => [
    x + along * Math.sin(yaw) + over * Math.cos(yaw),
    z + along * Math.cos(yaw) - over * Math.sin(yaw),
  ]),
});
const tractorOf = (p: ShuntPose) => outline('tractor', p.x, p.z, p.yaw, front, back, halfWidth);
const trailerOf = (p: ShuntPose, k: 0 | 1) => {
  const t = p.trailers[k];
  return outline(`trailer ${k}`, t.x, t.z, t.yaw, -0.1, 11.7, PARKED_TRAILER_HALF.width);
};
/** Metres between two convex outlines along the best separating line; negative when they overlap. */
function apart(a: Body, b: Body): number {
  let best = -Infinity;
  for (const { corners } of [a, b])
    corners.forEach(([x, z], i) => {
      const [x2, z2] = corners[(i + 1) % corners.length];
      const length = Math.hypot(x2 - x, z2 - z);
      const n = [(z2 - z) / length, -(x2 - x) / length];
      const span = (body: Body) => {
        const at = body.corners.map((c) => c[0] * n[0] + c[1] * n[1]);
        return [Math.min(...at), Math.max(...at)];
      };
      const [p, q] = [span(a), span(b)];
      best = Math.max(best, p[0] - q[1], q[0] - p[1]);
    });
  return best;
}
/** Every pose of a whole round, `step` seconds apart. */
function* roundOf(step: number) {
  const pose = createShuntPose();
  for (let t = 0; t < ROUND; t += step) yield [t, shuntPose(t, pose)] as const;
}

afterEach(() => {
  yardShuntNow.present = false;
  shuntPose(0, yardShuntNow.pose);
});

describe('the yard tractor’s round', () => {
  it('couples to a trailer, moves it, and leaves it in another bay, six times', () => {
    const acts = shuntActs();
    const pulls = acts.flatMap((a, i) => (a.act === 'pull' ? [i] : []));
    expect(pulls).toHaveLength(6);
    const before = createShuntPose();
    const after = createShuntPose();
    const bayOf = (t: { x: number; z: number }) =>
      SHUNT_BAYS.findIndex((b) => Math.hypot(b.x - t.x, b.z - t.z) < 0.02);
    for (const i of pulls) {
      const lift = acts[i - 1];
      const lower = acts.slice(i).find((a) => a.act === 'lower')!;
      shuntPose(lift.start + 0.01, before);
      shuntPose(lower.start + lower.seconds - 0.01, after);
      const k = before.coupled as 0 | 1;
      expect(k).toBeGreaterThanOrEqual(0);
      const [from, to] = [bayOf(before.trailers[k]), bayOf(after.trailers[k])];
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeGreaterThanOrEqual(0);
      expect(to).not.toBe(from);
      expect(after.trailers[k].yaw).toBeCloseTo(0, 2);
      expect(after.trailers[k].lift).toBeCloseTo(0, 2);
      // The one that is not on the plate stays where it is, in a bay of its own.
      expect(bayOf(after.trailers[k ? 0 : 1])).toBe(bayOf(before.trailers[k ? 0 : 1]));
      expect(bayOf(after.trailers[k ? 0 : 1])).not.toBe(to);
    }
  });

  it('ends where it began and never jumps', () => {
    const start = shuntPose(0, createShuntPose());
    expect(start.trailers.map((t) => t.x)).toEqual(SHUNT_FIRST_BAYS.map((b) => SHUNT_BAYS[b].x));
    const pose = createShuntPose();
    const read = (p: ShuntPose) => [
      p.x,
      p.z,
      p.yaw * 2,
      p.steer * 0.3,
      p.plate,
      ...p.trailers.flatMap((t) => [t.x, t.z, t.yaw * 8, t.lift]),
    ];
    let was = read(shuntPose(-1, pose));
    let wheel = pose.roll;
    for (let t = -0.95; t < ROUND + 1; t += 0.05) {
      const now = read(shuntPose(t, pose));
      now.forEach((v, i) => expect(Math.abs(v - was[i])).toBeLessThan(0.14));
      const turned = Math.abs(Math.sin((pose.roll - wheel) / 2));
      expect(turned, `wheels at ${t.toFixed(2)} s`).toBeLessThan(0.15);
      was = now;
      wheel = pose.roll;
    }
  });

  it('never turns or folds further than such a tractor can', () => {
    for (const [, p] of roundOf(0.25)) {
      expect(Math.abs(p.steer)).toBeLessThan(0.62);
      if (p.coupled >= 0) expect(Math.abs(p.yaw - p.trailers[p.coupled].yaw)).toBeLessThan(1);
    }
  });

  it('holds the kingpin in the plate’s jaw all the while it is coupled', () => {
    for (const [t, p] of roundOf(0.25)) {
      if (p.coupled < 0) continue;
      const { x, z, yaw } = p.trailers[p.coupled];
      const pin = [x + TRAILER_KINGPIN.z * Math.sin(yaw), z + TRAILER_KINGPIN.z * Math.cos(yaw)];
      const jaw = [
        p.x - YARD_TRACTOR.hitch * Math.sin(p.yaw),
        p.z - YARD_TRACTOR.hitch * Math.cos(p.yaw),
      ];
      expect(Math.hypot(pin[0] - jaw[0], pin[1] - jaw[1]), `at ${t} s`).toBeLessThan(0.01);
    }
  });

  it('lifts the legs off the ground before it moves a trailer', () => {
    for (const [t, p] of roundOf(0.1))
      if (p.coupled >= 0 && p.speed !== 0)
        expect(p.trailers[p.coupled].lift, `at ${t} s`).toBeGreaterThan(0.1);
  });

  it('keeps clear of the other trailer and of what stands round the pad', () => {
    // Pad-local, off the drop yard's own dressing.
    const things: Body[] = [
      ...[-9.88, 9.88].map((x) => outline(`kerb ${x}`, x, 0, 0, 14.88, 14.88, 0.12)),
      ...[-9.52, -3, 3, 9.52].map((x) => outline(`bollard ${x}`, x, 14.42, 0, 0.12, 0.12, 0.12)),
      ...[-7.9, -4.1].map((x) => outline(`guide kerb ${x}`, x, 10.3, 0, 1.8, 1.8, 0.12)),
      ...[-8.65, -3.35].map((x) => outline(`rubber kerb ${x}`, x, 13.45, 0, 0.85, 0.85, 0.12)),
      ...[-6, 0, 6].map((x) => outline(`wheel stop ${x}`, x, -14.22, 0, 0.12, 0.12, 1.2)),
      ...[14.42, 10.45].map((z) => outline(`west bollard ${z}`, -10.45, z, 0, 0.12, 0.12, 0.12)),
      outline('kiosk', 9.42, 10.8, 0, 0.5, 0.5, 0.4),
      outline('shelter', 13.55, 10.6, 0, 2.1, 2.1, 1.15),
    ];
    for (const [t, p] of roundOf(0.5)) {
      const moving = [tractorOf(p)];
      if (p.coupled >= 0) moving.push(trailerOf(p, p.coupled as 0 | 1));
      const standing = ([0, 1] as const).filter((k) => k !== p.coupled).map((k) => trailerOf(p, k));
      // Under a trailer it is about to couple to, or has just set down, is its place.
      const reaching = p.act === 'rest' || p.act === 'align' || p.act === 'drive';
      for (const body of moving) {
        if (!(reaching && body.name === 'tractor'))
          for (const other of standing)
            expect(apart(body, other), `${body.name}, ${other.name} at ${t} s`).toBeGreaterThan(
              0.35
            );
        for (const thing of things)
          expect(apart(body, thing), `${body.name}, ${thing.name} at ${t} s`).toBeGreaterThan(0.05);
      }
    }
  });

  it('stays on the ground kept for it, west of the lorries and of everyone on foot', () => {
    const reach = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const [, p] of roundOf(0.5))
      for (const body of [tractorOf(p), trailerOf(p, 0), trailerOf(p, 1)])
        for (const [x, z] of body.corners) {
          reach.minX = Math.min(reach.minX, x + PAD_X);
          reach.maxX = Math.max(reach.maxX, x + PAD_X);
          reach.minZ = Math.min(reach.minZ, z + PAD_Z);
          reach.maxZ = Math.max(reach.maxZ, z + PAD_Z);
        }
    expect(
      YARD_CLEAR_AREAS.some(
        (a) =>
          reach.minX >= a.minX &&
          reach.maxX <= a.maxX &&
          reach.minZ >= a.minZ &&
          reach.maxZ <= a.maxZ
      ),
      JSON.stringify(reach)
    ).toBe(true);

    const pose = createCommunityPose();
    const met: string[] = [];
    for (const person of COMMUNITY_ROSTER)
      for (let hour = 0; hour < 24; hour += 1 / 30) {
        sampleCommunityPerson(person, hour, pose);
        const [x, , z] = pose.position;
        if (
          pose.visible &&
          x > reach.minX - 1 &&
          x < reach.maxX + 1 &&
          z > reach.minZ - 1 &&
          z < reach.maxZ + 1
        )
          met.push(`${person.id} at ${hour.toFixed(2)} (${x.toFixed(1)}, ${z.toFixed(1)})`);
      }
    expect(met).toEqual([]);
  });

  it('opens with a trailer on the plate, about to pull out', () => {
    const p = shuntPose(shuntFirstSecond(), createShuntPose());
    expect(p.act).toBe('lift');
    expect(p.coupled).toBeGreaterThanOrEqual(0);
    expect(shuntPose(shuntFirstSecond() + 6, p).act).toBe('pull');
  });
});

describe('where it is now, for others', () => {
  it('blocks a body only while it is in the world', () => {
    shuntPose(shuntFirstSecond(), yardShuntNow.pose);
    const { x, z } = yardShuntNow.pose;
    expect(yardShuntBlocks(PAD_X + x, PAD_Z + z, 0.4)).toBe(false);
    yardShuntNow.present = true;
    expect(yardShuntBlocks(PAD_X + x, PAD_Z + z, 0.4)).toBe(true);
    for (const t of yardShuntNow.pose.trailers)
      expect(yardShuntBlocks(PAD_X + t.x, PAD_Z + t.z - 6, 0.4)).toBe(true);
    const free = SHUNT_BAYS[2];
    expect(yardShuntBlocks(PAD_X + free.x, PAD_Z + free.z - 6, 0.4)).toBe(false);
    expect(yardShuntBlocks(0, 0, 0.4)).toBe(false);
  });

  it('measures to the moving outfit, not to the trailer left standing', () => {
    const p = shuntPose(shuntFirstSecond(), createShuntPose());
    expect(metresToMovingShunt(PAD_X + p.x, PAD_Z + p.z, p)).toBe(0);
    const [on, off] = p.coupled ? [p.trailers[1], p.trailers[0]] : p.trailers;
    expect(metresToMovingShunt(PAD_X + on.x, PAD_Z + on.z - 6, p)).toBe(0);
    expect(metresToMovingShunt(PAD_X + off.x, PAD_Z + off.z - 6, p)).toBeGreaterThan(2);
  });

  it('is drawn wherever it stands, and never from the far end of the hall', () => {
    const p = createShuntPose();
    const bounds = new Sphere();
    const corner = new Vector3();
    for (let second = 0; second < ROUND; second += 1) {
      shuntPose(second, p);
      trailerBounds(p.trailers, bounds);
      for (const { x, z, yaw } of p.trailers)
        for (const side of [-1.45, 1.45])
          for (const along of [-0.05, -11.75])
            for (const y of [0, 4.25]) {
              corner.set(
                x + side * Math.cos(yaw) + along * Math.sin(yaw),
                y,
                z - side * Math.sin(yaw) + along * Math.cos(yaw)
              );
              expect(bounds.containsPoint(corner), `at ${second} s`).toBe(true);
            }
      // Round the whole yard it took in the hall's west end, and all of them were drawn in there.
      expect(PAD_X + bounds.center.x + bounds.radius).toBeLessThan(-34);
    }
  });
});
