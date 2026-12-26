import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

const saved = vi.hoisted(() => ({
  copyThisGame: vi.fn<() => string | null>(() => null),
  readCopy: vi.fn(() => ({ records: new Map(), day: 2, hour: 6.5, chronicleShift: 5 })),
  loadCopy: vi.fn(),
  downloadCopy: vi.fn(),
  bringBackSetAside: vi.fn(),
  readableSetAsides: vi.fn(() => [
    { key: 'aside', clock: { day: 1, hour: 14 } },
    { key: 'aside-2', clock: { day: 2, hour: 6 } },
  ]),
  saveThisMill: vi.fn(() => true),
  usableStorage: vi.fn(() => ({})),
}));
vi.mock('../../../utils/savedGame', () => saved);

import { setLocale } from '../../../i18n';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { expectAccessible } from '../../../test/axe';
import { NoteDialog } from '../../feedback/NoteDialog';
import { SavedGameSection } from './SavedGameSection';
import { savedGameMessages } from './SavedGameSection.messages';

const en = savedGameMessages.en;

beforeEach(() => setLocale('en'));
afterEach(() => {
  cleanup();
  useSavedShiftStore.setState({ refused: null });
});

describe('Settings, by axe', () => {
  it('passes the saved game with every button it can show and a refusal', async () => {
    useSavedShiftStore.setState({ refused: { setAside: () => {}, previous: null } });
    render(<SavedGameSection reload={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: en.saveCopy }));
    screen.getByRole('alert');
    screen.getByRole('button', { name: en.setSaveAside });
    await expectAccessible(screen.getByRole('heading', { name: en.savedGame }).closest('section')!);
  });

  it('passes the question it asks before a copy replaces the game', async () => {
    render(<SavedGameSection reload={() => {}} />);
    fireEvent.change(screen.getByLabelText(en.copyFile), {
      target: { files: [new File(['{}'], 'millos-game.json', { type: 'application/json' })] },
    });
    await expectAccessible(await screen.findByRole('dialog'));
  });

  it('passes the note dialog', async () => {
    render(<NoteDialog isOpen onClose={() => {}} email="notes@example.org" />);
    await expectAccessible(screen.getByRole('dialog', { name: 'Send a note' }));
  });
});
