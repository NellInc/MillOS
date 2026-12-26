/** CS2, CS8 and GW4 on the charter screen; CS9 and the valley on the Score tab. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import type { ChronicleState } from '../../../chronicle/engine';
import { valleyOfTheWeek } from '../../../chronicle/valley';
import { setLocale } from '../../../i18n';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useKeptChroniclesStore } from '../../../stores/keptChroniclesStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useUIStore } from '../../../stores/uiStore';
import { MILLOS_NAV_EVENTS } from '../../../utils/millosNavigation';
import { CharterScreen } from '../CharterScreen';
import { ChronicleEventHost } from '../ChronicleEventHost';
import { ScoreTab } from '../ScoreTab';
import { closeShifts, reloadChronicle } from './closeShifts';

const store = () => useChronicleStore.getState();
const box = () => screen.getByRole('textbox', { name: 'Valley number' }) as HTMLInputElement;
const sign = () => fireEvent.click(screen.getByRole('button', { name: /Sign the charter/ }));
const checked = (name: RegExp) => (screen.getByRole('radio', { name }) as HTMLInputElement).checked;
const link = (value: string) => window.history.replaceState(null, '', `/?valley=${value}&lang=en`);

beforeEach(() => {
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useKeptChroniclesStore.setState({ kept: [] });
});
afterEach(() => {
  cleanup();
  setLocale('en');
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('finished chronicles on the charter screen', () => {
  it('lists the first after a second is begun and the page reloads, in both languages', () => {
    store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 482913);
    closeShifts(1, 27);
    const { total } = store().chronicle.finalScore!;
    store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 7);
    closeShifts(28, 29);
    reloadChronicle();
    expect(store().chronicle).toMatchObject({ status: 'active', shift: 2 });
    act(() => store().abandon());
    render(<CharterScreen />);
    const list = screen.getByRole('region', { name: 'Finished chronicles' });
    expect(list.querySelectorAll('details')).toHaveLength(1);
    expect(list).toHaveTextContent('Mill');
    expect(list).toHaveTextContent(`Score ${total}, as wise as`);
    expect(list).toHaveTextContent('Valley 482913, 27 shifts');
    expect(list).toHaveTextContent('How far the mill grew');

    fireEvent.click(screen.getByRole('button', { name: 'Use this valley' }));
    expect(box()).toHaveValue('482913');
    act(() => setLocale('pt-BR'));
    const lista = screen.getByRole('region', { name: 'Crônicas concluídas' });
    expect(lista).toHaveTextContent(`Pontuação ${total}, com tanta sabedoria quanto`);
    expect(lista).toHaveTextContent('Até onde o moinho cresceu');
    expect(lista).not.toHaveTextContent(/The mill|as wise/);
  });
});

describe('the length offered', () => {
  it('is the short one until a chronicle is finished, then the length last finished', () => {
    render(<CharterScreen />);
    expect(checked(/Short chronicle/)).toBe(true);
    expect(screen.getByText(/63 shifts, long enough to reach the last era/)).toBeInTheDocument();
    cleanup();
    store().sign({ ...DEFAULT_CHARTER, length: 'full' }, 3);
    closeShifts(1, 5);
    store().abandon();
    render(<CharterScreen />);
    expect(checked(/Short chronicle/)).toBe(true);
    cleanup();
    store().sign({ ...DEFAULT_CHARTER, length: 'full' }, 3);
    closeShifts(6, 68);
    expect(store().chronicle.status).toBe('ended');
    store().abandon();
    render(<CharterScreen />);
    expect(checked(/Full chronicle/)).toBe(true);
  });
});

describe('the valley number', () => {
  it('signs the number typed in, and the Score tab prints it', () => {
    render(<CharterScreen />);
    expect(box().value).toMatch(/^\d{1,6}$/);
    fireEvent.change(box(), { target: { value: ' 48a29134' } });
    expect(box()).toHaveValue('482913');
    sign();
    expect(store().chronicle.charter?.seed).toBe(482913);
    cleanup();
    render(<ScoreTab state={store().chronicle} />);
    expect(screen.getByText('Valley 482913')).toBeInTheDocument();
  });

  it('shows the number it would sign when the box is left empty', () => {
    render(<CharterScreen />);
    const drawn = box().value;
    fireEvent.change(box(), { target: { value: '' } });
    fireEvent.blur(box());
    expect(box()).toHaveValue(drawn);
  });

  it('fills in the valley of the week and leaves the choices to the player', () => {
    render(<CharterScreen />);
    fireEvent.click(screen.getByRole('radio', { name: /Hard fortune/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Valley of the week' }));
    expect(box()).toHaveValue(String(valleyOfTheWeek(new Date())));
    expect(checked(/Hard fortune/)).toBe(true);
    expect(store().chronicle.status).toBe('unsigned');
  });

  it('fills in a link’s valley and choices without signing, and spends it on signing', () => {
    link('482913-open_market-tired-demanding-hard-historical-full');
    render(<CharterScreen />);
    expect(box()).toHaveValue('482913');
    for (const name of [/Open market/, /Tired machinery/, /Hard fortune/, /Full chronicle/])
      expect(checked(name)).toBe(true);
    expect(store().chronicle.status).toBe('unsigned');
    sign();
    expect(store().chronicle.charter).toMatchObject({ seed: 482913, grain: 'open_market' });
    expect(window.location.search).toBe('?lang=en');
  });

  it('shows the ordinary charter for a nonsense link and leaves a signed chronicle alone', () => {
    link('482913-gold-gold-gold-gold-gold-gold');
    render(<CharterScreen />);
    expect(checked(/Cooperative growers/)).toBe(true);
    expect(checked(/Short chronicle/)).toBe(true);
    cleanup();

    store().sign(DEFAULT_CHARTER, 5);
    const before: ChronicleState = store().chronicle;
    link('9-open_market-tired-demanding-hard-historical-full');
    const opened = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    useUIStore.setState({ hasSeenIntro: true });
    vi.useFakeTimers();
    render(<ChronicleEventHost />);
    act(() => vi.runOnlyPendingTimers());
    expect(opened).not.toHaveBeenCalled();
    expect(store().chronicle).toBe(before);
    cleanup();

    // With nothing signed, the link opens the charter it fills in, once.
    act(() => store().abandon());
    for (let visit = 0; visit < 2; visit++) {
      render(<ChronicleEventHost />);
      act(() => vi.runOnlyPendingTimers());
      cleanup();
    }
    vi.useRealTimers();
    window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('copies a link, or shows it when the browser refuses', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    link('482913-open_market-tired-demanding-hard-historical-short');
    render(<CharterScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument()
    );
    const copied = writeText.mock.calls[0][0] as string;
    expect(new URL(copied).searchParams.get('valley')).toBe(
      '482913-open_market-tired-demanding-hard-historical-short'
    );
    writeText.mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('radio', { name: /Even fortune/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Link to this valley' })).toHaveValue(
      copied.replace('-hard-', '-even-')
    );
  });
});

describe('promises and rulings beside the score', () => {
  const withMarks = (ids: string[], actor: 'player' | 'ai-partner' = 'player'): ChronicleState => ({
    ...store().chronicle,
    marks: Object.fromEntries(
      ids.map((id, shift) => [id, { id, shift, eventId: 'e', choiceId: 'c', actor }])
    ),
  });

  it('tells a kept promise from a broken one and scores neither', () => {
    store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 5);
    const read = (state: ChronicleState) => {
      render(<ScoreTab state={state} />);
      const conduct = screen.getByRole('region', { name: 'Promises and rulings' }).textContent!;
      const table = screen.getByRole('table').textContent;
      cleanup();
      return { conduct, table };
    };
    const kept = read(withMarks(['granary-village', 'promise-kept', 'held-floor']));
    const broken = read(withMarks(['granary-village', 'promise-broken', 'held-floor']));
    expect(kept.conduct).toMatch(/Promises kept.*polenta kitchen.*Rulings.*village bakery/);
    expect(broken.conduct).toMatch(/Promises broken/);
    expect(kept.conduct).not.toMatch(/Promises broken|\d|long night/);
    expect(kept.table).toBe(broken.table);
    expect(read(withMarks(['owed-pasta'])).conduct).toMatch(/Promises still owed/);
    expect(read(withMarks(['granary-kept'], 'ai-partner')).conduct).toMatch(/\(AI partner\)/);
  });

  it('shows nothing until there is something to show', () => {
    store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 5);
    render(<ScoreTab state={store().chronicle} />);
    expect(screen.queryByRole('region', { name: 'Promises and rulings' })).toBeNull();
  });
});
