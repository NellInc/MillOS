import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { galleryLift } from '../../stores/galleryLift';
import { CANAL_HANDS } from '../../simulation/canalWork';
import { cyclistRound } from '../../simulation/villageRounds';
import { route42 } from '../../stores/route42Ride';
import { useUIStore } from '../../stores/uiStore';
import { useWheelchairMode } from '../../stores/wheelchairMode';
import { getMillSackGeometry } from '../../utils/millSack';
import { stepLength, type WalkerNow } from '../../utils/walkRig';
import { useRideStore } from '../camera/rideStore';
import { RIDE_SPECS } from '../camera/rideSubjects';
import {
  beltEnds,
  beltRunOf,
  createBeltFrame,
  createBeltLoop,
  createBeltRollers,
  HALF_BELT,
} from '../conveyors/beltFrameCraft';
import { beltCovers, beltGuides } from '../conveyors/beltGuides';
import {
  BELT_TOP,
  entryDistance,
  LINE_END,
  LINE_SACK,
  LINE_SACK_SCALE,
  packerOfSlot,
  sackLie,
  sackPlace,
} from '../conveyors/sackPath';
import { getPlayerKit } from '../onFoot/playerKit';
import { PlayerPose } from '../onFoot/playerPose';
import { bonesOf, EyeCompany, MOST_PARTS, PART_SLACK, type Part } from './eyeCompany';

const walks = (fpsMode: boolean) => useUIStore.setState({ fpsMode });
const drives = (drivenId: string | null) => useForkliftDriveStore.setState({ drivenId });
const rides = (riding: string | null) => useRideStore.setState({ riding });
beforeEach(() => walks(true));
afterEach(() => {
  vi.restoreAllMocks();
  walks(false);
  drives(null);
  rides(null);
  useWheelchairMode.setState({ enabled: false });
  galleryLift.moving = false;
  route42.riding = false;
});

/** A thing under one name with something in it, as the scene has them. */
const thing = (name: string, size: readonly [number, number, number]) => {
  const group = new THREE.Group();
  group.name = name;
  group.add(new THREE.Mesh(new THREE.BoxGeometry(...size)));
  return group;
};
/** A body of two bones, a metre apart, and a finger at the end of the second. */
const small = () => {
  const bones = [0, 1, 1.4].map((y) => {
    const bone = new THREE.Bone();
    bone.position.y = y;
    return bone;
  });
  const parts = [0.6, 0.5, 0.05].map((size, i) => {
    const part = new THREE.BoxGeometry(size, size, size).translate(0, bones[i].position.y, 0);
    const count = part.getAttribute('position').count;
    return { part, count, i };
  });
  const all = parts.reduce((n, { count }) => n + count, 0);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(all * 3), 3);
  const skinIndex = new THREE.BufferAttribute(new Uint16Array(all * 4), 4);
  const skinWeight = new THREE.BufferAttribute(new Float32Array(all * 4), 4);
  const index: number[] = [];
  let at = 0;
  for (const { part, count, i } of parts) {
    index.push(...Array.from(part.index!.array, (v) => v + at));
    for (let v = 0; v < count; v += 1, at += 1) {
      position.setXYZ(
        at,
        ...(part.getAttribute('position').array.slice(v * 3, v * 3 + 3) as unknown as [
          number,
          number,
          number,
        ])
      );
      skinIndex.setXYZW(at, 0, i, 0, 0);
      skinWeight.setXYZW(at, 0.2, 0.8, 0, 0);
    }
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('skinIndex', skinIndex);
  geometry.setAttribute('skinWeight', skinWeight);
  geometry.setIndex(index);
  const body = new THREE.SkinnedMesh(geometry);
  body.name = 'player-body';
  body.add(...bones);
  body.updateMatrixWorld(true);
  body.bind(new THREE.Skeleton(bones));
  return body;
};
/** Where the nearest box says a point of the world was, as the shader works it out. */
const wasAt = (
  world: THREE.Vector3,
  parts: readonly Part[],
  now: readonly THREE.Matrix4[],
  then: readonly THREE.Matrix4[]
): THREE.Vector3 | null => {
  let nearest = PART_SLACK;
  let found: THREE.Vector3 | null = null;
  parts.forEach(({ min, max }, i) => {
    const at = world.clone().applyMatrix4(now[i].clone().invert());
    const away = at.distanceTo(at.clone().clamp(min, max));
    if (away >= nearest) return;
    nearest = away;
    found = at.applyMatrix4(then[i]);
  });
  return found;
};

