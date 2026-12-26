import * as THREE from 'three';
import type { WorkerBodyType } from '../workerTypes';
import {
  AXIS_Z,
  bell,
  EYE_LEAN,
  EYE_TURN,
  JAW_ROW,
  mix,
  step,
  TOP_ROW,
  type HeadForm,
  type MouthPose,
  type V3,
} from './headForm';

/**
 * The skin of one head (C6): face, neck, ears and eyelids in one mesh on the skin's own
 * material, so a light, a shadow or a colour cannot part them. Three drawings, for a
 * talk, for across the room and for across the yard, are runs of one index.
 */

/** How the lids rest: millimetres open above and below the eye's middle. */
export interface LidPose {
  top: number;
  low: number;
  /** The outer corner above the inner one. */
  tilt: number;
  /** The upper lid drawn down at the nose (positive) or at the temple (negative). */
  frown: number;
}

export interface HeadSkin {
  geometry: THREE.BufferGeometry;
  /** How much of the index each drawing takes, in this order. */
  near: number;
  far: number;
  tiny: number;
  /** The face's own vertices come first, column by column. */
  grid: { rows: number; columns: number };
  /** Everything that moves: `count` vertices from the lists below, three numbers each. */
  moving: {
    smile: Float32Array;
    open: Float32Array;
    smileNormal: Float32Array;
    openNormal: Float32Array;
    blink: Float32Array;
    ids: Uint16Array;
    lidIds: Uint16Array;
  };
}

const DEG = Math.PI / 180;
/** Half the columns, from the middle of the face round to the back of the head. */
const TURN = [
  0, 1.3, 2.6, 3.9, 5.2, 6.6, 8, 9.4, 10.8, 12.2, 13.5, 14.8, 16.2, 18, 20.2, 22.6, 25.2, 28, 31.2,
  35, 39.5, 45, 51.5, 59, 68, 77, 86, 96, 107, 118, 129, 141, 154, 167, 180,
].map((d) => d * DEG);
const SIDE = TURN.length - 1;
const COLUMNS = 2 * SIDE;

/** Rows by their height in front; those the far drawing keeps are marked. */
function rowsOf(form: HeadForm): { row: number; far: boolean }[] {
  const { mouth, base, eye, chin } = form.marks;
  const rows: { row: number; far: boolean }[] = [0, 1, 2, 2.6, 3.1, 3.6, 4.2, 4.6, JAW_ROW].map(
    (row) => ({ row, far: row === Math.floor(row) })
  );
  const at = (y: number, far = false) => rows.push({ row: form.rowAt(y), far });
  for (const [y, far] of [
    [chin + 6, 0],
    [chin + 13, 1],
    [chin + 20, 0],
    [mouth - 19, 0],
    [mouth - 15, 1],
    [mouth - 12, 0],
    [mouth - 9.6, 0],
    [mouth - 7.6, 1],
    [mouth - 5.6, 0],
    [mouth - 3.6, 1],
    [mouth - 1.8, 0],
    [mouth - 0.7, 0],
    [mouth, 1],
    [mouth + 0.7, 0],
    [mouth + 2, 0],
    [mouth + 3.7, 1],
    [mouth + 5.4, 0],
    [mouth + 7, 0],
    [mouth + 9.4, 1],
    [mouth + 13, 0],
    [base - 4.6, 1],
    [base - 2, 0],
    [base + 0.2, 1],
    [base + 2.4, 0],
    [base + 5, 0],
    [base + 8, 1],
    [base + 11.4, 0],
    [base + 15.4, 1],
    [base + 20.5, 0],
    [eye - 23, 1],
    [eye - 18.5, 0],
    [eye - 14, 1],
    [eye - 7, 0],
    [eye, 1],
    [eye + 7, 0],
    [eye + 12.5, 1],
    [eye + 17, 0],
    [eye + 21.5, 1],
    [eye + 28, 0],
    [eye + 37, 1],
    [eye + 48, 0],
  ] as const)
    at(y, far === 1);
  const top = rows[rows.length - 1].row;
  for (const [i, t] of [0.16, 0.31, 0.45, 0.58, 0.7, 0.81, 0.91].entries())
    rows.push({ row: mix(top, TOP_ROW, t), far: i % 2 === 0 });
  rows.push({ row: TOP_ROW, far: true });
  for (let i = 1; i < rows.length; i++)
    rows[i].row = Math.max(rows[i].row, rows[i - 1].row + 0.004);
  return rows;
}

