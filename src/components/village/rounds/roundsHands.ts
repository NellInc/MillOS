/**
 * HANDS ON THE TWO ROUNDS (art entry C12): the courier at the cart and at a door, the
 * cyclist's wave, and the gardener who waves back.
 *
 * Plain numbers in the person's own frame, as the market's hands are: +z ahead, +x to the
 * left, y from the ground. A pose follows from the hour alone. Hands come from the body's own
 * swing and go back to it (`fromBody`), so walking with nothing in them is untouched.
 */
import {
  courierRound,
  cyclistRound,
  gardenerWave,
  DROPS,
  LAY,
  SLOT_AHEAD,
  SLOT_Z,
  TAKE,
  type CourierRound,
} from '../../../simulation/villageRounds';
import { ease, put, SIDE, wave as sway, type Grip } from '../../market/marketHands';
import { createFlourTestState, type FlourTestCue } from '../../workers/flourTest';
import { grasp } from '../../workers/postJobs';

const smooth = (t: number, from: number, to: number) => {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, s: number) => a + (b - a) * s;

/**
 * Where each thing stands on the cart, in the cart's frame (handles to -z), and how it is
 * held: half its width between the palms, and how far up from its foot they are.
 */
export const ROUND_SLOTS = [
  { x: 0.13, y: 0.752, z: SLOT_Z[0], half: 0.172, up: 0.115 },
  { x: 0.14, y: 0.6, z: SLOT_Z[1], half: 0.15, up: 0.08 },
  { x: 0.13, y: 0.6, z: SLOT_Z[2], half: 0.232, up: 0.075 },
  { x: 0.13, y: 0.6, z: SLOT_Z[3], half: 0.104, up: 0.13 },
] as const;

/** Where the thing in her hands is, in her frame: from the cart to her, and down at the door. */
export interface Held {
  x: number;
  y: number;
  z: number;
  turn: number;
}
/** Its foot, so that the palms are a little over the elbows' height, and its middle ahead of her. */
const CARRY = { palms: 1.02, ahead: 0.37 } as const;
const stepAway = DROPS.map(({ step, stand }) => Math.hypot(step[0] - stand[0], step[1] - stand[1]));

export function heldAt(round: CourierRound, item: number, out: Held): Held {
  const slot = ROUND_SLOTS[item];
  const carried = CARRY.palms - slot.up;
  const s = round.second;
  out.x = 0;
  out.turn = 0;
  if (round.does === 'take') {
    // Up over the rail first, and then to her.
    out.y = mix(slot.y, carried, smooth(s, TAKE.holds, TAKE.up - 0.25));
    out.z = mix(SLOT_AHEAD - slot.x, CARRY.ahead, smooth(s, TAKE.holds + 0.3, TAKE.up + 0.15));
  } else if (round.does === 'lay') {
    // Out from her, and then down.
    out.y = mix(carried, 0.012, smooth(s, 0.12, LAY.down));
    out.z = mix(CARRY.ahead, stepAway[item], smooth(s, 0, LAY.down - 0.3));
    out.turn = DROPS[item].turn * smooth(s, 0.3, LAY.down);
  } else {
    out.y = carried;
    out.z = CARRY.ahead;
  }
  return out;
}

/** How far her knees bend, m: a little over the cart, a good deal at a doorstep. */
export const courierCrouch = ({ does, second }: CourierRound) =>
  does === 'take'
    ? 0.1 * smooth(second, 0, TAKE.holds) * (1 - smooth(second, TAKE.holds + 0.2, TAKE.up))
    : does === 'lay'
      ? 0.54 *
        smooth(second, 0.1, LAY.down) *
        (1 - smooth(second, LAY.lets + 0.1, LAY.seconds - 0.25))
      : 0;

/** 0 stood on its legs, 1 lifted off them to be moved. */
export const cartLift = ({ does, second, seconds }: CourierRound) =>
  does === 'haul'
    ? 1
    : does === 'let-go'
      ? 1 - smooth(second, 0.05, 0.55)
      : does === 'grasp'
        ? smooth(second, seconds - 0.5, seconds)
        : 0;
/** The bar's height on its legs, and how much higher it is on the move. */
const BAR = { y: 0.93, lifts: 0.07, over: 0.052 } as const;
/** The cart's own tilt for that, radians about the axle. */
export const CART_TILT = BAR.lifts / 1.2;

/** Both palms on the bar from above, and one hand on it behind her. */
const PUSH_R = grasp([-0.205, BAR.y + 0.024, 0.392], [-1, 0, 0], [0.05, -0.42, 1], 0.86);
const PUSH_L = grasp([0.205, BAR.y + 0.024, 0.392], [-1, 0, 0], [-0.05, -0.42, 1], 0.86);
const PULL_R = grasp([-0.235, BAR.y + 0.004, -0.31], [-1, 0, 0], [0.02, -1, -0.5], 0.9);

/** An open hand up beside the head, for hello. */
const HELLO: Grip = [-0.36, 1.53, 0.17, 0, 1, 0.06, -0.3, 0, 1, 0.08];

const cue = (): FlourTestCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 1,
  fromBody: true,
  left: 0,
  right: 0,
  eyes: 0,
});

