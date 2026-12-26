/**
 * What moves in the castle's court (art entry F5): the fountain's water, drawn
 * only near by, and the view through the telescope on the terrace. All that
 * stands still is in the castle's own craft mesh (`castleCourtyard.ts`,
 * `castleBelvedere.ts`).
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FOUNTAIN } from '../../constants/castleCourt';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { getFountainWaterTextures } from '../../textures/scenerySurfaceMaps';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { atTelescope, telescopeFov } from '../../utils/telescopeView';
import { applyFountainFoam, applyWaterRipples } from '../../utils/waterAppearance';
import { NearDetail } from '../infrastructure/NearDetail';
import { BOWL } from './castleCourtyard';

const { x: X, z: Z, water: WATER } = FOUNTAIN;
const PERIOD = Math.PI * 2000;
const EIGHTH = Math.PI / 8;

/** A flat sheet of `sides` corners with its picture laid on by the metre. */
function sheet(radius: number, y: number, sides: number, turn = 0) {
  const g = new THREE.CircleGeometry(radius, sides).rotateX(-Math.PI / 2).rotateY(turn);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.7, p.getZ(i) * 0.7);
  return g.translate(X, y, Z);
}
const joined = (parts: THREE.BufferGeometry[], name: string) => {
  const g = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  g.name = name;
  return g;
};

function buildWater() {
  const maps = getFountainWaterTextures();
  // The village moves its own copies: these keep the court's time.
  const [water, normal, fall] = [maps.water.clone(), maps.normal.clone(), maps.fall.clone()];
  for (const map of [water, normal, fall]) map.needsUpdate = true;
  const time = { value: 0 };
  const surface = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: water,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    metalness: 0,
    envMapIntensity: 1.35,
  });
  applyWaterRipples(surface, time, 'fountain');
  const streams = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: fall,
    transparent: true,
    opacity: 0.7,
    roughness: 0.08,
    metalness: 0,
    envMapIntensity: 1.35,
    depthWrite: false,
  });
  const foam = new THREE.MeshStandardMaterial({
    color: '#d6e6ec',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  applyFountainFoam(foam, time);

  const falls: THREE.BufferGeometry[] = [];
  const landings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4) + EIGHTH;
    const at = (r: number, y: number) =>
      new THREE.Vector3(X + r * Math.sin(a), y, Z + r * Math.cos(a));
    const path = new THREE.QuadraticBezierCurve3(
      at(BOWL.radius + 0.05, BOWL.lip + 0.02),
      at(BOWL.radius + 0.22, BOWL.lip + 0.01),
      at(BOWL.radius + 0.3, WATER)
    );
    const stream = new THREE.TubeGeometry(path, 14, 0.03, 6, false);
    // Wide where it leaves the lip, drawn thin as it falls.
    const p = stream.getAttribute('position');
    for (let k = 0; k <= 14; k++) {
      const c = path.getPointAt(k / 14);
      const w = 1.7 - 1.0 * (k / 14) ** 0.6;
      for (let j = 0; j <= 6; j++) {
        const n = k * 7 + j;
        p.setXYZ(
          n,
          c.x + (p.getX(n) - c.x) * w,
          c.y + (p.getY(n) - c.y) * 0.7,
          c.z + (p.getZ(n) - c.z) * w
        );
      }
    }
    falls.push(stream);
    const end = at(BOWL.radius + 0.3, WATER + 0.012);
    landings.push(
      new THREE.CircleGeometry(0.15, 16).rotateX(-Math.PI / 2).translate(end.x, end.y, end.z)
    );
  }
  return {
    time,
    water,
    normal,
    fall,
    surface,
    streams,
    foam,
    sheets: joined(
      [sheet(1.2, WATER, 8, EIGHTH), sheet(0.6, BOWL.lip + 0.02, 20)],
      'castle-fountain-water'
    ),
    falls: joined(falls, 'castle-fountain-streams'),
    landings: joined(landings, 'castle-fountain-landings'),
  };
}

