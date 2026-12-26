/**
 * THE MARKED WALKS THROUGH THE HALL (A24).
 *
 * The gold path and its arrow were drawn before the floor filled up: they ran
 * through the sack bays, the palletiser and the pallets waiting by the dock,
 * and nobody noticed because the walker went through them too. Now that these
 * things stop a player, the walks go round them.
 *
 * Only corners, in metres on the floor. `walkDirections.ts` and
 * `palletGuide.ts` put them into the walk's network.
 *
 * Working if a body of 0.8 m can follow every one of them both ways without
 * touching anything (`hallWalkingWays.test.ts`).
 */
import { artOn } from '../runtime/artSwitches';
import { LIFT_X } from './galleryLayout';
import { MILL_BANKS_ON } from './millBank';
import type { RealmPoint } from './publicRealmLayout';

const CLEAR = artOn('A24');
// ART B2: the -17 of each pair below goes when B2 is on for good.
/** The sack lift and its arm stand where the old walk turned at the belt's end. */
const SACK_ARM = artOn('B2');
/**
 * Along the dock wall, beside the shipping forklift's lane (z 42), which the front walk
 * used to lie in from end to end: people keep to the wall, and cross only its spur to
 * the dock. The welcomer has walked this line since C16.
 */
const BY_THE_WALL = 43.35;
const ASIDE = CLEAR && artOn('endCars');
type Walk = readonly RealmPoint[];
type Runs = readonly (readonly [RealmPoint, RealmPoint])[];

/** Along the front of the mills, where their screens are read. */
const FRONT = 33;
/** Between the sack bays and the gallery's posts. */
const CROSS = 13.5;
/** Between the staff rooms and the end of the packing line. */
const ROOMS = -24;
/** West of the belt's end and the vacuum beside it. */
const WEST = -22;

/** From the front of the mills back to the lift's own approach. With banks of
 * three the only way through is between two of them. */
const TO_THE_LIFT: Walk = [
  ...(MILL_BANKS_ON
    ? ([
        [WEST, FRONT],
        [-17, FRONT],
        [-17, 27],
        [-18.75, 27],
        [-18.75, CROSS],
      ] as const)
    : ([
        [-17, FRONT],
        [WEST, FRONT],
        [-20.2, FRONT],
        [-20.2, 29.5],
        [-21.2, 29.5],
        [-21.2, CROSS],
      ] as const)),
  [-2, CROSS],
  [13.63, CROSS],
  [13.63, 10],
  [LIFT_X, 10],
];

// ART A24: the second of each pair goes when A24 is on for good
export const HALL_WALKS: Readonly<
  Record<'front' | 'lift' | 'millAisle' | 'packing' | 'accessibleWc', Walk>
> = {
  /** From the shift gate to the first mill, round the pallets staged for the dock. */
  front: ASIDE
    ? [
        [37, BY_THE_WALL],
        [-19, BY_THE_WALL],
        [WEST, 41],
        [WEST, FRONT],
        [-24, FRONT],
      ]
    : // ART endCars: the lane's own line goes when endCars is on for good
      CLEAR
      ? [
          [10, 42],
          [10, 40.65],
          [4.5, 40.65],
          [4.5, 42],
          [WEST, 42],
          [WEST, FRONT],
          [-24, FRONT],
        ]
      : [
          ...((SACK_ARM
            ? [
                [WEST, 42],
                [WEST, FRONT],
                // Back east as well: the walk to the lift leaves from there.
                [-17, FRONT],
              ]
            : [
                [-17, 42],
                [-17, FRONT],
              ]) as Walk),
          [-24, FRONT],
        ],
  lift: CLEAR
    ? TO_THE_LIFT
    : MILL_BANKS_ON
      ? [
          [-17, FRONT],
          [-17, 27],
          [-21, 27],
          [-21, 10],
          [LIFT_X, 10],
        ]
      : [
          [-21, FRONT],
          [-21, 10],
          [LIFT_X, 10],
        ],
  /** Beside the lift and up to the mills' front, east of the carton rack. */
  millAisle: CLEAR
    ? [
        ...((MILL_BANKS_ON
          ? [
              [11, FRONT],
              [11, 26.5],
              [15, 26.5],
            ]
          : [[15, FRONT]]) as Walk),
        [15, 15.6],
        [13.63, 15.6],
        [13.63, 10],
      ]
    : MILL_BANKS_ON
      ? [
          [11, FRONT],
          [11, 26.5],
          [13.63, 26.5],
          [13.63, 10],
        ]
      : [
          [13.63, FRONT],
          [13.63, 10],
        ],
  /** Down the one clear aisle through the stores, then along the packers both ways. */
  packing: CLEAR
    ? [
        [-2, CROSS],
        [-2, -9],
        [8, -9],
        [-8, -9],
      ]
    : [
        [8, 10],
        [8, -9],
        [-8, -9],
      ],
  /** To the front of the accessible WC's door; the door's own points follow. */
  accessibleWc: CLEAR
    ? [
        [-37, -20],
        [-37, ROOMS],
        [-19.5, ROOMS],
      ]
    : [
        [-37, -20],
        [-19.5, -20],
      ],
};

