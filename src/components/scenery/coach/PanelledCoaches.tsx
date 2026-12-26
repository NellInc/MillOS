import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { createColorDataTexture } from '../../../utils/textureGenerator';
import { EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { buildPanelledCoach } from './coachBody';
import { PANES_CLOSING, PANES_SHUT } from './coachLayout';
import { COACH_INSIDE_MATERIAL, lightCoachAt } from './coachLight';
import { CoachPassengers } from './CoachPassengers';
import { buildSaloon } from './saloon';
import { artOn } from '../../../runtime/artSwitches';
import { shineByDay, WINDOW_SHINE } from '../windowShine';

/**
 * The three coaches with real windows, a lit inside and people in it (D15).
 * The train places everything here in its own frame, so nothing trails the
 * wheels: `placed.meshes` one instance to a coach, `placed.groups` one each.
 *
 * Close to, five draws besides the passengers'; from across the valley the body
 * and the panes alone, as before, and the panes then carry a small picture of a
 * lit bay in place of the old even yellow.
 */
export interface PlacedCoaches {
  meshes: (THREE.InstancedMesh | null)[];
  groups: (THREE.Group | null)[];
}
export const createPlacedCoaches = (): PlacedCoaches => ({ meshes: [], groups: [] });

const COACHES = 3;
/** Metres to the nearest coach within which mouldings and people are worth drawing. */
const TRIM_NEAR = 95;
const PEOPLE_NEAR = 48;
/** Somebody this close may reach the platform, so the passengers take their seats. */
const DRESS_NEAR = 150;

/** One bay by lamplight as it looks from the far side of the valley. */
function lamplitBay(): THREE.DataTexture {
  const [w, h] = [32, 24];
  const bytes = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w - 0.5;
      const v = (y + 0.5) / h;
      const lamp = Math.exp(-((u / 0.13) ** 2) - ((v - 0.3) / 0.2) ** 2);
      let light = 0.2 + 0.34 * v + 0.75 * lamp;
      // Curtains at the sides, the seat backs between them, the rack above.
      if (Math.abs(u) > 0.42) light *= 0.45;
      else if (Math.abs(u) > 0.3 && v < 0.5) light *= 0.4;
      if (v > 0.84 && v < 0.9) light *= 0.6;
      const at = 4 * (y * w + x);
      bytes[at] = Math.min(255, 255 * light);
      bytes[at + 1] = Math.min(255, 214 * light);
      bytes[at + 2] = Math.min(255, 148 * light);
      bytes[at + 3] = 255;
    }
  const map = createColorDataTexture(bytes, w, h);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  return map;
}

const CLEAR = new THREE.Color('#8b9fa6');
const SHUT_DAY = new THREE.Color('#14242e');
const SHUT_NIGHT = new THREE.Color('#1d1810');
const shut = new THREE.Color();
const PANES = new THREE.MeshStandardMaterial({
  name: 'railway-coach-panes',
  color: CLEAR.clone(),
  emissive: '#ffffff',
  emissiveMap: lamplitBay(),
  emissiveIntensity: 0,
  roughness: 0.05,
  metalness: 0.1,
  envMapIntensity: 1.5,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
/** ART finStation: by day the coaches' windows mirror the sky. */
const PANE_SHINE = artOn('finStation') ? shineByDay(PANES, undefined, 0.002) : null;
/** How much of the glass shows itself close to, by day and by lamplight. */
const PANE_DAY = 0.24;
const PANE_NIGHT = 0.12;
/** Thin glass shows little of its own colour but still catches the sky. */
const SHEEN = { clear: 4, shut: 1.5 } as const;

const { smoothstep, lerp } = THREE.MathUtils;
const _matrix = new THREE.Matrix4();
const _at = new THREE.Vector3();

export function PanelledCoaches({
  placed,
  paint,
  onClick,
  rocking,
}: {
  readonly placed: PlacedCoaches;
  readonly paint: THREE.Material;
  readonly onClick: (event: ThreeEvent<MouseEvent>) => void;
  /** How hard she rocks just now, 0 to 1. */
  readonly rocking: () => number;
}) {
  const [shell, saloon] = useMemo(() => [buildPanelledCoach(), buildSaloon()] as const, []);
  useEffect(
    () => () => {
      for (const g of [shell.body, shell.trim, shell.glass, saloon]) g.dispose();
    },
    [shell, saloon]
  );
  const body = useRef<THREE.InstancedMesh>(null);
  const trim = useRef<THREE.InstancedMesh>(null);
  const inside = useRef<THREE.InstancedMesh>(null);
  const panes = useRef<THREE.InstancedMesh>(null);
  const people = useRef<THREE.Group>(null);
  const [near, setNear] = useState(false);
  useLayoutEffect(() => {
    placed.meshes = [body.current, trim.current, inside.current, panes.current];
    return () => void (placed.meshes = []);
  }, [placed]);

  useFrame(({ camera }) => {
    if (!body.current || !trim.current || !inside.current || !people.current) return;
    // The train shows itself as it places its coaches; until then they stand at the world's origin.
    if (!body.current.parent?.visible) return;
    camera.getWorldPosition(_at);
    let away = Infinity;
    const { x, y, z } = _at;
    for (let i = 0; i < COACHES; i++) {
      body.current.getMatrixAt(i, _matrix);
      _at.setFromMatrixPosition(_matrix);
      away = Math.min(away, Math.hypot(x - _at.x, y - _at.y, z - _at.z));
    }
    const closing = smoothstep(away, PANES_CLOSING, PANES_SHUT);
    trim.current.visible = away < TRIM_NEAR;
    inside.current.visible = closing < 1;
    people.current.visible = away < PEOPLE_NEAR;
    if (away < DRESS_NEAR && !near) setNear(true);
    const lamps = EXTERIOR_LAMP_LEVEL.value;
    PANES.opacity = lerp(lerp(PANE_DAY, PANE_NIGHT, lamps), 1, closing);
    PANES.color.copy(CLEAR).lerp(shut.copy(SHUT_DAY).lerp(SHUT_NIGHT, lamps), closing);
    PANES.metalness = 0.1 + 0.52 * closing;
    if (PANE_SHINE) PANE_SHINE.strength.value = (1 - lamps) * WINDOW_SHINE.value;
    PANES.envMapIntensity = lerp(SHEEN.clear, SHEEN.shut, closing);
    PANES.emissiveIntensity = 1.5 * lamps * closing;
    if (closing < 1) lightCoachAt(useGameSimulationStore.getState().gameTime, lamps);
  });

  return (
    <>
      <instancedMesh
        name="railway-coaches"
        ref={body}
        args={[shell.body, paint, COACHES]}
        onClick={onClick}
        castShadow
        receiveShadow
      />
      <instancedMesh
        name="railway-coach-trim"
        ref={trim}
        args={[shell.trim, paint, COACHES]}
        receiveShadow
      />
      <instancedMesh
        name="railway-coach-saloon"
        ref={inside}
        args={[saloon, COACH_INSIDE_MATERIAL, COACHES]}
        receiveShadow
      />
      <instancedMesh name="railway-coach-glass" ref={panes} args={[shell.glass, PANES, COACHES]} />
      <group ref={people} name="railway-passengers">
        <CoachPassengers groups={placed.groups} near={near} moving={rocking} />
      </group>
    </>
  );
}
