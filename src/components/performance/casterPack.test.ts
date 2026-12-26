import { afterEach, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import {
  createRecordingGl,
  fetchAttribute,
  type GlDraw,
  preprocessGlsl,
} from '../../test/recordingGl';
import { createDrawPack } from './drawPack';
import { CAST_ROW_TEXELS, CAST_TEXELS, castVertexShader, writeAffine } from './drawPackShader';
import { installCasterCache, pageStaticMerge } from './passBatches';

// Whole scenes against three itself: seconds of work, and many times that on a busy machine.
vi.setConfig({ testTimeout: 300_000 });
/** Rounds of the random scene. Three and more are for after a change to the pack. */
const SPELLS = Number(process.env.DRAW_PACK_SPELLS ?? 1);

function seeded(seed: number) {
  let s = seed >>> 0;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return {
    next,
    range: (a: number, b: number) => a + (b - a) * next(),
    pick: <V>(from: readonly V[]): V => from[Math.floor(next() * from.length)],
  };
}

const outlines = new Map<string, string>();
/**
 * Every face of what a draw sends, in its order, by where the GPU would have its corners. One with
 * two of them at one spot covers nothing. Empty for a draw of no others.
 */
function outlineOf(draw: GlDraw): string {
  const position = draw.pointers[draw.program.attributes.get('position') as number];
  const count = draw.count - (draw.count % 3);
  const key = [draw.elements?.stamp, draw.first, count, position?.buffer.stamp, position?.offset];
  let text = outlines.get(key.join());
  if (text !== undefined) return text;
  const at: number[] = [];
  const spot = (i: number) =>
    (fetchAttribute(draw, 'position', draw.elements?.data?.[i] ?? i) as number[]).map(
      (v) => Math.fround(v) || 0
    );
  for (let i = draw.first; i < draw.first + count; i += 3) {
    const face = [spot(i), spot(i + 1), spot(i + 2)];
    if (new Set(face.map(String)).size === 3) at.push(...face.flat());
  }
  let h = 0x811c9dc5;
  for (const bits of new Uint32Array(new Float32Array(at).buffer))
    h = Math.imul(h ^ bits, 0x01000193);
  outlines.set(key.join(), (text = at.length ? `${at.length / 9}:${h >>> 0}` : ''));
  return text;
}

/** What only some casters have to their shadow: the pack's program knows of none of it. */
const MORE = ['USE_ALPHATEST', 'USE_ALPHAMAP', 'USE_SKINNING', 'USE_MORPHTARGETS'];
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** All that a draw puts into a shadow map, instance by instance: the same draw, the same words. */
function describeCast(draw: GlDraw, gl: ReturnType<typeof createRecordingGl>): string[] {
  const { program } = draw;
  const value = (name: string) => program.values.get(name) as number[];
  const affine = (e: ArrayLike<number>) => {
    const rows = new Float32Array(12);
    writeAffine(rows, 0, e);
    return [...rows];
  };
  let view: number[];
  let one = !program.attributes.has('instanceMatrix');
  let copy: (i: number) => number[] = () => IDENTITY;
  if (program.uniforms.has('millCasts')) {
    const records = gl.sampled(program, 'millCasts')?.texels as Float32Array;
    const rows = gl.sampled(program, 'millCastRows')?.texels as Float32Array;
    const first = Number(program.values.get('millCastFirst')) + draw.drawId;
    const at = first * CAST_TEXELS * 4;
    view = [...records.subarray(at, at + 12)];
    one = records[at + 13] === 1;
    copy = (i) => {
      const from = (records[at + 12] + i * CAST_ROW_TEXELS) * 4;
      return [...rows.subarray(from, from + 12)];
    };
  } else {
    view = affine(value('modelViewMatrix'));
    if (!one)
      copy = (i) =>
        affine([0, 1, 2, 3].flatMap((c) => fetchAttribute(draw, 'instanceMatrix', i, c)!));
  }
  const words = [
    (draw.framebuffer as { id: number }).id,
    // With nothing culled, it says nothing which way round a front is.
    gl.rasterState().replace(/^none \w+/, 'none'),
    MORE.filter((name) => program.vertex.includes(name) && defined(program).has(name)),
    value('projectionMatrix'),
    one ? 'one' : 'a set',
    view,
    outlineOf(draw),
  ].join('|');
  return Array.from({ length: draw.instances }, (_, i) => `${words}|${copy(i).map((v) => v || 0)}`);
}
const macros = new WeakMap<object, Map<string, string>>();
function defined(program: GlDraw['program']): Map<string, string> {
  let found = macros.get(program);
  if (!found) macros.set(program, (found = preprocessGlsl(program.vertex).defines));
  return found;
}

function createStage(options: { compilePolls?: number; failLink?: boolean } = {}) {
  let casts: string[] | null = null;
  let shadowing = false;
  let submissions = 0;
  let packed = 0;
  /** All that the frame draws besides. */
  let shown = 0;
  const gl = createRecordingGl({
    compilePolls: options.compilePolls,
    failLink: (program) => !!options.failLink && program.vertex.includes('millCasts'),
    onDraw: (draw) => {
      if (!casts || !draw.count) return;
      if (!shadowing) {
        shown += draw.instances;
        return;
      }
      if (!outlineOf(draw)) return;
      if (draw.drawId <= 0) submissions++;
      if (draw.drawId >= 0) packed += draw.instances;
      casts.push(...describeCast(draw, gl));
    },
  });
  const renderer = new T.WebGLRenderer({ canvas: gl.canvas, context: gl.context as never });
  renderer.shadowMap.enabled = true;
  /** Tell draws into a shadow map from all others. A restored context has a new one to watch. */
  const watch = () => {
    const { shadowMap } = renderer;
    const native = shadowMap.render;
    return (shadowMap.render = function (...all) {
      shadowing = true;
      try {
        native.apply(this, all);
      } finally {
        shadowing = false;
      }
    });
  };
  watch();
  installCasterCache(renderer);
  const wrapped = renderer.shadowMap.render;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  camera.position.set(0, 6, 24);
  const sunlight = (x: number, y: number, z: number, reach: number) => {
    const sun = new T.DirectionalLight();
    sun.castShadow = true;
    sun.position.set(x, y, z);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun, sun.target);
    return sun;
  };
  const sun = sunlight(8, 20, 6, 12);
  const pack = createDrawPack(renderer, scene, () => true);
  setVisualTerm('drawPack', 1);
  const draw = (on: boolean, eye: T.Camera = camera, target: T.Scene = scene) => {
    setVisualTerm('drawCasters', on ? 1 : 0);
    pack.update(camera);
    renderer.render(target, eye);
  };
  const frame: (...how: Parameters<typeof draw>) => {
    casts: string[];
    submissions: number;
    packed: number;
    shown: number;
  } = (...how) => {
    const list: string[] = (casts = []);
    submissions = packed = shown = 0;
    draw(...how);
    casts = null;
    return { casts: list.sort(), submissions, packed, shown };
  };
  return {
    gl,
    renderer,
    scene,
    camera,
    sun,
    sunlight,
    pack,
    watch,
    wrapped,
    frame,
    status() {
      const status = pack.status().casters;
      // Three walks past the sun and its like too.
      const lights = scene.children.filter((o) => 'isLight' in o).length;
      return { ...status, left: Math.max(status.left - lights, 0) };
    },
    settle(frames = 12): void {
      for (let i = 0; i < frames; i++) draw(true);
    },
    /** One frame with the casters packed, and the same instant without. */
    compare(note = ''): ReturnType<typeof frame> {
      const drawn = frame(true);
      const { casts: plain, shown, packed } = frame(false);
      expect(drawn.casts.length, note).toBe(plain.length);
      expect(drawn.casts, note).toEqual(plain);
      expect(drawn.shown, note).toBe(shown);
      expect(packed, note).toBe(0);
      return drawn;
    },
  };
}
type Stage = ReturnType<typeof createStage>;

