/**
 * What grows in the yard's planted strips besides their trees (art entry D20):
 * ferns in the shade of the trunks, and drifts of the valley's own flowers
 * between them. They join the instanced plants `ProcFloraDressing.tsx` already
 * draws (six triangles each), so the strips cost no draw of their own.
 */
import { artOn } from '../../runtime/artSwitches';
import type { MillOSProcFloraLayout, ProcFloraPlacement } from '../exterior/ProcFloraDressing';
import { treeSeed } from '../scenery/treeForms';
import { YARD_BEDS, bedSoilHeight, type YardBed } from './yardGroundLayout';

type StripPlant = 'ptgLadyFern' | 'ptgOxeyeDaisy' | 'ptgCommonYarrow' | 'ptgCornflower';

/** Flowers a bed may carry, taken in turn so neighbouring beds differ. */
const DRIFTS: readonly StripPlant[] = ['ptgOxeyeDaisy', 'ptgCommonYarrow', 'ptgCornflower'];
/** Metres kept from the kerb's outer face, so no leaf hangs over the yard. */
const EDGE = 0.55;
/** Plants per square metre of drift at full density. */
const DRIFT_DENSITY = 4.4;

const plant = (
  bed: YardBed,
  x: number,
  z: number,
  size: number,
  channel: number
): ProcFloraPlacement => {
  const seed = [x, 0, z] as const;
  const value = (offset: number) => treeSeed(seed, channel + offset);
  const s = size * (0.82 + value(1) * 0.36);
  const light = 0.96 + value(2) * 0.08;
  return {
    position: [x, bedSoilHeight(bed, x, z) - 0.03, z],
    scale: [s, s * (0.92 + value(3) * 0.16), s],
    scaleY: 0.92 + value(3) * 0.16,
    yaw: value(4) * Math.PI * 2,
    tint: [light, light * (0.98 + value(5) * 0.03), light * 0.98],
  };
};

/** The strips' plants, by kind, at a vegetation density from 0 to 1. */
export function yardStripPlants(density: number): Record<StripPlant, ProcFloraPlacement[]> {
  const plants: Record<StripPlant, ProcFloraPlacement[]> = {
    ptgLadyFern: [],
    ptgOxeyeDaisy: [],
    ptgCommonYarrow: [],
    ptgCornflower: [],
  };
  YARD_BEDS.forEach((bed, index) => {
    const alongX = bed.maxX - bed.minX > bed.maxZ - bed.minZ;
    const [from, to] = alongX ? [bed.minX, bed.maxX] : [bed.minZ, bed.maxZ];
    const [side0, side1] = alongX ? [bed.minZ, bed.maxZ] : [bed.minX, bed.maxX];
    const put = (kind: StripPlant, along: number, across: number, size: number, n: number) => {
      const a = Math.max(from + EDGE, Math.min(to - EDGE, along));
      const c = Math.max(side0 + EDGE, Math.min(side1 - EDGE, across));
      plants[kind].push(plant(bed, alongX ? a : c, alongX ? c : a, size, 700 + n));
    };
    // Ferns: three to five round each trunk, never on it.
    bed.trees.forEach(({ at: [tx, tz] }, t) => {
      const count = Math.round((3 + (t % 3)) * density);
      for (let k = 0; k < count; k += 1) {
        const angle = (k / count + treeSeed([tx, 0, tz], 31 + k) * 0.14) * Math.PI * 2;
        const reach = 0.62 + treeSeed([tx, 0, tz], 41 + k) * 0.45;
        const [along, across] = alongX ? [tx, tz] : [tz, tx];
        put(
          'ptgLadyFern',
          along + Math.cos(angle) * reach,
          across + Math.sin(angle) * reach,
          0.74,
          k
        );
      }
    });
    // Drifts: loose ovals of one flower, thinning outward, one every four metres.
    const drifts = bed.drifts ?? Math.max(1, Math.round((to - from) / 4));
    for (let d = 0; d < drifts; d += 1) {
      const seed = [from + d * 4.1, 0, side0 + index * 7.3] as const;
      const kind = DRIFTS[(index + d + Math.floor(treeSeed(seed, 51) * 2)) % DRIFTS.length];
      const middle = from + ((d + 0.3 + treeSeed(seed, 52) * 0.4) / drifts) * (to - from);
      const line = side0 + (0.32 + treeSeed(seed, 53) * 0.36) * (side1 - side0);
      const half = 1 + treeSeed(seed, 54) * 0.7;
      const count = Math.round(Math.PI * half * 0.8 * DRIFT_DENSITY * density);
      for (let k = 0; k < count; k += 1) {
        const angle = k * 2.39996 + treeSeed(seed, 60 + k) * 0.9;
        const reach = Math.sqrt((k + 0.4) / count);
        put(
          kind,
          middle + Math.cos(angle) * reach * half,
          line + Math.sin(angle) * reach * 0.8,
          0.84,
          k + d * 40
        );
      }
    }
  });
  return plants;
}

/** The valley's plants with the yard strips' added; the same object with D20 off. */
export function withYardStrips(
  layout: MillOSProcFloraLayout,
  density: number
): MillOSProcFloraLayout {
  if (!artOn('D20')) return layout;
  const strips = yardStripPlants(density);
  const joined = { ...layout };
  for (const kind of Object.keys(strips) as StripPlant[])
    joined[kind] = [...layout[kind], ...strips[kind]];
  return joined;
}
