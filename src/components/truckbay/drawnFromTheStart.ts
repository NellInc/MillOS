/**
 * Draws every part of something once, wherever the camera looks (art entry D5).
 *
 * three sends a shape to the graphics card the first time it is drawn, and the
 * loading cover waits until no new shape has come for a while. A lorry whose
 * lamps, doors and load each came into view on their own started that wait
 * again every time. So its parts all go over together with the first picture,
 * and from then on are left out of view like anything else.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type * as THREE from 'three';

export interface FirstDrawing {
  /** Whether a part that is still in the scene has not been drawn yet. */
  readonly waiting: () => boolean;
  /** Puts back whatever has not been drawn. */
  readonly stop: () => void;
}

export function drawOnceAnywhere(root: THREE.Object3D): FirstDrawing {
  const left: { mesh: THREE.Mesh; done: () => void }[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    // A part that is always drawn, or has a hook of its own, is left as it is.
    if (!mesh.isMesh || !mesh.frustumCulled || Object.hasOwn(mesh, 'onAfterRender')) return;
    const part = {
      mesh,
      done: () => {
        const at = left.indexOf(part);
        if (at < 0) return;
        left.splice(at, 1);
        mesh.frustumCulled = true;
        if (mesh.onAfterRender === part.done) Reflect.deleteProperty(mesh, 'onAfterRender');
      },
    };
    left.push(part);
    mesh.frustumCulled = false;
    mesh.onAfterRender = part.done;
  });
  return {
    waiting: () => {
      // A part that was replaced before it was ever drawn is waited for no longer.
      while (left.length > 0 && !left[left.length - 1].mesh.parent) left[left.length - 1].done();
      return left.length > 0;
    },
    stop: () => {
      while (left.length > 0) left[left.length - 1].done();
    },
  };
}

/**
 * The same for a mounted group. `waiting.current` is true until every part has
 * been drawn: until then a part that is normally hidden should be left visible.
 */
export function useDrawnFromTheStart(
  root: RefObject<THREE.Object3D | null>,
  on = true
): { readonly current: boolean } {
  const drawing = useRef<FirstDrawing>(null);
  const waiting = useRef({
    get current() {
      return on && (drawing.current?.waiting() ?? true);
    },
  });
  useLayoutEffect(() => {
    if (!on || !root.current) return;
    const made = drawOnceAnywhere(root.current);
    drawing.current = made;
    return () => {
      made.stop();
    };
  }, [on, root]);
  return waiting.current;
}
