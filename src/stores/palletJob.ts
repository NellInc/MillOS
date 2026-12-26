import { create } from 'zustand';
import {
  isWorkplaceReplayActive,
  isWorkplaceReplayRestoring,
} from '../simulation/workplaceReplayRuntime';
import { type CargoStationLive } from './forkliftCargoStore';
import { observeHandDelivery } from './handDelivery';
import { useMaterialFlowStore } from './materialFlowStore';

type Job = {
  session: string;
  prediction?: string;
  forklift?: string;
  phase: 'waiting' | 'carrying' | 'delivered' | 'returned';
};
export const usePalletJob = create<{ job?: Job }>(() => ({}));
export function followPallet(choice: { prediction: string } | { forklift: string }) {
  if (isWorkplaceReplayActive()) return;
  usePalletJob.setState({
    job: { ...choice, session: useMaterialFlowStore.getState().sessionId, phase: 'waiting' },
  });
}

// Observe only physical hand-offs. A put-back releases the load at the original
// pickup, not its destination. Never claim the next trip for a completed job.
export function observePallet(entry: CargoStationLive, picked: boolean) {
  if (!picked) observeHandDelivery(entry);
  const { job } = usePalletJob.getState();
  if (
    !job ||
    !entry.pose ||
    job.session !== useMaterialFlowStore.getState().sessionId ||
    isWorkplaceReplayActive() ||
    isWorkplaceReplayRestoring() ||
    (job.forklift && job.forklift !== entry.forkliftId)
  )
    return;
  if (picked && job.phase === 'waiting' && entry.action === 'pickup' && !entry.station.present)
    usePalletJob.setState({ job: { ...job, forklift: entry.forkliftId, phase: 'carrying' } });
  if (!picked && job.phase === 'carrying' && entry.station.present)
    usePalletJob.setState({
      job: { ...job, phase: entry.action === 'pickup' ? 'returned' : 'delivered' },
    });
}
