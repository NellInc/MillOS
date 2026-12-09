import { beforeEach, describe, expect, it } from 'vitest';
import { releaseUnheldChronicleFire, resolveOrphanIncidents } from '../incidentRuntime';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';

// The Chronicle resolves every incident it owns before it lets go of it
// (releaseHazards). The plant saves up to 5 s later, so a reload in that gap
// restores the incident open with no owner: neither plant-origin (endPlantIncidents
// skips it) nor owned (restoreIncident has nothing to restore). It must not stay
// open for good (CLAUDE.md, Chronicle rule 4).

const phaseOf = (id: string) =>
  useOperationsCampaignStore.getState().incidents.find((incident) => incident.id === id)?.phase;

const own = (ids: string[]) =>
  useChronicleStore.setState((s) => ({
    chronicle: {
      ...s.chronicle,
      ownedIncidents: ids.map((incidentId) => ({
        incidentId,
        kind: 'severe_rain' as never,
        raisedShift: 0,
      })),
    },
  }));

beforeEach(() => {
  useOperationsCampaignStore.getState().resetCampaign();
  useOperationsCampaignStore.getState().initializeCampaign();
  own([]);
});

describe('incidents nobody owns', () => {
  it('resolves an open Chronicle incident the Chronicle no longer owns', () => {
    const orphan = useOperationsCampaignStore.getState().triggerIncident('severe_rain');
    expect(orphan).toBeTruthy();
    useOperationsCampaignStore.getState().mitigateIncident(orphan!.id);
    // The stuck state: the plant's own exit passes it by.
    useOperationsCampaignStore.getState().endPlantIncidents();
    expect(phaseOf(orphan!.id)).not.toBe('resolved');

    resolveOrphanIncidents();

    expect(phaseOf(orphan!.id)).toBe('resolved');
  });

  it('leaves owned and plant incidents to their own routes', () => {
    const owned = useOperationsCampaignStore.getState().triggerIncident('severe_rain');
    const plant = useOperationsCampaignStore
      .getState()
      .triggerIncident('bearing_overheat', { origin: 'plant' });
    expect(owned && plant).toBeTruthy();
    own([owned!.id]);

    resolveOrphanIncidents();

    expect(phaseOf(owned!.id)).not.toBe('resolved');
    expect(phaseOf(plant!.id)).not.toBe('resolved');
  });
});

// The same save gap for the duct fire: the Chronicle hands the fire back
// (resolve_fire) and saves at once; a reload before the plant's save restores
// the plant's fire stop with no Chronicle fire to suppress, and CLEAR
// EMERGENCY is refused while a crisis is active.
describe('a Chronicle fire stop the Chronicle no longer holds', () => {
  const fireStop = () => {
    useGameSimulationStore.getState().resetGameState();
    useGameSimulationStore.getState().triggerCrisis('fire', 'high', { source: 'chronicle' });
  };
  const chronicleFire = (active: boolean) =>
    useChronicleStore.setState((s) => ({
      chronicle: {
        ...s.chronicle,
        fire: { active, suppressing: false, resolveAtMinute: null },
      },
    }));

  it('is released', () => {
    fireStop();
    chronicleFire(false);
    expect(useGameSimulationStore.getState().crisisState.active).toBe(true);

    releaseUnheldChronicleFire();

    expect(useGameSimulationStore.getState().crisisState.active).toBe(false);
    expect(useGameSimulationStore.getState().emergencyActive).toBe(false);
  });

  it('stays while the Chronicle fire burns', () => {
    fireStop();
    chronicleFire(true);

    releaseUnheldChronicleFire();

    expect(useGameSimulationStore.getState().crisisState.active).toBe(true);
    useGameSimulationStore.getState().resetGameState();
  });
});
