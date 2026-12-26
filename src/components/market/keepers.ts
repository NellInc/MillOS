/**
 * WHO IS AT THEIR WORK ROUND THE VALLEY (art entry C10), outside the roster: a
 * cook, a server, a smith, a teacher, a lock keeper, a castle keeper, a dock hand
 * and people waiting for a train. Neighbours like the rest: no names and no numbers.
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { RAILWAY_LEVELS } from '../../constants/railwayLayout';
import { CANAL_BOAT_BUILT } from '../../constants/canalBoatShape';
import { CANAL_LEVELS } from '../../constants/canalLockLayout';
import { CASTLE_COURT_HEIGHT } from '../../constants/castleAccess';
import { castleWorldPosition } from '../../utils/castleNavigation';
import type { FlourTestState } from '../workers/flourTest';
import { CASTLE_VISITORS, GUIDE } from './castleVisitors';
import {
  castleHands,
  cookHands,
  guestHands,
  lockHands,
  serverHands,
  smithHands,
  talkingHands,
  teacherHands,
  waitingHands,
} from './keeperHands';

export type KeeperThing =
  | 'taco'
  | 'cup'
  | 'cloth'
  | 'hammer'
  | 'tongs'
  | 'heat'
  | 'books'
  | 'windlass'
  | 'keys'
  | 'case';
type Hours = readonly (readonly [from: number, to: number])[];

export interface Keeper {
  readonly id: string;
  readonly role: string;
  /** World metres, by the soles of the boots, and the way they face. */
  readonly at: readonly [x: number, y: number, z: number];
  readonly yaw: number;
  readonly hours: Hours;
  /** Under a lamp in a small room, not under the sky. */
  readonly indoors?: boolean;
  readonly things?: readonly KeeperThing[];
  /** Turns the head to a visitor this close. */
  readonly notices?: number;
  readonly hands?: (out: FlourTestState, seconds: number, hour: number) => void;
}

const within = (hours: Hours, hour: number) => hours.some(([a, b]) => hour >= a && hour < b);
export const isThere = ({ hours }: Pick<Keeper, 'hours'>, hour: number) => within(hours, hour);

const GUEST_HOURS: Hours = [
  [11.3, 14.6],
  [17, 20.6],
];
const TRUCK = [137.4, 0, 25] as const;
const KIOSK = [-108, 0, 105] as const;
const [VX, , VZ] = SITE_LAYOUT.landmarks.village.position;
const YARD = SITE_LAYOUT.datum.yard;
const PLATFORM = RAILWAY_LEVELS.platformTop;

export const KEEPERS: readonly Keeper[] = [
  {
    id: 'taco-cook',
    role: 'Stallholder',
    // `TACO_KITCHEN.serve`, in the truck's own frame.
    at: [TRUCK[0] - 0.66, 0.62, TRUCK[2] - 0.5],
    yaw: -Math.PI / 2,
    hours: [[8, 23]],
    indoors: true,
    things: ['taco'],
    notices: 3.4,
    hands: (out, seconds, hour) => cookHands(out, seconds, within(GUEST_HOURS, hour)),
  },
  {
    id: 'taco-guest',
    role: 'Resident',
    at: [TRUCK[0] - 2.2, YARD, TRUCK[2] - 0.42],
    yaw: Math.PI / 2,
    hours: GUEST_HOURS,
    hands: guestHands,
  },
  {
    id: 'pondside-server',
    role: 'Stallholder',
    // The kiosk is turned about: its hatch faces -z.
    at: [KIOSK[0] - 0.1, 0.12, KIOSK[2] - 1.08],
    yaw: Math.PI,
    hours: [[7, 21]],
    indoors: true,
    things: ['cup', 'cloth'],
    notices: 3.6,
    hands: serverHands,
  },
  {
    id: 'forge-smith',
    role: 'Stallholder',
    // Behind the anvil, facing the lane over it.
    at: [VX - 22 + 1.52, 0.1, VZ - 55 - 1.17],
    yaw: Math.PI / 2,
    hours: [[8, 17.5]],
    things: ['hammer', 'tongs', 'heat'],
    hands: smithHands,
  },
  {
    id: 'school-teacher',
    role: 'Resident',
    at: [VX + 22 - 4.95, 0, VZ + 40 - 0.95],
    yaw: -Math.PI / 2 - 0.2,
    hours: [[8, 16.5]],
    things: ['books'],
    hands: teacherHands,
  },
  {
    id: 'lock-keeper',
    role: 'Resident',
    at: [-141.35, CANAL_LEVELS.highCoping, 54.6],
    yaw: -Math.PI / 2 - 0.25,
    // ART E8boat: the lock has hands of its own then (`exterior/CanalCrew.tsx`).
    hours: CANAL_BOAT_BUILT ? [] : [[8, 18]],
    things: ['windlass'],
    hands: lockHands,
  },
  {
    id: 'castle-keeper',
    role: 'Resident',
    // In the court, left of the way in from the steps and the ramp, facing the gate.
    at: castleWorldPosition(4.6, CASTLE_COURT_HEIGHT, 8.4),
    yaw: SITE_LAYOUT.landmarks.castle.rotation[1] + 0.35,
    hours: [[8, 19]],
    things: ['keys'],
    notices: 4,
    hands: castleHands,
    // ART F5: by the fountain, with company.
    ...GUIDE,
  },
  {
    id: 'dock-hand',
    role: 'Operator',
    at: [8.35, YARD, 54.3],
    yaw: -0.55,
    hours: [[6, 22]],
    notices: 3.4,
  },
  {
    id: 'platform-case',
    role: 'Passenger',
    at: [152.05, PLATFORM, 45.3],
    yaw: Math.PI / 2,
    hours: [[6.5, 21]],
    things: ['case'],
    hands: waitingHands,
  },
  {
    id: 'platform-teller',
    role: 'Passenger',
    at: [151.25, PLATFORM, 50.6],
    yaw: 0.35,
    hours: [[7, 20]],
    hands: (out, seconds) => talkingHands(out, seconds, true),
  },
  {
    id: 'platform-friend',
    role: 'Passenger',
    at: [151.62, PLATFORM, 51.55],
    yaw: 0.35 + Math.PI,
    hours: [[7, 20]],
    hands: (out, seconds) => talkingHands(out, seconds, false),
  },
  ...CASTLE_VISITORS,
];
