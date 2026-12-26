import { LIFT_WELL } from '../../constants/galleryLayout';
import { OLD_MILL_OVERHEAD, OLD_MILL_SOLIDS } from '../../constants/oldMillLayout';
import {
  MILL_BASE_PLATE_SCALE,
  PACKER_BASE_PLATE_SCALE,
  PROCESS_GALLERY_POST_X,
  PROCESS_MACHINE_INSTALL_SCALE,
  SITE_LAYOUT,
  type Vec3Tuple,
} from '../../constants/siteLayout';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { floorOn } from '../../constants/floorFinish';
import { artOn } from '../../runtime/artSwitches';
import { tidied } from './palletBays';

/**
 * THE WORKING FLOOR OF THE HALL.
 *
 * Real-size machines in an 80 x 100 m hall read as an empty shed (both judges,
 * `interior` and `milling`). The machines stay where they are; this is the
 * floor a flour mill actually has around them, in world metres.
 *
 * Placement lives here, as plain data, so `hallDressingLayout.test.ts` can hold
 * every piece against the real forklift routes, the painted aisles and
 * walkways, the mill residents' walking circuits, the machines, belts, docks,
 * gallery steel and spouting without rendering anything. `HallDressing.tsx`
 * draws exactly these numbers.
 */

/** Top of the milling and packing pads (`buildProcessPads`: 0.16 m slabs on the floor). */
export const PROCESS_PAD_TOP = 0.16;

/**
 * What used to stand among the mills: with banks of three (B11) the milling pad
 * and the bays behind it are clear floor. ART B11: these pieces, and the lists'
 * calls to `aroundTheMills`, go when B11 is on for good.
 */
const CLEARED_FOR_BANKS: ReadonlySet<string> = new Set([
  'sacks-gallery-west-1',
  'sacks-gallery-west-2',
  'cart-rm101',
  'tool-cabinet-rm101',
  'sample-station-rm102',
  'cart-rm102',
  'manifest-desk-milling',
  'tool-cabinet-rm103',
  'cart-rm104',
  'cart-gallery',
  'parts-rack',
  'parts-rack-west',
  'cart-west',
  'roll-cradle',
  'hose-reel-rm101',
  'hose-reel-rm103',
  'hose-rm101',
  'hose-rm103',
]);
const aroundTheMills = <T extends { readonly id: string }>(pieces: readonly T[]): readonly T[] =>
  MILL_BANKS_ON ? pieces.filter(({ id }) => !CLEARED_FOR_BANKS.has(id)) : pieces;

/** ART finFloor: the places typed below for the pieces in `TIDIED` go when finFloor is on for good. */
const inBays = <T extends { readonly id: string; readonly rotation: number }>(
  pieces: readonly T[]
): readonly T[] => (floorOn(5) ? tidied(pieces) : pieces);
const dressing = <T extends { readonly id: string; readonly rotation: number }>(
  pieces: readonly T[]
): readonly T[] => inBays(aroundTheMills(pieces));

/** The same six plates take the sifter feet and occlude the floor below.
 * Leave the three clear spout throats open in the contact mesh too. */
export const GALLERY_THROAT_HALF = 0.55;
export function buildGalleryDeck(): { position: Vec3Tuple; scale: Vec3Tuple }[] {
  const z = SITE_LAYOUT.factory.zones.sifting;
  const deckTop = SITE_LAYOUT.datum.mezzanine - 0.15;
  const deck: { position: Vec3Tuple; scale: Vec3Tuple }[] = [];
  const apertureHalfSize = GALLERY_THROAT_HALF;
  for (const side of [-1, 1]) {
    deck.push({
      position: [0, deckTop - 0.08, z + (side * (5.5 + apertureHalfSize)) / 2],
      scale: [43, 0.16, 5.5 - apertureHalfSize],
    });
  }
  const openings = SITE_LAYOUT.machines.sifters.map((anchor) => anchor.position[0]);
  let left = -21.5;
  for (const right of [...openings.map((x) => x - apertureHalfSize), 21.5]) {
    deck.push({
      position: [(left + right) / 2, deckTop - 0.08, z],
      scale: [right - left, 0.16, apertureHalfSize * 2],
    });
    left = right + apertureHalfSize * 2;
  }
  return deck;
}

/** The silo, milling and packing pads: raised concrete the process machines stand on. */
export function buildProcessPads(): { position: Vec3Tuple; scale: Vec3Tuple }[] {
  return [
    {
      position: [
        SITE_LAYOUT.bulkStorage.siloPad.position[0],
        PROCESS_PAD_TOP / 2,
        SITE_LAYOUT.factory.zones.silos,
      ],
      scale: SITE_LAYOUT.bulkStorage.siloPad.size,
    },
    {
      position: [-3, PROCESS_PAD_TOP / 2, SITE_LAYOUT.factory.zones.milling],
      scale: [53, PROCESS_PAD_TOP, 7],
    },
    {
      position: [0, PROCESS_PAD_TOP / 2, SITE_LAYOUT.factory.zones.packing],
      scale: [26, PROCESS_PAD_TOP, 9],
    },
  ];
}

