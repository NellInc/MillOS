/**
 * What a player can ride along with (art entry H3): where it is in the scene,
 * the box a click has to meet, and how the camera likes to stand behind it.
 *
 * Everything is found by the name its own component gives it, so nothing that
 * moves had to be changed to be followed.
 */
import { Matrix4, Vector3, type InstancedMesh, type Object3D } from 'three';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';

export type RideKind =
  | 'truck'
  | 'train'
  | 'bus'
  | 'farm'
  | 'boat'
  | 'forklift'
  | 'cyclist'
  | 'person'
  | 'sack';

export interface RideSpec {
  /** The thing's own box, in its own axes with its nose at +z: half width, height, tail, nose. */
  readonly body: readonly [half: number, height: number, tail: number, nose: number];
  /** Where the camera looks: metres up, and forward of the thing's origin. */
  readonly look: readonly [up: number, forward: number];
  /** Where it stands: metres back and up from there, and degrees round to one side. */
  readonly stand: readonly [back: number, up: number, side: number];
  /** The rope's length: moves shorter than this don't swing the camera round. */
  readonly rope: number;
  /** It reverses for a good way, and the camera must not take that for a turn. */
  readonly backs?: boolean;
}

export const RIDE_SPECS: Readonly<Record<RideKind, RideSpec>> = {
  truck: {
    body: [1.5, 4.2, -12.2, 4.5],
    look: [2.2, -3],
    stand: [18, 5, 26],
    rope: 9,
    backs: true,
  },
  train: { body: [1.7, 4.6, -9, 7], look: [2.4, -4], stand: [21, 5.5, 34], rope: 8 },
  bus: { body: [1.4, 3.3, -5, 5], look: [1.6, 0], stand: [13, 3.6, 24], rope: 6 },
  farm: { body: [2.4, 4, -6, 5], look: [1.8, 0], stand: [15, 4.6, 28], rope: 6 },
  boat: { body: [1.3, 2.4, -9, 9], look: [1.1, 0], stand: [16, 4.4, 30], rope: 6 },
  forklift: { body: [0.9, 2.4, -1.6, 2.4], look: [1.1, 0.2], stand: [6.4, 2.1, 30], rope: 3 },
  cyclist: { body: [0.45, 1.9, -1, 1], look: [1.1, 0], stand: [5, 1.1, 24], rope: 2.5 },
  person: { body: [0.4, 1.85, -0.4, 0.4], look: [1.25, 0], stand: [3.7, 0.65, 26], rope: 1.2 },
  sack: { body: [0.45, 0.5, -0.45, 0.45], look: [0.2, 0], stand: [2.6, 0.95, 30], rope: 1.2 },
};

/** A sack has no name of its own: `sack:` and its place along the belt when it was picked. */
const SACK = 'sack:';
const SACK_MESHES = /^(belt-sacks|line-sacks-(?!.*print))/;

const NAMED: Readonly<Record<string, RideKind>> = {
  'shipping-truck': 'truck',
  'receiving-truck': 'truck',
  'railway-engine': 'train',
  'community-autonomous-village-bus': 'bus',
  'field-combine': 'farm',
  'valley-tractor': 'farm',
  'bran-tractor': 'farm',
  'valley-cyclist': 'cyclist',
  'canal-boat-under-way': 'boat',
  'forklift-1': 'forklift',
  'forklift-2': 'forklift',
  ...Object.fromEntries(COMMUNITY_ROSTER.map(({ id }) => [id, 'person' as const])),
  'village-cyclist': 'cyclist',
};

export const rideKind = (id: string): RideKind | undefined =>
  id.startsWith(SACK) ? 'sack' : NAMED[id];

export interface RideSubject {
  readonly id: string;
  readonly kind: RideKind;
  /** Writes where it is now. False once it has gone out of sight for good. */
  read(position: Vector3): boolean;
  /** Which way it faces, for a thing that is standing still. */
  facing(): number;
  /** Its place in the world, for a click to meet its box. */
  readonly matrix: () => Matrix4;
}

const inSight = (object: Object3D): boolean => {
  let at: Object3D | null = object;
  while (at) {
    if (!at.visible) return false;
    if (!at.parent) return at.type === 'Scene';
    at = at.parent;
  }
  return false;
};

const nose = new Vector3();
const yawOf = (matrix: Matrix4): number => {
  nose.setFromMatrixColumn(matrix, 2);
  return Math.atan2(nose.x, nose.z);
};

const named = (object: Object3D, id: string, kind: RideKind): RideSubject => ({
  id,
  kind,
  read(position) {
    if (!inSight(object)) return false;
    object.updateWorldMatrix(true, false);
    position.setFromMatrixPosition(object.matrixWorld);
    return true;
  },
  facing: () => yawOf(object.matrixWorld),
  matrix: () => object.matrixWorld,
});

