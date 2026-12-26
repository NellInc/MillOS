/**
 * WHAT EVERYBODY DOES ABOUT THE RAIN (art entry C11): a waterproof over their clothes, an
 * umbrella for a hand that is free, or a dry place to stand. Data only.
 *
 * Nobody with a cane, a cart, a chair or a clipboard is lent an umbrella (D-058, Nell):
 * a waterproof with a hood leaves both hands to them.
 */
import { artOn } from '../../runtime/artSwitches';
import type { RainKit } from '../workers/showerCanopy';
import type { WorkerBodyType } from '../workers/workerTypes';
import type { MacLook } from './rainMac';

export const WET_DAY = artOn('C11');
export const isWet = (weather: string) => weather === 'rain' || weather === 'storm';

export interface WetAnswer {
  /** The dye of their waterproof. */
  readonly mac?: string;
  /** Its hood is up. Not over a hat of their own, nor under an awning. */
  readonly hood?: boolean;
  /** To the hip, for whoever sits or kneels. */
  readonly short?: boolean;
  /** Tied in at the waist. */
  readonly belt?: boolean;
  /** For a wheelchair: a jacket to the seat, so that nothing lies in the wheels (D-058). */
  readonly chair?: boolean;
  /** And a cover of this dye over the lap. */
  readonly lap?: string;
  /** Two gores by turns and the band round the hem. Held in the left hand. */
  readonly umbrella?: readonly [string, string, string];
  /** They go and stand out of it (`wetShelter.ts`). */
  readonly shelters?: boolean;
  /** Seconds after the first drops that they see to it. */
  readonly after: number;
  /**
   * Whose body it is cut for: said for those who are neither residents nor keepers
   * (`FrontYardWork.tsx`, `villageLife.ts`), and are looked for by their name alone.
   */
  readonly body?: WorkerBodyType;
}

