import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OperationsPlayCard } from '../onboarding/PlayableShift';
import { PartnerProposalCards } from '../../PartnerProposalCards';
import { MachineInspector } from '../sidebar/MachineInspector';
import { AchievementsPanel } from '../../game/AchievementsPanel';
import { AchievementTracker } from '../../../hooks/useAchievementTracker';
import { MachineType, type MachineData } from '../../../types';
import { useProductionStore } from '../../../stores/productionStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useMaterialFlowStore, type MachineBuffer } from '../../../stores/materialFlowStore';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { useAchievementsStore } from '../../../stores/achievementsStore';
import { OPERATOR_CONTROL_SOURCE, useQCLabStore } from '../../../stores/qcLabStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import {
  raiseProposals,
  type PartnerProposal,
  type PlantWorld,
} from '../../../simulation/partnerProposals';
import { setLocale } from '../../../i18n';

const makeMachine = (
  id: string,
  name: string,
  type: MachineType,
  wear: number,
  efficiency: number
): MachineData => ({
  id,
  name,
  type,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: wear >= 60 ? 'warning' : 'running',
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 60, wear, efficiency },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});

const buildComparedProposal = (
  id: string,
  decidedBy: 'operator' | 'partner',
  chosenOptionId: string,
  bestOptionId: string
): PartnerProposal => {
  const world: PlantWorld = {
    sessionId: 'session-test',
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
        openWearAlertId: `alert-${id}`,
        brokenDown: false,
        minimumServiceWear: 30,
      },
    ],
  };
  const [raised] = raiseProposals(world, [], () => id);
  return {
    ...raised,
    status: 'resolved',
    resolution: {
      optionId: chosenOptionId,
      decidedBy,
      atMinute: 12,
      applied: true,
    },
    comparison: {
      atMinute: 72,
      chosenOptionId,
      bestOptionId,
      prices: raised.options,
    },
  };
};

