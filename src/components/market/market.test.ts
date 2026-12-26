import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none'));
const { COMMUNITY_ROSTER } = await import('../../simulation/communityLife');
const { WALKING_OBSTACLES } = await import('../../utils/walkingObstacles');
const { marketActor } = await import('./marketActors');

it('adds nobody and nothing to walk round while C10 is off', () => {
  expect(COMMUNITY_ROSTER.some(({ id }) => id.startsWith('market-'))).toBe(false);
  expect(COMMUNITY_ROSTER.every((person) => marketActor(person) === null)).toBe(true);
  expect(WALKING_OBSTACLES.some(({ id }) => id?.startsWith('market-'))).toBe(false);
});
