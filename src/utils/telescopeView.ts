/**
 * Looking through the telescope on the castle's terrace (art entry F5). Whoever
 * walks up behind it and faces the valley sees through it: no key and no word.
 * Pure sums over the walker's pose, so a test can stand anywhere.
 */
import { TELESCOPE } from '../constants/castleCourt';
import { castleLocalPosition } from './castleNavigation';

/** Degrees. Wide enough for the whole mill and the river before it. */
export const TELESCOPE_FOV = 32;
/** Castle units from the pillar: a walker stops at about half of one. */
const TAKES = 0.95,
  LETS_GO = 1.15;
const WITHIN = 0.62,
  TURNED_AWAY = 0.8;

export interface WalkerPose {
  readonly active: boolean;
  readonly x: number;
  readonly z: number;
  /** A three.js Y rotation: 0 looks toward -z. */
  readonly yaw: number;
}

/** Whether the walker looks through it; `was` keeps a small step or glance from letting go. */
export function atTelescope(pose: WalkerPose, was: boolean): boolean {
  if (!pose.active) return false;
  const [x, z] = castleLocalPosition(pose.x, pose.z);
  if (Math.hypot(x - TELESCOPE.x, z - TELESCOPE.z) > (was ? LETS_GO : TAKES)) return false;
  // Where the walker faces, in the castle's frame, against where the tube points.
  const [ox, oz] = castleLocalPosition(pose.x - Math.sin(pose.yaw), pose.z - Math.cos(pose.yaw));
  const facing = Math.atan2(ox - x, oz - z);
  const off = Math.abs(
    Math.atan2(Math.sin(facing - TELESCOPE.bearing), Math.cos(facing - TELESCOPE.bearing))
  );
  return off < (was ? TURNED_AWAY : WITHIN);
}

/** The lens between the eye's own (`from`, degrees) at 0 and the telescope's at 1. */
export function telescopeFov(from: number, amount: number): number {
  const half = (d: number) => Math.tan((d * Math.PI) / 360);
  const t = amount * amount * (3 - 2 * amount);
  return (Math.atan(half(from) * (half(TELESCOPE_FOV) / half(from)) ** t) * 360) / Math.PI;
}
