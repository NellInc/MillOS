import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, ExternalLink, Mail, MessageSquare, X } from 'lucide-react';
import pkg from '../../../package.json';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { LOCALE_LABELS, createTranslator, getLocale, useT } from '../../i18n';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { getLastError } from '../../utils/lastError';
import {
  FEEDBACK_EMAIL,
  cleanErrorText,
  composeNote,
  issueAddress,
  mailAddress,
} from '../../utils/playerNote';
import { noteDialogMessages } from './NoteDialog.messages';

const BUILD_ID = typeof __MILLOS_BUILD_ID__ === 'string' ? __MILLOS_BUILD_ID__ : 'development';

const QUALITY_LABELS = {
  low: 'qualityLow',
  medium: 'qualityMedium',
  high: 'qualityHigh',
  ultra: 'qualityUltra',
} as const;

function freshNote(): string {
  const locale = getLocale();
  const say = createTranslator(noteDialogMessages, locale);
  const error = cleanErrorText(getLastError() ?? '');
  return composeNote([
    say('version', { version: pkg.version, build: BUILD_ID }),
    say('quality', { quality: say(QUALITY_LABELS[useGraphicsStore.getState().graphics.quality]) }),
    say('language', { language: LOCALE_LABELS[locale] }),
    ...(error ? [say('lastError', { error })] : []),
  ]);
}

type CopyResult = 'idle' | 'copied' | 'failed';

interface NoteDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Overridden only by tests: the button shows when the constant holds an address. */
  email?: string;
}

/**
 * A note to the person who makes the game. Everything it would send is in the
 * text box, to be read and changed; the only two ways out are the player's own
 * clipboard and a link the player presses.
 */
export const NoteDialog: React.FC<NoteDialogProps> = ({
  isOpen,
  onClose,
  email = FEEDBACK_EMAIL,
}) => {
  const t = useT(noteDialogMessages);
  const reducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const titleId = useId();
  const publicId = useId();
  const [note, setNote] = useState('');
  // What the game last wrote. A note the player has not touched is written
  // afresh each time the dialog opens; one they have is kept as they left it.
  const written = useRef('');
  const caretFrame = useRef(0);
  const [copyResult, setCopyResult] = useState<CopyResult>('idle');

  useFocusTrap(dialogRef as React.RefObject<HTMLElement>, isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    setCopyResult('idle');
    if (note === written.current) {
      written.current = freshNote();
      setNote(written.current);
    }
    // After the trap has taken focus: the box, with the caret above the details.
    const box = textRef.current;
    box?.focus();
    caretFrame.current = requestAnimationFrame(() => {
      box?.setSelectionRange(0, 0);
      if (box) box.scrollTop = 0;
    });
    return () => cancelAnimationFrame(caretFrame.current);
    // Keyed on opening alone: typing must not move the caret back to the top.
  }, [isOpen]);

  const issue = issueAddress(note, t('fallbackTitle'));
  const mail = email ? mailAddress(email, note, t('fallbackTitle')) : null;

  const copyNote = async () => {
    try {
      await navigator.clipboard.writeText(note.trim());
      setCopyResult('copied');
    } catch {
      // A frame still owed from opening would put the caret back over the selection.
      cancelAnimationFrame(caretFrame.current);
      textRef.current?.focus();
      textRef.current?.select();
      setCopyResult('failed');
    }
  };

  const buttonClass =
    'millos-card millos-card-interactive inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

  // At the body: the sidebar and the phone sheet are both transformed boxes, and
  // a fixed dialog inside either is centred on the box and clipped by it.
  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="fixed inset-0 bg-[#030b14]/65 backdrop-blur-sm z-[1000] pointer-events-auto"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[1000] w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 shadow-2xl pointer-events-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <div className="flex items-center justify-between p-4 pb-2">
              <h2
                id={titleId}
                className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em] text-white"
              >
                <MessageSquare className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                {t('sendNote')}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-300 transition-colors motion-reduce:transition-none hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-4 pt-2">
              <textarea
                ref={textRef}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setCopyResult('idle');
                }}
                aria-label={t('yourNote')}
                rows={10}
                className="block w-full resize-y rounded-xl border border-white/15 bg-[#040e17]/70 p-3 text-base leading-relaxed text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyNote()} className={buttonClass}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('copy')}
                </button>
                <a
                  href={issue.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={publicId}
                  className={buttonClass}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t('openIssue')}
                </a>
                {mail && (
                  <a href={mail.href} className={buttonClass}>
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    {t('openMail')}
                  </a>
                )}
              </div>

              <p id={publicId} className="text-sm text-slate-300">
                {t('issueIsPublic')}
                {(issue.shortened || mail?.shortened) && ` ${t('shortened')}`}
              </p>
              <p role="status" className="text-sm text-slate-200">
                {copyResult === 'copied' && t('copied')}
                {copyResult === 'failed' && t('copyFailed')}
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
};
