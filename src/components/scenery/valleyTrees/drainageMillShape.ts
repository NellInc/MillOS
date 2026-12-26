/**
 * The drainage mill on the canal's west bank (art entry E2): a small tarred
 * smock mill of the kind that still stands in the fens. Its sails turn a scoop
 * wheel, and the wheel lifts the meadow drain's water up towards the canal.
 *
 * Three pieces, because three things move: the standing mill, the four sails
 * and the wheel. Everything is measured in metres from the middle of the mill
 * at ground level. Colour is per vertex; every shape is flat faced, and every
 * solid is closed or has its open side against another solid.
 */

import * as THREE from 'three';
import { DRAINAGE_MILL, octagonSide as side } from '../../../constants/drainageMill';
import { lawnDrawnAt } from '../../terrain/meadowColour';
import { stream } from './sprayPixels';

type Point = readonly [number, number, number];
/** Grass is lit as the ground it stands on. */
const UP: Point = [0, 1, 0];

const C = {
  tar: ['#4c4741', '#443f3b', '#55504a', '#48443f', '#5d5851'],
  white: ['#dcd8cb', '#d2cdbe', '#e4e0d4', '#c9c5b6'],
  brick: ['#774f42', '#6a443b', '#805848', '#604038', '#876150', '#715346'],
  mortar: '#9a917f',
  coping: '#8c857a',
  oak: ['#8b7862', '#7a6a57', '#978570'],
  iron: '#3b3e3f',
  cloth: ['#8f6b4e', '#87644a', '#977557'],
  door: ['#557063', '#4d6759', '#5d7a6b'],
  glass: '#2c3a40',
  lead: '#77797a',
  mud: '#5b4d3c',
  flag: ['#9a9284', '#8d867a', '#a49c8d'],
  reed: ['#56693a', '#61723f', '#6d7644', '#4b5f33'],
  mace: '#6b4a30',
};

/** Flat-faced triangles with a colour each, under one moving frame. */
class Joinery {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly tints = new Map<string, THREE.Color>();
  readonly at = new THREE.Matrix4();
  private readonly random: () => number;
  constructor(seed: number) {
    this.random = stream(seed);
  }

  roll(from = 0, to = 1) {
    return from + (to - from) * this.random();
  }
  /** One of a list of colours, or the colour itself, a touch lighter or darker. */
  tint(of: string | readonly string[], swing = 0.06): THREE.Color {
    const name = typeof of === 'string' ? of : of[Math.floor(this.random() * of.length)];
    let base = this.tints.get(name);
    if (!base) this.tints.set(name, (base = new THREE.Color(name)));
    return base.clone().multiplyScalar(1 + this.roll(-swing, swing));
  }

  /** Corners in order, anticlockwise from outside. `lit` is a normal of its own, for grass. */
  face(corners: readonly Point[], color: THREE.Color, lit?: Point) {
    const p = corners.map((c) => new THREE.Vector3(...c).applyMatrix4(this.at));
    for (let i = 1; i + 1 < p.length; i++) {
      const n = new THREE.Vector3()
        .subVectors(p[i], p[0])
        .cross(new THREE.Vector3().subVectors(p[i + 1], p[0]));
      if (n.lengthSq() < 1e-14) continue;
      n.normalize();
      for (const v of [p[0], p[i], p[i + 1]]) {
        this.position.push(v.x, v.y, v.z);
        this.normal.push(...(lit ?? [n.x, n.y, n.z]));
        this.color.push(color.r, color.g, color.b);
      }
    }
  }

