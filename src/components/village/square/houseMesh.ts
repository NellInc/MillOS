import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];
type Uv = readonly [number, number, number, number];

/**
 * Bricks from other clays. The one brick picture is a strong red, and a tint can only
 * darken a picture, so these go above white in green and blue: that takes the red down
 * without making the wall dark. The last is thin whitewash with the bricks showing.
 */
export const BRICK = {
  red: 'red brick',
  brown: 'brown brick',
  plum: 'plum brick',
  buff: 'buff brick',
  garden: 'garden brick',
  limewash: 'limewashed brick',
} as const;
/** The red one as a gain, for walls that other geometry builders make. */
export const BRICK_LIFT = [1.08, 1.46, 1.56] as const;
const paint = new Map([
  [BRICK.red as string, new THREE.Color(...BRICK_LIFT)],
  [BRICK.brown, new THREE.Color(0.8, 1.16, 1.3)],
  [BRICK.plum, new THREE.Color(0.86, 1.02, 1.3)],
  [BRICK.buff, new THREE.Color(1.3, 2.05, 1.95)],
  [BRICK.garden, new THREE.Color(1.1, 1.78, 1.95)],
  [BRICK.limewash, new THREE.Color(1.9, 2.75, 3.05)],
]);
const pigment = (colour: string) => {
  let c = paint.get(colour);
  if (!c) paint.set(colour, (c = new THREE.Color(colour)));
  return c;
};
const p = new THREE.Vector3(),
  n = new THREE.Vector3(),
  turned = new THREE.Matrix3();

