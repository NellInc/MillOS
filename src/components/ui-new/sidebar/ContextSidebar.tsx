import { closePanelLessons } from '../../../stores/processInspectionStore';
import React, { Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Thermometer,
  Activity,
  Brain,
  Settings,
  Shield,
  Cpu,
  Factory,
  Info,
  ArrowRight,
  ScrollText,
  MessageSquare,
} from 'lucide-react';
import { DockMode } from '../dock/Dock';
import { MachineData } from '../../../types';
import { AboutModal } from '../../AboutModal';
import { NoteDialog } from '../../feedback/NoteDialog';
import { noteDialogMessages } from '../../feedback/NoteDialog.messages';
import { RecoverableFeatureBoundary } from '../../ErrorBoundary';
import { recoverableLazy } from '../../../utils/recoverableLazy';
import { CURRENT_RELEASE_VERSION, SELECTABLE_RELEASES } from '../../../config/releaseVersions';
import { capitalizeIn, useLocale, useT } from '../../../i18n';
import { contextSidebarMessages } from './ContextSidebar.messages';
import { useUIStore } from '../../../stores/uiStore';
import { useReducedMotion } from '../../../hooks/useReducedMotion';

// Lazy load the heavy panels
const AICommandCenter = recoverableLazy(() =>
  import('../../AICommandCenter').then((m) => ({ default: m.AICommandCenter }))
);
const SCADAPanel = recoverableLazy(() =>
  import('../../SCADAPanel').then((m) => ({ default: m.SCADAPanel }))
);
// New Inspector Components
import { MachineInspector } from './MachineInspector';
import { SettingsPanel } from '../panels/SettingsPanel';
import { SafetyPanel } from '../panels/SafetyPanel';
import { OverviewPanel } from '../panels/OverviewPanel';
import { AutonomyPanel } from '../widgets/AutonomyPanel';
import { ChroniclePanel } from '../../chronicle/ChroniclePanel';

interface ContextSidebarProps {
  mode: DockMode;
  isVisible: boolean;
  onClose: () => void;
  selectedMachine: MachineData | null;
  productionSpeed: number;
  setProductionSpeed: (v: number) => void;
  showZones?: boolean;
  setShowZones?: (v: boolean) => void;
  onFocusMachine?: (machineId: string) => void;
}

// Panel preloading for smoother transitions
import { preloadPanelsForMode } from './panelPreloader';

