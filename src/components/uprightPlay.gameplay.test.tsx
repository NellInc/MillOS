import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeferredOperationalUI } from './DeferredOperationalUI';
import { useMobileDetection } from '../hooks/useMobileDetection';
import { setLocale, type Locale } from '../i18n';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { raiseProposals, type PlantWorld } from '../simulation/partnerProposals';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useMobileControlStore } from '../stores/mobileControlStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useUIStore } from '../stores/uiStore';
import { resetUnifiedTickState, unifiedGameTick } from '../systems/UnifiedGameTick';

// The real screen on a real detection of the device: only the sound, and the
// panels no step here opens, are stood in for.
vi.mock('../utils/audioManager', () => ({
  audioManager: new Proxy(
    { muted: true, initialized: false, volume: 1 },
    { get: (target, key) => (key in target ? Reflect.get(target, key) : () => () => undefined) }
  ),
}));
vi.mock('./AudioReactiveProvider', () => ({ AudioReactiveProvider: () => null }));
vi.mock('./ui-new/MillOSMusicPlayer', () => ({ MillOSMusicPlayer: () => null }));

const size = { width: window.innerWidth, height: window.innerHeight };
const setSize = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};
const turn = (width: number, height: number) =>
  act(() => {
    setSize(width, height);
    window.dispatchEvent(new Event('resize'));
  });

/** What App hands the operations screen from the device and the view. */
function Phone() {
  const { isMobile, isCompactLayout, isLandscape } = useMobileDetection();
  const fpsMode = useUIStore((state) => state.fpsMode);
  return (
    <DeferredOperationalUI
      productionSpeed={1}
      setProductionSpeed={vi.fn()}
      showZones={false}
      setShowZones={vi.fn()}
      selectedMachine={null}
      selectedForklift={null}
      onCloseSelection={vi.fn()}
      onClearForklift={vi.fn()}
      showAIPanel={false}
      showSCADAPanel={false}
      onAIPanelChange={vi.fn()}
      onSCADAPanelChange={vi.fn()}
      onFocusMachine={vi.fn()}
      isMobile={isMobile}
      isCompactLayout={isCompactLayout}
      isLandscape={isLandscape}
      fpsMode={fpsMode}
      showFpsInstructions={false}
      onDismissFpsInstructions={vi.fn()}
      qualityNotification={null}
      enableAudioReactive={false}
    />
  );
}

const WORLD: PlantWorld = {
  sessionId: 'session-1',
  minute: 0,
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
  units: [
    {
      machineId: 'rm-101',
      machineName: 'R.M. 101',
      wear: 62,
      breakdownWear: 90,
      wearPerMinute: 0.039,
      servicePart: 'filters',
      failureParts: ['bearings', 'belts'],
      repairMinutes: 44.5,
      workOrderRatePerHour: 90,
      qualityServiced: 99.5,
      qualityAtFailure: 97.5,
      strictestMinimum: 95,
      openWearAlertId: 'alert-00001',
      brokenDown: false,
      minimumServiceWear: 30,
    },
  ],
};

let ticks = 0;
const tick = () =>
  unifiedGameTick({
    deltaSeconds: 1,
    gameSpeed: useGameSimulationStore.getState().gameSpeed,
    gameTime: useGameSimulationStore.getState().gameTime,
    elapsedTime: ticks,
    tickCount: ++ticks,
  });
const follows = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  setSize(390, 844);
  ticks = 0;
  resetUnifiedTickState();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  usePartnerProposalStore.getState().reset();
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
  useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  useUIStore.setState({
    alerts: [],
    hasSeenIntro: true,
    journeyVisible: false,
    fpsMode: false,
    playUpright: false,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setSize(size.width, size.height);
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
  setLocale('en');
  usePartnerProposalStore.getState().reset();
  useGameSimulationStore.getState().resetGameState();
  useUIStore.setState({ fpsMode: false, playUpright: false });
});

const WORDS: Record<Locale, Record<string, string | RegExp>> = {
  en: {
    passes: 'Continue upright',
    goal: /^Programme 0\.0 \/ [\d.]+ t$/,
    runOn: /^Run on/,
    walkCover: 'Turn your phone to walk',
    back: 'Back to the overview',
    close: 'Close panel',
    pad: 'Walk mode',
  },
  'pt-BR': {
    passes: 'Continuar na vertical',
    goal: /^Programa 0,0 \/ [\d,]+ t$/,
    runOn: /^Seguir rodando/,
    walkCover: 'Vire o celular para caminhar',
    back: 'Voltar à visão geral',
    close: 'Fechar painel',
    pad: 'Modo de caminhada',
  },
};

