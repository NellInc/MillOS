/**
 * THE FLOUR TEST (B18): twelve seconds at the laboratory bench.
 *
 * The technician sifts a sample over the tray, digs the scoop into what came
 * through, tips it into the pan of the scale, reads the dial, writes the weight
 * down, and pours the pan back into the sieve for the next test. No flour is
 * made or lost: `load`, `sifted`, `inScoop` and `inPan` always add up to one.
 *
 * One clock poses both the things and the body. The things have tracks of their
 * own (`sampleFlourTest`); a hand is either on one of them, and then goes
 * exactly where it goes, or on its way from one to the next. Metres in the
 * person's root frame: +z ahead over the bench, +x to their left, y from the
 * floor. Plain numbers, no three.js, nothing allocated after start-up.
 */
import { QC_BENCH } from '../../constants/accessibilityLayout';

export const FLOUR_TEST_SECONDS = 12;
const TOP = QC_BENCH.topHeight;

/** What stands where on the bench, from the person's root. */
export const FLOUR_TEST_BENCH = {
  top: TOP,
  tray: { x: -0.08, z: 0.47, halfX: 0.17, halfZ: 0.13 },
  sieve: { radius: 0.1, height: 0.056, restX: 0.38, restY: TOP + 0.036, restZ: 0.47 },
  /** The dial scale: its pan in front, its two-faced dial behind and above. */
  scale: { x: 0.16, z: 0.58, panY: TOP + 0.136, panRadius: 0.082, dialY: TOP + 0.262, dialZ: 0.72 },
  scoopRest: { x: -0.31, y: TOP + 0.024, z: 0.39 },
  book: { x: -0.47, z: 0.43 },
} as const;
const B = FLOUR_TEST_BENCH;

export interface TestPose {
  x: number;
  y: number;
  z: number;
  /** Turns about x, y and z, in that order from the inside out (three's 'YXZ' reads yaw first). */
  pitch: number;
  yaw: number;
  roll: number;
}
export interface TestHand {
  x: number;
  y: number;
  z: number;
  /** Along the fingers, and out of the palm. */
  fx: number;
  fy: number;
  fz: number;
  px: number;
  py: number;
  pz: number;
  curl: number;
}
export interface FlourTestState {
  sieve: TestPose;
  scoop: TestPose;
  pencil: TestPose;
  pan: TestPose;
  /** Where the flour is. The four add up to one. */
  load: number;
  sifted: number;
  inScoop: number;
  inPan: number;
  /** 0 to 1: flour in the air now, and what it falls from and to. */
  falling: number;
  fallX: number;
  fallY: number;
  fallZ: number;
  fallTo: number;
  fallWide: number;
  /** The dial's needle, radians clockwise as the technician reads it. */
  needle: number;
  left: TestHand;
  right: TestHand;
  /** How far the back leans in and turns, and where the eyes rest. */
  lean: number;
  twist: number;
  lookYaw: number;
  lookPitch: number;
}

const pose = (): TestPose => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 });
const hand = (): TestHand => ({
  x: 0,
  y: 0,
  z: 0,
  fx: 0,
  fy: 0,
  fz: 1,
  px: 0,
  py: -1,
  pz: 0,
  curl: 0,
});
export const createFlourTestState = (): FlourTestState => ({
  sieve: pose(),
  scoop: pose(),
  pencil: pose(),
  pan: pose(),
  load: 1,
  sifted: 0,
  inScoop: 0,
  inPan: 0,
  falling: 0,
  fallX: 0,
  fallY: 0,
  fallZ: 0,
  fallTo: 0,
  fallWide: 0,
  needle: 0,
  left: hand(),
  right: hand(),
  lean: 0,
  twist: 0,
  lookYaw: 0,
  lookPitch: 0,
});

/** Starts and stops at rest, with no jolt at either end. */
const ease = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * s * (s * (s * 6 - 15) + 10);
};
const ramp = (t: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (t - from) / (to - from)));

// ---------------------------------------------------------------------------
// Tracks: [second, x, y, z, pitch, yaw, roll]. Between two equal rows a thing
// rests; elsewhere it passes through each row without stopping.
// ---------------------------------------------------------------------------

type Row = readonly [number, number, number, number, number, number, number];
const { sieve: S, scale: P, scoopRest: R, tray: T, book: K } = B;

