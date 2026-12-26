/**
 * Spouting route topology.
 *
 * WHY THIS MODULE EXISTS: the pipe curves used to be built inside
 * `SpoutingSystem`'s `useMemo` and thrown away as soon as `TubeGeometry` had
 * consumed them. `GrainFlow` therefore had no idea where the pipes were and
 * dropped its particles down a hardcoded slab of empty air beside them. All
 * consumers now read the same curves from here:
 *
 *   - `SpoutingSystem` extrudes them into tube geometry (and owns disposal of
 *     that geometry - this module never creates or holds GPU resources).
 *   - Inspection glasses replace the terminal straights above the same ports.
 *   - `ProductionFlowVisualization` seats its signals on the same pipe sweep.
 *
 * The result is cached on the same machine key `SpoutingSystem` already used,
 * so a machine STATUS change (which ticks constantly) does not rebuild curves
 * or thrash `mergeGeometries`.
 */

import * as THREE from 'three';
import {
  buildSpoutRuns,
  createSpoutRun,
  spoutMachineKey,
  type PipeRouteFamily,
  type SpoutMachine,
  type SpoutPoint,
  type SpoutRun,
} from '../../simulation/spoutRuns';

// Where the pipes run is plain data (`simulation/spoutRuns.ts`), shared with the
// material ledger; this module owns only the curves drawn from it.
export {
  getSpoutRiserX,
  SPOUT_SERVICE_LAYOUT,
  spoutMachineKey,
  type PipeRouteFamily,
  type SpoutMachine,
} from '../../simulation/spoutRuns';

/** Outer radius of a spouting run, in world units. */
export const SPOUT_PIPE_RADIUS = 0.17;

/** Spend sweep rings on elbows, leaving every straight run as one segment. */
class SpoutSweepCurve extends THREE.Curve<THREE.Vector3> {
  readonly stations: readonly number[];

  constructor(
    private readonly route: THREE.CurvePath<THREE.Vector3>,
    bendSegments: number
  ) {
    super();
    const lengths = route.getCurveLengths();
    const total = lengths[lengths.length - 1];
    const stations = [0];
    route.curves.forEach((curve, index) => {
      const start = index === 0 ? 0 : lengths[index - 1];
      const steps = curve instanceof THREE.LineCurve3 ? 1 : bendSegments;
      for (let step = 1; step <= steps; step++) {
        stations.push((start + ((lengths[index] - start) * step) / steps) / total);
      }
    });
    this.stations = stations;
  }

  private routeProgress(progress: number): number {
    const index = THREE.MathUtils.clamp(progress, 0, 1) * (this.stations.length - 1);
    const lower = Math.min(Math.floor(index), this.stations.length - 2);
    return THREE.MathUtils.lerp(this.stations[lower], this.stations[lower + 1], index - lower);
  }

  override getPoint(progress: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.route.getPointAt(this.routeProgress(progress), target);
  }

  override getPointAt(progress: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.getPoint(progress, target);
  }

  override getTangentAt(progress: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.route.getTangentAt(this.routeProgress(progress), target);
  }
}

/** Same bore as the grain-flow curve, with bounded close-up elbow resolution.
 * Working if the tube follows every route endpoint and curved branch while
 * long straight spans do not add hundreds of redundant sweep rings.
 */
export function createSpoutTubeGeometry(
  curve: THREE.CurvePath<THREE.Vector3>,
  radialSegments: number,
  radius = SPOUT_PIPE_RADIUS
): THREE.TubeGeometry {
  const sampling = new SpoutSweepCurve(curve, radialSegments >= 12 ? 6 : 4);
  return new THREE.TubeGeometry(
    sampling,
    sampling.stations.length - 1,
    radius,
    radialSegments,
    false
  );
}

export interface SpoutRoute {
  readonly fromMachineId: string;
  readonly toMachineId: string;
  readonly family: PipeRouteFamily;
  readonly curve: THREE.CurvePath<THREE.Vector3>;
  /** Conservative bore bounds shared with moving-grain culling. */
  readonly bounds: THREE.Box3;
  /** Arc length in world units (cached; `getLength()` re-integrates). */
  readonly length: number;
}

const vector = ([x, y, z]: SpoutPoint) => new THREE.Vector3(x, y, z);

/** The drawn curve of a run: its straights and bends, end to end. */
export function spoutRunCurve(run: SpoutRun): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const { from, corner, to } of run.pieces) {
    path.add(
      corner
        ? new THREE.QuadraticBezierCurve3(vector(from), vector(corner), vector(to))
        : new THREE.LineCurve3(vector(from), vector(to))
    );
  }
  path.arcLengthDivisions = 800;
  return path;
}

function drawRun(run: SpoutRun): SpoutRoute {
  const { fromMachineId, toMachineId, family } = run;
  const curve = spoutRunCurve(run);
  const bounds = new THREE.Box3()
    .setFromPoints(run.points.map(vector))
    .expandByScalar(SPOUT_PIPE_RADIUS);
  return { family, curve, bounds, length: curve.getLength(), fromMachineId, toMachineId };
}

/** Resolve the same service-rack geometry for a rendered or modeled connection. */
export function createMachineSpoutRoute(
  from: SpoutMachine,
  to: SpoutMachine,
  lane: number
): SpoutRoute | null {
  const run = createSpoutRun(from, to, lane);
  return run && drawRun(run);
}

// Single-entry cache. Both consumers pass the same machine list on the same
// tick, so a one-slot cache serves them both without holding stale layouts.
let cachedKey: string | null = null;
let cachedRoutes: readonly SpoutRoute[] = [];

/**
 * Build (or return the cached) spouting routes for a machine layout. The
 * pairing is `buildSpoutRuns`.
 */
export const buildSpoutRoutes = (machines: readonly SpoutMachine[]): readonly SpoutRoute[] => {
  const key = spoutMachineKey(machines);
  if (key === cachedKey) return cachedRoutes;

  const routes = buildSpoutRuns(machines).map(drawRun);
  cachedKey = key;
  cachedRoutes = routes;
  return routes;
};
