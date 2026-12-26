/**
 * THE MUG OUTSIDE THE PUB (C4). Whoever sits at the south table takes it along as they sit
 * down, for from the seat the table is out of reach; it stands on their knee between sips,
 * and goes back on the table as they get up. The other hand is C13's, for the bread, and a
 * sip never falls on a bite. The movement is the staff room's (`workers/sip.ts`).
 *
 * Everything follows from the hour, so a pause and a jump agree.
 */
import * as THREE from 'three';
import { COMMUNITY_ANCHORS as A } from '../../constants/communityLayout';
import { artOn } from '../../runtime/artSwitches';
import {
  STANDARD_HOURS_PER_REAL_SECOND,
  type CommunityPerson,
  type CommunityPose,
} from '../../simulation/communityLife';
import { bitesIn, helpingsOf, PUB_SITTER } from '../../simulation/pubBread';
import { put, type Grip } from '../market/marketHands';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { isUnder, palmBones, palmIn, type PalmBones } from '../workers/palms';
import {
  gripOf,
  heldAt,
  mugPose,
  raiseMug,
  ramp,
  sipAt,
  type HandleFit,
  type MugPose,
  type Sip,
} from '../workers/sip';

export const PUB_MUG_ON = artOn('C4');
/** The mug as it is now, in the world: its foot at the origin, its handle along +x. */
export const PUB_MUG = new THREE.Matrix4();

const RIM = { r: 0.055, h: 0.112 };
const HANDLE: HandleFit = { up: 0.06, out: 0.088, round: 0.5 };
const LIPS = { y: 1.168, z: 0.075 };
/** In the sitter's frame: past the loaf with its handle this way, and on the left knee. */
const TABLE = { x: 0.17, y: 0.825, z: 1.03, hx: 0.42, hz: -0.907 };
const KNEE = { x: 0.1, y: 0.7, z: 0.33, hx: 0.96, hz: -0.28 };
const REST: Grip = [0.105, 0.64, 0.34, -0.14, -0.12, 0.98, 0, -1, -0.1, 0.24];
/** Seconds from 2.4 before they are down (`pubBread.ts`), and round their getting up. */
const TAKE = { reach: 0.45, up: 1.25, knee: 3.4 };
const PUT = { up: -0.9, down: 0.75, away: 1.4 };

const place = (mug: MugPose, at: typeof TABLE) => {
  mug.x = at.x;
  mug.y = at.y;
  mug.z = at.z;
  mug.ux = mug.uz = mug.hy = 0;
  mug.uy = 1;
  mug.hx = at.hx;
  mug.hz = at.hz;
};
const sip: Sip = { reach: 0, held: 0, lift: 0, tip: 0 };
/** When the sips begin, from when they reach for the table (the lift, 0.95 s on): between two bites, two in three. */
export const sipsIn = (seconds: number) =>
  Array.from({ length: bitesIn(seconds) }, (_, i) => 14.6 + 19 * i).filter((_, i) => i % 3 !== 2);

/** Written over each time. `over`: over the table, 0 to 1, for the back goes with the arm. */
const hold = { reach: 0, held: 0, over: 0 };

/** The mug and the hand on it: `s` seconds from reaching out, `left` until they get up. `table`
 * is its place there in their own frame, who are not quite on the seat as they sit down. */
export function mugMoment(
  mug: MugPose,
  s: number,
  left: number,
  sips: readonly number[],
  table: typeof TABLE = TABLE
) {
  const took = ramp(s, TAKE.up, TAKE.knee);
  const back = 1 - ramp(left, -PUT.down, -PUT.up);
  const on = Math.min(took, 1 - back);
  place(mug, table);
  const long = Math.hypot(mug.hx + (KNEE.hx - table.hx) * on, mug.hz + (KNEE.hz - table.hz) * on);
  mug.hx = (mug.hx + (KNEE.hx - table.hx) * on) / long;
  mug.hz = (mug.hz + (KNEE.hz - table.hz) * on) / long;
  mug.x += (KNEE.x - table.x) * on;
  // Off the table and clear of its edge before it comes down.
  mug.y += (KNEE.y - table.y) * on ** 2 + 0.2 * on * (1 - on) * 2;
  mug.z += (KNEE.z - table.z) * on;
  let from = -1;
  for (const at of sips) if (s >= at) from = at;
  sipAt(from < 0 ? -1 : s - from, sip);
  if (sip.lift > 0) raiseMug(mug, LIPS, 1, sip.lift, sip.tip, RIM);
  hold.reach = Math.min(ramp(s, TAKE.reach, TAKE.up), ramp(left, -PUT.away, -PUT.down));
  hold.held = Math.min(ramp(s, TAKE.up, TAKE.up + 0.3), ramp(left, -PUT.down, -PUT.down + 0.3));
  hold.over = Math.min(1, (1 - on) * 1.15);
  return hold;
}

