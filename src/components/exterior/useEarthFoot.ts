/**
 * ART E1. The switch side of `earthFoot.ts`: the hill or bank to draw now. With E1
 * off the caller gets its own geometry back and nothing here is built.
 */
import type * as THREE from 'three';
import { useEffect, useMemo } from 'react';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { createRiverArchBank, footTunnelHill, type WingWall } from './earthFoot';

/** The tunnel hill, with its foot in the lawn at this place once E1 is on. */
export function useTunnelHill(
  hill: THREE.BufferGeometry,
  position: readonly [number, number, number],
  rotation: number,
  wing: WingWall
): THREE.BufferGeometry {
  const on = useArtSwitch('E1');
  const warm = useArtSwitch('A4'); // the foot is painted the lawn's green of the moment
  const [x, y, z] = position;
  const footed = useMemo(
    () =>
      on ? { warm, geometry: footTunnelHill(hill, { position: [x, y, z], rotation }, wing) } : null,
    [on, warm, hill, x, y, z, rotation, wing]
  );
  useEffect(() => () => footed?.geometry.dispose(), [footed]);
  return footed?.geometry ?? hill;
}

/** The bank over a river arch: `old` builds today's, used while E1 is off. */
export function useRiverBank(
  old: (
    ...place: [x: number, z: number, yaw: number, segments: number, datum: number]
  ) => THREE.BufferGeometry,
  x: number,
  z: number,
  rotation: number,
  segments: number,
  datum: number
): THREE.BufferGeometry {
  const on = useArtSwitch('E1');
  const warm = useArtSwitch('A4');
  const bank = useMemo(
    () => ({ warm, geometry: (on ? createRiverArchBank : old)(x, z, rotation, segments, datum) }),
    [on, warm, x, z, rotation, segments, datum]
  );
  useEffect(() => () => bank.geometry.dispose(), [bank]);
  return bank.geometry;
}