  /** Rows of points joined into one smooth skin: earth, which has no edges to it. */
  skin(
    rows: readonly (readonly Point[])[],
    paint: readonly (readonly THREE.Color[])[],
    flip = false
  ) {
    const wide = rows[0].length;
    const v = rows.map((row) => row.map((c) => new THREE.Vector3(...c).applyMatrix4(this.at)));
    const near = (n: number, most: number) => Math.min(most, Math.max(0, n));
    const normals = v.map((row, i) =>
      row.map((_, k) => {
        const along = v[near(i + 1, rows.length - 1)][k]
          .clone()
          .sub(v[near(i - 1, rows.length - 1)][k]);
        const across = row[near(k + 1, wide - 1)].clone().sub(row[near(k - 1, wide - 1)]);
        return along
          .cross(across)
          .normalize()
          .multiplyScalar(flip ? -1 : 1);
      })
    );
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k + 1 < wide; k++) {
        const quad = [
          [i, k],
          [i + 1, k],
          [i + 1, k + 1],
          [i, k + 1],
        ];
        if (flip) quad.reverse();
        for (const c of [0, 1, 2, 0, 2, 3]) {
          const [a, b] = quad[c];
          this.position.push(...v[a][b].toArray());
          this.normal.push(...normals[a][b].toArray());
          this.color.push(...paint[a][b].toArray());
        }
      }
  }

  /** A solid between two four-cornered ends listed the same way round (b seen from outside). */
  bar(a: readonly Point[], b: readonly Point[], color: THREE.Color, ends = true) {
    const n = a.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.face([a[i], a[j], b[j], b[i]], color);
    }
    if (!ends) return;
    this.face(b, color);
    this.face([...a].reverse(), color);
  }

  box(size: Point, middle: Point, color: THREE.Color) {
    const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const [x, y, z] = middle;
    const ring = (at: number): Point[] => [
      [x - w, at, z + d],
      [x + w, at, z + d],
      [x + w, at, z - d],
      [x - w, at, z - d],
    ];
    this.bar(ring(y - h), ring(y + h), color);
  }

  /** A round or square stick from one point to another. */
  stick(from: Point, to: Point, radius: number, color: THREE.Color, sides = 4, end = radius) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const along = new THREE.Vector3().subVectors(b, a).normalize();
    const side = new THREE.Vector3(0, 1, 0);
    if (Math.abs(along.y) > 0.9) side.set(0, 0, 1);
    side.cross(along).normalize();
    const up = new THREE.Vector3().crossVectors(along, side);
    const ring = (c: THREE.Vector3, r: number) =>
      Array.from({ length: sides }, (_, i): Point => {
        const t = ((i + 0.5) / sides) * Math.PI * 2;
        const k = sides === 4 ? Math.SQRT2 * r : r;
        return [
          c.x + k * (Math.cos(t) * side.x + Math.sin(t) * up.x),
          c.y + k * (Math.cos(t) * side.y + Math.sin(t) * up.y),
          c.z + k * (Math.cos(t) * side.z + Math.sin(t) * up.z),
        ];
      });
    this.bar(ring(a, radius), ring(b, end), color);
  }

  finish(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = name;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const EIGHTH = Math.PI / 4;
/** Half the width across the flats of the boarded body at a height. */
export function millFlat(y: number) {
  const { base, baseTop, curb, curbY } = DRAINAGE_MILL;
  return THREE.MathUtils.lerp(base - 0.08, curb, (y - baseTop) / (curbY - baseTop));
}

/** The eight sides in turn: in each, +x is out through the side's middle and +z along it. */
function eachSide(j: Joinery, draw: (n: number) => void) {
  for (let n = 0; n < 8; n++) {
    j.at.makeRotationY(-n * EIGHTH);
    draw(n);
  }
  j.at.identity();
}

function brickBase(j: Joinery) {
  const { base, baseTop } = DRAINAGE_MILL;
  const course = 0.078,
    brick = 0.232,
    gap = 0.011;
  eachSide(j, () => {
    const half = side(base);
    const mortar = j.tint(C.mortar);
    j.face(
      [
        [base, -0.1, half],
        [base, -0.1, -half],
        [base, baseTop, -half],
        [base, baseTop, half],
      ],
      mortar
    );
    const proud = base + 0.008;
    for (let row = 0; row * course < baseTop - 0.02; row++) {
      const y0 = row * course + gap / 2 - 0.02,
        y1 = y0 + course - gap;
      // Green and dark at the foot, where the wet meadow gets into the brick.
      const damp = 1 - Math.max(0, 1 - y0 / 0.4) * 0.4;
      for (let z = -half - (row % 2 ? brick / 2 : 0); z < half; z += brick) {
        const a = Math.max(-half, z + gap / 2),
          b = Math.min(half, z + brick - gap / 2);
        if (b - a < 0.03) continue;
        const c = j.tint(C.brick, 0.1).multiplyScalar(damp);
        if (damp < 1) c.g *= 1 + (1 - damp) * 0.35;
        j.face(
          [
            [proud, y0, b],
            [proud, y0, a],
            [proud, y1, a],
            [proud, y1, b],
          ],
          c
        );
      }
    }
    // A sloping tarred sill throws the rain clear of the brick.
    const out = base + 0.07,
      s0 = side(out),
      top = baseTop + 0.1,
      inner = millFlat(top);
    const sill = j.tint(C.tar);
    j.face(
      [
        [out, baseTop, s0],
        [out, baseTop, -s0],
        [inner, top, -side(inner)],
        [inner, top, side(inner)],
      ],
      sill
    );
    j.face(
      [
        [base - 0.1, baseTop, side(base - 0.1)],
        [base - 0.1, baseTop, -side(base - 0.1)],
        [out, baseTop, -s0],
        [out, baseTop, s0],
      ],
      sill
    );
  });
}

function boardedBody(j: Joinery) {
  const { baseTop, curbY } = DRAINAGE_MILL;
  const rows = 27,
    first = baseTop + 0.06,
    lap = (curbY - first) / rows;
  eachSide(j, (n) => {
    for (let row = 0; row < rows; row++) {
      const y0 = first + row * lap,
        y1 = y0 + lap;
      const foot = millFlat(y0) + 0.028,
        head = millFlat(y1) + 0.002;
      const a = side(foot),
        b = side(head);
      // Boards are cut to length: one butt joint on most sides, never in line.
      const cut = j.roll(-0.75, 0.75);
      const weather = n === 1 || n === 2 ? 1.12 : 1;
      for (const [p, q] of [
        [-1, cut],
        [cut, 1],
      ] as const) {
        const c = j.tint(C.tar, 0.09).multiplyScalar(weather);
        j.face(
          [
            [foot, y0, q * a],
            [foot, y0, p * a],
            [head, y1, p * b],
            [head, y1, q * b],
          ],
          c
        );
      }
      const dark = j.tint('#24211f');
      j.face(
        [
          [foot - 0.03, y0, a],
          [foot - 0.03, y0, -a],
          [foot, y0, -a],
          [foot, y0, a],
        ],
        dark
      );
    }
  });
  // Cant posts: a covering board up each of the eight corners.
  for (let n = 0; n < 8; n++) {
    j.at.makeRotationY(-(n + 0.5) * EIGHTH);
    const corner = (y: number) => (millFlat(y) + 0.028) / Math.cos(EIGHTH / 2);
    const c = j.tint(C.tar, 0.04).multiplyScalar(1.18);
    const y0 = first - 0.02,
      y1 = curbY;
    const [r0, r1] = [corner(y0) + 0.012, corner(y1) + 0.012];
    const w = 0.085,
      back = 0.05;
    j.face(
      [
        [r0, y0, 0],
        [r0 - back, y0, -w],
        [r1 - back, y1, -w],
        [r1, y1, 0],
      ],
      c
    );
    j.face(
      [
        [r0 - back, y0, w],
        [r0, y0, 0],
        [r1, y1, 0],
        [r1 - back, y1, w],
      ],
      c
    );
  }
  j.at.identity();
}

/** The door faces the canal; flagstones lead to it from the walk. */
function door(j: Joinery) {
  const out = DRAINAGE_MILL.base + 0.1,
    y0 = 0.22,
    y1 = 2.2,
    half = 0.44;
  const white = () => j.tint(C.white, 0.04);
  const inner = millFlat(y1) - 0.1;
  // Cheeks and lead flat of the little box the door stands in.
  for (const s of [-1, 1]) {
    const z = s * (half + 0.09);
    const cheek: Point[] = [
      [out, y0 - 0.25, z],
      [inner, y0 - 0.25, z],
      [inner, y1 + 0.1, z],
      [out, y1 + 0.1, z],
    ];
    j.face(s > 0 ? [...cheek].reverse() : cheek, j.tint(C.tar));
  }
  j.box(
    [out - inner + 0.12, 0.035, 2 * half + 0.34],
    [(out + inner) / 2 + 0.04, y1 + 0.13, 0],
    j.tint(C.lead)
  );
  j.box([0.07, 0.1, 2 * half + 0.24], [out, y1 + 0.06, 0], white());
  for (const s of [-1, 1])
    j.box([0.07, y1 - y0, 0.09], [out, (y0 + y1) / 2, s * (half + 0.045)], white());
  // Ledged planks, in two leaves so the miller can lean on the lower one.
  const planks = 6,
    w = (2 * half) / planks;
  for (const [a, b] of [
    [y0 + 0.02, 1.16],
    [1.18, y1],
  ])
    for (let i = 0; i < planks; i++)
      j.box(
        [0.03, b - a, w - 0.008],
        [out - 0.01, (a + b) / 2, -half + (i + 0.5) * w],
        j.tint(C.door, 0.07)
      );
  for (const y of [0.45, 0.95, 1.36, 1.98]) {
    j.box([0.012, 0.045, 0.62], [out + 0.012, y, half - 0.33], j.tint(C.iron));
  }
  j.box([0.03, 0.12, 0.03], [out + 0.025, 1.05, -half + 0.09], j.tint(C.iron));
  // Two worn stone steps.
  j.box([0.42, 0.26, 1.24], [out + 0.18, 0.09, 0], j.tint(C.flag));
  j.box([0.36, 0.13, 1.5], [out + 0.52, 0.045, 0], j.tint(C.flag));
  for (let i = 0; i < 6; i++) {
    const x = 3.25 + i * 0.78,
      z = Math.sin(i * 1.9) * 0.12,
      a = j.roll(-0.12, 0.12);
    j.at.makeRotationY(a).setPosition(x, 0, z);
    j.box(
      [0.6 + j.roll(-0.06, 0.08), 0.07, 0.74 + j.roll(-0.1, 0.1)],
      [0, 0.005, 0],
      j.tint(C.flag, 0.1)
    );
  }
  j.at.identity();
}

/** A four-paned window in a white frame, upright in the leaning wall. */
function window(j: Joinery, sideNumber: number, y: number) {
  j.at.makeRotationY(-sideNumber * EIGHTH);
  const w = 0.3,
    h = 0.38,
    x = millFlat(y - h) + 0.05,
    inner = millFlat(y + h) - 0.05;
  j.box(
    [x - inner, 0.035, 2 * w + 0.24],
    [(x + inner) / 2 + 0.03, y + h + 0.075, 0],
    j.tint(C.lead)
  );
  j.box(
    [x - inner + 0.06, 0.05, 2 * w + 0.2],
    [(x + inner) / 2 + 0.03, y - h - 0.05, 0],
    j.tint(C.white)
  );
  j.box([x - inner, 2 * h, 2 * w], [(x + inner) / 2 - 0.03, y, 0], j.tint(C.glass, 0.02));
  for (const s of [-1, 1]) {
    j.box(
      [x - inner, 2 * h + 0.06, 0.07],
      [(x + inner) / 2, y, s * (w + 0.02)],
      j.tint(C.white, 0.03)
    );
    j.box([0.06, 0.06, 2 * w], [x - 0.03, y + s * h, 0], j.tint(C.white, 0.03));
  }
  j.box([0.045, 2 * h, 0.028], [x - 0.03, y, 0], j.tint(C.white, 0.03));
  j.box([0.045, 0.028, 2 * w], [x - 0.03, y + 0.05, 0], j.tint(C.white, 0.03));
  j.at.identity();
}

/** The cap: a boat turned upside down on the tower, and the tail that turns it to the wind. */
function cap(j: Joinery) {
  const { capYaw, curbY, hub } = DRAINAGE_MILL;
  j.at.makeRotationY(-capYaw);
  // The skirt of upright boards that hides the curb.
  const boards = 44;
  for (let i = 0; i < boards; i++) {
    const a0 = (i / boards) * Math.PI * 2,
      a1 = ((i + 0.93) / boards) * Math.PI * 2;
    const r0 = 1.53,
      r1 = 1.44,
      y0 = curbY - 0.26 - (i % 2) * 0.012,
      y1 = curbY + 0.16;
    const on = (r: number, a: number, y: number): Point => [r * Math.cos(a), y, -r * Math.sin(a)];
    const c = j.tint(C.white, 0.05);
    j.face([on(r0, a0, y0), on(r0, a1, y0), on(r1, a1, y1), on(r1, a0, y1)], c);
    j.face([on(r0 - 0.03, a1, y0), on(r0, a1, y0), on(r0, a0, y0), on(r0 - 0.03, a0, y0)], c);
  }
  // Its underside, closed against the boarding.
  j.face(
    Array.from({ length: 16 }, (_, i): Point => {
      const a = (-i / 16) * Math.PI * 2;
      return [1.5 * Math.cos(a), curbY - 0.24, -1.5 * Math.sin(a)];
    }),
    j.tint('#2c2925')
  );
  const eave = curbY + 0.1;
  // Along the hull from the stern to the breast: half width and height of the ridge.
  const hull = [
    [-2.02, 0.5, 0.72],
    [-1.72, 0.98, 1.02],
    [-1.2, 1.32, 1.27],
    [-0.5, 1.5, 1.44],
    [0.3, 1.52, 1.5],
    [1.0, 1.42, 1.48],
    [1.62, 1.22, 1.38],
  ] as const;
  // Its floor: the eaves' own outline, boarded across underneath.
  const eaves = hull.map(([x, w]): Point => [x, eave + 0.005, w]);
  for (let n = 0; n + 1 < eaves.length; n++) {
    const [a, b] = [eaves[n], eaves[n + 1]];
    j.face([a, [a[0], a[1], -a[2]], [b[0], b[1], -b[2]], b], j.tint('#6f6a5e'));
  }
  const strakes = 8;
  const skin = (n: number, s: number, lift = 0): Point => {
    const [x, w, h] = hull[n];
    // Flat bilge at the eave, close to upright, then rounding over to the keel.
    const t = (s / strakes) * (Math.PI / 2);
    return [x, eave + h * Math.sin(t) ** 1.15 + lift, (w + lift) * Math.cos(t) ** 0.72];
  };
  for (const s of [-1, 1])
    for (let k = 0; k < strakes; k++)
      for (let n = 0; n + 1 < hull.length; n++) {
        const flip = ([x, y, z]: Point): Point => [x, y, s * z];
        const c = j.tint(C.white, 0.06);
        const lap = 0.02;
        const quad = [skin(n, k, lap), skin(n + 1, k, lap), skin(n + 1, k + 1), skin(n, k + 1)].map(
          flip
        );
        j.face(s > 0 ? quad : quad.reverse(), c);
        const under = [skin(n, k), skin(n + 1, k), skin(n + 1, k, lap), skin(n, k, lap)].map(flip);
        j.face(s > 0 ? under : under.reverse(), j.tint('#8d897d'));
      }
  // Breast and stern, boarded upright.
  for (const [n, sign] of [
    [hull.length - 1, 1],
    [0, -1],
  ] as const) {
    const [x, w, h] = hull[n];
    const edge = Array.from({ length: strakes + 1 }, (_, k) => skin(n, k, 0));
    const heightAt = (z: number) => {
      for (let k = 0; k < strakes; k++)
        if (Math.abs(z) >= edge[k + 1][2]) {
          const [a, b] = [edge[k], edge[k + 1]];
          return a[1] + ((a[2] - Math.abs(z)) / Math.max(1e-6, a[2] - b[2])) * (b[1] - a[1]);
        }
      return eave + h;
    };
    const count = Math.round((2 * w) / 0.17);
    for (let i = 0; i < count; i++) {
      const z0 = -w + (i / count) * 2 * w,
        z1 = -w + ((i + 0.95) / count) * 2 * w;
      const board: Point[] = [
        [x, eave, z1],
        [x, eave, z0],
        [x, heightAt(z0), z0],
        [x, heightAt(z1), z1],
      ];
      j.face(sign > 0 ? board : [...board].reverse(), j.tint(C.white, 0.05));
    }
    // A dark lining close behind, so the joints between boards read as joints.
    const lining = [
      ...edge.map(([, y, z]): Point => [x - sign * 0.02, y, sign * z]),
      ...edge.map(([, y, z]): Point => [x - sign * 0.02, y, -sign * z]).reverse(),
    ];
    j.face(lining.reverse(), j.tint('#3a3733'));
  }
  // Ridge board and ball.
  for (let n = 0; n + 1 < hull.length; n++)
    j.stick(
      [hull[n][0], eave + hull[n][2] + 0.02, 0],
      [hull[n + 1][0], eave + hull[n + 1][2] + 0.02, 0],
      0.045,
      j.tint(C.white)
    );
  j.stick([-1.9, eave + 0.78, 0], [-1.9, eave + 1.32, 0], 0.03, j.tint(C.white), 6, 0.014);
  j.stick([-1.9, eave + 1.2, 0], [-1.9, eave + 1.34, 0], 0.075, j.tint(C.white), 6);
  // Weather beam, storm hatch and the iron neck of the windshaft.
  const rise = Math.tan(hub.rise);
  j.box([0.26, 0.3, 2.72], [1.7, eave + 0.18, 0], j.tint(C.oak));
  j.box([0.05, 0.5, 0.52], [1.65, eave + 0.95, 0], j.tint(C.door));
  j.stick(
    [1.0, hub.y - (hub.out - 1.0) * rise, 0],
    [hub.out - 0.12, hub.y - 0.12 * rise, 0],
    0.12,
    j.tint(C.iron),
    8
  );
  // Tail pole and its braces, down to where one person can push.
  const foot: Point = [-3.75, 1.02, 0],
    knee: Point = [-2.35, 4.72, 0];
  j.stick([-1.2, eave + 0.35, 0], foot, 0.085, j.tint(C.oak));
  for (const s of [-1, 1]) {
    j.stick([-0.1, eave + 0.08, s * 1.4], [-0.1, eave + 0.08, s * 2.16], 0.07, j.tint(C.oak));
    j.stick([-0.1, eave + 0.08, s * 2.1], [-3.42, 1.98, s * 0.08], 0.05, j.tint(C.oak));
    j.stick(
      [-1.35, eave + 0.08, s * 1.3],
      [knee[0] - 0.42, knee[1] - 1.12, s * 0.06],
      0.045,
      j.tint(C.oak)
    );
  }
  // The winch at its foot, and the post its chain is hitched to.
  j.stick([-3.62, 1.36, -0.32], [-3.62, 1.36, 0.32], 0.055, j.tint(C.oak), 6);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    j.stick(
      [-3.62 - Math.cos(a) * 0.36, 1.36 - Math.sin(a) * 0.36, 0.3],
      [-3.62 + Math.cos(a) * 0.36, 1.36 + Math.sin(a) * 0.36, 0.3],
      0.018,
      j.tint(C.oak)
    );
  }
  j.stick([-4.3, -0.1, 0.1], [-4.3, 0.62, 0.1], 0.08, j.tint(C.oak), 6);
  j.stick([-3.62, 1.33, 0.05], [-4.3, 0.5, 0.1], 0.014, j.tint(C.iron));
  j.at.identity();
}