/** A repeatable fraction for the k-th thing of a set. */
export function chance(k: number, set = 0): number {
  const v = Math.sin(k * 127.1 + set * 311.7 + 0.71) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * One finish of a house, built up face by face in one set of arrays. Faces
 * that can never be seen are simply not laid, which is most of what keeps a
 * whole street of joinery cheap.
 */
export class HouseMesh {
  private readonly at: number[] = [];
  private readonly out: number[] = [];
  private readonly rgb: number[] = [];
  private readonly uv: number[] = [];
  private readonly corners: number[] = [];
  /** Where the pieces laid from now on are put. */
  readonly frame = new THREE.Matrix4();
  /** Where leaves and flowers go instead, so that they can keep the year (E17). */
  growing?: HouseMesh;
  /** What each corner belongs to, for a finish that asks (`shopHours.ts`), and the pieces laid now. */
  marks?: number[];
  mark = 0;
  /** Corners whose bricks turn with the wall, as in a vault: metres along and up it (`courses`). */
  private laid?: Map<number, V2>;

  get triangles() {
    return this.corners.length / 3;
  }

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    p.set(x, y, z).applyMatrix4(this.frame);
    n.set(nx, ny, nz).applyMatrix3(turned).normalize();
    this.at.push(p.x, p.y, p.z);
    this.out.push(n.x, n.y, n.z);
    this.marks?.push(this.mark);
  }

  /** Corners run anticlockwise as you look at the face. `uv` is u0, v0, u1, v1. */
  quad(
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    colour: string,
    shade: number | V2 = 1,
    uv?: Uv,
    normals?: V3[]
  ) {
    turned.getNormalMatrix(this.frame);
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2];
    const face: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const base = this.at.length / 3;
    const [low, high] = typeof shade === 'number' ? [shade, shade] : shade;
    const tint = pigment(colour);
    [a, b, c, d].forEach((v, i) => {
      const m = normals?.[i] ?? face;
      this.vertex(v[0], v[1], v[2], m[0], m[1], m[2]);
      const k = i < 2 ? low : high;
      this.rgb.push(tint.r * k, tint.g * k, tint.b * k);
      this.uv.push(
        uv ? uv[i === 0 || i === 3 ? 0 : 2] : i === 0 || i === 3 ? 0 : 1,
        uv ? uv[i < 2 ? 1 : 3] : i < 2 ? 0 : 1
      );
    });
    this.corners.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A face of brick that says itself how far along and up it each corner is, in metres. */
  courses(at: readonly [V3, V3, V3, V3], metres: readonly V2[], colour: string, shade: V2) {
    const first = this.at.length / 3;
    this.quad(...at, colour, shade);
    this.laid ??= new Map();
    metres.forEach((uv, i) => this.laid!.set(first + i, uv));
  }

  /** `hidden` names the faces to leave out: l r (x), b t (y), k f (back and front, z). */
  block(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    colour: string,
    hidden = '',
    uv?: Uv
  ) {
    const has = (side: string) => !hidden.includes(side);
    if (has('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colour, 1, uv);
    if (has('k')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], colour, 1, uv);
    if (has('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], colour, 1, uv);
    if (has('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], colour, 1, uv);
    if (has('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], colour, 1, uv);
    if (has('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], colour, 1, uv);
  }

  /** Any three.js geometry, which is used up. */
  add(geometry: THREE.BufferGeometry, colour: string, uv?: V2) {
    turned.getNormalMatrix(this.frame);
    const g = geometry.attributes;
    const base = this.at.length / 3;
    const tint = pigment(colour);
    for (let i = 0; i < g.position.count; i++) {
      this.vertex(
        g.position.getX(i),
        g.position.getY(i),
        g.position.getZ(i),
        g.normal.getX(i),
        g.normal.getY(i),
        g.normal.getZ(i)
      );
      this.rgb.push(tint.r, tint.g, tint.b);
      this.uv.push(uv ? uv[0] : (g.uv?.getX(i) ?? 0), uv ? uv[1] : (g.uv?.getY(i) ?? 0));
    }
    const count = geometry.index?.count ?? g.position.count;
    for (let i = 0; i < count; i++) this.corners.push(base + (geometry.index?.getX(i) ?? i));
    geometry.dispose();
  }

  /** A square bar from one point to another. */
  bar(a: V3, b: V3, width: number, colour: string, uv?: V2) {
    const from = new THREE.Vector3(...a),
      to = new THREE.Vector3(...b);
    const along = to.clone().sub(from);
    this.add(
      new THREE.BoxGeometry(width, along.length(), width)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            along.clone().normalize()
          )
        )
        .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      colour,
      uv
    );
  }

  /**
   * A flat wall with real openings. `outline` and every hole run anticlockwise
   * from the front; `facing` -1 turns the wall to look the other way.
   */
  wall(
    outline: readonly V2[],
    holes: readonly (readonly V2[])[],
    z: number,
    colour: string,
    facing: 1 | -1 = 1
  ) {
    const vectors = (points: readonly V2[]) => points.map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.Shape(vectors(outline));
    shape.holes = holes.map((hole) => new THREE.Path(vectors(hole)));
    const g = new THREE.ShapeGeometry(shape);
    if (facing < 0) {
      const at = g.attributes.normal;
      for (let i = 0; i < at.count; i++) at.setZ(i, -1);
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, b);
      }
    }
    this.add(g.translate(0, 0, z), colour);
  }

  /** The thickness of the wall round an opening, from its face back to `to`. */
  reveal(hole: readonly V2[], from: number, to: number, colour: string, shade = 0.86) {
    hole.forEach(([x0, y0], i) => {
      const [x1, y1] = hole[(i + 1) % hole.length];
      this.quad([x0, y0, from], [x1, y1, from], [x1, y1, to], [x0, y0, to], colour, shade);
    });
  }

  /**
   * A moulding that follows a line across a wall, left to right: a coping over
   * a gable, a ring of stone round an arch. It covers from `inner` to `outer`
   * on the line's upper side and stands from `back` to `front`.
   */
  moulding(
    line: readonly V2[],
    inner: number,
    outer: number,
    back: number,
    front: number,
    colour: string,
    hidden = ''
  ) {
    const side = (i: number, j: number): V2 => {
      const dx = line[j][0] - line[i][0],
        dy = line[j][1] - line[i][1];
      const l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l];
    };
    const last = line.length - 1;
    const mitre = line.map((_, i): V2 => {
      const a = side(Math.max(0, i - 1), Math.max(1, i)),
        b = side(Math.min(last - 1, i), Math.min(last, i + 1));
      const k = Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
    });
    const point = (i: number, off: number, z: number): V3 => [
      line[i][0] + mitre[i][0] * off,
      line[i][1] + mitre[i][1] * off,
      z,
    ];
    for (let i = 0; i < last; i++) {
      const j = i + 1;
      const a = (z: number) => point(i, inner, z),
        b = (z: number) => point(j, inner, z);
      const c = (z: number) => point(j, outer, z),
        d = (z: number) => point(i, outer, z);
      if (!hidden.includes('f')) this.quad(a(front), b(front), c(front), d(front), colour);
      if (!hidden.includes('k')) this.quad(b(back), a(back), d(back), c(back), colour);
      if (!hidden.includes('t')) this.quad(d(front), c(front), c(back), d(back), colour);
      if (!hidden.includes('b')) this.quad(a(back), b(back), b(front), a(front), colour, 0.8);
    }
    for (const [i, ends] of [
      [0, 'l'],
      [last, 'r'],
    ] as const) {
      if (hidden.includes(ends)) continue;
      const a = point(i, inner, back),
        b = point(i, inner, front),
        c = point(i, outer, front),
        d = point(i, outer, back);
      if (i) this.quad(b, a, d, c, colour);
      else this.quad(a, b, c, d, colour);
    }
  }

  /** Bricks are laid by the metre, so no wall stretches them: `tile` is a picture's width and height. */
  finish(place: THREE.Matrix4, tile?: V2): THREE.BufferGeometry | null {
    if (!this.corners.length) return null;
    const { at, out, uv } = this;
    if (tile)
      for (let i = 0; i < at.length / 3; i++) {
        const [x, y, z] = [at[3 * i], at[3 * i + 1], at[3 * i + 2]];
        const across = Math.abs(out[3 * i]) > 0.7,
          flat = Math.abs(out[3 * i + 1]) > 0.7;
        const own = this.laid?.get(i);
        uv[2 * i] = (own ? own[0] : across ? z : x) / tile[0];
        uv[2 * i + 1] = (own ? own[1] : flat ? z : y) / tile[1];
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    if (this.marks) g.setAttribute('mark', new THREE.Float32BufferAttribute(this.marks, 1));
    g.setIndex(this.corners);
    g.applyMatrix4(place);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const rect = (x0: number, x1: number, y0: number, y1: number): V2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A straight-sided opening whose head rises `rise` in the middle. */
export function opening(
  x0: number,
  x1: number,
  y0: number,
  spring: number,
  rise = 0,
  steps = 8
): V2[] {
  if (!rise) return rect(x0, x1, y0, spring);
  const middle = (x0 + x1) / 2,
    half = (x1 - x0) / 2;
  const points: V2[] = [
    [x0, y0],
    [x1, y0],
  ];
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * i) / steps;
    points.push([middle + half * Math.cos(a), spring + rise * Math.sin(a)]);
  }
  return points;
}

/** The head of an `opening`, left to right. */
export const headOf = (hole: readonly V2[]): V2[] => hole.slice(2).reverse();

/** A cubic curve as a line of points, the first left out so that pieces join. */
export function curve(a: V2, b: V2, c: V2, d: V2, steps: number): V2[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps,
      s = 1 - t;
    const mix = (k: 0 | 1) =>
      s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k];
    return [mix(0), mix(1)];
  });
}
