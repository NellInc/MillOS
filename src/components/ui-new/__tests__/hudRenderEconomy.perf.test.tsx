import React, { Profiler } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatusHUD } from '../hud/StatusHUD';
import { Dock } from '../dock/Dock';
import { OperationsPlayCard } from '../onboarding/PlayableShift';
import { PartnerProposalCards } from '../../PartnerProposalCards';
import { AICommandCenter } from '../../AICommandCenter';
import { VCLDebugPanel } from '../../ui/VCLDebugPanel';
import { VCLDiffPanel } from '../../ui/VCLDiffPanel';
import { KnowledgeEntryCard } from '../../knowledge/KnowledgeEntryCard';
import { StrategicPriorityCards } from '../../ui/StrategicPriorityCards';
import { KNOWLEDGE_ENTRIES } from '../../../stores/knowledgeStore';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { useFPSStore } from '../../FPSMonitor';
import { useUIStore } from '../../../stores/uiStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import {
  clockMinuteOfDay,
  formatClockMinute,
  quantizeElapsedMinute,
  selectClockMinuteOfDay,
} from '../../../utils/timeFormatting';
import { setLocale } from '../../../i18n';

describe('Hot-path UI render economy (Pass 13)', () => {
  const originalMetrics = useProductionStore.getState().metrics;
  const originalGame = useGameSimulationStore.getState();
  const originalSafety = useSafetyStore.getState().safetyMetrics;
  const originalChronicle = useChronicleStore.getState().chronicle;

  beforeEach(() => {
    setLocale('en');
    useOperationsCampaignStore.getState().resetCampaign();
    useGameSimulationStore.setState({ gameTime: 10, gameDay: 0, currentShift: 'morning' });
    useProductionStore.setState({
      metrics: { ...originalMetrics, throughput: 900, quality: 96 },
    });
    useUIStore.setState({ alerts: [], showFPSCounter: false });
    useFPSStore.setState({ fps: 60 });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useOperationsCampaignStore.getState().resetCampaign();
    useGameSimulationStore.setState({
      gameTime: originalGame.gameTime,
      gameDay: originalGame.gameDay,
      currentShift: originalGame.currentShift,
    });
    useProductionStore.setState({ metrics: originalMetrics });
    useSafetyStore.setState({ safetyMetrics: originalSafety });
    usePartnerProposalStore.getState().reset();
    useChronicleStore.setState({ chronicle: originalChronicle });
    useUIStore.setState({ alerts: [], showFPSCounter: false });
  });

  it('quantizes plant clock minutes accurately across midnight and non-finite inputs', () => {
    expect(clockMinuteOfDay(0)).toBe(0);
    expect(clockMinuteOfDay(10.5)).toBe(630);
    expect(clockMinuteOfDay(23.9999)).toBe(1439);
    expect(clockMinuteOfDay(-0.5)).toBe(1410);
    expect(clockMinuteOfDay(Number.NaN, 12)).toBe(720);
    expect(selectClockMinuteOfDay({ gameTime: 16.5 })).toBe(990);
    expect(formatClockMinute(0)).toBe('00:00');
    expect(formatClockMinute(630)).toBe('10:30');
    expect(formatClockMinute(1439)).toBe('23:59');
  });

  it('eliminates sub-minute StatusHUD re-renders across 60 continuous simulation ticks', () => {
    let commits = 0;
    render(
      <Profiler
        id="status-hud"
        onRender={() => {
          commits += 1;
        }}
      >
        <StatusHUD />
      </Profiler>
    );
    const baselineCommits = commits;

    // Simulate 59 sub-minute ticks (10:00:01 .. 10:00:59) with fluctuating
    // throughput, FPS ticks, and sub-minute elapsedMinutes increments.
    act(() => {
      for (let sec = 1; sec <= 59; sec += 1) {
        useGameSimulationStore.setState({ gameTime: 10 + sec / 3600 });
        useProductionStore.setState((s) => ({
          metrics: { ...s.metrics, throughput: 880 + (sec % 25) },
        }));
        useOperationsCampaignStore.setState({ elapsedMinutes: sec / 60 });
        useFPSStore.setState({ fps: 55 + (sec % 6) });
      }
    });

    // Zero wasted commits across 59 sub-minute ticks (before Pass 13: 59+ commits).
    expect(commits - baselineCommits).toBe(0);
    expect(screen.getByText('10:00')).toBeInTheDocument();

    // Crossing the minute boundary (10:01) triggers a single clean commit.
    act(() => {
      useGameSimulationStore.setState({ gameTime: 10 + 60 / 3600 });
    });
    expect(commits - baselineCommits).toBe(1);
    expect(screen.getByText('10:01')).toBeInTheDocument();
  });

  it('isolates FPS updates from StatusHUD layout reflows even when showFPSCounter is enabled', () => {
    useUIStore.setState({ showFPSCounter: true });
    let reflowReads = 0;
    const origScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.dataset.hudMetrics !== undefined) reflowReads += 1;
        return 600;
      },
    });
    try {
      render(<StatusHUD />);
      expect(screen.getByText('60 FPS')).toBeInTheDocument();
      const baselineReflows = reflowReads;

      act(() => {
        useFPSStore.setState({ fps: 48 });
        useFPSStore.setState({ fps: 59 });
      });

      expect(screen.getByText('59 FPS')).toBeInTheDocument();
      // HudFpsBadge updated internally while StatusHUD triggered zero layout reflows.
      expect(reflowReads - baselineReflows).toBe(0);
    } finally {
      if (origScroll) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', origScroll);
      else delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
    }
  });

  it('preserves exact Due-now and overdue deadline boundary transitions', () => {
    const state = useOperationsCampaignStore.getState();
    const active = state.orders.find((order) => order.id === state.activeOrderId)!;
    render(<StatusHUD />);

    act(() => {
      useOperationsCampaignStore.setState({ elapsedMinutes: active.dueAtMinute });
    });
    expect(screen.getByText(/Due now/)).toBeInTheDocument();

    act(() => {
      useOperationsCampaignStore.setState({ elapsedMinutes: active.dueAtMinute + 0.1 });
    });
    expect(screen.getByText(/Overdue by 1m/)).toBeInTheDocument();
  });

  it('quantizes continuous elapsedMinutes while preserving exact integer deadline semantics', () => {
    expect(quantizeElapsedMinute(10)).toBe(10);
    expect(quantizeElapsedMinute(10.01)).toBe(10.5);
    expect(quantizeElapsedMinute(10.99)).toBe(10.5);
    expect(quantizeElapsedMinute(11)).toBe(11);
    expect(Number.isNaN(quantizeElapsedMinute(Number.NaN))).toBe(true);
  });

  it('keeps OperationsPlayCard and PartnerProposalCards quiet across 59 sub-minute ticks', () => {
    usePartnerProposalStore.getState().reset();
    let playCommits = 0;
    let proposalCommits = 0;

    render(
      <>
        <Profiler
          id="operations-play"
          onRender={() => {
            playCommits += 1;
          }}
        >
          <OperationsPlayCard />
        </Profiler>
        <Profiler
          id="partner-proposals"
          onRender={() => {
            proposalCommits += 1;
          }}
        >
          <PartnerProposalCards />
        </Profiler>
      </>
    );

    // Move into the open sub-minute interval (0.01) then tick 58 more times inside (0, 1).
    act(() => {
      useOperationsCampaignStore.setState({ elapsedMinutes: 1 / 60 });
    });
    const basePlay = playCommits;
    const baseProposals = proposalCommits;

    act(() => {
      for (let sec = 2; sec <= 59; sec += 1) {
        useOperationsCampaignStore.setState({ elapsedMinutes: sec / 60 });
      }
    });

    // Zero wasted commits across 58 sub-minute ticks in both heavy cards.
    expect(playCommits - basePlay).toBe(0);
    expect(proposalCommits - baseProposals).toBe(0);
  });

  it('keeps Dock quiet when unrelated Chronicle state mutates without changing actionable count', () => {
    useChronicleStore.setState({ chronicle: originalChronicle });
    let dockCommits = 0;
    render(
      <Profiler
        id="dock"
        onRender={() => {
          dockCommits += 1;
        }}
      >
        <Dock activeMode="overview" onModeChange={() => undefined} />
      </Profiler>
    );
    const baseDock = dockCommits;

    act(() => {
      useChronicleStore.setState((s) => ({
        chronicle: { ...s.chronicle, funds: s.chronicle.funds + 250 },
      }));
      useChronicleStore.setState((s) => ({
        chronicle: { ...s.chronicle, shiftsInEra: s.chronicle.shiftsInEra + 1 },
      }));
    });

    expect(dockCommits - baseDock).toBe(0);
  });

  it('keeps AICommandCenter and hidden VCL panels quiet across machine telemetry and sub-minute ticks (Pass 17)', () => {
    const originalMachines = useProductionStore.getState().machines;
    const originalShowVCL = useAIConfigStore.getState().showVCLDebug;
    useAIConfigStore.setState({ showVCLDebug: false });
    useProductionStore.setState({
      metrics: { ...originalMetrics, efficiency: 91.2, throughput: 900, quality: 96 },
    });

    let aiCommits = 0;
    let vclDebugCommits = 0;
    let vclDiffCommits = 0;
    try {
      render(
        <>
          <Profiler
            id="ai-command-center"
            onRender={() => {
              aiCommits += 1;
            }}
          >
            <AICommandCenter isOpen embedded onClose={() => undefined} />
          </Profiler>
          <Profiler
            id="vcl-debug"
            onRender={() => {
              vclDebugCommits += 1;
            }}
          >
            <VCLDebugPanel />
          </Profiler>
          <Profiler
            id="vcl-diff"
            onRender={() => {
              vclDiffCommits += 1;
            }}
          >
            <VCLDiffPanel />
          </Profiler>
        </>
      );

      const baseAI = aiCommits;
      const baseDebug = vclDebugCommits;
      const baseDiff = vclDiffCommits;

      act(() => {
        for (let step = 1; step <= 20; step += 1) {
          useProductionStore.setState((s) => ({
            machines: s.machines.map((machine) => ({
              ...machine,
              metrics: { ...machine.metrics, wear: machine.metrics.wear + 0.01 },
            })),
            metrics: {
              ...s.metrics,
              throughput: 900 + step * 0.5,
              quality: 96 - step * 0.01,
              efficiency: 91.2 + step * 0.01,
            },
          }));
          useGameSimulationStore.setState({ gameTime: 10 + step / 3600 });
        }
      });

      expect(aiCommits - baseAI).toBe(0);
      expect(vclDebugCommits - baseDebug).toBe(0);
      expect(vclDiffCommits - baseDiff).toBe(0);

      // Crossing a whole-percent efficiency boundary updates AICommandCenter.
      act(() => {
        useProductionStore.setState((s) => ({
          metrics: { ...s.metrics, efficiency: 93.1 },
        }));
      });
      expect(aiCommits - baseAI).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/93%/)).toBeInTheDocument();
    } finally {
      useProductionStore.setState({ machines: originalMachines });
      useAIConfigStore.setState({ showVCLDebug: originalShowVCL });
    }
  });

  it('keeps KnowledgeEntryCard quiet across continuous machine telemetry ticks (Pass 18)', () => {
    const originalMachines = useProductionStore.getState().machines;
    const entry = KNOWLEDGE_ENTRIES[0];
    let articleCommits = 0;

    try {
      render(
        <Profiler
          id="knowledge-entry-card"
          onRender={() => {
            articleCommits += 1;
          }}
        >
          <KnowledgeEntryCard entry={entry} onClose={() => undefined} />
        </Profiler>
      );

      const baseArticle = articleCommits;
      act(() => {
        for (let step = 1; step <= 20; step += 1) {
          useProductionStore.setState((s) => ({
            machines: s.machines.map((machine) => ({
              ...machine,
              metrics: { ...machine.metrics, wear: machine.metrics.wear + 0.02 },
            })),
          }));
        }
      });

      expect(articleCommits - baseArticle).toBe(0);
    } finally {
      useProductionStore.setState({ machines: originalMachines });
    }
  });

  it('keeps StrategicPriorityCards quiet across machine telemetry ticks when focusMachine is set (Pass 19)', () => {
    const originalMachines = useProductionStore.getState().machines;
    const originalStrategic = useAIConfigStore.getState().strategic;
    const targetMachine = originalMachines[0];
    let priorityCommits = 0;

    useAIConfigStore.setState({
      strategic: {
        ...originalStrategic,
        legacyPriorities: ['Stabilise primary break rolls'],
        focusMachine: targetMachine?.id ?? 'rm-101',
      },
    });

    try {
      render(
        <Profiler
          id="strategic-priority-cards"
          onRender={() => {
            priorityCommits += 1;
          }}
        >
          <StrategicPriorityCards />
        </Profiler>
      );

      const baseCommits = priorityCommits;
      act(() => {
        for (let step = 1; step <= 20; step += 1) {
          useProductionStore.setState((s) => ({
            machines: s.machines.map((machine) => ({
              ...machine,
              metrics: { ...machine.metrics, wear: machine.metrics.wear + 0.03 },
            })),
          }));
        }
      });

      expect(priorityCommits - baseCommits).toBe(0);
    } finally {
      useProductionStore.setState({ machines: originalMachines });
      useAIConfigStore.setState({ strategic: originalStrategic });
    }
  });
});
