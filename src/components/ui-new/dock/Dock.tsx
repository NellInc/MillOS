import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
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
import { useUIStore } from '../../../stores/uiStore';
import { useMobileDetection } from '../../../hooks/useMobileDetection';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { translate, useT } from '../../../i18n';
import { dockMessages } from './Dock.messages';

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
  const fpsMode = useUIStore((state) => state.fpsMode);
  const toggleFpsMode = useUIStore((state) => state.toggleFpsMode);
  const setShowAchievements = useUIStore((state) => state.setShowAchievements);
  const { isMobile, isCompactLayout } = useMobileDetection();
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

  // AI Partner lives only in the More menu, so its trigger carries the highlight.
  const moreActive =
    fpsMode ||
    shownMode === 'ai' ||
    (isCompactLayout && (shownMode === 'chronicle' || shownMode === 'management'));

  // On mobile, clicking a dock item opens the mobile panel instead of sidebar
  const handleModeChange = (mode: DockMode, trigger?: HTMLElement) => {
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

  // Stay centred in the viewport until the panel requires us to move left.
  // When the remaining workspace is narrower than the dock, centre in that space.
  const workspaceWidth = 'calc(100vw - var(--millos-sidebar-width, min(24rem, 42vw)))';

  return (
    <nav
      id="navigation-dock"
      data-dock-layout={isCompactLayout ? 'compact' : 'wide'}
      className={`millos-glass fixed bottom-6 left-1/2 -translate-x-1/2 rounded-md flex items-center z-50 pointer-events-auto ${
        isCompactLayout
          ? 'p-1 gap-0.5 max-w-[calc(100vw-1rem)]'
          : 'p-0 gap-0 w-[min(48rem,calc(100vw-2rem))]'
      }`}
      aria-label={t('navLabel')}
      role="navigation"
      style={
        isCompactLayout
          ? {
              paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
              marginLeft: 'env(safe-area-inset-left)',
              marginRight: 'env(safe-area-inset-right)',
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
        isMobile={isCompactLayout}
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
          isMobile={isCompactLayout}
        />
      )}
      {!isCompactLayout && (
        <DockItem
          mode="chronicle"
          icon={<ScrollText size={24} aria-hidden="true" />}
          label={t('itemChronicle')}
          isActive={shownMode === 'chronicle'}
          onClick={(trigger) => handleModeChange('chronicle', trigger)}
          isMobile={isCompactLayout}
        />
      )}
      <DockItem
        mode="safety"
        icon={<Shield size={24} aria-hidden="true" />}
        label={t('itemSafety')}
        isActive={shownMode === 'safety'}
        onClick={(trigger) => handleModeChange('safety', trigger)}
        isMobile={isCompactLayout}
      />
      <DockItem
        mode="scada"
        icon={<Activity size={26} aria-hidden="true" />}
        label={t('itemScada')}
        isActive={shownMode === 'scada'}
        onClick={(trigger) => handleModeChange('scada', trigger)}
        isMobile={isCompactLayout}
      />
      <DockItem
        mode="settings"
        icon={<Settings size={24} aria-hidden="true" />}
        label={t('itemSettings')}
        isActive={shownMode === 'settings'}
        onClick={(trigger) => handleModeChange('settings', trigger)}
        isMobile={isCompactLayout}
      />

      <div className="relative shrink-0 border-l border-white/10 pl-1" ref={moreMenuRef}>
        <button
          ref={moreMenuTriggerRef}
          type="button"
          onClick={() => setMoreOpen((open) => !open)}
          aria-label={t('moreLabel')}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          className={`relative min-h-[44px] min-w-[44px] rounded-xl p-2 text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset ${
            moreActive ? 'bg-white/10 text-cyan-300' : ''
          }`}
        >
          <MoreHorizontal size={24} aria-hidden="true" />
        </button>
        {moreOpen && (
          <div
            role="menu"
            aria-label={t('moreLabel')}
            // Capped and scrolling: on a landscape phone the menu was taller
            // than the room above the dock and its first item ran off the top.
            className="absolute bottom-full right-0 mb-2 max-h-[calc(100dvh-6rem)] w-60 overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-slate-950/98 p-1.5 shadow-2xl"
          >
            <button
              role="menuitem"
              type="button"
              data-dock-mode="ai"
              aria-current={shownMode === 'ai' ? 'page' : undefined}
              onClick={() => handleMoreModeChange('ai')}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Brain size={18} aria-hidden="true" />
              {t('menuAiPartner')}
              <kbd className="ml-auto text-xs text-slate-300">I</kbd>
            </button>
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
                  onClick={() => handleMoreModeChange('chronicle')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ScrollText size={18} aria-hidden="true" />
                  {t('itemChronicle')}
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
                onClick={() => {
                  moreMenuTriggerRef.current?.focus();
                  onDatalinksOpen();
                  setMoreOpen(false);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-slate-200 transition-colors motion-reduce:transition-none hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Database size={18} aria-hidden="true" />
                {t('menuDatalinks')}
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
              <Eye size={18} aria-hidden="true" />
              {t('menuFirstPerson')}
              <kbd className="ml-auto text-xs text-slate-300">V</kbd>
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
}> = ({ mode, icon, label, isActive, onClick, isMobile }) => {
  const t = useT(dockMessages);
  const reducedMotion = useReducedMotion();
  return (
    <button
      type="button"
      onClick={(event) => onClick(event.currentTarget)}
      data-dock-mode={mode}
      aria-label={label}
      aria-pressed={isActive}
      aria-current={isActive ? 'page' : undefined}
      title={label}
      className={`relative border-r border-white/10 last:border-r-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset ${
        isMobile
          ? 'p-2 min-w-[44px] min-h-[44px]'
          : 'flex min-w-0 flex-1 h-[82px] flex-col items-center justify-center gap-2 px-1'
      } ${isActive ? 'bg-cyan-300/10 text-cyan-200' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}
    >
      <span aria-hidden="true">{icon}</span>
      {!isMobile && (
        <span data-dock-label="" className="text-[12px] leading-4 whitespace-nowrap">
          {t(DOCK_LABEL_KEYS[mode])}
        </span>
      )}
      {isActive && (
        <motion.div
          layoutId={reducedMotion ? undefined : 'dock-active'}
          transition={reducedMotion ? { duration: 0 } : undefined}
          className="absolute bottom-0 left-2 right-2 h-px bg-cyan-300"
          aria-hidden="true"
        />
      )}
    </button>
  );
};
