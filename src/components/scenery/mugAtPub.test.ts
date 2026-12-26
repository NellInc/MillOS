import { expect, it } from 'vitest';
import { biteAt, bitesIn } from '../../simulation/pubBread';
import { mugPose } from '../workers/sip';
import { mugMoment, sipsIn } from './mugAtPub';

it('lifts the pub mug between two bites, and has it on the table before and after', () => {
  const seconds = 182;
  const sips = sipsIn(seconds);
  expect(sips.length).toBeGreaterThan(2);
  const bites = Array.from({ length: bitesIn(seconds) }, (_, i) => biteAt(i));
  const mug = mugPose();
  let up = 0;
  for (let s = 0; s < seconds + 2; s += 0.1) {
    const { held } = mugMoment(mug, s, seconds - s, sips);
    if (held === 0) expect([mug.x, mug.y, mug.z]).toEqual([0.17, 0.825, 1.03]);
    if (mug.y < 0.9) continue;
    if (s < 5 || s > seconds - 4) continue;
    up++;
    for (const bite of bites) expect(Math.abs(s - bite), `sip at ${s}`).toBeGreaterThan(1.7);
  }
  expect(up).toBeGreaterThan(80);
});