/** Join two upright lines of vertices that need not have the same number of rows. */
function strip(out: number[], a: number[], b: number[], at: (id: number) => number) {
  let i = 0,
    j = 0;
  while (i < a.length - 1 || j < b.length - 1) {
    if (j >= b.length - 1 || (i < a.length - 1 && at(a[i + 1]) <= at(b[j + 1]))) {
      out.push(a[i], b[j], a[i + 1]);
      i++;
    } else {
      out.push(a[i], b[j], b[j + 1]);
      j++;
    }
  }
}

/** The three drawings, without ears and with them. */
const drawings: { near: number[]; far: number[]; tiny: number[] }[] = [];
/** Columns of the smallest drawing, and the points it keeps round each eye. */
const TINY = new Set([0, 5, 10, 15, 19, 22, 25, 28, 31, 34]);
const TINY_LID = [0, 3, 6, 10, 13, 16, 19, 23, 26];

const LID_AROUND = 26;
const LID_RINGS = 7;
const EAR_AROUND = 18;
const EAR_RINGS = 8;

/**
 * Smooth normals, every face weighed by its size. A point that only the `far` drawing
 * uses takes its own from there: without one it would be drawn black.
 */
export function turnOf(
  position: Float32Array,
  index: ArrayLike<number>,
  far?: ArrayLike<number>
): Float32Array {
  const out = new Float32Array(position.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3;
    const ax = position[a],
      ay = position[a + 1],
      az = position[a + 2];
    const ux = position[b] - ax,
      uy = position[b + 1] - ay,
      uz = position[b + 2] - az;
    const vx = position[c] - ax,
      vy = position[c + 1] - ay,
      vz = position[c + 2] - az;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    out[a] += nx;
    out[a + 1] += ny;
    out[a + 2] += nz;
    out[b] += nx;
    out[b + 1] += ny;
    out[b + 2] += nz;
    out[c] += nx;
    out[c + 1] += ny;
    out[c + 2] += nz;
  }
  const rest = far && turnOf(position, far);
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2);
    if (l < 1e-9) {
      if (rest) for (let q = 0; q < 3; q++) out[i + q] = rest[i + q];
      continue;
    }
    out[i] /= l;
    out[i + 1] /= l;
    out[i + 2] /= l;
  }
  return out;
}

/** Bones and shares by height, as the two bodies' own necks have them. */
function share(body: WorkerBodyType, y: number): [number, number, number] {
  const head =
    body === 'masculine'
      ? mix(0.05 * step(y, -133, -70), 1, step(y, -52, 58))
      : mix(0.1, 1, step(y, -46, 56));
  const chest =
    body === 'masculine'
      ? mix(0.65, 0.07, step(y, -133, -72)) * (1 - step(y, -70, -20))
      : 0.2 * (1 - step(y, -47, -8));
  return [head, chest, Math.max(0, 1 - head - chest)];
}

export interface SkinWants {
  lids: LidPose;
  mouth: MouthPose;
  ears: boolean;
  /** Freckled, ruddy or weathered: 0 to 1. */
  ruddy: number;
  /** The shadow of a shaved beard, 0 to 1. */
  stubble: number;
  bones: { head: number; neck: number; chest: number };
}

