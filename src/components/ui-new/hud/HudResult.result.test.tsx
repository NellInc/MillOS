import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HudResult } from './HudResult';
import { announceResult } from '../../../stores/resultNotice';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useUIStore } from '../../../stores/uiStore';
import { defineMessages, setLocale } from '../../../i18n';
import { registerAlertCatalog } from '../../../i18n/alertCopy';
import { CONTRACT_RESULTS_CATALOG } from '../../../systems/contractResults';
import { takeContractsBook } from '../onboarding/contractsBookFocus';
import { audioManager } from '../../../utils/audioManager';

const runtime = vi.hoisted(() => ({ benchmark: false }));
vi.mock('../../../runtime/runtimeMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => runtime.benchmark,
}));
vi.mock('../../../utils/audioManager', () => ({
  audioManager: { muted: false, playCycleBell: vi.fn() },
}));

registerAlertCatalog(
  'resultNoticeTest',
  defineMessages({
    en: { line: '{buyer}: contract met', title: 'Contract met', message: '{buyer} paid.' },
    'pt-BR': {
      line: '{buyer}: contrato cumprido',
      title: 'Contrato cumprido',
      message: '{buyer} pagou.',
    },
  })
);
const met = (id = 'contract-1', win = true) =>
  announceResult({
    id,
    catalog: 'resultNoticeTest',
    line: 'line',
    title: 'title',
    message: 'message',
    params: { buyer: 'Grid operator' },
    win,
    open: 'overview',
  });
const chip = () => screen.queryByTestId('hud-result');

describe('a result announced in both places', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    runtime.benchmark = false;
    setLocale('en');
    useUIStore.setState({ alerts: [] });
    useGameSimulationStore.getState().discardCelebrations();
  });
  afterEach(() => {
    cleanup();
    setLocale('en');
    vi.useRealTimers();
  });

  it('shows one line, reads it once, rings for a win and keeps one bell row', () => {
    render(<HudResult />);
    act(() => met());
    expect(chip()).toHaveTextContent('Grid operator: contract met');
    expect(screen.getByTestId('hud-result-status')).toHaveTextContent(
      'Grid operator: contract met'
    );
    expect(audioManager.playCycleBell).toHaveBeenCalledTimes(1);
    expect(useUIStore.getState().alerts).toMatchObject([
      { id: 'contract-1', type: 'success', title: 'Contract met', message: 'Grid operator paid.' },
    ]);
    act(() => vi.advanceTimersByTime(6000));
    // Filed as a success, so the notice line does not show it a second time.
    expect(chip()).toBeNull();
  });

  it('does not ring for a result that is not a win, and still shows it once', () => {
    render(<HudResult />);
    act(() => met('contract-2', false));
    expect(chip()).toHaveTextContent('Grid operator: contract met');
    expect(audioManager.playCycleBell).not.toHaveBeenCalled();
    expect(useUIStore.getState().alerts[0].type).toBe('info');
    act(() => vi.advanceTimersByTime(6000));
    expect(chip()).toBeNull();
  });

  it('gives its medal and its green to a win alone', () => {
    render(<HudResult />);
    act(() => met('contract-3', false));
    expect(chip()!.querySelector('.lucide-award')).toBeNull();
    expect(chip()!.className).not.toMatch(/emerald/);
    act(() => vi.advanceTimersByTime(6000));
    act(() => met('contract-4'));
    expect(chip()!.querySelector('.lucide-award')).not.toBeNull();
    expect(chip()!.className).toMatch(/emerald/);
  });

  it('follows a language switch while it shows', () => {
    render(<HudResult />);
    act(() => met());
    act(() => setLocale('pt-BR'));
    expect(chip()).toHaveTextContent('Grid operator: contrato cumprido');
  });

  it('opens the workspace it names', () => {
    const opened: string[] = [];
    const onOpen = (event: Event) => opened.push((event as CustomEvent).detail as string);
    window.addEventListener('millos:open-operations-workspace', onOpen);
    try {
      render(<HudResult />);
      act(() => met());
      fireEvent.click(chip()!);
      expect(opened).toEqual(['overview']);
      expect(chip()).toBeNull();
    } finally {
      window.removeEventListener('millos:open-operations-workspace', onOpen);
    }
  });

  it('opens the contracts book at the buyer a settled contract names', () => {
    const opened: string[] = [];
    const onOpen = (event: Event) => opened.push((event as CustomEvent).detail as string);
    window.addEventListener('millos:open-operations-workspace', onOpen);
    try {
      render(<HudResult />);
      act(() =>
        announceResult({
          id: 'contract-grid-100',
          catalog: CONTRACT_RESULTS_CATALOG,
          line: 'paid',
          title: 'paidTitle',
          message: 'paid',
          params: { buyer: 'grid', amount: 205, nextFee: 325, nextKg: 5000 },
          win: true,
          open: 'overview',
        })
      );
      expect(chip()).toHaveTextContent('Grid operator paid £205. Next offer: £325 for 5,000 kg.');
      fireEvent.click(chip()!);
      expect(opened).toEqual(['overview']);
      expect(takeContractsBook()).toBe('grid');
      expect(takeContractsBook()).toBeNull();
    } finally {
      window.removeEventListener('millos:open-operations-workspace', onOpen);
    }
  });

  it('files nothing in a benchmark run', () => {
    runtime.benchmark = true;
    met();
    expect(useUIStore.getState().alerts).toEqual([]);
    expect(useGameSimulationStore.getState().celebrations.milestoneQueue).toEqual([]);
  });
});
