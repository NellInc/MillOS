import { useT } from '../../i18n';
import { isWorkplaceReplayActive } from '../../simulation/workplaceReplayRuntime';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useUIStore } from '../../stores/uiStore';
import {
  endWalkShift,
  resumeWalkShift,
  startWalkShift,
  useWalkShift,
} from '../../stores/walkShift';
import { miniMapMessages } from './MiniMap.messages';

export function WalkShiftAction() {
  const t = useT(miniMapMessages);
  const parked = useWalkShift((s) => s.parked);
  const active = useWalkShift((s) => s.stage);
  const enter = () => {
    if (isWorkplaceReplayActive() || (!active && !(parked ? resumeWalkShift() : startWalkShift())))
      return;
    window.dispatchEvent(new Event('millos:walk-shift'));
    useMobileControlStore.getState().closeMobilePanel();
    useUIStore.setState({ fpsMode: true, showMiniMap: false });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]')
        ?.focus({ preventScroll: true })
    );
  };
  return (
    <>
      <button
        type="button"
        onClick={enter}
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-cyan-300/30 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/15 focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        {t(parked || active ? 'resume' : 'walk')}
      </button>
      {(parked || active) && (
        <button
          type="button"
          onClick={endWalkShift}
          className="min-h-11 px-2 text-xs text-slate-200 hover:underline"
        >
          {t('endWalkShift')}
        </button>
      )}
    </>
  );
}
