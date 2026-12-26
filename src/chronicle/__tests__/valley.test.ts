import { describe, expect, it } from 'vitest';
import { CHARTER_COLUMNS, DEFAULT_CHARTER } from '../charter';
import {
  closeShift,
  createInitialState,
  signCharter,
  type ChronicleState,
  type ShiftCloseEvidence,
} from '../engine';
import { EVENT_DECK } from '../eventDeck';
import { newCharterSeed } from '../rng';
import type { CropKind } from '../types';
import {
  readCharterChoice,
  readValleyNumber,
  readValleyOffer,
  VALLEY_LIMIT,
  valleyLink,
  valleyOfTheWeek,
  type CharterChoice,
} from '../valley';
import { pinEvidence } from './chronicleRun';

const HARD: CharterChoice = {
  grain: 'open_market',
  plant: 'tired',
  customers: 'demanding',
  fortune: 'hard',
  mode: 'no_trials',
  length: 'short',
};

describe('the valley’s number (GW4)', () => {
  it('gives two fresh profiles the same crop years, crew and firms on one number', () => {
    const history = (evidence: (index: number) => ShiftCloseEvidence) => {
      let state: ChronicleState = signCharter(createInitialState(), HARD, 482913, {
        reportId: null,
        qcTestIds: [],
        challengeIds: [],
        orders: [],
      }).state;
      const crew = state.governance.crew;
      const crops: (CropKind | undefined)[] = [state.crop?.kind];
      const firms = [state.contractorOffers];
      for (let i = 0; state.status === 'active'; i++) {
        state = closeShift(state, evidence(i), EVENT_DECK).state;
        crops.push(state.crop?.kind);
        firms.push(state.contractorOffers);
      }
      return { crew, crops, firms };
    };
    // One mill ships well and one poorly: the valley is the same, the game is not.
    const first = history((index) => pinEvidence(1, index, 20_000));
    expect(first.crops.length).toBe(28);
    expect(history((index) => pinEvidence(2, index, 3_000))).toEqual(first);
  });

  it('carries the number and every choice in a link, and reads them back', () => {
    for (const choice of [HARD, readCharterChoice(DEFAULT_CHARTER)!]) {
      const link = new URL(valleyLink('https://mill.example/play/?seed=9&lang=en#x', 42, choice));
      expect(link.pathname).toBe('/play/');
      expect([...link.searchParams.keys()]).toEqual(['valley']);
      expect(readValleyOffer(link.searchParams.get('valley'))).toEqual({ seed: 42, choice });
    }
    expect(readValleyOffer('482913')).toEqual({ seed: 482913, choice: null });
  });

  it('carries an unsettled mill, and reads a link from before the choice as settled', () => {
    const unsettled: CharterChoice = { ...HARD, mill: 'unsettled' };
    const link = new URL(valleyLink('https://mill.example/', 42, unsettled));
    expect(link.searchParams.get('valley')).toMatch(/-unsettled$/);
    expect(readValleyOffer(link.searchParams.get('valley'))).toEqual({
      seed: 42,
      choice: unsettled,
    });
    // A settled mill's link is the one it always was.
    const old = new URL(valleyLink('https://mill.example/', 42, HARD)).searchParams.get('valley');
    expect(old).toMatch(/-short$/);
    expect(readValleyOffer(old)?.choice).not.toHaveProperty('mill');
    expect(readValleyOffer(`${old}-settled`)?.choice).toEqual(HARD);
    expect(readValleyOffer(`${old}-wobbly`)).toBeNull();
  });

  it('reads an altered or nonsense link as no offer', () => {
    const good = '7-cooperative-overhauled-loyal-kind-historical-full';
    expect(readValleyOffer(good)).not.toBeNull();
    for (const bad of [
      null,
      '',
      'abc',
      '-7',
      '1e3',
      '1234567',
      '7-',
      '7-cooperative',
      `${good}-more`,
      good.replace('kind', 'cruel'),
      good.replace('full', 'constructor'),
      good.replace('7-', '7.5-'),
      '<script>-cooperative-overhauled-loyal-kind-historical-full',
    ])
      expect(readValleyOffer(bad), String(bad)).toBeNull();
    expect(readValleyNumber(' 7')).toBeNull();
  });

  it('works the valley of the week out from the date alone, Monday to Sunday', () => {
    const monday = valleyOfTheWeek(new Date('2026-12-21T00:00:00Z'));
    expect(valleyOfTheWeek(new Date('2026-12-27T23:59:59Z'))).toBe(monday);
    expect(valleyOfTheWeek(new Date('2026-12-20T23:59:59Z'))).not.toBe(monday);
    expect(valleyOfTheWeek(new Date('2026-12-28T00:00:00Z'))).not.toBe(monday);
    expect(readValleyNumber(String(monday))).toBe(monday);
  });

  it('draws numbers a box of six digits can take', () => {
    for (let i = 0; i < 50; i++) {
      const seed = newCharterSeed();
      expect(seed).toBeLessThan(VALLEY_LIMIT);
      expect(readValleyNumber(String(seed))).toBe(seed);
    }
    expect(
      CHARTER_COLUMNS.every(({ options }) => options.every(({ id }) => !id.includes('-')))
    ).toBe(true);
  });
});
