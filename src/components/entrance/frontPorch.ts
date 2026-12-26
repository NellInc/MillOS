import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ENTRANCE_BENCH,
  GATE_POST,
  ENTRANCE_TUBS,
  FRONT_DOOR,
  TUB_RADIUS,
} from '../../constants/frontEntrance';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { SEASONS } from '../../shaders/seasonShade';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { HALL_BRICK_TINT, HALL_TRIM, HALL_WALL, layBrick } from '../infrastructure/hallMasonry';
import { keepPlantedBed } from '../scenery/waysideSeason';
import { planting } from '../village/square/foliage';
import { HouseMesh } from '../village/square/houseMesh';

/**
 * THE FRONT DOOR'S PORCH (art entry B23), in the front wall's own frame: `x`
 * along the wall, `y` up, `z` out from the wall line. `MillFrontage` puts it
 * into its own brick, painted trim and lamps, so it costs no draw.
 *
 * A brick front with a stone arch stands before the glazing, with the mill's
 * wheat badge in its gable and a small copper canopy on two brackets.
 */
const { x: X, porch, porchOpening: OPEN, half: DOOR, height: HEAD, canopy } = FRONT_DOOR;
const { stone, ashlar, coal, copper, brass } = HALL_TRIM;
const CREAM = '#eee3c8';
/** The arch's shorter stones: a shade under the long ones, and no more. */
const BUFF = '#cdb995';
const COIR = '#7a5c3a';
const OAK = '#8d6a45';
const SPRING = 2.32;
const RISE = 0.6;
const WAIST = 3.3;
const VOUSSOIRS = 13;
const F = porch.front;
const M = new THREE.Matrix4().makeTranslation(X, 0, 0);

/** Where the porch's three lanterns hang; the halos and the pool of light follow them. */
export const PORCH_LANTERNS = [
  [X - 1.34, 2.06, F + 0.17],
  [X, 2.86, 1.5],
  [X + 1.34, 2.06, F + 0.17],
] as const;

/** Points along the door arch, left springing to right, `out` metres outside it. */
function archLine(steps: number, out = 0): THREE.Vector2[] {
  const radius = (OPEN * OPEN + RISE * RISE) / (2 * RISE);
  const lean = Math.asin(OPEN / radius);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = lean * ((2 * i) / steps - 1);
    return new THREE.Vector2(
      (radius + out) * Math.sin(a),
      SPRING + RISE - radius + (radius + out) * Math.cos(a)
    );
  });
}

/** The gable's outline over the waist: shoulders, a sweep in, and a round top. */
function gableLine(): THREE.Vector2[] {
  const h = porch.half;
  const right = [
    new THREE.Vector2(h, WAIST),
    new THREE.Vector2(h, 3.78),
    ...Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return new THREE.Vector2(h - 0.14 - 0.62 * Math.sin(a), 4.32 - 0.54 * Math.cos(a));
    }),
    ...Array.from({ length: 7 }, (_, i) => {
      const a = 0.27 + (i / 7) * (Math.PI / 2 - 0.27);
      return new THREE.Vector2(0.8 * Math.cos(a), 4.2 + 0.56 * Math.sin(a));
    }),
  ];
  const left = right.map((p) => new THREE.Vector2(-p.x, p.y)).reverse();
  return [...right, new THREE.Vector2(0, 4.76), ...left];
}

const slab = (points: THREE.Vector2[], from: number, to: number) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points), {
    depth: to - from,
    bevelEnabled: false,
  }).translate(0, 0, from);
  g.clearGroups();
  return g;
};

function brickwork(b: PlotGeometry) {
  const { half, back } = porch;
  const body = slab(
    [
      new THREE.Vector2(-half, 0),
      new THREE.Vector2(-OPEN, 0),
      ...archLine(VOUSSOIRS),
      new THREE.Vector2(OPEN, 0),
      new THREE.Vector2(half, 0),
      new THREE.Vector2(half, WAIST),
      new THREE.Vector2(-half, WAIST),
    ],
    back,
    F
  ).applyMatrix4(M);
  layBrick(body);
  // The lamps' light on the brick, down from the canopy (the frontage's wall wash).
  const [p, n, wash] = ['position', 'normal', 'uv1'].map((k) => body.getAttribute(k));
  for (let i = 0; i < p.count; i++)
    if (n.getZ(i) > 0.7) wash.setXY(i, (p.getX(i) - X) / 4.4 + 0.5, p.getY(i) / WAIST);
  b.add(body, HALL_BRICK_TINT.pier);
  b.add(layBrick(slab(gableLine(), back, F).applyMatrix4(M)), HALL_BRICK_TINT.arch);
}