/** The brick race the wheel turns in and the culvert it empties into. */
function race(j: Joinery) {
  const { race: r, wheel, base, drain } = DRAINAGE_MILL;
  const course = 0.078;
  const wall = (x0: number, x1: number, z: number, out: number, top: number = r.top) => {
    // Outer face in brick, inner face plain and wet, stone on top.
    const face = z + (out * r.wall) / 2,
      inner = z - (out * r.wall) / 2;
    const plain = (at: number, sign: number, c: THREE.Color) => {
      const q: Point[] = [
        [x0, -0.1, at],
        [x1, -0.1, at],
        [x1, top, at],
        [x0, top, at],
      ];
      j.face(sign > 0 ? q : [...q].reverse(), c);
    };
    plain(face, out, j.tint(C.mortar));
    plain(inner, -out, j.tint('#4d4638'));
    for (let row = 0; row * course < top - 0.04; row++)
      for (let x = x0 - (row % 2 ? 0.116 : 0); x < x1; x += 0.232) {
        const a = Math.max(x0, x + 0.006),
          b = Math.min(x1, x + 0.226);
        if (b - a < 0.03) continue;
        const y0 = row * course + 0.005,
          y1 = y0 + course - 0.011,
          at = face + out * 0.008;
        const q: Point[] = [
          [a, y0, at],
          [b, y0, at],
          [b, y1, at],
          [a, y1, at],
        ];
        const c = j.tint(C.brick, 0.1).multiplyScalar(0.72 + Math.min(0.28, y0));
        c.g *= 1.08;
        j.face(out > 0 ? q : q.reverse(), c);
      }
    for (let x = x0 - 0.03; x < x1; x += 0.62)
      j.box(
        [Math.min(0.605, x1 + 0.03 - x), 0.07, r.wall + 0.07],
        [x + Math.min(0.605, x1 + 0.03 - x) / 2, top + 0.03, z],
        j.tint(C.coping, 0.1)
      );
  };
  const north = wheel.z + r.half + r.wall / 2,
    south = wheel.z - r.half - r.wall / 2;
  // Low where the wheel dips in the drain, so that its water shows from the lane; a stone
  // ends the high wall, which holds the lifted water in.
  const low = drain.water + 0.015,
    lift = -0.35;
  wall(r.west, lift, north, 1, low);
  wall(lift, r.east, north, 1);
  j.box(
    [0.3, r.top + 0.1, r.wall + 0.05],
    [lift + 0.13, r.top / 2 - 0.05, north],
    j.tint(C.coping)
  );
  // The mill's own base carries the wheel's inner bearing; the wall stops either side of it.
  const stop = side(base) + 0.1;
  wall(r.west, -stop, south, -1);
  wall(stop, r.east, south, -1);
  j.face(
    [
      [-stop, -0.1, south + r.wall / 2],
      [stop, -0.1, south + r.wall / 2],
      [stop, r.top + 0.06, south + r.wall / 2],
      [-stop, r.top + 0.06, south + r.wall / 2],
    ],
    j.tint('#5d4a3c')
  );
  j.face(
    [
      [-stop, r.top + 0.06, south + r.wall / 2],
      [stop, r.top + 0.06, south + r.wall / 2],
      [stop, r.top + 0.06, base - 0.1],
      [-stop, r.top + 0.06, base - 0.1],
    ],
    j.tint(C.coping)
  );
  // Culvert head: an arch of brick on edge over a dark mouth, under a stone cap.
  const x = r.east,
    headHalf = r.half + r.wall + 0.16,
    headTop = 1.02,
    z = wheel.z;
  j.box([0.36, headTop + 0.1, 2 * headHalf], [x + 0.2, (headTop - 0.1) / 2, z], j.tint(C.mortar));
  for (let row = 0; row * course < headTop - 0.03; row++)
    for (let b = -headHalf - (row % 2 ? 0.116 : 0); b < headHalf; b += 0.232) {
      const p = Math.max(-headHalf, b + 0.006),
        q = Math.min(headHalf, b + 0.226),
        y0 = row * course + 0.005,
        y1 = y0 + 0.067;
      if (q - p < 0.03) continue;
      const mid = (p + q) / 2;
      const c = j.tint(C.brick, 0.1);
      for (const [face, sign] of [
        [x + 0.012, -1],
        [x + 0.388, 1],
      ] as const) {
        if (sign < 0 && Math.hypot(mid, Math.max(0, y0 - 0.42)) < r.half + 0.05) continue;
        const board: Point[] = [
          [face, y0, z + q],
          [face, y0, z + p],
          [face, y1, z + p],
          [face, y1, z + q],
        ];
        j.face(sign > 0 ? board : board.reverse(), c);
      }
    }
  // The head's two short ends, a header to each course.
  for (let row = 0; row * course < headTop - 0.03; row++)
    for (const s of [-1, 1])
      for (const [a, b] of row % 2
        ? [[0.03, 0.37]]
        : [
            [0.03, 0.19],
            [0.202, 0.37],
          ]) {
        const y0 = row * course + 0.005,
          at = z + s * (headHalf + 0.008);
        const q: Point[] = [
          [x + a, y0, at],
          [x + b, y0, at],
          [x + b, y0 + 0.067, at],
          [x + a, y0 + 0.067, at],
        ];
        j.face(s > 0 ? q : q.reverse(), j.tint(C.brick, 0.1));
      }
  const arch = 9;
  const mouth: Point[] = [
    [x + 0.006, 0, z - r.half],
    [x + 0.006, 0.42, z - r.half],
  ];
  for (let i = 0; i <= arch; i++) {
    const a = Math.PI - (i / arch) * Math.PI;
    mouth.push([x + 0.006, 0.42 + Math.sin(a) * r.half, z + Math.cos(a) * r.half]);
  }
  mouth.push([x + 0.006, 0, z + r.half]);
  j.face(mouth.reverse(), j.tint('#141716', 0));
  for (let i = 0; i < arch; i++) {
    const a0 = Math.PI - ((i + 0.06) / arch) * Math.PI,
      a1 = Math.PI - ((i + 0.94) / arch) * Math.PI;
    const on = (q: number, a: number): Point => [
      x - 0.012,
      0.42 + Math.sin(a) * q,
      z + Math.cos(a) * q,
    ];
    j.face(
      [on(r.half, a1), on(r.half, a0), on(r.half + 0.2, a0), on(r.half + 0.2, a1)].reverse(),
      j.tint(C.brick, 0.12)
    );
  }
  j.box([0.5, 0.09, 2 * headHalf + 0.12], [x + 0.2, headTop + 0.04, z], j.tint(C.coping));
  // Bearing post and the guard of tarred boards over the wheel.
  j.box([0.16, 0.62, 0.16], [0, r.top + 0.33, north], j.tint(C.oak));
  j.stick([0, wheel.y, base - 0.4], [0, wheel.y, north + 0.12], 0.06, j.tint(C.iron), 8);
  const guard = 13,
    rim = wheel.radius + 0.12,
    hw = wheel.width / 2 + 0.07;
  const at = (i: number, q: number, w: number): Point => {
    const a = THREE.MathUtils.lerp(0.12, Math.PI - 0.12, i / guard);
    return [Math.cos(a) * q, wheel.y + Math.sin(a) * q, wheel.z + w];
  };
  for (let i = 0; i < guard; i++) {
    const e = i + 0.95;
    j.bar(
      [at(i, rim, hw), at(i, rim, -hw), at(e, rim, -hw), at(e, rim, hw)],
      [
        at(i, rim + 0.03, hw),
        at(i, rim + 0.03, -hw),
        at(e, rim + 0.03, -hw),
        at(e, rim + 0.03, hw),
      ],
      j.tint(C.tar, 0.1)
    );
  }
  for (const s of [-1, 1])
    for (const [i, p] of [
      [0, 1],
      [guard, -1],
    ] as const) {
      const top = at(i, rim - 0.02, s * hw);
      j.stick(
        [p * (rim + 0.02), p < 0 && s > 0 ? low : r.top, wheel.z + s * (hw + 0.02)],
        [top[0], top[1] + 0.05, top[2] + s * 0.02],
        0.035,
        j.tint(C.oak)
      );
    }
}

