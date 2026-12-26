import { describe, expect, it } from 'vitest';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';
import {
  createCompany,
  createVisitor,
  NEAR,
  raiseHand,
  stepCompany,
  stepVisitor,
  type Company,
} from './company';

const DT = 1 / 30;
const BOTH = { manners: true, stops: true };
const IDS = COMMUNITY_ROSTER.map(({ id }) => id);

/** Somebody at their work at the origin, facing +z. */
function at(id: string, now: Partial<Company['now']> = {}) {
  const company = createCompany(id, 1, 1);
  Object.assign(company.now, { dt: DT, shown: true, planted: true, work: 1, workLean: 0.2 }, now);
  company.now.cut = true;
  stepCompany(company, createVisitor(), BOTH);
  company.now.cut = false;
  return company;
}
/** Where head and back together look, from straight ahead. */
const facing = ({ bearing: b }: Company) => (b.yaw * b.look || 0) + b.twist;

describe('you walk up', () => {
  /** From five metres off to two, along x, in two seconds; then you stand. */
  const walk = (t: number) => ({ x: Math.max(2, 5 - 1.5 * t), y: 1.65, z: 0.2 });

  it('turns every head to you inside two seconds, nods, and gives it back to the job', () => {
    for (const id of IDS) {
      const company = at(id);
      const visitor = createVisitor();
      let near = -1;
      let turned = -1;
      let nod = 0;
      let back = -1;
      for (let t = 0; t < 8; t += DT) {
        const eye = walk(t);
        stepVisitor(visitor, eye, DT);
        stepCompany(company, visitor, BOTH);
        if (near < 0 && eye.x < NEAR) near = t;
        if (turned < 0 && facing(company) > 1.15) turned = t;
        nod = Math.max(nod, company.bearing.nod);
        if (turned > 0 && back < 0 && company.bearing.look === 0) back = t;
      }
      expect(turned, id).toBeGreaterThan(0);
      expect(turned - near, id).toBeLessThan(1.4);
      expect(nod).toBeGreaterThan(0.15);
      expect(back - turned).toBeGreaterThan(1);
      expect(back - near).toBeLessThan(4.5);
    }
  });

  it('greets somebody who set out from four metres off, before anyone was drawn', () => {
    const company = createCompany('mill-engineer', 1, 1);
    const visitor = createVisitor();
    Object.assign(company.now, { dt: DT, planted: true, cut: false });
    let look = 0;
    for (let t = 0; t < 4; t += DT) {
      stepVisitor(visitor, { x: Math.max(2, 4 - t), y: 1.65, z: 0.2 }, DT);
      company.now.shown = t > 0.1;
      stepCompany(company, visitor, BOTH);
      look = Math.max(look, company.bearing.look);
    }
    expect(look).toBeGreaterThan(0.9);
  });

  it('does not answer a camera that is cut in beside them, only one that comes', () => {
    const company = at('mill-engineer');
    const visitor = createVisitor();
    stepVisitor(visitor, { x: 40, y: 1.65, z: 0 }, DT);
    let look = 0;
    const stand = (x: number, y: number, seconds: number) => {
      for (let t = 0; t < seconds; t += DT) {
        stepVisitor(visitor, { x, y, z: 0.2 }, DT);
        stepCompany(company, visitor, BOTH);
        look = Math.max(look, company.bearing.look);
      }
    };
    stand(2, 1.65, 7);
    expect(look).toBe(0);
    // Nor one that flies over.
    stand(20, 1.65, 1);
    for (let x = 6; x > 1; x -= 0.05) stand(x, 6, DT);
    expect(look).toBe(0);
    for (let x = 6; x > 2; x -= 0.05) stand(x, 1.65, DT);
    stand(2, 1.65, 1.5);
    expect(look).toBeGreaterThan(0.95);
  });

  it('never turns more than two heads at a time, nor two on one beat', () => {
    const bench = IDS.slice(0, 8).map((id, i) =>
      at(id, { x: 0.45 * (i - 3.5), work: 0, waiting: true, stance: 'sitting', planted: false })
    );
    const visitor = createVisitor();
    const began: number[] = [];
    for (let t = 0; t < 40; t += DT) {
      stepVisitor(visitor, { x: 0.3, y: 1.5, z: Math.max(1.6, 5 - t * 1.4) }, DT);
      for (const company of bench) {
        const before = company.met;
        stepCompany(company, visitor, BOTH);
        if (company.met >= 0 && before < 0) began.push(t);
      }
      expect(bench.filter(({ met }) => met >= 0).length).toBeLessThanOrEqual(2);
    }
    expect(began.length).toBeGreaterThan(5);
    began.forEach((t, i) => i && expect(t - began[i - 1]).toBeGreaterThan(0.5));
  });
});

