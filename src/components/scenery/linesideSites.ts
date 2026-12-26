import { RAILWAY_LEVELS, stationGrade } from '../../constants/railwayLayout';
import { END_NOTICES } from '../../constants/stationEndsLayout';

type V3 = [number, number, number];

/**
 * Where the lineside things at the station's ends stand. They were set out when
 * the ramps were 8 m long; the ramps are 22 m now, so the board, the posts, the
 * lantern, the flower beds and the picnic table came to stand up to 0.7 m deep
 * in the paving. `fenced` (endStation): on the grass beside the flags, at its height.
 */
export function linesideSites(fenced: boolean) {
  const G = RAILWAY_LEVELS.ground;
  const on = (x: number, z: number): V3 => [x, stationGrade(z) ?? G, z];
  const sign = (id: (typeof END_NOTICES)[number]['id'], proud: number): V3 | null => {
    const n = END_NOTICES.find((notice) => notice.id === id);
    if (!fenced || !n) return null;
    return [n.x + n.facing * proud, (stationGrade(n.z) ?? G) + n.rise, n.z];
  };
  // The lettering stands off its board by itself in the danger notice's own frame.
  const look = (id: 'look-west' | 'look-east'): V3 | null => {
    const at = sign(id, 0.09);
    return at && [at[0], at[1] - 0.06, at[2]];
  };
  return {
    fenced,
    whistle: (fenced ? [153.1, G, -12.7] : [152.9, G, -2.35]) as V3,
    mile: fenced ? on(149.9, 0.4) : ([152.05, G, -1.05] as V3),
    verge: fenced ? on(147.2, -2.5) : ([149.2, G, -1.8] as V3),
    // Halfway between two posts of the fence, and a good step from both.
    lamp: fenced ? on(149, -2.5) : ([151.2, G, 0.45] as V3),
    lookWest: look('look-west'),
    lookEast: look('look-east'),
    danger: sign('danger', -0.03),
    // Clear of the south lantern (149.85, 96.55), which seen from the platform stood in it.
    cabinet: (fenced ? [148.6, 100.6] : [150.1, 98.15]) as [number, number],
    southMile: (fenced ? [149.9, 101.6] : [152.45, 98.55]) as [number, number],
    rockery: (fenced ? [147.4, 94.2] : [148.85, 99.35]) as [number, number],
    table: fenced ? on(144.4, 99) : ([145, 0, 105] as V3),
  };
}
