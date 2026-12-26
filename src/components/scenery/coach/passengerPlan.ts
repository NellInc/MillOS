import { COACH } from './coachLayout';

/**
 * Who travels, where they sit and what they have with them (D15). Neighbours
 * like the rest of the valley's: no names, no numbers. No two are alike, and no
 * coach is filled like another. No three.js here.
 */
export type Pastime = 'window' | 'newspaper' | 'book' | 'talk' | 'tea' | 'rest';
export interface Passenger {
  readonly id: string;
  readonly coach: 0 | 1 | 2;
  /** Which bay, from the rear, and which side: 1 is the platform's. */
  readonly bay: number;
  readonly side: 1 | -1;
  /** 1 looks the way the train goes, -1 looks back. */
  readonly ahead: 1 | -1;
  readonly coat: string;
  readonly doing: Pastime;
  /** Where the head turns to, radians, positive to their left; and up or down. */
  readonly look: number;
  readonly nod?: number;
  /** Where chance would have made two alike: figure, hair and its colour. */
  readonly own?: Partial<{
    readonly bodyType: 'masculine' | 'feminine';
    readonly hairStyle: 'bald' | 'short' | 'medium' | 'curly' | 'ponytail';
    readonly hairColor: string;
  }>;
}

const P = (
  id: string,
  coach: 0 | 1 | 2,
  bay: number,
  side: 1 | -1,
  ahead: 1 | -1,
  coat: string,
  doing: Pastime,
  look: number,
  nod = 0,
  own: Passenger['own'] = undefined
): Passenger => ({ id: `rail-${id}`, coach, bay, side, ahead, coat, doing, look, nod, own });

/** `look` towards the platform is positive for somebody facing ahead on its side. */
export const PASSENGERS: readonly Passenger[] = [
  // The front coach: two who know each other, and somebody watching the platform.
  P('baker', 0, 4, 1, 1, '#7d3a34', 'talk', 0.12, 0.04),
  P('sister', 0, 4, 1, -1, '#34506b', 'talk', 0.1, 0.02, {
    bodyType: 'feminine',
    hairStyle: 'ponytail',
  }),
  P('clerk', 0, 1, 1, 1, '#4c5a45', 'window', 0.85, 0, {
    bodyType: 'masculine',
    hairStyle: 'short',
    hairColor: '#2d1810',
  }),
  P('angler', 0, 2, -1, -1, '#5d5a3a', 'rest', -0.3, 0.12, {
    bodyType: 'masculine',
    hairStyle: 'bald',
  }),
  // The middle coach: a newspaper by the window, tea across the way, a thinker.
  P('surveyor', 1, 3, 1, 1, '#51506b', 'newspaper', 0.02, 0.28),
  P('teacher', 1, 1, 1, -1, '#8a5a2c', 'window', -0.8, 0.02),
  P('aunt', 1, 4, -1, 1, '#6a3b52', 'tea', 0.25, 0.1, {
    bodyType: 'feminine',
    hairColor: '#a9a49b',
  }),
  // The rear coach: a reader, and two by themselves with their backs to each other.
  P('student', 2, 2, 1, -1, '#3e6a63', 'book', 0.04, 0.34, {
    hairStyle: 'ponytail',
    hairColor: '#1d1714',
  }),
  P('gardener', 2, 4, 1, 1, '#6d4a35', 'window', 0.7, 0.06),
  P('uncle', 2, 3, -1, 1, '#3d4657', 'rest', 0.35, 0.05, {
    bodyType: 'masculine',
    hairStyle: 'short',
    hairColor: '#c4c0b7',
  }),
];

/** Where a sitter's feet are, in the coach's metres, and which way they face. */
export function sitterRoot({ bay, side, ahead }: Passenger) {
  return {
    x: side * COACH.seat.sitter,
    y: COACH.floor,
    z: COACH.bays[bay] - ahead * COACH.seat.root,
    yaw: ahead > 0 ? 0 : Math.PI,
  };
}

/** Luggage by coach: what, which side, how far along, and its colour. */
export const LUGGAGE: readonly {
  readonly coach: 0 | 1 | 2;
  readonly what: 'case' | 'trunk' | 'bag' | 'hatbox' | 'basket' | 'rods';
  readonly side: 1 | -1;
  readonly z: number;
  readonly colour: string;
}[] = [
  { coach: 0, what: 'case', side: 1, z: 2.5, colour: '#7a4a28' },
  { coach: 0, what: 'hatbox', side: 1, z: 3.45, colour: '#b9875f' },
  { coach: 0, what: 'rods', side: -1, z: -1.2, colour: '#8a6a3c' },
  { coach: 0, what: 'bag', side: -1, z: 1.4, colour: '#3f4d3a' },
  { coach: 1, what: 'trunk', side: 1, z: 1.1, colour: '#4b2f22' },
  { coach: 1, what: 'case', side: 1, z: -3.6, colour: '#38566a' },
  { coach: 1, what: 'basket', side: -1, z: 2.6, colour: '#b98a4e' },
  { coach: 1, what: 'case', side: -1, z: -1.5, colour: '#8c3d2a' },
  { coach: 2, what: 'bag', side: 1, z: -0.4, colour: '#5a3b22' },
  { coach: 2, what: 'basket', side: 1, z: 3.2, colour: '#c0965a' },
  { coach: 2, what: 'case', side: -1, z: 0.4, colour: '#6b5a3a' },
  { coach: 2, what: 'hatbox', side: -1, z: -2.9, colour: '#5f7a86' },
];
