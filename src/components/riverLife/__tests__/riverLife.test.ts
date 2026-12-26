import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { pondLilyPads } from '../../FactoryExterior';
import { sampleTerrainGroundHeight } from '../../terrain/splatMapGenerator';
import { createHeron, heronBill, poseHeron } from '../heronBody';
import { heronAt, heronDay, heronNow, STRIKE_AT } from '../heronDay';
import { kingfisherAt, kingfisherDay, kingfisherNow } from '../kingfisherDay';
import { otterAt, otterNow } from '../otterDay';
import { OTTER_STAND } from '../otterBody';
import { frogOn, frogSeats, stepFrog, type Visitor } from '../pondFrogs';
import { RISE_PLACES, rise, riseAt } from '../fishRises';
import {
  BENCH_EYE,
  BENCH_SHALLOWS,
  DAY_SECONDS,
  FROG_PONDS,
  KINGFISHER_POST,
  KINGFISHER_RAIL,
  OTTER_STONE,
  POND_LEAVES,
  SECONDS_AN_HOUR,
  layShallows,
} from '../riverPlaces';
import { beginStir, endStir, RING_LASTS, stir, WATER_STIR } from '../waterStir';
import { createFlagFlower, createLilyFlower } from '../waterFlowers';

const fromBench = (x: number, z: number) => Math.hypot(x - BENCH_EYE[0], z - BENCH_EYE[2]);