const SIFT_Y = TOP + 0.165;
const SIEVE: readonly Row[] = [
  [0, S.restX, S.restY, S.restZ, 0, 0, 0],
  [0.12, S.restX, S.restY, S.restZ, 0, 0, 0],
  [0.45, 0.22, SIFT_Y + 0.025, S.restZ - 0.01, -0.04, 0, 0.1],
  [0.85, T.x, SIFT_Y, T.z, 0, 0, 0],
  [3.3, T.x, SIFT_Y, T.z, 0, 0, 0],
  [3.62, 0.2, SIFT_Y + 0.02, S.restZ - 0.01, -0.04, 0, -0.08],
  [3.95, S.restX, S.restY, S.restZ, 0, 0, 0],
  [12, S.restX, S.restY, S.restZ, 0, 0, 0],
];
/** The scoop's origin is the middle of its handle; its bowl reaches 0.055 to 0.155 ahead. */
const SCOOP: readonly Row[] = [
  [0, R.x, R.y, R.z, 0, 0.12, 0],
  [4.5, R.x, R.y, R.z, 0, 0.12, 0],
  [4.78, T.x - 0.05, TOP + 0.09, T.z - 0.16, 0.42, 0.1, 0],
  [5.0, T.x - 0.01, TOP + 0.048, T.z - 0.105, 0.3, 0.05, 0],
  [5.22, T.x, TOP + 0.075, T.z - 0.075, -0.16, 0, 0],
  [5.55, 0.07, TOP + 0.235, 0.47, -0.12, 0, 0],
  [5.85, P.x + 0.012, TOP + 0.236, P.z - 0.112, -0.02, 0, 0],
  [6.2, P.x + 0.02, TOP + 0.232, P.z - 0.11, 0.1, 0, 1.75],
  [6.52, P.x + 0.02, TOP + 0.232, P.z - 0.11, 0.1, 0, 1.75],
  [6.75, 0.04, TOP + 0.19, 0.43, 0, 0.06, 0.5],
  [7.12, R.x, R.y, R.z, 0, 0.12, 0],
  [12, R.x, R.y, R.z, 0, 0.12, 0],
];
/** The pencil's origin is its point. Upright it leans back into the hand. */
const LINE = 0.028;
const PENCIL_REST = [K.x - 0.01, TOP + 0.027, K.z - 0.082, 1.53, -1.5, 0] as const;
const WRITE = [0.67, -2.41, 0] as const;
const PENCIL: readonly Row[] = [
  [0, ...PENCIL_REST],
  [7.62, ...PENCIL_REST],
  [7.86, K.x + 0.055, TOP + 0.04, K.z + 0.03, ...WRITE],
  [7.98, K.x + 0.055, TOP + 0.0195, K.z + 0.03, ...WRITE],
  [8.66, K.x - 0.055, TOP + 0.0195, K.z + 0.028, ...WRITE],
  [8.82, K.x - 0.005, TOP + 0.034, K.z + 0.014, ...WRITE],
  [8.96, K.x + 0.05, TOP + 0.0195, K.z + 0.03 - LINE, ...WRITE],
  [9.52, K.x - 0.035, TOP + 0.0195, K.z + 0.028 - LINE, ...WRITE],
  [9.72, K.x, TOP + 0.045, K.z - 0.03, 1.0, -2.1, 0],
  [10.02, ...PENCIL_REST],
  [12, ...PENCIL_REST],
];
const PAN: readonly Row[] = [
  [0, P.x, P.panY, P.z, 0, 0, 0],
  [9.42, P.x, P.panY, P.z, 0, 0, 0],
  [9.72, 0.2, P.panY + 0.055, 0.53, 0, 0, 0],
  [10.02, 0.295, TOP + 0.185, S.restZ, 0, 0, -0.25],
  [10.32, 0.318, TOP + 0.19, S.restZ, 0, 0, -1.2],
  [10.62, 0.318, TOP + 0.19, S.restZ, 0, 0, -1.2],
  [10.92, 0.23, P.panY + 0.05, 0.53, 0, 0, -0.2],
  [11.2, P.x, P.panY, P.z, 0, 0, 0],
  [12, P.x, P.panY, P.z, 0, 0, 0],
];

