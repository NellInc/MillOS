import * as THREE from 'three';
import { swatchUv } from './coatPaint';

/**
 * Small solid parts added to an animal's own skin: eyeballs, lids, locks of
 * hair, straps (art entry G7). They are gathered in the animal's metres, each
 * with a plain colour and the joints it hangs from, and joined to the body as
 * one surface, so they cost no draw of their own.
 */
export type Hold = readonly (readonly [joint: string, share: number])[];

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _n = new THREE.Vector3();

export class AnimalParts {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly swatch: number[] = [];
  readonly holds: Hold[] = [];
  readonly index: number[] = [];
  /** Hinges of the lids, in the animal's metres. */
  readonly lids: { name: string; at: THREE.Vector3; hinge: THREE.Vector3; fall: number }[] = [];

  /** Joints of its own that swing from side to side, each under one the animal has. */
  readonly joints: { name: string; parent: string; at: THREE.Vector3 }[] = [];

  point(p: THREE.Vector3, n: THREE.Vector3, swatch: number, hold: Hold): number {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.swatch.push(swatch);
    this.holds.push(hold);
    return this.swatch.length - 1;
  }

  /** A triangle that faces the way its corners' normals point, whatever order they come in. */
  face(a: number, b: number, c: number) {
    const at = (out: THREE.Vector3, i: number, from: number[]) => out.fromArray(from, i * 3);
    const origin = at(new THREE.Vector3(), a, this.position);
    at(_a, b, this.position).sub(origin);
    at(_b, c, this.position).sub(origin);
    _a.cross(_b);
    if (_a.lengthSq() < 1e-18) return;
    _n.set(0, 0, 0);
    for (const i of [a, b, c]) _n.add(at(_b, i, this.normal));
    if (_a.dot(_n) < 0) this.index.push(a, c, b);
    else this.index.push(a, b, c);
  }

  /** Rows of points, joined into a sheet. */
  sheet(rows: readonly (readonly number[])[], closed = false) {
    for (let r = 1; r < rows.length; r += 1) {
      const [low, high] = [rows[r - 1], rows[r]];
      const last = closed ? low.length : low.length - 1;
      for (let k = 0; k < last; k += 1) {
        const n = (k + 1) % low.length;
        this.face(low[k], low[n], high[k]);
        this.face(low[n], high[n], high[k]);
      }
    }
  }
}

/** Where one eye sits: on the skin, looking out along `out`, and how large. */
export interface EyeSeat {
  at: THREE.Vector3;
  out: THREE.Vector3;
  /** The way the animal faces: the glint sits on that side. */
  ahead: THREE.Vector3;
  size: number;
}
export interface EyeColours {
  iris: number;
  pupil: number;
  glint: number;
  lid: number;
  /** Half height of the pupil in the measure of the eye; its half width is `wide`. */
  tall: number;
  wide: number;
}

/** The way an animal faces: a tail swings about it. */
const ACROSS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A round wet eye, a point of light on it, and an upper lid on a hinge. Open,
 * the lid lies over the top of the eye; closed, it comes down over the front.
 */
