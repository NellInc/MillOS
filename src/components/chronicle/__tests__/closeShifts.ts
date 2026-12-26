/** Closes shifts on the real Chronicle store, for tests that need a whole chronicle. */
import type { ShiftCampaignReport } from '../../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { fileEndedChronicle } from '../../../stores/keptChroniclesStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';

function report(index: number, dispatchedKg: number): ShiftCampaignReport {
  return {
    id: `ending-report-${index}`,
    shiftKey: `day-1-${index}`,
    shiftLabel: 'Morning',
    startedAtMinute: (index - 1) * 480,
    endedAtMinute: index * 480,
    metrics: {
      revenue: 4000,
      energyCost: 100,
      automationCost: 0,
      wasteCost: 0,
      maintenanceCost: 0,
      demurrageCost: 0,
      latePenalties: 0,
      dispatchedKg,
      qualityFailureKg: 0,
      incidentsResolved: 0,
      automaticActions: 0,
      commitmentMinutes: 0,
    },
    completedOrderIds: [],
    openRisks: [],
    grade: 'A',
    summary: '',
  };
}

/** Close shifts `from` to `to` (1-based) through the store's own tick entry. */
export function closeShifts(from: number, to: number, dispatchedKg = 3000): void {
  for (let index = from; index <= to; index++) {
    useOperationsCampaignStore.setState((s) => ({
      reports: [...s.reports, report(index, dispatchedKg)].slice(-12),
      elapsedMinutes: index * 480,
    }));
    useChronicleStore.getState().observe(false);
  }
}

/** What a reload leaves: the saved slice, read back over a fresh store. */
export function reloadChronicle(edit: (saved: Record<string, unknown>) => void = () => {}): void {
  const { partialize, merge } = useChronicleStore.persist.getOptions();
  const saved = JSON.parse(JSON.stringify(partialize!(useChronicleStore.getState())));
  edit(saved);
  useChronicleStore.setState(
    merge!(saved, useChronicleStore.getInitialState()) as ReturnType<
      typeof useChronicleStore.getState
    >,
    true
  );
  fileEndedChronicle(useChronicleStore.getState().chronicle);
}
