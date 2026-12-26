import React, { useCallback, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  ChevronDown,
  ChevronUp,
  Dog,
  Egg,
  Footprints,
  Forklift,
  Hand,
  LogOut,
  Map as MapIcon,
  ScanSearch,
  TrainFront,
  TriangleAlert,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { DPad } from './DPad';
import { MobilePanel } from './MobilePanel';
import { CameraPresetMenu } from './CameraPresetMenu';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useUIStore } from '../../stores/uiStore';
import {
  FORKLIFT_FLEET_TAGS,
  manualForkliftInput,
  useForkliftDriveStore,
} from '../../stores/forkliftDriveStore';
import { useMobileDetection } from '../../hooks/useMobileDetection';
import { useT } from '../../i18n';
import { mobileControlsOverlayMessages } from './MobileControlsOverlay.messages';
import { miniMapMessages } from '../game/MiniMap.messages';
import {
  boardingRefusalMessages,
  forkliftWorkMessages,
} from '../../stores/forkliftDriveStore.messages';
import { forkliftPromptMessages, interactPromptMessages } from '../FirstPersonController.messages';
import {
  useAimedInteractableStore,
  type WorldInteractPrompt,
} from '../../utils/worldInteractables';
import { activateMobileAim } from './MobileFirstPersonController';

const FORKLIFT_BUTTON = `
  h-12 px-4 rounded-full
  flex items-center gap-2
  text-sm font-medium text-white
  select-none touch-none
  pointer-events-auto
  millos-glass
  border-2 border-cyan-400/70 active:bg-cyan-600/80
  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
`;

/** Hold to move the forks of the forklift being driven. */
const ForkButton: React.FC<{ direction: 1 | -1; label: string }> = ({ direction, label }) => {
  const release = () => {
    if (manualForkliftInput.lift === direction) manualForkliftInput.lift = 0;
  };
  return (
    <button
      type="button"
      className={`
        size-[56px] rounded-full
        flex items-center justify-center
        select-none touch-none
        pointer-events-auto
        millos-glass
        border-2 border-slate-600/50 active:bg-amber-500/80
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
      `}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        manualForkliftInput.lift = direction;
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onBlur={release}
      aria-label={label}
    >
      {direction === 1 ? (
        <ChevronUp className="w-6 h-6 text-amber-400" aria-hidden="true" />
      ) : (
        <ChevronDown className="w-6 h-6 text-amber-400" aria-hidden="true" />
      )}
    </button>
  );
};

const PROMPT_ICONS: Record<WorldInteractPrompt, LucideIcon> = {
  ringBell: Bell,
  greet: Hand,
  windmillLesson: Wind,
  henhouseInspection: Egg,
  controlRoom: ScanSearch,
  inspectMachine: ScanSearch,
  boardTrain: TrainFront,
  incident: TriangleAlert,
  incidentAnswered: TriangleAlert,
  callDog: Dog,
};

/**
 * The pick or drop the driven forklift is lined up for at its station, as E
 * runs it from the cab, and the error line when it was refused.
 */
const ForkliftWorkButton: React.FC = () => {
  const t = useT(forkliftWorkMessages);
  const offer = useForkliftDriveStore((s) => s.workOffer);
  const refusal = useForkliftDriveStore((s) => s.workRefusal);
  if (!offer) return null;
  const Icon = offer === 'pickup' ? ArrowUpFromLine : ArrowDownToLine;
  return (
    <>
      {refusal && (
        <p
          role="alert"
          data-testid="forklift-work-refusal"
          className="rounded-lg bg-red-950/80 px-3 py-1 text-sm text-red-100"
        >
          {t(refusal)}
        </p>
      )}
      <button
        type="button"
        className={FORKLIFT_BUTTON}
        onClick={() => useForkliftDriveStore.getState().requestWork()}
        data-testid="forklift-touch-work"
      >
        <Icon className="w-5 h-5 text-cyan-300" aria-hidden="true" />
        {t(offer)}
      </button>
    </>
  );
};

/**
 * What the view is on (the school bell), as E and a click use it on desktop:
 * a phone has neither. Activated in the tap, so its sound keeps the gesture.
 */
const WorldTouchInteract: React.FC = () => {
  const t = useT(interactPromptMessages);
  const prompt = useAimedInteractableStore((s) => s.prompt);
  const name = useAimedInteractableStore((s) => s.name);
  if (!prompt || !Object.prototype.hasOwnProperty.call(PROMPT_ICONS, prompt)) return null;
  const Icon = PROMPT_ICONS[prompt];
  return (
    <button
      type="button"
      className={FORKLIFT_BUTTON}
      onClick={() => activateMobileAim()}
      data-testid="world-touch-interact"
    >
      <Icon className="w-5 h-5 text-cyan-300" aria-hidden="true" />
      {t(prompt, { name })}
    </button>
  );
};