/** The drain: low turf banks either side of its water, thick with grass and reeds. */
function banks(j: Joinery) {
  const { wheel, race: r, drain } = DRAINAGE_MILL;
  const steps = 36;
  for (const s of [-1, 1]) {
    const bank = (i: number) => {
      const t = i / steps,
        px = THREE.MathUtils.lerp(drain.west, r.west + (s > 0 ? 0.7 : 0.12), t);
      // The bank runs out along the wall instead of stopping square.
      const out = THREE.MathUtils.smoothstep(1 - t, 0, 0.1);
      const wander = Math.sin(px * 1.3 + s) * 0.09 + Math.sin(px * 0.57) * 0.12;
      const end = Math.min(1, t * 5);
      const h =
        (0.24 + Math.sin(px * 2.1 + s * 2) * 0.05) * (0.25 + 0.75 * end) * out - 0.05 * (1 - out);
      const zi = wheel.z + s * (drain.half * (0.5 + 0.5 * end) + wander * s);
      return [
        [px, -0.05, zi - s * 0.02],
        [px, h * 0.8, zi + s * 0.2],
        [px, h, zi + s * 0.45],
        [px, h * 0.45, zi + s * 0.95],
        [px, -0.06, zi + s * 1.5],
      ] as Point[];
    };
    const rows = Array.from({ length: steps + 1 }, (_, i) => bank(i));
    // Mud at the water, then the lawn's own green where it stands, ranker toward the crest.
    // The sheet has none of the lawn's blades to catch the sun: measured beside it, it wants half as much again.
    const lawn = (x: number, z: number, gain: number) =>
      lawnDrawnAt(x + DRAINAGE_MILL.position[0], z + DRAINAGE_MILL.position[2]).multiplyScalar(
        gain
      );
    const paint = rows.map((row) =>
      row.map(([x, , z], k) =>
        k < 1 ? j.tint(C.mud) : lawn(x, z, (k < 4 ? 1.3 : 1.55) * j.roll(0.94, 1.06))
      )
    );
    j.skin(rows, paint, s > 0);
    // Uncut grass on the bank, longest at the crest.
    for (let i = 0; i < 900; i++) {
      const at = j.roll(1, steps - 3),
        n = Math.floor(at);
      const k = 1 + Math.floor(j.roll(0, 2.6)),
        f = j.roll();
      const [a, b] = [rows[n][k], rows[n][k + 1]];
      const mix = (c: 0 | 1 | 2) =>
        a[c] + (b[c] - a[c]) * f + (c === 0 ? (at - n) * (rows[n + 1][k][0] - a[0]) : 0);
      const root: Point = [mix(0), mix(1) - 0.02, mix(2)];
      const turn = j.roll(0, Math.PI * 2),
        tall = j.roll(0.1, 0.3) * (k < 3 ? 1 : 0.6);
      const w: Point = [Math.cos(turn) * 0.022, 0, Math.sin(turn) * 0.022];
      const tip: Point = [
        root[0] + j.roll(-0.09, 0.09),
        root[1] + tall,
        root[2] + j.roll(-0.09, 0.09),
      ];
      const left: Point = [root[0] - w[0], root[1], root[2] - w[2]],
        right: Point = [root[0] + w[0], root[1], root[2] + w[2]];
      const green = lawn(root[0], root[2], j.roll(1.2, 1.8));
      j.face([left, right, tip], green, UP);
      j.face([right, left, tip], green, UP);
    }
    for (let i = 0; i < 92; i++) {
      const px = j.roll(drain.west + 0.3, r.west - 0.35),
        t = (px - drain.west) / (r.west - drain.west);
      const near = drain.half * (0.5 + 0.5 * Math.min(1, t * 5));
      reed(j, px, wheel.z + s * (near + j.roll(-0.12, 0.3)), i % 6 === 0);
    }
  }
}

