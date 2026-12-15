import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { inspectingOnFoot, useWalkSubject } from '../hooks/useWalkLesson';
import { setLocale } from '../i18n';
import {
  closePanelLessons,
  useProcessInspectionStore as processLesson,
} from '../stores/processInspectionStore';
import { useWindmillLearningStore as wind } from '../stores/windmillLearningStore';
import { useUIStore } from '../stores/uiStore';
import { startHenhouseInspection, startWindmillLesson } from '../utils/sceneInteractables';
import { useCameraStore } from './CameraController';
import { InspectionLens } from './machines/InspectionLens';
import { WalkInspectionCard } from './ui-new/widgets/ProcessInspectionCard';
import { WindmillLearningCard } from './ui-new/widgets/WindmillLearningCard';

const viewport = {
  camera: new PerspectiveCamera(75, 16 / 9, 0.24, 1000),
  size: { width: 1280, height: 720 },
};
vi.mock('@react-three/fiber', () => ({ useThree: () => viewport }));

const release: (() => void)[] = [];
const workspace = vi.fn();
beforeEach(() => {
  setLocale('en');
  release.push(wind.getState().registerModel());
  release.push(
    processLesson.getState().register({ id: 'henhouse', kind: 'henhouse', name: 'Henhouse' })
  );
  useUIStore.getState().setFpsMode(true);
  window.addEventListener('millos:open-operations-workspace', workspace);
});
afterEach(() => {
  window.removeEventListener('millos:open-operations-workspace', workspace);
  workspace.mockClear();
  cleanup();
  release.splice(0).forEach((dispose) => dispose());
  useUIStore.getState().setFpsMode(false);
  setLocale('en');
});

function FarmWalk() {
  const subject = useWalkSubject();
  return (
    <>
      <canvas tabIndex={0} />
      {subject && <WalkInspectionCard subject={subject} />}
    </>
  );
}

it('keeps one windmill lesson through a panel unmount and gives the keyboard back on Finish', () => {
  const panel = render(<WindmillLearningCard />);
  const view = render(<FarmWalk />);
  const canvas = view.container.querySelector('canvas')!;
  canvas.focus();
  act(() => {
    expect(startWindmillLesson()).toBe(true);
  });
  const dialog = screen.getByRole('dialog', { name: 'Windmill cutaway' });
  expect(inspectingOnFoot()).toBe(true);
  expect(dialog.contains(document.activeElement)).toBe(true);
  expect(screen.getAllByText('Which turns faster?')).toHaveLength(1);
  expect(startHenhouseInspection()).toBe(false);
  panel.unmount();
  act(closePanelLessons);
  const press = (name: string) => fireEvent.click(within(dialog).getByRole('button', { name }));
  press('Runner stone');
  press('Next');
  expect(within(dialog).getByText('Feeding grain')).toHaveFocus();
  press('Next');
  press('Bed stone');
  press('Next');
  press('Finish');
  expect(wind.getState()).toMatchObject({ open: false, fromWalk: false, completed: true });
  expect(inspectingOnFoot()).toBe(false);
  expect(workspace).not.toHaveBeenCalled();
  expect(canvas).toHaveFocus();
});

it('leaves the henhouse on Escape or model removal without a pending Overview workspace', () => {
  render(<FarmWalk />);
  act(() => {
    expect(startHenhouseInspection()).toBe(true);
  });
  const dialog = screen.getByRole('dialog', { name: 'Henhouse' });
  expect(startWindmillLesson()).toBe(false);
  act(closePanelLessons);
  act(() => setLocale('pt-BR'));
  expect(dialog).toHaveAccessibleName('Galinheiro');
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
  expect(processLesson.getState()).toMatchObject({ active: null, fromWalk: false });
  act(() => {
    expect(startHenhouseInspection()).toBe(true);
  });
  act(() => release.pop()!());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(inspectingOnFoot()).toBe(false);
  expect(workspace).not.toHaveBeenCalled();
});

it('still opens the orbit cards from the farm models', () => {
  useUIStore.getState().setFpsMode(false);
  expect(startWindmillLesson()).toBe(true);
  expect(wind.getState()).toMatchObject({ open: true, fromWalk: false });
  expect(startHenhouseInspection()).toBe(true);
  expect(wind.getState().open).toBe(false);
  expect(processLesson.getState().fromWalk).toBe(false);
  expect(workspace).toHaveBeenCalledTimes(2);
});

it('returns the seated view after stage changes and rotation, leaving the orbit target alone', () => {
  const { camera } = viewport;
  camera.position.set(59.5, 1.2, 125);
  camera.lookAt(63, 1.3, 125);
  const pose = camera.clone();
  const target = useCameraStore.getState().targetPosition;
  const sheet = (fov: number) => (
    <InspectionLens
      fromWalk
      pose={() => ({ eye: [63, 1.6, 121], target: [63.75, 0.74, 125.5], fov })}
    />
  );
  const view = render(sheet(30));
  expect(camera.view?.offsetX).toBe(176);
  expect(camera.position.toArray()).toEqual([63, 1.6, 121]);
  viewport.size = { width: 390, height: 844 };
  camera.aspect = 390 / 844;
  view.rerender(sheet(23));
  expect(camera.view?.offsetY).toBe(211);
  view.unmount();
  expect(camera.position).toEqual(pose.position);
  expect(camera.quaternion.toArray()).toEqual(pose.quaternion.toArray());
  expect(camera.fov).toBe(pose.fov);
  expect(camera.view).toBeNull();
  expect(camera.aspect).toBe(390 / 844);
  expect(useCameraStore.getState().targetPosition).toBe(target);
});
