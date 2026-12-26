/**
 * A CHANGE OF SHIFT, DRAWN (art entry C9): the bodies of `shiftPlan.ts` on their
 * planned steps, in the coats of `crewLooks.ts`, with the hands of `crewHands.ts`.
 *
 * Nobody here is on the roster: no lorry, forklift or colleague changes anything for
 * them. They are made one by one in the minutes before a change, or all at once when
 * the clock is moved into one, and are gone from the scene when it is over.
 */
import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BUS_PORTAL, liftSurfaceY } from '../../constants/publicRealmLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useValleySeasonName } from '../../runtime/valleyYear';
import type { sampleCommunityBus } from '../../simulation/communityLife';
import { turnBetween, type WalkPlan, type WalkState } from '../../simulation/footsteps';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import {
  BOARDS_AT,
  COACH_BAYS,
  WINDOW,
  boarding,
  changeNear,
  createNow,
  crewNow,
  journeyOf,
  peopleOf,
  type Journey,
  type Now,
  type Walker,
} from '../../simulation/shiftChange/shiftPlan';
import type { Season } from '../../simulation/valleySeason';
import { walkStyleOf } from '../../simulation/walkStyles';
import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { WorkerModel } from '../models/WorkerModel';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { RainKit } from '../workers/showerCanopy';
import { carrySteps } from '../workers/workerFootwork';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { castUpClose, createMotion, inSight } from '../yardLife/peopleOnFoot';
import { BOARD_MATERIAL, shiftBoard } from './clipboard';
import {
  boardAt,
  friendHands,
  giverHands,
  minderHands,
  takerHands,
  waiterHands,
  type Board,
} from './crewHands';
import { crewLook } from './crewLooks';

const SECONDS_IN_HOUR = 120;
/** Seconds before a change at which the first body is made, and between one and the next. */
const EARLY = 34;
const APART = 1.4;
const SEEN = 110;
/** Each of the ten or so meshes of a body is drawn again for its shadow: only for those close by. */
const SHADOW = 26;
/** The board is a few pixels from further off. */
const BOARD_SEEN = 26;
/** Whoever stays when the rest have gone does so for this long, and until nobody looks. */
const STAYS = 150;
/** The two for the coach give up, if it never comes for them, after this long. */
const WAITS = 280;
const HANDS = 0.5;
/** Everything in this group is a person to walk round (`personalSpace.ts`): the board's own node is not. */
const ASIDE = 50;
/** People look at whoever comes the other way from here to there, metres. */
const NOTICES = [1.1, 5] as const;
const { clamp, smoothstep } = THREE.MathUtils;
/** Two of each crew have an umbrella; the others trust to a coat and a hat. */
const UMBRELLAS: Record<string, RainKit['colour']> = {
  'coming-0': ['#106663', '#19888a', '#c4ece3'],
  'coming-4': ['#952635', '#bb3942', '#ffe29a'],
  'going-3': ['#153f61', '#256188', '#f0b55c'],
  'going-4': ['#d07327', '#ee9e31', '#204253'],
};
/** Seconds to put one up or down, at the most. */
const OPENS = 0.8;

/** How far open an umbrella is meant to be here: down by either door. */
function openTo({ x, z }: WalkState): number {
  return smoothstep(Math.min(z - 55, Math.hypot(x - 140.25, z - 61.2) - 5), 0, 3);
}

interface Body {
  readonly who: Walker;
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly cue: FlourTestCue;
  readonly rain: RainKit | null;
  readonly journey: Journey;
  readonly aboard: WalkPlan | null;
  readonly now: Now;
  readonly steps: WalkState & { style: ReturnType<typeof walkStyleOf>; grip: number };
  readonly position: [number, number, number];
  root: THREE.Group | null;
  /** Null until its first picture: whoever is made late has been there all along. */
  present: boolean | null;
  look: number;
}
type Coach = ReturnType<typeof sampleCommunityBus>;
interface ClockNow {
  /** Of the change nearest to now. */
  seconds: number;
  moving: boolean;
  cut: boolean;
  pace: number;
  /** How many are still about. */
  about: number;
}

