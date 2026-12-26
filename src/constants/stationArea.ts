import { RAILWAY_STATION } from './railwayLayout';

const { forecourt, platform1, platform2, rampLength } = RAILWAY_STATION;

/**
 * Riverside station's grounds in world metres: the forecourt, the building and
 * both platforms with the ramps at their ends. The walking map offers the
 * dining car to someone standing in here, and nowhere else.
 */
export const STATION_AREA = {
  minX: forecourt.minX,
  maxX: platform2.maxX,
  minZ: platform1.minZ - rampLength,
  maxZ: platform1.maxZ + rampLength,
} as const;

export const inStationArea = (x: number, z: number): boolean =>
  x >= STATION_AREA.minX &&
  x <= STATION_AREA.maxX &&
  z >= STATION_AREA.minZ &&
  z <= STATION_AREA.maxZ;
