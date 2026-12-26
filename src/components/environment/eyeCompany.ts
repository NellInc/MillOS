/**
 * WHAT GOES ALONG WITH THE EYE.
 *
 * The temporal pass finds a pixel in the last picture from the camera's own
 * movement, as if the whole world stood still. The cab somebody drives, the
 * coach they sit in, their own body and whoever they ride along with do not
 * stand still: they keep up. Taken for the world, a dashboard on the move is
 * smeared as if it rushed past, and its edges are never smoothed.
 *
 * So the pass is told of them, as a few boxes, each fixed to something
 * with a matrix of its own. A cab is one box; a lorry's trailer and each carriage
 * behind an engine are others. A body is one for each of its bigger bones, because
 * an arm swings and a boot that is down stays in the world. A box is no bigger than
 * what is drawn in it: the wheat before a combine and the road under a coach stay
 * where they are.
 *
 * Everything is found by the name its own component gives it, as the ride-along
 * camera does.
 */
import { Box3, Matrix4, Vector3, type InstancedMesh, type Object3D, type SkinnedMesh } from 'three';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { galleryLift } from '../../stores/galleryLift';
import { route42 } from '../../stores/route42Ride';
import { useUIStore } from '../../stores/uiStore';
import { useWheelchairMode } from '../../stores/wheelchairMode';
import { MILL_SACK } from '../../utils/millSack';
import { useRideStore } from '../camera/rideStore';
import {
  findRideSubject,
  RIDE_SPECS,
  type RideKind,
  type RideSubject,
} from '../camera/rideSubjects';
import { beltEnds, beltRunOf, HALF_BELT } from '../conveyors/beltFrameCraft';
import { BELT_TOP, LINE_SACK } from '../conveyors/sackPath';

/** The most boxes one picture tells apart: a body's bones, its chair and the lift it stands in. */
export const MOST_PARTS = 18;
/** How far outside its box a surface may lie and still belong to it, metres. */
export const PART_SLACK = 0.04;

/** With its `min` beyond its `max`, nothing of it is drawn. */
export interface Part {
  readonly at: { readonly matrixWorld: Matrix4 };
  readonly min: Vector3;
  readonly max: Vector3;
  /** Asked for every picture, where the box may change. */
  readonly measure?: () => void;
}

const BODY = 'player-body';
const CHAIR = 'player-wheelchair';
const LIFT = 'lift-car';
const COACH = 'community-autonomous-village-bus';
/** What is drawn by itself and goes along: what they pull or push, and who steers. */
const WITH: Readonly<Record<string, readonly string[]>> = {
  'railway-engine': ['railway-coaches', 'railway-goods-van'],
  'bran-tractor': ['bran-trailer'],
  'village-courier': ['community-flour-handcart', 'courier-cart-load'],
  'canal-boat-under-way': ['canal-steerer'],
};
/** Part of a lorry, and swings on its own. */
const TRAILER = 'truck-trailer';
/** A box a click has to meet is a rough one. These keep their size, so theirs is measured. */
const MEASURED: readonly RideKind[] = ['truck', 'train', 'bus', 'farm', 'boat'];
/** How far one of them may stick out of it to either side, metres. */
const SPARE = 0.6;
/** Room round somebody for what they hold, metres. */
const HOLDS = 0.3;
/** What stands or rolls on the ground ends above it, or the ground would go along. */
const OFF_GROUND = PART_SLACK + 0.02;
/**
 * A road is drawn with its depth brought a pixel or two nearer, to cover the grass, and from
 * where a lorry is looked at a pixel is some centimetres. A cyclist leans into a bend, and the
 * box leans too. The foot of a tyre stands still on the road anyway.
 */
const OFF_ROAD = PART_SLACK + 0.1;
/** After so many pictures a thing is measured again: a door has closed, or finer parts are drawn close by. */
const LOOK_AGAIN = 60;
const MOST_BONES = MOST_PARTS - 2;
const NOBODY: readonly Part[] = [];
const { main, transfer, shipping } = CONVEYOR_LAYOUT;
/**
 * The three belts' rubber and what lies on it, in the world: with its slack each box ends
 * where the rubber does. The cover plates beside it and the rollers at the corners stand still.
 */
const BELTS = [main, transfer, shipping].map(({ position: [x, , z], length, rotationY }) => {
  const [from, to] = beltEnds(beltRunOf(length));
  return new Box3(
    new Vector3(from + PART_SLACK, BELT_TOP, PART_SLACK - HALF_BELT),
    new Vector3(to - PART_SLACK, BELT_TOP + LINE_SACK.height, HALF_BELT - PART_SLACK)
  ).applyMatrix4(new Matrix4().makeRotationY(rotationY).setPosition(x, 0, z));
});

const point = new Vector3();
const place = new Matrix4();

