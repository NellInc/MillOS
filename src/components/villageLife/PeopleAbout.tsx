/**
 * Neighbours out and about (endLife), as `simulation/villageLife.ts` has them. They are
 * only drawn: nobody here is on a roster, so no figure and no save can change.
 *
 * A few steps off everybody shares one skin and one draw (`MarketCompany`), plainer the
 * further away they are; only whoever is beside the player has a body of their own. Their
 * models are made one after another once somebody comes near the place, and people come
 * out and go home while nobody is looking.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { createCommunityPose, type CommunityPose } from '../../simulation/communityLife';
import type { PresentedClock } from '../../simulation/presentedClock';
import { outAt, strollOf, type Neighbour } from '../../simulation/villageLife';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { passByHidden } from '../../utils/passByHidden';
import { farBodyOf, MarketCompany, type FarBody } from '../market/marketCompany';
import { talkingHands } from '../market/keeperHands';
import { WorkerModel } from '../models/WorkerModel';
import { watcherHands } from '../rareDays/fairHands';
import { neighbour } from '../rareDays/guests';
import { createFlourTestState, type FlourTestCue, type FlourTestState } from '../workers/flourTest';
import { fit } from '../workers/waitingHabits';
import { dressKey, useWinterDress, winterDress } from '../workers/winterDress';
import { carrySteps } from '../workers/workerFootwork';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import { createComings } from './comeAndGo';
import { FootShade } from './footShade';
import { createReader, restingHands, type Reader } from './readers';

/** Beside the player their own body, then a fine copy, then a plain one. */
const OWN = { out: 6.6, back: 5.9 } as const;
const PLAIN = 44;
/** Metres round the place within which their models are made. */
const MAKE = 190;
/** Frames between one person's model and the next. */
const PACE = 2;
/** With the nearest of them this close they cast shadows; else there is only `footShade.ts`. */
const SHADOWS = 48;
const SECONDS = 120;

interface Person {
  readonly who: Neighbour;
  readonly look: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly cue: FlourTestCue;
  readonly hands?: (out: FlourTestState, seconds: number) => void;
  readonly place: THREE.Sphere;
  readonly comes: ReturnType<typeof createComings>;
  readonly pose?: CommunityPose;
  readonly reader?: Reader;
  root?: THREE.Group;
}
interface Props {
  readonly name: string;
  readonly people: readonly Neighbour[];
  /** Nobody of these is drawn from further off. */
  readonly gone: number;
  readonly clock: PresentedClock;
  /** Whether it is a day, and weather, to be out in. */
  readonly out: () => boolean;
}
const eye = new THREE.Vector3();

function handsOf(
  { doing, beside = 0, id, seated, sits = 'lap' }: Neighbour,
  { heightScale: tall, bodyScale: broad }: WorkerAppearance,
  own: number
): Person['hands'] {
  if (seated) return restingHands(sits, tall, broad, own);
  if (!doing) return undefined;
  if (doing === 'tells' || doing === 'listens')
    return (out, seconds) => talkingHands(out, seconds, doing === 'tells');
  const hands = watcherHands(doing, (id.length * 0.37) % 1, beside);
  if (doing !== 'folded') return hands;
  // Arms lie on their owner's own chest.
  return (out, seconds) => {
    hands(out, seconds);
    fit(out.right, tall, broad);
    fit(out.left, tall, broad);
  };
}

function personOf(who: Neighbour, i: number): Person {
  const cue: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 1,
    carries: true,
  };
  const look = neighbour(who.look, who.id, {
    ...(who.bag && { bag: who.bag }),
    ...(who.cap && { hat: { cut: 'cap', dye: who.cap } }),
    ...(who.shirt && { uniformColor: who.shirt }),
    ...(who.jacket && { hasLabCoat: true, coatColor: who.jacket, coatCut: 'jacket' }),
  });
  const own = (i * 0.618) % 1;
  const reader = who.reads && createReader(who.reads, look.heightScale, own);
  const hands = reader?.hands ?? handsOf(who, look, own);
  const place = new THREE.Sphere(new THREE.Vector3(who.at[0], (who.y ?? 0) + 0.9, who.at[1]), 1.2);
  return {
    who,
    look,
    cue,
    hands,
    place,
    comes: createComings(place),
    pose: who.walk && createCommunityPose(),
    reader,
    motion: {
      ...createMotion(0.4 + i * 2.17),
      activity: who.seated ? 'break' : 'idle',
      seated: !!who.seated,
      labTest: hands && cue,
    },
  };
}

interface Company {
  readonly fine: MarketCompany;
  readonly plain: MarketCompany;
  readonly shade: FootShade;
}
/** Everybody in one skin, twice, once all their models are there. */
function together(
  people: readonly Person[],
  middle: THREE.Vector3,
  wide: number,
  gone: number,
  crowd: THREE.Group | null
): Company | null {
  const bodies: FarBody[] = [];
  for (const { root } of people) {
    const body = root && farBodyOf(root);
    if (body) bodies.push(body);
  }
  if (bodies.length < people.length || !crowd) return null;
  const fine = new MarketCompany(bodies, middle, { ...OWN, gone: PLAIN, piece: 0.021 });
  // Exactly where the fine one leaves off, so that nobody is drawn twice or not at all.
  const plain = new MarketCompany(bodies, middle, {
    out: PLAIN,
    back: PLAIN,
    gone,
    piece: 0.2,
    mittens: true,
  });
  for (const { mesh } of [fine, plain]) {
    mesh.name = 'people-about';
    // They are all over the place, not round a fountain.
    mesh.boundingSphere = new THREE.Sphere(middle, wide);
    crowd.add(mesh);
  }
  const shade = new FootShade(people.length);
  crowd.add(shade.mesh);
  return { fine, plain, shade };
}