/** Plan half-extents (x, z) of each prop in its own frame, and its height. */
export const HALL_PROP_SIZE = {
  /** A loaded pallet: the staged-pallet footprint (`LOAD_SCALE` 1.4). */
  pallet: { halfX: 0.63, halfZ: 0.56, height: 1.7 },
  cart: { halfX: 0.6, halfZ: 0.3, height: 1.18 },
  partsRack: { halfX: 1.92, halfZ: 0.33, height: 2.25 },
  rollCradle: { halfX: 0.8, halfZ: 0.42, height: 0.7 },
  hoseReel: { halfX: 0.3, halfZ: 0.3, height: 0.78 },
  spillKit: { halfX: 0.4, halfZ: 0.4, height: 0.98 },
  palletJack: { halfX: 0.36, halfZ: 0.96, height: 1.4 },
  /** Five 0.8 m motor-control-centre sections, fronts toward +z, handles proud. */
  mcc: { halfX: 2.02, halfZ: 0.34, height: 2.3 },
  /** Turntable stretch wrapper with a load on it; the mast stands at -z. */
  palletWrapper: { halfX: 0.95, halfZ: 1.35, height: 2.6 },
  /** Two 240 L wheelie bins side by side. */
  wasteBins: { halfX: 0.64, halfZ: 0.42, height: 1.1 },
  /** Standing steel packing-line manifest lectern with binder shelf. */
  manifestDesk: { halfX: 0.42, halfZ: 0.36, height: 1.32 },
  /** Wheeled manual pallet stretch-film dispenser & sack-twine caddy. */
  wrapDispenser: { halfX: 0.34, halfZ: 0.34, height: 1.48 },
  /** Five-drawer crimson rolling millwright tool chest with top workmat & gauges. */
  toolCabinet: { halfX: 0.44, halfZ: 0.28, height: 1.04 },
  /** Steel milling-floor flour-quality test-sieve & sample-jar cabinet. */
  sampleStation: { halfX: 0.42, halfZ: 0.32, height: 1.18 },
} as const;

export type HallPropKind = keyof typeof HALL_PROP_SIZE;

interface Placed {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Yaw about +Y. */
  readonly rotation: number;
  /** The surface it stands on: 0 (floor) or `PROCESS_PAD_TOP`. */
  readonly baseY: number;
}

/** Flour sacks on a pallet, built `courses` courses (two sacks a course) high. */
export interface HallSackStack extends Placed {
  readonly courses: number;
}

/** Empty pallets stacked `count` high. */
export interface HallPalletPile extends Placed {
  readonly count: number;
}

export interface HallProp extends Placed {
  readonly kind: Exclude<HallPropKind, 'pallet'>;
}

/** A hose lying on its surface, from its reel to the nozzle. */
export interface HallHose {
  readonly id: string;
  /** The reel it is paid out from. */
  readonly reel: string;
  readonly radius: number;
  /** Centreline, world metres (y already includes the radius). */
  readonly points: readonly Vec3Tuple[];
}

/** A ladder cable tray on cantilever brackets, running along x. */
export interface HallCableTray {
  readonly id: string;
  readonly fromX: number;
  readonly toX: number;
  readonly z: number;
  /** Underside of the tray. */
  readonly y: number;
  readonly width: number;
  readonly railHeight: number;
  /** X of each bracket: the gallery posts it hangs from. */
  readonly bracketX: readonly number[];
  /** Face of the posts the brackets are bolted to. */
  readonly postFaceZ: number;
}

/** A conduit dropped from the tray down a post to a local isolator. */
export interface HallConduitDrop {
  readonly id: string;
  /** The tray it leaves; the two meet by design. */
  readonly tray: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Top of the isolator box, where the conduit ends. */
  readonly bottomY: number;
  readonly topY: number;
  readonly isolator: { readonly width: number; readonly height: number; readonly depth: number };
}

/** Conduits rising from an MCC's top into the tray overhead. */
export interface HallConduitBank {
  readonly id: string;
  /** The MCC they leave. */
  readonly panel: string;
  /** The tray they enter; the bank belongs to the tray's group. */
  readonly tray: string;
  readonly xs: readonly number[];
  readonly z: number;
  readonly radius: number;
  /** Top of the MCC. */
  readonly bottomY: number;
  /** Underside of the tray. */
  readonly topY: number;
}

/**
 * Cable trunking climbing a shell column's hall-side face, with a junction box
 * at its foot and conduits from the box down the column to the slab.
 */
