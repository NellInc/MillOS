/**
 * On foot the mouse is captured, so the partner's waiting question names a key.
 * This pins that the key works there: the real GameInterface and the real
 * keyboard hook, with the pointer locked in first person. The sidebar is a stub
 * that says which workspace it shows.
 */
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameInterface } from '../GameInterface';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { useUIStore } from '../../../stores/uiStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { stepPartnerProposals } from '../../../systems/partnerProposalRuntime';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';

const mobile = vi.hoisted(() => ({ compact: false }));
vi.mock('../../../hooks/useMobileDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/useMobileDetection')>()),
  useMobileDetection: () => ({
    isCompactLayout: mobile.compact,
    isMobile: mobile.compact,
    isTouchDevice: mobile.compact,
  }),
}));
vi.mock('../sidebar/ContextSidebar', () => ({
  ContextSidebar: ({ mode, isVisible }: { mode: string; isVisible: boolean }) =>
    isVisible ? <aside data-testid="sidebar" data-mode={mode} /> : null,
}));
vi.mock('../../EmergencyOverlay', () => ({ EmergencyOverlay: () => null }));
vi.mock('../../AlertSystem', () => ({ AlertSystem: () => null }));
vi.mock('../../../hooks/useAchievementTracker', () => ({ AchievementTracker: () => null }));
vi.mock('../../GameFeatures', () => ({
  PAAnnouncementSystem: () => null,
  GamificationBar: () => null,
  MiniMap: () => null,
  IncidentReplayControls: () => null,
  AchievementsPanel: () => null,
}));
vi.mock('../../knowledge', () => ({
  Datalinks: () => null,
  AINarration: () => null,
  UnlockNotificationContainer: () => null,
}));
vi.mock('../../../hooks/useKnowledgeIntegration', () => ({
  useKnowledgeIntegration: () => ({ triggerNarration: vi.fn() }),
}));
vi.mock('../MillOSMusicPlayer', () => ({ MillOSMusicPlayer: () => null }));
vi.mock('../../chronicle/ChronicleEventHost', () => ({ ChronicleEventHost: () => null }));
vi.mock('../../../utils/audioManager', () => ({
  audioManager: {
    playClick: vi.fn(),
    playPanelOpen: vi.fn(),
    playPanelClose: vi.fn(),
    playQuestionTone: vi.fn(),
    muted: false,
    subscribe: () => () => undefined,
  },
}));

const Game = () => {
  const [showAIPanel, setShowAIPanel] = useState(false);
  useKeyboardShortcuts({
    showAIPanel,
    setShowAIPanel,
    showSCADAPanel: false,
    setShowSCADAPanel: vi.fn(),
    selectedMachine: null,
    setSelectedMachine: vi.fn(),
    selectedForklift: null,
    setSelectedForklift: vi.fn(),
    productionSpeed: 0.8,
    setProductionSpeed: vi.fn(),
    showZones: false,
    setShowZones: vi.fn(),
    autoRotate: false,
    setAutoRotate: vi.fn(),
    setQualityNotification: vi.fn(),
  });
  return (
    <GameInterface
      productionSpeed={0.8}
      setProductionSpeed={vi.fn()}
      showZones={false}
      setShowZones={vi.fn()}
      selectedMachine={null}
      onCloseSelection={vi.fn()}
      showAIPanel={showAIPanel}
      onAIPanelChange={setShowAIPanel}
    />
  );
};

const lock = (element: Element | null) => {
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: element });
  document.dispatchEvent(new Event('pointerlockchange'));
};

beforeEach(() => {
  mobile.compact = false;
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  useOperationsCampaignStore.getState().resetCampaign();
  usePartnerProposalStore.getState().reset();
  usePartnerProposalStore.getState().setDelegation('commitment', 'ask');
  useUIStore.setState({ alerts: [], hasSeenIntro: true, journeyVisible: false, fpsMode: false });
  const { orders } = useOperationsCampaignStore.getState();
  useOperationsCampaignStore.setState({
    elapsedMinutes: 100,
    orders: orders.slice(1),
    activeOrderId: orders[1].id,
  });
  stepPartnerProposals({
    qualityOf: () => 99,
    wearPace: () => 0,
    wearMultiplier: 1,
    qualityPenalty: 0,
  });
});
afterEach(() => {
  cleanup();
  lock(null);
  useUIStore.setState({ fpsMode: false });
  usePartnerProposalStore.getState().reset();
});

it('on foot the line names I, and I opens the partner’s workspace', () => {
  useUIStore.setState({ fpsMode: true });
  render(<Game />);
  act(() => lock(document.body));
  expect(screen.getByTestId('hud-question')).toHaveTextContent('Press I');
  expect(screen.queryByTestId('sidebar')).toBeNull();
  act(() => void fireEvent.keyDown(window, { key: 'i' }));
  expect(screen.getByTestId('sidebar')).toHaveAttribute('data-mode', 'ai');
  expect(useUIStore.getState().fpsMode).toBe(true);
});

it('a press on the line opens the partner’s workspace', () => {
  render(<Game />);
  fireEvent.click(screen.getByTestId('hud-question'));
  expect(screen.getByTestId('sidebar')).toHaveAttribute('data-mode', 'ai');
});

it('on a phone it stands down while a sheet holds the screen', () => {
  mobile.compact = true;
  render(<Game />);
  // A row of the one column under the clock, which src/index.css places.
  expect(screen.getByTestId('hud-question').closest('[data-upright-stack]')).not.toBeNull();
  act(() => useMobileControlStore.getState().openMobilePanel('ai'));
  expect(screen.queryByTestId('hud-question')).toBeNull();
});

// It stood on the open sheet's title and close button.
it('on a phone the last result waits for an open sheet to close', () => {
  mobile.compact = true;
  render(<Game />);
  act(() => useMobileControlStore.getState().openMobilePanel('safety'));
  act(() =>
    useGameSimulationStore.getState().triggerCelebration('order_fulfilled', {
      customer: "Riverside Bakers' Cooperative",
      value: 6000,
      lateMinutes: 750,
    })
  );
  expect(screen.queryByTestId('hud-result')).toBeNull();
  act(() => useMobileControlStore.setState({ mobilePanelVisible: false }));
  expect(screen.getByTestId('hud-result')).toHaveTextContent("Riverside Bakers' Cooperative");
});
