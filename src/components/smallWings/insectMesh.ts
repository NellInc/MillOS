/**
 * Every small insect near the eye in one draw (art entry G9). A few dozen of them, each
 * a body and two hinged wings of some fifty corners, are written afresh each frame: no
 * two are the same kind, size and pose, and there are never enough of them to be work.
 */
import * as THREE from 'three';
import { COLUMNS, KINDS, ROWS, type WingKind } from './insectAtlas';

export interface InsectShape {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  /** 0 the body, 1 and -1 the wings on either side. */
  readonly part: Int8Array;
  readonly index: Uint16Array;
}

class Shape {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly part: number[] = [];
  private readonly index: number[] = [];

  /** A corner of the sheet's cell (column, row), kept half a texel inside it. */
  private corner(
    p: readonly number[],
    n: readonly number[],
    cell: readonly [number, number],
    u: number,
    v: number,
    part: number
  ) {
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0], n[1], n[2]);
    const inset = 0.012;
    this.uv.push(
      (cell[0] + inset + u * (1 - 2 * inset)) / COLUMNS,
      (cell[1] + inset + v * (1 - 2 * inset)) / ROWS
    );
    this.part.push(part);
    return this.part.length - 1;
  }
  /** Round about the z axis from the tail (`rows[0]`) to the head. */
  spindle(
    rows: readonly (readonly [z: number, r: number, y?: number])[],
    round: number,
    row: number
  ): this {
    const tail = rows[0][0],
      long = rows[rows.length - 1][0] - tail;
    rows.forEach(([z, r, y = 0], i) => {
      for (let k = 0; k <= round; k++) {
        const a = (k / round) * Math.PI * 2;
        const n = [Math.cos(a), Math.sin(a), 0];
        const at = this.corner(
          [n[0] * r, y + n[1] * r, z],
          n,
          [7, row],
          k / round,
          (z - tail) / long,
          0
        );
        if (i && k)
          this.index.push(at - round - 2, at - 1, at - round - 1, at - round - 1, at - 1, at);
      }
    });
    return this;
  }
  /**
   * A flat wing on both sides of the body, painted above and below. `root` is where its
   * leading corner sits, `long` its length, `deep` its breadth, `lean` turns it forward.
   */
  wing(
    root: readonly [x: number, z: number],
    long: number,
    deep: number,
    lean: number,
    above: readonly [number, number],
    below: readonly [number, number],
    y: number
  ): this {
    const c = Math.cos(lean),
      s = Math.sin(lean);
    for (const side of [1, -1])
      for (const top of [true, false]) {
        const first = this.part.length;
        for (const u of [0, 0.5, 1])
          for (const v of [0, 1]) {
            const x = u * long,
              z = -v * deep;
            this.corner(
              [side * (root[0] + x * c - z * s), y, root[1] + x * s + z * c],
              [0, top ? 1 : -1, 0],
              top ? above : below,
              u,
              v,
              side
            );
          }
        for (const q of [0, 2]) {
          const a = first + q,
            b = a + 1,
            d = a + 2,
            e = a + 3;
          if (side > 0 === top) this.index.push(a, d, b, d, e, b);
          else this.index.push(a, b, d, d, b, e);
        }
      }
    return this;
  }
  feeler(side: number, z: number, long: number): this {
    const n = [0, 1, 0],
      cell = [7, 0] as const;
    const a = this.corner([side * 0.015, 0.02, z], n, cell, 0.5, 0.2, 0),
      b = this.corner([side * 0.04, 0.02, z], n, cell, 0.5, 0.2, 0),
      c = this.corner([side * 0.2, 0.12, z + long], n, cell, 0.5, 0.2, 0);
    this.index.push(a, b, c, a, c, b);
    return this;
  }
  done(): InsectShape {
    return {
      position: Float32Array.from(this.position),
      normal: Float32Array.from(this.normal),
      uv: Float32Array.from(this.uv),
      part: Int8Array.from(this.part),
      index: Uint16Array.from(this.index),
    };
  }
}

/** Half the spread of its wings is 1; the body lies along z, head forward. */
export function butterflyShape(kind: WingKind): InsectShape {
  const column = KINDS.indexOf(kind);
  const moth = kind === 'moth',
    fat = moth ? 1.6 : 1;
  return new Shape()
    .spindle(
      [
        [-0.5, 0.012],
        [-0.3, 0.042 * fat],
        [-0.02, 0.04 * fat],
        [0.1, 0.062 * fat],
        [0.22, 0.05 * fat],
        [0.27, 0.036 * fat],
        [0.33, 0.012],
      ],
      6,
      0
    )
    .feeler(1, 0.29, 0.34)
    .feeler(-1, 0.29, 0.34)
    .wing([0.02, -0.02], 0.68, 0.72, moth ? -0.25 : -0.16, [column, 2], [column, 3], -0.004)
    .wing([0.02, 0.2], 0.98, moth ? 0.58 : 0.72, moth ? 0.1 : 0.3, [column, 0], [column, 1], 0.004)
    .done();
}
/** A bee is 1 long. */
export function beeShape(kind: 'honey' | 'bumble'): InsectShape {
  const fat = kind === 'bumble' ? 1.45 : 1;
  return new Shape()
    .spindle(
      [
        [-0.5, 0.02],
        [-0.4, 0.095 * fat],
        [-0.22, 0.135 * fat],
        [-0.04, 0.115 * fat],
        [0.02, 0.07 * fat],
        [0.12, 0.13 * fat, 0.015],
        [0.25, 0.115 * fat, 0.01],
        [0.31, 0.06 * fat],
        [0.38, 0.09, -0.02],
        [0.46, 0.055, -0.03],
        [0.5, 0.01, -0.035],
      ],
      6,
      kind === 'bumble' ? 2 : 1
    )
    .wing([0.05, 0.2], 0.72, 0.42, -0.12, [7, 3], [7, 3], 0.12 * fat)
    .done();
}

