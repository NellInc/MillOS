import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Info, ExternalLink } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useReducedMotion } from '../hooks/useReducedMotion';
import pkg from '../../package.json';
import { useLocale, useT } from '../i18n';
import { aboutModalMessages } from './AboutModal.messages';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose, theme }) => {
  const reducedMotion = useReducedMotion();
  const bgClass = theme === 'light' ? 'bg-white' : 'bg-slate-900';
  const textClass = theme === 'light' ? 'text-slate-800' : 'text-slate-200';
  const mutedClass = theme === 'light' ? 'text-slate-600' : 'text-slate-300';
  const linkClass = theme === 'light' ? 'text-blue-700' : 'text-cyan-300';
  const borderClass = theme === 'light' ? 'border-slate-200' : 'border-slate-700';

  const t = useT(aboutModalMessages);
  const locale = useLocale();
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef as React.RefObject<HTMLElement>, isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="fixed inset-0 bg-black/50 z-[1000] pointer-events-auto"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Modal */}
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-modal-title"
            // A click on the text focuses the dialog, not <body>, where the
            // global shortcuts (Space stops the forklifts) no longer saw it.
            tabIndex={-1}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.95 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[1000] w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain ${bgClass} rounded-lg shadow-xl border ${borderClass} pointer-events-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400`}
          >
            {/* Header */}
            <div className={`flex items-center justify-between p-4 border-b ${borderClass}`}>
              <div className="flex items-center gap-2">
                <Info className={`w-5 h-5 ${textClass}`} aria-hidden="true" />
                <h2 id="about-modal-title" className={`text-lg font-semibold ${textClass}`}>
                  {t('title')}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className={`min-h-11 min-w-11 flex items-center justify-center rounded hover:bg-slate-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${mutedClass}`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Content */}
            <div className={`p-4 space-y-4 ${textClass}`}>
              <p className={mutedClass}>{t('description')}</p>

              {/* Music Credits */}
              <div>
                <h3 className="font-medium mb-2">{t('music')}</h3>
                <ul className={`text-sm space-y-2 ${mutedClass}`}>
                  <li className="flex items-start gap-2">
                    <span>
                      {t('musicBy')}{' '}
                      <a
                        href="https://incompetech.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} underline underline-offset-2 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                      >
                        Kevin MacLeod <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>{' '}
                      (CC BY 4.0), {t('musicInArchives')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span>{t('soundtrackBy')}</span>
                  </li>
                </ul>
              </div>

              {/* PA voice: CC BY-NC 4.0 weights, credited as the licence asks (D-025) */}
              <div>
                <h3 className="font-medium mb-2">{t('voice')}</h3>
                <ul className={`text-sm space-y-2 ${mutedClass}`}>
                  <li className="flex items-start gap-2">
                    <span>
                      {t('voiceModelsBy')}{' '}
                      <a
                        href="https://huggingface.co/gradium"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} underline underline-offset-2 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                      >
                        Gradium <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>{' '}
                      (
                      <a
                        href="https://creativecommons.org/licenses/by-nc/4.0/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                      >
                        CC BY-NC 4.0
                      </a>
                      ), {t('voiceRuntimeBy')}{' '}
                      <a
                        href="https://github.com/blixt/phonon"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} underline underline-offset-2 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                      >
                        blixt/phonon <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </span>
                  </li>
                </ul>
              </div>

              {/* 3D Model Credits */}
              <div>
                <h3 className="font-medium mb-2">{t('modelCredits')}</h3>
                <ul className={`text-sm space-y-2 ${mutedClass}`}>
                  <li className="flex items-start gap-2">
                    <span className="shrink-0">{t('forklift')}</span>
                    <span>
                      {t('forkliftBy')}{' '}
                      <a
                        href="https://sketchfab.com/3d-models/forklift-d40cae50e04145dd997cdca415cd72ad"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} underline underline-offset-2 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                      >
                        Sketchfab <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>{' '}
                      (CC BY 4.0)
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span>{t('generatedModels')}</span>
                  </li>
                </ul>
              </div>

              {/* Version */}
              <div
                className={`flex flex-wrap items-center justify-between gap-x-4 text-xs ${mutedClass} pt-2 border-t ${borderClass}`}
              >
                <p>{t('version', { version: pkg.version })}</p>
                <a
                  href={`${import.meta.env.BASE_URL}landing/${
                    locale === 'pt-BR' ? 'your-data.pt-BR.html' : 'your-data.html'
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${linkClass} inline-flex min-h-11 items-center gap-1 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded`}
                >
                  {t('yourData')} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
