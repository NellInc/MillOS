import { TRUCK_TYRE_WIDTH, TRUCK_WHEEL_LAYOUT } from './OptimizedTruckBay';
import { createTruckController, stepTruckController } from './truckController';
import type { TruckAnimState } from './useTruckPhysics';
import { drawnPlan } from './lorryNow';
import { planPose, type LorryPlan, type LorryPose } from './lorryVisitPlan';

/**
 * TYRE TRACKS AND OIL ON THE TRUCK YARDS, laid from the trucks' real paths.
 *
 * Nothing here is placed by eye. One whole visit to each dock is followed as it
 * is drawn (`lorryVisitPlan.ts`, art entries D4 and A23), and every wheel line of the compact truck (`TRUCK_WHEEL_LAYOUT`) is followed across the
 * yard. Wear is heaviest where a real yard wears: the back-in lane, where every
 * trailer reverses on the same line, then the 14 m arcs, where the tandems
 * scrub; open straights at road speed leave the least. Oil drips where a
 * tractor stands with its engine running: the dock, where the trailer stops on
 * the bumper and the tractor idles through the service.
 *
 * The receiving lorry's plan is in the shipping yard's frame, which is turned half
 * a revolution about the site origin into its own yard: x and z are negated.
 *
 * Working if the marks sit under the wheels in every capture, and a change to
 * the drawn paths moves them with it (`yardWear.test.ts`).
 */

export interface TruckWheelLine {
  readonly id: string;
  readonly isTrailer: boolean;
  /** Axle position along the tractor (or, for the trailer, the coupling) axis. */
  readonly axleZ: number;
  /** Centre of the tyre contact band across the vehicle. */
  readonly centreX: number;
  /** Contact band width: one tyre, or a dual pair. */
  readonly width: number;
}

const groupWheelLines = (): TruckWheelLine[] => {
  const groups = new Map<string, { isTrailer: boolean; z: number; xs: number[] }>();
  for (const [x, , z, isTrailer] of TRUCK_WHEEL_LAYOUT) {
    const key = `${isTrailer ? 'trailer' : 'tractor'}:${z}:${Math.sign(x)}`;
    const group = groups.get(key) ?? { isTrailer, z, xs: [] };
    group.xs.push(x);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, { isTrailer, z, xs }]) => {
    const min = Math.min(...xs);
    const max = Math.max(...xs);
    return {
      id: key,
      isTrailer,
      axleZ: z,
      centreX: (min + max) / 2,
      width: max - min + TRUCK_TYRE_WIDTH,
    };
  });
};

/** One line per axle side: steer singles, drive and trailer duals. */
export const TRUCK_WHEEL_LINES: readonly TruckWheelLine[] = groupWheelLines();

/** Where a wheel line meets the ground for a pose (world metres). */
export const wheelLineContact = (
  pose: Pick<TruckAnimState, 'x' | 'z' | 'rotation' | 'trailerAngle'>,
  line: Pick<TruckWheelLine, 'isTrailer' | 'axleZ' | 'centreX'>
): { x: number; z: number } => {
  // The trailer turns about the tractor origin, inside the tractor's frame.
  const yaw = pose.rotation + (line.isTrailer ? pose.trailerAngle : 0);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: pose.x + line.centreX * cos + line.axleZ * sin,
    z: pose.z - line.centreX * sin + line.axleZ * cos,
  };
};

/**
 * Drip points in the tractor's frame: the engine sump behind the steer axle
 * (3.7 m) and the gearbox ahead of the drive axle (0.4 m).
 */
export const TRUCK_OIL_DRIP_POINTS = [
  { x: 0.05, z: 3.2, radius: 0.62, opacity: 0.7 },
  { x: -0.12, z: 1.7, radius: 0.36, opacity: 0.5 },
] as const;

/**
 * The shipping yard's paving: the 60 x 60 m yard plane in `TruckBay.tsx`
 * (group z 50, plane at local z 30), which the dock apron lies inside.
 */
export const YARD_WEAR_PAVING = { minX: -30, maxX: 30, minZ: 50, maxZ: 110 } as const;
/**
 * The forklift channel slab at the dock (`TruckBay.tsx`, 4 x 5.8 m at local
 * z 1.2, 2 cm proud). The docked trailer's rear tandem stands on it, so its
 * tracks stop at the slab's edge rather than running under it.
 */
