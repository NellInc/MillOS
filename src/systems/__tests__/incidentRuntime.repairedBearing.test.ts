import { beforeEach, describe, expect, it } from 'vitest';
import { endRepairedBearings } from '../incidentRuntime';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';

/*
 * A mill that failed hot kept its sign, and the answer's effect, for two game
 * hours, though its repair takes 30 to 59 minutes. Working if the incident is
 * over with the repair, and never before it.
 */

const campaign = () => useOperationsCampaignStore.getState();
const phaseOf = (id: string) => campaign().incidents.find((incident) => incident.id === id)?.phase;

function answered(machineId: string): string {
  useBreakdownStore.getState().triggerBreakdown(machineId, machineId, 'overheating');
  const incident = campaign().triggerIncident('bearing_overheat', { origin: 'plant', machineId });
  if (!incident) throw new Error('no incident raised');
  campaign().markIncidentEffectApplied(incident.id);
  expect(campaign().respondToIncident(incident.id, 'isolate', 'operator', true)).toBe(true);
  return incident.id;
}

describe('a hot bearing ends with its repair', () => {
  beforeEach(() => {
    useBreakdownStore.getState().resetBreakdownStore();
    campaign().resetCampaign();
    campaign().initializeCampaign();
  });

  it('stands while the mill is down and is over once it is not', () => {
    const id = answered('rm-103');
    endRepairedBearings();
    expect(phaseOf(id)).toBe('mitigated');
    useBreakdownStore.setState({ activeBreakdowns: [] });
    endRepairedBearings();
    expect(phaseOf(id)).toBe('resolved');
  });

  it('waits for an answer', () => {
    const raised = campaign().triggerIncident('bearing_overheat', {
      origin: 'plant',
      machineId: 'rm-102',
    })!;
    endRepairedBearings();
    expect(phaseOf(raised.id)).toBe('raised');
  });

  it('leaves a recovery challenge its own incident', () => {
    const id = answered('rm-104');
    useBreakdownStore.setState({ activeBreakdowns: [] });
    useOperationsCampaignStore.setState({
      activeChallenge: { incidentId: id } as NonNullable<
        ReturnType<typeof campaign>['activeChallenge']
      >,
    });
    endRepairedBearings();
    expect(phaseOf(id)).toBe('mitigated');
  });
});
