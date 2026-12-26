import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { setVisualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { WORK_POSTS } from '../../constants/workPosts';
import { addSifterDuct, deckAt } from '../infrastructure/roofDustPlant';
import { createPuff, plumeAlive, type PlumeSource } from './plume';
import {
  createFireRun,
  createFireSources,
  createScorch,
  feedFire,
  fireShows,
  fireStage,
  ROOF_HAZE,
  SEAT,
  SLEEVE,
  settleFire,
  stepFire,
  type FireStage,
} from './smoulder';

const quiet = { active: false, type: null } as const;
const stop = { active: true, type: 'fire' } as const;
const lit = { active: true, suppressing: false };

/** The duct as the gallery draws it: every corner with its colour. */
let duct: { x: number; y: number; z: number; r: number; g: number; b: number }[] = [];
beforeAll(() => {
  const g = new PlotGeometry();
  addSifterDuct(
    g,
    SITE_LAYOUT.machines.sifters.map((s) => s.position[0])
  );
  const { position: p, color: c } = g.finish().attributes;
  duct = Array.from({ length: p.count }, (_, i) => ({
    x: p.getX(i),
    y: p.getY(i),
    z: p.getZ(i),
    r: c.getX(i),
    g: c.getY(i),
    b: c.getZ(i),
  }));
});
afterEach(() => setVisualTerm('artB7', 0));

const away = (v: { y: number; z: number }) => Math.hypot(v.y - SEAT.y, v.z - SEAT.z);
const sampleAll = (visit: (source: PlumeSource, puff: ReturnType<typeof createPuff>) => void) => {
  const run = createFireRun('burning');
  const sources = createFireSources();
  const puff = createPuff();
  for (let step = 0; step < 90; step++) {
    stepFire(run, step > 60 ? 'answered' : 'burning', 0.25);
    run.time += 1.3;
    feedFire(sources, run);
    for (const source of [sources.seat, sources.damp, sources.haze])
      for (let i = 0; i < source.style.puffs; i++) {
        source.sample!(source, i, puff);
        if (puff.alive && puff.alpha > 0.01) visit(source, puff);
      }
  }
};

describe('the place of the duct fire', () => {
  it('is a bolted joint of the duct that is there, and the burnt skin lies on it', () => {
    const joint = duct.filter(
      (v) => Math.abs(v.x - SEAT.x) < 0.05 && away(v) > SLEEVE.radius + 0.05
    );
    expect(joint.length).toBeGreaterThan(20);
    expect(Math.max(...joint.map(away))).toBeCloseTo(SLEEVE.flange, 2);
    // Along the whole burnt length the duct has one width, and its paint is what the skin ends in.
    const { geometry } = createScorch();
    const [p, c] = [geometry.attributes.position, geometry.attributes.color];
    const long = duct.filter(
      (v) => Math.abs(away(v) - SLEEVE.radius) < 0.005 && v.x < 1 && v.x > -12.5
    );
    expect(Math.min(...long.map((v) => v.x))).toBeLessThan(SEAT.x - SLEEVE.west);
    expect(Math.max(...long.map((v) => v.x))).toBeGreaterThan(SEAT.x + SLEEVE.east);
    expect([c.getX(0), c.getY(0), c.getZ(0)]).toEqual([long[0].r, long[0].g, long[0].b]);
    // The ends go down into the duct, so no rim stands up on it.
    expect(away({ y: p.getY(0), z: p.getZ(0) })).toBeLessThan(SLEEVE.radius);
  });

  it('is over no post where anybody has to stand', () => {
    for (const { stand } of Object.values(WORK_POSTS))
      expect(Math.hypot(stand[0] - SEAT.x, stand[2] - SEAT.z)).toBeGreaterThan(5);
  });
});

describe('what the story says of it', () => {
  const stage = (suppressing: boolean): FireStage => fireStage({ active: true, suppressing }, stop);

  it('burns only while the story and the plant agree', () => {
    expect(fireStage(lit, stop)).toBe('burning');
    expect(stage(true)).toBe('answered');
    // Another stop held the interlock, a reload dropped it, or it is a different crisis.
    expect(fireStage(lit, quiet)).toBe('none');
    expect(fireStage(lit, { active: true, type: 'power_outage' })).toBe('none');
    expect(fireStage({ active: false, suppressing: false }, stop)).toBe('none');
  });

  it('grows, clears when it is answered, and keeps its scorch until the duct is clean', () => {
    const run = createFireRun('none');
    expect(fireShows(run)).toBe(false);
    stepFire(run, 'burning', 0.1);
    expect(run.scorch).toBeLessThan(0.05);
    for (let i = 0; i < 300; i++) stepFire(run, 'burning', 0.2);
    expect([run.scorch, run.smoke, run.haze]).toEqual([1, 1, 1]);
    const sources = createFireSources();
    for (let i = 0; i < 200; i++) stepFire(run, 'answered', 0.2);
    feedFire(sources, run);
    expect(plumeAlive(sources.seat)).toBe(false);
    expect(plumeAlive(sources.damp)).toBe(true);
    expect(run.haze).toBeLessThan(0.4);
    expect(run.scorch).toBe(1);
    for (let i = 0; i < 300; i++) stepFire(run, 'none', 0.2);
    expect(run.scorch).toBe(0);
    expect(fireShows(run)).toBe(false);
  });

  it('is found whole, and a held plant holds every puff', () => {
    const run = createFireRun('none');
    settleFire(run, 'burning');
    const sources = createFireSources();
    feedFire(sources, run);
    const [a, b] = [createPuff(), createPuff()];
    let thick = 0;
    for (let i = 0; i < sources.seat.style.puffs; i++) {
      sources.seat.sample!(sources.seat, i, a);
      stepFire(run, 'burning', 0);
      feedFire(sources, run);
      sources.seat.sample!(sources.seat, i, b);
      expect(b).toEqual(a);
      if (a.alive && a.alpha > 0.05) thick++;
    }
    expect(thick).toBeGreaterThan(50);
  });
});

it('keeps every puff under the roof, and near the duct', () => {
  sampleAll((source, puff) => {
    const top = puff.y + puff.size * source.style.stretch;
    expect(top).toBeLessThan(deckAt(-Math.abs(puff.x)) - 0.5);
    // None hangs below the duct: smoke comes out over the top of the joint.
    const low = source.style === ROOF_HAZE ? puff.y : puff.y - 0.5 * puff.size;
    expect(low).toBeGreaterThan(SEAT.y - SLEEVE.radius);
    expect(Math.hypot(puff.x - SEAT.x, puff.z - SEAT.z)).toBeLessThan(18);
  });
});
