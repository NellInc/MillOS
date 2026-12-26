import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FIELD_GATE,
  FIELD_TROUGH,
  FOLD,
  FOLD_LANTERN,
  FOLD_WING,
  HURDLE_LINES,
  SHEEP_FENCE,
} from '../../constants/sheepField';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { sampleAmbientSequence } from '../../simulation/ambientWorld';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { lampLitCopy } from '../../utils/lampLitCopy';
import { wearHash } from '../props/wornPaint';
import { lawnDrawnAt } from '../terrain/meadowColour';

/**
 * What the sheep field is built of (art entry G4): cleft post and rail gone silver
 * in the weather, a five-barred gate to the barn's path, a fold of wattle-maker's
 * hurdles with loose straw on its floor, a stone trough, and a lantern on the
 * post where the dog lies. One mesh in world metres, coloured by its points.
 */
type P3 = [number, number, number];
const SILVER = ['#a39a86', '#8f8674', '#b0a792', '#857c6b', '#9b927e'];
const HAZEL = ['#b0926a', '#a08359', '#bfa27a', '#937850', '#a98d66'];
const IRON = '#2f2d2a';
const STONE = ['#b5ab97', '#a49a86', '#c0b6a2'];
/** The parts that are wood: the sheet of oak grain runs along them (`SheepField`'s material). */
const WOOD = new WeakSet<THREE.BufferGeometry>();
/** Grain along `length`, the way of a part before it is turned: 1.1 m by 0.28 m to a sheet. */
function alongTheGrain(
  shape: THREE.BufferGeometry,
  start: number,
  length: 'getY' | 'getZ',
  round = 0
): THREE.BufferGeometry {
  const { position, uv } = shape.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const across = round ? uv.getX(i) * round : position.getX(i) + position.getY(i);
    uv.setXY(i, position[length](i) / 1.1 + start * 7.3, across / 0.28 + start * 3.1);
  }
  WOOD.add(shape);
  return shape;
}

