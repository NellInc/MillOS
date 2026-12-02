/**
 * Shared Decision Icon and Color Utilities
 *
 * Consolidates duplicate getTypeIcon, getStatusIcon, getTypeColor, and getPriorityBadge
 * functions that were scattered across multiple components.
 */

import React from 'react';
import {
  CheckCircle,
  Clock,
  AlertTriangle,
  Zap,
  Wrench,
  Network,
  Target,
  Shield,
  Bot,
  Activity,
} from 'lucide-react';
import type { AIDecision } from '../types';
import { translate } from '../i18n';
import { decisionIconsMessages as msg } from './decisionIcons.messages';

type DecisionType = AIDecision['type'];
type DecisionStatus = AIDecision['status'];
type DecisionPriority = AIDecision['priority'];

// Icon size variants
type IconSize = 'xs' | 'sm' | 'md' | 'lg';
const iconSizeClasses: Record<IconSize, string> = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
};

/**
 * Get icon for AI decision type
 */
export function getDecisionTypeIcon(
  type: DecisionType | string,
  size: IconSize = 'sm'
): React.ReactNode {
  const sizeClass = Object.prototype.hasOwnProperty.call(iconSizeClasses, size)
    ? iconSizeClasses[size]
    : iconSizeClasses.sm;
  switch (type) {
    case 'coordination':
      return <Network className={`${sizeClass} text-green-400`} aria-hidden="true" />;
    case 'optimization':
      return <Zap className={`${sizeClass} text-cyan-400`} aria-hidden="true" />;
    case 'prediction':
      return <Target className={`${sizeClass} text-purple-400`} aria-hidden="true" />;
    case 'maintenance':
      return <Wrench className={`${sizeClass} text-amber-400`} aria-hidden="true" />;
    case 'safety':
      return <Shield className={`${sizeClass} text-red-400`} aria-hidden="true" />;
    default:
      return <Bot className={`${sizeClass} text-slate-400`} aria-hidden="true" />;
  }
}

/**
 * Get icon for AI decision status
 */
export function getDecisionStatusIcon(
  status: DecisionStatus | string,
  size: IconSize = 'sm'
): React.ReactNode {
  const sizeClass = Object.prototype.hasOwnProperty.call(iconSizeClasses, size)
    ? iconSizeClasses[size]
    : iconSizeClasses.sm;
  // The icon is often the only status signal on a card, so it is labelled
  // (a label also stops lucide from auto-hiding it from assistive tech).
  switch (status) {
    case 'completed':
      return (
        <CheckCircle
          className={`${sizeClass} text-green-400`}
          role="img"
          aria-label={translate(msg, 'statusCompleted')}
        />
      );
    case 'in_progress':
      return (
        <Activity
          className={`${sizeClass} text-blue-400 motion-safe:animate-pulse`}
          role="img"
          aria-label={translate(msg, 'statusInProgress')}
        />
      );
    case 'pending':
      return (
        <Clock
          className={`${sizeClass} text-yellow-400`}
          role="img"
          aria-label={translate(msg, 'statusPending')}
        />
      );
    case 'superseded':
      return (
        <AlertTriangle
          className={`${sizeClass} text-slate-400`}
          role="img"
          aria-label={translate(msg, 'statusSuperseded')}
        />
      );
    default:
      return (
        <Clock
          className={`${sizeClass} text-slate-400`}
          role="img"
          aria-label={translate(msg, 'statusUnknown')}
        />
      );
  }
}

/**
 * Get gradient color class for AI decision type
 */
export function getDecisionTypeColor(type: DecisionType | string): string {
  switch (type) {
    case 'coordination':
      return 'from-blue-500/20 to-blue-600/20 border border-blue-500/30';
    case 'optimization':
      return 'from-green-500/20 to-green-600/20 border border-green-500/30';
    case 'prediction':
      return 'from-purple-500/20 to-indigo-600/20 border border-purple-500/30';
    case 'maintenance':
      return 'from-amber-500/20 to-amber-600/20 border border-amber-500/30';
    case 'safety':
      return 'from-red-500/20 to-red-600/20 border border-red-500/30';
    default:
      return 'from-slate-500/20 to-slate-600/20 border border-slate-500/30';
  }
}

/**
 * Get badge classes for AI decision priority
 */
export function getDecisionPriorityBadge(priority: DecisionPriority): string {
  const colors: Record<DecisionPriority, string> = {
    critical: 'bg-red-500/20 text-red-200 border-red-500/40',
    high: 'bg-orange-500/20 text-orange-200 border-orange-500/40',
    medium: 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
    low: 'bg-slate-500/20 text-slate-200 border-slate-500/40',
  };
  return Object.prototype.hasOwnProperty.call(colors, priority) ? colors[priority] : colors.medium;
}

/**
 * Get text color class for AI decision type
 */
export function getDecisionTypeTextColor(type: DecisionType | string): string {
  switch (type) {
    case 'coordination':
      return 'text-blue-400';
    case 'optimization':
      return 'text-green-400';
    case 'prediction':
      return 'text-purple-400';
    case 'maintenance':
      return 'text-yellow-400';
    case 'safety':
      return 'text-red-400';
    default:
      return 'text-gray-400';
  }
}
