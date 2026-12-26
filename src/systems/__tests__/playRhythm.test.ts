/**
 * GW3 and IA4: run on until needed, stop after this shift, pause for the
 * partner's questions. Every case runs the real tick at the pace the store
 * holds, as the game's loop does, so a held clock is a tick that does nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { PROPOSAL_KIND_IDS, type PartnerProposal } from '../../simulation/partnerProposals';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import {
  persistedGameSpeed,
  releasePlayerHolds,
  selectClockHolder,
  useGameSimulationStore,
} from '../../stores/gameSimulationStore';
import {
  defaultSavedLogisticsLayout,
  useLogisticsLayoutStore,
} from '../../stores/logisticsLayoutStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { usePlayRhythmStore } from '../../stores/playRhythmStore';
import { useProductionStore } from '../../stores/productionStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
} from '../../utils/physicalSession';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../../simulation/workplaceReplayRuntime';
import { MachineType, type MachineData } from '../../types';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import { setPauseForQuestions, setStopAfterShift, startRunOn } from '../playRhythm';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';

const sim = () => useGameSimulationStore.getState();
const campaign = () => useOperationsCampaignStore.getState();
const rhythm = () => usePlayRhythmStore.getState();
const holder = () => selectClockHolder(sim());

/** The game's loop: each tick runs at the pace the clock has now. */
const tick = (n = 1): void => {
  for (let i = 0; i < n; i++)
    unifiedGameTick({
      deltaSeconds: 0.5,
      gameTime: sim().gameTime,
      gameSpeed: sim().gameSpeed,
      elapsedTime: 0,
      tickCount: i,
    });
};
const open = (kind: PartnerProposal['kind']) =>
  usePartnerProposalStore
    .getState()
    .proposals.find((proposal) => proposal.kind === kind && proposal.status === 'open');

/** Every order delivered, so the partner asks for the next programme on the next tick. */
const askNextProgramme = () => {
  useOperationsCampaignStore.setState({
    orders: campaign().orders.map((order) => ({
      ...order,
      status: 'fulfilled' as const,
      shippedKg: order.requiredKg,
      completedAtMinute: campaign().elapsedMinutes,
    })),
    activeOrderId: null,
  });
};
/** A grain lot at the intake of a chartered mill: its card stays open once booked. */
const askIntake = () => {
  useChronicleStore.getState().sign({ ...DEFAULT_CHARTER, mode: 'sandbox' }, 21);
  useTruckScheduleStore.setState((state) => ({
    truckSchedule: {
      ...state.truckSchedule,
      receiving: { ...state.truckSchedule.receiving, truckDocked: true, transferReady: true },
    },
  }));
};
const mill: MachineData = {
  id: 'rm-101',
  name: 'R.M. 101',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 450, temperature: 40, vibration: 1, load: 60, wear: 5, efficiency: 95 },
  lastMaintenance: '',
  nextMaintenance: '',
};

const reset = () => {
  window.history.replaceState(null, '', '/');
  resetUnifiedTickState();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  sim().resetGameState();
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
  setPauseForQuestions(false);
  setStopAfterShift(false);
  useUIStore.setState({ alerts: [] });
};
beforeEach(() => {
  reset();
  tick();
});
afterEach(reset);

