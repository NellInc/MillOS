import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { COMMUNITY_ROSTER, sampleCommunityPerson } from '../simulation/communityLife';
import {
  CRACK_COUNT,
  LEAST_STEP,
  SLABS,
  SLAB_TEXELS,
  WORKED_FLOOR_SIZE,
  crackLine,
  paintWorkedFloor,
  slabShades,
} from './workedFloorMap';

const { width, depth } = SITE_LAYOUT.factory.floor;
const sheet = paintWorkedFloor();
const [across, deep] = WORKED_FLOOR_SIZE;
const texel = (x: number, z: number) => {
  const column = Math.min(across - 1, Math.floor(((x + width / 2) / width) * across));
  const row = Math.min(deep - 1, Math.floor(((depth / 2 - z) / depth) * deep));
  return (row * across + column) * 4;
};

describe('the worked floor', () => {
  it('gives no slab the shade of the one beside it', () => {
    const shades = slabShades();
    const [columns, rows] = SLABS;
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        const at = row * columns + column;
        if (column)
          expect(Math.abs(shades[at] - shades[at - 1])).toBeGreaterThan(LEAST_STEP - 0.001);
        if (row)
          expect(Math.abs(shades[at] - shades[at - columns])).toBeGreaterThan(LEAST_STEP - 0.001);
        // The sheet holds it where the shader reads it: in the slab's middle.
        const middle = ((row + 0.5) * SLAB_TEXELS * across + (column + 0.5) * SLAB_TEXELS) * 4;
        expect(sheet[middle + 3]).toBe(Math.round(shades[at] * 255));
      }
  });

  it('is worn where the crew walks', () => {
    let steps = 0;
    let worn = 0;
    for (const person of COMMUNITY_ROSTER)
      for (let hour = 0; hour < 24; hour += 1 / 1200) {
        const pose = sampleCommunityPerson(person, hour);
        const [x, y, z] = pose.position;
        if (pose.activity !== 'walking' || y > 1) continue;
        if (Math.abs(x) > width / 2 - 1.2 || Math.abs(z) > depth / 2 - 1.2) continue;
        steps += 1;
        if (sheet[texel(x, z)] > 25) worn += 1;
      }
    expect(steps).toBeGreaterThan(500);
    expect(worn / steps).toBeGreaterThan(0.85);
  });

  it('keeps every crack inside the hall, and draws none where the distance only jumps', () => {
    for (let i = 0; i < CRACK_COUNT; i += 1)
      for (const [x, z] of crackLine(i)) {
        expect(Math.abs(x)).toBeLessThan(width / 2);
        expect(Math.abs(z)).toBeLessThan(depth / 2);
      }
    // Between two texels far on either side of 0.5 lies no crack: the width there must be nothing.
    let jumps = 0;
    for (let at = 0; at + 4 < sheet.length; at += 4) {
      if ((at / 4 + 1) % across === 0) continue;
      for (const next of [at + 4, at + across * 4]) {
        if (next >= sheet.length) continue;
        const [a, b] = [sheet[at + 1] - 127.5, sheet[next + 1] - 127.5];
        if (a * b >= 0 || Math.abs(a - b) < 90) continue;
        jumps += 1;
        expect(sheet[at + 2] + sheet[next + 2]).toBeLessThan(26);
      }
    }
    expect(jumps).toBeGreaterThan(0);
  });
});
