/**
 * A WATERPROOF OVER WHATEVER SOMEBODY HAS ON (art entry C11). The cloth is the one-piece
 * coat's (`workerWholeCoat.ts`), let out a finger all round, belted or hanging loose, with
 * a hood that runs down into a yoke over the shoulders. In a wheelchair it is a jacket to
 * the seat and a cover over the lap, so that nothing lies in the wheels. It hangs on its
 * wearer's own bones. One draw, and only while it is worn.
 *
 * It goes on from the collar down and the hood last. The triangles lie in that order, so
 * how much of it is on is how many are drawn: no shader and nothing sent to the card.
 */
import * as THREE from 'three';
import {
  armAxis,
  blendWeights,
  cast,
  CUTS,
  TRUNK_Z,
  type P3,
  type Wall,
  type Weights,
} from '../workers/workerCut';
import type { WorkerBodyType } from '../workers/workerTypes';
import { createWholeCoat } from '../workers/workerWholeCoat';
import { CREASE_METRES, oilcloth } from './oilcloth';

export interface RainMac {
  readonly mesh: THREE.SkinnedMesh;
  /** How much of it is on, 0 to 1. */
  wear(amount: number): void;
  /** Whether it still hangs on the body it was cut for. */
  fits(root: THREE.Object3D): boolean;
}
export interface MacLook {
  readonly body: WorkerBodyType;
  readonly dye: string;
  readonly hood: boolean;
  /** To the hip instead of the knee. */
  readonly short: boolean;
  /** Tied in at the waist. */
  readonly belt?: boolean;
  /** For a wheelchair: a jacket that ends at the seat. */
  readonly chair?: boolean;
  /** And over the lap a cover of this dye. */
  readonly lap?: string;
  /** Whose folds these are. */
  readonly seed?: number;
}

const { smoothstep: step, lerp: mix, degToRad: rad } = THREE.MathUtils;
/** Ease over jumper, apron and waistcoat, metres. */
const EASE = 0.014;

/** The hood at its smallest, from the top down, metres from the head's joint: height, half width, depth in front and behind, and how far round from the nose the edge of its opening stands (degrees). A bigger head of hair lets it out. */
const HOOD: readonly (readonly [h: number, w: number, f: number, b: number, open: number])[] = [
  [0.296, 0.001, 0.001, 0.001, 0],
  [0.291, 0.05, 0.048, 0.068, 0],
  [0.271, 0.092, 0.09, 0.112, 0],
  [0.242, 0.117, 0.122, 0.14, 0],
  [0.223, 0.126, 0.139, 0.148, 0],
  [0.22, 0.127, 0.14, 0.149, 25],
  [0.192, 0.133, 0.147, 0.156, 39],
  [0.16, 0.136, 0.149, 0.161, 46],
  [0.125, 0.136, 0.147, 0.162, 50],
  [0.09, 0.133, 0.143, 0.157, 51],
  [0.06, 0.127, 0.138, 0.149, 49],
  [0.036, 0.121, 0.133, 0.139, 45],
  [0.014, 0.115, 0.132, 0.131, 36],
  [-0.008, 0.112, 0.131, 0.126, 20],
  [-0.03, 0.111, 0.129, 0.122, 0],
  [-0.05, 0.111, 0.126, 0.119, 0],
];
/** What the hood keeps clear of hair and skull. */
const HOOD_EASE = 0.012;
/** Down one side of it, from the edge of the opening to the middle of the back; the panel's seam at 118. */
const PANELS = [60, 74, 89, 104, 116.5, 118, 119.5, 132, 147, 164, 180] as const;
const HALF = 3 + PANELS.length;
const HOOD_COLUMNS = HALF * 2 - 1;
/** Rows of the yoke below it, from the neck out over the shoulders. */
const YOKE = [0.26, 0.36, 0.46, 0.6, 0.8, 0.985, 1, 1.001] as const;