/** Beside a forklift that will not take the player: why, where Drive would be. */
const BoardingRefusal: React.FC = () => {
  const t = useT(boardingRefusalMessages);
  const id = useForkliftDriveStore((s) => s.refusedId);
  const refusal = useForkliftDriveStore((s) => s.refusal);
  if (!id || !refusal) return null;
  return (
    <p
      role="status"
      data-testid="forklift-boarding-refusal"
      className="max-w-[60vw] rounded-lg bg-slate-900/85 px-3 py-2 text-sm text-white"
    >
      {t(refusal, { tag: FORKLIFT_FLEET_TAGS[id] ?? id })}
    </p>
  );
};

/**
 * Board a forklift in reach, or drive one: phones have no F key or Q/E. The
 * D-pad drives and steers (MobileFirstPersonController); these move the forks
 * and step down.
 */
const ForkliftTouchControls: React.FC = () => {
  const t = useT(forkliftPromptMessages);
  const drivenId = useForkliftDriveStore((s) => s.drivenId);
  const inReachId = useForkliftDriveStore((s) => s.inReachId);
  const panelOpen = useMobileControlStore((s) => s.mobilePanelVisible);

  // Opening a sheet makes these controls inert, so a thumb mid-press may never
  // deliver pointerup/pointercancel: stop the forks when the sheet opens.
  useEffect(() => {
    if (panelOpen) manualForkliftInput.lift = 0;
  }, [panelOpen]);

  // Unmounting or backgrounding mid-press never delivers the release: stop the forks.
  useEffect(() => {
    const release = () => {
      manualForkliftInput.lift = 0;
    };
    const handleVisibility = () => {
      if (document.hidden) release();
    };
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', handleVisibility);
      release();
    };
  }, []);

  // The forks stand beside the two words, not over them: four in a column put
  // "raise" off the top of a sideways phone, about 340 px tall in a browser.
  // Working if all four are on the screen, clear of the view buttons, at 320 px.
  if (drivenId) {
    return (
      <div className="flex flex-row-reverse items-end gap-3">
        <div className="flex flex-col gap-3">
          <ForkButton direction={1} label={t('raiseForks')} />
          <ForkButton direction={-1} label={t('lowerForks')} />
        </div>
        <div className="flex flex-col items-end gap-3">
          <ForkliftWorkButton />
          <button
            type="button"
            className={FORKLIFT_BUTTON}
            onClick={() => useForkliftDriveStore.getState().exit()}
            data-testid="forklift-touch-leave"
          >
            <LogOut className="w-5 h-5 text-cyan-300" aria-hidden="true" />
            {t('leave')}
          </button>
        </div>
      </div>
    );
  }
  if (!inReachId)
    return (
      <>
        <BoardingRefusal />
        <WorldTouchInteract />
      </>
    );
  return (
    <button
      type="button"
      className={FORKLIFT_BUTTON}
      onClick={() => useForkliftDriveStore.getState().board(inReachId)}
      data-testid="forklift-touch-drive"
    >
      <Forklift className="w-5 h-5 text-cyan-300" aria-hidden="true" />
      {t('drive', {
        tag: Object.prototype.hasOwnProperty.call(FORKLIFT_FLEET_TAGS, inReachId)
          ? FORKLIFT_FLEET_TAGS[inReachId]
          : inReachId,
      })}
    </button>
  );
};

/**
 * Sprint button for mobile FPS mode.
 * Hold to sprint, release to walk.
 */
const SprintButton: React.FC = () => {
  const t = useT(mobileControlsOverlayMessages);
  const setIsSprinting = useMobileControlStore((s) => s.setIsSprinting);
  const isSprinting = useMobileControlStore((s) => s.isSprinting);
  const panelOpen = useMobileControlStore((s) => s.mobilePanelVisible);

  // Opening a sheet makes the sprint button inert; release sprint immediately.
  useEffect(() => {
    if (panelOpen && isSprinting) setIsSprinting(false);
  }, [panelOpen, isSprinting, setIsSprinting]);

  // The button unmounts when first-person ends, or the tab backgrounds mid-press,
  // and touchend never arrives. Without this the next walk session stays sprinting.
  useEffect(() => {
    const release = () => setIsSprinting(false);
    const handleVisibility = () => {
      if (document.hidden) release();
    };
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', handleVisibility);
      release();
    };
  }, [setIsSprinting]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsSprinting(true);
      // Haptic feedback
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(20);
      }
    },
    [setIsSprinting]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsSprinting(false);
    },
    [setIsSprinting]
  );

  return (
    <button
      type="button"
      className={`
        size-[56px] rounded-full
        flex items-center justify-center
        transition-all duration-100 motion-reduce:transition-none
        touch-none select-none
        pointer-events-auto
        millos-glass
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
        ${
          isSprinting
            ? 'bg-amber-500/80 border-amber-400 scale-95 motion-reduce:scale-100'
            : 'border-slate-600/50 hover:bg-slate-700/60'
        }
        border-2
      `}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onBlur={() => setIsSprinting(false)}
      aria-label={t('sprint')}
      aria-pressed={isSprinting}
    >
      <Zap
        className={`w-6 h-6 ${isSprinting ? 'text-white' : 'text-amber-400'}`}
        aria-hidden="true"
      />
    </button>
  );
};

