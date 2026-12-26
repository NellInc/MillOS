/**
 * The wall clocks of the staff rooms (A18): one to a room, on the plant's own time.
 * Each keeps the case it had. The hands are `clocks/ClockHands`, drawn beside
 * the rooms' other small things, so the two come and go together.
 */
import * as THREE from 'three';
import { dialBatons, onDial, type ClockDial } from '../clocks/clockDials';
import {
  FIRST_AID_ROOM,
  LOCKER_ROOM,
  MANAGER_OFFICE,
  MEETING_ROOM,
  STAFF_ROOM,
} from './facilityLayout';

interface RoomClock extends ClockDial {
  readonly case: string;
  readonly rim: string;
  readonly face: string;
  readonly mark: string;
  readonly cap: string;
}
/** From the wall to the dial's face. */
const DEEP = 0.05;
const west = (x: number) => x + DEEP;

export const ROOM_CLOCKS: readonly RoomClock[] = [
  {
    id: 'staff-room',
    at: [west(STAFF_ROOM.interior.minX), 2.46, -32.8],
    faces: '+x',
    radius: 0.2,
    hands: '#1b2729',
    case: '#2f6b68',
    rim: '#2f6b68',
    face: '#f7f0df',
    mark: '#254f4d',
    cap: '#c4a050',
  },
  {
    id: 'lockers',
    at: [-23.35, 2.28, west(LOCKER_ROOM.interior.minZ)],
    faces: '+z',
    radius: 0.135,
    hands: '#1c2428',
    case: '#5f6a70',
    rim: '#c3cacf',
    face: '#f6f4ec',
    mark: '#1c2428',
    cap: '#7a848a',
  },
  {
    id: 'manager',
    at: [13.15, 2.34, west(MANAGER_OFFICE.interior.minZ)],
    faces: '+z',
    radius: 0.17,
    hands: '#1b2226',
    case: '#c4a050',
    rim: '#9d7b38',
    face: '#f6f1e4',
    mark: '#1f282c',
    cap: '#c4a050',
  },
  {
    id: 'meeting',
    at: [west(MEETING_ROOM.interior.minX), 2.2, MEETING_ROOM.table.z],
    faces: '+x',
    radius: 0.175,
    hands: '#1e2826',
    case: '#2c3b35',
    rim: '#c4a050',
    face: '#f6f2e8',
    mark: '#1e2826',
    cap: '#c4a050',
  },
  {
    id: 'first-aid',
    at: [23.57, 2.1, west(FIRST_AID_ROOM.interior.minZ)],
    faces: '+z',
    radius: 0.135,
    hands: '#1c2428',
    case: '#5f6a70',
    rim: '#dfe5e8',
    face: '#f7f8f6',
    mark: '#1c2428',
    cap: '#278f50',
  },
];

type Lay = (key: 'satin' | 'paint', geometry: THREE.BufferGeometry, colour: string) => void;

/** Case, rim, face, marks and cap of one room's clock; its hands are not among them. */
export function drawRoomClock(lay: Lay, id: string) {
  const clock = ROOM_CLOCKS.find((one) => one.id === id)!;
  const { radius: r } = clock;
  /** A drum from `back` to `front`, metres from the face. */
  const drum = (radius: number, back: number, front: number) =>
    onDial(
      new THREE.CylinderGeometry(radius, radius, front - back, 32).rotateX(Math.PI / 2),
      clock,
      (front + back) / 2
    );
  lay('satin', drum(r * 1.13, -DEEP, -0.004), clock.case);
  // The rim stands in front of the face, as a real bezel does.
  lay(
    'satin',
    onDial(new THREE.TorusGeometry(r * 1.065, r * 0.065, 8, 40), clock, 0.004),
    clock.rim
  );
  lay('paint', onDial(new THREE.CircleGeometry(r * 1.04, 40), clock, 0), clock.face);
  dialBatons(clock).forEach((mark) => lay('satin', mark, clock.mark));
  lay('satin', drum(r * 0.075, 0, 0.018), clock.cap);
}
