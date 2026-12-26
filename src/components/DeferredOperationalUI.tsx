import React from 'react';
import { recoverableLazy } from '../utils/recoverableLazy';
import { RecoverableFeatureBoundary } from './ErrorBoundary';
import { AnimatePresence, motion } from 'framer-motion';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { AppMotionConfig } from './AppMotionConfig';
import { X } from 'lucide-react';
import { GameInterface } from './ui-new/GameInterface';
import { ProductionTargetWidget } from './ProductionTargetWidget';
import {
  EnergyDashboard,
  MultiObjectiveDashboard,
  CostEstimationOverlay,
  WeatherEffectsOverlay,
} from './ui';
import { AudioReactiveProvider } from './AudioReactiveProvider';
import { MobileControlsOverlay, RotateDeviceOverlay } from './mobile/MobileControlsOverlay';
import { CameraPresetIndicator } from './CameraController';
import { FPSCrosshair, FPSInstructions } from './FirstPersonController';
import { RideButton } from './camera/RideButton';
import { WalkInspectionCard } from './ui-new/widgets/ProcessInspectionCard';
import { closeWalkSubject, useWalkSubject, useRoomConsole } from '../hooks/useWalkLesson';
import { MobileFPSInstructions } from './mobile/MobileFirstPersonController';
import type { ForkliftData } from './ForkliftSystem';
import type { MachineData } from '../types';
import { useT } from '../i18n';
import { deferredOperationalUIMessages } from './DeferredOperationalUI.messages';
import { keyboardShortcutsMessages } from '../hooks/useKeyboardShortcuts.messages';
import { vehicleTelemetryRegistry } from '../simulation/vehicles/vehicleTelemetryRegistry';
import { FORKLIFT_LOAD_KIND } from '../simulation/forkliftCargoStations';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import {
  forkliftCrewLive,
  forkliftCrewNow,
  isForkliftCrewActive,
} from '../stores/forkliftCrewStore';
import type { ForkliftCrewPhase } from '../simulation/forkliftCrew';
import { focusDockItem } from './ui-new/dock/focusDockItem';
import { LiveRegionPortal } from './ui/LiveRegionPortal';
import { PictureNotice } from './ui-new/PictureNotice';
import { useModalDialogOpen } from './ui/useModalDialogOpen';
import { useMobileControlStore } from '../stores/mobileControlStore';
import { useChronicleStore } from '../stores/chronicleStore';

interface LiveForkliftTelemetry {
  id: string;
  cargo?: ForkliftData['cargo'];
  phase: string;
  stopReason: string;
}

const PICKUP_PHASES = new Set([
  'aligning',
  'lowering',
  'inserting',
  'engaging',
  'lifting',
  'tilting',
  'retracting',
]);
const DROPOFF_PHASES = new Set(['levelling', 'placing', 'disengaging', 'withdrawing', 'resetting']);

type ForkliftTaskKey =
  | 'taskEmergencyStop'
  | 'taskPaused'
  | 'taskPedestrianYield'
  | 'taskTrafficWait'
  | 'taskRouteBlocked'
  | 'taskWaitingDock'
  | 'taskParkedCrew'
  | 'taskPickingUp'
  | 'taskSettingDown'
  | 'taskCarrying'
  | 'taskMovingEmpty';

function resolveForkliftTaskKey(
  telemetry: LiveForkliftTelemetry | null,
  cargo: ForkliftData['cargo'] | undefined
): ForkliftTaskKey | null {
  if (!telemetry) return null;
  switch (telemetry.stopReason) {
    case 'emergency-stop':
      return 'taskEmergencyStop';
    case 'simulation-paused':
      return 'taskPaused';
    case 'pedestrian-yield':
      return 'taskPedestrianYield';
    case 'crossing-reservation':
    case 'vehicle-queue':
    case 'vehicle-yield':
      return 'taskTrafficWait';
    case 'route-blocked':
      return 'taskRouteBlocked';
    case 'logistics-interlock':
      return 'taskWaitingDock';
    case 'scheduled':
      return 'taskParkedCrew';
  }
  if (PICKUP_PHASES.has(telemetry.phase)) return 'taskPickingUp';
  if (DROPOFF_PHASES.has(telemetry.phase)) return 'taskSettingDown';
  return cargo === 'pallet' ? 'taskCarrying' : 'taskMovingEmpty';
}

