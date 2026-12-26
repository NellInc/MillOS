import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { Euler, type Camera } from 'three';
import { useUIStore } from '../stores/uiStore';
import { clampNavigationDelta, isNavigationBlockedTarget } from '../utils/cameraNavigation';
import { isKeyboardlessTouch } from '../utils/keyboardlessTouch';
import { lookPitchScale, lookYawScale } from '../stores/lookSettings';
import { isClaimingMouse } from './walkMouse';

/**
 * Input ownership lasts for one walk. Swapping controllers at a responsive
 * breakpoint resets the lift, drops a held load and spawns the visitor again.
 * A large tablet can keep the wide dock and still needs a way to move.
 */
export function useWalkingTouch(
  walking: boolean,
  { isMobile, isTouchDevice }: { isMobile: boolean; isTouchDevice: boolean }
) {
  const [held, setHeld] = useState<boolean | null>(null);
  const touch =
    isMobile ||
    (walking &&
      isKeyboardlessTouch(isTouchDevice) &&
      window.matchMedia('(pointer: coarse)').matches);
  useLayoutEffect(() => {
    setHeld((current) => (walking ? (current ?? touch) : null));
  }, [walking, touch]);
  return walking ? (held ?? touch) : isMobile;
}

const look = new Euler(0, 0, 0, 'YXZ');
const pitchLimit = Math.PI / 2 - 0.01;

/** Turn the view by an input, at the player's look speed and their way up (lookSettings). */
export function turnView(camera: Camera, dx: number, dy: number, limit = pitchLimit) {
  // Start at the current heading, including any turn the vehicle just made.
  look.setFromQuaternion(camera.quaternion);
  look.y -= dx * lookYawScale();
  look.x = Math.max(-limit, Math.min(limit, look.x - dy * lookPitchScale()));
  camera.quaternion.setFromEuler(look);
}

/** Arrow keys aim independently of WASD, even without a pointing device. */
export function stepArrowLook(camera: Camera, keys: ReadonlySet<string>, delta: number) {
  const x = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
  const y = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
  if (!x && !y) return;
  const angle = clampNavigationDelta(delta) * 1.8;
  turnView(camera, x * angle, y * angle);
}

/** Radians per pixel at speed 1, as three's pointer-lock control has it. */
const RADIANS_PER_PIXEL = 0.002;

/**
 * Look with the captured mouse. The library's own handler offers no inversion,
 * so it is given speed 0 and keeps only the lock; the limits on looking up and
 * down are its own.
 */
export function useCapturedLook(camera: Camera, locked: RefObject<boolean>, sensitivity: number) {
  useEffect(() => {
    const scale = RADIANS_PER_PIXEL * sensitivity;
    const onMove = (event: MouseEvent) => {
      if (!locked.current) return;
      turnView(camera, (event.movementX || 0) * scale, (event.movementY || 0) * scale, Math.PI / 2);
    };
    document.addEventListener('mousemove', onMove);
    return () => document.removeEventListener('mousemove', onMove);
  }, [camera, locked, sensitivity]);
}

/** An ordinary canvas drag, never a synthetic pointer lock. HUD controls stay clickable. */
export function useDragLook(
  canvas: HTMLCanvasElement,
  camera: Camera,
  sensitivity: number,
  interact: () => boolean,
  clearInput: () => void,
  suspended?: () => boolean
) {
  const enabled = useUIStore((s) => s.fpsDragLook);
  // Help and text fields take focus inside the window. Neither pointer
  // lock nor a held key guarantees a blur or keyup when they open.
  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      if (isNavigationBlockedTarget(event.target)) clearInput();
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, [clearInput]);
  useEffect(() => {
    if (!enabled) return;
    let id: number | null = null;
    let x = 0;
    let y = 0;
    let dragged = false;
    const oldTouch = canvas.style.touchAction;
    const oldCursor = canvas.style.cursor;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';

    const cancel = () => {
      if (id !== null && canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
      id = null;
      canvas.style.cursor = 'grab';
    };
    const down = (event: PointerEvent) => {
      if (
        id !== null ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        suspended?.()
      )
        return;
      event.stopPropagation();
      id = event.pointerId;
      x = event.clientX;
      y = event.clientY;
      dragged = false;
      canvas.setPointerCapture?.(id);
      canvas.style.cursor = 'grabbing';
    };
    const move = (event: PointerEvent) => {
      if (id !== event.pointerId) return;
      event.stopPropagation();
      if (suspended?.()) return cancel();
      const dx = event.clientX - x;
      const dy = event.clientY - y;
      if (!dragged && dx * dx + dy * dy < 16) return;
      dragged = true;
      x = event.clientX;
      y = event.clientY;
      // Match the native controls' radians per CSS pixel.
      turnView(camera, dx * RADIANS_PER_PIXEL * sensitivity, dy * RADIANS_PER_PIXEL * sensitivity);
    };
    const up = (event: PointerEvent) => {
      if (id !== event.pointerId) return;
      move(event);
      if (id === null) return;
      cancel();
      if (!dragged && event.button === 0) interact();
    };
    const lost = (event: PointerEvent) => {
      if (event.pointerId === id) cancel();
    };
    const onFocus = (event: FocusEvent) => {
      if (id !== null && event.target !== canvas) cancel();
    };
    // R3F also handles scene clicks. A drag must never ring the bell, nor
    // should a stationary click act twice through two different raycasts.
    const consume = (event: MouseEvent) => event.stopImmediatePropagation();
    const releaseLateGrant = () => {
      // A click on the floor asked for this one (walkMouse.ts): keep it.
      if (isClaimingMouse(canvas) || !useUIStore.getState().fpsDragLook) return;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
    releaseLateGrant();
    document.addEventListener('pointerlockchange', releaseLateGrant);
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('pointermove', move, true);
    canvas.addEventListener('pointerup', up, true);
    canvas.addEventListener('pointercancel', lost);
    canvas.addEventListener('lostpointercapture', lost);
    canvas.addEventListener('click', consume, true);
    document.addEventListener('focusin', onFocus);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      cancel();
      canvas.style.touchAction = oldTouch;
      canvas.style.cursor = oldCursor;
      document.removeEventListener('pointerlockchange', releaseLateGrant);
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('pointermove', move, true);
      canvas.removeEventListener('pointerup', up, true);
      canvas.removeEventListener('pointercancel', lost);
      canvas.removeEventListener('lostpointercapture', lost);
      canvas.removeEventListener('click', consume, true);
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [canvas, camera, enabled, interact, sensitivity, suspended]);
  return enabled;
}
