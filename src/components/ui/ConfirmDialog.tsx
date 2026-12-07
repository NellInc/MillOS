import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import { confirmDialogMessages } from './ConfirmDialog.messages';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Colour accent for the icon + confirm button. Use 'red' for destructive actions. */
  tone?: 'amber' | 'red';
  /**
   * The confirmed action is running: every control stays in place but does
   * nothing, so Cancel, the backdrop and Escape cannot close the dialog over
   * an action that will finish anyway. Controls stay focusable (aria-disabled,
   * not disabled) so keyboard focus is not dropped to <body>.
   */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Styled, accessible confirmation dialog — a themed replacement for the native
 * window.confirm(). Follows the app modal pattern (see AboutModal): framer-motion
 * backdrop + panel, focus trap with Escape-to-close, role="dialog"/aria-modal.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = 'amber',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const t = useT(confirmDialogMessages);
  const reducedMotion = useReducedMotion();
  const modalRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const descId = useId();
  const cancel = busy ? () => {} : onCancel;
  const confirm = busy ? () => {} : onConfirm;
  useFocusTrap(modalRef as React.RefObject<HTMLElement>, isOpen, cancel);

  const toneStyles =
    tone === 'red'
      ? {
          icon: 'text-rose-300',
          medallion: 'border-rose-400/30 bg-rose-500/15',
          confirm: 'bg-red-700 hover:bg-red-600 text-white focus-visible:ring-red-500',
        }
      : {
          icon: 'text-amber-300',
          medallion: 'border-amber-400/30 bg-amber-500/15',
          confirm: 'bg-amber-700 hover:bg-amber-600 text-white focus-visible:ring-amber-500',
        };

  // Render through a portal to document.body: SettingsPanel lives inside the
  // ContextSidebar, a framer-motion <aside> whose transform makes position:fixed
  // resolve against the sidebar instead of the viewport. The portal escapes that
  // containing block so the backdrop/dialog cover the whole screen and centre.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="fixed inset-0 bg-[#030b14]/65 backdrop-blur-sm z-[1000] pointer-events-auto"
            onClick={cancel}
            aria-hidden="true"
          />

          {/* Dialog */}
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            // A click on the message focuses the dialog, not <body>, where the
            // global shortcuts (Space stops the forklifts) no longer saw it.
            tabIndex={-1}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[1000] w-[calc(100%-2rem)] max-w-sm millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 shadow-2xl overflow-hidden pointer-events-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-cyan-200/15 bg-gradient-to-r from-cyan-400/[0.05] to-transparent">
              <div className="flex items-center gap-2.5">
                <span className={`rounded-xl border p-1.5 ${toneStyles.medallion}`}>
                  <AlertTriangle className={`w-4 h-4 ${toneStyles.icon}`} aria-hidden="true" />
                </span>
                <h2 id={titleId} className="text-base font-semibold tracking-[-0.015em] text-white">
                  {title}
                </h2>
              </div>
              <button
                type="button"
                onClick={cancel}
                aria-disabled={busy || undefined}
                aria-label={t('close')}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Message */}
            <div className="p-4">
              <div id={descId} className="text-sm leading-relaxed text-slate-200">
                {message}
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-2 p-4 border-t border-cyan-200/15 bg-[#040e17]/40">
              <button
                type="button"
                onClick={cancel}
                aria-disabled={busy || undefined}
                className="millos-card millos-card-interactive min-h-11 px-4 py-2 rounded-xl text-sm font-medium text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {cancelLabel ?? t('cancel')}
              </button>
              <button
                type="button"
                onClick={confirm}
                aria-disabled={busy || undefined}
                className={`min-h-11 px-4 py-2 rounded-xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 transition-colors motion-reduce:transition-none ${toneStyles.confirm}`}
              >
                {confirmLabel ?? t('confirm')}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
};
