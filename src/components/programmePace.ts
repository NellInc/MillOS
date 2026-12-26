/**
 * How the open orders stand, for the goal tracker and the main bar, so the two
 * never disagree: one already late (behind), one the dock is forecast to send
 * late (atRisk, finding GP7), or neither (onTrack). An order of a programme
 * taken early counts beside the running programme's own.
 */
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { customerDisplayName } from '../stores/customerNames';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import type { OpenProgramme } from '../stores/programmeCommitment';
import { useProgrammeRisk } from '../systems/dockOutlookRuntime';
import { formatFixed, useT } from '../i18n';
import { programmePaceMessages } from './programmePace.messages';

export type ProgrammePace = 'behind' | 'atRisk' | 'onTrack';

/** The figures' colour on the main bar: the tracker's own, plain while on track. */
const FIGURE_COLOURS: Record<ProgrammePace, string> = {
  behind: 'text-red-300',
  atRisk: 'text-amber-300',
  onTrack: 'text-slate-200',
};

/** The forecast's minutes as shown: to five, never none. */
const shownMinutes = (late: number) => Math.max(5, Math.round(late / 5) * 5);

export function useProgrammePace(programme: OpenProgramme | null): {
  pace: ProgrammePace;
  /** The customer at risk and how late the order is expected to be, or null. */
  expected: string | null;
  figures: string;
} {
  const t = useT(programmePaceMessages);
  const risk = useProgrammeRisk();
  const late = useOperationsCampaignStore(({ orders }) => orders.some((o) => o.status === 'late'));
  const pace: ProgrammePace =
    programme === null || isBenchmarkRuntime()
      ? 'onTrack'
      : late
        ? 'behind'
        : risk
          ? 'atRisk'
          : 'onTrack';
  return {
    pace,
    expected:
      pace === 'atRisk' && risk
        ? t('expectedLate', {
            customer: customerDisplayName(risk.customer),
            minutes: formatFixed(shownMinutes(risk.lateMinutes), 0),
          })
        : null,
    figures: FIGURE_COLOURS[pace],
  };
}
