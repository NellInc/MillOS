import { useChronicleStore } from '../stores/chronicleStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';

// Match billedSiteDemandKw without subscribing to the whole simulation.
export function useSiteEnergyFactor() {
  const incident = useOperationsCampaignStore((s) => s.getIncidentEffect().energyMultiplier);
  const wheat = useOperationsCampaignStore(
    (s) => s.getActiveProductionPlan()?.sourceMaterial === 'wheat_grain'
  );
  const chronicle = useChronicleStore((s) => s.getEffect(wheat).energyMultiplier);
  return incident * chronicle;
}