export type PubMugWork = (
  pose: CommunityPose,
  hour: number,
  root: THREE.Object3D,
  bread: FlourTestCue | undefined
) => FlourTestCue | undefined;

const local = new THREE.Matrix4();
const x = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const palm = new THREE.Vector3();
function lay(mug: MugPose, frame: THREE.Matrix4) {
  x.set(mug.hx, mug.hy, mug.hz);
  y.set(mug.ux, mug.uy, mug.uz);
  local.makeBasis(x, y, z.crossVectors(x, y)).setPosition(mug.x, mug.y, mug.z);
  PUB_MUG.multiplyMatrices(frame, local);
}
const here = new THREE.Matrix4();
const seat = new THREE.Matrix4()
  .makeRotationY(A.pubSeatSouth.rotation)
  .setPosition(...A.pubSeatSouth.position);

export function pubMugOf(person: CommunityPerson): PubMugWork | null {
  if (!PUB_MUG_ON || person.id !== PUB_SITTER) return null;
  const stays = helpingsOf(person).map(({ from, until }) => ({
    from,
    until,
    sips: sipsIn((until - from) / STANDARD_HOURS_PER_REAL_SECOND),
  }));
  const mug = mugPose();
  const table = { ...TABLE };
  place(mug, TABLE);
  lay(mug, seat);
  const own: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 0,
    fromBody: true,
    bare: true,
    right: 0,
  };
  let bones: PalmBones | null = null;
  let held = 0;
  let body: THREE.Object3D | null = null;
  const settle = (cue: FlourTestCue) => {
    if (!body || held <= 0) return;
    if (!bones || !isUnder(bones[0][0], body)) bones = palmBones(body);
    if (!bones) return;
    body.updateWorldMatrix(true, false);
    heldAt(mug, cue.state.left, palmIn(body, bones[0], palm), held, HANDLE);
    lay(mug, body.matrixWorld);
  };
  own.place = settle;
  return (pose, hour, root, bread) => {
    const day = ((hour % 24) + 24) % 24;
    const stay = stays.find(
      ({ from, until }) => day >= from && day < until + PUT.away * STANDARD_HOURS_PER_REAL_SECOND
    );
    held = 0;
    if (!stay || !pose.visible) {
      place(mug, TABLE);
      lay(mug, seat);
      return bread;
    }
    const s = (day - stay.from) / STANDARD_HOURS_PER_REAL_SECOND;
    const left = (stay.until - day) / STANDARD_HOURS_PER_REAL_SECOND;
    const [px, py, pz] = pose.position;
    const yaw = root.rotation.y;
    // The table's place for it, from where they stand and as they are turned.
    const turn = A.pubSeatSouth.rotation - yaw;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const ts = Math.sin(turn);
    const tc = Math.cos(turn);
    const [sx, , sz] = A.pubSeatSouth.position;
    table.x = TABLE.x * tc + TABLE.z * ts + (sx - px) * cos - (sz - pz) * sin;
    table.z = TABLE.z * tc - TABLE.x * ts + (sx - px) * sin + (sz - pz) * cos;
    table.hx = TABLE.hx * tc + TABLE.hz * ts;
    table.hz = TABLE.hz * tc - TABLE.hx * ts;
    const now = mugMoment(mug, s, left, stay.sips, table);
    lay(mug, here.makeRotationY(yaw).setPosition(px, py, pz));
    held = now.held;
    body = root;
    const cue = bread ?? own;
    const { state } = cue;
    if (!bread) {
      put(state.left, REST, REST, 0);
      state.lean = 0.02 + 0.68 * now.over * now.reach;
      state.twist = 0;
      state.lookYaw = 0.35 * Math.sin((s * Math.PI * 2) / 47);
      state.lookPitch = 0.02 + 0.4 * now.over * now.reach;
      cue.weight = 1;
      cue.eyes = now.reach;
    } else {
      state.lean = Math.max(state.lean, 0.68 * now.over * now.reach);
      // The bread lets go of the body as they rise; the mug has yet to go back.
      cue.weight = 1;
      cue.right = ramp(left, 0, 1.2);
      cue.place = settle;
    }
    gripOf(state.left, mug, 1, HANDLE);
    cue.left = now.reach;
    state.lean -= 0.08 * sip.tip;
    state.lookYaw *= 1 - sip.lift;
    state.lookPitch += (0.1 - 0.3 * sip.tip - state.lookPitch) * sip.lift;
    cue.seconds = cue.posed = s;
    return cue;
  };
}
