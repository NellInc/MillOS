/**
 * ConfidenceBar Component
 *
 * Horizontal progress bar showing AI confidence levels.
 * Color-coded: green (80+), yellow (60-79), red (<60)
 */

import React from 'react';
import { motion } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { formatFixed, useT } from '../../i18n';
import { confidenceBarMessages } from './ConfidenceBar.messages';

interface ConfidenceBarProps {
  confidence: number; // 0-100
  label?: string;
  showPercentage?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ConfidenceBar: React.FC<ConfidenceBarProps> = ({
  confidence,
  label,
  showPercentage = true,
  size = 'md',
  className = '',
}) => {
  const t = useT(confidenceBarMessages);
  const reducedMotion = useReducedMotion();
  const clampedConfidence = Number.isFinite(confidence)
    ? Math.max(0, Math.min(100, confidence))
    : 0;

  // Color coding based on confidence level
  const getColor = () => {
    if (clampedConfidence >= 80) return { bg: 'bg-green-500', text: 'text-green-400' };
    if (clampedConfidence >= 60) return { bg: 'bg-amber-500', text: 'text-amber-400' };
    return { bg: 'bg-red-500', text: 'text-red-400' };
  };

  const colors = getColor();

  const heights = {
    sm: 'h-1',
    md: 'h-2',
    lg: 'h-3',
  };

  return (
    <div className={`${className}`}>
      {(label || showPercentage) && (
        <div className="flex items-center justify-between mb-1">
          {label && (
            <span className="text-[0.6875rem] text-slate-300 uppercase tracking-wider">
              {label}
            </span>
          )}
          {showPercentage && (
            <span className={`text-[0.6875rem] font-mono tabular-nums ${colors.text}`}>
              {formatFixed(clampedConfidence, 0)}%
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedConfidence}
        aria-label={`${label || t('aiConfidence')}: ${formatFixed(clampedConfidence, 0)}%`}
        className={`w-full ${heights[size]} bg-slate-700/50 rounded-full overflow-hidden`}
      >
        <motion.div
          initial={reducedMotion ? false : { width: 0 }}
          animate={{ width: `${clampedConfidence}%` }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.5, ease: 'easeOut' }}
          className={`h-full ${colors.bg} rounded-full`}
        />
      </div>
    </div>
  );
};
