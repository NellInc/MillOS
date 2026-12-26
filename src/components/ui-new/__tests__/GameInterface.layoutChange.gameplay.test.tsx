/**
 * A window that narrows, or interface text that grows, brings the compact layout
 * while a panel is open, and the other way round. Working if the open panel moves with
 * it, and `data-sidebar-visible`, which src/index.css makes room by, never says a
 * panel is open on a small screen that shows none.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameInterface } from '../GameInterface';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { useUIStore } from '../../../stores/uiStore';
import { mockMachines } from '../../../test/fixtures/mockMachines';
import type { DockMode } from '../dock/Dock';
import type { MachineData } from '../../../types';

const layout = vi.hoisted(() => ({ isCompactLayout: false }));
const dock = vi.hoisted(() => ({ open: (_mode: string) => {} }));
vi.mock('../../../hooks/useMobileDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/useMobileDetection')>()),
  useMobileDetection: () => ({ isMobile: false, isTouchDevice: false, ...layout }),
}));
vi.mock('../dock/Dock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../dock/Dock')>()),
  Dock: ({ onModeChange }: { onModeChange: (mode: DockMode) => void }) => {
    dock.open = (mode) => onModeChange(mode as DockMode);
    return null;
  },
}));
vi.mock('../sidebar/ContextSidebar', () => ({
  ContextSidebar: ({ mode, isVisible }: { mode: string; isVisible: boolean }) =>
    isVisible ? <aside data-testid="sidebar">{mode}</aside> : null,
}));
vi.mock('../../EmergencyOverlay', () => ({ EmergencyOverlay: () => null }));
vi.mock('../../AlertSystem', () => ({ AlertSystem: () => null }));
vi.mock('../../../hooks/useAchievementTracker', () => ({ AchievementTracker: () => null }));
vi.mock('../../GameFeatures', () => ({
  PAAnnouncementSystem: () => null,
  MiniMap: () => null,
  IncidentReplayControls: () => null,
  AchievementsPanel: () => null,
}));
vi.mock('../../knowledge', () => ({
  Datalinks: () => null,
  UnlockNotificationContainer: () => null,
}));
vi.mock('../../../hooks/useKnowledgeIntegration', () => ({
  useKnowledgeIntegration: () => ({ triggerNarration: vi.fn() }),
}));
vi.mock('../MillOSMusicPlayer', () => ({ MillOSMusicPlayer: () => null }));
vi.mock('../../chronicle/ChronicleEventHost', () => ({ ChronicleEventHost: () => null }));

const game = (selectedMachine: MachineData | null = null) => (
  <GameInterface
    productionSpeed={0.8}
    setProductionSpeed={vi.fn()}
    showZones={false}
    setShowZones={vi.fn()}
    selectedMachine={selectedMachine}
    onCloseSelection={vi.fn()}
  />
);
const sheet = () => {
  const mobile = useMobileControlStore.getState();
  return mobile.mobilePanelVisible ? mobile.mobilePanelContent : null;
};
const saysOpen = () => screen.getByTestId('game-interface').dataset.sidebarVisible;

beforeEach(() => {
  layout.isCompactLayout = false;
  useUIStore.setState({ alerts: [], hasSeenIntro: true, journeyVisible: false, fpsMode: false });
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
});
afterEach(cleanup);

it('hands an open panel to the sheet as the window narrows, and back', () => {
  const view = render(game());
  act(() => dock.open('settings'));
  expect(screen.getByTestId('sidebar')).toHaveTextContent('settings');
  layout.isCompactLayout = true;
  view.rerender(game());
  expect(screen.queryByTestId('sidebar')).toBeNull();
  expect(sheet()).toBe('settings');
  expect(saysOpen()).toBe('false');
  layout.isCompactLayout = false;
  view.rerender(game());
  expect(sheet()).toBeNull();
  expect(screen.getByTestId('sidebar')).toHaveTextContent('settings');
});

it("keeps a machine's Inspector open across the change", () => {
  const view = render(game(mockMachines[0]));
  expect(saysOpen()).toBe('true');
  layout.isCompactLayout = true;
  view.rerender(game(mockMachines[0]));
  expect(screen.getByTestId('sidebar')).toBeInTheDocument();
  expect(sheet()).toBeNull();
  expect(saysOpen()).toBe('true');
});

it('says no panel is open on a small screen once its machine is let go', () => {
  layout.isCompactLayout = true;
  const view = render(game(mockMachines[0]));
  expect(saysOpen()).toBe('true');
  view.rerender(game());
  expect(screen.queryByTestId('sidebar')).toBeNull();
  expect(saysOpen()).toBe('false');
});