/** One reed: a blade of two bent leaves, or a stem with its brown mace. */
function reed(j: Joinery, x: number, z: number, mace: boolean) {
  const h = j.roll(0.75, 1.5),
    a = j.roll(0, Math.PI * 2),
    lean = j.roll(0.05, 0.26) * h,
    w = 0.016;
  const [cx, cz] = [Math.cos(a), Math.sin(a)];
  const at = (t: number, across: number): Point => [
    x + cx * lean * t * t - cz * across,
    h * t,
    z + cz * lean * t * t + cx * across,
  ];
  const c = j.tint(C.reed, 0.12);
  for (const flip of [false, true]) {
    const low = [at(0, w), at(0, -w), at(0.55, -w * 0.9), at(0.55, w * 0.9)],
      high = [at(0.55, w * 0.9), at(0.55, -w * 0.9), at(1, 0)];
    j.face(flip ? low.reverse() : low, c);
    j.face(flip ? high.reverse() : high, c);
  }
  if (mace) j.stick(at(0.86, 0), at(1.02, 0), 0.022, j.tint(C.mace), 5);
}

/** The mill as it stands: brick, tarred boards, cap, tail and race. */
export function buildMillBody(): THREE.BufferGeometry {
  const j = new Joinery(4817);
  brickBase(j);
  boardedBody(j);
  door(j);
  window(j, 1, 3.5);
  window(j, 7, 4.7);
  window(j, 2, 5.0);
  cap(j);
  race(j);
  return j.finish('drainage-mill');
}

