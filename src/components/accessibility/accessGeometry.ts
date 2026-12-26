/**
 * Pure shapes for the access fittings, shared by AccessFittings.tsx and its
 * tests: no React, no materials.
 */
import { CROSSING_TACTILE_DEPTH } from '../../constants/accessibilityLayout';
import { LAKE_APPROACH_PATH } from '../../constants/publicRealmLayout';
import { STATION_MOUTH_WALK, VALLEY_ZEBRA } from '../../constants/valleyWalk';
import { artOn } from '../../runtime/artSwitches';
import { railwayRoadCrossing } from '../exterior/railwayRoadGeometry';

export type XZ = readonly [number, number];
/** The blister pads on the zebras' dropped kerbs: road edge back `CROSSING_TACTILE_DEPTH`. */
export function crossingTactilePads(): XZ[][] {
  const pads = sideRoadPads(LAKE_APPROACH_PATH);
  // ART E9: the valley walk's two zebras.
  return artOn('E9') ? [...pads, ...sideRoadPads(STATION_MOUTH_WALK), ...valleyRoadPads()] : pads;
}

/** One pad on each kerb of the valley road, as wide as its zebra. */
function valleyRoadPads(): XZ[][] {
  const { minX, maxX, z, halfWidth } = VALLEY_ZEBRA;
  return [
    [minX - CROSSING_TACTILE_DEPTH, minX],
    [maxX, maxX + CROSSING_TACTILE_DEPTH],
  ].map(([west, east]): XZ[] => [
    [west, z + halfWidth],
    [east, z + halfWidth],
    [east, z - halfWidth],
    [west, z - halfWidth],
  ]);
}

function sideRoadPads(path: Parameters<typeof railwayRoadCrossing>[0]): XZ[][] {
  const crossing = railwayRoadCrossing(path);
  return crossing.aprons.map((apron) => {
    // [setback corner, road-edge hit, ...edge, road-edge hit, setback corner]
    const a = apron[1],
      b = apron[apron.length - 2];
    const back = [apron[0][0] - a[0], apron[0][1] - a[1]];
    const length = Math.hypot(back[0], back[1]) || 1;
    const ux = (back[0] / length) * CROSSING_TACTILE_DEPTH,
      uz = (back[1] / length) * CROSSING_TACTILE_DEPTH;
    const quad: XZ[] = [a, b, [b[0] + ux, b[1] + uz], [a[0] + ux, a[1] + uz]];
    // Wind every pad to face up (+Y): the two aprons' `back` directions are
    // opposite, so one pad came out wound downward and rendered lit from below.
    return padNormalY(quad) < 0 ? quad.reverse() : quad;
  });
}

/** Y component of the normal of the pad's first triangle (positive faces up). */
export function padNormalY(quad: readonly XZ[]): number {
  const [p, q, r] = quad;
  return (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
}
