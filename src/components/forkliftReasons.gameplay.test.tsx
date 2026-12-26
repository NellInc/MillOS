import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { useProcessReadout } from './infrastructure/ProcessReadout';
import {
  forkliftBoardable,
  forkliftBoardingRefusal,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { useUIStore } from '../stores/uiStore';
import { FIRST_PERSON_EYE_HEIGHT } from '../utils/cameraNavigation';
import { publishForkliftInReach } from '../utils/forkliftBoarding';
import { positionRegistry } from '../utils/positionRegistry';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { FPSCrosshair } from './FirstPersonController';
import { MobileControlsOverlay } from './mobile/MobileControlsOverlay';

vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: null, gl: { domElement: document.createElement('canvas') } }),
  useFrame: () => undefined,
}));
vi.mock('./mobile/MobilePanel', () => ({ MobilePanel: () => null }));

const AT = { x: -30, z: 10 };
const standAt = (x: number, z: number) =>
  act(() =>
    publishForkliftInReach(x, FIRST_PERSON_EYE_HEIGHT + sampleWalkingGroundHeight(x, z, 64), z, 64)
  );
const drive = useForkliftDriveStore;
const reason = () => screen.queryByTestId('forklift-boarding-refusal')?.textContent ?? null;

beforeEach(() => {
  useUIStore.getState().setFpsMode(true);
  positionRegistry.register('forklift-1', AT.x, AT.z, 0, 1, true, 0);
});
afterEach(() => {
  cleanup();
  setLocale('en');
  positionRegistry.unregister('forklift-1');
  positionRegistry.unregister('forklift-2');
  forkliftBoardable.clear();
  forkliftBoardingRefusal.clear();
  drive.getState().exit();
  drive.getState().setInReach(null);
  useProcessReadout.setState({ display: null });
  useUIStore.getState().setFpsMode(false);
});

it.each([
  ['working', 'FLT01 is handling a load'],
  ['changing', 'FLT01 is changing operators'],
  ['noStepDown', 'FLT01 has no safe place here for its operator to step down'],
  ['operatorStays', 'The operator is staying aboard FLT01'],
] as const)(
  'beside a forklift that will not board (%s), says why where Drive would be',
  (why, text) => {
    forkliftBoardable.set('forklift-1', false);
    forkliftBoardingRefusal.set('forklift-1', why);
    render(<FPSCrosshair />);
    standAt(AT.x - 1.5, AT.z);
    expect(reason()).toBe(text);
    expect(screen.queryByTestId('forklift-drive-prompt')).toBeNull();
    // Out of reach there is nothing to explain.
    standAt(AT.x - 6, AT.z);
    expect(reason()).toBeNull();
    // Free again, it is the prompt's place.
    standAt(AT.x - 1.5, AT.z);
    forkliftBoardable.set('forklift-1', true);
    forkliftBoardingRefusal.set('forklift-1', null);
    standAt(AT.x - 1.5, AT.z);
    expect(reason()).toBeNull();
    expect(screen.getByTestId('forklift-drive-prompt')).toHaveTextContent('Drive FLT01');
  }
);

it('offers the forklift that will take the player over a nearer one that will not', () => {
  positionRegistry.register('forklift-2', AT.x - 3.4, AT.z, 0, 1, true, 0);
  forkliftBoardable.set('forklift-1', false).set('forklift-2', true);
  forkliftBoardingRefusal.set('forklift-1', 'working').set('forklift-2', null);
  render(<FPSCrosshair />);
  standAt(AT.x - 1.4, AT.z);
  expect(screen.getByTestId('forklift-drive-prompt')).toHaveTextContent('Drive FLT02');
  expect(reason()).toBeNull();
});

it('says the same on a phone, in Portuguese too', () => {
  forkliftBoardable.set('forklift-1', false);
  forkliftBoardingRefusal.set('forklift-1', 'working');
  render(
    <>
      <MobileControlsOverlay />
      <FPSCrosshair touch />
    </>
  );
  standAt(AT.x - 1.5, AT.z);
  expect(screen.getAllByTestId('forklift-boarding-refusal')).toHaveLength(1);
  expect(reason()).toBe('FLT01 is handling a load');
  expect(screen.queryByTestId('forklift-touch-drive')).toBeNull();
  act(() => setLocale('pt-BR'));
  expect(reason()).toBe('FLT01 está movimentando uma carga');
});

it.each([
  ['pedestrian', 'Giving way to pedestrian', 'Dando passagem a pedestre'],
  ['obstacle', 'No way through here', 'Não dá para passar por aqui'],
  ['vehicle', 'Another vehicle is in the way', 'Há outro veículo no caminho'],
] as const)('in the cab, says why it is not moving (%s), by mouse and by touch', (hold, en, pt) => {
  forkliftBoardable.set('forklift-1', true);
  for (const touch of [false, true]) {
    act(() => drive.getState().board('forklift-1'));
    const view = render(<FPSCrosshair touch={touch} />);
    expect(screen.queryByTestId('forklift-driver-hold')).toBeNull();
    act(() => drive.getState().setDriverHold(hold));
    expect(screen.getByTestId('forklift-driver-hold')).toHaveTextContent(en);
    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('forklift-driver-hold')).toHaveTextContent(pt);
    act(() => setLocale('en'));
    // The words never outlive the drive.
    act(() => drive.getState().exit());
    expect(screen.queryByTestId('forklift-driver-hold')).toBeNull();
    view.unmount();
  }
});
