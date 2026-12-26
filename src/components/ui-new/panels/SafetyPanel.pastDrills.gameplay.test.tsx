import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FORKLIFT_CREW_SITES } from '../../../constants/forkliftCrewLayout';
import { setLocale } from '../../../i18n';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';
import { forkliftCrewLive } from '../../../stores/forkliftCrewStore';
import {
  SERVICE_EGRESS_POINTS,
  useGameSimulationStore as game,
} from '../../../stores/gameSimulationStore';
import { centralTick } from '../../../systems/CentralTickSystem';
import { describeDrill, LISTED_DRILLS, pastDrills } from '../../../systems/drillHistory';
import {
  EGRESS_ZONE_INTERVAL_GAME_SECONDS,
  registerEgressDrillSequencer,
} from '../../../systems/egressDrillSequencer';
import {
  selectProvisionalShiftReport,
  useOperationsCampaignStore as campaign,
} from '../../../stores/operationsCampaignStore';
import { ShiftDebrief } from '../onboarding/PlayableShift';
import { SafetyPanel } from './SafetyPanel';

vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));

// GP5's first step: the drills behind this one, listed with what each found, so
// a forklift that stands on the same route twice is there to be seen.
const TICK = 0.5;
const [forklift] = FORKLIFT_CREW_SITES;
let clock = 0;
let unregister: () => void;
const park = (vehicle: { x: number; y: number; z: number; heading: number } | null) => {
  for (const site of FORKLIFT_CREW_SITES) forkliftCrewLive(site.forkliftId).vehicle = null;
  forkliftCrewLive(forklift.forkliftId).vehicle = vehicle;
};
const runDrill = () => {
  game.getState().startEmergencyDrill();
  const zone = EGRESS_ZONE_INTERVAL_GAME_SECONDS / STANDARD_GAME_SPEED / TICK;
  for (let i = 0; i < zone * (SERVICE_EGRESS_POINTS.length + 4); i++) {
    clock += TICK;
    game.setState({ gameSpeed: STANDARD_GAME_SPEED });
    game.getState().tickGameTime(TICK);
    centralTick.tick(clock, 12, STANDARD_GAME_SPEED);
  }
  expect(game.getState().emergencyDrillMode).toBe(false);
};

beforeEach(() => {
  vi.useFakeTimers();
  setLocale('en');
  centralTick.reset();
  clock = 0;
  centralTick.tick(clock, 12, STANDARD_GAME_SPEED);
  game.getState().resetGameState();
  game.setState({ safetyEvents: [] });
  unregister = registerEgressDrillSequencer();
});
afterEach(() => {
  cleanup();
  unregister();
  park(null);
  game.getState().endEmergencyDrill();
  game.setState(game.getInitialState(), true);
  campaign.setState(campaign.getInitialState(), true);
  centralTick.reset();
  setLocale('en');
  vi.useRealTimers();
});

const lines = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

it('lists both drills run either side of an emergency stop, newest first, in either language', () => {
  render(<SafetyPanel />);
  expect(screen.queryByText('Past drills')).toBeNull();
  act(() => {
    park({ x: -30, y: 0, z: -20, heading: 0 });
    runDrill();
    game.getState().triggerEmergency('E-STOP');
    game.getState().resolveEmergency();
    park(null);
    runDrill();
  });
  const [second, first] = lines('Past drills');
  expect(second).toMatch(/· 4 zones clear$/);
  expect(first).toMatch(
    new RegExp(`· 3 zones clear · 1 by the alternative route · ${forklift.tag} in the way$`)
  );
  act(() => setLocale('pt-BR'));
  const [segundo, primeiro] = lines('Simulados anteriores');
  expect(segundo).toMatch(/· 4 zonas livres$/);
  expect(primeiro).toMatch(
    new RegExp(`· 3 zonas livres · 1 pela rota alternativa · ${forklift.tag} no caminho$`)
  );
});

it('names what an unfinished drill never reached, and keeps only the last few', () => {
  for (let i = 0; i < LISTED_DRILLS + 2; i++) {
    game.getState().startEmergencyDrill();
    if (i === LISTED_DRILLS + 1)
      game.getState().recordDrillZoneCheck({
        zoneId: 'front',
        result: 'blocked',
        blockedBy: ['FLT01', 'FLT02'],
      });
    game.getState().endEmergencyDrill();
  }
  render(<SafetyPanel />);
  const listed = lines('Past drills');
  expect(listed).toHaveLength(LISTED_DRILLS);
  expect(listed[0]).toMatch(
    /· 0 zones clear · 1 blocked · 3 not verified · FLT01, FLT02 in the way$/
  );
  expect(listed[1]).toMatch(/· 0 zones clear · 4 not verified$/);
});

it('says the same in the review of the shift each drill began in, and in no other', () => {
  park({ x: -30, y: 0, z: -20, heading: 0 });
  game.setState({ gameDay: 0, gameTime: 13 });
  runDrill();
  park(null);
  // The night runs over midnight and belongs to the day it began on.
  game.setState({ gameDay: 1, gameTime: 2 });
  runDrill();
  const [night, morning] = pastDrills(game.getState().safetyEvents).map(describeDrill);
  expect(morning).toContain(`${forklift.tag} in the way`);
  expect(night).toMatch(/· 4 zones clear$/);

  campaign.getState().initializeCampaign();
  const state = campaign.getState();
  const elapsedMinutes = state.shiftStartedAtMinute + 240;
  const report = selectProvisionalShiftReport({ ...state, currentShiftKey: 'x', elapsedMinutes })!;
  const reviewed = (shiftKey: string) => {
    act(() => campaign.setState({ reports: [{ ...report, id: shiftKey, shiftKey }] }));
    const heading = screen.queryByRole('heading', { name: /^(Egress drills|Simulados das rotas)/ });
    if (!heading) return null;
    return within(heading.nextElementSibling as HTMLElement)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
  };
  render(<ShiftDebrief />);
  expect(reviewed('day-0-morning')).toEqual([morning]);
  expect(reviewed('day-0-night')).toEqual([night]);
  expect(reviewed('day-0-afternoon')).toBeNull();
  expect(reviewed('day-1-night')).toBeNull();
  act(() => setLocale('pt-BR'));
  expect(reviewed('day-0-morning')).toEqual([expect.stringContaining('3 zonas livres')]);
});
