/**
 * EACH KIND OF THING IS DRAWN ONCE WHILE THE OTHERS STILL LINK.
 *
 * A linked program is not finished. A Mac builds it for the chip at its first
 * draw, one state for each program, vertex layout and blending, one after another
 * in the browser's graphics process. On GitHub's Mac that took 0.26 s for a plain
 * material and 0.70 s for one with the shared finish (26 December 2026), so the
 * first picture stood still for 39 s after the last program had linked. Through
 * most of the linking before it the graphics process had nothing to do.
 *
 * So a step draws a few kinds whose programs have linked, and the next step waits
 * until the graphics process is through with them. What a step draws:
 * - with the real scene, lights and target, because all of them are part of a state;
 * - through a camera of its own that sees one layer, on which only the chosen
 *   objects and the lights are for that moment;
 * - into one pixel, behind the loading cover;
 * - without the shadow pass, whose maps would hold the chosen objects only.
 * What does something of its own when it is drawn (a mirror, a batch that culls
 * itself, glass drawn in two passes) is left to the first picture.
 *
 * It grants no readiness and holds nothing up: whatever is left when the last
 * program has linked is drawn by the first picture, as everything was before.
 * Working if the first picture follows the last link closely, and looks the same.
 */
import * as THREE from 'three';

/** Nothing else in the game uses this layer. */
const STEP_LAYER = 31;
/** How long the graphics process should be busy with one step. */
export const FIRST_DRAW_STEP_MS = 250;
const MOST_PER_STEP = 16;

/** The part of three's program that is asked here. */
interface LinkedProgram {
  getAttributes: () => Record<string, unknown>;
}

type Drawn = THREE.Mesh & {
  isPoints?: boolean;
  isLine?: boolean;
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  isBatchedMesh?: boolean;
  count?: number;
};

export interface StartupFirstDraws {
  /** One step, if the last one is done. `unlinked` holds the programs that still link. */
  step: (unlinked: ReadonlySet<unknown>) => void;
  dispose: () => void;
  /** Kinds drawn so far, and candidates not looked at yet. */
  readonly drawn: number;
  readonly left: number;
}

const materialsOf = (object: Drawn): THREE.Material[] =>
  Array.isArray(object.material) ? object.material : [object.material];

/** Whether drawing it once draws something, and does nothing else. */
function drawsPlainly(object: Drawn): boolean {
  const { onBeforeRender, onAfterRender } = THREE.Object3D.prototype;
  if (object.onBeforeRender !== onBeforeRender || object.onAfterRender !== onAfterRender)
    return false;
  if (object.isInstancedMesh && !object.count) return false;
  const { geometry } = object;
  const count = (geometry?.index ?? geometry?.attributes.position)?.count ?? 0;
  if (count === 0 || geometry.drawRange.count === 0) return false;
  return materialsOf(object).every(
    (material) =>
      material?.visible &&
      material.onBeforeRender === THREE.Material.prototype.onBeforeRender &&
      !(material.transparent && material.side === THREE.DoubleSide && !material.forceSinglePass)
  );
}

function lightsOf(scene: THREE.Scene, camera: THREE.Camera): THREE.Object3D[] {
  const lights: THREE.Object3D[] = [];
  scene.traverseVisible((object) => {
    if ((object as THREE.Light).isLight && object.layers.test(camera.layers)) lights.push(object);
  });
  return lights;
}

/** How one attribute lies in memory: part of the state if the program reads it. */
function layoutOf(geometry: THREE.BufferGeometry, name: string): string {
  const attribute = geometry.attributes[name];
  if (!attribute) return `${name}-`;
  const { data, offset } = attribute as THREE.InterleavedBufferAttribute;
  const array = data ? data.array : (attribute as THREE.BufferAttribute).array;
  return [
    name,
    attribute.itemSize,
    attribute.normalized ? 'n' : '',
    array.constructor.name,
    data ? `${data.stride}+${offset}` : '',
  ].join(' ');
}

