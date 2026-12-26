import React, { useEffect, useRef, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import {
  Trophy,
  X,
  Star,
  RotateCcw,
  Shield,
  ShieldCheck,
  Package,
  Users,
  Gauge,
  Wrench,
  Heart,
  Handshake,
  Sparkles,
  Lightbulb,
  Vote,
  CalendarCheck,
  Bot,
  Truck,
  Award,
  ClipboardList,
  Flag,
  FlaskConical,
  CalendarRange,
  ScrollText,
  Compass,
  BookOpen,
  Scale,
  GraduationCap,
  Forklift,
  Footprints,
  Route,
  CalendarPlus,
  FileCheck,
} from 'lucide-react';
import { useAchievementsStore } from '../../stores/achievementsStore';
import { useProductionStore } from '../../stores/productionStore';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { Achievement } from '../../stores/achievementsStore';
import { formatFixed, useT } from '../../i18n';
import { achievementsPanelMessages } from './AchievementsPanel.messages';

// Progress counts are integers; any other value keeps its exact English rendering.
const formatCount = (value: number): string =>
  Number.isInteger(value) ? formatFixed(value, 0) : String(value);

/** What people did, then what the mill did by itself. */
const CATEGORY_ORDER: readonly Achievement['category'][] = [
  'production',
  'safety',
  'efficiency',
  'bilateral',
  'social',
  'learning',
  'record',
];

export const AchievementsPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const t = useT(achievementsPanelMessages);
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();
  // Read the owning store: productionStore's achievements getter is flattened
  // into a frozen array by its first set(), so unlocks never reached the panel.
  const achievements = useAchievementsStore((state) => state.achievements);
  const resetAchievements = useAchievementsStore((state) => state.resetAchievements);
  // Untracked achievements have no live signal yet; showing them as locked
  // goals would promise something the simulation cannot award.
  const visibleAchievements = achievements.filter((a) => a.tracked !== false);
  const [selectedCategory, setSelectedCategory] = useState<'all' | Achievement['category']>('all');
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    entries: visibleAchievements.filter((achievement) => achievement.category === category),
  })).filter((group) => group.entries.length > 0);
  const shownGroups = groups.filter(
    (group) => selectedCategory === 'all' || group.category === selectedCategory
  );
  const unlockedCount = visibleAchievements.filter(
    (achievement) => achievement.unlocked || Boolean(achievement.unlockedAt)
  ).length;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  useFocusTrap(panelRef as React.RefObject<HTMLElement>, true, onClose);
  // Reset swaps itself for Confirm/Cancel and back. The trap listens on the
  // panel, so focus left on the removed button drops to <body> and takes Tab
  // and Escape with it. Cancel is the safe landing; Reset is where it returns.
  const resetButtonRef = useRef<HTMLButtonElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmToggled = useRef(false);
  useEffect(() => {
    if (!confirmToggled.current) return;
    (confirmReset ? cancelButtonRef : resetButtonRef).current?.focus();
  }, [confirmReset]);
  const showConfirm = (next: boolean) => {
    confirmToggled.current = true;
    setConfirmReset(next);
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'safety':
        return 'text-green-400 bg-green-500/20';
      case 'production':
        return 'text-blue-300 bg-blue-500/20';
      case 'efficiency':
        return 'text-amber-300 bg-amber-500/20';
      case 'bilateral':
        return 'text-cyan-300 bg-cyan-500/20';
      case 'social':
        return 'text-violet-300 bg-violet-500/20';
      case 'learning':
        return 'text-emerald-300 bg-emerald-500/20';
      case 'record':
        return 'text-orange-200 bg-orange-500/20';
      default:
        return 'text-slate-300 bg-slate-500/20';
    }
  };

  const getCategoryLabel = (category: Achievement['category']) => {
    switch (category) {
      case 'production':
        return t('categoryProduction');
      case 'safety':
        return t('categorySafety');
      case 'efficiency':
        return t('categoryEfficiency');
      case 'bilateral':
        return t('categoryBilateral');
      case 'social':
        return t('categorySocial');
      case 'learning':
        return t('categoryLearning');
      case 'record':
        return t('categoryRecord');
    }
  };

  const getIconComponent = (iconName: string) => {
    switch (iconName) {
      case 'Shield':
        return Shield;
      case 'ShieldCheck':
        return ShieldCheck;
      case 'Package':
        return Package;
      case 'Users':
        return Users;
      case 'Gauge':
        return Gauge;
      case 'Wrench':
        return Wrench;
      case 'Heart':
        return Heart;
      case 'Handshake':
        return Handshake;
      case 'Sparkles':
        return Sparkles;
      case 'Lightbulb':
        return Lightbulb;
      case 'Vote':
        return Vote;
      case 'CalendarCheck':
        return CalendarCheck;
      case 'Bot':
        return Bot;
      case 'Truck':
        return Truck;
      case 'Award':
        return Award;
      case 'ClipboardList':
        return ClipboardList;
      case 'Flag':
        return Flag;
      case 'FlaskConical':
        return FlaskConical;
      case 'CalendarRange':
        return CalendarRange;
      case 'ScrollText':
        return ScrollText;
      case 'Compass':
        return Compass;
      case 'BookOpen':
        return BookOpen;
      case 'Scale':
        return Scale;
      case 'GraduationCap':
        return GraduationCap;
      case 'Forklift':
        return Forklift;
      case 'Footprints':
        return Footprints;
      case 'Route':
        return Route;
      case 'CalendarPlus':
        return CalendarPlus;
      case 'FileCheck':
        return FileCheck;
      default:
        return Trophy;
    }
  };

  return (
    <motion.div
      ref={panelRef}
      // A floating panel with no backdrop, so not modal: Space (forklift
      // E-STOP), P and Escape act on the plant while focus is elsewhere. Keys
      // pressed inside it stay with it (data-owns-keys, useKeyboardShortcuts).
      role="dialog"
      aria-labelledby="achievements-panel-title"
      data-owns-keys=""
      // Focusable, so a click on its text keeps focus (and Escape) in the dialog.
      tabIndex={-1}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      drag
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      dragElastic={0}
      className="fixed top-20 right-4 w-80 millos-glass millos-glass-thick rounded-2xl z-50 flex flex-col max-h-[70vh] [@media(max-height:500px)]:top-2 [@media(max-height:500px)]:max-h-[calc(100dvh-1rem)] pointer-events-auto overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
    >
      {/* Header - draggable area */}
      <div
        data-drag-handle=""
        onPointerDown={(e) => dragControls.start(e)}
        className="flex items-center justify-between p-3 border-b border-slate-800 cursor-move select-none touch-none"
      >
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-400 flex-shrink-0" aria-hidden="true" />
          <h2 id="achievements-panel-title" className="text-base font-bold text-white">
            {t('title')}
          </h2>
          <span
            data-testid="achievements-tally"
            className="rounded-full bg-slate-800 px-2 py-0.5 text-[0.6875rem] font-mono tabular-nums text-cyan-200"
          >
            {t('tally', {
              unlocked: formatCount(unlockedCount),
              total: formatCount(visibleAchievements.length),
            })}
          </span>
        </div>
        <button
          type="button"
          onPointerDownCapture={(e) => e.stopPropagation()}
          onClick={onClose}
          aria-label={t('close')}
          className="min-h-11 min-w-11 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors motion-reduce:transition-none flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* On a phone held sideways the filters and Reset scroll with the list: fixed
          above and below it, they left it one heading's height.
          Working if an achievement can be read there as the panel opens. */}
      <div className="flex min-h-0 flex-1 flex-col [@media(max-height:500px)]:overflow-y-auto [@media(max-height:500px)]:overscroll-contain">
        {/* Category filter bar */}
        {groups.length > 1 && (
          <div
            role="group"
            aria-label={t('filterLabel')}
            className="flex flex-wrap gap-1 border-b border-slate-800 px-3 py-2"
          >
            <button
              type="button"
              aria-pressed={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`min-h-8 [@media(pointer:coarse)]:min-h-11 rounded-md px-2 py-1 text-[0.6875rem] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                selectedCategory === 'all'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'bg-slate-800/70 text-slate-300 border border-transparent hover:bg-slate-700 hover:text-white'
              }`}
            >
              {t('categoryAll')}
            </button>
            {groups.map(({ category }) => (
              <button
                key={category}
                type="button"
                aria-pressed={selectedCategory === category}
                onClick={() => setSelectedCategory(category)}
                className={`min-h-8 [@media(pointer:coarse)]:min-h-11 rounded-md px-2 py-1 text-[0.6875rem] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  selectedCategory === category
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'bg-slate-800/70 text-slate-300 border border-transparent hover:bg-slate-700 hover:text-white'
                }`}
              >
                {getCategoryLabel(category)}
              </button>
            ))}
          </div>
        )}

        {/* Achievement list */}
        <div
          tabIndex={0}
          className="flex-1 overflow-y-auto overscroll-contain [@media(max-height:500px)]:flex-none [@media(max-height:500px)]:overflow-visible p-3 space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
        >
          {shownGroups.map(({ category, entries }) => (
            <section
              key={category}
              aria-labelledby={`achievements-${category}`}
              className="space-y-2 pb-2"
            >
              <h3
                id={`achievements-${category}`}
                className="text-xs font-bold uppercase tracking-wide text-slate-200"
              >
                {getCategoryLabel(category)}
              </h3>
              {entries.map((achievement) => {
                const IconComponent = getIconComponent(achievement.icon);
                const isUnlocked = achievement.unlocked || !!achievement.unlockedAt;
                const safeTarget = Number.isFinite(achievement.target)
                  ? Math.max(0, achievement.target)
                  : 0;
                const safeProgress = Number.isFinite(achievement.progress)
                  ? Math.max(0, achievement.progress)
                  : 0;
                const progress = safeTarget > 0 ? (safeProgress / safeTarget) * 100 : 0;

                return (
                  <div
                    key={achievement.id}
                    className={`p-3 rounded-xl border ${isUnlocked ? 'border-yellow-500/50 bg-yellow-500/10' : 'border-slate-700 bg-slate-800/50'}`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${getCategoryColor(achievement.category)}`}
                        aria-hidden="true"
                      >
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-white font-medium text-sm">{achievement.name}</h4>
                          {isUnlocked && (
                            <Star
                              className="w-4 h-4 text-yellow-400 fill-yellow-400"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-slate-300 text-xs mt-0.5">{achievement.description}</p>

                        {/* Progress bar */}
                        <div className="mt-2">
                          <div className="flex justify-between text-[0.6875rem] mb-1">
                            <span className="text-slate-300">{t('progress')}</span>
                            <span className="text-slate-300 tabular-nums">
                              {formatCount(safeProgress)} / {formatCount(safeTarget)}
                            </span>
                          </div>
                          <div
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={safeTarget}
                            aria-valuenow={Math.min(safeProgress, safeTarget)}
                            aria-label={t('progressLabel', { name: achievement.name })}
                            className="h-1.5 bg-slate-700 rounded-full overflow-hidden"
                          >
                            <div
                              className={`h-full rounded-full transition-all motion-reduce:transition-none ${isUnlocked ? 'bg-yellow-500' : 'bg-cyan-500'}`}
                              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
        </div>

        {/* Footer with reset button */}
        <div className="p-2 border-t border-slate-800 flex justify-end items-center gap-2">
          {confirmReset ? (
            <>
              <span className="text-xs text-red-400">{t('resetPrompt')}</span>
              <button
                type="button"
                onClick={() => {
                  // Bag achievements count from now, not from the lifetime total.
                  resetAchievements(useProductionStore.getState().totalBagsProduced);
                  showConfirm(false);
                }}
                className="flex min-h-11 items-center gap-1.5 px-2.5 py-1 text-xs text-white bg-red-700 hover:bg-red-600 rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title={t('confirmTitle')}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                {t('confirm')}
              </button>
              <button
                type="button"
                ref={cancelButtonRef}
                onClick={() => showConfirm(false)}
                className="min-h-11 px-2.5 py-1 text-xs text-slate-200 hover:text-white hover:bg-slate-700 rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title={t('cancelTitle')}
              >
                {t('cancel')}
              </button>
            </>
          ) : (
            <button
              type="button"
              ref={resetButtonRef}
              onClick={() => showConfirm(true)}
              className="flex min-h-11 items-center gap-1.5 px-2.5 py-1 text-xs text-slate-200 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title={t('resetTitle')}
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              {t('reset')}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
