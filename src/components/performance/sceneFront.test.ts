import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { createRecordingGl } from '../../test/recordingGl';
import { createSceneFront, type Sift } from './sceneFront';

/** A repeatable stream of chance. */
function chance(seed: number) {
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return { next, below: (n: number) => Math.floor(next() * n) };
}

class OwnGroup extends THREE.Group {}

const material = new THREE.MeshBasicMaterial();
const geometry = new THREE.BoxGeometry();

/** A renderer, a scene with a guest at its end, and the objects three asks about, in order. */
function stage() {
  const recorder = createRecordingGl({});
  const renderer = new THREE.WebGLRenderer({
    canvas: recorder.canvas,
    context: recorder.context as never,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 20;
  const front = createSceneFront(scene);
  const guest = new THREE.Mesh(geometry, material);
  guest.name = 'guest';
  let lending = false;
  let walking = false;
  scene.onBeforeRender = () => {
    walking = true;
    if (lending) front.lend(guest);
  };
  guest.intersectsFrustum = () => {
    walking = false;
    front.takeBack();
    return false;
  };
  const test = THREE.Layers.prototype.test;
  const met = (lend: boolean): THREE.Object3D[] => {
    const owners = new Map<THREE.Layers, THREE.Object3D>();
    scene.traverse((object) => owners.set(object.layers, object));
    const seen: THREE.Object3D[] = [];
    lending = lend;
    scene.children.push(guest);
    owners.set(guest.layers, guest);
    const own = scene.children;
    THREE.Layers.prototype.test = function (layers) {
      const owner = owners.get(this);
      if (owner && walking) seen.push(owner);
      return test.call(this, layers);
    };
    try {
      renderer.render(scene, camera);
    } finally {
      THREE.Layers.prototype.test = test;
    }
    expect(scene.children).toBe(own);
    expect(scene.children.pop()).toBe(guest);
    return seen;
  };
  /** What it came to: every draw, light and shadow of the last render, in order. */
  const drawn = () => {
    const { opaque, transparent, transmissive } = renderer.renderLists.get(scene, 0);
    return [opaque, transparent, transmissive].map((list) =>
      list.map(({ object, z, groupOrder, renderOrder }) =>
        [object.id, z, groupOrder, renderOrder].join(':')
      )
    );
  };
  return { renderer, scene, camera, front, met, drawn };
}

const passed = (o: THREE.Object3D) =>
  [THREE.Group, THREE.Object3D, THREE.Bone].some(
    (kind) => Object.getPrototypeOf(o) === kind.prototype
  ) && !('isGroup' in o && o.renderOrder !== 0);

/** Those three would meet, but for the ones it only walks through. */
function kept(seen: THREE.Object3D[], scene: THREE.Scene): THREE.Object3D[] {
  return seen.filter((o) => {
    if (o === scene || !passed(o)) return true;
    // Below something three meets itself, it walks as ever.
    for (let above = o.parent; above && above !== scene; above = above.parent)
      if (!passed(above)) return true;
    return false;
  });
}

const names = (list: THREE.Object3D[]) => list.map((o) => `${o.type}#${o.id}`).join(' ');

afterEach(() => {
  expect(THREE.Layers.prototype.test.name).toBe('test');
});

describe('the scene as a short list', () => {
  function grow({ next, below }: ReturnType<typeof chance>, depth: number): THREE.Object3D {
    const kind = next();
    const o =
      kind < 0.3
        ? new THREE.Group()
        : kind < 0.4
          ? new THREE.Object3D()
          : kind < 0.55
            ? new THREE.Bone()
            : kind < 0.8
              ? new THREE.Mesh(geometry, material)
              : kind < 0.85
                ? new THREE.PointLight()
                : kind < 0.9
                  ? new THREE.LOD()
                  : kind < 0.95
                    ? new OwnGroup()
                    : new THREE.Sprite();
    if (next() < 0.15) o.visible = false;
    if (next() < 0.1) o.renderOrder = 1 + below(3);
    if (next() < 0.1) o.layers.set(1);
    if (depth > 0)
      for (let i = below(5); i > 0; i--) {
        const child = grow({ next, below }, depth - 1);
        if (o instanceof THREE.LOD) o.addLevel(child, i * 10);
        else o.add(child);
      }
    return o;
  }

  it('has three meet all it would have, in its order, through any change', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const luck = chance(seed);
      const { below } = luck;
      const { scene, front, met, drawn } = stage();
      for (let i = 0; i < 6; i++) scene.add(grow(luck, 4));
      for (let step = 0; step < 60; step++) {
        const all: THREE.Object3D[] = [];
        scene.traverse((o) => o !== scene && all.push(o));
        const o = all[below(all.length)];
        const other = all[below(all.length)];
        const what = below(8);
        if (what < 3) o.visible = !o.visible;
        else if (what === 3) o.add(grow(luck, 2));
        else if (what === 4 && all.length > 8) o.parent?.remove(o);
        else if (what === 5) o.renderOrder = o.renderOrder ? 0 : 2;
        else if (what === 6) {
          // Two of the same parent change places: neither the array nor its length does.
          const row = other.parent?.children as THREE.Object3D[];
          row.push(row.shift() as THREE.Object3D);
        } else if (o.parent) o.parent.children = [...o.parent.children];
        const native = met(false);
        const wanted = drawn();
        const note = `seed ${seed}, step ${step}, change ${what}`;
        // A group that gave up its draw order may still be left to three.
        expect(names(kept(met(true), scene)), note).toBe(names(kept(native, scene)));
        expect(drawn(), note).toEqual(wanted);
        // Spread out, so that it never rests from too many changes.
        for (let i = 0; i < 12; i++) met(true);
      }
      expect(front.status().rested).toBe(0);
    }
  }, 120_000);

  it('is shorter by the groups and bones on the way, and lists the same draws', () => {
    const { scene, front, met, drawn } = stage();
    const hall = new THREE.Group();
    scene.add(hall);
    for (let i = 0; i < 10; i++) {
      const person = new THREE.Group();
      person.add(new THREE.Mesh(geometry, material));
      let bone: THREE.Object3D = person;
      for (let k = 0; k < 6; k++) {
        const child = new THREE.Bone();
        bone.add(child);
        bone = child;
      }
      hall.add(person);
    }
    expect(met(false)).toHaveLength(1 + 1 + 10 * 8 + 1);
    const native = drawn();
    expect(met(true)).toHaveLength(1 + 10 + 1);
    expect(drawn()).toEqual(native);
    expect(native[0]).toHaveLength(10);
    expect(front.status()).toMatchObject({ nodes: 1 + 1 + 10 * 7, met: 10, listed: 10, walks: 1 });
  });

  it('walks the scene again only when it was rearranged', () => {
    const { scene, front, met } = stage();
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, material));
    scene.add(group);
    for (let i = 0; i < 5; i++) met(true);
    group.visible = false;
    expect(names(met(true))).toBe(names(met(false)));
    // What changes out of sight is looked at when it comes back.
    group.add(new THREE.Mesh(geometry, material));
    met(true);
    expect(front.status()).toMatchObject({ walks: 1, listed: 0 });
    group.visible = true;
    met(true);
    expect(front.status()).toMatchObject({ walks: 2, listed: 2 });
  });

  it('meets a drawing that is hung on a bone in the same frame', () => {
    const { scene, met } = stage();
    const hand = new THREE.Bone();
    scene.add(new THREE.Group().add(new THREE.Bone().add(hand)));
    met(true);
    const tool = new THREE.Mesh(geometry, material);
    hand.add(tool);
    expect(met(true)).toContain(tool);
  });

  it('lends what one look found once more, to the shadow pass of the same frame', () => {
    const { scene, front } = stage();
    const guest = new THREE.Mesh(geometry, material);
    const [near, far] = [new THREE.Group(), new THREE.Group()];
    const lamp = new THREE.PointLight();
    near.add(lamp);
    const meshes = [near, near, far].map((group) => {
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);
      return mesh;
    });
    far.visible = false;
    scene.add(near, far, guest);
    const own = scene.children;
    const all: Sift = (objects, found, count, plain, list) => {
      for (let i = 0; i < count; i++) {
        list[i] = objects[found[i]];
        expect(plain[found[i]]).toBe(list[i] === lamp ? 0 : 1);
      }
      return count;
    };
    const last: Sift = (objects, found, count, _, list) => {
      list[0] = objects[found[count - 1]];
      return 1;
    };
    expect(front.lendAgain(guest, all)).toBe(false);
    front.lend(guest);
    // Three has the first list still.
    expect(front.lendAgain(guest, last)).toBe(false);
    expect(scene.children).toEqual([lamp, meshes[0], meshes[1], guest]);
    front.takeBack();
    expect(front.lendAgain(guest, all)).toBe(true);
    front.takeBack();
    expect(front.lendAgain(guest, last)).toBe(true);
    expect(scene.children).toEqual([meshes[1], guest]);
    front.takeBack();
    expect(scene.children).toBe(own);
    // The first list is as it was, and serves again.
    front.lend(guest);
    expect(scene.children).toEqual([lamp, meshes[0], meshes[1], guest]);
    front.takeBack();
    // Nobody looked at the scene for this one.
    scene.visible = false;
    front.lend(guest);
    expect(front.lendAgain(guest, all)).toBe(false);
    scene.visible = true;
    front.lend(guest);
    front.takeBack();
    front.reset();
    expect(front.lendAgain(guest, all)).toBe(false);
  });

  it('stands aside while the scene is being rearranged all the time', () => {
    const { scene, front, met } = stage();
    for (let i = 0; i < 40; i++) {
      scene.add(new THREE.Group().add(new THREE.Mesh(geometry, material)));
      const native = met(false);
      expect(met(true).filter((o) => 'isMesh' in o)).toEqual(native.filter((o) => 'isMesh' in o));
    }
    expect(front.status().walks).toBeLessThan(10);
    expect(front.status().rested).toBeGreaterThan(20);
  });

  it('gives the scene its children back when it is let go in the middle', () => {
    const { scene, front } = stage();
    const guest = new THREE.Mesh(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(new THREE.Group().add(mesh));
    scene.children.push(guest);
    const own = scene.children;
    front.lend(guest);
    expect(scene.children).toEqual([mesh, guest]);
    front.reset();
    expect(scene.children).toBe(own);
    expect(own).toHaveLength(2);
    expect(front.status()).toMatchObject({ nodes: 0, listed: 0 });
  });

  it('leaves alone a scene without its guest at the end, and a hidden one', () => {
    const { scene, front } = stage();
    const guest = new THREE.Mesh(geometry, material);
    scene.add(new THREE.Group());
    const own = scene.children;
    front.lend(guest);
    expect(scene.children).toBe(own);
    scene.children.push(guest);
    scene.visible = false;
    front.lend(guest);
    expect(scene.children).toBe(own);
  });
});
