/**
 * Where the feed merchant's tanker is now (art entry D19), for whoever has to
 * know: the walking body, the boom at the gate, the valley's cars, the truck
 * wash, the shade under what moves. Written in place by `FeedTanker`; nothing
 * allocates, and nothing here reaches the plant, the forklifts or the crew.
 */
import { holdsWash, type FeedRound } from '../../simulation/feedTankerRound';
import type { SolidVehicle } from './valleyTrafficNow';

export const feedTankerNow: {
  readonly body: SolidVehicle;
  round: FeedRound | null;
} = {
  body: { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, present: false, speed: 0 },
  round: null,
};

const atGate = { id: 'feed-tanker', x: 0, z: 0 };
/** The tanker as the boom sees a vehicle, while it is on its way past it. */
export function feedTankerAtGate() {
  const { body, round } = feedTankerNow;
  if (!body.present || !round || (round.stage !== 'in' && round.stage !== 'out')) return undefined;
  atGate.x = body.x;
  atGate.z = body.z;
  return atGate;
}
/** Whether the mill's own lorry must stay where it rests, for the tanker to cross its lane. */
export const feedTankerHoldsWash = (): boolean =>
  feedTankerNow.round !== null && holdsWash(feedTankerNow.round);