describe('the animals on the river sign', () => {
  it('shows all three from the bench in the three hours before eight', () => {
    const heron = heronNow(),
      king = kingfisherNow(),
      otter = otterNow();
    let h = 0,
      k = 0,
      o = 0;
    for (let s = 17 * SECONDS_AN_HOUR; s < 20 * SECONDS_AN_HOUR; s += 0.5) {
      heronAt(s, heron);
      if (fromBench(heron.x, heron.z) < 24) h += 0.5;
      kingfisherAt(s, king);
      if (!king.away && fromBench(king.x, king.z) < 15) k += 0.5;
      otterAt(s, otter);
      if (!otter.away && fromBench(otter.x, otter.z) < 24) o += 0.5;
    }
    expect(h).toBeGreaterThan(300);
    expect(k).toBeGreaterThan(200);
    expect(o).toBeGreaterThan(90);
  });

  it('moves the heron without a jump, all day and over midnight', () => {
    const now = heronNow();
    heronAt(DAY_SECONDS - 1 / 30, now);
    let [x, y, z] = [now.x, now.y, now.z];
    let neck = [...now.pose.neck];
    for (let s = 0; s < DAY_SECONDS; s += 1 / 30) {
      heronAt(s, now);
      expect(Math.hypot(now.x - x, now.y - y, now.z - z), `place at ${s}`).toBeLessThan(0.45);
      const most = Math.max(...now.pose.neck.map((lean, i) => Math.abs(lean - neck[i])));
      expect(most, `neck at ${s}, ${now.act}`).toBeLessThan(0.75);
      [x, y, z] = [now.x, now.y, now.z];
      neck = [...now.pose.neck];
    }
  });

  it('keeps the standing foot of a wading heron where it stands', () => {
    const wade = heronDay().find(({ act, s0, s1 }) => act === 'wade' && s1 - s0 > 0.6)!;
    const heron = createHeron(),
      now = heronNow(),
      foot = new THREE.Vector3();
    let low = 0,
      slid = 0;
    const last = [new THREE.Vector3(), new THREE.Vector3()];
    for (let s = wade.from + 1.7; s < wade.to - 0.6; s += 1 / 30) {
      heronAt(s, now);
      heron.bones[0].position.set(now.x, now.y, now.z);
      heron.bones[0].rotation.set(0, now.heading, 0);
      poseHeron(heron, now.pose);
      heron.mesh.updateMatrixWorld(true);
      for (const side of [0, 1]) {
        heron.bones[21 + side].getWorldPosition(foot);
        low = Math.min(low, foot.y - now.y);
        const down = (side ? now.pose.liftR : now.pose.liftL) < 0.001;
        if (down && last[side].y) slid = Math.max(slid, foot.distanceTo(last[side]));
        last[side].copy(foot);
        if (!down) last[side].y = 0;
      }
    }
    heron.dispose();
    expect(low).toBeGreaterThan(-0.02);
    expect(slid).toBeLessThan(0.012);
  });

  it('stands on the river bed that is drawn, at every tier', () => {
    for (const segments of [64, 128]) {
      layShallows(segments);
      const { x, z, dx, dz, long, sole } = BENCH_SHALLOWS;
      for (let s = 0; s <= long; s += 0.5) {
        const bed =
          SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x + dx * s, z + dz * s, segments);
        expect(Math.abs(bed - sole), `${segments} at ${s}`).toBeLessThan(0.025);
      }
    }
    layShallows(64);
  });

  it('lets the otter pass wide of the heron and of its fishing', () => {
    const heron = heronNow(),
      otter = otterNow();
    let least = Infinity;
    for (let s = 4 * SECONDS_AN_HOUR; s < 21.2 * SECONDS_AN_HOUR; s += 0.25) {
      heronAt(s, heron);
      otterAt(s, otter);
      if (!otter.away && heron.act !== 'fly')
        least = Math.min(least, Math.hypot(otter.x - heron.x, otter.z - heron.z));
    }
    expect(least).toBeGreaterThan(1.6);
  });

  it('strikes into the water and not into the stone under it', () => {
    const now = heronNow();
    for (const strike of heronDay().filter(({ act }) => act === 'strike')) {
      heronAt(strike.from + STRIKE_AT + 0.1, now);
      const bill = now.y + heronBill(now.pose).up;
      expect(bill).toBeLessThan(now.water);
      expect(bill).toBeGreaterThan(now.y);
      expect(now.struckAge).toBeCloseTo(0.1);
    }
  });

  it('sends the kingfisher into the water and back to its stake', () => {
    const dives = kingfisherDay().filter(({ act }) => act === 'dive');
    expect(dives.length).toBeGreaterThan(40);
    const now = kingfisherNow();
    let last: [number, number, number] | undefined;
    for (let s = 5.6 * SECONDS_AN_HOUR; s < 19.5 * SECONDS_AN_HOUR; s += 1 / 30) {
      kingfisherAt(s, now);
      if (last && !now.away)
        expect(
          Math.hypot(now.x - last[0], now.y - last[1], now.z - last[2]),
          `${now.act} ${s}`
        ).toBeLessThan(0.75);
      last = now.away ? undefined : [now.x, now.y, now.z];
    }
    kingfisherAt(dives[3].to + 0.01, now);
    expect(now.x).toBeCloseTo(KINGFISHER_POST.x, 1);
  });

  it('puts the kingfisher up from the rail when somebody stands beside it', () => {
    const rail = kingfisherDay().find(({ act }) => act === 'rail')!;
    const now = kingfisherNow();
    kingfisherAt(rail.from + 6, now);
    expect(now.z).toBeCloseTo(KINGFISHER_RAIL.z);
    kingfisherAt(rail.from + 6, now, rail.from + 3);
    expect(now.z).toBeCloseTo(KINGFISHER_POST.z);
  });

  it('brings the otter out on its stone, feet on it, and never tears its back', () => {
    const now = otterNow();
    let ashore = 0,
      before: number[] | undefined;
    for (let s = 17 * SECONDS_AN_HOUR; s < 18.7 * SECONDS_AN_HOUR; s += 1 / 30) {
      otterAt(s, now);
      if (now.away) {
        before = undefined;
        continue;
      }
      const { spine } = now.pose;
      for (let i = 3; i < spine.length; i += 3) {
        const long = Math.hypot(
          spine[i] - spine[i - 3],
          spine[i + 1] - spine[i - 2],
          spine[i + 2] - spine[i - 1]
        );
        expect(long, `joint ${i / 3} at ${s}`).toBeGreaterThan(0.09);
        expect(long, `joint ${i / 3} at ${s}`).toBeLessThan(0.24);
      }
      if (before)
        expect(
          Math.hypot(spine[0] - before[0], spine[1] - before[1], spine[2] - before[2])
        ).toBeLessThan(0.09);
      before = [...spine.slice(0, 3)];
      if (now.ashore > 3 && now.ashore < 20) {
        ashore++;
        // The hips stand a leg's length over the stone.
        expect(spine[13] - OTTER_STONE.top - OTTER_STAND).toBeLessThan(0.06);
        expect(Math.abs(spine[12] - OTTER_STONE.x)).toBeLessThan(OTTER_STONE.long);
      }
    }
    expect(ashore).toBeGreaterThan(400);
  });
});

