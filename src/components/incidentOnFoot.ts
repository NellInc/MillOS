import * as THREE from 'three';
import { incidentApproach } from '../constants/incidentPlaces';
import type { Vec3Tuple } from '../constants/siteLayout';
import { incidentTitle } from '../stores/incidentText';
import {
  useOperationsCampaignStore,
  type IncidentKind,
  type OperationalIncident,
} from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { useUIStore } from '../stores/uiStore';
import { dispatchOpenWorkspace } from '../utils/millosNavigation';
import { registerWorldInteractable } from '../utils/worldInteractables';
import { openProposalCard } from './proposalCardFocus';

/** The lamp on its post, and the aim sphere round it, m. */
const BEACON_AIM_HEIGHT = 1.55;
const BEACON_AIM_RADIUS = 0.6;
/** From the marked stand, with a stride to spare. */
const BEACON_REACH = 4;

/** The partner's open card for this incident, whoever raised it; null when it has none. */
export function openIncidentCardId(
  proposals: readonly PartnerProposal[],
  incidentId: string
): string | null {
  const card = proposals.find(
    (proposal) =>
      proposal.status === 'open' &&
      proposal.kind === 'incident' &&
      (proposal as PartnerProposal<'incident'>).facts.incidentId === incidentId
  );
  return card?.id ?? null;
}

/**
 * E (or the phone's button) at a beacon: the incident's own card with its
 * priced answers, or the response workspace a click on the beacon opens when
 * the partner has none waiting. It answers nothing. A captured mouse is handed
 * back first, by the walk's own drag look, so the card can be pressed and the
 * walker keeps their place. False for an incident that is over.
 */
export function openIncidentOnFoot(incidentId: string): boolean {
  const live = useOperationsCampaignStore
    .getState()
    .incidents.some((incident) => incident.id === incidentId && incident.phase !== 'resolved');
  if (!live) return false;
  if (document.pointerLockElement) useUIStore.setState({ fpsDragLook: true });
  const card = openIncidentCardId(usePartnerProposalStore.getState().proposals, incidentId);
  if (card) openProposalCard(card);
  else dispatchOpenWorkspace('overview');
  return true;
}

/**
 * Offer the beacon to a walker while it stands, worded for whether its answer
 * is still wanted (`phase`); the owner registers it again when that changes.
 * Nothing is registered for one nobody can walk to. Allocates once, here;
 * aiming at it allocates nothing.
 */
export function registerIncidentBeacon(
  incident: Pick<OperationalIncident, 'id' | 'title' | 'phase'> & {
    kind: IncidentKind;
    affectedMachineId: string | null;
  },
  position: Vec3Tuple
): (() => void) | undefined {
  if (!incidentApproach(incident.kind, incident.affectedMachineId)) return undefined;
  const { id, kind, title } = incident;
  return registerWorldInteractable({
    id: `incident-beacon-${id}`,
    prompt: incident.phase === 'mitigated' ? 'incidentAnswered' : 'incident',
    // Read as it is aimed at, so it is in the language active then.
    get name() {
      return incidentTitle({ kind, title });
    },
    centre: new THREE.Vector3(position[0], position[1] + BEACON_AIM_HEIGHT, position[2]),
    radius: BEACON_AIM_RADIUS,
    reach: BEACON_REACH,
    activate: () => openIncidentOnFoot(id),
  });
}