function craft() {
  const g = new PlotGeometry();
  let n = 0;
  const roll = () => sampleAmbientSequence(977, (n += 1));
  const any = (of: readonly string[]) => of[Math.floor(roll() * of.length)];
  /** A flat bar from one point to another, `high` on edge and `thick` through. */
  const bar = (a: P3, b: P3, high: number, thick: number, colour: string) => {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(dx, dz);
    const shape = new THREE.BoxGeometry(thick, high, Math.hypot(flat, dy));
    if (colour !== IRON) alongTheGrain(shape, wearHash(a[0], b[1], a[2]), 'getZ');
    g.add(
      shape
        .rotateX(-Math.atan2(dy, flat))
        .rotateY(Math.atan2(dx, dz))
        .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      colour
    );
  };
  /**
   * A cleft rail: split, not sawn, so it swells and wanders between its posts;
   * bleached along the top, dark along the grain and where the rain sits.
   */
  const rail = (a: P3, b: P3, high: number, thick: number, colour: string) => {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(dx, dz);
    const shape = new THREE.BoxGeometry(thick, high, Math.hypot(flat, dy), 1, 2, 3);
    alongTheGrain(shape, wearHash(a[0], a[1], b[2]), 'getZ');
    // Its two ends are inside the posts, and nobody is low enough to see its underside.
    shape.setIndex(Array.from(shape.index!.array.slice(0, -42)));
    const { position } = shape.attributes;
    const bow = 0.03 * (roll() - 0.5),
      fat = [0.8 + 0.3 * roll(), 0.9 + 0.35 * roll(), 0.9 + 0.35 * roll(), 0.8 + 0.3 * roll()];
    const streak = [0, 1, 2].map(() => [0, 1, 2, 3].map(() => roll()));
    const shade: number[] = [];
    for (let i = 0; i < position.count; i += 1) {
      const along = Math.round((position.getZ(i) / Math.hypot(flat, dy) + 0.5) * 3);
      const row = Math.round((position.getY(i) / high + 0.5) * 2);
      const middle = along === 1 || along === 2 ? 1 : 0;
      const split = 0.016 * (streak[row][along] - 0.5);
      position.setY(i, position.getY(i) * fat[along] + bow * middle + split);
      position.setX(i, position.getX(i) * (row === 1 ? 1.12 : 0.86));
      shade.push((row === 2 ? 1.1 : row === 1 ? 0.8 : 0.72) + 0.34 * (streak[row][along] - 0.5));
    }
    shape
      .rotateX(-Math.atan2(dy, flat))
      .rotateY(Math.atan2(dx, dz))
      .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    shape.computeVertexNormals();
    g.add(shape, colour);
    const paint = shape.attributes.color as THREE.BufferAttribute;
    shade.forEach((s, i) =>
      paint.setXYZ(i, paint.getX(i) * s, paint.getY(i) * s, paint.getZ(i) * s)
    );
  };
  /** A cleft post, a little out of true: green at the foot, its head cut on the slope and split. */
  const post = (x: number, z: number, high: number, wide: number, colour: string) => {
    // Every other corner is a drying crack: a little further in, and dark.
    const sides = wide > 0.1 ? 10 : 6;
    const shape = new THREE.CylinderGeometry(wide * 0.52, wide * 0.6, high + 0.1, sides, 2);
    alongTheGrain(shape, wearHash(x, wide, z), 'getY', wide * 3.5);
    // Its foot is in the ground.
    shape.setIndex(Array.from(shape.index!.array.slice(0, -3 * sides)));
    const { position } = shape.attributes;
    const [turn, lean] = [roll() * 6, (roll() - 0.5) * 0.05];
    const shade: number[] = [];
    for (let i = 0; i < position.count; i += 1) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
      const up = py / (high + 0.1) + 0.5;
      const around = Math.atan2(px, pz) / (Math.PI * 2);
      const side = (Math.round(around * sides) + sides) % sides;
      const open = side % 2 ? 0.35 + 0.65 * wearHash(side, Math.round(up * 2), turn) : 0;
      // Split, not turned: broad cleft faces under the cracks.
      const cleft = 0.94 + 0.09 * Math.sin(around * 25.1 + turn * 3) - 0.075 * open;
      const core = Math.hypot(px, pz) < 0.001;
      position.setXYZ(i, px * cleft, py + (up > 0.99 ? (px / wide) * 0.05 : 0), pz * cleft * 0.9);
      shade.push(
        core
          ? 0.62
          : (0.74 + 0.26 * up) *
              (0.94 + 0.24 * wearHash(side, Math.round(up * 2), turn) - 0.52 * open) +
              (up > 0.99 ? 0.12 : 0)
      );
    }
    shape
      .rotateY(turn)
      .rotateZ(lean)
      .translate(x, high / 2 - 0.05, z);
    shape.computeVertexNormals();
    g.add(shape, colour);
    const paint = shape.attributes.color as THREE.BufferAttribute;
    shade.forEach((s, i) => {
      // Moss, where the wet grass keeps it.
      const moss = Math.max(0, 1 - position.getY(i) / 0.4) * 0.5;
      paint.setXYZ(
        i,
        paint.getX(i) * s * (1 - 0.45 * moss),
        paint.getY(i) * s * (1 - 0.12 * moss),
        paint.getZ(i) * s * (1 - 0.6 * moss)
      );
    });
  };
  return { g, roll, any, bar, post, rail };
}

const RAILS = [0.3, 0.64, 0.99] as const;
const BAY = 2.05;

