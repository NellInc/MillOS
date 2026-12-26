/**
 * What the hands of whoever sits do (endLife): they lie in the lap, on the knees or folded,
 * or hold a newspaper by its two sides, or a book from below. The sheets are the station
 * hall's (`stationHallCompany.ts`), here in the daylight: none of the hall's lamps.
 *
 * The hands are worked out from where the paper is, so the two cannot come apart.
 * Working if `readers.test.ts` finds each palm at the paper, and the print towards the eyes.
 */
import * as THREE from 'three';
import { bump, wave } from '../market/marketHands';
import { openBook, openNewspaper } from '../scenery/stationHallCompany';
import { FILL } from '../scenery/stationHallLight';
import type { FlourTestState, TestHand } from '../workers/flourTest';
import { layHabit, SITTING } from '../workers/waitingHabits';

export type Reading = 'newspaper' | 'book';
export type Resting = 'lap' | 'knees' | 'folded';
export type Hands = (out: FlourTestState, seconds: number) => void;
type Triple = readonly [x: number, y: number, z: number];

/** The hall's sheets are printed darker by `FILL`, for the light they are given there. */
const PRINT = new THREE.MeshStandardMaterial({
  name: 'reading-outdoors',
  color: new THREE.Color().setScalar(1 / FILL),
  vertexColors: true,
  roughness: 0.85,
});
interface Hold {
  /** The middle of its lower edge, for a reader of height 1: above the ground and ahead. */
  readonly y: number;
  readonly z: number;
  /** How far its top leans away from the reader, radians. */
  readonly lean: number;
  /** The reader's right hand in the sheet's own frame: the palm, the fingers, out of the palm. */
  readonly palm: Triple;
  readonly fingers: Triple;
  readonly faces: Triple;
  readonly curl: number;
  /** How far down the reader looks. */
  readonly down: number;
}
export const HOLD: Readonly<Record<Reading, Hold>> = {
  // By the sides, a little below the middle: the fingers behind it, the thumbs up along the edge.
  newspaper: {
    y: 0.75,
    z: 0.36,
    lean: 0.3,
    palm: [0.285, 0.14, -0.05],
    fingers: [-0.8, 0.38, -0.46],
    faces: [-0.48, 0, 0.88],
    curl: 0.36,
    down: 0.36,
  },
  // Lying in both hands, open.
  book: {
    y: 0.715,
    z: 0.33,
    lean: 0.85,
    palm: [0.085, 0.06, -0.012],
    fingers: [-0.42, 0.9, 0],
    faces: [-0.28, 0, 0.96],
    curl: 0.3,
    down: 0.48,
  },
};
/** Further off it is a few pixels. */
const READABLE = 26;
/** Every so often a reader lets the paper sink and looks up for a while. */
const ROUND = 41;
const SINKS = 0.045;
const looksUp = (t: number) => bump(t, 17, 24, 1.1);

/** From the sheet's frame, whose reader is on +z, to the reader's own. */
export function fromSheet([x, y, z]: Triple, lean: number): Triple {
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  return [-x, y * c + z * s, y * s - z * c];
}

export interface Reader {
  readonly paper: THREE.Mesh;
  readonly hands: Hands;
  /** At a second of the clock, `away` metres from the eye. */
  hold(seconds: number, away: number): void;
  dispose(): void;
}

/** `tall` is the reader's height over 1, and `own` a number from 0 to 1 that is theirs. */
export function createReader(kind: Reading, tall: number, own: number): Reader {
  const { y, z, lean, palm, fingers, faces, curl, down } = HOLD[kind];
  const paper = new THREE.Mesh(kind === 'book' ? openBook() : openNewspaper(), PRINT);
  paper.name = kind;
  paper.visible = false;
  paper.rotation.set(lean, Math.PI, 0);
  const at = fromSheet(palm, lean);
  const along = fromSheet(fingers, lean);
  const out = fromSheet(faces, lean);
  const low = y * tall;
  const second = (seconds: number) => (seconds + own * ROUND) % ROUND;
  const grip = (hand: TestHand, side: 1 | -1, sunk: number) => {
    hand.x = side * at[0];
    hand.y = low + at[1] - sunk;
    hand.z = z + at[2];
    hand.fx = side * along[0];
    hand.fy = along[1];
    hand.fz = along[2];
    hand.px = side * out[0];
    hand.py = out[1];
    hand.pz = out[2];
    hand.curl = curl;
  };
  return {
    paper,
    hands(state, seconds) {
      const t = second(seconds);
      const up = looksUp(t);
      grip(state.right, 1, SINKS * up);
      grip(state.left, -1, SINKS * up);
      state.lean = 0.05 - 0.03 * up;
      state.twist = 0;
      // Along the lines, and now and then along the street.
      state.lookYaw = 0.07 * wave(t, 4.1) * (1 - up) + (own > 0.5 ? 0.5 : -0.5) * up;
      state.lookPitch = down + (0.02 - down) * up;
    },
    hold(seconds, away) {
      paper.visible = away <= READABLE;
      if (paper.visible) paper.position.set(0, low - SINKS * looksUp(second(seconds)), z);
    },
    dispose: () => paper.geometry.dispose(),
  };
}

/** Which seconds of a habit of the people who wait: nobody leans in and out all day. */
const RESTS = {
  lap: { habit: SITTING.lap, from: 0, to: 14 },
  knees: { habit: SITTING.forward, from: 1.6, to: 11 },
  folded: { habit: SITTING.folded, from: 0, to: 13 },
} as const;
/** There and back through them, without a jump. */
const THERE_AND_BACK = 47;
export function restingHands(how: Resting, tall: number, broad: number, own: number): Hands {
  const { habit, from, to } = RESTS[how];
  return (out, seconds) => {
    const share = 0.5 - 0.5 * Math.cos((seconds / THERE_AND_BACK + own) * Math.PI * 2);
    layHabit(habit, from + (to - from) * share, tall, broad, out);
  };
}
