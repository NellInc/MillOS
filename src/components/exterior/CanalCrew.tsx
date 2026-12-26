/**
 * The three who work the boat and the lock (ART E8boat): one steers, and one keeps each
 * lockside. What each does follows from the hour (`simulation/canalWork.ts`) and where
 * the hands are from the gates and the tiller now (`canalCrewHands.ts`). Nobody on the
 * roster, no names, and nothing of the plant's changes for them.
 *
 * They are placed after the boat, in the same frame, so the steerer rides with her.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { canalTillerAngle } from '../../simulation/canalVoyage';
import {
  CANAL_HANDS,
  createCrewPose,
  sampleCanalCrew,
  type CanalHand,
  type CrewPose,
} from '../../simulation/canalWork';
import { WALK_STYLES } from '../../simulation/walkStyles';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { passByHidden } from '../../utils/passByHidden';
import { findHand, hollow, type Hand } from '../market/holds';
import { keeperThing } from '../market/keeperThings';
import { marketAppearance } from '../market/marketCast';
import { MARKET_MATERIAL } from '../market/marketThings';
import { WorkerModel } from '../models/WorkerModel';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { dressKey, useWinterDress, winterDress } from '../workers/winterDress';
import { carrySteps } from '../workers/workerFootwork';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import { canalCargoNow, canalFollowers, canalVoyageNow, type CanalFrame } from './canalVoyageNow';
import { WINDLASS, crewHands } from './canalCrewHands';
import { canalLawnRise } from './canalLockLawn';

/** Metres past which nobody is drawn, and past which nothing in a hand is. */
const SEEN = 46;
const HELD_SEEN = 24;

const LOOKS: Record<CanalHand, Partial<WorkerAppearance>> = {
  steerer: {
    kerchief: '#a63b2c',
    bodyType: 'feminine',
    skinTone: '#8d5c42',
    hairColor: '#1d1614',
    hairStyle: 'ponytail',
    eyeColor: '#2f211a',
    uniformColor: '#2b4663',
    pantsColor: '#3a332d',
    heightScale: 0.99,
    bodyScale: 1.01,
  },
  west: {
    kerchief: null,
    bodyType: 'masculine',
    skinTone: '#e6b596',
    hairColor: '#8a4a26',
    hairStyle: 'short',
    moustache: 'natural',
    eyeColor: '#4a6a72',
    uniformColor: '#7b6341',
    pantsColor: '#37404d',
    heightScale: 1.02,
    bodyScale: 1.04,
  },
  // The lock keeper the valley already knows.
  east: {},
};
const appearanceOf = (who: CanalHand): WorkerAppearance => ({
  ...marketAppearance('Resident', who === 'east' ? 'lock-keeper' : `canal-${who}`),
  ...LOOKS[who],
});

interface Body {
  who: CanalHand;
  appearance: WorkerAppearance;
  pose: CrewPose;
  motion: WorkerMotionState;
  cue: FlourTestCue;
  steps: CrewPose['walk'] & { style: (typeof STYLES)[CanalHand]; grip: number };
  position: [number, number, number];
  present?: boolean;
  right?: Hand;
}
const STYLES = {
  steerer: { ...WALK_STYLES.roll, lead: 1 as const },
  west: { ...WALK_STYLES.stroll, lead: 1 as const },
  east: { ...WALK_STYLES.amble, lead: -1 as const },
};

const place = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const basis = new THREE.Matrix4();
const { clamp } = THREE.MathUtils;

