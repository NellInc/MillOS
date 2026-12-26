import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { placeCargo, takeCargo } from '../../simulation/forkliftCargoStations';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { followPallet, observePallet, usePalletJob } from '../../stores/palletJob';
import { useUIStore } from '../../stores/uiStore';
import { useWalkShift } from '../../stores/walkShift';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import { useBoarded } from '../scenery/riverside/boarding';
import { MiniMap } from './MiniMap';
import { stationStand } from './palletGuide';
import { destinations } from './walkDirections';

const stand = (x: number, z: number, yaw = 0) =>
  act(() => {
    writeFirstPersonPose(x, z, yaw);
    vi.advanceTimersByTime(200);
  });
const forklift = (x: number, z: number, dirX = 1, dirZ = 0) =>
  act(() => {
    positionRegistry.register('forklift-1', x, z, dirX, dirZ);
    vi.advanceTimersByTime(200);
  });
const map = (open: boolean) => act(() => useUIStore.setState({ showMiniMap: open }));
const card = () => document.querySelector<HTMLElement>('[data-walk-guide]');
const enter = () => fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
const metres = (el: HTMLElement | null) => Number(/(\d+) m/.exec(el?.textContent ?? '')?.[1]);
const pickup = forkliftCargoStation('forklift-1', 'pickup')!;
const drop = forkliftCargoStation('forklift-1', 'dropoff')!;

beforeEach(() => {
  vi.useFakeTimers();
  pickup.pose = { x: -17.14, y: 0, z: 42, heading: 0 };
  drop.pose = { x: 0, y: 1, z: 48.7, heading: 0 };
  writeFirstPersonPose(...destinations.gate, 0);
  useUIStore.setState({ fpsMode: true, showMiniMap: true });
});
afterEach(() => {
  cleanup();
  clearFirstPersonPose();
  positionRegistry.unregister('forklift-1');
  act(() => {
    usePalletJob.setState({ job: undefined });
    useForkliftDriveStore.setState({ drivenId: null });
    useBoarded.setState(false);
    useWalkShift.setState({ stage: null, parked: undefined, sample: undefined, mill: undefined });
    useUIStore.setState({ fpsMode: false, showMiniMap: false });
    setLocale('en');
  });
  pickup.pose = null;
  drop.pose = null;
  vi.useRealTimers();
});

const dining = 'Tour the Riverside dining car';

it.each([false, true])(
  'gives directions to the station from the mill floor and boards only at the station (compact=%s)',
  (compact) => {
    render(<MiniMap compact={compact} />);
    stand(...destinations.hall);
    fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), {
      target: { value: 'railway' },
    });
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('button', { name: new RegExp(dining) })).toBeNull();
    enter();
    expect(useBoarded.getState()).toBe(false);
    // The way there is drawn, and named once the map is put away.
    expect(document.querySelectorAll('[data-walk-map] polyline[stroke="#ffd36c"]')).toHaveLength(1);
    map(false);
    act(() => vi.advanceTimersByTime(200));
    expect(card()).toHaveTextContent(/Station/);
    expect(metres(card())).toBeGreaterThan(100);
    enter();
    expect(useBoarded.getState()).toBe(false);

    // In the station's grounds it works, whether or not a train is standing there.
    map(true);
    stand(...destinations.railway);
    const board = screen.getByRole('button', { name: new RegExp(dining) });
    expect(board.className).toContain('min-h-11');
    if (compact) fireEvent.click(board);
    else enter();
    expect(useBoarded.getState()).toBe(true);
  }
);

