import { useAchievementsStore } from '../stores/achievementsStore';
import { useAnnouncementsStore } from '../stores/announcementsStore';
import { useBreakdownStore } from '../stores/breakdownStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useKnowledgeStore } from '../stores/knowledgeStore';
import { useKeptChroniclesStore } from '../stores/keptChroniclesStore';
import { useLogisticsLayoutStore } from '../stores/logisticsLayoutStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { usePlayRhythmStore } from '../stores/playRhythmStore';
import { useProductionStore } from '../stores/productionStore';
import { useQCLabStore } from '../stores/qcLabStore';
import { useSafetyStore } from '../stores/safetyStore';
import { checkpointWaitingRecords } from '../stores/storage';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import { onPlantRollback } from './plantStep';

// Store actions replace the state they change. Retaining the previous roots
// keeps even a long shift constant-cost: no cloning stock, reports or history.
function remember<T>(store: { getState(): T; setState(state: T, replace: true): void }) {
  const previous = store.getState();
  onPlantRollback(() => {
    if (store.getState() !== previous) store.setState(previous, true);
  });
}

export function checkpointPlant() {
  // Undo in reverse order. Restore the clock *after* owners that derive holds,
  // and the pending saves after persist middleware has observed the rollback.
  onPlantRollback(checkpointWaitingRecords());
  remember(useGameSimulationStore);
  // The mounted achievement tracker interprets a campaign clock moving
  // backwards as a reset. Restore its outstanding credit after its sources.
  remember(useAchievementsStore);
  remember(useProductionStore);
  remember(useUIStore);
  remember(useAnnouncementsStore);
  remember(useMaterialFlowStore);
  onPlantRollback(useMaterialFlowStore.getState().checkpointFlowWindows());
  remember(useTruckScheduleStore);
  remember(useBreakdownStore);
  remember(useQCLabStore);
  remember(useOperationsCampaignStore);
  remember(useLogisticsLayoutStore);
  remember(usePartnerProposalStore);
  remember(useSafetyStore);
  remember(useKnowledgeStore);
  remember(useKeptChroniclesStore);
  remember(useChronicleStore);
  remember(usePlayRhythmStore);
  remember(useWorkplaceStore);
}