function postAndRail({ any, post, rail, roll }: ReturnType<typeof craft>) {
  const { minX, maxX, minZ, maxZ } = SHEEP_FENCE;
  const runs: [number, number, number, number][] = [
    [minX, minZ, FIELD_GATE.minX, minZ],
    [FIELD_GATE.maxX, minZ, maxX, minZ],
    [maxX, minZ, maxX, maxZ],
    [maxX, maxZ, minX, maxZ],
    [minX, maxZ, minX, minZ],
  ];
  for (const [ax, az, bx, bz] of runs) {
    const long = Math.hypot(bx - ax, bz - az);
    const bays = Math.max(1, Math.round(long / BAY));
    const [ux, uz] = [(bx - ax) / long, (bz - az) / long];
    const at = (k: number, off = 0): [number, number] => {
      const s = (k * long) / bays + off;
      return [ax + ux * s, az + uz * s];
    };
    for (let k = 0; k < bays; k += 1) {
      const [px, pz] = at(k);
      if (k > 0 || (px !== FIELD_GATE.minX && px !== FIELD_GATE.maxX))
        post(px, pz, 1.16 + 0.07 * roll(), 0.115, any(SILVER));
      for (const y of RAILS) {
        const [fx, fz] = at(k, -0.07),
          [tx, tz] = at(k + 1, 0.07);
        const inward = 0.012 * (roll() - 0.5);
        rail(
          [fx + uz * inward, y + 0.035 * (roll() - 0.5), fz - ux * inward],
          [tx - uz * inward, y + 0.035 * (roll() - 0.5), tz + ux * inward],
          0.1 + 0.022 * roll(),
          0.042,
          any(SILVER)
        );
      }
    }
  }
}

/** The gate on to the barn's path, open against the rails: five bars, a brace, hinges and a latch. */
function fieldGate({ any, bar, post, rail }: ReturnType<typeof craft>) {
  for (const x of [FIELD_GATE.minX, FIELD_GATE.maxX])
    post(x, SHEEP_FENCE.minZ, 1.44, 0.2, SILVER[1]);
  const { minX: hung, maxX: free, z } = FIELD_GATE.leaf;
  bar([hung, 0.14, z], [hung, 1.27, z], 0.09, 0.05, SILVER[2]);
  bar([free, 0.14, z], [free, 1.19, z], 0.09, 0.05, SILVER[2]);
  for (const y of [0.24, 0.43, 0.65, 0.89, 1.14])
    rail([hung, y, z], [free, y, z], y > 1 ? 0.09 : 0.07, 0.026, any(SILVER));
  bar([hung + 0.08, 0.2, z + 0.025], [free - 0.1, 1.12, z + 0.025], 0.07, 0.022, SILVER[0]);
  const middle = (hung + free) / 2;
  bar([middle, 0.2, z - 0.022], [middle, 1.16, z - 0.022], 0.02, 0.07, SILVER[4]);
  for (const y of [0.43, 1.12]) {
    bar([hung - 0.1, y, z - 0.1], [hung, y, z + 0.034], 0.035, 0.012, IRON);
    bar([hung, y, z + 0.034], [hung + 0.42, y, z + 0.034], 0.035, 0.012, IRON);
  }
  bar([free - 0.16, 0.9, z + 0.034], [free + 0.1, 0.9, z + 0.034], 0.022, 0.016, IRON);
}

/** Hurdles end to end, each with its own stakes, bars and two crossed braces. */
function hurdles({ g, any, bar, post, roll }: ReturnType<typeof craft>) {
  for (const [a, b] of HURDLE_LINES) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.round(long / 1.85));
    const [ux, uz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    const each = long / count;
    for (let h = 0; h < count; h += 1) {
      const tip = 0.02 * (roll() - 0.5);
      const at = (s: number, y: number, off = 0): P3 => [
        a[0] + ux * (h * each + s) + uz * (off + tip * y),
        y,
        a[1] + uz * (h * each + s) - ux * (off + tip * y),
      ];
      const [l, r] = [0.07, each - 0.07];
      for (const s of [l, r]) bar(at(s, 0.02), at(s, 1.12), 0.055, 0.045, any(HAZEL));
      for (const y of [0.2, 0.36, 0.54, 0.75, 0.98])
        bar(at(l - 0.03, y), at(r + 0.03, y + 0.015 * (roll() - 0.5)), 0.05, 0.016, any(HAZEL));
      const mid = (l + r) / 2;
      bar(at(mid, 0.14, 0.014), at(mid, 1.02, 0.014), 0.014, 0.045, any(HAZEL));
      bar(at(l + 0.05, 0.18, 0.016), at(mid, 0.98, 0.016), 0.042, 0.014, any(HAZEL));
      bar(at(r - 0.05, 0.18, 0.016), at(mid, 0.98, 0.016), 0.042, 0.014, any(HAZEL));
      // Driven in beside each join, and tied round with cord.
      const [sx, , sz] = at(0, 0, 0.05);
      const wing =
        a[0] === FOLD_WING.from[0] && a[1] === FOLD_WING.from[1] && b[0] === FOLD_WING.to[0];
      if (!(wing && h === 0)) post(sx, sz, 1.24, 0.06, any(HAZEL));
      g.box([0.085, 0.03, 0.085], [sx - uz * 0.02, 0.92, sz + ux * 0.02], '#c9b894');
    }
    const [ex, ez] = [b[0] + uz * 0.05, b[1] - ux * 0.05];
    post(ex, ez, 1.24, 0.06, any(HAZEL));
  }
}

