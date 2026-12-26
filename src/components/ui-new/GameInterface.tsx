import React, { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { recoverableLazy } from '../../utils/recoverableLazy';
import { RecoverableFeatureBoundary } from '../ErrorBoundary';
import { Dock, DockMode, DOCK_LABELS } from './dock/Dock';
import { ContextSidebar } from './sidebar/ContextSidebar';
import { StatusHUD } from './hud/StatusHUD';
import { HudResult } from './hud/HudResult';
import { HudQuestion } from './hud/HudQuestion';
import { EmergencyOverlay } from '../EmergencyOverlay';
import { AlertSystem } from '../AlertSystem';
import { MachineData, MachineType } from '../../types';
import {
  PAAnnouncementSystem,
  MiniMap,
  IncidentReplayControls,
  AchievementsPanel,
} from '../GameFeatures';
import { isKeyboardlessTouch } from '../../utils/keyboardlessTouch';
import { useMobileDetection } from '../../hooks/useMobileDetection';
import { useUprightLayout } from '../mobile/uprightLayout';
import { CameraPresetMenu } from '../mobile/CameraPresetMenu';
import { AchievementTracker } from '../../hooks/useAchievementTracker';
import { WORKSPACE_KEY_EVENT, type WorkspaceKeyVerb } from '../../hooks/useKeyboardShortcuts';
import { Datalinks, UnlockNotificationContainer } from '../knowledge';
import { FEATURE_FLAGS } from '../../config/featureFlags';
import { useAINarrationStore, type NarrationEntry } from '../../stores/aiNarrationStore';
import { useKnowledgeIntegration } from '../../hooks/useKnowledgeIntegration';
import { isStandingCriticalAlert, useUIStore } from '../../stores/uiStore';
import { useWalkSubject } from '../../hooks/useWalkLesson';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { KeyboardShortcutsModal } from '../ui/KeyboardShortcutsModal';
import { OnboardingGuide, type OnboardingStep } from './onboarding/OnboardingGuide';
import { useCameraStore } from '../CameraController';
import { getTourCameraPreset } from './onboarding/tourCamera';
import { FirstDeliveryJourney } from './onboarding/PlayableShift';
import { ChronicleEventHost } from '../chronicle/ChronicleEventHost';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { MillOSMusicPlayer } from './MillOSMusicPlayer';
import { WorkplaceAutoplayStatus } from './widgets/WorkplaceParticipation';
import { WorkplaceCompanion } from './widgets/WorkplaceCompanion';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { workplaceOwnsGuidance } from '../../simulation/workplaceImprovement';
import { useT } from '../../i18n';
import { gameInterfaceMessages } from './GameInterface.messages';
import { focusDockItem } from './dock/focusDockItem';
import { installGlassDaylight } from './glass/glassDaylight';
import {
  dispatchOpenWorkspace,
  isOperationsWorkspaceTarget,
  MILLOS_NAV_EVENTS,
  parseDatalinksDetail,
  parseMachineFocusDetail,
} from '../../utils/millosNavigation';
import { REPLAY_GETTING_STARTED_EVENT } from './onboarding/replayGettingStarted';

const LayoutPlanner = recoverableLazy(() =>
  import('./widgets/LayoutPlanner').then((module) => ({ default: module.LayoutPlanner }))
);

// Keys only: the copy is resolved at render so a language switch reaches the tour.
// Each step's copy matches TOUR_CAMERA_PRESETS: silos, milling, packing.
// The ? help is a keyboard shortcut, so its hint is left off for touch players.
const INTRO_STEPS = [
  { titleKey: 'introGrainTitle', contentKey: 'introGrainContent', icon: 'factory', keys: false },
  { titleKey: 'introLookTitle', contentKey: 'introLookContent', icon: 'controls', keys: false },
  { titleKey: 'introFlourTitle', contentKey: 'introFlourContent', icon: 'goal', keys: true },
] as const;

/** Workspaces that exist only as a sidebar panel (overview and production are views). */
const isPanelWorkspace = (mode: DockMode): boolean =>
  mode === 'ai' ||
  mode === 'settings' ||
  mode === 'scada' ||
  mode === 'safety' ||
  mode === 'management' ||
  mode === 'chronicle';

interface GameInterfaceProps {
  productionSpeed: number;
  setProductionSpeed: (v: number) => void;
  showZones: boolean;
  setShowZones: (v: boolean) => void;
  selectedMachine: MachineData | null;
  /** A forklift is selected: App clears the machine when one is picked. */
  forkliftSelected?: boolean;
  onCloseSelection: () => void;
  // Keyboard shortcut state bridge
  showAIPanel?: boolean;
  showSCADAPanel?: boolean;
  onAIPanelChange?: (show: boolean) => void;
  onSCADAPanelChange?: (show: boolean) => void;
  onFocusMachine?: (machineId: string) => void;
}

// The order a finished or skipped tour guides: the active one, else the next
// open one. After a programme the oldest kept order is fulfilled, and seeding it
// ended the replayed tour on a receipt from shifts ago.
const guidedDeliveryOrderId = (campaign: {
  activeOrderId: string | null;
  orders: readonly { id: string; status: string }[];
}): string | null =>
  campaign.activeOrderId ??
  campaign.orders.find((order) => order.status !== 'fulfilled' && order.status !== 'cancelled')
    ?.id ??
  null;

export const GameInterface: React.FC<GameInterfaceProps> = ({
  productionSpeed,
  setProductionSpeed,
  showZones,
  setShowZones,
  selectedMachine,
  forkliftSelected = false,
  onCloseSelection,
  showAIPanel,
  showSCADAPanel,
  onAIPanelChange,
  onSCADAPanelChange,
  onFocusMachine,
}) => {
  const t = useT(gameInterfaceMessages);
  // Mobile detection - hide complex desktop UI on mobile
  const { isCompactLayout, isMobile, isTouchDevice, isUpright } = useMobileDetection();
  const uprightStackRef = useRef<HTMLDivElement>(null);
  useUprightLayout(isUpright, uprightStackRef);
  const keyboardlessTouch = isKeyboardlessTouch(isTouchDevice);

  // Local state for the Dock
  const [activeMode, setActiveMode] = React.useState<DockMode>('overview');
  const mobilePanelVisible = useMobileControlStore((state) => state.mobilePanelVisible);
  const [sidebarVisible, setSidebarVisible] = React.useState(false);
  const sidebarTriggerRef = React.useRef<HTMLElement | null>(null);
  const chatgptReturnHandledRef = React.useRef(false);

  // OAuth returns to the local app before an account-specific model is chosen.
  // Open the appropriate settings entry point rather than leaving the user on
  // an unrelated overview after authorization.
  useEffect(() => {
    if (
      chatgptReturnHandledRef.current ||
      !new URLSearchParams(window.location.search).has('chatgpt')
    )
      return;
    chatgptReturnHandledRef.current = true;
    // One return, one opening: left in the URL, the marker reopened the AI
    // workspace on every later reload, Reset Simulation's included.
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('chatgpt');
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // No history API: the marker stays, as before.
    }
    if (isCompactLayout) useMobileControlStore.getState().openMobilePanel('ai');
    else {
      setActiveMode('ai');
      setSidebarVisible(true);
      onAIPanelChange?.(true);
    }
  }, [isCompactLayout, onAIPanelChange]);

  // The dock's glass tint follows the scene's light (see glassDaylight.ts).
  useEffect(() => installGlassDaylight(), []);

  // Datalinks modal state
  const [datalinksOpen, setDatalinksOpen] = useState(false);
  const [datalinksEntryId, setDatalinksEntryId] = useState<string | null>(null);
  const clearDatalinksEntry = React.useCallback(() => setDatalinksEntryId(null), []);
  const [planningOpen, setPlanningOpen] = useState(false);
  useEffect(() => {
    const open = () => setPlanningOpen(true);
    window.addEventListener('millos:open-layout-planner', open);
    return () => window.removeEventListener('millos:open-layout-planner', open);
  }, []);

  // Keyboard-shortcuts help modal — driven by the ? key (useKeyboardShortcuts
  // toggles uiStore.showShortcuts; this is the only consumer that renders it).
  const showShortcuts = useUIStore((s) => s.showShortcuts);
  const setShowShortcuts = useUIStore((s) => s.setShowShortcuts);
  // Alerts are kept as history and never expire, so only an unacknowledged
  // critical alert holds the quiet/safety UI. Working if Acknowledge or Mark all
  // as read restores music controls, PA flavour and AI reflection, while real
  // safety stops (emergency, drill, crisis) still hold it via safetyStateActive.
  // A SCADA alarm that returned to normal (ISA-18.2 RTN_UNACK) stays listed
  // for acknowledgement but no longer holds this state.
  const hasCriticalAlert = useUIStore((s) => s.alerts.some(isStandingCriticalAlert));
  const fpsMode = useUIStore((s) => s.fpsMode);
  const fpsDragLook = useUIStore((s) => s.fpsDragLook);
  const walkLesson = useWalkSubject() !== null;
  const safetyStateActive = useGameSimulationStore(
    (state) => state.emergencyActive || state.emergencyDrillMode || state.crisisState.active
  );
  // In a compact layout a forklift stop's words need the companions' room too;
  // HudResult counts on it.
  const forkliftStop = useSafetyStore((state) => state.forkliftEmergencyStop);
  const companionsStandAside = safetyStateActive || (isCompactLayout && forkliftStop);
  const setPAContext = useAnnouncementsStore((state) => state.setContext);

  // First-load onboarding intro (persisted flag; shown once ever)
  const hasSeenIntro = useUIStore((s) => s.hasSeenIntro);
  const setHasSeenIntro = useUIStore((s) => s.setHasSeenIntro);
  const journeyVisible = useUIStore((s) => s.journeyVisible);
  const startDeliveryJourney = useUIStore((s) => s.startDeliveryJourney);
  const [introStep, setIntroStep] = useState<number | null>(null);
  // The music player steps aside only for safety: an emergency or drill, or a
  // standing critical alert (unacknowledged and not back to normal). The tour
  // and the guided delivery leave it alone, so a player who opens the playlist
  // or turns lyrics on gets them.
  const musicHeldForSafety = safetyStateActive || hasCriticalAlert;
  // The tour's buttons unmount with it, so its exits hand focus on: to the
  // guided delivery's heading when that card opens, else to the dock.
  // Working if focus never falls to <body> after Start operating, Skip or Close.
  const [focusJourneyHeading, setFocusJourneyHeading] = useState(false);
  const clearJourneyHeadingFocus = React.useCallback(() => setFocusJourneyHeading(false), []);
  const releaseTourClock = React.useCallback(() => {
    // The tour holds the clock through the shared authority and releases only
    // its own hold, so a newer pace choice or another holder is preserved.
    // Working if Start operating, Skip, Close and unmount all resume the pace
    // the visitor had, and a pace chosen during the tour is kept.
    useGameSimulationStore.getState().releaseClock('tour');
  }, []);

  useEffect(() => {
    setPAContext({
      onboarding: introStep !== null,
      scadaFocus: activeMode === 'scada',
      safetyCritical: hasCriticalAlert || safetyStateActive,
    });
    return () => {
      setPAContext({ onboarding: false, scadaFocus: false, safetyCritical: false });
    };
  }, [activeMode, hasCriticalAlert, introStep, safetyStateActive, setPAContext]);

  useEffect(() => {
    if (hasSeenIntro) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const showWhenReady = () => {
      timer = setTimeout(() => {
        useGameSimulationStore.getState().holdClock('tour');
        setIntroStep(0);
      }, 700);
    };
    if (document.documentElement.dataset.sceneReady === 'true') {
      showWhenReady();
    } else {
      window.addEventListener('millos:first-frame', showWhenReady, { once: true });
    }
    return () => {
      window.removeEventListener('millos:first-frame', showWhenReady);
      if (timer) clearTimeout(timer);
      releaseTourClock();
    };
  }, [hasSeenIntro, releaseTourClock]);

  // Replay after an X close: hasSeenIntro was already false, so the effect
  // above does not run again. Start the tour unless it is already showing.
  const introStepRef = React.useRef(introStep);
  introStepRef.current = introStep;
  // Walking away from an open tour is a dismissal for this session. An
  // initial mobile walk still yields to the first tour camera as before.
  useEffect(
    () =>
      useUIStore.subscribe((next, previous) => {
        if (!next.fpsMode || previous.fpsMode || introStepRef.current === null) return;
        introStepRef.current = null;
        releaseTourClock();
        setIntroStep(null);
        useCameraStore.getState().cancelAnimation();
      }),
    [releaseTourClock]
  );
  useEffect(() => {
    const replay = () => {
      if (introStepRef.current !== null) return;
      useGameSimulationStore.getState().holdClock('tour');
      setIntroStep(0);
    };
    window.addEventListener(REPLAY_GETTING_STARTED_EVENT, replay);
    return () => window.removeEventListener(REPLAY_GETTING_STARTED_EVENT, replay);
  }, []);

  useEffect(() => {
    const preset = getTourCameraPreset(introStep);
    if (preset === null) return;
    // Walk mode unmounts the camera controller; leave it first, as the number
    // keys do, or the preset moves nothing now and flies the camera on exit.
    if (useUIStore.getState().fpsMode) useUIStore.getState().setFpsMode(false);
    useCameraStore.getState().setPreset(preset);
  }, [introStep]);

  // Inspection receipts survive compact inspectors hiding the guide itself.
  useEffect(() => {
    if (!journeyVisible || !selectedMachine) return;
    if (
      [
        MachineType.SILO,
        MachineType.ROLLER_MILL,
        MachineType.PLANSIFTER,
        MachineType.PACKER,
      ].includes(selectedMachine.type)
    ) {
      useUIStore.getState().recordMachineInspection(selectedMachine.id);
    }
  }, [journeyVisible, selectedMachine]);

  // A panel workspace has no view of its own: hiding the sidebar leaves it,
  // or the next dock click on it reads as "close" and does nothing visible.
  // Working if Settings opens on the first click after the replayed tour
  // hid it, and closing the Chronicle returns the HUD to Overview.
  const leavePanelWorkspace = () => {
    if (!isPanelWorkspace(activeMode)) return;
    if (activeMode === 'ai') onAIPanelChange?.(false);
    if (activeMode === 'scada') onSCADAPanelChange?.(false);
    setActiveMode('overview');
  };

  // The walk can start at a delivery receipt or inside Overview. Release the
  // panel without returning keyboard focus to the dock behind the walker.
  useEffect(() => {
    const closeForWalk = () => {
      onCloseSelection();
      setSidebarVisible(false);
      leavePanelWorkspace();
    };
    window.addEventListener('millos:walk-shift', closeForWalk);
    return () => window.removeEventListener('millos:walk-shift', closeForWalk);
  });

  const handleIntroNext = () => {
    const next = (introStep ?? 0) + 1;
    if (next >= INTRO_STEPS.length) {
      releaseTourClock();
      setHasSeenIntro(true);
      setIntroStep(null);
      startDeliveryJourney(guidedDeliveryOrderId(useOperationsCampaignStore.getState()));
      setFocusJourneyHeading(true);
      setSidebarVisible(false);
      leavePanelWorkspace();
      return;
    }
    setIntroStep(next);
  };

  const handleIntroBack = () => {
    setIntroStep((step) => Math.max(0, (step ?? 0) - 1));
  };

  // Skipping the tour skips the explanation, not the goal: a stranger who skips
  // still gets the guided first delivery, which has its own close. Closing
  // getting started for the session (X) is the way to dismiss both.
  // Working if Skip leaves a named next action on screen within a second.
  const handleIntroSkip = () => {
    releaseTourClock();
    setHasSeenIntro(true);
    setIntroStep(null);
    useCameraStore.getState().cancelAnimation();
    startDeliveryJourney(guidedDeliveryOrderId(useOperationsCampaignStore.getState()));
    setFocusJourneyHeading(true);
  };

  // The X closes getting started for this session; Escape is a dismissal, so
  // the tour does not return on reload. The guide says which one closed it.
  // Working if Escape sets hasSeenIntro and X leaves it unset.
  const handleIntroClose = (reason?: 'escape') => {
    if (reason === 'escape') setHasSeenIntro(true);
    releaseTourClock();
    setIntroStep(null);
    useCameraStore.getState().cancelAnimation();
    // A guide already open from an earlier session takes focus as it shows;
    // otherwise nothing replaces the tour, so focus goes to the dock, but only
    // from inside the tour: an Escape from the scene keeps W A S D, which a
    // focused dock button blocks. Working if the camera still moves after it.
    if (useUIStore.getState().journeyVisible) setFocusJourneyHeading(true);
    else if (document.activeElement && document.activeElement !== document.body)
      focusDockItem('overview');
  };

  // D14: the AI narration cards (a welcome, a library pointer, an hour-in
  // prompt) told the player what screens are for, and are cut. A trigger
  // still unlocks its library entry in useKnowledgeIntegration; no card shows,
  // and the narration is marked delivered so it does not fire again.
  const markNarrationShown = useAINarrationStore((s) => s.markShown);
  const deliverNarration = React.useCallback(
    (narration: NarrationEntry) => markNarrationShown(narration.id),
    [markNarrationShown]
  );
  const knowledgeIntegration = useKnowledgeIntegration(deliverNarration);

  // Handle Datalinks opened event - unlock the library's narration entry
  const handleDatalinksOpen = () => {
    setDatalinksOpen(true);
    knowledgeIntegration.triggerNarration('library-opened');
  };
  useEffect(() => {
    const openEntry = (event: Event) => {
      if (!FEATURE_FLAGS.KNOWLEDGE_LIBRARY_ENABLED) return;
      const entryId = parseDatalinksDetail((event as CustomEvent<unknown>).detail);
      // A guide replaces the compact sheet. A case was opened from a row in it,
      // so the sheet stays and closing the case lands back on that row.
      if (isCompactLayout && !entryId?.startsWith('school:'))
        useMobileControlStore.getState().closeMobilePanel();
      setDatalinksEntryId(entryId);
      setDatalinksOpen(true);
      knowledgeIntegration.triggerNarration('library-opened');
    };
    window.addEventListener(MILLOS_NAV_EVENTS.openDatalinks, openEntry);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.openDatalinks, openEntry);
  }, [isCompactLayout, knowledgeIntegration]);
  useEffect(() => {
    if (!onFocusMachine) return;
    const focusFromEvent = (event: Event) => {
      const machineId = parseMachineFocusDetail((event as CustomEvent<unknown>).detail);
      if (!machineId) return;
      setDatalinksOpen(false);
      // On compact layouts, ContextSidebar only renders MachineInspector when
      // mobilePanelVisible is false; dismiss any open sheet centrally so every
      // focus trigger (MiniMap, Bell, Autonomy, Energy, AI, Datalinks) reveals
      // both the 3D machine and its inspector.
      if (isCompactLayout) {
        useMobileControlStore.getState().closeMobilePanel();
      }
      onFocusMachine(machineId);
    };
    window.addEventListener(MILLOS_NAV_EVENTS.focusMachine, focusFromEvent);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.focusMachine, focusFromEvent);
  }, [isCompactLayout, onFocusMachine]);

  // Sync external selection with Dock/Sidebar state
  useEffect(() => {
    if (selectedMachine) {
      // Show sidebar when something is selected
      setSidebarVisible(true);
    }
  }, [selectedMachine]);

  // Picking a forklift clears the selected machine (App keeps one selection).
  // Its inspector closes with it, as the sidebar's own close does, rather than
  // fall back to Overview behind the forklift card. The ref holds what the
  // previous commit showed, since this render has already lost the machine.
  // Working if a forklift clicked over a machine inspector closes the sidebar.
  const inspectorShownRef = React.useRef(false);
  useEffect(() => {
    // Any open panel closes too: the card sits over its heading and Close, and
    // opening a panel closes the card, so they never share the screen.
    if (!forkliftSelected || !(inspectorShownRef.current || sidebarVisible)) return;
    setSidebarVisible(false);
    leavePanelWorkspace();
  }, [forkliftSelected]);
  useEffect(() => {
    inspectorShownRef.current = sidebarVisible && !!selectedMachine && activeMode !== 'scada';
  });

  // A switch is one transition. In particular O to I must not close the
  // sidebar just opened for the partner when the SCADA flag falls.
  useEffect(() => {
    const mode = showAIPanel ? 'ai' : showSCADAPanel ? 'scada' : null;
    if (mode) {
      setActiveMode(mode);
      setSidebarVisible(true);
      // SCADA focuses the selected machine. The partner replaces its inspector.
      if (mode === 'ai') onCloseSelection();
    } else if (activeMode === 'ai' || activeMode === 'scada') {
      // A dock or guide route may already have moved elsewhere.
      if (sidebarVisible && (!selectedMachine || activeMode === 'scada')) handleSidebarClose();
      else setActiveMode('overview');
    }
  }, [showAIPanel, showSCADAPanel]);

  // The open panel moves with the layout. A window that narrows, or interface text
  // that grows, brings the sheet in the sidebar's place, and the other way round
  // the sidebar in the sheet's. A machine's Inspector stays: the compact layout
  // shows it in the sidebar too.
  // Working if Settings stays open while its text size crosses from one layout to
  // the other, and no room is kept for a panel that is gone.
  const compactBeforeRef = React.useRef(isCompactLayout);
  React.useLayoutEffect(() => {
    if (compactBeforeRef.current === isCompactLayout) return;
    compactBeforeRef.current = isCompactLayout;
    const sheet = useMobileControlStore.getState();
    if (isCompactLayout) {
      if (!sidebarVisible || (selectedMachine && activeMode !== 'scada')) return;
      setSidebarVisible(false);
      leavePanelWorkspace();
      sheet.openMobilePanel(activeMode);
      return;
    }
    // The sheet closes itself as it goes (MobilePanel); this render still saw it open.
    const mode = sheet.mobilePanelContent;
    if (!mobilePanelVisible || !mode) return;
    sheet.closeMobilePanel();
    useUIStore.getState().requestPanelFocus();
    sidebarTriggerRef.current = null;
    setActiveMode(mode);
    setSidebarVisible(true);
    onAIPanelChange?.(mode === 'ai');
    onSCADAPanelChange?.(mode === 'scada');
    if (mode !== 'scada') onCloseSelection();
  }, [isCompactLayout]);

  // Handler for Dock interactions
  const handleModeChange = (mode: DockMode, trigger?: HTMLElement) => {
    const exactTrigger =
      trigger ??
      document.querySelector<HTMLElement>(`[data-dock-mode="${mode}"]`) ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    sidebarTriggerRef.current = exactTrigger;
    // Walk mode has no camera controller: a preset set now flew the camera
    // away from where the player walked the moment they left it. The panel
    // opens; the view stays theirs. Working if V afterwards keeps the view.
    if (!useUIStore.getState().fpsMode) {
      if (mode === 'production') useCameraStore.getState().setPreset(2);
      if (mode === 'overview') useCameraStore.getState().setPreset(0);
    }

    if (activeMode === mode && isPanelWorkspace(mode)) {
      // Toggle off if clicking the same active mode for panels
      setActiveMode('overview');
      setSidebarVisible(false);
      // Notify parent of panel state changes for keyboard shortcut sync
      if (mode === 'ai') onAIPanelChange?.(false);
      if (mode === 'scada') onSCADAPanelChange?.(false);
    } else {
      setActiveMode(mode);
      // Show sidebar when changing modes
      setSidebarVisible(true);
      // Notify parent of panel state changes for keyboard shortcut sync
      if (mode === 'ai') onAIPanelChange?.(true);
      else if (activeMode === 'ai') onAIPanelChange?.(false);
      if (mode === 'scada') onSCADAPanelChange?.(true);
      else if (activeMode === 'scada') onSCADAPanelChange?.(false);
    }

    // Clear 3D selection when switching modes to show the correct panel
    // This ensures Home/Overview shows the OverviewPanel, not a stale selection
    if (mode !== 'scada') onCloseSelection();
  };

  useEffect(() => {
    const openWorkspace = (event: Event) => {
      const requestedMode = (event as CustomEvent<unknown>).detail;
      // 'chronicle' is the shift card's Restore controls for an incident the
      // Chronicle raised. Working if it opens the Chronicle, never SCADA.
      // 'safety' opens Safety for any panel that routes there. 'ai' is the
      // bell's route to an asked card (proposalCardFocus.ts).
      if (!isOperationsWorkspaceTarget(requestedMode)) return;
      const mode = requestedMode === 'autonomy' ? 'management' : requestedMode;
      if (isCompactLayout) useMobileControlStore.getState().openMobilePanel(mode);
      else {
        // The control that sent this (Take over, the companion's Open) often
        // unmounts as the panel opens; the panel heading takes focus instead.
        // A repair route keeps its own target, the maintenance section, and
        // the AI route its card.
        if (mode !== 'ai' && !useUIStore.getState().maintenanceFocusRequested)
          useUIStore.getState().requestPanelFocus();
        setActiveMode(mode);
        setSidebarVisible(true);
        onAIPanelChange?.(mode === 'ai');
        onSCADAPanelChange?.(mode === 'scada');
        if (mode !== 'scada') onCloseSelection();
      }
    };
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, openWorkspace);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, openWorkspace);
  }, [isCompactLayout, onAIPanelChange, onCloseSelection, onSCADAPanelChange]);

  // N, B, L and M (useKeyboardShortcuts): N opens Overview, whose first card
  // is the shift commitment; L Safety; M the Chronicle; B presses the bell.
  // Each opens as the operations route above does and closes on a second
  // press, as I and O do. Read through a ref, so the listener is added once.
  // Working if each key opens its surface and pressing it again closes it.
  const workspaceKeyRef = React.useRef<(verb: WorkspaceKeyVerb) => void>(() => undefined);
  workspaceKeyRef.current = (verb) => {
    if (verb === 'bell') {
      // StatusHUD keeps the list's open state; its own bell button is the route.
      document.querySelector<HTMLButtonElement>('button[data-notification-bell]')?.click();
      return;
    }
    const mode: DockMode = verb === 'commitment' ? 'overview' : verb;
    if (isCompactLayout) {
      const mobile = useMobileControlStore.getState();
      if (mobile.mobilePanelVisible && mobile.mobilePanelContent === mode)
        mobile.closeMobilePanel();
      else mobile.openMobilePanel(mode);
      return;
    }
    if (sidebarVisible && activeMode === mode && !selectedMachine) {
      handleSidebarClose();
      return;
    }
    if (!useUIStore.getState().maintenanceFocusRequested) useUIStore.getState().requestPanelFocus();
    sidebarTriggerRef.current = null;
    setActiveMode(mode);
    setSidebarVisible(true);
    onAIPanelChange?.(false);
    onSCADAPanelChange?.(false);
    onCloseSelection();
  };
  useEffect(() => {
    const onWorkspaceKey = (event: Event) => {
      const verb = (event as CustomEvent<unknown>).detail;
      if (verb === 'commitment' || verb === 'bell' || verb === 'safety' || verb === 'chronicle')
        workspaceKeyRef.current(verb);
    };
    window.addEventListener(WORKSPACE_KEY_EVENT, onWorkspaceKey);
    return () => window.removeEventListener(WORKSPACE_KEY_EVENT, onWorkspaceKey);
  }, []);

  // On a phone the achievements list opens from the More menu (Dock); on a
  // desktop it lives in Overview's quick actions.
  const showAchievements = useUIStore((s) => s.showAchievements);
  const setShowAchievements = useUIStore((s) => s.setShowAchievements);

  const sidebarFocusFrameRef = React.useRef<number | null>(null);
  useEffect(() => {
    if (sidebarVisible && sidebarFocusFrameRef.current !== null) {
      cancelAnimationFrame(sidebarFocusFrameRef.current);
      sidebarFocusFrameRef.current = null;
    }
  }, [sidebarVisible]);
  useEffect(
    () => () => {
      if (sidebarFocusFrameRef.current !== null) cancelAnimationFrame(sidebarFocusFrameRef.current);
    },
    []
  );

  const handleSidebarClose = () => {
    const closingMode = activeMode;

    // Clear any selection first
    onCloseSelection();
    setSidebarVisible(false);

    // If we are in a panel workspace, go back to overview, notifying the
    // parent so the I and O keyboard toggles stay in sync.
    leavePanelWorkspace();

    if (sidebarFocusFrameRef.current !== null) cancelAnimationFrame(sidebarFocusFrameRef.current);
    sidebarFocusFrameRef.current = requestAnimationFrame(() => {
      sidebarFocusFrameRef.current = null;
      const rememberedTrigger = sidebarTriggerRef.current;
      // A workspace with no button of its own on this dock (SCADA, in More)
      // hands focus to Overview rather than to the page.
      const fallbackTrigger =
        document.querySelector<HTMLElement>(`[data-dock-mode="${closingMode}"]`) ??
        document.querySelector<HTMLElement>('[data-dock-mode="overview"]');
      (rememberedTrigger?.isConnected ? rememberedTrigger : fallbackTrigger)?.focus();
    });
  };

  const introStepDef = introStep !== null ? INTRO_STEPS[introStep] : undefined;
  const introStepCopy: OnboardingStep | null = introStepDef
    ? {
        title: t(introStepDef.titleKey),
        content:
          introStepDef.keys && !isMobile && !keyboardlessTouch
            ? `${t(introStepDef.contentKey)} ${t('introKeyboardHint')}`
            : t(introStepDef.contentKey),
        icon: introStepDef.icon,
      }
    : null;

  // A wear notice selects its unit so the Inspector opens on Maintain. SCADA
  // shows no Inspector for a selection, so there the notice takes the repair
  // route (StatusHUD falls back to it without a focus route).
  // Working if a wear notice opens the unit's Maintain, or the work orders in SCADA.
  const hudFocusMachine = activeMode === 'scada' ? undefined : onFocusMachine;

  // What is on the screen: the compact layout has a sidebar only for a machine.
  const isSidebarVisible = sidebarVisible && (!isCompactLayout || selectedMachine !== null);
  // One slot predicate with ProductionTargetWidget, so the two never overlap.
  const hasWorkingAgreement = useWorkplaceStore((store) => workplaceOwnsGuidance(store.workplace));
  const quietSlotAvailable =
    introStep === null &&
    !journeyVisible &&
    activeMode === 'overview' &&
    !isSidebarVisible &&
    !mobilePanelVisible &&
    !fpsMode &&
    !hasCriticalAlert &&
    !companionsStandAside &&
    !showShortcuts;

  return (
    <div
      className="absolute inset-0 pointer-events-none select-none"
      style={
        {
          '--millos-sidebar-width':
            selectedMachine && activeMode !== 'scada' ? 'min(19rem, 42vw)' : 'min(24rem, 42vw)',
        } as React.CSSProperties
      }
      data-testid="game-interface"
      hidden={walkLesson}
      // src/index.css gives a compact layout's Inspector, and what is beside it, their places.
      data-compact-layout={isCompactLayout ? '' : undefined}
      data-on-foot={fpsMode ? '' : undefined}
      data-active-mode={activeMode}
      data-sidebar-visible={isSidebarVisible}
      aria-hidden={walkLesson || (isCompactLayout && mobilePanelVisible) ? true : undefined}
      inert={walkLesson || (isCompactLayout && mobilePanelVisible) ? true : undefined}
    >
      {/* On an upright phone everything down to the music player is one column
          (src/index.css, uprightLayout.ts), so no two can meet however their
          words wrap; in every other layout each places itself and this wrapper
          has no box. One tree for both, so turning the phone remounts nothing. */}
      <div ref={uprightStackRef} data-upright-stack="" className="contents">
        {/* 1. Top HUD Layer - Desktop only (draggable, complex interactions) */}
        {!isCompactLayout && (
          <StatusHUD
            compact={fpsMode && !isSidebarVisible}
            workspace={activeMode === 'production' ? t('productionFloor') : DOCK_LABELS[activeMode]}
            onFocusMachine={hudFocusMachine}
          />
        )}

        {/* 1b. Compact layout: the same bell and held-clock chip, without the
          metrics row. Inert under an open sheet, so it goes with it. */}
        {isCompactLayout && !mobilePanelVisible && (
          <StatusHUD compact upright={isUpright} onFocusMachine={hudFocusMachine} />
        )}
        <HudResult
          compact={isCompactLayout}
          covered={isCompactLayout && mobilePanelVisible}
          onFocusMachine={hudFocusMachine}
        >
          {/* The partner's waiting question, above the result in one column, so
            the two never overlap. A compact sheet makes this layer inert. */}
          <HudQuestion covered={isCompactLayout && mobilePanelVisible} />
        </HudResult>

        {/* 2. Emergency Flasher - Always visible */}
        <EmergencyOverlay />

        {/* 3. Toast Notifications - Always visible */}
        <AlertSystem />

        {/* 3b. Knowledge Unlock Notifications */}
        {FEATURE_FLAGS.KNOWLEDGE_UNLOCK_TOASTS_ENABLED && (
          <UnlockNotificationContainer onOpenLibrary={handleDatalinksOpen} />
        )}

        {/* 4. Immersion Overlays - PA announcements work on mobile, others are desktop only */}
        <PAAnnouncementSystem />
        {/* Achievements progress independently of the map and layout. */}
        <AchievementTracker />
        {(!isCompactLayout || (fpsMode && !mobilePanelVisible)) && (
          <MiniMap compact={isCompactLayout} />
        )}
        <IncidentReplayControls />

        {/* A compact sheet owns this space. Keep the player mounted so playback continues. */}
        <div data-upright-row="" className="contents">
          <div
            className="min-w-0 flex-1"
            hidden={(isCompactLayout && mobilePanelVisible) || (fpsMode && !isMobile)}
          >
            <MillOSMusicPlayer
              sidebarVisible={!isCompactLayout && isSidebarVisible}
              distractionFree={
                musicHeldForSafety ||
                isSidebarVisible ||
                mobilePanelVisible ||
                (fpsMode && !isMobile)
              }
              attentionHeld={musicHeldForSafety}
            />
          </div>
          {/* An upright phone has no corner free for it (MobileControlsOverlay). */}
          {isUpright && !mobilePanelVisible && !fpsMode && <CameraPresetMenu inRow />}
        </div>
      </div>

      {/* 5. Bottom Dock - Always visible (adapts to mobile) */}
      <Dock
        activeMode={activeMode}
        sidebarVisible={!isCompactLayout && isSidebarVisible}
        onModeChange={handleModeChange}
        onDatalinksOpen={FEATURE_FLAGS.KNOWLEDGE_LIBRARY_ENABLED ? handleDatalinksOpen : undefined}
      />

      {/* 7. Right Context Sidebar. In the compact layout the phone sheet hosts the
          workspaces, but it has no machine page, so a picked machine's
          Inspector still opens here (unless a sheet holds the screen). */}
      {(!isCompactLayout || (selectedMachine !== null && !mobilePanelVisible)) && (
        <ContextSidebar
          mode={activeMode}
          isVisible={isSidebarVisible}
          onClose={handleSidebarClose}
          selectedMachine={selectedMachine}
          productionSpeed={productionSpeed}
          setProductionSpeed={setProductionSpeed}
          showZones={showZones}
          setShowZones={setShowZones}
          onFocusMachine={onFocusMachine}
        />
      )}

      {/* 8. Datalinks Modal */}
      {planningOpen &&
        createPortal(
          // Its only close lives inside the planner, so a failed chunk needs one here.
          <RecoverableFeatureBoundary
            featureName={t('logisticsPlanning')}
            onDismiss={() => setPlanningOpen(false)}
          >
            <Suspense
              fallback={
                <div
                  role="status"
                  className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950 text-slate-100"
                >
                  {t('loadingLogisticsPlanning')}
                </div>
              }
            >
              <LayoutPlanner onClose={() => setPlanningOpen(false)} />
            </Suspense>
          </RecoverableFeatureBoundary>,
          document.body
        )}
      {/* On the body, because this host is hidden behind a desk on foot and
          inert behind a compact sheet, and a case opens over both. */}
      {FEATURE_FLAGS.KNOWLEDGE_LIBRARY_ENABLED &&
        createPortal(
          <Datalinks
            isOpen={datalinksOpen}
            onClose={() => setDatalinksOpen(false)}
            requestedEntryId={datalinksEntryId}
            onRequestedEntryHandled={clearDatalinksEntry}
          />,
          document.body
        )}

      {(!isCompactLayout || !mobilePanelVisible) && <WorkplaceAutoplayStatus />}
      {hasWorkingAgreement && quietSlotAvailable && (
        <WorkplaceCompanion onOpen={() => dispatchOpenWorkspace('autonomy')} />
      )}

      {/* The tour owns the quiet onboarding slot. */}
      {introStep !== null && introStepCopy && (
        <OnboardingGuide
          step={introStepCopy}
          stepIndex={introStep}
          stepCount={INTRO_STEPS.length}
          onNext={handleIntroNext}
          onBack={handleIntroBack}
          onSkip={handleIntroSkip}
          onClose={handleIntroClose}
        />
      )}

      {/* Operational guidance remains useful alongside alarm notifications.
          Historical notifications have no live condition lifecycle; actual safety stops do. */}
      {journeyVisible &&
        introStep === null &&
        !fpsMode &&
        !companionsStandAside &&
        !showShortcuts &&
        (!isCompactLayout || !mobilePanelVisible) && (
          <FirstDeliveryJourney
            selectedMachine={selectedMachine}
            focusHeadingOnMount={focusJourneyHeading}
            onHeadingFocused={clearJourneyHeadingFocus}
            // A keyboard route to the opening lesson: the same selection and
            // camera flight as clicking the machine. On a desktop the inspector
            // opens in the sidebar, whose heading takes focus.
            onInspectMachine={
              onFocusMachine
                ? (machineId) => {
                    if (!isCompactLayout) useUIStore.getState().requestPanelFocus();
                    onFocusMachine(machineId);
                  }
                : undefined
            }
            onOpenWorkspace={(mode) => {
              if (isCompactLayout) useMobileControlStore.getState().openMobilePanel(mode);
              else {
                setActiveMode(mode);
                setSidebarVisible(true);
                // Leaves the AI workspace like every other route, so the
                // next I press opens it instead of only clearing its flag.
                onAIPanelChange?.(false);
                onSCADAPanelChange?.(mode === 'scada');
                if (mode !== 'scada') onCloseSelection();
              }
            }}
          />
        )}

      {/* Mill Chronicle decisions: events, upkeep shortfall, duct fire. On a
          desktop walk they wait while the mouse is captured and show as soon as
          the cursor is free (Escape, or drag controls); a phone never captures
          it, and there its Decide closed the sheet and opened nothing. */}
      <ChronicleEventHost
        hidden={
          introStep !== null || (fpsMode && !isCompactLayout && !fpsDragLook) || showShortcuts
        }
      />

      {isCompactLayout && showAchievements && (
        <AchievementsPanel onClose={() => setShowAchievements(false)} />
      )}

      {/* 10. Keyboard Shortcuts Help (? key) */}
      <KeyboardShortcutsModal isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />
    </div>
  );
};
