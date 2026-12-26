/**
 * THE BIRDS OF THE HOUR (art E12): one flock at a time, each with a part of the
 * day of its own. At seven the rooks leave the church's trees for the fields, at
 * noon a red kite turns over the yard, and as the sun goes down the starlings
 * gather, pour about the sky and drop into the lake's reeds.
 *
 * The hour says where a flock has got to and the render clock how it turns there,
 * so nothing here is remembered between frames.
 */
import * as THREE from 'three';
import { LAKE_BASIN } from '../terrain/lakeBasin';

export type FlockKind = 'rooks' | 'kite' | 'starlings';
export interface FlockLook {
  readonly birds: number;
  /** Triangles a bird: a starling in a cloud of them is a dart and two wings. */
  readonly faces: number;
  /** Half a wing-span, m. */
  readonly wing: number;
  /** Wing-beats a second, how deep, and the share of the time they are held out. */
  readonly beat: number;
  readonly depth: number;
  readonly glide: number;
  /** How far the flock reaches along its way, up and across, m. */
  readonly spread: readonly [number, number, number];
  /** 1 for birds that turn as one body. */
  readonly pour: number;
  readonly ink: string;
}
export const FLOCKS: Record<FlockKind, FlockLook> = {
  rooks: {
    birds: 52,
    faces: 12,
    wing: 0.5,
    beat: 2.3,
    depth: 0.42,
    glide: 0.15,
    spread: [30, 4.5, 11],
    pour: 0,
    ink: '#17171d',
  },
  kite: {
    birds: 1,
    faces: 12,
    wing: 0.95,
    beat: 0.7,
    depth: 0.16,
    glide: 0.85,
    spread: [0, 0, 0],
    pour: 0,
    ink: '#8a4a2a',
  },
  starlings: {
    birds: 2400,
    faces: 6,
    wing: 0.2,
    beat: 7,
    depth: 0.5,
    glide: 0.2,
    spread: [11, 7, 9],
    pour: 1,
    ink: '#1b1920',
  },
};
export const MOST_BIRDS = 2400;

export interface FlockNow {
  kind: FlockKind | null;
  /** 0 to 1: how much of the flock is there. */
  share: number;
  /** How far it is drawn together, 1 at its widest. */
  loose: number;
  readonly centre: THREE.Vector3;
}
export const createFlockNow = (): FlockNow => ({
  kind: null,
  share: 0,
  loose: 1,
  centre: new THREE.Vector3(),
});

const smoothstep = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

const ROOKS = { from: 6.95, to: 7.5 } as const;
const KITE = { from: 11.9, to: 14.2 } as const;
const STARLINGS = { from: 17.3, gathered: 17.5, falling: 18.42, to: 18.62 } as const;
/** Where the starlings roost: the reeds on the lake's far shore. */
const ROOST = [LAKE_BASIN.x - LAKE_BASIN.radiusX * 0.8, 1.2, LAKE_BASIN.z + 6] as const;

/** The flock of this hour, `time` render seconds into its turning. `kind` is null when the sky is empty. */
export function sampleFlock(hour: number, time: number, out: FlockNow): FlockNow {
  out.kind = null;
  out.share = 0;
  out.loose = 1;
  if (hour > ROOKS.from && hour < ROOKS.to) {
    const p = (hour - ROOKS.from) / (ROOKS.to - ROOKS.from);
    out.kind = 'rooks';
    out.share = smoothstep(p, 0, 0.06) * (1 - smoothstep(p, 0.92, 1));
    out.centre.set(
      lerp(-205, 270, p),
      9 + 34 * smoothstep(p, 0, 0.42) + 2 * Math.sin(p * 21),
      lerp(-46, -8, p) + 15 * Math.sin(p * 5.2)
    );
  } else if (hour > KITE.from && hour < KITE.to) {
    const p = (hour - KITE.from) / (KITE.to - KITE.from);
    // It comes in high from the west and goes the same way.
    const away = 1 - smoothstep(p, 0, 0.12) + smoothstep(p, 0.88, 1);
    const turn = time * 0.4;
    const wide = 15 + 3 * Math.sin(time * 0.07);
    out.kind = 'kite';
    out.share = 1 - smoothstep(away, 0.9, 1);
    out.centre.set(
      8 + 16 * Math.sin(time * 0.031) + wide * Math.cos(turn) - 260 * away,
      38 + 3 * Math.sin(time * 0.09) + 45 * away,
      82 + 9 * Math.cos(time * 0.027) + wide * Math.sin(turn) - 60 * away
    );
  } else if (hour > STARLINGS.from && hour < STARLINGS.to) {
    const come = smoothstep(hour, STARLINGS.from, STARLINGS.gathered);
    const fall = smoothstep(hour, STARLINGS.falling, STARLINGS.to);
    out.kind = 'starlings';
    out.share = smoothstep(hour, STARLINGS.from, STARLINGS.from + 0.06);
    out.share *= 1 - smoothstep(fall, 0.86, 1);
    out.loose = lerp(1, 0.24, fall);
    out.centre.set(
      lerp(72 + 28 * Math.sin(time * 0.113) + 8 * Math.sin(time * 0.29 + 1), ROOST[0], fall) +
        (1 - come) * 230,
      lerp(49 + 5 * Math.sin(time * 0.171) + 2 * Math.sin(time * 0.41), ROOST[1], fall ** 1.5) +
        (1 - come) * 10,
      lerp(58 + 18 * Math.sin(time * 0.137 + 0.8) + 6 * Math.cos(time * 0.33), ROOST[2], fall) -
        (1 - come) * 90
    );
  }
  return out;
}
