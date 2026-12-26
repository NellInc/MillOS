import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale, type Locale } from '../../../i18n';
import type { AlertData } from '../../../types';
import { BellNotice, type BellNoticeLayout } from './BellNotice';

// IA9: in the bell list the kinds differed only in a dot's colour, and every
// action was an icon that had to be recognised. Working if a critical alarm, a
// warning and a success each have a shape of their own, and the row's main
// action reads as a word in both languages.

type Actions = Omit<Parameters<typeof BellNotice>[0], 'alert' | 'title' | 'message' | 'unread'>;

const show = (type: AlertData['type'], actions: Partial<Actions> = {}, unread = true) => {
  render(
    <BellNotice
      alert={{
        id: 'a',
        type,
        title: 'x',
        message: 'y',
        timestamp: new Date(),
        acknowledged: false,
      }}
      title="R.M. 101"
      message="What happened."
      unread={unread}
      layout="desktop"
      onDismiss={vi.fn()}
      {...actions}
    />
  );
  return document.querySelector<HTMLElement>('[data-alert-row]')!;
};
afterEach(() => {
  cleanup();
  setLocale('en');
});

describe('the kind of a notice', () => {
  it.each([
    ['critical', 'octagon-alert', 'critical'],
    ['warning', 'triangle-alert', 'warning'],
    ['success', 'check', 'success'],
    ['safety', null, 'safety'],
    ['info', null, 'info'],
  ] as const)('%s is drawn by its own shape, or the plain dot', (type, icon, spoken) => {
    const row = show(type);
    const mark = row.querySelector('[aria-hidden="true"]')!;
    const drawn = [...(mark.querySelector('svg')?.classList ?? [])].filter((name) =>
      ['octagon-alert', 'triangle-alert', 'check'].includes(name.replace('lucide-', ''))
    );
    expect(drawn).toEqual(icon ? [`lucide-${icon}`] : []);
    expect(mark.querySelectorAll('.rounded-full')).toHaveLength(icon ? 0 : 1);
    expect(within(row).getByText(`${spoken}:`)).toHaveClass('sr-only');
  });
});

describe("a row's main action", () => {
  const on = () => vi.fn();
  const rows: [string, Partial<Actions>, Record<Locale, string>][] = [
    ['a question', { onOpenQuestion: on(), onAcknowledge: on() }, { en: 'Open', 'pt-BR': 'Abrir' }],
    [
      'a unit to repair',
      { onRepair: on(), onAcknowledge: on() },
      { en: 'Repair', 'pt-BR': 'Reparo' },
    ],
    [
      'a unit to look at',
      { onShowMachine: on(), onAcknowledge: on() },
      { en: 'Focus', 'pt-BR': 'Focar' },
    ],
    [
      'the restart',
      { onOpenSafety: on(), onAcknowledge: on() },
      { en: 'Safety', 'pt-BR': 'Segurança' },
    ],
    [
      'a new version',
      { onReload: on(), onAcknowledge: on() },
      { en: 'Reload', 'pt-BR': 'Recarregar' },
    ],
    [
      'the on-device AI',
      { onOpenAISettings: on(), onAcknowledge: on() },
      { en: 'Settings', 'pt-BR': 'Configurar' },
    ],
    ['nothing but news', { onAcknowledge: on() }, { en: 'Acknowledge', 'pt-BR': 'Reconhecer' }],
    ['news already read', {}, { en: 'Dismiss', 'pt-BR': 'Dispensar' }],
  ];
  const cases = rows.flatMap(([name, actions, words]) =>
    (['en', 'pt-BR'] as const).map((locale) => [name, locale, actions, words[locale]] as const)
  );

  it.each(cases)(
    'for %s reads as a word in %s, and the rest stay icons',
    (_n, locale, actions, word) => {
      setLocale(locale);
      const row = show('warning', actions);
      // Found by the word a sighted player reads.
      const main = within(row).getByText(word).closest('button')!;
      // Said by voice, the word finds it (WCAG 2.5.3), and it needs no tooltip.
      expect(main.getAttribute('aria-label')!.toLowerCase()).toContain(word.toLowerCase());
      expect(main).not.toHaveAttribute('title');
      main.click();
      const pressed = Object.values(actions)[0];
      if (pressed) expect(pressed).toHaveBeenCalledOnce();
      // First, so the keyboard lands on it when a row above has gone.
      const [first, ...others] = within(row).getAllByRole('button');
      expect(first).toBe(main);
      for (const other of others) {
        expect(other.textContent).toBe('');
        expect(other).toHaveAccessibleName(/R\.M\. 101/);
      }
    }
  );

  // jsdom has no widths; what keeps the title readable is where the actions
  // sit. Widths worked out for each layout are on the component.
  it.each([
    ['desktop', false, true],
    ['below', true, false],
    ['beside', true, false],
  ] as [BellNoticeLayout, boolean, boolean][])(
    'leaves the title its width on the %s list',
    (layout, phone, onTheTimesLine) => {
      const row = show('warning', { layout, onRepair: vi.fn(), onAcknowledge: vi.fn() });
      const actions = row.querySelector('[data-alert-actions]')!;
      const text = screen.getByText('R.M. 101').parentElement!;
      expect(text.contains(actions)).toBe(onTheTimesLine);
      expect(actions.classList.contains('w-full')).toBe(layout === 'below');
      for (const button of within(row).getAllByRole('button'))
        expect(button.classList.contains('min-h-11')).toBe(phone);
    }
  );
});