export function addEye(parts: AnimalParts, seat: EyeSeat, own: EyeColours, name: string) {
  const { size } = seat;
  const out = seat.out.clone().normalize();
  const hinge = seat.ahead.clone().addScaledVector(out, -seat.ahead.dot(out));
  hinge.y *= 0.2;
  hinge.normalize();
  const up = new THREE.Vector3().crossVectors(hinge, out).normalize();
  if (up.dot(UP) < 0) up.negate();
  const centre = seat.at.clone().addScaledVector(out, -size * 0.66);
  const head: Hold = [['head', 1]];
  const way = new THREE.Vector3(),
    spot = new THREE.Vector3();
  /** A cap on the eyeball round a way of looking, `wide` by `tall`, a little proud of it. */
  const cap = (
    axis: THREE.Vector3,
    wide: number,
    tall: number,
    proud: number,
    colour: number,
    around: number,
    rings: number
  ) => {
    const across = hinge.clone().addScaledVector(axis, -hinge.dot(axis)).normalize();
    const high = new THREE.Vector3().crossVectors(across, axis).normalize();
    if (high.dot(up) < 0) high.negate();
    const middle = parts.point(
      spot.copy(centre).addScaledVector(axis, size * proud),
      axis,
      colour,
      head
    );
    let before: number[] = [];
    for (let r = 1; r <= rings; r += 1) {
      const row: number[] = [];
      for (let k = 0; k < around; k += 1) {
        const turn = (k / around) * Math.PI * 2;
        way
          .copy(axis)
          .multiplyScalar(Math.cos((r / rings) * Math.max(wide, tall)))
          .addScaledVector(across, Math.cos(turn) * Math.sin((r / rings) * wide))
          .addScaledVector(high, Math.sin(turn) * Math.sin((r / rings) * tall))
          .normalize();
        row.push(
          parts.point(spot.copy(centre).addScaledVector(way, size * proud), way, colour, head)
        );
      }
      if (r === 1) row.forEach((v, k) => parts.face(middle, v, row[(k + 1) % around]));
      else parts.sheet([before, row], true);
      before = row;
    }
  };
  cap(out, 1.5, 1.5, 1, own.iris, 12, 4);
  if (own.pupil !== own.iris) cap(out, own.wide, own.tall, 1.03, own.pupil, 10, 1);
  const light = out.clone().addScaledVector(up, 0.42).addScaledVector(hinge, 0.34).normalize();
  cap(light, 0.17, 0.17, 1.05, own.glint, 6, 1);

  // The lid: a slice of a slightly larger ball, about the hinge.
  const lid: Hold = [[name, 1]];
  // Which way round the hinge brings the lid's edge down.
  const fall = new THREE.Vector3().crossVectors(hinge, out).dot(up) > 0 ? -LID_FALL : LID_FALL;
  parts.lids.push({ name, at: centre, hinge, fall });
  const rows: number[][] = [];
  const [from, to] = [LID_OPEN, LID_OPEN + 2.1];
  for (let r = 0; r <= 5; r += 1) {
    const turn = from + ((to - from) * r) / 5;
    const row: number[] = [];
    for (let k = 0; k <= 8; k += 1) {
      const along = 0.12 + ((Math.PI - 0.24) * k) / 8;
      way
        .copy(out)
        .multiplyScalar(Math.cos(turn))
        .addScaledVector(up, Math.sin(turn))
        .multiplyScalar(Math.sin(along))
        .addScaledVector(hinge, Math.cos(along));
      row.push(parts.point(spot.copy(centre).addScaledVector(way, size * 1.13), way, own.lid, lid));
    }
    rows.push(row);
  }
  parts.sheet(rows);
}
/** How high the lid's edge stands over the middle of an open eye, and how far it comes down. */
const LID_OPEN = 0.62;
const LID_FALL = 1.35;

/**
 * Joins the parts to the skin. The body's own points may still be moved by its
 * breath and ears: they share one store with the joined surface, and `sync`
 * says that they have changed.
 */
