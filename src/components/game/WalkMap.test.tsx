import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { walkGallery } from '../../constants/galleryLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { setLocale } from '../../i18n';
import { meadowPad, millPad } from '../../simulation/route42';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { galleryLift } from '../../stores/galleryLift';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useUIStore } from '../../stores/uiStore';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { ProductionTargetWidget } from '../ProductionTargetWidget';
import { targetSlotHeld } from '../productionTargetSlot';
import { MiniMap } from './MiniMap';
import { GALLERY_ROUTE, WALK_ROUTES } from './WalkMap';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  clearFirstPersonPose();
  galleryLift.reset();
  useUIStore.setState({ showMiniMap: false, fpsMode: false });
  setLocale('en');
});

it('keeps the heading on the correct sheet from the overview to the stops, upper deck and castle', () => {
  vi.useFakeTimers();
  useUIStore.setState({ showMiniMap: true, fpsMode: true });
  const [x, , z] = SITE_LAYOUT.cameras.overview.position;
  writeFirstPersonPose(x, z, 0);
  render(<MiniMap compact />);
  const locate = (sheet: string, x: number, z: number) => {
    writeFirstPersonPose(x, z, -Math.PI / 2);
    act(() => vi.advanceTimersByTime(160));
    const player = screen.getByTestId('mini-map-player');
    const map = player.closest('svg')!;
    expect(map.dataset.walkMap).toBe(sheet);
    expect(player.getAttribute('transform')).toContain(`translate(${x} ${z}) rotate(90)`);
    const [left, top, width, height] = map.getAttribute('viewBox')!.split(' ').map(Number);
    expect(x > left && x < left + width && z > top && z < top + height).toBe(true);
  };
  expect(screen.getByRole('img', { name: /Mill yard.*0°/ })).toBeVisible();
  locate('yard', x, z);
  locate('yard', meadowPad.x, meadowPad.z);
  locate('yard', millPad.x, millPad.z);
  locate('yard', 128, 174);
  act(() => setLocale('pt-BR'));
  expect(screen.getByText('42 · Campina')).toBeVisible();
  expect(screen.getByRole('img', { name: /Pátio do moinho.*90°/ })).toBeVisible();
  locate('hall', 16, 15.78);
  galleryLift.upstairs = true;
  locate('gallery', 16, 15.78);
  expect(screen.getByText('Elevador')).toBeVisible();
  galleryLift.upstairs = false;
  locate('valley', 254, -301);
});

it('keeps the fleet available and returns the keyboard to the walk on close', () => {
  useUIStore.setState({ showMiniMap: true, fpsMode: true });
  render(
    <>
      <canvas data-millos-fps-entry="true" tabIndex={0} />
      <MiniMap />
    </>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Fleet Map' }));
  const fleet = within(screen.getByRole('region', { name: 'Fleet Map' }));
  expect(fleet.getAllByTestId('mini-map-exit')).toHaveLength(4);
  fireEvent.click(fleet.getByRole('button', { name: 'Step-free map' }));
  const close = screen.getByRole('button', { name: 'Close mini map' });
  close.focus();
  fireEvent.click(close);
  expect(document.querySelector('canvas')).toHaveFocus();
  expect(useUIStore.getState()).toMatchObject({ showMiniMap: false, fpsMode: true });
});

it.each([true, false])(
  'clears the map and restores Target (expanded=%s) on close or exit',
  (expanded) => {
    useOperationsCampaignStore.getState().resetCampaign();
    const { showProductionTarget, setShowProductionTarget } = useAIConfigStore.getState();
    setShowProductionTarget(expanded);
    useUIStore.setState({ fpsMode: true, showMiniMap: false });
    const tracker = () =>
      expanded
        ? screen.queryByRole('region', { name: 'Production target tracker' })
        : screen.queryByRole('button', { name: 'Show production target tracker' });
    try {
      render(
        <>
          <MiniMap />
          <ProductionTargetWidget />
        </>
      );
      expect(tracker()).toBeInTheDocument();
      act(() => useUIStore.getState().setShowMiniMap(true));
      expect(tracker()).toBeNull();
      expect(targetSlotHeld()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Fleet Map' }));
      expect(tracker()).toBeNull();
      expect(useAIConfigStore.getState().showProductionTarget).toBe(expanded);
      fireEvent.click(screen.getByRole('button', { name: 'Close mini map' }));
      expect(targetSlotHeld()).toBe(false);
      expect(tracker()).toBeInTheDocument();
      act(() => useUIStore.getState().setShowMiniMap(true));
      expect(tracker()).toBeNull();
      act(() => useUIStore.getState().setFpsMode(false));
      expect(targetSlotHeld()).toBe(false);
      expect(tracker()).toBeInTheDocument();
    } finally {
      act(() => setShowProductionTarget(showProductionTarget));
    }
  }
);

it.each([64, 128])(
  'traverses every mapped leg on foot and by chair, both ways, at %i',
  (n) => {
    for (const [name, path] of Object.entries(WALK_ROUTES))
      for (const route of [path, [...path].reverse()])
        for (const seated of [false, true]) {
          const eye = seated ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
          const [x, z] = route[0];
          const p = { x, z, y: sampleWalkingGroundHeight(x, z, n) + eye };
          for (const [toX, toZ] of route.slice(1)) {
            const dx = toX - p.x,
              dz = toZ - p.z;
            const steps = Math.ceil(Math.hypot(dx, dz) / 0.09);
            for (let i = 0; i < steps; i++)
              moveWalkingPosition(
                p,
                dx / steps,
                dz / steps,
                n,
                true,
                eye,
                walkingCollides,
                seated ? 1.48 : 1.8,
                seated
              );
            expect(
              Math.hypot(p.x - toX, p.z - toZ),
              `${name} to ${toX},${toZ} seated=${seated}`
            ).toBeLessThan(1e-6);
          }
        }
  },
  30000
);

it('fits the gallery turns between the lift, the guards and all three sifter bays', () => {
  for (const path of [GALLERY_ROUTE, [...GALLERY_ROUTE].reverse()]) {
    const p = { x: path[0][0], z: path[0][1] };
    for (const [x, z] of path.slice(1)) {
      walkGallery(p, x - p.x, z - p.z);
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(1e-6);
    }
  }
});
