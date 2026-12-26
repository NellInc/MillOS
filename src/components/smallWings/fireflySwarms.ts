/**
 * Where the fireflies gather (art entry G9): the reeds and kerbs of the four ponds and the
 * river below the lookout. Each has its own place for good, drawn from a seed. No three.js.
 */
import { SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { RIVER_LOOKOUT } from '../../constants/stepFreePaths';
import { chance } from '../birds/birdAir';
import { LAKE_BASIN } from '../terrain/lakeBasin';

export interface Swarm {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Level of the water, and half the length and breadth of it that mirrors them; 0 for none. */
  readonly water: number;
  readonly mirror: readonly [x: number, z: number];
  /** Metres from the middle to the farthest of them. */
  readonly reach: number;
  /** x, y, z and a number of its own from 0 to 1, for each. */
  readonly flies: Float32Array;
}

/** Seconds from one glow to the next. A whole number of them make an hour of the clock. */
export const BLINK = 3;

interface Edge {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly water: number;
  readonly mirror: readonly [number, number];
  readonly count: number;
  /**
   * The water's edge, half its length and breadth, and how far to either side they stray:
   * a step or two, for spread over the open water they read as stars and not as life in the reeds.
   */
  readonly round: readonly [number, number];
  readonly inward: number;
  readonly outward: number;
  readonly low: number;
  readonly high: number;
  /** Part of the way round, in radians, if not all of it. */
  readonly arc?: readonly [from: number, to: number];
}

function gather(edge: Edge, salt: number): Swarm {
  const flies = new Float32Array(edge.count * 4);
  const [from, to] = edge.arc ?? [0, Math.PI * 2];
  // Thick in a few places and thin between them, as reeds are.
  const knots = 3 + Math.round(edge.count / 14);
  for (let i = 0; i < edge.count; i++) {
    const n = i + salt * 1000;
    const knot = Math.floor(chance(n, 1) * knots);
    const own = (knot + 0.5 + 0.7 * (chance(knot + salt * 50, 2) - 0.5)) / knots;
    const spread = ((chance(n, 3) + chance(n, 4) - 1) * 1.1) / knots;
    const loose = chance(n, 5) < 0.16;
    let share = loose ? chance(n, 6) : own + spread;
    share -= edge.arc ? 0 : Math.floor(share);
    const a = from + (to - from) * Math.min(1, Math.max(0, share));
    const off = chance(n, 7) ** 1.3;
    const out = chance(n, 8) < 0.62 ? -off * edge.inward : off * edge.outward;
    flies[i * 4] = edge.x + Math.cos(a) * (edge.round[0] + out);
    // Most of them low, over the water and the grass; one now and then as high as a face.
    flies[i * 4 + 1] = edge.water + edge.low + (edge.high - edge.low) * chance(n, 9) ** 2;
    flies[i * 4 + 2] = edge.z + Math.sin(a) * (edge.round[1] + out);
    flies[i * 4 + 3] = chance(n, 10);
  }
  return {
    id: edge.id,
    x: edge.x,
    z: edge.z,
    water: edge.water,
    mirror: edge.mirror,
    reach: Math.max(...edge.round) + edge.outward,
    flies,
  };
}

const [front, east] = SITE_LAYOUT.exteriorFeatures.ponds;
const duckPond = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [20, 0, 25]);
const { bench, north } = RIVER_LOOKOUT;

export const EDGES: readonly Edge[] = [
  ...[front, east].map(({ position: [x, , z], radius }, i) => ({
    id: i ? 'east-pond' : 'front-pond',
    x,
    z,
    water: 0.15,
    mirror: [radius * 0.96, radius * 0.96] as const,
    count: i ? 60 : 120,
    round: [radius, radius] as const,
    inward: 2.2,
    outward: 1.8,
    low: 0.22,
    high: 1.75,
  })),
  {
    id: 'lake',
    x: LAKE_BASIN.x,
    z: LAKE_BASIN.z,
    water: LAKE_BASIN.waterLevel,
    mirror: [LAKE_BASIN.radiusX * 0.95, LAKE_BASIN.radiusZ * 0.95],
    count: 180,
    round: [LAKE_BASIN.radiusX, LAKE_BASIN.radiusZ],
    inward: 2.6,
    outward: 2.4,
    low: 0.3,
    high: 2,
  },
  {
    // The pond on the green has a kerb to sit on; they stay among its reeds.
    id: 'duck-pond',
    x: duckPond[0],
    z: duckPond[2],
    water: 0.2,
    mirror: [0, 0],
    count: 56,
    round: [4.6, 4.6],
    inward: 1.6,
    outward: 1.5,
    low: 0.8,
    high: 1.9,
  },
  {
    // The river below the lookout's bench: a long stretch, seen from the rail.
    id: 'river',
    x: bench.x,
    z: north - 7,
    water: -2,
    mirror: [16, 5.2],
    count: 80,
    round: [13, 4.6],
    inward: 1.7,
    outward: 0.6,
    low: 0.35,
    high: 2.1,
  },
];

export const FIREFLY_SWARMS: readonly Swarm[] = EDGES.map(gather);

/**
 * How brightly one of them glows, 0 to 1: up fast, down slowly, and all of a pond nearly
 * together, the beat running once along the water. A fifth of them miss any one beat.
 * The shader's twin (`fireflyLight.ts`).
 */
export function glowAt(seconds: number, along: number, own: number): number {
  const beat = seconds / BLINK + 0.36 - along * 0.2 - own * 0.09;
  const n = Math.floor(beat),
    u = beat - n;
  const skip = Math.sin((n + own * 57) * 12.9898) * 43758.5453;
  const lit = skip - Math.floor(skip) < 0.2 ? 0.3 : 1;
  const up = Math.min(1, u / 0.16),
    down = Math.min(1, Math.max(0, (u - 0.24) / 0.56));
  return EMBER + (1 - EMBER) * lit * (up * up * (3 - 2 * up)) * (1 - down * down * (3 - 2 * down));
}
/** What is left of the light between two glows. */
export const EMBER = 0.14;