// IA2: a phone held upright met a cover with no way past it. Working if one
// press passes it and a shift can be played without turning the phone.
describe.each<Locale>(['en', 'pt-BR'])('a shift on an upright phone (%s)', (locale) => {
  const words = WORDS[locale];
  beforeEach(() => setLocale(locale));

  it('passes the cover, answers the partner, reads Overview and closes the shift', async () => {
    render(<Phone />);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: words.passes }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useGameSimulationStore.getState().gameSpeed).toBe(STANDARD_GAME_SPEED);

    // The top row: the programme, the clock, the bell, in that order.
    const goal = screen.getByTestId('hud-upright-goal');
    expect(goal).toHaveTextContent(words.goal);
    const bell = document.querySelector('[data-notification-bell]')!;
    expect(follows(goal, screen.getByTestId('hud-clock'))).toBe(true);
    expect(follows(screen.getByTestId('hud-clock'), bell)).toBe(true);
    expect(screen.queryByRole('button', { name: words.pad })).toBeNull();

    // The partner's question, under the row; a press lands on its card.
    act(() =>
      usePartnerProposalStore.getState().setProposals(
        raiseProposals(WORLD, [], () => 'proposal-00001'),
        1
      )
    );
    const question = screen.getByTestId('hud-question');
    expect(follows(screen.getByTestId('hud-clock'), question)).toBe(true);
    expect(question.closest('[data-upright-stack]')).not.toBeNull();
    fireEvent.click(question);
    const card = await screen.findByTestId('partner-proposal-proposal-00001');
    fireEvent.click(within(card).getByRole('button', { name: words.runOn }));
    expect(
      usePartnerProposalStore
        .getState()
        .proposals.some(({ id, status }) => id === 'proposal-00001' && status === 'open')
    ).toBe(false);
    act(() => useMobileControlStore.getState().closeMobilePanel());

    // Overview, from the dock and from the programme.
    fireEvent.click(document.querySelector('[data-dock-mode="overview"]')!);
    expect(useMobileControlStore.getState()).toMatchObject({
      mobilePanelVisible: true,
      mobilePanelContent: 'overview',
    });
    expect(screen.getAllByRole('button', { name: words.close }).length).toBeGreaterThan(0);
    act(() => useMobileControlStore.getState().closeMobilePanel());
    fireEvent.click(screen.getByTestId('hud-upright-goal'));
    expect(useMobileControlStore.getState().mobilePanelContent).toBe('overview');
    act(() => useMobileControlStore.getState().closeMobilePanel());

    // The clock runs over the end of the shift, and the shift is graded.
    expect(useGameSimulationStore.getState().gameSpeed).toBe(STANDARD_GAME_SPEED);
    act(() => {
      useGameSimulationStore.getState().setGameTime(13.9);
      for (let i = 0; i < 20; i++) tick();
    });
    expect(useOperationsCampaignStore.getState().reports).toHaveLength(1);
    expect(useUIStore.getState().fpsMode).toBe(false);
  });

  it('meets a player who asks to walk, and goes back or on into the walk', () => {
    useUIStore.setState({ playUpright: true });
    render(<Phone />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => useUIStore.getState().toggleFpsMode());
    expect(screen.getByRole('dialog', { name: words.walkCover })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: words.back }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUIStore.getState().fpsMode).toBe(false);

    act(() => useUIStore.getState().toggleFpsMode());
    turn(844, 390);
    expect(screen.queryByRole('dialog', { name: words.walkCover })).toBeNull();
    expect(useUIStore.getState().fpsMode).toBe(true);
    expect(screen.getByRole('button', { name: words.pad })).toBeInTheDocument();
  });
});

it('lays out a phone in landscape as before, whatever was chosen upright', () => {
  useUIStore.setState({ playUpright: true });
  render(<Phone />);
  expect(document.documentElement.dataset.upright).toBe('');
  expect(document.documentElement.style.getPropertyValue('--upright-floor')).not.toBe('');
  turn(844, 390);
  expect(document.documentElement.dataset.upright).toBeUndefined();
  expect(document.documentElement.style.getPropertyValue('--upright-floor')).toBe('');
  expect(document.querySelector('[data-upright-stack]')).toHaveClass('contents');
  expect(screen.queryByTestId('hud-upright-goal')).toBeNull();
  expect(screen.getByRole('button', { name: 'Walk mode' })).toBeInTheDocument();
});