it('finds every bit of the player where it was a picture ago, walking and turning', () => {
  const { mesh, ...pose } = (() => {
    const made = new PlayerPose(getPlayerKit());
    return { mesh: made.mesh, update: made.update.bind(made) };
  })();
  const parts = bonesOf(mesh);
  expect(parts.length).toBeLessThanOrEqual(MOST_PARTS - 2);
  const camera = new THREE.PerspectiveCamera();
  const now: WalkerNow = {
    eye: new THREE.Vector3(),
    eyeHeight: 1.7,
    vx: 0,
    vz: 0,
    speed: 1.4,
    steps: 0,
    grounded: true,
    climbing: false,
    carried: false,
    chair: false,
    dt: 1 / 60,
    cut: true,
    segments: 64,
  };
  camera.position.set(60, 1.7, -60);
  const corners: number[] = [];
  for (let i = 0; i < 400; i += 1)
    corners.push(mesh.geometry.index!.getX(Math.floor((i / 400) * mesh.geometry.drawRange.count)));
  const skin = () => {
    mesh.skeleton.update();
    return corners.map((i) =>
      mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)
    );
  };
  const places = () => parts.map(({ at }) => at.matrixWorld.clone());
  const off: number[] = [];
  const moved: number[] = [];
  let before: { skin: THREE.Vector3[]; places: THREE.Matrix4[] } | null = null;
  for (let i = 0; i < 70; i += 1) {
    const yaw = i * 0.012;
    now.vx = -Math.sin(yaw) * now.speed;
    now.vz = -Math.cos(yaw) * now.speed;
    camera.position.x += now.vx * now.dt;
    camera.position.z += now.vz * now.dt;
    camera.rotation.set(-1.2, yaw, 0, 'YXZ');
    now.steps += (now.speed * now.dt) / stepLength(now.speed);
    now.eye.copy(camera.position);
    camera.updateMatrixWorld();
    pose.update(camera, now, 0);
    now.cut = false;
    const after = { skin: skin(), places: places() };
    if (before && i % 7 === 0)
      after.skin.forEach((at, k) => {
        const was = wasAt(at, parts, after.places, before!.places);
        off.push(was ? was.distanceTo(before!.skin[k]) : 1);
        moved.push(at.distanceTo(before!.skin[k]));
      });
    before = after;
  }
  const at = (list: number[], share: number) =>
    list.sort((a, b) => a - b)[Math.floor(list.length * share)];
  // Half of it moves 15 mm and more from one picture to the next. The boxes place it far closer.
  expect(at(moved, 0.5)).toBeGreaterThan(0.015);
  expect(at(off, 0.5)).toBeLessThan(0.0002);
  expect(at(off, 0.9)).toBeLessThan(0.003);
  expect(at(off, 0.95)).toBeLessThan(0.006);
}, 30_000);

