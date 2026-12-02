import { createMachineObstacles, type FactoryObstacle } from '../constants/factoryObstacles';
import { SITE_LAYOUT, type SitePortal, type Vec3Tuple } from '../constants/siteLayout';

export interface CameraCollisionResult {
  readonly position: Vec3Tuple;
  readonly collidedWith: string | null;
}

const CAMERA_MIN_HEIGHT = 1.5;
const FACTORY_WALL_HEIGHT = SITE_LAYOUT.factory.bounds.maxY;
const DEFAULT_CLEARANCE = 0.65;
const MACHINE_OBSTACLES = createMachineObstacles(0);

const isInsideExpandedObstacle = (
  point: Vec3Tuple,
  obstacle: FactoryObstacle,
  clearance: number
): boolean =>
  point[0] > obstacle.minX - clearance &&
  point[0] < obstacle.maxX + clearance &&
  point[1] > obstacle.minY - clearance &&
  point[1] < obstacle.maxY + clearance &&
  point[2] > obstacle.minZ - clearance &&
  point[2] < obstacle.maxZ + clearance;

const getSegmentEntry = (
  start: Vec3Tuple,
  end: Vec3Tuple,
  obstacle: FactoryObstacle,
  clearance: number
): number | null => {
  const minimums = [
    obstacle.minX - clearance,
    obstacle.minY - clearance,
    obstacle.minZ - clearance,
  ];
  const maximums = [
    obstacle.maxX + clearance,
    obstacle.maxY + clearance,
    obstacle.maxZ + clearance,
  ];
  let entry = 0;
  let exit = 1;

  for (let axis = 0; axis < 3; axis++) {
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-8) {
      if (start[axis] < minimums[axis] || start[axis] > maximums[axis]) return null;
      continue;
    }

    const inverseDelta = 1 / delta;
    let near = (minimums[axis] - start[axis]) * inverseDelta;
    let far = (maximums[axis] - start[axis]) * inverseDelta;
    if (near > far) [near, far] = [far, near];
    entry = Math.max(entry, near);
    exit = Math.min(exit, far);
    if (entry > exit) return null;
  }

  return entry >= 0 && entry <= 1 ? entry : null;
};

const pushOutsideObstacle = (
  point: Vec3Tuple,
  obstacle: FactoryObstacle,
  clearance: number
): Vec3Tuple => {
  // Just past the face, as a stopped step lands just short of it: exactly on
  // it, the next step along the face read as entering and went nowhere.
  const reach = clearance + 0.001;
  const faces = [
    {
      distance: Math.abs(point[0] - (obstacle.minX - reach)),
      axis: 0,
      value: obstacle.minX - reach,
    },
    {
      distance: Math.abs(point[0] - (obstacle.maxX + reach)),
      axis: 0,
      value: obstacle.maxX + reach,
    },
    {
      distance: Math.abs(point[1] - (obstacle.minY - reach)),
      axis: 1,
      value: obstacle.minY - reach,
    },
    {
      distance: Math.abs(point[1] - (obstacle.maxY + reach)),
      axis: 1,
      value: obstacle.maxY + reach,
    },
    {
      distance: Math.abs(point[2] - (obstacle.minZ - reach)),
      axis: 2,
      value: obstacle.minZ - reach,
    },
    {
      distance: Math.abs(point[2] - (obstacle.maxZ + reach)),
      axis: 2,
      value: obstacle.maxZ + reach,
    },
  ] as const;
  // A face below the camera floor is the ground, not a way out: pushed there,
  // the camera sat under the slab and every later step re-entered the machine
  // at once, so W A S D moved nothing. Nor is a face inside a neighbour's
  // envelope (the silos' overlap across their 1 m gaps): pushed back and forth
  // between two, the camera stayed wedged and W and S did nothing. Working if
  // a camera left inside a machine by a cancelled flight or a silo lesson's
  // eye comes out at a clear side and moves again.
  const exits = faces
    .filter((face) => face.axis !== 1 || face.value >= CAMERA_MIN_HEIGHT)
    .map((face) => {
      const result: [number, number, number] = [...point];
      result[face.axis] = face.value;
      return { distance: face.distance, result };
    })
    .sort((a, b) => a.distance - b.distance);
  const clear = exits.find(
    (exit) =>
      !MACHINE_OBSTACLES.some((other) => isInsideExpandedObstacle(exit.result, other, clearance))
  );
  return (clear ?? exits[0]).result;
};

