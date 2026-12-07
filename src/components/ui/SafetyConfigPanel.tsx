import React, { useId, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { Shield, ChevronDown, ChevronUp } from 'lucide-react';
import { useSafetyStore } from '../../stores/safetyStore';
import { useUIStore } from '../../stores/uiStore';
import { formatFixed, useT } from '../../i18n';
import { safetyConfigPanelMessages } from './SafetyConfigPanel.messages';

export const SafetyConfigPanel: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const t = useT(safetyConfigPanelMessages);
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  const safetyConfig = useSafetyStore((state) => state.safetyConfig);
  const setSafetyConfig = useSafetyStore((state) => state.setSafetyConfig);
  const theme = useUIStore((state) => state.theme);

  const safeVehicleDetection = Number.isFinite(safetyConfig.vehicleDetectionRadius)
    ? safetyConfig.vehicleDetectionRadius
    : 2.5;
  const safeForkliftSpacing = Number.isFinite(safetyConfig.forkliftSafetyRadius)
    ? safetyConfig.forkliftSafetyRadius
    : 4;
  const safePathCheck = Number.isFinite(safetyConfig.pathCheckDistance)
    ? safetyConfig.pathCheckDistance
    : 5;
  const safeSpeedZoneSlowdown = Number.isFinite(safetyConfig.speedZoneSlowdown)
    ? safetyConfig.speedZoneSlowdown
    : 0.5;

  const updateNumeric = (key: keyof typeof safetyConfig, raw: string) => {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) setSafetyConfig({ [key]: parsed });
  };

  return (
    <div
      className={`border-t pt-2 mt-2 ${theme === 'light' ? 'border-slate-200' : 'border-cyan-200/15'}`}
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={contentId}
        className={`w-full min-h-11 flex items-center justify-between rounded text-xs font-medium transition-colors motion-reduce:transition-none py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          theme === 'light'
            ? 'text-slate-600 hover:text-slate-800'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-green-500" aria-hidden="true" />
          {t('title')}
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            id={contentId}
            initial={reducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className={`space-y-3 overflow-hidden ${theme === 'light' ? 'pt-2' : 'millos-card mt-2 rounded-xl p-3'}`}
          >
            {/* Mobile-equipment detection radius */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={theme === 'light' ? 'text-slate-600' : 'text-slate-300'}>
                  {t('vehicleDetection')}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    theme === 'light' ? 'text-green-700' : 'text-green-400'
                  }`}
                >
                  {formatFixed(safeVehicleDetection, 1)}m
                </span>
              </div>
              <input
                type="range"
                aria-label={t('vehicleDetectionAria')}
                min="1"
                max="5"
                step="0.1"
                value={safeVehicleDetection}
                aria-valuetext={t('valueMetres', {
                  value: formatFixed(safeVehicleDetection, 1),
                })}
                onChange={(e) => updateNumeric('vehicleDetectionRadius', e.target.value)}
                className={`w-full h-2 rounded-lg appearance-none cursor-pointer accent-green-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  theme === 'light' ? 'bg-slate-200' : 'bg-slate-800'
                }`}
              />
            </div>

            {/* Forklift Safety Radius */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={theme === 'light' ? 'text-slate-600' : 'text-slate-300'}>
                  {t('forkliftSpacing')}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    theme === 'light' ? 'text-blue-700' : 'text-blue-400'
                  }`}
                >
                  {formatFixed(safeForkliftSpacing, 1)}m
                </span>
              </div>
              <input
                type="range"
                aria-label={t('forkliftSpacingAria')}
                min="2"
                max="8"
                step="0.5"
                value={safeForkliftSpacing}
                aria-valuetext={t('valueMetres', {
                  value: formatFixed(safeForkliftSpacing, 1),
                })}
                onChange={(e) => updateNumeric('forkliftSafetyRadius', e.target.value)}
                className={`w-full h-2 rounded-lg appearance-none cursor-pointer accent-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  theme === 'light' ? 'bg-slate-200' : 'bg-slate-800'
                }`}
              />
            </div>

            {/* Path Check Distance */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={theme === 'light' ? 'text-slate-600' : 'text-slate-300'}>
                  {t('lookAheadDistance')}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    theme === 'light' ? 'text-purple-700' : 'text-purple-400'
                  }`}
                >
                  {formatFixed(safePathCheck, 1)}m
                </span>
              </div>
              <input
                type="range"
                aria-label={t('lookAheadDistanceAria')}
                min="2"
                max="10"
                step="0.5"
                value={safePathCheck}
                aria-valuetext={t('valueMetres', {
                  value: formatFixed(safePathCheck, 1),
                })}
                onChange={(e) => updateNumeric('pathCheckDistance', e.target.value)}
                className={`w-full h-2 rounded-lg appearance-none cursor-pointer accent-purple-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  theme === 'light' ? 'bg-slate-200' : 'bg-slate-800'
                }`}
              />
            </div>

            {/* Speed Zone Slowdown */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={theme === 'light' ? 'text-slate-600' : 'text-slate-300'}>
                  {t('speedZoneRate')}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    theme === 'light' ? 'text-amber-700' : 'text-amber-400'
                  }`}
                >
                  {formatFixed(safeSpeedZoneSlowdown * 100, 0)}%
                </span>
              </div>
              <input
                type="range"
                aria-label={t('speedZoneRateAria')}
                min="0.2"
                max="0.8"
                step="0.1"
                value={safeSpeedZoneSlowdown}
                aria-valuetext={t('valuePercent', {
                  value: formatFixed(Math.round(safeSpeedZoneSlowdown * 100), 0),
                })}
                onChange={(e) => updateNumeric('speedZoneSlowdown', e.target.value)}
                className={`w-full h-2 rounded-lg appearance-none cursor-pointer accent-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  theme === 'light' ? 'bg-slate-200' : 'bg-slate-800'
                }`}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
