/**
 * FH1, IA1, SL1: the partner asked, and nothing on screen said so but a badge.
 * The question now stands on one line until it is answered, one press from its
 * card, with one soft note as it arrives. Raised here through the tick's own
 * step, with the result slot mounted beside it as the interface mounts them.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HudResult } from './HudResult';
import { HudQuestion } from './HudQuestion';
import { watchQuestionOnScreen } from './questionOnScreen';
import { PartnerProposalCards } from '../../PartnerProposalCards';
import { pendingProposalFocus, takeProposalFocus } from '../../proposalCardFocus';
import {
  answerPartnerProposal,
  stepPartnerProposals,
} from '../../../systems/partnerProposalRuntime';
import {
  captureSavedProposals,
  usePartnerProposalStore,
} from '../../../stores/partnerProposalStore';
import { useOperationsCampaignStore as campaign } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useIncidentReplayStore } from '../../../stores/incidentReplayStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useTruckScheduleStore } from '../../../stores/truckScheduleStore';
import { useUIStore } from '../../../stores/uiStore';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';
import {
  PROPOSAL_KIND_IDS,
  resolveProposal,
  type PartnerProposal,
} from '../../../simulation/partnerProposals';
import { proposalRushText } from '../../../simulation/partnerProposalText';
import { audioManager } from '../../../utils/audioManager';
import { MILLOS_NAV_EVENTS } from '../../../utils/millosNavigation';
import { setLocale } from '../../../i18n';

const runtime = vi.hoisted(() => ({ benchmark: false }));
vi.mock('../../../runtime/runtimeMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => runtime.benchmark,
}));
vi.mock('../../../utils/audioManager', () => ({
  audioManager: { muted: false, playCycleBell: vi.fn(), playQuestionTone: vi.fn() },
}));

const inputs = { qualityOf: () => 99, wearPace: () => 0, wearMultiplier: 1, qualityPenalty: 0 };
const lot = {
  deliveryIndex: 7,
  amountKg: 1000,
  supplier: null,
  cropYear: 1,
  cropKind: 'sprouted' as const,
  moisturePct: 14.6,
  proteinPct: 11,
  fallingNumberS: 190,
  siloId: 'silo-2',
  blendSiloId: 'silo-0',
  base: 99.2,
  straightPenalty: 9,
  blendPenalty: 0,
  refusePenalty: 0,
  openMinimums: [95],
  refusalFee: 120,
  shortMinutes: 0,
};

const tone = () => vi.mocked(audioManager.playQuestionTone);
const line = () => screen.queryByTestId('hud-question');
const cards = () => usePartnerProposalStore.getState();
const open = (kind: PartnerProposal['kind']) =>
  cards().proposals.find((proposal) => proposal.kind === kind && proposal.status === 'open')!;
const step = (extra: Partial<Parameters<typeof stepPartnerProposals>[0]> = {}) =>
  act(() => stepPartnerProposals({ ...inputs, ...extra }));
/** Only these kinds ask, so each case is about one card. */
function askOnly(...kinds: PartnerProposal['kind'][]) {
  cards().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    cards().setDelegation(kind, kinds.includes(kind) ? 'ask' : 'decide');
}
const at = (elapsedMinutes: number) => act(() => campaign.setState({ elapsedMinutes }));

/** The first order is in and one programme is still open: the next can be taken early. */
function offerEarlyProgramme() {
  const { orders } = campaign.getState();
  campaign.setState({
    elapsedMinutes: 100,
    orders: orders.slice(1),
    activeOrderId: orders[1].id,
  });
}
const Hud = ({ compact = false, covered = false }) => (
  <>
    <button type="button" data-notification-bell="">
      Bell
    </button>
    <HudResult compact={compact}>
      <HudQuestion covered={covered} />
    </HudResult>
  </>
);

const lockPointer = (element: Element | null) =>
  act(() => {
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: element });
    document.dispatchEvent(new Event('pointerlockchange'));
  });

beforeEach(() => {
  vi.clearAllMocks();
  runtime.benchmark = false;
  audioManager.muted = false;
  setLocale('en');
  useMaterialFlowStore.getState().resetMaterialFlow();
  useTruckScheduleStore.getState().resetTruckSchedule();
  campaign.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  useIncidentReplayStore.setState({ replayMode: false });
  useUIStore.setState({ alerts: [] });
  askOnly('intake', 'commitment');
});
afterEach(() => {
  cleanup();
  setLocale('en');
  useIncidentReplayStore.setState({ replayMode: false });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
  const pending = pendingProposalFocus();
  if (pending) takeProposalFocus(pending);
});