const eye = new THREE.Vector3();
const facing = new THREE.Vector3();
const near = { change: 0, seconds: 0 };
const board: Board = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0 };

/** Out of the picture from here, or too far off for anybody to notice. */
function unseen(x: number, z: number): boolean {
  const dx = x - eye.x;
  const dz = z - eye.z;
  const away = Math.hypot(dx, dz);
  return away > 60 || (away > 2.5 && dx * facing.x + dz * facing.z < away * 0.3);
}

/** Moves somebody who stands, boots and all, to where the coach has taken them. */
function carry(state: WalkState, x: number, y: number, z: number, yaw: number) {
  const by = yaw - state.yaw;
  const [s, c] = [Math.sin(by), Math.cos(by)];
  for (const foot of state.feet) {
    const [dx, dz] = [foot.x - state.x, foot.z - state.z];
    foot.x = x + dx * c + dz * s;
    foot.z = z - dx * s + dz * c;
    foot.y += y - state.y;
    foot.yaw += by;
  }
  state.x = x;
  state.y = y;
  state.z = z;
  state.yaw = yaw;
}

/** The two who take the first coach: false while they still wait, or once it has gone. */
function byCoach({ who, aboard, now }: Body, coach: Coach): 'waits' | 'rides' | 'gone' {
  if (who.bay === undefined || !aboard) return 'waits';
  const second = (coach.phase - BOARDS_AT[who.bay]) * SECONDS_IN_HOUR;
  if (second < 0) return 'waits';
  if (!coach.visible) return 'gone';
  aboard.sample(second, now.state);
  now.stood = second - aboard.seconds;
  now.doing = 'none';
  now.rest = Infinity;
  if (now.stood < 0) return 'rides';
  const x = BUS_PORTAL.x + COACH_BAYS[who.bay];
  const [s, c] = [Math.sin(coach.rotation), Math.cos(coach.rotation)];
  carry(
    now.state,
    coach.x + c * x + s * BUS_PORTAL.z,
    liftSurfaceY(coach.liftHeight),
    coach.z - s * x + c * BUS_PORTAL.z,
    // Once it is under way they turn to look out ahead.
    coach.rotation + (Math.PI / 2) * (1 - smoothstep(coach.phase, 1.9, 1.92))
  );
  return 'rides';
}

