import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { useAchievementsStore } from '../../stores/achievementsStore';
import { AchievementsPanel } from './AchievementsPanel';

afterEach(() => {
  cleanup();
  setLocale('en');
  useAchievementsStore.getState().resetAchievements();
});

const headings = (level: number) =>
  screen.getAllByRole('heading', { level }).map((heading) => heading.textContent);
const group = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('heading', { level: 4 })
    .map((heading) => heading.textContent);

// GP4: what people did and what the mill did by itself read as two things.
it('puts the plant’s own milestones under one heading, after everything people do', () => {
  render(<AchievementsPanel onClose={() => undefined} />);
  expect(headings(3)).toEqual([
    'Production',
    'Safety',
    'Efficiency',
    'Bilateral',
    'Social',
    'Learning',
    'Mill record',
  ]);
  expect(group('Mill record')).toEqual([
    'First Bag',
    'Century',
    'Thousand',
    'Zero Incidents',
    'On Time',
    'Grade A',
    'Season Through',
  ]);
  expect(group('Production')).toEqual([
    'Next Programme',
    'By Hand',
    'Ahead of Time',
    'Contract Met',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Mill record' }));
  expect(headings(3)).toEqual(['Mill record']);
  act(() => setLocale('pt-BR'));
  expect(headings(3)).toEqual(['Registro do moinho']);
  fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
  expect(group('Produção')).toEqual([
    'Próximo programa',
    'Com as próprias mãos',
    'Antes da hora',
    'Contrato cumprido',
  ]);
});

// Held sideways, a phone showed the filters, one heading and Reset: no achievement.
it('scrolls the filters, the list and Reset as one on a short screen', () => {
  render(<AchievementsPanel onClose={() => undefined} />);
  const list = screen.getByRole('region', { name: 'Production' }).parentElement!;
  expect(list).toHaveClass(
    '[@media(max-height:500px)]:flex-none',
    '[@media(max-height:500px)]:overflow-visible'
  );
  const scroller = list.parentElement!;
  expect(scroller).toHaveClass('[@media(max-height:500px)]:overflow-y-auto');
  expect(scroller).toContainElement(screen.getByRole('button', { name: 'All' }));
  expect(scroller).toContainElement(screen.getByRole('button', { name: 'Reset' }));
  expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Close achievements' }));
});
