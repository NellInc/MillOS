import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TRUCK_WHEEL_LAYOUT } from '../truckbay/OptimizedTruckBay';
import { WORK_POSTS } from '../../constants/workPosts';
import { MoverFinder } from './moverBodies';
import { valleyTrafficNow } from '../yardLife/valleyTrafficNow';
import { createShade } from './MoverShade';
import { createMoverShadeMaterial } from './moverShadeMaterial';
import { residentsNow } from './residentShade';
import { SHADE_CAPACITY, ShadePatches } from './shadePatches';
import { WHEELCHAIR } from '../../constants/accessibilityLayout';
import { findSoles, footWeight, stampTruck, stampWheelchair } from './shadeStamps';

const at = (patches: ShadePatches, i: number) => {
  const place = patches.geometry.getAttribute('shadePlace');
  const box = patches.geometry.getAttribute('shadeBox');
  return {
    x: place.getX(i),
    y: place.getY(i),
    z: place.getZ(i),
    halfZ: box.getY(i),
    strength: box.getW(i),
  };
};

describe('shade under feet and wheels (A25, G8)', () => {
  it('is full under a standing foot, pales as the foot lifts and is gone at a step', () => {
    const lifts = [0, 0.03, 0.06, 0.1, 0.14].map(footWeight);
    expect(lifts[0]).toBe(1);
    expect(lifts[4]).toBe(0);
    for (let i = 1; i < lifts.length; i++) expect(lifts[i]).toBeLessThan(lifts[i - 1]);
  });

  it('keeps a full farmyard within its one draw and never writes past its end', () => {
    const patches = new ShadePatches();
    patches.begin();
    for (let i = 0; i < SHADE_CAPACITY + 20; i++) patches.add(i, 0, 0, 0, 1, 0.1, 0.1, 0.1, 0.5);
    patches.add(0, 0, 0, 0, 1, 0.1, 0.1, 0.1, 0);
    expect(patches.end()).toBe(SHADE_CAPACITY);
    expect(patches.geometry.instanceCount).toBe(SHADE_CAPACITY);
    patches.dispose();
  });

  it('puts a wheelchair’s shade under its seat and each of its four tyres, whichever way it faces', () => {
    const patches = new ShadePatches();
    const root = new THREE.Group();
    root.position.set(-15.4, 0, -31);
    root.rotation.y = 1.1;
    root.updateMatrixWorld();
    patches.begin();
    stampWheelchair(patches, root, { x: -15.4, y: 0, z: -31, slopeX: 0, slopeZ: 0 }, 1);
    expect(patches.end()).toBe(5);
    const { wheelX, axleZ, casterX, casterAxleZ } = WHEELCHAIR;
    const tyres = [-1, 1].flatMap((side) => [
      new THREE.Vector3(side * wheelX, 0, axleZ),
      new THREE.Vector3(side * casterX, 0, casterAxleZ),
    ]);
    for (const tyre of tyres) {
      root.localToWorld(tyre);
      const near = [1, 2, 3, 4].map((i) =>
        Math.hypot(at(patches, i).x - tyre.x, at(patches, i).z - tyre.z)
      );
      expect(Math.min(...near)).toBeLessThan(0.001);
    }
    patches.dispose();
  });

  it('puts a lorry’s shade under its drawn tyres, with the trailer turned', () => {
    const turn = 0.5;
    const wheels = new THREE.InstancedMesh(undefined, undefined, TRUCK_WHEEL_LAYOUT.length);
    const box = new THREE.Matrix4().makeRotationY(turn);
    TRUCK_WHEEL_LAYOUT.forEach(([x, y, z, trailer], i) => {
      const place = new THREE.Matrix4().makeTranslation(x, y, z);
      wheels.setMatrixAt(i, trailer ? place.premultiply(box) : place);
    });
    const root = new THREE.Group();
    root.position.set(30, 0, -40);
    root.rotation.y = 1.1;
    root.add(wheels);
    root.updateMatrixWorld(true);
    const patches = new ShadePatches();
    patches.begin();
    stampTruck(patches, root, wheels, 1);
    expect(patches.end()).toBe(10);
    const drawn = TRUCK_WHEEL_LAYOUT.map((_, i) => {
      const m = new THREE.Matrix4();
      wheels.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(wheels.matrixWorld);
    });
    // Every tyre has a patch whose middle is within a tyre's width of it.
    for (const tyre of drawn) {
      const nearest = Math.min(
        ...Array.from({ length: 8 }, (_, i) => at(patches, i + 2)).map(({ x, z }) =>
          Math.hypot(x - tyre.x, z - tyre.z)
        )
      );
      expect(nearest).toBeLessThan(0.2);
    }
    // The long strip lies under the turned box, between its axles and the cab.
    const strip = at(patches, 1);
    const axle = drawn[6].clone().add(drawn[7]).multiplyScalar(0.5);
    const pivot = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
    const share = Math.hypot(strip.x - pivot.x, strip.z - pivot.z) / axle.distanceTo(pivot);
    expect(strip.halfZ).toBeGreaterThan(4);
    expect(share).toBeGreaterThan(0.7);
    expect(share).toBeLessThan(0.9);
    const line = new THREE.Vector3(strip.x - pivot.x, 0, strip.z - pivot.z).normalize();
    expect(line.dot(axle.sub(pivot).setY(0).normalize())).toBeGreaterThan(0.999);
    patches.dispose();
    wheels.dispose();
  });

  it('finds people on foot, leaves out whoever rides, and forgets who has gone', () => {
    const scene = new THREE.Scene();
    const person = () => {
      const root = new THREE.Group();
      root.name = 'authored-worker';
      for (const name of ['FootL', 'FootR']) {
        const foot = new THREE.Group();
        foot.name = name;
        root.add(foot);
      }
      return root;
    };
    const walker = person();
    const lorry = new THREE.Group();
    lorry.name = 'mill-lorry';
    lorry.add(person());
    scene.add(walker, lorry);
    const finder = new MoverFinder();
    for (let i = 0; i < 6; i++) finder.search(scene);
    expect(finder.movers.map(({ kind }) => kind).sort()).toEqual(['lorry', 'person']);
    walker.visible = false;
    const index = finder.movers.findIndex(({ kind }) => kind === 'person');
    expect(finder.shows(index, scene)).toBe(false);
    expect(finder.movers).toHaveLength(2);
    walker.visible = true;
    walker.removeFromParent();
    expect(finder.shows(index, scene)).toBe(false);
    expect(finder.movers).toHaveLength(1);
    scene.add(walker);
    for (let i = 0; i < 6; i++) finder.search(scene);
    expect(finder.movers).toHaveLength(2);
  });

  it('finds one sole under each leg of an animal', () => {
    const points: number[] = [];
    for (const x of [-0.1, 0.1])
      for (const z of [-0.4, 0.3])
        for (const [dx, dz] of [
          [0, 0],
          [0.02, 0],
          [-0.02, 0],
          [0, 0.03],
        ])
          points.push(x + dx, 0, z + dz);
    points.push(0, 0.7, 0);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const root = new THREE.Group();
    root.add(new THREE.SkinnedMesh(geometry));
    const soles = findSoles(root, true).map(({ vertex }) =>
      points.slice(vertex * 3, vertex * 3 + 3)
    );
    expect(soles).toHaveLength(4);
    expect(new Set(soles.map(([x, , z]) => `${Math.sign(x)} ${Math.sign(z)}`)).size).toBe(4);
  });

  it('puts none under a bicycle or a car that is too far off to be drawn', () => {
    const shade = createShade();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 900);
    const patchesAt = (halfWidth: number, away: number, eyeX: number) => {
      const vehicle = { x: eyeX + away, z: 0, yaw: 0, halfLength: 1, halfWidth, speed: 4 };
      valleyTrafficNow.vehicles = [{ ...vehicle, present: true }];
      camera.position.set(eyeX, 3, 0);
      camera.lookAt(vehicle.x, 0, 0);
      camera.updateMatrixWorld(true);
      return shade.update(scene, camera, 1, 64);
    };
    const [bicycle, car, yard, hall] = [0.3, 0.9, 200, 0];
    expect(patchesAt(bicycle, 60, yard)).toBeGreaterThan(0);
    expect(patchesAt(bicycle, 105, yard)).toBe(0);
    expect(patchesAt(car, 105, yard)).toBeGreaterThan(0);
    // From inside the hall the road is hidden, and so are the cars on it.
    expect(patchesAt(car, 60, hall)).toBe(0);
    valleyTrafficNow.vehicles = [];
    shade.dispose();
  });

  it('lays shade under whoever works on a machine’s pad, and under a carrier set down there', () => {
    const [x, y, z] = WORK_POSTS.quality.stand;
    const node = (name: string, parent: THREE.Object3D, ...at: [number, number, number]) => {
      const made = new THREE.Group();
      made.name = name;
      made.position.set(...at);
      parent.add(made);
      return made;
    };
    const scene = new THREE.Scene();
    const root = node('mill-quality', node('world-personnel', scene, 0, 0, 0), x, y, z);
    const body = node('', node('authored-worker', root, 0, 0, 0), 0, 0, 0);
    for (const [name, side] of [
      ['FootL', 0.1],
      ['FootR', -0.1],
    ] as const)
      // An ankle's height, and the boot along its own +y with the sole at its +z.
      node(name, body, side, 0.023, 0).rotation.x = Math.PI / 2;
    const tool = node('worker-tool-sample-kit', body, 0.35, 0, 0);
    const carrier = node('worker-held-tool', tool, 0, 0.27, 0);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(x, 1.7, z + 3);
    camera.lookAt(x, 0, z);
    const shade = createShade();
    const patches = () => {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      return shade.update(scene, camera, 1, 64);
    };
    Object.assign(residentsNow, { roots: [root], people: [{ motion: {} }] });
    const onPad = patches();
    // Two for each boot, one for the body, one for the carrier: all on the pad, not on the floor.
    expect(onPad).toBe(6);
    const place = shade.geometry.getAttribute('shadePlace');
    for (let i = 0; i < onPad; i++) expect(place.getY(i)).toBeCloseTo(y, 3);
    carrier.position.y = 0.9;
    expect(patches()).toBe(5);
    // It comes softly as she walks up to the post.
    const box = shade.geometry.getAttribute('shadeBox');
    const full = box.getW(0);
    root.position.x += 0.45;
    patches();
    expect(box.getW(0)).toBeCloseTo(full / 2, 3);
    root.position.x -= 0.45;
    // Off the pad at that height there is nothing underfoot.
    root.position.x += 2;
    expect(patches()).toBe(0);
    Object.assign(residentsNow, { roots: [], people: [] });
    shade.dispose();
  });

  it('finds every place it writes to in three’s own shadow shader', () => {
    const material = createMoverShadeMaterial();
    const { vertexShader, fragmentShader } = THREE.ShaderLib.shadow;
    const shader = { vertexShader, fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('attribute vec4 shadePlace');
    expect(shader.vertexShader).toContain('shadeTurned.x');
    expect(shader.vertexShader).toContain('shadeRise');
    expect(shader.fragmentShader).toContain('varying vec4 vShadeBox');
    expect(shader.fragmentShader).toContain('shadeSoft * shadeSoft');
    expect(shader.fragmentShader).not.toContain('opacity * ( 1.0 - getShadowMask() )');
    expect(material.customProgramCacheKey()).toBe(material.customProgramCacheKey());
    material.dispose();
  });
});
