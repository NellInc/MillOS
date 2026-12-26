import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { drivenLogisticsRoute } from '../../../simulation/logisticsRuntime';
import { useForkliftDriveStore } from '../../../stores/forkliftDriveStore';
import { galleryLift } from '../../../stores/galleryLift';
import { useLogisticsLayoutStore } from '../../../stores/logisticsLayoutStore';
import { useSpeedZoneDraft } from '../../../stores/speedZoneDraft';
import { useUIStore } from '../../../stores/uiStore';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../../utils/firstPersonPose';
import { ZoneCustomizationPanel } from '../ZoneCustomizationPanel';
import { speedZoneLimit, useSafetyStore } from '../../../stores/safetyStore';
import { setLocale } from '../../../i18n';

describe('ZoneCustomizationPanel zone geometry copy', () => {
  let savedZones: ReturnType<typeof useSafetyStore.getState>['speedZones'];
  beforeEach(() => {
    savedZones = useSafetyStore.getState().speedZones;
    useSafetyStore.setState({
      speedZones: [{ id: 'zone-half', x: -12.5, z: 3, radius: 2.5, name: 'Dock apron' }],
    });
  });
  afterEach(() => {
    act(() => setLocale('en'));
    useSafetyStore.setState({ speedZones: savedZones });
  });

  // Numbers in copy go through the locale formatter: pt-BR reads "2.5" as
  // twenty-five tenths written wrongly, and a decimal comma beside the list
  // comma would make "(-12,5, 3)" ambiguous.
  it('writes a zone position and radius in the active language', () => {
    act(() => setLocale('en'));
    render(<ZoneCustomizationPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Speed Zones/ }));
    expect(screen.getByText('(-12.5, 3) r=2.5m')).toBeInTheDocument();

    act(() => setLocale('pt-BR'));
    expect(screen.getByText('(-12,5; 3) r=2,5 m')).toBeInTheDocument();
  });
});

// GP2. The form took three numbers with nothing to read them from: 0, 0 is an
// empty stretch of floor no forklift crosses.
describe('ZoneCustomizationPanel placing a zone', () => {
  const initial = useSafetyStore.getState();
  const openForm = () => {
    render(<ZoneCustomizationPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Speed Zones/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Speed Zone' }));
  };
  const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  const offRoute = 'No forklift route passes through this zone.';

  beforeEach(() => {
    useSafetyStore.setState({ speedZones: [], incidentHeatMap: [] });
    useUIStore.setState({ fpsMode: false });
  });
  afterEach(() => {
    act(() => {
      useSafetyStore.setState({
        speedZones: initial.speedZones,
        incidentHeatMap: initial.incidentHeatMap,
      });
      useUIStore.setState({ fpsMode: false });
      useForkliftDriveStore.setState({ drivenId: null });
      galleryLift.reset();
      clearFirstPersonPose();
      setLocale('en');
    });
  });

  it('Here puts the zone where the walker stands, and a forklift slows in it', () => {
    const { path } = drivenLogisticsRoute(
      'shipping',
      useLogisticsLayoutStore.getState().layout.routes.shipping
    );
    const [x, , z] = path[3];
    writeFirstPersonPose(x + 2.04, z, 0);
    useUIStore.setState({ fpsMode: true });
    openForm();
    expect(screen.getByText(offRoute)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Here' }));
    expect(Number(box('X').value)).toBeCloseTo(x + 2.04, 0);
    expect(Number(box('Z').value)).toBeCloseTo(z, 0);
    expect(screen.queryByText(offRoute)).not.toBeInTheDocument();
    fireEvent.change(box('Zone name'), { target: { value: 'Dock lane' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Zone' }));
    const { speedZones } = useSafetyStore.getState();
    expect(speedZones).toHaveLength(1);
    expect(speedZoneLimit(x, z, speedZones, 0.5, 3.5)).toBeLessThan(3.5);
  });

  it('offers Here only on foot on the floor', () => {
    openForm();
    const here = () => screen.queryByRole('button', { name: 'Here' });
    expect(here()).not.toBeInTheDocument();
    act(() => {
      writeFirstPersonPose(1, 2, 0);
      useUIStore.setState({ fpsMode: true });
    });
    expect(here()).toBeInTheDocument();
    act(() => useForkliftDriveStore.setState({ drivenId: 'forklift-1' }));
    expect(here()).not.toBeInTheDocument();
  });

  it('Busiest spot is the incident map’s hottest cell, and only when there is one', () => {
    openForm();
    const busiest = () => screen.queryByRole('button', { name: 'Busiest spot' });
    expect(busiest()).not.toBeInTheDocument();
    act(() =>
      useSafetyStore.setState({
        incidentHeatMap: [
          { x: 3, z: 4, intensity: 1 },
          { x: -8, z: 12, intensity: 5 },
        ],
      })
    );
    fireEvent.click(busiest()!);
    expect([box('X').value, box('Z').value]).toEqual(['-8', '12']);
  });

  it('says a zone at 0, 0 touches no route and still adds it, in both languages', () => {
    openForm();
    expect([box('X').value, box('Z').value]).toEqual(['0', '0']);
    expect(screen.getByText(offRoute)).toBeInTheDocument();
    act(() => setLocale('pt-BR'));
    expect(
      screen.getByText('Nenhuma rota de empilhadeira passa por esta zona.')
    ).toBeInTheDocument();
    act(() => setLocale('en'));
    fireEvent.change(box('Zone name'), { target: { value: 'Middle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Zone' }));
    expect(useSafetyStore.getState().speedZones).toHaveLength(1);
  });

  it('gives the floor the zone being typed for as long as the form is open', () => {
    openForm();
    const draft = () => useSpeedZoneDraft.getState().draft;
    expect(draft()).toEqual({ x: 0, z: 0, radius: 4 });
    fireEvent.change(box('X'), { target: { value: '-12.5' } });
    expect(draft()).toEqual({ x: -12.5, z: 0, radius: 4 });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(draft()).toBeNull();
  });
});
