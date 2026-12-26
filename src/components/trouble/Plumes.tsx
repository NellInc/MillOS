import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import {
  createAtmosphereState,
  getOvercastWeight,
  sampleAtmosphere,
} from '../../simulation/atmosphere';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { createPlumeGeometry, createPlumeWriter, plumeMaterial, type PlumeSource } from './plume';

const air = createAtmosphereState();
/** How far a closed cloud deck by day is above us, 0 to 1. */
function deckOverhead(): number {
  const { gameDay, gameTime, weather } = useGameSimulationStore.getState();
  sampleAtmosphere(gameDay, gameTime, weather, air);
  return getOvercastWeight(air.cloudCoverage) * air.daylight;
}
/** One part of the deck's light, where `part` is that of the sun's own colour. */
const pale = (part: number, mean: number, grey: number) =>
  (1 + 1.7 * grey) * (1 + (mean / Math.max(part, 0.05) - 1) * 0.5 * grey);

/** Smoke that hangs under a roof is lit as the roof is, and passes some of that light on. */
const ROOF_LIGHT = 1.7;

/**
 * Draws a set of plumes in one mesh, and nothing at all while none is in the
 * air. The owner moves its sources in its own frame loop, before priority 0.
 * World coordinates: mount it under a parent that has not been moved.
 */
export function Plumes({
  sources,
  capacity = 160,
  name = 'plumes',
  sparse = false,
  roofed = false,
}: {
  readonly sources: readonly PlumeSource[];
  readonly capacity?: number;
  readonly name?: string;
  /** Half the puffs, for the low tier. */
  readonly sparse?: boolean;
  /** Close under a roof: lit as the roof's own underside is, by day and by night. */
  readonly roofed?: boolean;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => createPlumeGeometry(capacity), [capacity]);
  const writer = useMemo(() => createPlumeWriter(capacity), [capacity]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const outdoors = useMemo(() => sources.some((source) => source.style.light), [sources]);
  const key = useRef<{
    light?: THREE.DirectionalLight;
    tries: number;
    readonly sun: THREE.Vector3;
    /** The deck overhead, and the light it gives. */
    grey: number;
    readonly deck: THREE.Color;
  }>(null);
  key.current ??= { tries: 0, sun: new THREE.Vector3(), grey: -1, deck: new THREE.Color(1, 1, 1) };
  useFrame(({ camera, scene }, delta) => {
    const target = mesh.current;
    const sky = key.current;
    if (!target || !sky) return;
    if (outdoors && !sky.light && sky.tries++ % 30 === 0)
      sky.light = scene.getObjectByName('sun-key-light') as THREE.DirectionalLight | undefined;
    const sun = sky.light
      ? sky.sun.subVectors(sky.light.position, sky.light.target.position).normalize()
      : undefined;
    if (sky.light) {
      // Under cloud the sun's light comes from all over the deck, and has lost its colour.
      const over = deckOverhead();
      sky.grey = sky.grey < 0 ? over : THREE.MathUtils.damp(sky.grey, over, 0.8, delta);
      const { r, g, b } = sky.light.color;
      const mean = (r + g + b) / 3;
      sky.deck.setRGB(pale(r, mean, sky.grey), pale(g, mean, sky.grey), pale(b, mean, sky.grey));
    }
    // At night the hall's lamps stand right over smoke; by day its light comes from all round.
    const lamps = roofed ? ROOF_LIGHT : 1 + 0.9 * EXTERIOR_LAMP_LEVEL.value;
    target.visible =
      writer.write(geometry, sources, camera, sparse, sun, sky.deck, lamps, roofed) > 0;
  });
  return (
    <mesh
      ref={mesh}
      name={name}
      visible={false}
      geometry={geometry}
      material={plumeMaterial()}
      renderOrder={RENDER_ORDER.steamPlume}
      raycast={() => null}
      dispose={null}
    />
  );
}
