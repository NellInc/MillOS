import { expect, it, vi } from 'vitest';
// A switch has to be able to stand alone: without finShops no shop has anything loose to take in.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F2,endSquare,-finShops'));
import { artOn } from '../../../runtime/artSwitches';
import { squareFrontTriangles } from './SquareFronts';

it('the fronts still stand when finShops is off', () => {
  expect(artOn('endSquare')).toBe(true);
  expect(artOn('finShops')).toBe(false);
  expect(squareFrontTriangles()).toBeGreaterThan(50_000);
});
