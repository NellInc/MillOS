import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Camera,
  Clapperboard,
  Factory,
  Brain,
  Activity,
  Shield,
  Settings,
  Eye,
  Maximize,
  Minimize,
  Heart,
  Database,
  MoreHorizontal,
  Route,
  ScrollText,
  Trophy,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { audioManager } from '../../../utils/audioManager';
import { useUIStore } from '../../../stores/uiStore';
import { LINE_RESTART_ALERT_ID, useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { questionsForPlayer } from '../../../systems/playRhythm';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { chronicleActionableCount } from '../../chronicle/ChronicleOverview';
import { useMobileDetection } from '../../../hooks/useMobileDetection';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { formatFixed, translate, useT } from '../../../i18n';
import { dockMessages } from './Dock.messages';
import { settingsPanelMessages } from '../panels/SettingsPanel.messages';
import { pictureMessages } from '../picture.messages';
import { startMillTour } from '../startMillTour';
import { takePicture } from '../../../utils/takePicture';

export type DockMode =
  | 'overview'
  | 'production'
  | 'ai'
  | 'scada'
  | 'management'
  | 'safety'
  | 'chronicle'
  | 'settings';

interface DockProps {
  activeMode: DockMode;
  onModeChange: (mode: DockMode, trigger?: HTMLElement) => void;
  onDatalinksOpen?: () => void;
  sidebarVisible?: boolean;
}

export const Dock: React.FC<DockProps> = ({
  activeMode,
  onModeChange,
  onDatalinksOpen,
  sidebarVisible = false,
}) => {
  const t = useT(dockMessages);
  const tSettings = useT(settingsPanelMessages);
  const tPicture = useT(pictureMessages);
  const reducedMotion = useReducedMotion();
  const fpsMode = useUIStore((state) => state.fpsMode);
  const toggleFpsMode = useUIStore((state) => state.toggleFpsMode);
  const setShowAchievements = useUIStore((state) => state.setShowAchievements);
  const lineRestartPending = useUIStore((state) =>
    state.alerts.some((alert) => alert.id === LINE_RESTART_ALERT_ID && !alert.acknowledged)
  );
  const forkliftStop = useSafetyStore((state) => state.forkliftEmergencyStop);
  const emergencyActive = useGameSimulationStore(
    (state) => state.emergencyActive || state.emergencyDrillMode
  );
  // The questions the HUD names one at a time (HudQuestion), counted on the
  // button that opens them: the partner's own, or Overview on a phone, whose
  // sheet leads with the cards. Working if the badge is there with More closed.
  const questionCount = usePartnerProposalStore((state) => questionsForPlayer(state).length);
  const newDatalinksCount = useKnowledgeStore((state) =>
    onDatalinksOpen ? state.newEntries.size : 0
  );
  // Scalar Chronicle badge selectors: Dock stays quiet when unrelated Chronicle
  // fields (funds, ledger, crop progress) or non-Chronicle incidents change.
  const chronicleBaseCount = useChronicleStore((state) =>
    chronicleActionableCount(state.chronicle, [])
  );
  const chronicleOwnedIdsKey = useChronicleStore((state) =>
    state.chronicle.status === 'active'
      ? state.chronicle.ownedIncidents.map((owned) => owned.incidentId).join('|')
      : ''
  );
  const chronicleOwnedOpenCount = useOperationsCampaignStore((state) => {
    if (!chronicleOwnedIdsKey) return 0;
    const ownedIds = new Set(chronicleOwnedIdsKey.split('|'));
    return state.incidents.filter(
      (incident) => incident.phase !== 'resolved' && ownedIds.has(incident.id)
    ).length;
  });
  const chronicleCount = chronicleBaseCount + chronicleOwnedOpenCount;
  const safetyCount = (lineRestartPending ? 1 : 0) + (forkliftStop || emergencyActive ? 1 : 0);
  const { isMobile, isCompactLayout } = useMobileDetection();
  const moreBadgeCount = newDatalinksCount + (isCompactLayout ? chronicleCount : 0);
  const describeAwaiting = (count: number) =>
    count > 0 ? t('awaitingItems', { count: formatFixed(count, 0), n: count }) : undefined;
  const describeQuestions = (count: number) =>
    count > 0 ? t('openQuestions', { count: formatFixed(count, 0), n: count }) : undefined;
  const describeNewEntries = (count: number) =>
    count > 0 ? t('newEntriesCount', { count: formatFixed(count, 0), n: count }) : undefined;
  const openMobilePanel = useMobileControlStore((state) => state.openMobilePanel);
  // The compact layout opens sheets and never changes the sidebar's
  // activeMode, so there the dock marks the open sheet (and nothing while
  // none is open) rather than a sidebar workspace that is not shown.
  // Working if the Safety sheet lights Safety, not Overview.
  const mobilePanelVisible = useMobileControlStore((state) => state.mobilePanelVisible);
  const mobilePanelContent = useMobileControlStore((state) => state.mobilePanelContent);
  const shownMode: DockMode | null = isCompactLayout
    ? mobilePanelVisible
      ? (mobilePanelContent ?? null)
      : null
    : activeMode;

  // Fullscreen state (mobile only)
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Check if fullscreen is actually supported (iOS Safari doesn't support it)
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const isSupported = !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen);
    setFullscreenSupported(isSupported);

    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      setIsFullscreen(!!(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const closeFocusFrameRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (closeFocusFrameRef.current !== null) cancelAnimationFrame(closeFocusFrameRef.current);
    },
    []
  );

  useEffect(() => {
    if (!moreOpen) return;
    if (closeFocusFrameRef.current !== null) {
      cancelAnimationFrame(closeFocusFrameRef.current);
      closeFocusFrameRef.current = null;
    }
    const closeOnOutside = (event: Event) => {
      // A click in a modal opened over the menu, or on its backdrop, is not a
      // click away from it: closing here unmounted the item that modal hands
      // focus back to.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!moreMenuRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const menuItems = () =>
      Array.from(moreMenuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      // A modal opened over the menu (? on a menu item opens the keyboard
      // help) owns every key: this capture listener took its Escape, closing
      // the menu behind it and leaving the help open with focus outside it,
      // and its Tab unmounted the item the help hands focus back to.
      // Working if Escape closes the help first and returns to the menu item.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      // Tab leaves a menu and closes it, as the menu-button pattern does. Left
      // open, this capture listener kept taking the arrow keys (and Escape)
      // from whatever focus moved on to: a slider, a list, the sidebar.
      // Working if the arrows act where focus is once it has left.
      if (event.key === 'Tab') {
        setMoreOpen(false);
        return;
      }
      if (
        (event.key === 'ArrowDown' ||
          event.key === 'ArrowUp' ||
          event.key === 'Home' ||
          event.key === 'End') &&
        (document.activeElement === document.body ||
          moreMenuRef.current?.contains(document.activeElement))
      ) {
        // role="menu" promises arrow, Home and End movement; keep that promise.
        const items = menuItems();
        if (items.length === 0) return;
        event.preventDefault();
        if (event.key === 'Home') {
          items[0]?.focus();
          return;
        }
        if (event.key === 'End') {
          items[items.length - 1]?.focus();
          return;
        }
        const index = items.indexOf(document.activeElement as HTMLElement);
        const step = event.key === 'ArrowDown' ? 1 : items.length - 1;
        items[(Math.max(index, 0) + (index === -1 ? 0 : step)) % items.length]?.focus();
        return;
      }
      if (event.key !== 'Escape') return;
      // Capture phase + stopPropagation: Escape dismisses only the menu, not
      // the sidebar workspace or the selection underneath it.
      event.preventDefault();
      event.stopPropagation();
      setMoreOpen(false);
      if (closeFocusFrameRef.current !== null) cancelAnimationFrame(closeFocusFrameRef.current);
      closeFocusFrameRef.current = requestAnimationFrame(() => {
        closeFocusFrameRef.current = null;
        moreMenuTriggerRef.current?.focus();
      });
    };
    // Move focus into the menu on open, as a menu role implies.
    const openFrame = requestAnimationFrame(() => menuItems()[0]?.focus());
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('mousedown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      cancelAnimationFrame(openFrame);
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [moreOpen]);

  const toggleFullscreen = useCallback(async () => {
    try {
      // Tracked state covers prefixed WebKit, where fullscreenElement is absent.
      if (!isFullscreen) {
        const docEl = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void>;
        };
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      } else {
        const doc = document as Document & {
          webkitExitFullscreen?: () => Promise<void>;
        };
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
    } catch {
      // Fullscreen request failed - silently continue
    }
  }, [isFullscreen]);

  // A workspace that lives in the More menu lights its trigger: SCADA on a
  // desktop; the partner, the Chronicle and Autonomy on a phone.
  const moreActive =
    fpsMode ||
    (isCompactLayout
      ? shownMode === 'ai' || shownMode === 'chronicle' || shownMode === 'management'
      : shownMode === 'scada');

  // On mobile, clicking a dock item opens the mobile panel instead of sidebar
  const handleModeChange = (mode: DockMode, trigger?: HTMLElement) => {
    if (mode === 'overview' || mode === 'production') audioManager.playClick?.();
    else if (!isCompactLayout && activeMode === mode) audioManager.playPanelClose?.();
    else audioManager.playPanelOpen?.();
    if (isCompactLayout) {
      openMobilePanel(mode);
    } else {
      onModeChange(mode, trigger);
    }
  };

  const handleMoreModeChange = (mode: DockMode) => {
    moreMenuTriggerRef.current?.focus();
    handleModeChange(mode, moreMenuTriggerRef.current ?? undefined);
    setMoreOpen(false);
  };

  // On foot keep the workspace buttons and their badges within reach,
  // without the full dashboard. Panel routing still follows the device.
  const iconsOnly = isCompactLayout || (fpsMode && !sidebarVisible);
  // Stay centred in the viewport until the panel requires us to move left.
  // When the remaining workspace is narrower than the dock, centre in that space.
  const workspaceWidth = 'calc(100vw - var(--millos-sidebar-width, min(24rem, 42vw)))';

  return (
    <nav
      id="navigation-dock"
      data-dock-layout={isCompactLayout ? 'compact' : 'wide'}
      // The open menu reaches up into a waiting Chronicle decision, which is
      // z-50 too and drawn later: on a phone it covered the upper half.
      className={`millos-glass fixed bottom-6 left-1/2 -translate-x-1/2 rounded-2xl flex items-center pointer-events-auto ${
        moreOpen ? 'z-[51]' : 'z-50'
      } ${
        isCompactLayout
          ? 'p-1 gap-0.5 max-w-[calc(100vw-1rem)]'
          : iconsOnly
            ? 'w-[21rem] p-1 justify-between'
            : 'p-0 gap-0 w-[min(48rem,calc(100vw-2rem))]'
      }`}
      aria-label={t('navLabel')}
      role="navigation"
      style={
        isCompactLayout
          ? {
              // No side margins: beside a notch they moved it off the middle,
              // which is far from either edge.
              paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
            }
          : sidebarVisible
            ? {
                left: `min(50vw, max(calc(${workspaceWidth} / 2), calc(${workspaceWidth} - 25rem)))`,
                maxWidth: `calc(${workspaceWidth} - 2rem)`,
              }
            : undefined
      }
    >
      <DockItem
        mode="overview"
        icon={<Factory size={24} aria-hidden="true" />}
        label={t('itemOverview')}
        isActive={shownMode === 'overview'}
        onClick={(trigger) => handleModeChange('overview', trigger)}
        isMobile={iconsOnly}
        badgeCount={isCompactLayout ? questionCount : 0}
        badgeDescription={describeQuestions(questionCount)}
      />
      {/* Overview and Production opened one panel and differed only in the
          camera (report 09 F7), so Overview is the one entry. 'production'
          stays a DockMode for the sheets and routes that still name it. */}
      {!isCompactLayout && (
        <DockItem
          mode="management"
          icon={<Heart size={24} aria-hidden="true" />}
          label={t('itemManagement')}
          isActive={shownMode === 'management'}
          onClick={(trigger) => handleModeChange('management', trigger)}
          isMobile={iconsOnly}
        />
      )}
      {!isCompactLayout && (
        <DockItem
          mode="chronicle"
          icon={<ScrollText size={24} aria-hidden="true" />}
          label={t('itemChronicle')}
          isActive={shownMode === 'chronicle'}
          onClick={(trigger) => handleModeChange('chronicle', trigger)}
          isMobile={iconsOnly}
          badgeCount={chronicleCount}
          badgeDescription={describeAwaiting(chronicleCount)}
        />
      )}
      <DockItem
        mode="safety"
        icon={<Shield size={24} aria-hidden="true" />}
        label={t('itemSafety')}
        isActive={shownMode === 'safety'}
        onClick={(trigger) => handleModeChange('safety', trigger)}
        isMobile={iconsOnly}
        badgeCount={safetyCount}
        badgeTone="amber"
        badgeDescription={describeAwaiting(safetyCount)}
      />
      {/* The partner is what the game is played with, so on a desktop it has
          the slot and SCADA is in More (key O, and every link that names it). */}
      {isCompactLayout ? (
        <DockItem
          mode="scada"
          icon={<Activity size={26} aria-hidden="true" />}
          label={t('itemScada')}
          isActive={shownMode === 'scada'}
          onClick={(trigger) => handleModeChange('scada', trigger)}
          isMobile={iconsOnly}
        />
      ) : (
        <DockItem
          mode="ai"
          icon={<Brain size={24} aria-hidden="true" />}
          label={t('menuAiPartner')}
          isActive={shownMode === 'ai'}
          onClick={(trigger) => handleModeChange('ai', trigger)}
          isMobile={iconsOnly}
          badgeCount={questionCount}
          badgeDescription={describeQuestions(questionCount)}
        />
      )}
      <DockItem
        mode="settings"
        icon={<Settings size={24} aria-hidden="true" />}
        label={t('itemSettings')}
        isActive={shownMode === 'settings'}
        onClick={(trigger) => handleModeChange('settings', trigger)}
        isMobile={iconsOnly}
      />

      {/* Compact: the menu is centred on the dock, not on its last button. At
          150% interface text it ran off the left edge of a phone held upright. */}
      <div
        className={`shrink-0 border-l border-white/10 pl-1 ${isCompactLayout ? '' : 'relative'}`}
        ref={moreMenuRef}
      >
        <button
          ref={moreMenuTriggerRef}
          type="button"
          onClick={() => setMoreOpen((open) => !open)}
          aria-label={t('moreLabel')}
          aria-description={describeAwaiting(moreBadgeCount)}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          className={`relative min-h-[44px] min-w-[44px] rounded-xl p-2 text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset ${
            moreActive ? 'bg-cyan-400/15 text-cyan-300' : ''
          }`}
        >
          <MoreHorizontal size={24} aria-hidden="true" />
          {moreBadgeCount > 0 && (
            <span
              aria-hidden="true"
              data-dock-badge="more"
              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-400 px-1 text-[0.6875rem] font-bold tabular-nums text-slate-950 ring-2 ring-[#071722]"
            >
              {moreBadgeCount > 9 ? '9+' : formatFixed(moreBadgeCount, 0)}
            </span>
          )}
        </button>
        {moreOpen && (
          <div
            role="menu"
            aria-label={t('moreLabel')}
            // Capped and scrolling: on a landscape phone the menu was taller
            // than the room above the dock and its first item ran off the top.
            className={`absolute bottom-full mb-2 max-h-[calc(100dvh-6rem)] w-60 overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-slate-950/98 p-1.5 shadow-2xl ${
              isCompactLayout ? 'left-1/2 max-w-[calc(100vw-1rem)] -translate-x-1/2' : 'right-0'
            }`}
          >
            {isCompactLayout ? (
              <button
                role="menuitem"
                type="button"
                data-dock-mode="ai"
                aria-current={shownMode === 'ai' ? 'page' : undefined}
                aria-description={describeQuestions(questionCount)}
                onClick={() => handleMoreModeChange('ai')}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Brain size={18} aria-hidden="true" />
                {t('menuAiPartner')}
                {questionCount > 0 && (
                  <span
                    aria-hidden="true"
                    data-dock-badge="ai"
                    className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-cyan-500/25 px-1.5 text-[0.6875rem] font-bold tabular-nums text-cyan-200"
                  >
                    {questionCount > 9 ? '9+' : formatFixed(questionCount, 0)}
                  </span>
                )}{' '}
                <kbd className={`${questionCount > 0 ? '' : 'ml-auto '}text-xs text-slate-300`}>
                  I
                </kbd>
              </button>
            ) : (
              <button
                role="menuitem"
                type="button"
                data-dock-mode="scada"
                aria-current={shownMode === 'scada' ? 'page' : undefined}
                onClick={() => handleMoreModeChange('scada')}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Activity size={18} aria-hidden="true" />
                {t('itemScada')} <kbd className="ml-auto text-xs text-slate-300">O</kbd>
              </button>
            )}
            {isCompactLayout && (
              <>
                <button
                  role="menuitem"
                  type="button"
                  aria-current={shownMode === 'management' ? 'page' : undefined}
                  onClick={() => handleMoreModeChange('management')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Heart size={18} aria-hidden="true" />
                  {t('menuManagement')}
                </button>
                <button
                  role="menuitem"
                  type="button"
                  data-dock-mode="chronicle"
                  aria-current={shownMode === 'chronicle' ? 'page' : undefined}
                  aria-description={describeAwaiting(chronicleCount)}
                  onClick={() => handleMoreModeChange('chronicle')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ScrollText size={18} aria-hidden="true" />
                  {t('itemChronicle')}
                  {chronicleCount > 0 && (
                    <span
                      aria-hidden="true"
                      data-dock-badge="chronicle"
                      className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-cyan-500/25 px-1.5 text-[0.6875rem] font-bold tabular-nums text-cyan-200"
                    >
                      {chronicleCount > 9 ? '9+' : formatFixed(chronicleCount, 0)}
                    </span>
                  )}
                </button>
                {/* On a desktop the list is in Overview's quick actions; a
                    phone's Overview sheet has none (report 09 F3). */}
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    moreMenuTriggerRef.current?.focus();
                    setShowAchievements(true);
                    setMoreOpen(false);
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Trophy size={18} aria-hidden="true" />
                  {t('menuAchievements')}
                </button>
              </>
            )}
            {onDatalinksOpen && (
              <button
                role="menuitem"
                type="button"
                aria-description={describeNewEntries(newDatalinksCount)}
                onClick={() => {
                  moreMenuTriggerRef.current?.focus();
                  onDatalinksOpen();
                  setMoreOpen(false);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Database size={18} aria-hidden="true" />
                {t('menuDatalinks')}
                {newDatalinksCount > 0 && (
                  <span
                    aria-hidden="true"
                    data-dock-badge="datalinks"
                    className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-cyan-500/25 px-1.5 text-[0.6875rem] font-bold tabular-nums text-cyan-200"
                  >
                    {newDatalinksCount > 9 ? '9+' : formatFixed(newDatalinksCount, 0)}
                  </span>
                )}
              </button>
            )}
            {/* The layout planner is an engineering tool (plan 7.8, owner's
                choice): it opens from here, on a phone as on a desktop. */}
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                moreMenuTriggerRef.current?.focus();
                window.dispatchEvent(new Event('millos:open-layout-planner'));
                setMoreOpen(false);
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Route size={18} aria-hidden="true" />
              {t('menuLogistics')}
            </button>
            {/* On foot the tour cannot start; the item says so as Settings
                does, and stays in the arrow keys' round. */}
            <button
              role="menuitem"
              type="button"
              aria-disabled={fpsMode}
              onClick={() => {
                if (fpsMode) return;
                moreMenuTriggerRef.current?.focus();
                startMillTour(reducedMotion);
                setMoreOpen(false);
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 aria-disabled:cursor-not-allowed aria-disabled:opacity-75"
            >
              <Clapperboard size={18} className="shrink-0" aria-hidden="true" />
              {tSettings(fpsMode ? 'tourWalking' : 'startMillTour')}
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                moreMenuTriggerRef.current?.focus();
                void takePicture();
                setMoreOpen(false);
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Camera size={18} className="shrink-0" aria-hidden="true" />
              {tPicture('save')} <kbd className="ml-auto text-xs text-slate-300">9</kbd>
            </button>
            <button
              role="menuitemcheckbox"
              type="button"
              aria-checked={fpsMode}
              onClick={() => {
                moreMenuTriggerRef.current?.focus();
                toggleFpsMode();
                setMoreOpen(false);
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Eye size={18} className="shrink-0" aria-hidden="true" />
              {t('menuFirstPerson')} <kbd className="ml-auto text-xs text-slate-300">V</kbd>
            </button>
          </div>
        )}
      </div>

      {/* Fullscreen Toggle (mobile only, when supported) */}
      {isMobile && fullscreenSupported && (
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? t('exitFullscreen') : t('enterFullscreen')}
          title={isFullscreen ? t('exitFullscreen') : t('enterFullscreen')}
          className={`relative rounded-xl transition-all motion-reduce:transition-none p-2 min-w-[44px] min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset ${
            isFullscreen
              ? 'bg-cyan-500/20 text-cyan-400'
              : 'text-slate-300 hover:text-white hover:bg-white/5'
          }`}
        >
          {isFullscreen ? (
            <Minimize size={24} aria-hidden="true" />
          ) : (
            <Maximize size={24} aria-hidden="true" />
          )}
        </button>
      )}
    </nav>
  );
};

const DOCK_LABEL_KEYS = {
  overview: 'labelOverview',
  production: 'labelProduction',
  ai: 'labelAi',
  scada: 'labelScada',
  management: 'labelManagement',
  safety: 'labelSafety',
  chronicle: 'labelChronicle',
  settings: 'labelSettings',
} as const satisfies Record<DockMode, keyof (typeof dockMessages)['en']>;

// Getters, not constants: each read resolves in the language active now, so
// importers that index DOCK_LABELS during render follow a language change.
export const DOCK_LABELS: Record<DockMode, string> = {
  get overview() {
    return translate(dockMessages, DOCK_LABEL_KEYS.overview);
  },
  get production() {
    return translate(dockMessages, DOCK_LABEL_KEYS.production);
  },
  get ai() {
    return translate(dockMessages, DOCK_LABEL_KEYS.ai);
  },
  get scada() {
    return translate(dockMessages, DOCK_LABEL_KEYS.scada);
  },
  get management() {
    return translate(dockMessages, DOCK_LABEL_KEYS.management);
  },
  get safety() {
    return translate(dockMessages, DOCK_LABEL_KEYS.safety);
  },
  get chronicle() {
    return translate(dockMessages, DOCK_LABEL_KEYS.chronicle);
  },
  get settings() {
    return translate(dockMessages, DOCK_LABEL_KEYS.settings);
  },
};

const DockItem: React.FC<{
  mode: DockMode;
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onClick: (trigger: HTMLButtonElement) => void;
  isMobile?: boolean;
  badgeCount?: number;
  badgeTone?: 'cyan' | 'amber';
  badgeDescription?: string;
}> = ({
  mode,
  icon,
  label,
  isActive,
  onClick,
  isMobile,
  badgeCount = 0,
  badgeTone = 'cyan',
  badgeDescription,
}) => {
  const t = useT(dockMessages);
  const reducedMotion = useReducedMotion();
  const badgeClasses =
    badgeTone === 'amber' ? 'bg-amber-400 text-slate-950' : 'bg-cyan-400 text-slate-950';
  return (
    <button
      type="button"
      onClick={(event) => onClick(event.currentTarget)}
      data-dock-mode={mode}
      aria-label={label}
      aria-description={badgeCount > 0 ? badgeDescription : undefined}
      aria-pressed={isActive}
      aria-current={isActive ? 'page' : undefined}
      title={label}
      className={`group relative border-r border-white/[0.08] last:border-r-0 first:rounded-l-2xl transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset ${
        isMobile
          ? 'p-2 min-w-[44px] min-h-[44px] rounded-xl border-r-0'
          : 'flex min-w-0 flex-1 h-[82px] flex-col items-center justify-center gap-2 px-1'
      } ${
        isActive
          ? 'bg-gradient-to-b from-cyan-400/18 via-cyan-400/8 to-transparent text-cyan-200'
          : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
      }`}
    >
      <span
        aria-hidden="true"
        className="transition-transform duration-150 motion-reduce:transition-none group-hover:-translate-y-0.5"
      >
        {icon}
      </span>
      {badgeCount > 0 && (
        <span
          aria-hidden="true"
          data-dock-badge={mode}
          className={`absolute flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.6875rem] font-bold tabular-nums ring-2 ring-[#071722] ${badgeClasses} ${
            isMobile ? 'right-1 top-1' : 'right-2 top-2'
          }`}
        >
          {badgeCount > 9 ? '9+' : formatFixed(badgeCount, 0)}
        </span>
      )}
      {!isMobile && (
        <span
          data-dock-label=""
          className={`text-[0.75rem] leading-4 whitespace-nowrap tracking-[-0.01em] ${
            isActive ? 'font-semibold text-cyan-100' : 'font-medium'
          }`}
        >
          {t(DOCK_LABEL_KEYS[mode])}
        </span>
      )}
      {isActive && (
        <motion.div
          layoutId={reducedMotion ? undefined : 'dock-active'}
          transition={reducedMotion ? { duration: 0 } : undefined}
          className="absolute bottom-1 left-3 right-3 h-0.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.55)]"
          aria-hidden="true"
        />
      )}
    </button>
  );
};
