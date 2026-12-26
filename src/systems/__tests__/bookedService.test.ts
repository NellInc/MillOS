import { beforeEach, describe, expect, it } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { sanitizeProposal, type PartnerProposal } from '../../simulation/partnerProposals';
import { quietServiceBooked, useBreakdownStore } from '../../stores/breakdownStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  defaultSavedLogisticsLayout,
  useLogisticsLayoutStore,
} from '../../stores/logisticsLayoutStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { getWearConfig, useProductionStore } from '../../stores/productionStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { MachineType, type MachineData } from '../../types';
import type { TickContext } from '../CentralTickSystem';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';
import { bookUnitServiceForQuiet, plantIsQuiet, unitInService } from '../unitService';

// GP1. Schedule books the next quiet spell and Acknowledge only quietens the
// notice, so the partner's record says what became of the unit. These run the
// real tick and the real stores, with service set to "Ask me".

const tick = (): void =>
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: useGameSimulationStore.getState().gameTime,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0,
    tickCount: 0,
  } satisfies TickContext);
const minute = () => useOperationsCampaignStore.getState().elapsedMinutes;
const runFor = (minutes: number) => {
  const until = minute() + minutes;
  while (minute() < until) tick();
};
const maintenance = () => useBreakdownStore.getState();
const card = (id: string) =>
  usePartnerProposalStore.getState().proposals.find((proposal) => proposal.id === id)!;
const unit = () => useProductionStore.getState().machines[0];
const setWear = (wear: number) =>
  useProductionStore.setState((state) => ({
    machines: state.machines.map((machine) => ({
      ...machine,
      metrics: { ...machine.metrics, wear },
    })),
  }));
const incidents = () =>
  useOperationsCampaignStore
    .getState()
    .incidents.filter((incident) => incident.kind === 'bearing_overheat');

const mill: MachineData = {
  id: 'rm-103',
  name: 'R.M. 103',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'warning',
  metrics: { rpm: 450, temperature: 50, vibration: 1, load: 80, wear: 70, efficiency: 86 },
  lastMaintenance: '2026-11-01',
  nextMaintenance: '2026-11-08',
};

/** The warning raised on the mill, with its card open. */
function raiseWarning(): { proposal: PartnerProposal; alertId: string } {
  maintenance().addPredictiveAlert(
    mill.id,
    mill.name,
    { vibration: 1, temperature: 50, load: 80 },
    600,
    'mechanical'
  );
  tick();
  const proposal = usePartnerProposalStore
    .getState()
    .proposals.find((candidate) => candidate.kind === 'service' && candidate.status === 'open')!;
  return { proposal, alertId: maintenance().predictiveAlerts.at(-1)!.id };
}

/** Everything owed is out of the door, which is what a quiet spell is. */
const goQuiet = () =>
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({
      ...order,
      status: 'fulfilled' as const,
      shippedKg: order.requiredKg,
      completedAtMinute: 1,
    })),
    activeOrderId: null,
  }));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  resetUnifiedTickState();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  maintenance().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.getState().setGameSpeed(STANDARD_GAME_SPEED);
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [mill] });
  usePartnerProposalStore.getState().reset();
  usePartnerProposalStore.getState().setDelegation('service', 'ask');
  useUIStore.setState({ alerts: [] });
  tick();
});