/** Corners closer than this are one: cloth hung over them lies the same, and is cut ten times sooner. */
const GRAIN = 0.021;
/** Above this, near the neck, is skin and hair and no shirt. */
const THROAT = 1.545;

/** A dressmaker's form: the shape of somebody's clothes in few pieces, on their own bones. */
export function formOf(body: THREE.SkinnedMesh): THREE.SkinnedMesh {
  const stand = new THREE.Group();
  let form: THREE.SkinnedMesh | undefined;
  body.parent?.parent?.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    const part = mesh.parent?.name ?? '';
    if (
      !mesh.isSkinnedMesh ||
      mesh.skeleton !== body.skeleton ||
      !mesh.bindMatrix.equals(body.bindMatrix) ||
      !/Worker_(Body|Legs)$/.test(part)
    )
      return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) return;
    const pieces = new Map<string, number>();
    const [p, n, j, w]: number[][] = [[], [], [], []];
    const to = new Int32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      if (Math.abs(x) > 0.62 || (y > THROAT && Math.abs(x) < 0.25)) {
        to[i] = -1;
        continue;
      }
      const key = `${Math.round(x / GRAIN)},${Math.round(y / GRAIN)},${Math.round(z / GRAIN)}`;
      let piece = pieces.get(key);
      if (piece === undefined) {
        piece = n.length;
        pieces.set(key, piece);
        n.push(0);
        p.push(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          j.push(skinIndex.getComponent(i, k));
          w.push(skinWeight.getComponent(i, k));
        }
      }
      n[piece]++;
      p[piece * 3] += x;
      p[piece * 3 + 1] += y;
      p[piece * 3 + 2] += z;
      to[i] = piece;
    }
    for (let i = 0; i < p.length; i++) p[i] /= n[Math.floor(i / 3)];
    const order = mesh.geometry.index;
    const index: number[] = [];
    for (let i = 0; i < (order?.count ?? position.count); i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => to[order?.getX(i + k) ?? i + k]);
      if (a >= 0 && b >= 0 && c >= 0 && a !== b && b !== c && a !== c) index.push(a, b, c);
    }
    const plain = new THREE.BufferGeometry().setIndex(index);
    plain.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    plain.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(j, 4));
    plain.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    const copy = new THREE.SkinnedMesh(plain);
    copy.skeleton = mesh.skeleton;
    copy.bindMatrix.copy(mesh.bindMatrix);
    const holder = new THREE.Group();
    holder.name = part;
    holder.add(copy);
    stand.add(holder);
    if (mesh === body) form = copy;
  });
  return form ?? body;
}

/** The triangles of something worn, above a height and no farther out than `wide`. */
function wallsAbout(mesh: THREE.SkinnedMesh, above: number, wide: number): Wall[] {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const order = mesh.geometry.index;
  const walls: Wall[] = [];
  for (let i = 0; i < (order?.count ?? position.count); i += 3) {
    const corners = [0, 1, 2].map((k) => order?.getX(i + k) ?? i + k);
    if (!corners.every((v) => position.getY(v) > above && Math.abs(position.getX(v)) < wide))
      continue;
    const [a, b, c] = corners.map((v) => new THREE.Vector3().fromBufferAttribute(position, v));
    const [d, e, f] = corners.map((v): Weights => {
      const own: Weights = new Map();
      for (let k = 0; k < 4; k++) {
        const share = skinWeight.getComponent(v, k);
        const to = skinIndex.getComponent(v, k);
        if (share > 0) own.set(to, (own.get(to) ?? 0) + share);
      }
      return own;
    });
    walls.push({ p: [a, b, c], w: [d, e, f] });
  }
  return walls;
}

