import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { walkingPace } from '../../utils/walkingPace';
import { nearbyStop } from '../../simulation/route42';
import { galleryLift } from '../../stores/galleryLift';
import { carryPassenger, route42, leaveRoute } from '../../stores/route42Ride';
import { useUIStore } from '../../stores/uiStore';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { MiniMap } from './MiniMap';
import {
  canJoin,
  destinations,
  walkDirection,
  GALLERY_ROUTE,
  type Destination,
} from './walkDirections';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  galleryLift.reset();
  leaveRoute();
  route42.reset();
  clearFirstPersonPose();
  useUIStore.setState({ showMiniMap: false, fpsMode: false });
  setLocale('en');
});

it('connects every marked destination, on either side of the platform or lift', () => {
  for (const goal of Object.keys(destinations) as Destination[]) {
    const walk = walkDirection(destinations.hall, 0, goal, false, true, 128);
    expect(walk, goal).toBeTruthy();
    expect(walk?.path.at(-1), goal).toEqual(destinations[walk!.next]);
    if (goal === 'gallery') expect(walk?.change).toBe('lift');
    const arrive = walkDirection(destinations[goal], 0, goal, goal === 'gallery', false, 64);
    expect(arrive?.metres, goal).toBeCloseTo(0, 5);
    expect(arrive?.change).toBeNull();
  }
  expect(walkDirection(destinations.gallery, 0, 'wc', true, true, 64)?.path.at(-1)).toEqual(
    GALLERY_ROUTE[0]
  );
});

it('ends the gold path at the correct boarding pad and replans after a transfer', () => {
  for (const chair of [true, false])
    for (const n of [64, 128]) {
      for (const [stop, to] of [
        ['meadowStop', 'hall'],
        ['millStop', 'meadowStop'],
      ] as const) {
        const dir = walkDirection(destinations[stop], 0, to, false, chair, n)!;
        expect(dir).toMatchObject({ next: stop, change: 'bus', metres: 0 });
      }
      const onward = walkDirection(destinations.millStop, 0, 'hall', false, chair, n)!;
      expect(onward.change).toBeNull();
      expect(onward.path).toContainEqual([34.7, 135]);
      expect(onward.path.at(-1)).toEqual(destinations.hall);
      expect(onward.metres).toBeGreaterThan(120);
      const direct = walkDirection([34.7, 129], 0, 'hall', false, chair, n)!;
      expect(direct.turn).toBeCloseTo(0, 5);
      expect(walkDirection([34.7, 129], Math.PI / 2, 'hall', false, chair, n)?.turn).toBeCloseTo(
        Math.PI / 2,
        5
      );
    }
});

it('offers the mill floor only after alighting and respects End directions', () => {
  vi.useFakeTimers();
  useUIStore.setState({ showMiniMap: false, fpsMode: true });
  const { container } = render(<MiniMap compact />);
  const camera = new PerspectiveCamera();
  const release = (phase: 'idle' | 'dwell') =>
    act(() => {
      route42.phase = phase;
      route42.released = 'mill';
      carryPassenger(camera, SEATED_EYE);
      writeFirstPersonPose(camera.position.x, camera.position.z, 0);
    });
  release('idle');
  expect(container).toBeEmptyDOMElement();
  release('dwell');
  expect(screen.getByRole('status')).toHaveTextContent('Mill floor');
  fireEvent.click(screen.getByRole('button', { name: 'End directions' }));
  release('idle');
  release('dwell');
  expect(container).toBeEmptyDOMElement();
});

it('rejects a jump across the rear glass and out-of-range recovery', () => {
  expect(canJoin([6, 179.5], [9.65, 179.5], false, true, 128)).toBe(false);
  expect(canJoin([9.72, 178.5], [9.65, 179.5], false, true, 128)).toBe(true);
  expect(walkDirection([253, 263], 0, 'hall', false, false, 64)).toBeNull();
  expect(walkDirection([NaN, 0], 0, 'hall', false, false, 64)).toBeNull();
});