/** Where the way west to the village leaves the front walk, and where a load is seen into its lorry. */
export const FRONT_WALK = ASIDE
  ? ({ west: [WEST, 41], dock: [4.5, BY_THE_WALL] } as const)
  : ({ west: [-17, 42], dock: [4.5, 42] } as const);

/** The same for somebody following a pallet: where they stand, how they get
 * there, and where they may meet a forklift on the move. */
export const PALLET_WALKS: {
  readonly collection: RealmPoint;
  readonly packingStore: RealmPoint;
  readonly paths: readonly Walk[];
  readonly watching: Runs;
} = CLEAR
  ? {
      collection: [WEST, 40],
      packingStore: [-23.5, ROOMS],
      paths: [
        [
          [37, -42],
          [4.5, -42],
          [4.5, ROOMS],
          [-23.5, ROOMS],
        ],
        [
          [4.5, ROOMS],
          [22.3, ROOMS],
          [22.3, -20],
        ],
        [
          [4.5, -38],
          [-23.5, -38],
        ],
        // Along the west wall, and round the fire point on it.
        [
          [-37, -20],
          [-39, -20],
          [-39, -28.5],
          [-38.2, -28.5],
          [-38.2, -31.5],
          [-39, -31.5],
          [-39, -42],
        ],
      ],
      watching: [
        ...((ASIDE
          ? [
              [
                [37, BY_THE_WALL],
                [4.5, BY_THE_WALL],
              ],
            ]
          : [
              [
                [37, 42],
                [10, 42],
              ],
              [
                [4.5, 42],
                [4.5, 40.65],
              ],
            ]) as Runs),
        [
          [WEST, 40],
          [WEST, FRONT],
        ],
        [
          [37, 42],
          [37, -42],
        ],
        [
          [37, -42],
          [4.5, -42],
        ],
        [
          [4.5, -42],
          [4.5, ROOMS],
        ],
        [
          [22.3, ROOMS],
          [-23.5, ROOMS],
        ],
        [
          [4.5, -38],
          [-23.5, -38],
        ],
        [
          [-39, -20],
          [-39, -28.5],
        ],
        [
          [-39, -31.5],
          [-39, -42],
        ],
      ],
    }
  : {
      collection: SACK_ARM ? [WEST, 40] : [-17, 38],
      packingStore: [-23.5, -20],
      paths: [
        [
          [37, -42],
          [4.5, -42],
          [4.5, ROOMS],
          [-19.5, ROOMS],
          [-19.5, -20],
        ],
        [
          [4.5, ROOMS],
          [22.3, ROOMS],
          [22.3, -20],
        ],
        [
          [4.5, -38],
          [-23.5, -38],
        ],
        [
          [-37, -20],
          [-39, -20],
          [-39, -42],
        ],
      ],
      watching: [
        [
          [37, 42],
          [4.5, 42],
        ],
        SACK_ARM
          ? [
              [WEST, 40],
              [WEST, FRONT],
            ]
          : [
              [-17, 38],
              [-17, FRONT],
            ],
        [
          [37, 42],
          [37, -42],
        ],
        [
          [37, -42],
          [4.5, -42],
        ],
        [
          [4.5, -42],
          [4.5, ROOMS],
        ],
        [
          [22.3, ROOMS],
          [-19.5, ROOMS],
        ],
        [
          [4.5, -38],
          [-23.5, -38],
        ],
        [
          [-39, -20],
          [-39, -42],
        ],
      ],
    };
