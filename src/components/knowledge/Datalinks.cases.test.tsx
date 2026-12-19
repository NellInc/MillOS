import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { AchievementTracker } from '../../hooks/useAchievementTracker';
import { useAchievementsStore } from '../../stores/achievementsStore';
import { getKnowledgeEntries, useKnowledgeStore } from '../../stores/knowledgeStore';
import { Datalinks } from './Datalinks';
import { CASE_FIELD_CHECK_IDS, getMillingFieldCheck } from './millingFieldChecks';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

afterEach(() => {
  cleanup();
  setLocale('en');
  useKnowledgeStore.setState({ completedChecks: new Set(), readEntries: new Set() });
  useAchievementsStore.getState().resetAchievements();
});

it('finds sourced cases in both languages and keeps their checks separate from Master Miller', () => {
  const entries = getKnowledgeEntries();
  expect(CASE_FIELD_CHECK_IDS).toEqual([
    'milling-didion',
    'milling-bosley',
    'milling-automation-bias',
  ]);
  for (const locale of ['en', 'pt-BR'] as const) {
    setLocale(locale);
    const queries = ['Didion', 'Bosley', locale === 'en' ? 'automation bias' : 'viés de automação'];
    render(
      <>
        <AchievementTracker />
        <Datalinks isOpen onClose={() => undefined} />
      </>
    );
    CASE_FIELD_CHECK_IDS.forEach((id, i) => {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.sources?.[0].url).toMatch(/^https:\/\//);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: queries[i] } });
      fireEvent.click(screen.getByText(entry.title, { selector: 'button[data-entry-id] span' }));
      const check = getMillingFieldCheck(id)!;
      const section = within(screen.getByTestId('milling-field-check'));
      fireEvent.click(section.getByRole('button', { name: check.options[check.correctIndex] }));
      expect(section.getByText(check.takeaway)).toBeTruthy();
      expect(useKnowledgeStore.getState().completedChecks.has(id)).toBe(true);
    });
    expect(useAchievementsStore.getState().getAchievement('master-miller')?.progress).toBe(0);
    cleanup();
    useKnowledgeStore.setState({ completedChecks: new Set() });
  }
});
