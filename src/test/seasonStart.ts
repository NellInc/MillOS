import { FIRST_ORDER_ID, useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { markStartupReady } from '../utils/startupReadiness';

/**
 * The first calm moment at which the default season may start itself: the game
 * open, the first delivery out at minute 175, the shift turned at 240, the
 * clock running and nothing asked. Call `fulfilFirstDelivery` first.
 */
export function reachSeasonStart(): void {
  markStartupReady();
  usePartnerProposalStore.getState().reset();
  useGameSimulationStore.setState({
    gameSpeed: 30,
    clockHolds: [],
    emergencyActive: false,
    emergencyDrillMode: false,
    preEmergencyMachineStatuses: new Map(),
  });
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) =>
      order.id === FIRST_ORDER_ID ? { ...order, completedAtMinute: 175 } : order
    ),
    shiftStartedAtMinute: 240,
    elapsedMinutes: Math.max(240, state.elapsedMinutes),
  }));
}
