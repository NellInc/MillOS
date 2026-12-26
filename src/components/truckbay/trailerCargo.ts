/**
 * WHAT STANDS INSIDE A DOCKED TRAILER (art entry D5). Pure: no React, no store.
 *
 * Outbound, the plant loads kilograms (400 kg a plant second, whatever the
 * forklift does), so the pallets shown are the load's own figure cut into
 * whole pallets. The forklift's pallet is one of them: once its slide from the
 * deck ends it stands where it stopped until the lorry leaves, and the block
 * ahead is one pallet short for it, so none is counted twice (D-060).
 *
 * Inbound, the one pallet of supplies the forklift will take stands there from
 * the moment the doors open. Until the dock's station draws it, this does.
 */
import { CARGO_PALLET_BAGS } from '../../simulation/forkliftCargoStations';
import { TRAILER_CARGO_SLOTS } from './hollowTrailerParts';

/** Twelve 25 kg bags to a pallet, as the forklift carries. */
export const TRAILER_PALLET_KG = CARGO_PALLET_BAGS * 25;

/** Whole pallets in a load of `loadedKg`, never more than the floor holds. */
export function trailerPallets(loadedKg: number): number {
  if (!Number.isFinite(loadedKg) || loadedKg <= 0) return 0;
  return Math.min(TRAILER_CARGO_SLOTS.length, Math.floor(loadedKg / TRAILER_PALLET_KG + 1e-6));
}

export interface OutboundMemory {
  /** Pallets this visit's forklift has set down in the trailer. */
  delivered: number;
  /** The dock station had a pallet on its way in at the last step. */
  arriving: boolean;
}
export const createOutboundMemory = (): OutboundMemory => ({ delivered: 0, arriving: false });

/**
 * Follow the forklift's pallets through one visit. `doorsOpen` false starts the
 * next visit from an empty floor; a pallet that leaves the station while the
 * doors are open has gone in.
 */
export function stepOutboundMemory(
  memory: OutboundMemory,
  doorsOpen: boolean,
  stationPresent: boolean
): OutboundMemory {
  if (!doorsOpen) {
    memory.delivered = 0;
    memory.arriving = false;
    return memory;
  }
  if (memory.arriving && !stationPresent) memory.delivered += 1;
  memory.arriving = stationPresent;
  return memory;
}

/**
 * Pallets in the block ahead of the forklift's own, which is drawn apart. One
 * of the load's pallets is always left out, because it is the forklift's: the
 * block is one short until that pallet arrives, and exact from then on. `held`
 * is the block already aboard; nothing goes back out of a loading trailer.
 */
export function outboundBlock(loadedKg: number, held = 0): number {
  return Math.min(TRAILER_CARGO_SLOTS.length - 1, Math.max(held, trailerPallets(loadedKg) - 1, 0));
}

export interface InboundMemory {
  /** The forklift has taken this visit's pallet. */
  taken: boolean;
}

/** Whether this module draws the supplies pallet: not once the station does, nor once it is taken. */
export function inboundPalletShown(
  memory: InboundMemory,
  doorsOpen: boolean,
  station: { readonly present: boolean; readonly served: boolean }
): boolean {
  if (!doorsOpen) {
    memory.taken = false;
    return false;
  }
  if (station.present || station.served) memory.taken = true;
  return !memory.taken;
}

/** Seconds of plant time a pallet takes to close up to the row ahead of it. */
export const PALLET_SETTLE_SECONDS = 0.7;
/** How far back a pallet is when it first shows, `age` plant seconds after it was loaded. */
export function palletSettle(age: number): number {
  if (!(age < PALLET_SETTLE_SECONDS)) return 0;
  const left = 1 - Math.max(0, age) / PALLET_SETTLE_SECONDS;
  return 0.8 * left * left * (3 - 2 * left);
}
