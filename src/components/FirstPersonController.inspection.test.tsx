import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GALLERY_DECK_TOP } from '../constants/galleryLayout';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { setLocale } from '../i18n';
import { galleryLift } from '../stores/galleryLift';
import { useProcessInspectionStore as lessons } from '../stores/processInspectionStore';
import { useUIStore } from '../stores/uiStore';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import { MachineType } from '../types';
import { registerInspectionTarget } from '../utils/sceneInteractables';
import { FirstPersonController, FPSCrosshair, FPSInstructions } from './FirstPersonController';
import { PhysicsFirstPersonController } from './physics/PhysicsFirstPersonController';
import { ProcessInspectionCard, WalkInspectionCard } from './ui-new/widgets/ProcessInspectionCard';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_state: unknown, _dt: number) => {},
  lock: () => {},
  unlock: () => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (step: typeof rig.frame) => {
    rig.frame = step;
  },
}));
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CapsuleCollider: () => null }));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: ({ onLock, onUnlock }: { onLock: () => void; onUnlock: () => void }) => {
    rig.lock = onLock;
    rig.unlock = onUnlock;
    return null;
  },
}));

function Walk() {
  const active = lessons((s) => s.active);
  return (
    <>
      <FirstPersonController />
      {active ? <WalkInspectionCard subject={active} /> : <FPSCrosshair />}
    </>
  );
}

const subject = { id: 'sifter-b', kind: 'sifter' as const, name: 'Plansifter B' };
const releases: Array<() => void> = [];
const step = () => act(() => rig.frame({}, 0.08));
const press = (code: string) =>
  fireEvent.keyDown(window, { code, key: code.slice(-1).toLowerCase() });
const button = (name: string) => screen.getByRole('button', { name });
const props = ['pointerLockElement', 'exitPointerLock'].map((key) => ({
  key,
  descriptor: Object.getOwnPropertyDescriptor(document, key),
}));

beforeEach(() => {
  rig.camera = new THREE.PerspectiveCamera();
  rig.canvas = document.createElement('canvas');
  rig.canvas.tabIndex = -1;
  rig.canvas.dataset.millosFpsEntry = 'true';
  document.body.append(rig.canvas);
  rig.canvas.focus();
  useUIStore.getState().setFpsMode(true);
  useWheelchairMode.getState().setEnabled(true);
  releases.push(lessons.getState().register(subject));
  releases.push(
    registerInspectionTarget(
      {
        ...subject,
        type: MachineType.PLANSIFTER,
        position: [...SITE_LAYOUT.machines.sifters[1].position],
        size: [...SITE_LAYOUT.machineDimensions.sifter],
      },
      'sifter'
    )
  );
});
afterEach(() => {
  cleanup();
  rig.canvas.remove();
  releases
    .splice(0)
    .reverse()
    .forEach((release) => release());
  galleryLift.reset();
  galleryLift.installed = false;
  useUIStore.getState().setFpsMode(false);
  useWheelchairMode.getState().setEnabled(false);
  for (const { key, descriptor } of props) {
    if (descriptor) Object.defineProperty(document, key, descriptor);
    else Reflect.deleteProperty(document, key);
  }
  setLocale('en');
});

function arrive() {
  galleryLift.installed = true;
  galleryLift.upstairs = true;
  galleryLift.height = GALLERY_DECK_TOP;
  rig.camera.position.set(0, GALLERY_DECK_TOP + SEATED_EYE, 23.8);
  rig.camera.lookAt(0, 10.5, 20);
  step();
}

it('keeps the same walking lens with physics enabled and restores the actual orbit camera', () => {
  rig.camera.fov = 51;
  rig.camera.position.set(-30, 6, 10);
  rig.camera.lookAt(-12, 3, 5);
  rig.camera.updateProjectionMatrix();
  const previous = rig.camera.clone();
  const view = render(<PhysicsFirstPersonController />);
  expect(rig.camera.fov).toBe(75);
  rig.camera.lookAt(-50, 1, 3);
  view.unmount();
  expect(rig.camera.position).toEqual(previous.position);
  expect(rig.camera.quaternion.toArray()).toEqual(previous.quaternion.toArray());
  expect(rig.camera.projectionMatrix).toEqual(previous.projectionMatrix);
});