function stonework(t: PlotGeometry) {
  // Voussoirs, long and short, with a keystone.
  const count = VOUSSOIRS;
  const [inner, outer, long] = [
    archLine(count, -0.008),
    archLine(count, 0.24),
    archLine(count, 0.31),
  ];
  for (let i = 0; i < count; i++) {
    const key = i === (count - 1) / 2;
    const top = key || i % 2 === 0 ? long : outer;
    const cut = (a: THREE.Vector2, b: THREE.Vector2, s: number) => a.clone().lerp(b, s);
    t.add(
      slab(
        [
          cut(inner[i], inner[i + 1], 0.03),
          cut(inner[i], inner[i + 1], 0.97),
          cut(top[i], top[i + 1], 0.97).setY(top[i + 1].y + (key ? 0.05 : 0)),
          cut(top[i], top[i + 1], 0.03).setY(top[i].y + (key ? 0.05 : 0)),
        ],
        F - 0.1,
        F + (key ? 0.075 : 0.035)
      ).applyMatrix4(M),
      i % 2 ? BUFF : stone
    );
  }
  const wide = porch.half - OPEN;
  for (const s of [-1, 1]) {
    const at = X + s * (OPEN + wide / 2);
    const mid = (porch.back + F) / 2;
    // Plinth, the impost the arch springs from, and quoins up the outer edge.
    t.box([wide + 0.08, 0.46, F - porch.back + 0.06], [at, 0.23, mid + 0.02], ashlar);
    t.box([wide + 0.05, 0.06, F - porch.back + 0.03], [at, 0.49, mid + 0.015], stone);
    t.box([wide + 0.1, 0.15, F - porch.back + 0.08], [at, SPRING - 0.075, mid + 0.03], stone);
    for (let i = 0, y = 0.56; y < 2; y += 0.32, i++) {
      const w = i % 2 ? 0.17 : 0.27;
      t.box([w, 0.3, 0.1], [X + s * (porch.half - w / 2 + 0.012), y + 0.15, F - 0.032], stone);
    }
  }
  // A string course at the waist, and the coping that follows the gable.
  t.box(
    [2 * porch.half + 0.14, 0.13, F - porch.back + 0.13],
    [X, WAIST + 0.42, (porch.back + F) / 2 + 0.045],
    stone
  );
  const line = gableLine().slice(1, -1);
  const lifted = line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const along = b.clone().sub(a).normalize();
    return new THREE.Vector2(p.x + along.y * 0.09, p.y - along.x * 0.09);
  });
  const coping = slab([...line, ...lifted.reverse()], porch.back - 0.02, F + 0.075);
  t.add(coping.applyMatrix4(M), stone);
}

/** The mill's badge: brass wheat on a dark enamel wheel, as at the coach stop. */
function badge(t: PlotGeometry, X: number, y: number, z: number) {
  const disc = (r: number, deep: number, at: number, colour: string) =>
    t.add(
      new THREE.CylinderGeometry(r, r, deep, 32).rotateX(Math.PI / 2).translate(X, y, at),
      colour
    );
  disc(0.42, 0.05, z + 0.02, stone);
  disc(0.35, 0.05, z + 0.045, '#12352f');
  t.add(new THREE.TorusGeometry(0.345, 0.028, 8, 32).translate(X, y, z + 0.07), brass);
  t.box([0.024, 0.42, 0.03], [X, y - 0.06, z + 0.083], brass);
  const grain = (x: number, up: number, turn: number) =>
    t.add(
      new THREE.OctahedronGeometry(1)
        .scale(0.05, 0.105, 0.045)
        .rotateZ(turn)
        .translate(X + x, y + up, z + 0.085),
      '#f0b85c'
    );
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) grain(s * 0.078, -0.09 + i * 0.1, -s * 0.8);
  grain(0, 0.28, 0);
}

