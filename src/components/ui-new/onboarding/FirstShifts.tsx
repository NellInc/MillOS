import type { ReactNode } from 'react';
import { Circle, CircleCheck } from 'lucide-react';
import { formatFixed, formatGrouped, useT } from '../../../i18n';
import { FIRST_AIMS, type FirstShifts } from '../../../simulation/firstShifts';
import { keepSigns } from '../../../utils/keepSigns';
import { firstShiftsMessages } from './FirstShifts.messages';

/**
 * The aims of the first shifts on the shift review, the next one marked. Once
 * all are met it says what those shifts came to and offers the way on
 * (`children`, the Chronicle's button).
 */
export function FirstShiftsList({
  shifts,
  children,
}: {
  shifts: FirstShifts;
  children: ReactNode;
}) {
  const t = useT(firstShiftsMessages);
  const { met, done, deliveries, buyers, net } = shifts;
  const next = FIRST_AIMS.find((aim) => !met[aim]);
  const sign = net > 0 ? '+' : net < 0 ? '-' : '';
  return (
    <div className="millos-well mt-2 rounded-xl p-2.5">
      <h4 className="font-semibold">{t(done ? 'titleDone' : 'title')}</h4>
      {done ? (
        <>
          <p className="mt-1 tabular-nums text-emerald-300">
            {keepSigns(
              t('totals', {
                deliveries,
                deliveriesText: formatFixed(deliveries, 0),
                buyersText: formatFixed(buyers, 0),
                net: `${sign}£${formatGrouped(Math.round(Math.abs(net)))}`,
              })
            )}
          </p>
          <div className="mt-2">{children}</div>
        </>
      ) : (
        <ol className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {FIRST_AIMS.map((aim) => {
            const Icon = met[aim] ? CircleCheck : Circle;
            return (
              <li
                key={aim}
                aria-current={aim === next ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 ${
                  met[aim]
                    ? 'text-emerald-300'
                    : aim === next
                      ? 'font-semibold text-white'
                      : 'text-slate-300'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t(aim)}
                {met[aim] && <span className="sr-only">, {t('met')}</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
