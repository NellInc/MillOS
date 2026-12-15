import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WorkerModel } from '../models/WorkerModel';
import { getWorkerAppearance, type WorkerMotionState } from '../workers/workerTypes';
import ErrorBoundary from '../ErrorBoundary';

// Seat coordinates are the top of the cushion. The same wheel coordinates
// place the torus in the coachwork and both hands in the seated rig.
export interface DrivingStation {
  seat: [number, number, number];
  scale: number;
  wheel: [number, number, number];
  tilt: number;
  radius: number;
}

export function DrivingSeat({
  station,
  id,
  shirt,
}: {
  station: DrivingStation;
  id: string;
  shirt: string;
}) {
  const group = useRef<THREE.Group>(null);
  const reduced = useReducedMotion();
  const crew = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const [x, y, z] = station.seat;
  const { scale, wheel, tilt, radius } = station;
  const base = y - 0.46 * scale;
  const actor = useMemo(
    () => ({
      appearance: getWorkerAppearance('Passenger', shirt, id),
      point: new THREE.Vector3(),
      previous: NaN,
      motion: {
        activity: 'break',
        groundSpeed: 0,
        seated: true,
        enabled: false,
        phase: id.length * 0.718,
        seat: { amount: 1, support: 1, x: 0, z: 0, yaw: 0 },
        drive: {
          wheelX: (wheel[0] - x) / scale,
          wheelY: (wheel[1] - base) / scale,
          wheelZ: (wheel[2] - z) / scale,
          tilt,
          radius: radius / scale,
          rimTurn: 0,
          lookYaw: 0,
        },
        animationInterval: 1 / 24,
      } as WorkerMotionState,
    }),
    [base, id, radius, scale, shirt, tilt, wheel, x, z]
  );
  useFrame(({ camera }, delta) => {
    const root = group.current;
    if (!root?.parent) return;
    const game = useGameSimulationStore.getState();
    root.getWorldPosition(actor.point);
    const near = camera.position.distanceToSquared(actor.point) < 48 * 48;
    root.visible = near;
    const moving =
      !reduced && near && game.gameSpeed > 0 && game.isTabVisible && !game.timeOfDayHeld;
    actor.motion.enabled = moving;
    const yaw = root.parent.rotation.y;
    const cue = actor.motion.drive!;
    if (!near || reduced) {
      cue.rimTurn = cue.lookYaw = 0;
    } else if (moving && delta > 0 && Number.isFinite(actor.previous)) {
      const turn = THREE.MathUtils.clamp(Math.sin(yaw - actor.previous) / delta, -0.8, 0.8);
      cue.rimTurn = THREE.MathUtils.damp(cue.rimTurn, turn, 6, delta);
      cue.lookYaw = THREE.MathUtils.damp(cue.lookYaw, turn * 0.54, 5, delta);
    }
    actor.previous = yaw;
  });
  return crew ? (
    <group name="driving-seat" ref={group} scale={scale} position={[x, base, z]}>
      <ErrorBoundary fallback={null}>
        <WorkerModel appearance={actor.appearance} motion={actor.motion} />
      </ErrorBoundary>
    </group>
  ) : null;
}