afterEach(() => {
  setVisualTerm('drawPack', 0);
  setVisualTerm('drawCasters', 0);
  setVisualTerm('sceneFront', 1);
});

/** Shapes of every make: with an index and without, in part, whole numbers, side by side with others. */
function shapes(): T.BufferGeometry[] {
  const ranged = new T.CylinderGeometry(1, 1, 2, 8);
  ranged.setDrawRange(6, 31);
  const box = new T.BoxGeometry();
  const { array, count } = box.attributes.position;
  const whole = new T.BufferGeometry().setIndex(box.index);
  whole.setAttribute(
    'position',
    new T.BufferAttribute(
      Int16Array.from(array, (v) => v * 32767),
      3,
      true
    )
  );
  const rows = new T.InterleavedBuffer(new Float32Array(count * 8).fill(7), 8);
  const beside = new T.BufferGeometry().setIndex([...(box.index as T.BufferAttribute).array]);
  beside.setAttribute('position', new T.InterleavedBufferAttribute(rows, 3, 2));
  for (let i = 0; i < count; i++)
    beside.attributes.position.setXYZ(i, array[i * 3], array[i * 3 + 1] * 2, array[i * 3 + 2]);
  const large = new T.TorusGeometry(1, 0.3, 6, 9);
  large.setIndex(new T.Uint32BufferAttribute([...(large.index as T.BufferAttribute).array], 1));
  return [
    box,
    new T.SphereGeometry(1, 7, 5),
    new T.ConeGeometry(1, 2, 7).toNonIndexed(),
    ranged,
    whole,
    beside,
    large,
  ];
}

