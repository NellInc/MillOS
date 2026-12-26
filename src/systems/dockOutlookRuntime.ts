/**
 * The dock's outlook on the live plant (simulation/dockOutlook.ts), worked out
 * once for every surface that shows it: when the orders, the truck or the line
 * change and once a game minute, never per frame. Benchmarks and replays show
 * nothing.
 */
import { programmeRisk, truckLeavesInMinutes, type DockRisk } from '../simulation/dockOutlook';
import { toSimulationMinutes } from '../simulation/simulationClock';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useProductionStore } from '../stores/productionStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { dockState } from './partnerProposalRuntime';

/** What the last outlook was worked out from, and what it said. */
let read: { minute: number; owedKg: number; due: number; phase: string; rate: number } | null =
  null;
let outlook: DockRisk | null = null;

/** The open order forecast to leave late, or null. The same object until it changes. */
export function programmeRiskNow(): DockRisk | null {
  if (isBenchmarkRuntime() || isWorkplaceReplayActive()) return null;
  const campaign = useOperationsCampaignStore.getState();
  const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
  const rate = useProductionStore.getState().productionSpeed;
  const minute = Math.floor(campaign.elapsedMinutes);
  const phase = shipping.lifecyclePhase;
  let owedKg = 0;
  let due = 0;
  for (const order of campaign.orders) {
    if (order.status === 'fulfilled' || order.status === 'cancelled') continue;
    owedKg += order.requiredKg - order.shippedKg;
    due += order.dueAtMinute;
  }
  if (
    read !== null &&
    read.minute === minute &&
    read.owedKg === owedKg &&
    read.due === due &&
    read.phase === phase &&
    read.rate === rate
  )
    return outlook;
  read = { minute, owedKg, due, phase, rate };
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  const dock = dockState(undefined);
  const next = programmeRisk(
    campaign.orders.filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled'),
    {
      ...dock,
      // A line set to a standstill packs nothing, so no truck would ever leave and no
      // order would read as late. The dock alone is read then: how late an order is
      // even if the line starts again at once.
      lineKgPerMinute: dock.lineKgPerMinute || undefined,
      nextTruckInMinutes: truckLeavesInMinutes(
        shipping,
        toSimulationMinutes({ day: gameDay, hour: gameTime })
      ),
    },
    campaign.elapsedMinutes,
    // A truck away has nothing aboard; the last load's reading stays until the next.
    shipping.truckActive && phase !== 'approaching' ? campaign.execution.dispatchLoad : null,
    outlook?.orderId ?? null
  );
  if (next?.orderId !== outlook?.orderId || next?.lateMinutes !== outlook?.lateMinutes)
    outlook = next;
  return outlook;
}

/** The outlook for a component; it renders again only when the outlook changes. */
export const useProgrammeRisk = (): DockRisk | null => useOperationsCampaignStore(programmeRiskNow);