/**
 * Switches between walking the floor and the orbit view. Phones have no V key,
 * and without this the orbit presets and touch-orbit were unreachable.
 */
const ViewModeToggle: React.FC<{ fpsMode: boolean }> = ({ fpsMode }) => {
  const t = useT(mobileControlsOverlayMessages);
  return (
    <button
      type="button"
      className={`
      w-11 h-11 rounded-full
      flex items-center justify-center
      transition-colors duration-100 motion-reduce:transition-none
      select-none
      pointer-events-auto
      millos-glass
      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
      ${fpsMode ? 'bg-cyan-500/80 border-cyan-400' : 'border-slate-600/50 hover:bg-slate-700/70'}
      border-2
    `}
      onClick={() => useUIStore.getState().toggleFpsMode()}
      aria-pressed={fpsMode}
      aria-label={t('walkMode')}
    >
      <Footprints
        className={`w-5 h-5 ${fpsMode ? 'text-white' : 'text-cyan-400'}`}
        aria-hidden="true"
      />
    </button>
  );
};

/**
 * Main overlay container for mobile controls.
 * Contains the D-pad, sprint button (in FPS mode), and mobile panel.
 * Should only be rendered on mobile/touch devices.
 */
interface MobileControlsOverlayProps {
  showTouchControls?: boolean;
}

export const MobileControlsOverlay: React.FC<MobileControlsOverlayProps> = ({
  showTouchControls: touchControls = true,
}) => {
  // Upright play is the overview only (RotateDeviceOverlay): no pad, no walk
  // button, and the camera button sits in the column at the top (GameInterface).
  const { isUpright } = useMobileDetection();
  const showTouchControls = touchControls && !isUpright;
  const { mobilePanelVisible, mobilePanelContent, closeMobilePanel } = useMobileControlStore(
    useShallow((s) => ({
      mobilePanelVisible: s.mobilePanelVisible,
      mobilePanelContent: s.mobilePanelContent,
      closeMobilePanel: s.closeMobilePanel,
    }))
  );
  const fpsMode = useUIStore((s) => s.fpsMode);
  const showMap = useUIStore((s) => s.showMiniMap);
  const map = useT(miniMapMessages);
  const driving = useForkliftDriveStore((s) => s.drivenId !== null);

  return (
    <div className="fixed inset-0 pointer-events-none z-30">
      <div
        className="contents"
        aria-hidden={mobilePanelVisible ? true : undefined}
        inert={mobilePanelVisible ? true : undefined}
      >
        {/* View toggle and, in orbit mode, the camera preset menu - top right.
            These and the buttons below wait while a machine's Inspector has the
            right side (src/index.css). */}
        {showTouchControls && (
          <div data-view-buttons="" className="absolute top-4 right-4 flex items-start gap-2">
            <div
              className="flex gap-2"
              style={{
                marginTop: 'max(8px, env(safe-area-inset-top))',
                marginRight: fpsMode ? 'max(8px, env(safe-area-inset-right))' : undefined,
              }}
            >
              {fpsMode && (
                <button
                  type="button"
                  aria-label={map('stepFree')}
                  aria-pressed={showMap}
                  className="pointer-events-auto grid size-11 place-items-center rounded-full millos-glass text-cyan-300 aria-pressed:border-cyan-400 aria-pressed:text-white focus-visible:ring-2 focus-visible:ring-cyan-400"
                  onClick={() => useUIStore.getState().setShowMiniMap(!showMap)}
                >
                  <MapIcon size={20} aria-hidden="true" />
                </button>
              )}
              <ViewModeToggle fpsMode={fpsMode} />
            </div>
            {!fpsMode && <CameraPresetMenu />}
          </div>
        )}

        {/* D-Pad - bottom left */}
        {showTouchControls && (
          <div className="absolute bottom-[96px] left-[16px]">
            <DPad />
          </div>
        )}

        {/* Sprint and forklift controls - bottom right, only in FPS mode. In a
            seat the forks take sprint's place. */}
        {showTouchControls && fpsMode && (
          <div
            data-walk-buttons=""
            className="absolute bottom-[112px] right-[16px] flex flex-col items-end gap-3"
            style={{
              marginBottom: 'max(16px, env(safe-area-inset-bottom))',
              marginRight: 'max(16px, env(safe-area-inset-right))',
            }}
          >
            <ForkliftTouchControls />
            {!driving && <SprintButton />}
          </div>
        )}
      </div>

      {/* Mobile Panel */}
      <MobilePanel
        isVisible={mobilePanelVisible}
        content={mobilePanelContent}
        onClose={closeMobilePanel}
      />
    </div>
  );
};

// Export all mobile components for easy importing
export { DPad } from './DPad';
export { MobilePanel } from './MobilePanel';
export { TouchLookHandler } from './TouchLookHandler';
export { MobileFirstPersonController, MobileFPSInstructions } from './MobileFirstPersonController';
export { RotateDeviceOverlay } from './RotateDeviceOverlay';
export { CameraPresetMenu } from './CameraPresetMenu';
