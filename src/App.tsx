import React, { useState, Suspense, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { registerReplayParticipant } from './simulation/workplaceReplayRuntime';
import { Canvas } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { trackRender } from './utils/renderProfiler';
import './utils/perfMonitor';
import { SpatialAudioTracker } from './components/SpatialAudioTracker';
import { FPSTracker, useFPSStore } from './components/FPSMonitor';
import {
  CameraController,
  IDLE_ORBIT_DEFAULT,
  useCameraStore,
} from './components/CameraController';
import {
  FirstPersonController,
  useOrbitTargetAcrossWalk,
} from './components/FirstPersonController';
import ErrorBoundary, { RecoverableFeatureBoundary } from './components/ErrorBoundary';
import { WayBackButton } from './components/WayBackButton';
import { LoadingScreen } from './components/LoadingScreen';
import { PageTroubleCard } from './components/PageTroubleCard';
import { StartupReadiness } from './components/StartupReadiness';
import { beginStartupTask, getStartupSnapshot } from './utils/startupReadiness';
import { MachineData } from './types';
import type { ForkliftData } from './components/ForkliftSystem';
import { audioManager } from './utils/audioManager';
import { gpuResourceManager } from './utils/GPUResourceManager';
import { watchView } from './utils/viewLoss';
import { disposeKTX2Loader, initKTX2Loader } from './utils/textureCompression';
import { disposeDracoLoader } from './utils/dracoLoader';
import { getGPUSettings } from './utils/resourcePersistence';
import { useGraphicsStore } from './stores/graphicsStore';
import { RENDERER_TONE_MAPPING, TONE_EXPOSURE } from './constants/colorGrade';
import { useUIStore } from './stores/uiStore';
import { useGameSimulationStore } from './stores/gameSimulationStore';
import { useProductionStore } from './stores/productionStore';
import { useSafetyStore } from './stores/safetyStore';
import { useMobileControlStore } from './stores/mobileControlStore';
import { initializeSCADASync } from './store';
import { useShallow } from 'zustand/react/shallow';

// Expose stores to window for performance debugging (dev mode only)
interface DevModeWindow {
  useGraphicsStore?: typeof useGraphicsStore;
  useFPSStore?: typeof useFPSStore;
}

if (import.meta.env.DEV) {
  const devWindow = window as unknown as DevModeWindow;
  devWindow.useGraphicsStore = useGraphicsStore;
  devWindow.useFPSStore = useFPSStore;
}
import { useKeyboardShortcuts, usePanelWorkspace } from './hooks/useKeyboardShortcuts';
import { useMobileDetection } from './hooks/useMobileDetection';
import { useWalkingTouch } from './hooks/useDragLook';
import { canvasDpr, useDevicePixelRatio } from './hooks/useDevicePixelRatio';
import { useAdaptiveResolutionStore } from './stores/adaptiveResolutionStore';
import { TouchLookHandler } from './components/mobile/TouchLookHandler';
import { MobileFirstPersonController } from './components/mobile/MobileFirstPersonController';
import { UprightLens } from './components/mobile/UprightLens';
import { useRideStore } from './components/camera/rideStore';
import { OpeningFilm, OpeningSkip } from './components/camera/OpeningFilm';
import { useOpeningFilm } from './components/camera/openingScene';
import { useArtSwitch } from './runtime/useArtSwitch';
import { useGeometryNaNDetector } from './components/SafeGeometry';
import { MillTourCamera, MillTourControls } from './components/MillTour';
import { useMillTour } from './components/millTourPath';
import { RuntimeController } from './components/RuntimeController';
import { getRuntimeMode } from './runtime/runtimeMode';
import { CAMERA_DEPTH } from './constants/renderLayers';
import { ORBIT_POLAR_LIMITS } from './utils/cameraNavigation';
import { SITE_LAYOUT } from './constants/siteLayout';
import { importWithBoundedRetry, isLoadFailure, recoverableLazy } from './utils/recoverableLazy';
import { restoreSessionScopedQuality } from './utils/adaptiveQuality';
import { installAtmosphericFogChunks } from './shaders/atmosphericFog';
import { installPunctualLightCulling } from './shaders/punctualLightCulling';
import { installInteriorLighting } from './shaders/interiorLighting';
import { installDisplayToeToneMapping } from './shaders/displayToeToneMapping';
import { installSunShadowChunks } from './shaders/sunShadowChunks';
import { installContactOcclusion } from './shaders/contactOcclusion';
import { CURRENT_RELEASE_VERSION } from './config/releaseVersions';
import { applyFirstVisitQuality } from './utils/firstVisitQuality';
import { installAssetFetchRetry } from './utils/assetFetchRetry';
import { preloadStartupWorldAssets } from './utils/startupAssetPreload';
import { afterSharedTextureBake, startSharedTextureBake } from './utils/sharedTextureBake';
import { preloadAuthoredSite } from './components/millSceneDeferredLayers';
import { startPlantClockAnchors } from './stores/historicalPlaybackStore';
import { useT } from './i18n';
import { forkliftPoint } from './utils/forkliftPoint';
import { appMessages } from './App.messages';
import { walkKeyMessages } from './components/walkKeys.messages';

// MUST run before any fog-enabled material compiles a program. Three.js
// snapshots shader chunk source at compile time, so a program already built
// keeps the old fog code for the rest of the session. Module scope here is
// evaluated when the entry bundle runs, long before React mounts the Canvas.
// Called explicitly rather than left as an import side effect, which a bundler
// is entitled to drop.
installAtmosphericFogChunks();
installPunctualLightCulling();
// After punctual compaction: extends its single-line point incident macro.
installInteriorLighting(useGraphicsStore.getState().graphics.enableHybridLighting);
// Defines the `low` tier's tone curve (`RENDERER_TONE_MAPPING`) and the lifted
// operator the composer's tone mapping calls; see `DISPLAY_TOE`.
installDisplayToeToneMapping();
// The sun-shadow filter and the contact-occlusion receiver are chunk edits too.
// Installed here so no program compiled before the lazily loaded scene modules
// (SunShadowRig, ContactOcclusionBake) keeps three's stock chunks for the session.
// Both are idempotent, and those modules still call them.
installSunShadowChunks();
installContactOcclusion();
// Cap concurrent Three.js asset downloads and retry transient network/5xx/429
// failures before `preloadStartupWorldAssets()` begins queuing 150+ assets.
installAssetFetchRetry();
// A previous session's automatic or recovery downgrade must not become this
// session's tier. The graphics store has rehydrated by now and nothing has
// rendered, so the restored choice is the first quality the scene sees.
restoreSessionScopedQuality();
// A first visit on a weak GPU opens on Low rather than waiting out the cover.
applyFirstVisitQuality();
// Start every startup-world download now, at the tier just chosen. The scene
// chunk's evaluation blocks the main thread for seconds once it lands; these
// requests ride out that block instead of being discovered one world re-render
// at a time afterwards. Readiness is unchanged: each still counts as an asset.
preloadStartupWorldAssets(useGraphicsStore.getState().graphics.quality);
// Bake the shared procedural textures in workers alongside those downloads.
// `sharedMaterials.ts` generated them at module evaluation of the scene chunk,
// ~5.8 s of main-thread work; the chunks that evaluate it now wait for this
// bake and find every texture already cached. Never rejects; anything not
// baked in time is generated on the main thread as before.
void startSharedTextureBake();
// History replay labels each SCADA sample with the plant clock sampled while it
// was recorded. Started at the first replay use, every sample recorded before
// that read on the wall clock. Idempotent; one subscription.
startPlantClockAnchors();

// The Canvas fallback renders inside the z-0 <main>, under the loading cover,
// so a crash before readiness must also reach the cover as a startup error.
// Working if a Canvas crash behind the cover turns on the cover's Reload.
function ReportStartupCrash(): null {
  useEffect(() => {
    if (!getStartupSnapshot().ready) beginStartupTask()(true);
  }, []);
  return null;
}

// Both scene chunks evaluate `sharedMaterials.ts`; see `startSharedTextureBake` above.
// The bake is awaited before the import budget starts, not inside it: it keeps
// its own 20 s deadline, and counted against the chunk's 15 s a slow device
// ended startup on 'Loading could not finish'.
const PhysicsScene = recoverableLazy(() => import('./components/PhysicsScene'), {
  awaitBefore: startSharedTextureBake,
});
const DeferredOrbitControls = recoverableLazy(() => import('./components/SceneOrbitControls'));
// The scene's own lazy chunks start here too, in parallel with its chunk, so
// its first render finds them landed or in flight rather than fetching them
// one by one (see millSceneDeferredLayers.ts). Idempotent across retries.
const AuthoredMillScene = recoverableLazy(
  () => {
    void preloadAuthoredSite();
    return import('./components/MillScene').then((module) => ({ default: module.MillScene }));
  },
  { awaitBefore: startSharedTextureBake }
);
const DeferredOperationalUI = recoverableLazy(() =>
  import('./components/DeferredOperationalUI').then((module) => ({
    default: module.DeferredOperationalUI,
  }))
);
/** Riding along with something that moves (art entry H3). */
const Ride = recoverableLazy(() =>
  import('./components/camera/Ride').then((module) => ({ default: module.Ride }))
);
const RideControls = recoverableLazy(() =>
  import('./components/camera/RideControls').then((module) => ({ default: module.RideControls }))
);

/** A useful, lightweight first frame while the complete authored world hydrates. */
const CoreScenePreview: React.FC = () => (
  <>
    <color attach="background" args={['#607d8b']} />
    <group name="core-factory-preview">
      <ambientLight intensity={1.15} color="#dce8e5" />
      <directionalLight position={[42, 70, 24]} intensity={1.8} color="#fff4d6" />

      <mesh position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#6f806c" roughness={1} />
      </mesh>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[82, 104]} />
        <meshStandardMaterial color="#7c8585" roughness={0.92} />
      </mesh>

      <group name="preview-factory-shell">
        <mesh position={[-31.5, 9, 0]}>
          <boxGeometry args={[1, 18, 96]} />
          <meshStandardMaterial color="#d3d0c5" roughness={0.78} />
        </mesh>
        <mesh position={[31.5, 9, 0]}>
          <boxGeometry args={[1, 18, 96]} />
          <meshStandardMaterial color="#d3d0c5" roughness={0.78} />
        </mesh>
        <mesh position={[0, 16.8, 0]}>
          <boxGeometry args={[64, 0.8, 98]} />
          <meshStandardMaterial color="#59676b" roughness={0.68} metalness={0.18} />
        </mesh>
        {[-32, -16, 0, 16, 32].map((z) => (
          <mesh key={z} position={[-32.02, 9.5, z]}>
            <boxGeometry args={[0.08, 6.4, 11]} />
            <meshPhysicalMaterial
              color="#87b8c6"
              roughness={0.18}
              transmission={0.35}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>
        ))}
        {[-20, -10, 0, 10, 20].map((x) => (
          <mesh key={x} position={[x, 2.3, -10]}>
            <boxGeometry args={[5.5, 4.6, 7.5]} />
            <meshStandardMaterial color="#9aa6a7" roughness={0.54} metalness={0.2} />
          </mesh>
        ))}
      </group>
    </group>
  </>
);

