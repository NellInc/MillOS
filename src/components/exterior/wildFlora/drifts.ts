/**
 * Where the wild plants and bank stones of E15 stand.
 *
 * They keep to the places the baked cards had, so they are clear of paths,
 * water, crops and people. Where one card stood, a drift stands: some big
 * plants close together, smaller ones round them, all of a kind.
 */
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { treeSeed } from '../../scenery/treeForms';
import { sampleTerrainGroundHeight } from '../../terrain/splatMapGenerator';
import type { WildKind } from './plantShapes';

type Seed = readonly [number, number, number];
export interface Anchor {
  readonly position: Seed;
  readonly scale: Seed;
}
export interface WildPlacement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly size: number;
  readonly yaw: number;
  /** Radians off the vertical, toward `yaw`. */
  readonly tilt: number;
}

interface DriftSpec {
  /** Fewest and most plants. */
  readonly count: readonly [number, number];
  /** Half the drift's length and width, metres. */
  readonly spread: readonly [number, number];
  /** Two plants stand no nearer than this. */
  readonly apart: number;
  /** Ground the plant must have clear about it. */
  readonly clear: number;
  readonly size: readonly [number, number];
}
export const DRIFTS: Record<WildKind, DriftSpec> = {
  fern: { count: [4, 8], spread: [2.0, 1.1], apart: 0.62, clear: 0.55, size: [0.8, 1.2] },
  iris: { count: [5, 9], spread: [1.5, 0.6], apart: 0.36, clear: 0.4, size: [0.82, 1.15] },
  loosestrife: { count: [4, 7], spread: [1.3, 0.6], apart: 0.4, clear: 0.4, size: [0.8, 1.15] },
  fleabane: { count: [5, 9], spread: [1.2, 0.7], apart: 0.33, clear: 0.35, size: [0.8, 1.25] },
  harebell: { count: [6, 11], spread: [1.1, 0.7], apart: 0.2, clear: 0.35, size: [0.85, 1.35] },
};

/** Whether the ground is free for `radius` metres about a place. */
export type Clear = (x: number, z: number, radius: number) => boolean;

/** The seats and the spyglass by the lake that no list of the site holds: x, z and room, metres. */
const LAKE_FURNITURE = [
  [128.2, 135.7, 1.5],
  [140.5, 126.1, 1.5],
  [139.85, 124.05, 0.8],
] as const;
export const clearOfFurniture: Clear = (x, z, radius) =>
  LAKE_FURNITURE.every(([fx, fz, room]) => Math.hypot(x - fx, z - fz) >= room + radius * 0.5);

const groundAt = (x: number, z: number, segments: number) =>
  SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);

export function growDrifts(
  kind: WildKind,
  anchors: readonly Anchor[],
  segments: number,
  clear: Clear
): WildPlacement[] {
  const { count, spread, apart, clear: room, size } = DRIFTS[kind];
  const out: WildPlacement[] = [];
  for (const { position } of anchors) {
    const [ax, , az] = position;
    const lie = treeSeed(position, 31) * Math.PI;
    const n = Math.round(count[0] + treeSeed(position, 32) * (count[1] - count[0]));
    const from = out.length;
    // More tries than plants: where a path or a neighbour is in the way, none grows.
    for (let i = 0; i < n * 3 && out.length - from < n; i++) {
      const seed: Seed = [ax + i * 1.37, 0, az - i * 0.83];
      const far = i === 0 ? 0 : Math.sqrt(treeSeed(seed, 33));
      const turn = treeSeed(seed, 34) * Math.PI * 2;
      const u = Math.cos(turn) * far * spread[0],
        v = Math.sin(turn) * far * spread[1];
      const x = ax + u * Math.cos(lie) - v * Math.sin(lie),
        z = az + u * Math.sin(lie) + v * Math.cos(lie);
      let free = true;
      for (let k = from; k < out.length && free; k++)
        free = Math.hypot(out[k].x - x, out[k].z - z) >= apart;
      if (!free || !clearOfFurniture(x, z, room) || (i > 0 && !clear(x, z, room))) continue;
      out.push({
        x,
        y: groundAt(x, z, segments) - 0.015,
        z,
        size: (size[0] + treeSeed(seed, 35) * (size[1] - size[0])) * (1.08 - 0.34 * far),
        yaw: treeSeed(seed, 36) * Math.PI * 2,
        tilt: treeSeed(seed, 37) * 0.09,
      });
    }
  }
  return out;
}

/** Single plants, as somebody set them: the yard's beds (D20). */
export const setOut = (anchors: readonly Anchor[]): WildPlacement[] =>
  anchors.map(({ position, scale }) => ({
    x: position[0],
    y: position[1],
    z: position[2],
    size: scale[0],
    yaw: treeSeed(position, 36) * Math.PI * 2,
    tilt: 0.03,
  }));

/** A stone where each basalt lay, and a few lesser ones the bank has let go beside it. */
export function layStones(
  anchors: readonly Anchor[],
  segments: number,
  clear: Clear
): WildPlacement[] {
  const out: WildPlacement[] = [];
  for (const { position, scale } of anchors) {
    const [ax, , az] = position;
    const size = 0.52 + scale[0] * 0.3;
    const lay = (x: number, z: number, own: number, seed: Seed) =>
      out.push({
        x,
        // Seated on the lowest ground under it, so a slope never shows its foot.
        y: Math.min(
          ...[0, 1, 2, 3, 4].map((k) =>
            groundAt(
              x + (k ? Math.cos(k * 1.57) * own * 0.4 : 0),
              z + (k ? Math.sin(k * 1.57) * own * 0.4 : 0),
              segments
            )
          )
        ),
        z,
        size: own,
        yaw: treeSeed(seed, 42) * Math.PI * 2,
        tilt: treeSeed(seed, 43) * 0.22,
      });
    lay(ax, az, size, position);
    const more = Math.round(treeSeed(position, 41) * 3);
    let turn = treeSeed(position, 44) * 6.28;
    for (let i = 0; i < more; i++) {
      const seed: Seed = [ax + i * 2.3, 0, az + i * 1.1];
      const own = size * (0.28 + treeSeed(seed, 45) * 0.3);
      turn += 0.9 + treeSeed(seed, 46) * 1.4;
      const reach = size * 0.55 + own * (0.6 + treeSeed(seed, 47) * 0.8);
      const x = ax + Math.cos(turn) * reach,
        z = az + Math.sin(turn) * reach;
      if (clear(x, z, own * 0.7)) lay(x, z, own, seed);
    }
  }
  return out;
}
