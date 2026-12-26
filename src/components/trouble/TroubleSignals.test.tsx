import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { findAimedInteractable } from '../../utils/worldInteractables';
import { Vector3 } from 'three';
import { incidentApproach } from '../../constants/incidentPlaces';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useUIStore } from '../../stores/uiStore';
import { signPlace } from './signBoard';
import { clearMachineJolts, machineSway } from './machineSway';

vi.mock('@react-three/fiber', () => ({ useFrame: () => {} }));
const { TroubleSignals } = await import('./TroubleSignals');

const opened = vi.fn();
const board = (kind: string) =>
  document.querySelector(`group[name="operations-signal-${kind}"]`) as HTMLElement | null;

beforeEach(() => {
  // three-fiber tags render as unknown DOM elements here.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  opened.mockClear();
  window.addEventListener('millos:open-operations-workspace', opened);
  useOperationsCampaignStore.getState().resetCampaign();
  useUIStore.setState({ fpsMode: false });
});
afterEach(() => {
  cleanup();
  window.removeEventListener('millos:open-operations-workspace', opened);
  useUIStore.setState({ fpsMode: false });
  vi.restoreAllMocks();
});

describe('the board that takes the place of the glowing post', () => {
  it('stands while an incident lives, opens its response on a click, and goes with it', () => {
    render(<TroubleSignals />);
    expect(document.querySelector('group')).toBeNull();
    let id = '';
    act(() => {
      id = useOperationsCampaignStore
        .getState()
        .triggerIncident('bearing_overheat', { origin: 'plant', machineId: 'rm-103' })!.id;
    });
    const sign = board('bearing_overheat')!;
    expect(sign.getAttribute('position')).toBe(signPlace('bearing_overheat', 'rm-103').join());
    act(() => sign.click());
    expect(opened).toHaveBeenCalledTimes(1);
    const shapes = () => board('bearing_overheat')!.querySelectorAll('mesh').length;
    const raised = shapes();
    act(() => {
      useOperationsCampaignStore.setState((state) => ({
        incidents: state.incidents.map((i) => (i.id === id ? { ...i, phase: 'acknowledged' } : i)),
      }));
    });
    // The answer is a card hung on the board: a shape, not only another colour of lamp.
    expect(shapes()).toBe(raised + 1);
    act(() => {
      useOperationsCampaignStore.setState((state) => ({
        incidents: state.incidents.map((i) => ({ ...i, phase: 'resolved' })),
      }));
    });
    expect(board('bearing_overheat')).toBeNull();
  });

  it.each([
    ['bearing_overheat', 'rm-101'],
    ['bearing_overheat', 'rm-104'],
    ['packaging_shortage', 'packer-1'],
    ['dust_filter_pressure', 'sifter-b'],
    ['control_network_degraded', null],
  ] as const)('%s at %s answers E from the stand the walk leads to', (kind, machineId) => {
    useUIStore.setState({ fpsMode: true });
    render(<TroubleSignals />);
    act(() => {
      useOperationsCampaignStore
        .getState()
        .triggerIncident(kind, machineId ? { origin: 'plant', machineId } : {});
    });
    const [x, y, z] = signPlace(kind, machineId);
    const [sx, sz] = incidentApproach(kind, machineId)!.path.at(-1)!;
    const eye = new Vector3(sx, y + FIRST_PERSON_EYE_HEIGHT, sz);
    const at = new Vector3(x, y + 0.6, z).sub(eye).normalize();
    expect(findAimedInteractable(eye, at)).toMatchObject({ prompt: 'incident' });
  });
});

describe('the casing it shakes', () => {
  it('asks nothing of any machine until trouble does, and nothing once it is switched off', () => {
    const sway = machineSway('rm-102');
    expect([sway.joltX, sway.joltY, sway.joltZ]).toEqual([0, 0, 0]);
    sway.joltX = 0.03;
    expect(machineSway('rm-102').joltX).toBe(0.03);
    clearMachineJolts();
    expect(machineSway('rm-102').joltX).toBe(0);
  });
});
