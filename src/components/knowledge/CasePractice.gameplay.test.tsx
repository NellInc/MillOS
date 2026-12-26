/**
 * The two problems that offer a case: an alarm flood in SCADA's review, and a
 * partner's record in which another answer did better. Each opens its case
 * directly, and closing the case puts the player back on the row.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { AlarmManager } from '../../scada/AlarmManager';
import type { AlarmReview } from '../../scada/alarmReview';
import { getTagById } from '../../scada/tagDatabase';
import {
  raiseProposals,
  type PartnerProposal,
  type PlantWorld,
} from '../../simulation/partnerProposals';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { MILLOS_NAV_EVENTS, parseDatalinksDetail } from '../../utils/millosNavigation';
import { PartnerProposalCards } from '../PartnerProposalCards';
import { SCADAPanel } from '../SCADAPanel';
import { casePracticeMessages } from './CasePractice.messages';
import { Datalinks } from './Datalinks';
import { schoolCopy } from './MillSchool.messages';

const desk = vi.hoisted(() => ({ review: undefined as unknown }));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('../../scada', () => ({
  useSCADA: () => ({
    isConnected: true,
    linkUp: true,
    mode: 'simulation',
    tagCount: 0,
    values: new Map(),
    tags: [],
    injectFault: vi.fn(),
    clearAllFaults: vi.fn(),
    activeFaults: [],
    exportToCSV: vi.fn(),
    exportToJSON: vi.fn(),
    getHistory: vi.fn(async () => []),
    writeSetpoint: vi.fn(async () => true),
  }),
  useSCADAAlarms: () => ({
    alarms: [],
    summary: { total: 0, unacknowledged: 0, critical: 0, high: 0 },
    review: desk.review,
    acknowledge: vi.fn(),
    acknowledgeAll: vi.fn(),
    shelve: vi.fn(),
    suppress: vi.fn(),
    takeOutOfService: vi.fn(),
    suppressed: [],
    unsuppress: vi.fn(),
    hasCritical: false,
  }),
  refreshSharedSCADAStatus: vi.fn(),
  getSCADAService: () => ({
    getConnectionConfig: () => ({ type: 'simulation' }),
    getAlarmHistory: vi.fn(async () => []),
    setConnectionConfig: vi.fn(async () => undefined),
  }),
}));

const copy = casePracticeMessages.en;
const button = (name: string) => screen.getByRole('button', { name });

/** A real alarm manager, driven over its limit and back `times` times. */
function reviewAfter(times: number): AlarmReview {
  vi.useFakeTimers();
  try {
    const tag = { ...getTagById('RM101.TT001.PV')!, alarmHi: 90, alarmHiHi: 95, deadband: 2 };
    const manager = new AlarmManager([tag]);
    vi.advanceTimersByTime(5001);
    for (let i = 0; i < times; i++)
      for (const value of [91, 60])
        manager.evaluate({ tagId: tag.id, value, timestamp: Date.now(), quality: 'GOOD' });
    return manager.getAlarmReview();
  } finally {
    vi.useRealTimers();
  }
}

/** The guide on the body, as GameInterface puts it. */
function Guide() {
  const [entry, request] = useState<string | null>(null);
  const [isOpen, show] = useState(false);
  useEffect(() => {
    function launch(e: Event) {
      request(parseDatalinksDetail((e as CustomEvent).detail));
      show(true);
    }
    window.addEventListener(MILLOS_NAV_EVENTS.openDatalinks, launch);
    return () => window.removeEventListener(MILLOS_NAV_EVENTS.openDatalinks, launch);
  }, []);
  return createPortal(
    <Datalinks
      isOpen={isOpen}
      requestedEntryId={entry}
      onRequestedEntryHandled={() => request(null)}
      onClose={() => show(false)}
    />,
    document.body
  );
}

const guide = () => screen.queryByRole('dialog', { name: 'DATALINKS' });

beforeEach(() => {
  setLocale('en');
  useGraphicsStore.getState().setSCADAEnabled(true);
  useOperationsCampaignStore.getState().resetCampaign();
  usePartnerProposalStore.getState().reset();
});
afterEach(() => {
  cleanup();
  setLocale('en');
  usePartnerProposalStore.getState().reset();
});