export function createHeadSkin(form: HeadForm, want: SkinWants): HeadSkin {
  const { marks, body, face } = form;
  const rows = rowsOf(form),
    R = rows.length;
  const lidCount = 2 * LID_AROUND * LID_RINGS;
  const earCount = want.ears ? 2 * (EAR_AROUND * (EAR_RINGS - 1) + 1) : 0;
  const count = COLUMNS * R + lidCount + earCount;
  const position = new Float32Array(count * 3),
    colour = new Float32Array(count * 3);
  const id = (c: number, r: number) => (c % COLUMNS) * R + r;
  const p: V3 = [0, 0, 0],
    q0: V3 = [0, 0, 0];
  const movers: number[] = [];
  const smilePose = {
      ...want.mouth,
      smile: Math.min(1.4, want.mouth.smile + 1),
      press: 0.35 * want.mouth.press,
    },
    openPose = { ...want.mouth, open: want.mouth.open + 1, press: 0 };

  // One half of the head without its features; both sides stand on it.
  const plain = new Float32Array((SIDE + 1) * R * 3);
  for (let c = 0; c <= SIDE; c++)
    for (let r = 0; r < R; r++) {
      form.bare(rows[r].row, TURN[c], q0);
      plain.set(q0, (c * R + r) * 3);
    }
  const raise = (i: number, m: MouthPose) => {
    const c = Math.floor(i / R),
      k = (c <= SIDE ? c * R + (i % R) : (COLUMNS - c) * R + (i % R)) * 3;
    q0[0] = plain[k];
    q0[1] = plain[k + 1];
    q0[2] = plain[k + 2];
    return form.raise(q0, c <= SIDE ? 1 : -1, m, p);
  };

  const lipRed = body === 'feminine' ? 1.4 : 0.62;
  for (let c = 0; c < COLUMNS; c++) {
    for (let r = 0; r < R; r++) {
      const i = id(c, r);
      const lip = raise(i, want.mouth);
      const [x, y, z] = p;
      position.set(p, i * 3);
      const s = Math.abs(x);
      // Pigment and the light that never reaches a hollow; the shape does the rest.
      const ahead = step(z, 40, 86);
      if (ahead === 0) {
        colour.fill(1 - 0.16 * (1 - step(y, -36, 6)) * step(z, -20, 50), i * 3, i * 3 + 3);
        continue;
      }
      let dim = 1;
      dim -= 0.5 * bell(s, 6.8 + 0.8 * face.noseWide, 2.8) * bell(y, marks.base - 0.4, 2.6) * ahead;
      dim -= 0.13 * bell(s, 19 + 2 * face.noseWide, 3.4) * bell(y, marks.base + 8, 7) * ahead;
      dim -= (0.05 + 0.1 * face.age) * bell(y, marks.eye - 23, 4) * bell(s, 34, 13) * ahead;
      dim -= 0.1 * bell(s, marks.eyeX - 17, 6) * bell(y, marks.eye + 2, 8) * ahead;
      dim -= 0.16 * (1 - step(y, -36, 6)) * step(z, -20, 50);
      const rose =
        ahead *
        ((0.5 + 0.5 * want.ruddy) * bell(s, 48, 19) * bell(y, 66, 17) +
          (0.42 + 0.6 * want.ruddy) * bell(s, 0, 15) * bell(y, marks.tip + 1, 11) +
          0.3 * want.ruddy * bell(s, 0, 20) * bell(y, marks.chin + 14, 10));
      const beard =
        want.stubble *
        ahead *
        Math.max(
          (1 - step(y, 22, 48)) * step(y, -34, -14) * step(s, 6, 26),
          (1 - step(y, marks.base - 7, marks.base)) * step(y, -30, -12) * (1 - step(s, 40, 60))
        );
      // Upper lip in its own shade, lower catching the light, a dark line between.
      const line = marks.mouth + form.corner(x);
      const seam =
        bell(y, line, 1.15) * (1 - step(s, form.mouthHalf - 4, form.mouthHalf + 2)) * ahead;
      const upper = y > line ? 1 : 0;
      const g = lip * (upper ? 0.33 : 0.27) * mix(0.8, 1.3, lipRed),
        b = lip * (upper ? 0.3 : 0.25) * mix(0.8, 1.2, lipRed);
      // No light reaches the little pit beside the mouth.
      dim -= 0.13 * bell(s, form.mouthHalf + 1.2, 4) * bell(y, line, 3.6) * ahead;
      const base = dim * (1 - 0.72 * seam) * (1 - lip * (upper ? 0.17 : 0.03));
      const shaved = 1 - lip;
      colour[i * 3] = base * (1 + 0.05 * rose) * (1 - 0.2 * beard * shaved);
      colour[i * 3 + 1] = base * (1 - 0.13 * rose) * (1 - g) * (1 - 0.15 * beard * shaved);
      colour[i * 3 + 2] = base * (1 - 0.12 * rose) * (1 - b) * (1 - 0.1 * beard * shaved);
      if (z > 60 && s < 62 && y > marks.chin - 22 && y < marks.eye - 16) movers.push(i);
    }
  }

  // Eyelids: rings from the rim of the eye outwards, sinking into the skin round it.
  const lidStart = COLUMNS * R;
  const lidIds: number[] = [];
  const blink: number[] = [];
  const flat = (s: number, y: number) =>
    marks.eyeZ - EYE_TURN * (s - marks.eyeX) + EYE_LEAN * (y - marks.eye);
  const { low, tilt, frown } = want.lids;
  const top = want.lids.top * 1.06 + (body === 'feminine' ? 1.9 : 1.8);
  const wide = 13.7;
  const reach = {
    upper: [0, 0.15, 1.5, 3.8, 6.1, 9, 13],
    lower: [0, 0.1, 1.2, 3, 5, 8, 12],
  };
  for (const [eye, side] of [1, -1].entries()) {
    for (let k = 0; k < LID_AROUND; k++) {
      const phi = (2 * Math.PI * k) / LID_AROUND;
      // Out along the lid from the nose (-1) to the temple (1); more points at the corners.
      const u = Math.cos(phi),
        v = Math.sin(phi);
      const up = v >= 0;
      const arch = Math.pow(Math.max(0, 1 - u * u), 0.72);
      const high = Math.pow(Math.max(0, 1 - ((u + 0.12) / 1.12) ** 2), 0.8);
      const rim = up
        ? top * mix(arch, high, 0.4) -
          frown * arch * Math.max(0, -u) +
          frown * arch * Math.max(0, u) * 0.6
        : -low * arch * (1 + 0.1 * u);
      const lean = tilt * 0.5 * u - 0.4;
      const seam = -low * arch * 0.82 + lean;
      for (let r = 0; r < LID_RINGS; r++) {
        const n = (up ? reach.upper : reach.lower)[r];
        const s = marks.eyeX + wide * u + n * u * (u < 0 ? 0.34 : 0.62);
        const y = marks.eye + lean + rim + n * v * mix(1, 0.86, u * u);
        const plane = flat(s, y);
        const bulge = 1.5 * (1 - u * u);
        let z: number;
        if (r === 0) z = plane - 0.5;
        else if (r === 1) z = plane + 0.95 + 0.4 * bulge;
        else if (r === 2) z = plane + 1.75 + 0.6 * bulge;
        else {
          const skin = form.frontZ(side * s, y);
          if (r === 3)
            z = Math.max(plane + 1.5 + bulge * (up ? 1 : 0.7), Math.min(skin, plane + 3.2));
          else if (r === 4) z = mix(plane + (up ? 0.4 : 0.9) + 0.4 * bulge, skin, up ? 0.3 : 0.55);
          else z = skin + (r === 5 ? 0.35 : -0.9);
        }
        const i = lidStart + (eye * LID_AROUND + k) * LID_RINGS + r;
        position.set([side * s, y, z], i * 3);
        // Lashes on the upper rim, a wet rose edge below, the crease in its own shade.
        const outer = 0.5 + 0.5 * u;
        const tones: V3[] = up
          ? [
              [0.2, 0.15, 0.14],
              [0.3 - 0.1 * outer, 0.21 - 0.08 * outer, 0.19 - 0.07 * outer],
              [0.8, 0.74, 0.71],
              [0.99, 0.95, 0.93],
              [0.79, 0.7, 0.67],
              [0.97, 0.94, 0.92],
              [1, 0.99, 0.98],
            ]
          : [
              [0.66, 0.42, 0.38],
              [0.94 - 0.24 * outer, 0.72 - 0.2 * outer, 0.68 - 0.2 * outer],
              [1, 0.92, 0.89],
              [1, 0.94, 0.92],
              [0.95, 0.89, 0.87],
              [0.98, 0.95, 0.93],
              [1, 0.99, 0.98],
            ];
        const corner = u < 0 ? step(-u, 0.72, 1) : 0;
        for (let q = 0; q < 3; q++)
          colour[i * 3 + q] = mix(
            tones[r][q],
            [0.86, 0.6, 0.55][q],
            r < 3 ? corner : 0.25 * corner
          );
        if (r < 5) {
          // Closing: the upper rim comes down to the lower one; the fold above it opens.
          const share = up ? [1, 1, 0.98, 0.78, 0.36][r] : [0.16, 0.16, 0.14, 0.08, 0.03][r];
          const to = up ? marks.eye + seam + n * 0.9 : marks.eye + seam;
          const from = up ? marks.eye + lean + rim + n * v : marks.eye + lean + rim;
          const dy = (to - from) * share;
          lidIds.push(i);
          blink.push(0, dy, dy * EYE_LEAN + (up && r > 0 ? 0.9 * (1 - u * u) : 0));
        }
      }
    }
  }

  // Ears: a rolled rim, the bowl inside it and a lobe, standing off behind the jaw.
  const earStart = lidStart + lidCount;
  if (want.ears) {
    const man = body === 'masculine';
    const cy = man ? 88 : 84,
      cz = 15,
      tall = man ? 29.5 : 26,
      deep = man ? 17.5 : 15.5;
    const rings: readonly (readonly [number, number, number])[] = [
      // scale of the outline, millimetres off the ear's own plane, light
      [0.6, -13, 0.8],
      [0.9, -3.6, 0.86],
      [1, 0.4, 1],
      [0.93, 2.5, 1.07],
      [0.8, 0.5, 0.8],
      [0.6, 1.7, 0.98],
      [0.4, -4.4, 0.62],
    ];
    for (const [ear, side] of [1, -1].entries()) {
      const start = earStart + ear * (EAR_AROUND * (EAR_RINGS - 1) + 1);
      const place = (i: number, back: number, up: number, off: number, light: number) => {
        // The front edge grows out of the cheek, the back edge stands away.
        const z = cz - back - 0.16 * up,
          y = cy + up - 0.1 * back;
        const skull = form.sideX(y, z);
        const stand = 2 + 7.5 * step(back, -deep, deep * 1.05) + 2 * step(up, 6, tall);
        position.set([side * Math.max(skull - 4, skull + stand + off), y, z], i * 3);
        const thin = 0.06 * step(up, 0, tall);
        colour.set([light * 1.03, light * (0.9 - thin), light * (0.87 - thin)], i * 3);
      };
      for (let k = 0; k < EAR_AROUND; k++) {
        const t = (2 * Math.PI * k) / EAR_AROUND;
        const up0 = Math.cos(t),
          back0 = Math.sin(t);
        // Broad above, drawn in to a small round lobe below.
        const width =
          deep * (up0 > 0 ? 1 + 0.2 * step(up0, 0, 0.7) : mix(1, 0.62, step(-up0, 0.1, 0.95)));
        for (let r = 0; r < EAR_RINGS - 1; r++) {
          const [scale, off, light] = rings[r];
          const lobe = step(-up0, 0.55, 0.95);
          const back = back0 * width * scale + (up0 > 0 ? 1.5 * up0 : -4.2 * lobe);
          const up = up0 * tall * scale;
          const flatter = r > 3 ? mix(off, 1.2, lobe) : off;
          place(
            start + k * (EAR_RINGS - 1) + r,
            back,
            up,
            flatter,
            mix(light, 1, r > 3 ? lobe : 0)
          );
        }
      }
      place(start + EAR_AROUND * (EAR_RINGS - 1), -3, -2, -7, 0.42);
    }
  }

  // Three drawings of the one set of vertices.
  const build = (far: boolean, tiny: boolean) => {
    const out: number[] = [];
    const level = (i: number) => rows[i % R].row;
    const lines: number[][] = [];
    for (let c = 0; c < COLUMNS; c++) {
      const h = c <= SIDE ? c : COLUMNS - c;
      if (tiny ? !TINY.has(h) : far && h % 2 && h !== SIDE) continue;
      // The mouth's many rows end where the cheek turns away.
      const every = tiny ? 2 : far ? (h > 22 ? 2 : 1) : h > 24 ? 3 : h > 20 ? 2 : 1;
      const line: number[] = [];
      let kept = 0;
      for (let r = 0; r < R; r++) {
        if (far && !rows[r].far) continue;
        if (r === 0 || r === R - 1 || r === 8 || kept % every === 0) line.push(id(c, r));
        kept++;
      }
      lines.push(line);
    }
    for (let l = 0; l < lines.length; l++)
      strip(out, lines[l], lines[(l + 1) % lines.length], level);
    if (tiny)
      for (let eye = 0; eye < 2; eye++)
        for (let q = 0; q < TINY_LID.length - 1; q++) {
          const at = (k: number, r: number) =>
            lidStart + (eye * LID_AROUND + (TINY_LID[k] % LID_AROUND)) * LID_RINGS + r;
          const [a, b, c, d] = [at(q, 1), at(q + 1, 1), at(q, 5), at(q + 1, 5)];
          if (eye === 0) out.push(a, c, b, b, c, d);
          else out.push(a, b, c, b, d, c);
        }
    const stepLid = far ? 2 : 1,
      lidRows = far ? [0, 1, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6];
    for (let eye = tiny ? 2 : 0; eye < 2; eye++)
      for (let k = 0; k < LID_AROUND; k += stepLid)
        for (let q = 0; q < lidRows.length - 1; q++) {
          const at = (kk: number, r: number) =>
            lidStart + (eye * LID_AROUND + (kk % LID_AROUND)) * LID_RINGS + r;
          const a = at(k, lidRows[q]),
            b = at(k + stepLid, lidRows[q]),
            c = at(k, lidRows[q + 1]),
            d = at(k + stepLid, lidRows[q + 1]);
          if (eye === 0) out.push(a, c, b, b, c, d);
          else out.push(a, b, c, b, d, c);
        }
    if (want.ears) {
      const stepEar = tiny ? 3 : far ? 2 : 1,
        earRows = tiny ? [0, 2, 6] : far ? [0, 2, 3, 4, 6] : [0, 1, 2, 3, 4, 5, 6];
      for (let ear = 0; ear < 2; ear++) {
        const start = earStart + ear * (EAR_AROUND * (EAR_RINGS - 1) + 1);
        const at = (k: number, r: number) => start + (k % EAR_AROUND) * (EAR_RINGS - 1) + r;
        for (let k = 0; k < EAR_AROUND; k += stepEar) {
          for (let q = 0; q < earRows.length - 1; q++) {
            const a = at(k, earRows[q]),
              b = at(k + stepEar, earRows[q]),
              c = at(k, earRows[q + 1]),
              d = at(k + stepEar, earRows[q + 1]);
            if (ear === 0) out.push(a, c, b, b, c, d);
            else out.push(a, b, c, b, d, c);
          }
          const a = at(k, 6),
            b = at(k + stepEar, 6),
            m = start + EAR_AROUND * (EAR_RINGS - 1);
          if (ear === 0) out.push(a, m, b);
          else out.push(a, b, m);
        }
      }
    }
    return out;
  };
  const key = want.ears ? 1 : 0;
  // The rows keep their order from face to face, so one pair of drawings serves everybody.
  const { near, far, tiny } = (drawings[key] ??= {
    near: build(false, false),
    far: build(true, false),
    tiny: build(true, true),
  });

  const normal = turnOf(position, near, [...far, ...tiny]);
  // The crown is one point drawn by every column: one normal for all of them.
  for (let c = 0; c < COLUMNS; c++) normal.set([0, 1, 0], id(c, R - 1) * 3);
  const geometry = new THREE.BufferGeometry();
  // Only the triangles that meet a moving vertex need another look.
  const moves = new Uint8Array(count);
  for (const i of movers) moves[i] = 1;
  const touched: number[] = [];
  for (let i = 0; i < near.length; i += 3)
    if (moves[near[i]] || moves[near[i + 1]] || moves[near[i + 2]])
      touched.push(near[i], near[i + 1], near[i + 2]);
  const moved = position.slice();
  const pose = (m: MouthPose) => {
    for (const i of movers) {
      raise(i, m);
      moved.set(p, i * 3);
    }
    const turned = turnOf(moved, touched);
    const delta = new Float32Array(movers.length * 3),
      turn = new Float32Array(movers.length * 3);
    movers.forEach((i, k) => {
      for (let q = 0; q < 3; q++) {
        delta[k * 3 + q] = (moved[i * 3 + q] - position[i * 3 + q]) * 0.001;
        turn[k * 3 + q] = turned[i * 3 + q] - normal[i * 3 + q];
      }
    });
    return [delta, turn];
  };
  const [smile, smileNormal] = pose(smilePose),
    [open, openNormal] = pose(openPose);

  const skinIndex = new Uint8Array(count * 4),
    skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const y = position[i * 3 + 1];
    const [head, chest, neck] = i >= lidStart ? [1, 0, 0] : share(body, y);
    skinIndex.set([want.bones.head, want.bones.neck, want.bones.chest, 0], i * 4);
    skinWeight.set([head, neck, chest, 0], i * 4);
  }
  for (let i = 0; i < position.length; i++) position[i] *= 0.001;
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage)
  );
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(normal, 3).setUsage(THREE.DynamicDrawUsage)
  );
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geometry.setIndex([...near, ...far, ...tiny]);
  geometry.setDrawRange(0, near.length);
  return {
    geometry,
    near: near.length,
    far: far.length,
    tiny: tiny.length,
    grid: { rows: R, columns: COLUMNS },
    moving: {
      smile,
      open,
      smileNormal,
      openNormal,
      blink: Float32Array.from(blink, (v) => v * 0.001),
      ids: Uint16Array.from(movers),
      lidIds: Uint16Array.from(lidIds),
    },
  };
}

/** The upright axis every section is measured round, for whoever stands on the skull. */
export const SKULL_AXIS = AXIS_Z;