/** The drain's banks. Apart from the mill, because grass takes no dust and no grime. */
export function buildMillBanks(): THREE.BufferGeometry {
  const j = new Joinery(4821);
  banks(j);
  return j.finish('drainage-mill-banks');
}

/**
 * Four common sails about +x, the way they face; each in turn points up +y.
 * A lattice of bars twists from the hub to the tip, and tan cloth is spread on it.
 */
export function buildMillSails(): THREE.BufferGeometry {
  const j = new Joinery(4818);
  const length = DRAINAGE_MILL.sail,
    heel = 0.95,
    bays = 12;
  // The iron cross on the end of the shaft.
  j.box([0.34, 0.4, 0.4], [0, 0, 0], j.tint(C.iron));
  j.stick([-0.3, 0, 0], [0.3, 0, 0], 0.13, j.tint(C.iron), 8);
  for (let n = 0; n < 4; n++) {
    j.at.makeRotationX((n * Math.PI) / 2);
    const inFront = n % 2 ? 0.075 : -0.075;
    j.stick([inFront, 0, 0], [inFront, length, 0], 0.088, j.tint(C.white), 4, 0.05);
    const twist = (y: number) => THREE.MathUtils.lerp(0.38, 0.07, (y - heel) / (length - heel));
    // `across` along the bar from the stock towards the trailing edge, `off` out of its face.
    const on = (y: number, across: number, off = 0): Point => {
      const t = twist(y);
      return [
        inFront + 0.1 - Math.sin(t) * across + Math.cos(t) * off,
        y,
        Math.cos(t) * across + Math.sin(t) * off,
      ];
    };
    for (let i = 0; i <= bays; i++) {
      const y = THREE.MathUtils.lerp(heel, length - 0.06, i / bays);
      j.stick(on(y, -0.3), on(y, 1.02), 0.019, j.tint(C.white));
    }
    for (let i = 0; i < bays; i += 3) {
      const y0 = THREE.MathUtils.lerp(heel, length - 0.06, i / bays),
        y1 = THREE.MathUtils.lerp(heel, length - 0.06, (i + 3) / bays);
      for (const across of [0.36, 0.7, 1.02])
        j.stick(on(y0, across, -0.03), on(y1, across, -0.03), 0.017, j.tint(C.white));
      // The windboard along the leading edge.
      const c = j.tint(C.white);
      const board = [
        on(y0, -0.06, 0.03),
        on(y0, -0.32, 0.03),
        on(y1, -0.32, 0.03),
        on(y1, -0.06, 0.03),
      ];
      j.face([...board].reverse(), c);
      j.face(board, c);
    }
    // Cloth, hollowed a little between the bars by the wind.
    const across = 4,
      down = 11;
    const cloth = (i: number, k: number): Point => {
      const y = THREE.MathUtils.lerp(heel + 0.12, length - 0.1, i / down),
        w = THREE.MathUtils.lerp(0.07, 0.99, k / across);
      const belly = Math.sin((k / across) * Math.PI) * 0.045 * (0.6 + 0.4 * Math.sin(i * 1.7));
      return on(y, w, 0.062 - belly * 0.6);
    };
    for (let i = 0; i < down; i++) {
      const c = j.tint(C.cloth[0], 0.02);
      for (let k = 0; k < across; k++) {
        const quad = [cloth(i, k), cloth(i + 1, k), cloth(i + 1, k + 1), cloth(i, k + 1)];
        const shade = c.clone().multiplyScalar(k === 0 ? 0.86 : 1);
        j.face(quad, shade);
        j.face([...quad].reverse(), shade.clone().multiplyScalar(0.82));
      }
    }
    // Rolled canvas at the heel, tied to the stock.
    j.stick(on(heel + 0.1, 0.05, 0.05), on(heel + 0.1, 0.98, 0.05), 0.05, j.tint(C.cloth), 6);
  }
  j.at.identity();
  return j.finish('drainage-mill-sails');
}