export const DOCK_CHANNEL_SLAB = { halfWidth: 2, maxZ: 50 + 1.2 + 2.9 } as const;
/** Marks fade out over this distance from the paving's open edges, metres. */
const EDGE_FADE = 5;
const SAMPLE_SPACING = 0.5;
const TRACE_STEP = 1 / 30;

export interface YardWearSample {
  readonly x: number;
  readonly z: number;
  /** 0-1 wear: multiplies the material's opacity at this sample. */
  readonly weight: number;
}

export interface YardTyreTrack {
  readonly id: string;
  readonly width: number;
  /** True for a single tyre; the texture's second tyre is not drawn. */
  readonly single: boolean;
  readonly samples: readonly YardWearSample[];
}

export interface YardOilStain {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Ellipse aspect, >= 1, along `rotation`. */
  readonly stretch: number;
  readonly rotation: number;
  readonly opacity: number;
}

export interface YardWearLayout {
  readonly tracks: readonly YardTyreTrack[];
  readonly stains: readonly YardOilStain[];
}

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const pavingEdgeDistance = (x: number, z: number): number =>
  // The dock side (minZ) is closed by the building; nothing fades there.
  Math.min(x - YARD_WEAR_PAVING.minX, YARD_WEAR_PAVING.maxX - x, YARD_WEAR_PAVING.maxZ - z);

const onChannelSlab = (x: number, z: number, halfBand: number): boolean =>
  Math.abs(x) <= DOCK_CHANNEL_SLAB.halfWidth + halfBand && z <= DOCK_CHANNEL_SLAB.maxZ + 0.3;

interface TracePoint {
  readonly x: number;
  readonly z: number;
  readonly speed: number;
}

/** One shipping visit, from the road to the road, at the controller's own step. */
const traceDrawnVisit = (plan: LorryPlan): { poses: TruckAnimState[]; speeds: number[] } => {
  const poses: TruckAnimState[] = [];
  const speeds: number[] = [];
  for (let t = 0; t < plan.gone; t += TRACE_STEP) {
    const at = planPose(plan, t, {} as LorryPose);
    if (t < plan.docked && at.z > YARD_WEAR_PAVING.maxZ + 12) continue;
    if (t > plan.pulls && at.z > YARD_WEAR_PAVING.maxZ + 12) break;
    poses.push({
      x: at.x,
      z: at.z,
      rotation: at.yaw,
      trailerAngle: at.trailerYaw - at.yaw,
    } as TruckAnimState);
    // What drips on the weighbridge's deck stays on the deck.
    speeds.push(at.speed || (at.x > 20 ? 0.02 : 0));
  }
  return { poses, speeds };
};

const traceShippingVisit = (): { poses: TruckAnimState[]; speeds: number[] } => {
  let state = createTruckController('shipping', true, 'slowing');
  const poses: TruckAnimState[] = [];
  const speeds: number[] = [];
  for (let frame = 0; frame < 240 / TRACE_STEP; frame += 1) {
    const result = stepTruckController(state, {
      deltaSeconds: TRACE_STEP,
      arrivalReady: false,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    });
    state = result.state;
    if (state.phase === 'accelerating' && result.pose.z > YARD_WEAR_PAVING.maxZ + 12) break;
    if (!state.active || state.phase === 'leaving') break;
    poses.push(result.pose);
    speeds.push(state.motion.speed);
  }
  return { poses, speeds };
};

/**
 * Wear at one sample. Reversing an articulated rig (the back-in) and slow
 * manoeuvring scrub hardest; arcs scrub with their curvature; straight running
 * leaves a faint trace.
 */
const wearAt = (curvature: number, speed: number): number => {
  const turning = 0.3 + 0.4 * Math.min(1, Math.abs(curvature) * 14);
  const manoeuvring = speed < -0.05 ? 1 : Math.abs(speed) < 2 ? 0.8 : 0;
  return Math.max(turning, manoeuvring);
};

