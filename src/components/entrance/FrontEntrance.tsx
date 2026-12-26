import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  doorDistance,
  doorSwing,
  ENTRANCE_TREES,
  FRONT_DOOR,
  stepDoors,
  type DoorState,
} from '../../constants/frontEntrance';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { crewNow } from '../../simulation/shiftChange/shiftPlan';
import { welcomerNow } from '../../simulation/welcome/welcomeWay';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { brickPathMaps } from '../../textures/brickPath';
import { applyWorldSurface, composeWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lightFromWindows } from '../infrastructure/windowSpill';
import { TreeStand } from '../scenery/valleyTrees/TreeStand';
import { YARD_GROUND_DEPTH } from '../truckbay/yardSurfaces';
import { buildDoorLeaf } from './doorLeaf';
import { buildBrickPath } from './pathGeometry';

/**
 * THE WAY IN FOR PEOPLE (art entry B23): the brick path from the coach stop, two
 * small apple trees over its flower beds, and the green double doors, which open
 * for whoever comes near. The porch round them is in the frontage's own meshes
 * (`frontPorch.ts`), and the plan is in `constants/frontEntrance.ts`.
 */
const TREES = ENTRANCE_TREES.map((tree) => ({ kind: 'apple' as const, ...tree }));
const noPick = () => {};
/** The leaves stop just short of square, against the painted lining. */
const TURN = THREE.MathUtils.degToRad(89);
/** Metres from which the glass in the doors is drawn. */
const PANES_WITHIN = 34;
const UP = new THREE.Vector3(0, 1, 0);
/** The bricks by day, and by lamplight: amber on red clay would outshine the lamps themselves. */
const BRICK_DAY = new THREE.Color('#ffffff');
const BRICK_NIGHT = new THREE.Color('#c6dade');

function pathMaterial() {
  const material = new THREE.MeshStandardMaterial({
    ...brickPathMaps(),
    roughness: 1,
    metalness: 0,
    ...YARD_GROUND_DEPTH.road,
  });
  material.name = 'brick-path';
  // The setts' own finish and light, so the two share one program.
  return composeWorldSurface(lightFromWindows(material), 'paving', {
    cacheKey: 'yard-paving-window-light-v1',
    overrides: { macro: 0.14, weatherWet: true, wetPools: 0.3 },
  });
}

function FrontDoors() {
  const still = useReducedMotion();
  const leaves = useRef<THREE.InstancedMesh>(null);
  const panes = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => {
    const { leaf, glass } = buildDoorLeaf();
    const paint = applyWorldSurface(
      new THREE.MeshStandardMaterial({
        name: 'front-door-paint',
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.06,
        envMapIntensity: 1.1,
        emissive: '#4a4c24',
      }),
      'painted'
    );
    const pane = new THREE.MeshStandardMaterial({
      name: 'front-door-glass',
      color: '#cfe3e6',
      roughness: 0.05,
      metalness: 0.1,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { leaf, glass, paint, pane };
  }, []);
  useEffect(() => () => Object.values(parts).forEach((part) => part.dispose()), [parts]);
  const motor = useRef<DoorState & { shown: number; people: THREE.Object3D | null }>({
    open: 0,
    alone: 60,
    shown: -1,
    people: null,
  });
  // Where the leaves can ever be: set by hand, or the first frame's turn would be kept.
  const bounds = useMemo(
    () => new THREE.Sphere(new THREE.Vector3(FRONT_DOOR.x, 1.1, FRONT_DOOR.wallZ), 2.1),
    []
  );
  const scratch = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      p: new THREE.Vector3(),
      one: new THREE.Vector3(1, 1, 1),
    }),
    []
  );
  const hang = useCallback(
    (open: number) => {
      if (!leaves.current || !panes.current) return;
      leaves.current.boundingSphere = panes.current.boundingSphere = bounds;
      const turn = doorSwing(open) * TURN;
      const { m, q, p, one } = scratch;
      for (let i = 0; i < 2; i++) {
        p.set(FRONT_DOOR.x + (i ? 1 : -1) * FRONT_DOOR.half, 0, FRONT_DOOR.wallZ + FRONT_DOOR.leaf);
        q.setFromAxisAngle(UP, i ? Math.PI - turn : turn);
        m.compose(p, q, one);
        leaves.current.setMatrixAt(i, m);
        panes.current.setMatrixAt(i, m);
      }
      leaves.current.instanceMatrix.needsUpdate = true;
      panes.current.instanceMatrix.needsUpdate = true;
    },
    [bounds, scratch]
  );
  // Shut in their frame from the start: until the first frame they stood at the middle of the hall.
  useLayoutEffect(() => hang(0), [hang]);
  useFrame(({ camera, scene }, delta) => {
    const state = motor.current;
    // The lamp over the doors falls on their paint.
    parts.paint.emissiveIntensity = EXTERIOR_LAMP_LEVEL.value * 0.16;
    let nearest = doorDistance(camera.position.x, camera.position.y, camera.position.z);
    if (!state.people?.parent) state.people = scene.getObjectByName('world-personnel') ?? null;
    if (state.people?.visible)
      for (const { position, visible } of state.people.children)
        if (visible) nearest = Math.min(nearest, doorDistance(position.x, position.y, position.z));
    if (welcomerNow.here)
      nearest = Math.min(nearest, doorDistance(welcomerNow.x, 0, welcomerNow.z));
    for (let i = 0; i < crewNow.count; i++)
      nearest = Math.min(nearest, doorDistance(crewNow.x[i], 0, crewNow.z[i]));
    // In a drill the doors are let go, and stand open until it is over.
    if (useGameSimulationStore.getState().emergencyDrillMode) nearest = 0;
    stepDoors(state, nearest, Math.min(delta, 0.25), still);
    if (!panes.current) return;
    // The panes are a few pixels wide from beyond the gate.
    const { x, y, z } = camera.position;
    panes.current.visible = Math.hypot(x - FRONT_DOOR.x, y, z - FRONT_DOOR.wallZ) < PANES_WITHIN;
    if (state.shown === state.open) return;
    state.shown = state.open;
    hang(state.open);
  });
  return (
    <>
      <instancedMesh
        ref={leaves}
        name="front-doors"
        args={[parts.leaf, parts.paint, 2]}
        receiveShadow
        raycast={noPick}
      />
      <instancedMesh
        ref={panes}
        name="front-door-glass"
        args={[parts.glass, parts.pane, 2]}
        raycast={noPick}
      />
    </>
  );
}

export function FrontEntrance() {
  const trees = useArtSwitch('E2');
  const path = useMemo(() => ({ geometry: buildBrickPath(), material: pathMaterial() }), []);
  useFrame(() => {
    const lamps = Math.min(1, EXTERIOR_LAMP_LEVEL.value);
    path.material.color.lerpColors(BRICK_DAY, BRICK_NIGHT, lamps);
  });
  useEffect(
    () => () => {
      path.geometry.dispose();
      path.material.dispose();
    },
    [path]
  );
  return (
    <group name="front-entrance" userData={{ noStaticBatch: true }}>
      <mesh name="brick-path" {...path} receiveShadow raycast={noPick} />
      <FrontDoors />
      {trees && <TreeStand trees={TREES} />}
    </group>
  );
}