describe('a safety stop', () => {
  const stopped = (id: string, more: Partial<Company['now']> = {}) =>
    at(id, {
      stopped: true,
      work: 0,
      waiting: true,
      stoppedAt: { x: -9, y: 1.9, z: 14 },
      colleague: { x: 3, y: 1.6, z: -4 },
      ...more,
    });

  it('moves the head in any five seconds of it, whoever and wherever they are', () => {
    for (const id of IDS)
      for (const more of [
        {},
        { stoppedAt: null },
        { colleague: null },
        { stance: 'wheels' },
      ] as const) {
        const company = stopped(id, more as Partial<Company['now']>);
        const seen: number[] = [];
        for (let t = 0; t < 60; t += DT) {
          stepCompany(company, createVisitor(), { manners: false, stops: true });
          seen.push(facing(company));
        }
        for (let k = 0; k + 150 <= seen.length; k += 15) {
          const window = seen.slice(k, k + 150);
          expect(Math.max(...window) - Math.min(...window), `${id} at ${k / 30}`).toBeGreaterThan(
            0.2
          );
        }
        // No head goes round faster than a head does.
        seen.forEach((yaw, i) => i && expect(Math.abs(yaw - seen[i - 1]) / DT).toBeLessThan(6.5));
      }
  });

  it('looks at what stopped first, breathes to be seen, and folds no arms at once', () => {
    // At their machine when it stops.
    const company = stopped('mill-packer', { stopped: false, waiting: false, work: 1 });
    Object.assign(company.now, { stopped: true, waiting: true, work: 0 });
    let breath = 0;
    let first = 0;
    for (let t = 0; t < 4; t += DT) {
      stepCompany(company, createVisitor(), BOTH);
      breath = Math.max(breath, company.bearing.breath);
      if (t > 1.9 && !first) first = facing(company);
      expect(company.hands.left).toBe(0);
      expect(company.hands.right).toBe(0);
    }
    expect(first).toBeCloseTo(Math.atan2(-9, 14), 1);
    expect(breath).toBeGreaterThan(0.6);
    // And it lets go of them when the line runs again.
    company.now.stopped = false;
    for (let t = 0; t < 1.5; t += DT)
      stepCompany(company, createVisitor(), { manners: false, stops: true });
    expect(facing(company)).toBe(0);
    expect(company.bearing.breath).toBe(0);
  });
});

describe('a hand between two', () => {
  it('goes up and comes down again, and not twice for one crossing', () => {
    const company = at('mill-operator-east', { work: 0, walking: true });
    expect(raiseHand(company, { x: 3, y: 1.7, z: 3 }, 0.5)).toBe(true);
    let up = 0;
    let when = 0;
    for (let t = 0; t < 4; t += DT) {
      stepCompany(company, createVisitor(), { manners: true, stops: false });
      if ((company.hands.right ?? 0) > up) {
        up = company.hands.right ?? 0;
        when = t;
      }
    }
    expect(up).toBeGreaterThan(0.95);
    expect(when).toBeGreaterThan(0.8);
    expect(company.hands.right).toBe(0);
    expect(raiseHand(company, { x: 3, y: 1.7, z: 3 })).toBe(false);
  });

  it('leaves a cane and a pushing wheelchair user their hands, and gives a nod', () => {
    for (const [stance, walking] of [
      ['cane', true],
      ['wheels', true],
    ] as const) {
      const company = at('mill-east-relief', { work: 0, stance, walking, planted: false });
      raiseHand(company, { x: 3, y: 1.7, z: 3 });
      let nod = 0;
      for (let t = 0; t < 3; t += DT) {
        stepCompany(company, createVisitor(), BOTH);
        nod = Math.max(nod, company.bearing.nod);
        expect(company.hands.right).toBe(0);
      }
      expect(nod).toBeGreaterThan(0.1);
    }
  });
});