describe('with nothing chosen', () => {
  it('a question, a fault, a delivery and a shift end all leave the clock and the store alone', () => {
    let writes = 0;
    const stop = usePlayRhythmStore.subscribe(() => writes++);
    askNextProgramme();
    useBreakdownStore.getState().triggerBreakdown('rm-101', 'R.M. 101', 'mechanical');
    tick();
    expect(open('programme')).toBeDefined();
    sim().setGameTime(13.99);
    while (campaign().reports.length === 0) tick();
    expect(sim()).toMatchObject({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
    expect(writes).toBe(0);
    stop();
  });
});

describe('Stop after this shift', () => {
  it('holds the clock on the tick that files the report, before the next shift moves, and is off again', () => {
    sim().setGameTime(13.99);
    tick();
    setStopAfterShift(true);
    while (campaign().reports.length === 0) tick();
    expect(sim().gameSpeed).toBe(0);
    expect(holder()).toBe('shiftEnd');
    expect(rhythm().stopAfterShift).toBe(false);
    const { elapsedMinutes, shiftStartedAtMinute, reports } = campaign();
    expect(reports).toHaveLength(1);
    // The next shift has begun and gained nothing.
    expect(elapsedMinutes).toBe(shiftStartedAtMinute);
    tick(50);
    expect(campaign().elapsedMinutes).toBe(elapsedMinutes);
    // P starts it, at the pace before, and the next shift is not stopped.
    expect(releasePlayerHolds()).toBeNull();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
    sim().setGameTime(21.99);
    while (campaign().reports.length === 1) tick();
    expect(holder()).toBeNull();
  });

  it('does not count a report already filed when it is chosen', () => {
    sim().setGameTime(13.99);
    while (campaign().reports.length === 0) tick();
    setStopAfterShift(true);
    tick(5);
    expect(holder()).toBeNull();
    expect(rhythm().stopAfterShift).toBe(true);
  });
});

describe('Run on', () => {
  it('returns to the earlier pace on the tick a question opens', () => {
    sim().choosePace(15);
    // The deliveries are in before Run on begins, so only the question is new.
    askNextProgramme();
    expect(startRunOn()).toBeNull();
    expect(sim().gameSpeed).toBe(120);
    tick();
    expect(open('programme')?.raisedAtMinute).toBe(campaign().elapsedMinutes);
    expect(sim()).toMatchObject({ gameSpeed: 15, clockHolds: [] });
    expect(rhythm().runOnFrom).toBeNull();
  });

  it('returns when a machine faults, an order is delivered or the shift ends', () => {
    useProductionStore.setState({ machines: [mill] });
    startRunOn();
    useBreakdownStore.getState().triggerBreakdown('rm-101', 'R.M. 101', 'mechanical');
    tick();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);

    // The open fault is old news to the next run.
    startRunOn();
    tick(3);
    expect(sim().gameSpeed).toBe(120);
    const [first, ...rest] = campaign().orders;
    useOperationsCampaignStore.setState({
      orders: [
        {
          ...first,
          status: 'fulfilled',
          shippedKg: first.requiredKg,
          completedAtMinute: campaign().elapsedMinutes,
        },
        ...rest,
      ],
    });
    tick();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);

    startRunOn();
    sim().setGameTime(13.98);
    while (campaign().reports.length === 0) tick();
    expect(sim()).toMatchObject({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  });

  it.each([
    ['a chosen pace', () => sim().choosePace(60), 60],
    ['4x, which it already plays at', () => sim().choosePace(120), 120],
  ])('ends with %s, which stands', (_name, act, pace) => {
    startRunOn();
    act();
    expect(rhythm().runOnFrom).toBeNull();
    askNextProgramme();
    tick();
    expect(sim().gameSpeed).toBe(pace);
  });

  it.each([
    ['P', () => sim().holdClock('shortcut')],
    ['a chosen pause', () => sim().choosePace(0)],
    ['the tour', () => sim().holdClock('tour')],
  ])('ends with %s, and play resumes at the pace before it', (_name, hold) => {
    sim().choosePace(60);
    startRunOn();
    hold();
    expect(sim().gameSpeed).toBe(0);
    expect(rhythm().runOnFrom).toBeNull();
    sim().releaseClock('tour');
    releasePlayerHolds();
    expect(sim().gameSpeed).toBe(60);
  });

  it('starts a clock the player paused, and never one a feature holds', () => {
    sim().holdClock('shortcut');
    expect(startRunOn()).toBeNull();
    expect(sim().gameSpeed).toBe(120);
    sim().holdClock('layout');
    expect(startRunOn()).toBe('layout');
    expect(sim().gameSpeed).toBe(0);
    expect(rhythm().runOnFrom).toBeNull();
  });

  it('from 4x returns to standard pace, as 4x would be no return', () => {
    sim().choosePace(120);
    startRunOn();
    askNextProgramme();
    tick();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
  });

  it('is never what a save keeps: a reload comes back at the earlier pace', () => {
    const remove = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
      registerReplayParticipant(id, { capture: () => null, restore: () => undefined })
    );
    try {
      sim().choosePace(60);
      startRunOn();
      expect(persistedGameSpeed(sim())).toBe(60);
      const partialize = useGameSimulationStore.persist.getOptions().partialize!;
      expect(partialize(sim())).toMatchObject({ gameSpeed: 60 });
      const saved = decodePhysicalSession(encodePhysicalSession(capturePhysicalSession()));
      expect(saved.game.gameSpeed).toBe(60);
      expect(sim().gameSpeed).toBe(120);
      // And the saved-clock reset ends it at that pace too.
      sim().clearPersistedState();
      expect(sim().gameSpeed).toBe(60);
      expect(rhythm().runOnFrom).toBeNull();
    } finally {
      remove.forEach((off) => off());
    }
  });
});

describe('Pause for questions', () => {
  beforeEach(() => setPauseForQuestions(true));

  it('holds on the tick a question opens and runs again on the answer', () => {
    askNextProgramme();
    tick();
    const question = open('programme')!;
    expect(holder()).toBe('question');
    tick(400);
    expect(open('programme')?.id).toBe(question.id);
    expect(answerPartnerProposal(question.id, 'hold')).toBe(true);
    expect(sim()).toMatchObject({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  });

  it('runs again once a grain route is booked, though its card stays open', () => {
    askIntake();
    tick();
    const lot = open('intake')!;
    expect(holder()).toBe('question');
    // Every question that opened with it is answered; the lot alone is booked.
    for (const other of usePartnerProposalStore.getState().proposals)
      if (other.status === 'open' && other.id !== lot.id)
        answerPartnerProposal(other.id, other.defaultOptionId);
    expect(holder()).toBe('question');
    expect(answerPartnerProposal(lot.id, lot.defaultOptionId)).toBe(true);
    expect(open('intake')?.id).toBe(lot.id);
    expect(holder()).toBeNull();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
    tick(60);
    expect(open('intake')).toBeUndefined();
    expect(holder()).toBeNull();
  });

  it('runs again when the question is withdrawn, or the partner is told to decide', () => {
    askNextProgramme();
    tick();
    const { proposals, setProposals } = usePartnerProposalStore.getState();
    setProposals(proposals.map((proposal) => ({ ...proposal, status: 'withdrawn' as const })));
    expect(holder()).toBeNull();

    reset();
    setPauseForQuestions(true);
    tick();
    askNextProgramme();
    tick();
    expect(holder()).toBe('question');
    usePartnerProposalStore.getState().setDelegation('programme', 'decide');
    expect(holder()).toBeNull();
  });

  it('lets the player walk past a question with P or a pace, and does not stop for it again', () => {
    askNextProgramme();
    tick();
    const question = open('programme')!;
    expect(releasePlayerHolds()).toBeNull();
    tick(5);
    expect(open('programme')?.id).toBe(question.id);
    expect(holder()).toBeNull();
    sim().holdClock('question');
    expect(sim().choosePace(60)).toBeNull();
    tick(5);
    expect(sim()).toMatchObject({ gameSpeed: 60, clockHolds: [] });
  });

  it('starts nothing a feature has stopped: an answer under the tour leaves the tour its hold', () => {
    askNextProgramme();
    tick();
    sim().holdClock('tour');
    answerPartnerProposal(open('programme')!.id, 'hold');
    expect(sim().gameSpeed).toBe(0);
    expect(sim().clockHolds.map((hold) => hold.holder)).toEqual(['tour']);
    sim().releaseClock('tour');
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
  });

  it('keeps a P pause a P pause when a question under it is answered', () => {
    askNextProgramme();
    tick();
    sim().holdClock('shortcut');
    answerPartnerProposal(open('programme')!.id, 'hold');
    expect(holder()).toBe('shortcut');
  });

  it('does not stop for a question that was open before it was switched on', () => {
    setPauseForQuestions(false);
    askNextProgramme();
    tick();
    setPauseForQuestions(true);
    tick(5);
    expect(open('programme')).toBeDefined();
    expect(holder()).toBeNull();
  });

  it('switched off while it holds, lets the clock go', () => {
    askNextProgramme();
    tick();
    setPauseForQuestions(false);
    expect(sim()).toMatchObject({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  });

  it('with Run on too, resumes at the pace before Run on', () => {
    startRunOn();
    askNextProgramme();
    tick();
    expect(holder()).toBe('question');
    answerPartnerProposal(open('programme')!.id, 'hold');
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
  });

  it('with the shift ending on the same tick, names the question, then the shift, and P leaves both', () => {
    sim().setGameTime(13.999);
    setStopAfterShift(true);
    askNextProgramme();
    tick();
    expect(campaign().reports).toHaveLength(1);
    expect(sim().clockHolds.map((hold) => hold.holder)).toEqual(['shiftEnd', 'question']);
    answerPartnerProposal(open('programme')!.id, 'hold');
    expect(holder()).toBe('shiftEnd');
    expect(releasePlayerHolds()).toBeNull();
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
  });

  it('is off in a benchmark, whatever was saved', () => {
    window.history.replaceState(null, '', '/?benchmark=1');
    setStopAfterShift(true);
    sim().setGameTime(13.999);
    askNextProgramme();
    tick(3);
    expect(holder()).toBeNull();
  });
});

describe('Run on while a handoff decision holds the clock', () => {
  it('is refused and names the handoff, whatever pause the player put over it', () => {
    sim().holdClock('handoff');
    sim().holdClock('shortcut');
    expect(startRunOn()).toBe('handoff');
    expect(rhythm().runOnFrom).toBeNull();
    sim().releaseClock('handoff');
    expect(sim()).toMatchObject({ gameSpeed: STANDARD_GAME_SPEED, clockHolds: [] });
  });
});

describe('what is saved', () => {
  const { partialize, merge } = usePlayRhythmStore.persist.getOptions();
  it('is the question preference alone, and only a real true is read back', () => {
    usePlayRhythmStore.setState({ runOnFrom: 60, stopAfterShift: true, pauseForQuestions: true });
    expect(partialize!(rhythm())).toEqual({ pauseForQuestions: true });
    usePlayRhythmStore.setState({ runOnFrom: null, stopAfterShift: false });
    const off = { runOnFrom: null, stopAfterShift: false, pauseForQuestions: false };
    for (const bad of [undefined, null, 'x', [], { pauseForQuestions: 'yes' }, { runOnFrom: 60 }])
      expect(merge!(bad, off)).toEqual(off);
    expect(merge!({ pauseForQuestions: true, stopAfterShift: true }, off)).toEqual({
      ...off,
      pauseForQuestions: true,
    });
  });
});
