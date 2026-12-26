import React, { useMemo } from 'react';
import { artOn } from '../../../runtime/artSwitches';
import { useArtSwitch } from '../../../runtime/useArtSwitch';
import { KIND_SIZE, type StandTree } from './placing';
import { TreeStand } from './TreeStand';

/**
 * The young birches that stand in stone beds about the valley (art entry E2).
 * Each was three rods and a dozen faceted balls inside its bed's one geometry.
 * With E2 on the bed leaves them out (`bedBirchParts`) and says where the real
 * one stands; `BedBirch` puts it there, in the bed's own frame.
 */

const beds = new Map<string, StandTree>();

const NOTHING = { add: () => undefined, beam: () => undefined };

/**
 * The parts list for the old birch: the bed's own, or with E2 on one that keeps
 * nothing. `soil` is the top of the bed's earth.
 */
export function bedBirchParts<T extends object>(
  bed: string,
  parts: T,
  [x, soil, z]: readonly [number, number, number],
  height: number
): T {
  const size = height / KIND_SIZE.birch[1];
  beds.set(bed, { kind: 'birch', position: [x, soil, z], scale: [size * 1.08, size, size * 1.08] });
  // ART E2: the old birches in the beds go when E2 is on for good.
  return artOn('E2') ? (NOTHING as unknown as T) : parts;
}

export const BedBirch: React.FC<{ bed: string }> = ({ bed }) => {
  const branching = useArtSwitch('E2');
  const trees = useMemo(() => {
    const tree = beds.get(bed);
    return tree ? [tree] : [];
  }, [bed]);
  return branching ? <TreeStand trees={trees} /> : null;
};
