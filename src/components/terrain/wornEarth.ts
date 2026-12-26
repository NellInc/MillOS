import { MathUtils } from 'three';
import { smoothNoise } from '../../utils/textureGenerator';
import {
  lakeBankPoint,
  lakeBankRadii,
  lakeMarginAt,
  LAKE_SUNK,
} from '../exterior/organicLakeGeometry';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';

/**
 * Where the lawn wears through to earth (art E4).
 *
 * The site's DIRT regions are rectangles, and each was painted as one: square
 * brown slabs beside the roads, the yard and the line, ruled off from the
 * grass. The regions stay as they are (trees, kerbs, cover and relief read
 * their shapes). Only what is painted in them changes: earth lies against the
 * kerb it was worn from, gives out in tongues, and grass stands in it.
 */
const { smoothstep, lerp } = MathUtils;

/** Drift over about `metres`, -1 to 1. Offsets keep each use its own field. */
const drift = (x: number, z: number, metres: number, salt: number): number =>
  smoothNoise(x / metres + salt * 17.3, z / metres - salt * 9.7) * 2 - 1;

/**
 * Earth at a point of a DIRT region, 0 to 1 of the region's own strength.
 * `inside` is the signed distance to the region (negative within), `toHard`
 * the distance to the nearest road or yard (negative on it).
 */
export function wornEarthAt(x: number, z: number, inside: number, toHard: number): number {
  const bays = drift(x, z, 8.5, 1);
  const frays = drift(x, z, 2.7, 2);
  // Grass standing in the earth: islands of a metre or two.
  const islands = smoothstep(drift(x, z, 3.7, 3) * 0.5 + drift(x, z, 1.6, 4) * 0.5, -0.12, 0.42);
  // Worn off the road's edge: a strip of up to 3 m that pinches out in places.
  // finPaving: by the lorry yards and the valley road, which have a hard edge now, a
  // hand's width behind it and a step where feet cut the corner.
  const narrow = artOn('finPaving') && Math.abs(x) < 45 && Math.abs(z) > 88;
  const strip = narrow ? 0.87 + bays * 0.8 + frays * 0.45 : 0.9 + bays * 1.6 + frays * 0.7;
  const byRoad = narrow
    ? 1 - smoothstep(toHard, strip - 0.2, strip + 0.4)
    : 1 - smoothstep(toHard, strip - 0.8, strip + 0.9);
  // Out in the open (field entries, the line's cess): the region's own shape,
  // its edge wandering a couple of metres in and only a little out.
  const own = 1 - smoothstep(inside + 2.8 + bays * 2.9 + frays * 1.5, -1.1, 1.1);
  const open = smoothstep(toHard, 9, 13);
  // Nothing on the paving: its kerb and its own marks are drawn there.
  return lerp(byRoad, own, open) * (1 - 0.8 * islands) * smoothstep(toHard, -0.6, 0);
}

const [lakeX, , lakeZ] = SITE_LAYOUT.exteriorFeatures.lake.position;

/**
 * Bare earth on the sunk lake's bank, 0 to 1: a thin wet line where the turf
 * comes to the water, a beach where `lakeMarginAt` leaves the shore open.
 */
export function lakeEdgeEarthAt(x: number, z: number): number {
  if (!LAKE_SUNK || Math.abs(x - lakeX) > 25 || Math.abs(z - lakeZ) > 20) return 0;
  const { water, shore } = lakeBankRadii;
  const px = x - lakeX;
  const py = lakeZ - z;
  const angle = Math.atan2(py / water[1], px / water[0]);
  const from = Math.hypot(...lakeBankPoint(angle, 0, water, shore));
  const to = Math.hypot(...lakeBankPoint(angle, 1, water, shore));
  const up = (Math.hypot(px, py) - from) / (to - from);
  const reach = 0.1 + 0.62 * lakeMarginAt(angle) + 0.16 * drift(x, z, 2.2, 5);
  return 0.92 * (1 - smoothstep(up, reach - 0.18, reach + 0.3));
}
