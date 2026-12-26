import { readFileSync } from 'node:fs';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import { useWorkplaceAutoplay } from '../../../simulation/workplaceAutoplay';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useUIStore } from '../../../stores/uiStore';
import { useAnnouncementsStore } from '../../../stores/announcementsStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import type { PartnerProposal } from '../../../simulation/partnerProposals';
import {
  getStartupSnapshot,
  markStartupPrepared,
  openPreparedStartup,
} from '../../../utils/startupReadiness';
import { fulfilFirstDelivery } from '../../../test/firstDelivery';
import { WorkplaceAutoplayStatus } from './WorkplaceParticipation';

const viewport = { width: window.innerWidth, height: window.innerHeight };
function resize(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  act(() => void window.dispatchEvent(new Event('resize')));
}
const running = () => useWorkplaceAutoplay.getState().running;
const wait = (ms = 5000) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
/** The shift turns at minute 240, after the first delivery at 175. */
const turnShift = () =>
  act(() =>
    useOperationsCampaignStore.setState({ shiftStartedAtMinute: 240, elapsedMinutes: 240 })
  );

beforeEach(() => {
  useWorkplaceAutoplay.getState().pause();
  useWorkplaceAutoplay.setState({ manual: false, resumeProfile: null });
  useUIStore.setState(useUIStore.getInitialState(), true);
  useUIStore.setState({ hasSeenIntro: true, journeyVisible: false });
  useAnnouncementsStore.getState().setContext({ onboarding: false });
  usePartnerProposalStore.getState().reset();
  useGameSimulationStore.setState({
    gameSpeed: 30,
    clockHolds: [],
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  useWorkplaceStore.setState({ workplace: createWorkplace(), participationMode: 'solo' });
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
  fulfilFirstDelivery();
  useOperationsCampaignStore.setState((state) => ({
    elapsedMinutes: 176,
    orders: state.orders.map((order) =>
      order.id === 'order-001' ? { ...order, completedAtMinute: 175 } : order
    ),
  }));
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => useWorkplaceAutoplay.getState().pause());
  vi.useRealTimers();
  resize(viewport.width, viewport.height);
});

// First in the file: the start-up record cannot be closed again once opened.
it('waits for the game to be open, and never for a frame rate', () => {
  turnShift();
  render(<WorkplaceAutoplayStatus />);
  wait();
  expect(running()).toBe(false);
  // A slow machine: the loaded world is opened, and the smooth 45-frame
  // signal never comes.
  markStartupPrepared(true, () => true, true);
  expect(openPreparedStartup()).toBe(true);
  expect(getStartupSnapshot()).toMatchObject({ opened: true, ready: false });
  expect(document.documentElement.dataset.millosStartupReady).toBeUndefined();
  wait(1000);
  expect(running()).toBe(true);
});

it('starts at the shift boundary after the first delivery, not a second after it', () => {
  render(<WorkplaceAutoplayStatus />);
  wait(30_000);
  expect(running()).toBe(false);
  turnShift();
  wait(1000);
  expect(running()).toBe(true);
});

it('waits out a walk, a pause and an open question for the next calm moment', () => {
  useUIStore.setState({ fpsMode: true });
  render(<WorkplaceAutoplayStatus />);
  turnShift();
  wait();
  expect(running()).toBe(false);
  act(() => {
    useGameSimulationStore.getState().holdClock('shortcut');
    useUIStore.setState({ fpsMode: false });
  });
  wait();
  expect(running()).toBe(false);
  act(() => {
    // Only what openQuestions reads: whether it stands open, and until when.
    const question = { id: 'q', status: 'open', raisedAtMinute: 240, windowMinutes: 60 };
    usePartnerProposalStore.setState({ proposals: [question as unknown as PartnerProposal] });
    useGameSimulationStore.getState().releaseClock('shortcut');
    useGameSimulationStore.getState().setGameSpeed(30);
  });
  wait();
  expect(running()).toBe(false);
  act(() => usePartnerProposalStore.setState({ proposals: [] }));
  wait(1000);
  expect(running()).toBe(true);
  // Going for a walk later takes nothing back.
  act(() => useUIStore.setState({ fpsMode: true }));
  wait();
  expect(running()).toBe(true);
});

it('still counts a shift boundary once the first order has left the book', () => {
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.filter((order) => order.id !== 'order-001'),
  }));
  render(<WorkplaceAutoplayStatus />);
  wait(1000);
  expect(running()).toBe(true);
});

// SC2: the map's lowest row starts the Meadow shift, and the season's button
// lay on it. jsdom lays nothing out, so this reads both boxes from their classes.
it.each([
  [1366, 768],
  [1920, 1080],
])('stands clear of the open walking map and the guide cards at %i by %i', (width, height) => {
  resize(width, height);
  turnShift();
  render(<WorkplaceAutoplayStatus />);
  wait(1000);
  act(() => useUIStore.setState({ fpsMode: true, showMiniMap: true }));
  const notice = screen.getByRole('complementary', { name: 'Fictional demo running' });
  const map = /'left-4 bottom-24 w-\[(clamp\([^\]]+\))\]'/.exec(
    readFileSync('src/components/game/MiniMap.tsx', 'utf8')
  );
  // The map starts 1rem in and is this wide; the notice starts 0.75rem past it.
  expect(map).not.toBeNull();
  expect(notice.className).toContain(`left-[calc(1.75rem+${map![1]})]`);
  expect(notice.className).toContain('bottom-24');
  // One 44 px control and no panel: its top is 140 px up, under the tour card (184 px).
  expect(notice.className).not.toContain('p-3');
  expect(screen.getAllByRole('button')).toHaveLength(1);
  // The walker's E prompt sits min(24vh, 13rem) below the centre, about 36 px tall.
  const promptFoot = height / 2 + Math.min(0.24 * height, 208) + 36;
  expect(height - 140).toBeGreaterThan(promptFoot);
  // With the map shut the corner is free again.
  act(() => useUIStore.setState({ showMiniMap: false }));
  expect(notice.className).toContain('left-3');
});
