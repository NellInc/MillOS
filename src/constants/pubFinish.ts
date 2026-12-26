import { artOn } from '../runtime/artSwitches';

/**
 * The finishing round of the forge, the inn, the fountain and the duck pond (`finPub`).
 * Its parts are judged one by one, so each can be left out by itself: a name in
 * `LEFT_OUT` puts that part back as it was.
 *
 *  fire   the forge: coal and its heart, the anvil, the hung shoe
 *  roof   the inn: thatch, ridge and the timbers of its walls
 *  basin  the fountain's rim and the pond's brick wall
 *  door   the inn's door at night: its hours, its step, its lamps, the bar's wall
 */
export type PubPart = 'fire' | 'roof' | 'basin' | 'door';

const LEFT_OUT: readonly PubPart[] = [];

/** Whether a part of the round is on. Read as the page loads. */
export const pubOn = (part: PubPart): boolean => artOn('finPub') && !LEFT_OUT.includes(part);

/** How much higher the inn's stack stands, m: straw has to lie steep, so its ridge went up. */
export const INN_STACK_RISE = pubOn('roof') ? 1.75 : 0;
