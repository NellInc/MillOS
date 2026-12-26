/**
 * THE LAST LORRY PULLS OUT (art entry C14): the seconds of a short goodbye at the
 * shipping dock. The lorry moves off, its driver sounds two short notes and both its
 * indicators blink with them, and the dock hand puts a thumb up after it.
 *
 * The truck bay steps this once a frame, on the seconds the page is drawn in while the
 * plant runs. The lorry's lamps, the dock hand (`market/AtTheirWork.tsx`), the horn
 * (`goodShift/GoodShift.tsx`) and the driver read it. It never holds the lorry and the plant
 * never reads it. `goodDeparture` says which lorry earns it.
 */
import { artOn } from '../../runtime/artSwitches';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { DRIVE_OUT_MINUTES, goodDeparture } from './goodShift';

/** Read once, as a page loads. */
export const GOOD_SHIFT_ON = artOn('C14');

/** When each short note begins, and how long it lasts, seconds after the wheels turn. */
export const NOTES = { at: [1.1, 1.48], long: 0.2 } as const;
/** The dock hand is at it from and until. */
export const THUMB = { from: 1.6, until: 6.2 } as const;
const OVER = 7.5;

export const DOCK_THANKS = {
  /** Seconds since a lorry worth it began to pull out; negative while there is none. */
  since: -1,
  /** The driver's window, world metres. */
  x: 0,
  y: 2.75,
  z: 0,
};

interface Lorry {
  readonly phase: string;
  readonly x: number;
  readonly z: number;
  readonly rotation: number;
  leftSignal: boolean;
  rightSignal: boolean;
}
let phase: string | null = null;
let worth = false;

/** Whether the lorry that is getting ready to leave will sound its two notes instead of the usual one. */
export const soundsTwoNotes = () => worth;

/** One frame of the shipping lorry. `seconds` is 0 while the plant stands still. */
export function stepDockThanks(lorry: Lorry, seconds: number) {
  const now = DOCK_THANKS;
  if (lorry.phase !== phase) {
    const from = phase;
    phase = lorry.phase;
    if (phase === 'preparing_to_leave') {
      const { orders, elapsedMinutes, execution } = useOperationsCampaignStore.getState();
      worth =
        goodDeparture(orders, execution.dispatchLoad, elapsedMinutes, DRIVE_OUT_MINUTES) !== null;
    } else if (phase === 'pulling_out') {
      now.since = worth && from === 'preparing_to_leave' ? 0 : -1;
    } else worth = false;
  }
  if (now.since < 0) return;
  now.since += seconds;
  if (now.since > OVER) {
    now.since = -1;
    return;
  }
  now.x = lorry.x + Math.sin(lorry.rotation) * 3.4;
  now.z = lorry.z + Math.cos(lorry.rotation) * 3.4;
  const lit = NOTES.at.some((at) => now.since >= at && now.since < at + NOTES.long + 0.06);
  if (lit || now.since < NOTES.at[1] + 0.8) lorry.leftSignal = lorry.rightSignal = lit;
}
