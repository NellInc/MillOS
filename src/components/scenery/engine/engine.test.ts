import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { RAILWAY, RAILWAY_LENGTH, RAILWAY_TIMETABLE } from '../../../constants/railwayLayout';
import { sampleRailwayTrain } from '../../../constants/railwayLayout';
import { createPuff } from '../../trouble/plume';
import { WIND_UNIFORMS } from '../WindDriver';
import { createStokerPose, sampleStoker, SHOVEL, type CrewBody } from './crewPose';
import { ENGINE, fireBreath, sampleRods, wheelTurn } from './engineLayout';
import { buildDrivingWheelset, buildOpenEngine, buildRods } from './engineShapes';
import { placeRods } from './placeRods';
import { createChimneySource, createEngineSteam, SECONDS_PER_HOUR, stepEngineSteam } from './steam';

const engine = buildOpenEngine();
const rods = buildRods();
const wheels = buildDrivingWheelset();
afterAll(() => [engine.body, engine.fittings, rods.geometry, wheels].forEach((g) => g.dispose()));

const TURNS = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2);
/** The middle of some of a geometry's vertices. */
function middle(g: THREE.BufferGeometry, wanted: (v: THREE.Vector3) => boolean, turn = 0) {
  const p = g.getAttribute('position');
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++)
    if (wanted(v.fromBufferAttribute(p, i))) box.expandByPoint(v.applyAxisAngle(X, turn));
  return box.getCenter(new THREE.Vector3());
}
const X = new THREE.Vector3(1, 0, 0);

describe('the rods of the branch engine', () => {
  it('keeps every crank pin of the wheels in its boss through a whole turn', () => {
    for (const side of [1, -1] as const) {
      const reach = side * (ENGINE.wheelFace + 0.1);
      for (const turn of TURNS) {
        const pin = middle(wheels, (v) => v.x * side > reach * side, turn);
        const { pinY, pinZ } = sampleRods(turn, side);
        expect(pin.y).toBeCloseTo(pinY, 3);
        expect(pin.z).toBeCloseTo(pinZ, 3);
      }
    }
  });

  it('moves the drawn rods with the pins, with neither side stretching', () => {
    const at = new THREE.Vector3();
    const drawn = (i: number) =>
      at.fromBufferAttribute(rods.geometry.getAttribute('position'), i).clone();
    placeRods(rods, 0);
    const rest = rods.ranges.map(({ connecting, crosshead }) =>
      drawn(connecting).distanceTo(drawn(crosshead - 1))
    );
    const heights = rods.ranges.map(() => new Set<number>());
    for (const turn of TURNS) {
      placeRods(rods, turn);
      rods.ranges.forEach(({ side, coupling, connecting, crosshead }, k) => {
        const { pinY, crossheadZ } = sampleRods(turn, side);
        heights[k].add(Math.round(drawn(coupling).y * 100));
        expect(drawn(connecting).distanceTo(drawn(crosshead - 1))).toBeCloseTo(rest[k], 4);
        // The crosshead stays between its guides and the piston in its cylinder.
        expect(crossheadZ).toBeGreaterThan(ENGINE.guide.z0);
        expect(crossheadZ).toBeLessThan(ENGINE.guide.z1);
        expect(Math.abs(pinY)).toBeLessThanOrEqual(ENGINE.crank + 1e-9);
      });
    }
    heights.forEach((seen) => expect(seen.size).toBeGreaterThan(10));
  });

  it('rolls without slipping, forwards whichever way the line runs', () => {
    const around = Math.PI * 2 * ENGINE.wheelRadius;
    expect(wheelTurn(10 + around, 1) - wheelTurn(10, 1)).toBeCloseTo(Math.PI * 2, 9);
    expect(wheelTurn(10 - around, -1) - wheelTurn(10, -1)).toBeCloseTo(Math.PI * 2, 9);
    // The two sides are a quarter of a turn apart: never both on a dead centre.
    for (const turn of TURNS) {
      const [l, r] = [sampleRods(turn, 1), sampleRods(turn, -1)];
      expect(l.pinY * r.pinY + l.pinZ * r.pinZ).toBeCloseTo(0, 9);
    }
  });

  it('keeps clear of the platforms and the rails', () => {
    const v = new THREE.Vector3();
    const bounds = new THREE.Box3();
    for (const turn of TURNS) {
      placeRods(rods, turn);
      const p = rods.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) bounds.expandByPoint(v.fromBufferAttribute(p, i));
    }
    expect(bounds.min.y).toBeGreaterThan(0.05);
    for (const g of [engine.body, engine.fittings]) {
      g.computeBoundingBox();
      bounds.union(g.boundingBox!);
    }
    expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThanOrEqual(1.42);
    expect(bounds.max.y).toBeLessThan(3.95);
    expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThanOrEqual(10.6 / 2 + 0.03);
  });
});

