/**
 * The people of a rare day (art E18), posed by the hour like the valley's keepers
 * (`market/AtTheirWork.tsx`). They are only drawn: nobody here is in the roster, so no
 * figure of the plant or the community can change. A few steps off they all share one
 * skin and one draw (`MarketCompany`); only whoever stands beside the player has a body
 * of their own. Their models are made one after another, not all in one frame.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VILLAGE_X } from '../../constants/marketLayout';
import { rareDayIsHeld } from '../../runtime/rareDay';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { PresentedClock } from '../../simulation/presentedClock';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WorkerModel } from '../models/WorkerModel';
import { findHand, type Hand } from '../market/holds';
import { farBodyOf, MarketCompany, type FarBody } from '../market/marketCompany';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { WorkerMotionState } from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import type { Guest } from './guests';
import { AFAR } from './craft';
import { createStage, type Stage } from './stage';

const REACH = { out: 7.2, back: 6.4, gone: 150, piece: 0.021 } as const;
/** From `AFAR` on, everybody together again, in fewer pieces. */
const REACH_AFAR = { ...REACH, piece: 0.12 };
/** Frames between one person's model and the next. */
const PACE = 2;
/** Standard seconds in an hour of the plant's day. */
export const SECONDS = 120;

export interface Placed {
  readonly guest: Guest;
  readonly motion: WorkerMotionState;
  readonly cue: FlourTestCue;
  readonly stage: Stage;
  root?: THREE.Group;
  left?: Hand;
  right?: Hand;
}
interface Props {
  readonly guests: readonly Guest[];
  readonly middle: THREE.Vector3;
  /** Stepped by the scenery that has these people, before they are placed. */
  readonly clock: PresentedClock;
  readonly on: () => boolean;
  /** After everybody has their hands for this frame. */
  readonly after?: (people: readonly Placed[], seconds: number, eye: THREE.Vector3) => void;
  /** Where somebody is now, if what they are on moves; `at` and `yaw` otherwise. */
  readonly carry?: (guest: Guest, seconds: number, root: THREE.Group) => void;
}
const eye = new THREE.Vector3();

export function RareCompany({ guests, middle, clock, on, after, carry }: Props) {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const [made, setMade] = useState(() => (rareDayIsHeld() ? guests.length : 0));
  /** Their models are not wanted before this hour. */
  const early = useMemo(() => Math.min(...guests.map(({ hours }) => hours[0])) - 0.5, [guests]);
  const frames = useRef(0);
  const far = useRef(false);
  const crowd = useRef<THREE.Group>(null);
  const company = useRef<MarketCompany | null>(null);
  const afar = useRef<MarketCompany | null>(null);
  const people = useMemo<Placed[]>(
    () =>
      guests.map((guest, i) => {
        const { at, y = 0, seated, around = 0 } = guest;
        const cue = { state: createFlourTestState(), seconds: 0, weight: 1, carries: true };
        const place = new THREE.Sphere(
          new THREE.Vector3(VILLAGE_X + at[0], y + 0.9, at[1]),
          1.1 + around
        );
        return {
          guest,
          cue,
          stage: createStage(place, 90),
          motion: {
            ...createMotion(0.7 + i * 2.39),
            activity: seated ? 'break' : 'idle',
            seated: !!seated,
            labTest: cue,
          },
        };
      }),
    [guests]
  );
  useEffect(
    () => () => {
      company.current?.dispose();
      afar.current?.dispose();
      company.current = afar.current = null;
    },
    [people]
  );

  useFrame(({ camera }) => {
    frames.current++;
    const hour = ((clock.hour % 24) + 24) % 24;
    if (made < people.length && hour >= early && frames.current % PACE === 0) setMade((n) => n + 1);
    const seconds = clock.hour * SECONDS;
    const open = on() && enabled;
    camera.getWorldPosition(eye);
    if (!company.current && made >= people.length && frames.current % 20 === 0) {
      const bodies: FarBody[] = [];
      for (const { root } of people) {
        const body = root && farBodyOf(root);
        if (body) bodies.push(body);
      }
      if (bodies.length === people.length) {
        company.current = new MarketCompany(bodies, middle, REACH);
        company.current.mesh.name = 'rare-company';
        afar.current = new MarketCompany(bodies, middle, REACH_AFAR);
        afar.current.mesh.name = 'rare-company-afar';
        crowd.current?.add(company.current.mesh, afar.current.mesh);
      }
    }
    for (const person of people) {
      const { guest, motion, cue, stage, root } = person;
      if (!root) continue;
      const [from, until] = guest.hours;
      const there = stage.step(open && hour >= from && hour < until, camera, clock.cut);
      const away = eye.distanceTo(root.position);
      root.visible = there && away < REACH.gone;
      motion.enabled = root.visible && clock.moving && !reduced;
      motion.gaitScale = clock.pace;
      motion.animationInterval = away < 14 ? 1 / 60 : away < 30 ? 1 / 30 : 1 / 12;
      if (!root.visible) continue;
      guest.hands(cue.state, reduced ? 0 : seconds);
      carry?.(guest, seconds, root);
      person.left ??= findHand(root, 'L');
      person.right ??= findHand(root, 'R');
    }
    if (company.current && afar.current) {
      far.current = eye.distanceTo(middle) > (far.current ? AFAR.back : AFAR.out);
      const [seen, other] = far.current
        ? [afar.current, company.current]
        : [company.current, afar.current];
      seen.update(eye);
      other.mesh.visible = false;
    }
    after?.(people, seconds, eye);
  });

  return (
    <group ref={crowd}>
      {people.slice(0, made).map((person) => {
        const { guest, motion } = person;
        return (
          <group
            key={guest.id}
            name={guest.id}
            ref={(root) => {
              person.root = root ?? undefined;
            }}
            position={[VILLAGE_X + guest.at[0], guest.y ?? 0, guest.at[1]]}
            rotation-y={guest.yaw}
            visible={false}
          >
            <WorkerModel appearance={guest.look} motion={motion} />
          </group>
        );
      })}
    </group>
  );
}
/** Whether anybody is still there. */
export const anybodyThere = (people: readonly Placed[]): boolean =>
  people.some(({ stage }) => stage.shown);