/** Earth and old straw, trodden out through the mouth and thinning into the turf. */
export function createFoldFloor(): THREE.BufferGeometry {
  const [x0, x1, z0, z1] = [FOLD.minX - 0.7, FOLD.maxX + 4.4, FOLD.minZ - 0.7, FOLD.maxZ + 1];
  const [nx, nz] = [60, 38];
  const { smoothstep } = THREE.MathUtils;
  const mouth = (FOLD.mouth.minZ + FOLD.mouth.maxZ) / 2;
  const points: number[] = [],
    paint: number[] = [],
    index: number[] = [];
  const c = new THREE.Color(),
    turf = new THREE.Color(),
    earth = new THREE.Color('#7b6648'),
    mud = new THREE.Color('#54432f'),
    straw = new THREE.Color('#c2a670');
  /** Smooth lumps from a lattice of chances, `size` metres apart. */
  const lumps = (x: number, z: number, size: number, seed: number) => {
    const [u, v] = [x / size, z / size];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [smoothstep(u - i, 0, 1), smoothstep(v - j, 0, 1)];
    const at = (a: number, b: number) => wearHash(i + a, j + b, seed);
    return (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t;
  };
  for (let j = 0; j <= nz; j += 1)
    for (let i = 0; i <= nx; i += 1) {
      const x = x0 + ((x1 - x0) * i) / nx,
        z = z0 + ((z1 - z0) * j) / nz;
      const [broad, fine] = [lumps(x, z, 0.9, 5), lumps(x, z, 0.24, 6)];
      const inside = Math.min(x - FOLD.minX, z - FOLD.minZ, FOLD.maxZ - z, FOLD.maxX + 0.5 - x);
      const out = 1.75 - Math.hypot((x - FOLD.maxX - 0.5) * 0.5, z - mouth);
      const worn = Math.max(inside + 0.1, x > FOLD.maxX - 0.6 ? out : -1);
      const thick = smoothstep(worn + 0.9 * (broad - 0.5) + 0.5 * (fine - 0.5), -0.15, 0.6);
      points.push(x, EXTERIOR_LAYERS.groundOverlay, z);
      const bed = smoothstep(inside, 0.05, 0.8) * (0.3 + 0.75 * broad) * (0.75 + 0.5 * fine);
      c.copy(earth).lerp(mud, 0.75 * lumps(x, z, 0.5, 7));
      c.lerp(straw, Math.min(0.9, 0.85 * bed));
      lawnDrawnAt(x, z, turf);
      c.lerp(turf, 0.55 * (1 - thick));
      paint.push(c.r, c.g, c.b, i === 0 || j === 0 || i === nx || j === nz ? 0 : 0.96 * thick);
    }
  for (let j = 0; j < nz; j += 1)
    for (let i = 0; i < nx; i += 1) {
      const a = j * (nx + 1) + i;
      const [b, d, e] = [a + nx + 1, a + 1, a + nx + 2];
      if (!(paint[a * 4 + 3] || paint[b * 4 + 3] || paint[d * 4 + 3] || paint[e * 4 + 3])) continue;
      index.push(a, b, d, d, b, e);
    }
  const floor = new THREE.BufferGeometry().setIndex(index);
  floor.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const up = new Float32Array(points.length);
  for (let k = 1; k < up.length; k += 3) up[k] = 1;
  floor.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  floor.setAttribute('color', new THREE.Float32BufferAttribute(paint, 4));
  floor.name = 'sheep-fold-floor';
  return floor;
}

/** Loose straw over the bed and carried out through the mouth. */
function straws({ g, roll }: ReturnType<typeof craft>) {
  const stalks: number[] = [],
    faces: number[] = [],
    hues: number[] = [];
  // Trodden straw, duller than it was cut, lying in wisps of seven that point much one way.
  const dull = ['#b39a63', '#9d8350', '#c0a970', '#816a42'].map((h) => new THREE.Color(h));
  let [wispX, wispZ, wispTurn] = [0, 0, 0];
  for (let k = 0; k < 280; k += 1) {
    if (k % 7 === 0) {
      wispX = FOLD.minX + 0.2 + roll() * (FOLD.maxX - FOLD.minX + 0.4);
      wispZ = FOLD.minZ + 0.2 + roll() * (FOLD.maxZ - FOLD.minZ - 0.4);
      wispTurn = roll() * Math.PI;
    }
    const x = wispX + (roll() - 0.5) * 0.16,
      z = wispZ + (roll() - 0.5) * 0.16;
    const turn = wispTurn + (roll() - 0.5) * 1.3,
      half = 0.04 + roll() * 0.08,
      high = 0.002 + roll() * 0.008;
    const [cx, cz] = [Math.cos(turn) * half, Math.sin(turn) * half];
    const [wx, wz] = [-Math.sin(turn) * 0.0065, Math.cos(turn) * 0.0065];
    const at = stalks.length / 3;
    stalks.push(x - cx - wx, high, z - cz - wz, x - cx + wx, high, z - cz + wz);
    stalks.push(x + cx + wx, high + 0.006, z + cz + wz, x + cx - wx, high + 0.006, z + cz - wz);
    faces.push(at, at + 1, at + 2, at, at + 2, at + 3);
    const hue = dull[Math.floor(roll() * dull.length)];
    for (let n = 0; n < 4; n += 1) hues.push(hue.r, hue.g, hue.b);
  }
  const loose = new THREE.BufferGeometry().setIndex(faces);
  loose.setAttribute('position', new THREE.Float32BufferAttribute(stalks, 3));
  const up = new Float32Array(stalks.length);
  for (let k = 1; k < up.length; k += 3) up[k] = 1;
  loose.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  loose.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((stalks.length / 3) * 2), 2));
  g.add(loose, '#ffffff');
  loose.setAttribute('color', new THREE.Float32BufferAttribute(hues, 3));
}