/** A cubic through the rows, at rest wherever a row repeats. */
function follow(rows: readonly Row[], t: number, out: TestPose) {
  let i = 0;
  while (i < rows.length - 2 && t >= rows[i + 1][0]) i++;
  const a = rows[i],
    b = rows[i + 1],
    before = rows[Math.max(0, i - 1)],
    after = rows[Math.min(rows.length - 1, i + 2)];
  const span = b[0] - a[0];
  const s = Math.max(0, Math.min(1, (t - a[0]) / span));
  const s2 = s * s,
    s3 = s2 * s;
  const at = (k: 1 | 2 | 3 | 4 | 5 | 6) => {
    const step = b[k] - a[k];
    // A row next to its twin is a stop: arrive and leave with no speed.
    const m0 =
      a[k] === before[k] || step === 0 || a === before
        ? 0
        : 0.5 * ((a[k] - before[k]) / (a[0] - before[0]) + step / span) * span;
    const m1 =
      b[k] === after[k] || step === 0 || b === after
        ? 0
        : 0.5 * ((after[k] - b[k]) / (after[0] - b[0]) + step / span) * span;
    return (
      (2 * s3 - 3 * s2 + 1) * a[k] +
      (s3 - 2 * s2 + s) * m0 +
      (3 * s2 - 2 * s3) * b[k] +
      (s3 - s2) * m1
    );
  };
  out.x = at(1);
  out.y = at(2);
  out.z = at(3);
  out.pitch = at(4);
  out.yaw = at(5);
  out.roll = at(6);
}

// ---------------------------------------------------------------------------
// Hands
// ---------------------------------------------------------------------------

type Grip = (state: FlourTestState, out: TestHand) => void;
const set = (
  out: TestHand,
  x: number,
  y: number,
  z: number,
  fx: number,
  fy: number,
  fz: number,
  px: number,
  py: number,
  pz: number,
  curl: number
) => {
  out.x = x;
  out.y = y;
  out.z = z;
  out.fx = fx;
  out.fy = fy;
  out.fz = fz;
  out.px = px;
  out.py = py;
  out.pz = pz;
  out.curl = curl;
};
/** Both hands take the sieve by its hoop, thumbs near, fingers round the far side. */
const onSieve =
  (side: 1 | -1): Grip =>
  ({ sieve }, out) => {
    const reach = side * (S.radius + 0.016);
    set(
      out,
      sieve.x + reach,
      sieve.y + 0.03 + reach * sieve.roll,
      sieve.z - 0.022,
      -side * 0.28,
      -0.12,
      0.95,
      -side,
      -0.16,
      -0.1,
      0.36
    );
  };
/** The handle lies across the palm, the forefinger along it. */
const onScoop: Grip = ({ scoop }, out) => {
  const c = Math.cos(scoop.roll),
    s = Math.sin(scoop.roll);
  // The palm rides above the handle and turns over with it.
  const over = 0.026;
  set(
    out,
    scoop.x - over * s,
    scoop.y + over * c,
    scoop.z - 0.012,
    0.2,
    -0.12 - Math.sin(scoop.pitch) * 0.7,
    0.92,
    0.35 * c + s,
    0.35 * s - c,
    0,
    0.66
  );
};
/** A tripod grip a hand's breadth up the pencil, the other fingers drawn in clear of the page. */
const onPencil: Grip = ({ pencil }, out) => {
  const up = Math.max(
    0,
    Math.min(1, (PENCIL_REST[3] - pencil.pitch) / (PENCIL_REST[3] - WRITE[0]))
  );
  set(
    out,
    pencil.x - 0.053 - 0.016 * (1 - up),
    pencil.y + 0.06 - 0.022 * (1 - up),
    pencil.z - 0.062 + 0.03 * (1 - up),
    0.42,
    -0.5,
    0.76,
    0.62,
    -0.72,
    0.05,
    0.9
  );
};
/** Palm up under the pan's near edge, turning over with it as it pours. */
const onPan: Grip = ({ pan }, out) => {
  const c = Math.cos(pan.roll),
    s = Math.sin(pan.roll);
  set(
    out,
    pan.x + 0.018 * s,
    pan.y - 0.018 * c,
    pan.z - P.panRadius - 0.004,
    -0.16 * c,
    -0.16 * s,
    0.98,
    -s,
    c,
    0.12,
    0.3
  );
};
/** A flat hand steadies the tray's near corner. */
const onTray: Grip = (_state, out) =>
  set(
    out,
    T.x + T.halfX - 0.012,
    TOP + 0.052,
    T.z - 0.085,
    -0.45,
    -0.3,
    0.85,
    -0.25,
    -0.95,
    -0.1,
    0.2
  );
