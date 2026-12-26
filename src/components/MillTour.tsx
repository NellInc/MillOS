import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { PerspectiveCamera } from 'three';
import { useT } from '../i18n';
import { millTourMessages } from './MillTour.messages';
import { cueMillShot, exposeMillShot, MILL_SHOTS, SHOT_SECONDS, useMillTour } from './millTourPath';

export function MillTourCamera() {
  const camera = useThree((s) => s.camera);
  const clock = useRef(0);
  const shot = useMillTour((s) => s.shot);
  const start = useMillTour((s) => s.start);
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const position = camera.position.clone();
    const rotation = camera.quaternion.clone();
    const fov = camera.fov;
    return () => {
      camera.position.copy(position);
      camera.quaternion.copy(rotation);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
  }, [camera]);
  useLayoutEffect(() => {
    clock.current = start;
  }, [shot, start]);
  useFrame((_, delta) => {
    if (!(camera instanceof PerspectiveCamera) || shot < 0) return;
    const { playing } = useMillTour.getState();
    if (playing) clock.current += Math.min(delta, 0.1);
    if (playing && clock.current >= SHOT_SECONDS) {
      cueMillShot(shot + 1, true, clock.current - SHOT_SECONDS);
      return;
    }
    exposeMillShot(camera, shot, clock.current, playing);
  }, -0.5);
  return null;
}

const button =
  'inline-flex h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-amber-300';

export function MillTourControls() {
  const t = useT(millTourMessages);
  const dialog = useRef<HTMLDialogElement>(null);
  const { shot, playing } = useMillTour();
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  const step = (by: number) =>
    cueMillShot((shot + by + MILL_SHOTS.length) % MILL_SHOTS.length, playing);
  const end = () => cueMillShot(-1, false);
  if (shot < 0) return null;
  return (
    <dialog
      ref={dialog}
      aria-label={t('tour')}
      className="fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none bg-transparent p-0 text-white backdrop:bg-transparent"
      onCancel={end}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'ArrowLeft') step(-1);
        if (e.key === 'ArrowRight') step(1);
      }}
    >
      <div className="absolute inset-x-2 bottom-[max(1rem,env(safe-area-inset-bottom))] mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-white/20 bg-slate-950/95 p-1 shadow-lg">
        <span
          aria-live="polite"
          className="w-full px-3 py-1 text-center text-sm text-amber-100 sm:w-auto"
        >
          {t(MILL_SHOTS[shot].name)}
        </span>
        <button type="button" className={button} aria-label={t('back')} onClick={() => step(-1)}>
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className={button}
          aria-label={t(playing ? 'pause' : 'play')}
          onClick={() => useMillTour.setState({ playing: !playing })}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button type="button" className={button} aria-label={t('next')} onClick={() => step(1)}>
          <ChevronRight size={18} />
        </button>
        <button type="button" className={button + ' gap-1 px-2 text-sm'} onClick={end}>
          <X size={15} />
          {t('end')}
        </button>
      </div>
    </dialog>
  );
}