/** A trough cut from one stone, with the sky in it. */
function trough({ g }: ReturnType<typeof craft>) {
  const { x, z, halfX, halfZ } = FIELD_TROUGH;
  const wall = 0.075;
  g.rolled([halfX * 2, 0.34, wall], [x, 0.21, z - halfZ + wall / 2], STONE[0], 0.02);
  g.rolled([halfX * 2, 0.34, wall], [x, 0.21, z + halfZ - wall / 2], STONE[2], 0.02);
  for (const s of [-1, 1])
    g.rolled([wall + 0.02, 0.34, halfZ * 2], [x + s * (halfX - wall / 2), 0.21, z], STONE[1], 0.02);
  g.box([halfX * 2 - 0.08, 0.24, halfZ * 2 - 0.08], [x, 0.19, z], '#26343a');
  for (const s of [-0.55, 0.55])
    g.rolled([0.2, 0.12, halfZ * 2 + 0.06], [x + s * halfX, 0.02, z], STONE[1], 0.02);
}

/** A stable lantern hung out from the gap's post. */
const LAMP: P3 = [FOLD_LANTERN.x + 0.17, FOLD_LANTERN.y - 0.24, FOLD_LANTERN.z];
function lantern({ g, bar }: ReturnType<typeof craft>) {
  const { x, z, y } = FOLD_LANTERN;
  g.rolled([0.12, y + 0.12, 0.12], [x, (y + 0.12) / 2 - 0.03, z], SILVER[1], 0.015);
  bar([x, y, z], [x + 0.21, y, z], 0.03, 0.02, IRON);
  bar([x + 0.05, y - 0.13, z], [x + 0.15, y, z], 0.02, 0.014, IRON);
  const [lx, ly, lz] = LAMP;
  bar([lx, ly + 0.13, lz], [lx, y, lz], 0.01, 0.01, IRON);
  for (const [low, high, at, tall] of [
    [0.062, 0.062, -0.085, 0.035],
    [0.012, 0.055, 0.085, 0.05],
    [0.02, 0.02, 0.13, 0.05],
  ])
    g.add(new THREE.CylinderGeometry(low, high, tall, 8).translate(lx, ly + at, lz), IRON);
  g.add(new THREE.CylinderGeometry(0.036, 0.042, 0.13, 8).translate(lx, ly, lz), '#e8dcc0');
  for (const s of [-0.052, 0.052]) g.box([0.006, 0.17, 0.006], [lx + s, ly, lz], IRON);
}

