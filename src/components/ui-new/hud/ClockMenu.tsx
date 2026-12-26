import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, FastForward, Pause, Play } from 'lucide-react';
import { useT } from '../../../i18n';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import {
  formatPaceRatio,
  PACE_GAME_SPEEDS,
  STANDARD_GAME_SPEED,
  type PaceGameSpeed,
} from '../../../simulation/pace';
import { paceMessages } from '../../../simulation/pace.messages';
import {
  selectChosenPace,
  selectPaceUnderPause,
  useGameSimulationStore,
} from '../../../stores/gameSimulationStore';
import { recordOperatorAction } from '../../../stores/operationsCampaignStore';
import { PaceHoldNote } from '../onboarding/PlayableShift';
import { clockMenuMessages } from './ClockMenu.messages';
import { PlayRhythmChoices } from './PlayRhythmChoices';

const MARGIN = 16;
const WIDTH = 288;

/**
 * The plant clock as the pace control: a press opens the five paces and the
 * three choices that go with them (PlayRhythmChoices). The menu is drawn in
 * document.body, because the bar cuts off what overflows it at 1280 px.
 * On a phone the button is the reason the clock is held, while it is held.
 * Working if, with no panel open, one press on the clock and one on a pace
 * changes the pace in both layouts, and a feature's hold still refuses and
 * is named.
 */
export const ClockMenu: React.FC<{
  clockTime: string;
  compact: boolean;
  /** The held-clock chip (StatusHUD), beside the time or, on a phone, in its place. */
  holdChip: React.ReactNode;
}> = ({ clockTime, compact, holdChip }) => {
  const t = useT(clockMenuMessages);
  const pace = useT(paceMessages);
  const gameSpeed = useGameSimulationStore((state) => state.gameSpeed);
  const chosen = useGameSimulationStore(selectChosenPace);
  const choosePace = useGameSimulationStore((state) => state.choosePace);
  const [open, setOpen] = useState(false);
  const [refusal, setRefusal] = useState(0);
  const [place, setPlace] = useState({ left: MARGIN, top: 56 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((giveFocusBack: boolean) => {
    setOpen(false);
    setRefusal(0);
    if (giveFocusBack) buttonRef.current?.focus();
  }, []);
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];

  // Under the clock and inside the window, wherever the bar has been dragged.
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const anchor = buttonRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!anchor || !menu) return;
      setPlace({
        left: Math.max(
          MARGIN,
          Math.min(anchor.right - menu.width, window.innerWidth - menu.width - MARGIN)
        ),
        top: Math.max(
          MARGIN,
          Math.min(anchor.bottom + 8, window.innerHeight - menu.height - MARGIN)
        ),
      });
    };
    reposition();
    window.addEventListener('resize', reposition);
    return () => window.removeEventListener('resize', reposition);
  }, [open, refusal]);

  // A menu takes focus as it opens: the pace now chosen, else the first.
  useLayoutEffect(() => {
    if (!open) return;
    const buttons = items();
    (buttons.find((item) => item.getAttribute('aria-checked') === 'true') ?? buttons[0])?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: Event) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    // Captured, as the bell's is, so the panel behind keeps its own Escape. A
    // modal opened over the menu owns this one.
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onEscape, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [open, close]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    // Tab leaves a menu: focus goes back to the clock, and Tab moves on from there.
    if (event.key === 'Tab') return close(true);
    const buttons = items();
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const to =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? (at + 1) % buttons.length
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? (at <= 0 ? buttons.length : at) - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    // The same keys move the camera.
    event.stopPropagation();
    buttons[to]?.focus();
  };

  const choose = (value: PaceGameSpeed) => {
    // The rule of every pace control: a new running pace is the player's
    // decision, a pause is not, and a feature's hold refuses and is named (D21).
    const before = selectPaceUnderPause(useGameSimulationStore.getState());
    if (choosePace(value) !== null) {
      setRefusal((count) => count + 1);
      return;
    }
    if (value > 0 && value !== before) recordOperatorAction({ kind: 'pace', gameSpeed: value });
    close(true);
  };

  const benchmark = isBenchmarkRuntime();
  const running = gameSpeed > 0;
  const showsTime = !compact || !holdChip;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-testid="hud-clock"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('clockLabel', {
          time: clockTime,
          pace: running ? formatPaceRatio(gameSpeed) : t('paused'),
        })}
        onClick={() => (open ? close(true) : setOpen(true))}
        className={`flex shrink-0 cursor-pointer items-center gap-1.5 font-mono tabular-nums tracking-tight font-semibold text-slate-100 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          compact
            ? `pointer-events-auto min-h-11 min-w-11 justify-center rounded-md text-[0.8125rem] ${showsTime ? 'millos-glass px-3' : ''}`
            : 'min-h-7 rounded-md border border-cyan-200/12 bg-[#040e17]/70 px-2 text-[0.8125rem] hover:border-cyan-200/40'
        }`}
      >
        {showsTime && <time>{clockTime}</time>}
        {showsTime && running && gameSpeed !== STANDARD_GAME_SPEED && !benchmark && (
          <span className="text-cyan-200">{formatPaceRatio(gameSpeed)}</span>
        )}
        {compact && holdChip}
        {!compact && !benchmark && (
          <ChevronDown size={12} className="text-slate-300" aria-hidden="true" />
        )}
      </button>
      {!compact && holdChip}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            onKeyDown={onKeyDown}
            style={{
              left: place.left,
              top: place.top,
              width: `min(${WIDTH}px, calc(100vw - ${2 * MARGIN}px))`,
              maxHeight: `calc(100dvh - ${2 * MARGIN}px)`,
            }}
            // Opaque, for the bell list's reason. One layer above the PA caption
            // (z-[60]): with a long chip on a 1280 px bar the menu opens at mid
            // screen, and a line spoken then lay over its last two choices.
            className="pointer-events-auto fixed z-[61] overflow-y-auto overscroll-contain rounded-xl border border-cyan-200/20 bg-slate-950 p-2 shadow-2xl"
          >
            <div role="menu" aria-label={t('menuLabel')}>
              <div className="flex gap-1" role="group" aria-label={pace('paceTitle')}>
                {PACE_GAME_SPEEDS.map((value) => {
                  const Icon =
                    value === 0 ? Pause : value > STANDARD_GAME_SPEED ? FastForward : Play;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={chosen === value}
                      aria-label={pace(`pace${value}`)}
                      tabIndex={-1}
                      onClick={() => choose(value)}
                      className={`flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-lg text-xs font-bold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        chosen === value
                          ? 'bg-orange-800 text-white'
                          : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {value > 0 && (
                        <span aria-hidden="true">
                          {value === 15 ? '1/2x' : formatPaceRatio(value)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <PlayRhythmChoices inMenu onRefused={() => setRefusal((count) => count + 1)} />
            </div>
            <PaceHoldNote refusal={refusal} />
          </div>,
          document.body
        )}
    </>
  );
};
