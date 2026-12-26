import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useWorkplaceStore, workplaceHoldsNow } from '../stores/workplaceStore';
import type { WorkplaceHolds } from '../simulation/workplaceHolds';

/** One of the workplace's holds (workplaceHolds), following the season and the order book. */
export function useWorkplaceHold<K extends keyof WorkplaceHolds>(kind: K): WorkplaceHolds[K] {
  const read = () => workplaceHoldsNow()[kind];
  useOperationsCampaignStore(read);
  return useWorkplaceStore(read);
}
