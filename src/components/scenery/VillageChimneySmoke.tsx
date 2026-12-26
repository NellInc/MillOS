import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { communityChimneyLevel } from '../../simulation/communityLife';
import { createSmoothHour, stepSmoothHour } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import type { PlumeSource } from '../trouble/plume';
import { Plumes } from '../trouble/Plumes';
import { CHIMNEY_PUFFS, createChimneySource, SECONDS_PER_HOUR } from './engine/steam';

type ChimneyKind = 'home' | 'pub' | 'forge';

/** Every lit chimney, in world metres. The list is replaced, never changed, when one comes or goes. */
let lit: readonly PlumeSource[] = [];
const watchers = new Set<() => void>();
const change = (next: readonly PlumeSource[]) => {
  lit = next;
  watchers.forEach((told) => told());
};
/** Adds a plume to the village's one draw, and gives back what takes it out again. */
export function joinChimneySmoke(source: PlumeSource): () => void {
  change([...lit, source]);
  return () => change(lit.filter((other) => other !== source));
}
const watch = (told: () => void) => {
  watchers.add(told);
  return () => void watchers.delete(told);
};
const now = () => lit;

/**
 * A place smoke leaves from (D10). It draws nothing itself: it finds where it
 * stands in the world, however its house is turned, and joins the list that
 * `VillageChimneySmoke` draws in one go. The hour decides how well the fire draws.
 */
export function ChimneyMouth({
  position,
  offset = 0,
  kind = 'home',
  onLevel,
}: {
  position: [number, number, number];
  offset?: number;
  kind?: ChimneyKind;
  onLevel?: (level: number) => void;
}) {
  const root = useRef<THREE.Group>(null);
  const source = useMemo(() => createChimneySource(kind, offset), [kind, offset]);
  useLayoutEffect(() => {
    const at = root.current!.getWorldPosition(new THREE.Vector3());
    source.x = at.x;
    source.y = at.y;
    source.z = at.z;
    return joinChimneySmoke(source);
  }, [source]);
  useFrame(() => {
    const { gameTime } = useGameSimulationStore.getState();
    const level = communityChimneyLevel(gameTime, offset, kind);
    source.strength = level > 0.001 ? level : 0;
    onLevel?.(level);
  }, -1);
  return <group ref={root} position={position} />;
}

/**
 * All the village's smoke in one draw, where each chimney used to be three. Mount
 * it once, under a parent that has not been moved.
 */
export function VillageChimneySmoke() {
  const on = useArtSwitch('D10');
  const sources = useSyncExternalStore(watch, now, now);
  const low = useGraphicsStore((s) => s.graphics.quality === 'low');
  const smooth = useMemo(createSmoothHour, []);
  // The store's hour goes in half-second steps; smoke drawn at it would jerk.
  useFrame((_, delta) => {
    const time = stepSmoothHour(smooth, useGameSimulationStore.getState(), delta);
    for (const source of lit) source.time = time * SECONDS_PER_HOUR;
  }, -1);
  if (!on || !sources.length) return null;
  return (
    <Plumes
      name="village-chimney-smoke"
      sources={sources}
      capacity={sources.length * CHIMNEY_PUFFS}
      sparse={low}
    />
  );
}