function doorFrame(t: PlotGeometry, lit: PlotGeometry) {
  // Painted lining through the wall, from the hall's face to the porch's back.
  const [from, to] = [-HALL_WALL.half - 0.02, porch.back + 0.02];
  const depth = to - from;
  const side = 1.22 - DOOR;
  for (const s of [-1, 1])
    t.box([side, 2.43, depth], [X + s * (DOOR + side / 2), 1.215, (from + to) / 2], CREAM);
  t.box([2 * DOOR + 0.01, 2.43 - HEAD, depth], [X, (2.43 + HEAD) / 2, (from + to) / 2], CREAM);
  // The transom, and the fanlight in the arch: opal glass behind painted bars.
  const z = porch.back + 0.07;
  t.box([2 * OPEN, 0.2, 0.12], [X, HEAD + 0.12, z], CREAM);
  t.box([2 * OPEN, 0.05, 0.17], [X, HEAD + 0.235, z + 0.015], stone);
  const curve = archLine(14);
  const foot = HEAD + 0.22;
  const glass = [
    new THREE.Vector2(-OPEN, foot),
    ...curve.map((p) => p.clone().setY(Math.max(p.y, foot))),
    new THREE.Vector2(OPEN, foot),
  ];
  lit.add(new THREE.ShapeGeometry(new THREE.Shape(glass)).translate(X, 0, z), stone);
  for (let i = 1; i < 14; i++) {
    const [a, b] = [curve[i - 1], curve[i]];
    if (i > 1)
      t.beam([X + a.x, a.y - 0.03, z + 0.02], [X + b.x, b.y - 0.03, z + 0.02], 0.06, CREAM);
  }
  for (let i = 1; i < 6; i++) {
    const a = (Math.PI * i) / 6;
    // Each bar runs out to the arch.
    const reach = curve.reduce((far, p) => {
      const off = Math.abs(Math.atan2(p.y - foot, p.x) - a);
      return off < 0.13 ? Math.max(far, Math.hypot(p.x, p.y - foot)) : far;
    }, 0.45);
    t.beam(
      [X + 0.16 * Math.cos(a), foot + 0.16 * Math.sin(a), z + 0.02],
      [X + reach * Math.cos(a), foot + reach * Math.sin(a), z + 0.02],
      0.032,
      CREAM
    );
  }
  t.add(
    new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20, 1, false, -Math.PI / 2, Math.PI)
      .rotateX(-Math.PI / 2)
      .translate(X, foot, z + 0.025),
    CREAM
  );
}

function lantern(t: PlotGeometry, lit: PlotGeometry, [x, y, z]: readonly number[], r: number) {
  const h = r * 2.7;
  lit.add(new THREE.CylinderGeometry(r, r * 0.74, h, 6).translate(x, y, z), stone);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3 + Math.PI / 6 - Math.PI / 6;
    const [c, s] = [Math.sin(a + Math.PI / 6), Math.cos(a + Math.PI / 6)];
    t.beam(
      [x + c * r * 0.77, y - h / 2, z + s * r * 0.77],
      [x + c * r * 1.03, y + h / 2, z + s * r * 1.03],
      0.016,
      coal
    );
  }
  t.add(
    new THREE.CylinderGeometry(r * 0.3, r * 1.3, r * 0.75, 6).translate(x, y + h / 2 + r * 0.36, z),
    copper
  );
  t.add(
    new THREE.CylinderGeometry(r * 0.86, r * 0.6, 0.03, 6).translate(x, y - h / 2 - 0.012, z),
    coal
  );
  t.add(new THREE.SphereGeometry(r * 0.24, 8, 6).translate(x, y + h / 2 + r * 0.9, z), brass);
}

