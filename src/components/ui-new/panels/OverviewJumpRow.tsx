import React, { useRef } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useT } from '../../../i18n';
import { playableShiftMessages } from '../onboarding/PlayableShift.messages';
import { overviewPanelMessages } from './OverviewPanel.messages';
import { overviewJumpRowMessages } from './OverviewJumpRow.messages';

export type OverviewSection =
  | 'commitment'
  | 'debrief'
  | 'machines'
  | 'energy'
  | 'docks'
  | 'maintenance';

/** The sections, in the order the column has them. */
export const OVERVIEW_SECTIONS: readonly OverviewSection[] = [
  'commitment',
  'debrief',
  'machines',
  'energy',
  'docks',
  'maintenance',
];

/**
 * Overview is one long column (IA8): each button brings its section's heading
 * to the top of it and moves focus there.
 * Working if any of the six is one press away and Tab carries on from there.
 */
export const OverviewJumpRow: React.FC<{
  /** The scroll box that holds the headings marked `data-overview-section`. */
  column: React.RefObject<HTMLElement | null>;
}> = ({ column }) => {
  const t = useT(overviewJumpRowMessages);
  const panel = useT(overviewPanelMessages);
  const shift = useT(playableShiftMessages);
  const reducedMotion = useReducedMotion();
  const names: Record<OverviewSection, string> = {
    commitment: shift('shiftCommitment'),
    debrief: shift('shiftDebrief'),
    machines: panel('machineStatus'),
    energy: panel('energyHeading'),
    docks: panel('dockStatus'),
    maintenance: panel('predictiveMaintenance'),
  };
  const jump = (section: OverviewSection) => {
    const heading = column.current?.querySelector<HTMLElement>(
      `[data-overview-section="${section}"]`
    );
    if (!heading) return;
    heading.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'instant' : 'smooth' });
    heading.focus({ preventScroll: true });
  };
  return (
    <nav
      aria-label={t('navLabel')}
      className="grid shrink-0 grid-cols-3 gap-1 border-b border-white/10 px-4 py-2"
    >
      {OVERVIEW_SECTIONS.map((section) => (
        <button
          key={section}
          type="button"
          onClick={() => jump(section)}
          className="min-h-9 rounded-lg border border-white/10 bg-white/[0.04] px-1 text-center text-[0.6875rem] leading-[0.875rem] font-medium text-slate-200 transition-colors motion-reduce:transition-none hover:border-cyan-300/40 hover:bg-cyan-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {names[section]}
        </button>
      ))}
    </nav>
  );
};

/**
 * Overview's scroll box with the row above it, not in it: always in view, never
 * over a heading, and every other link into the column scrolls as it did.
 * `relative` keeps the column's screen-reader-only texts inside it: placed by
 * the panel instead, they made the panel itself scroll and a jump took the row
 * out of view.
 */
export const OverviewColumn: React.FC<React.PropsWithChildren> = ({ children }) => {
  const columnRef = useRef<HTMLDivElement>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <OverviewJumpRow column={columnRef} />
      <div
        ref={columnRef}
        className="relative min-h-0 flex-1 p-4 space-y-4 overflow-y-auto overscroll-contain custom-scrollbar"
      >
        {children}
      </div>
    </div>
  );
};