const OILSKIN = '#e0a526';
export const WET_ANSWERS: Readonly<Record<string, WetAnswer>> = {
  // --- The square ----------------------------------------------------------------
  'market-greengrocer': { mac: '#4a7f5a', after: 2.2 },
  'market-breadseller': { mac: '#7a4f78', after: 3.1 },
  'market-harvest': { mac: '#35566f', after: 2.6 },
  'market-cheesemonger': { mac: '#4a7486', chair: true, after: 1.9 },
  'market-shopper-west': {
    mac: '#5b5f8e',
    umbrella: ['#e8ac2c', '#f4e4b8', '#6b3a1c'],
    after: 1.1,
  },
  'market-shopper-tall': {
    mac: '#6d8258',
    belt: true,
    umbrella: ['#b02f2d', '#efe3cc', '#33241d'],
    after: 1.7,
  },
  'market-shopper-east': { mac: '#96402f', hood: true, belt: true, after: 0.8 },
  'market-shopper-elder': { mac: '#2d6f73', hood: true, after: 2.9 },
  'market-shopper-bench': { mac: '#7f4a66', hood: true, short: true, after: 1.4 },
  'village-hall-clerk': { mac: OILSKIN, hood: true, chair: true, lap: '#33475a', after: 1.3 },
  'village-hall-officer': { mac: '#2f4a73', hood: true, belt: true, after: 2.0 },
  // --- The street, the inn and the allotment --------------------------------------
  'village-shopkeeper': { mac: '#39664f', hood: true, after: 1.6 },
  'village-courier': { mac: OILSKIN, after: 1.2 },
  'village-cyclist': { mac: '#d8682a', short: true, after: 0.9 },
  'village-neighbour': { mac: '#56634f', short: true, shelters: true, after: 0.6 },
  'village-gardener': { mac: '#7a7440', shelters: true, after: 1.0 },
  'meadow-bread': { mac: '#93425c', hood: true, belt: true, after: 1.5 },
  'meadow-fruit': { mac: '#2c6a8a', hood: true, after: 2.3 },
  'bus-arriving': { mac: '#3c5d49', hood: true, after: 1.8 },
  'bus-departing': { mac: '#5a4a7a', hood: true, belt: true, after: 2.4 },
  'school-teacher': { mac: OILSKIN, hood: true, after: 1.1 },
  'taco-guest': { mac: '#a8482e', hood: true, after: 1.4 },
  // --- The castle's court and terrace ----------------------------------------------
  'castle-keeper': { mac: '#2f4a3c', hood: true, after: 1.7 },
  'castle-listener': { mac: '#a9553a', hood: true, belt: true, after: 1.2 },
  'castle-listener-friend': { mac: '#4d5d72', hood: true, after: 2.1 },
  'castle-water-teller': { mac: OILSKIN, hood: true, after: 1.5 },
  'castle-water-friend': { mac: '#4a6f8c', hood: true, belt: true, after: 0.9 },
  'castle-lookout': { mac: '#8a3f4c', hood: true, belt: true, after: 1.3 },
  'castle-lookout-lake': { mac: '#6b7148', hood: true, after: 2.4 },
  // --- The yard: oilskins from the mill's store, under the helmets they have on ------
  ...(artOn('D7') && {
    'yard-pallets': { mac: OILSKIN, body: 'feminine', after: 1.1 },
    'yard-trailer-check': { mac: OILSKIN, body: 'masculine', after: 1.8 },
    'yard-load-count': { mac: '#c9601f', body: 'masculine', after: 1.4 },
  }),
  ...(artOn('endYard') && {
    'yard-fitter': { mac: '#c9601f', body: 'masculine', after: 1.6 },
    'yard-goods-in': { mac: OILSKIN, body: 'masculine', after: 2.2 },
    'yard-tally': { mac: OILSKIN, body: 'masculine', after: 1.3 },
    'yard-packer': { mac: '#c9601f', body: 'masculine', after: 0.9 },
    'yard-foreman': { mac: '#2f4a73', body: 'masculine', after: 2.0 },
    'yard-shunter': { mac: OILSKIN, body: 'feminine', after: 1.5 },
  }),
  // --- The platform beyond its canopy; under it people stay as they are ---------------
  ...(artOn('endLife') && {
    'wait-guard': { mac: '#22365a', body: 'masculine', after: 1.2 },
    'wait-walker': { mac: '#5f6b4a', hood: true, body: 'masculine', after: 1.9 },
  }),
};
export const wetAnswer = (id: string): WetAnswer | undefined =>
  Object.hasOwn(WET_ANSWERS, id) ? WET_ANSWERS[id] : undefined;

/** What is cut for somebody: their own cloth, and folds that are nobody else's. */
export function macLook(id: string, body: WorkerBodyType, answer: WetAnswer): MacLook | null {
  const { mac: dye, hood = false, short = false, belt, chair, lap } = answer;
  if (!dye) return null;
  let seed = 0;
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) % 6283;
  return { body, dye, hood, short, belt, chair, lap, seed: seed / 1000 };
}

/** Seconds a waterproof takes to go on, and an umbrella to go up or down. */
export const PUT_ON = 1.3;
export const PUT_UP = 0.55;

/** Out from under a stall's awning, 0 to 1: an umbrella goes down before it meets the canvas. */
export function clearOfAwnings(
  x: number,
  z: number,
  stalls: readonly { readonly x: number; readonly z: number }[],
  villageX: number
) {
  let least = Infinity;
  for (const stall of stalls) {
    const dx = Math.max(0, Math.abs(x - villageX - stall.x) - 0.84);
    const dz = Math.max(0, Math.abs(z - stall.z) - 1.3);
    least = Math.min(least, Math.hypot(dx, dz));
  }
  const t = Math.max(0, Math.min(1, (least - 0.55) / 0.7));
  return t * t * (3 - 2 * t);
}

/** The umbrella somebody is lent for the day; null for whoever has none. `RainWear.tsx` opens it. */
export function lentUmbrella(id: string): RainKit | null {
  const colour = WET_DAY ? wetAnswer(id)?.umbrella : undefined;
  return colour ? { colour, fromBus: false, mounted: false, side: 1, open: 0, lent: true } : null;
}
