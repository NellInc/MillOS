import { useEffect, useRef, type RefObject } from 'react';
import { useWindmillLearningStore } from '../stores/windmillLearningStore';
import { useProcessInspectionStore } from '../stores/processInspectionStore';
import { useUIStore } from '../stores/uiStore';

export const inspectingOnFoot = () =>
  useProcessInspectionStore.getState().fromWalk || useWindmillLearningStore.getState().fromWalk;

export function useWalkSubject() {
  const windmill = useWindmillLearningStore((s) => s.fromWalk);
  const subject = useProcessInspectionStore((s) => (s.fromWalk ? s.active : null));
  return windmill ? ('windmill' as const) : subject;
}

export function closeWalkSubject(subject: NonNullable<ReturnType<typeof useWalkSubject>>) {
  if (subject === 'windmill') {
    const windmill = useWindmillLearningStore.getState();
    if (windmill.fromWalk) windmill.close();
  } else {
    const lesson = useProcessInspectionStore.getState();
    if (lesson.fromWalk && lesson.active === subject) lesson.close();
  }
}

export const lessonOpen = () =>
  useWindmillLearningStore.getState().open || useProcessInspectionStore.getState().active !== null;

/** Hand the mouse to a lesson without abandoning the visitor's position. */
export function useWalkLesson(
  canvas: HTMLCanvasElement,
  locked: RefObject<boolean>,
  clearInput: () => void
) {
  const released = useRef<true | null>(null);
  useEffect(() => {
    let wasOpen = lessonOpen();
    let attempt = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const refused = () => {
      if (lessonOpen() || !released.current) return;
      clearTimeout(pending);
      released.current = null;
      if (!useUIStore.getState().fpsMode) return;
      // The last answer or Escape might not grant another capture gesture.
      // Keep the same controller, heading and ground height at every lesson.
      locked.current = false;
      useUIStore.setState({ fpsDragLook: true });
    };
    const onChange = () => {
      const open = lessonOpen();
      if (open === wasOpen) return;
      wasOpen = open;
      const id = ++attempt;
      clearTimeout(pending);
      if (open) {
        clearInput();
        if (locked.current && document.pointerLockElement === canvas) {
          released.current = true;
          document.exitPointerLock();
        }
      } else if (released.current && useUIStore.getState().fpsMode) {
        // A fast Escape can beat pointerlockchange. Never wait for a second
        // user gesture behind an already dismissed card.
        if (locked.current) return refused();
        try {
          if (!canvas.requestPointerLock) return refused();
          const request: Promise<void> | void = canvas.requestPointerLock();
          if (released.current) pending = setTimeout(refused, 1600);
          if (request)
            void request.then(
              () => {
                // A late permission grant can outlive both the lesson and
                // the controller. Never release another element's capture.
                const { fpsMode, fpsDragLook } = useUIStore.getState();
                if (
                  (!fpsMode || fpsDragLook || lessonOpen()) &&
                  document.pointerLockElement === canvas
                )
                  document.exitPointerLock();
              },
              () => {
                if (id === attempt) refused();
              }
            );
        } catch {
          refused();
        }
      }
    };
    const offWindmill = useWindmillLearningStore.subscribe(onChange);
    const offInspection = useProcessInspectionStore.subscribe(onChange);
    document.addEventListener('pointerlockerror', refused);
    return () => {
      attempt++;
      clearTimeout(pending);
      offWindmill();
      offInspection();
      document.removeEventListener('pointerlockerror', refused);
    };
  }, [canvas, clearInput, locked]);
  return released;
}
