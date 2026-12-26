import React from 'react';
import { DrainageMill } from './DrainageMill';
import type { StandTree } from './placing';
import { TreeStand } from './TreeStand';

const lime = (x: number, z: number, size: number, yaw: number): StandTree => ({
  kind: 'lime',
  position: [x, 0, z],
  scale: [size * 0.97, size, size * 1.02],
  yaw,
});
const pollard = (x: number, z: number, size: number, yaw: number): StandTree => ({
  kind: 'pollard',
  position: [x, -0.02, z],
  scale: [size, size * 0.98, size],
  yaw,
});

/**
 * Eight limes in a row along the east walk, between the footbridge and the
 * lock: planted on one day, nine paces apart, so alike in size and never in
 * line to the inch. Their trunks stand two metres and a half off the walk.
 */
export const CANAL_LIMES: readonly StandTree[] = [
  lime(-133.2, -34, 0.88, 0.4),
  lime(-133.35, -25.1, 0.92, 2.3),
  lime(-133.15, -15.9, 0.86, 4.4),
  lime(-133.25, -7, 0.94, 5.7),
  lime(-133.1, 2.1, 0.9, 1.2),
  lime(-133.3, 11, 0.87, 3.6),
  lime(-133.2, 19.9, 0.93, 5.1),
  lime(-133.15, 29, 0.89, 2.8),
];

/** Pollard willows: five on the north walk's bank, three along the mill's drain. */
export const CANAL_POLLARDS: readonly StandTree[] = [
  pollard(-132.4, -66.2, 1.02, 0.9),
  pollard(-132.7, -74.1, 0.9, 3.3),
  pollard(-132.3, -81.3, 1.08, 5.2),
  pollard(-132.8, -89.4, 0.96, 2.1),
  pollard(-132.4, -96.9, 1.05, 4.2),
  pollard(-171.2, -69.9, 1, 1.7),
  pollard(-176.3, -70.3, 1.1, 5.9),
  pollard(-181.6, -70.9, 0.92, 3.9),
];

const TREES = [...CANAL_LIMES, ...CANAL_POLLARDS];

/** What art entry E2 adds along the canal: limes, pollard willows and a drainage mill. */
export const CanalPlanting: React.FC = () => (
  <>
    <TreeStand trees={TREES} />
    <DrainageMill />
  </>
);
CanalPlanting.displayName = 'CanalPlanting';
