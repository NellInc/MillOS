/**
 * The valley's number (GW4): the charter seed, shown and shared. It fixes the
 * harvests, the crew, the firms and the luck; the plant at signing and the
 * player's choices are their own, so two charters on one number share a valley,
 * not a game. A link carries the number and the charter choices in `?valley=`
 * (`seed` names the replay label there: incidentReplayStore.ts).
 */
import { CHARTER_COLUMNS, UNSTORED_CHOICES } from './charter';
import { chronicleChance } from './rng';
import type { Charter } from './types';

export type CharterChoice = Omit<Charter, 'seed'>;

export const VALLEY_PARAM = 'valley';
/** Numbers run below this (rng.ts, newCharterSeed), so one is at most six digits. */
export const VALLEY_LIMIT = 1_000_000;
const DAY_MS = 86_400_000;

/** A number as typed or linked: one to six digits and nothing else. */
export function readValleyNumber(text: string): number | null {
  return /^\d{1,6}$/.test(text) ? Number(text) : null;
}

/**
 * The valley of the week, from the date alone: one number from Monday to Sunday
 * (UTC, so it is the same everywhere). Its own stream, so no charter's draws move.
 */
export function valleyOfTheWeek(date: Date): number {
  // 1 January 1970 was a Thursday: three days on from a Monday.
  const week = Math.floor((Math.floor(date.getTime() / DAY_MS) + 3) / 7);
  return Math.floor(chronicleChance(week, 'valley-of-the-week', 0) * VALLEY_LIMIT);
}

/** Charter choices with every column checked, or null. A full chronicle stores no length, a settled mill no temper. */
export function readCharterChoice(value: unknown): CharterChoice | null {
  if (value === null || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const read: Record<string, string> = {};
  for (const { key, options } of CHARTER_COLUMNS) {
    const id =
      key === 'length' || key === 'mill' ? (source[key] ?? UNSTORED_CHOICES[key]) : source[key];
    if (!options.some((option) => option.id === id)) return null;
    read[key] = id as string;
  }
  if (read.length === UNSTORED_CHOICES.length) delete read.length;
  if (read.mill === UNSTORED_CHOICES.mill) delete read.mill;
  return read as unknown as CharterChoice;
}

/** What a `valley` link offers: the number, and the choices if it carries them. */
export interface ValleyOffer {
  seed: number;
  choice: CharterChoice | null;
}

/**
 * Read a `valley` value: `482913`, or `482913-cooperative-...-short` with one
 * choice per charter column in order, the last (the mill) only when unsettled:
 * links from before it end one short. Anything else is no offer at all.
 */
export function readValleyOffer(value: string | null | undefined): ValleyOffer | null {
  if (!value) return null;
  const [number, ...ids] = value.split('-');
  const seed = readValleyNumber(number);
  if (seed === null) return null;
  if (ids.length === 0) return { seed, choice: null };
  if (ids.length !== CHARTER_COLUMNS.length && ids.length !== CHARTER_COLUMNS.length - 1)
    return null;
  const choice = readCharterChoice(
    Object.fromEntries(CHARTER_COLUMNS.map(({ key }, index) => [key, ids[index]]))
  );
  return choice && { seed, choice };
}

/** A link to a valley from the page's own address, with nothing else of it carried over. */
export function valleyLink(page: string, seed: number, choice: CharterChoice): string {
  const url = new URL(page);
  url.search = '';
  url.hash = '';
  const ids = CHARTER_COLUMNS.filter(
    ({ key }) => key !== 'mill' || choice.mill === 'unsettled'
  ).map(({ key }) => (key === 'length' ? (choice.length ?? 'full') : choice[key]));
  url.searchParams.set(VALLEY_PARAM, [seed, ...ids].join('-'));
  return url.toString();
}
