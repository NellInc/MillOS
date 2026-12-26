import { useEffect, useRef, useState } from 'react';
import { Focus, LogOut, Pause, Play, RotateCcw } from 'lucide-react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useT, formatFixed, getLocale } from '../../../i18n';
import { getRuntimeMode } from '../../../runtime/runtimeMode';
import { sampleAtmosphere } from '../../../simulation/atmosphere';
import type { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { riversideMessages } from './Riverside.messages';
import { createJourney, duration } from './journey';
import './Riverside.css';

function stamp(time: number) {
  return (
    formatFixed(Math.floor(time / 60)) + ':' + formatFixed(Math.floor(time % 60)).padStart(2, '0')
  );
}

// A downloaded screening has no simulation. Sample the local hour once
// on boarding so seeking and replaying always restore the same lighting.
function localHour() {
  const local = new Date();
  return local.getHours() + local.getMinutes() / 60;
}

function returnToMill() {
  const url = new URL(window.location.href);
  // The downloaded player has no local simulation to return to.
  if (url.protocol === 'file:') {
    window.location.assign(`https://www.millos.net/?lang=${getLocale()}`);
    return;
  }
  url.searchParams.delete('journey');
  window.location.assign(url);
}

export default function Riverside({
  onLeave = returnToMill,
  simulation,
}: {
  onLeave?: () => void;
  simulation?: typeof useGameSimulationStore;
}) {
  const t = useT(riversideMessages);
  const reduced = useReducedMotion();
  const [startPaused] = useState(reduced);
  const [paused, setPaused] = useState(startPaused);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [looking, setLooking] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLOutputElement>(null);
  const hosted = window.location.protocol !== 'file:';
  const controls = useRef<{
    play: () => void;
    seek: (time: number) => void;
    pause: () => void;
    reset: () => void;
  } | null>(null);

  useEffect(() => {
    if (reduced) controls.current?.pause();
  }, [reduced]);
  useEffect(() => {
    const screen = canvas.current!,
      range = slider.current!,
      timeLabel = clock.current!;
    const shell = screen.parentElement!;
    let tour: ReturnType<typeof createJourney>;
    // Only standalone screenings allow a time/weather preview. Boarding
    // always reads the mill, even if the page has preview parameters.
    const preview = onLeave === returnToMill ? new URLSearchParams(location.search) : null;
    const mode = getRuntimeMode();
    const departure = simulation?.getState();
    const sky = sampleAtmosphere(
      departure?.gameDay ?? 0,
      preview?.has('time') ? mode.gameTime : (departure?.gameTime ?? localHour()),
      preview?.has('weather') ? mode.weather : (departure?.weather ?? 'clear')
    );
    try {
      tour = createJourney(screen, sky);
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    let time = 0,
      previous = 0,
      raf = 0,
      fade = 0;
    let playing = !startPaused,
      yaw = 0,
      pitch = 0;
    let drag: { id: number; x: number; y: number; turn: number; tilt: number } | undefined;
    function draw() {
      tour.render(time, yaw, pitch, playing);
      range.value = String(time);
      const stampNow = stamp(time);
      if (timeLabel.value !== stampNow) timeLabel.value = stampNow;
    }
    function wake() {
      clearTimeout(fade);
      shell.classList.remove('quiet');
      if (playing) fade = window.setTimeout(() => shell.classList.add('quiet'), 2400);
    }
    function pause() {
      playing = false;
      cancelAnimationFrame(raf);
      setPaused(true);
      wake();
    }
    function tick(now: number) {
      if (!playing) return;
      // The first frame (including shader compilation) consumes no journey time.
      if (previous) time = Math.min(duration, time + Math.min(0.125, (now - previous) / 1000));
      previous = now;
      if (time >= duration) {
        pause();
        setEnded(true);
      }
      draw();
      if (playing) raf = requestAnimationFrame(tick);
    }
    function reset() {
      yaw = pitch = 0;
      setLooking(false);
      draw();
    }
    function seek(value: number) {
      pause();
      time = Math.min(duration, Math.max(0, value));
      setEnded(time >= duration);
      reset();
    }
    function toggle() {
      if (playing) {
        pause();
        return;
      }
      if (time >= duration) time = 0;
      reset();
      previous = 0;
      playing = true;
      setPaused(false);
      setEnded(false);
      wake();
      raf = requestAnimationFrame(tick);
    }
    controls.current = { play: toggle, seek, pause, reset };
    function resize() {
      const scale = Math.min(window.devicePixelRatio, 1600 / Math.max(1, screen.clientWidth));
      tour.resize(
        Math.max(2, Math.round(screen.clientWidth * scale)),
        Math.max(2, Math.round(screen.clientHeight * scale))
      );
      draw();
    }
    function keys(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (yaw || pitch) reset();
        else if (hosted) onLeave();
      }
      if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) toggle();
      }
      if (event.target !== range && ['ArrowLeft', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
        seek(time + (event.code === 'ArrowLeft' ? -2 : 2));
      }
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary) return;
      screen.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: yaw, tilt: pitch };
    }
    function move(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) < 4) return;
      if (playing) pause();
      setLooking(true);
      yaw = drag.turn + (dx * 3.2) / screen.clientWidth;
      pitch = Math.min(0.93, Math.max(-0.93, drag.tilt + (dy * 2.15) / screen.clientHeight));
      draw();
    }
    function up(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      if (e.type === 'pointerup' && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)
        toggle();
      drag = undefined;
    }
    function hidden() {
      if (document.hidden) pause();
    }
    function lost() {
      pause();
      setFailed(true);
    }
    screen.addEventListener('pointerdown', down);
    screen.addEventListener('pointermove', move);
    screen.addEventListener('pointerup', up);
    screen.addEventListener('pointercancel', up);
    screen.addEventListener('webglcontextlost', lost);
    shell.addEventListener('pointermove', wake);
    document.addEventListener('keydown', keys);
    document.addEventListener('visibilitychange', hidden);
    const observer = new ResizeObserver(resize);
    observer.observe(screen);
    resize();
    // The tour holds the shift. An explicit change to the simulation can
    // still relight a paused frame without rewinding the shot or the gaze.
    const unsubscribe =
      !preview &&
      simulation?.subscribe((next, last) => {
        if (
          next.gameTime === last.gameTime &&
          next.gameDay === last.gameDay &&
          next.weather === last.weather
        )
          return;
        tour.relight(sampleAtmosphere(next.gameDay, next.gameTime, next.weather));
        if (!playing) draw();
      });
    wake();
    setReady(true);
    if (shell.closest('dialog')) shell.focus({ preventScroll: true });
    if (playing) raf = requestAnimationFrame(tick);
    return () => {
      if (unsubscribe) unsubscribe();
      controls.current = null;
      cancelAnimationFrame(raf);
      clearTimeout(fade);
      observer.disconnect();
      screen.removeEventListener('pointerdown', down);
      screen.removeEventListener('pointermove', move);
      screen.removeEventListener('pointerup', up);
      screen.removeEventListener('pointercancel', up);
      screen.removeEventListener('webglcontextlost', lost);
      shell.removeEventListener('pointermove', wake);
      document.removeEventListener('keydown', keys);
      document.removeEventListener('visibilitychange', hidden);
      tour.dispose();
    };
  }, [hosted, onLeave, simulation, startPaused]);

  const playLabel = t(ended ? 'replay' : paused ? 'play' : 'pause');
  return (
    <main className="riverside" tabIndex={-1} aria-label={t('title')}>
      <canvas ref={canvas} aria-label={t('canvas')} />
      {(!ready || failed) && <p role="status">{t(failed ? 'problem' : 'loading')}</p>}
      <button
        type="button"
        className="return"
        title={t(hosted ? 'mill' : 'online')}
        onClick={onLeave}
      >
        <LogOut aria-hidden="true" />
        {t('back')}
      </button>
      <section className="controls" aria-label={t('title')} hidden={!ready || failed}>
        <div className="caption">
          <strong>{t('title')}</strong>
          <span>{t('look')}</span>
        </div>
        <div className="transport">
          <button onClick={() => controls.current?.play()} title={playLabel} aria-label={playLabel}>
            {ended ? <RotateCcw /> : paused ? <Play /> : <Pause />}
          </button>
          <output aria-live="off" ref={clock}>
            {stamp(0)}
          </output>
          <input
            ref={slider}
            type="range"
            min={0}
            max={duration}
            step=".05"
            defaultValue="0"
            aria-label={t('seek')}
            onChange={(e) => controls.current?.seek(e.currentTarget.valueAsNumber)}
          />
          <span>{stamp(duration)}</span>
          {looking && (
            <button
              title={t('reset')}
              aria-label={t('reset')}
              onClick={() => controls.current?.reset()}
            >
              <Focus />
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