it.each([false, true])(
  'keeps directions across G and language, drops them on V (compact=%s)',
  (compact) => {
    vi.useFakeTimers();
    writeFirstPersonPose(...destinations.meadowStop, 0);
    useUIStore.setState({ showMiniMap: true, fpsMode: true });
    const { container } = render(<MiniMap compact={compact} />);
    const box = screen.getByRole('combobox', { name: 'Destination' });
    fireEvent.keyDown(window, { key: ']', code: 'BracketRight' });
    expect(box).toHaveValue('meadowStop');
    fireEvent.keyDown(box, { key: '[', code: 'BracketLeft' });
    expect(box).toHaveValue('meadowStop');
    fireEvent.change(box, { target: { value: 'hall' } });
    act(() => useUIStore.getState().setShowMiniMap(false));
    expect(screen.getByRole('status')).toHaveTextContent('42 to Mill');
    act(() => {
      setLocale('pt-BR');
    });
    expect(screen.getByRole('status')).toHaveTextContent('42 para o Moinho');
    act(() => {
      route42.riding = true;
      vi.advanceTimersByTime(170);
    });
    expect(container).toBeEmptyDOMElement();
    act(() => {
      route42.riding = false;
      writeFirstPersonPose(...destinations.millStop, 0);
      vi.advanceTimersByTime(170);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Térreo');
    act(() => useUIStore.getState().setFpsMode(false));
    act(() => useUIStore.getState().setFpsMode(true));
    expect(container).toBeEmptyDOMElement();
  }
);

it.each([
  [28.06762, 137.25723, false, true],
  [27.3476, 137.606, false, true],
  [27.358, 137.512, true, false],
  [30.48, 135, true, true],
  [34.7, 134, false, false],
] as const)(
  'guides the return to the 42 from %s, %s into reach of the call button (chair=%s, hurry=%s)',
  (x, z, chair, hurry) => {
    const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
    const at = { x: Number(x), z: Number(z), y: sampleWalkingGroundHeight(x, z, 64) + eye };
    for (let i = 0; i < 56 && !nearbyStop(at.x, at.z); i++) {
      const d = walkDirection([at.x, at.z], 0, 'meadowStop', false, chair, 64)!;
      expect(d.change).toBe('bus');
      expect(d.path.at(-1)).toEqual(destinations.millStop);
      for (let f = 0; f < 5; f++) {
        const step =
          0.032 * Math.min(chair ? (hurry ? 2.7 : 1.4) : Infinity, walkingPace(at.x, at.z, hurry));
        moveWalkingPosition(
          at,
          step * Math.sin(d.turn),
          -step * Math.cos(d.turn),
          64,
          true,
          eye,
          walkingCollides,
          chair ? 1.48 : 1.8,
          chair
        );
        at.y = sampleWalkingGroundHeight(at.x, at.z, 64) + eye;
      }
    }
    expect(nearbyStop(at.x, at.z)).toBe('mill');
  }
);

// Leg clearance alone cannot catch an arrow that sends the player back to
// the same corner on alternate ticks. Steer only by the displayed direction.
it.each([false, true])(
  'can follow the arrow from the mill landing to the roller (seated=%s)',
  (chair) => {
    const [x, z] = destinations.millStop;
    const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
    const at = { x, z, y: eye + sampleWalkingGroundHeight(x, z, 128) };
    let yaw = Math.PI * 0.62;
    for (let updates = 0; updates < 1060; updates++) {
      const d = walkDirection([at.x, at.z], yaw, 'hall', false, chair, 128);
      if (!d || d.change !== null) throw Error('Lost the mill at ' + JSON.stringify(at));
      if (d.metres < 0.43) {
        expect(Math.hypot(at.x - destinations.hall[0], at.z - destinations.hall[1])).toBeLessThan(
          0.43
        );
        return;
      }
      yaw -= d.turn;
      for (let frame = 0; frame < 5; frame++) {
        const step = Math.min(chair ? 1.4 : Infinity, walkingPace(at.x, at.z, false)) * 0.032;
        moveWalkingPosition(
          at,
          -Math.sin(yaw) * step,
          -Math.cos(yaw) * step,
          128,
          true,
          eye,
          walkingCollides,
          chair ? 1.48 : 1.8,
          chair
        );
        at.y = sampleWalkingGroundHeight(at.x, at.z, 128) + eye;
      }
    }
    throw Error('Never reached the roller. Last position: ' + JSON.stringify(at));
  }
);

it.each([
  [11.93, 180.34, 'hall', '42 to Mill'],
  [9.98, 180.68, 'hall', '42 to Mill'],
  [27.7, 136.9, 'meadowStop', '42 to Meadow'],
  [27.27, 137.47, 'meadowStop', '42 · Mill'],
  [12.69, 180.4, 'hall', '42 · Meadow'],
] as const)(
  'uses the bus call area at (%s, %s), including its road-side limit',
  (x, z, goal, label) => {
    vi.useFakeTimers();
    writeFirstPersonPose(x, z, 0);
    useUIStore.setState({ showMiniMap: true, fpsMode: true });
    render(<MiniMap />);
    const box = screen.getByRole('combobox', { name: 'Destination' });
    fireEvent.change(box, { target: { value: goal } });
    act(() => useUIStore.getState().setShowMiniMap(false));
    expect(screen.getByRole('status')).toHaveTextContent(label);
  }
);

it('offers the lift over its actual landing, then yields to a drill closure', () => {
  vi.useFakeTimers();
  const cam = new PerspectiveCamera();
  const [x, z] = destinations.lift;
  const installed = galleryLift.installed,
    drill = galleryLift.drill;
  cam.position.set(x + 0.8, SEATED_EYE, z);
  try {
    galleryLift.installed = true;
    galleryLift.drill = false;
    galleryLift.carry(cam, SEATED_EYE, 0);
    writeFirstPersonPose(cam.position.x, z, 0);
    useUIStore.setState({ showMiniMap: true, fpsMode: true });
    render(<MiniMap />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), {
      target: { value: 'gallery' },
    });
    act(() => useUIStore.getState().setShowMiniMap(false));
    expect(screen.getByRole('status')).toHaveTextContent('Lift to the gallery');
    galleryLift.drill = true;
    act(() => {
      galleryLift.carry(cam, SEATED_EYE, 0);
    });
    expect(screen.queryByRole('status')).toBeNull();
    galleryLift.drill = false;
    act(() => {
      galleryLift.carry(cam, SEATED_EYE, 0);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Lift to the gallery');
  } finally {
    galleryLift.installed = installed;
    galleryLift.drill = drill;
  }
});
