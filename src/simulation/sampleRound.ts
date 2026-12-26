/**
 * THE TESTER'S SAMPLE (art entry C13): where a loaf's flour is first looked at.
 * The tester at the reject table takes a tin of flour to the laboratory on the way
 * to tea and tips it into the sieve the technician holds out, who sifts and weighs it
 * there and then. One tin, always the same one, and a function of the hour alone.
 * No three.js.
 */
import { FLOUR_LAB_ON } from '../constants/flourLab';
import { LOAF_ON } from '../constants/loafPlaces';
import type { Vec3Tuple } from '../constants/siteLayout';
import { WORK_POSTS_ON } from '../constants/workPosts';

/** It needs C1's table to start from and B18's laboratory to go to. */
export const SAMPLE_ROUND_ON = LOAF_ON && FLOUR_LAB_ON && WORK_POSTS_ON;

export const SAMPLE_LANE = -5.2;
/** In at the laboratory's door... */
export const SAMPLE_WAY: readonly Vec3Tuple[] = [
  [-20, 0, SAMPLE_LANE],
  [-20, 0, -0.9],
  [-20, 0, 0.5],
];
/** ...to the bench's west end, on the technician's right, half turned to them. */
export const SAMPLE_STAND: Vec3Tuple = [-20.82, 0, 1.81];
export const SAMPLE_FACING = 0.62;
export const SAMPLE_SECONDS = 13;
/** Seconds of the visit between which the flour runs out of the tin. */
export const POURS = { from: 1.6, until: 2.95 } as const;
/** ...and at which the empty tin stands on the bench, where it stays. */
export const TIN_DOWN = 5;
/** That place in the world: the bench's end, clear of the book and its pencil. */
export const TIN_SPOT: Vec3Tuple = [-20.74, 0.74, 2.29];

export interface SampleMoment {
  /** Tin in hand on the way, at the bench, or neither. */
  does: 'carry' | 'give' | null;
  second: number;
}
/** What the tester is doing with the tin, from their own way and the hours they stand and walk. */
export function sampleMoment(
  into: number,
  leaves: number,
  arrives: number,
  hoursPerSecond: number,
  out: SampleMoment
): SampleMoment {
  out.does = null;
  if (into >= leaves && into < arrives) {
    out.does = 'carry';
    out.second = (into - leaves) / hoursPerSecond;
  } else if (into >= arrives && into < arrives + SAMPLE_SECONDS * hoursPerSecond) {
    out.does = 'give';
    out.second = (into - arrives) / hoursPerSecond;
  }
  return out;
}
