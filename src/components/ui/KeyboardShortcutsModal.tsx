import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Keyboard, Search, X } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import { walkKeyMessages } from '../walkKeys.messages';
import { keyboardShortcutsModalMessages } from './KeyboardShortcutsModal.messages';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const theme = useUIStore((state) => state.theme);
  const reducedMotion = useReducedMotion();

  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef as React.RefObject<HTMLElement>, isOpen, onClose);
  const t = useT(keyboardShortcutsModalMessages);
  const walk = useT(walkKeyMessages);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const shortcuts = useMemo(
    () => [
      {
        category: t('categoryCamera'),
        items: [
          { key: 'W / ↑', description: t('moveForward') },
          { key: 'S / ↓', description: t('moveBackward') },
          { key: 'A / ←', description: t('strafeLeft') },
          { key: 'D / →', description: t('strafeRight') },
          { key: 'Q', description: t('moveDown') },
          { key: 'E', description: t('moveUp') },
          { key: t('keyDrag'), description: t('rotateCamera') },
          { key: t('keyScroll'), description: t('zoom') },
          { key: '1-7', description: t('cameraPresets') },
          { key: '0', description: t('resetCamera') },
          { key: '9', description: walk('picture') },
          { key: 'V', description: t('firstPerson') },
          { key: 'Shift', description: t('sprint') },
        ],
      },
      {
        category: t('categoryControls'),
        items: [
          { key: 'P', description: t('pause') },
          { key: 'I', description: t('toggleAI') },
          { key: 'O', description: t('toggleSCADA') },
          { key: 'Z', description: t('toggleSafetyZones') },
          { key: 'H', description: t('toggleHeatMap') },
          { key: 'K', description: t('toggleCascade') },
          { key: 'J', description: t('toggleStrategic') },
          { key: 'T', description: t('toggleTarget') },
          { key: 'U', description: t('toggleEnergy') },
          { key: 'Y', description: t('toggleMultiObjective') },
          { key: '$', description: t('toggleCost') },
          { key: 'F', description: t('toggleFullscreen') },
          { key: 'G', description: t('toggleMiniMap') },
          { key: 'C', description: t('toggleAutoRotate') },
          { key: 'Ctrl+B', description: t('blueprint') },
          { key: '+/-', description: t('speed') },
          { key: 'ESC', description: t('closePanels') },
          { key: t('keyClick'), description: t('select') },
        ],
      },
      {
        category: t('categoryWorkspaces'),
        items: [
          { key: 'N', description: t('openCommitment') },
          { key: 'B', description: t('openNotifications') },
          { key: 'L', description: t('toggleSafety') },
          { key: 'M', description: t('toggleChronicle') },
        ],
      },
      {
        category: t('categoryGraphics'),
        items: [
          { key: 'F1', description: t('lowQuality') },
          { key: 'F2', description: t('mediumQuality') },
          { key: 'F3', description: t('highQuality') },
          { key: 'F4', description: t('ultraQuality') },
        ],
      },
      {
        category: t('categoryFirstPerson'),
        items: [
          { key: t('keySpace'), description: t('jump') },
          { key: `E / ${t('keyClick')}`, description: walk('act') },
          { key: 'G', description: walk('map') },
          { key: ',', description: walk('fleetMap') },
          { key: 'R / Q', description: t('forks') },
          { key: 'ESC', description: walk('freeMouse') },
        ],
      },
      {
        category: t('categorySafety'),
        items: [{ key: 'X', description: t('forkliftStop') }],
      },
    ],
    [t, walk]
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredShortcuts = useMemo(() => {
    if (!normalizedQuery) return shortcuts;
    return shortcuts
      .map((section) => {
        if (section.category.toLowerCase().includes(normalizedQuery)) return section;
        return {
          ...section,
          items: section.items.filter(
            (item) =>
              item.key.toLowerCase().includes(normalizedQuery) ||
              item.description.toLowerCase().includes(normalizedQuery)
          ),
        };
      })
      .filter((section) => section.items.length > 0);
  }, [normalizedQuery, shortcuts]);

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reducedMotion ? { duration: 0 } : undefined}
      className="fixed inset-0 z-[1000] flex items-center justify-center pointer-events-auto"
      onClick={onClose}
    >
      <div
        className={`absolute inset-0 backdrop-blur-sm ${theme === 'light' ? 'bg-black/40' : 'bg-black/60'}`}
      />
      <motion.div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kbd-shortcuts-title"
        // A click on the list focuses the dialog, not <body>, where the global
        // shortcuts (X stops the forklifts) no longer saw it.
        tabIndex={-1}
        initial={reducedMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
        animate={reducedMotion ? { opacity: 1 } : { scale: 1, opacity: 1 }}
        exit={reducedMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className={`relative millos-glass millos-glass-thick rounded-2xl max-w-md w-full mx-4 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          theme === 'light' ? 'bg-white/95 border border-slate-200' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(event) => {
          if (
            event.key === '?' &&
            !(event.target instanceof HTMLInputElement) &&
            !event.nativeEvent.isComposing &&
            event.keyCode !== 229
          ) {
            event.preventDefault();
            onClose();
          }
        }}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between p-4 border-b ${
            theme === 'light'
              ? 'border-slate-200'
              : 'border-cyan-200/15 bg-gradient-to-r from-cyan-400/[0.06] to-transparent'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`rounded-xl border p-1.5 ${
                theme === 'light'
                  ? 'border-cyan-200 bg-cyan-50'
                  : 'border-cyan-300/25 bg-cyan-400/12'
              }`}
            >
              <Keyboard
                className={`w-4 h-4 ${theme === 'light' ? 'text-cyan-600' : 'text-cyan-300'}`}
                aria-hidden="true"
              />
            </span>
            <h2
              id="kbd-shortcuts-title"
              className={`text-lg font-bold tracking-[-0.02em] ${
                theme === 'light' ? 'text-slate-800' : 'text-white'
              }`}
            >
              {t('title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className={`min-h-11 min-w-11 rounded-xl flex items-center justify-center transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              theme === 'light'
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-800'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Filter */}
        <div
          className={`px-4 pt-3 pb-2.5 border-b ${
            theme === 'light' ? 'border-slate-200' : 'border-cyan-200/15'
          }`}
        >
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                theme === 'light' ? 'text-slate-500' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="shortcuts-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('searchLabel')}
              placeholder={t('searchPlaceholder')}
              className={`min-h-10 w-full rounded-xl pl-8 pr-8 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                theme === 'light'
                  ? 'border border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-500'
                  : 'millos-well text-white placeholder:text-slate-400'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('clearSearch')}
                className={`absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded ${
                  theme === 'light'
                    ? 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                    : 'text-slate-400 hover:bg-slate-700 hover:text-white'
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div
          tabIndex={0}
          className="p-4 max-h-[55vh] overflow-y-auto overscroll-contain space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
        >
          {filteredShortcuts.length === 0 ? (
            <p
              className={`py-6 text-center text-xs ${
                theme === 'light' ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              {t('noMatchingShortcuts')}
            </p>
          ) : (
            filteredShortcuts.map((section) => (
              <div key={section.category}>
                <h3
                  className={`text-[0.6875rem] font-bold uppercase tracking-wider mb-2 ${
                    theme === 'light' ? 'text-slate-700' : 'text-slate-300'
                  }`}
                >
                  {section.category}
                </h3>
                <div className="space-y-1">
                  {section.items.map((item) => (
                    <div
                      key={item.key}
                      className={`flex items-center justify-between py-2 px-2.5 rounded-xl ${
                        theme === 'light' ? 'bg-slate-100' : 'millos-card'
                      }`}
                    >
                      <span
                        className={`text-xs ${theme === 'light' ? 'text-slate-600' : 'text-slate-200'}`}
                      >
                        {item.description}
                      </span>
                      <kbd
                        className={`px-2 py-0.5 text-[0.6875rem] font-mono font-bold rounded-md border ${
                          theme === 'light'
                            ? 'bg-white text-slate-700 border-slate-300'
                            : 'millos-well border-cyan-300/25 text-cyan-200'
                        }`}
                      >
                        {item.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          className={`p-3 border-t text-center ${
            theme === 'light' ? 'border-slate-200' : 'border-cyan-200/15 bg-[#040e17]/40'
          }`}
        >
          <p
            className={`text-[0.6875rem] ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
          >
            {t('pressBefore')}{' '}
            <kbd
              className={`px-1.5 py-0.5 rounded-md text-[0.6875rem] font-mono ${
                theme === 'light'
                  ? 'bg-slate-200 text-slate-600'
                  : 'millos-well border-cyan-300/25 text-cyan-200'
              }`}
            >
              ?
            </kbd>{' '}
            {t('pressAfter')}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
};