describe('Pass 2 gameplay, feedback, and mastery upgrades', () => {
  let savedMachines: MachineData[];
  let savedBuffers: Map<string, MachineBuffer>;
  let savedChronicle: ReturnType<typeof useChronicleStore.getState>['chronicle'];

  beforeEach(() => {
    setLocale('en');
    savedMachines = useProductionStore.getState().machines;
    savedBuffers = useMaterialFlowStore.getState().machineBuffers;
    savedChronicle = useChronicleStore.getState().chronicle;
    useOperationsCampaignStore.getState().resetCampaign();
    usePartnerProposalStore.getState().reset();
    useAchievementsStore.getState().resetAchievements();
    useQCLabStore.getState().resetQCLab();
    useKnowledgeStore.setState({
      completedLessons: new Set(),
      readEntries: new Set(),
    });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: savedMachines });
    useMaterialFlowStore.setState({ machineBuffers: savedBuffers });
    useChronicleStore.setState({ chronicle: savedChronicle });
    usePartnerProposalStore.getState().reset();
    useAchievementsStore.getState().resetAchievements();
    useQCLabStore.getState().resetQCLab();
  });

  it('shows live spec margin on OperationsPlayCard and flags wear pushing quality below spec', () => {
    useProductionStore.setState({
      machines: [
        makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 5, 100),
        makeMachine('sifter-a', 'Plansifter A', MachineType.PLANSIFTER, 5, 100),
        makeMachine('packer-0', 'Packer 1', MachineType.PACKER, 5, 100),
      ],
    });
    render(<OperationsPlayCard />);
    const margin = screen.getByTestId('active-order-spec-margin');
    expect(margin).toHaveTextContent(/Line quality 99\.5 \/ min 95 · Passing/);

    // Heavy wear drops efficiency so line quality falls below the 95 strong-white spec.
    act(() => {
      useProductionStore.setState({
        machines: [
          makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 85, 40),
          makeMachine('sifter-a', 'Plansifter A', MachineType.PLANSIFTER, 80, 45),
          makeMachine('packer-0', 'Packer 1', MachineType.PACKER, 82, 42),
        ],
      });
    });
    expect(screen.getByTestId('active-order-spec-margin')).toHaveTextContent(
      /Below spec.*Worn line/
    );
  });

  it('shows the AI Partner hindsight ledger in AI view, hidden in compact cards mode', () => {
    const p1 = buildComparedProposal('p-1', 'operator', 'run-on', 'run-on');
    const p2 = buildComparedProposal('p-2', 'partner', 'service', 'run-on');
    usePartnerProposalStore.getState().setProposals([p1, p2], 2);

    const { rerender } = render(<PartnerProposalCards show="cards" />);
    expect(screen.queryByTestId('partner-hindsight-ledger')).toBeNull();

    rerender(<PartnerProposalCards show="all" />);
    const ledger = screen.getByTestId('partner-hindsight-ledger');
    expect(ledger).toHaveTextContent('Hindsight record');
    // Two cards are not a score: the record over every shift is PartnerRecord's.
    expect(ledger).not.toHaveTextContent(/matched best \d|1 \/ 2|override/);
    expect(within(ledger).getByText('Matched best')).toBeVisible();
    expect(within(ledger).getByText(/Better: Run on/)).toBeVisible();
  });

  it('surfaces live flow state, quality impact, and milling science note directly in MachineInspector', () => {
    const wornMill = makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 72, 65);
    useProductionStore.setState({ machines: [wornMill] });
    useMaterialFlowStore.setState({
      machineBuffers: new Map([
        [
          wornMill.id,
          {
            machineId: wornMill.id,
            machineType: 'roller_mill',
            inputBuffer: [],
            outputBuffer: [],
            inputCapacity: 100,
            outputCapacity: 100,
            processingRate: 10,
            conversionRatios: [],
            isProcessing: true,
          },
        ],
      ]),
    });

    const opened: string[] = [];
    const listener = (event: Event) =>
      opened.push((event as CustomEvent<{ entryId: string }>).detail.entryId);
    window.addEventListener('millos:open-datalinks', listener);
    try {
      render(<MachineInspector machine={wornMill} />);
      expect(screen.getByTestId('machine-flow-state')).toHaveTextContent('Waiting for material');
      expect(screen.getByTestId('machine-quality-impact')).toHaveTextContent(
        /Line quality .* \(serviced 99\.5\)/
      );
      fireEvent.click(screen.getByText('Why it matters: Break and Reduction'));
      fireEvent.click(screen.getByRole('button', { name: 'Read full entry' }));
      expect(opened).toEqual(['milling-break-reduction']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });

  it('tracks learning & independent-judgement achievements and filters AchievementsPanel by category', () => {
    render(
      <>
        <AchievementTracker />
        <AchievementsPanel onClose={() => undefined} />
      </>
    );

    // Unlock cutaway-explorer (3 lessons), mill-scholar (3 milling reads), batch-detective, independent-judgement.
    act(() => {
      const knowledge = useKnowledgeStore.getState();
      knowledge.recordLessonCompleted('mill');
      knowledge.recordLessonCompleted('silo');
      knowledge.recordLessonCompleted('windmill');
      knowledge.markAsRead('milling-cleaning-tempering');
      knowledge.markAsRead('milling-break-reduction');
      knowledge.markAsRead('milling-purifiers');
      useQCLabStore.getState().completeQCTest({
        batchId: 'batch-1',
        sourceLotIds: ['lot-1'],
        testType: 'initial',
        controlSource: OPERATOR_CONTROL_SOURCE,
        grade: 'A',
        moistureContent: 14.2,
        proteinLevel: 12.5,
        ashContent: 0.52,
        particleSize: 120,
        passed: true,
      });
      usePartnerProposalStore
        .getState()
        .setProposals([buildComparedProposal('p-win', 'operator', 'run-on', 'run-on')], 1);
    });

    const store = useAchievementsStore.getState();
    expect(store.getAchievement('cutaway-explorer')?.unlocked).toBe(true);
    expect(store.getAchievement('mill-scholar')?.unlocked).toBe(true);
    expect(store.getAchievement('batch-detective')?.unlocked).toBe(true);
    expect(store.getAchievement('independent-judgement')?.unlocked).toBe(true);

    const unlockedCount = store.getUnlockedAchievements().filter((a) => a.tracked !== false).length;
    const totalVisible = store.achievements.filter((a) => a.tracked !== false).length;
    expect(unlockedCount).toBeGreaterThanOrEqual(4);
    expect(screen.getByTestId('achievements-tally')).toHaveTextContent(
      `${unlockedCount} / ${totalVisible}`
    );

    // Filter to Learning category: only the 3 learning achievements remain rendered.
    const learningButton = screen.getByRole('button', { name: 'Learning' });
    fireEvent.click(learningButton);
    expect(learningButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Cutaway Explorer')).toBeInTheDocument();
    expect(screen.getByText('Mill Scholar')).toBeInTheDocument();
    expect(screen.getByText('Batch Detective')).toBeInTheDocument();
    expect(screen.queryByText('First Bag')).toBeNull();
  });
});
