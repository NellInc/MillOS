/**
 * THE MARKET FROM AFAR (art entry C10): everybody the market brought, in one
 * draw. A person nearby is some sixteen draws and two past 80 m, which is a lot
 * for figures the height of a thumbnail. Past `FAR` metres each is a plainer
 * copy of their own far body, on their own bones, in one skin with the rest, so
 * they stand, walk and hand things over exactly as the whole person does.
 */
import * as THREE from 'three';

/** Metres out, and back in, at which the plain copy stands in for the person. */
export const FAR: CompanyReach = { out: 31, back: 28, gone: 150 };
export interface CompanyReach {
  readonly out: number;
  readonly back: number;
  readonly gone: number;
  /** Pieces of a body this big come together, metres; `PIECE` unless it is said (art E18). */
  readonly piece?: number;
  /** From so far that a hand is one piece, and near shades one colour (endLife). */
  readonly mittens?: boolean;
}
const FINGER = /^(?:Thumb|Index|Middle|Ring|Pinky)\d/;
/** Pieces of a body this big come together: a pixel and a half at `FAR`. */
const PIECE = 0.052;
const BODY = /^worker-distant-(body|feet)$/;
/** Metres from the fountain at which the crowd still casts a shadow. */
const SHADOWS = 66;
const NOBODY = new THREE.Matrix4().makeScale(0, 0, 0);

export interface FarBody {
  readonly root: THREE.Object3D;
  /** What `root` shows close by, hidden while the copy stands in. */
  readonly near: THREE.Object3D;
  readonly meshes: readonly THREE.SkinnedMesh[];
  /** Their wheelchair, if they have one: drawn on the root's own frame. */
  readonly chair?: THREE.Object3D;
}

/** The parts of somebody's far body, once their model has loaded. */
export function farBodyOf(root: THREE.Object3D): FarBody | undefined {
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((part) => {
    if (BODY.test(part.name)) meshes.push(part as THREE.SkinnedMesh);
  });
  let near: THREE.Object3D | null = meshes[0] ?? null;
  while (near && near.parent !== root) near = near.parent;
  return near
    ? { root, near, meshes, chair: root.getObjectByName('mobility-wheelchair') }
    : undefined;
}

const at = new THREE.Vector3();
const facing = new THREE.Vector3();
const box = new THREE.Box3();

interface Pieces {
  position: number[];
  normal: number[];
  colour: number[];
  bone: number[];
  weight: number[];
  index: number[];
}

/** What a shape is coloured and which bones it hangs on, corner by corner. */
interface Corners {
  colour(i: number, channel: number): number;
  bone(i: number, k: number): number;
  weight(i: number, k: number): number;
  /** What a corner belongs to, where that is more than its first bone. */
  limb?(i: number): number;
  /** Steps of a colour that are told apart. */
  readonly tones?: number;
}