const texture = () => new T.DataTexture(new Uint8Array(16).fill(200), 2, 2);

function furnish({ scene }: Stage, seed: number) {
  const r = seeded(seed);
  const geometries = shapes();
  const map = texture();
  map.needsUpdate = true;
  const materials = [
    ...[T.FrontSide, T.BackSide, T.DoubleSide].flatMap((side) => [
      new T.MeshStandardMaterial({ side }),
      new T.MeshStandardMaterial({ side, map }),
      new T.MeshStandardMaterial({ side, shadowSide: r.pick([T.FrontSide, T.DoubleSide]) }),
    ]),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false }),
    new T.MeshStandardMaterial({ map, alphaTest: 0.5 }),
    new T.MeshStandardMaterial({ visible: false }),
  ];
  const groups = Array.from({ length: 5 }, () => new T.Group());
  scene.add(...groups.slice(0, 4));
  groups[3].add(groups[4]);
  const place = <O extends T.Object3D>(object: O): O => {
    object.position.set(r.range(-13, 13), r.range(0, 9), r.range(-13, 13));
    object.rotation.set(r.range(0, 3), r.range(0, 3), 0);
    object.scale.setScalar(r.range(0.4, 1.6));
    if (r.next() < 0.15) object.scale.x *= -1;
    object.castShadow = r.next() < 0.85;
    if (r.next() < 0.1) object.layers.set(1);
    return object;
  };
  const make = () => {
    const mesh = place(
      new T.Mesh<T.BufferGeometry, T.Material>(r.pick(geometries), r.pick(materials))
    );
    r.pick([scene, ...groups]).add(mesh);
    if (r.next() < 0.1) mesh.add(place(new T.Mesh(r.pick(geometries), r.pick(materials))));
    return mesh;
  };
  const meshes = Array.from({ length: 60 }, make);
  const arrange = (set: T.InstancedMesh, k: number) =>
    set.setMatrixAt(
      k,
      new T.Matrix4().makeRotationY(r.range(0, 6)).setPosition(r.range(-4, 4), 0, r.range(-4, 4))
    );
  const sets = Array.from({ length: 9 }, (_, i) => {
    const set = place(new T.InstancedMesh(r.pick(geometries), r.pick(materials), 2 + i));
    for (let k = 0; k < set.count; k++) arrange(set, k);
    r.pick(groups).add(set);
    return set;
  });
  // Long merges, cut to the sun's view and its side by hooks of their own.
  for (const i of [0, 1]) {
    const merge = new T.Mesh(new T.PlaneGeometry(90, 3, 60, 20), materials[i * 3]);
    merge.position.set(0, i, -i);
    merge.castShadow = true;
    pageStaticMerge(merge, 0, 128);
    scene.add(merge);
  }
  // A person, whose bones move the outline.
  const body = new T.BoxGeometry(1, 2, 1);
  const { count } = body.attributes.position;
  body.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  body.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute(
      Float32Array.from({ length: count * 4 }, (_, i) => +!(i % 4)),
      4
    )
  );
  const bone = new T.Bone();
  const person = place(new T.SkinnedMesh(body, materials[0]));
  person.castShadow = true;
  person.add(bone);
  person.bind(new T.Skeleton([bone]));
  scene.add(person);
  return { r, geometries, materials, groups, meshes, sets, make, place, arrange };
}

