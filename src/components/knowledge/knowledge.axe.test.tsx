import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { expectAccessible } from '../../test/axe';
import { Datalinks } from './Datalinks';
import { schoolCopy } from './MillSchool.messages';
import { practiceRun } from './millPractice';

vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const school = schoolCopy.en;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const search = (value: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });

beforeEach(() => {
  setLocale('en');
  render(<Datalinks isOpen onClose={() => {}} />);
});
afterEach(() => {
  cleanup();
  useKnowledgeStore.setState({ completedChecks: new Set(), readEntries: new Set() });
});

describe('Datalinks, by axe', () => {
  it('passes the library as it opens', () => expectAccessible(screen.getByRole('dialog')));

  it('passes a search that finds a note, with the note and its check open', async () => {
    search('Didion');
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog.querySelector('[data-entry-id="milling-didion"]')!);
    const check = within(screen.getByTestId('milling-field-check'));
    fireEvent.click(check.getAllByRole('button')[0]);
    await expectAccessible(dialog);
  });

  it('passes a search that finds nothing', async () => {
    search('zzz');
    screen.getByRole('status');
    await expectAccessible(screen.getByRole('dialog'));
  });
});

describe('Mill School, by axe', () => {
  beforeEach(() => press(school.school));

  it('passes the list of cases', () => expectAccessible(screen.getByRole('dialog')));

  it('passes a case being read, then decided', async () => {
    press(new RegExp(school.wheat));
    press(school.wheatA);
    await expectAccessible(screen.getByRole('dialog'));
    press(school.wheatB);
    press(school.wheatC);
    press(practiceRun('wheat', false).answer === 0 ? school.wheatX : school.wheatY);
    screen.getByText(school.right);
    fireEvent.click(screen.getByText(school.trial));
    await expectAccessible(screen.getByRole('dialog'));
  });
});