const restLeft: Grip = (_state, out) =>
  set(out, 0.27, TOP + 0.03, 0.365, -0.5, -0.12, 0.86, -0.1, -1, -0.05, 0.16);
const restRight: Grip = (_state, out) =>
  set(out, -0.24, TOP + 0.03, 0.345, 0.5, -0.12, 0.86, 0.1, -1, -0.05, 0.16);

/** [from, to, grip, arc]: leave the last grip at `from`, hold this one from `to`. */
type Move = readonly [number, number, Grip, number];
const LEFT: readonly Move[] = [
  [-1, 0, onSieve(1), 0],
  [4.0, 4.5, onTray, 0.05],
  [5.25, 5.75, restLeft, 0.03],
  [8.75, 9.35, onPan, 0.03],
  [11.24, 11.86, onSieve(1), 0.04],
];
const RIGHT: readonly Move[] = [
  [-1, 0, onSieve(-1), 0],
  [3.88, 4.5, onScoop, 0.05],
  [7.14, 7.6, onPencil, 0.04],
  [10.04, 10.55, restRight, 0.03],
  [11.1, 11.8, onSieve(-1), 0.09],
];
const _from = hand(),
  _to = hand();
function sampleHand(moves: readonly Move[], t: number, state: FlourTestState, out: TestHand) {
  let i = moves.length - 1;
  while (i > 0 && t < moves[i][0]) i--;
  const [from, to, grip, arc] = moves[i];
  const s = i ? ease(t, from, to) : 1;
  grip(state, _to);
  if (s >= 1) {
    Object.assign(out, _to);
    return;
  }
  moves[i - 1][2](state, _from);
  for (const key of HAND_KEYS) out[key] = _from[key] + (_to[key] - _from[key]) * s;
  out.y += arc * Math.sin(Math.PI * s);
  // An open hand travels; it closes as it arrives.
  out.curl *= 1 - 0.55 * Math.sin(Math.PI * s);
}
const HAND_KEYS = ['x', 'y', 'z', 'fx', 'fy', 'fz', 'px', 'py', 'pz', 'curl'] as const;

// ---------------------------------------------------------------------------
// Eyes: [second, x, y, z] of what is being looked at.
// ---------------------------------------------------------------------------

const LOOK: readonly Row[] = (
  [
    [0, S.restX, S.restY, S.restZ],
    [0.7, T.x, SIFT_Y, T.z],
    [2.1, T.x, SIFT_Y, T.z],
    [2.4, T.x, TOP, T.z],
    [3.2, T.x, TOP, T.z],
    [3.7, S.restX, S.restY, S.restZ],
    [4.2, R.x + 0.1, TOP, T.z],
    [5.2, T.x, TOP, T.z],
    [5.75, P.x, P.panY, P.z],
    [6.5, P.x, P.panY, P.z],
    [6.75, P.x, P.dialY, P.dialZ],
    [7.4, P.x, P.dialY, P.dialZ],
    [7.75, K.x, TOP, K.z],
    [8.62, K.x, TOP, K.z],
    [8.8, P.x, P.dialY, P.dialZ],
    [9.0, P.x, P.dialY, P.dialZ],
    [9.2, K.x, TOP, K.z],
    [9.5, K.x + 0.1, TOP, K.z],
    [9.8, 0.22, P.panY, 0.5],
    [10.7, S.restX, S.restY, S.restZ],
    [11.2, P.x, P.dialY, P.dialZ],
    [11.7, S.restX, S.restY, S.restZ],
    [12, S.restX, S.restY, S.restZ],
  ] as const
).map(([t, x, y, z]) => [t, x, y, z, 0, 0, 0] as const);
const _look = pose();
const EYE = { y: 1.24, z: 0.1 };

/**
 * The sieve held out to somebody with flour to put in it (art entry C13), over whatever
 * the test has the hands do: how far it is held out, how full it is of what it would
 * hold, and where the eyes go meanwhile.
 */
export interface SieveOffer {
  out: number;
  load: number;
  eyes: number;
  lookYaw: number;
  lookPitch: number;
}
/** Where it is held then, from the person's root: to the right, over the tray's end. */
export const SIEVE_OFFERED = { x: -0.37, y: TOP + 0.19, z: 0.4 } as const;

