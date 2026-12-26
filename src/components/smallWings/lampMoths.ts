/**
 * Moths round the valley's street lamps (art entry G9). They come to a lamp that is lit,
 * stands free of walls and hangs at the height of a street lantern, and only as much of
 * each is seen as the lamp lights of it.
 */
import type { FieldLamp } from '../../shaders/lampField';
import { chance } from '../birds/birdAir';
import type { InsectPose } from './insectMesh';

const LOWEST = 1.4,
  HIGHEST = 6;
/** Metres of free air a lamp must have on every side. */
const ROOM = 1.1;

type Lamp = Pick<FieldLamp, 'x' | 'y' | 'z' | 'glass' | 'up' | 'candela' | 'sight'>;
/** How many moths a lamp has: none, or a handful. */
export function mothsAt(lamp: Lamp, ground = 0): number {
  const high = lamp.y - ground;
  // A yard head's flat lens shines down only; nothing dances round it.
  if (high < LOWEST || high > HIGHEST || lamp.up < 0.1) return 0;
  if (lamp.sight?.some((reach) => reach < ROOM)) return 0;
  const c = chance(Math.round(lamp.x * 3), Math.round(lamp.z * 3));
  return c < 0.15 ? 0 : 3 + Math.floor(c * 4.9);
}

/** Round and round the glass, wide and close by turns. */
function circle(
  lamp: Lamp,
  s: number,
  spin: number,
  glass: number,
  v: number,
  to: { x: number; y: number; z: number }
): void {
  const wide = glass + 0.2 + 0.36 * (0.5 + 0.5 * Math.sin(v * 0.9 + s)) ** 1.6;
  const a = v * spin + 0.9 * Math.sin(v * 1.7 + s) + s;
  to.x = lamp.x + Math.cos(a) * wide + 0.05 * Math.sin(v * 9.1 + s);
  to.y = lamp.y - 0.04 + 0.24 * Math.sin(v * 1.43 + s * 2) + 0.05 * Math.sin(v * 11 + s);
  to.z = lamp.z + Math.sin(a) * wide * (0.75 + 0.25 * Math.sin(s)) + 0.05 * Math.cos(v * 8.3 + s);
}

export function mothAt(lamp: Lamp, i: number, t: number, still: boolean, out: InsectPose): void {
  const s = Math.round(Math.abs(lamp.x * 7 + lamp.z * 13)) + i * 37;
  const w = still ? 0 : t;
  const spin = (2.3 + 1.9 * chance(s, 1)) * (chance(s, 2) > 0.5 ? 1 : -1);
  const glass = Math.min(0.3, Math.max(0.1, lamp.glass));
  circle(lamp, s, spin, glass, w + 0.05, out);
  const { x, z } = out;
  circle(lamp, s, spin, glass, w, out);
  out.yaw = Math.atan2(x - out.x, z - out.z);
  out.pitch = 0.35;
  out.roll = -0.45 * Math.sign(spin);
  out.size = 0.036 * (0.8 + 0.5 * chance(s, 3));
  out.sweep = 0;
  const beat = w * 82 + s;
  out.wing = 0.35 + 0.95 * Math.sin(beat);
  out.flex = -0.25 * Math.cos(beat);
  const away = Math.hypot(out.x - lamp.x, out.y - lamp.y, out.z - lamp.z);
  out.light = Math.min(1.5, 0.05 + 0.32 / (away * away));
}
