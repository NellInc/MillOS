import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dispatchFocusMachine,
  dispatchOpenDatalinks,
  dispatchOpenWorkspace,
  isOperationsWorkspaceTarget,
  MILLOS_NAV_EVENTS,
  parseDatalinksDetail,
  parseMachineFocusDetail,
} from '../../../utils/millosNavigation';
import { StatusHUD } from '../hud/StatusHUD';
import { GameInterface } from '../GameInterface';
import { useUIStore } from '../../../stores/uiStore';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';
import { setLocale } from '../../../i18n';

let mockCompactLayout = false;

vi.mock('../../../hooks/useMobileDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/useMobileDetection')>()),
  useMobileDetection: () => ({
    isCompactLayout: mockCompactLayout,
    isMobile: mockCompactLayout,
    isTouchDevice: mockCompactLayout,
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
    muted: false,
    subscribe: () => () => undefined,
  },
}));

describe('Unified MillOS navigation and actionable HUD', () => {
  const originalMachines = useProductionStore.getState().machines;

  beforeEach(() => {
    mockCompactLayout = false;
    setLocale('en');
    useUIStore.setState({
      alerts: [],
      hasSeenIntro: true,
      journeyVisible: false,
      fpsMode: false,
    });
    useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
    useGameSimulationStore.setState({
      gameTime: 10.5,
      currentShift: 'morning',
      gameSpeed: STANDARD_GAME_SPEED,
      clockHolds: [],
    });
    useBreakdownStore.getState().resetBreakdownStore();
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useUIStore.setState({ alerts: [] });
    useProductionStore.setState({ machines: originalMachines });
    useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
  });

  it('emits canonical event shapes and parses both canonical and legacy payloads', () => {
    const focusPayloads: unknown[] = [];
    const workspacePayloads: unknown[] = [];
    const datalinksPayloads: unknown[] = [];
    const onFocus = (e: Event) => focusPayloads.push((e as CustomEvent).detail);
    const onWorkspace = (e: Event) => workspacePayloads.push((e as CustomEvent).detail);
    const onDatalinks = (e: Event) => datalinksPayloads.push((e as CustomEvent).detail);

    window.addEventListener(MILLOS_NAV_EVENTS.focusMachine, onFocus);
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, onWorkspace);
    window.addEventListener(MILLOS_NAV_EVENTS.openDatalinks, onDatalinks);
    try {
      dispatchFocusMachine('rm-101');
      dispatchOpenWorkspace('safety');
      dispatchOpenDatalinks('milling-extraction-ash');

      expect(focusPayloads).toEqual([{ machineId: 'rm-101' }]);
      expect(workspacePayloads).toEqual(['safety']);
      expect(datalinksPayloads).toEqual([{ entryId: 'milling-extraction-ash' }]);

      expect(parseMachineFocusDetail({ machineId: 'rm-101' })).toBe('rm-101');
      expect(parseMachineFocusDetail('rm-101')).toBe('rm-101');
      expect(parseMachineFocusDetail({})).toBeNull();
      expect(parseDatalinksDetail({ entryId: 'guide-1' })).toBe('guide-1');
      expect(parseDatalinksDetail('guide-1')).toBe('guide-1');
      expect(isOperationsWorkspaceTarget('safety')).toBe(true);
      expect(isOperationsWorkspaceTarget('unknown')).toBe(false);
    } finally {
      window.removeEventListener(MILLOS_NAV_EVENTS.focusMachine, onFocus);
      window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, onWorkspace);
      window.removeEventListener(MILLOS_NAV_EVENTS.openDatalinks, onDatalinks);
    }
  });

  it('centrally closes an open compact mobile panel when any caller dispatches focusMachine', () => {
    mockCompactLayout = true;
    useMobileControlStore.getState().openMobilePanel('overview');
    const onFocusMachine = vi.fn();

    render(
      <GameInterface
        productionSpeed={0.8}
        setProductionSpeed={vi.fn()}
        showZones={false}
        setShowZones={vi.fn()}
        selectedMachine={null}
        onCloseSelection={vi.fn()}
        onFocusMachine={onFocusMachine}
      />
    );

    expect(useMobileControlStore.getState().mobilePanelVisible).toBe(true);

    act(() => {
      dispatchFocusMachine('rm-101');
    });

    expect(useMobileControlStore.getState().mobilePanelVisible).toBe(false);
    expect(onFocusMachine).toHaveBeenCalledWith('rm-101');
  });

  it('routes top HUD safety score and tariff chips to their workspaces', () => {
    const workspaces: string[] = [];
    const onWorkspace = (e: Event) => workspaces.push(String((e as CustomEvent).detail));
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, onWorkspace);
    try {
      render(<StatusHUD />);
      fireEvent.click(screen.getByTestId('hud-safety-score'));
      fireEvent.click(screen.getByTestId('hud-tariff-chip'));
      expect(workspaces).toEqual(['safety', 'overview']);
    } finally {
      window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, onWorkspace);
    }
  });

  it('lets active non-repairable machine alerts in the notification bell focus their machine directly', () => {
    const onFocusMachine = vi.fn();
    useUIStore.setState({
      alerts: [
        {
          id: 'temp-alarm-rm-103',
          type: 'warning',
          title: 'High Bearing Temp',
          message: 'R.M. 103 temperature rising.',
          machineId: 'rm-103',
          timestamp: new Date(),
          acknowledged: false,
        },
        {
          id: 'info-rm-102',
          type: 'info',
          title: 'Routine Check',
          message: 'R.M. 102 nominal.',
          machineId: 'rm-102',
          timestamp: new Date(),
          acknowledged: false,
        },
      ],
    });

    render(<StatusHUD onFocusMachine={onFocusMachine} />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (2 unread)' }));

    // Informational notices keep clean without a spurious focus button.
    expect(
      screen.queryByRole('button', { name: 'Focus machine for Routine Check' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Focus machine for High Bearing Temp' }));
    expect(onFocusMachine).toHaveBeenCalledWith('rm-103');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
