import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { incidentApproach, incidentPlace } from '../constants/incidentPlaces';
import { setLocale } from '../i18n';
import { useOperationsCampaignStore, type IncidentKind } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { useUIStore } from '../stores/uiStore';
import { FIRST_PERSON_EYE_HEIGHT } from '../utils/cameraNavigation';
import { findAimedInteractable, useAimedInteractableStore } from '../utils/worldInteractables';
import { walkableIncident } from './game/incidentWalk';
import { openIncidentOnFoot, registerIncidentBeacon } from './incidentOnFoot';
import { pendingProposalFocus, takeProposalFocus } from './proposalCardFocus';

const opened = vi.fn();
const onOpen = (event: Event) => opened((event as CustomEvent).detail);
const raise = (kind: IncidentKind, options = {}) =>
  useOperationsCampaignStore.getState().triggerIncident(kind, options)!;
const cardFor = (incidentId: string) =>
  usePartnerProposalStore.setState({
    proposals: [
      {
        id: 'proposal-00007',
        kind: 'incident',
        status: 'open',
        facts: { incidentId },
      } as unknown as PartnerProposal,
    ],
  });
/** Aim from the marked stand at the beacon's lamp, as the walk does. */
function aimFromStand(kind: IncidentKind, machineId: string | null) {
  const [x, y, z] = incidentPlace(kind, machineId);
  const { path } = incidentApproach(kind, machineId)!;
  const [sx, sz] = path[path.length - 1];
  const eye = new Vector3(sx, y + FIRST_PERSON_EYE_HEIGHT, sz);
  const to = new Vector3(x, y + 1.55, z).sub(eye).normalize();
  return findAimedInteractable(eye, to);
}

beforeEach(() => {
  opened.mockClear();
  window.addEventListener('millos:open-operations-workspace', onOpen);
  useOperationsCampaignStore.getState().resetCampaign();
  usePartnerProposalStore.getState().reset();
  useUIStore.setState({ fpsMode: true, fpsDragLook: false });
});
afterEach(() => {
  window.removeEventListener('millos:open-operations-workspace', onOpen);
  const pending = pendingProposalFocus();
  if (pending) takeProposalFocus(pending);
  Reflect.deleteProperty(document, 'pointerLockElement');
  useUIStore.setState({ fpsMode: false, fpsDragLook: false });
  setLocale('en');
});

describe('a beacon met on foot', () => {
  // The plant's own, a Chronicle's (raised with no options) and a recovery
  // challenge's all land in the same incident record.
  it.each([
    ['the plant', { origin: 'plant', machineId: 'rm-103' }],
    ['the Chronicle or a challenge', {}],
  ])('raised by %s: E opens its own card and answers nothing', (_by, options) => {
    const incident = raise('bearing_overheat', options);
    cardFor(incident.id);
    const position = incidentPlace(incident.kind, incident.affectedMachineId);
    const drop = registerIncidentBeacon(incident, position)!;
    const aimed = aimFromStand(incident.kind, incident.affectedMachineId)!;
    expect(aimed).toMatchObject({ prompt: 'incident', id: `incident-beacon-${incident.id}` });
    const before = useOperationsCampaignStore.getState();
    expect(aimed.activate()).toBe(true);
    expect(pendingProposalFocus()).toBe('proposal-00007');
    expect(opened).toHaveBeenLastCalledWith('ai');
    expect(useOperationsCampaignStore.getState()).toBe(before);
    expect(usePartnerProposalStore.getState().proposals[0].status).toBe('open');
    expect(useUIStore.getState().fpsMode).toBe(true);
    drop();
    expect(aimFromStand(incident.kind, incident.affectedMachineId)).toBeNull();
  });

  it('asks for a response until it has one, then offers to follow it up', () => {
    const incident = raise('power_sag');
    const promptIn = (phase: typeof incident.phase) => {
      const drop = registerIncidentBeacon({ ...incident, phase }, incidentPlace('power_sag'))!;
      const { prompt } = aimFromStand('power_sag', null)!;
      drop();
      return prompt;
    };
    expect(promptIn('raised')).toBe('incident');
    expect(promptIn('acknowledged')).toBe('incident');
    expect(promptIn('mitigated')).toBe('incidentAnswered');
  });

  it('opens the response workspace when the partner holds no card for it', () => {
    const incident = raise('power_sag');
    cardFor('another-incident');
    expect(openIncidentOnFoot(incident.id)).toBe(true);
    expect(opened).toHaveBeenCalledExactlyOnceWith('overview');
    expect(pendingProposalFocus()).toBeNull();
  });

  it('hands a captured mouse back without ending the walk', () => {
    const incident = raise('power_sag');
    openIncidentOnFoot(incident.id);
    expect(useUIStore.getState().fpsDragLook).toBe(false);
    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      value: document.body,
    });
    openIncidentOnFoot(incident.id);
    expect(useUIStore.getState()).toMatchObject({ fpsDragLook: true, fpsMode: true });
  });

  it('does nothing for an incident that is over', () => {
    const incident = raise('power_sag');
    useOperationsCampaignStore.setState({ incidents: [{ ...incident, phase: 'resolved' }] });
    expect(openIncidentOnFoot(incident.id)).toBe(false);
    expect(openIncidentOnFoot('gone')).toBe(false);
    expect(opened).not.toHaveBeenCalled();
  });

  it('is named in the language active when it is aimed at', () => {
    const incident = raise('power_sag');
    const drop = registerIncidentBeacon(incident, incidentPlace('power_sag'))!;
    const target = aimFromStand('power_sag', null)!;
    useAimedInteractableStore.getState().setAimed(target);
    const english = useAimedInteractableStore.getState().name;
    setLocale('pt-BR');
    expect(target.name).not.toBe(english);
    drop();
    expect(useAimedInteractableStore.getState().aimedId).toBeNull();
  });

  it('leaves out the one nobody can walk to, from the prompt and the directions', () => {
    const rain = raise('severe_rain');
    expect(registerIncidentBeacon(rain, incidentPlace('severe_rain'))).toBeUndefined();
    expect(walkableIncident([rain])).toBeNull();
  });

  it('directs to the newest still waiting for an answer, else the newest open', () => {
    const base = raise('power_sag');
    const at = (id: string, phase: string) => ({ ...base, id, phase }) as typeof base;
    const pick = (...list: (typeof base)[]) => walkableIncident(list)?.id;
    expect(pick(at('a', 'raised'), at('b', 'acknowledged'))).toBe('a');
    expect(pick(at('a', 'raised'), at('b', 'raised'))).toBe('b');
    expect(pick(at('a', 'acknowledged'), at('b', 'mitigated'))).toBe('b');
    expect(pick(at('a', 'resolved'))).toBeUndefined();
  });
});