function canopyWork(t: PlotGeometry, lit: PlotGeometry) {
  const { half: w, out, under } = canopy;
  const deep = out - F;
  const mid = (out + F) / 2;
  // Boarded underside, a moulded edge, and standing-seam copper over it.
  t.box([2 * w - 0.04, 0.05, deep], [X, under + 0.045, mid], CREAM);
  t.box([2 * w + 0.06, 0.15, 0.06], [X, under + 0.095, out], coal);
  // Its top stands over the roof's seams, whose ends would show from the path as specks.
  t.box([2 * w + 0.12, 0.08, 0.1], [X, under + 0.205, out + 0.01], stone);
  for (const s of [-1, 1]) {
    t.box([0.06, 0.15, deep], [X + s * w, under + 0.095, mid], coal);
    t.box([0.1, 0.08, deep], [X + s * (w + 0.01), under + 0.205, mid], stone);
  }
  const [low, high] = [under + 0.205, under + 0.44];
  const [e, i] = [w + 0.05, w - 0.42];
  const v = (x: number, y: number, z: number) => [X + x, y, z];
  const faces = [
    [v(-e, low, out + 0.05), v(e, low, out + 0.05), v(i, high, F), v(-i, high, F)],
    [v(e, low, out + 0.05), v(e, low, F), v(i, high, F)],
    [v(-e, low, F), v(-e, low, out + 0.05), v(-i, high, F)],
  ];
  const at = faces.flatMap((f) => (f.length === 4 ? [f[0], f[1], f[2], f[0], f[2], f[3]] : f));
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3));
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(at.length * 2), 2));
  roof.computeVertexNormals();
  t.add(roof, copper);
  for (let k = -3; k <= 3; k++) {
    const x = (k / 3.4) * e;
    const top = Math.min(1, i / Math.max(0.001, Math.abs((k / 3.4) * i)));
    t.beam(
      [X + x * 0.985, low + 0.03, out - 0.06],
      [X + (k / 3.4) * i * top, high + 0.012, F + 0.01],
      0.026,
      '#4d8a80'
    );
  }
  // Dagger boards hang from the edge, long and short.
  const teeth = 26;
  for (let k = 0; k < teeth; k++) {
    const drop = k % 2 ? 0.11 : 0.16;
    const x = X + ((k + 0.5) / teeth - 0.5) * 2 * w;
    const board = slab(
      [
        new THREE.Vector2(-0.054, 0.03),
        new THREE.Vector2(-0.054, -drop * 0.6),
        new THREE.Vector2(0, -drop),
        new THREE.Vector2(0.054, -drop * 0.6),
        new THREE.Vector2(0.054, 0.03),
      ],
      out - 0.012,
      out + 0.012
    );
    t.add(board.translate(x, under + 0.02, 0), CREAM);
  }
  // Two cast brackets: a wall plate, an arm, a sweep and a scroll.
  for (const s of [-1, 1]) {
    const x = X + s * 1.34;
    t.box([0.09, 0.86, 0.035], [x, under - 0.42, F + 0.02], coal);
    t.box([0.06, 0.06, deep - 0.08], [x, under - 0.01, mid - 0.03], coal);
    const sweep = Array.from({ length: 9 }, (_, k) => {
      const a = (k / 8) * (Math.PI / 2);
      return [x, under - 0.78 + 0.76 * Math.sin(a), F + 0.9 * (1 - Math.cos(a)) + 0.02] as const;
    });
    for (let k = 1; k < sweep.length; k++) t.beam(sweep[k - 1], sweep[k], 0.05, coal);
    t.add(
      new THREE.TorusGeometry(0.13, 0.02, 6, 18)
        .rotateY(Math.PI / 2)
        .translate(x, under - 0.2, F + 0.18),
      brass
    );
  }
  // The lamp over the doors, on its chain, and one on each pier.
  const [west, middle, east] = PORCH_LANTERNS;
  t.beam(
    [middle[0], under + 0.02, middle[2]],
    [middle[0], middle[1] + 0.27, middle[2]],
    0.018,
    coal
  );
  lantern(t, lit, middle, 0.13);
  for (const at of [west, east]) {
    lantern(t, lit, at, 0.09);
    t.box([0.1, 0.22, 0.03], [at[0], at[1] + 0.06, F + 0.014], coal);
    t.beam([at[0], at[1] + 0.21, F + 0.02], [at[0], at[1] + 0.21, at[2]], 0.022, coal);
  }
}

/** With the year on (E17) the tubs' plants are drawn with the other beds, which wither and sprout. */
const kept: (() => void)[] = [];
const IN_SCENE = new THREE.Matrix4().makeTranslation(0, 0, FRONT_DOOR.wallZ);
/** The whole plant dies back towards its foot: in winter a low dry mound is left in the tub. */
function rootAt(plant: THREE.BufferGeometry, foot: readonly [number, number, number]) {
  const root = new Float32Array(plant.getAttribute('position').count * 3);
  for (let i = 0; i < root.length; i++) root[i] = foot[i % 3];
  return plant.setAttribute('seasonRoot', new THREE.BufferAttribute(root, 3));
}

