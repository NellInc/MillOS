/**
 * KnowledgeTooltip - Contextual tooltip for in-flow learning
 *
 * Shows brief explanation with "Learn more" link to open full entry
 * Used throughout the UI to surface philosophy when relevant
 */

import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Lightbulb,
  ChevronRight,
  X,
  Handshake,
  HeartHandshake,
  Vote,
  Flower2,
  Sparkles,
  User,
  Settings,
  Sliders,
  BarChart3,
  RefreshCw,
  Network,
  Heart,
  Factory,
  BookOpen,
  Scale,
  Brain,
  Gamepad2,
  Sprout,
  Users,
  Library,
  Wheat,
  Wind,
  Flame,
  Croissant,
  LucideIcon,
} from 'lucide-react';
import { KnowledgeIcon, useKnowledgeStore } from '../../stores/knowledgeStore';
import { useT } from '../../i18n';
import { knowledgeTooltipMessages } from './KnowledgeTooltip.messages';

// Icon mapping from KnowledgeIcon to Lucide component
const ICON_MAP: Record<KnowledgeIcon, LucideIcon> = {
  handshake: Handshake,
  'heart-handshake': HeartHandshake,
  vote: Vote,
  'flower-2': Flower2,
  sparkles: Sparkles,
  user: User,
  settings: Settings,
  sliders: Sliders,
  'chart-bar': BarChart3,
  'refresh-cw': RefreshCw,
  network: Network,
  heart: Heart,
  factory: Factory,
  'book-open': BookOpen,
  scale: Scale,
  brain: Brain,
  'gamepad-2': Gamepad2,
  sprout: Sprout,
  users: Users,
  cog: Settings,
  library: Library,
  wheat: Wheat,
  wind: Wind,
  flame: Flame,
  croissant: Croissant,
};

// Render a Lucide icon from its identifier
function KnowledgeIconComponent({ icon, className }: { icon: KnowledgeIcon; className?: string }) {
  const IconComponent = Object.prototype.hasOwnProperty.call(ICON_MAP, icon)
    ? ICON_MAP[icon]
    : undefined;
  if (!IconComponent) return null;
  return <IconComponent className={className} aria-hidden="true" />;
}

interface KnowledgeTooltipProps {
  entryId: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  onOpenLibrary?: (entryId: string) => void;
}

export function KnowledgeTooltip({
  entryId,
  children,
  position = 'top',
  onOpenLibrary,
}: KnowledgeTooltipProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(knowledgeTooltipMessages);
  const [isVisible, setIsVisible] = useState(false);
  const { getEntry, isUnlocked, showTooltips } = useKnowledgeStore(
    useShallow((s) => ({
      getEntry: s.getEntry,
      isUnlocked: s.isUnlocked,
      showTooltips: s.showTooltips,
      unlockedEntries: s.unlockedEntries,
    }))
  );

  if (!showTooltips) {
    return <>{children}</>;
  }

  const entry = getEntry(entryId);
  if (!entry || !isUnlocked(entryId)) {
    return <>{children}</>;
  }

  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  return (
    <div
      className="relative inline-block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      tabIndex={0}
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsVisible(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          setIsVisible(false);
        }
      }}
    >
      {children}
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.95 }}
            transition={{ duration: reducedMotion ? 0 : 0.15 }}
            className={`absolute z-50 w-72 ${positionClasses[position]}`}
          >
            <div className="bg-slate-800 rounded-lg border border-slate-600 shadow-xl p-3">
              <div className="flex items-start gap-2 mb-2">
                <Lightbulb
                  className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300 leading-relaxed">{entry.tooltip}</p>
              </div>
              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLibrary(entryId);
                  }}
                  className="flex items-center gap-1 rounded text-xs text-amber-400 hover:text-amber-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {t('learnMore')}
                  <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Inline tooltip trigger - small "?" icon that shows tooltip on hover
 */
interface KnowledgeHintProps {
  entryId: string;
  onOpenLibrary?: (entryId: string) => void;
}

export function KnowledgeHint({ entryId, onOpenLibrary }: KnowledgeHintProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(knowledgeTooltipMessages);
  const [isVisible, setIsVisible] = useState(false);
  const { getEntry, isUnlocked, showTooltips } = useKnowledgeStore(
    useShallow((s) => ({
      getEntry: s.getEntry,
      isUnlocked: s.isUnlocked,
      showTooltips: s.showTooltips,
      unlockedEntries: s.unlockedEntries,
    }))
  );

  if (!showTooltips) {
    return null;
  }

  const entry = getEntry(entryId);
  if (!entry || !isUnlocked(entryId)) {
    return null;
  }

  return (
    <div
      className="relative inline-block ml-1"
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsVisible(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          setIsVisible(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={t('learnMoreAbout', { title: entry.title })}
        className="w-6 h-6 inline-flex items-center justify-center rounded-full bg-slate-700 text-slate-300 text-xs hover:bg-slate-600 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        ?
      </button>
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.95 }}
            transition={{ duration: reducedMotion ? 0 : 0.15 }}
            className="absolute z-50 w-64 bottom-full left-1/2 -translate-x-1/2 mb-2"
          >
            <div className="bg-slate-800 rounded-lg border border-slate-600 shadow-xl p-3">
              <div className="flex items-center gap-2 mb-2">
                <KnowledgeIconComponent icon={entry.icon} className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-medium text-white">{entry.title}</span>
              </div>
              <p className="text-xs text-slate-300 mb-2">{entry.tooltip}</p>
              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLibrary(entryId);
                  }}
                  className="flex items-center gap-1 rounded text-xs text-amber-400 hover:text-amber-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {t('readMore')}
                  <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Contextual insight - Larger inline explanation with dismiss option
 */
interface ContextualInsightProps {
  entryId: string;
  context: string; // e.g., "You just adjusted the transparency axis"
  onOpenLibrary?: (entryId: string) => void;
  onDismiss?: () => void;
}

export function ContextualInsight({
  entryId,
  context,
  onOpenLibrary,
  onDismiss,
}: ContextualInsightProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(knowledgeTooltipMessages);
  const { getEntry, isUnlocked, showTooltips } = useKnowledgeStore(
    useShallow((s) => ({
      getEntry: s.getEntry,
      isUnlocked: s.isUnlocked,
      showTooltips: s.showTooltips,
      unlockedEntries: s.unlockedEntries,
    }))
  );

  if (!showTooltips) {
    return null;
  }

  const entry = getEntry(entryId);
  if (!entry || !isUnlocked(entryId)) {
    return null;
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0, y: -10 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Lightbulb className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm text-slate-300 mb-1">{context}</p>
            <p className="text-sm text-slate-200 mb-2">{entry.brief}</p>
            {entry.quote && (
              <p className="text-xs text-slate-300 italic mb-2">
                "{entry.quote.text}" — {entry.quote.author}
              </p>
            )}
            {onOpenLibrary && (
              <button
                type="button"
                onClick={() => onOpenLibrary(entryId)}
                className="flex items-center gap-1 rounded text-sm text-amber-400 hover:text-amber-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {t('learnMoreAbout', { title: entry.title })}
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismiss')}
            className="min-w-7 min-h-7 flex items-center justify-center rounded p-1 text-slate-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