/** How far head and hair reach at a height above the head's joint: to the side, and behind. */
function headOf(root: THREE.Object3D, skeleton: THREE.Skeleton, at: THREE.Vector3) {
  const BAND = 0.03;
  const LOW = -0.09;
  const bands = Array.from({ length: 15 }, () => [0, 0]);
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.skeleton !== skeleton || mesh.parent?.name !== 'Worker_Head')
      return;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const band = bands[Math.floor((position.getY(i) - at.y - LOW) / BAND)];
      if (!band) continue;
      band[0] = Math.max(band[0], Math.abs(position.getX(i)));
      band[1] = Math.max(band[1], at.z - position.getZ(i));
    }
  });
  return (h: number, way: 0 | 1) => {
    const band = Math.floor((h - LOW) / BAND);
    let out = 0;
    for (let b = band - 1; b <= band + 1; b++) out = Math.max(out, bands[b]?.[way] ?? 0);
    return out;
  };
}

/** Cut the whole of it at once. */
export function makeRainMac(root: THREE.Object3D, look: MacLook): RainMac | null {
  const cutting = cutRainMac(root, look);
  for (;;) {
    const { done, value } = cutting.next();
    if (done) return value;
  }
}

/** The same in a few pieces of work, for a game that is running. */
export function* cutRainMac(
  root: THREE.Object3D,
  look: MacLook
): Generator<undefined, RainMac | null> {
  let source: THREE.SkinnedMesh | undefined;
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!source && mesh.isSkinnedMesh && mesh.parent?.name === 'Worker_Body') source = mesh;
  });
  if (!source) return null;
  const body = source;
  const form = formOf(body);
  const material = oilcloth();
  yield;
  const geometry = createWholeCoat(form, look.body, look.short || !!look.chair);
  if (!geometry) return null;
  yield;
  const { bones, boneInverses } = body.skeleton;
  const bone = (name: string) => bones.findIndex((one) => one.name === name);
  const joint = (j: number) =>
    new THREE.Vector3().setFromMatrixPosition(boneInverses[j].clone().invert());
  const { position, normal, color, skinIndex, skinWeight } = geometry.attributes;
  const dye = new THREE.Color(look.dye);
  const { hem, tailStart: sleeves }: { hem: number; tailStart: number } =
    geometry.userData.labCoatFit;
  const cut = CUTS[look.body];
  const hips = bone('Hips');
  const seed = look.seed ?? 0;
  /** Where a belt, or the band of a jacket cut for a chair, draws it in. */
  const waist = look.chair ? cut.hip + 0.022 : look.belt ? cut.belt + 0.012 : null;
  const foot = look.chair ? cut.hip - 0.006 : -Infinity;

  const p: number[] = [];
  const c: number[] = [];
  const j: number[] = [];
  const w: number[] = [];
  const index: number[] = [];
  /** When each corner goes on, 0 to 1. */
  const when: number[] = [];
  const HOODED = look.hood ? 0.7 : 1;
  const add = (at: THREE.Vector3, own: Weights, shade: number, on: number, tone = dye) => {
    p.push(at.x, at.y, at.z);
    c.push(tone.r * shade, tone.g * shade, tone.b * shade);
    const kept = [...own].sort((m, n) => n[1] - m[1]).slice(0, 4);
    const all = kept.reduce((sum, [, share]) => sum + share, 0) || 1;
    for (let k = 0; k < 4; k++) {
      j.push(kept[k]?.[0] ?? 0);
      w.push((kept[k]?.[1] ?? 0) / all);
    }
    when.push(on);
    return when.length - 1;
  };
  /** Rows of equal length joined up, facing out as they go down and round to the left. */
  const grid = (columns: number, first: number, rows: number) => {
    for (let r = 1; r < rows; r++)
      for (let k = 1; k < columns; k++) {
        const d = first + r * columns + k;
        const b = d - columns;
        index.push(b - 1, d - 1, b, b, d - 1, d);
      }
  };
  const reached = (at: THREE.Vector3) =>
    HOODED * Math.min(1, Math.max(0, (1.5 - at.y) / (1.5 - hem), (Math.abs(at.x) - 0.16) / 0.38));

  // --- Let out, and hung in folds -----------------------------------------------
  const at = new THREE.Vector3();
  const own: Weights[] = [];
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i);
    const skirt = step(1.1 - at.y, 0, 0.45);
    const ease = EASE + 0.012 * skirt;
    at.x += normal.getX(i) * ease;
    at.y += normal.getY(i) * ease * 0.6;
    at.z += normal.getZ(i) * ease;
    const weights: Weights = new Map();
    for (let k = 0; k < 4; k++) {
      const share = skinWeight.getComponent(i, k);
      const to = skinIndex.getComponent(i, k);
      // Cut for a chair it ends at the seat, and the thighs do not carry it.
      const held = look.chair && at.y < 1.15 && /Leg/.test(bones[to].name) ? hips : to;
      if (share > 0) weights.set(held, (weights.get(held) ?? 0) + share);
    }
    let shade = color.getX(i);
    if (i >= sleeves && at.y < 1.3) {
      const around = Math.atan2(at.x, at.z - TRUNK_Z);
      const near = waist === null ? 0 : Math.exp(-(((at.y - waist) / 0.05) ** 2));
      const wide = waist === null ? 0 : Math.exp(-(((at.y - waist) / 0.12) ** 2));
      // Deep where the cloth is long, and never into the legs: a fold only stands out.
      const hung = Math.sin(around * 6 + seed) + 0.6 * Math.sin(around * 11 + seed * 2.3);
      const drawn = Math.sin(around * 15 + seed);
      const out =
        0.011 * step(0.98 - at.y, 0, 0.36) * (hung + 0.7) +
        0.004 * wide * (1 - near) * (drawn + 1) -
        0.017 * near;
      at.x += Math.sin(around) * out;
      at.z += Math.cos(around) * out;
      shade *= 1 + 0.09 * skirt * hung + 0.07 * wide * drawn;
    }
    own.push(weights);
    add(at, weights, shade, reached(at));
  }
  const order = geometry.index!;
  const walls: Wall[] = [];
  for (let i = 0; i < order.count; i += 3) {
    const corners = [order.getX(i), order.getX(i + 1), order.getX(i + 2)];
    const [a, b, d] = corners.map((v) => new THREE.Vector3().fromArray(p, v * 3));
    if (
      Math.max(Math.abs(a.x), Math.abs(b.x), Math.abs(d.x)) < 0.34 &&
      Math.max(a.y, b.y, d.y) > 0.9
    )
      walls.push({ p: [a, b, d], w: [own[corners[0]], own[corners[1]], own[corners[2]]] });
    if (Math.min(a.y, b.y, d.y) < foot) continue;
    // The yoke covers these.
    if (look.hood && [a, b, d].every((v) => v.y > 1.435 && Math.abs(v.x) < 0.16)) continue;
    index.push(...corners);
  }
  geometry.dispose();
  yield;

  // --- A belt, or the band of a jacket -------------------------------------------
  if (waist !== null) {
    const high = look.chair ? 0.027 : 0.02;
    const first = when.length;
    const COLUMNS = 40;
    for (const [dy, lift, shade] of [
      [high + 0.002, 0, 0.5],
      [high, 0.0075, look.chair ? 0.9 : 0.78],
      [-high, 0.0075, look.chair ? 0.84 : 0.72],
      [-high - 0.002, 0, 0.45],
    ] as const)
      for (let k = 0; k <= COLUMNS; k++) {
        const a = (k / COLUMNS) * Math.PI * 2;
        const way: P3 = [Math.sin(a), 0, Math.cos(a)];
        const y = waist + dy;
        const found = cast(walls, [0, y, TRUNK_Z], way);
        const reach = (found?.reach ?? 0.16) + lift;
        at.set(way[0] * reach, y, TRUNK_Z + way[2] * reach);
        add(at, found?.w ?? new Map([[hips, 1]]), shade, reached(at));
      }
    grid(COLUMNS + 1, first, 4);
    const middle = cast(walls, [0.012, waist, TRUNK_Z], [0, 0, 1]);
    if (look.belt && middle) {
      // Its buckle, a little to one side.
      const brass = new THREE.Color('#9c7c3e');
      const start = when.length;
      for (const [r, t] of [
        [1, 1],
        [0.62, 0.5],
      ] as const)
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4 + 0.125) * Math.PI * 2;
          at.set(
            0.012 + Math.cos(a) * 0.036 * r,
            waist - Math.sin(a) * 0.038 * r,
            middle.p.z + 0.016
          );
          add(at, middle.w, t, HOODED * 0.8, brass);
        }
      grid(5, start, 2);
    }
  }

  // --- Over the lap ---------------------------------------------------------------
  if (look.lap) {
    const cover = new THREE.Color(look.lap);
    const legs: THREE.Vector3[] = [];
    form.parent?.parent?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.parent?.name.endsWith('Legs')) return;
      const { position: from } = mesh.geometry.attributes;
      for (let i = 0; i < from.count; i++)
        legs.push(new THREE.Vector3().fromBufferAttribute(from, i));
    });
    const [left, right] = [bone('UpperLegL'), bone('UpperLegR')];
    const [shinL, shinR] = [bone('LowerLegL'), bone('LowerLegR')];
    const hip = joint(left).y;
    const knee = joint(shinL).y;
    const start = when.length;
    const downs = [
      cut.belt - 0.03,
      hip + 0.05,
      hip,
      hip - 0.06,
      mix(hip, knee, 0.4),
      mix(hip, knee, 0.68),
      knee + 0.08,
      knee + 0.03,
      knee - 0.02,
      knee - 0.08,
      knee - 0.16,
      knee - 0.23,
      knee - 0.235,
    ];
    const ACROSS = 14;
    for (const [r, y] of downs.entries()) {
      let [wide, front, back] = [0.14, 0.12, 0.02];
      for (const leg of legs)
        if (Math.abs(leg.y - y) < 0.045) {
          wide = Math.max(wide, Math.abs(leg.x));
          front = Math.max(front, leg.z);
          back = Math.min(back, leg.z);
        }
      const middle = (front + back) / 2;
      for (let k = 0; k <= ACROSS; k++) {
        const u = (k / ACROSS) * 2 - 1;
        const a = u * 1.5;
        const fold = 0.006 * Math.sin(u * 11 + seed) * step(hip - y, 0, 0.3);
        // It dips between the knees and falls a little down either side.
        const dip =
          0.02 * Math.cos(Math.min(1, Math.abs(u) * 3) * Math.PI * 0.5) * step(hip - y, 0, 0.12);
        at.set(
          Math.sin(a) * (wide + 0.024 + fold),
          y,
          middle + Math.cos(a) ** 0.55 * (front - middle + 0.026 + fold) - dip
        );
        const side = step(at.x, -0.07, 0.07);
        const thigh = step(hip - y, -0.06, 0.05);
        const shin = step(knee - y, -0.05, 0.06);
        const carried: Weights = new Map([
          [hips, 1 - thigh],
          [left, thigh * (1 - shin) * side],
          [right, thigh * (1 - shin) * (1 - side)],
          [shinL, thigh * shin * side],
          [shinR, thigh * shin * (1 - side)],
        ]);
        const edge = !k || k === ACROSS || r > downs.length - 3;
        add(at, carried, (edge ? 0.7 : 1) * (1 - dip * 9), HOODED * (0.4 + 0.045 * r), cover);
      }
    }
    grid(ACROSS + 1, start, downs.length);
  }

  // --- The hood, and the yoke it runs down into ------------------------------------
  if (look.hood) {
    const [head, neck, chest] = [bone('Head'), bone('Neck'), bone('Chest')];
    const top = joint(head);
    const reach = headOf(root, body.skeleton, top);
    const start = when.length;
    const angles = (open: number) => {
      const half = [open, open + 3, mix(open, PANELS[0], 0.52), ...PANELS];
      return [
        ...half,
        ...half
          .slice(0, -1)
          .reverse()
          .map((a) => 360 - a),
      ];
    };
    const line = (column: number) => Math.min(column, HOOD_COLUMNS - 1 - column);
    const last: { p: THREE.Vector3; w: Weights }[] = [];
    for (const [h, w0, front, b0, open] of HOOD) {
      const crown = step(0.3 - h, 0, 0.05);
      const wide = Math.max(w0, (reach(h, 0) + HOOD_EASE) * crown * step(h, -0.03, 0.03));
      const back = Math.max(b0, (reach(h, 1) + HOOD_EASE) * crown * step(h, 0.0, 0.06));
      const up = step(h, -0.055, 0.06);
      const holds: Weights = new Map([
        [head, up],
        [chest, (1 - up) * (neck >= 0 ? 0.45 : 1)],
      ]);
      if (neck >= 0) holds.set(neck, (1 - up) * 0.55);
      const middle = mix(TRUNK_Z, top.z + 0.012, step(h, -0.07, 0.08));
      for (const [k, angle] of angles(open).entries()) {
        const a = rad(angle);
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const edge = line(k);
        const rim = open > 5;
        // The peak stands out over the brow; the edge is turned back on itself.
        const peak = 0.03 * step(h, 0.1, 0.21) * step(0.262 - h, 0, 0.05) * Math.max(0, cos) ** 3;
        const roll = rim ? ([-0.006, 0.006, 0.001][edge] ?? 0) : 0;
        const seam =
          PANELS[edge - 3] === 118 ? -0.003 : Math.abs(PANELS[edge - 3] - 118) < 2 ? 0.0018 : 0;
        // It is gathered at the neck, and falls in folds behind.
        const nape = Math.max(0, -cos) ** 0.7 * step(0.1 - h, 0, 0.05);
        const fold = 0.0065 * nape * Math.sin(h * 104 + Math.sin(a) * 2.2 + seed);
        const slack = 0.006 * Math.sin(a * 3 + h * 26 + seed) * step(h, 0.03, 0.12) * crown;
        const out = roll + seam + fold + slack * Math.max(0, -cos);
        at.set(
          sin * (wide + out),
          top.y + h,
          middle + cos * ((cos > 0 ? front : back) + out) + peak
        );
        const shade =
          (rim && edge === 0 ? 0.55 : rim && edge === 1 ? 1.12 : 1) *
          (seam < 0 ? 0.6 : 1) *
          (1 + (fold / 0.0065) * 0.13) *
          (h < -0.02 ? 0.84 : 1);
        add(at, holds, shade, HOODED + (1 - HOODED) * step(h, -0.12, 0.28));
        last[k] = { p: at.clone(), w: holds };
      }
    }
    // It lies over a scarf as well as over the coat.
    const scarfed = [...walls];
    root.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && mesh.name === 'journey-clothes' && mesh.skeleton === body.skeleton)
        scarfed.push(...wallsAbout(mesh, 1.4, 0.2));
    });
    // Forty rays a row: a row is a piece of work of its own.
    for (const t of YOKE) {
      yield;
      const s = step(t, 0, 1) * 0.3 + Math.min(1, t) * 0.7;
      for (const [k, angle] of angles(0).entries()) {
        const a = rad(angle);
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        // At the sides it goes over the top of the shoulder, in front and behind down the chest.
        const side = Math.abs(sin) ** 1.6;
        const from: P3 = [
          sin * mix(0.05, 0.208, s),
          mix(1.465, mix(cos > 0 ? 1.372 : 1.352, cut.axisY, side), s),
          mix(TRUNK_Z, armAxis(look.body, 0.21), side * s),
        ];
        const way: P3 = [
          sin * 0.55 * (1 - s),
          mix(0.8, side, s),
          cos * mix(0.55, 1 - 0.55 * side, s),
        ];
        const found = cast(scarfed, from, way);
        const hem = t > 1;
        // Stands off a scarf's knot at the neck.
        const lift = hem ? 0.003 : 0.0135 + 0.02 * (1 - step(t, 0.3, 0.62));
        if (found) {
          const long = Math.hypot(...way);
          found.p.addScaledVector(at.set(...way), lift / long);
          last[k] = { p: found.p, w: found.w };
        }
        const { p: where, w: held } = last[k];
        const neckline = blendWeights(new Map([[chest, 1]]), held, step(t, 0.1, 0.6));
        add(
          where,
          neckline,
          hem ? 0.5 : t > 0.98 ? 0.92 : 1,
          HOODED + (1 - HOODED) * 0.3 * (1 - t)
        );
      }
    }
    grid(HOOD_COLUMNS, start, HOOD.length + YOKE.length);
    // Two cords with a knot, out of the hood's edge.
    const cord = new THREE.Color('#d8cfb4');
    for (const side of [-1, 1]) {
      const first = when.length;
      const down = [1.506, 1.47, 1.43, 1.398, 1.392, 1.376, 1.372];
      for (const [r, y] of down.entries()) {
        const x = side * (0.03 + 0.012 * step(r, 0, 4));
        const found = cast(walls, [x, y, TRUNK_Z], [0, 0, 1]);
        const z = (found?.p.z ?? TRUNK_Z + 0.1) + 0.021;
        const thick = r === 4 || r === 5 ? 0.0075 : r === 6 ? 0.001 : 0.0032;
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          at.set(x + Math.sin(a) * thick, y, z + Math.cos(a) * thick);
          add(at, new Map([[chest, 1]]), r > 3 ? 0.6 : 1, 0.96, cord);
        }
      }
      grid(5, first, down.length);
    }
  }
  yield;

  // --- How its creases lie ---------------------------------------------------------
  const uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    // Round a sleeve or round the body: the same on both sides of it, and slanted, so that
    // no seam runs down the back and left is not the mirror of right.
    const sleeve = i < sleeves;
    const around = sleeve
      ? Math.abs(Math.atan2(z - armAxis(look.body, Math.abs(x)), y - cut.axisY)) * 0.07 + 0.2
      : Math.abs(Math.atan2(x, z - TRUNK_Z)) * 0.17;
    uv[i * 2] = (around + seed * 0.13) / CREASE_METRES;
    uv[i * 2 + 1] = (sleeve ? x + z * 0.6 : y + x * 0.55) / CREASE_METRES;
  }

  // --- In the order it goes on --------------------------------------------------
  const faces = Array.from({ length: index.length / 3 }, (_, f) => {
    const corners = index.slice(f * 3, f * 3 + 3);
    return { corners, when: Math.max(...corners.map((i) => when[i])) };
  }).sort((a, b) => a.when - b.when);
  const worn = Float32Array.from(faces, (face) => face.when);
  const cloth = new THREE.BufferGeometry().setIndex(faces.flatMap((face) => face.corners));
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  cloth.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  cloth.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(j, 4));
  cloth.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  cloth.computeVertexNormals();
  cloth.name = 'rain-mac';

  const mesh = new THREE.SkinnedMesh(cloth, material);
  mesh.name = 'rain-mac';
  mesh.bind(body.skeleton, body.bindMatrix);
  // Round a person standing at the root, whatever they are doing.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0.1), 1.25);
  mesh.boundingBox = new THREE.Box3(
    new THREE.Vector3(-0.9, -0.1, -0.8),
    new THREE.Vector3(0.9, 2.2, 1)
  );
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  mesh.visible = false;
  let count = -1;
  return {
    mesh,
    wear(amount) {
      mesh.visible = amount > 0.01;
      let low = 0;
      let high = worn.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (worn[middle] <= amount) low = middle + 1;
        else high = middle;
      }
      if (low === count) return;
      count = low;
      cloth.setDrawRange(0, low * 3);
    },
    fits(within) {
      let up: THREE.Object3D | null = body;
      while (up && up !== within) up = up.parent;
      return up === within;
    },
  };
}
