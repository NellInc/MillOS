import { Clock } from 'lucide-react';
import { formatFixed, useT } from '../../i18n';
import {
  getShiftForHour,
  SHIFT_CLOSING_TIME,
  useGameSimulationStore,
} from '../../stores/gameSimulationStore';
import { selectClockMinuteOfDay } from '../../utils/timeFormatting';
import { messages } from './ChronicleOverview.messages';

/**
 * When the running shift closes on the plant clock, and the plant time left.
 * Read from the clock's minute, not from `currentShift`, which the tick writes
 * a step later. Held, the clock stands and so do both figures.
 */
export function ShiftClose() {
  const t = useT(messages);
  const minute = useGameSimulationStore(selectClockMinuteOfDay);
  const time = SHIFT_CLOSING_TIME[getShiftForHour(minute / 60)];
  const [closeHour, closeMinute] = time.split(':').map(Number);
  // In (0, 1440]: on the stroke of 14:00 the afternoon has begun, eight hours to go.
  const left = (closeHour * 60 + closeMinute - minute + 1440) % 1440 || 1440;
  return (
    <p
      data-testid="shift-close"
      className="mt-1 flex items-center gap-1 text-[0.6875rem] tabular-nums text-slate-300"
    >
      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
      {t('shiftCloses', {
        time,
        hours: Math.floor(left / 60),
        hoursText: formatFixed(Math.floor(left / 60), 0),
        minutes: left % 60,
        minutesText: formatFixed(left % 60, 0),
      })}
    </p>
  );
}