describe('the cab', () => {
  it('has a fire that breathes, and at no pace flashes three times a second', () => {
    for (const pace of [30, 60, 120]) {
      // The firelight over twenty seconds, each turn of a tenth or more: two make a flash.
      const turns: number[] = [];
      let [last, rising] = [0, false];
      for (let t = 0; t < 20; t += 1 / 60) {
        const light = 0.35 + 1.1 * (0.22 + fireBreath((t * pace) / 30, pace, false));
        if (rising ? light > last : light < last) last = light;
        else if (Math.abs(light - last) > 0.1 * Math.max(light, last)) {
          rising = !rising;
          last = light;
          turns.push(t);
        }
      }
      if (pace === 30) expect(turns.length).toBeGreaterThan(10);
      for (const t of turns)
        expect(turns.filter((u) => u >= t && u < t + 1).length, `pace ${pace}`).toBeLessThan(6);
    }
    expect(fireBreath(3, 30, true)).toBe(0);
  });

  it('is open from side to side at the height of a face', () => {
    const paint = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const ray = new THREE.Raycaster(new THREE.Vector3(5, 2.75, -2), new THREE.Vector3(-1, 0, 0));
    for (const g of [engine.body, engine.fittings])
      expect(ray.intersectObject(new THREE.Mesh(g, paint))).toHaveLength(0);
    paint.dispose();
  });

  it('has a stoker who reaches the coal and the firehole, and never jumps', () => {
    const hand = () => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, px: 0, py: -1, pz: 0, curl: 0 });
    const body: CrewBody = {
      left: hand(),
      right: hand(),
      lean: 0,
      twist: 0,
      lookYaw: 0,
      lookPitch: 0,
    };
    const pose = createStokerPose();
    const tip = new THREE.Vector3();
    const last = new THREE.Vector3();
    let [coal, hole, step] = [Infinity, Infinity, 0];
    for (let at = -20; at < 45; at += 1 / 60) {
      const { shovel, heading } = sampleStoker(at, 15, pose, body);
      const along = Math.cos(shovel.pitch) * SHOVEL.length;
      tip
        .set(
          shovel.x + Math.sin(shovel.yaw) * along,
          shovel.y - Math.sin(shovel.pitch) * SHOVEL.length,
          shovel.z + Math.cos(shovel.yaw) * along
        )
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), heading);
      tip.x += ENGINE.stoker.x;
      tip.y += ENGINE.floorY + 0.03;
      tip.z += ENGINE.stoker.z;
      if (at > -20) step = Math.max(step, tip.distanceTo(last));
      last.copy(tip);
      // It keeps inside the cab the whole way round.
      expect(Math.abs(tip.x)).toBeLessThan(ENGINE.cab.half);
      expect(tip.y).toBeGreaterThan(ENGINE.floorY);
      coal = Math.min(coal, tip.distanceTo(new THREE.Vector3(0, ENGINE.floorY + 0.12, -3.5)));
      const { fire } = ENGINE;
      hole = Math.min(hole, tip.distanceTo(new THREE.Vector3(fire.x, fire.y, fire.z)));
    }
    expect(coal).toBeLessThan(0.3);
    expect(hole).toBeLessThan(0.2);
    // No faster than a brisk swing, 5 m/s.
    expect(step * 60).toBeLessThan(5);
  });
});

describe('steam and smoke', () => {
  const { periodHours, standHours } = RAILWAY_TIMETABLE;
  const noon = periodHours * 6;
  const puffs = (hour: number) => {
    const steam = createEngineSteam();
    stepEngineSteam(steam, hour);
    return steam.flatMap((source) =>
      Array.from({ length: source.style.puffs }, (_, i) => source.sample!(source, i, createPuff()))
        .filter((puff) => puff.alive && puff.alpha > 0.002)
        .map((puff) => ({ ...puff }))
    );
  };

  it('hangs where it was, thin enough to see through, and leans with the wind', () => {
    const seen = puffs(noon);
    expect(seen.length).toBeGreaterThan(20);
    expect(puffs(noon)).toEqual(seen);
    seen.forEach((puff) => expect(puff.alpha).toBeLessThan(0.34));
    const { value: wind } = WIND_UNIFORMS.uWindDir;
    const downwind = (p: { x: number; z: number }) => p.x * wind.x + p.z * wind.y;
    const young = seen.filter((p) => p.age < 0.2);
    const old = seen.filter((p) => p.age > 0.7);
    const mean = (list: typeof seen) => list.reduce((s, p) => s + downwind(p), 0) / list.length;
    expect(mean(old) - mean(young)).toBeGreaterThan(1.5);
  });

  it('leaves none in a tunnel, and none when the train is long gone', () => {
    const pose = { ...sampleRailwayTrain(noon) };
    expect(pose.visible).toBe(true);
    expect(puffs(noon + periodHours / 2)).toHaveLength(0);
    // Every puff of a departure was born outside the bores.
    const ends = [RAILWAY.boreDepth, RAILWAY_LENGTH - RAILWAY.boreDepth];
    expect(ends[0]).toBeLessThan(ends[1]);
    const late = noon + standHours / 2 + 29 / SECONDS_PER_HOUR;
    const fresh = puffs(late).filter((p) => p.age < 0.15);
    const head = sampleRailwayTrain(late).headS;
    if (head < ends[0] || head > ends[1]) expect(fresh).toHaveLength(0);
  });

  it('draws a chimney’s smoke well over its roof and downwind', () => {
    const source = createChimneySource('home', 0.61);
    Object.assign(source, { strength: 1, time: 17 * SECONDS_PER_HOUR });
    const all = Array.from({ length: source.style.puffs }, (_, i) => ({
      ...source.sample!(source, i, createPuff()),
    }));
    const top = Math.max(...all.filter((p) => p.alpha > 0.02).map((p) => p.y));
    expect(top).toBeGreaterThan(2.5);
    // In the low tier's half set each puff keeps its place: none is swapped for its neighbour.
    const before = all.filter((_, i) => i % 2 === 0).map((p) => p.turn);
    source.time += 0.02;
    const after = Array.from({ length: source.style.puffs }, (_, i) => ({
      ...source.sample!(source, i, createPuff()),
    })).filter((_, i) => i % 2 === 0);
    const kept = after.filter((p, i) => Math.abs(p.turn - before[i]) < 0.05).length;
    expect(kept).toBeGreaterThanOrEqual(before.length - 1);
  });
});
