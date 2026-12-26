/** What the market's own residents add to a body the roster has placed (art entry C10). */
import { MARKET_STALLS, stallOf } from '../../constants/marketLayout';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import { sheetOver } from '../../simulation/marketDay';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { marketAppearance } from './marketCast';
import {
  cheeseHands,
  drawingHands,
  sellerHands,
  shopperHands,
  walkingHands,
  type SaleNow,
} from './marketHands';

export interface MarketActor {
  readonly appearance: WorkerAppearance;
  hands(pose: CommunityPose, motion: WorkerMotionState, hour: number): FlourTestCue;
}

const TRADES: Readonly<Record<string, (typeof MARKET_STALLS)[number]['id']>> = {
  'market-greengrocer': 'greens',
  'market-breadseller': 'bread',
  'market-harvest': 'harvest',
  'market-cheesemonger': 'cheese',
};
/** The town hall's two buy their lunch at the cheese stall between these hours. */
const HALL_LUNCH = (hour: number) => (hour > 12.1 && hour < 13.3) || (hour > 13.85 && hour < 15.1);

export function marketActor(person: CommunityPerson): MarketActor | null {
  if (!person.id.startsWith('market-')) return null;
  const stall = Object.hasOwn(TRADES, person.id) ? TRADES[person.id] : undefined;
  const now: SaleNow = { sale: null, second: 0 };
  const cue: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 1,
    carries: !stall,
  };
  const wheels = person.mobility === 'wheelchair';
  const stands = stall ? stallOf(stall).seller[1] - stallOf(stall).z : 0;
  return {
    appearance: marketAppearance(person.role, person.id),
    hands(pose, motion, hour) {
      const { state } = cue;
      const { steps } = motion;
      if (wheels) {
        cue.weight = pose.activity === 'walking' ? 0 : 1;
        cheeseHands(state, hour, HALL_LUNCH(((hour % 24) + 24) % 24));
        drawingHands(state, sheetOver(person, hour), 1.02, stands);
        return cue;
      }
      // On a bench the seat has the hands.
      cue.weight = pose.seated || motion.seat ? 0 : 1;
      if (stall) {
        sellerHands(state, stall, hour, now);
        drawingHands(state, sheetOver(person, hour), 1.24, stands);
      } else shopperHands(state, person.id, pose.task, hour);
      if (steps)
        walkingHands(state, steps.walk, (steps.feet[0].z - steps.feet[1].z) / 0.62, !stall);
      return cue;
    },
  };
}
