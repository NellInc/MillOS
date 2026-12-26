import { artOn } from '../../runtime/artSwitches';

/**
 * Where the front yard's two western masts stand, x and z in the dock's own frame
 * (world z less 50).
 *
 * They stood either side of the gate, and seen from the main view one cut through
 * the tanker's bay and the lettering while the other's head hung in the foreground.
 * Now one stands inside the front fence, by the planted strip, and one by the
 * gatehouse. Both keep their height, so the yard is lit from as high as before.
 */
export const WEST_MASTS: readonly (readonly [x: number, z: number])[] = artOn('endView')
  ? [
      [-38.5, 34],
      [-30.4, 66],
    ]
  : // ART endView: goes when endView is on for good.
    [
      [-30, 35],
      [-30, 55],
    ];