const Bodies = memo(function Bodies({
  change,
  count,
  season,
  coach,
  clockNow,
}: {
  change: number;
  count: number;
  season: Season;
  coach: Coach;
  clockNow: ClockNow;
}) {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const made = useRef(new Map<string, Body>());
  const sheet = useRef<THREE.Mesh>(null);
  const shape = useMemo(shiftBoard, []);
  useEffect(() => () => shape.dispose(), [shape]);
  useEffect(
    () => () => {
      crewNow.count = 0;
    },
    []
  );
  const people = useMemo(() => {
    const ground = (x: number, z: number) => sampleWalkingGroundHeight(x, z, segments);
    return peopleOf(change)
      .slice(0, count)
      .map((who): Body => {
        const known = made.current.get(who.key);
        if (known) return known;
        const id = `shift-${who.crew}-${who.place}`;
        const now = createNow();
        const cue: FlourTestCue = {
          state: createFlourTestState(),
          seconds: 0,
          weight: 0,
          fromBody: true,
          bare: true,
        };
        const colour = UMBRELLAS[`${who.part}-${who.place}`];
        const body: Body = {
          who,
          appearance: crewLook(
            who.crew,
            who.place,
            season,
            who.part === 'hands' || who.part === 'takes'
          ),
          motion: createMotion(0.6 + who.place * 1.37 + who.crew * 0.71),
          cue,
          rain: colour ? { colour, fromBus: false, mounted: false, side: 1, open: 0 } : null,
          journey: journeyOf(who, ground),
          aboard: who.bay === undefined ? null : boarding(who, ground),
          now,
          steps: Object.assign(now.state, { style: walkStyleOf(id), grip: 1 }),
          position: [0, 0, 0],
          root: null,
          present: null,
          look: 0,
        };
        made.current.set(who.key, body);
        return body;
      });
    // Clothes are put on for a whole change: a season does not turn in five minutes.
  }, [change, count, segments, season]);

  useFrame(({ camera }, delta) => {
    const { seconds, moving, cut, pace } = clockNow;
    const sky = shownWeather(useGameSimulationStore.getState().weather);
    const wet = sky === 'rain' || sky === 'storm';
    clockNow.cut = false;
    clockNow.about = 0;
    camera.getWorldPosition(eye);
    camera.getWorldDirection(facing);
    crewNow.count = 0;
    let giver: Body | null = null;
    let taker: Body | null = null;
    for (const body of people) {
      const { who, journey, now, motion, cue, rain, appearance, position, steps, root } = body;
      if (!root) continue;
      journey.sample(seconds, now);
      const { state } = now;
      const ride = byCoach(body, coach);
      const standing = now.stood >= 0;
      const stays = now.doing === 'mind' || now.doing === 'wait' || who.bay !== undefined;
      const there =
        ride !== 'gone' &&
        seconds >= journey.from &&
        (standing && now.rest === Infinity
          ? stays && (ride === 'rides' || seconds < (who.bay === undefined ? STAYS : WAITS))
          : true) &&
        // With less motion nobody is slid along: they are there where they stand.
        (!reduced || standing);
      const { x, z } = state;
      const away = Math.hypot(x - eye.x, eye.y - state.y, z - eye.z);
      // Nobody comes from nowhere, or goes there, before somebody's eyes.
      if (
        there !== body.present &&
        (body.present === null || cut || reduced || away > 14 || unseen(x, z))
      )
        body.present = there;
      if (body.present) clockNow.about++;
      root.position.set(x, state.y, z);
      root.rotation.y = state.yaw;
      root.userData.aboard = ride === 'rides';
      root.visible = enabled && body.present && inSight(eye, x, z, SEEN);
      if (body.present && enabled && crewNow.count < crewNow.x.length) {
        crewNow.x[crewNow.count] = x;
        crewNow.z[crewNow.count++] = z;
      }
      motion.enabled = root.visible && moving && !reduced;
      if (rain) {
        const wanted = wet ? openTo(state) : 0;
        const most = cut || !root.visible ? 1 : delta / OPENS;
        rain.open += clamp(wanted - rain.open, -most, most);
      }
      if (!root.visible) continue;
      if (who.part === 'hands' && seconds < 1.6) giver = body;
      if (who.part === 'takes' && seconds >= 0) taker = body;
      castUpClose(root, away > SHADOW);

      const walking = !standing && state.walk > 0.02;
      motion.activity = walking ? 'walking' : 'idle';
      motion.gaitScale = pace;
      motion.groundSpeed = walking && motion.enabled ? state.speed * pace : 0;
      motion.forwardTransfer = walking ? 1 : 0;
      motion.animationInterval = away < 18 ? 1 / 60 : away < 45 ? 1 / 30 : 1 / 15;
      position[0] = x;
      position[1] = state.y;
      position[2] = z;
      carrySteps(motion, { position, steps }, state.yaw, 0);
      motion.attentionYaw = walking ? greets(body, people) : 0;

      cue.weight =
        now.doing === 'none'
          ? 0
          : reduced
            ? 1
            : Math.min(smoothstep(now.stood, 0, HANDS), smoothstep(now.rest, 0, HANDS));
      // The board is in this arm all the way home from the last figure to the next hand.
      if (who.part === 'hands' && standing && now.rest < 4) cue.weight = 1;
      motion.labTest = cue.weight > 0 ? cue : undefined;
      if (!motion.labTest) continue;
      const t = reduced ? 0 : seconds;
      if (now.doing === 'give') giverHands(cue.state, t, true);
      else if (now.doing === 'take') takerHands(cue.state, t);
      else if (now.doing === 'mind') minderHands(cue.state, seconds);
      else if (now.doing === 'talk')
        friendHands(cue.state, now.stood, now.rest, who.part === 'coming');
      else waiterHands(cue.state, reduced ? 0 : seconds, who.bay === 0);
      cue.state.lookPitch *= appearance.heightScale;
    }

    const mesh = sheet.current;
    if (!mesh) return;
    const holder = giver ?? taker;
    mesh.visible = !!holder && eye.distanceTo(holder.root!.position) < BOARD_SEEN;
    if (!mesh.visible) return;
    boardAt(
      board,
      reduced ? Math.sign(seconds) * 5 : seconds,
      giver?.now.state.yaw ?? 0,
      taker?.now.state.yaw ?? 0
    );
    mesh.position.set(board.x, board.y + ASIDE, board.z);
    mesh.rotation.set(-board.tilt, board.yaw, 0, 'YXZ');
  }, -1);

  return (
    <>
      {people.map((body) => (
        <group
          key={body.who.key}
          name={`shift-${body.who.part}-${body.who.place}`}
          ref={(root) => {
            body.root = root;
          }}
          visible={false}
        >
          <WorkerModel appearance={body.appearance} motion={body.motion} rain={body.rain} />
        </group>
      ))}
      <group position-y={-ASIDE}>
        <mesh
          ref={sheet}
          name="shift-board"
          geometry={shape}
          material={BOARD_MATERIAL}
          castShadow
          receiveShadow
          visible={false}
          dispose={null}
        />
      </group>
    </>
  );
});

