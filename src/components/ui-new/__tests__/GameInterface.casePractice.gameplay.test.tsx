/**
 * A case asked for from inside a phone sheet, or from a desk on foot. Both make
 * the game interface inert or hidden, so the guide stands on the page's body
 * and closing it returns to what is still open underneath.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameInterface } from '../GameInterface';
import { closeWalkSubject, useRoomConsole } from '../../../hooks/useWalkLesson';
import { setLocale } from '../../../i18n';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { useUIStore } from '../../../stores/uiStore';
import { CasePractice } from '../../knowledge/CasePractice';
import { casePracticeMessages } from '../../knowledge/CasePractice.messages';
import { schoolCopy } from '../../knowledge/MillSchool.messages';

vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('../../../hooks/useMobileDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/useMobileDetection')>()),
  useMobileDetection: () => ({ isCompactLayout: true, isMobile: true, isTouchDevice: true }),
}));
vi.mock('../dock/Dock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../dock/Dock')>()),
  Dock: () => null,
}));
vi.mock('../sidebar/ContextSidebar', () => ({ ContextSidebar: () => null }));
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
vi.mock('../../knowledge', async () => ({
  Datalinks: (await import('../../knowledge/Datalinks')).Datalinks,
  AINarration: () => null,
  UnlockNotificationContainer: () => null,
}));
vi.mock('../../../hooks/useKnowledgeIntegration', () => ({
  useKnowledgeIntegration: () => ({ triggerNarration: vi.fn() }),
}));
vi.mock('../MillOSMusicPlayer', () => ({ MillOSMusicPlayer: () => null }));
vi.mock('../../chronicle/ChronicleEventHost', () => ({ ChronicleEventHost: () => null }));

const copy = casePracticeMessages.en;
const guide = () => screen.queryByRole('dialog', { name: 'DATALINKS' });

beforeEach(() => {
  setLocale('en');
  useUIStore.setState({ alerts: [], hasSeenIntro: true, journeyVisible: false, fpsMode: false });
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
});
afterEach(() => {
  cleanup();
  closeWalkSubject('controlRoom');
  useMobileControlStore.setState({ mobilePanelVisible: false, mobilePanelContent: null });
});

function renderGame(place: 'alarms' | 'record') {
  render(
    <>
      <GameInterface
        productionSpeed={0.8}
        setProductionSpeed={vi.fn()}
        showZones={false}
        setShowZones={vi.fn()}
        selectedMachine={null}
        onCloseSelection={vi.fn()}
      />
      <CasePractice place={place} row="7" />
    </>
  );
}

it('opens a case over a phone sheet and closes back onto it', async () => {
  useMobileControlStore.getState().openMobilePanel('ai');
  renderGame('record');
  const root = screen.getByTestId('game-interface');
  expect(root).toHaveAttribute('inert');
  fireEvent.click(screen.getByRole('button', { name: copy.openFromRecord }));
  expect(screen.getByText(schoolCopy.en.partnerBrief)).toBeVisible();
  expect(root).not.toContainElement(guide());
  fireEvent.click(screen.getByRole('button', { name: copy.backToRecord }));
  await waitFor(() => expect(guide()).toBeNull());
  expect(useMobileControlStore.getState().mobilePanelContent).toBe('ai');
  expect(screen.getByRole('button', { name: copy.openFromRecord })).toHaveFocus();
});

it('opens a case over the control-room desk, whose host is hidden', () => {
  renderGame('alarms');
  act(() => useRoomConsole.setState({ open: true }));
  expect(screen.getByTestId('game-interface')).toHaveAttribute('hidden');
  fireEvent.click(screen.getByRole('button', { name: copy.openFromAlarms }));
  expect(screen.getByText(schoolCopy.en.noiseBrief)).toBeVisible();
});
