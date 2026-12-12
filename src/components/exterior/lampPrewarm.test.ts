import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  collectLampPrewarmObjects,
  createLampPrewarm,
  LAMP_PREWARM_PROGRAMS_PER_SLICE,
  type LampPrewarmProgram,
} from './lampPrewarm';

/** A renderer stand-in: one program for each material it has not met, as three keeps them. */
const fakeRenderer = (ready = true) => {
  const programs: (LampPrewarmProgram & { ready: boolean })[] = [];
  const compiled = new Set<THREE.Material>();
  const visits: THREE.Object3D[] = [];
  let calls = 0;
  return {
    programs,
    visits,
    get calls() {
      return calls;
    },
    list: () => programs,
    compile: (chunk: THREE.Object3D) => {
      calls++;
      chunk.traverse((object) => {
        visits.push(object);
        const material = (object as THREE.Mesh).material as THREE.Material;
        if (compiled.has(material)) return;
        compiled.add(material);
        const program: LampPrewarmProgram & { ready: boolean } = {
          ready,
          isReady: () => program.ready,
        };
        programs.push(program);
      });
    },
  };
};

const sceneOf = (count: number, material?: THREE.Material) => {
  const scene = new THREE.Scene();
  const meshes = Array.from({ length: count }, () => {
    const mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      material ?? new THREE.MeshStandardMaterial()
    );
    scene.add(mesh);
    return mesh;
  });
  return { scene, meshes };
};

const drain = (step: () => boolean, limit = 1000): number => {
  let steps = 0;
  while (step()) if (++steps > limit) throw new Error('prewarm never finished');
  return steps;
};

