import { floorOn } from '../../constants/floorFinish';
import { MILL_BANKS_ON } from '../../constants/millBank';
import type { MillSackProduct } from '../../textures/millSackPrint';
import { HALL_PALLET_PILES, HALL_PROPS, HALL_SACK_STACKS } from './hallDressingLayout';

/**
 * WHAT STANDS ON EACH PALLET IN THE HALL.
 *
 * `hallDressingLayout.ts` says where the pallets stand; this says what is on
 * them, now that a sack shows which flour it holds. Each bay keeps one flour,
 * or two side by side, the way a mill stores it. Loads are full, part built or
 * drawn down, sometimes to an odd sack, and some pallets stand empty. A load
 * never stands higher than the stack its place was laid out for, so every place
 * keeps its footprint and its height.
 *
 * It also takes in the pallets of plain boxes that three pieces of floor craft
 * drew for themselves (`FLOOR_CRAFT_LOADS`), so the hall has one kind of sack.
 */
export type HallPalletStock =
  | { readonly product: MillSackProduct; readonly sacks: number }
  /** Bare pallets, this many deep. */
  | { readonly empty: number };

const full = (product: MillSackProduct): HallPalletStock => ({ product, sacks: 12 });
const part = (product: MillSackProduct, sacks: number): HallPalletStock => ({ product, sacks });

/** By `HALL_SACK_STACKS` id. */
export const HALL_STACK_STOCK: Readonly<Record<string, HallPalletStock>> = {
  // The west bay: strong white, with the community flour on its near corner.
  'sacks-west-1': full('strong'),
  'sacks-west-2': full('strong'),
  'sacks-west-3': part('strong', 9),
  'sacks-west-4': full('community'),
  'sacks-west-5': part('community', 7),
  'sacks-west-6': { empty: 2 },
  // East: cornmeal, its last pallet nearly drawn.
  'sacks-east-1': full('cornmeal'),
  'sacks-east-2': full('cornmeal'),
  'sacks-east-3': part('cornmeal', 3),
  // West of the gallery, and south of it: bran and offals.
  // ART B11: the west pair goes when B11 is on for good; its bay is clear floor then.
  ...(!MILL_BANKS_ON && {
    'sacks-gallery-west-1': full('bran'),
    'sacks-gallery-west-2': part('bran', 5),
  }),
  'sacks-bran-1': part('bran', 10),
  'sacks-bran-2': part('bran', 4),
  // Mid-floor.
  'sacks-mid-1': part('community', 9),
  'sacks-mid-2': full('community'),
  // Staged for the shipping forklift.
  'sacks-staged-1': full('strong'),
  'sacks-staged-2': full('strong'),
  'sacks-staged-3': part('cornmeal', 10),
  'sacks-staged-4': full('community'),
  'sacks-staged-5': { empty: 2 },
  // Held for the laboratory.
  'sacks-hold-1': full('cornmeal'),
  'sacks-hold-2': part('cornmeal', 9),
  'sacks-hold-3': full('strong'),
  'sacks-hold-4': part('strong', 2),
  'sacks-part-built': part('community', 5),
  // The staging lane, filling from the west.
  'sacks-lane-1': full('community'),
  'sacks-lane-2': full('strong'),
  'sacks-lane-3': part('strong', 8),
  'sacks-lane-4': full('community'),
  'sacks-lane-5': { empty: 3 },
  'sacks-line-2': part('strong', 6),
};

export interface HallLoad {
  readonly x: number;
  readonly z: number;
  readonly baseY: number;
  readonly rotation: number;
  readonly stock: HallPalletStock;
  /** Finished goods, with film round them. */
  readonly wrapped?: boolean;
}

/** One pallet with `courses` courses of sacks: where a load stacked on it stands. */
const ON_TOP_OF = (courses: number) => 0.168 + courses * 0.252;

/**
 * Loads that stood as kraft-coloured boxes in `OptimizedFactoryInfrastructure`:
 * the central staging hall, the outbound pair by the shipping dock, the compact
 * bay east of it and the double-stacked bay west of it. Same places, same bays.
 */
export const FLOOR_CRAFT_LOADS: readonly HallLoad[] = [
  { x: -2.1, z: 18.6, baseY: 0, rotation: 0.02, stock: full('strong') },
  { x: -0.5, z: 18.6, baseY: 0, rotation: -0.02, stock: part('strong', 9) },
  { x: -2.1, z: 20.3, baseY: 0, rotation: 0, stock: part('community', 7) },
  { x: 5.85, z: 20.5, baseY: 0, rotation: -0.02, stock: part('cornmeal', 10) },
  { x: 7.55, z: 20.5, baseY: 0, rotation: 0.03, stock: part('cornmeal', 6) },
  { x: -11.8, z: 18.8, baseY: 0, rotation: -0.02, stock: part('community', 10) },
  { x: -10.2, z: 18.8, baseY: 0, rotation: 0.03, stock: part('community', 5) },
  { x: 6.35, z: 42.08, baseY: 0, rotation: 0.03, stock: part('strong', 10) },
  { x: 8.05, z: 42.08, baseY: 0, rotation: -0.02, stock: full('community') },
  { x: 17.08, z: 45.1, baseY: 0, rotation: -0.02, stock: part('strong', 10) },
  { x: -21.58, z: 47, baseY: 0, rotation: 0.02, stock: part('strong', 6) },
  { x: -21.58, z: 47, baseY: ON_TOP_OF(3), rotation: -0.018, stock: part('strong', 6) },
  { x: -20.28, z: 47, baseY: 0, rotation: -0.022, stock: part('community', 6) },
  { x: -20.28, z: 47, baseY: ON_TOP_OF(3), rotation: 0.016, stock: part('community', 3) },
];

/** Top of the hall wrapper's turntable, which carries a full load. */
export const WRAPPER_TABLE_TOP = 0.084;

/** Every load in the hall, and the piles of empty pallets beside the bays. */
export function hallLoads(): HallLoad[] {
  return [
    ...HALL_SACK_STACKS.map(({ id, x, z, baseY, rotation }) => {
      const stock = HALL_STACK_STOCK[id];
      if (!stock) throw new Error(`Nothing planned for the pallet at ${id}`);
      const wrapped =
        floorOn(5) && /^sacks-(lane|staged)/.test(id) && 'sacks' in stock && stock.sacks === 12;
      return { x, z, baseY, rotation, stock, wrapped };
    }),
    ...FLOOR_CRAFT_LOADS,
    ...HALL_PROPS.filter((prop) => prop.kind === 'palletWrapper').map(({ x, z, rotation }) => ({
      x,
      z,
      baseY: WRAPPER_TABLE_TOP,
      rotation,
      stock: full('strong'),
    })),
    ...HALL_PALLET_PILES.map(({ x, z, baseY, rotation, count }) => ({
      x,
      z,
      baseY,
      rotation,
      stock: { empty: count },
    })),
  ];
}
