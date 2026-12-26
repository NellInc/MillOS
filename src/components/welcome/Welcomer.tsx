/**
 * THE WELCOMER (art entry C16), drawn: one body in world metres, on planned
 * steps. What they do is in `simulation/welcome/welcomer.ts`, and what their
 * hands say in `welcomeHands.ts`. Nobody on the roster: no lorry, forklift or
 * colleague changes anything for them, so the plant's figures cannot either.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { artOn } from '../../runtime/artSwitches';
import { turnBetween } from '../../simulation/footsteps';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import {
  HOME,
  LEAF_EDGE,
  WAIT,
  liftInTheWay,
  welcomerNow,
  type Spot,
} from '../../simulation/welcome/welcomeWay';
import { WELCOMER_WALK, Welcomer as Guide } from '../../simulation/welcome/welcomer';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { rememberWelcome, welcomed } from '../../stores/welcomeMemory';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { WorkerModel } from '../models/WorkerModel';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { carrySteps } from '../workers/workerFootwork';
import { WALK_VISITOR } from '../workers/workerPose';
import { createMotion } from '../yardLife/peopleOnFoot';
import { welcomeHands, type Seen } from './welcomeHands';
import { welcomerAppearance } from './welcomeLook';

/** Metres past which nobody is drawn, and past which no sun shadow is cast. */
const SEEN = 110;
const SHADOW = 45;
/** By their own door in these hours, once the player knows the way; at the gate always. */
const [COMES, GOES] = [6, 20.5];
/** Seconds for the hands to come up as they stop, and go down as they set off. */
const HANDS = 0.5;
/** A walker looks round to see that they are followed, every so often. */
const GLANCE = { every: 4.4, for: 1.3 } as const;
const FORKLIFTS = ['forklift-1', 'forklift-2'] as const;
/** Seconds after which a standing forklift is at work, not about to turn. */
const SETTLED = 6;
const { clamp } = THREE.MathUtils;

const eye = new THREE.Vector3();
const facing = new THREE.Vector3();
/** Out of the picture from here, or too far to notice. */
function outOfSight([x, z]: Spot): boolean {
  const dx = x - eye.x;
  const dz = z - eye.z;
  const away = Math.hypot(dx, dz);
  return away > 60 || (away > 2.5 && dx * facing.x + dz * facing.z < away * 0.3);
}