describe('the lamp prewarm, a slice at a time', () => {
  it('ends a slice at the program limit and visits every object once, in order', () => {
    const { scene, meshes } = sceneOf(10);
    const renderer = fakeRenderer();
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => 0,
    });
    expect(prewarm.step()).toBe(true);
    expect(renderer.programs).toHaveLength(LAMP_PREWARM_PROGRAMS_PER_SLICE);
    expect(prewarm.visited).toBe(LAMP_PREWARM_PROGRAMS_PER_SLICE);
    drain(prewarm.step);
    expect(renderer.visits).toEqual(meshes);
    expect(renderer.programs).toHaveLength(10);
    // 4 + 4 + 2 objects: three compile calls, never the whole list in one.
    expect(renderer.calls).toBe(3);
  });

  it('waits for the last slice to link before it submits another', () => {
    const { scene, meshes } = sceneOf(6);
    const renderer = fakeRenderer(false);
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => 0,
      programsPerSlice: 2,
    });
    expect(prewarm.step()).toBe(true);
    expect(prewarm.step()).toBe(true);
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(1);
    renderer.programs[0].ready = true;
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(1);
    renderer.programs[1].ready = true;
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(2);
    expect(renderer.programs).toHaveLength(4);
  });

  it('is not finished until the last programs are ready', () => {
    const { scene, meshes } = sceneOf(2);
    const renderer = fakeRenderer(false);
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => 0,
    });
    expect(prewarm.step()).toBe(true);
    expect(prewarm.visited).toBe(2);
    expect(prewarm.step()).toBe(true);
    for (const program of renderer.programs) program.ready = true;
    expect(prewarm.step()).toBe(false);
    expect(renderer.calls).toBe(1);
  });

  it('leaves behind a program that never reports ready', () => {
    const { scene, meshes } = sceneOf(4);
    const renderer = fakeRenderer(false);
    let clock = 0;
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => clock,
      programsPerSlice: 2,
      waitMs: 4000,
    });
    expect(prewarm.step()).toBe(true);
    clock = 3999;
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(1);
    clock = 4000;
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(2);
    expect(prewarm.visited).toBe(4);
    // The last slice is waited for from its own submission, not the first one's.
    clock = 7999;
    expect(prewarm.step()).toBe(true);
    clock = 8000;
    expect(prewarm.step()).toBe(false);
    expect(renderer.calls).toBe(2);
  });

  it('ends a slice on time when the variants already exist', () => {
    const shared = new THREE.MeshStandardMaterial();
    const { scene, meshes } = sceneOf(12, shared);
    const renderer = fakeRenderer();
    let clock = 0;
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      // Each reading is a millisecond later: one at the slice's start, one per object.
      now: () => clock++,
      sliceMs: 5,
    });
    expect(prewarm.step()).toBe(true);
    expect(renderer.programs).toHaveLength(1);
    expect(prewarm.visited).toBe(5);
    drain(prewarm.step);
    expect(renderer.visits).toEqual(meshes);
  });

  it('skips an object that has left the scene', () => {
    const { scene, meshes } = sceneOf(4);
    const renderer = fakeRenderer();
    scene.remove(meshes[1]);
    const group = new THREE.Group();
    group.add(meshes[2]);
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => 0,
    });
    drain(prewarm.step);
    expect(renderer.visits).toEqual([meshes[0], meshes[3]]);
    expect(prewarm.visited).toBe(4);
  });

  it('hands three the slice to compile and the scene to find lights in', () => {
    const { scene, meshes } = sceneOf(3);
    const lit = new THREE.PointLight();
    const hidden = new THREE.PointLight();
    hidden.visible = false;
    scene.add(lit, hidden);
    const roots: THREE.Object3D[] = [];
    const programs: LampPrewarmProgram[] = [];
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: () => programs,
      compile: (chunk) => {
        roots.push(chunk);
        // What three's compile() does with its first argument: lights from
        // `traverseVisible`, then materials from `traverse`.
        const lights: THREE.Object3D[] = [];
        chunk.traverseVisible((object) => {
          if ((object as THREE.Light).isLight) lights.push(object);
        });
        expect(lights).toEqual([lit]);
        const compiled: THREE.Object3D[] = [];
        chunk.traverse((object) => compiled.push(object));
        expect(compiled).toEqual(meshes);
      },
      now: () => 0,
    });
    drain(prewarm.step);
    expect(new Set(roots).size).toBe(1);
    expect(roots[0].children).toHaveLength(0);
    expect(roots[0].parent).toBeNull();
    expect(meshes.every((mesh) => mesh.parent === scene)).toBe(true);
  });

  it('with no bounds and no wait is one compile, as a benchmark page runs it', () => {
    const { scene, meshes } = sceneOf(40);
    const renderer = fakeRenderer(false);
    const prewarm = createLampPrewarm({
      root: scene,
      objects: meshes,
      programs: renderer.list,
      compile: renderer.compile,
      now: () => 0,
      programsPerSlice: Infinity,
      sliceMs: Infinity,
      waitMs: 0,
    });
    // The first step compiles everything; the second waits for nothing and ends.
    expect(prewarm.step()).toBe(true);
    expect(renderer.calls).toBe(1);
    expect(renderer.visits).toEqual(meshes);
    expect(prewarm.step()).toBe(false);
    expect(renderer.calls).toBe(1);
  });
});

describe('the objects a lamp prewarm visits', () => {
  it('keeps one object for each material, geometry and kind', () => {
    const scene = new THREE.Scene();
    const material = new THREE.MeshStandardMaterial();
    const other = new THREE.MeshStandardMaterial();
    const geometry = new THREE.BoxGeometry();
    const first = new THREE.Mesh(geometry, material);
    const repeat = new THREE.Mesh(geometry, material);
    const otherMaterial = new THREE.Mesh(geometry, other);
    const otherGeometry = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const instanced = new THREE.InstancedMesh(geometry, material, 2);
    const pair = new THREE.Mesh(geometry, [material, other]);
    const group = new THREE.Group();
    group.add(repeat, otherGeometry);
    scene.add(first, group, otherMaterial, instanced, pair, new THREE.PointLight());
    expect(collectLampPrewarmObjects(scene)).toEqual([
      first,
      otherGeometry,
      otherMaterial,
      instanced,
      pair,
    ]);
  });

  it('tells an instanced mesh with colours from one without', () => {
    const scene = new THREE.Scene();
    const material = new THREE.MeshStandardMaterial();
    const geometry = new THREE.BoxGeometry();
    const plain = new THREE.InstancedMesh(geometry, material, 2);
    const coloured = new THREE.InstancedMesh(geometry, material, 2);
    coloured.setColorAt(0, new THREE.Color('#ffffff'));
    scene.add(plain, coloured);
    expect(collectLampPrewarmObjects(scene)).toEqual([plain, coloured]);
  });
});