it('offers the working control on Enter after denial and lets a player read the keys without retrying', async () => {
  rig.canvas.requestPointerLock = vi
    .fn()
    .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  render(<FPSInstructions visible />);
  const capture = button('Capture mouse');
  capture.focus();
  fireEvent.click(capture);
  await screen.findByRole('alert');
  expect(button('Use drag controls')).toHaveFocus();
  fireEvent.click(screen.getByText('Move around'));
  expect(rig.canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  fireEvent.click(document.activeElement!);
  expect(useUIStore.getState().fpsDragLook).toBe(true);
  expect(rig.canvas).toHaveFocus();
});

// Walk the final approach with the controller's own collision and terrain
// rules. A ray can reach a casing even when a wheelchair cannot get there.
const { machines, machineDimensions } = SITE_LAYOUT;
const floor = [
  ['mill', MachineType.ROLLER_MILL, machines.rollerMills, machineDimensions.rollerMill],
  ['packer', MachineType.PACKER, machines.packers, machineDimensions.packer],
  ['silo', MachineType.SILO, machines.silos, machineDimensions.silo],
] as const;
for (const [kind, type, anchors, size] of floor) {
  for (const { id, position } of anchors) {
    it(`rolls up to ${id}, inspects and backs away with ordinary keyboard input`, () => {
      const [x, , z] = position;
      const start = kind === 'silo' ? [x + 8.7, z] : [x, z + 4.5];
      const machine = { id, name: id, kind };
      releases.push(lessons.getState().register(machine));
      releases.push(
        registerInspectionTarget(
          { ...machine, type, size: [...size], position: [...position] },
          kind
        )
      );
      useUIStore.setState({ fpsDragLook: true });
      rig.camera.position.set(start[0], 6, start[1]);
      render(<Walk />);
      const eye = rig.camera.position;
      expect([eye.x, eye.z]).toEqual(start);
      rig.camera.lookAt(x, eye.y, z);
      const distance = () => Math.hypot(eye.x - x, eye.z - z);
      const before = distance();
      press('KeyW');
      for (let i = 0; i < 7; i++) step();
      expect(distance()).toBeLessThan(before - 0.5);
      expect(screen.getByText('Look inside ' + id)).toBeVisible();
      press('KeyE');
      const stopped = distance();
      expect(screen.getByRole('dialog', { name: id })).toBeVisible();
      fireEvent.click(button('Close'));
      step();
      expect(distance()).toBe(stopped);
      expect(rig.canvas).toHaveFocus();
      press('KeyS');
      step();
      expect(distance()).toBeGreaterThan(stopped);
    });
  }
}

it('lets the player turn the two rolls without answering, and resets the model between stages', () => {
  releases.push(lessons.getState().register({ id: 'rm-101', kind: 'mill', name: 'R.M. 101' }));
  lessons.getState().start('rm-101', 'walk');
  render(<Walk />);
  expect(screen.queryByRole('slider')).toBeNull();
  fireEvent.click(button('Shear the grain open'));
  fireEvent.click(button('Next'));
  const dial = screen.getByRole('slider', { name: 'Turn the model' });
  expect(button('Reset the model')).toBeDisabled();
  fireEvent.change(dial, { target: { value: '0.4' } });
  expect(lessons.getState().modelProgress).toBe(0.4);
  expect(dial).toHaveAttribute('aria-valuetext', 'Turns. Front: 1.00. Back: 0.40.');
  act(() => setLocale('pt-BR'));
  expect(dial).toHaveAccessibleName('Girar o modelo');
  expect(dial).toHaveAttribute('aria-valuetext', 'Voltas. Dianteiro: 1,00. Traseiro: 0,40.');
  fireEvent.click(button('Avançar'));
  expect(lessons.getState().modelProgress).toBeNull();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
  expect(button('Avançar')).toBeDisabled();
  fireEvent.click(button('Redefinir o modelo'));
  expect(lessons.getState().modelProgress).toBeNull();
  expect(screen.getByRole('slider')).toHaveFocus();
  expect(button('Avançar')).toBeDisabled();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '0.5' } });
  act(() => lessons.getState().close());
  expect(lessons.getState().modelProgress).toBeNull();
  expect(rig.canvas).toHaveFocus();
});

it('waits for the rendered grain column before offering an answer, including a genuinely empty silo', () => {
  releases.push(lessons.getState().register({ id: 'silo-0', kind: 'silo', name: 'Alpha' }));
  lessons.getState().start('silo-0', 'walk');
  render(<Walk />);
  expect(screen.queryByRole('button', { name: 'About 0% full' })).toBeNull();
  act(() => lessons.getState().answer('a'));
  expect(button('Next')).toBeDisabled();
  act(() => lessons.getState().setLiveFillPercent(0));
  fireEvent.click(button('About 0% full'));
  expect(button('Next')).toBeEnabled();
});