export interface HallColumnRiser {
  readonly id: string;
  /** The column's centre in plan. */
  readonly columnX: number;
  readonly columnZ: number;
  /** Unit plan axis from the column into the hall: [nx, nz], one of them 0. */
  readonly normal: readonly [number, number];
  /** The column face the trunking is fixed to, along `normal` from the centre. */
  readonly faceOffset: number;
  /** Trunking: width across the face, depth proud of it, and its run. */
  readonly width: number;
  readonly depth: number;
  readonly bottomY: number;
  readonly topY: number;
  /** Junction box at the trunking's foot (its top meets `bottomY`). */
  readonly box: { readonly width: number; readonly height: number; readonly depth: number };
  /** Conduits from the box's underside to the slab, offsets across the face. */
  readonly conduits: readonly number[];
  readonly conduitRadius: number;
  /** Heights of the couplers joining the trunking's sections. */
  readonly couplers: readonly number[];
}

/** Longest trunking section between couplers (a 3 m length, as sold). */
const RISER_SECTION = 3;

/** A shell column is 0.42 m square (`buildFactoryShellColumns`). */
const SHELL_COLUMN_HALF = 0.21;
/** The truss bearing plates sit at maxY - 3.25; the trunking stops under them. */
const RISER_TOP = SITE_LAYOUT.factory.bounds.maxY - 3.6;
const SIDE_COLUMN_X = SITE_LAYOUT.factory.floor.width / 2 - 0.45;
const GABLE_COLUMN_Z = 49.55;

const riser = (
  id: string,
  columnX: number,
  columnZ: number,
  normal: readonly [number, number]
): HallColumnRiser => ({
  id,
  columnX,
  columnZ,
  normal,
  faceOffset: SHELL_COLUMN_HALF,
  // 0.15 m deep (final5): the near riser shows the interior camera its side,
  // and at 0.1 m that read as a 13 px light leak, not as trunking.
  // ART A15: painted with the column it can be the size trunking is; the big one
  // goes when A15 is on for good.
  ...(artOn('A15')
    ? {
        width: 0.16,
        depth: 0.08,
        box: { width: 0.3, height: 0.4, depth: 0.13 },
        conduits: [-0.06, 0.06],
        conduitRadius: 0.016,
      }
    : {
        width: 0.3,
        depth: 0.15,
        box: { width: 0.42, height: 0.5, depth: 0.2 },
        conduits: [-0.09, 0.09],
        conduitRadius: 0.025,
      }),
  bottomY: 2.2,
  topY: RISER_TOP,
  couplers: riserCouplers(2.2, RISER_TOP),
});

/** Coupler heights splitting a run into equal sections no longer than RISER_SECTION. */
function riserCouplers(bottomY: number, topY: number): number[] {
  const sections = Math.ceil((topY - bottomY) / RISER_SECTION);
  const length = (topY - bottomY) / sections;
  return Array.from({ length: sections - 1 }, (_, i) => bottomY + (i + 1) * length);
}

/**
 * Power up the shell: trunking on the hall face of the columns the interior
 * and milling cameras see (the east wall and the front gable either side of
 * the shipping door), and on their opposite numbers. A column face is out of
 * every route by construction; the test holds them clear of the portals too.
 */
export const HALL_COLUMN_RISERS: readonly HallColumnRiser[] = [
  ...[-30, -10, 10, 30].map((z) => riser(`riser-east-${z}`, SIDE_COLUMN_X, z, [-1, 0])),
  ...[-30, 10].map((z) => riser(`riser-west-${z}`, -SIDE_COLUMN_X, z, [1, 0])),
  ...[-20, 20].map((x) => riser(`riser-front-${x}`, x, GABLE_COLUMN_Z, [0, -1])),
  ...[-20, 20].map((x) => riser(`riser-back-${x}`, x, -GABLE_COLUMN_Z, [0, 1])),
];

/** A lit floor decal of settled flour and spill. */
export interface HallDustPatch {
  readonly id: string;
  /** The machine (or prop) the dust comes from. */
  readonly source: string;
  readonly x: number;
  readonly z: number;
  /** The surface under it; the decal is laid a hair above. */
  readonly baseY: number;
  readonly width: number;
  readonly depth: number;
  readonly rotation: number;
  /**
   * The machine's base plate, grown a hair, in the patch's own frame: the
   * decal is a ring around it rather than a sheet under it. A plate longer
   * than the patch leaves a strip along its front and one along its back.
   */
  readonly hole?: { readonly halfX: number; readonly halfZ: number };
}

const PT = PROCESS_PAD_TOP;
const HOSE_RADIUS = 0.022;

/**
 * Bagged stock staged in the open band between the packing line and the sifter
 * gallery (z -4.6 to 14.4 is clear of the packing circuits at z -5.2/-6.4 and
 * of the gallery's posts and sifter hangers at z 15.2/16.8): a west bay of six
 * pallets in two rows, some still being built, and three more east, both well
 * inside the painted forklift aisles at x +/-31.
 */
