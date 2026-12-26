/**
 * The camera behind a moving thing (art entry H3), as plain numbers.
 *
 * It is towed on a rope: the way it stands behind follows where the thing has
 * been, so it drifts wide on a corner, and a shuffle back and forth does not
 * swing it about. Four times a second it looks round for the clearest place to
 * stand; whatever comes between is met by moving in, never by going through.
 * With no room left to move in, it is at once at the best place there is.
 */
import { artOn } from '../../runtime/artSwitches';
import { shareInside, standReach, VEILS, type CameraSolid } from './cameraSolids';
import type { RideSpec } from './rideSubjects';

export interface Framing {
  /** Shares of the kind's own distance and height. */
  readonly back: number;
  readonly up: number;
  /** Degrees round from straight behind. Undefined keeps the kind's own. */
  readonly side?: number;
}

export const OWN_FRAMING: Framing = { back: 1, up: 1 };

export interface ChaseFrame {
  readonly eye: [number, number, number];
  readonly look: [number, number, number];
}

export interface Chase {
  readonly frame: ChaseFrame;
  step(delta: number, x: number, y: number, z: number, facing: number): ChaseFrame;
}

const RAD = Math.PI / 180;
/** The fastest the camera swings round, in radians a second. */
const SWING = 0.75;
/** The same behind a lorry (art entry endCars): at 18 m the other pace was a sweep across the yard. */
const LONG_SWING = 0.42;
/** How far round from the nose of a lorry that backs. */
const CORNER = 50 * RAD;
/** Metres a second, either way, that count as driving. */
const BACKING = 0.5;
/** Metres it draws forward before there is room behind it. */
const CLEAR_OF_THE_DOCK = 14;
/** Seconds on, where it also has to be in sight: time to rise over a gatehouse, or go round it. */
const FORESIGHT = 3;
const LOOK_ROUND = 0.25;
/** How far it sways to either side, in radians. */
const SWAY = 5 * RAD;
const PLACES = 12;
const NEARBY = 45;
/** Metres: nearer than the first it leaves for another place, which must be the second away. */
const CRAMPED = 0.9;
const ROOM_ENOUGH = 1.5;

const wrap = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
const ease = (delta: number, time: number) => 1 - Math.exp(-delta / time);

