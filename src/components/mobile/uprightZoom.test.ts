import { expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { uprightZoom } from './uprightZoom';

const { position, target, fov } = SITE_LAYOUT.cameras.overview;
const distance = Math.hypot(...position.map((value, axis) => value - target[axis]));
const metresAcross = (width: number, height: number) =>
  (2 * distance * Math.tan((fov * Math.PI) / 360) * (width / height)) /
  uprightZoom(fov, width / height);

// Working if an upright phone's overview takes in most of the hall, and a
// landscape phone, a desktop and a lens already that wide are left alone.
it('opens the overview on an upright phone', () => {
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [430, 932],
  ])
    expect(metresAcross(width, height)).toBeGreaterThan(100);
});

it('leaves every other screen alone', () => {
  expect(uprightZoom(45, 844 / 390)).toBe(1);
  expect(uprightZoom(65, 16 / 9)).toBe(1);
  expect(uprightZoom(80, 0.46)).toBe(1);
  expect(uprightZoom(45, 0)).toBe(1);
});