export const ContextSidebar: React.FC<ContextSidebarProps> = ({
  mode,
  isVisible,
  onClose,
  selectedMachine,
  productionSpeed,
  setProductionSpeed,
  showZones,
  setShowZones,
  onFocusMachine,
}) => {
  // AnimatePresence retains the exiting subtree. End inspection on hide,
  // rather than leaving a cutaway alive until the spring finally unmounts it.
  // Working if the exterior returns while the sidebar is still exiting.
  React.useEffect(() => {
    if (!isVisible) closePanelLessons();
  }, [isVisible]);
  React.useEffect(() => closePanelLessons, []);
  const t = useT(contextSidebarMessages);
  const tNote = useT(noteDialogMessages);
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  React.useEffect(() => {
    if (!isVisible) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      // A dialog that took this Escape (the keyboard help, which has no exit
      // animation) is already gone from the page by the time it reaches here.
      if (event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      // A text field owns Escape (it clears a search natively), as the global
      // shortcut hook already assumes; closing here lost the panel and its draft.
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
        )
      )
        return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isVisible, onClose]);

  // The control that opened the panel (Take over, a companion's Open, the
  // guide's keyboard inspection) unmounts as it opens, so it asks for focus
  // here instead. Working if focus lands on this heading, not <body>.
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const panelFocusRequested = useUIStore((state) => state.panelFocusRequested);
  React.useEffect(() => {
    if (!panelFocusRequested || !isVisible) return;
    const frame = requestAnimationFrame(() => {
      if (!useUIStore.getState().panelFocusRequested) return;
      useUIStore.getState().clearPanelFocus();
      headingRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [panelFocusRequested, isVisible]);

  // A second I or O press hides the panel through its flag, not Close, so
  // nothing handed focus on and a control focused inside fell to <body>. The
  // aside is still on the page here (it animates out); the dock takes focus.
  // Close's own return to its opener runs a frame later and still wins.
  // Working if Tab continues from the dock after I, Tab, I.
  React.useLayoutEffect(() => {
    if (isVisible) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.closest('#context-sidebar')) return;
    (
      document.querySelector<HTMLElement>(`[data-dock-mode="${mode}"]`) ??
      document.querySelector<HTMLElement>('[data-dock-mode="overview"]')
    )?.focus();
    // Keyed on visibility alone: a mode change must not move focus.
  }, [isVisible]);

  // Preload panels related to current mode when it changes
  React.useEffect(() => {
    if (isVisible) {
      preloadPanelsForMode(mode, {
        ai: AICommandCenter.preload,
        scada: SCADAPanel.preload,
      });
    }
  }, [mode, isVisible]);

  const [showAbout, setShowAbout] = React.useState(false);
  const [showNote, setShowNote] = React.useState(false);
  // Version switching requires explicit confirmation (WCAG 3.2.2): changing the
  // <select> only stages the choice; the Go button performs the navigation.
  const [pendingVersion, setPendingVersion] = React.useState<string | null>(null);

  const isMachineInspector = selectedMachine !== null && mode !== 'scada';

  // Determine effective content type
  let content = null;
  let headerTitle = t('inspector');
  let HeaderIcon = Thermometer; // Default concrete icon

  if (mode === 'scada') {
    headerTitle = t('scada');
    HeaderIcon = Activity;
    content = (
      <Suspense fallback={<LoadingPlaceholder />}>
        <SCADAPanel
          isOpen={true}
          onClose={onClose}
          embedded={true}
          selectedMachineId={selectedMachine?.id}
          onFocusMachine={onFocusMachine}
        />
      </Suspense>
    );
  } else if (selectedMachine) {
    headerTitle = selectedMachine.name;
    HeaderIcon = Thermometer;
    content = (
      <MachineInspector
        key={selectedMachine.id}
        machine={selectedMachine}
        onFocusMachine={onFocusMachine}
      />
    );
  } else if (mode === 'ai') {
    headerTitle = t('aiPartner');
    HeaderIcon = Brain;
    content = (
      <Suspense fallback={<LoadingPlaceholder />}>
        <div className="h-full flex flex-col">
          <AICommandCenter isOpen={true} onClose={onClose} embedded={true} />
        </div>
      </Suspense>
    );
  } else if (mode === 'settings') {
    headerTitle = t('systemSettings');
    HeaderIcon = Settings;
    content = (
      <SettingsPanel
        productionSpeed={productionSpeed}
        setProductionSpeed={setProductionSpeed}
        showZones={showZones}
        setShowZones={setShowZones}
      />
    );
  } else if (mode === 'safety') {
    headerTitle = t('safety');
    HeaderIcon = Shield;
    content = <SafetyPanel />;
  } else if (mode === 'management') {
    headerTitle = t('management');
    HeaderIcon = Cpu;
    content = <AutonomyPanel />;
  } else if (mode === 'chronicle') {
    headerTitle = t('chronicle');
    HeaderIcon = ScrollText;
    content = <ChroniclePanel />;
  } else {
    // Overview mode - show production overview
    headerTitle = mode === 'production' ? t('production') : t('overview');
    HeaderIcon = Factory;
    content = <OverviewPanel onFocusMachine={onFocusMachine} />;
  }

  return (
    <>
      <AnimatePresence>
        {isVisible && (
          <motion.aside
            id="context-sidebar"
            initial={reducedMotion ? { opacity: 0 } : { x: '100%', opacity: 0 }}
            animate={reducedMotion ? { opacity: 1 } : { x: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { x: '100%', opacity: 0 }}
            transition={
              reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 30 }
            }
            data-context-sidebar=""
            className="fixed top-12 right-0 bottom-0 w-[var(--millos-sidebar-width,min(24rem,42vw))] millos-glass millos-glass-thick border-0 border-l z-40 overflow-hidden flex flex-col pointer-events-auto"
            aria-label={t('panelLabel', { title: headerTitle })}
            role="complementary"
          >
            {/* Header. src/index.css sets a machine's name smaller in the compact layout. */}
            <div
              data-sidebar-header=""
              className={`flex items-start justify-between gap-3 ${
                isMachineInspector
                  ? 'px-6 pt-8 pb-2'
                  : 'p-4 border-b border-cyan-200/12 bg-gradient-to-b from-cyan-400/[0.06] to-transparent'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2.5 text-cyan-300">
                {!isMachineInspector && (
                  <span
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-400/10 text-cyan-300"
                    aria-hidden="true"
                  >
                    <HeaderIcon size={15} aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <h2
                    ref={headingRef}
                    tabIndex={-1}
                    className={`leading-tight tracking-[-0.02em] text-slate-100 break-words rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                      isMachineInspector ? 'text-4xl font-normal' : 'text-xl font-semibold'
                    }`}
                  >
                    {headerTitle}
                  </h2>
                  {selectedMachine && mode !== 'scada' && (
                    <p className={`mt-3 text-lg ${capitalizeIn(locale)} text-slate-300`}>
                      {t('machineType', { type: selectedMachine.type })}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="-m-2 shrink-0 min-h-11 min-w-11 flex items-center justify-center p-3 hover:bg-white/10 rounded-lg transition-colors motion-reduce:transition-none text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                aria-label={t('closePanel')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Content Area. Clipped, not hidden: a hidden box still scrolls when a
                panel brings something into view, and would lose its top row. */}
            <div className="min-h-0 flex-1 overflow-clip relative">
              <RecoverableFeatureBoundary
                featureName={headerTitle}
                onDismiss={onClose}
                resetKeys={[mode, selectedMachine?.id]}
              >
                {content}
              </RecoverableFeatureBoundary>
            </div>

            {/* Footer with branding. src/index.css hides it in the compact layout,
                where the short Inspector needs the room. */}
            <div data-sidebar-footer="" className="p-3 border-t border-white/10 bg-black/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className="w-6 h-6 rounded bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-sm border border-slate-600"
                    aria-hidden="true"
                  >
                    <img
                      src={`${import.meta.env.BASE_URL}textures/signage/millos-mark-v1.webp`}
                      alt=""
                      width={20}
                      height={20}
                      className="block object-contain"
                    />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-white">
                      Mill<span className="text-cyan-300">OS</span>
                    </span>
                    <select
                      className="min-h-6 text-[0.75rem] ml-1 bg-transparent border-none cursor-pointer text-slate-300 hover:text-cyan-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none"
                      value={pendingVersion ?? CURRENT_RELEASE_VERSION}
                      onChange={(e) => {
                        const value = e.target.value;
                        setPendingVersion(value === CURRENT_RELEASE_VERSION ? null : value);
                      }}
                      aria-label={t('selectVersion')}
                    >
                      {SELECTABLE_RELEASES.map((release) => (
                        <option key={release.version} value={release.version}>
                          {release.type === 'current'
                            ? t('releaseCurrent', { label: release.label })
                            : t('releaseHistorical', { label: release.label })}
                        </option>
                      ))}
                    </select>
                    {pendingVersion && (
                      <button
                        type="button"
                        onClick={() => {
                          if (SELECTABLE_RELEASES.some((r) => r.version === pendingVersion)) {
                            window.location.href = `/${pendingVersion}/`;
                          }
                        }}
                        className="ml-1 inline-flex min-h-6 items-center gap-0.5 text-[0.75rem] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none"
                        aria-label={t('goToVersion', { version: pendingVersion.slice(1) })}
                      >
                        {t('go')}
                        <ArrowRight size={8} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-[0.75rem]">
                  <span className="text-cyan-400 italic">Nell Watson</span>
                  <button
                    type="button"
                    onClick={() => setShowAbout(true)}
                    className="flex min-h-6 items-center gap-1 rounded text-slate-300 hover:text-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none"
                    aria-label={t('aboutLabel')}
                  >
                    <Info size={12} aria-hidden="true" />
                    {t('about')}
                  </button>
                  <a
                    href="https://github.com/NellInc/MillOS"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-6 items-center gap-1 rounded text-slate-300 hover:text-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none"
                    aria-label={t('sourceLabel')}
                  >
                    <svg
                      className="w-3 h-3"
                      fill="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                    </svg>
                    {t('source')}
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowNote(true)}
                    className="flex min-h-6 items-center gap-1 rounded text-slate-300 hover:text-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors motion-reduce:transition-none"
                  >
                    <MessageSquare size={12} aria-hidden="true" />
                    {tNote('sendNote')}
                  </button>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      {/* Rendered outside the animated aside so the modal's fixed positioning is not
          captured by the aside's transform containing block */}
      <AboutModal isOpen={showAbout} onClose={() => setShowAbout(false)} theme="dark" />
      <NoteDialog isOpen={showNote} onClose={() => setShowNote(false)} />
    </>
  );
};

// --- Sub-components ---
const LoadingPlaceholder = () => {
  const t = useT(contextSidebarMessages);
  return (
    <div
      className="flex items-center justify-center h-full text-cyan-500 animate-pulse motion-reduce:animate-none"
      role="status"
      aria-live="polite"
    >
      <Activity size={24} aria-hidden="true" />
      <span className="sr-only">{t('loadingPanel')}</span>
    </div>
  );
};
