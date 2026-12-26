import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HALL_BENCH,
  HALL_FLOOR,
  TICKET_BUYER,
  WAITING_BENCHES,
} from '../../constants/stationHallLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { WorkerModel } from '../models/WorkerModel';
import { createReader, type Reader } from '../villageLife/readers';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import {
  getWorkerAppearance,
  type WorkerAppearance,
  type WorkerMotionState,
} from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import { HALL_MATERIAL } from './stationHallLight';
import { bringIndoors } from './stationHallCompany';

/**
 * Who is in Riverside Station (art entry F6): somebody at the ticket window
 * and behind it, somebody at the tea urn, and people waiting for a train.
 * Neighbours like the rest of the valley's: no names, no numbers.
 */
interface Somebody {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  readonly role: 'Passenger' | 'Shopkeeper';
  readonly coat: string;
  readonly seated?: boolean;
  readonly reads?: 'newspaper' | 'book';
  /** How much more light falls here than in the middle of a room. */
  readonly firelight?: number;
  /** Turns the head to a visitor this close. */
  readonly notices?: number;
}

const FLOOR = HALL_FLOOR + 0.013;
/** The root of somebody on a 0.46 m seat (`communityLife.ts`, the bus shelter's bench). */
const SEATED = HALL_FLOOR;
const PEOPLE: readonly Somebody[] = [
  {
    id: 'station-clerk',
    at: [146.82, FLOOR, 54.42],
    yaw: 0,
    role: 'Shopkeeper',
    coat: '#24483a',
    notices: 3.6,
  },
  {
    id: 'station-tea',
    at: [145.3, FLOOR, 66.92],
    yaw: Math.PI,
    role: 'Shopkeeper',
    coat: '#7d3a34',
    notices: 3.6,
  },
  {
    id: 'station-traveller-window',
    at: [TICKET_BUYER.x, FLOOR, TICKET_BUYER.z],
    yaw: Math.PI,
    role: 'Passenger',
    coat: '#6d4a35',
  },
  {
    id: 'station-traveller-bench',
    at: [HALL_BENCH.minX + 0.27, SEATED, 57.75],
    yaw: -Math.PI / 2,
    role: 'Passenger',
    coat: '#34506b',
    seated: true,
    reads: 'newspaper',
    notices: 3.2,
  },
  {
    id: 'station-traveller-fire',
    at: [WAITING_BENCHES[0].minX + 0.33, SEATED, 48.4],
    yaw: Math.PI / 2,
    role: 'Passenger',
    coat: '#5d5a3a',
    seated: true,
    reads: 'book',
    firelight: 0.08,
    notices: 3.2,
  },
];
/** Past this nobody is drawn; past half of it they move at half the rate. */
const SEEN = 30;

/** Seconds between looks for a model, or a far body, that has loaded since. */
const LOOK = 0.7;

interface Placed {
  readonly who: Somebody;
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  /** What a reader holds, and the hands at it (`readers.ts`). */
  readonly reads?: { readonly reader: Reader; readonly cue: FlourTestCue };
}

function placed(who: Somebody, i: number): Placed {
  const appearance: WorkerAppearance = {
    ...getWorkerAppearance(who.role, who.coat, who.id),
    tool: 'none',
    workAction: 'none',
  };
  const motion: WorkerMotionState = {
    ...createMotion(1.3 + i * 3.77),
    seated: !!who.seated,
    activity: who.seated ? 'break' : 'idle',
    ...(who.seated && { seat: { amount: 1, support: 1, x: 0, z: 0, yaw: 0 } }),
  };
  if (!who.reads) return { who, appearance, motion };
  const reader = createReader(who.reads, appearance.heightScale, (i * 0.618) % 1);
  reader.paper.material = HALL_MATERIAL;
  const cue = { state: createFlourTestState(), seconds: 0, weight: 1, fromBody: true };
  return { who, appearance, motion: { ...motion, labTest: cue }, reads: { reader, cue } };
}

export function StationHallPeople() {
  const reduced = useReducedMotion();
  const roots = useRef<(THREE.Group | null)[]>([]);
  const looked = useRef(-LOOK);
  /** Seconds the hall's readers have been at it: they stop when the game does. */
  const read = useRef(0);
  const people = useMemo(() => PEOPLE.map(placed), []);
  useEffect(() => () => people.forEach(({ reads }) => reads?.reader.dispose()), [people]);
  useFrame(({ camera, clock, scene }, delta) => {
    const game = useGameSimulationStore.getState();
    const moving =
      !reduced &&
      game.gameSpeed > 0 &&
      game.isTabVisible &&
      !game.emergencyActive &&
      !game.emergencyDrillMode;
    const visitor = firstPersonPose;
    const look = Math.abs(clock.elapsedTime - looked.current) >= LOOK;
    if (look) looked.current = clock.elapsedTime;
    if (moving) read.current += delta;
    for (let i = 0; i < people.length; i++) {
      const root = roots.current[i];
      if (!root) continue;
      const { who, motion, appearance, reads } = people[i];
      const away = camera.position.distanceTo(root.position);
      root.visible = away < SEEN;
      motion.enabled = moving && root.visible;
      motion.animationInterval = away < SEEN / 2 ? 1 / 30 : 1 / 15;
      // Before anybody is first drawn, so their paint is only made ready once.
      if (look) bringIndoors(root, scene, who.firelight);
      if (reads) {
        reads.reader.hands(reads.cue.state, read.current);
        reads.reader.hold(read.current, away);
      }
      if (!who.notices) continue;
      const dx = visitor.x - who.at[0];
      const dz = visitor.z - who.at[2];
      const distance = Math.hypot(dx, dz);
      const bearing = Math.atan2(dx, dz) - who.yaw;
      const turn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
      const near = visitor.active && distance < who.notices && Math.abs(turn) < 1.5;
      motion.encounterId = near ? `${who.id}-visitor` : null;
      motion.attentionYaw = near ? THREE.MathUtils.clamp(turn, -0.88, 0.88) : 0;
      const eye = who.at[1] + appearance.heightScale * (who.seated ? 1.19 : 1.59);
      motion.encounterPitch = near
        ? THREE.MathUtils.clamp(Math.atan2(eye - camera.position.y, distance), -0.44, 0.44)
        : 0;
    }
  });
  return people.map(({ who, appearance, motion, reads }, i) => (
    <group
      key={who.id}
      name={who.id}
      ref={(root) => {
        roots.current[i] = root;
      }}
      position={[...who.at]}
      rotation-y={who.yaw}
    >
      <WorkerModel appearance={appearance} motion={motion} />
      {reads && <primitive object={reads.reader.paper} />}
    </group>
  ));
}