/** The scoop wheel about +z: an iron rim, oak arms and fourteen raked paddles. */
export function buildScoopWheel(): THREE.BufferGeometry {
  const j = new Joinery(4819);
  const { radius, width } = DRAINAGE_MILL.wheel;
  const paddles = 14,
    rim = radius * 0.66;
  j.stick([0, 0, -width / 2 - 0.03], [0, 0, width / 2 + 0.03], 0.15, j.tint(C.iron), 8);
  for (let n = 0; n < paddles; n++) {
    const a = (n / paddles) * Math.PI * 2,
      b = ((n + 1) / paddles) * Math.PI * 2;
    for (const z of [-width / 2 + 0.03, width / 2 - 0.03])
      j.stick(
        [Math.cos(a) * rim, Math.sin(a) * rim, z],
        [Math.cos(b) * rim, Math.sin(b) * rim, z],
        0.032,
        j.tint(C.iron)
      );
    // Raked back from the radius, so a paddle leaves the water without lifting it.
    j.at.makeRotationZ(a);
    const c = j.tint(C.oak, 0.12);
    // Every paddle has just been under: dark with wet from the rim out.
    const wet = c.clone().multiplyScalar(0.42);
    const x0 = rim - 0.05,
      rake = 0.34;
    const point = (x: number, y: number, z: number): Point => [x, y, z];
    const y = (x: number) => (x - x0) * -rake;
    const soaked = rim + 0.12;
    for (const [p, q, tone] of [
      [x0, soaked, c],
      [soaked, radius, wet],
    ] as const)
      j.bar(
        [
          point(p, y(p) - 0.018, width / 2),
          point(p, y(p) - 0.018, -width / 2),
          point(q, y(q) - 0.018, -width / 2),
          point(q, y(q) - 0.018, width / 2),
        ],
        [
          point(p, y(p) + 0.018, width / 2),
          point(p, y(p) + 0.018, -width / 2),
          point(q, y(q) + 0.018, -width / 2),
          point(q, y(q) + 0.018, width / 2),
        ],
        tone
      );
    if (n % 2 === 0) j.stick([0.1, 0, 0], [rim, 0, 0], 0.035, j.tint(C.oak));
    j.at.identity();
  }
  return j.finish('drainage-mill-wheel');
}

