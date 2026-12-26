import type { WorkerBodyType } from '../workerTypes';

/**
 * The shape of one person's head (C6), worked out rather than loaded: a cage of
 * sections round the neck, jaw, face and skull, with nose, lips, sockets, cheeks and
 * chin raised on it. Skin, lids, brows, whiskers, hair and glasses all ask this one
 * shape where the skin is, so each of them meets it.
 *
 * Millimetres from the head joint: x to the wearer's left, y up, z towards the face.
 * Nothing of three or the scene is needed here.
 */

/** What makes somebody look like themselves. All are looks: -1 to 1, nothing is average at 0. */
export interface FaceShape {
  /** The whole head against the rig's own. */
  wide: number;
  jaw: number;
  /** Long or short below the mouth, and how far the chin stands out. */
  chin: number;
  chinOut: number;
  /** Cheekbones, and the flesh under them. */
  bone: number;
  flesh: number;
  noseLong: number;
  noseWide: number;
  /** A straight (0), humped (1) or scooped (-1) bridge; the tip up or down. */
  noseBridge: number;
  noseTip: number;
  /** The ridge over the eyes. */
  ridge: number;
  lips: number;
  mouthWide: number;
  /** Folds, bags and sinking flesh: 0 to 1. */
  age: number;
}

/** How the mouth rests or moves. `lift` and `skew` are millimetres at its corners. */
export interface MouthPose {
  lift: number;
  skew: number;
  /** Lips pressed together, 0 to 1. */
  press: number;
  smile: number;
  open: number;
}

export type V3 = [number, number, number];

/** Heights of the features, by body: the eyes sit where the eye fittings always sat. */
export const FACE_MARKS = {
  masculine: { eye: 108, tip: 66, base: 55, mouth: 30, chin: -21, eyeX: 36.5, eyeZ: 112 },
  feminine: { eye: 103, tip: 63, base: 53, mouth: 30, chin: -13, eyeX: 36, eyeZ: 112.5 },
} as const;

/** The eye's flat front leans with the face: depth lost per millimetre outwards, gained per millimetre up. */
export const EYE_TURN = 0.28;
export const EYE_LEAN = 0.2;

const ANGLES = [0, 15, 30, 45, 60, 75, 90, 110, 135, 180].map((d) => (d * Math.PI) / 180);
/** How far a full smile lifts the corners of the mouth. */
const SMILE = 7;
/** The upright line the sections are measured round. */
export const AXIS_Z = 10;

