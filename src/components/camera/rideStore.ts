/**
 * Riding along (art entry H3): what the camera goes with, if anything.
 *
 * `rideAlong(id)` and `playFilm()` are the way in for a card, a button or a
 * key, and `letGo()` the way out. The scene's `Ride` does the rest. Nothing is
 * saved, and nothing starts by itself.
 */
import { create } from 'zustand';

interface RideStore {
  /** Asked for, and not yet under way: the picture may be changing over. */
  wanted: string | null;
  /** What the camera is with now. */
  riding: string | null;
  /** The camera was near enough to swing over to it, rather than cut. */
  glides: boolean;
  /** Pass from one journey to the next. */
  film: boolean;
  /** How many journeys the film has shown, which sets how the next is framed. */
  leg: number;
  /** What was clicked in the world and has its button beside it. */
  offered: string | null;
}

const REST = { wanted: null, riding: null, glides: false, film: false, leg: 0, offered: null };

/** `wanted` for a film that may begin wherever something is moving. */
export const ANYTHING = '*';

export const useRideStore = create<RideStore>(() => REST);

export const rideAlong = (id: string): void => useRideStore.setState({ wanted: id, offered: null });

export const playFilm = (): void => {
  const { riding } = useRideStore.getState();
  useRideStore.setState({ film: true, ...(riding ? {} : { wanted: ANYTHING }) });
};

export const letGo = (): void => {
  const { riding, wanted } = useRideStore.getState();
  if (riding || wanted) useRideStore.setState(REST);
};