it('counts a small bone to the nearest big one, and leaves nothing of the skin out', () => {
  const body = small();
  const parts = bonesOf(body);
  expect(parts).toHaveLength(3);
  expect(parts.map(({ max }) => +max.x.toFixed(3))).toEqual([0.025, 0.25, 0.3]);
  const kit = bonesOf(new PlayerPose(getPlayerKit()).mesh);
  const names = kit.map(({ at }) =>
    (at as THREE.Bone).position.toArray().map((n) => +n.toFixed(2))
  );
  // Both hands are among them, with their fingers: 18 cm from the wrist to the tips.
  const hands = kit.filter(
    ({ min, max }, i) => Math.abs(names[i][0]) > 0.2 && max.y < 0.01 && min.y > -0.2
  );
  expect(hands).toHaveLength(2);
  for (const { min } of hands) expect(min.y).toBeLessThan(-0.15);
});

it('goes along with the body on foot, and with nothing while it is out of sight', () => {
  const scene = new THREE.Scene();
  const body = small();
  scene.add(body);
  const company = new EyeCompany();
  expect(company.now(scene)).toHaveLength(3);
  body.visible = false;
  expect(company.now(scene)).toHaveLength(0);
  body.visible = true;
  expect(company.now(scene)).toHaveLength(3);
  walks(false);
  expect(company.now(scene)).toHaveLength(0);
});

it('takes the chair along, and the lift car while it moves', () => {
  const scene = new THREE.Scene();
  const chair = thing('player-wheelchair', [0.7, 1, 1.2]);
  const car = thing('lift-car', [2, 2.4, 2.4]);
  car.position.set(16, 3, -4);
  chair.position.set(16, 3, -4);
  scene.add(small(), chair, car);
  const company = new EyeCompany();
  expect(company.now(scene)).toHaveLength(3);
  galleryLift.moving = true;
  const aloft = company.now(scene);
  expect(aloft).toHaveLength(4);
  expect(aloft[3].at).toBe(car);
  expect(aloft[3].max.toArray()).toEqual([1, 1.2, 1.2].map((n) => expect.closeTo(n, 5)));
  useWheelchairMode.setState({ enabled: true });
  expect(company.now(scene).map(({ at }) => at)).toEqual([
    ...aloft.slice(0, 3).map(({ at }) => (at instanceof THREE.Bone ? expect.any(THREE.Bone) : at)),
    chair,
    car,
  ]);
});

it('goes along with the cab, the coach or whoever is ridden with, as one box off the ground', () => {
  const scene = new THREE.Scene();
  const truck = thing('forklift-1', [1.8, 2, 3]);
  const coach = thing('community-autonomous-village-bus', [2.8, 3, 10]);
  const lorry = thing('shipping-truck', [3, 4, 16]);
  scene.add(small(), truck, coach, lorry);
  const company = new EyeCompany();
  const only = () => {
    const parts = company.now(scene);
    expect(parts).toHaveLength(1);
    expect(parts[0].min.y).toBeGreaterThan(PART_SLACK);
    return parts[0].at.matrixWorld;
  };
  drives('forklift-1');
  truck.position.x = 4;
  expect(only().elements[12]).toBe(4);
  drives(null);
  route42.riding = true;
  coach.position.x = 7;
  expect(only().elements[12]).toBe(7);
  // A ride along goes before all of them, on foot or not.
  walks(false);
  rides('shipping-truck');
  lorry.position.x = 9;
  expect(only().elements[12]).toBe(9);
  lorry.visible = false;
  expect(company.now(scene)).toHaveLength(0);
});

