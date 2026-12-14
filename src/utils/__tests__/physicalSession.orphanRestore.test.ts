import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const startup = vi.hoisted(() => ({ ready: false, listeners: new Set<() => void>() }));
vi.mock('../startupReadiness', async (original) => ({
  ...(await original<typeof import('../startupReadiness')>()),
  getStartupSnapshot: () => ({ ready: startup.ready, opened: false }),
  subscribeStartup: (callback: () => void) => {
    startup.listeners.add(callback);
    return () => startup.listeners.delete(callback);
  },
}));
import {
  capturePhysicalSession,
  encodePhysicalSession,
  installPhysicalSession,
  PHYSICAL_SESSION_KEY,
} from '../physicalSession';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
  endReplayClock,
} from '../../simulation/workplaceReplayRuntime';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useProductionStore } from '../../stores/productionStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useUIStore } from '../../stores/uiStore';
import { resetUnifiedTickState } from '../../systems/UnifiedGameTick';
import {
  useLogisticsLayoutStore,
  defaultSavedLogisticsLayout,
} from '../../stores/logisticsLayoutStore';

// The Chronicle saves at once; this record saves up to 5 s later. A reload in
// that gap restores what the Chronicle had already handed back: an incident it
// no longer owns, or its fire stop with no Chronicle fire behind it. The
// restore hands them back again (CLAUDE.md, Chronicle rule 4).
let dispose: (() => void) | undefined;
let removeOwners: (() => void)[] = [];
const resetPlant = () => {
  useMaterialFlowStore.getState().resetMaterialFlow();
  useProductionStore.setState(useProductionStore.getInitialState(), true);
  useOperationsCampaignStore.getState().resetCampaign();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useGameSimulationStore.getState().resetGameState();
  resetUnifiedTickState();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
};
const chronicle = (patch: { owned?: string[]; fire?: boolean }) =>
  useChronicleStore.setState((s) => ({
    chronicle: {
      ...s.chronicle,
      ownedIncidents: (patch.owned ?? []).map((incidentId) => ({
        incidentId,
        kind: 'severe_rain' as never,
        raisedShift: 0,
      })),
      fire: { active: patch.fire ?? false, suppressing: false, resolveAtMinute: null },
    },
  }));
const restoreSaved = () => {
  localStorage.setItem(PHYSICAL_SESSION_KEY, encodePhysicalSession(capturePhysicalSession()));
  resetPlant();
  dispose = installPhysicalSession();
  startup.ready = true;
  startup.listeners.forEach((f) => f());
};
const phaseOf = (id: string) =>
  useOperationsCampaignStore.getState().incidents.find((incident) => incident.id === id)?.phase;

beforeEach(() => {
  resetPlant();
  localStorage.clear();
  startup.ready = false;
  useUIStore.setState({ alerts: [] });
  removeOwners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({}), restore: () => {} })
  );
  useOperationsCampaignStore.getState().initializeCampaign();
  chronicle({});
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  removeOwners.forEach((f) => f());
  endReplayClock();
  vi.restoreAllMocks();
  chronicle({});
  resetPlant();
});

describe('a session saved inside the Chronicle save gap', () => {
  it('resolves a restored incident the Chronicle no longer owns, and keeps an owned one', () => {
    const released = useOperationsCampaignStore.getState().triggerIncident('severe_rain')!;
    const owned = useOperationsCampaignStore.getState().triggerIncident('dust_filter_pressure')!;
    chronicle({ owned: [owned.id] });
    restoreSaved();
    expect(phaseOf(released.id)).toBe('resolved');
    expect(phaseOf(owned.id)).not.toBe('resolved');
  });

  it('releases a restored Chronicle fire stop when the Chronicle fire is out', () => {
    useGameSimulationStore.getState().triggerCrisis('fire', 'high', { source: 'chronicle' });
    restoreSaved();
    expect(useGameSimulationStore.getState().crisisState.active).toBe(false);
  });

  it('keeps the fire stop while the Chronicle fire burns', () => {
    useGameSimulationStore.getState().triggerCrisis('fire', 'high', { source: 'chronicle' });
    chronicle({ fire: true });
    restoreSaved();
    expect(useGameSimulationStore.getState().crisisState.active).toBe(true);
  });
});
