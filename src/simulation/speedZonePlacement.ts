/**
 * Where a speed zone would fall: read by the zone form, which draws it on the
 * floor and says when no forklift route passes through it. Pure.
 */
export interface SpeedZoneShape {
  x: number;
  z: number;
  radius: number;
}

export interface SpeedZoneFields {
  x: string;
  z: string;
  radius: string;
}

/** The zone the typed fields would add: an unreadable box reads as its default. */
export function zoneFromFields(fields: SpeedZoneFields): SpeedZoneShape {
  const x = Number.parseFloat(fields.x);
  const z = Number.parseFloat(fields.z);
  const radius = Number.parseFloat(fields.radius);
  return {
    x: Number.isFinite(x) ? x : 0,
    z: Number.isFinite(z) ? z : 0,
    radius: Number.isFinite(radius) ? Math.max(0.5, radius) : 4,
  };
}

/** The hottest cell of the incident map, the older one on a tie; null when it holds none. */
export function busiestIncidentSpot(
  heatMap: ReadonlyArray<{ x: number; z: number; intensity: number }>
): { x: number; z: number } | null {
  let hottest: { x: number; z: number; intensity: number } | null = null;
  for (const cell of Array.isArray(heatMap) ? heatMap : []) {
    if (!cell || !Number.isFinite(cell.x) || !Number.isFinite(cell.z)) continue;
    if (!Number.isFinite(cell.intensity) || cell.intensity <= 0) continue;
    if (!hottest || cell.intensity > hottest.intensity) hottest = cell;
  }
  return hottest ? { x: hottest.x, z: hottest.z } : null;
}

type RoutePoint = readonly [number, number, number];

const distanceToLeg = (x: number, z: number, from: RoutePoint, to: RoutePoint): number => {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const lengthSquared = dx * dx + dz * dz;
  const along =
    lengthSquared > 0
      ? Math.max(0, Math.min(1, ((x - from[0]) * dx + (z - from[2]) * dz) / lengthSquared))
      : 0;
  return Math.hypot(x - from[0] - along * dx, z - from[2] - along * dz);
};

/** Whether any leg of the closed routes enters the zone, so a forklift slows for it. */
export function zoneTouchesRoute(
  zone: SpeedZoneShape,
  routes: ReadonlyArray<ReadonlyArray<RoutePoint>>
): boolean {
  return routes.some((route) =>
    route.some(
      (point, index) =>
        distanceToLeg(zone.x, zone.z, point, route[(index + 1) % route.length]) <= zone.radius
    )
  );
}