function readTelemetrySnapshot(id: string | undefined): LiveForkliftTelemetry | null {
  if (!id) return null;
  const snapshot = vehicleTelemetryRegistry.get(id);
  return snapshot
    ? {
        id,
        cargo: snapshot.cargo,
        phase: snapshot.phase,
        stopReason: snapshot.stopReason,
      }
    : null;
}

/**
 * The selected forklift's load and vehicle state as it is now. The click hands
 * over one reading; the forklift keeps publishing telemetry, so the open
 * inspector re-reads it every 500 ms.
 * Working if 'Cargo' and 'Task' follow a working forklift while the card is open.
 */
function useLiveForkliftTelemetry(forklift: ForkliftData | null): {
  cargo: ForkliftData['cargo'] | undefined;
  taskKey: ForkliftTaskKey | null;
} {
  const id = forklift?.id;
  const [live, setLive] = React.useState<LiveForkliftTelemetry | null>(() =>
    readTelemetrySnapshot(id)
  );
  React.useEffect(() => {
    if (!id) {
      setLive(null);
      return;
    }
    const read = () => {
      const next = readTelemetrySnapshot(id);
      if (!next) return;
      setLive((prev) =>
        prev?.id === id &&
        prev.cargo === next.cargo &&
        prev.phase === next.phase &&
        prev.stopReason === next.stopReason
          ? prev
          : next
      );
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [id]);
  const current = live && live.id === id ? live : readTelemetrySnapshot(id);
  const cargo = current?.cargo ?? forklift?.cargo;
  return { cargo, taskKey: resolveForkliftTaskKey(current, cargo) };
}

type CrewStatus = 'seated' | 'climbing' | 'away' | 'waiting';
const CREW_STATUS: Record<ForkliftCrewPhase, CrewStatus> = {
  aboard: 'seated',
  'wants-off': 'seated',
  boarding: 'climbing',
  alighting: 'climbing',
  waiting: 'waiting',
  displaced: 'waiting',
  off: 'away',
};

/**
 * Where the selected forklift's anonymous crew operator is, sampled from the
 * crew's live record (a plain object, not a store). An inactive crew means the
 * forklift works as if crewed, so it reads seated.
 * Working if Control follows the operator off on break and back.
 */
function useForkliftCrewStatus(forkliftId: string | undefined): CrewStatus {
  const [status, setStatus] = React.useState<CrewStatus>('seated');
  React.useEffect(() => {
    if (!forkliftId) return;
    const read = () => {
      const entry = forkliftCrewLive(forkliftId);
      const next =
        entry.state &&
        isForkliftCrewActive(entry, forkliftCrewNow()) &&
        Object.prototype.hasOwnProperty.call(CREW_STATUS, entry.state.phase)
          ? CREW_STATUS[entry.state.phase]
          : 'seated';
      setStatus((prev) => (prev === next ? prev : next));
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [forkliftId]);
  return forkliftId ? status : 'seated';
}

const CREW_LABEL = {
  seated: 'controlCrew',
  climbing: 'controlCrewClimbing',
  away: 'controlCrewAway',
  waiting: 'controlCrewWaiting',
} as const;

interface DeferredOperationalUIProps {
  productionSpeed: number;
  setProductionSpeed: (speed: number) => void;
  showZones: boolean;
  setShowZones: (show: boolean) => void;
  selectedMachine: MachineData | null;
  selectedForklift: ForkliftData | null;
  onCloseSelection: () => void;
  onClearForklift: () => void;
  showAIPanel: boolean;
  showSCADAPanel: boolean;
  onAIPanelChange: (show: boolean) => void;
  onSCADAPanelChange: (show: boolean) => void;
  onFocusMachine: (machineId: string) => void;
  isMobile: boolean;
  touchControls?: boolean;
  isCompactLayout: boolean;
  isLandscape: boolean;
  fpsMode: boolean;
  showFpsInstructions: boolean;
  onDismissFpsInstructions: () => void;
  qualityNotification: string | null;
  enableAudioReactive: boolean;
}

const RoomPanel = recoverableLazy(() => import('./SCADAPanel'));
const leaveConsole = () => closeWalkSubject('controlRoom');

export function WalkConsole() {
  const instrumentTags = useRoomConsole((s) => s.tagIds);
  const t = useT(deferredOperationalUIMessages);
  return (
    <RecoverableFeatureBoundary featureName="SCADA" onDismiss={leaveConsole}>
      <React.Suspense
        fallback={
          <button
            type="button"
            className="fixed right-5 top-5 z-[60] bg-slate-900 p-3 text-white"
            onClick={leaveConsole}
            aria-label={t('closeConsole')}
          >
            <X />
          </button>
        }
      >
        <RoomPanel isOpen walkConsole onClose={leaveConsole} instrumentTags={instrumentTags} />
      </React.Suspense>
    </RecoverableFeatureBoundary>
  );
}

/**
 * The complete DOM operations layer is intentionally loaded after the first
 * useful WebGL frame. This keeps SCADA, knowledge, and animation
 * code from delaying the visible factory while preserving the complete UI once
 * the core scene is on screen.
 */
export const DeferredOperationalUI: React.FC<DeferredOperationalUIProps> = ({
  productionSpeed,
  setProductionSpeed,
  showZones,
  setShowZones,
  selectedMachine,
  selectedForklift,
  onCloseSelection,
  onClearForklift,
  showAIPanel,
  showSCADAPanel,
  onAIPanelChange,
  onSCADAPanelChange,
  onFocusMachine,
  isMobile,
  touchControls = isMobile,
  isCompactLayout,
  isLandscape,
  fpsMode,
  showFpsInstructions,
  onDismissFpsInstructions,
  qualityNotification,
  enableAudioReactive,
}) => {
  const t = useT(deferredOperationalUIMessages);
  const prefersReducedMotion = useReducedMotion();
  // The X-key stop's notice, in the language it was raised in, marks the
  // emergency styling; an English literal missed it in pt-BR.
  const tShortcuts = useT(keyboardShortcutsMessages);
  const { cargo: forkliftCargo, taskKey: forkliftTaskKey } =
    useLiveForkliftTelemetry(selectedForklift);
  const forkliftLoadKind =
    selectedForklift &&
    Object.prototype.hasOwnProperty.call(FORKLIFT_LOAD_KIND, selectedForklift.id)
      ? FORKLIFT_LOAD_KIND[selectedForklift.id]
      : undefined;
  // Forklifts are crewed and a first-person player can board one, so the
  // Control line names who drives it. Working if boarding it reads 'You'.
  const drivenForkliftId = useForkliftDriveStore((state) => state.drivenId);
  const crewStatus = useForkliftCrewStatus(selectedForklift?.id);
  // Close and Escape unmount the card with focus inside it, dropping it to
  // <body>. A forklift is picked in the scene, so there is no opener to return
  // to: the dock takes it. The card is still on the page here (it animates out).
  // Working if Tab continues from the dock after the card closes.
  const forkliftOpen = selectedForklift !== null;
  // A dialog, a phone sheet or a Chronicle decision is what is read: PAUSED
  // drew over a dialog that opened while paused. The notice steps aside at
  // once (no exit animation over the dialog), as the rain badge does; the
  // live region below still announces it.
  const sheetOpen = useMobileControlStore((state) => state.mobilePanelVisible);
  const walkLesson = useWalkSubject();
  React.useEffect(() => {
    if (!fpsMode && walkLesson) closeWalkSubject(walkLesson);
  }, [fpsMode, walkLesson]);
  const chronicleDialog = useChronicleStore((state) => state.dialogOpen);
  const modalOpen = useModalDialogOpen(Boolean(qualityNotification));
  const noticeCovered = sheetOpen || chronicleDialog || modalOpen;
  React.useLayoutEffect(() => {
    if (forkliftOpen) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('#forklift-inspector')) focusDockItem();
  }, [forkliftOpen]);
  return (
    <AppMotionConfig>
      {enableAudioReactive && <AudioReactiveProvider />}

      <GameInterface
        productionSpeed={productionSpeed}
        setProductionSpeed={setProductionSpeed}
        showZones={showZones}
        setShowZones={setShowZones}
        selectedMachine={selectedMachine}
        forkliftSelected={selectedForklift !== null}
        onCloseSelection={onCloseSelection}
        showAIPanel={showAIPanel}
        showSCADAPanel={showSCADAPanel}
        onAIPanelChange={onAIPanelChange}
        onSCADAPanelChange={onSCADAPanelChange}
        onFocusMachine={onFocusMachine}
      />

      {(isCompactLayout || touchControls) && !walkLesson && (
        <MobileControlsOverlay showTouchControls={touchControls} />
      )}

      <AnimatePresence>
        {selectedForklift && !walkLesson && (
          <motion.aside
            id="forklift-inspector"
            aria-label={t('forkliftRegion', { id: selectedForklift.id })}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 20 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 20 }}
            transition={prefersReducedMotion ? { duration: 0 } : undefined}
            className="pointer-events-auto fixed right-4 top-20 z-50 min-w-64 millos-glass millos-glass-thick rounded-lg border-amber-500/30 p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 className="text-lg font-bold text-amber-400">{t('forkliftHeading')}</h2>
              <button
                type="button"
                onClick={onClearForklift}
                aria-label={t('closeForklift')}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-300">{t('idLabel')}</dt>
                <dd className="font-mono text-white">{selectedForklift.id}</dd>
              </div>
              {forkliftLoadKind && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-300">{t('laneLabel')}</dt>
                  <dd className="text-right text-slate-200">
                    {t(forkliftLoadKind === 'flour' ? 'laneShipping' : 'laneReceiving')}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-slate-300">{t('controlLabel')}</dt>
                <dd className="text-white">
                  {drivenForkliftId === selectedForklift.id
                    ? t('controlPlayer')
                    : t(
                        Object.prototype.hasOwnProperty.call(CREW_LABEL, crewStatus)
                          ? CREW_LABEL[crewStatus]
                          : CREW_LABEL.seated
                      )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-300">{t('cargoLabel')}</dt>
                <dd className={forkliftCargo === 'pallet' ? 'text-green-400' : 'text-slate-300'}>
                  {forkliftCargo === 'pallet' ? t('loaded') : t('empty')}
                </dd>
              </div>
              {forkliftTaskKey && (
                <div className="flex justify-between gap-4" data-testid="forklift-live-task">
                  <dt className="text-slate-300">{t('taskLabel')}</dt>
                  <dd className="text-right text-cyan-200">{t(forkliftTaskKey)}</dd>
                </div>
              )}
            </dl>
            <RideButton id={selectedForklift.id} className="mt-3 w-full justify-center" />
          </motion.aside>
        )}
      </AnimatePresence>

      {!fpsMode && <CameraPresetIndicator />}
      {fpsMode && walkLesson ? (
        walkLesson === 'controlRoom' ? (
          <WalkConsole />
        ) : (
          <WalkInspectionCard subject={walkLesson} />
        )
      ) : (
        <FPSCrosshair touch={touchControls} />
      )}
      {touchControls ? (
        <MobileFPSInstructions
          visible={showFpsInstructions && fpsMode && !walkLesson}
          onDismiss={onDismissFpsInstructions}
        />
      ) : (
        <FPSInstructions visible={showFpsInstructions && fpsMode && !walkLesson} />
      )}

      {/* A live region inserted together with its text is not read, so the
          notice is announced through one that stays on the page; the card
          below is its visual copy. Working if P, Z or Space is announced. */}
      <LiveRegionPortal>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {qualityNotification ?? ''}
        </div>
      </LiveRegionPortal>
      <PictureNotice />
      <AnimatePresence>
        {qualityNotification && (
          <motion.div
            aria-hidden="true"
            data-shortcut-notice=""
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
            transition={prefersReducedMotion ? { duration: 0 } : undefined}
            // On a phone held sideways the middle is where the partner's question
            // and the delivery just made are read: it stands between them and the dock.
            className={`pointer-events-none fixed left-1/2 top-1/2 [@media(max-height:500px)]:top-[66%] z-50 -translate-x-1/2 -translate-y-1/2 ${noticeCovered ? 'invisible' : ''}`}
          >
            <div
              className={`rounded-xl border px-6 py-4 text-center shadow-2xl backdrop-blur-xl ${
                qualityNotification === tShortcuts('emergencyStop')
                  ? 'animate-pulse motion-reduce:animate-none border-red-500 bg-red-900/95 text-red-100'
                  : 'border-slate-600 bg-slate-800/90 text-slate-300'
              }`}
            >
              <div className="text-3xl font-bold uppercase tracking-wider">
                {qualityNotification}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keep a dragged target and open charts in place, outside the
          cutaway's field of view and tab order until the visitor returns. */}
      <div hidden={!!walkLesson} inert={!!walkLesson}>
        <ProductionTargetWidget compactInspector={isCompactLayout && selectedMachine !== null} />
        <EnergyDashboard />
        <MultiObjectiveDashboard />
        <CostEstimationOverlay />
      </div>
      <WeatherEffectsOverlay />
      <RotateDeviceOverlay visible={isMobile && !isLandscape && !walkLesson} />
    </AppMotionConfig>
  );
};

export default DeferredOperationalUI;
