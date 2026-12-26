/**
 * THE YARD HAND AT THE GRATE (art entry D6), and the wheat that missed it.
 *
 * Leans on a broom while a lorry backs in or pulls out, and sweeps the spilt
 * grain back to the kerb when the place is clear. Steps back while a body goes up,
 * and after its last grain comes up to the kerb again for three strokes. On from six to eight,
 * and only comes or goes while nobody is near. Drawn, not counted: no figure of
 * the plant knows of them. In the docked lorry's metres (`GrainIntake.tsx`).
 */
import { useFrame } from '@react-three/fiber';
import { Suspense, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WorkerModel } from '../models/WorkerModel';
import { getWorkerAppearance } from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import { RECEIVING_STAND } from './grainIntakeParts';
import { GRAIN_INTAKE_NOW, LONG_AGO } from './grainTipMotion';
import {
  BACK_OFF_SECONDS,
  broomGeometry,
  createBroomCue,
  createSweeperSteps,
  poseBroom,
  sampleBroom,
  spiltAt,
  SPILL,
  standsOff,
  stepOff,
  SWEEPER,
  sweepingAt,
  sweepsAfter,
} from './sweeperWork';

/** Metres: past these the grains, and the sweeper, are not drawn. */
const GRAINS_SEEN = 32;
const SWEEPER_SEEN = 48;
/** From inside the hall they are behind its glass: only from by the dock door. */
const SEEN_FROM_THE_HALL = 24;
/** Seconds to take the broom up or lean on it. */
const TAKE_UP = 1.3;
/** A lorry moving within this many metres of its stand has the place to itself. */
const LORRY_NEAR = 24;

const BROOM_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'yard-broom',
  color: '#ffffff',
  vertexColors: true,
  roughness: 0.85,
  metalness: 0,
});

export interface LorryNow {
  readonly active: boolean;
  readonly x: number;
  readonly z: number;
  readonly speed: number;
}
/** Whether the sweeper may be at the kerb: nothing is up, pouring or on the move. */
export function placeIsClear(lorry: LorryNow, tilt: number, pour: number): boolean {
  return !(tilt > 0.005 || pour > 0) && !lorryMoves(lorry);
}
function lorryMoves(lorry: LorryNow): boolean {
  const near = Math.hypot(lorry.x - RECEIVING_STAND.x, lorry.z - RECEIVING_STAND.z) < LORRY_NEAR;
  return lorry.active && near && Math.abs(lorry.speed) > 0.02;
}

