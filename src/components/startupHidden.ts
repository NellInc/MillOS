import * as THREE from 'three';
import { logger } from '../utils/logger';
import { startupDrawsOffscreen } from '../utils/startupReadiness';
import {
  collectLampPrewarmObjects,
  createLampPrewarm,
  type LampPrewarmProgram,
} from './exterior/lampPrewarm';

/**
 * THE COVER WAITS FOR WHAT A FRAME CAN DRAW; THE REST IS PREPARED ONCE IT HAS LIFTED (D-379).
 *
 * The start used to have every shader of the world compiled before its first frame, those of hidden
 * things too: the faces and hands of people too far off to have them, the goods on closed stalls,
 * the lights of the night, the near city. On 2026-12-26 that was 94 programs of 422, about a
 * quarter of the time the cover stands. They follow now, a few at a time, by the lamps' own means
 * (`lampPrewarm.ts`), and before the lamps' other state, which can wait for dusk.
 *
 * The two lorries' full detail is still prepared first: they drive in while the cover lifts.
 * A benchmark page prepares everything at once, as it always has (D-145).
 *
 * Working if nothing hidden holds the cover, and a while after it lifts nothing that comes into
 * sight compiles a shader.
 */

/** What a frame can draw as the world stands, for `renderer.compile`. */
export function onlyShown(scene: THREE.Scene): THREE.Object3D {
  const shown = new THREE.Object3D();
  shown.traverse = (visit) => scene.traverseVisible(visit);
  return shown;
}

/** One object for each program `onlyShown` leaves out; some of them name one that it has. */
export function leftOutOf(scene: THREE.Scene): THREE.Object3D[] {
  return collectLampPrewarmObjects(scene).filter((object) => {
    for (let node: THREE.Object3D | null = object; node; node = node.parent)
      if (!node.visible) return true;
    return false;
  });
}

let coming = 0;
/** Whether something left out is still being prepared. The lamps' other state waits for it. */
export const leftOutIsComing = (): boolean => coming > 0;

/** The longest a slice waits for an idle moment before it runs anyway. */
const SLICE_GAP_MS = 100;

interface LeftOut {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  objects: readonly THREE.Object3D[];
  /** Told what each slice compiled: a two-sided glass is a new version of itself afterwards. */
  compiled: (materials: Iterable<THREE.Material>) => void;
  done: () => void;
}

/** Prepares what was left out, a slice at a time. Returns its end, for whoever leaves early. */
export function prepareLeftOut({
  renderer,
  scene,
  camera,
  objects,
  compiled,
  done,
}: LeftOut): () => void {
  let ended = false;
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Any target that is no headset's keys programs alike (D-145).
  const offscreen = startupDrawsOffscreen() ? new THREE.WebGLRenderTarget(1, 1) : null;
  const standIn = new THREE.Scene();
  const slices = createLampPrewarm({
    root: scene,
    objects,
    programs: () => (renderer.info.programs ?? []) as unknown as readonly LampPrewarmProgram[],
    compile: (chunk) => {
      standIn.fog = scene.fog;
      standIn.environment = scene.environment;
      standIn.environmentRotation.copy(scene.environmentRotation);
      const target = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace();
      const mipLevel = renderer.getActiveMipmapLevel();
      try {
        renderer.setRenderTarget(offscreen);
        compiled(renderer.compile(chunk, camera, standIn));
      } finally {
        renderer.setRenderTarget(target, cubeFace, mipLevel);
      }
    },
  });
  coming++;
  const end = () => {
    if (ended) return;
    ended = true;
    coming--;
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    offscreen?.dispose();
  };
  const later = () => {
    if (typeof window.requestIdleCallback === 'function')
      idle = window.requestIdleCallback(slice, { timeout: SLICE_GAP_MS });
    else timer = setTimeout(slice, SLICE_GAP_MS);
  };
  const slice = () => {
    if (ended) return;
    try {
      if (slices.step()) {
        later();
        return;
      }
      done();
    } catch (error) {
      logger.warn('Preparing hidden things failed; they compile when they are first seen', error);
    }
    end();
  };
  later();
  return end;
}