it('takes along what an engine or a tractor pulls, each carriage where it is, and who steers a boat', () => {
  const scene = new THREE.Scene();
  const engine = thing('railway-engine', [3, 4, 10]);
  const line = new THREE.Group();
  const coaches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 3.6, 14.5), undefined, 3);
  coaches.name = 'railway-coaches';
  line.position.y = 1;
  line.add(engine, coaches);
  scene.add(line);
  const pull = (along: number) => {
    engine.position.z = along;
    for (let i = 0; i < 3; i += 1)
      coaches.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, along - 13 - 15 * i));
    scene.updateMatrixWorld();
  };
  const company = new EyeCompany();
  walks(false);
  rides('railway-engine');
  for (const along of [0, 0.4]) {
    pull(along);
    const parts = company.now(scene);
    const places = parts.map(({ at }) => at.matrixWorld.elements.slice(13, 15));
    // Read one after the other, and each still its own.
    expect(places).toEqual(
      [along - 13, along - 28, along - 43, along].map((z) => [1, expect.closeTo(z, 4)])
    );
    expect(parts[0].max.z).toBeCloseTo(7.25, 5);
  }
  const tractor = thing('bran-tractor', [2, 2.5, 4]);
  const trailer = thing('bran-trailer', [2.2, 2, 5]);
  // Its wheel is drawn with the tractor's own.
  const wheel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.8));
  wheel.position.set(2, 0.4, -5);
  tractor.add(wheel);
  trailer.position.copy(wheel.position).setY(0);
  scene.add(tractor, trailer);
  rides('bran-tractor');
  const parts = company.now(scene);
  expect(parts.map(({ at }) => at)).toEqual([trailer, tractor]);
  // No taller than it is: a tree over the road stays where it is.
  expect(parts[1].min.z).toBeCloseTo(-2);
  expect(parts[1].max.y).toBeCloseTo(1.25);
  scene.add(thing('canal-boat-under-way', [2, 1, 9]), thing('canal-steerer', [0.6, 1.8, 0.4]));
  rides('canal-boat-under-way');
  expect(company.now(scene).map(({ at }) => (at as THREE.Object3D).name)).toEqual([
    'canal-steerer',
    'canal-boat-under-way',
  ]);
});

it('takes no more of a train than the shaders have room for: the engine and the nearest carriages', () => {
  const scene = new THREE.Scene();
  const engine = thing('railway-engine', [3, 4, 10]);
  const coaches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 3.6, 14.5), undefined, 30);
  coaches.name = 'railway-coaches';
  for (let i = 0; i < 30; i += 1)
    coaches.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, -13 - 15 * i));
  scene.add(engine, coaches);
  scene.updateMatrixWorld();
  walks(false);
  rides('railway-engine');
  const parts = new EyeCompany().now(scene);
  expect(parts).toHaveLength(MOST_PARTS);
  expect(parts[0].at.matrixWorld.elements[14]).toBe(-13);
  expect(parts[MOST_PARTS - 1].at).toBe(engine);
});

it("takes a lorry's own trailer along as it swings, and leaves its wheels to it", () => {
  const scene = new THREE.Scene();
  const lorries = ['receiving-truck', 'shipping-truck'].map((name) => {
    const lorry = thing(name, [2.4, 3, 6]);
    const trailer = thing('truck-trailer', [2.4, 3, 11]);
    // Found on a bend. The wheels of both are drawn as one.
    trailer.position.z = -8;
    trailer.rotation.y = 0.5;
    trailer.updateMatrix();
    const wheels = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 1, 1), undefined, 4);
    for (const i of [0, 1, 2, 3]) {
      const wheel = new THREE.Matrix4().makeTranslation((i % 2) * 2.1 - 1.05, 0.5, i < 2 ? 2 : -4);
      wheels.setMatrixAt(i, i < 2 ? wheel : wheel.premultiply(trailer.matrix));
    }
    // The plain one for far views has its back wheels straight behind the cab.
    const plain = thing('truck-compact-detail', [2.4, 0.3, 15]);
    plain.position.z = -4;
    plain.visible = false;
    lorry.add(trailer, wheels, plain);
    scene.add(lorry);
    return { trailer };
  });
  walks(false);
  rides('shipping-truck');
  const [, { trailer }] = lorries;
  const [swings, cab] = new EyeCompany().now(scene);
  expect(swings.at).toBe(trailer);
  expect([swings, cab].map(({ min, max }) => [...min.toArray(), ...max.toArray()])).toEqual(
    [
      [-1.2, 0.14, -5.5, 1.2, 1.5, 5.5],
      [-1.2, 0.14, -3, 1.2, 1.5, 3],
    ].map((corners) => corners.map((n) => expect.closeTo(n, 5)))
  );
  // Swung the other way, its tail is still in its own box and in no other.
  trailer.rotation.y = -0.5;
  scene.updateMatrixWorld();
  const tail = new THREE.Vector3(0, 1, -5).applyMatrix4(trailer.matrixWorld);
  const holds = ({ at, min, max }: Part) =>
    new THREE.Box3(min, max).containsPoint(
      tail.clone().applyMatrix4(at.matrixWorld.clone().invert())
    );
  expect([swings, cab].map(holds)).toEqual([true, false]);
});

