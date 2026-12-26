/**
 * THE TEA BREAK, LIVE (C4): `teaParty.ts` laid on the four people and on the things they
 * hold. CommunityLife steps it with everybody's own hour; a mug or the pot is then put
 * where the hand has really gone, by the same pass that posed the hand, so neither ever
 * trails the other. `TeaBreakThings.tsx` owns the meshes and lends them here.
 */
import * as THREE from 'three';
import {
  TEA_BREAK_ON,
  TEA_PARTY,
  TEA_ROOTS,
  TEA_SEATS,
  type TeaSeat,
} from '../../constants/teaBreak';
import {
  sampleCommunityPerson,
  createCommunityPose,
  MILL_ROUTINE_HOURS,
  STANDARD_HOURS_PER_REAL_SECOND,
  type CommunityPerson,
} from '../../simulation/communityLife';
import { createBearing } from '../workers/bearing';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { isUnder, palmBones, palmIn, type PalmBones } from '../workers/palms';
import { resumePose } from '../workers/poseHold';
import { heldAt, ramp, type HandleFit, type MugPose } from '../workers/sip';
import type { WorkerMotionState } from '../workers/workerTypes';
import {
  makeRoom,
  partyMoment,
  TEA_DRINKERS,
  potAt,
  POT_BAR,
  TEA_SCRIPT_SECONDS,
  TEA_STILL_SECOND,
  teaLevel,
  teaMoment,
  teaRuns,
} from './teaParty';
import { TEAPOT } from './staffTeaSizes';
import {
  doffHands,
  glovesOff,
  hatInHand,
  hatOff,
  hatWay,
  DOFF_SECONDS,
  type Outfit,
} from './teaHats';

const LOOP = MILL_ROUTINE_HOURS / STANDARD_HOURS_PER_REAL_SECOND;
const seconds = (hour: number) => hour / STANDARD_HOURS_PER_REAL_SECOND;
const wrap = (t: number, period: number) => ((t % period) + period) % period;

interface Stay {
  /** Seconds of the loop from which they are quite seated, and how long. */
  readonly from: number;
  readonly long: number;
}
/** When somebody sits at the table, read off their own day to a fortieth of a second. */
export function teaStay(person: CommunityPerson): Stay | null {
  const pose = createCommunityPose();
  const sits = (t: number) => {
    sampleCommunityPerson(person, wrap(t, LOOP) * STANDARD_HOURS_PER_REAL_SECOND, pose);
    return (
      pose.activity === 'break' &&
      pose.seated &&
      (person.mobility === 'wheelchair' || (pose.seat?.amount ?? 0) > 0.996)
    );
  };
  const edge = (out: number, into: number) => {
    while (Math.abs(into - out) > 0.025) {
      const middle = (out + into) / 2;
      if (sits(middle)) into = middle;
      else out = middle;
    }
    return into;
  };
  // Begin at a second they are up, so a stay over the loop's end is whole.
  let start = 0;
  while (start < LOOP && sits(start)) start += 2;
  for (let t = start; t < start + LOOP; t += 2)
    if (sits(t)) {
      let last = t;
      while (sits(last + 2)) last += 2;
      const from = edge(t - 2, t);
      return { from: wrap(from, LOOP), long: edge(last + 2, last) - from };
    }
  return null;
}

interface Guest {
  readonly seat: TeaSeat;
  readonly stay: Stay;
  readonly moment: ReturnType<typeof teaMoment>;
  readonly cue: FlourTestCue;
  readonly bearing: ReturnType<typeof createBearing>;
  root: THREE.Object3D | null;
  /** Their two bodies and the hat, once `TeaGuest.tsx` has made them. */
  outfit: Outfit | null;
  /** Seconds since they sat down or until they get up, whichever is less; below 0 away. */
  settled: number;
  /** How far they are making room for a visitor, 0 to 1, and which way that is. */
  welcome: number;
  towards: number;
  rig: { of: THREE.Object3D; head: THREE.Object3D; palms: PalmBones } | null;
  /** Here this frame, and in step with the script. */
  here: boolean;
}

/** The meshes, while they are mounted: four mugs, the pot, and the tea (a disc in each
 * mug and what runs from the spout). */
export const teaThings: {
  mugs: THREE.InstancedMesh | null;
  pot: THREE.InstancedMesh | null;
  tea: THREE.InstancedMesh | null;
} = { mugs: null, pot: null, tea: null };