const StartupInterface: React.FC = () => {
  const t = useT(appMessages);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-4 top-4 z-20 millos-glass rounded-lg px-4 py-3 text-slate-100"
    >
      <div className="text-sm font-semibold tracking-[0.12em]">
        MILLOS {CURRENT_RELEASE_VERSION.replace(/^v/, '')}
      </div>
      <div className="mt-1 text-xs text-slate-300">{t('startupStatus')}</div>
    </div>
  );
};

const CompleteWorldMarker: React.FC = () => {
  // Publish the committed Suspense subtree before its first draw. This marker
  // submits warmup work only; assets, batching and settled frames still gate access.
  useLayoutEffect(() => {
    document.documentElement.dataset.millosWorldReady = 'true';
    performance.mark('millos:world-ready');
    window.dispatchEvent(new Event('millos:world-ready'));
    return () => {
      delete document.documentElement.dataset.millosWorldReady;
    };
  }, []);
  return null;
};

const App: React.FC = () => {
  // PERF DEBUG: Track App re-renders
  if (import.meta.env.DEV) trackRender('App');

  // DEV: Detect PlaneGeometry NaN errors and log them
  useGeometryNaNDetector();
  const t = useT(appMessages);
  const walkKeys = useT(walkKeyMessages);

  // Mobile detection for touch controls
  const device = useMobileDetection();
  const { isMobile, isCompactLayout, isLandscape } = device;
  const runtimeMode = getRuntimeMode();
  const showOperationalUI = !runtimeMode.benchmark || runtimeMode.operationalCapture;
  // A browser may refuse the high-performance adapter. Retry once on its
  // default adapter before filing a startup error. Never restart a running mill.
  const [adapter, setAdapter] = useState<'high-performance' | 'default' | 'unavailable'>(
    'high-performance'
  );
  const [deferredUIReady, setDeferredUIReady] = useState(
    () => document.documentElement.dataset.sceneReady === 'true'
  );
  const setFpsMode = useUIStore((state) => state.setFpsMode);
  const uiScale = useUIStore((state) => state.uiScale);

  useEffect(() => {
    const safeScale = Number.isFinite(uiScale) && uiScale > 0 ? uiScale : 1;
    document.documentElement.style.setProperty('--ui-scale', safeScale.toString());
  }, [uiScale]);

  useEffect(() => {
    if (!showOperationalUI || deferredUIReady) return;
    const reveal = (): void => setDeferredUIReady(true);
    window.addEventListener('millos:first-frame', reveal, { once: true });
    if (document.documentElement.dataset.sceneReady === 'true') reveal();
    return () => window.removeEventListener('millos:first-frame', reveal);
  }, [deferredUIReady, showOperationalUI]);

  // The production store is the one owner of the line rate. A local mirror went
  // stale whenever another writer (layout planner, restore, an AI decision)
  // changed the store, so the scene and the controls disagreed.
  // Working if every writer is reflected in the conveyors and the HUD at once.
  const productionSpeed = useProductionStore((state) => state.productionSpeed);
  const setProductionSpeed = useProductionStore((state) => state.setProductionSpeed);
  useEffect(
    () =>
      registerReplayParticipant('app-controls', {
        capture: () => useProductionStore.getState().productionSpeed,
        restore: (speed) => useProductionStore.getState().setProductionSpeed(speed),
      }),
    []
  );
  // One source of truth for zone visibility: the desktop Z key, the Settings
  // panel and the mobile Settings switch all read and write the UI store.
  const showZones = useUIStore((state) => state.showZones);
  const setShowZones = useUIStore((state) => state.setShowZones);

  // The line boots at 80% of its rated pace when no saved speed is already restored.
  useEffect(() => {
    const store = useProductionStore.getState();
    if (store.productionSpeed === 1) {
      store.setProductionSpeed(0.8);
    }
  }, []);

  // Release shared WebGL texture/mesh decoder worker pools on unmount.
  useEffect(() => {
    return () => {
      disposeKTX2Loader();
      disposeDracoLoader();
    };
  }, []);

  // New UI handles panels via Dock/Sidebar, but we still need some state for selection
  const [selectedMachine, setSelectedMachine] = useState<MachineData | null>(null);
  const [selectedForklift, setSelectedForklift] = useState<ForkliftData | null>(null);
  useEffect(() => {
    forkliftPoint.selectedId = selectedForklift?.id ?? null;
  }, [selectedForklift]);

  const { showAIPanel, setShowAIPanel, showSCADAPanel, setShowSCADAPanel } = usePanelWorkspace();

  const [audioInitialized, setAudioInitialized] = useState(false);
  const [qualityNotification, setQualityNotification] = useState<string | null>(null);
  // The camera moves only on input: the idle showcase orbit is opt-in (C), so
  // an unattended camera never drifts, and nobody who asked for reduced motion
  // gets a turning scene. See IDLE_ORBIT_DEFAULT in CameraController.
  const [autoRotate, setAutoRotate] = useState(IDLE_ORBIT_DEFAULT);

  // PERFORMANCE: Consolidated store subscriptions with useShallow to prevent unnecessary re-renders
  const {
    currentQuality,
    enablePhysics,
    enableAdaptiveQuality,
    enableAudioReactive,
    resolutionScale,
    enableLogarithmicDepth,
  } = useGraphicsStore(
    useShallow((state) => ({
      currentQuality: state.graphics.quality,
      enablePhysics: state.graphics.enablePhysics,
      enableAdaptiveQuality: state.graphics.enableAdaptiveQuality,
      enableAudioReactive: state.graphics.enableAudioReactive,
      resolutionScale: state.graphics.resolutionScale,
      enableLogarithmicDepth: state.graphics.enableLogarithmicDepth,
    }))
  );
  // Quality changes update scene branches without remounting the Canvas.
  const canvasQuality = currentQuality;
  // Follows browser zoom and a move to another screen; the Settings slider
  // bounds its steps with the same clamp.
  const screenPixelRatio = useDevicePixelRatio();
  // Session-only; 1 unless Adaptive Resolution is on and has lowered it.
  const adaptiveResolutionFactor = useAdaptiveResolutionStore((state) => state.factor);
  const touring = useMillTour((s) => s.shot >= 0);
  const opening = useOpeningFilm((s) => s.stage !== 'off');
  const canRide = useArtSwitch('H3') && !touring && !opening;
  const riding = useRideStore((s) => s.riding !== null);
  // A picture run places the camera itself, and hands it over for a flight only.
  const filmsFlight = useCameraStore((s) => runtimeMode.artMode && s.isAnimating);
  const fpsMode = useUIStore((state) => state.fpsMode);
  const touchControls = useWalkingTouch(fpsMode, device);
  const [showFpsInstructions, setShowFpsInstructions] = useState(false);
  const hasShownFpsInstructions = useRef(false);
  const orbitControlsRef = useRef<OrbitControlsImpl>(null);
  // Leaving walk mode remounts the orbit rig; mount it on the target it had.
  const orbitTarget = useOrbitTargetAcrossWalk(
    orbitControlsRef,
    SITE_LAYOUT.cameras.overview.target
  );
  const stopWatchingViewRef = useRef<(() => void) | null>(null);

  // Memoized callbacks
  // The whole scene selection: the dock, I and the workspace event clear it as
  // a panel opens, and a forklift card left behind sat over the panel's heading
  // and Close. Working if opening a panel closes the forklift card, as Escape does.
  const handleCloseSelection = useCallback(() => {
    setSelectedMachine(null);
    setSelectedForklift(null);
  }, []);

  // One scene selection at a time: the forklift card (top right, above the
  // sidebar) covered the machine inspector's header and close button.
  // Working if picking either clears the other.
  const handleSelectMachine = useCallback((machine: MachineData) => {
    setSelectedForklift(null);
    setSelectedMachine(machine);
  }, []);
  const handleFocusMachine = useCallback(
    (machineId: string) => {
      const normalizedId = machineId.toLowerCase().replace(/[^a-z0-9]/g, '');
      const machine = useProductionStore
        .getState()
        .machines.find(
          (candidate) =>
            candidate.id.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedId ||
            candidate.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedId
        );
      if (!machine) return;

      handleSelectMachine(machine);
      setAutoRotate(false);
      // The camera controller only runs in orbit view; leave first-person so
      // the focus flight plays now rather than on the next exit.
      if (useUIStore.getState().fpsMode) setFpsMode(false);
      const [x, y, z] = machine.position;
      useCameraStore.getState().focusOn([x + 15, Math.max(9, y + 10), z + 16], [x, y + 2, z]);
    },
    [handleSelectMachine, setFpsMode]
  );
  const handleSelectForklift = useCallback((forklift: ForkliftData) => {
    setSelectedMachine(null);
    setSelectedForklift(forklift);
  }, []);
  // The compact layout opens sheets, not the sidebar, and no sheet route runs
  // the selection clear above. The forklift card (z-50 at the page root) sat
  // over the sheet's z-30 layer: over its Close button in a narrow window.
  // Working if opening any sheet closes the forklift card, as a panel does.
  useEffect(
    () =>
      useMobileControlStore.subscribe((state, previous) => {
        if (state.mobilePanelVisible && !previous.mobilePanelVisible) setSelectedForklift(null);
      }),
    []
  );
  const handleLockChange = useCallback((locked: boolean) => {
    if (locked) {
      setShowFpsInstructions(false);
    }
  }, []);

  // Desktop shows the instructions on every entry: first-person mounts unlocked,
  // and the overlay is the only cue to click (it hides itself on lock). Mobile
  // needs a manual dismiss, so it shows once per session.
  useEffect(() => {
    if (fpsMode && (!touchControls || !hasShownFpsInstructions.current)) {
      setShowFpsInstructions(true);
      hasShownFpsInstructions.current = true;
    }
  }, [fpsMode, touchControls]);

  // Mobile enters first-person each time it rotates into landscape. Within a
  // landscape session the on-screen view toggle owns the choice, so resize and
  // orientation events no longer overwrite it.
  const forcedMobileFpsRef = useRef(false);
  useEffect(() => {
    if (!isMobile || !isLandscape) {
      forcedMobileFpsRef.current = false;
      return;
    }
    if (!forcedMobileFpsRef.current) {
      forcedMobileFpsRef.current = true;
      // An open guided delivery is written for the orbit view and is hidden in
      // walk mode; a player mid-delivery keeps it after a reload or a turn.
      if (!useUIStore.getState().journeyVisible) setFpsMode(true);
    }
  }, [isMobile, isLandscape, setFpsMode]);

  // Lock mobile devices to landscape orientation, unless the player has chosen
  // to play upright (RotateDeviceOverlay): choosing it releases the lock.
  const playUpright = useUIStore((state) => state.playUpright);
  useEffect(() => {
    if (!isMobile || playUpright) return;

    const lockLandscape = async () => {
      try {
        // Screen Orientation API - works on Android and some browsers
        // TypeScript types may be incomplete, so we cast to any for the lock method
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
          unlock?: () => void;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape');
        }
      } catch {
        // Orientation lock not supported or not allowed
        // This is expected on iOS and some desktop browsers
      }
    };

    lockLandscape();

    // Cleanup: unlock orientation when unmounting or leaving mobile
    return () => {
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          unlock?: () => void;
        };
        if (orientation?.unlock) {
          orientation.unlock();
        }
      } catch {
        // Ignore unlock errors
      }
    };
  }, [isMobile, playUpright]);

  // Use custom hook for keyboard shortcuts
  useKeyboardShortcuts({
    showAIPanel,
    setShowAIPanel,
    showSCADAPanel,
    setShowSCADAPanel,
    selectedMachine,
    setSelectedMachine,
    selectedForklift,
    setSelectedForklift,
    productionSpeed,
    setProductionSpeed,
    showZones,
    setShowZones,
    autoRotate,
    setAutoRotate,
    setQualityNotification,
  });

  // Initialize audio on first user interaction (required by Web Audio API)
  const audioInitStartedRef = useRef(false);
  const initializeAudio = useCallback(() => {
    if (runtimeMode.benchmark) return;
    if (!audioInitialized && !audioInitStartedRef.current) {
      audioInitStartedRef.current = true;
      audioManager
        .resume()
        .then(() => {
          audioManager.startAmbientSounds();
          audioManager.startOutdoorAmbient(); // Birds, wind, distant traffic
          // HudResult rings for actual wins. Leave the ambient PA timer off so
          // a random bell cannot masquerade as a completed delivery.
          audioManager.startCompressorCycling(); // Industrial air compressor cycling
          audioManager.startMetalClanks(); // Random metal clanks from factory floor
          audioManager.startMusic(); // Background music (respects musicEnabled setting)
          // A reload restores the X-key forklift stop but not its klaxon,
          // which only the engaging keypress or button starts. A facility
          // emergency holding the forklifts owns its own sound.
          // Working if a reload mid-stop sounds the klaxon at the first gesture.
          const sim = useGameSimulationStore.getState();
          if (
            useSafetyStore.getState().forkliftEmergencyStop &&
            !sim.emergencyActive &&
            !sim.emergencyDrillMode
          )
            audioManager.startEmergencyStopAlarm();
          setAudioInitialized(true);
        })
        .catch(() => {
          setAudioInitialized(true); // Continue without audio
        });
    }
  }, [audioInitialized, runtimeMode.benchmark]);

  useEffect(() => {
    if (audioInitialized || runtimeMode.benchmark) return undefined;
    return audioManager.onFirstUnmutedGesture(initializeAudio);
  }, [audioInitialized, initializeAudio, runtimeMode.benchmark]);
  const startSound = useCallback(() => {
    if (!audioManager.muted) initializeAudio();
  }, [initializeAudio]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      audioManager.stopAll();
    };
  }, []);

  // PERFORMANCE: Pause animations when tab is hidden
  const setTabVisible = useGameSimulationStore((state) => state.setTabVisible);
  useEffect(() => {
    const handleVisibility = () => {
      const isVisible = !document.hidden;
      audioManager.setBackgroundVisibility(document.hidden);
      setTabVisible(isVisible);
    };
    // Set initial state
    setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [setTabVisible]);

  // Cleanup WebGL context listeners and GPU resources on unmount
  useEffect(() => {
    return () => {
      stopWatchingViewRef.current?.();
      gpuResourceManager.disposeAll();
    };
  }, []);

  // The legacy tracker registers the shared machine, metal and basic materials
  // with GPUResourceManager. Load it only after a user explicitly selects a high
  // fidelity preset. Default startup now tracks resources actually in use.
  useEffect(() => {
    if (runtimeMode.benchmark || (canvasQuality !== 'high' && canvasQuality !== 'ultra')) {
      return;
    }

    let active = true;
    let cleanup: (() => void) | undefined;
    // Evaluates `sharedMaterials.ts`, so it waits for the startup texture bake.
    afterSharedTextureBake(() => import('./utils/gpuTrackedResources'))()
      .then(({ initializeGPUTracking, cleanupGPUTracking }) => {
        if (!active) return;
        initializeGPUTracking();
        cleanup = cleanupGPUTracking;
      })
      .catch(() => {
        cleanup = undefined;
      });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [canvasQuality, runtimeMode.benchmark]);

  // Complete procedural cache work behind the loading screen. Keep the first
  // frame event as the scheduling signal; final readiness waits for this token.
  useEffect(() => {
    if (runtimeMode.benchmark && !runtimeMode.artMode) return;
    const finish = beginStartupTask();
    let cancelled = false;
    let started = false;
    const startPreload = (): void => {
      if (started || cancelled) return;
      started = true;
      // Same bounded retry as the scene's lazy chunks, so one dropped request
      // is retried and a stalled one ends as an error the cover can recover.
      // After the texture bake, which also builds everything this preloads:
      // started at first frame, it generated them on the main thread instead.
      afterSharedTextureBake(() =>
        importWithBoundedRetry(() => import('./utils/texturePreloader'))
      )()
        .then(({ preloadGenerativeTexturesOnce }) => {
          if (!cancelled) return preloadGenerativeTexturesOnce();
        })
        .then(
          () => finish(),
          (error: unknown) => {
            console.error('[MillOS Startup] Procedural texture preloader failed:', error);
            finish(true);
          }
        );
    };
    window.addEventListener('millos:first-frame', startPreload, { once: true });
    if (document.documentElement.dataset.sceneReady === 'true') startPreload();
    return () => {
      cancelled = true;
      finish();
      window.removeEventListener('millos:first-frame', startPreload);
    };
  }, [runtimeMode.benchmark, runtimeMode.artMode]);

  // Initialize AI Engine observers
  useEffect(() => {
    // Benchmarks measure the fixed scene and simulation contract. Background
    // AI decisions are intentionally asynchronous and would make identical
    // visual samples depend on timer phase and prior decision history.
    if (runtimeMode.benchmark) return;

    let active = true;
    let cleanup: (() => void) | undefined;

    import('./utils/aiEngine')
      .then(({ initializeAIEngine }) => {
        if (!active) return;
        cleanup = initializeAIEngine();
      })
      .catch(() => {
        cleanup = undefined;
      });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [runtimeMode.benchmark]);

  // Initialize SCADA system - uses same consolidated subscription
  const enableSCADA = useGraphicsStore((state) => state.graphics.enableSCADA);
  useEffect(() => {
    if (!enableSCADA) {
      return;
    }
    const cleanup = initializeSCADASync();
    return cleanup;
  }, [enableSCADA]);

  // Audio effects for selection
  const prevSelectedMachineRef = useRef(selectedMachine);
  useEffect(() => {
    if (selectedMachine && !prevSelectedMachineRef.current) {
      audioManager.playPanelOpen();
    } else if (!selectedMachine && prevSelectedMachineRef.current) {
      audioManager.playPanelClose();
    }
    prevSelectedMachineRef.current = selectedMachine;
  }, [selectedMachine]);

  // A crash of the scene itself can be the saved game's, and then every reload
  // meets it. One for want of a file or of a graphics context is not.
  const [sceneFault, setSceneFault] = useState(false);
  const wayBack = sceneFault && !runtimeMode.benchmark && <WayBackButton />;

  // WebGL context loss fallback component
  const WebGLErrorFallback = (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-950">
      <ReportStartupCrash />
      <div
        role="alert"
        className="bg-slate-900 border border-amber-500/50 rounded-xl p-8 max-w-md text-center"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="mx-auto mb-4 h-12 w-12 text-amber-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M10.3 3.4 2.2 17.5A2 2 0 0 0 4 20.5h16a2 2 0 0 0 1.7-3L13.7 3.4a2 2 0 0 0-3.4 0Z" />
          <path d="M12 8v5M12 17h.01" />
        </svg>
        <h2 className="text-xl font-bold text-white mb-2">{t('viewStoppedTitle')}</h2>
        <p className="text-slate-300 mb-4">{t('viewStoppedBody')}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex min-h-11 items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg mx-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          {t('reloadApplication')}
        </button>
        {wayBack && <div className="mt-3">{wayBack}</div>}
      </div>
    </div>
  );

  return (
    <div className="relative w-full h-full bg-slate-950">
      <LoadingScreen
        webglUnavailable={adapter === 'unavailable'}
        wayBack={wayBack}
        minimumLoadTimeMs={runtimeMode.benchmark ? 0 : 700}
        recoveryDelayMs={30000}
      />
      <PageTroubleCard />

      {/* Skip links for keyboard navigation - WCAG 2.1 AA */}
      <div className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:top-4 focus-within:left-4 focus-within:z-[100] focus-within:flex focus-within:flex-col focus-within:gap-2">
        <a
          href="#main-content"
          className="inline-flex min-h-11 items-center px-4 py-2 bg-cyan-700 text-white rounded-lg shadow-lg outline-none ring-2 ring-cyan-400 hover:bg-cyan-600 focus:bg-cyan-700"
        >
          {t('skipToMain')}
        </a>
        <a
          href="#navigation-dock"
          className="inline-flex min-h-11 items-center px-4 py-2 bg-cyan-700 text-white rounded-lg shadow-lg outline-none ring-2 ring-cyan-400 hover:bg-cyan-600 focus:bg-cyan-700"
        >
          {t('skipToNavigation')}
        </a>
      </div>

      {/* 3D Canvas keyboard accessibility notice - visible to screen readers */}
      <div role="note" aria-label={t('keyboardNoteLabel')} className="sr-only">
        {t('keyboardNote', { act: walkKeys('act') })}
      </div>

      {showOperationalUI && !deferredUIReady && <StartupInterface />}
      {showOperationalUI && deferredUIReady && (
        <RecoverableFeatureBoundary
          featureName={t('operationsControls')}
          fallbackClassName="fixed left-4 top-4 z-30 max-w-md"
          // Settings, the pace buttons and their way on from a bad save are all inside.
          wayBack={<WayBackButton />}
        >
          <Suspense fallback={<StartupInterface />}>
            <DeferredOperationalUI
              productionSpeed={productionSpeed}
              setProductionSpeed={setProductionSpeed}
              showZones={showZones}
              setShowZones={setShowZones}
              selectedMachine={selectedMachine}
              selectedForklift={selectedForklift}
              onCloseSelection={handleCloseSelection}
              onClearForklift={() => setSelectedForklift(null)}
              showAIPanel={showAIPanel}
              showSCADAPanel={showSCADAPanel}
              onAIPanelChange={setShowAIPanel}
              onSCADAPanelChange={setShowSCADAPanel}
              onFocusMachine={handleFocusMachine}
              isMobile={isMobile}
              touchControls={touchControls}
              isCompactLayout={isCompactLayout}
              isLandscape={isLandscape}
              fpsMode={fpsMode}
              showFpsInstructions={showFpsInstructions}
              onDismissFpsInstructions={() => setShowFpsInstructions(false)}
              qualityNotification={qualityNotification}
              enableAudioReactive={enableAudioReactive}
            />
          </Suspense>
        </RecoverableFeatureBoundary>
      )}

      {/* 3D Canvas with Error Boundary */}
      {touring && <MillTourControls />}
      {canRide && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <RideControls />
          </Suspense>
        </ErrorBoundary>
      )}
      <main
        id="main-content"
        // The opening film lies over the controls, and under the loading cover.
        style={touring || opening ? { zIndex: touring ? 2147483600 : 9998 } : undefined}
        className="absolute inset-0 z-0"
        aria-label={t('mainLabel')}
      >
        <h1 className="sr-only">{t('pageHeading')}</h1>
        {opening && <OpeningSkip onGesture={startSound} />}
        <ErrorBoundary
          key={adapter === 'high-performance' ? 'primary' : 'secondary'}
          fallbackRender={({ error }) =>
            adapter === 'high-performance' &&
            !getStartupSnapshot().opened &&
            /creating WebGL context/i.test(error?.message ?? '')
              ? null
              : WebGLErrorFallback
          }
          onError={(error) => {
            if (!/creating WebGL context/i.test(error.message))
              setSceneFault(!isLoadFailure(error));
            else if (!getStartupSnapshot().opened)
              setAdapter(adapter === 'high-performance' ? 'default' : 'unavailable');
          }}
        >
          <Canvas
            key={`canvas-depth-${enableLogarithmicDepth ? 'log' : 'linear'}`}
            // R3F routes its first ResizeObserver notification through the
            // scroll debounce too. This fixed viewport needs no 50 ms delay.
            // Resize observation stays active; complete-world readiness still
            // controls the loading cover independently of the core frame.
            resize={{ debounce: 0 }}
            // SHADOWS SHIP AT THE DEFAULT PRESET.
            //
            // The shipping default is `medium`, so gating the shadow pass on
            // high/ultra meant every default frame - and every screenshot -
            // rendered with nothing casting a shadow anywhere. There is no
            // amount of tonal authoring that substitutes for that.
            //
            // Three r182 implements PCF but no longer maps PCFSoft to a
            // filtered shader. The old value silently selected BASIC, exposing
            // every shadow texel along the glass facade. Keep the existing map
            // budget and use the renderer's actual filtered path.
            //
            // `low` keeps no shadow pass at all. It also has no composer, so it
            // stays the one tier that is purely forward-rendered.
            shadows={canvasQuality === 'low' ? false : { type: THREE.PCFShadowMap }}
            camera={{
              position: [...SITE_LAYOUT.cameras.overview.position],
              fov: SITE_LAYOUT.cameras.overview.fov,
              near: CAMERA_DEPTH.near,
              far: CAMERA_DEPTH.far,
            }}
            gl={{
              // Context MSAA is immutable, so it must not depend on the tier
              // that created the context: every context gets the same samples.
              // Low has no composer, so these are its only AA - without them
              // rails, kerbs, roof battens and lane paint broke into dashes.
              // Composer tiers draw one full-screen pass into this buffer and
              // carry their own MSAA + SMAA; for them the cost is the canvas
              // resolve. Low measured +0.2 ms (9.4 -> 9.6 ms interior, 9.8 ->
              // 10.1 ms overview, vsync off, inside the spread). Working if a Low frame
              // shows blended silhouettes after a Medium-to-Low downgrade too.
              antialias: true,
              alpha: false,
              // Tone mapping and exposure are NOT set here. R3F re-runs
              // `applyProps(gl, glConfig)` whenever a Canvas prop changes,
              // which would reset the renderer's tone state while the composer
              // has deliberately set NoToneMapping - double tone mapping the
              // frame. They are set once in `onCreated` instead.
              powerPreference: adapter === 'high-performance' ? 'high-performance' : 'default',
              preserveDrawingBuffer: false,
              failIfMajorPerformanceCaveat: false,
              // Logarithmic depth buffer - runtime fallback for persistent z-fighting
              // Toggle in graphics settings if z-fighting persists despite proper polygon offset
              logarithmicDepthBuffer: enableLogarithmicDepth,
            }}
            dpr={canvasDpr(
              screenPixelRatio,
              resolutionScale * adaptiveResolutionFactor,
              canvasQuality
            )}
            onCreated={({ gl }) => {
              // A rebuilt canvas: the old one's loss is deliberate, so stop watching it.
              stopWatchingViewRef.current?.();
              gl.domElement.dataset.millosFpsEntry = 'true';

              // ONE TONE CURVE ON BOTH PATHS.
              //
              // R3F sets ACESFilmicToneMapping during its first `configure()`
              // (no `flat` prop) and never touches it again, so this
              // assignment is the renderer's final word. It has to live in
              // `onCreated` rather than in the `gl` object: `applyProps` re-runs
              // on Canvas prop changes and would fight the composer, which sets
              // NoToneMapping for as long as it is mounted.
              //
              // The composer applies the same Neutral curve at the same
              // exposure, so the `low` tier (no composer) and every other tier
              // agree, and an adaptive-quality downgrade cannot pop the image.
              // Exposure is tier-invariant for the same reason - see
              // `constants/colorGrade.ts`.
              gl.toneMapping = RENDERER_TONE_MAPPING;
              gl.toneMappingExposure = TONE_EXPOSURE;

              // Initialize GPU management systems
              try {
                initKTX2Loader(gl);
                const settings = getGPUSettings();
                gpuResourceManager.setBudget({ total: settings.memoryBudget });
              } catch {
                // GPU management initialization failed - continue without it
              }

              stopWatchingViewRef.current = watchView(gl.domElement);
            }}
          >
            {/* OptimizedSkySystem is the single owner of sky, fog, and celestial time.
                EXPONENTIAL-SQUARED, NOT LINEAR: `THREE.Fog` ramped between two
                distances and then clamped at 1.0, putting the site perimeter at
                radius 255 on a fog factor of 0.46 and everything past 340 on a
                flat wash - the whole middle distance converged to one colour and
                stopped carrying depth. The initial colour is a daylight horizon
                tone rather than the previous near-black '#0a0f1a': the sky only
                overwrites it on its first useFrame, and the old value produced a
                black flash on the first rendered frame. */}
            <fogExp2 attach="fog" args={['#b9dce7', 0.002]} />

            <Suspense fallback={<CoreScenePreview />}>
              <>
                {enablePhysics ? (
                  <ErrorBoundary
                    resetKeys={[enablePhysics]}
                    fallback={
                      <AuthoredMillScene
                        productionSpeed={productionSpeed}
                        showZones={showZones}
                        onSelectMachine={handleSelectMachine}
                        onSelectForklift={handleSelectForklift}
                      />
                    }
                  >
                    <PhysicsScene
                      fpsMode={fpsMode}
                      isMobile={touchControls}
                      orbitControlsRef={orbitControlsRef}
                      productionSpeed={productionSpeed}
                      showZones={showZones}
                      onLockChange={handleLockChange}
                      onSelectMachine={handleSelectMachine}
                      onSelectForklift={handleSelectForklift}
                    />
                  </ErrorBoundary>
                ) : (
                  /* Legacy non-physics mode */
                  <>
                    {fpsMode ? (
                      touchControls ? (
                        <MobileFirstPersonController />
                      ) : (
                        <FirstPersonController onLockChange={handleLockChange} />
                      )
                    ) : (
                      <DeferredOrbitControls
                        ref={orbitControlsRef}
                        onStart={() => useCameraStore.getState().cancelAnimation()}
                        /*
                         * A BENCHMARK OR ART RUN SCRIPTS THE CAMERA, AND THE
                         * ORBIT RIG WAS EDITING THE POSE IT WAS HANDED.
                         *
                         * `OrbitControls.update()` re-derives the camera
                         * position from `target` plus a spherical offset
                         * CLAMPED to [minDistance, maxDistance], so a
                         * `minDistance` of 15 silently dollies any authored
                         * evidence camera composed closer than that. Measured on
                         * this build: `forklift` is composed at 12.33 m from its
                         * subject and rendered from (49.73, 4.37, 34.95) rather
                         * than its declared (48, 3.8, 33) - pushed 2.67 m back
                         * along the view axis, in every art capture, from a pose
                         * no constant in this repo states. The 3 m personnel
                         * exceptions that used to live here were this same bug
                         * being worked around one scene at a time, and they in
                         * turn clamped the tracked personnel cameras out to
                         * exactly 3 m. Nothing could catch it: the frames look
                         * plausible and every gate stays green.
                         *
                         * BOTH of the following are required, which is a
                         * measurement rather than a belief. `enabled={false}`
                         * alone left `forklift` at (49.73, 4.37, 34.95) -
                         * unchanged to the centimetre - so something still calls
                         * `update()` on a disabled instance. Relaxing the limits
                         * is what actually restored the authored pose. The
                         * `enabled` gate is kept because it also stops the
                         * damping integrator and any pointer handling, and
                         * because a measurement run has no user input to serve.
                         *
                         * Benchmark polar limits must also be relaxed: a sun or
                         * moon target lies above the camera, beyond the player
                         * orbit range. A disabled control still clamps on update.
                         */
                        enabled={!runtimeMode.benchmark && !touring && !opening}
                        maxPolarAngle={runtimeMode.benchmark ? Math.PI : ORBIT_POLAR_LIMITS.max}
                        minPolarAngle={runtimeMode.benchmark ? 0 : ORBIT_POLAR_LIMITS.min}
                        minDistance={runtimeMode.benchmark ? 0.25 : 15}
                        maxDistance={runtimeMode.benchmark ? 1000 : 220}
                        target={orbitTarget}
                        enableDamping
                        dampingFactor={0.05}
                        // On mobile, disable rotate (TouchLookHandler handles single-touch rotation)
                        enableRotate={!isMobile}
                        makeDefault
                      />
                    )}

                    <AuthoredMillScene
                      productionSpeed={productionSpeed}
                      showZones={showZones}
                      onSelectMachine={handleSelectMachine}
                      onSelectForklift={handleSelectForklift}
                    />
                  </>
                )}
                <CompleteWorldMarker />
              </>
            </Suspense>

            <StartupReadiness />
            <SpatialAudioTracker />
            <FPSTracker />

            {touring && <MillTourCamera />}
            {opening && <OpeningFilm controls={orbitControlsRef} />}
            {!fpsMode &&
              (!runtimeMode.benchmark || filmsFlight) &&
              !touring &&
              !riding &&
              !opening && (
                <CameraController
                  orbitControlsRef={orbitControlsRef}
                  autoRotateEnabled={autoRotate && !selectedMachine}
                />
              )}

            {/* Mobile touch-to-look handler (inside Canvas for R3F access) */}
            {isMobile && !fpsMode && !touring && !opening && (
              <TouchLookHandler orbitControlsRef={orbitControlsRef} />
            )}
            {canRide && (
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                  <Ride controls={orbitControlsRef} />
                </Suspense>
              </ErrorBoundary>
            )}
            {device.isUpright && !fpsMode && !touring && !runtimeMode.benchmark && <UprightLens />}

            <RuntimeController
              adaptiveEnabled={enableAdaptiveQuality}
              orbitControlsRef={orbitControlsRef}
            />
          </Canvas>
        </ErrorBoundary>
      </main>
    </div>
  );
};

export default App;