export function Welcomer() {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const root = useRef<THREE.Group>(null);
  const colleagues = useRef<{ group: THREE.Object3D | null; look: number }>({
    group: null,
    look: 0,
  });
  const casts = useRef<{ near: boolean | null; look: number }>({ near: null, look: 0 });
  const appearance = useMemo(welcomerAppearance, []);
  const segments = useRef(0);
  segments.current = getTerrainGridSegments(quality);
  const parts = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    const cue: FlourTestCue = {
      state: createFlourTestState(),
      seconds: 0,
      weight: 1,
      fromBody: true,
      bare: true,
    };
    const guide = new Guide(welcomed(), (x, z) =>
      sampleWalkingGroundHeight(x, z, segments.current)
    );
    return {
      clock: createPresentedClock(gameDay * 24 + gameTime),
      guide,
      cue,
      motion: createMotion(1.7),
      steps: Object.assign(guide.state, { style: WELCOMER_WALK, grip: 1 }),
      position: [0, 0, 0] as [number, number, number],
      visitor: { active: false, x: 0, z: 0 },
      seen: { yaw: 0, pitch: 0, watching: false } as Seen,
      leaf: [0, 0, 0] as [number, number, number],
      /** Seconds each forklift has stood. */
      lifts: [0, 0],
      glance: 0,
      met: guide.met,
      present: true,
    };
  }, []);

  // A door must not wait for somebody who has been taken out of the world.
  useEffect(
    () => () => {
      welcomerNow.here = false;
    },
    []
  );

  useFrame(({ camera, scene }, delta) => {
    const body = root.current;
    if (!body) return;
    const { clock, guide, cue, motion, steps, position, visitor, seen, leaf, lifts } = parts;
    const game = useGameSimulationStore.getState();
    stepPresentedClock(clock, game, delta);
    const dt = clock.moving ? Math.min(Math.max(delta, 0), 0.1) : 0;
    camera.getWorldPosition(eye);
    camera.getWorldDirection(facing);
    visitor.active = firstPersonPose.active && !useForkliftDriveStore.getState().drivenId;
    visitor.x = firstPersonPose.x;
    visitor.z = firstPersonPose.z;
    const here: Spot = [guide.state.x, guide.state.z];
    const unseen = outOfSight(here) && outOfSight(HOME) && outOfSight(WAIT);

    // Somebody or something in the next step or two of their way.
    let held: boolean | 'forklift' = false;
    if (guide.stage === 'leading' || guide.stage === 'leaving') {
      const { x, z, yaw } = guide.state;
      const [aheadX, aheadZ] = [x + Math.sin(yaw) * 1.4, z + Math.cos(yaw) * 1.4];
      const known = colleagues.current;
      if (!known.group?.parent && known.look-- <= 0) {
        known.look = 120;
        known.group = scene.getObjectByName('world-personnel') ?? null;
      }
      if (known.group?.visible)
        for (const { position: p, visible } of known.group.children)
          if (visible && Math.hypot(p.x - aheadX, p.z - aheadZ) < 0.75) held = true;
      for (let i = 0; i < FORKLIFTS.length; i++) {
        const lift = positionRegistry.get(FORKLIFTS[i]);
        if (!lift) continue;
        lifts[i] = lift.isStopped ? lifts[i] + dt : 0;
        if (liftInTheWay(x, z, yaw, lift, lifts[i] > SETTLED)) held = 'forklift';
      }
    }
    if (dt > 0) guide.step(dt, visitor, held, unseen, reduced);
    if (guide.met && !parts.met) {
      parts.met = true;
      rememberWelcome();
    }

    const { state, stage } = guide;
    const hour = ((clock.hour % 24) + 24) % 24;
    const about = stage !== 'home' || (hour >= COMES && hour < GOES);
    if (about !== parts.present && (unseen || clock.cut || !visitor.active)) parts.present = about;
    body.position.set(state.x, state.y, state.z);
    body.rotation.y = state.yaw;
    const away = eye.distanceTo(body.position);
    body.visible = enabled && parts.present && away < SEEN;
    welcomerNow.here = body.visible;
    welcomerNow.x = state.x;
    welcomerNow.z = state.z;
    motion.enabled = body.visible && clock.moving && !reduced;
    if (!body.visible) return;
    castNear(body, away < SHADOW, casts.current);

    const walking = guide.walker.walking && state.walk > 0.02;
    motion.activity = walking ? 'walking' : 'idle';
    motion.groundSpeed = walking && motion.enabled ? state.speed : 0;
    motion.gaitScale = 1;
    motion.forwardTransfer = walking ? 1 : 0;
    motion.animationInterval = away < 18 ? 1 / 60 : away < 45 ? 1 / 30 : 1 / 15;
    position[0] = state.x;
    position[1] = state.y;
    position[2] = state.z;
    carrySteps(motion, { position, steps }, state.yaw, 0);

    // Eyes: to the newcomer when standing, and round to them now and then on the way.
    const bearing = turnBetween(state.yaw, Math.atan2(visitor.x - state.x, visitor.z - state.z));
    seen.watching = guide.watching && Math.abs(bearing) < 1.7;
    seen.yaw = bearing;
    seen.pitch = clamp(
      Math.atan2(state.y + appearance.heightScale * 1.59 - eye.y, Math.max(0.6, guide.distance)),
      -0.4,
      0.4
    );
    const greets = guide.gesture === 'wave' || guide.gesture === 'hello';
    motion.encounterId = greets && visitor.active ? WALK_VISITOR : null;
    motion.encounterPitch = seen.pitch;
    if (walking) {
      parts.glance = (parts.glance + dt) % GLANCE.every;
      motion.attentionYaw =
        guide.watching && parts.glance > GLANCE.every - GLANCE.for ? Math.sign(bearing) * 0.6 : 0;
    } else {
      parts.glance = 0;
      motion.attentionYaw = motion.encounterId ? clamp(bearing, -0.88, 0.88) : 0;
    }

    // A hand still showing the way comes down over the first steps.
    const hands = !walking || (guide.gesture === 'way' && guide.gestureAt < 1.9);
    cue.weight = reduced ? Number(hands) : clamp(cue.weight + (hands ? dt : -dt) / HANDS, 0, 1);
    motion.labTest = cue.weight > 0 ? cue : undefined;
    if (!motion.labTest) return;
    let edge: typeof leaf | null = null;
    if (stage === 'door' && artOn('B23')) {
      const dx = LEAF_EDGE.x - state.x;
      const dz = LEAF_EDGE.z - state.z;
      const [cos, sin] = [Math.cos(state.yaw), Math.sin(state.yaw)];
      leaf[0] = dx * cos - dz * sin;
      leaf[1] = LEAF_EDGE.y - state.y;
      leaf[2] = dx * sin + dz * cos;
      edge = leaf;
    }
    // With less motion a gesture is one held pose, taken from its middle.
    const t = reduced && guide.gesture !== 'none' ? 1.1 : guide.gestureAt;
    welcomeHands(cue.state, guide.gesture, t, guide.gestureTurn, seen, edge);
  }, -1);

  return (
    <group name="mill-welcome" userData={{ noStaticBatch: true, dynamic: true }}>
      <group ref={root} name="mill-welcomer" visible={false}>
        <WorkerModel appearance={appearance} motion={parts.motion} />
      </group>
    </group>
  );
}

/** Their sun shadow is a pixel or two from far off: cast up close only. */
function castNear(
  body: THREE.Object3D,
  near: boolean,
  now: { near: boolean | null; look: number }
) {
  // The far body is only made on the way out, so this looks again now and then.
  if (now.near === near && --now.look > 0) return;
  now.near = near;
  now.look = 40;
  body.traverse((part) => {
    if (!near && part.castShadow) {
      part.castShadow = false;
      part.userData.castsUpClose = true;
    } else if (near && part.userData.castsUpClose) part.castShadow = true;
  });
}