/** Half barrels full of flowers. */
function tubs(t: PlotGeometry) {
  kept.splice(0).forEach((release) => release());
  const ground = EXTERIOR_LAYERS.ground;
  ENTRANCE_TUBS.forEach(([x, z], tub) => {
    const depth = z - FRONT_DOOR.wallZ;
    const [top, foot, high] = [TUB_RADIUS, TUB_RADIUS * 0.84, 0.48];
    t.add(
      new THREE.CylinderGeometry(top, foot, high, 16).translate(x, ground + high / 2, depth),
      OAK
    );
    for (const f of [0.17, 0.8])
      t.add(
        new THREE.CylinderGeometry(
          foot + (top - foot) * (f + 0.05) + 0.009,
          foot + (top - foot) * (f - 0.05) + 0.009,
          high * 0.1,
          16,
          1,
          true
        ).translate(x, ground + high * f, depth),
        coal
      );
    t.add(
      new THREE.CylinderGeometry(top - 0.035, top - 0.035, 0.012, 16).translate(
        x,
        ground + high + 0.002,
        depth
      ),
      '#3a2c20'
    );
    // Shade at the heart of the plant, so that nobody sees through it. Added last: see below.
    t.add(
      new THREE.IcosahedronGeometry(1, 1)
        .scale(0.31, 0.27, 0.31)
        .translate(x, ground + high + 0.02, depth),
      '#24442a'
    );
    const m = new HouseMesh();
    const mound = (u: number, v: number) => {
      const a = u * Math.PI * 2,
        lean = v * 1.72;
      const wild = 1 + 0.16 * Math.sin(a * 3 + tub * 2) + 0.09 * Math.sin(a * 7 + tub);
      const [out, up] = [Math.sin(lean) * 0.4 * wild, Math.cos(lean) * 0.34 * wild];
      return [
        [x + Math.cos(a) * out, ground + high + 0.03 + up, depth + Math.sin(a) * out],
        [Math.cos(a) * Math.sin(lean), Math.cos(lean) + 0.25, Math.sin(a) * Math.sin(lean)],
      ] as const;
    };
    planting(
      m,
      {
        leaves: 190,
        blooms: 74,
        colours: tub
          ? ['#e9a0ae', '#f4ece2', '#c93f4d', '#b86bb0']
          : ['#f4ece2', '#d8576a', '#8a6cc0', '#e9a0ae'],
        seed: 40 + tub * 17,
        leaf: 0.13,
        bloom: 0.085,
      },
      mound
    );
    const plants = m.finish(new THREE.Matrix4());
    if (!plants) return;
    if (!SEASONS) {
      t.parts.push(plants);
      return;
    }
    const heart = t.parts.pop()!;
    const each = heart.getAttribute('position').count;
    heart.setIndex(Array.from({ length: each }, (_, k) => k));
    kept.push(
      keepPlantedBed(rootAt(mergeGeometries([heart, plants]), [x, ground + high, depth]), IN_SCENE)
    );
  });
}

/** An oak bench with cast ends, its back to the hall. */
function bench(t: PlotGeometry) {
  const { x, z, half } = ENTRANCE_BENCH;
  const [ground, depth] = [EXTERIOR_LAYERS.ground, z - FRONT_DOOR.wallZ];
  const put = (size: [number, number, number], dx: number, y: number, dz: number, c: string) =>
    t.box(size, [x + dx, ground + y, depth + dz], c);
  for (const dz of [-0.16, -0.05, 0.06, 0.17]) put([2 * half, 0.035, 0.095], 0, 0.46, dz, OAK);
  for (const y of [0.62, 0.74, 0.86]) put([2 * half, 0.09, 0.03], 0, y, -0.25, OAK);
  for (const dx of [-half + 0.12, 0, half - 0.12]) {
    put([0.05, 0.44, 0.05], dx, 0.22, 0.17, coal);
    put([0.05, 0.92, 0.05], dx, 0.46, -0.28, coal);
    put([0.05, 0.05, 0.46], dx, 0.42, -0.05, coal);
    if (dx) put([0.06, 0.045, 0.5], dx, 0.68, -0.03, coal);
    if (dx) put([0.045, 0.24, 0.045], dx, 0.56, 0.18, coal);
  }
}

/** A coir mat before the doors, let in all but flush: 4 mm, no lip for a wheel. */
function mat(t: PlotGeometry) {
  const z = (porch.back + canopy.out) / 2 + 0.08;
  t.box([1.62, 0.012, 0.92], [X, -0.004, z], coal);
  t.box([1.54, 0.012, 0.84], [X, -0.002, z], COIR);
}

/** Everything of the way in that the frontage draws. */
export function addFrontPorch(b: PlotGeometry, t: PlotGeometry, lit: PlotGeometry): void {
  brickwork(b);
  stonework(t);
  badge(t, X, 4.2, F);
  // The same badge, small, on the gate post the path goes by: stop, gate, door.
  const small = new THREE.Matrix4()
    .makeTranslation(GATE_POST.x, GATE_POST.y, GATE_POST.z - FRONT_DOOR.wallZ)
    .scale(new THREE.Vector3(0.45, 0.45, 0.45));
  const start = t.parts.length;
  badge(t, 0, 0, 0);
  t.parts.slice(start).forEach((part) => part.applyMatrix4(small));
  doorFrame(t, lit);
  canopyWork(t, lit);
  tubs(t);
  bench(t);
  mat(t);
}