/** The three of them, by who they are; undefined while a hand has nothing of its own to do. */
export function createRoundHands() {
  const courier = cue();
  const rider = cue();
  const gardener = cue();
  const now = {} as CourierRound;
  const held: Held = { x: 0, y: 0, z: 0, turn: 0 };
  const answer = { wave: 0, waved: 0, look: 0 };
  const palm = [...SIDE] as number[];

  /** A palm on each end of the thing, fingers forward and a little under it. */
  function onEnds(item: number, open: number) {
    const { half, up } = ROUND_SLOTS[item];
    const c = Math.cos(held.turn);
    const s = Math.sin(held.turn);
    const out = half + 0.012 + open * 0.05;
    for (const side of [-1, 1]) {
      const hand = side < 0 ? courier.state.right : courier.state.left;
      palm[0] = held.x + side * out * c;
      palm[1] = held.y + up + open * 0.03;
      palm[2] = held.z - side * out * s - 0.015;
      palm[3] = -side * 0.12;
      palm[4] = -0.34;
      palm[5] = 0.93;
      palm[6] = -side;
      palm[7] = 0.18;
      palm[8] = 0;
      palm[9] = 0.3 - open * 0.2;
      ease(hand, palm as unknown as Grip, 1);
    }
  }

  function courierHands(hour: number) {
    const round = courierRound(hour, now);
    if (!round) return undefined;
    const { state } = courier;
    const { does, second, seconds, grip, drop } = round;
    state.lean = state.twist = state.lookYaw = state.lookPitch = 0;
    courier.left = courier.right = courier.eyes = 0;
    courier.carries = false;
    if (does === 'haul' || does === 'let-go' || does === 'grasp') {
      const on =
        does === 'haul'
          ? 1
          : does === 'let-go'
            ? 1 - smooth(second, 0.5, seconds)
            : smooth(second, 0, seconds - 0.45);
      if (on <= 0) return undefined;
      const lift = cartLift(round) * BAR.lifts;
      // Lifted, the bar goes round the axle: up, and a little toward the cart.
      const over = cartLift(round) * BAR.over;
      courier.right = on;
      courier.carries = true;
      if (grip === 'push') {
        put(state.right, PUSH_R, PUSH_R, 0);
        put(state.left, PUSH_L, PUSH_L, 0);
        state.left.y += lift;
        state.left.z += over;
        state.right.z += over;
        courier.left = on;
        // Into it, and up again as it stops.
        const drives =
          does === 'haul'
            ? smooth(second, 0, 1.4) * (1 - smooth(second, seconds - 1.6, seconds))
            : 0;
        state.lean = 0.07 * on + 0.15 * drives;
        state.lookPitch = -0.14 * drives;
        courier.eyes = on;
      } else {
        put(state.right, PULL_R, PULL_R, 0);
        state.right.z -= over;
        state.lean = 0.06 * on;
      }
      state.right.y += lift;
    } else if (does === 'take') {
      heldAt(round, drop, held);
      const reach = smooth(second, 0.05, TAKE.holds - 0.1);
      onEnds(drop, 1 - smooth(second, TAKE.holds - 0.3, TAKE.holds));
      courier.left = courier.right = reach;
      const bent =
        smooth(second, 0, TAKE.holds) * (1 - smooth(second, TAKE.holds + 0.25, TAKE.up + 0.2));
      state.lean = 0.72 * bent + 0.04 * reach;
      state.lookPitch = mix(0.12, 0.34, bent);
      courier.eyes = reach;
      courier.carries = true;
    } else if (does === 'carry') {
      heldAt(round, drop, held);
      onEnds(drop, 0);
      courier.left = courier.right = 1;
      courier.carries = true;
      // A weight in front is carried with the back a little behind it.
      state.lean = -0.035;
      state.lookPitch = 0.05;
    } else if (does === 'lay') {
      heldAt(round, drop, held);
      const lets = smooth(second, LAY.lets - 0.05, LAY.lets + 0.35);
      const rises = smooth(second, LAY.lets + 0.15, LAY.seconds - 0.1);
      onEnds(drop, lets);
      const bent = smooth(second, 0.05, LAY.down) * (1 - rises);
      courier.left = courier.right = 1 - smooth(second, LAY.lets + 0.25, LAY.seconds - 0.2);
      state.lean = 1.12 * bent - 0.035 * (1 - bent) * (1 - rises);
      state.lookPitch = 0.3 * bent;
      courier.eyes = 1 - rises;
    } else return undefined;
    courier.seconds = courier.posed = second;
    return courier;
  }

  /** Up, a few turns of the forearm, and down: `at` the seconds since it began. */
  function hello(of: FlourTestCue, up: number, at: number, beat: number) {
    const s = sway(at, beat);
    const hand = of.state.right;
    put(hand, HELLO, HELLO, 0);
    hand.fx = 0.34 * s;
    hand.x -= 0.05 * s;
    of.right = up;
  }

  function riderHands(hour: number) {
    const ride = cyclistRound(hour);
    if (!ride.visible || ride.wave <= 0) return undefined;
    hello(rider, ride.wave, ride.waved, 0.62);
    rider.state.twist = -0.12 * ride.wave;
    rider.seconds = rider.posed = ride.waved;
    return rider;
  }

  function gardenerHands(hour: number, free: boolean) {
    gardenerWave(hour, answer);
    if (!free || answer.wave <= 0) return undefined;
    hello(gardener, answer.wave, answer.waved, 0.7);
    gardener.eyes = answer.wave;
    gardener.state.lookYaw = answer.look;
    gardener.state.lookPitch = 0;
    gardener.seconds = gardener.posed = answer.waved;
    return gardener;
  }

  return {
    /** Nobody else has anything here: undefined, and their hands are as they were. */
    hands(id: string, hour: number, idle: boolean): FlourTestCue | undefined {
      if (id === 'village-courier') return courierHands(hour);
      if (id === 'village-cyclist') return riderHands(hour);
      if (id === 'village-gardener') return gardenerHands(hour, idle);
      return undefined;
    },
  };
}