export function PeopleAbout({ name, people: list, gone, clock, out }: Props) {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const [made, setMade] = useState(() => (isBenchmarkRuntime() ? list.length : 0));
  const people = useMemo(() => list.map(personOf), [list]);
  /** E17: coats and hats in winter. */
  const cold = useWinterDress();
  const [middle, wide] = useMemo(() => {
    const all = new THREE.Box3();
    for (const { at, walk } of list) {
      all.expandByPoint(new THREE.Vector3(at[0], 1, at[1]));
      for (const { position } of walk?.stops ?? [])
        all.expandByPoint(new THREE.Vector3(...position));
    }
    const sphere = all.getBoundingSphere(new THREE.Sphere());
    return [sphere.center, sphere.radius + 2];
  }, [list]);
  const crowd = useRef<THREE.Group>(null);
  const company = useRef<Company | null>(null);
  const frames = useRef(0);
  // Gone with the bodies it hangs on, before another picture is drawn: they are others for each list and each set of clothes.
  useLayoutEffect(
    () => () => {
      company.current?.fine.dispose();
      company.current?.plain.dispose();
      company.current?.shade.dispose();
      company.current = null;
    },
    [people, cold]
  );
  useEffect(
    () => () => {
      for (const { reader } of people) reader?.dispose();
    },
    [people]
  );

  useFrame(({ camera }) => {
    frames.current++;
    camera.getWorldPosition(eye);
    if (made < people.length && frames.current % PACE === 0 && eye.distanceTo(middle) < MAKE + wide)
      setMade((n) => n + 1);
    if (!company.current && made >= people.length && frames.current % 10 === 0)
      company.current = together(people, middle, wide, gone, crowd.current);
    const seconds = reduced ? 0 : clock.hour * SECONDS;
    const open = enabled && out();
    let nearest = Infinity;
    company.current?.shade.clear();
    for (const { who, motion, cue, hands, place, comes, pose, reader, root } of people) {
      if (!root) continue;
      if (pose && who.walk) {
        // With less motion nobody is slid along: they are where they set out from.
        strollOf(who.walk, reduced ? 0 : clock.hour, pose);
        const [x, y, z] = pose.position;
        root.position.set(x, y, z);
        root.rotation.y = pose.rotation;
        place.center.set(x, y + 0.9, z);
      }
      const there = comes(open && outAt(who, clock.hour), clock.hour, camera, clock.cut);
      const away = eye.distanceTo(root.position);
      root.visible = there && away < gone && !!company.current;
      motion.enabled = root.visible && clock.moving && !reduced;
      motion.gaitScale = clock.pace;
      motion.animationInterval = away < 14 ? 1 / 60 : away < 30 ? 1 / 30 : 1 / 12;
      if (!root.visible) continue;
      nearest = Math.min(nearest, away);
      if (!who.seated && away > OWN.back) company.current?.shade.under(root);
      if (pose) {
        const steps = pose.steps;
        const walks = pose.activity === 'walking' && !!steps && steps.walk > 0.02;
        motion.activity = walks ? 'walking' : 'idle';
        motion.groundSpeed = walks && motion.enabled ? steps.speed * clock.pace : 0;
        motion.forwardTransfer = walks ? 1 : 0;
        carrySteps(motion, pose, pose.rotation, 0);
        motion.attentionYaw = walks ? THREE.MathUtils.clamp(steps.look, -0.6, 0.6) : 0;
      }
      const own = seconds + who.look * 9;
      hands?.(cue.state, own);
      reader?.hold(own, away);
    }
    if (!company.current) return;
    const { fine, plain } = company.current;
    // The fine one has the last word on whose own body is shown.
    plain.update(eye);
    fine.update(eye);
    fine.mesh.castShadow = plain.mesh.castShadow = nearest < SHADOWS;
  });

  return (
    <group userData={{ noStaticBatch: true, dynamic: true }}>
      <group ref={crowd} />
      {/* Everything in this one is somebody to walk round (`personalSpace.ts`). */}
      <group name={name} ref={passByHidden}>
        {people.slice(0, made).map((person) => {
          const { who, look, motion, reader } = person;
          const worn = cold ? winterDress(who.id, look, !!who.seated) : look;
          return (
            <group
              key={who.id}
              name={who.id}
              ref={(root) => {
                person.root = root ?? undefined;
              }}
              position={[who.at[0], who.y ?? 0, who.at[1]]}
              rotation-y={who.yaw}
              visible={false}
            >
              <WorkerModel key={dressKey(worn)} appearance={worn} motion={motion} />
              {reader && <primitive object={reader.paper} />}
            </group>
          );
        })}
      </group>
    </group>
  );
}
