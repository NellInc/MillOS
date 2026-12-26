import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three-stdlib';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import { showHour } from '../../runtime/openingHour';
import { useUIStore } from '../../stores/uiStore';
import { getStartupSnapshot } from '../../utils/startupReadiness';
import {
  endOpening,
  FILM_SECONDS,
  frameOpening,
  showFilmHour,
  STILL_SECONDS,
  useOpeningFilm,
} from './openingScene';
import { openingFilmMessages } from './OpeningFilm.messages';
import { dissolveView } from './viewDissolve';

/** The working view needs a moment in its own light before it shows: a third of a day has passed. */
const MELT = { hold: 0.7, seconds: 0.9 };
const SKIPPED = { hold: 0.45, seconds: 0.35 };

/**
 * Drawn behind the cover before the wheat is, at the plant's own hour: the view
 * the film melts into, and the silos, where the guide goes next. Otherwise both
 * hand the card half the valley in the middle of the melt, which stalls it.
 */
const FIRST = [SITE_LAYOUT.cameras.overview, SITE_LAYOUT.cameras.silos] as const;
/** Frames before a view is asked whether it holds steady: the answer is a frame or two old. */
const LOOK = 10;

function stand(camera: PerspectiveCamera, view: (typeof FIRST)[number]): void {
  camera.position.fromArray(view.position);
  camera.lookAt(view.target[0], view.target[1], view.target[2]);
  camera.fov = view.fov;
  camera.updateProjectionMatrix();
}

const over = (): void => {
  if (useOpeningFilm.getState().stage === 'playing') useOpeningFilm.setState({ stage: 'melting' });
};

/** Plays the opening film (art entry F1) inside the Canvas, while there is one. */
export function OpeningFilm({ controls }: { controls: RefObject<OrbitControls | null> }): null {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const still = useReducedMotion();
  const at = useRef(0);
  const stands = useRef(false);
  const slow = useRef(false);
  const drawn = useRef({ views: 0, frames: 0 });
  /** When the melt into the working view is over, on the film's clock. Null while the film runs. */
  const melted = useRef<number | null>(null);
  // A scene that stops in the middle of the film must not leave the page behind its curtain.
  useEffect(
    () => () => {
      if (useOpeningFilm.getState().stage !== 'waiting') endOpening();
    },
    []
  );

  // After the orbit controls and before anything that follows the camera.
  useFrame((_, delta) => {
    const { stage } = useOpeningFilm.getState();
    const { ready, opened, prepared, settleFrames } = getStartupSnapshot();
    if (!(camera instanceof PerspectiveCamera) || stage === 'off') return;
    // Someone who starts on foot is at the mill already.
    if (useUIStore.getState().fpsMode) {
      if (!ready && !opened) return;
      endOpening();
      return;
    }
    // A stalled frame counts for a tenth of a second, so it cannot swallow the film or the melt.
    if (stage !== 'waiting') at.current += Math.min(delta, stands.current ? 1 : 0.1);
    if (melted.current !== null) {
      if (at.current >= melted.current) endOpening();
      return;
    }
    const first = drawn.current;
    if (stage === 'waiting' && first.views < FIRST.length && !ready && !opened) {
      first.frames += 1;
      if (first.frames > LOOK && (prepared || settleFrames > 0)) {
        first.views += 1;
        first.frames = 0;
      }
      if (first.views < FIRST.length) {
        stand(camera, FIRST[first.views]);
        return;
      }
    }
    if (stage === 'waiting' && (ready || opened)) {
      // A machine that opened before it was ready is too slow for a moving picture.
      slow.current = !ready;
      stands.current = still || !ready;
      useOpeningFilm.setState({ stage: 'playing' });
    }
    const length = stands.current ? STILL_SECONDS : FILM_SECONDS;
    frameOpening(camera, stands.current ? 0 : at.current);
    showFilmHour(at.current);
    const ended = at.current >= length;
    if (!ended && stage !== 'melting') return;
    const arrive = () => {
      showHour(null);
      stand(camera, SITE_LAYOUT.cameras.overview);
      controls.current?.target.fromArray(SITE_LAYOUT.cameras.overview.target);
    };
    // Whoever skips on a machine this slow would wait many seconds for the melt's few frames.
    if (!ended && slow.current) {
      arrive();
      endOpening();
      return;
    }
    if (ended) over();
    const { hold, seconds } = ended ? MELT : SKIPPED;
    melted.current = Infinity;
    dissolveView(
      gl,
      () => at.current,
      () => {
        arrive();
        melted.current = at.current + hold + seconds;
      },
      seconds,
      hold
    );
  }, -0.5);
  return null;
}

const HELD = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn']);

/**
 * Any key or click ends the film. Neither reaches the game underneath, where
 * Escape would dismiss the guide and a letter would open a panel, so
 * `onGesture` passes on the one thing a first gesture is for: the sound.
 */
export function OpeningSkip({ onGesture }: { onGesture: () => void }) {
  const t = useT(openingFilmMessages);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (useOpeningFilm.getState().stage === 'waiting') return;
      if (HELD.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      over();
      onGesture();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onGesture]);
  return (
    <button
      type="button"
      aria-label={t('skip')}
      tabIndex={-1}
      className="absolute inset-0 z-10 cursor-default"
      onClick={over}
      onWheel={over}
    />
  );
}
