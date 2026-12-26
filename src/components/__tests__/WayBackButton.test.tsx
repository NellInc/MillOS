import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WayBack } from '../../utils/savedGame';

const saved = vi.hoisted(() => ({
  downloadCopy: vi.fn<(text: string) => void>(),
  wayBack: vi.fn<(onScreen?: boolean) => WayBack | null>(),
}));
vi.mock('../../utils/savedGame', () => saved);
import { WayBackButton } from '../WayBackButton';
import { wayBackMessages } from '../WayBackButton.messages';
import { setLocale } from '../../i18n';

const GO_BACK = /^Go back to .*06:30.*, the Chronicle too$/;
const { startAgain, saveToFile, startNew, noRoom, losing, changed } = wayBackMessages.en;
const show = (change: Partial<WayBack> | null = {}) => {
  const way = {
    losing: () => false,
    previous: { clock: { day: 2, hour: 6.5 }, take: vi.fn(() => true) },
    startAgain: vi.fn(() => true),
    copy: () => 'the game',
    startWithout: vi.fn(() => true),
    ...change,
  };
  saved.wayBack.mockReturnValue(change && way);
  const reload = vi.fn();
  render(<WayBackButton reload={reload} />);
  return { way, reload };
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const names = () => screen.queryAllByRole('button').map((node) => node.textContent);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  act(() => setLocale('en'));
});

describe('the ways on from a page that keeps failing', () => {
  it('are none when no game is kept', () => {
    show(null);
    expect(names()).toEqual([]);
  });

  // The last good save can hold the fault too, so neither hides the other.
  it('are the last good save, where there is one, and a new game', () => {
    show();
    expect(names()).toEqual([expect.stringMatching(GO_BACK), startAgain]);
    cleanup();
    show({ previous: null });
    expect(names()).toEqual([startAgain]);
  });

  it.each([
    ['the last good save', GO_BACK],
    ['a new game', startAgain],
  ])('take one press each, however quickly it is repeated: %s', (_, name) => {
    const { way, reload } = show();
    const pressed = button(name);
    fireEvent.click(pressed);
    fireEvent.click(pressed);
    const took = name === GO_BACK ? way.previous!.take : way.startAgain;
    expect(took).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
    for (const node of screen.getAllByRole('button')) expect(node).toBeDisabled();
  });

  it.each([
    ['going back', GO_BACK],
    ['starting again', startAgain],
  ])('ask for a file first in a browser with no room for a second game: %s', (_, name) => {
    const { way, reload } = show({
      previous: { clock: { day: 2, hour: 6.5 }, take: () => false },
      startAgain: () => false,
    });
    fireEvent.click(button(name));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(noRoom);
    expect(names()).toEqual([saveToFile]);
    expect(button(saveToFile)).toHaveFocus();
    fireEvent.click(button(saveToFile));
    expect(saved.downloadCopy.mock.calls).toEqual([['the game']]);
    expect(way.startWithout).not.toHaveBeenCalled();
    fireEvent.click(button(startNew));
    expect(way.startWithout).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ['going back', GO_BACK],
    ['starting again', startAgain],
  ])('say first what neither can keep, and go at the second press: %s', (_, name) => {
    const { way, reload } = show({ losing: () => true });
    fireEvent.click(button(name));
    expect(screen.getByRole('alert')).toHaveTextContent(losing);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(button(name));
    expect(name === GO_BACK ? way.previous!.take : way.startAgain).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ask for the file again when another tab has played on since it was made', () => {
    const startWithout = vi.fn<() => boolean>().mockReturnValueOnce(false).mockReturnValue(true);
    const { reload } = show({ startAgain: () => false, startWithout });
    fireEvent.click(button(startAgain));
    fireEvent.click(button(saveToFile));
    button(startNew).focus();
    fireEvent.click(button(startNew));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(changed);
    expect(names()).toEqual([saveToFile]);
    expect(button(saveToFile)).toHaveFocus();
    fireEvent.click(button(saveToFile));
    expect(saved.downloadCopy).toHaveBeenCalledTimes(2);
    fireEvent.click(button(startNew));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('read in Brazilian Portuguese', () => {
    act(() => setLocale('pt-BR'));
    show({ previous: null, startAgain: () => false });
    const pt = wayBackMessages['pt-BR'];
    fireEvent.click(button(pt.startAgain));
    expect(screen.getByRole('alert')).toHaveTextContent(pt.noRoom);
    fireEvent.click(button(pt.saveToFile));
    expect(names()).toEqual([pt.saveToFile, pt.startNew]);
  });
});