describe('the partner’s waiting question on the HUD', () => {
  it('names an early programme and its minutes, and one press lands on its card', () => {
    const { rerender } = render(<Hud />);
    expect(line()).toBeNull();
    offerEarlyProgramme();
    step();
    const { id, windowMinutes } = open('commitment');
    expect(line()).toHaveTextContent(`Next programme early · ${windowMinutes} min`);
    expect(tone()).toHaveBeenCalledOnce();
    at(100 + windowMinutes - 4.5);
    expect(line()).toHaveTextContent('Next programme early · 5 min');

    const opened: unknown[] = [];
    const heard = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, heard);
    const button = screen.getByRole('button', { name: /Partner proposal: Next programme early/ });
    button.focus();
    fireEvent.click(button);
    window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, heard);
    expect(opened).toEqual(['ai']);
    expect(pendingProposalFocus()).toBe(id);
    // The cards mount as the workspace opens: focus is on the one asked for,
    // and the line stands down for the card that says the same.
    rerender(
      <>
        <Hud />
        <PartnerProposalCards show="cards" />
      </>
    );
    expect(document.activeElement).toBe(screen.getByTestId(`partner-proposal-${id}`));
    expect(line()).toBeNull();
    rerender(<Hud />);
    expect(line()).not.toBeNull();
    // Coming back, closing and reopening are no news: still the one note.
    expect(tone()).toHaveBeenCalledOnce();
  });

  it('the real offer carries its rush order’s customer, product and due time to the card', () => {
    offerEarlyProgramme();
    step();
    const card = open('commitment');
    const rush = proposalRushText(card, 'en');
    expect(rush).toMatch(/^Rush order: .+, .+, due .+ after you take it\.$/);
    expect(proposalRushText(card, 'pt-BR')).toMatch(
      /^Pedido urgente: .+, .+, prazo de .+ após o aceite\.$/
    );
    render(<PartnerProposalCards show="cards" />);
    expect(screen.getByTestId(`partner-proposal-${card.id}`)).toHaveTextContent(rush!);
  });

  it.each(['answer', 'expiry'])('clears on its %s, handing focus to the bell', (how) => {
    render(<Hud />);
    offerEarlyProgramme();
    step();
    const { id, windowMinutes } = open('commitment');
    line()!.focus();
    if (how === 'answer') act(() => void answerPartnerProposal(id, 'wait', 'operator'));
    else {
      at(100 + windowMinutes);
      step();
    }
    expect(line()).toBeNull();
    expect(screen.getByText('Bell')).toHaveFocus();
    expect(tone()).toHaveBeenCalledOnce();
  });

  it('clears once a grain route is booked, though the lot stays open until it clears', () => {
    render(<Hud />);
    step({ arrivedLot: lot });
    expect(line()).toHaveTextContent('Grain intake · Intake in 10 min');
    act(() => void answerPartnerProposal(open('intake').id, 'blend', 'operator'));
    expect(open('intake').bookedIntake?.optionId).toBe('blend');
    expect(line()).toBeNull();
  });

  it('shows the question that closes first, then the next', () => {
    render(<Hud />);
    offerEarlyProgramme();
    step({ arrivedLot: lot });
    expect(open('commitment').windowMinutes).toBeGreaterThan(open('intake').windowMinutes);
    expect(line()).toHaveTextContent('Grain intake');
    act(() => void answerPartnerProposal(open('intake').id, 'blend', 'operator'));
    expect(line()).toHaveTextContent('Next programme early');
  });

  it('muted, the line shows and nothing sounds', () => {
    audioManager.muted = true;
    render(<Hud />);
    offerEarlyProgramme();
    step();
    expect(line()).toHaveTextContent('Next programme early');
    expect(tone()).not.toHaveBeenCalled();
  });

  it('a repeat offer with the same advice shows without a note', () => {
    offerEarlyProgramme();
    step();
    const offered = open('commitment');
    act(() => {
      cards().setProposals([
        resolveProposal({ ...offered, raisedAtMinute: 0 }, 'wait', 'operator', 0, true),
      ]);
      useUIStore.setState({ alerts: [] });
    });
    render(<Hud />);
    step();
    expect(open('commitment').defaultOptionId).toBe(offered.defaultOptionId);
    expect(line()).toHaveTextContent('Next programme early');
    expect(tone()).not.toHaveBeenCalled();
  });

  it('makes no note for a kind the partner decides', () => {
    askOnly();
    render(<Hud />);
    offerEarlyProgramme();
    step();
    expect(useUIStore.getState().alerts.length).toBeGreaterThan(0);
    expect(line()).toBeNull();
    expect(tone()).not.toHaveBeenCalled();
  });

  it('a restored question shows and makes no note: the bell held it before the HUD mounted', () => {
    offerEarlyProgramme();
    step();
    const saved = structuredClone(captureSavedProposals());
    const { alerts } = useUIStore.getState();
    act(() => {
      cards().reset();
      useUIStore.setState({ alerts: [] });
    });
    // The order physicalSession.ts restores in: the bell and the cards, then the interface.
    act(() => {
      useUIStore.setState({ alerts });
      useGameSimulationStore.getState().holdClock('restore');
      cards().restoreSaved(saved);
    });
    render(<Hud />);
    act(() => useGameSimulationStore.getState().releaseClock('restore'));
    expect(line()).toHaveTextContent('Next programme early');
    expect(tone()).not.toHaveBeenCalled();
  });

  it('shows and sounds nothing in a benchmark run or a replay', () => {
    runtime.benchmark = true;
    const { unmount } = render(<Hud />);
    offerEarlyProgramme();
    step();
    expect(open('commitment')).toBeDefined();
    expect(line()).toBeNull();
    unmount();
    runtime.benchmark = false;
    act(() => {
      askOnly('commitment');
      useUIStore.setState({ alerts: [] });
      useIncidentReplayStore.setState({ replayMode: true });
    });
    render(<Hud />);
    step();
    expect(open('commitment')).toBeDefined();
    expect(line()).toBeNull();
    expect(tone()).not.toHaveBeenCalled();
  });

  it('is hidden under a compact sheet and comes back with the screen', () => {
    offerEarlyProgramme();
    step();
    const { rerender } = render(<Hud compact covered />);
    expect(line()).toBeNull();
    rerender(<Hud compact />);
    expect(line()).not.toBeNull();
  });

  it('counts a card only while it is in view', () => {
    let report: (inView: boolean) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          report = (isIntersecting) => callback([{ isIntersecting }]);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      }
    );
    try {
      offerEarlyProgramme();
      step();
      render(
        <>
          <Hud />
          <PartnerProposalCards show="cards" />
        </>
      );
      expect(line()).not.toBeNull();
      act(() => report(true));
      expect(line()).toBeNull();
      act(() => report(false));
      expect(line()).not.toBeNull();
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  // The guide's button holds the first question in view; the second had no line.
  it('names the next question while the first is in view elsewhere, or hidden there', () => {
    offerEarlyProgramme();
    step({ arrivedLot: lot });
    render(<Hud />);
    expect(line()).toHaveTextContent('Grain intake');
    const button = document.createElement('button');
    let seen = true;
    button.checkVisibility = () => seen;
    let stop: () => void = () => undefined;
    act(() => {
      stop = watchQuestionOnScreen(open('intake').id, button);
    });
    expect(line()).toHaveTextContent('Next programme early');
    // An upright phone hides the guide behind a card, where it was: nobody sees it.
    seen = false;
    at(campaign.getState().elapsedMinutes + 1);
    expect(line()).toHaveTextContent('Grain intake');
    act(() => stop());
  });

  it('asks nothing of a routine lot the player left to the partner, nor of a kind since handed over', () => {
    const routine = { ...lot, straightPenalty: 0, fallingNumberS: 320, moisturePct: 12.5 };
    cards().setDelegation('intake', 'grade');
    render(<Hud />);
    step({ arrivedLot: routine });
    expect(open('intake').defaultOptionId).toBe('accept');
    expect(line()).toBeNull();
    offerEarlyProgramme();
    step();
    expect(line()).toHaveTextContent('Next programme early');
    act(() => cards().setDelegation('commitment', 'decide'));
    expect(line()).toBeNull();
  });

  it('shares one column with the result, which still shows at once', () => {
    render(<Hud />);
    offerEarlyProgramme();
    step();
    act(() =>
      useGameSimulationStore.getState().triggerCelebration('order_fulfilled', {
        customer: "Riverside Bakers' Cooperative",
        value: 6000,
        lateMinutes: 0,
      })
    );
    const result = screen.getByTestId('hud-result');
    const column = line()!.parentElement!;
    expect(result.parentElement).toBe(column);
    expect([...column.children]).toEqual([line(), result]);
    expect(column.className).toMatch(/\bflex-col\b/);
  });

  it('is no second live region: the bell notice is the one a reader hears', () => {
    render(<Hud />);
    offerEarlyProgramme();
    step();
    expect(line()!.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    const notice = useUIStore
      .getState()
      .alerts.find((alert) => alert.id === `partner-proposal-${open('commitment').id}`);
    expect(notice?.announce).toBe('polite');
  });
});

describe('with the mouse captured', () => {
  it('names the key instead of offering a button nobody can press', () => {
    offerEarlyProgramme();
    step();
    render(<Hud />);
    expect(line()!.tagName).toBe('BUTTON');
    lockPointer(document.body);
    expect(line()!.tagName).toBe('DIV');
    expect(line()).toHaveTextContent('Press I');
    act(() => setLocale('pt-BR'));
    expect(line()).toHaveTextContent('Próximo programa antecipado');
    expect(line()).toHaveTextContent('Pressione I');
    lockPointer(null);
    expect(line()!.tagName).toBe('BUTTON');
    expect(line()).not.toHaveTextContent('Pressione I');
  });
});