/** Adds one shape to `out`, its close-set corners drawn together. */
function plainer(
  { index, attributes }: THREE.BufferGeometry,
  into: THREE.Matrix4,
  corners: Corners,
  size: number,
  out: Pieces
) {
  const { position: p, normal: n } = attributes;
  if (!p || !n) return;
  const turned = new THREE.Matrix3().getNormalMatrix(into);
  const pieces = new Map<string, number>();
  const count: number[] = [];
  const start = out.position.length / 3;
  const to = new Uint32Array(p.count);
  const tones = corners.tones ?? 9;
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i).applyMatrix4(into);
    facing.fromBufferAttribute(n, i).applyMatrix3(turned).normalize();
    // Two colours never mix, and nor do an arm and the side it hangs against.
    const key = [
      Math.round(at.x / size),
      Math.round(at.y / size),
      Math.round(at.z / size),
      Math.round(corners.colour(i, 0) * tones),
      Math.round(corners.colour(i, 1) * tones),
      Math.round(corners.colour(i, 2) * tones),
      corners.limb?.(i) ?? corners.bone(i, 0),
    ].join();
    let piece = pieces.get(key);
    if (piece === undefined) {
      piece = count.length;
      pieces.set(key, piece);
      count.push(0);
      out.position.push(0, 0, 0);
      out.normal.push(0, 0, 0);
      for (let k = 0; k < 3; k++) out.colour.push(corners.colour(i, k));
      for (let k = 0; k < 4; k++) {
        out.bone.push(corners.bone(i, k));
        out.weight.push(corners.weight(i, k));
      }
    }
    const v = (start + piece) * 3;
    count[piece]++;
    for (let k = 0; k < 3; k++) {
      out.position[v + k] += at.getComponent(k);
      out.normal[v + k] += facing.getComponent(k);
    }
    to[i] = start + piece;
  }
  count.forEach((many, piece) => {
    const v = (start + piece) * 3;
    for (let k = 0; k < 3; k++) out.position[v + k] /= many;
    facing.fromArray(out.normal, v).normalize().toArray(out.normal, v);
  });
  const seen = new Set<string>();
  const corner = (i: number) => to[index ? index.getX(i) : i];
  for (let i = 0; i < (index ?? p).count; i += 3) {
    const [a, b, d] = [corner(i), corner(i + 1), corner(i + 2)];
    if (a === b || b === d || a === d) continue;
    const key = [a, b, d].sort((x, y) => x - y).join();
    if (seen.has(key)) continue;
    seen.add(key);
    out.index.push(a, b, d);
  }
}

const into = new THREE.Matrix4();

/** A far body, in the place its skin was bound. */
function skin(
  mesh: THREE.SkinnedMesh,
  first: number,
  size: number,
  mittens: boolean | undefined,
  out: Pieces
) {
  const { color, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!color || !skinIndex || !skinWeight) return;
  // A finger is one with the hand it is on: the first bone above it that is no finger.
  const { bones } = mesh.skeleton;
  const hands = bones.map((bone, i) => {
    let on: THREE.Object3D | null = bone;
    while (on && FINGER.test(on.name)) on = on.parent;
    const hand = bones.indexOf(on as THREE.Bone);
    return hand < 0 ? i : hand;
  });
  const corners: Corners = {
    colour: (i, k) => color.getComponent(i, k),
    bone: (i, k) => first + skinIndex.getComponent(i, k),
    weight: (i, k) => skinWeight.getComponent(i, k),
    ...(mittens && { limb: (i) => hands[skinIndex.getX(i)], tones: 5 }),
  };
  plainer(mesh.geometry, mesh.bindMatrix, corners, size, out);
}

/**
 * Something that keeps its shape, on what carries it: hair on a head, a chair on
 * its owner's root. A chair's spokes and casters are too fine to see from here.
 */
function rigid(thing: THREE.Object3D, on: THREE.Object3D, bone: number, size: number, out: Pieces) {
  on.updateWorldMatrix(true, false);
  thing.updateWorldMatrix(true, true);
  thing.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow) return;
    const { color } = mesh.material as THREE.MeshStandardMaterial;
    const dye = color.toArray();
    const shade = mesh.geometry.getAttribute('color');
    const corners: Corners = {
      colour: (i, k) => dye[k] * (shade?.getComponent(i, k) ?? 1),
      bone: () => bone,
      weight: (_, k) => (k ? 0 : 1),
    };
    into.copy(on.matrixWorld).invert().multiply(mesh.matrixWorld);
    plainer(mesh.geometry, into, corners, size, out);
  });
}

/** Everybody in one skin, on the bones they already have. */
export class MarketCompany {
  readonly mesh: THREE.SkinnedMesh;
  private readonly away: boolean[];
  private readonly shown: boolean[];
  private readonly spans: (readonly [first: number, inverses: readonly THREE.Matrix4[]])[] = [];
  /** Each body's own corners: only those of who is shown are in the drawn index. */
  private readonly corners: Uint32Array[] = [];