it('is no bigger than what is drawn: beside a combine and before it the wheat stands still', () => {
  const scene = new THREE.Scene();
  const combine = thing('field-combine', [3.2, 7.2, 6]);
  const [body] = combine.children;
  const part = (x: number, z: number, material?: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.position.set(x, 1, z);
    combine.add(mesh);
  };
  // Dust and lamplight ahead of it are no part of it. A door that stands open is, as far as 3 m.
  part(0, 20, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  part(-5, 0);
  // Its name is on another that is empty, as for a thing drawn two ways.
  const empty = new THREE.Group();
  empty.name = 'field-combine';
  // It works across the field, not along an axis of the world.
  combine.position.set(40, 0, -7);
  combine.rotation.y = 0.6;
  scene.add(empty, combine);
  walks(false);
  rides('field-combine');
  const [{ at, min, max }] = new EyeCompany().now(scene);
  expect(at.matrixWorld).toBe(combine.matrixWorld);
  expect(body.name).toBe('');
  expect([...min.toArray(), ...max.toArray()]).toEqual(
    [-3, 0.14, -3, 1.6, 3.6, 3].map((n) => expect.closeTo(n, 5))
  );
});

it('leaves the road under a lorry to the world, though its depth is drawn nearer than it is', () => {
  const scene = new THREE.Scene();
  scene.add(thing('shipping-truck', [2.4, 3, 6]));
  walks(false);
  rides('shipping-truck');
  const [{ min }] = new EyeCompany().now(scene);
  // How high a pixel is from where a lorry is looked at, on the 540 lines that Low draws for
  // a screen of 1080. A carriageway is brought two of them nearer, to cover what it lies on.
  const [side, up] = RIDE_SPECS.truck.stand;
  const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(24)) * Math.hypot(side, up)) / 540;
  const read = EXTERIOR_LAYERS.ground - POLYGON_OFFSET.moderate.factor * pixel;
  expect(min.y - PART_SLACK).toBeGreaterThan(read);
});

it('leaves the street to the world beside a cyclist who leans into a bend', () => {
  const scene = new THREE.Scene();
  const rider = thing('village-cyclist', [0.66, 1.7, 2]);
  const leans = Array.from({ length: 2400 }, (_, i) => Math.abs(cyclistRound(i / 100).lean));
  rider.rotation.z = Math.max(...leans);
  expect(rider.rotation.z).toBeGreaterThan(0.1);
  scene.add(rider);
  walks(false);
  rides('village-cyclist');
  const parts = new EyeCompany().now(scene);
  const now = parts.map(({ at }) => at.matrixWorld);
  const goes = (point: THREE.Vector3) => wasAt(point, parts, now, now) !== null;
  for (let x = -1; x < 1; x += 0.05) expect(goes(new THREE.Vector3(x, 0, 0.5))).toBe(false);
  // The saddle, the end of the handlebar and a wheel but for its foot are the bicycle's.
  for (const [x, y, z] of [
    [0, 0.9, -0.2],
    [0.33, 1.05, 0.5],
    [0, 0.12, 1],
  ])
    expect(goes(rider.localToWorld(new THREE.Vector3(x, y, z)))).toBe(true);
});