/** A body's bigger bones, each with the box its own skin fills. A finger counts to its hand. */
export function bonesOf({ geometry, skeleton, bindMatrix }: SkinnedMesh): Part[] {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const { index, drawRange } = geometry;
  const { bones, boneInverses } = skeleton;
  const boxes = bones.map(() => new Box3());
  const end = Math.min((index ?? position).count, drawRange.start + drawRange.count);
  // Some thousands of its corners will do: a box has slack.
  const step = Math.max(1, Math.floor((end - drawRange.start) / 8000));
  for (let i = drawRange.start; i < end; i += step) {
    const vertex = index ? index.getX(i) : i;
    let most = 0;
    for (let k = 1; k < 4; k += 1)
      if (skinWeight.getComponent(vertex, k) > skinWeight.getComponent(vertex, most)) most = k;
    const bone = skinIndex.getComponent(vertex, most);
    point.fromBufferAttribute(position, vertex).applyMatrix4(bindMatrix);
    boxes[bone].expandByPoint(point.applyMatrix4(boneInverses[bone]));
  }
  const size = (bone: number) => boxes[bone].getSize(point).length();
  const bySize = bones
    .map((_, bone) => bone)
    .filter((bone) => !boxes[bone].isEmpty())
    .sort((a, b) => size(b) - size(a));
  const big = bySize.slice(0, MOST_BONES);
  for (const bone of bySize.slice(MOST_BONES)) {
    const joint = boneInverses[bone].clone().invert();
    const away = (other: number) =>
      point.setFromMatrixPosition(joint).applyMatrix4(boneInverses[other]).length();
    const nearest = big.reduce((a, b) => (away(b) < away(a) ? b : a));
    boxes[nearest].union(boxes[bone].applyMatrix4(joint.premultiply(boneInverses[nearest])));
  }
  // The smallest first: a hand beside a thigh lies in both their boxes, and the first keeps it.
  return big
    .reverse()
    .map((bone) => ({ at: bones[bone], min: boxes[bone].min, max: boxes[bone].max }));
}

/**
 * One box round every solid thing that is drawn under an object, in its own axes.
 * Smoke and glass leave no depth behind, so no pixel of the picture is theirs. What
 * lies in one of `others`, parts already, is left to that: the wheels of a tractor
 * and of its trailer are drawn as one.
 */
function boxOf(
  object: Object3D,
  trim?: (box: Box3) => void,
  others: readonly Part[] = NOBODY
): Part {
  const box = new Box3();
  const one = new Box3();
  const back = new Matrix4();
  const toOther = others.map(() => new Matrix4());
  let pictures = 0;
  const add = (child: Object3D) => {
    if (!child.visible || others.some(({ at }) => at === child)) return;
    const { geometry, material, isInstancedMesh, count } = child as InstancedMesh;
    if (geometry && [material].flat().some(({ depthWrite }) => depthWrite)) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      // A wheel is drawn as often as there are wheels.
      for (let i = 0; i < (isInstancedMesh ? count : 1); i += 1) {
        place.identity();
        if (isInstancedMesh) (child as InstancedMesh).getMatrixAt(i, place);
        place.premultiply(child.matrixWorld);
        const taken = others.some(({ min, max }, k) => {
          geometry.boundingBox!.getCenter(point).applyMatrix4(place).applyMatrix4(toOther[k]);
          return one.set(min, max).containsPoint(point);
        });
        if (taken) continue;
        // Turned once: a box grows each time it is turned.
        box.union(one.copy(geometry.boundingBox!).applyMatrix4(place.premultiply(back)));
      }
    }
    child.children.forEach(add);
  };
  const measure = () => {
    pictures += 1;
    if (pictures % LOOK_AGAIN !== 1) return;
    object.updateWorldMatrix(true, true);
    back.copy(object.matrixWorld).invert();
    others.forEach(({ at }, k) => toOther[k].copy(at.matrixWorld).invert());
    box.makeEmpty();
    add(object);
    trim?.(box);
  };
  measure();
  return { at: object, min: box.min, max: box.max, measure };
}

/** The same for what rolls: from `low` up, and no wider than `half` to either side, as a door may stand open. */
const rolling = (object: Object3D, half: number, low: number, others?: readonly Part[]): Part =>
  boxOf(
    object,
    ({ min, max }) => {
      min.set(Math.max(min.x, -half), low, min.z);
      max.x = Math.min(max.x, half);
    },
    others
  );

/** Each of some equal things that are drawn together. */
function eachOf(mesh: InstancedMesh): Part[] {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!.clone();
  // Down to the rails: their wheels are drawn by themselves.
  min.y = OFF_ROAD;
  return Array.from({ length: mesh.count }, (_, i) => {
    const its = new Matrix4();
    const at = {
      get matrixWorld() {
        mesh.getMatrixAt(i, its);
        return its.premultiply(mesh.matrixWorld);
      },
    };
    return { at, min, max };
  });
}