  constructor(
    readonly bodies: readonly FarBody[],
    private readonly middle: THREE.Vector3,
    private readonly reach: CompanyReach = FAR
  ) {
    const out: Pieces = { position: [], normal: [], colour: [], bone: [], weight: [], index: [] };
    const bones: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    for (const { meshes, root, chair } of bodies) {
      const { skeleton, bindMatrix, geometry } = meshes[0];
      box.setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
      const tall = box.applyMatrix4(bindMatrix).getSize(at);
      const size = ((reach.piece ?? PIECE) / 1.75) * Math.max(tall.x, tall.y, tall.z);
      const first = bones.length;
      const begins = out.index.length;
      for (const mesh of meshes) skin(mesh, first, size, reach.mittens, out);
      bones.push(...skeleton.bones);
      const own = [...skeleton.boneInverses];
      const head = root.getObjectByName('Head');
      const hair = root.getObjectByName('worker-authored-hair');
      for (const [thing, on, coarse] of [
        [chair, root, Math.max(0.045, reach.piece ?? 0)],
        [hair, head, Math.max(0.04, reach.piece ?? 0)],
      ] as const) {
        if (!thing || !on) continue;
        rigid(thing, on, bones.length, coarse, out);
        // Any object with a place in the world will do for a bone.
        bones.push(on as THREE.Bone);
        own.push(new THREE.Matrix4());
      }
      inverses.push(...own.map(() => NOBODY.clone()));
      this.spans.push([first, own]);
      this.corners.push(Uint32Array.from(out.index.slice(begins)));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colour, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.bone, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.weight, 4));
    geometry.setIndex(new THREE.Uint32BufferAttribute(out.index, 1));
    geometry.index?.setUsage(THREE.DynamicDrawUsage);
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.SkinnedMesh(
      geometry,
      new THREE.MeshStandardMaterial({
        name: 'market-company',
        vertexColors: true,
        roughness: 0.75,
        metalness: 0,
        side: (bodies[0].meshes[0].material as THREE.Material).side,
      })
    );
    this.mesh.name = 'market-company';
    this.mesh.bindMode = THREE.DetachedBindMode;
    this.mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // Wherever in the square they walk, and home.
    this.mesh.boundingSphere = new THREE.Sphere(middle, 48);
    this.mesh.visible = false;
    this.away = bodies.map(() => false);
    this.shown = bodies.map(() => false);
  }

  /** Who is far off now: they step out of their own model and into this one. */
  update(eye: THREE.Vector3) {
    let any = false;
    let changed = false;
    const { skeleton } = this.mesh;
    this.bodies.forEach(({ root, near, chair }, i) => {
      const d = eye.distanceTo(root.position);
      const away = d > (this.away[i] ? this.reach.back : this.reach.out);
      this.away[i] = away;
      near.visible = !away;
      if (chair) chair.visible = !away;
      const shown = away && root.visible && d < this.reach.gone;
      any ||= shown;
      if (shown === this.shown[i]) return;
      this.shown[i] = shown;
      changed = true;
      const [first, inverses] = this.spans[i];
      inverses.forEach((inverse, k) =>
        skeleton.boneInverses[first + k].copy(shown ? inverse : NOBODY)
      );
    });
    if (changed) this.draw();
    this.mesh.visible = any;
    // From the hills their shadows are a pixel or two, and cost the whole crowd again.
    this.mesh.castShadow = eye.distanceTo(this.middle) < SHADOWS;
  }

  /**
   * A body on no bones is not nothing: its corners lie on its joints, and the thin black
   * triangles between them showed through the person close by. So it is left out altogether.
   */
  private draw() {
    const { geometry } = this.mesh;
    const { index } = geometry;
    if (!index) return;
    let count = 0;
    this.corners.forEach((corners, i) => {
      if (!this.shown[i]) return;
      (index.array as Uint32Array).set(corners, count);
      count += corners.length;
    });
    index.needsUpdate = true;
    geometry.setDrawRange(0, count);
  }

  dispose() {
    for (const { near, chair } of this.bodies) {
      near.visible = true;
      if (chair) chair.visible = true;
    }
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.skeleton.dispose();
  }
}
