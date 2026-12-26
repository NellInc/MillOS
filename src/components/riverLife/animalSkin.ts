/**
 * Builds a small animal in code (art entry G6): soft tubes and thin blades held by
 * bones, one skin and one draw. Metres, nose along +z, y up. Every bone rests
 * unturned at the place given for it, so a pose is plain rotations about x, y and z.
 */
import * as THREE from 'three';

export type Place = readonly [x: number, y: number, z: number];
/** A ring of a tube: its middle, half width and half height. */
export type Ring = readonly [x: number, y: number, z: number, wide: number, high: number];
/** Which bones hold a ring, `along` a tube from 0 to 1: the share is the second one's. */
export type Hold =
  | number
  | ((along: number) => readonly [bone: number, next: number, share: number]);
/** `up` is 1 on the back of a tube and -1 below, `out` 1 on its +x side. */
export type Paint =
  | string
  | ((along: number, up: number, out: number, at: Place) => THREE.ColorRepresentation);
/** A joint: its parent's number (-1 none) and where it rests. */
export type Joint = readonly [parent: number, x: number, y: number, z: number];

/** One value of a Catmull-Rom curve through `rows`, `at` counted in rows. */
function through(rows: readonly (readonly number[])[], at: number, k: number): number {
  const last = rows.length - 1;
  const i = Math.min(last - 1, Math.floor(at)),
    f = at - i;
  const a = rows[Math.max(0, i - 1)][k],
    b = rows[i][k],
    c = rows[i + 1][k],
    d = rows[Math.min(last, i + 2)][k];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** Holds a tube by a chain of bones that starts at `first`, each blended into the next. */
export const chain =
  (first: number, lengths: number, soft = 0.5): Hold =>
  (along) => {
    const s = along * lengths;
    const i = Math.min(lengths - 1, Math.floor(s)),
      f = s - i;
    // The middle of a length is all its own bone's; at a joint each side has half.
    if (f < 0.5 && i > 0) return [first + i - 1, first + i, 0.5 + Math.min(0.5, f / (2 * soft))];
    if (f >= 0.5 && i + 1 < lengths)
      return [first + i, first + i + 1, Math.max(0, 0.5 - (1 - f) / (2 * soft))];
    return [first + i, first + i, 0];
  };

const _centre = new THREE.Vector3(),
  _ahead = new THREE.Vector3(),
  _side = new THREE.Vector3(),
  _up = new THREE.Vector3(),
  _tint = new THREE.Color();

export class AnimalSkin {
  private readonly position: number[] = [];
  private readonly colour: number[] = [];
  private readonly joint: number[] = [];
  private readonly weight: number[] = [];
  private readonly index: number[] = [];

  private point(at: Place, colour: THREE.ColorRepresentation, hold: Hold, along: number): number {
    this.position.push(...at);
    _tint.set(colour).toArray(this.colour, this.colour.length);
    const [a, b, share] = typeof hold === 'number' ? [hold, hold, 0] : hold(along);
    this.joint.push(a, b, 0, 0);
    this.weight.push(1 - share, share, 0, 0);
    return this.position.length / 3 - 1;
  }

  /** Oval rings along a line, smooth between the given ones, closed at both ends. */
  tube(hold: Hold, rows: readonly Ring[], paint: Paint, round = 8, fine = 2): this {
    const rings = (rows.length - 1) * fine;
    const first = this.position.length / 3;
    const get = (r: number, k: number) => through(rows, (r / rings) * (rows.length - 1), k);
    const colour = (along: number, up: number, out: number, at: Place) =>
      typeof paint === 'string' ? paint : paint(along, up, out, at);
    for (let r = 0; r <= rings; r++) {
      const a = Math.max(0, r - 0.5),
        b = Math.min(rings, r + 0.5),
        along = r / rings;
      _ahead.set(get(b, 0) - get(a, 0), get(b, 1) - get(a, 1), get(b, 2) - get(a, 2)).normalize();
      // `up` is the sky's side of a level tube and the front of an upright one.
      _up.set(0, 1, 0);
      if (Math.abs(_ahead.y) > 0.8) _up.set(0, 0, _ahead.y > 0 ? -1 : 1);
      _side.crossVectors(_up, _ahead).normalize();
      _up.crossVectors(_ahead, _side);
      _centre.set(get(r, 0), get(r, 1), get(r, 2));
      const wide = Math.max(0.0004, get(r, 3)),
        high = Math.max(0.0004, get(r, 4));
      for (let k = 0; k < round; k++) {
        const turn = (k * Math.PI * 2) / round,
          c = Math.cos(turn) * wide,
          s = Math.sin(turn) * high;
        const at: Place = [
          _centre.x + _side.x * c + _up.x * s,
          _centre.y + _side.y * c + _up.y * s,
          _centre.z + _side.z * c + _up.z * s,
        ];
        this.point(at, colour(along, Math.sin(turn), Math.cos(turn), at), hold, along);
        if (!r) continue;
        const v = first + r * round + k,
          w = first + r * round + ((k + 1) % round);
        this.index.push(v - round, w - round, v, w - round, w, v);
      }
    }
    for (const end of [0, rings]) {
      const at: Place = [get(end, 0), get(end, 1), get(end, 2)];
      const along = end / rings;
      const tip = this.point(at, colour(along, 0, 0, at), hold, along);
      const from = first + end * round;
      for (let k = 0; k < round; k++) {
        const v = from + k,
          w = from + ((k + 1) % round);
        if (end) this.index.push(tip, v, w);
        else this.index.push(tip, w, v);
      }
    }
    return this;
  }

  /** A thin blade: `at(u, v)` its middle, u from root to tip, v from front to back edge; -1 below, 1 above. */
  blade(
    hold: Hold,
    at: (u: number, v: number) => Place,
    paint: (u: number, v: number, face: number) => THREE.ColorRepresentation,
    long = 8,
    broad = 3,
    thick = 0.004
  ): this {
    const first = this.position.length / 3,
      row = broad + 1,
      face = (long + 1) * row;
    for (const side of [1, -1])
      for (let i = 0; i <= long; i++)
        for (let j = 0; j <= broad; j++) {
          const u = i / long,
            v = j / broad;
          const [x, y, z] = at(u, v);
          // Thickest a third of the way back, sharp behind.
          const lift =
            side * thick * (1 - u * 0.7) * Math.sin(Math.PI * Math.sqrt(v) * 0.96 + 0.04);
          this.point([x, y + lift, z], paint(u, v, side), hold, u);
        }
    // Whichever way the blade runs, its upper face looks up.
    const [x0, , z0] = at(0, 0),
      [x1, , z1] = at(1, 0),
      [x2, , z2] = at(0, 1);
    const flip = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0) < 0;
    for (let i = 0; i < long; i++)
      for (let j = 0; j < broad; j++) {
        const a = first + i * row + j,
          b = a + 1,
          c = a + row,
          d = c + 1;
        for (const [under, turned] of [
          [0, flip],
          [face, !flip],
        ] as const) {
          const q = [a + under, b + under, c + under, d + under];
          if (turned) this.index.push(q[0], q[1], q[2], q[1], q[3], q[2]);
          else this.index.push(q[0], q[2], q[1], q[1], q[2], q[3]);
        }
      }
    return this;
  }

  /** An eye on each side of a head: a dark bead, a ring of colour round it and a light in it. */
  eyes(head: number, [x, y, z]: Place, size: number, iris?: string): this {
    for (const s of [-1, 1]) {
      const bead = (r: number, out: number, colour: string, up = 0, on = 0) =>
        this.tube(
          head,
          [
            [s * (x + out), y + up, z - r + on, 0.0004, 0.0004],
            [s * (x + out), y + up, z + on, r * 0.55, r],
            [s * (x + out), y + up, z + r + on, 0.0004, 0.0004],
          ],
          colour,
          6,
          2
        );
      if (iris) bead(size * 1.6, -size * 0.3, iris);
      bead(size, 0, '#0b0c0e');
      bead(size * 0.32, size * 0.42, '#fff8e6', size * 0.36, size * 0.26);
    }
    return this;
  }

  /** The shape as it rests, without its bones. */
  plain(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }

  /** The finished animal. `bones[i]` is joint `i`; joint 0 is the one that carries it about. */
  finish(name: string, joints: readonly Joint[], roughness = 0.76): Animal {
    const geometry = this.plain();
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joint, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weight, 4));
    const material = new THREE.MeshStandardMaterial({ name, vertexColors: true, roughness });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const bones: THREE.Bone[] = [];
    const inverses = joints.map(([parent, x, y, z]) => {
      const bone = new THREE.Bone();
      bones.push(bone);
      if (parent < 0) mesh.add(bone);
      else bones[parent].add(bone);
      const [, px, py, pz] = parent < 0 ? [0, 0, 0, 0] : joints[parent];
      bone.position.set(x - px, y - py, z - pz);
      return new THREE.Matrix4().makeTranslation(-x, -y, -z);
    });
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    mesh.name = name;
    mesh.userData.dynamic = mesh.userData.noStaticBatch = true;
    mesh.raycast = () => {};
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    return {
      mesh,
      bones,
      dispose() {
        mesh.skeleton.dispose();
        geometry.dispose();
        material.dispose();
      },
    };
  }
}

export interface Animal {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: readonly THREE.Bone[];
  dispose(): void;
}