/** Water in the drain and, a hand higher behind the wheel, in the race. */
export function buildMillWater(): THREE.BufferGeometry {
  const j = new Joinery(4820);
  const { race: r, drain, wheel } = DRAINAGE_MILL;
  const flat = (x0: number, x1: number, half0: number, half1: number, y0: number, y1: number) => {
    const parts = Math.max(1, Math.round((x1 - x0) / 0.8));
    for (let i = 0; i < parts; i++) {
      const at = (t: number): [number, number, number] => [
        THREE.MathUtils.lerp(x0, x1, t),
        THREE.MathUtils.lerp(half0, half1, t),
        THREE.MathUtils.lerp(y0, y1, t),
      ];
      const [a, h0, ya] = at(i / parts),
        [b, h1, yb] = at((i + 1) / parts);
      j.face(
        [
          [a, ya, wheel.z + h0],
          [b, yb, wheel.z + h1],
          [b, yb, wheel.z - h1],
          [a, ya, wheel.z - h0],
        ],
        j.tint('#4a5a4c', 0.05)
      );
    }
  };
  flat(drain.west, -5, drain.half * 0.6, drain.half + 0.1, drain.water, drain.water);
  flat(-5, r.west, drain.half + 0.1, drain.half + 0.1, drain.water, drain.water);
  flat(r.west, -0.4, r.half, r.half, drain.water, drain.water);
  // The wheel sweeps the water up a short breast into the race.
  flat(-0.4, 0.5, r.half, r.half, drain.water, r.water);
  flat(0.5, r.east, r.half, r.half, r.water, r.water);
  return j.finish('drainage-mill-water');
}
