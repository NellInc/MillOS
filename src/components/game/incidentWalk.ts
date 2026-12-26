import { useMemo } from 'react';
import { incidentApproach, type IncidentApproach } from '../../constants/incidentPlaces';
import {
  useOperationsCampaignStore,
  type OperationalIncident,
} from '../../stores/operationsCampaignStore';

/**
 * The incident a walk can be directed to: the newest still waiting for an
 * answer, else the newest still open, among those whose beacon can be reached
 * on foot. Null when there is none, so the walk offers no such place.
 */
export function walkableIncident(
  incidents: readonly OperationalIncident[]
): OperationalIncident | null {
  let found: OperationalIncident | null = null;
  for (const incident of incidents) {
    if (incident.phase === 'resolved') continue;
    if (!incidentApproach(incident.kind, incident.affectedMachineId)) continue;
    if (found?.phase === 'raised' && incident.phase !== 'raised') continue;
    found = incident;
  }
  return found;
}

export const useWalkableIncident = (): OperationalIncident | null =>
  useOperationsCampaignStore((state) => walkableIncident(state.incidents));

export function useIncidentApproach(incident: OperationalIncident | null): IncidentApproach | null {
  const kind = incident?.kind;
  const machineId = incident?.affectedMachineId;
  return useMemo(() => (kind ? incidentApproach(kind, machineId) : null), [kind, machineId]);
}
