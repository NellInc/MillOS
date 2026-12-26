import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requestJevAdvice: vi.fn(),
  executeAgentCommand: vi.fn(),
}));
vi.mock('./jevClient', () => ({ requestJevAdvice: mocks.requestJevAdvice }));
vi.mock('../agent/client/executeAgentCommand', () => ({
  executeAgentCommand: mocks.executeAgentCommand,
}));
vi.mock('./webgpuClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./webgpuClient')>()),
  webgpuClient: { isConnected: () => true, onEngineLost: () => () => undefined },
}));

import { useAIConfigStore } from '../stores/aiConfigStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useUIStore } from '../stores/uiStore';
import { answerPartnerProposal, stepPartnerProposals } from '../systems/partnerProposalRuntime';
import { INCIDENT_WINDOW_MINUTES } from '../simulation/incidentProposal';
import { initializeOnDeviceOperator, onDeviceOperatorRecords } from './onDeviceOperator';

// LS4: with lights-out on, the on-device AI acknowledged and mitigated an
// incident two seconds after the partner asked the player about it. The card
// closed itself and the record said the player had decided.
// Working if an asked card stays open its whole window, the record names who
// answered, and a Chronicle incident is still dealt with once the card closes.

const campaign = () => useOperationsCampaignStore.getState();
const incident = (id: string) => campaign().incidents.find((i) => i.id === id)!;
const card = () => usePartnerProposalStore.getState().proposals.find((p) => p.kind === 'incident');
const tick = (minutes = 0.25) => {
  useOperationsCampaignStore.setState({ elapsedMinutes: campaign().elapsedMinutes + minutes });
  stepPartnerProposals({
    qualityOf: () => 99,
    wearPace: () => 0,
    wearMultiplier: 1,
    qualityPenalty: 0,
  });
};
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
/** Ten seconds of play at the usual pace: five plant minutes. */
const tenSeconds = async () => {
  for (let i = 0; i < 20; i++) {
    tick();
    await settle();
  }
};

describe('the on-device operator and a card that asks the player', () => {
  let release: () => void;
  const chronicle = useChronicleStore.getState().chronicle;

  beforeEach(() => {
    useMaterialFlowStore.getState().resetMaterialFlow();
    campaign().resetCampaign();
    usePartnerProposalStore.getState().reset();
    useUIStore.setState({ alerts: [] });
    useAIConfigStore.setState({ lightsOut: true, webgpuModelReady: true });
    mocks.requestJevAdvice
      .mockReset()
      .mockResolvedValue({ queue: 'Logistics coordination', receivedAt: 0 });
    // The real command's effect on the campaign, without the agent kernel.
    mocks.executeAgentCommand
      .mockReset()
      .mockImplementation(async ({ capabilityId, targetUri }: Record<string, string>) => {
        const id = targetUri.replace('millos://incident/', '');
        if (capabilityId === 'incident.acknowledge') campaign().acknowledgeIncident(id, 'agent');
        else campaign().mitigateIncident(id, 'agent');
        return {
          receipt: { status: 'committed', problems: [] },
          preview: { status: 'ready' },
        };
      });
    release = initializeOnDeviceOperator();
  });
  afterEach(() => {
    release();
    useAIConfigStore.setState({ webgpuModelReady: false });
    useChronicleStore.setState({ chronicle });
    usePartnerProposalStore.getState().reset();
    campaign().resetCampaign();
  });

  const chronicleIncident = () => {
    const raised = campaign().triggerIncident('delayed_truck')!;
    useChronicleStore.setState({
      chronicle: {
        ...chronicle,
        ownedIncidents: [{ incidentId: raised.id, kind: 'delayed_truck', raisedShift: 0 }],
      },
    });
    return raised.id;
  };

  it('leaves a delayed truck to the player while its card is open', async () => {
    usePartnerProposalStore.getState().setDelegation('incident', 'ask');
    const { id } = campaign().triggerIncident('delayed_truck', { origin: 'plant' })!;
    // Before the tick that files the card, too.
    await settle();
    expect(mocks.requestJevAdvice).not.toHaveBeenCalled();
    await tenSeconds();
    expect(card()).toMatchObject({ status: 'open' });
    expect(incident(id).phase).toBe('raised');
    expect(mocks.requestJevAdvice).not.toHaveBeenCalled();

    // Left alone, its window closes on the partner's choice, and the record
    // says the partner decided.
    tick(INCIDENT_WINDOW_MINUTES);
    await settle();
    expect(card()).toMatchObject({ status: 'resolved', resolution: { decidedBy: 'partner' } });
  });

  it('records the player only when the player answered', async () => {
    usePartnerProposalStore.getState().setDelegation('incident', 'ask');
    campaign().triggerIncident('delayed_truck', { origin: 'plant' });
    await tenSeconds();
    const open = card()!;
    expect(answerPartnerProposal(open.id, open.options[0].id)).toBeTruthy();
    expect(card()).toMatchObject({ status: 'resolved', resolution: { decidedBy: 'operator' } });
  });

  it('deals with a Chronicle incident once its card has closed', async () => {
    usePartnerProposalStore.getState().setDelegation('incident', 'ask');
    const id = chronicleIncident();
    await tenSeconds();
    expect(card()).toMatchObject({ status: 'open' });
    expect(incident(id).phase).toBe('raised');

    tick(INCIDENT_WINDOW_MINUTES);
    await settle();
    expect(card()).toMatchObject({ status: 'resolved', resolution: { decidedBy: 'partner' } });
    expect(incident(id).phase).toBe('mitigated');
    expect(onDeviceOperatorRecords().at(-1)).toMatchObject({ incidentId: id, outcome: 'handled' });
  });

  it('does not wait where the partner decides', async () => {
    usePartnerProposalStore.getState().setDelegation('incident', 'decide');
    const id = chronicleIncident();
    tick();
    await settle();
    expect(incident(id).phase).toBe('mitigated');
    expect(card()?.resolution?.decidedBy).not.toBe('operator');
  });

  it('does not strand an incident whose card never comes', async () => {
    usePartnerProposalStore.getState().setDelegation('incident', 'ask');
    const { id } = campaign().triggerIncident('delayed_truck', { origin: 'plant' })!;
    await settle();
    expect(incident(id).phase).toBe('raised');
    useOperationsCampaignStore.setState({ elapsedMinutes: campaign().elapsedMinutes + 6 });
    await settle();
    expect(incident(id).phase).toBe('mitigated');
  });

  it('drops a route that comes back after the card was filed', async () => {
    let route!: (advice: { queue: string; receivedAt: number }) => void;
    mocks.requestJevAdvice.mockImplementation(() => new Promise((resolve) => (route = resolve)));
    const id = chronicleIncident();
    await settle();
    expect(mocks.requestJevAdvice).toHaveBeenCalledTimes(1);
    // The player switches incidents to "Ask me" while the model is thinking.
    usePartnerProposalStore.getState().setDelegation('incident', 'ask');
    tick();
    expect(card()).toMatchObject({ status: 'open' });
    route({ queue: 'Logistics coordination', receivedAt: 0 });
    await settle();
    expect(incident(id).phase).toBe('raised');
    expect(card()).toMatchObject({ status: 'open' });
  });
});