it('goes by what is drawn, and looks again: finer parts come as the eye comes near', () => {
  const scene = new THREE.Scene();
  const engine = thing('railway-engine', [3, 4, 10]);
  const buffers = thing('buffers', [2, 1, 1]);
  buffers.position.set(0, 1, 5.5);
  buffers.visible = false;
  engine.add(buffers);
  // Its goods van is there, and nothing of it is drawn yet.
  const van = new THREE.Group();
  van.name = 'railway-goods-van';
  scene.add(engine, van);
  walks(false);
  rides('railway-engine');
  const company = new EyeCompany();
  const [behind, own] = company.now(scene);
  expect(own.max.z).toBeCloseTo(5);
  expect(behind.min.x).toBeGreaterThan(behind.max.x);
  buffers.visible = true;
  van.add(new THREE.Mesh(new THREE.BoxGeometry(2, 3, 6)));
  let parts = company.now(scene);
  for (let picture = 0; picture < 60; picture += 1) parts = company.now(scene);
  // The same two boxes, so the pass still knows where each was a picture ago.
  expect(parts[0]).toBe(behind);
  expect(parts[1]).toBe(own);
  expect([own.max.z, behind.max.z]).toEqual([6, 3].map((n) => expect.closeTo(n, 5)));
});

it("takes the courier's cart along with what is on it, and what is held out", () => {
  const scene = new THREE.Scene();
  const names = ['community-flour-handcart', 'courier-cart-load', 'village-courier'];
  scene.add(...names.map((name) => thing(name, [0.6, 0.8, 1])));
  walks(false);
  rides('village-courier');
  const parts = new EyeCompany().now(scene);
  expect(parts).toHaveLength(3);
  expect(parts.slice(0, 2).map(({ at }) => (at as THREE.Object3D).name)).toEqual(names.slice(0, 2));
  expect(parts[2].max.z).toBeCloseTo(0.7);
});

/** Every corner of some geometry, once to the millimetre. */
const cornersOf = (...geometries: THREE.BufferGeometry[]) => {
  const seen = new Map<string, THREE.Vector3>();
  for (const { attributes } of geometries)
    for (let i = 0; i < attributes.position.count; i += 1) {
      const at = new THREE.Vector3().fromBufferAttribute(attributes.position, i);
      seen.set(`${at.toArray().map((n) => n.toFixed(3))}`, at);
    }
  return [...seen.values()];
};