describe('the frogs', () => {
  const pond = FROG_PONDS[0];
  it('sit where the pond lays its leaves', () => {
    pondLilyPads(pond.radius).forEach(({ x, z }, i) => {
      expect(POND_LEAVES[i].x * pond.radius).toBeCloseTo(x);
      expect(POND_LEAVES[i].z * pond.radius).toBeCloseTo(z);
    });
  });

  it('go in for somebody who walks up, not for one who stands there, and come home', () => {
    for (const each of FROG_PONDS) {
      const frogs = frogSeats(each).map(frogOn);
      const who: Visitor = { x: each.x + each.radius + 0.6, z: each.z + 1.5, walks: false };
      const step = (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 30)
          frogs.forEach((frog, i) => stepFrog(frog, each, 1 / 30, who, 0, i / 9));
      };
      step(3);
      expect(frogs.every(({ state }) => state === 'sit')).toBe(true);
      who.walks = true;
      step(1.5);
      const gone = frogs.filter(({ state }) => state === 'under');
      expect(gone.length).toBeGreaterThan(0);
      expect(gone.length).toBeLessThan(frogs.length);
      for (const { inX, inZ } of gone)
        expect(Math.hypot(inX - each.x, inZ - each.z)).toBeLessThan(each.radius - 0.7);
      who.walks = false;
      step(55);
      expect(frogs.every(({ state, x, seat }) => state === 'sit' && x === seat.x)).toBe(true);
    }
  });
});

describe('the water', () => {
  it('spreads a ring where a fish rises, for the nearest eight', () => {
    const one = rise();
    const { x, z } = RISE_PLACES[0];
    let ringed = 0;
    for (let s = 12 * SECONDS_AN_HOUR; s < 12.5 * SECONDS_AN_HOUR; s += 0.1) {
      riseAt(0, s, one);
      beginStir(x, z);
      stir(one.x, one.z, one.age, 1);
      endStir();
      const [ring] = WATER_STIR.uStir.value;
      if (one.age < 0 || one.age >= RING_LASTS) expect(ring.w).toBe(0);
      else {
        ringed++;
        expect(ring.z).toBeCloseTo(one.age);
      }
    }
    expect(ringed).toBeGreaterThan(200);
    beginStir(0, 0);
    for (let i = 20; i > 0; i--) stir(i, 0, 1, 1);
    endStir();
    expect(WATER_STIR.uStir.value.map((ring) => ring.x)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('has flowers that go where the balls went', () => {
    const ball = new THREE.DodecahedronGeometry(0.07, 0);
    for (const flower of [createFlagFlower(0.07), createLilyFlower(0.07)]) {
      expect(flower.index).toBeNull();
      expect(Object.keys(flower.attributes).sort()).toEqual(Object.keys(ball.attributes).sort());
      for (const name of ['position', 'normal', 'uv'] as const)
        expect(flower.getAttribute(name).array.every(Number.isFinite)).toBe(true);
      expect(flower.getAttribute('position').count / 3).toBeLessThan(180);
    }
  });
});