export function createFoldGeometry(): THREE.BufferGeometry {
  const tools = craft();
  postAndRail(tools);
  fieldGate(tools);
  trough(tools);
  straws(tools);
  hurdles(tools);
  lantern(tools);
  // Stone, straw and iron have no grain.
  for (const part of tools.g.parts) if (!WOOD.has(part)) part.attributes.uv.array.fill(0);
  const all = tools.g.finish({ keepIndices: true });
  all.name = 'sheep-field-craft';
  return all;
}

/** Metres from the lantern at which its light is gone. */
const REACH = 4.6;

/** The lantern's light on straw, hurdles and the post, after dark: colours, not a lamp. */
export function createFoldLamplight(
  fold: THREE.BufferGeometry,
  floor: THREE.BufferGeometry
): THREE.BufferGeometry {
  // Where the earth thins out, so does the light it gives back: the turf has its own.
  const bare = floor.clone();
  const { color } = bare.attributes;
  for (let i = 0; i < color.count; i += 1) {
    const share = color.getW(i);
    color.setXYZ(i, color.getX(i) * share, color.getY(i) * share, color.getZ(i) * share);
  }
  const lit = lampLitCopy([fold, bare], [{ at: LAMP, power: 0.95 }], {
    least: 0.006,
    keep: (p) => Math.hypot(p.x - LAMP[0], p.z - LAMP[2]) < REACH + 0.6,
  });
  bare.dispose();
  const paint = lit.attributes.color.array as Float32Array;
  const at = lit.attributes.position;
  for (let k = 0; k < paint.length; k += 3) {
    const away = Math.hypot(at.getX(k / 3) - LAMP[0], at.getZ(k / 3) - LAMP[2]);
    const faint = 1 - THREE.MathUtils.smoothstep(away, REACH * 0.45, REACH);
    const over = Math.max(1, Math.max(paint[k], paint[k + 1], paint[k + 2]) / 0.3);
    for (let n = 0; n < 3; n += 1) paint[k + n] *= faint / over;
  }
  const flame = new THREE.CylinderGeometry(0.037, 0.043, 0.12, 8).translate(...LAMP);
  const glow = new Float32Array(flame.attributes.position.count * 3);
  for (let k = 0; k < glow.length; k += 3) glow.set([1.5, 0.95, 0.42], k);
  flame.setAttribute('color', new THREE.BufferAttribute(glow, 3));
  flame.deleteAttribute('normal');
  const all = mergeGeometries([lit, flame])!;
  lit.dispose();
  flame.dispose();
  return all;
}