const finishTrack = (
  line: TruckWheelLine,
  points: readonly TracePoint[],
  part: number
): YardTyreTrack | null => {
  if (points.length < 3) return null;
  const samples: YardWearSample[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const point = points[index];
    const headingIn = Math.atan2(point.x - previous.x, point.z - previous.z);
    const headingOut = Math.atan2(next.x - point.x, next.z - point.z);
    const run = Math.hypot(next.x - previous.x, next.z - previous.z);
    const turn = Math.atan2(Math.sin(headingOut - headingIn), Math.cos(headingOut - headingIn));
    const curvature = index > 0 && index < points.length - 1 && run > 1e-6 ? turn / (run / 2) : 0;
    const weight =
      wearAt(curvature, point.speed) *
      smoothstep(0, EDGE_FADE, pavingEdgeDistance(point.x, point.z));
    samples.push({ x: point.x, z: point.z, weight: Math.min(1, weight) });
  }
  return {
    id: `${line.id}:${part}`,
    width: line.width,
    single: line.width <= TRUCK_TYRE_WIDTH + 1e-6,
    samples,
  };
};

const buildShippingLayout = (plan: LorryPlan | null): YardWearLayout => {
  // ART D4, A23: under the wheels that are seen, where the drawn visit is on (`lorryNow.ts`).
  const { poses, speeds } = plan ? traceDrawnVisit(plan) : traceShippingVisit();
  const tracks: YardTyreTrack[] = [];

  for (const line of TRUCK_WHEEL_LINES) {
    let points: TracePoint[] = [];
    let part = 0;
    let direction = 0;
    const flush = (): void => {
      const track = finishTrack(line, points, part);
      if (track) {
        tracks.push(track);
        part += 1;
      }
      points = [];
    };
    poses.forEach((pose, index) => {
      const speed = speeds[index];
      if (Math.abs(speed) < 0.01) return;
      const contact = wheelLineContact(pose, line);
      const usable =
        pavingEdgeDistance(contact.x, contact.z) > 0.05 &&
        contact.z >= YARD_WEAR_PAVING.minZ &&
        !onChannelSlab(contact.x, contact.z, line.width / 2);
      // A reversal folds a ribbon back on itself; start a fresh one instead.
      const travelling = Math.sign(speed);
      if (!usable || (direction !== 0 && travelling !== direction)) flush();
      direction = travelling;
      if (!usable) return;
      const last = points[points.length - 1];
      if (!last || Math.hypot(contact.x - last.x, contact.z - last.z) >= SAMPLE_SPACING) {
        points.push({ x: contact.x, z: contact.z, speed });
      }
    });
    flush();
  }

  // Oil: under every distinct pose where the truck stands on the paving.
  const standing: TruckAnimState[] = [];
  poses.forEach((pose, index) => {
    if (Math.abs(speeds[index]) >= 0.01) return;
    if (standing.some((other) => Math.hypot(other.x - pose.x, other.z - pose.z) < 0.5)) return;
    standing.push(pose);
  });
  const stains: YardOilStain[] = [];
  standing.forEach((pose, poseIndex) => {
    TRUCK_OIL_DRIP_POINTS.forEach((drip, dripIndex) => {
      // The fresh drip, then two older, wider, fainter ones where trucks with
      // a slightly different cab length or stop stood before it.
      const ages = [
        { along: 0, across: 0, spread: 1, fade: 1 },
        { along: 0.38, across: -0.16, spread: 1.35, fade: 0.55 },
        { along: -0.31, across: 0.21, spread: 1.2, fade: 0.45 },
      ];
      ages.forEach((age, ageIndex) => {
        const point = wheelLineContact(pose, {
          isTrailer: false,
          axleZ: drip.z + age.along,
          centreX: drip.x + age.across,
        });
        if (pavingEdgeDistance(point.x, point.z) < 0.5) return;
        const seed = poseIndex * 7 + dripIndex * 3 + ageIndex;
        stains.push({
          x: point.x,
          z: point.z,
          radius: drip.radius * age.spread,
          stretch: 1.15 + ((seed * 0.618) % 1) * 0.45,
          rotation: pose.rotation + seed * 1.37,
          opacity: drip.opacity * age.fade,
        });
      });
    });
  });

  return { tracks, stains };
};

const turnHalfRevolution = (layout: YardWearLayout): YardWearLayout => ({
  tracks: layout.tracks.map((track) => ({
    ...track,
    samples: track.samples.map((sample) => ({ ...sample, x: -sample.x, z: -sample.z })),
  })),
  stains: layout.stains.map((stain) => ({
    ...stain,
    x: -stain.x,
    z: -stain.z,
    rotation: stain.rotation + Math.PI,
  })),
});