describe('an alarm flood', () => {
  const alarms = (closeDesk = vi.fn()) => {
    const page = () => (
      <>
        <Guide />
        <SCADAPanel isOpen onClose={closeDesk} />
      </>
    );
    const view = render(page());
    fireEvent.click(screen.getByRole('tab', { name: 'Alarms' }));
    return { closeDesk, redraw: () => view.rerender(page()) };
  };

  it('offers no case until there is a flood', () => {
    desk.review = reviewAfter(10);
    alarms();
    expect(screen.getByText('Alarms in 10 min: 10')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.openFromAlarms })).toBeNull();
  });

  it('opens the noisy control room and returns to the alarms on its own button', async () => {
    desk.review = reviewAfter(11);
    const { closeDesk } = alarms();
    fireEvent.click(button(copy.openFromAlarms));
    expect(screen.getByText(schoolCopy.en.noiseBrief)).toBeVisible();
    fireEvent.click(button(copy.backToAlarms));
    await waitFor(() => expect(guide()).toBeNull());
    expect(screen.getByRole('tab', { name: 'Alarms' })).toHaveAttribute('aria-selected', 'true');
    expect(button(copy.openFromAlarms)).toHaveFocus();
    expect(closeDesk).not.toHaveBeenCalled();
  });

  it('closes the case, not the desk, on Escape, and keeps Tab in the case', async () => {
    desk.review = reviewAfter(11);
    const { closeDesk } = alarms();
    fireEvent.click(button(copy.openFromAlarms));
    const close = guide()!.querySelector<HTMLElement>('button')!;
    close.focus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(guide()).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(guide()).toBeNull());
    expect(closeDesk).not.toHaveBeenCalled();
    expect(button(copy.openFromAlarms)).toHaveFocus();
    // The desk has the keys again.
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(closeDesk).toHaveBeenCalledTimes(1);
  });

  it('returns to the alarms when the flood ended during the case', async () => {
    desk.review = reviewAfter(11);
    const { redraw } = alarms();
    fireEvent.click(button(copy.openFromAlarms));
    desk.review = reviewAfter(3);
    act(redraw);
    fireEvent.click(button(copy.backToAlarms));
    await waitFor(() => expect(guide()).toBeNull());
    expect(screen.queryByRole('button', { name: copy.openFromAlarms })).toBeNull();
    expect(document.getElementById('scada-tab-alarms')).toHaveFocus();
  });
});

describe('a partner’s record', () => {
  const world: PlantWorld = {
    sessionId: 'session-1',
    minute: 10,
    programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
    units: [
      {
        machineId: 'rm-101',
        machineName: 'R.M. 101',
        wear: 64,
        breakdownWear: 90,
        wearPerMinute: 0.04,
        servicePart: 'filters',
        failureParts: ['bearings', 'belts'],
        repairMinutes: 44.5,
        workOrderRatePerHour: 90,
        qualityServiced: 99.5,
        qualityAtFailure: 96.5,
        strictestMinimum: 95,
        openWearAlertId: 'alert-1',
        brokenDown: false,
        minimumServiceWear: 30,
      },
    ],
  };
  const record = (id: string, chosen: string, best: string | null): PartnerProposal => {
    const [raised] = raiseProposals(world, [], () => id);
    return {
      ...raised,
      status: 'resolved',
      resolution: { optionId: chosen, decidedBy: 'partner', atMinute: 12, ran: true },
      comparison: {
        atMinute: 72,
        chosenOptionId: chosen,
        bestOptionId: best,
        prices: raised.options,
      },
    };
  };
  const row = (id: string) => document.querySelector<HTMLElement>(`[data-hindsight-id="${id}"]`)!;

  it('offers the case only where another answer did better, and returns to that row', async () => {
    usePartnerProposalStore
      .getState()
      .setProposals(
        [
          record('matched', 'service', 'service'),
          record('better-1', 'service', 'run-on'),
          record('better-2', 'service', 'run-on'),
          record('unranked', 'service', null),
        ],
        4
      );
    render(
      <>
        <Guide />
        <PartnerProposalCards />
      </>
    );
    expect(row('matched').querySelector('button')).toBeNull();
    expect(row('unranked').querySelector('button')).toBeNull();
    expect(row('better-2').querySelector('button')).toHaveTextContent(copy.openFromRecord);

    fireEvent.click(row('better-1').querySelector('button')!);
    expect(screen.getByText(schoolCopy.en.partnerBrief)).toBeVisible();
    fireEvent.click(button(copy.backToRecord));
    await waitFor(() => expect(guide()).toBeNull());
    expect(row('better-1').querySelector('button')).toHaveFocus();
  });

  it('does not offer it where the player overruled a partner that was right', () => {
    const overruled = record('overruled', 'run-on', 'service');
    expect(overruled.defaultOptionId).toBe('service');
    usePartnerProposalStore.getState().setProposals([overruled], 1);
    render(<PartnerProposalCards />);
    expect(row('overruled')).toBeVisible();
    expect(row('overruled').querySelector('button')).toBeNull();
  });

  it('says it in Portuguese', () => {
    setLocale('pt-BR');
    usePartnerProposalStore.getState().setProposals([record('better', 'service', 'run-on')], 1);
    render(
      <>
        <Guide />
        <PartnerProposalCards />
      </>
    );
    fireEvent.click(button(casePracticeMessages['pt-BR'].openFromRecord));
    expect(screen.getByText(schoolCopy['pt-BR'].partnerBrief)).toBeVisible();
    expect(button(casePracticeMessages['pt-BR'].backToRecord)).toBeVisible();
  });
});