it('takes a sack along with its belt and all that lies on it, and leaves what carries them to the world', () => {
  const runs = [CONVEYOR_LAYOUT.main, CONVEYOR_LAYOUT.transfer, CONVEYOR_LAYOUT.shipping];
  const belts = runs.map(({ position: [x, , z], length, rotationY }) => {
    const run = beltRunOf(length);
    const [start, end] = beltEnds(run);
    const frame = cornersOf(
      createBeltFrame(run),
      createBeltRollers(run),
      ...beltCovers(run),
      ...beltGuides(run)
    );
    const past = (at: THREE.Vector3) => at.x < start || at.x > end;
    return {
      place: new THREE.Matrix4().makeRotationY(rotationY).setPosition(x, 0.5, z),
      // Beside the rubber it is the same all along. Past its ends are the corners.
      beside: frame.filter((at) => !past(at) && Math.abs(at.z) > HALF_BELT),
      corners: frame.filter(past),
      top: cornersOf(createBeltLoop(run)).filter(({ y }) => y > 0.349),
      onRubber: ({ x: along, z: side }: THREE.Vector3) =>
        Math.min(along - start, end - along, HALF_BELT - Math.abs(side)),
    };
  });
  const scene = new THREE.Scene();
  const sacks = new THREE.InstancedMesh(getMillSackGeometry('strong'), undefined, 3);
  const skin = cornersOf(sacks.geometry);
  sacks.name = 'line-sacks-strong';
  scene.add(sacks);
  walks(false);
  const place = { x: 0, z: 0, heading: 0 };
  const lie = { along: 0, across: 0, yaw: 0 };
  const size = new THREE.Vector3().setScalar(LINE_SACK_SCALE);
  const middle = BELT_TOP + LINE_SACK.height / 2 - 0.012;
  const packer = packerOfSlot(0);
  // As the line lays them: each a little askew and to one side, some the other way round.
  const lay = (distance: number, slot: number) => {
    sackLie(slot, 0, lie);
    // One that is still in its packer is drawn as a speck.
    const out = sackPlace(packer, distance + lie.along, lie.across, place);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(place.x, middle, place.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), place.heading + lie.yaw),
      out ? size : new THREE.Vector3(0.01, 0.01, 0.01)
    );
  };
  const turning = () => Math.abs(Math.sin(place.heading * 2)) > 1e-6;
  const ways = { straight: 0, turning: 0, whole: 0 };
  // All the way from its packer to the lift.
  for (let distance = entryDistance(packer) + 0.3, slot = 1; distance < LINE_END; distance += 0.9) {
    slot += 1;
    const ridden = lay(distance, slot + 1);
    const turns = turning();
    [-1.5, 0, 1.5].forEach((on, i) => sacks.setMatrixAt(i, lay(distance + on, slot + i)));
    scene.updateMatrixWorld();
    const from = new THREE.Vector3().setFromMatrixPosition(ridden);
    rides(`sack:${from.toArray().map((n) => n.toFixed(2))}`);
    const parts = new EyeCompany().now(scene);
    const now = parts.map(({ at }) => at.matrixWorld.clone());
    const goes = (at: THREE.Vector3) => wasAt(at, parts, now, now) !== null;
    const inBelt = belts.map((belt) => from.clone().applyMatrix4(belt.place.clone().invert()));
    // From where its middle is over the rubber the belt goes along, though it may still be turning in.
    const under = belts.findIndex((belt, i) => belt.onRubber(inBelt[i]) > PART_SLACK);
    const seen = (matrix: THREE.Matrix4) =>
      skin.map((at) => at.clone().applyMatrix4(matrix)).filter(({ y }) => y > BELT_TOP + 0.004);
    expect(seen(ridden).filter((at) => !goes(at))).toEqual([]);
    belts.forEach(({ place: its, beside, corners, top, onRubber }, i) => {
      // Whatever carries the belt or guides it: beside the sack, and at the corners.
      const still = i === under && !turns ? beside.map((at) => at.clone().setX(inBelt[i].x)) : [];
      expect([...still, ...corners].filter((at) => goes(at.clone().applyMatrix4(its)))).toEqual([]);
      // The rubber, a little in from its edges, from end to end.
      const rubber = top.map((at) =>
        at
          .clone()
          .multiply(new THREE.Vector3(0.999, 1, 0.97))
          .applyMatrix4(its)
      );
      expect(rubber.filter((at) => goes(at) !== (i === under))).toEqual([]);
      // What it lies on where there is no rubber: rollers, which stand still.
      for (let x = -0.6; x <= 0.6; x += 0.1)
        for (let z = -0.6; z <= 0.6; z += 0.1) {
          const at = inBelt[i]
            .clone()
            .add(new THREE.Vector3(x, 0, z))
            .setY(0.35);
          if (i === under && Math.abs(onRubber(at)) > 0.01)
            expect(goes(at.clone().applyMatrix4(its))).toBe(onRubber(at) > 0);
          else if (under < 0) expect(goes(at.clone().applyMatrix4(its))).toBe(false);
        }
    });
    ways[turns ? 'turning' : 'straight'] += 1;
    if (under < 0) continue;
    // So do the next ones on the same belt, as far as they are over it.
    const { place: its, onRubber } = belts[under];
    const back = its.clone().invert();
    for (const [on, i] of [
      [-1.5, 0],
      [1.5, 2],
    ]) {
      const other = seen(lay(distance + on, slot + i));
      if (turning()) continue;
      const over = other.filter((at) => onRubber(at.clone().applyMatrix4(back)) > 0.01);
      expect(over.filter((at) => !goes(at))).toEqual([]);
      if (over.length === other.length) ways.whole += 1;
    }
  }
  expect(ways.straight).toBeGreaterThan(100);
  expect(ways.turning).toBeGreaterThan(3);
  expect(ways.whole).toBeGreaterThan(200);
});