/** Each section: its height in front, at the side and behind, then its radius at each angle. */
const SECTIONS: Record<WorkerBodyType, readonly (readonly number[])[]> = {
  masculine: [
    [-133, -133, -133, 29, 30, 32, 39, 43, 48, 49, 54, 61, 60],
    [-75, -75, -75, 29, 30, 32, 39, 43, 48, 49, 54, 61, 59],
    [-43, -34, -28, 35, 36, 38, 42, 45, 47, 48, 53, 60, 60],
    [-37, -14, -2, 53, 53, 51, 51, 50, 49, 49, 53, 60, 62],
    [-32, 2, 18, 77, 75, 70, 65, 60, 56, 52, 55, 63, 68],
    [-22, 15, 34, 92, 89, 82, 76, 71, 65, 57, 57, 66, 76],
    [-9, 27, 48, 98, 95, 89, 83, 77, 70, 63, 61, 71, 84],
    [6, 40, 60, 99, 97, 93, 88, 81, 74, 68, 66, 77, 92],
    [24, 54, 74, 101, 100, 97, 92, 85, 78, 73, 72, 83, 99],
    [46, 70, 88, 103, 103, 101, 96, 89, 82, 78, 78, 90, 105],
    [72, 86, 102, 104, 105, 105, 101, 94, 87, 82, 83, 96, 109],
    [104, 107, 122, 106, 107, 107, 101, 95, 91, 87, 88, 101, 110],
    [127, 127, 139, 113, 113, 110, 103, 96, 92, 89, 90, 102, 110],
    [150, 150, 157, 110, 109, 105, 98, 92, 88, 86, 88, 98, 104],
    [174, 173, 177, 95, 94, 90, 84, 78, 74, 73, 75, 84, 88],
    [192, 191, 193, 69, 68, 65, 60, 55, 52, 51, 53, 60, 63],
    [202, 202, 202, 38, 38, 36, 33, 30, 29, 28, 29, 33, 35],
    [206, 206, 206, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  feminine: [
    // Down inside the neck of the body, so that no turn of the head opens a gap.
    [-60, -60, -60, 34, 34.5, 35.5, 35.5, 36, 36, 35.5, 36, 40, 38],
    [-39, -36, -34, 35, 36, 37, 37, 38, 37, 37, 38, 41, 41],
    [-31, -22, -16, 38, 38, 39, 39, 39, 38, 38, 39, 43, 44],
    [-26, -6, 6, 53, 52, 50, 48, 45, 42, 41, 43, 48, 50],
    [-22, 7, 24, 75, 73, 67, 60, 54, 49, 46, 47, 54, 59],
    [-14, 18, 40, 91, 88, 79, 71, 65, 59, 53, 53, 61, 69],
    [-3, 29, 52, 98, 94, 87, 79, 72, 66, 59, 58, 68, 79],
    [9, 41, 63, 99, 97, 92, 85, 78, 71, 65, 63, 75, 88],
    [25, 54, 75, 101, 100, 97, 90, 83, 76, 71, 69, 81, 95],
    [45, 69, 88, 103, 103, 101, 95, 88, 81, 76, 75, 87, 101],
    [69, 84, 101, 104, 105, 105, 101, 93, 86, 80, 80, 92, 105],
    [99, 104, 120, 106, 107, 107, 101, 94, 89, 85, 85, 97, 107],
    [122, 124, 137, 113, 112, 109, 102, 95, 90, 87, 87, 98, 107],
    [147, 148, 156, 111, 110, 105, 98, 91, 86, 84, 86, 96, 102],
    [172, 172, 176, 96, 95, 90, 84, 77, 73, 72, 74, 83, 87],
    [191, 190, 192, 69, 68, 65, 60, 54, 51, 50, 52, 59, 62],
    [201, 201, 201, 38, 38, 36, 33, 30, 28, 28, 29, 33, 35],
    [205, 205, 205, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
};
/** The section at the jaw's edge, and the last one: the crown. */
export const JAW_ROW = 5;
export const TOP_ROW = SECTIONS.masculine.length - 1;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const step = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const bell = (v: number, at: number, width: number) => {
  const t = (v - at) / width;
  return t > 3 || t < -3 ? 0 : Math.exp(-t * t);
};

/** Catmull-Rom weights for the four neighbours of `t`. */
function weights(t: number, w: number[]) {
  const t2 = t * t,
    t3 = t2 * t;
  w[0] = 0.5 * (-t3 + 2 * t2 - t);
  w[1] = 0.5 * (3 * t3 - 5 * t2 + 2);
  w[2] = 0.5 * (-3 * t3 + 4 * t2 + t);
  w[3] = 0.5 * (t3 - t2);
}

const COLUMNS = 61;
const HEIGHT = 2;
const LOWEST = -40;
const LEVELS = 136;

/** Radius by angle and section row, resampled once per body: every person's cage starts here. */
const cages = new Map<WorkerBodyType, Float32Array>();
function cage(body: WorkerBodyType): Float32Array {
  const known = cages.get(body);
  if (known) return known;
  const rows = SECTIONS[body];
  const made = new Float32Array(rows.length * COLUMNS);
  const w = [0, 0, 0, 0];
  rows.forEach((row, r) => {
    for (let c = 0; c < COLUMNS; c++) {
      const a = (c / (COLUMNS - 1)) * Math.PI;
      let i = 0;
      while (i < ANGLES.length - 2 && a > ANGLES[i + 1]) i++;
      const t = (a - ANGLES[i]) / (ANGLES[i + 1] - ANGLES[i]);
      // Mirrored at both ends, so the front and the back are level across the middle.
      const at = (k: number) => row[3 + (k < 0 ? -k : k > 9 ? 18 - k : k)];
      weights(t, w);
      made[r * COLUMNS + c] = w[0] * at(i - 1) + w[1] * at(i) + w[2] * at(i + 1) + w[3] * at(i + 2);
    }
  });
  cages.set(body, made);
  return made;
}

export interface HeadForm {
  readonly body: WorkerBodyType;
  readonly face: FaceShape;
  readonly marks: {
    eye: number;
    tip: number;
    base: number;
    mouth: number;
    chin: number;
    eyeX: number;
    eyeZ: number;
  };
  /** Half the mouth's width. */
  readonly mouthHalf: number;
  /** How far the line of the resting mouth stands above its middle at `x`. */
  corner(x: number): number;
  /** The bare cage at a section row and an angle (0 to pi) from the front, for the left half. */
  bare(row: number, angle: number, out: V3): void;
  /** The bare point `at` with the features on it; returns how much of a lip it is. */
  raise(at: V3, side: number, mouth: MouthPose, out: V3): number;
  /** The row whose height in front is `y`. */
  rowAt(y: number): number;
  /** Where the skin is, straight ahead of (x, y); the resting mouth. */
  frontZ(x: number, y: number): number;
  /** The skull and face without their features: distance from the upright axis. */
  radius(angle: number, y: number): number;
  /** Half the head's width at a height and depth. */
  sideX(y: number, z: number): number;
}

export const REST: MouthPose = { lift: 0, skew: 0, press: 0, smile: 0, open: 0 };

export function createHeadForm(body: WorkerBodyType, face: FaceShape, rest: MouthPose): HeadForm {
  const rows = SECTIONS[body],
    table = cage(body);
  const man = body === 'masculine';
  const base = FACE_MARKS[body];
  const marks = {
    ...base,
    base: base.base - 3.4 * face.noseLong,
    tip: base.tip - 3.4 * face.noseLong + 2.4 * face.noseTip,
    mouth: base.mouth - 1.6 * face.noseLong,
    chin: base.chin + 3.5 - 5.5 * face.chin,
  };
  const mouthHalf = (man ? 25.5 : 25.2) + 3.2 * face.mouthWide;
  const w = [0, 0, 0, 0];
  const last = rows.length - 1;
  const spanChin = marks.chin - base.chin;

  /** Heights of a row at the front, side and back, the chin's length included. */
  const level = (row: number, angle: number) => {
    const i = clamp(Math.floor(row), 0, last - 1),
      t = row - i;
    weights(t, w);
    let front = 0,
      side = 0,
      back = 0;
    for (let k = -1; k < 3; k++) {
      const r = rows[clamp(i + k, 0, last)],
        q = w[k + 1];
      front += q * r[0];
      side += q * r[1];
      back += q * r[2];
    }
    front += spanChin * step(front, -40, -24) * (1 - step(front, -12, marks.mouth - 6));
    return angle < Math.PI / 2
      ? mix(front, side, step(angle, 0.3, 1.62))
      : mix(side, back, step(angle, Math.PI / 2, Math.PI));
  };
  const cageRadius = (row: number, angle: number) => {
    const i = clamp(Math.floor(row), 0, last - 1),
      t = row - i;
    weights(t, w);
    const c = (angle / Math.PI) * (COLUMNS - 1),
      j = Math.min(COLUMNS - 2, Math.floor(c)),
      u = c - j;
    let r = 0;
    for (let k = -1; k < 3; k++) {
      const at = clamp(i + k, 0, last) * COLUMNS + j;
      r += w[k + 1] * (table[at] + (table[at + 1] - table[at]) * u);
    }
    return Math.max(0, r);
  };

  /** Width, jaw and cheeks of this person, on the bare cage: out holds x, z. */
  const own = (angle: number, y: number, r: number, out: V3) => {
    const s0 = r * Math.sin(angle),
      z0 = AXIS_Z + r * Math.cos(angle);
    const above = step(y, -34, -6);
    const ahead = step(z0, 6, 60);
    // Every face narrows to its chin; a broad jaw is somebody's own.
    const taper = 1 - (man ? 0.07 : 0.1) * above * (1 - step(y, -12, 64)) * step(z0, -4, 40);
    const jaw = above * (1 - step(y, 26, 62)) * step(s0, 16, 52) * step(z0, -6, 26);
    const bone = bell(y, 74, 22) * step(s0, 34, 66) * ahead;
    const flesh = bell(y, 38, 27) * step(s0, 22, 52) * ahead;
    const old = face.age * bell(y, 44, 20) * step(s0, 34, 58) * ahead;
    const jowl = face.age * bell(y, 2, 15) * bell(s0, 48, 16) * ahead;
    const wide = (1 + 0.028 * face.wide * above) * taper;
    const s =
      s0 * wide +
      4.8 * face.jaw * jaw +
      3.2 * face.bone * bone +
      5 * face.flesh * flesh -
      2.6 * old +
      2 * jowl;
    const z = z0 + 1.9 * face.bone * bone + 3.2 * face.flesh * flesh * bell(s0, 44, 24) - 1.6 * old;
    out[0] = s;
    out[1] = y;
    out[2] = z;
  };

  let lip = 0;
  const ridge = (man ? 3.4 : 1.1) + 2.6 * face.ridge;
  /** What the features add in depth at (s, y), for one half of the face. Sets `lip`. */
  const relief = (s: number, y: number, side: number, m: MouthPose) => {
    let z = 0;
    const { eye, tip, base: under, mouth, chin } = marks;
    // The brow's ridge and the sunk bridge between the eyes.
    if (y > eye - 22) {
      z += ridge * bell(y, eye + 19, 9) * (0.55 + 0.45 * bell(s, 30, 18)) * (1 - step(s, 46, 66));
      z -= 3.2 * bell(y, eye + 4, 11) * bell(s, 19, 8);
      z -= 1.6 * bell(y, eye + 28, 16) * bell(s, 62, 14);
    }
    if (y > eye + 30) return z;
    // The nose: a ridge whose height and width change on the way down.
    const long = eye + 8 - tip;
    const down = (eye + 8 - y) / long;
    if (s < 34 && down > -0.25 && y > under - 12) {
      const rise =
        mix(0, man ? 6.6 : 5.6, step(down, -0.2, 0.2)) +
        (man ? 14.4 : 13) * step(down, 0.08, 0.98) +
        3.4 * face.noseBridge * bell(down, 0.46, 0.24) +
        2.2 * bell(down, 0.97, 0.13);
      // Under the tip it turns back to the lip in a few millimetres.
      const turn = step(y, under - 4 + 6.2 * step(s, 3.4, 12), tip - 1.4 + 2.4 * step(s, 4, 13));
      const height = rise * turn * (1 + 0.1 * face.noseLong);
      const half =
        mix(man ? 12.4 : 11, man ? 8.8 : 7.8, step(down, 0, 0.34)) +
        (3.3 + 1.7 * face.noseWide) * step(down, 0.45, 0.98) +
        2 * (1 - turn);
      const across = s / half;
      z += height * (across < 1.55 ? Math.pow(Math.max(0, 1 - (across / 1.55) ** 2), 1.55) : 0);
      // Wings beside the tip, with a crease where they meet the cheek.
      const wing = under + 7.2,
        out = 12.2 + 2.4 * face.noseWide;
      z += 5.6 * bell(s, out, 4.4) * bell(y, wing, 5.2);
      z -= 2.3 * bell(s, out + 7.2, 3) * bell(y, wing + 1.5, 7);
      // Nostrils.
      z -= 3.4 * bell(s, 6.8 + 0.8 * face.noseWide, 2.9) * bell(y, under + 0.4, 2.4);
    }
    // Cheeks: an apple under the eye that a smile lifts, and the hollow beside the mouth.
    const lift = m.smile;
    z +=
      (2.4 + 1.8 * face.flesh + 3.4 * lift) * bell(s, 44, 19) * bell(y, 69 + 4 * lift, 20) -
      ((man ? 0.7 : 0.1) + 2.2 * face.age - 1.6 * face.flesh) * bell(s, 57, 18) * bell(y, 36, 23);
    // The fold from the nose to past the corner of the mouth.
    const run = clamp((under + 6 - y) / (under + 6 - (mouth - 9)), 0, 1.2);
    const foldAt = 17.5 + 2.4 * face.noseWide + (16 + 3.5 * lift) * Math.pow(run, 0.8);
    const depth =
      (man ? 1 : 0.8) *
      (0.7 + 1.9 * face.age + 0.8 * lift) *
      // A smile lifts its lower end clear of the corner of the mouth.
      step(y, mouth - 14 + 12 * lift, mouth + 2 + 10 * lift) *
      (1 - step(y, under + 4, under + 13));
    // Sharp beside the nose, a soft dip by the mouth, where the cheek has fewer points.
    const soft = step(foldAt, 22, 33);
    z +=
      depth *
      (0.75 * bell(s, foldAt + 5.5, 5.5) - (1 - 0.3 * soft) * bell(s, foldAt, 2.7 + 2.8 * soft));
    // Bags under the eyes.
    if (y > eye - 34) {
      z += (0.5 + 1.9 * face.age) * bell(y, eye - 16, 4.6) * bell(s, 36, 12);
      z -= (0.6 + 1.6 * face.age) * bell(y, eye - 22.5, 3.2) * bell(s, 35, 13);
    }
    if (y > under + 9) return z;
    // The chin, and the fold above it.
    const pad = marks.chin + 14;
    z += (3.6 + 3.6 * face.chinOut) * bell(y, pad, 11) * bell(s, 0, man ? 21 : 16);
    // The mouth stands on a gentle barrel of its own.
    z += 3.4 * bell(s, 0, 31) * bell(y, mouth + 2, 21);
    const half = mouthHalf + 3.4 * lift;
    const u = s / half;
    const corner = (m.lift + side * m.skew + SMILE * lift) * Math.min(1.25, u * u);
    const d = y - mouth - corner;
    const fade = u < 1 ? Math.pow(1 - u * u, 0.62) : 0;
    const full =
      (man ? 1 : 1.06) * (1 + 0.32 * face.lips) * (1 - 0.42 * m.press) * (1 - 0.16 * lift);
    const upper = (6.6 * full + 1.5 * bell(s, 6.6, 4.2) - 0.8 * bell(s, 0, 2.6)) * fade;
    const lower = 9.2 * full * fade;
    lip = 0;
    if (d >= 0) {
      const k = upper > 0.3 ? d / upper : 9;
      z += fade * full * (k < 1 ? 3.9 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.72 * k)) : 0);
      if (k >= 1) z += fade * full * 1.75 * Math.max(0, 1 - (d - upper) / 5.5) ** 2;
      lip = fade > 0 ? 1 - step(k, 0.9, 1.22) : 0;
      // The groove from the lip's bow up to the nose.
      const groove = step(d, upper, upper + 3) * (1 - step(y, under - 5, under));
      z += groove * (0.9 * bell(s, 5.6, 2.7) - 1.25 * bell(s, 0, 3));
    } else {
      const k = lower > 0.3 ? -d / lower : 9;
      z += fade * full * (k < 1 ? 5.2 * Math.sin(Math.PI * Math.min(1, 0.08 + 0.8 * k)) : 0);
      if (k >= 1) z += fade * full * 2.6 * Math.max(0, 1 - (-d - lower) / 4) ** 2;
      lip = fade > 0 ? 1 - step(k, 0.88, 1.14) : 0;
      z -=
        (2.6 + 0.8 * face.chinOut) *
        bell(y, mix(mouth - 15, chin + 26, 0.25), 5.4) *
        bell(s, 0, 21);
    }
    // Where the lips meet, and the small pit at each corner.
    z -=
      (1.9 + 0.9 * lift) * bell(d, 0, 1.25) * (u < 1.06 ? 1 : Math.exp(-(((u - 1.06) * 14) ** 2)));
    z -= (0.6 + 0.5 * lift) * bell(s, half + 1.5, 4.6) * bell(d, 0, 4);
    return z;
  };

  const socket = (s: number, y: number, z: number) => {
    // Room behind the flat of the eye; the lids are drawn over the edge of it.
    const dx = (s - marks.eyeX) / 18,
      dy = (y - marks.eye + 0.4) / 12.5;
    const e = dx * dx + dy * dy;
    if (e > 2.4) return z;
    const flat = marks.eyeZ - EYE_TURN * (s - marks.eyeX) + EYE_LEAN * (y - marks.eye);
    return mix(flat - 1.7, z, step(e, 0.62, 2.4));
  };

  const bare = (row: number, angle: number, out: V3) => {
    own(angle, level(row, angle), cageRadius(row, angle), out);
  };
  const raise = (at: V3, side: number, m: MouthPose, out: V3) => {
    const s = at[0];
    let y = at[1],
      z = at[2],
      drop = 0,
      inner = 0;
    lip = 0;
    const ahead = step(z, 46, 84);
    if (ahead > 0 && y > -44 && y < 160) {
      // Rows by the mouth run along it, so that its line is one clean edge.
      const u = Math.min(1.12, s / mouthHalf);
      const curve = (m.lift + side * m.skew + SMILE * m.smile) * u * u;
      y += curve * bell(y, marks.mouth, 10) * ahead * (1 - step(s, mouthHalf + 5, mouthHalf + 24));
      if (m.smile) y += 2.6 * m.smile * ahead * bell(s, 46, 18) * bell(y, 62, 18);
      if (m.open && y < marks.mouth + curve) {
        // The jaw drops and takes the lower lip with it.
        const fall = Math.max(0, 1 - (s / (mouthHalf + 4)) ** 2);
        const lipDrop = 1 - step(y - curve, marks.mouth - 0.65, marks.mouth - 0.1);
        inner = 4.5 * m.open * fall * bell(y - curve, marks.mouth - 0.4, 0.8);
        drop =
          m.open *
          (7.4 * fall * lipDrop * step(y, marks.chin, marks.mouth - 12) +
            3.6 * (1 - step(y, marks.mouth - 14, marks.mouth - 2)) * step(y, -46, -20));
      }
      // The dropped lip keeps the shape it had: only the jaw under it swings down and back.
      z = socket(s, y, z + (relief(s, y, side, m) - inner - 0.16 * drop) * ahead);
      y -= drop * ahead;
    }
    out[0] = side * s;
    out[1] = y;
    out[2] = z;
    return lip * ahead;
  };

  // Radius by angle and height, for whatever stands on the skull and has no row.
  let round: Float32Array | undefined;
  const RING = 37;
  const roundTable = () => {
    round = new Float32Array(RING * LEVELS);
    const q: V3 = [0, 0, 0];
    for (let c = 0; c < RING; c++) {
      const a = (c / (RING - 1)) * Math.PI;
      let row = 3,
        y0 = level(row, a);
      let y1 = y0;
      let r0 = 0,
        r1 = 0;
      const measure = (at: number, y: number) => {
        own(a, y, cageRadius(at, a), q);
        return Math.sqrt(q[0] ** 2 + (q[2] - AXIS_Z) ** 2);
      };
      r0 = r1 = measure(row, y0);
      for (let l = 0; l < LEVELS; l++) {
        const y = LOWEST + l * HEIGHT;
        while (y1 < y && row < last) {
          y0 = y1;
          r0 = r1;
          row = Math.min(last, row + 0.25);
          y1 = level(row, a);
          r1 = measure(row, y1);
        }
        round[c * LEVELS + l] =
          y > y1 ? 0.6 * (y1 - y) : y1 > y0 ? mix(r0, r1, clamp((y - y0) / (y1 - y0), 0, 1)) : r1;
      }
    }
    return round;
  };
  const radius = (angle: number, y: number) => {
    const t = round ?? roundTable();
    const c = (Math.abs(angle) / Math.PI) * (RING - 1),
      j = clamp(Math.floor(c), 0, RING - 2),
      u = c - j;
    const l = clamp((y - LOWEST) / HEIGHT, 0, LEVELS - 1.001),
      k = Math.floor(l),
      v = l - k;
    const at = (cc: number) => mix(t[cc * LEVELS + k], t[cc * LEVELS + k + 1], v);
    return mix(at(j), at(j + 1), u);
  };
  const frontZ = (x: number, y: number) => {
    const s = Math.abs(x);
    let z = 100;
    for (let i = 0; i < 7; i++) {
      const r = radius(Math.atan2(s, z - AXIS_Z), y);
      z = AXIS_Z + Math.sqrt(Math.max(1, r * r - s * s));
    }
    const ahead = step(z, 46, 84);
    return socket(s, y, z + relief(s, y, x < 0 ? -1 : 1, rest) * ahead);
  };
  const sideX = (y: number, z: number) => {
    let x = 88;
    for (let i = 0; i < 6; i++) {
      const r = radius(Math.atan2(x, z - AXIS_Z), y);
      x = Math.sqrt(Math.max(1, r * r - (z - AXIS_Z) ** 2));
    }
    return x;
  };
  const rowAt = (y: number) => {
    let low = 0,
      high = last;
    for (let i = 0; i < 26; i++) {
      const middle = (low + high) / 2;
      if (level(middle, 0) < y) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  };
  const corner = (x: number) => {
    const u = Math.min(1.12, Math.abs(x) / (mouthHalf + 3.4 * rest.smile));
    return (rest.lift + Math.sign(x) * rest.skew + SMILE * rest.smile) * u * u;
  };
  return { body, face, marks, mouthHalf, corner, bare, raise, rowAt, frontZ, radius, sideX };
}