describe('the casters of the sun, drawn together', () => {
  it('asks the tables for no more than where things are', () => {
    const source = T.ShaderLib.depth.vertexShader;
    const edited = castVertexShader(source) as string;
    expect(edited.match(/millPackLoad\(\);/g)).toHaveLength(1);
    expect(edited).not.toMatch(/#include </);
    const { text } = preprocessGlsl(edited);
    // One caster by its own matrix first, as three has it, and a set by the instance's.
    expect(text).toContain('millFirst( millOne ? millModelViewRows : millInstance, mvPosition )');
    expect(text).toContain('millThen( millOne ? millInstance : millModelViewRows, mvPosition )');
    expect(text).toContain('gl_Position = millThrough( projectionMatrix, mvPosition );');
    expect(text).toContain('millOne = a.y > 0.5;');
    expect(text).not.toMatch(/attribute|uniform mat4/);
    expect(castVertexShader(`${source}\nvoid main() {}`)).toBeNull();
    expect(castVertexShader(source.replace('#include <project_vertex>', ''))).toBeNull();
  });

  it.each([1, 2])('puts into the map what three would, through any change (world %i)', (first) => {
    let packed = 0;
    let all = 0;
    for (let seed = first; seed < first + SPELLS * 2; seed += 2) {
      const stage = createStage();
      const world = furnish(stage, seed);
      const { r, geometries, materials, groups, meshes, sets } = world;
      stage.settle(20);
      const changes: (() => void)[] = [
        () => void world.place(r.pick(meshes)),
        () => void world.place(r.pick(sets)),
        () => void (r.pick([...meshes, ...sets]).castShadow = r.next() < 0.7),
        () => void (r.pick([...meshes, ...groups]).visible = r.next() < 0.6),
        () => void (r.pick(meshes).material = r.pick(materials)),
        () => void (r.pick(materials).side = r.pick([T.FrontSide, T.BackSide, T.DoubleSide])),
        () => void (r.pick(materials).shadowSide = r.pick([null, T.FrontSide, T.BackSide])),
        () => void (r.pick(materials).visible = r.next() < 0.8),
        () => void (r.pick(meshes).geometry = r.pick(geometries)),
        () => {
          const { position } = r.pick(geometries).attributes;
          position.setY(r.pick([0, 1, 2]), r.range(-1, 1));
          position.needsUpdate = true;
        },
        () => {
          const { index } = r.pick(geometries);
          if (!index) return;
          index.setX(2, index.getX(3));
          index.needsUpdate = true;
        },
        () => r.pick(geometries).setDrawRange(r.pick([0, 3, 6]), r.pick([24, 30, Infinity])),
        () => {
          const geometry = r.pick(geometries);
          geometry.setAttribute('position', geometry.attributes.position.clone());
        },
        () => {
          const set = r.pick(sets);
          world.arrange(set, 1);
          set.instanceMatrix.needsUpdate = true;
        },
        () => {
          const set = r.pick(sets);
          set.count = Math.floor(r.next() * (set.instanceMatrix.count + 1));
        },
        () => void meshes.push(world.make()),
        () => void meshes.splice(Math.floor(r.next() * meshes.length), 1)[0].removeFromParent(),
        () => void (r.pick(meshes).frustumCulled = r.next() < 0.5),
        () => stage.sun.position.set(r.range(-20, 20), r.range(5, 20), r.range(-20, 20)),
        () => void stage.camera.position.setX(r.range(-9, 9)),
      ];
      for (let step = 0; step < 70; step++) {
        // Long enough for all that changed to be taken in again.
        if (step === 35) stage.settle(210);
        const at = Math.floor(r.next() * changes.length);
        changes[at]();
        const drawn = stage.compare(`seed ${seed}, step ${step}, change ${at}`);
        all += drawn.casts.length;
        packed += drawn.packed;
      }
      expect(stage.status().failure).toBeNull();
      stage.pack.dispose();
    }
    // And not because three was left to draw them.
    expect(packed).toBeGreaterThan(all / 3);
  });

  /** So many boxes in a row, each a little smaller than the last. */
  function row(stage: Stage, count: number, material: T.Material = new T.MeshStandardMaterial()) {
    const box = new T.BoxGeometry();
    return Array.from({ length: count }, (_, i) => {
      const mesh = new T.Mesh<T.BufferGeometry, T.Material>(box, material);
      mesh.position.set((i % 20) - 10, 1 + Math.floor(i / 20) * 0.05, 0);
      mesh.scale.setScalar(1 - i / count / 2);
      mesh.castShadow = true;
      stage.scene.add(mesh);
      return mesh;
    });
  }

  it('draws all that is culled alike at once', () => {
    const stage = createStage();
    const meshes = row(stage, 30);
    meshes[3].material = new T.MeshStandardMaterial({ side: T.DoubleSide });
    for (const i of [4, 5]) meshes[i].material = new T.MeshStandardMaterial({ side: T.BackSide });
    meshes[6].scale.x *= -1;
    const ball = new T.SphereGeometry();
    for (const i of [7, 8]) meshes[i].geometry = ball;
    expect(stage.frame(false).submissions).toBe(30);
    stage.settle();
    expect(stage.compare().submissions).toBe(3);
    expect(stage.status()).toMatchObject({ drawn: 30, calls: 3, left: 0, outlines: 2, chunks: 1 });
  });

  it('has each spot of a shape once, and no face without an area', () => {
    const stage = createStage();
    const meshes = row(stage, 7);
    const ball = new T.SphereGeometry(1, 9, 7);
    // By their looks alone its corners are three to a face, all different: 105 faces and 56 spots.
    const loose = ball.toNonIndexed();
    loose.computeVertexNormals();
    loose.setDrawRange(0, 315);
    const { position } = ball.attributes;
    // Two corners at one spot, by one vertex and by two that are the same.
    const thin = new T.PlaneGeometry(1, 1, 2, 2).toNonIndexed();
    const { array } = thin.attributes.position;
    array.copyWithin(3, 0, 3);
    const twice = new T.PlaneGeometry(1, 1, 2, 2);
    (twice.index as T.BufferAttribute).setX(1, (twice.index as T.BufferAttribute).getX(0));
    // And all of it at one: three draws it, to no effect.
    const none = new T.BufferGeometry();
    none.setAttribute('position', new T.BufferAttribute(new Float32Array(18).fill(2), 3));
    // A zero is a zero, whatever its sign.
    const signed = new T.BufferGeometry();
    signed.setAttribute(
      'position',
      new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, -0, 0, 0, 0, 1, 0, -1, 0, 0], 3)
    );
    [ball, loose, thin, twice, none, signed].forEach((g, i) => (meshes[i + 1].geometry = g));
    stage.settle();
    const spots = (g: T.BufferGeometry, used?: number) =>
      new Set(
        Array.from({ length: used ?? g.attributes.position.count }, (_, i) =>
          new T.Vector3().fromBufferAttribute(g.attributes.position, i).toArray().join()
        )
      ).size;
    expect(position.count).toBe(80);
    expect(stage.compare()).toMatchObject({ submissions: 1, packed: 6 });
    expect(stage.status()).toMatchObject({ drawn: 7, left: 0, outlines: 7, chunks: 1 });
    expect(spots(loose, 315)).toBeLessThan(80);
    expect(stage.status().vertices).toBe(
      8 + spots(ball) + spots(loose, 315) + spots(thin) + spots(twice) + 1 + 4
    );
  });

  it.each<[string, (mesh: T.Mesh) => void]>([
    ['a cut-out', (m) => (m.material = new T.MeshStandardMaterial({ alphaTest: 0.5 }))],
    [
      'coverage from alpha',
      (m) => (m.material = new T.MeshStandardMaterial({ alphaToCoverage: true })),
    ],
    ['wires', (m) => (m.material = new T.MeshStandardMaterial({ wireframe: true }))],
    ['relief', (m) => (m.material = new T.MeshStandardMaterial({ displacementMap: texture() }))],
    ['several materials', (m) => (m.material = [new T.MeshStandardMaterial()])],
    ['a depth material of its own', (m) => (m.customDepthMaterial = new T.MeshDepthMaterial())],
    ['a hook before', (m) => (m.onBeforeShadow = () => {})],
    ['a hook after', (m) => (m.onAfterShadow = () => {})],
    ['children', (m) => void m.add(new T.Group())],
    [
      'a class of its own',
      (m) => {
        const own = new (class extends T.Mesh {})(m.geometry, m.material);
        own.castShadow = true;
        m.parent?.add(own.copy(m));
        m.removeFromParent();
      },
    ],
    [
      'a shape that changes',
      (m) => {
        m.geometry = m.geometry.clone();
        m.geometry.morphAttributes.position = [m.geometry.attributes.position.clone()];
        m.updateMorphTargets();
      },
    ],
    [
      'numbers it has let go of',
      (m) => {
        m.geometry = m.geometry.clone();
        const { position } = m.geometry.attributes as { position: T.BufferAttribute };
        position.onUpload(function (this: T.BufferAttribute) {
          (this as { array: unknown }).array = null;
        });
      },
    ],
    [
      'a projection in its place',
      (m) => {
        m.matrixAutoUpdate = false;
        m.matrix.elements[3] = 0.01;
      },
    ],
  ])('leaves to three what has more to it: %s', (_, change) => {
    const stage = createStage();
    const meshes = row(stage, 6);
    change(meshes[2]);
    stage.settle();
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 5, left: 1, failure: null });
  });

  it('asks the view test an object came with', () => {
    const stage = createStage();
    const meshes = row(stage, 6);
    stage.settle();
    const asked: unknown[] = [];
    meshes[1].intersectsFrustum = (frustum) => {
      asked.push(frustum);
      return false;
    };
    meshes[2].frustumCulled = false;
    meshes[2].position.x = 500;
    meshes[3].position.x = 500;
    stage.compare();
    expect(stage.status().drawn).toBe(4);
    expect(asked).toContain(stage.sun.shadow.getFrustum());
  });

  it('lets go of an outline that changes, and copies it again when it has held still', () => {
    const stage = createStage();
    const meshes = row(stage, 8);
    const ball = new T.SphereGeometry(1, 6, 5);
    for (const i of [1, 2, 3]) meshes[i].geometry = ball;
    stage.settle();
    expect(stage.compare() && stage.status().drawn).toBe(8);
    for (const change of [
      () => (ball.attributes.position.setX(0, 0.3).needsUpdate = true),
      () => ((ball.index as T.BufferAttribute).setX(1, 7).needsUpdate = true),
      () => ball.setDrawRange(3, Infinity),
      () => ball.setDrawRange(3, 60),
      () => ball.setIndex([...(ball.index as T.BufferAttribute).array].reverse()),
      () => ball.setAttribute('position', new T.SphereGeometry(2, 6, 5).attributes.position),
    ]) {
      change();
      stage.compare(`${change}`);
      expect(stage.status().drawn).toBe(5);
      stage.settle(195);
      expect(stage.status().drawn).toBe(5);
      stage.settle(10);
      stage.compare(`${change}, later`);
      expect(stage.status().drawn).toBe(8);
    }
    // One place each for the box and the ball, and what the ball was before.
    expect(stage.status()).toMatchObject({ outlines: 2, chunks: 1 });
  });

  it('keeps up with sets that move', () => {
    const stage = createStage();
    const box = new T.BoxGeometry();
    const material = new T.MeshStandardMaterial();
    const sets = [5, 1500, 1500, 5000].map((size) => {
      const set = new T.InstancedMesh(box, material, size);
      for (let i = 0; i < size; i++)
        set.setMatrixAt(i, new T.Matrix4().makeTranslation((i % 20) - 10, i / size, 0));
      set.castShadow = true;
      stage.scene.add(set);
      return set;
    });
    stage.settle();
    stage.compare();
    // The last is more than the table takes.
    expect(stage.status()).toMatchObject({ drawn: 3, left: 1 });
    const move = (set: T.InstancedMesh, by: number) => {
      set.setMatrixAt(2, new T.Matrix4().makeTranslation(by, 2, 0));
      set.instanceMatrix.needsUpdate = true;
    };
    for (let i = 0; i < 5; i++) {
      move(sets[0], i);
      stage.compare();
      expect(stage.status().drawn).toBe(3);
    }
    // Two long ones are more than one pass copies: one waits, and three draws it.
    move(sets[1], 1);
    move(sets[2], 2);
    stage.compare();
    expect(stage.status().drawn).toBe(2);
    stage.compare();
    expect(stage.status().drawn).toBe(3);
    sets[0].count = 6;
    stage.compare();
    expect(stage.status().drawn).toBe(2);
    sets[0].count = 2;
    sets[0].setMatrixAt(4, new T.Matrix4().makeTranslation(1, 3, 0));
    move(sets[0], 9);
    stage.compare();
    sets[0].count = 5;
    stage.compare();
    expect(stage.status().drawn).toBe(3);
    sets[1].count = 700;
    stage.compare();
    sets[1].count = 1500;
    stage.compare();
    expect(stage.status().drawn).toBe(3);
    // Matrices of its own again, one of which the table cannot hold.
    sets[0].instanceMatrix = new T.InstancedBufferAttribute(sets[0].instanceMatrix.array, 16);
    stage.compare();
    expect(stage.status().drawn).toBe(3);
    sets[0].instanceMatrix.setComponent(1, 3, 0.1);
    sets[0].instanceMatrix.needsUpdate = true;
    stage.compare();
    expect(stage.status().drawn).toBe(2);
  });

  it('writes the records again for every map', () => {
    const stage = createStage();
    const meshes = row(stage, 40);
    meshes[0].position.x = 30;
    stage.sunlight(-10, 12, 4, 4);
    const spot = new T.SpotLight();
    spot.castShadow = true;
    spot.position.set(0, 9, 9);
    stage.scene.add(spot, spot.target);
    stage.settle();
    expect(stage.compare().submissions).toBe(3);
    // One that rests keeps its map, and the others are drawn all the same.
    spot.shadow.autoUpdate = false;
    expect(stage.compare().submissions).toBe(2);
    stage.sun.shadow.autoUpdate = false;
    const { passes } = stage.status();
    stage.scene.traverse((o) => 'shadow' in o && ((o.shadow as T.LightShadow).autoUpdate = false));
    expect(stage.compare().casts).toEqual([]);
    expect(stage.status().passes).toBe(passes);
    stage.sun.shadow.needsUpdate = true;
    expect(stage.frame(true).submissions).toBe(1);
  });

  it('has room for as many as there are', () => {
    const stage = createStage();
    row(stage, 700);
    stage.settle();
    stage.compare();
    row(stage, 800);
    stage.settle();
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 1500, left: 0, calls: 1 });
  });

  it('fills one buffer after another, and gives back those that stand mostly empty', () => {
    const stage = createStage();
    const meshes = row(stage, 30);
    // Each 14,641 spots and 60,000 corners: four to a buffer, and more than a frame copies.
    for (let i = 0; i < 9; i++) {
      meshes[i].geometry = new T.PlaneGeometry(1, 1, 120, 120);
      meshes[i].geometry.setDrawRange(0, 60_000);
    }
    stage.frame(true);
    let { waiting } = stage.status();
    for (let i = 0; i < 14; i++) {
      stage.compare();
      expect(waiting - stage.status().waiting).toBeLessThanOrEqual(1);
      ({ waiting } = stage.status());
    }
    expect(stage.status()).toMatchObject({ drawn: 30, waiting: 0, chunks: 3, outlines: 10 });
    // Three of the first four are met no more.
    for (const mesh of meshes.slice(1, 4)) mesh.removeFromParent();
    stage.settle(280);
    expect(stage.status()).toMatchObject({ outlines: 10, chunks: 3 });
    stage.settle(330);
    expect(stage.status().outlines).toBe(7);
    stage.settle(10);
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 27, chunks: 2 });
    // And back again.
    stage.scene.add(...meshes);
    stage.compare();
    stage.settle();
    stage.compare();
    expect(stage.status().drawn).toBe(30);
  });

  it('counts what a buffer holds of its index too', () => {
    const stage = createStage();
    for (const mesh of row(stage, 5)) {
      // 24 spots.
      mesh.geometry = new T.PlaneGeometry(1, 1, 5, 3);
      const index = Array.from({ length: 90_000 }, (_, i) => (i * 7 + mesh.id) % 24);
      mesh.geometry.setIndex(index);
    }
    stage.settle();
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 5, chunks: 3 });
  });

  it('leaves the rest to three when every buffer is full', () => {
    const stage = createStage();
    const meshes = row(stage, 20);
    // More than half of the spots of a buffer each.
    for (const mesh of meshes) mesh.geometry = new T.PlaneGeometry(1, 1, 181, 181);
    stage.settle(30);
    stage.compare();
    expect(stage.status()).toMatchObject({ chunks: 16, drawn: 16, left: 4, waiting: 0 });
  });

  it('takes any shape whose spots and corners a buffer can hold', () => {
    const stage = createStage();
    const meshes = row(stage, 4);
    /** Faces side by side, no two with a corner in common. */
    const apart = (faces: number) => {
      const geometry = new T.BufferGeometry();
      const at = Float32Array.from({ length: faces * 9 }, (_, i) => [i / 9, i % 7, i % 5][i % 3]);
      return geometry.setAttribute('position', new T.BufferAttribute(at, 3));
    };
    // As many as an index can reach, and one face more.
    meshes[0].geometry = apart(21_845);
    meshes[1].geometry = apart(21_846);
    // 260,100 corners at 43,681 spots, no two of them sharing a vertex. And too many of them.
    meshes[2].geometry = new T.PlaneGeometry(1, 1, 208, 208).toNonIndexed();
    meshes[3].geometry = new T.PlaneGeometry(1, 1, 210, 210).toNonIndexed();
    stage.settle();
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 2, left: 2, chunks: 2, waiting: 0 });
    expect(stage.status().vertices).toBe(65_535 + 209 * 209);
  });

  it('gives back the rows of sets that are gone', () => {
    const stage = createStage();
    row(stage, 3);
    const box = new T.BoxGeometry();
    const material = new T.MeshStandardMaterial();
    const add = () => {
      const set = new T.InstancedMesh(box, material, 4096);
      for (let i = 0; i < 4096; i++) set.setMatrixAt(i, new T.Matrix4().setPosition(i % 9, 0, 0));
      set.castShadow = true;
      stage.scene.add(set);
      return set;
    };
    const sets = Array.from({ length: 11 }, add);
    stage.settle(16);
    // The table holds ten of the longest.
    expect(stage.status()).toMatchObject({ drawn: 13, left: 1, sets: 11 });
    for (const set of sets.slice(0, 5)) set.removeFromParent();
    stage.settle(610);
    expect(stage.status().sets).toBe(6);
    stage.settle(3);
    stage.compare();
    expect(stage.status()).toMatchObject({ drawn: 9, left: 0 });
  });

  it('stands back while its program is not there, and for good if it fails', () => {
    const waiting = createStage({ compilePolls: 5 });
    row(waiting, 5);
    let frames = 0;
    while (!waiting.status().drawn && frames++ < 60) waiting.compare();
    expect(frames).toBeGreaterThan(4);
    expect(frames).toBeLessThan(40);
    waiting.compare();
    expect(waiting.status()).toMatchObject({ drawn: 5, failure: null });

    const failing = createStage({ failLink: true });
    row(failing, 5);
    failing.settle();
    failing.compare();
    expect(failing.status()).toMatchObject({ drawn: 0, passes: 0, failure: 'recorded failure' });
  });

  it('does nothing about a map it does not draw', () => {
    const stage = createStage();
    const meshes = row(stage, 6);
    stage.settle();
    let { passes } = stage.status();
    const aside = (note: string) => {
      stage.compare(note);
      expect(stage.status().passes, note).toBe(passes);
    };
    // Seen by another camera than the one it was made ready for.
    const other = stage.camera.clone();
    other.layers.set(2);
    meshes[1].layers.enable(2);
    expect(stage.frame(true, other).casts).toEqual(stage.frame(false, other).casts);
    // Another scene.
    const elsewhere = new T.Scene();
    const light = stage.sun.clone();
    elsewhere.add(light, light.target, meshes[2].clone());
    expect(stage.frame(true, stage.camera, elsewhere).casts).toHaveLength(1);
    expect(stage.status().passes).toBe(passes);

    const lamp = new T.PointLight();
    lamp.castShadow = true;
    stage.scene.add(lamp);
    aside('a lamp');
    lamp.castShadow = false;
    const { shadowMap } = stage.renderer;
    shadowMap.autoUpdate = false;
    aside('a map at rest');
    shadowMap.autoUpdate = true;
    shadowMap.type = T.VSMShadowMap;
    aside('variance');
    aside('variance, still');
    setVisualTerm('sceneFront', 0);
    shadowMap.type = T.PCFShadowMap;
    aside('no list');
    setVisualTerm('sceneFront', 1);
    const { shadow } = stage.sun;
    const [left, right] = [new T.Vector4(0, 0, 0.5, 1), new T.Vector4(0.5, 0, 0.5, 1)];
    Object.assign(shadow, { _viewportCount: 2, _viewports: [left, right] });
    aside('two views in one map');
    Object.assign(shadow, { _viewportCount: 1 });
    stage.compare();
    expect(stage.status().passes).toBe(++passes);
    // The pack stands aside for this one, so the last look it had is out of date.
    stage.frame(true);
    passes++;
    stage.scene.overrideMaterial = new T.MeshBasicMaterial();
    meshes[4].removeFromParent();
    aside('one material for all');
  });

  it('leaves alone what a render within the frame does', () => {
    const stage = createStage();
    const meshes = row(stage, 6);
    // A mirror, whose view has one more in it.
    const mirrored = stage.camera.clone();
    mirrored.layers.enable(3);
    meshes[1].layers.set(3);
    meshes[1].receiveShadow = true;
    const target = new T.WebGLRenderTarget(4, 4);
    const mirror = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial());
    mirror.position.y = 3;
    let within = false;
    mirror.onBeforeRender = (renderer, scene) => {
      if (within) return;
      within = true;
      renderer.setRenderTarget(target);
      renderer.render(scene as T.Scene, mirrored);
      renderer.setRenderTarget(null);
      within = false;
    };
    stage.scene.add(mirror);
    stage.settle();
    // Five for the frame, and six once more for the mirror.
    expect(stage.compare()).toMatchObject({ packed: 5, submissions: 1 + 6 });
  });

  it('lets three meet every material when the kind of map changes', () => {
    const stage = createStage();
    const meshes = row(stage, 6);
    stage.settle();
    for (const type of [T.BasicShadowMap, T.PCFShadowMap]) {
      stage.renderer.shadowMap.type = type;
      const before = meshes[0].material.version;
      stage.frame(true);
      expect(meshes[0].material.version).toBe(before + meshes.length);
      stage.compare();
      expect(stage.status().drawn).toBe(6);
    }
    // Three does not notice while nothing casts, only when something does again.
    stage.sun.castShadow = false;
    stage.renderer.shadowMap.type = T.BasicShadowMap;
    stage.frame(true);
    stage.sun.castShadow = true;
    const { version } = meshes[0].material;
    stage.frame(true);
    expect(meshes[0].material.version).toBe(version + meshes.length);
  });

  it('comes off again, and starts afresh', () => {
    const stage = createStage();
    row(stage, 6);
    expect(stage.renderer.shadowMap.render).toBe(stage.wrapped);
    stage.settle();
    expect(stage.renderer.shadowMap.render).not.toBe(stage.wrapped);
    stage.pack.dispose();
    expect(stage.renderer.shadowMap.render).toBe(stage.wrapped);
    expect(stage.frame(true)).toMatchObject({ packed: 0, submissions: 6 });

    const restored = createStage();
    row(restored, 6);
    restored.settle();
    const { shadowMap } = restored.renderer;
    restored.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
    expect(restored.renderer.shadowMap).not.toBe(shadowMap);
    const native = restored.watch();
    expect(restored.status()).toMatchObject({ outlines: 0, chunks: 0, passes: 0 });
    expect(restored.compare().casts).toHaveLength(6);
    restored.settle();
    expect(restored.compare()).toMatchObject({ packed: 6, submissions: 1 });
    restored.pack.dispose();
    expect(restored.renderer.shadowMap.render).toBe(native);
  });
});