export function createChase(
  spec: RideSpec,
  solids: readonly CameraSolid[],
  groundAt: (x: number, z: number) => number,
  framing: Framing = OWN_FRAMING,
  sways = true
): Chase {
  const [lookUp, lookForward] = spec.look;
  const back = spec.stand[0] * framing.back;
  const up = spec.stand[1] * framing.up;
  const reach = Math.hypot(back, up);
  const side = (framing.side ?? spec.stand[2]) * RAD;
  // Behind a lorry that backs onto its dock there is only the dock (art entry endCars): it goes
  // round to the front corner on the open side, at a lorry's pace, stays there while the lorry
  // is loaded, and comes back the same way. It used to pass the nose both times.
  const backs = !!spec.backs && artOn('endCars');
  const swing = backs ? LONG_SWING : SWING;
  const frame: ChaseFrame = { eye: [0, 0, 0], look: [0, 0, 0] };
  const full: [number, number, number] = [0, 0, 0];
  let near: readonly CameraSolid[] = [];
  let started = false;
  let age = 0;
  let sinceLook = Infinity;
  let sinceGather = Infinity;
  let sinceJump = 0;
  let anchorX = 0;
  let anchorZ = 0;
  let heading = 0;
  let angle = 0;
  let spin = 0;
  let detour = 0;
  /** Which front corner of a backing lorry it stands off, as an angle from the nose; 0 when it drives on. */
  let corner = 0;
  /** Metres it has driven on since it last backed. */
  let gone = 0;
  let out = 1;
  let height = 0;
  let over = 0;
  let lift = 0;
  let lastX = 0;
  let lastZ = 0;
  let speedX = 0;
  let speedZ = 0;

  /** `lifted` 1 is a high stand, that looks down over what is in the way. */
  const standAt = (at: number, lifted: number) => {
    const away = back * (1 - 0.3 * lifted);
    full[0] = frame.look[0] + Math.sin(at) * away;
    full[1] = frame.look[1] + up + back * 0.45 * lifted;
    full[2] = frame.look[2] + Math.cos(at) * away;
    full[1] = Math.max(full[1], groundAt(full[0], full[2]) + 1);
  };

  /** The place to stand that sees the thing best for the least swinging about. */
  const lookRound = (wanted: number) => {
    let least = Infinity;
    let best = 0;
    let bestOver = 0;
    for (let i = 0; i <= 4 * PLACES + 1; i += 1) {
      const lifted = i % 2;
      const step = Math.floor(i / 2);
      const turn = ((step % 2 ? 1 : -1) * Math.ceil(step / 2) * Math.PI) / PLACES;
      standAt(wanted + turn, lifted);
      let open = standReach(frame.look, full, near, 0.7);
      let veiled = 0;
      for (const veil of VEILS) veiled += shareInside(frame.look, full, veil);
      // Clear for the whole of its sway: through a doorway, the post comes between at one end of it.
      if (sways)
        for (const end of [-SWAY, SWAY]) {
          standAt(wanted + turn + end, lifted);
          open = Math.min(open, standReach(frame.look, full, near, 0.7));
        }
      if (backs) {
        const [nowX, , nowZ] = frame.look;
        for (const part of [0.5, 1]) {
          frame.look[0] = nowX + speedX * FORESIGHT * part;
          frame.look[2] = nowZ + speedZ * FORESIGHT * part;
          standAt(wanted + turn, lifted);
          open = Math.min(open, standReach(frame.look, full, near, 0.7));
        }
        frame.look[0] = nowX;
        frame.look[2] = nowZ;
      }
      const cost =
        // Joining, any side will do: it is only swinging round later that costs.
        (Math.abs(turn) / Math.PI) * (started ? 1 : 0.5) +
        (1 - open) * 1.7 +
        (open < 0.5 ? 0.8 : 0) +
        lifted * 0.3 +
        veiled * 2 +
        (started ? Math.abs(wrap(wanted + turn - angle)) * 0.12 : 0) -
        (turn === detour && lifted === over ? 0.1 : 0);
      if (cost < least) {
        least = cost;
        best = turn;
        bestOver = lifted;
      }
    }
    detour = best;
    over = bestOver;
  };

  return {
    frame,
    step(delta, x, y, z, facing) {
      age += delta;
      sinceLook += delta;
      sinceGather += delta;
      sinceJump += delta;
      if (!started) {
        heading = facing;
        anchorX = x - Math.sin(facing) * spec.rope;
        anchorZ = z - Math.cos(facing) * spec.rope;
        height = y;
      }
      const towX = x - anchorX;
      const towZ = z - anchorZ;
      const tow = Math.hypot(towX, towZ);
      if (tow > spec.rope * 0.3) heading = Math.atan2(towX, towZ);
      if (backs) {
        const ahead = speedX * Math.sin(facing) + speedZ * Math.cos(facing);
        if (ahead < -BACKING) {
          corner = CORNER;
          gone = 0;
        } else if (ahead > BACKING) gone += ahead * delta;
        if (gone > CLEAR_OF_THE_DOCK) corner = 0;
        if (corner) heading = facing + corner - Math.PI - side;
        // The rope still lies the other way when it sets off again.
        else if (Math.abs(wrap(heading - facing)) > Math.PI / 2) heading = facing;
      }
      if (tow > spec.rope) {
        anchorX = x - (towX / tow) * spec.rope;
        anchorZ = z - (towZ / tow) * spec.rope;
      }
      if (started && delta > 0) {
        speedX += ((x - lastX) / delta - speedX) * ease(delta, 0.5);
        speedZ += ((z - lastZ) / delta - speedZ) * ease(delta, 0.5);
      }
      lastX = x;
      lastZ = z;
      // A step or a kerb lifts the view gently.
      height += (y - height) * ease(delta, 0.35);
      frame.look[0] = x + Math.sin(facing) * lookForward;
      frame.look[1] = height + lookUp;
      frame.look[2] = z + Math.cos(facing) * lookForward;

      if (sinceGather > 1) {
        sinceGather = 0;
        near = solids.filter(
          (s) =>
            s.minX < x + NEARBY && s.maxX > x - NEARBY && s.minZ < z + NEARBY && s.maxZ > z - NEARBY
        );
      }
      const sway = sways ? Math.sin((age / 13) * Math.PI) * SWAY : 0;
      // The place is chosen as if it stood still: swaying, it tipped from one to another and back.
      const behind = heading + Math.PI + side;
      const wanted = behind + sway;
      if (sinceLook > LOOK_ROUND) {
        sinceLook = 0;
        const from = detour;
        const lifted = over;
        // At most once a second, or a doorway would flicker from one side to the other.
        const cramped = sinceJump > 1 && out * reach < CRAMPED;
        // From another place it starts as if it had just joined.
        if (cramped) started = false;
        lookRound(behind);
        if (cramped) {
          standAt(wanted + detour, over);
          if (standReach(frame.look, full, near, 0.6) * reach >= ROOM_ENOUGH) spin = sinceJump = 0;
          else {
            started = true;
            detour = from;
            over = lifted;
            lookRound(behind);
          }
        }
      }
      const goal = wanted + detour;
      if (!started) {
        angle = goal;
        lift = over;
      }
      lift += (over - lift) * ease(delta, 0.7);
      const rate = Math.min(swing, Math.max(-swing, wrap(goal - angle) * 1.2));
      spin += (rate - spin) * ease(delta, 0.4);
      angle += spin * delta;

      standAt(angle, lift);
      const open = Math.max(0.15, standReach(frame.look, full, near, 0.6));
      if (!started) out = open;
      out += (open - out) * ease(delta, open < out ? 0.2 : 1.8);
      out = Math.min(out, standReach(frame.look, full, near, 0.35));
      for (let axis = 0; axis < 3; axis += 1)
        frame.eye[axis] = frame.look[axis] + (full[axis] - frame.look[axis]) * out;
      started = true;
      return frame;
    },
  };
}