const inRoom = new THREE.Matrix4();
const local = new THREE.Matrix4();
const matrix = new THREE.Matrix4();
const disc = new THREE.Matrix4();
const x = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const palm = new THREE.Vector3();
const spout = new THREE.Vector3();
const hat = new THREE.Matrix4();
const STREAM = TEA_SEATS.length;
/** How near a visitor comes to somebody's seat before room is made, metres. */
const ROOM_FOR = 1.7;
const ROOM_SHOWN = 5;
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Its handle is +x for a mug (`out` 1), its spout for the pot (-1). */
function toMatrix(pose: MugPose, out: 1 | -1, to: THREE.Matrix4) {
  x.set(pose.hx * out, pose.hy * out, pose.hz * out);
  y.set(pose.ux, pose.uy, pose.uz);
  z.crossVectors(x, y);
  return to.makeBasis(x, y, z).setPosition(pose.x, pose.y, pose.z);
}
const seatFrame = (seat: TeaSeat, to: THREE.Matrix4) => {
  const { x: px, z: pz, yaw } = TEA_ROOTS[seat];
  return to.makeRotationY(yaw).setPosition(px, 0, pz);
};

export function createTeaBreak(people: readonly CommunityPerson[]) {
  const guests = new Map<string, Guest>();
  const at = {} as Record<TeaSeat, Guest | undefined>;
  for (const seat of TEA_SEATS) {
    const person = people.find(({ id }) => id === TEA_PARTY[seat]);
    const stay = person && teaStay(person);
    if (!person || !stay) continue;
    const guest: Guest = {
      seat,
      stay,
      moment: teaMoment(createFlourTestState()),
      cue: { state: null!, seconds: 0, weight: 0, fromBody: true, bare: true },
      bearing: createBearing(),
      root: null,
      outfit: null,
      settled: -1,
      welcome: 0,
      towards: 0,
      rig: null,
      here: false,
    };
    guest.cue.state = guest.moment.hands;
    guest.cue.place = () => place(guest);
    guests.set(person.id, guest);
    at[seat] = guest;
  }
  const opens = Math.max(...[...guests.values()].map(({ stay }) => stay.from));
  const company = { w: false, n: false, e: false, s: false };
  const alone = { w: false, n: false, e: false, s: false };
  const run = { into: null as TeaSeat | null, run: 0 };
  /** The table's own second, from the hour everybody shares. */
  let now = -LOOP / 2;

  const since = (hour: number) => wrap(seconds(hour) - opens + LOOP / 2, LOOP) - LOOP / 2;

  /** Somebody on foot by the table: the one they stand nearest to makes room. The west
   * side stays as it is, for that is where a wheelchair comes in. */
  let stayed = 0;
  let last: Guest | null = null;
  function greet(eye: { x: number; y: number; z: number }, delta: number) {
    let nearest: Guest | null = null;
    let least = eye.y > 0.9 && eye.y < 2.1 ? ROOM_FOR : 0;
    for (const guest of guests.values()) {
      const root = TEA_ROOTS[guest.seat];
      const away = Math.hypot(eye.x - root.x, eye.z - root.z);
      if (guest.seat === 'w' || !guest.here || away >= least) continue;
      least = away;
      nearest = guest;
    }
    // Once shown, the hand goes back to the tea, however long the visitor stays.
    if (nearest && nearest !== last) stayed = 0;
    if (nearest) stayed += delta;
    last = nearest;
    for (const guest of guests.values()) {
      const wants = guest === nearest && stayed < ROOM_SHOWN ? 1 : 0;
      const step = Math.max(-delta / 0.9, Math.min(delta / 0.7, wants - guest.welcome));
      guest.welcome += step;
      if (!wants) continue;
      const root = TEA_ROOTS[guest.seat];
      const turn = Math.atan2(eye.x - root.x, eye.z - root.z) - root.yaw;
      const to = Math.atan2(Math.sin(turn), Math.cos(turn));
      // Right behind them either shoulder will do: the one they began with.
      if (guest.welcome < 0.05 || Math.abs(to) < 2.7) guest.towards = to;
    }
  }

  function setTea(index: number, mug: THREE.Matrix4) {
    const level = 0.012 + 0.066 * teaLevel(TEA_SEATS[index], now, company);
    disc.makeScale(0.0352, 0.003, 0.0352).setPosition(0, level, 0).premultiply(mug);
    teaThings.tea!.setMatrixAt(index, disc);
    teaThings.tea!.instanceMatrix.needsUpdate = true;
  }
  function setMug(seat: TeaSeat, frame: THREE.Matrix4, pose: MugPose) {
    const { mugs, tea } = teaThings;
    if (!mugs || !tea) return;
    const index = TEA_SEATS.indexOf(seat);
    matrix.multiplyMatrices(frame, toMatrix(pose, 1, local));
    mugs.setMatrixAt(index, matrix);
    mugs.instanceMatrix.needsUpdate = true;
    setTea(index, matrix);
  }
  function setPot(frame: THREE.Matrix4, pose: MugPose) {
    const { pot, tea, mugs } = teaThings;
    if (!pot || !tea || !mugs) return;
    matrix.multiplyMatrices(frame, toMatrix(pose, -1, local));
    pot.setMatrixAt(0, matrix);
    pot.instanceMatrix.needsUpdate = true;
    if (run.into && run.run > 0) {
      // Straight down from the lip of the spout to the tea in the mug under it.
      spout.set(TEAPOT.tip[0], TEAPOT.tip[1], 0).applyMatrix4(matrix);
      mugs.getMatrixAt(TEA_SEATS.indexOf(run.into), local);
      const bottom = local.elements[13] + 0.012 + 0.066 * teaLevel(run.into, now, company);
      const thick = 0.005 * run.run;
      disc
        .makeScale(thick, Math.max(0.001, spout.y - bottom), thick)
        .setPosition(spout.x, spout.y, spout.z);
      tea.setMatrixAt(STREAM, disc);
    } else tea.setMatrixAt(STREAM, NOWHERE);
    tea.instanceMatrix.needsUpdate = true;
  }

  /** After the hands are solved: what they hold goes where they went. */
  function place(guest: Guest) {
    const { root, moment, outfit } = guest;
    if (!root || !teaThings.mugs || !rigOf(guest)) return;
    root.updateWorldMatrix(true, false);
    if (outfit && hatOff(guest.settled)) {
      const side = TEA_DRINKERS[guest.seat].side;
      worn(guest, hat);
      hatWay(outfit, hat, guest.settled, side, hat);
      const held = hatInHand(guest.settled);
      if (held > 0) {
        const hand = side > 0 ? moment.hands.right : moment.hands.left;
        palmOf(guest, side > 0 ? 1 : 0);
        hat.elements[12] += (palm.x - hand.x) * held;
        hat.elements[13] += (palm.y - hand.y) * held;
        hat.elements[14] += (palm.z - hand.z) * held;
      }
      outfit.hat.matrix.copy(hat);
      outfit.hat.matrixWorldNeedsUpdate = true;
    }
    if (moment.held) {
      follow(guest, moment.mug, moment.held, guest.seat === 's' ? 0 : 1);
      setMug(guest.seat, root.matrixWorld, moment.mug);
    }
    if (moment.potHeld) {
      follow(guest, moment.pot, moment.potHeld, 1, POT_BAR);
      setPot(root.matrixWorld, moment.pot);
    }
  }
  /** The bones of the body that is showing. */
  function rigOf(guest: Guest) {
    const { outfit, root } = guest;
    const of = outfit ? (hatOff(guest.settled) ? outfit.bare : outfit.dressed) : root;
    if (!of) return null;
    if (guest.rig?.of === of && isUnder(guest.rig.head, of)) return guest.rig;
    const head = of.getObjectByName('Head');
    const palms = palmBones(of);
    return (guest.rig = head && palms ? { of, head, palms } : null);
  }
  const palmOf = (guest: Guest, side: 0 | 1) => palmIn(guest.root!, guest.rig!.palms[side], palm);
  /** The hat's place while it is on, in the person's frame. */
  function worn(guest: Guest, out: THREE.Matrix4) {
    const { head } = guest.rig!;
    head.updateWorldMatrix(true, false);
    return out.copy(guest.root!.matrixWorld).invert().multiply(head.matrixWorld);
  }
  function follow(guest: Guest, pose: MugPose, held: number, side: 0 | 1, fit?: HandleFit) {
    palmOf(guest, side);
    heldAt(pose, side ? guest.moment.hands.right : guest.moment.hands.left, palm, held, fit);
  }

  return {
    stays: guests,
    /** The hour everybody shares, before anybody is asked. */
    begin(
      hour: number,
      reducedMotion: boolean,
      eye?: { x: number; y: number; z: number },
      delta = 0
    ) {
      now = reducedMotion ? TEA_STILL_SECOND : since(hour);
      teaRuns(now, run);
      if (eye && delta > 0) greet(eye, delta);
    },
    /** This person's hands, while they are at the table. */
    hands(
      id: string,
      motion: WorkerMotionState,
      hour: number,
      seated: boolean,
      root: THREE.Object3D,
      reducedMotion: boolean
    ) {
      const guest = guests.get(id);
      if (!guest) return;
      guest.root = root;
      const own = since(hour);
      const into = wrap(seconds(hour) - guest.stay.from, LOOP);
      const left = guest.stay.long - into;
      guest.here = seated && left > 0;
      if (!guest.here) {
        guest.moment.held = guest.moment.potHeld = 0;
        guest.moment.smile = guest.moment.mouth = 0;
        guest.settled = -1;
        if (motion.labTest === guest.cue) motion.labTest = undefined;
        return;
      }
      // Somebody whose hour was held is out of step: they have their tea by themselves.
      const together = reducedMotion || Math.abs(own - now) < 0.5;
      const t = reducedMotion ? TEA_STILL_SECOND : own;
      partyMoment(guest.moment, guest.seat, t, together ? company : alone);
      guest.here = together;
      if (!reducedMotion) makeRoom(guest.moment, ramp(guest.welcome, 0, 1), guest.towards);
      guest.settled = reducedMotion ? DOFF_SECONDS : Math.min(into, left);
      const { cue, outfit } = guest;
      if (outfit && guest.settled < DOFF_SECONDS && rigOf(guest)) {
        const { side } = TEA_DRINKERS[guest.seat];
        root.updateWorldMatrix(true, false);
        hatWay(outfit, worn(guest, hat), guest.settled, side, hat);
        doffHands(guest.moment.hands, outfit, hat, guest.settled, side);
      }
      cue.seconds = t;
      cue.weight = reducedMotion ? 1 : Math.min(ramp(into, 0, 0.9), ramp(left, 0.05, 0.95));
      // A body that stands still is posed again when any of this changes.
      cue.posed =
        Math.round(t * 60) +
        1e5 *
          ((company.w ? 1 : 0) + (company.n ? 2 : 0) + (company.e ? 4 : 0) + (company.s ? 8 : 0));
      motion.labTest = cue;
      // Off the rims of a wheelchair as the hands come to the table.
      if (motion.mobility === 'wheelchair') motion.wheelReach = ramp(cue.weight, 0, 1);
    },
    /** Once everybody has been asked: what stands on the table, and who is there. */
    settle() {
      const playing = now > 0 && now < TEA_SCRIPT_SECONDS;
      for (const seat of TEA_SEATS) {
        const guest = at[seat];
        // After the last sip the mugs stay as they were left.
        if (now < TEA_SCRIPT_SECONDS) company[seat] = !!guest?.here;
        if (guest?.moment.held && guest.here) continue;
        const moment = guest?.moment ?? spare;
        if (!guest?.here) partyMoment(moment, seat, playing ? now : -1, company);
        moment.held = 0;
        setMug(seat, seatFrame(seat, inRoom), moment.mug);
      }
      const pourer = at.s;
      if (pourer?.here && pourer.moment.potHeld) return;
      potAt(spare.pot, pourer?.here ? now : -1);
      setPot(seatFrame('s', inRoom), spare.pot);
    },
    /** Faces and backs, over whatever company somebody keeps. */
    express(id: string, motion: WorkerMotionState) {
      const guest = guests.get(id);
      if (!guest) return;
      const here = motion.labTest === guest.cue;
      wear(guest, motion);
      motion.mouth = here ? guest.moment.mouth : undefined;
      if (!here) {
        if (motion.bearing === guest.bearing) motion.bearing = undefined;
        return;
      }
      const { moment, bearing: own } = guest;
      if (!motion.bearing || motion.bearing === own) {
        motion.bearing = own;
        own.smile = own.lean = own.nod = 0;
      }
      const w = guest.cue.weight;
      motion.bearing.smile = Math.max(motion.bearing.smile, moment.smile * w);
      motion.bearing.lean += moment.shake * w;
      motion.bearing.nod += moment.nod * w;
      if (guest.outfit && hatOff(guest.settled)) {
        Object.assign(guest.outfit.bareMotion, motion);
        guest.outfit.bareMotion.saloonHidden = false;
      }
    },
  };
}
export type TeaBreak = ReturnType<typeof createTeaBreak>;
export const createTeaBreakIfOn = (people: readonly CommunityPerson[]) =>
  TEA_BREAK_ON ? createTeaBreak(people) : null;

/** Which of the two bodies shows, and what of its kit. The hidden one is not posed. */
function wear({ outfit, settled }: Guest, motion: WorkerMotionState) {
  if (!outfit) return;
  const off = hatOff(settled);
  // Both stand under one root, and that may be held still (`poseHold.ts`, a paused game or
  // reduced motion): whichever comes into view has to be put in its place first.
  if (outfit.bare.visible !== off) resumePose(motion);
  outfit.dressed.visible = !off;
  outfit.bare.visible = outfit.hat.visible = off;
  motion.saloonHidden = off;
  outfit.bareMotion.saloonHidden = !off;
  const { gloves } = outfit;
  if (gloves) {
    const geometry = glovesOff(settled) ? gloves.off : gloves.on;
    if (gloves.mesh.geometry !== geometry) gloves.mesh.geometry = geometry;
  }
}

const spare = teaMoment(createFlourTestState());
