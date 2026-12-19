import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { setLocale } from '../../../i18n';
import { SafetyPanel } from './SafetyPanel';

afterEach(() => {
  cleanup();
  setLocale('en');
});

it('projects the equipment on the plant plan and changes the exercise with the selected stop', () => {
  render(<SafetyPanel />);
  fireEvent.click(screen.getByText('Dust inspection exercise'));
  const plan = screen.getByRole('img', { name: 'Plant plan: Silos selected' });
  const anchors = Object.values(SITE_LAYOUT.machines).flat();
  expect(Array.from(plan.querySelectorAll('g'), (node) => node.getAttribute('transform'))).toEqual(
    anchors.map(({ position: [x, , z] }) => `translate(${x} ${z})`)
  );
  for (const [area, clue, response] of [
    ['Silos', /After a grain delivery/, /transfer connection/],
    ['Roller mills', /A pale line/, /recurring leak/],
    ['Sifters', /The floor looks clear/, /high ledge/],
    ['Packing', /A puff of flour/, /dust capture/],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: area }));
    expect(plan).toHaveAccessibleName(`Plant plan: ${area} selected`);
    expect(screen.getByText(clue)).toBeVisible();
    expect(screen.getByText(response)).not.toBeVisible();
    fireEvent.click(screen.getByText('Example shift report'));
    expect(screen.getByText(response)).toBeVisible();
  }
  act(() => setLocale('pt-BR'));
  expect(screen.getByRole('button', { name: 'Ensacamento', pressed: true })).toBeVisible();
  expect(screen.getByText(/Escapa farinha/)).toBeVisible();
});