function blendingOf(material: THREE.Material): string {
  return [
    material.transparent || material.blending !== THREE.NormalBlending ? material.blending : 'none',
    material.premultipliedAlpha,
    material.colorWrite,
    material.alphaToCoverage,
    ...(material.blending === THREE.CustomBlending
      ? [
          material.blendEquation,
          material.blendSrc,
          material.blendDst,
          material.blendEquationAlpha,
          material.blendSrcAlpha,
          material.blendDstAlpha,
        ]
      : []),
  ].join(' ');
}

export function createStartupFirstDraws(options: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  target: THREE.WebGLRenderTarget | null;
}): StartupFirstDraws {
  const { renderer, scene, camera, target } = options;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const numbers = new WeakMap<object, number>();
  let programs = 0;
  const numberOf = (program: object): number => {
    let number = numbers.get(program);
    if (number === undefined) numbers.set(program, (number = programs++));
    return number;
  };
  const variantsOf = (material: THREE.Material): LinkedProgram[] => [
    ...((
      renderer.properties.get(material) as { programs?: Map<string, LinkedProgram> }
    ).programs?.values() ?? []),
  ];

  // What the opening view shows, and no more: the rest would only hold up the links,
  // which go through the same compiler.
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  );
  let waiting: Drawn[] = [];
  scene.traverseVisible((object) => {
    const item = object as Drawn;
    if (!(item.isMesh || item.isPoints || item.isLine) || item.isBatchedMesh) return;
    if (!item.layers.test(camera.layers) || !drawsPlainly(item)) return;
    if (!item.frustumCulled || frustum.intersectsObject(item)) waiting.push(item);
  });
  const lights = lightsOf(scene, camera);

  // Before the first shadow pass, three would bind a plain texture to a PCF
  // comparison sampler. WebGL rejects that draw even behind the cover. Lend
  // the lights a one-pixel depth map only for the duration of the step.
  const temporaryMaps = new Map<boolean, THREE.WebGLRenderTarget>();
  const comparisonMap = (cube: boolean) => {
    const existing = temporaryMaps.get(cube);
    if (existing) return existing;
    const map = cube ? new THREE.WebGLCubeRenderTarget(1) : new THREE.WebGLRenderTarget(1, 1);
    // three's own shadow pass puts a cube's depth map here too; its types leave no room for one.
    const depth = cube
      ? (new THREE.CubeDepthTexture(1) as unknown as THREE.DepthTexture)
      : new THREE.DepthTexture(1, 1);
    depth.compareFunction = renderer.capabilities.reversedDepthBuffer
      ? THREE.GreaterEqualCompare
      : THREE.LessEqualCompare;
    map.depthTexture = depth;
    temporaryMaps.set(cube, map);
    renderer.initRenderTarget(map);
    return map;
  };

  const done = new Set<string>();
  let limit = 2;
  let drawn = 0;
  let started = 0;
  let fence: WebGLSync | null = null;

  /** Everything the graphics process builds a state from, for each material of the object. */
  const statesOf = (object: Drawn): string[] => {
    const kind = [object.isPoints, object.isLine, object.isInstancedMesh, object.isSkinnedMesh]
      .map((flag) => (flag ? 1 : 0))
      .join('');
    return materialsOf(object).map((material) => {
      const variants = variantsOf(material);
      const names = new Set(variants.flatMap((program) => Object.keys(program.getAttributes())));
      return [
        kind,
        variants.map(numberOf).join('+'),
        blendingOf(material),
        (material as THREE.MeshBasicMaterial).wireframe ? 'wire' : '',
        ...[...names].sort().map((name) => layoutOf(object.geometry, name)),
      ].join('|');
    });
  };

  /** The next few kinds that are linked and not drawn yet. */
  const choose = (unlinked: ReadonlySet<unknown>): Drawn[] => {
    const chosen: Drawn[] = [];
    const rest: Drawn[] = [];
    for (const object of waiting) {
      const variants = chosen.length < limit ? materialsOf(object).flatMap(variantsOf) : [];
      if (variants.length === 0 || variants.some((program) => unlinked.has(program))) {
        rest.push(object);
        continue;
      }
      const fresh = statesOf(object).filter((state) => !done.has(state));
      if (fresh.length === 0) continue;
      for (const state of fresh) done.add(state);
      chosen.push(object);
    }
    waiting = rest;
    return chosen;
  };

  const draw = (objects: Drawn[]): void => {
    const eye = new (camera.constructor as new () => THREE.Camera)().copy(camera, false);
    eye.matrixWorldAutoUpdate = false;
    eye.layers.set(STEP_LAYER);
    const { shadowMap, autoClear } = renderer;
    const { autoUpdate, needsUpdate } = shadowMap;
    const worldAuto = scene.matrixWorldAutoUpdate;
    const bound = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    const scissor = target ? target.scissor.clone() : renderer.getScissor(new THREE.Vector4());
    const scissored = target ? target.scissorTest : renderer.getScissorTest();
    const cut = (on: boolean, box: THREE.Vector4) => {
      if (target) {
        target.scissor.copy(box);
        target.scissorTest = on;
      } else {
        renderer.setScissor(box);
        renderer.setScissorTest(on);
      }
    };
    const culled = objects.map((object) => object.frustumCulled);
    const borrowed: THREE.LightShadow[] = [];
    try {
      for (const light of lights) {
        light.layers.enable(STEP_LAYER);
        if (!shadowMap.enabled || shadowMap.type !== THREE.PCFShadowMap || !light.castShadow)
          continue;
        const { shadow } = light as THREE.Light & { shadow?: THREE.LightShadow };
        if (shadow?.map === null) {
          shadow.map = comparisonMap(light instanceof THREE.PointLight);
          borrowed.push(shadow);
        }
      }
      for (const object of objects) {
        object.layers.enable(STEP_LAYER);
        object.frustumCulled = false;
      }
      renderer.autoClear = shadowMap.autoUpdate = shadowMap.needsUpdate = false;
      scene.matrixWorldAutoUpdate = false;
      cut(true, new THREE.Vector4(0, 0, 1, 1));
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
    } finally {
      for (const shadow of borrowed) shadow.map = null;
      for (const object of lights) object.layers.disable(STEP_LAYER);
      objects.forEach((object, index) => {
        object.layers.disable(STEP_LAYER);
        object.frustumCulled = culled[index];
      });
      renderer.autoClear = autoClear;
      shadowMap.autoUpdate = autoUpdate;
      shadowMap.needsUpdate = needsUpdate;
      scene.matrixWorldAutoUpdate = worldAuto;
      cut(scissored, scissor);
      renderer.setRenderTarget(bound, face, level);
    }
  };

  return {
    step: (unlinked) => {
      if (fence) {
        if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return;
        gl.deleteSync(fence);
        fence = null;
        const took = Math.max(1, performance.now() - started);
        limit = Math.min(
          MOST_PER_STEP,
          Math.max(1, Math.round((limit * FIRST_DRAW_STEP_MS) / took))
        );
      }
      if (waiting.length === 0) return;
      // Other lights would mean other programs, and those have not been asked for.
      const now = lightsOf(scene, camera);
      if (now.length !== lights.length || now.some((light, index) => light !== lights[index]))
        return;
      const chosen = choose(unlinked);
      if (chosen.length === 0) return;
      started = performance.now();
      draw(chosen);
      drawn += chosen.length;
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    dispose: () => {
      if (fence) gl.deleteSync(fence);
      fence = null;
      waiting = [];
      for (const map of temporaryMaps.values()) map.dispose();
      temporaryMaps.clear();
    },
    get drawn() {
      return drawn;
    },
    get left() {
      return waiting.length;
    },
  };
}
