import { HardHat } from 'lucide-react';
import { workName, workSite } from '../../../chronicle/workSites';
import { useT } from '../../../i18n';
import { useFinishedWorks } from '../../../stores/finishedWorks';
import { finishedWorksMessages } from './FinishedWorks.messages';

/**
 * The Chronicle's finished works that changed this machine, with the shift each
 * was finished, on the machine's own card (GW8). Nothing for any other machine,
 * without a running charter, in a benchmark or in a replay.
 */
export function FinishedWorks({
  machineId,
  className = '',
}: {
  machineId: string;
  className?: string;
}) {
  const t = useT(finishedWorksMessages);
  const works = useFinishedWorks().filter(({ id }) => workSite(id)?.machines.includes(machineId));
  if (!works.length) return null;
  return (
    <ul
      aria-label={t('works')}
      data-testid="finished-works"
      className={`space-y-1 text-xs tabular-nums text-slate-200 ${className}`}
    >
      {works.map(({ id, shift }) => (
        <li key={id} className="flex items-start gap-1.5">
          <HardHat size={13} className="mt-px shrink-0 text-amber-300" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {shift === null ? workName(id) : t('finished', { work: workName(id), shift })}
          </span>
        </li>
      ))}
    </ul>
  );
}
