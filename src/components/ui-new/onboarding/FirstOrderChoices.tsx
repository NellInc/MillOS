import { create } from 'zustand';
import { formatGrouped, useT } from '../../../i18n';
import { useUIStore } from '../../../stores/uiStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import {
  FIRST_ORDER_ID,
  type CustomerOrder,
  useOperationsCampaignStore as campaign,
} from '../../../stores/operationsCampaignStore';
import { shownShippedKg } from './deliveryJourney';
import { type FirstDeliveryStage, firstTruckOptions, guessHeld } from './firstDeliveryStages';
import { OpeningBook } from './MillBook';
import { firstOrderMessages } from './FirstOrderChoices.messages';

interface FirstDelivery {
  /** The player's guess in kilograms; null when skipped, absent until asked. */
  guess?: number | null;
  /** The inspection lesson was passed over in this run. */
  skippedInspection?: boolean;
  declined?: boolean;
  /** What the first truck took: its credit to this order and its whole load. */
  first?: { id: string; creditKg: number; totalKg?: number };
}
const useFirstDeliveryStore = create<FirstDelivery>(() => ({}));

/** The first truck's credit, read while it is the only one to have left. */
function readFirstTruck() {
  const order = campaign.getState().orders.find((o) => o.id === FIRST_ORDER_ID);
  const { first } = useFirstDeliveryStore.getState();
  const id = order?.manifestIds?.[0];
  if (first && first.id !== id) useFirstDeliveryStore.setState({ first: undefined });
  if (!order || !id || first?.id === id || order.manifestIds.length !== 1) return;
  const load = useMaterialFlowStore.getState().manifests.find((m) => m.id === id);
  useFirstDeliveryStore.setState({
    first: { id, creditKg: order.shippedKg, totalKg: load?.actualKg },
  });
}

// Scene focus, walking and the phone sheet all unmount the card, so the watch
// starts with the first card and stays: a truck can leave while no card is up.
let watching = false;
/** Follows the first truck, and forgets a run's answers when a new run starts. */
export function watchFirstDelivery() {
  readFirstTruck();
  if (watching) return;
  watching = true;
  campaign.subscribe((state, previous) => {
    if (state.orders !== previous.orders) readFirstTruck();
  });
  // startDeliveryJourney is the only writer that empties the inspection record.
  useUIStore.subscribe((state, previous) => {
    if (
      state.inspectedMachineIds !== previous.inspectedMachineIds &&
      !state.inspectedMachineIds.length
    )
      useFirstDeliveryStore.setState({
        guess: undefined,
        skippedInspection: undefined,
        declined: undefined,
      });
  });
}

/** This run's answers on the first card. */
export const useFirstDelivery = () => useFirstDeliveryStore();
export const skipFirstInspection = () =>
  useFirstDeliveryStore.setState({ skippedInspection: true });

const kg = (value: number) => formatGrouped(Math.round(value));

/** The guess about the first truck; the heading above it asks the question. */
export function FirstTruckGuess({
  order,
  capacityKg,
  questionId,
}: {
  order: CustomerOrder;
  capacityKg: number;
  questionId: string;
}) {
  const t = useT(firstOrderMessages);
  return (
    <fieldset
      aria-labelledby={questionId}
      className="mt-2 flex flex-wrap gap-1 text-xs text-slate-100 tabular-nums"
    >
      {firstTruckOptions(order.requiredKg, capacityKg).map((mass) => (
        <button
          key={mass}
          type="button"
          className="min-h-11 grow rounded border border-slate-500 px-1 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-white"
          onClick={() => useFirstDeliveryStore.setState({ guess: mass })}
        >
          {t('kg', { mass: kg(mass) })}
        </button>
      ))}
      <button
        type="button"
        className="min-h-11 grow rounded px-1 text-cyan-200 underline focus-visible:outline-2 focus-visible:outline-white"
        onClick={() => useFirstDeliveryStore.setState({ guess: null })}
      >
        {t('skip')}
      </button>
    </fieldset>
  );
}

/**
 * The guess while the truck is still here, and the verdict once it has gone.
 * Mounted at every stage, so a screen reader hears the verdict arrive.
 * Working if a right guess, a wrong one and no guess read differently, and no
 * manifest id is ever printed.
 */
export function FirstTruckVerdict({
  order,
  stage,
  loadsLeft = 0,
  loading = false,
  onReceipt = false,
}: {
  order: CustomerOrder;
  stage: FirstDeliveryStage;
  /** Loads the rest of the order needs; said only when one will not do. */
  loadsLeft?: number;
  /** The next load's own figures are on the card. */
  loading?: boolean;
  /** Under the delivery's own outcome, where the pace has to stay in view: the verdict alone, on one line. */
  onReceipt?: boolean;
}) {
  const t = useT(firstOrderMessages);
  const { guess, first } = useFirstDeliveryStore();
  let verdict: string | null = null;
  if (first) {
    const took = kg(first.creditKg);
    if (guess == null) verdict = t('unasked', { kg: took });
    else if (guessHeld(guess, first.creditKg, order.requiredKg)) verdict = t('right', { kg: took });
    else verdict = t('wrong', { guess: kg(guess), kg: took });
  }
  const carried = first?.totalKg;
  return (
    <div
      role="status"
      className={`${onReceipt ? 'text-xs' : 'text-sm'} leading-5 text-slate-100 tabular-nums`}
    >
      {stage === 'wait' && guess != null && <p className="mt-2">{t('guess', { kg: kg(guess) })}</p>}
      {stage === 'gone' && (
        <>
          {verdict && (
            <p className={`${onReceipt ? 'mt-1' : 'mt-2'} font-semibold text-white`}>{verdict}</p>
          )}
          {!loading &&
            !onReceipt &&
            first &&
            carried !== undefined &&
            kg(carried) !== kg(first.creditKg) && <p>{t('total', { kg: kg(carried) })}</p>}
          {order.status !== 'fulfilled' && (
            <p className={verdict ? undefined : 'mt-2'}>
              {t('left', { left: kg(order.requiredKg - shownShippedKg(order)) })}
              {loadsLeft > 1 && ` ${t('loads', { loads: formatGrouped(loadsLeft) })}`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The opening contracts, on the first order's receipt: signed there, or declined for this run. */
export function FirstContracts({ held }: { held: boolean }) {
  const { declined } = useFirstDeliveryStore();
  return declined ? null : (
    <div className="text-sm leading-5 text-slate-100 tabular-nums">
      <OpeningBook held={held} decline={() => useFirstDeliveryStore.setState({ declined: true })} />
    </div>
  );
}
