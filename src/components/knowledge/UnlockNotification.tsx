/**
 * UnlockNotification - Toast notification when knowledge entries unlock
 *
 * Shows entry icon, title, and reason for unlock
 * Option to "Read Now" or dismiss
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  X,
  ChevronRight,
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
import { KnowledgeEntry, KnowledgeIcon, useKnowledgeStore } from '../../stores/knowledgeStore';
import { useT } from '../../i18n';
import { unlockNotificationMessages } from './UnlockNotification.messages';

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

interface UnlockNotificationProps {
  entry: KnowledgeEntry;
  reason?: string;
  onReadNow?: () => void;
  onDismiss?: () => void;
  autoDismissMs?: number;
}

export function UnlockNotification({
  entry,
  reason,
  onReadNow,
  onDismiss,
  autoDismissMs = 8000,
}: UnlockNotificationProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(unlockNotificationMessages);
  const showUnlockNotifications = useKnowledgeStore((s) => s.showUnlockNotifications);
  const [isVisible, setIsVisible] = useState(true);
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!showUnlockNotifications) {
      setIsVisible(false);
      return;
    }

    const delayMs = Number.isFinite(autoDismissMs) && autoDismissMs > 0 ? autoDismissMs : 8000;
    const timer = setTimeout(() => {
      setIsVisible(false);
      onDismissRef.current?.();
    }, delayMs);

    return () => clearTimeout(timer);
  }, [autoDismissMs, showUnlockNotifications]);

  if (!showUnlockNotifications) {
    return null;
  }

  const handleDismiss = () => {
    setIsVisible(false);
    onDismiss?.();
  };

  const handleReadNow = () => {
    setIsVisible(false);
    onReadNow?.();
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          initial={reducedMotion ? false : { opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: 50, scale: 0.95 }}
          transition={
            reducedMotion ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 300 }
          }
          className="pointer-events-auto fixed bottom-6 right-6 z-50 w-80 max-w-[calc(100vw-3rem)]"
        >
          <div className="bg-slate-800 border border-amber-500/50 rounded-xl shadow-2xl overflow-hidden">
            {/* Header with gradient */}
            <div className="bg-gradient-to-r from-amber-500/20 to-transparent px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 shrink-0 rounded-lg bg-amber-500/20 flex items-center justify-center">
                <KnowledgeIconComponent icon={entry.icon} className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-amber-400 font-medium">{t('unlocked')}</p>
                <p className="text-sm text-white font-semibold truncate">{entry.title}</p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label={t('dismiss')}
                className="min-w-11 min-h-11 shrink-0 flex items-center justify-center rounded p-1 text-slate-300 hover:text-white transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Content */}
            <div className="px-4 py-3">
              {reason && <p className="text-xs text-slate-300 mb-2">{reason}</p>}
              <p className="text-sm text-slate-200 line-clamp-2">{entry.tooltip}</p>
            </div>

            {/* Actions */}
            <div className="px-4 pb-3 flex gap-2">
              <button
                type="button"
                onClick={handleReadNow}
                className="min-h-11 flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-amber-500 hover:bg-amber-400 text-black text-sm font-medium rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {t('readNow')}
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-11 px-3 py-2 rounded-lg text-slate-300 hover:text-white text-sm transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {t('later')}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Hook to manage unlock notifications queue
 */
interface QueuedNotification {
  entry: KnowledgeEntry;
  reason?: string;
}

export function useUnlockNotifications() {
  const [state, setState] = useState<{
    current: QueuedNotification | null;
    queue: QueuedNotification[];
  }>({ current: null, queue: [] });

  const addNotification = useCallback((entry: KnowledgeEntry, reason?: string) => {
    setState((prev) => {
      if (!prev.current) {
        return { current: { entry, reason }, queue: prev.queue };
      }
      return { current: prev.current, queue: [...prev.queue, { entry, reason }] };
    });
  }, []);

  const showNext = useCallback(() => {
    setState((prev) => {
      if (prev.queue.length > 0) {
        const [next, ...rest] = prev.queue;
        return { current: next, queue: rest };
      }
      return { current: null, queue: [] };
    });
  }, []);

  const dismiss = showNext;

  return {
    current: state.current,
    addNotification,
    dismiss,
    queueLength: state.queue.length,
  };
}

/**
 * Auto-managing unlock notification container
 * Listens for new entries and shows notifications
 */
export function UnlockNotificationContainer({ onOpenLibrary }: { onOpenLibrary?: () => void }) {
  const { newEntries, getEntry, clearNewBadge, showUnlockNotifications } = useKnowledgeStore(
    useShallow((s) => ({
      newEntries: s.newEntries,
      getEntry: s.getEntry,
      clearNewBadge: s.clearNewBadge,
      showUnlockNotifications: s.showUnlockNotifications,
    }))
  );
  const [current, setCurrent] = useState<KnowledgeEntry | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const processedRef = useRef<Set<string>>(new Set());

  // Watch for new entries and queue them
  useEffect(() => {
    if (!showUnlockNotifications) return;

    const newIds = Array.from(newEntries).filter((id) => !processedRef.current.has(id));

    if (newIds.length > 0) {
      newIds.forEach((id) => processedRef.current.add(id));
      setQueue((prev) => [...prev, ...newIds]);
    }
  }, [newEntries, showUnlockNotifications]);

  // Process queue
  useEffect(() => {
    if (!current && queue.length > 0) {
      const [nextId, ...rest] = queue;
      const entry = getEntry(nextId);
      if (entry) {
        setCurrent(entry);
      }
      setQueue(rest);
    }
  }, [queue, current, getEntry]);

  const handleDismiss = () => {
    if (current) {
      clearNewBadge(current.id);
    }
    setCurrent(null);
  };

  const handleReadNow = () => {
    if (current) {
      clearNewBadge(current.id);
    }
    setCurrent(null);
    onOpenLibrary?.();
  };

  if (!current || !showUnlockNotifications) {
    return null;
  }

  return (
    <UnlockNotification
      key={current.id}
      entry={current}
      onReadNow={handleReadNow}
      onDismiss={handleDismiss}
    />
  );
}
