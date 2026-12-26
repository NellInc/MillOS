/**
 * The hall floor under somebody's feet: level, but for the two raised machine
 * pads (`buildProcessPads`, 160 mm) that a person steps up on to and down from.
 */
import { buildProcessPads } from '../components/infrastructure/hallDressingLayout';

const pads = buildProcessPads().map(({ position: [x, y, z], scale: [width, height, depth] }) => ({
  x,
  z,
  halfX: width / 2,
  halfZ: depth / 2,
  top: y + height / 2,
}));

/** Metres in from the edge of the nearest pad, less than nothing on the floor. */
function inside(pad: (typeof pads)[number], x: number, z: number) {
  return Math.min(pad.halfX - Math.abs(x - pad.x), pad.halfZ - Math.abs(z - pad.z));
}

/** The surface a boot stands on at this spot. */
export function hallFootHeight(x: number, z: number): number {
  for (const pad of pads) if (inside(pad, x, z) >= 0) return pad.top;
  return 0;
}

/** Room a body needs to climb a pad's edge: it starts this far out, m. */
const STEP_OUT = 0.35;
const STEP_IN = 0.1;

/** The height a walker's body is carried at: the step up, spread over one stride. */
export function hallFloorHeight(x: number, z: number): number {
  let height = 0;
  for (const pad of pads) {
    const t = (inside(pad, x, z) + STEP_OUT) / (STEP_OUT + STEP_IN);
    if (t <= 0) continue;
    const u = Math.min(1, t);
    height = Math.max(height, pad.top * u * u * (3 - 2 * u));
  }
  return height;
}
