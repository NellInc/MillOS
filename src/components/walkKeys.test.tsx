import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { appMessages } from '../App.messages';
import { createTranslator, setLocale } from '../i18n';
import { FPSInstructions } from './FirstPersonController';
import { KeyboardShortcutsModal } from './ui/KeyboardShortcutsModal';
import { walkKeyMessages } from './walkKeys.messages';

afterEach(() => {
  cleanup();
  setLocale('en');
});

// Three places said what E does and each left something out, and the walk's
// list called the way about a step-free map.
it.each(['en', 'pt-BR'] as const)('says what each walk key does in one wording (%s)', (locale) => {
  setLocale(locale);
  const say = createTranslator(walkKeyMessages, locale);
  const walk = render(<FPSInstructions visible />);
  for (const id of ['act', 'map', 'fleetMap', 'picture', 'freeMouse'] as const)
    expect(screen.getByText(say(id))).toBeVisible();
  expect(screen.queryByText(/step-free|sem degraus/i)).toBeNull();
  walk.unmount();
  render(<KeyboardShortcutsModal isOpen onClose={vi.fn()} />);
  for (const id of ['act', 'map', 'fleetMap', 'picture', 'freeMouse'] as const)
    expect(screen.getByText(say(id))).toBeInTheDocument();
  const note = createTranslator(appMessages, locale)('keyboardNote', { act: say('act') });
  expect(note).toContain(say('act'));
  expect(note).not.toContain('{');
});

it('names everything E does on foot', () => {
  const act = createTranslator(walkKeyMessages, 'en')('act');
  for (const thing of [/machine/, /42/, /forklift/, /clock in/, /bell/]) expect(act).toMatch(thing);
});