const crossingValue = (
  start: Vec3Tuple,
  end: Vec3Tuple,
  axis: 0 | 2,
  boundary: number,
  otherAxis: 0 | 2
): { other: number; y: number } | null => {
  const startSide = start[axis] - boundary;
  const endSide = end[axis] - boundary;
  if (startSide === 0 || startSide * endSide >= 0) return null;
  const t = (boundary - start[axis]) / (end[axis] - start[axis]);
  return {
    other: start[otherAxis] + (end[otherAxis] - start[otherAxis]) * t,
    y: start[1] + (end[1] - start[1]) * t,
  };
};

const portalContainsCamera = (
  portal: SitePortal,
  otherCoordinate: number,
  y: number,
  clearance: number
): boolean => {
  const lateralCentre = Math.abs(portal.normal[0]) > 0.5 ? portal.centre[2] : portal.centre[0];
  return (
    Math.abs(otherCoordinate - lateralCentre) <= Math.max(0, portal.halfWidth - clearance) &&
    y >= clearance &&
    y <= portal.height - clearance
  );
};

const resolveWallCrossing = (
  previous: Vec3Tuple,
  candidate: Vec3Tuple,
  axis: 0 | 2,
  boundary: number,
  span: readonly [number, number],
  portal: SitePortal,
  clearance: number
): Vec3Tuple | null => {
  const otherAxis = axis === 0 ? 2 : 0;
  const crossing = crossingValue(previous, candidate, axis, boundary, otherAxis);
  if (
    !crossing ||
    crossing.other < span[0] ||
    crossing.other > span[1] ||
    crossing.y > FACTORY_WALL_HEIGHT ||
    portalContainsCamera(portal, crossing.other, crossing.y, clearance)
  ) {
    return null;
  }

  const result: [number, number, number] = [...candidate];
  const previousWasLower = previous[axis] < boundary;
  result[axis] = boundary + (previousWasLower ? -clearance : clearance);
  return result;
};

const resolveWallSlab = (
  point: Vec3Tuple,
  previous: Vec3Tuple,
  axis: 0 | 2,
  boundary: number,
  span: readonly [number, number],
  portal: SitePortal,
  clearance: number
): Vec3Tuple | null => {
  const otherAxis = axis === 0 ? 2 : 0;
  if (
    Math.abs(point[axis] - boundary) >= clearance ||
    point[otherAxis] < span[0] ||
    point[otherAxis] > span[1] ||
    point[1] > FACTORY_WALL_HEIGHT ||
    portalContainsCamera(portal, point[otherAxis], point[1], clearance)
  ) {
    return null;
  }

  const result: [number, number, number] = [...point];
  const reference = Math.abs(previous[axis] - boundary) > 1e-5 ? previous[axis] : point[axis];
  result[axis] = boundary + (reference < boundary ? -clearance : clearance);
  return result;
};

/**
 * Resolves a camera step against the canonical factory shell and machine footprints.
 * It prevents tunnelling through obstacles by testing the whole previous-to-current segment.
 */