export const CanalCrew: React.FC = () => {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const roots = useRef<(THREE.Group | null)[]>([]);
  const windlasses = useRef<(THREE.Mesh | null)[]>([]);
  const eye = useRef(new THREE.Vector3());
  const windlass = useMemo(() => keeperThing('windlass'), []);
  useEffect(() => () => windlass.dispose(), [windlass]);
  const people = useMemo<Body[]>(
    () =>
      CANAL_HANDS.map((who, i) => {
        const pose = createCrewPose();
        const cue: FlourTestCue = {
          state: createFlourTestState(),
          seconds: 0,
          weight: 1,
          carries: true,
          fromBody: true,
          bare: true,
        };
        return {
          who,
          appearance: {
            ...appearanceOf(who),
            hasHearingProtection: false,
            hasGloves: false,
          },
          pose,
          cue,
          motion: { ...createMotion(1.3 + i * 2.1), labTest: cue },
          steps: Object.assign(pose.walk, { style: STYLES[who], grip: 1 }),
          position: [0, 0, 0],
        };
      }),
    []
  );
  /** E17: coats and hats in winter, on another body, so the tool is in another hand. */
  const cold = useWinterDress();
  useEffect(() => {
    for (const body of people) body.right = undefined;
  }, [people, cold]);

  useEffect(() => {
    let last = NaN;
    const follow = ({ hour, moving, boat, camera }: CanalFrame) => {
      camera.getWorldPosition(eye.current);
      const cut = Math.abs(hour - last) > 0.05 || last !== last;
      last = hour;
      const tiller = canalTillerAngle(canalVoyageNow);
      people.forEach((body, i) => {
        const root = roots.current[i];
        if (!root) return;
        const { who, pose, motion, cue, steps, position } = body;
        const { walk } = sampleCanalCrew(who, hour, pose);
        if (pose.act === 'crane')
          pose.crank = canalCargoNow.cranes[who === 'steerer' ? 0 : 1].turns * Math.PI * 2;
        if (pose.aboard) {
          root.position.set(walk.x, walk.y, walk.z).applyMatrix4(boat.matrix);
          root.quaternion.copy(boat.quaternion);
        } else {
          root.position.set(walk.x, walk.y + canalLawnRise(walk.x, walk.z), walk.z);
          root.rotation.set(0, walk.yaw, 0);
        }
        const away = eye.current.distanceTo(root.position);
        // They come and go while nobody is looking.
        if (body.present === undefined || cut || away > SEEN) body.present = pose.present;
        root.visible = enabled && body.present && away < SEEN;
        motion.enabled = root.visible && moving && !reduced;
        const tool = windlasses.current[i];
        if (tool) tool.visible = false;
        if (!root.visible) return;
        motion.animationInterval = away < 18 ? 1 / 60 : away < 30 ? 1 / 30 : 1 / 15;
        motion.activity = pose.walking ? 'walking' : 'idle';
        motion.groundSpeed = pose.walking && motion.enabled ? walk.speed : 0;
        motion.gaitScale = 1;
        motion.forwardTransfer = pose.walking ? 1 : 0;
        position[0] = walk.x;
        position[1] = pose.aboard ? walk.y : root.position.y;
        position[2] = walk.z;
        carrySteps(motion, { position, steps, aboard: pose.aboard }, walk.yaw, 0);
        crewHands(who, pose, canalVoyageNow, tiller, hour, cue.state);
        // A hand on the wheel of the day: the eyes keep inside what a neck can do.
        cue.state.lookYaw = clamp(cue.state.lookYaw, -1, 1);
        if (!tool || away > HELD_SEEN) return;
        body.right ??= findHand(root, 'R');
        const beam = pose.act === 'push' || pose.act === 'draw' || pose.act === 'crane';
        // Through the belt while both hands are wanted.
        const belt = beam && pose.grip > 0.5;
        if (!body.right && !belt) return;
        tool.visible = true;
        if (belt) {
          tool.position.set(-0.14, 1.02, -0.17);
          tool.rotation.set(0.12, 0, -0.35);
          return;
        }
        root.updateWorldMatrix(true, false);
        tool.position.copy(root.worldToLocal(hollow(body.right!, place)));
        if (pose.act === 'wind' && pose.grip > 0.6) tool.rotation.set(0, 0, pose.crank);
        else {
          const { fx, fy, fz, px, py, pz } = cue.state.right;
          Y.set(-fx, -fy, -fz).normalize();
          X.set(px, py, pz)
            .addScaledVector(Y, -(px * Y.x + py * Y.y + pz * Y.z))
            .normalize();
          tool.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z.crossVectors(X, Y)));
        }
      });
    };
    canalFollowers.add(follow);
    return () => {
      canalFollowers.delete(follow);
    };
  }, [people, enabled, reduced]);

  return (
    <group name="canal-crew" ref={passByHidden} userData={{ noStaticBatch: true, dynamic: true }}>
      {people.map(({ who, appearance, motion }, i) => {
        const worn = cold ? winterDress(`canal-${who}`, appearance, true) : appearance;
        return (
          <group
            key={who}
            name={`canal-${who}`}
            visible={false}
            ref={(root) => {
              roots.current[i] = root;
            }}
          >
            <WorkerModel key={dressKey(worn)} appearance={worn} motion={motion} />
            {who !== 'steerer' && (
              <mesh
                ref={(mesh) => {
                  windlasses.current[i] = mesh;
                }}
                name="canal-windlass"
                geometry={windlass}
                material={MARKET_MATERIAL}
                scale={[1, WINDLASS.short, 1]}
                castShadow
                visible={false}
                dispose={null}
              />
            )}
          </group>
        );
      })}
    </group>
  );
};