const _place = new THREE.Matrix4(),
  _turn = new THREE.Euler(0, 0, 0, 'YXZ'),
  _spin = new THREE.Quaternion(),
  _at = new THREE.Vector3(),
  _size = new THREE.Vector3(),
  _box = new THREE.Box3();

export interface InsectPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Half the spread of a butterfly's wings, the length of a bee, in metres. */
  size: number;
  /** The wings over the level, radians: 1.5 shut above the back. */
  wing: number;
  /** How far the outer half bends on from there. */
  flex: number;
  /** The wings swept back, radians. */
  sweep: number;
  /** Brightness of its paint. */
  light: number;
}
export const insectPose = (): InsectPose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  size: 0.03,
  wing: 0,
  flex: 0,
  sweep: 0,
  light: 1,
});

export class InsectMesh {
  readonly mesh: THREE.Mesh;
  private readonly position: Float32Array;
  private readonly normal: Float32Array;
  private readonly uv: Float32Array;
  private readonly colour: Float32Array;
  private readonly index: Uint16Array;
  private corners = 0;
  private faces = 0;

  constructor(name: string, material: THREE.Material, corners: number) {
    this.position = new Float32Array(corners * 3);
    this.normal = new Float32Array(corners * 3);
    this.uv = new Float32Array(corners * 2);
    this.colour = new Float32Array(corners * 3);
    this.index = new Uint16Array(corners * 3);
    const geometry = new THREE.BufferGeometry();
    const put = (name: string, array: Float32Array, n: number) =>
      geometry.setAttribute(
        name,
        new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage)
      );
    put('position', this.position, 3);
    put('normal', this.normal, 3);
    put('uv', this.uv, 2);
    put('color', this.colour, 3);
    geometry.setIndex(new THREE.BufferAttribute(this.index, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.boundingSphere = new THREE.Sphere();
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.userData.dynamic = this.mesh.userData.noStaticBatch = true;
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
  }
  begin(): void {
    this.corners = this.faces = 0;
    _box.makeEmpty();
  }
  add(shape: InsectShape, pose: InsectPose): void {
    const count = shape.part.length;
    if (
      (this.corners + count) * 3 > this.position.length ||
      this.faces + shape.index.length > this.index.length ||
      !(pose.size > 0)
    )
      return;
    _at.set(pose.x, pose.y, pose.z);
    _spin.setFromEuler(_turn.set(-pose.pitch, pose.yaw, -pose.roll));
    const e = _place.compose(_at, _spin, _size.setScalar(pose.size)).elements;
    const [ca, sa] = [Math.cos(pose.wing), Math.sin(pose.wing)];
    const [cb, sb] = [Math.cos(pose.wing + pose.flex), Math.sin(pose.wing + pose.flex)];
    const [cs, ss] = [Math.cos(pose.sweep), Math.sin(pose.sweep)];
    const from = this.corners;
    for (let i = 0; i < count; i++) {
      let x = shape.position[i * 3],
        y = shape.position[i * 3 + 1],
        z = shape.position[i * 3 + 2];
      let nx = shape.normal[i * 3],
        ny = shape.normal[i * 3 + 1];
      const nz = shape.normal[i * 3 + 2],
        side = shape.part[i];
      if (side) {
        const flat = x * side;
        const out = flat * cs + (z - 0.1) * ss;
        z = 0.1 + (z - 0.1) * cs - flat * ss;
        const inner = Math.min(out, 0.5),
          outer = out - inner;
        x = side * (inner * ca + outer * cb);
        y += inner * sa + outer * sb;
        const bent = outer > 0;
        nx = -side * ny * (bent ? sb : sa);
        ny *= bent ? cb : ca;
      }
      const p = (from + i) * 3;
      this.position[p] = e[0] * x + e[4] * y + e[8] * z + e[12];
      this.position[p + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      this.position[p + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const k = 1 / pose.size;
      this.normal[p] = (e[0] * nx + e[4] * ny + e[8] * nz) * k;
      this.normal[p + 1] = (e[1] * nx + e[5] * ny + e[9] * nz) * k;
      this.normal[p + 2] = (e[2] * nx + e[6] * ny + e[10] * nz) * k;
      this.colour.fill(pose.light, p, p + 3);
    }
    this.uv.set(shape.uv, from * 2);
    for (let i = 0; i < shape.index.length; i++) this.index[this.faces + i] = shape.index[i] + from;
    this.corners += count;
    this.faces += shape.index.length;
    _box.expandByPoint(_at);
  }
  end(): void {
    const { mesh, corners, faces } = this;
    mesh.visible = faces > 0;
    if (!faces) return;
    const { geometry } = mesh;
    geometry.setDrawRange(0, faces);
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['color', 3],
    ] as const) {
      const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, corners * size);
      attribute.needsUpdate = true;
    }
    geometry.index!.clearUpdateRanges();
    geometry.index!.addUpdateRange(0, faces);
    geometry.index!.needsUpdate = true;
    _box.getBoundingSphere(geometry.boundingSphere!);
    geometry.boundingSphere!.radius += 0.12;
  }
  get count(): number {
    return this.corners;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