/** Everything at one moment of the twelve seconds. */
export function sampleFlourTest(
  seconds: number,
  out: FlourTestState,
  offer?: SieveOffer
): FlourTestState {
  const t = ((seconds % FLOUR_TEST_SECONDS) + FLOUR_TEST_SECONDS) % FLOUR_TEST_SECONDS;
  follow(SIEVE, t, out.sieve);
  follow(SCOOP, t, out.scoop);
  follow(PENCIL, t, out.pencil);
  follow(PAN, t, out.pan);

  // Sifting: short strokes from side to side, one pause to look, then on.
  const shake =
    ease(t, 0.8, 1.05) *
    (1 - ease(t, 3.1, 3.35)) *
    (1 - 0.92 * ease(t, 2.05, 2.2) * (1 - ease(t, 2.36, 2.52)));
  const stroke = t * Math.PI * 2 * 2.6;
  out.sieve.x += 0.03 * shake * Math.sin(stroke);
  out.sieve.z += 0.007 * shake * Math.sin(stroke * 0.5 + 0.6);
  out.sieve.roll += 0.055 * shake * Math.cos(stroke);
  if (offer && offer.out > 0) {
    const { sieve } = out;
    sieve.x += (SIEVE_OFFERED.x - sieve.x) * offer.out;
    // It gives a little under what falls into it.
    sieve.y += (SIEVE_OFFERED.y - 0.012 * offer.load - sieve.y) * offer.out;
    sieve.z += (SIEVE_OFFERED.z - sieve.z) * offer.out;
    sieve.roll *= 1 - offer.out;
  }
  // Two taps shake the last of it off the scoop.
  const tap = ramp(t, 6.24, 6.26) * (1 - ramp(t, 6.5, 6.52));
  out.scoop.y -= 0.009 * tap * Math.abs(Math.sin((t - 6.24) * Math.PI * 7.4));
  // Figures are small loops along the line, with the point on the page.
  const writing =
    ramp(t, 7.98, 8.02) * (1 - ramp(t, 8.62, 8.66)) +
    ramp(t, 8.96, 9.0) * (1 - ramp(t, 9.48, 9.52));
  out.pencil.x += 0.0035 * writing * Math.sin(t * 41);
  out.pencil.z += 0.0055 * writing * Math.sin(t * 33 + 0.8);

  // Three quarters go through on the first stretch, the rest after the pause.
  const through = 0.68 * ramp(t, 0.95, 2.15) + 0.32 * ramp(t, 2.45, 3.25);
  const dug = ease(t, 4.88, 5.16);
  const tipped = ease(t, 6.0, 6.42);
  const poured = ease(t, 10.12, 10.55);
  out.load = 1 - through + poured;
  out.sifted = through - dug;
  out.inScoop = dug - tipped;
  out.inPan = tipped - poured;
  if (offer) out.load *= offer.load;

  const sifting = t > 0.98 && t < 3.3 ? shake : 0;
  const tipping = Math.sin(Math.PI * ramp(t, 5.98, 6.46));
  const pouring = Math.sin(Math.PI * ramp(t, 10.1, 10.6));
  out.falling = Math.max(sifting, tipping, pouring);
  if (tipping > 0) {
    out.fallX = P.x;
    out.fallY = out.scoop.y - 0.012;
    out.fallZ = out.scoop.z + 0.11;
    out.fallTo = P.panY + 0.01;
    out.fallWide = 0.016;
  } else if (pouring > 0) {
    out.fallX = out.pan.x + 0.07;
    out.fallY = out.pan.y - 0.05;
    out.fallZ = out.pan.z;
    out.fallTo = S.restY + 0.012;
    out.fallWide = 0.02;
  } else {
    out.fallX = out.sieve.x;
    out.fallY = out.sieve.y;
    out.fallZ = out.sieve.z;
    out.fallTo = TOP + 0.008;
    out.fallWide = S.radius * 0.74;
  }

  // The needle swings past the weight and settles; with the pan off it goes
  // under nought, and it shivers when the empty pan comes back.
  const settle = (from: number) =>
    t > from ? Math.exp(-2.9 * (t - from)) * Math.sin(13 * (t - from)) : 0;
  const lifted = ease(t, 9.42, 9.82) * (1 - ease(t, 11.05, 11.2));
  out.needle =
    1.55 * tipped * (1 - ease(t, 9.42, 9.82)) +
    0.34 * settle(6.36) * (1 - lifted) -
    0.22 * lifted +
    0.16 * settle(11.2);

  sampleHand(LEFT, t, out, out.left);
  sampleHand(RIGHT, t, out, out.right);

  follow(LOOK, t, _look);
  out.lookYaw = Math.atan2(_look.x, _look.z - EYE.z) * 0.62;
  out.lookPitch = Math.atan2(EYE.y - _look.y, Math.hypot(_look.x, _look.z - EYE.z)) * 0.6 - 0.02;
  // The back does what the arms cannot reach.
  if (offer) {
    out.lookYaw += (offer.lookYaw - out.lookYaw) * offer.eyes;
    out.lookPitch += (offer.lookPitch - out.lookPitch) * offer.eyes;
  }
  const middle = (out.left.x + out.right.x) / 2;
  const ahead = (out.left.z + out.right.z) / 2;
  out.lean = Math.max(0, Math.min(0.24, 0.1 + (ahead - 0.4) * 1.1));
  out.twist = Math.max(-0.2, Math.min(0.2, middle * 0.6));
  return out;
}