it('keeps pace with a sack and its belt as they run on', () => {
  const scene = new THREE.Scene();
  const sacks = new THREE.InstancedMesh(getMillSackGeometry('strong'), undefined, 1);
  sacks.name = 'line-sacks-strong';
  scene.add(sacks);
  const run = (x: number) => {
    const size = new THREE.Vector3().setScalar(LINE_SACK_SCALE);
    sacks.setMatrixAt(
      0,
      new THREE.Matrix4().makeScale(...size.toArray()).setPosition(x, 0.93, -16)
    );
    scene.updateMatrixWorld();
  };
  run(3);
  walks(false);
  rides('sack:');
  const company = new EyeCompany();
  const [own, belt] = company.now(scene);
  const [west] = beltEnds(beltRunOf(CONVEYOR_LAYOUT.main.length));
  for (const x of [3, 3.02, 3.04]) {
    run(x);
    expect(company.now(scene)).toEqual([own, belt]);
    for (const { at } of [own, belt]) expect(at.matrixWorld.elements[12]).toBeCloseTo(x, 6);
    // The belt's ends stay where they are.
    expect(belt.min.x + x - PART_SLACK).toBeCloseTo(west, 6);
  }
  // Round the corner it lies on rollers.
  run(29.4);
  const [, none] = company.now(scene);
  expect(none.min.x).toBeGreaterThan(none.max.x);
});

it('does not look through the whole scene on every picture for somebody who is not there', () => {
  const scene = new THREE.Scene();
  const look = vi.spyOn(scene, 'getObjectByName');
  const company = new EyeCompany();
  for (let i = 0; i < 62; i += 1) expect(company.now(scene)).toHaveLength(0);
  expect(look.mock.calls.length).toBeLessThanOrEqual(2);
  scene.add(small());
  for (let i = 0; i < 31; i += 1) company.now(scene);
  expect(company.now(scene)).toHaveLength(3);
});

it('uses the names the game gives them', () => {
  const says = (file: string) => readFileSync(`src/components/${file}`, 'utf8');
  expect(says('onFoot/playerPose.ts')).toContain("mesh.name = 'player-body'");
  expect(says('onFoot/PlayerBody.tsx')).toContain('name="player-wheelchair"');
  expect(says('infrastructure/GalleryLift.tsx')).toContain('name="lift-car"');
  expect(says('scenery/CommunityTransit.tsx')).toContain('name="community-autonomous-village-bus"');
  expect(says('scenery/coach/PanelledCoaches.tsx')).toContain('name="railway-coaches"');
  expect(says('scenery/goods/GoodsWagon.tsx')).toContain('name="railway-goods-van"');
  expect(says('yardLife/BranTractor.tsx')).toContain('name="bran-trailer"');
  expect(says('exterior/CanalCrew.tsx')).toContain('name={`canal-${who}`}');
  expect(CANAL_HANDS).toContain('steerer');
  expect(says('truckbay/OptimizedTruckBay.tsx')).toContain('name="truck-trailer"');
  expect(says('scenery/CommunityTransit.tsx')).toContain('name="community-flour-handcart"');
  expect(says('village/rounds/VillageRounds.tsx')).toContain('name="courier-cart-load"');
  // How deep a sack lies in its belt, and that its height is its middle's.
  expect(says('conveyors/SackLine.tsx')).toContain(
    'const SACK_Y = BELT_TOP + LINE_SACK.height / 2 - 0.012;'
  );
});
