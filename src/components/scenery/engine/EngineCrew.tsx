import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import ErrorBoundary from '../../ErrorBoundary';
import { WorkerModel } from '../../models/WorkerModel';
import { createFlourTestState, type FlourTestCue } from '../../workers/flourTest';
import {
  getWorkerAppearance,
  type WorkerAppearance,
  type WorkerMotionState,
} from '../../workers/workerTypes';
import { RailwayGeometry } from '../railwayGeometry';
import {
  createStokerPose,
  DRIVER_ROOT,
  sampleDriver,
  sampleStoker,
  SHOVEL,
  type StokerPose,
} from './crewPose';
import { ENGINE } from './engineLayout';

/** The train's clock for whoever rides on her: written by the train, read here. */
export interface CrewClock {
  /** Seconds from the middle of her stand, and the seconds after it that she starts. */
  at: number;
  starts: number;
  visible: boolean;
}

/** How near a player has to be for two people in a cab to be worth drawing, m. */
export const CREW_REACH = 46;
/** Seconds the bodies go on moving after the clock has stopped, so they settle. */
const SETTLE = 0.4;

const overalls = (id: string, colour: string, skin: string): WorkerAppearance => ({
  ...getWorkerAppearance('Passenger', colour, id),
  bodyType: 'masculine',
  coachRole: 'driver',
  hairStyle: 'short',
  skinTone: skin,
  pantsColor: '#2b3b4d',
  heightScale: 1,
  bodyScale: 1,
});

/** A fireman's shovel, its grip at the origin and its blade ahead. */
function buildShovel(): THREE.BufferGeometry {
  const shovel = new RailwayGeometry();
  const { length, blade } = SHOVEL;
  shovel.cylinder(
    0.016,
    0.018,
    length - blade - 0.02,
    [0, 0, (length - blade) / 2],
    '#8a6a42',
    8,
    'z'
  );
  shovel.cylinder(0.015, 0.015, 0.13, [0, 0, 0], '#8a6a42', 8, 'x');
  shovel.box([0.03, 0.03, 0.12], [0, -0.005, length - blade], '#4a4d4f');
  // A dished steel blade: a floor and two low sides.
  shovel.box([0.23, 0.008, blade], [0, -0.03, length - blade / 2], '#6f7476');
  for (const side of [-1, 1])
    shovel.box(
      [0.008, 0.05, blade - 0.05],
      [side * 0.115, -0.008, length - blade / 2 - 0.02],
      '#6f7476'
    );
  shovel.box([0.23, 0.06, 0.008], [0, -0.004, length - blade], '#6f7476');
  return shovel.finish('fireman-shovel');
}
/** What is on the blade when he lifts it. */
function buildShovelful(): THREE.BufferGeometry {
  const coal = new RailwayGeometry();
  for (let i = 0; i < 9; i++)
    coal.add(
      new THREE.IcosahedronGeometry(0.036 + 0.012 * (i % 3), 0)
        .rotateY(i * 1.9)
        .translate(
          ((i % 3) - 1) * 0.06,
          0.005 + 0.02 * (i % 2),
          SHOVEL.length - 0.24 + Math.floor(i / 3) * 0.08
        ),
      '#17181a'
    );
  return coal.finish('fireman-shovelful');
}

interface Hand {
  motion: WorkerMotionState;
  cue: FlourTestCue;
}
const duty = (seated: boolean, phase: number): Hand => {
  const cue: FlourTestCue = { state: createFlourTestState(), seconds: 0, weight: 1 };
  return {
    cue,
    motion: {
      activity: seated ? 'break' : 'idle',
      groundSpeed: 0,
      seated,
      phase,
      enabled: false,
      animationInterval: 1 / 30,
      labTest: cue,
    },
  };
};

/**
 * The driver on his perch and the stoker with his shovel (D10), in the engine's
 * own frame. They are drawn only for somebody near enough to see them, and move
 * only while the train's clock does.
 */
export function EngineCrew({
  clock,
  material,
  onFire,
}: {
  readonly clock: CrewClock;
  readonly material: THREE.Material;
  /** Told how far the firehole is open. */
  readonly onFire: (open: number) => void;
}) {
  const wanted = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const root = useRef<THREE.Group>(null);
  const stokerRoot = useRef<THREE.Group>(null);
  const shovel = useRef<THREE.Group>(null);
  const shovelful = useRef<THREE.Mesh>(null);
  const shapes = useMemo(() => ({ shovel: buildShovel(), coal: buildShovelful() }), []);
  useEffect(
    () => () => {
      shapes.shovel.dispose();
      shapes.coal.dispose();
    },
    [shapes]
  );
  const crew = useMemo(() => {
    const driver = duty(true, 0.9);
    const stoker = duty(false, 2.3);
    return {
      driver,
      stoker,
      pose: createStokerPose() as StokerPose,
      driverLook: overalls('riverside-driver', '#35506b', '#d9a184'),
      stokerLook: overalls('riverside-stoker', '#5a6067', '#80523d'),
      point: new THREE.Vector3(),
      last: Number.NaN,
      still: 0,
    };
  }, []);

  useFrame(({ camera }, delta) => {
    const group = root.current;
    if (!group?.parent) return;
    group.parent.getWorldPosition(crew.point);
    const near =
      clock.visible && camera.position.distanceToSquared(crew.point) < CREW_REACH * CREW_REACH;
    group.visible = near;
    crew.driver.motion.saloonHidden = crew.stoker.motion.saloonHidden = !near;
    const { pose, driver, stoker } = crew;
    crew.still = clock.at === crew.last ? crew.still + delta : 0;
    crew.last = clock.at;
    driver.motion.enabled = stoker.motion.enabled = near && crew.still < SETTLE;
    sampleStoker(clock.at, clock.starts, pose, stoker.cue.state);
    onFire(pose.fire);
    if (!near) return;
    sampleDriver(clock.at, clock.starts, driver.cue.state);
    if (stokerRoot.current) stokerRoot.current.rotation.y = pose.heading;
    if (shovel.current) {
      const { x, y, z, pitch, yaw } = pose.shovel;
      shovel.current.position.set(x, y, z);
      shovel.current.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    if (shovelful.current) shovelful.current.visible = pose.shovel.coal > 0.5;
  }, -1);

  if (!wanted) return null;
  const { stoker: feet } = ENGINE;
  return (
    <group ref={root} name="railway-engine-crew" visible={false}>
      <ErrorBoundary fallback={null}>
        <group position={[...DRIVER_ROOT]}>
          <WorkerModel appearance={crew.driverLook} motion={crew.driver.motion} ridesShuttle />
        </group>
        <group ref={stokerRoot} position={[feet.x, ENGINE.floorY + 0.03, feet.z]}>
          <WorkerModel appearance={crew.stokerLook} motion={crew.stoker.motion} ridesShuttle />
          <group ref={shovel} dispose={null}>
            <mesh geometry={shapes.shovel} material={material} />
            <mesh ref={shovelful} geometry={shapes.coal} material={material} visible={false} />
          </group>
        </group>
      </ErrorBoundary>
    </group>
  );
}