// ---------------------------------------------------------------------------
// The one test in progress
// ---------------------------------------------------------------------------

export interface FlourTestCue {
  state: FlourTestState;
  seconds: number;
  /** 0 away from the bench, 1 at work. The hands and the things ease by it. */
  weight: number;
  /** The hands keep hold of what they carry on the way too (art entry C10). */
  carries?: boolean;
  /** Each arm is taken from where it is, not from a wheelchair's lap (art entry C1). */
  fromBody?: boolean;
  /** The hands have a tool of their own: what hangs at the wrist is put away (art entry C1). */
  bare?: boolean;
  /** How far each hand and the eyes are the cue's, 0 to 1; absent, all the way (art entry C3). */
  left?: number;
  right?: number;
  eyes?: number;
  /** How far the right thumb stays up out of the fist, 0 to 1 (art entry C14). */
  thumb?: number;
  /** How far the writing hand has left the page of somebody who writes on one, 0 to 1 (art entry C14). */
  offPage?: number;
  /**
   * The moment the hands are at (art entry C13). A body whose motion is off, under reduced
   * motion or after a jump of a standing clock, is posed again when it changes.
   */
  posed?: number;
  /** Set by the laboratory: puts its things where the hands have just gone. */
  place?: (cue: FlourTestCue) => void;
}
export const flourTest: FlourTestCue = {
  state: sampleFlourTest(0, createFlourTestState()),
  seconds: 0,
  weight: 0,
};
/** Seconds to take the work up or put it down. */
const TAKE_UP = 0.9;

/**
 * Step the test. Someone called away puts everything back as it eases out, and
 * begins a fresh sample on returning, so no scoop is left hanging in the air.
 */
export function stepFlourTest(
  frame: {
    delta: number;
    working: boolean;
    cut: boolean;
    /** The second it is at, from a clock of its own, and the sieve held out (art entry C13). */
    at?: number;
    offer?: SieveOffer;
  },
  cue: FlourTestCue = flourTest
): FlourTestCue {
  const dt = Number.isFinite(frame.delta) ? Math.max(0, Math.min(0.1, frame.delta)) : 0;
  if (frame.cut) cue.weight = frame.working ? 1 : 0;
  else cue.weight = Math.max(0, Math.min(1, cue.weight + (frame.working ? dt : -dt) / TAKE_UP));
  if (cue.weight <= 0) cue.seconds = 0;
  else if (cue.weight >= 1 && frame.working) cue.seconds = (cue.seconds + dt) % FLOUR_TEST_SECONDS;
  if (frame.at !== undefined && cue.weight > 0) cue.seconds = frame.at;
  if (cue.posed !== frame.at) cue.posed = frame.at;
  sampleFlourTest(cue.seconds, cue.state, frame.offer);
  return cue;
}
/** The weight as it is felt: slow to start and to finish. */
export const flourTestEase = (cue: FlourTestCue) => ease(cue.weight, 0, 1);

/** The eyes follow the work, as far as the work has been taken up. */
export function lookAtFlourTest(
  gesture: { lookYaw: number; lookPitch: number },
  cue: FlourTestCue
) {
  const w = flourTestEase(cue) * (cue.eyes ?? 1);
  gesture.lookYaw += (cue.state.lookYaw - gesture.lookYaw) * w;
  gesture.lookPitch += (cue.state.lookPitch - gesture.lookPitch) * w;
}
