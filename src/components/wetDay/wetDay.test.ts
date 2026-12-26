import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MARKET_STALLS, VILLAGE_X } from '../../constants/marketLayout';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
} from '../../simulation/communityLife';
import { MARKET_PEOPLE } from '../../simulation/marketDay';
import { sampleFarmHarvest } from '../../simulation/farmHarvest';
import { KEEPERS } from '../market/keepers';
import { drape } from './drapedCloth';
import { MarketTarps, TARPS } from './marketTarps';
import { HarvestInRain } from './harvestInRain';
import { clearOfAwnings, WET_ANSWERS, wetAnswer } from './wetDayPlan';
import { WetShelter } from './wetShelter';

const everybody = [
  ...new Map([...COMMUNITY_ROSTER, ...MARKET_PEOPLE].map((p) => [p.id, p])).values(),
];
const person = (id: string) => everybody.find((one) => one.id === id)!;

describe('what everybody does about the rain (C11)', () => {
  it('has an answer for everybody who is out of doors in the village', () => {
    const indoors = new Set(['village-baker']);
    const out = everybody.filter(
      ({ id, district }) =>
        /^(village|market|meadow)-/.test(id) && district !== 'bus' && !indoors.has(id)
    );
    expect(out.length).toBeGreaterThan(12);
    for (const { id } of out) {
      const answer = wetAnswer(id);
      expect(answer?.mac || answer?.umbrella || answer?.shelters, id).toBeTruthy();
    }
  });

  it('lends no umbrella to a hand that a chair, a cane or a load has (D-058)', () => {
    for (const [id, { umbrella, mac }] of Object.entries(WET_ANSWERS)) {
      if (!umbrella) continue;
      expect(person(id)?.mobility, id).toBeUndefined();
      expect(id).toMatch(/shopper/);
      expect(mac, id).toBeTruthy();
    }
    expect(clearOfAwnings(VILLAGE_X - 8 + 0.84, 10.5, MARKET_STALLS, VILLAGE_X)).toBe(0);
    expect(clearOfAwnings(VILLAGE_X, 1, MARKET_STALLS, VILLAGE_X)).toBe(1);
  });

  it.each(['village-neighbour', 'village-gardener'])('walks %s out of the rain and back', (id) => {
    const who = person(id);
    const shelter = new WetShelter(who);
    const pose = createCommunityPose();
    const start = who.day!.open + 0.5;
    const frame = 1 / 30;
    let fastest = 0;
    let last: number[] | null = null;
    const phases = new Set<string>();
    for (let s = 0; s < 480; s += frame) {
      const hour = start + s * STANDARD_HOURS_PER_REAL_SECOND;
      sampleCommunityPerson(who, hour, pose);
      const wet = s > 20 && s < 90;
      const held = shelter.apply(pose, {
        wet,
        hour,
        elapsed: s ? frame : 0,
        cut: false,
        held: false,
      });
      phases.add(shelter.phase);
      if (last)
        fastest = Math.max(
          fastest,
          Math.hypot(pose.position[0] - last[0], pose.position[2] - last[2]) / frame
        );
      last = [...pose.position];
      if (s > 60 && s < 90) {
        expect(held).toBe(true);
        expect(pose.activity).toBe('idle');
      }
    }
    expect([...phases]).toEqual(expect.arrayContaining(['going', 'there', 'back', 'home']));
    expect(shelter.phase).toBe('home');
    // Nobody is moved faster than a walk: a jump would be tens of metres a second.
    expect(fastest).toBeLessThan(2.4);
  });

  it('finds them sheltered already when the sky is changed over a held clock', () => {
    const who = person('village-neighbour');
    const shelter = new WetShelter(who);
    const pose = createCommunityPose();
    const hour = who.day!.open + 0.5;
    const now = { hour, elapsed: 0, cut: false, held: true };
    sampleCommunityPerson(who, hour, pose);
    expect(shelter.apply(pose, { ...now, wet: false })).toBe(false);
    expect(shelter.apply(pose, { ...now, wet: true })).toBe(true);
    expect(pose.position[0]).toBeCloseTo(-211.42, 1);
    sampleCommunityPerson(who, hour, pose);
    expect(shelter.apply(pose, { ...now, wet: false })).toBe(false);
  });

  it('stands the combine in the rain and gives the hours back in whole rounds', () => {
    const stood = new HarvestInRain();
    const seconds = 1 / 30;
    const hours = seconds * STANDARD_HOURS_PER_REAL_SECOND;
    let hour = 100;
    let shown = stood.step(hour, false, 0);
    const run = (wet: boolean, long: number) => {
      let farthest = 0;
      for (let s = 0; s < long; s += seconds) {
        const before = sampleFarmHarvest(shown);
        shown = stood.step((hour += hours), wet, seconds);
        const after = sampleFarmHarvest(shown);
        farthest = Math.max(farthest, Math.hypot(after.x - before.x, after.z - before.z));
      }
      return farthest;
    };
    run(false, 5);
    run(true, 3);
    const at = shown;
    run(true, 300);
    expect(sampleFarmHarvest(shown).x).toBeCloseTo(sampleFarmHarvest(at).x, 6);
    expect(sampleFarmHarvest(shown).z).toBeCloseTo(sampleFarmHarvest(at).z, 6);
    expect(run(false, 10)).toBeLessThan(0.35);
    expect(hour - shown).toBeLessThan(2);
  });

  it('cuts whoever is in a wheelchair a jacket, and nobody else (D-058)', () => {
    for (const [id, { chair, lap, mac }] of Object.entries(WET_ANSWERS)) {
      if (mac) expect(!!chair, id).toBe(person(id)?.mobility === 'wheelchair');
      if (lap) expect(chair, id).toBe(true);
    }
  });

  it('has a waterproof for everybody in the castle’s court', () => {
    const court = KEEPERS.filter(({ id }) => id.startsWith('castle-'));
    expect(court.length).toBeGreaterThan(0);
    for (const { id } of court) expect(wetAnswer(id)?.mac, id).toBeTruthy();
  });

  it('draws the sheets only while it rains, and leaves the counters open', () => {
    const tarps = new MarketTarps();
    tarps.draw(false, 0, true);
    expect(tarps.mesh.visible).toBe(false);
    tarps.draw(true, 0, true);
    expect(tarps.mesh.visible).toBe(true);
    const at = tarps.mesh.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    let low = Infinity;
    for (let i = 0; i < at.count; i++) {
      point.fromBufferAttribute(at, i);
      low = Math.min(low, point.y);
      expect(point.y).toBeLessThan(2.4);
      // Nothing hangs over a counter, nor where a customer or a seller stands.
      for (const { x, z } of MARKET_STALLS)
        if (Math.abs(point.x - VILLAGE_X - x) < 1.1 && Math.abs(point.z - z) < 1.05)
          expect(point.y).toBeLessThan(0.85);
    }
    expect(low).toBeGreaterThan(0);
    // Part way it is still one sheet: no corner is thrown anywhere.
    tarps.draw(false, 0.5, false);
    for (let i = 0; i < at.count; i++) {
      point.fromBufferAttribute(at, i);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(2.4);
    }
    tarps.dispose();
  });

  it('lets each sheet come to rest on its goods, and down near the ground', () => {
    for (const tarp of TARPS) {
      const cutting = drape(tarp);
      let work = cutting.next();
      while (!work.done) work = cutting.next();
      const p = work.value;
      const highest = Math.max(...tarp.over.map(({ top }) => top));
      let [low, high] = [Infinity, 0];
      for (let i = 0; i < p.length; i += 3) {
        low = Math.min(low, p[i + 1]);
        high = Math.max(high, p[i + 1]);
        expect(Math.hypot(p[i] - tarp.at[0], p[i + 2] - tarp.at[1])).toBeLessThan(1.35);
      }
      expect(high).toBeGreaterThan(highest - 0.03);
      expect(high).toBeLessThan(highest + 0.08);
      expect(low).toBeLessThan(highest * 0.6);
    }
  });
});
