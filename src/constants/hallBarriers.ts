/**
 * The hall's aisle upstands, as plain boxes, so that what draws them, what a
 * player walks into and what stops a driven forklift read one list. It used to
 * live beside the drawing, in a module that carries three with it.
 */
import { artOn } from '../runtime/artSwitches';
import { SITE_LAYOUT } from './siteLayout';

export interface HallBarrier {
  position: [number, number, number];
  scale: [number, number, number];
}

/** The four aisle upstands flanking the milling and packing pads. The west one
 * at the mills stops at z 33.5: three crews walk past its end (buildBarrierCrossing). */
export function buildSafetyRails(gap = artOn('A21')): HallBarrier[] {
  const westMills: HallBarrier = gap
    ? { position: [-30, 0.55, 29.5], scale: [0.18, 1.1, 8] }
    : // ART A21: goes when A21 is on for good
      { position: [-30, 0.55, SITE_LAYOUT.factory.zones.milling + 1], scale: [0.18, 1.1, 11] };
  // A13: the packing pair stop short of the main belt (its frame is at z -14.9);
  // at 9 m each ran up through it, across the sacks' way.
  // ART A13: the 9 m runs go when A13 is on for good
  const [packZ, packLength] = artOn('A13')
    ? [SITE_LAYOUT.factory.zones.packing + 0.95, 7.1]
    : [SITE_LAYOUT.factory.zones.packing, 9];
  return [
    { position: [-28, 0.55, packZ], scale: [0.18, 1.1, packLength] },
    { position: [24, 0.55, packZ], scale: [0.18, 1.1, packLength] },
    westMills,
    { position: [23, 0.55, SITE_LAYOUT.factory.zones.milling + 1], scale: [0.18, 1.1, 11] },
  ];
}

/** The yellow railing on the west edge of the walk to each step-free door
 * (StepFreeExits): its middle line, and how far from the hall's middle it runs. */
export const EXIT_WALK_RAILING = { x: 35.25, from: 44.5, to: 49.35, half: 0.05 } as const;
