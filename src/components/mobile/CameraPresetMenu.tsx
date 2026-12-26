import React, { useState, useCallback, useEffect, useRef, useId } from 'react';
import { Camera, X, Eye, Factory, Wheat, Filter, Package, Truck, Warehouse } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCameraStore, CAMERA_PRESETS } from '../CameraController';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import { cameraPresetMenuMessages } from './CameraPresetMenu.messages';
import { cameraControllerMessages } from '../CameraController.messages';

// Icons for each preset (matching their purpose)
const PRESET_ICONS = [
  Eye, // Overview
  Factory, // Silos
  Wheat, // Milling
  Filter, // Sifting
  Package, // Packing
  Truck, // Shipping
  Warehouse, // Receiving
];

/**
 * Compact pop-out camera preset menu for mobile.
 * Shows a small camera button that expands to show preset options.
 */
export const CameraPresetMenu: React.FC<{
  /** In the upright phone's column, beside the music player, not in the corner. */
  inRow?: boolean;
}> = ({ inRow = false }) => {
  const t = useT(cameraPresetMenuMessages);
  const tPreset = useT(cameraControllerMessages);
  const reducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const closeMenu = useCallback(() => {
    setIsOpen(false);
    triggerRef.current?.focus();
  }, []);
  const setPreset = useCameraStore((s) => s.setPreset);
  const activePreset = useCameraStore((s) => s.activePreset);

  const handleToggle = useCallback(() => {
    setIsOpen((prev) => !prev);
    // Haptic feedback
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  }, []);

  const handleSelectPreset = useCallback(
    (index: number) => {
      setPreset(index);
      closeMenu();
      // Haptic feedback
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    },
    [setPreset, closeMenu]
  );

  // Dismiss on Escape (keyboard/desktop completeness)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      }
    };
    // Window capture runs before the tour's and the guide's document
    // listeners, so one Escape closes this menu and nothing behind it.
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, closeMenu]);

  return (
    <div
      // In the column its list opens over the cards below (z-40), under a
      // Chronicle decision (z-50).
      className={`pointer-events-auto relative ${inRow ? 'z-[46] shrink-0' : 'z-10'}`}
      style={
        inRow
          ? undefined
          : {
              marginTop: 'max(8px, env(safe-area-inset-top))',
              marginRight: 'max(8px, env(safe-area-inset-right))',
            }
      }
    >
      {/* Outside-tap backdrop: dismisses the menu when tapping elsewhere.
          Sits below the button/menu (z-0) so it catches taps outside only. */}
      {isOpen && (
        <div
          className="fixed inset-0 z-0 pointer-events-auto"
          onClick={closeMenu}
          aria-hidden="true"
        />
      )}

      {/* Main camera button */}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className={`
          relative z-10
          w-11 h-11 rounded-full
          flex items-center justify-center
          transition-all duration-200 motion-reduce:transition-none
          touch-none select-none
          millos-glass
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
          ${
            isOpen
              ? 'bg-cyan-500/80 border-cyan-400 rotate-0'
              : 'border-slate-600/50 hover:bg-slate-700/70'
          }
          border-2
        `}
        aria-label={isOpen ? t('closeMenu') : t('openMenu')}
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
      >
        {isOpen ? (
          <X className="w-5 h-5 text-white" aria-hidden="true" />
        ) : (
          <Camera className="w-5 h-5 text-cyan-400" aria-hidden="true" />
        )}
      </button>

      {/* Pop-out preset menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.8, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: -10 }}
            transition={{ duration: reducedMotion ? 0 : 0.15 }}
            id={menuId}
            ref={menuRef}
            role="group"
            aria-label={t('viewsGroup')}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (
                e.key !== 'ArrowDown' &&
                e.key !== 'ArrowUp' &&
                e.key !== 'Home' &&
                e.key !== 'End'
              )
                return;
              const items = Array.from(
                menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []
              );
              if (items.length === 0) return;
              e.preventDefault();
              if (e.key === 'Home') {
                items[0]?.focus();
                return;
              }
              if (e.key === 'End') {
                items[items.length - 1]?.focus();
                return;
              }
              const idx = items.indexOf(document.activeElement as HTMLButtonElement);
              const step = e.key === 'ArrowDown' ? 1 : items.length - 1;
              items[(Math.max(idx, 0) + (idx === -1 ? 0 : step)) % items.length]?.focus();
            }}
            style={{
              // Preserve both the top trigger and bottom navigation in short
              // landscape viewports; the options scroll within this envelope.
              // In the column: from under the stack to the dock.
              maxHeight: inRow
                ? 'calc(100dvh - var(--upright-stack, 12rem) - 0.75rem - var(--upright-floor, 5.625rem))'
                : 'calc(100dvh - 12rem - max(8px, env(safe-area-inset-top)) - env(safe-area-inset-bottom))',
            }}
            className="absolute right-0 top-14 z-10 flex flex-col millos-glass rounded-xl overflow-hidden min-w-[140px]"
          >
            {/* Header */}
            <div className="shrink-0 px-3 py-2 border-b border-slate-700/50">
              <span className="text-[0.6875rem] text-slate-300 uppercase tracking-wider">
                {t('header')}
              </span>
            </div>

            {/* Preset buttons */}
            <div className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-1.5 space-y-0.5">
              {CAMERA_PRESETS.map((preset, index) => {
                const Icon = PRESET_ICONS[index] || Eye;
                const isActive = activePreset === index;

                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => handleSelectPreset(index)}
                    aria-pressed={isActive}
                    className={`
                      w-full min-h-11 flex items-center gap-2 px-2.5 py-2 rounded-lg
                      transition-colors motion-reduce:transition-none touch-pan-y
                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
                      ${
                        isActive
                          ? 'bg-cyan-600/30 text-cyan-300'
                          : 'text-slate-300 hover:bg-slate-800 active:bg-slate-700'
                      }
                    `}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    <div className="flex-1 text-left">
                      <div className="text-xs font-medium">
                        {tPreset('presetName', { name: preset.name })}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
