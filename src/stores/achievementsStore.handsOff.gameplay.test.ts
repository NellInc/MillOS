/**
 * GP4: with nobody touching it the mill earns its own record and nothing else,
 * and interrupts nobody doing it. The real tick over MillScene's roster, with
 * the default cooperative season starting itself as it does in the game, for
 * the half opening shift and three whole ones (28 plant hours). The harness
 * drives no forklift bodies and no floor hazards, so a near miss, which would
 * only hold "Zero Incidents" back, cannot happen here.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  extractDockPredicates,
  extractRoster,
  LINE_RATE,
  type Policy,
} from '../systems/__tests__/plantDriver';
import { runWithDefaultSeason } from '../systems/__tests__/seasonDriver';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { useAchievementTracker } from '../hooks/useAchievementTracker';
import { useAchievementsStore } from './achievementsStore';
import { useGameSimulationStore } from './gameSimulationStore';
import { useOperationsCampaignStore } from './operationsCampaignStore';
import { useUIStore } from './uiStore';

vi.setConfig({ testTimeout: 900_000 });

const noInput: Policy = {
  label: 'hands-off achievements',
  accepts: false,
  repairs: false,
  lineRate: LINE_RATE,
  service: false,
  proposals: 'leave',
};

afterEach(() => useAchievementsStore.getState().resetAchievements());

it('a run with no input unlocks the mill record only, with no notice and no celebration', () => {
  useAchievementsStore.getState().resetAchievements();
  let hook: { unmount: () => void } | null = null;
  const notices = new Set<string>();
  let celebrations = 0;
  let lastMilestone: unknown = null;
  runWithDefaultSeason(
    noInput,
    STANDARD_GAME_SPEED,
    3,
    [extractRoster(), extractDockPredicates()],
    {
      onTick: () => {
        // Mounted inside the run: the driver has put its fake timers in place.
        hook ??= renderHook(() => useAchievementTracker());
        for (const alert of useUIStore.getState().alerts)
          if (alert.id.startsWith('achievement-')) notices.add(alert.id);
        const milestone = useGameSimulationStore
          .getState()
          .celebrations.milestoneQueue.filter((event) => event.type === 'milestone')
          .at(-1);
        if (milestone && milestone !== lastMilestone) celebrations++;
        lastMilestone = milestone ?? lastMilestone;
      },
    }
  );
  hook!.unmount();

  const { achievements } = useAchievementsStore.getState();
  const earned = achievements.filter((entry) => entry.unlocked);
  process.stdout.write(
    `HANDS_OFF ${useOperationsCampaignStore.getState().elapsedMinutes.toFixed(0)} min: ` +
      `${earned.map((entry) => entry.id).join(', ')}\n`
  );
  expect(earned.filter((entry) => entry.category !== 'record').map((entry) => entry.id)).toEqual(
    []
  );
  // And the whole group is what such a run earns: a milestone it could not
  // reach would be a person's, under the wrong heading.
  expect(earned.map((entry) => entry.id).sort()).toEqual(
    achievements
      .filter((entry) => entry.category === 'record')
      .map((entry) => entry.id)
      .sort()
  );
  expect(achievements.find((entry) => entry.id === 'maintenance-master')?.progress).toBe(0);
  expect([...notices]).toEqual([]);
  expect(celebrations).toBe(0);
});