export const HALL_SACK_STACKS: readonly HallSackStack[] = dressing([
  { id: 'sacks-west-1', x: -19, z: 9.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-west-2', x: -17.5, z: 9.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-west-3', x: -16, z: 9.4, rotation: 0, baseY: 0, courses: 5 },
  { id: 'sacks-west-4', x: -19, z: 10.8, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-west-5', x: -17.5, z: 10.8, rotation: 0, baseY: 0, courses: 4 },
  { id: 'sacks-west-6', x: -16, z: 10.8, rotation: 0, baseY: 0, courses: 2 },
  { id: 'sacks-east-1', x: 21.5, z: 9.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-east-2', x: 23, z: 9.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-east-3', x: 21.5, z: 10.8, rotation: 0, baseY: 0, courses: 3 },
  // West of the gallery, between it and the x -31 aisle: a short bay of bran sacks.
  { id: 'sacks-gallery-west-1', x: -24.8, z: 23.6, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-gallery-west-2', x: -24.8, z: 25, rotation: 0, baseY: 0, courses: 3 },
  // Mid-floor, a pair waiting for the packing line under the finished-product spouts.
  { id: 'sacks-mid-1', x: 4.6, z: 4.4, rotation: Math.PI / 2, baseY: 0, courses: 5 },
  { id: 'sacks-mid-2', x: 6, z: 4.4, rotation: Math.PI / 2, baseY: 0, courses: 6 },
  // Finished goods staged for the shipping forklift, two rows off the
  // wrapper, in the right half of the packing camera's frame.
  { id: 'sacks-staged-1', x: 10.4, z: -1.6, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-staged-2', x: 11.9, z: -1.6, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-staged-3', x: 13.4, z: -1.6, rotation: 0, baseY: 0, courses: 5 },
  { id: 'sacks-staged-4', x: 10.4, z: -0.2, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-staged-5', x: 11.9, z: -0.2, rotation: 0, baseY: 0, courses: 4 },
  // Held for the lab's release, between the packing line's walkway and the
  // mid-floor, and a part-built pallet next to it.
  { id: 'sacks-hold-1', x: -7.6, z: -2.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-hold-2', x: -6.1, z: -2.4, rotation: 0, baseY: 0, courses: 5 },
  { id: 'sacks-hold-3', x: -7.6, z: -1, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-hold-4', x: -6.1, z: -1, rotation: 0, baseY: 0, courses: 2 },
  { id: 'sacks-part-built', x: 1.8, z: -1.6, rotation: 0, baseY: 0, courses: 3 },
  // Bran and offal sacks waiting by the gallery's south side.
  { id: 'sacks-bran-1', x: 7.2, z: 10.6, rotation: 0, baseY: 0, courses: 5 },
  { id: 'sacks-bran-2', x: 8.7, z: 10.6, rotation: 0, baseY: 0, courses: 3 },
  // runtime-triage-20261106 packing: the near floor right of the pad (world
  // x -16..-4, z 1..6) was still bare slab. A second staging lane, filling
  // from the west, north of the packers' walking circuits at z -5.2/-6.4.
  { id: 'sacks-lane-1', x: -14.2, z: 3, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-lane-2', x: -12.7, z: 3, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-lane-3', x: -11.2, z: 3, rotation: 0, baseY: 0, courses: 5 },
  { id: 'sacks-lane-4', x: -14.2, z: 4.4, rotation: 0, baseY: 0, courses: 6 },
  { id: 'sacks-lane-5', x: -12.7, z: 4.4, rotation: 0, baseY: 0, courses: 3 },
  { id: 'sacks-line-2', x: 0.3, z: 2.9, rotation: 0, baseY: 0, courses: 4 },
]);

/** Empty pallets waiting beside each bay. */
export const HALL_PALLET_PILES: readonly HallPalletPile[] = inBays([
  { id: 'pallets-west', x: -14.4, z: 9.4, rotation: 0, baseY: 0, count: 6 },
  { id: 'pallets-east', x: 24.6, z: 9.4, rotation: 0, baseY: 0, count: 4 },
  { id: 'pallets-mid', x: 7.6, z: 4.4, rotation: Math.PI / 2, baseY: 0, count: 7 },
  { id: 'pallets-staged', x: 8.8, z: 0.4, rotation: 0, baseY: 0, count: 5 },
  { id: 'pallets-wrapper', x: 13.6, z: -3.9, rotation: 0, baseY: 0, count: 8 },
  { id: 'pallets-hold', x: -3.8, z: -2.6, rotation: 0, baseY: 0, count: 6 },
  { id: 'pallets-line', x: 0.3, z: 1.5, rotation: 0, baseY: 0, count: 3 },
  { id: 'pallets-lane', x: -9.5, z: 3.4, rotation: 0, baseY: 0, count: 5 },
]);

/**
 * Carts, reels, the spill kit and the spare-roll cradle stand on the milling
 * pad in the gaps between the mills (south of the operators' stops at z 33.5);
 * the parts rack and one cart stand under the sifter gallery between the
 * hangers of sifters A and B, facing the mills.
 */
export const HALL_PROPS: readonly HallProp[] = dressing([
  { id: 'pallet-jack-west', kind: 'palletJack', x: -14.4, z: 11.3, rotation: 0, baseY: 0 },
  { id: 'cart-rm101', kind: 'cart', x: -19.6, z: 27.45, rotation: 0, baseY: PT },
  { id: 'tool-cabinet-rm101', kind: 'toolCabinet', x: -17.6, z: 29.8, rotation: 0, baseY: PT },
  {
    id: 'sample-station-rm102',
    kind: 'sampleStation',
    x: -13.6,
    z: 27.6,
    rotation: 0,
    baseY: PT,
  },
  { id: 'cart-rm102', kind: 'cart', x: -5, z: 27.45, rotation: 0, baseY: PT },
  {
    id: 'manifest-desk-milling',
    kind: 'manifestDesk',
    x: -6.8,
    z: 31.8,
    rotation: Math.PI,
    baseY: PT,
  },
  { id: 'tool-cabinet-rm103', kind: 'toolCabinet', x: 0.4, z: 27.6, rotation: 0, baseY: PT },
  { id: 'cart-rm104', kind: 'cart', x: 21.2, z: 27.7, rotation: Math.PI / 2, baseY: PT },
  { id: 'cart-gallery', kind: 'cart', x: -6.4, z: 21.9, rotation: Math.PI, baseY: 0 },
  { id: 'parts-rack', kind: 'partsRack', x: -7, z: 23.55, rotation: 0, baseY: 0 },
  { id: 'parts-rack-west', kind: 'partsRack', x: -25.4, z: 18.6, rotation: Math.PI / 2, baseY: 0 },
  { id: 'cart-west', kind: 'cart', x: -23.6, z: 16.4, rotation: 0, baseY: 0 },
  { id: 'cart-mid', kind: 'cart', x: 3.1, z: 4.4, rotation: 0, baseY: 0 },
  { id: 'roll-cradle', kind: 'rollCradle', x: 11, z: 31.8, rotation: 0, baseY: PT },
  { id: 'hose-reel-rm101', kind: 'hoseReel', x: -21.2, z: 32.3, rotation: 0, baseY: PT },
  { id: 'hose-reel-rm103', kind: 'hoseReel', x: 7.4, z: 27.3, rotation: Math.PI, baseY: PT },
  // With banks (B11) the air hoses stand by the gallery's posts, behind the middle two.
  ...(MILL_BANKS_ON
    ? ([
        { id: 'hose-reel-rm-102', kind: 'hoseReel', x: -8.9, z: 25.55 },
        { id: 'hose-reel-rm-103', kind: 'hoseReel', x: 2.2, z: 25.55 },
      ] as const)
    : []
  ).map((prop) => ({ ...prop, rotation: Math.PI / 2, baseY: 0 })),
  // With banks (B11) the milling spill kit stands under the gallery, by the post at x 0.
  MILL_BANKS_ON
    ? { id: 'spill-kit-milling', kind: 'spillKit', x: -1.1, z: 24.4, rotation: 0, baseY: 0 }
    : { id: 'spill-kit-milling', kind: 'spillKit', x: -1.2, z: 32.2, rotation: 0, baseY: PT },
  // Packing floor: the wrapper the staged pallets come off, a jack, bins and a
  // spill kit by the bagging line's feed.
  { id: 'pallet-wrapper', kind: 'palletWrapper', x: 15.9, z: -0.8, rotation: 0, baseY: 0 },
  {
    id: 'pallet-jack-packing',
    kind: 'palletJack',
    x: 13.4,
    z: 1.9,
    rotation: Math.PI / 2,
    baseY: 0,
  },
  { id: 'waste-bins-packing', kind: 'wasteBins', x: -14.2, z: 6.4, rotation: 0, baseY: 0 },
  { id: 'spill-kit-packing', kind: 'spillKit', x: -12.4, z: 6.4, rotation: 0, baseY: 0 },
  { id: 'cart-packing', kind: 'cart', x: -9.4, z: 8.4, rotation: 0, baseY: 0 },
  { id: 'pallet-jack-hold', kind: 'palletJack', x: -10.4, z: -1.6, rotation: 0, baseY: 0 },
  // The staging lane's jack, aligned neatly beside the pallet stack, and the line's spares rack
  // and a cart by the packers' walkway.
  { id: 'pallet-jack-lane', kind: 'palletJack', x: -8.0, z: 3.4, rotation: 0, baseY: 0 },
  { id: 'parts-rack-packing', kind: 'partsRack', x: -16.6, z: -3.4, rotation: 0, baseY: 0 },
  {
    id: 'manifest-desk-packing',
    kind: 'manifestDesk',
    x: -13.1,
    z: -2.1,
    rotation: 0,
    baseY: 0,
  },
  { id: 'cart-packing-west', kind: 'cart', x: -13.9, z: -0.15, rotation: 0, baseY: 0 },
  {
    id: 'wrap-dispenser-lane',
    kind: 'wrapDispenser',
    x: -11.4,
    z: 0.95,
    rotation: 0,
    baseY: 0,
  },
  { id: 'cart-packing-east', kind: 'cart', x: 5.4, z: -3.4, rotation: 0, baseY: 0 },
  /**
   * Motor-control centres. The milling floor's stands against the gallery's
   * north post row (post faces at z 24.98) between the posts at x -20 and
   * -10, under the cable tray, which its conduits rise into
   * (`HALL_MCC_CONDUITS`); the packing line's stands in the open band east of
   * the wrapper, its doors toward the packing camera.
   */
  { id: 'mcc-milling', kind: 'mcc', x: -15, z: 25.34, rotation: 0, baseY: 0 },
  { id: 'mcc-packing', kind: 'mcc', x: 19.6, z: 2.6, rotation: -Math.PI / 2, baseY: 0 },
]);

/** Points on the pad (or `on` another level) as (x, z), or (x, z, lift) where the hose leaves its drum. */
const onPad = (points: readonly (readonly [number, number, number?])[], on = PT): Vec3Tuple[] =>
  points.map(([x, z, lift = 0]) => [x, on + HOSE_RADIUS + lift, z]);

/** Air hoses paid out across the pad toward the mill they were last used on. */
export const HALL_HOSES: readonly HallHose[] = aroundTheMills([
  {
    id: 'hose-rm101',
    reel: 'hose-reel-rm101',
    radius: HOSE_RADIUS,
    points: onPad([
      [-21.2, 32.25, 0.15],
      [-21.05, 31.85],
      [-19.8, 31.3],
      [-18.2, 32.1],
      [-16.4, 31.4],
      [-14.6, 30.5],
      [-13, 30.3],
      [-12.25, 30.6],
    ]),
  },
  {
    id: 'hose-rm103',
    reel: 'hose-reel-rm103',
    radius: HOSE_RADIUS,
    points: onPad([
      [7.4, 27.35, 0.15],
      [7.55, 27.75],
      [8.3, 28.1],
      [9.6, 27.7],
      [10.6, 28.4],
      [9.4, 29.3],
      [7.6, 29.6],
      [6.3, 29.9],
    ]),
  },
  // With banks (B11): along the floor between the posts and the drain at the pad's foot.
  ...(MILL_BANKS_ON
    ? [
        {
          id: 'hose-rm-102',
          reel: 'hose-reel-rm-102',
          radius: HOSE_RADIUS,
          points: onPad(
            [
              [-8.85, 25.55, 0.15],
              [-8.4, 25.5],
              [-7.4, 25.25],
              [-6.3, 25.65],
              [-5.3, 25.3],
              [-4.5, 25.55],
            ],
            0
          ),
        },
        {
          id: 'hose-rm-103',
          reel: 'hose-reel-rm-103',
          radius: HOSE_RADIUS,
          points: onPad(
            [
              [2.25, 25.55, 0.15],
              [2.7, 25.6],
              [3.8, 25.75],
              [4.9, 25.25],
              [6.1, 25.6],
              [7, 25.35],
            ],
            0
          ),
        },
      ]
    : []),
]);

/** North face of the gallery's north post row (shafts 0.36 m deep about z 24.8). */
const GALLERY_NORTH_POST_FACE = SITE_LAYOUT.factory.zones.sifting + 4.8 + 0.18;

/**
 * Power to the milling floor: a ladder tray bracketed off the gallery's north
 * posts at 4.2 m, below the pipe-support beams (7.2 m) and the lift rack (5 m),
 * and a conduit down each post to a local isolator at hand height.
 */
export const HALL_CABLE_TRAYS: readonly HallCableTray[] = [
  {
    id: 'cable-tray-milling',
    fromX: -21,
    toX: 21,
    z: GALLERY_NORTH_POST_FACE + 0.42,
    y: 4.2,
    width: 0.45,
    railHeight: 0.1,
    bracketX: PROCESS_GALLERY_POST_X,
    postFaceZ: GALLERY_NORTH_POST_FACE,
  },
];

export const HALL_CONDUIT_DROPS: readonly HallConduitDrop[] = PROCESS_GALLERY_POST_X.map((x) => ({
  id: `conduit-post-${x}`,
  tray: 'cable-tray-milling',
  x,
  z: GALLERY_NORTH_POST_FACE + 0.025,
  radius: 0.025,
  bottomY: 1.75,
  topY: 4.2,
  isolator: { width: 0.3, height: 0.4, depth: 0.2 },
}));

/** The milling MCC's feeders: four conduits from its gland plate up into the tray. */
export const HALL_MCC_CONDUITS: readonly HallConduitBank[] = [
  {
    id: 'mcc-milling-conduits',
    panel: 'mcc-milling',
    tray: 'cable-tray-milling',
    xs: [-16.2, -15.6, -15, -14.4],
    z: GALLERY_NORTH_POST_FACE + 0.42,
    radius: 0.025,
    bottomY: HALL_PROP_SIZE.mcc.height,
    topY: 4.2,
  },
];

/**
 * The bare footprint each machine's dust ring keeps off: its installed base
 * plate grown 6 cm. A decal laid under the plate drew a ragged pale fringe up
 * the plate's foot (polygon offset over a 1 cm lift), and flour does not
 * settle under a machine that stands on it anyway.
 */
const DUST_HOLE_MARGIN = 0.06;
const plateHole = (scale: readonly number[], install: number) => ({
  halfX: (scale[0] * install) / 2 + DUST_HOLE_MARGIN,
  halfZ: (scale[2] * install) / 2 + DUST_HOLE_MARGIN,
});
const MILL_DUST_HOLE = MILL_BANKS_ON
  ? plateHole([MILL_BANK.plinth.length, 0, MILL_BANK.plinth.depth], 1)
  : plateHole(MILL_BASE_PLATE_SCALE, PROCESS_MACHINE_INSTALL_SCALE.rollerMill);
/**
 * A bank's flour lies along its doors, front and back, and stops short of the
 * belt wheels: shorter than its hole, the ring is two strips, and the end
 * bank's stay off the forklift aisle.
 */
const MILL_DUST_HALF_LENGTH = MILL_BANKS_ON ? 3.5 : MILL_DUST_HOLE.halfX + 1;
/** The drifts lie clear of the back of the plate, whichever is there. */
const MILL_DRIFT_BACK = MILL_BANKS_ON ? 2.05 : 1.9;
const PACKER_DUST_HOLE = plateHole(PACKER_BASE_PLATE_SCALE, PROCESS_MACHINE_INSTALL_SCALE.packer);

/** A ring about a metre wide round each mill's plate, thickest at its foot. */
const millDust = SITE_LAYOUT.machines.rollerMills.map(
  ({ id, position: [x, , z] }, i): HallDustPatch => ({
    id: `dust-${id}`,
    source: id,
    x,
    z,
    baseY: PT,
    width: 2 * MILL_DUST_HALF_LENGTH,
    depth: 2 * (MILL_DUST_HOLE.halfZ + 0.9),
    rotation: i % 2 ? Math.PI : 0,
    hole: MILL_DUST_HOLE,
  })
);
/** Under each plansifter, where its sieve-frame seals weep onto the floor. */
const sifterDust = SITE_LAYOUT.machines.sifters.map(
  ({ id, position: [x, , z] }, i): HallDustPatch => ({
    id: `dust-${id}`,
    source: id,
    x,
    z,
    baseY: 0,
    width: 4.6,
    depth: 4.6,
    rotation: i % 2 ? Math.PI / 2 : 0,
  })
);
/** Round each packer's plate, short of the quality and packer stops at z -8.8. */
const packerDust = SITE_LAYOUT.machines.packers.map(
  ({ id, position: [x, , z] }, i): HallDustPatch => ({
    id: `dust-${id}`,
    source: id,
    x,
    z,
    baseY: PT,
    width: 2 * (PACKER_DUST_HOLE.halfX + 0.8),
    depth: 2 * (PACKER_DUST_HOLE.halfZ + 0.9),
    rotation: i % 2 ? Math.PI : 0,
    hole: PACKER_DUST_HOLE,
  })
);

/** A drift off each mill's gallery-side corner, where the air hoses blow it. */
const millDrift = SITE_LAYOUT.machines.rollerMills.map(
  ({ id, position: [x, , z] }, i): HallDustPatch => ({
    id: `drift-${id}`,
    source: id,
    x: x + (i % 2 ? -1.9 : 1.9),
    z: z - MILL_DRIFT_BACK,
    baseY: PT,
    width: 2.6,
    depth: 1.6,
    rotation: i % 2 ? 0.2 : -0.2,
  })
);

export const HALL_DUST: readonly HallDustPatch[] = [
  ...millDust,
  ...millDrift,
  ...sifterDust,
  ...packerDust,
  // Spill where sacks are handled.
  {
    id: 'spill-sacks-west',
    source: 'sacks-west-4',
    x: -17.6,
    z: 12,
    baseY: 0,
    width: 1.6,
    depth: 1,
    rotation: 0.3,
  },
  {
    id: 'spill-sacks-east',
    source: 'sacks-east-3',
    x: 22.3,
    z: 12,
    baseY: 0,
    width: 1.2,
    depth: 0.9,
    rotation: -0.4,
  },
];

/** World-space box of one solid piece of dressing. */
export interface HallSolid {
  readonly id: string;
  /** Pieces in one group touch by design (a hose and its reel). */
  readonly group: string;
  /** Standing on the floor or a pad, as opposed to mounted overhead or on steel. */
  readonly onFloor: boolean;
  readonly baseY: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const placedBox = (
  item: Placed,
  halfX: number,
  halfZ: number,
  height: number,
  group = item.id
): HallSolid => {
  const c = Math.abs(Math.cos(item.rotation));
  const s = Math.abs(Math.sin(item.rotation));
  const hx = halfX * c + halfZ * s;
  const hz = halfX * s + halfZ * c;
  return {
    id: item.id,
    group,
    onFloor: true,
    baseY: item.baseY,
    minX: item.x - hx,
    maxX: item.x + hx,
    minY: item.baseY,
    maxY: item.baseY + height,
    minZ: item.z - hz,
    maxZ: item.z + hz,
  };
};

/** Every solid piece of the dressing as a world box (decals are not solids). */
export function hallDressingSolids(): HallSolid[] {
  const solids: HallSolid[] = [{ ...LIFT_WELL, group: LIFT_WELL.id, onFloor: true, baseY: 0 }];
  if (artOn('B20')) {
    for (const box of OLD_MILL_SOLIDS)
      solids.push({ ...box, group: 'old-mill', onFloor: true, baseY: 0 });
    solids.push({ ...OLD_MILL_OVERHEAD, group: 'old-mill', onFloor: false, baseY: 3.7 });
  }
  const pallet = HALL_PROP_SIZE.pallet;
  for (const stack of HALL_SACK_STACKS)
    solids.push(placedBox(stack, pallet.halfX, pallet.halfZ, pallet.height));
  for (const pile of HALL_PALLET_PILES)
    solids.push(placedBox(pile, pallet.halfX, pallet.halfZ, 0.17 * pile.count));
  for (const prop of HALL_PROPS) {
    const size = HALL_PROP_SIZE[prop.kind];
    solids.push(placedBox(prop, size.halfX, size.halfZ, size.height));
  }
  for (const hose of HALL_HOSES) {
    const xs = hose.points.map((p) => p[0]);
    const ys = hose.points.map((p) => p[1]);
    const zs = hose.points.map((p) => p[2]);
    const r = hose.radius;
    solids.push({
      id: hose.id,
      group: hose.reel,
      onFloor: true,
      baseY: Math.min(...ys) - r,
      minX: Math.min(...xs) - r,
      maxX: Math.max(...xs) + r,
      minY: Math.min(...ys) - r,
      maxY: Math.max(...ys) + r,
      minZ: Math.min(...zs) - r,
      maxZ: Math.max(...zs) + r,
    });
  }
  for (const tray of HALL_CABLE_TRAYS) {
    solids.push({
      id: tray.id,
      group: tray.id,
      onFloor: false,
      baseY: tray.y,
      minX: Math.min(tray.fromX, tray.toX),
      maxX: Math.max(tray.fromX, tray.toX),
      minY: tray.y - 0.1,
      maxY: tray.y + tray.railHeight + 0.02,
      minZ: tray.postFaceZ,
      maxZ: tray.z + tray.width / 2 + 0.03,
    });
  }
  for (const bank of HALL_MCC_CONDUITS) {
    solids.push({
      id: bank.id,
      group: bank.tray,
      onFloor: false,
      baseY: bank.bottomY,
      minX: Math.min(...bank.xs) - bank.radius,
      maxX: Math.max(...bank.xs) + bank.radius,
      minY: bank.bottomY,
      maxY: bank.topY,
      minZ: bank.z - bank.radius,
      maxZ: bank.z + bank.radius,
    });
  }
  for (const drop of HALL_CONDUIT_DROPS) {
    const box = drop.isolator;
    solids.push({
      id: drop.id,
      group: drop.tray,
      onFloor: false,
      baseY: drop.bottomY - box.height,
      minX: Math.min(drop.x - drop.radius, drop.x - box.width / 2),
      maxX: Math.max(drop.x + drop.radius, drop.x + box.width / 2),
      minY: drop.bottomY - box.height,
      maxY: drop.topY,
      minZ: drop.z - drop.radius,
      maxZ: drop.z - drop.radius + box.depth,
    });
  }
  return solids;
}
