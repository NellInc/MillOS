/**
 * AINarration - Display component for AI self-narration moments
 *
 * Shows the AI "speaking" about its philosophy in a distinctive visual style
 * Can link to knowledge entries and be dismissed
 */

import { useState, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, X } from 'lucide-react';
import {
  NarrationEntry,
  parseNarrationContent,
  useAINarrationStore,
} from '../../stores/aiNarrationStore';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import { aiNarrationMessages } from './AINarration.messages';
import { focusDockItem } from '../ui-new/dock/focusDockItem';

interface AINarrationProps {
  narration: NarrationEntry;
  onDismiss?: () => void;
}

export function AINarration({ narration, onDismiss }: AINarrationProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(aiNarrationMessages);
  const [isExpanded, setIsExpanded] = useState(false);
  const markShown = useAINarrationStore((s) => s.markShown);
  const unlockEntry = useKnowledgeStore((s) => s.unlockEntry);

  const paragraphs = parseNarrationContent(narration.content);
  const previewParagraphs = paragraphs.slice(0, 2);
  const hasMore = paragraphs.length > 2;

  useEffect(() => {
    markShown(narration.id);
    if (narration.unlocksEntry) {
      unlockEntry(narration.unlocksEntry);
    }
  }, [narration.id, narration.unlocksEntry, markShown, unlockEntry]);

  // "Continue reading" removes itself; carry focus to where the reading resumes
  // rather than letting it fall to <body>.
  const revealedRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isExpanded) revealedRef.current?.focus();
  }, [isExpanded]);

  // The card waits behind safety states, so a critical alert, a drill or an
  // opened sidebar unmounts it mid-read. Focus inside it would fall to <body>,
  // where Space stops every forklift; the dock takes it, as on dismissal. A
  // layout cleanup runs while the card is still in the document, and before
  // any panel that opens focuses itself.
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    return () => {
      if (card?.contains(document.activeElement)) focusDockItem('overview');
    };
  }, []);

  return (
    <motion.div
      ref={cardRef}
      initial={reducedMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? undefined : { opacity: 0, y: -20, scale: 0.98 }}
      transition={reducedMotion ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 300 }}
      className="bg-gradient-to-br from-slate-800 to-slate-900 border border-cyan-500/30 rounded-xl shadow-2xl shadow-cyan-500/10 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/20 bg-cyan-500/5">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/20 flex items-center justify-center">
            <Bot className="w-5 h-5 text-cyan-300" aria-hidden="true" />
          </div>
          <span className="text-sm font-medium text-cyan-300">{t('title')}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-11 min-w-11 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          aria-label={t('close')}
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Content */}
      <div className="px-4 py-4">
        <div className="space-y-3">
          {(isExpanded ? paragraphs : previewParagraphs).map((para, index) => (
            <motion.p
              key={index}
              ref={index === 2 ? revealedRef : undefined}
              tabIndex={index === 2 ? -1 : undefined}
              initial={!reducedMotion && index >= 2 ? { opacity: 0, y: 10 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reducedMotion ? { duration: 0 } : { delay: index >= 2 ? (index - 2) * 0.1 : 0 }
              }
              className="rounded text-sm text-slate-300 leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {para}
            </motion.p>
          ))}
        </div>

        {hasMore && !isExpanded && (
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="mt-4 min-h-11 px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 hover:text-cyan-100 text-sm font-medium rounded-lg border border-cyan-500/30 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {t('continueReading')}
          </button>
        )}
      </div>
    </motion.div>
  );
}

/**
 * Floating AI narration modal - appears center screen for important moments
 */
interface AINarrationModalProps {
  narration: NarrationEntry | null;
  onDismiss?: () => void;
}

export function AINarrationModal({ narration, onDismiss }: AINarrationModalProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(aiNarrationMessages);
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef as RefObject<HTMLElement>, Boolean(narration), () => onDismiss?.());

  if (!narration) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reducedMotion ? undefined : { opacity: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 pointer-events-auto"
        onClick={onDismiss}
      >
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('title')}
          initial={reducedMotion ? false : { scale: 0.9, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          exit={reducedMotion ? undefined : { scale: 0.9, y: 20 }}
          transition={reducedMotion ? { duration: 0 } : undefined}
          className="w-full max-w-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <AINarration narration={narration} onDismiss={onDismiss} />
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Inline AI narration - smaller, fits in sidebars/panels
 */
interface AINarrationInlineProps {
  narration: NarrationEntry;
  onDismiss?: () => void;
  maxLines?: number;
}

export function AINarrationInline({ narration, onDismiss, maxLines = 3 }: AINarrationInlineProps) {
  const reducedMotion = useReducedMotion();
  const t = useT(aiNarrationMessages);
  const markShown = useAINarrationStore((s) => s.markShown);
  const paragraphs = parseNarrationContent(narration.content);

  useEffect(() => {
    markShown(narration.id);
  }, [narration.id, markShown]);

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      className="bg-cyan-500/5 border border-cyan-500/20 rounded-lg p-3"
    >
      <div className="flex items-start gap-2">
        <Bot className="w-4 h-4 text-cyan-300 mt-0.5 flex-shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p
            className="text-xs text-slate-300 leading-relaxed"
            style={{
              display: '-webkit-box',
              WebkitLineClamp: maxLines,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {paragraphs[0]}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismiss')}
            className="min-h-11 min-w-11 flex items-center justify-center rounded text-slate-300 hover:text-white hover:bg-slate-700/60 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