export function resolveCameraCollision(
  previous: Vec3Tuple,
  requested: Vec3Tuple,
  clearance: number = DEFAULT_CLEARANCE
): CameraCollisionResult {
  if (!requested.every(Number.isFinite)) {
    const fallback: Vec3Tuple = previous.every(Number.isFinite)
      ? [previous[0], Math.max(CAMERA_MIN_HEIGHT, previous[1]), previous[2]]
      : [0, CAMERA_MIN_HEIGHT, 0];
    return { position: fallback, collidedWith: null };
  }
  const safePrevious: Vec3Tuple = previous.every(Number.isFinite) ? previous : requested;
  const safeClearance = Number.isFinite(clearance) ? Math.max(0, clearance) : DEFAULT_CLEARANCE;
  const maxRadius = Math.max(1, SITE_LAYOUT.world.radius - safeClearance);
  const requestedRadius = Math.hypot(requested[0], requested[2]);
  let candidate: Vec3Tuple =
    requestedRadius > maxRadius
      ? [
          (requested[0] / requestedRadius) * maxRadius,
          requested[1],
          (requested[2] / requestedRadius) * maxRadius,
        ]
      : [...requested];
  candidate = [candidate[0], Math.max(CAMERA_MIN_HEIGHT, candidate[1]), candidate[2]];
  let collidedWith: string | null = requestedRadius > maxRadius ? 'world-boundary' : null;

  const factoryBounds = SITE_LAYOUT.factory.bounds;
  const walls = [
    {
      id: 'shipping-wall',
      axis: 2 as const,
      boundary: factoryBounds.maxZ,
      span: [factoryBounds.minX, factoryBounds.maxX] as const,
      portal: SITE_LAYOUT.portals.shipping,
    },
    {
      id: 'receiving-wall',
      axis: 2 as const,
      boundary: factoryBounds.minZ,
      span: [factoryBounds.minX, factoryBounds.maxX] as const,
      portal: SITE_LAYOUT.portals.receiving,
    },
    {
      id: 'east-wall',
      axis: 0 as const,
      boundary: factoryBounds.maxX,
      span: [factoryBounds.minZ, factoryBounds.maxZ] as const,
      portal: SITE_LAYOUT.portals.eastService,
    },
    {
      id: 'west-wall',
      axis: 0 as const,
      boundary: factoryBounds.minX,
      span: [factoryBounds.minZ, factoryBounds.maxZ] as const,
      portal: SITE_LAYOUT.portals.westService,
    },
  ];

  for (const wall of walls) {
    const crossingResolution = resolveWallCrossing(
      safePrevious,
      candidate,
      wall.axis,
      wall.boundary,
      wall.span,
      wall.portal,
      safeClearance
    );
    const slabResolution =
      crossingResolution ??
      resolveWallSlab(
        candidate,
        safePrevious,
        wall.axis,
        wall.boundary,
        wall.span,
        wall.portal,
        safeClearance
      );
    if (slabResolution) {
      candidate = slabResolution;
      collidedWith = wall.id;
    }
  }

  let earliestEntry = 1;
  let earliestObstacle: FactoryObstacle | null = null;
  for (const obstacle of MACHINE_OBSTACLES) {
    if (isInsideExpandedObstacle(safePrevious, obstacle, safeClearance)) continue;
    const entry = getSegmentEntry(safePrevious, candidate, obstacle, safeClearance);
    if (entry !== null && entry < earliestEntry) {
      earliestEntry = entry;
      earliestObstacle = obstacle;
    }
  }

  if (earliestObstacle) {
    const safeEntry = Math.max(0, earliestEntry - 0.002);
    candidate = [
      safePrevious[0] + (candidate[0] - safePrevious[0]) * safeEntry,
      safePrevious[1] + (candidate[1] - safePrevious[1]) * safeEntry,
      safePrevious[2] + (candidate[2] - safePrevious[2]) * safeEntry,
    ];
    collidedWith = earliestObstacle.id;
  }

  for (const obstacle of MACHINE_OBSTACLES) {
    if (isInsideExpandedObstacle(candidate, obstacle, safeClearance)) {
      candidate = pushOutsideObstacle(candidate, obstacle, safeClearance);
      collidedWith = obstacle.id;
    }
  }

  return { position: candidate, collidedWith };
}
