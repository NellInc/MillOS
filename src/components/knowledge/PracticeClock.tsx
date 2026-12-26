import { useT } from '../../i18n';
import {
  isPlayerHold,
  releasePlayerHolds,
  selectClockHolder,
  SHIFT_CLOSING_TIME,
  useGameSimulationStore,
} from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { customerDisplayName } from '../../stores/customerNames';
import { paceMessages } from '../../simulation/pace.messages';
import { deriveDeliveryDeadline } from '../ui-new/onboarding/deliveryJourney';
import { casePlace } from './caseReturn';
import { casePracticeMessages } from './CasePractice.messages';
import { schoolCopy } from './MillSchool.messages';

// Mirror P inside the modal. Read the stack again at activation, since a
// feature may have taken a hold between rendering the button and the click.
function togglePause() {
  const sim = useGameSimulationStore.getState();
  const holder = selectClockHolder(sim);
  if (!holder) sim.setGameSpeed(0);
  else if (isPlayerHold(holder)) releasePlayerHolds();
}

export function PracticeClock({ onReturn }: { onReturn?: () => void }) {
  const t = useT(schoolCopy);
  const pace = useT(paceMessages);
  const back = useT(casePracticeMessages);
  const place = casePlace();
  const holder = useGameSimulationStore(selectClockHolder);
  const shift = useGameSimulationStore((s) => s.currentShift);
  const due = useOperationsCampaignStore((s) => {
    const order = s.orders.find((o) => o.id === s.activeOrderId);
    const deadline = deriveDeliveryDeadline(order ?? null, s.elapsedMinutes);
    return order && deadline ? customerDisplayName(order.customer) + ' · ' + deadline.label : null;
  });
  const button =
    'min-h-11 px-2 text-sm text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-300';
  return (
    <>
      <span className="flex-1 basis-48 tabular-nums">
        {t(holder ? 'pausedLive' : 'practice')} ·{' '}
        {t('liveEnd', { time: SHIFT_CLOSING_TIME[shift] })}
        {due && <span className="block text-amber-200">{due}</span>}
      </span>
      {!holder || isPlayerHold(holder) ? (
        <button type="button" className={button} onClick={togglePause}>
          {t(holder ? 'resumeLive' : 'pauseLive')}
        </button>
      ) : (
        <span className="text-amber-200">{pace(`heldBy_${holder}`)}</span>
      )}
      {onReturn && (
        <button type="button" className={button} onClick={onReturn}>
          {place === 'alarms'
            ? back('backToAlarms')
            : place === 'record'
              ? back('backToRecord')
              : t('returnLive')}
        </button>
      )}
    </>
  );
}