export function joinParts(model: THREE.Object3D, mesh: THREE.SkinnedMesh, parts: AnimalParts) {
  const body = mesh.geometry;
  const { position, normal } = body.attributes;
  const count = position.count,
    more = parts.swatch.length;
  model.updateMatrixWorld(true);
  const head = mesh.skeleton.bones.find((b) => b.name === 'head' || b.name === 'Head');
  if (!head) return null;
  // From the animal's metres into the file's own measure.
  const { bones, boneInverses } = mesh.skeleton;
  const restSkin = new THREE.Matrix4().multiplyMatrices(bones[0].matrixWorld, boneInverses[0]);
  const toFile = new THREE.Matrix4()
    .copy(model.matrixWorld)
    .invert()
    .multiply(mesh.matrixWorld)
    .multiply(mesh.bindMatrixInverse)
    .multiply(restSkin)
    .multiply(mesh.bindMatrix)
    .invert();
  const turnToFile = new THREE.Matrix3().getNormalMatrix(toFile);
  const under = (parent: THREE.Object3D, name: string, at: THREE.Vector3) => {
    const bone = new THREE.Bone();
    bone.name = name;
    parent.add(bone);
    bone.matrixWorld
      .copy(model.matrixWorld)
      .multiply(new THREE.Matrix4().makeTranslation(at.x, at.y, at.z));
    bone.matrix.copy(parent.matrixWorld).invert().multiply(bone.matrixWorld);
    bone.matrix.decompose(bone.position, bone.quaternion, bone.scale);
    // It stands as the model stands, so a hinge in the model's frame is one in its own.
    return { bone, rest: bone.quaternion.clone() };
  };
  const lids = parts.lids.map(({ name, at, hinge, fall }) => ({
    ...under(head, name, at),
    hinge,
    fall,
  }));
  const swings = parts.joints.flatMap(({ name, parent, at }) => {
    const above = bones.find((b) => b.name === parent);
    return above ? [under(above, name, at)] : [];
  });
  const added = [...lids, ...swings].map((l) => l.bone);
  const skeleton = new THREE.Skeleton(
    [...bones, ...added],
    [...boneInverses, ...added.map((b) => b.matrixWorld.clone().invert().multiply(restSkin))]
  );
  const joints = new Map(skeleton.bones.map((b, i) => [b.name.toLowerCase(), i]));

  const geometry = new THREE.BufferGeometry();
  geometry.name = `${body.name || 'animal'}-dressed`;
  const own = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const all = new Float32Array((count + more) * 3);
    for (let v = 0; v < count; v += 1)
      all.set([attribute.getX(v), attribute.getY(v), attribute.getZ(v)], v * 3);
    return all;
  };
  const places = own(position),
    ways = own(normal);
  const p = new THREE.Vector3();
  for (let v = 0; v < more; v += 1) {
    p.fromArray(parts.position, v * 3)
      .applyMatrix4(toFile)
      .toArray(places, (count + v) * 3);
    p.fromArray(parts.normal, v * 3)
      .applyMatrix3(turnToFile)
      .normalize()
      .toArray(ways, (count + v) * 3);
  }
  const uv = new Float32Array((count + more) * 2);
  for (let v = 0; v < count; v += 1)
    uv.set([body.attributes.uv.getX(v), body.attributes.uv.getY(v)], v * 2);
  for (let v = 0; v < more; v += 1) uv.set(swatchUv(parts.swatch[v]), (count + v) * 2);
  const skinIndex = new Uint16Array((count + more) * 4),
    skinWeight = new Float32Array((count + more) * 4);
  for (let v = 0; v < count; v += 1)
    for (let n = 0; n < 4; n += 1) {
      skinIndex[v * 4 + n] = body.attributes.skinIndex.getComponent(v, n);
      skinWeight[v * 4 + n] = body.attributes.skinWeight.getComponent(v, n);
    }
  parts.holds.forEach((hold, v) =>
    hold.forEach(([joint, share], n) => {
      const at = joints.get(joint);
      if (at === undefined) throw new Error(`No joint called ${joint}`);
      skinIndex[(count + v) * 4 + n] = at;
      skinWeight[(count + v) * 4 + n] = share;
    })
  );
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(ways, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  const index = new Uint16Array(body.index!.count + parts.index.length);
  for (let i = 0; i < body.index!.count; i += 1) index[i] = body.index!.getX(i);
  parts.index.forEach((v, i) => (index[body.index!.count + i] = v + count));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  // The parts take no share in the lying shapes: they sit where their joints put them.
  for (const key of ['position', 'normal'] as const) {
    const given = body.morphAttributes[key];
    if (!given) continue;
    geometry.morphAttributes[key] = given.map((target) => {
      const all = new Float32Array((count + more) * 3);
      all.set((target as THREE.BufferAttribute).array.subarray(0, count * 3));
      return new THREE.BufferAttribute(all, 3);
    });
  }
  geometry.morphTargetsRelative = body.morphTargetsRelative;
  const moved = [position, normal] as THREE.BufferAttribute[];
  const shared = [geometry.attributes.position, geometry.attributes.normal].map(
    (a) => a as THREE.BufferAttribute
  );
  const moves = moved.map(
    (a) => a.usage === THREE.DynamicDrawUsage && a.array instanceof Float32Array
  );
  if (moves.every(Boolean)) {
    moved.forEach((a, i) => {
      a.array = (shared[i].array as Float32Array).subarray(0, count * 3);
      shared[i].setUsage(THREE.DynamicDrawUsage);
    });
  }
  const influences = mesh.morphTargetInfluences;
  mesh.geometry = geometry;
  mesh.bind(skeleton, mesh.bindMatrix);
  if (influences && geometry.morphAttributes.position) {
    mesh.updateMorphTargets();
    mesh.morphTargetInfluences = influences;
  }
  const turn = new THREE.Quaternion();
  let shut = -1;
  return {
    /** Call when the breath or the ears have moved the body's own points. */
    sync() {
      if (moves.every(Boolean)) for (const a of shared) a.needsUpdate = true;
    },
    /** 0 open, 1 shut. */
    blink(amount: number) {
      if (amount === shut) return;
      shut = amount;
      for (const { bone, hinge, fall, rest } of lids)
        bone.quaternion.copy(rest).multiply(turn.setFromAxisAngle(hinge, fall * amount));
    },
    /** A tail of hair swings from its root, the lower half a little more. */
    swing(angle: number) {
      swings.forEach(({ bone, rest }, n) =>
        bone.quaternion.copy(rest).multiply(turn.setFromAxisAngle(ACROSS, angle * (n ? 0.8 : 1)))
      );
    },
    dispose() {
      for (const b of added) b.removeFromParent();
      mesh.geometry = body;
      geometry.dispose();
      skeleton.dispose();
    },
  };
}
export type JoinedParts = NonNullable<ReturnType<typeof joinParts>>;