it.each([
  [
    'sifter',
    'Follow a sample',
    'Pieces too big for its openings',
    'Through the mesh: 35. Off the end: 0.',
    'Acompanhar uma amostra',
  ],
  [
    'packer',
    'Cycle the model gate',
    'The buffer hopper above the gate',
    'Flour flowing',
    'Mover a comporta do modelo',
  ],
] as const)(
  'lets a visitor try the %s without answering or starting the line',
  (kind, label, answer, reading, portuguese) => {
    releases.push(lessons.getState().register({ id: kind, kind, name: kind }));
    lessons.getState().start(kind, 'walk');
    render(<Walk />);
    fireEvent.click(button(answer));
    fireEvent.click(button('Next'));
    fireEvent.click(button('Next'));
    const slider = screen.getByRole('slider', { name: label });
    fireEvent.change(slider, { target: { value: kind === 'packer' ? '0.5' : '0.8' } });
    expect(slider).toHaveAttribute('aria-valuetext', reading);
    expect(button('Next')).toBeDisabled();
    fireEvent.change(slider, { target: { value: '1' } });
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      kind === 'packer' ? 'Gate shut' : 'Through the mesh: 35. Off the end: 35.'
    );
    act(() => setLocale('pt-BR'));
    expect(slider).toHaveAccessibleName(portuguese);
    fireEvent.click(button('Redefinir o modelo'));
    expect(button('Redefinir o modelo')).toBeDisabled();
    expect(slider).toHaveFocus();
    expect(button('Avançar')).toBeDisabled();
  }
);

it('opens from the gallery in a chair, releases held movement, retries and completes in Portuguese', () => {
  useUIStore.setState({ fpsDragLook: true });
  render(<Walk />);
  arrive();
  const start = rig.camera.position.clone();
  expect(screen.getByText(/Look inside Plansifter B/)).toBeVisible();
  press('KeyW');
  press('KeyE');
  expect(screen.getByRole('dialog', { name: subject.name })).toBeVisible();
  const background = render(<ProcessInspectionCard subjectId={subject.id} />);
  background.unmount();
  expect(lessons.getState().fromWalk).toBe(true);
  step();
  expect(rig.camera.position).toEqual(start);
  fireEvent.click(button('The finest flour'));
  expect(button('Next')).toBeDisabled();
  fireEvent.click(button('Pieces too big for its openings'));
  fireEvent.click(button('Next'));
  act(() => setLocale('pt-BR'));
  fireEvent.click(button('Avançar'));
  expect(button('Avançar')).toBeDisabled();
  act(() => setLocale('en'));
  fireEvent.click(button('Off the end of the deck, to the next passage'));
  fireEvent.click(button('Next'));
  act(() => setLocale('pt-BR'));
  fireEvent.click(button('Concluir'));
  expect(lessons.getState().completed).toContain(subject.id);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(rig.canvas).toHaveFocus();
  step();
  expect(rig.camera.position).toEqual(start);
  expect(galleryLift.upstairs).toBe(true);
  press('KeyA');
  step();
  expect(rig.camera.position.x).toBeLessThan(0);
});

it('restores ordinary walking after a browser refuses recapture, even when the lesson closes on Escape', async () => {
  let locked: HTMLCanvasElement | null = rig.canvas;
  const release = vi.fn(() => {
    locked = null;
    rig.unlock();
  });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => locked });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: release });
  rig.canvas.requestPointerLock = vi
    .fn()
    .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  render(<Walk />);
  act(() => rig.lock());
  arrive();
  fireEvent.mouseDown(window, { button: 0 });
  expect(release).toHaveBeenCalledTimes(1);
  expect(useUIStore.getState().fpsMode).toBe(true);
  await act(async () => {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
  });
  expect(rig.canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  expect(useUIStore.getState()).toMatchObject({ fpsMode: true, fpsDragLook: true });
  expect(lessons.getState().active).toBeNull();
  expect(rig.canvas).toHaveFocus();
  press('KeyD');
  step();
  expect(rig.camera.position.x).toBeGreaterThan(0);
  expect(galleryLift.upstairs).toBe(true);
});

it.each([true, false])(
  'relinquishes a late recapture only on its own canvas (owned: %s)',
  async (own) => {
    let owner: Element | null = rig.canvas;
    const release = vi.fn(() => {
      owner = null;
      rig.unlock();
    });
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => owner });
    Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: release });
    let grant!: () => void;
    rig.canvas.requestPointerLock = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          grant = resolve;
        })
    );
    const view = render(<Walk />);
    act(() => rig.lock());
    arrive();
    press('KeyE');
    fireEvent.click(button('Close'));
    expect(rig.canvas.requestPointerLock).toHaveBeenCalledTimes(1);
    act(() => useUIStore.getState().setFpsMode(false));
    view.unmount();
    owner = own ? rig.canvas : document.createElement('canvas');
    await act(async () => {
      grant();
    });
    expect(release).toHaveBeenCalledTimes(own ? 2 : 1);
    expect(useUIStore.getState().fpsMode).toBe(false);
  }
);