const placed = new Matrix4();
const spot = new Vector3();

/** Calls back for every whole sack on the line, with its matrix in the world. */
function eachSack(meshes: readonly InstancedMesh[], see: (matrix: Matrix4) => void): void {
  for (const mesh of meshes) {
    if (!inSight(mesh)) continue;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, placed);
      placed.premultiply(mesh.matrixWorld);
      // A slot with no sack in it is drawn a hundredth of the size.
      if (spot.setFromMatrixColumn(placed, 1).lengthSq() > 0.25) see(placed);
    }
  }
}

function sack(meshes: readonly InstancedMesh[], start: Vector3): RideSubject {
  const last = start.clone();
  const ahead = start.clone();
  const run = new Vector3();
  const matrix = new Matrix4().makeTranslation(start);
  // The belt has run on since the click; after that a sack is where its last
  // step points, however long the frame, and the next sack is farther off.
  let reach = 3;
  return {
    id: `${SACK}${start.x.toFixed(2)},${start.y.toFixed(2)},${start.z.toFixed(2)}`,
    kind: 'sack',
    read(position) {
      let best = reach;
      eachSack(meshes, (m) => {
        const d = spot.setFromMatrixPosition(m).distanceTo(ahead);
        if (d < best) {
          best = d;
          matrix.copy(m);
        }
      });
      if (best === reach) return false;
      position.setFromMatrixPosition(matrix);
      if (reach < 3) run.subVectors(position, last);
      last.copy(position);
      ahead.addVectors(position, run);
      reach = reach === 3 ? 1.2 : 0.7;
      return true;
    },
    facing: () => 0,
    matrix: () => matrix,
  };
}

const sackMeshes = (scene: Object3D): InstancedMesh[] => {
  const found: InstancedMesh[] = [];
  scene.traverse((object) => {
    if (SACK_MESHES.test(object.name) && (object as InstancedMesh).isInstancedMesh)
      found.push(object as InstancedMesh);
  });
  return found;
};

/** What somebody is sitting in, if they are: the camera goes with that instead. */
const carrier = (person: RideSubject, all: readonly RideSubject[]): RideSubject | undefined => {
  const at = new Vector3().setFromMatrixPosition(person.matrix());
  return all.find((other) => {
    if (other.kind === 'person' || other.kind === 'cyclist' || other.kind === 'sack') return false;
    const [half, height, tail, front] = RIDE_SPECS[other.kind].body;
    spot.copy(at).applyMatrix4(placed.copy(other.matrix()).invert());
    return (
      Math.abs(spot.x) < half && spot.y > -0.2 && spot.y < height && spot.z > tail && spot.z < front
    );
  });
};

function everything(scene: Object3D): RideSubject[] {
  const found: RideSubject[] = [];
  scene.traverseVisible((object) => {
    const kind = NAMED[object.name];
    if (!kind) return;
    // A thing drawn two ways, near and far, keeps one of its groups empty.
    if (kind !== 'person' && object.children.length === 0) return;
    if (found.some(({ id }) => id === object.name)) return;
    found.push(named(object, object.name, kind));
  });
  const meshes = sackMeshes(scene);
  eachSack(meshes, (m) => found.push(sack(meshes, new Vector3().setFromMatrixPosition(m))));
  return found;
}

/** Everything in sight that can be ridden with. For a click and for the film, never per frame. */
export function rideSubjects(scene: Object3D): RideSubject[] {
  const all = everything(scene);
  return all.filter((subject) => subject.kind !== 'person' || !carrier(subject, all));
}

/** One of them by its name. A plain `sack:` is any sack that is well on its way. */
export function findRideSubject(scene: Object3D, id: string): RideSubject | undefined {
  const all = everything(scene);
  const exact = all.find((subject) => subject.id === id);
  if (exact?.kind === 'person') return carrier(exact, all) ?? exact;
  if (exact || !id.startsWith(SACK)) return exact;
  const at = id.slice(SACK.length).split(',').map(Number);
  const sacks = all.filter(({ kind }) => kind === 'sack');
  if (at.length !== 3 || at.some(Number.isNaN)) return sacks[Math.floor(sacks.length / 2)];
  // The belt has run on a little since the click.
  const from = new Vector3(...(at as [number, number, number]));
  const away = (s: RideSubject) => spot.setFromMatrixPosition(s.matrix()).distanceTo(from);
  return sacks.sort((a, b) => away(a) - away(b)).find((s) => away(s) < 3);
}
