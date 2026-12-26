/**
 * The shade under what is set down in the yard and under the feed merchant's
 * tanker (`endCars`). By day the sun's shadow holds them to the ground; under the
 * gantry's lamps nothing did, and a tanker of twenty tonnes and every stack of
 * pallets hung over lit concrete. The same soft patches as under a lorry, in the
 * same one draw.
 */
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { FEED_TANKER } from '../../constants/feedTankerLayout';
import { artOn } from '../../runtime/artSwitches';
import {
  DOCK_APRON_ITEMS,
  DOCK_ISLAND_ITEMS,
  DOCK_PALLET_ISLAND,
  WEST_APRON_PALLET_STACKS,
  type DockDressingKind,
} from '../truckbay/dockYardDressingLayout';
import { TANKER_WHEELS } from '../yardLife/feedTankerShape';
import type { SolidVehicle } from '../yardLife/valleyTrafficNow';
import type { ShadePatches } from './shadePatches';

export const STANDING_SHADE = artOn('endCars');

/** Where a thing meets the ground the sun takes little of its dark away. */
const FOOT_SUN = 0.2;
const TYRE_SUN = 0.1;

/** A thing set down: its middle, its turn, the half sizes it stands on. */
export interface Standing {
  readonly x: number;
  /** The floor it stands on; the yard's own when left out. */
  readonly y?: number;
  readonly z: number;
  readonly yaw: number;
  readonly halfWidth: number;
  readonly halfLength: number;
}

const HALF: Partial<Record<DockDressingKind, readonly [number, number]>> = {
  load: [0.6, 0.53],
  palletStack: [0.6, 0.53],
  spillKit: [0.26, 0.24],
};

export const YARD_STANDING: readonly Standing[] = [
  ...DOCK_ISLAND_ITEMS.map((item) => ({ item, y: DOCK_PALLET_ISLAND.slabTop })),
  ...DOCK_APRON_ITEMS.map((item) => ({ item, y: EXTERIOR_LAYERS.ground })),
  ...WEST_APRON_PALLET_STACKS.map(({ x, z, rotation }) => ({
    item: { kind: 'palletStack' as const, at: [x, z] as const, rotation },
    y: EXTERIOR_LAYERS.ground,
  })),
].flatMap(({ item: { kind, at, rotation }, y }) => {
  const half = HALF[kind];
  return half
    ? [{ x: at[0], y, z: at[1], yaw: rotation, halfWidth: half[0], halfLength: half[1] }]
    : [];
});

/** One pallet, load or bin: dark to its edge, and soft for a hand's breadth beyond. */
export function stampStanding(patches: ShadePatches, s: Standing, gain: number): void {
  patches.add(
    s.x,
    s.y ?? EXTERIOR_LAYERS.ground,
    s.z,
    Math.sin(s.yaw),
    Math.cos(s.yaw),
    s.halfWidth,
    s.halfLength,
    0.24,
    0.78 * gain,
    0,
    0,
    FOOT_SUN
  );
}

/**
 * The two slatted tables beside the food truck (`FactoryExterior.tsx`), x and z. The strings of
 * bulbs over them throw no shadow, so by night their light went through the boards.
 */
export const FOOD_TABLES = [
  [135.25, 18.75],
  [137.95, 18.75],
] as const;

/** Paler than under a solid thing: light comes in from the sides, between the legs. */
export function stampFoodTable(patches: ShadePatches, x: number, z: number, gain: number): void {
  patches.add(x, EXTERIOR_LAYERS.ground, z, 0, 1, 0.42, 0.62, 0.5, 0.62 * gain);
}

/** How far the tanker's middle is ahead of its own origin, which is between the rear axles. */
const MIDDLE = (FEED_TANKER.front - FEED_TANKER.back) / 2;

/** The soft dark under its length, and every tyre where it is. */
export function stampTanker(patches: ShadePatches, v: SolidVehicle, gain: number): void {
  const sin = Math.sin(v.yaw);
  const cos = Math.cos(v.yaw);
  const y = EXTERIOR_LAYERS.ground;
  patches.add(v.x, y, v.z, sin, cos, v.halfWidth - 0.25, v.halfLength - 0.3, 0.55, 0.8 * gain);
  for (const [x, z] of TANKER_WHEELS)
    for (let side = -1; side <= 1; side += 2) {
      const along = z - MIDDLE;
      patches.add(
        v.x + side * x * cos + along * sin,
        y,
        v.z - side * x * sin + along * cos,
        sin,
        cos,
        0.15,
        0.15,
        0.28,
        0.85 * gain,
        0,
        0,
        TYRE_SUN
      );
    }
}
