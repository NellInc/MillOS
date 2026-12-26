import React from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, Factory } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useT } from '../../i18n';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useUIStore } from '../../stores/uiStore';
import { focusDockItem } from '../ui-new/dock/focusDockItem';
import { holdBackground } from './coverBackground';
import { rotateDeviceOverlayMessages } from './RotateDeviceOverlay.messages';

interface RotateDeviceOverlayProps {
  /** The device is a phone or small tablet held upright. */
  visible: boolean;
}

/**
 * The cover a phone held upright meets, in two forms. The first asks for
 * landscape and lets the player carry on upright, which this device then
 * remembers. Upright play is the overview camera only, so the second meets
 * anyone on foot or at a forklift's wheel: turning the phone goes on with the
 * walk, and its button goes back to the overview.
 * Working if one press passes the first for good, and asking to walk upright
 * always shows the second with its way out.
 */
export const RotateDeviceOverlay: React.FC<RotateDeviceOverlayProps> = ({ visible }) => {
  const walking = useUIStore((s) => s.fpsMode);
  const playUpright = useUIStore((s) => s.playUpright);
  if (!visible || (playUpright && !walking)) return null;
  return createPortal(<RotateDeviceCover walking={walking} />, document.body);
};

const RotateDeviceCover: React.FC<{ walking: boolean }> = ({ walking }) => {
  const t = useT(rotateDeviceOverlayMessages);
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const passedRef = React.useRef(false);
  // Either form's button plays on upright from the overview.
  const playOn = () => {
    passedRef.current = true;
    const ui = useUIStore.getState();
    ui.setPlayUpright(true);
    if (ui.fpsMode) ui.setFpsMode(false);
  };
  // The walk was asked for, so Escape takes it back. The first cover asks for a
  // choice that is remembered, and Escape does not make it.
  useFocusTrap(overlayRef as React.RefObject<HTMLElement>, true, () => {
    if (walking) playOn();
  });
  // After the trap has noted where focus was; undone (a layout cleanup) before
  // the trap puts it back, as an inert control cannot take focus.
  const releaseBackground = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    if (overlayRef.current) releaseBackground.current = holdBackground(overlayRef.current);
  }, []);
  React.useLayoutEffect(
    () => () => {
      releaseBackground.current?.();
      releaseBackground.current = null;
    },
    []
  );
  // The button leaves with the cover. With nothing to go back to, focus would
  // fall to the page, where the next Space is the forklift stop.
  React.useEffect(
    () => () => {
      const active = document.activeElement;
      if (passedRef.current && (!active || active === document.body)) focusDockItem('overview');
    },
    []
  );
  // The cover hides the whole plant, so the shift clock waits with the player.
  // Working if orders cannot go late behind it, passing it or turning the phone
  // resumes the pace the player had, and another holder's hold is left alone.
  React.useEffect(() => {
    useGameSimulationStore.getState().holdClock('orientation');
    return () => {
      useGameSimulationStore.getState().releaseClock('orientation');
    };
  }, []);

  return (
    <div
      ref={overlayRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-device-title"
      className="fixed inset-0 z-[2000] bg-slate-950 flex flex-col items-center justify-center"
      style={{
        padding:
          'max(32px, env(safe-area-inset-top)) max(32px, env(safe-area-inset-right)) max(32px, env(safe-area-inset-bottom)) max(32px, env(safe-area-inset-left))',
      }}
    >
      {/* Animated rotating phone icon */}
      <div className="relative mb-8" aria-hidden="true">
        <div className="w-24 h-36 border-4 border-cyan-400 rounded-2xl relative">
          {/* Phone notch */}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 w-8 h-1 bg-cyan-400 rounded-full" />
          {/* Screen content indicator */}
          <div className="absolute inset-4 top-6 bg-cyan-400/20 rounded-lg" />
        </div>
        {/* Rotation arrow */}
        <div className="absolute -right-8 top-1/2 -translate-y-1/2 text-cyan-400">
          <RotateCcw
            className="w-8 h-8"
            style={{ transform: 'rotate(-90deg)' }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Text prompt */}
      <h2 id="rotate-device-title" className="text-2xl font-bold text-white mb-6 text-center">
        {t(walking ? 'walkTitle' : 'title')}
      </h2>
      <button
        type="button"
        onClick={playOn}
        className="min-h-11 rounded-xl border border-cyan-300/40 bg-cyan-950 px-5 py-2.5 text-base font-semibold text-cyan-50 transition-colors motion-reduce:transition-none hover:bg-cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {t(walking ? 'backToOverview' : 'continueUpright')}
      </button>

      {/* Mill branding */}
      <div
        className="absolute text-slate-300 text-sm flex items-center gap-2"
        style={{ bottom: 'max(32px, env(safe-area-inset-bottom))' }}
      >
        <Factory className="w-4 h-4" aria-hidden="true" />
        <span>{t('branding')}</span>
      </div>
    </div>
  );
};
