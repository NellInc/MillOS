import { sackLineSolids } from '../../constants/sackLineLayout';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';

/**
 * The way back to the shipping lane round the sack arm (B2). The arm stands
 * 4.7 m past the belt's end, and a forklift left behind it aimed straight at
 * its lane, met the post and waited to be fetched. It goes out west of the arm,
 * up past it, and then across. Null when the straight line is clear.
 */
const arm = sackLineSolids().find(({ id }) => id === 'sack-arm');
/** The belt, the lift, its table and the arm, as one bar across the way. */
const BAR = {
  minX: arm ? arm.minX : Infinity,
  maxX: -6,
  minZ: CONVEYOR_LAYOUT.shipping.position[2] - 1.8,
  maxZ: arm ? arm.maxZ : -Infinity,
};
/** From the bar to the line it drives: its body, and the vacuum that stands there. */
const PAST = 3.2;
const BODY = 1;

const meetsBar = (ax: number, az: number, bx: number, bz: number): boolean => {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
  for (let i = 0; i <= steps; i += 1) {
    const x = ax + ((bx - ax) * i) / steps;
    const z = az + ((bz - az) * i) / steps;
    if (x > BAR.minX - BODY && x < BAR.maxX && z > BAR.minZ - BODY && z < BAR.maxZ + BODY * 0.5)
      return true;
  }
  return false;
};

export function sackArmDetour(
  x: number,
  z: number,
  laneAim: { readonly x: number; readonly z: number },
  out: { x: number; z: number }
): number | null {
  if (!arm || x > BAR.maxX || x < BAR.minX - 12 || z < BAR.minZ - 9 || z > BAR.maxZ) return null;
  if (laneAim.z < BAR.maxZ || !meetsBar(x, z, laneAim.x, laneAim.z)) return null;
  const west = BAR.minX - PAST;
  const across = Math.abs(laneAim.x - west);
  if (x < BAR.minX - 1.8) {
    out.x = west;
    out.z = laneAim.z;
    return across;
  }
  out.x = west;
  out.z = BAR.minZ - 2;
  return laneAim.z - out.z + across;
}
