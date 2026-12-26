import { translate } from '../../../i18n';
import type { CustomerOrder, OrderExecutionState } from '../../../stores/operationsCampaignStore';
import { dispatchBlockText } from '../../../stores/dispatchBlockText';
import type { deriveDeliveryJourney } from './deliveryJourney';
import { deliveryJourneyMessages } from './deliveryJourney.messages';
import { firstOrderMessages } from './FirstOrderChoices.messages';

/**
 * The first-delivery card, one question at a time (FH8). Pure: the card hands
 * in what the plant and the player have done and gets back the one thing to
 * show.
 *
 * inspect: the lesson, and nothing else asked.
 * guess:   how much of the order the first truck will take.
 * wait:    the line until that truck leaves.
 * gone:    the verdict on the guess, then what is left.
 * stopped: a repair, a quality hold or another order comes before any of it.
 */
export type FirstDeliveryStage = 'inspect' | 'guess' | 'wait' | 'gone' | 'stopped';

type Guide = Pick<
  ReturnType<typeof deriveDeliveryJourney>,
  'view' | 'inspect' | 'quality' | 'detail'
>;
type Order = Pick<CustomerOrder, 'requiredKg' | 'shippedKg' | 'manifestIds'>;

export function firstDeliveryStage(
  guide: Guide,
  order: Order,
  capacityKg: number,
  /** undefined: not asked yet. null: skipped. */
  guess: number | null | undefined
): FirstDeliveryStage {
  if (guide.quality || !guide.view) return 'stopped';
  if (order.shippedKg > 0 || order.manifestIds?.length) return 'gone';
  if (guide.inspect) return 'inspect';
  return guess === undefined && capacityKg > 0 ? 'guess' : 'wait';
}

/** Half the order, a full truck and the whole order; fewer when two are the same. */
export function firstTruckOptions(requiredKg: number, capacityKg: number): number[] {
  const options = [requiredKg / 2, Math.min(capacityKg, requiredKg), requiredKg].map(Math.round);
  return [...new Set(options)].filter((kg) => kg > 0).sort((a, b) => a - b);
}

/**
 * Whether the guess held. A truck is filled a pallet at a time, so a few bags
 * either way is still the answer the player picked.
 * Working if a wrong verdict never prints the same figure twice.
 */
export const guessHeld = (guess: number, creditKg: number, requiredKg: number): boolean =>
  Math.abs(guess - creditKg) <= requiredKg * 0.02;

/** The sentence under the lesson's title: what is happening to this load now. */
export function firstDeliveryLine(
  stage: FirstDeliveryStage,
  guide: Guide,
  execution: Pick<OrderExecutionState, 'stage' | 'dispatchLoad' | 'releasedFinishedKg'>,
  product: string,
  kg: (value: number) => string
): string {
  const m = deliveryJourneyMessages;
  const blocked = dispatchBlockText(execution.dispatchLoad);
  if (guide.quality)
    return `${blocked ?? translate(m, 'qualityHoldUnknown')} ${translate(firstOrderMessages, 'held')}`;
  if (guide.inspect) return translate(firstOrderMessages, 'inspect');
  if (!guide.view) return guide.detail;
  // The verdict and what is left come first here; only a stopped load adds to them.
  if (stage === 'gone') return blocked ?? '';
  switch (execution.stage) {
    case 'loading':
      return blocked ?? translate(m, 'loadingDetail');
    case 'ready_to_dispatch':
      return blocked ?? translate(m, 'readyToDepartDetail');
    case 'milling':
      return translate(m, 'releasedWaiting', { kg: kg(execution.releasedFinishedKg), product });
    case 'ready_to_load':
      return (
        blocked ??
        translate(m, 'releasedWaiting', { kg: kg(execution.releasedFinishedKg), product })
      );
    default:
      return guide.detail;
  }
}