/**
 * WHAT THE DOCKS LEAVE ON THE GROUND. Flour goes out of the shipping door on
 * forklift tyres and pallet bases, toward the staging bays east of the dock
 * (`STAGING_LAYOUT.shippingOrigin`, columns from x 16, rows back to z 55), so
 * a pale film lies thickest at the door and thins along that route. Inbound
 * grain arrives in bulk at the receiving door, and what the discharge spills
 * lies in front of it, golden and patchy. Both start at the forklift channel's
 * mouth: the 2 m dock platforms either side of it stand on the dock face.
 *
 * Each route is a polyline in world metres; patches are laid along it at
 * `SPILL_SPACING` with a seeded scatter, wider and fainter as they leave the
 * door. Working if the film reads as worked-in dust under the forklift route,
 * not as paint, and no patch reaches the open edges of the paving.
 */
export interface YardSpillPatch {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly stretch: number;
  readonly rotation: number;
  readonly opacity: number;
}

const SPILL_SPACING = 0.9;

const SPILL_ROUTES = {
  // From the mouth of the forklift channel (the 2 m platforms either side of
  // it hid a route laid along the dock face), out to the bays.
  shipping: [
    [0, 54.4],
    [2.8, 55.6],
    [6.5, 57.2],
    [10.5, 59.2],
    [13.6, 61.6],
    [14.6, 64.5],
  ],
  receiving: [
    [0, -54.4],
    [-2.6, -55.4],
    [-5.5, -56.4],
    [-9, -57.2],
  ],
} as const satisfies Record<'shipping' | 'receiving', readonly (readonly [number, number])[]>;

/** Seeded 0-1 sequence: the layout is the same in every session. */
const spillRandom = (seed: number): number => {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function buildYardSpill(dock: 'shipping' | 'receiving'): YardSpillPatch[] {
  const route = SPILL_ROUTES[dock];
  const patches: YardSpillPatch[] = [];
  let total = 0;
  const lengths: number[] = [];
  for (let i = 1; i < route.length; i += 1) {
    const length = Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    lengths.push(length);
    total += length;
  }
  let seed = dock === 'shipping' ? 1 : 101;
  for (let along = 0; along <= total; along += SPILL_SPACING) {
    let rest = along;
    let segment = 0;
    while (segment < lengths.length - 1 && rest > lengths[segment]) {
      rest -= lengths[segment];
      segment += 1;
    }
    const t = Math.min(1, rest / lengths[segment]);
    const [ax, az] = route[segment];
    const [bx, bz] = route[segment + 1];
    const heading = Math.atan2(bx - ax, bz - az);
    const progress = along / total;
    // Thickest at the door, thinning along the route.
    for (let k = 0; k < 2; k += 1) {
      seed += 1;
      const spread = 0.6 + 1.6 * progress;
      const across = (spillRandom(seed) - 0.5) * 2 * spread;
      const ahead = (spillRandom(seed + 0.5) - 0.5) * SPILL_SPACING;
      const x = ax + (bx - ax) * t + Math.cos(heading) * across + Math.sin(heading) * ahead;
      const z = az + (bz - az) * t - Math.sin(heading) * across + Math.cos(heading) * ahead;
      patches.push({
        x,
        z,
        radius: (0.55 + 0.75 * spillRandom(seed + 0.25)) * (1 + 0.6 * progress),
        stretch: 1.2 + 0.9 * spillRandom(seed + 0.75),
        rotation: heading + (spillRandom(seed + 0.125) - 0.5) * 0.9,
        opacity: (0.55 - 0.35 * progress) * (0.6 + 0.4 * spillRandom(seed + 0.375)),
      });
    }
  }
  return patches;
}

const layouts = new Map<LorryPlan | null, YardWearLayout>();

/** The wear layout for one yard, in world metres. Each is traced once, on first use. */
export function buildYardWearLayout(dock: 'shipping' | 'receiving'): YardWearLayout {
  const plan = drawnPlan(dock);
  let layout = layouts.get(plan);
  if (!layout) layouts.set(plan, (layout = buildShippingLayout(plan)));
  return dock === 'shipping' ? layout : turnHalfRevolution(layout);
}
