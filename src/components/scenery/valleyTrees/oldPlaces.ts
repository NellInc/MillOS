/**
 * The places of the older trees, for the branching ones to stand in (art entry
 * E2): where each round tree stood, with the reach and height it had there.
 */

import { treeFormFromPosition } from '../treeForms';
import type { StandTree } from './placing';

type Spot = [number, number, number];

/** Crown reach and top of the older trees at scale 1, metres. */
const PARK = { reach: 3.1, height: 7 };
const FIELD = { oak: { reach: 2.3, height: 5.3 }, birch: { reach: 1.5, height: 5.4 } };

/** A tree of the park lists (`SimpleTreeInstances`), grounded already. */
export function parkPlace(listed: Spot, grounded: Spot, size: number): StandTree {
  const form = treeFormFromPosition(listed).scale;
  return {
    position: grounded,
    reach: PARK.reach * size * Math.max(form.x, form.z),
    height: PARK.height * size * form.y,
  };
}

/** A tree of a planted field (`InstancedTreeField`), oak or birch. */
export function fieldPlace(position: Spot, type: 'oak' | 'birch', size: number): StandTree {
  const form = treeFormFromPosition(position).scale;
  return {
    position,
    type,
    reach: FIELD[type].reach * size * Math.max(form.x, form.z),
    height: FIELD[type].height * size * form.y,
  };
}