const FountainWater: React.FC = () => {
  const reduced = useReducedMotion();
  const w = useMemo(buildWater, []);
  useEffect(
    () => () => {
      for (const part of [w.water, w.normal, w.fall, w.surface, w.streams, w.foam]) part.dispose();
      for (const g of [w.sheets, w.falls, w.landings]) g.dispose();
    },
    [w]
  );
  useFrame((_, delta) => {
    const { isTabVisible, gameSpeed } = useGameSimulationStore.getState();
    if (reduced || !isTabVisible || gameSpeed <= 0) return;
    const step = Math.min(delta, 0.1);
    w.time.value = (w.time.value + step) % PERIOD;
    w.water.offset.set((w.water.offset.x + step * 0.02) % 1, (w.water.offset.y + step * 0.035) % 1);
    w.normal.offset.copy(w.water.offset);
    w.fall.offset.x = (w.fall.offset.x - step * 0.65) % 1;
  });
  return (
    <>
      <NearDetail
        name="castle-fountain-water"
        geometry={w.sheets}
        material={w.surface}
        within={90}
      />
      <NearDetail
        name="castle-fountain-streams"
        geometry={w.falls}
        material={w.streams}
        within={90}
      />
      <NearDetail name="castle-fountain-foam" geometry={w.landings} material={w.foam} within={40} />
    </>
  );
};

/** Inner edge of the dark round the eyepiece, in half heights of the picture, and where it is full. */
const EDGE = [1.1, 1.24, 3.2] as const;
function eyepiece() {
  const around = 64;
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  EDGE.forEach((r, k) => {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      position.push(r * Math.cos(a), r * Math.sin(a), 0);
      colour.push(0.004, 0.004, 0.005, k ? 1 : 0);
      if (!k) continue;
      const [p, q] = [(k - 1) * around, k * around];
      const j = (i + 1) % around;
      index.push(p + i, q + i, q + j, p + i, q + j, p + j);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  g.setIndex(index);
  return g;
}

/** Metres. The glass looks over its own tube and the balustrade. */
const PAST_THE_RAIL = 4;
const _ahead = new THREE.Vector3();
const _at = new THREE.Vector3();
const _size = new THREE.Vector3();
/** Eases the walker's lens to the telescope's while they stand at it, with a dark round about the view. */
const TelescopeView: React.FC = () => {
  const reduced = useReducedMotion();
  const ref = useRef<THREE.Mesh>(null);
  const now = useRef({ through: false, amount: 0, from: 75, near: 0.5 });
  const ring = useMemo(
    () => ({
      geometry: eyepiece(),
      material: new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    }),
    []
  );
  useEffect(
    () => () => {
      ring.geometry.dispose();
      ring.material.dispose();
    },
    [ring]
  );
  useFrame(({ camera }, delta) => {
    const mesh = ref.current;
    const state = now.current;
    if (!mesh || !(camera instanceof THREE.PerspectiveCamera)) return;
    if (!firstPersonPose.active) {
      // The walk puts its own lens back as it ends.
      if (state.amount && camera.near === PAST_THE_RAIL) {
        camera.near = state.near;
        camera.updateProjectionMatrix();
      }
      state.through = false;
      state.amount = 0;
      mesh.visible = false;
      return;
    }
    state.through = atTelescope(firstPersonPose, state.through);
    const goal = state.through ? 1 : 0;
    if (state.amount === goal && !goal) return;
    if (state.amount === 0) {
      state.from = camera.fov;
      state.near = camera.near;
    }
    const step = reduced ? 1 : Math.min(delta, 0.1) / 0.9;
    state.amount =
      goal > state.amount ? Math.min(1, state.amount + step) : Math.max(0, state.amount - step);
    camera.fov = state.amount === 0 ? state.from : telescopeFov(state.from, state.amount);
    camera.near = state.amount > 0.9 ? PAST_THE_RAIL : state.near;
    camera.updateProjectionMatrix();
    mesh.visible = state.amount > 0.05;
    // Just past the near plane, and opened wide while the eye comes up to the glass.
    const away = camera.near * 1.5;
    const size =
      away * Math.tan((camera.fov * Math.PI) / 360) * (1 + 1.6 * (1 - state.amount) ** 2);
    _at.copy(camera.position).addScaledVector(camera.getWorldDirection(_ahead), away);
    mesh.matrixWorld.compose(_at, camera.quaternion, _size.setScalar(size));
  });
  return (
    <mesh
      ref={ref}
      name="castle-telescope-eyepiece"
      geometry={ring.geometry}
      material={ring.material}
      visible={false}
      frustumCulled={false}
      // It rides the eye, not the castle: its place in the world is written straight in.
      matrixWorldAutoUpdate={false}
      renderOrder={999}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
  );
};

/** Mount the first in the castle's frame, less its sink; the second anywhere. */
export { FountainWater as CastleFountainWater, TelescopeView };