describe('Schedule on a wear warning', () => {
  it('answers the card, starts by itself at the next quiet spell, and the record then says so', () => {
    const { proposal } = raiseWarning();
    expect(plantIsQuiet()).toBe(false);
    expect(bookUnitServiceForQuiet(mill.id)).toBe(true);
    tick();
    expect(card(proposal.id).resolution).toMatchObject({
      optionId: 'service',
      decidedBy: 'operator',
      booked: true,
    });

    // While it waits: the unit runs on, no record is written, nothing is asked again.
    runFor(65);
    expect(unitInService(mill.id)).toBe(false);
    expect(card(proposal.id).comparison).toBeUndefined();
    expect(
      usePartnerProposalStore.getState().proposals.filter((p) => p.kind === 'service')
    ).toHaveLength(1);

    goQuiet();
    tick();
    tick();
    expect(unitInService(mill.id)).toBe(true);
    expect(unit().status).toBe('idle');
    const { resolution } = card(proposal.id);
    expect(resolution).toMatchObject({ optionId: 'service', decidedBy: 'operator', ran: true });
    expect(resolution?.booked).toBeUndefined();

    runFor(getWearConfig(MachineType.ROLLER_MILL).serviceMinutes + 1);
    expect(unitInService(mill.id)).toBe(false);
    expect(unit().metrics.wear).toBeLessThan(70);
    expect(card(proposal.id).comparison).toBeDefined();
    expect(
      useOperationsCampaignStore
        .getState()
        .logbook.find(
          (entry) => entry.relatedId === proposal.id && /^You chose/.test(entry.message)
        )?.message
    ).toMatch(/^You chose Service now for R\.M\. 103/);
  });

  it('a mill that fails while its service waits was not ignored, and the record says it was not serviced', () => {
    const { proposal } = raiseWarning();
    bookUnitServiceForQuiet(mill.id);
    tick();
    setWear(99.999);
    while (!maintenance().getBreakdownForMachine(mill.id)) tick();
    tick();
    expect(incidents()).toHaveLength(0);
    expect(card(proposal.id).resolution).toMatchObject({ optionId: 'service', ran: false });
    expect(card(proposal.id).resolution?.booked).toBeUndefined();
  });

  it('keeps the wait through a save, and reads a save from before it was kept', () => {
    const { proposal } = raiseWarning();
    bookUnitServiceForQuiet(mill.id);
    tick();
    const saved = JSON.parse(JSON.stringify(card(proposal.id)));
    expect(sanitizeProposal(saved)?.resolution?.booked).toBe(true);
    for (const booked of [undefined, 'yes', false])
      expect(
        sanitizeProposal({ ...saved, resolution: { ...saved.resolution, booked } })?.resolution
      ).not.toHaveProperty('booked');
  });

  it('turns a line an older plan listed, which started nothing, into the booking', () => {
    raiseWarning();
    maintenance().scheduleMaintenanceTask({
      machineId: mill.id,
      machineName: mill.name,
      scheduledTime: 10,
      type: 'predictive',
      priority: 'high',
      partsNeeded: ['bearings'],
    });
    expect(quietServiceBooked(maintenance().maintenanceSchedule, mill.id)).toBe(false);
    expect(bookUnitServiceForQuiet(mill.id)).toBe(true);
    expect(quietServiceBooked(maintenance().maintenanceSchedule, mill.id)).toBe(true);
    expect(maintenance().maintenanceSchedule).toHaveLength(1);
    expect(bookUnitServiceForQuiet(mill.id)).toBe(false);
  });
});

describe('Acknowledge on a wear warning', () => {
  it('leaves the prediction and the card open, and a failure then raises the bearing incident', () => {
    const { proposal, alertId } = raiseWarning();
    maintenance().quietPredictiveAlert(alertId);
    tick();
    expect(maintenance().predictiveAlerts.find((alert) => alert.id === alertId)).toMatchObject({
      quieted: true,
      acknowledged: false,
    });
    expect(card(proposal.id).status).toBe('open');

    setWear(99.999);
    while (!maintenance().getBreakdownForMachine(mill.id)) tick();
    tick();
    expect(incidents()).toEqual([
      expect.objectContaining({ affectedMachineId: 'rm-103', origin: 'plant' }),
    ]);
    // Never answered, so never "serviced".
    expect(card(proposal.id)?.resolution).toBeUndefined();
    expect(card(proposal.id)?.status).not.toBe('open');
  });

  it('a prediction closed with nothing done to the unit is not a service', () => {
    const { proposal } = raiseWarning();
    maintenance().acknowledgeMachinePredictiveAlerts(mill.id);
    tick();
    expect(card(proposal.id)?.resolution).toBeUndefined();
    expect(card(proposal.id)?.status).not.toBe('open');
  });
});
