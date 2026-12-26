/**
 * BREAD AT THE PUB (art entry C13): once a neighbour has laid the loaf on the table
 * outside, whoever sits there tears a piece off as they sit down, eats it bite by
 * bite, and tears another when they are next at the table. All of it follows from the hour and from
 * when the loaf was laid. It takes nothing from the plant. No three.js.
 */
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
  type CommunityPerson,
} from './communityLife';
import { isServed, LOAF_NOW, loafStory } from './loafTrail';

/** Who sits at the table the loaf is laid on. */
export const PUB_SITTER = 'village-neighbour';
/** It begins this long before they are down on the seat: from there the table is out of reach, s. */
const BEFORE = 2.4;
/** Of one helping, s: when the hand is on the loaf, when the piece comes away, and when it is in front of them. */
export const TEAR = { reaches: 0.8, comes: 1.2, back: 3.2 } as const;
/** Seconds between two bites, about. */
const BITE_EVERY = 19;
/** So many pieces are in the loaf; its heel is left on the board. */
export const PIECES = 4;

export interface Helping {
  /** Hours of the day at which it starts, as they sit down, and ends, as they get up. */
  readonly from: number;
  readonly until: number;
}
/** The hours a day at which they sit: one helping each. */
export function helpingsOf(person: CommunityPerson): readonly Helping[] {
  const pose = createCommunityPose();
  const sits = (hour: number) => {
    sampleCommunityPerson(person, hour, pose);
    return pose.visible && (pose.seat?.amount ?? 0) >= 1;
  };
  const STEP = 1 / 40;
  /** The moment between two hours at which they sit down, or begin to get up. */
  const edge = (from: number, to: number, down: boolean) => {
    for (let i = 0; i < 14; i++) {
      const middle = (from + to) / 2;
      if (sits(middle) === down) to = middle;
      else from = middle;
    }
    return down ? to : from;
  };
  const helpings: Helping[] = [];
  let since = NaN;
  for (let hour = STEP; hour < 24; hour += STEP) {
    const now = sits(hour);
    if (now && Number.isNaN(since)) since = edge(hour - STEP, hour, true);
    if (now || Number.isNaN(since)) continue;
    helpings.push({
      from: since - BEFORE * STANDARD_HOURS_PER_REAL_SECOND,
      until: edge(hour - STEP, hour, false),
    });
    since = NaN;
  }
  return helpings;
}
let known: readonly Helping[] | undefined;
const helpings = () =>
  (known ??= helpingsOf(COMMUNITY_ROSTER.find(({ id }) => id === PUB_SITTER)!));

export interface PubBread {
  /** Pieces already gone from the loaf. */
  torn: number;
  /** Into the helping at the table now, and how long it lasts, s; -1 between two. */
  second: number;
  seconds: number;
  /** Which piece it is, from 0. */
  piece: number;
}
export const createPubBread = (): PubBread => ({ torn: 0, second: -1, seconds: 1, piece: 0 });

/** The table at an hour of the world, for the delivery the square is showing. */
export function pubBreadAt(hour: number, out: PubBread): PubBread {
  out.torn = out.piece = 0;
  out.second = -1;
  const { order, arrival, second } = LOAF_NOW;
  if (order === null || second < 0) return out;
  const { people, laid } = loafStory();
  const who = people.find(({ id }) => id === 'loaf-pub')!;
  if (!isServed(who.sale, arrival)) return out;
  const put = arrival + laid[who.loaf] * STANDARD_HOURS_PER_REAL_SECOND;
  const day = Math.floor(put / 24) * 24;
  // Whoever is sitting there already lets it lie until they have been for their stroll.
  for (const { from, until } of helpings()) {
    if (day + from < put || hour < day + from || out.piece >= PIECES) continue;
    out.second = -1;
    out.piece = out.torn;
    if (out.torn >= PIECES) break;
    const into = (hour - day - from) / STANDARD_HOURS_PER_REAL_SECOND;
    if (into >= TEAR.comes) out.torn++;
    if (hour < day + until) {
      out.second = into;
      out.seconds = (until - from) / STANDARD_HOURS_PER_REAL_SECOND;
    }
  }
  return out;
}

/** The bites of a helping: how many, and the middle of the `i`th, s. The last is well before the end. */
export const bitesIn = (seconds: number) =>
  Math.max(2, Math.min(7, Math.floor((seconds - 26) / BITE_EVERY)));
export const biteAt = (i: number) => 7 + BITE_EVERY * i + 3 * Math.sin(i * 2.4);