/** A sack and, while it lies on one, the belt from end to end with all the sacks on it. */
function sackAndBelt(sack: RideSubject): Part[] {
  const { width, height, length } = MILL_SACK;
  const at = { matrixWorld: new Matrix4() };
  const box = new Box3();
  const measure = () => {
    at.matrixWorld.makeTranslation(point.setFromMatrixPosition(sack.matrix()));
    box.makeEmpty();
    const belt = BELTS.find((one) => one.containsPoint(point));
    if (belt) box.copy(belt).translate(point.negate());
  };
  measure();
  return [
    {
      at: { matrixWorld: sack.matrix() },
      // Its zero is its middle.
      min: new Vector3(-width / 2, OFF_GROUND - height / 2, -length / 2),
      max: new Vector3(width, height, length).multiplyScalar(0.5),
    },
    { at, min: box.min, max: box.max, measure },
  ];
}

/** Who carries the eye now, by name. */
function carrier(): string | null {
  const { riding } = useRideStore.getState();
  if (riding || !useUIStore.getState().fpsMode) return riding;
  const { drivenId } = useForkliftDriveStore.getState();
  return drivenId ?? (route42.riding ? COACH : useWheelchairMode.getState().enabled ? CHAIR : BODY);
}

export class EyeCompany {
  private who: string | null = null;
  private parts = NOBODY;
  /** The same, and the lift car they stand in. */
  private aloft = NOBODY;
  private ride?: RideSubject;
  private body?: Object3D;
  private wait = 0;

  /** Asked once for each picture, when everything is where it is drawn. */
  now(scene: Object3D): readonly Part[] {
    const who = carrier();
    if (who !== this.who) {
      this.who = who;
      this.ride = this.body = undefined;
      this.wait = 0;
    }
    if (!who) return NOBODY;
    if (!this.ride?.read(point) && !this.body?.parent) {
      this.ride = this.body = undefined;
      // Not there yet: the whole scene is not searched on every frame.
      if (this.wait > 0) this.wait -= 1;
      else if (!this.find(scene, who)) this.wait = 30;
    }
    for (const part of this.ride ? this.parts : this.aloft) part.measure?.();
    if (this.ride) return this.parts;
    if (!this.body?.visible) return NOBODY;
    return galleryLift.moving ? this.aloft : this.parts;
  }

  private find(scene: Object3D, who: string): boolean {
    if (who !== BODY && who !== CHAIR) {
      const ride = findRideSubject(scene, who);
      if (!ride?.read(point)) return false;
      const [half, height, tail, nose] = RIDE_SPECS[ride.kind].body;
      const wide = half + SPARE;
      let own: Object3D | undefined;
      // By its matrix: its name may be on two, one of them empty.
      scene.traverse((object) => {
        if (object.matrixWorld === ride.matrix()) own = object;
      });
      const along = (WITH[ride.id] ?? []).map((name) => scene.getObjectByName(name));
      const pulled = [own?.getObjectByName(TRAILER), ...along].flatMap((object) => {
        if (!object) return [];
        return (object as InstancedMesh).isInstancedMesh
          ? eachOf(object as InstancedMesh)
          : [rolling(object, wide, OFF_ROAD)];
      });
      // Of a long train the nearest carriages, and room for the engine: the shaders take no more.
      const parts = pulled.slice(0, MOST_PARTS - 1);
      if (own && MEASURED.includes(ride.kind)) {
        parts.push(rolling(own, wide, OFF_ROAD, [...parts]));
      } else if (ride.kind === 'sack') {
        parts.push(...sackAndBelt(ride));
      } else {
        const room = ride.kind === 'person' ? HOLDS : 0;
        const low = ride.kind === 'cyclist' ? OFF_ROAD : OFF_GROUND;
        const at = {
          get matrixWorld() {
            return ride.matrix();
          },
        };
        parts.push({
          at,
          min: new Vector3(-half - room, low, tail - room),
          max: new Vector3(half + room, height, nose + room),
        });
      }
      this.ride = ride;
      this.parts = parts;
      return true;
    }
    const body = scene.getObjectByName(BODY) as SkinnedMesh | undefined;
    const chair = who === CHAIR ? scene.getObjectByName(CHAIR) : undefined;
    if (!body?.isSkinnedMesh || (who === CHAIR && !chair)) return false;
    const lift = scene.getObjectByName(LIFT);
    this.body = body;
    this.parts = [...bonesOf(body), ...(chair ? [rolling(chair, Infinity, OFF_GROUND)] : [])];
    this.aloft = [...this.parts, ...(lift ? [boxOf(lift)] : [])];
    return true;
  }
}
