import { useEffect, useRef, type RefObject } from 'react';
import { create } from 'zustand';
import { useWindmillLearningStore } from '../stores/windmillLearningStore';
import { useProcessInspectionStore } from '../stores/processInspectionStore';
import { useUIStore } from '../stores/uiStore';

export const WATCH_STATIONS = ['milling', 'sifting', 'packing', 'silos'] as const;
export const useRoomConsole = create<{
  open: boolean;
  tagIds?: readonly string[];
  instrumentOrigin?: 'mill' | 'room' | 'other';
  shiftEvidence?: {
    kind: 'sample' | 'investigate' | 'handover';
    session: string;
    tagId: string;
    timestamp: number;
  };
  // One instrument reading travels with the operator between walk-up screens.
  // It is session-local and never part of a saved game.
  floorSample?: { session: string; tagId: string; unit: string; value: number; timestamp: number };
  camera?: (typeof WATCH_STATIONS)[number];
}>(() => ({
  open: false,
}));
// The dining car borrows the same pointer handoff as a lesson. It has its
// own dialog, so it must not become a subject in the lesson card.
export const useDiningCarOpen = create<boolean>(() => false);
export const inspectingOnFoot = () =>
  useDiningCarOpen.getState() ||
  useRoomConsole.getState().open ||
  useProcessInspectionStore.getState().fromWalk ||
  useWindmillLearningStore.getState().fromWalk;

export function useWalkSubject() {
  const windmill = useWindmillLearningStore((s) => s.fromWalk);
  const subject = useProcessInspectionStore((s) => (s.fromWalk ? s.active : null));
  const consoleOpen = useRoomConsole((s) => s.open);
  if (consoleOpen) return 'controlRoom' as const;
  return windmill ? ('windmill' as const) : subject;
}

export function closeWalkSubject(subject: NonNullable<ReturnType<typeof useWalkSubject>>) {
  if (subject === 'controlRoom')
    useRoomConsole.setState({
      open: false,
      tagIds: undefined,
      camera: undefined,
      instrumentOrigin: undefined,
    });
  else if (subject === 'windmill') {
    const windmill = useWindmillLearningStore.getState();
    if (windmill.fromWalk) windmill.close();
  } else {
    const lesson = useProcessInspectionStore.getState();
    if (lesson.fromWalk && lesson.active === subject) lesson.close();
  }
}

export const lessonOpen = () =>
  useDiningCarOpen.getState() ||
  useRoomConsole.getState().open ||
  useWindmillLearningStore.getState().open ||
  useProcessInspectionStore.getState().active !== null;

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
    const offCarriage = useDiningCarOpen.subscribe(onChange);
    const offConsole = useRoomConsole.subscribe(onChange);
    const offInspection = useProcessInspectionStore.subscribe(onChange);
    document.addEventListener('pointerlockerror', refused);
    return () => {
      attempt++;
      clearTimeout(pending);
      offWindmill();
      offCarriage();
      offInspection();
      offConsole();
      document.removeEventListener('pointerlockerror', refused);
    };
  }, [canvas, clearInput, locked]);
  return released;
}
