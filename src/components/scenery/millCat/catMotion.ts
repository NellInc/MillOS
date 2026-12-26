import {
  along,
  ease,
  easyFloorAt,
  trailMetres,
  trailPaw,
  trailPoint,
  type PawPlace,
  type Trail,
} from '../../../simulation/millCatTrail';
import {
  LEAP,
  SECONDS_PER_HOUR,
  actAt,
  angleBetween,
  flightSeconds,
  roundHour,
  settleSeconds,
  turnSteps,
  type CatAct,
  type CatMood,
  type CatPlace,
} from '../../../simulation/millCatRound';
import { CAT_POSES } from './catPoses';
import { P, POSE_SIZE, REST_POSE, catPose, type CatPose } from './catRig';

/**
 * The cat's movements: walking a trail, settling from one way of lying into
 * another, washing, turning about and jumping. Each is a plain function of how
 * far into it the cat is, and none of them slides a paw that bears weight.
 */
const PAW = P.flx;
const isPaw = (i: number) => i >= PAW && i < PAW + 16;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function mixPose(a: CatPose, b: CatPose, t: number, out: CatPose): CatPose {
  for (let i = 0; i < POSE_SIZE; i += 1) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

/** Hind paws first, then the front ones, each in its own part of the time. */
const TURN_OF = [0.36, 0.5, 0, 0.16];
/**
 * From one pose to another without a paw sliding: the body eases over while the
 * paws are picked up in turn and put down where they are wanted.
 */
export function settle(a: CatPose, b: CatPose, t: number, out: CatPose): CatPose {
  const k = ease(t);
  for (let i = 0; i < POSE_SIZE; i += 1) if (!isPaw(i)) out[i] = a[i] + (b[i] - a[i]) * k;
  for (let paw = 0; paw < 4; paw += 1) {
    const at = PAW + paw * 4;
    const w = clamp((t - TURN_OF[paw]) / 0.48, 0, 1);
    const go = ease(w);
    for (let i = at; i < at + 4; i += 1) out[i] = a[i] + (b[i] - a[i]) * go;
    const far = Math.hypot(b[at] - a[at], b[at + 2] - a[at + 2]);
    out[at + 1] += Math.sin(Math.PI * w) * Math.min(0.028, far * 0.4);
  }
  return out;
}

const _lick = catPose();
const TONGUE = 0.95;
/** Six licks of the paw, then three strokes of it over the ear. `s` is seconds since it began. */
function washPose(s: number, out: CatPose): CatPose {
  const round = 10.4;
  const at = s % round;
  const licks = 6.2;
  const rub = ease((at - licks) / 0.7) * ease((round - at) / 0.8);
  mixPose(CAT_POSES.lick, CAT_POSES.rub, rub, out);
  const stroke = Math.sin((at / TONGUE) * Math.PI * 2);
  const licking = (1 - rub) * ease(at / 0.5);
  out[P.headBend] += stroke * 0.09 * licking;
  out[P.napeBend] += stroke * 0.05 * licking;
  out[P.fry] += stroke * 0.006 * licking;
  // Down from behind the ear to the cheek, and up again clear of the face.
  const pass = ((at - licks) / 1.05) % 1;
  const down = pass < 0.6 ? ease(pass / 0.6) : 1 - ease((pass - 0.6) / 0.4);
  const away = pass < 0.6 ? 0 : Math.sin(((pass - 0.6) / 0.4) * Math.PI);
  out[P.fry] -= down * 0.062 * rub;
  out[P.frz] += (down * 0.018 + away * 0.028) * rub;
  out[P.headTilt] += down * 0.12 * rub;
  out[P.headBend] += down * 0.12 * rub;
  out[P.earBack] += down * 0.45 * rub;
  return out;
}

/** What the cat does in each mood, `s` seconds after it took it up. */
export function moodPose(mood: CatMood, s: number, out: CatPose): CatPose {
  if (mood === 'wash') {
    washPose(s, _lick);
    return mixPose(CAT_POSES.sit, _lick, ease(s / 0.9), out);
  }
  out.set(mood === 'stand' ? REST_POSE : CAT_POSES[mood]);
  return out;
}
const _from = catPose();
const _to = catPose();
/** `into` seconds since a mood was taken up, from another that had gone on for `before`. */
export function changePose(
  from: CatMood,
  before: number,
  to: CatMood,
  into: number,
  out: CatPose
): CatPose {
  const over = settleSeconds(from, to);
  if (into >= over) return moodPose(to, into, out);
  moodPose(from, before + into, _from);
  moodPose(to, into, _to);
  // Into and out of a wash only the washing paw leaves the ground.
  if (from === 'wash' || to === 'wash') return mixPose(_from, _to, ease(into / over), out);
  return settle(_from, _to, into / over, out);
}

const _paw: PawPlace = { x: 0, y: 0, z: 0, lift: 0, planted: true };
const _a: [number, number] = [0, 0];
const _b: [number, number] = [0, 0];
const headingOf = (trail: Trail, from: number, to: number) => {
  trailPoint(trail, from, _a);
  trailPoint(trail, to, _b);
  return Math.atan2(_b[0] - _a[0], _b[1] - _a[1]);
};

/** Put a paw where it is in the world, as the cat's own frame sees it. */
function setPaw(
  out: CatPose,
  paw: number,
  at: CatPlace,
  x: number,
  y: number,
  z: number,
  lift: number
) {
  const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
  const dx = x - at.x;
  const dz = z - at.z;
  const i = PAW + paw * 4;
  out[i] = dx * cos - dz * sin;
  out[i + 1] = y - at.y;
  out[i + 2] = dx * sin + dz * cos;
  out[i + 3] = lift;
}

/** On a trail, `metres` from its start. */
export function trailPose(trail: Trail, metres: number, place: CatPlace, out: CatPose): CatPose {
  const s = clamp(metres, 0, trail.metres);
  const moving = ease(Math.min(s, trail.metres - s) / 0.35);
  const trot = along(trail, trail.trot, s);
  const turn = along(trail, trail.phase, s) * Math.PI * 2;
  trailPoint(trail, s, _a);
  place.x = _a[0];
  place.z = _a[1];
  place.heading = headingOf(trail, s - 0.15, s + 0.1);
  const front = easyFloorAt(trail, s + 0.094);
  const back = easyFloorAt(trail, s - 0.158);
  place.y = back + (front - back) * 0.627;
  const slope = Math.atan2(front - back, 0.252);

  out.set(REST_POSE);
  const low = 0.006 + trot * 0.012 + Math.min(0.034, Math.abs(slope) * 0.075);
  const bob = Math.cos(turn * 2) * (0.0022 + trot * 0.0045);
  out[P.y] += (-low + bob) * moving + Math.sin(-slope) * 0.15;
  out[P.pitch] = -slope;
  // The hips and the shoulders sway against one another as the legs pass.
  const sway = Math.sin(turn) * (1 - trot * 0.6) * moving;
  out[P.roll] = sway * 0.055;
  out[P.yaw] = sway * 0.06;
  out[P.turn2] = -sway * 0.05;
  out[P.turn3] = -sway * 0.05;
  // The back follows the bend it is in, and the head looks into it.
  const bend = clamp(
    angleBetween(headingOf(trail, s - 0.2, s - 0.05), headingOf(trail, s + 0.05, s + 0.2)),
    -0.7,
    0.7
  );
  out[P.yaw] -= bend * 0.3;
  out[P.turn1] += bend * 0.25;
  out[P.turn2] += bend * 0.3;
  out[P.turn3] += bend * 0.25;
  out[P.neckTurn] = bend * 0.3;
  out[P.headTurn] = clamp(
    angleBetween(place.heading, headingOf(trail, s, s + 0.7)) * 0.35,
    -0.5,
    0.5
  );
  out[P.neckBend] = (0.2 + trot * 0.1) * moving + slope * 0.25;
  out[P.napeBend] = 0.06 * moving + slope * 0.25;
  out[P.headBend] =
    (-0.16 - trot * 0.06) * moving + slope * 0.4 - Math.cos(turn * 2 + 0.6) * 0.02 * moving;
  // The tail is carried level behind, its tip a little up, and swings after the hips.
  const carry = [-0.42, -0.5, -0.36, -0.12, 0.14, 0.4, 0.62];
  for (let i = 0; i < 7; i += 1) {
    out[P.tailUp1 + i] += (carry[i] - out[P.tailUp1 + i]) * moving;
    out[P.tailTurn1 + i] =
      Math.sin(turn - i * 0.5) * (0.05 + i * 0.022) * moving * (1 - trot * 0.4);
  }
  for (let paw = 0; paw < 4; paw += 1) {
    trailPaw(trail, paw, s, _paw);
    setPaw(out, paw, place, _paw.x, _paw.y, _paw.z, _paw.lift);
    if (paw < 2) continue;
    // A hind leg left behind straightens its hock; one reaching forward folds it.
    const reach = out[PAW + paw * 4 + 2] - REST_POSE[PAW + paw * 4 + 2];
    out[P.heelL + paw - 2] += clamp(reach * 1.9, -0.42, 0.42) - _paw.lift * 0.35 + slope * 0.2;
  }
  return out;
}

/** Turning about on the spot: a few small steps, the paws one after another. */
export function turnPose(
  from: CatPlace,
  to: CatPlace,
  t: number,
  place: CatPlace,
  out: CatPose
): CatPose {
  const steps = turnSteps(from, to);
  const angle = angleBetween(from.heading, to.heading);
  const at = clamp(t, 0, 1) * steps;
  const k = ease(t);
  place.x = from.x + (to.x - from.x) * k;
  place.y = from.y + (to.y - from.y) * k;
  place.z = from.z + (to.z - from.z) * k;
  place.heading = from.heading + angle * k;
  out.set(REST_POSE);
  const body = Math.sin(Math.PI * clamp(t, 0, 1));
  out[P.y] -= 0.008 * body;
  const lean = Math.sign(angle) * Math.min(1, Math.abs(angle)) * body;
  out[P.turn2] = lean * 0.12;
  out[P.turn3] = lean * 0.14;
  out[P.neckTurn] = lean * 0.2;
  out[P.headTurn] = lean * 0.3;
  for (let i = 0; i < 7; i += 1) out[P.tailTurn1 + i] = lean * 0.07 * (i + 1);
  const step = Math.min(steps - 1, Math.floor(at));
  for (let paw = 0; paw < 4; paw += 1) {
    // Front paws lead, the hind ones follow.
    const w = clamp((at - step - [0, 0.24, 0.5, 0.74][paw]) / 0.26, 0, 1);
    const done = ease((step + ease(w)) / steps);
    const [side, ahead] = [REST_POSE[PAW + paw * 4], REST_POSE[PAW + paw * 4 + 2]];
    const a = from.heading + angle * done;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    const x = from.x + (to.x - from.x) * done + side * cos + ahead * sin;
    const z = from.z + (to.z - from.z) * done - side * sin + ahead * cos;
    setPaw(
      out,
      paw,
      place,
      x,
      place.y + Math.sin(Math.PI * w) * 0.024,
      z,
      Math.sin(Math.PI * w) * 0.35
    );
  }
  return out;
}

/** In the air on the way down: fore paws out for the ground, hind ones drawn up. */
const REACHING = catPose({
  y: 0.2,
  pitch: 0.32,
  bend1: 0.1,
  bend3: -0.1,
  neckBend: -0.25,
  headBend: -0.05,
  flz: 0.17,
  frz: 0.15,
  fly: 0.03,
  fry: 0.03,
  hly: 0.1,
  hry: 0.1,
  hlz: -0.09,
  hrz: -0.11,
  hllift: 0.7,
  hrlift: 0.7,
  heelL: 0.9,
  heelR: 0.9,
  tailUp1: 0.2,
  tailUp2: 0.4,
  tailUp3: 0.5,
  tailUp4: 0.5,
  tailUp5: 0.4,
  tailUp6: 0.2,
  tailUp7: 0,
});
const _body = catPose();
export function leapPose(
  from: CatPlace,
  to: CatPlace,
  s: number,
  place: CatPlace,
  out: CatPose
): CatPose {
  const { gather, aim, push, land } = LEAP;
  place.x = from.x;
  place.y = from.y;
  place.z = from.z;
  place.heading = from.heading;
  if (s < gather + aim) {
    settle(REST_POSE, CAT_POSES.crouch, clamp(s / gather, 0, 1), out);
    // The wriggle before it goes, all in the hips.
    const w = clamp((s - gather) / aim, 0, 1);
    out[P.x] += Math.sin(w * Math.PI * 5) * 0.0065 * Math.sin(Math.PI * w);
    out[P.y] -= 0.014 * ease(w * 1.4);
    return out;
  }
  const flight = flightSeconds(from, to);
  const t = (s - gather - aim) / (push + flight);
  if (t < 1) {
    const go = push / (push + flight);
    // Along the ground it drives from the first; upwards it is a thrown body.
    const forward =
      t < go ? (t / go) ** 2 * go * 0.62 : go * 0.62 + ((t - go) / (1 - go)) * (1 - go * 0.62);
    const rise = to.y - from.y;
    const over = Math.max(from.y, to.y) + (rise > 0 ? 0.13 : 0.035) - from.y;
    // The height that starts at 0, tops out at `over` and ends at `rise`.
    const g = 2 * over - rise + 2 * Math.sqrt(Math.max(0, over * (over - rise)));
    const v = rise + g;
    place.x = from.x + (to.x - from.x) * forward;
    place.z = from.z + (to.z - from.z) * forward;
    place.y = from.y + v * forward - g * forward * forward;
    // Up, it is the whole spring's stretch; coming down it reaches for the ground.
    const stretch = ease(t / 0.3);
    const reach = ease((t - 0.42) / 0.42);
    mixPose(CAT_POSES.crouch, CAT_POSES.leap, stretch, _body);
    if (rise < 0) {
      _body[P.pitch] = CAT_POSES.crouch[P.pitch] * (1 - stretch) + 0.25 * stretch;
      _body[P.fly] = _body[P.fry] = 0.05 * stretch;
    }
    mixPose(_body, REACHING, reach, out);
    if (rise > 0) out[P.pitch] -= 0.35 * reach * (1 - ease((t - 0.8) / 0.2));
    const down = ease((t - 0.86) / 0.14);
    out[P.y] += (CAT_POSES.crouch[P.y] + 0.02 - out[P.y]) * down;
    out[P.pitch] += (0.12 - out[P.pitch]) * down;
    for (let paw = 0; paw < 4; paw += 1) {
      const i = PAW + paw * 4;
      const isFront = paw < 2;
      const [sin, cos] = [Math.sin(from.heading), Math.cos(from.heading)];
      // Off the ground it stood on, then on to where it will stand.
      const off = ease((t - (isFront ? 0 : go * 0.7)) / 0.3);
      const on = ease((t - (isFront ? 0.62 : 0.72)) / (isFront ? 0.3 : 0.28));
      const [cx, cz] = [CAT_POSES.crouch[i], CAT_POSES.crouch[i + 2]];
      const [sx, sz] = [REST_POSE[i], REST_POSE[i + 2]];
      const world = (px: number, pz: number, at: CatPlace) => [
        at.x + px * cos + pz * sin,
        at.z - px * sin + pz * cos,
      ];
      const [ax, az] = world(cx, cz, from);
      const [bx, bz] = world(sx, sz, to);
      const [mx, mz] = world(out[i], out[i + 2], place);
      const my = place.y + out[i + 1];
      const hx = ax + (mx - ax) * off;
      const hz = az + (mz - az) * off;
      const hy = from.y + (my - from.y) * off;
      setPaw(
        out,
        paw,
        place,
        hx + (bx - hx) * on,
        Math.max(hy + (to.y - hy) * on, t > 0.6 ? to.y : -9),
        hz + (bz - hz) * on,
        (isFront ? out[i + 3] * off : 0.9 * ease(t / go) * (1 - off) + out[i + 3] * off) * (1 - on)
      );
    }
    return out;
  }
  place.x = to.x;
  place.y = to.y;
  place.z = to.z;
  const w = clamp((s - gather - aim - push - flight) / land, 0, 1);
  out.set(REST_POSE);
  const sink = 1 - ease(w);
  out[P.y] +=
    (CAT_POSES.crouch[P.y] + 0.02 - out[P.y] - Math.sin(Math.PI * Math.min(1, w * 2.2)) * 0.022) *
    sink;
  out[P.pitch] += 0.12 * sink;
  for (const i of [P.bend1, P.bend3, P.neckBend, P.headBend, P.heelL, P.heelR])
    out[i] += (REACHING[i] - out[i]) * sink;
  for (let i = 0; i < 7; i += 1)
    out[P.tailUp1 + i] += (REACHING[P.tailUp1 + i] - out[P.tailUp1 + i]) * sink;
  return out;
}

/** What the cat is doing at an hour: its place, its pose, and the act they belong to. */
export function roundPose(worldHour: number, place: CatPlace, out: CatPose): CatAct {
  const act = actAt(worldHour);
  const hour = roundHour(worldHour);
  const s = (hour - act.start) * SECONDS_PER_HOUR;
  if (act.kind === 'trail') {
    trailPose(act.trail, trailMetres(act.trail, s), place, out);
    return act;
  }
  if (act.kind === 'turn') {
    turnPose(act.from, act.to, s / ((act.end - act.start) * SECONDS_PER_HOUR), place, out);
    return act;
  }
  if (act.kind === 'leap') {
    leapPose(act.from, act.to, s, place, out);
    return act;
  }
  place.x = act.place.x;
  place.y = act.place.y;
  place.z = act.place.z;
  place.heading = act.place.heading;
  const { moods } = act;
  let i = moods.length - 1;
  while (i > 0 && moods[i][0] > hour) i -= 1;
  const into = (hour - moods[i][0]) * SECONDS_PER_HOUR;
  const from: CatMood = i ? moods[i - 1][1] : 'stand';
  const before = i ? (moods[i][0] - moods[i - 1][0]) * SECONDS_PER_HOUR : 0;
  changePose(from, before, moods[i][1], into, out);
  return act;
}
/** The mood it is in at an hour, once settled; a cat on the move is standing. */
export function moodAt(worldHour: number): CatMood {
  const act = actAt(worldHour);
  if (act.kind !== 'stay') return 'stand';
  const hour = roundHour(worldHour);
  let i = act.moods.length - 1;
  while (i > 0 && act.moods[i][0] > hour) i -= 1;
  return act.moods[i][1];
}
