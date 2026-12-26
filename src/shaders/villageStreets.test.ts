import { expect, it, vi } from 'vitest';
import {
  villageStreetsCommon,
  villageStreetsEdge,
  villageStreetsKey,
  villageStreetsLay,
  villageStreetsLie,
} from './villageStreets';

// finStreets is on for everybody, so it has to be turned off here.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none'));

it('adds no text and no key to the village ground while finStreets is off', () => {
  expect([
    villageStreetsCommon(),
    villageStreetsLay(32),
    villageStreetsLie(),
    villageStreetsEdge(),
    villageStreetsKey(),
  ]).toEqual(['', '', '', '', '']);
});