it('follows FLT01 on foot from the start to the pallet set down, with no Fleet Map', () => {
  map(false);
  render(<MiniMap />);
  // On its way back to the pickup, at the dock end of its lane.
  forklift(0, 42, -1, 0);
  placeCargo(pickup.station);
  act(() => followPallet({ forklift: 'forklift-1' }));
  stand(30, 42);
  expect(card()).toHaveTextContent('FLT01');
  expect(card()).toHaveTextContent('FLT01 · Waiting for pickup');
  const far = metres(card());
  // By the front walk, which lies nearer the hall since endCars.
  expect(far).toBe(27);

  // The forklift moves, and the way goes with it while the player stands still.
  act(() => {
    positionRegistry.register('forklift-1', 0, 47.5, 0, 1);
  });
  stand(13.5, 43.35);
  // The front walk passes the pallets staged for the dock on their yard side (endCars).
  expect(metres(card())).toBe(9);
  forklift(2, 42, -1, 0);
  // Beside the staged pallets: nobody can stand among them any more (A24).
  stand(4.5, 43);
  expect(card()).toHaveTextContent('At FLT01');

  // Near its pickup, the pickup is where to be.
  forklift(-10, 42, -1, 0);
  expect(card()).toHaveTextContent('Collection point');
  expect(card()).not.toHaveTextContent('At Collection point');
  stand(...stationStand('forklift-1', 'pickup'));
  expect(card()).toHaveTextContent('At Collection point');

  act(() => {
    takeCargo(pickup.station);
    observePallet(pickup, true);
    vi.advanceTimersByTime(200);
  });
  expect(card()).toHaveTextContent('Shipping dock');
  expect(card()).toHaveTextContent('FLT01 · On the forks');
  // The sheet carries the same line.
  map(true);
  act(() => vi.advanceTimersByTime(200));
  const sheet = screen.getByRole('region', { name: 'Step-free map' });
  expect(within(sheet).getByRole('status')).toHaveTextContent('FLT01 · On the forks');
  expect(sheet).toHaveTextContent('Shipping dock');
  expect(within(sheet).getByRole('combobox')).toHaveValue('pallet');
  map(false);

  stand(...stationStand('forklift-1', 'dropoff'));
  expect(card()).toHaveTextContent('At Shipping dock');
  act(() => {
    placeCargo(drop.station);
    observePallet(drop, false);
    vi.advanceTimersByTime(200);
  });
  expect(card()).toHaveTextContent(/^FLT01 · Set down at destination$/);
  act(() => setLocale('pt-BR'));
  expect(card()).toHaveTextContent(/^FLT01 · Palete entregue no destino$/);
  // No way is given any more, on either map.
  map(true);
  act(() => vi.advanceTimersByTime(200));
  expect(document.querySelectorAll('[data-walk-map] polyline[stroke="#ffd36c"]')).toHaveLength(0);
  map(false);
  act(() => setLocale('en'));
  fireEvent.click(screen.getByRole('button', { name: 'End directions' }));
  expect(card()).toBeNull();
});

it('gives the driver the station, its distance and its side of the cab, and no footpath', () => {
  render(<MiniMap />);
  act(() => {
    followPallet({ forklift: 'forklift-1' });
    useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
  });
  // Heading west along the lane, with the driver looking back over a shoulder.
  forklift(-2, 42, -1, 0);
  stand(-2, 42, Math.PI);
  const sheet = screen.getByRole('region', { name: 'Step-free map' });
  expect(sheet).toHaveTextContent(/FLT01 · Waiting for pickup/);
  expect(sheet).toHaveTextContent(/Collection point\s*15 m/);
  expect(document.querySelectorAll('[data-walk-map] polyline[stroke="#ffd36c"]')).toHaveLength(0);
  map(false);
  act(() => vi.advanceTimersByTime(200));
  expect(card()).toHaveTextContent('Collection point, Straight ahead15 m');
  act(() => {
    takeCargo(pickup.station);
    observePallet(pickup, true);
  });
  forklift(-16, 42, -1, 0);
  expect(card()).toHaveTextContent('Shipping dock, Turn around');
  forklift(0, 42, 1, 0);
  expect(card()).toHaveTextContent('Shipping dock, Turn right7 m');
});

it('leaves a chosen place alone, ends with the job, and keeps a shift’s own way', () => {
  render(<MiniMap />);
  forklift(0, 42);
  act(() => followPallet({ prediction: 'forklift-1' }));
  stand(...destinations.gate);
  const box = () => screen.getByRole('combobox', { name: 'Destination' });
  expect(box()).toHaveValue('pallet');
  expect(screen.getByRole('status')).toHaveTextContent('Collection point · Waiting for pickup');
  fireEvent.change(box(), { target: { value: 'lift' } });
  act(() => vi.advanceTimersByTime(200));
  expect(box()).toHaveValue('lift');
  // The line stays while the job does, and the pallet can be gone back to.
  expect(screen.getByRole('status')).toHaveTextContent('Waiting for pickup');
  fireEvent.change(box(), { target: { value: 'pallet' } });
  expect(box()).toHaveValue('pallet');
  act(() => useWalkShift.setState({ stage: 'sampleMill', mill: 'rm-103' }));
  expect(screen.getByRole('status')).toHaveTextContent('Waiting for pickup');
  act(() => useWalkShift.setState({ stage: null }));
  act(() => usePalletJob.setState({ job: undefined }));
  expect(box()).toHaveValue('');
  expect(screen.queryByRole('status')).toBeNull();
  expect(within(box()).queryByRole('option', { name: 'Follow a pallet' })).toBeNull();
});
