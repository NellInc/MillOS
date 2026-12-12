import * as THREE from 'three';

/**
 * THE LAMPS' OTHER STATE IS COMPILED A FEW PROGRAMS AT A TIME (D-145).
 *
 * D-030 compiled it in one synchronous task five seconds after readiness. That
 * task is every lit shader again (246 programs at medium quality) and the page
 * stops for all of it: one 92 s frame on the render box, where a frame
 * otherwise takes about half a second (D-030 timed it at about a second on a
 * faster GPU). On a slow or busy machine, whoever had just pressed V met a
 * page that looked locked.
 *
 * D-030's invariant stands: no frame is drawn with the lamps flipped. A slice
 * flips them, compiles a few objects and flips them back inside one task. Two
 * things end a slice:
 *   - new programs (`programsPerSlice`): each is shader text built on this
 *     thread and handed to the GPU;
 *   - time (`sliceMs`): an object whose variant already exists still costs a
 *     program key.
 * The next slice waits until the last one's programs report ready
 * (KHR_parallel_shader_compile, asked through three's `isReady`), so the GPU is
 * never handed more than a slice to link. Without the extension `isReady` is
 * true at once and the slices follow one another. A program that has not
 * reported in `waitMs` is left behind (its material may have been disposed,
 * and then it never will): it links when it is first drawn, as before D-030.
 *
 * The compile is made for a stand-in scene, never the drawn one. Three numbers
 * every change of a scene's light counts and sends each lit material back for
 * its program when the number moves. Compiled for the drawn scene, a slice
 * moves it twice, and the frame after every slice looks up a program for every
 * lit material. The stand-in keeps that number to itself: `chunk` hands three
 * the drawn scene's lights (`traverseVisible`) and only the slice's objects
 * (`traverse`), so the frame after a slice looks up the slice's own materials
 * and no others. On the render box, where one program's compile is 0.37 s, the
 * two measure alike (D-145); the stand-in is for a fast GPU, where the
 * look-ups would be most of a slice's cost. That case is not measured.
 * What the stand-in cannot reach is the shadow pass, whose depth materials
 * three keys on the drawn scene's counts: the caller compiles those last
 * (`prewarmShadowPass` in ExteriorLighting.tsx).
 *
 * A benchmark page asks for no bounds and no wait, which is D-030's one task
 * again: its frame sample has always begun after that task.
 *
 * Working if the worst frame while this runs is a slice and not the whole
 * compile, and no shader compiles when the lamps come on afterwards.
 */
export const LAMP_PREWARM_PROGRAMS_PER_SLICE = 4;
export const LAMP_PREWARM_SLICE_MS = 8;
export const LAMP_PREWARM_WAIT_MS = 4000;

export interface LampPrewarmProgram {
  isReady: () => boolean;
}

export interface LampPrewarmOptions {
  /** The scene. An object that has left it since `objects` was read is skipped. */
  root: THREE.Object3D;
  objects: readonly THREE.Object3D[];
  /** The renderer's program list (`gl.info.programs`): a new program is appended. */
  programs: () => readonly LampPrewarmProgram[];
  /**
   * Compiles `chunk` for a stand-in scene (`gl.compile(chunk, camera, standIn)`)
   * with the lamps in their other state, and restores them.
   */
  compile: (chunk: THREE.Object3D) => void;
  now?: () => number;
  programsPerSlice?: number;
  sliceMs?: number;
  /** The longest a slice's programs are waited for before the next slice goes. */
  waitMs?: number;
}

export interface LampPrewarm {
  /** One slice. False once every object is visited and every program is ready. */
  step: () => boolean;
  /** Objects taken off the list so far. */
  readonly visited: number;
}

/** What three reads off an object, beside its material, when it keys a program. */
interface KeyedObject extends THREE.Object3D {
  material?: THREE.Material | THREE.Material[];
  geometry?: THREE.BufferGeometry;
  isMesh?: boolean;
  isPoints?: boolean;
  isLine?: boolean;
  isSprite?: boolean;
  isInstancedMesh?: boolean;
  isBatchedMesh?: boolean;
  isSkinnedMesh?: boolean;
  instanceColor?: unknown;
  morphTexture?: unknown;
  _colorsTexture?: unknown;
}

/**
 * One object for each combination three keys a program on: the material, the
 * geometry (its attributes and morphs) and the object's kind. Thousands of
 * meshes share a few hundred combinations, and each one visited costs a key.
 */
export function collectLampPrewarmObjects(root: THREE.Object3D): THREE.Object3D[] {
  const seen = new Set<string>();
  const objects: THREE.Object3D[] = [];
  root.traverse((object) => {
    const item = object as KeyedObject;
    if (!item.material || !(item.isMesh || item.isPoints || item.isLine || item.isSprite)) return;
    const materials = Array.isArray(item.material) ? item.material : [item.material];
    const kind = [
      item.isInstancedMesh,
      item.isBatchedMesh,
      item.isSkinnedMesh,
      item.isPoints,
      item.instanceColor != null,
      item.morphTexture != null,
      item._colorsTexture != null,
    ]
      .map((flag) => (flag ? '1' : '0'))
      .join('');
    const key = `${materials.map((material) => material.uuid).join(',')}|${item.geometry?.uuid ?? ''}|${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    objects.push(object);
  });
  return objects;
}

const attached = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let node: THREE.Object3D | null = object; node; node = node.parent)
    if (node === root) return true;
  return false;
};

export function createLampPrewarm(options: LampPrewarmOptions): LampPrewarm {
  const { root, objects, programs, compile } = options;
  const now = options.now ?? (() => performance.now());
  const programsPerSlice = options.programsPerSlice ?? LAMP_PREWARM_PROGRAMS_PER_SLICE;
  const sliceMs = options.sliceMs ?? LAMP_PREWARM_SLICE_MS;
  const waitMs = options.waitMs ?? LAMP_PREWARM_WAIT_MS;
  let cursor = 0;
  let pending: LampPrewarmProgram[] = [];
  let before = 0;
  let started = 0;
  let submitted = 0;
  // three's compile() walks its first argument twice. `traverse` is where it
  // finds what to compile: the slice, objects off the list until the slice's
  // bounds are met. `traverseVisible` is where it finds lights: the drawn
  // scene's, as they stand when the slice runs.
  const chunk = new THREE.Object3D();
  chunk.traverse = (visit) => {
    while (cursor < objects.length) {
      const object = objects[cursor++];
      if (attached(object, root)) visit(object);
      if (programs().length - before >= programsPerSlice || now() - started >= sliceMs) return;
    }
  };
  chunk.traverseVisible = (visit) => root.traverseVisible(visit);
  return {
    step: () => {
      if (pending.some((program) => !program.isReady()) && now() - submitted < waitMs) return true;
      pending = [];
      if (cursor >= objects.length) return false;
      before = programs().length;
      started = now();
      compile(chunk);
      pending = programs().slice(before);
      submitted = now();
      // True even after the last object: its programs are still to be seen ready.
      return true;
    },
    get visited() {
      return cursor;
    },
  };
}