const spot = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const turn = new THREE.Euler();
const tone = new THREE.Color();
/** Lays every grain once, each turned and toned its own way. */
function layGrains(mesh: THREE.InstancedMesh | null): void {
  if (!mesh) return;
  for (let i = 0; i < SPILL.count; i += 1) {
    turn.set(0, i * 2.39996, 0.3 * Math.sin(i * 1.7));
    matrix.makeRotationFromEuler(turn).setPosition(spiltAt(i, spot));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tone.setScalar(0.72 + 0.28 * Math.abs(Math.sin(i * 12.9898))));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export interface IntakeSweeperProps {
  readonly stateRef: MutableRefObject<LorryNow>;
  /** What the loose kernels of the pour are made of. */
  readonly wheat: THREE.Material;
}

export function IntakeSweeper({ stateRef, wheat }: IntakeSweeperProps) {
  const reduced = useReducedMotion();
  const peopled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const root = useRef<THREE.Group>(null);
  const broom = useRef<THREE.Mesh>(null);
  const grains = useRef<THREE.InstancedMesh>(null);
  const person = useMemo(() => {
    const cue = createBroomCue();
    return {
      cue,
      appearance: {
        ...getWorkerAppearance('Operator', '#4d5f6b', SWEEPER.id),
        hasHardHat: true,
        hasVest: true,
        hasGloves: false,
        hasSafetyGlasses: false,
        hasHearingProtection: false,
        hasToolBelt: false,
      },
      motion: { ...createMotion(2.1), labTest: cue, steps: createSweeperSteps() },
    };
  }, []);
  const live = useMemo(
    () => ({
      present: false,
      hour: Number.NaN,
      seconds: Number.NaN,
      /** Seconds since the last grain of the lorry that stands here fell. */
      sinceLast: LONG_AGO,
      back: 0,
    }),
    []
  );

  useFrame(({ camera }) => {
    const away = Math.hypot(
      camera.position.x + SWEEPER.x,
      camera.position.y,
      camera.position.z - RECEIVING_STAND.z + SWEEPER.z
    );
    if (grains.current) grains.current.visible = away < GRAINS_SEEN;
    if (!root.current) return;
    const game = useGameSimulationStore.getState();
    const hour = game.gameTime;
    if (away > SWEEPER_SEEN || !(Math.abs(hour - live.hour) < 0.5))
      live.present = hour >= 6 && hour < 20 && !game.emergencyActive && !game.emergencyDrillMode;
    live.hour = hour;
    const { x, z } = camera.position;
    const indoors = Math.abs(x) < 40 && Math.abs(z) < 50;
    const shown = peopled && live.present && away < (indoors ? SEEN_FROM_THE_HALL : SWEEPER_SEEN);
    root.current.visible = shown;
    const { cue, motion } = person;
    motion.enabled = shown && !reduced;
    motion.animationInterval = away < 16 ? 1 / 60 : away < 28 ? 1 / 30 : 1 / 15;
    if (!shown) return;
    const now = GRAIN_INTAKE_NOW;
    const passed = now.seconds - live.seconds;
    live.seconds = now.seconds;
    // A leap of the clock finds them as they would be by then.
    const goes = passed >= 0 && passed < 1.5;
    if (now.pour > 0 || now.ran === 0) live.sinceLast = now.tilt > 0.01 ? 0 : LONG_AGO;
    else live.sinceLast += goes ? passed : LONG_AGO;
    const off = !reduced && standsOff(now.tilt, live.sinceLast);
    live.back = goes
      ? Math.max(0, Math.min(1, live.back + (off ? passed : -passed) / BACK_OFF_SECONDS))
      : Number(off);
    const metres = stepOff(motion.steps, live.back);
    root.current.position.set(
      SWEEPER.x - Math.sin(SWEEPER.yaw) * metres,
      0,
      SWEEPER.z - Math.cos(SWEEPER.yaw) * metres
    );
    const works =
      !reduced &&
      live.back === 0 &&
      (sweepsAfter(live.sinceLast)
        ? !lorryMoves(stateRef.current)
        : placeIsClear(stateRef.current, now.tilt, now.pour) && sweepingAt(now.seconds));
    const busy = goes
      ? Math.max(0, Math.min(1, cue.busy + (works ? passed : -passed) / TAKE_UP))
      : Number(works);
    sampleBroom(cue, reduced ? 0 : now.seconds, busy, Math.sin(Math.PI * live.back) ** 2);
    if (broom.current) poseBroom(broom.current, cue);
  });

  return (
    <>
      <instancedMesh
        ref={(mesh) => {
          grains.current = mesh;
          layGrains(mesh);
        }}
        name="grain-intake-spill"
        args={[SPILL.shape, wheat, SPILL.count]}
        receiveShadow
      />
      <group
        ref={root}
        name={SWEEPER.id}
        position={[SWEEPER.x, 0, SWEEPER.z]}
        rotation-y={SWEEPER.yaw}
        visible={false}
        userData={{ noStaticBatch: true, dynamic: true }}
      >
        <Suspense fallback={null}>
          <WorkerModel appearance={person.appearance} motion={person.motion} />
        </Suspense>
        <mesh
          ref={broom}
          name="yard-broom"
          geometry={broomGeometry()}
          material={BROOM_MATERIAL}
          castShadow
          receiveShadow
        />
      </group>
    </>
  );
}