/** A look at whoever comes the other way, as they pass: radians from straight ahead. */
function greets({ who, now }: Body, people: readonly Body[]): number {
  const { x, z, yaw } = now.state;
  let least: number = NOTICES[1];
  let turn = 0;
  for (const other of people) {
    if (!other.present || other.who.part === who.part) continue;
    const [dx, dz] = [other.now.state.x - x, other.now.state.z - z];
    const away = Math.hypot(dx, dz);
    if (away >= least) continue;
    const bearing = turnBetween(yaw, Math.atan2(dx, dz));
    if (Math.abs(bearing) > 1.35) continue;
    least = away;
    // Up slowly as they come, and let go before the head would have to turn right round.
    turn =
      clamp(bearing, -0.8, 0.8) *
      (1 - smoothstep(away, NOTICES[1] - 1.6, NOTICES[1])) *
      (1 - smoothstep(Math.abs(bearing), 0.95, 1.35));
  }
  return turn;
}

export function ShiftChange({ coach }: { coach: Coach }) {
  const season = useValleySeasonName();
  const [out, setOut] = useState<{ change: number; count: number; season: Season } | null>(null);
  const shown = useRef(out);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const clockNow = useMemo<ClockNow>(
    () => ({ seconds: -Infinity, moving: false, cut: true, pace: 1, about: 0 }),
    []
  );

  useFrame((_, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    changeNear(clock.hour, near);
    clockNow.seconds = near.seconds;
    clockNow.moving = clock.moving;
    clockNow.cut ||= clock.cut;
    clockNow.pace = clock.pace;
    const since = near.seconds - WINDOW.from + EARLY;
    const was = shown.current;
    let count = 0;
    const lingers = was?.change === near.change && clockNow.about > 0;
    if ((near.seconds < WINDOW.until || lingers) && since > 0) {
      const all = 12;
      // At their ease before a change; at once when the clock was put into it.
      const eased = Math.min(all, 1 + Math.floor(since / (APART * clock.pace)));
      count = was?.change === near.change ? Math.max(was.count, eased) : eased;
    }
    const next = count ? { change: near.change, count, season } : null;
    if (next?.count !== was?.count || next?.change !== was?.change) {
      // Those already out keep the clothes they came in.
      if (next && was?.change === next.change) next.season = was.season;
      shown.current = next;
      setOut(next);
    }
  }, -2);

  return (
    <group name="shift-change" userData={{ noStaticBatch: true, dynamic: true }}>
      <Suspense fallback={null}>
        {out && (
          <Bodies
            key={out.change}
            change={out.change}
            count={out.count}
            season={out.season}
            coach={coach}
            clockNow={clockNow}
          />
        )}
      </Suspense>
    </group>
  );
}
