/** Art entry H3: what a click meets, and that any touch hands the view back. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { QUIET_ROOM } from '../../constants/accessibilityLayout';
import { CAMERA_DEPTH } from '../../constants/renderLayers';
import { setLocale } from '../../i18n';
import { setVisualTerm } from '../../runtime/visualTerms';
import { useUIStore } from '../../stores/uiStore';
import { clearReach, sightSolids } from './cameraSolids';
import { pickRide, Ride } from './Ride';
import { RideControls } from './RideControls';
import { playFilm, rideAlong, useRideStore } from './rideStore';
import { rideSubjects } from './rideSubjects';

const rig = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  frames: new Set<(state: unknown, delta: number) => void>(),
}));
vi.mock('@react-three/fiber', async () => {
  const { useEffect } = await import('react');
  return {
    useThree: (pick: (s: unknown) => unknown) => pick(rig.state),
    useFrame: (callback: (state: unknown, delta: number) => void) =>
      useEffect(() => {
        rig.frames.add(callback);
        return () => void rig.frames.delete(callback);
      }),
  };
});
vi.mock('./viewDissolve', () => ({
  dissolveView: (_gl: unknown, _now: unknown, atCut: () => void) => atCut(),
  endDissolve: () => {},
}));

const scene = new THREE.Scene();
const truck = new THREE.Group();
truck.name = 'shipping-truck';
truck.add(new THREE.Object3D());
scene.add(truck);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 500);
const canvas = document.createElement('canvas');
const controls = { current: { target: new THREE.Vector3() } };
const run = (frames: number) =>
  act(() => {
    for (let i = 0; i < frames; i += 1) for (const frame of [...rig.frames]) frame({}, 1 / 60);
  });

beforeEach(() => {
  setLocale('en');
  setVisualTerm('artH3', 1);
  truck.position.set(18, 0, 120);
  truck.visible = true;
  camera.position.set(40, 20, 160);
  camera.lookAt(truck.position);
  camera.updateMatrixWorld();
  scene.updateMatrixWorld(true);
  rig.state = {
    camera,
    scene,
    gl: { domElement: canvas },
    clock: { elapsedTime: 0 },
    size: { width: 1280, height: 720 },
  };
});
afterEach(() => {
  cleanup();
  setVisualTerm('artH3', 0);
});

const start = () => {
  render(
    <>
      <Ride controls={controls} />
      <RideControls />
    </>
  );
  act(() => rideAlong('shipping-truck'));
  run(180);
  expect(useRideStore.getState().riding).toBe('shipping-truck');
};

it('meets a truck in the open, and none behind the hall', () => {
  const middle = new THREE.Vector2(0, 0);
  expect(pickRide(scene, camera, middle, 400)?.id).toBe('shipping-truck');
  expect(pickRide(scene, camera, middle.set(0.8, 0.8), 400)).toBeUndefined();
  camera.position.set(18, 6, -120);
  camera.lookAt(18, 2, 120);
  camera.updateMatrixWorld();
  expect(pickRide(scene, camera, middle.set(0, 0), 400)).toBeUndefined();
});

it('meets the engine through the open door of the station hall, and not through its walls or roof', () => {
  // At the platform on track 2, as she stands at ten o'clock.
  const engine = new THREE.Group();
  engine.name = 'railway-engine';
  engine.add(new THREE.Object3D());
  engine.position.set(160.3, 0, 71.8);
  const yard = new THREE.Scene();
  yard.add(engine);
  yard.updateMatrixWorld(true);
  const from = (x: number, z: number) => {
    camera.position.set(x, 3.08, z);
    camera.lookAt(160.3, 2.4, 67.8);
    camera.updateMatrixWorld();
    return pickRide(yard, camera, new THREE.Vector2(0, 0), 120)?.id;
  };
  expect(from(145.8, 61)).toBe('railway-engine');
  expect(from(147.4, 58)).toBeUndefined();
  expect(clearReach([145, 2.6, 61.5], [144, 40, 61.5], sightSolids(), 0)).toBeLessThan(1);
});

it('settles behind the truck, goes with it, and tells the controls where it looks', () => {
  start();
  const before = camera.position.clone();
  for (let i = 0; i < 60; i += 1) {
    truck.position.z += 0.1;
    run(1);
  }
  expect(camera.position.z - before.z).toBeGreaterThan(5);
  expect(camera.position.distanceTo(truck.position)).toBeLessThan(26);
  const ahead = camera.getWorldDirection(new THREE.Vector3());
  const { target } = controls.current;
  expect(target.y).toBeGreaterThanOrEqual(0.5);
  expect(target.distanceTo(camera.position)).toBeGreaterThan(15);
  expect(target.clone().sub(camera.position).normalize().dot(ahead)).toBeCloseTo(1, 5);
  expect(screen.getByTestId('ride-bar').textContent).toContain('Shipping truck');
});

it.each([
  ['a press', () => fireEvent.pointerDown(document.body)],
  ['the wheel', () => fireEvent.wheel(document.body)],
  ['a key', () => fireEvent.keyDown(document.body, { key: 'w' })],
])('hands the view back at %s, and stays put', (_name, touch) => {
  start();
  touch();
  expect(useRideStore.getState().riding).toBeNull();
  const left = camera.position.clone();
  truck.position.z += 5;
  run(30);
  expect(camera.position.distanceTo(left)).toBe(0);
});

it('meets somebody in the staff room through its window, and not through its walls or roof', () => {
  const person = new THREE.Group();
  person.name = 'mill-quality-bench';
  person.position.set(-13.5, 0, -31);
  const room = new THREE.Scene();
  room.add(person);
  room.updateMatrixWorld(true);
  const from = (x: number, y: number, z: number) => {
    camera.position.set(x, y, z);
    camera.lookAt(-13.5, 1.25, -31);
    camera.updateMatrixWorld();
    return pickRide(room, camera, new THREE.Vector2(0, 0), 60)?.id;
  };
  expect(from(-13.5, 1.7, -25)).toBe('mill-quality-bench');
  expect(from(-19, 1.7, -30)).toBeUndefined();
  expect(from(-13.5, 14, -28)).toBeUndefined();
});

it('never cuts open whoever it is pressed against, and gives the orbit view its own depth back', () => {
  const person = new THREE.Group();
  person.name = 'mill-packing-quiet';
  const [x, , z] = QUIET_ROOM.centre;
  scene.add(person);
  render(<Ride controls={controls} />);
  const go = (frames: number, turn: number) => {
    let nearest = Infinity;
    for (let i = 0; i < frames; i += 1) {
      // Round about in the middle of the small room, to press the camera to every wall.
      person.position.set(x + Math.sin(i / 40) * 0.5, 0, z + Math.cos(i / 40) * 0.4);
      person.rotation.y = i * turn;
      scene.updateMatrixWorld(true);
      run(1);
      const away = camera.position.distanceTo(new THREE.Vector3(...person.position).setY(1.25));
      nearest = Math.min(nearest, away);
      // The body is 40 cm deep towards the camera, arms and all.
      if (away > 0.65) expect(camera.near).toBeLessThan(away - 0.4);
      expect(camera.near).toBeGreaterThanOrEqual(0.2);
    }
    return nearest;
  };
  scene.updateMatrixWorld(true);
  person.position.set(x, 0, z);
  act(() => rideAlong('mill-packing-quiet'));
  expect(go(600, 0.02)).toBeLessThan(1.2);
  act(() => useRideStore.setState({ riding: null }));
  expect(camera.near).toBe(CAMERA_DEPTH.near);

  act(() => rideAlong('mill-packing-quiet'));
  go(120, 0.02);
  // Setting off on foot: the walk notes the orbit view's own depth, so it is back before that.
  let noted = 0;
  const stop = useUIStore.subscribe((s) => {
    if (s.fpsMode) noted = camera.near;
  });
  act(() => useUIStore.getState().setFpsMode(true));
  stop();
  expect(useRideStore.getState().riding).toBeNull();
  expect(noted).toBe(CAMERA_DEPTH.near);
  act(() => useUIStore.getState().setFpsMode(false));
  scene.remove(person);
});

it('keeps riding when its own bar is used, and ends when the truck has gone', () => {
  start();
  const film = screen.getByRole('button', { name: 'Film' });
  fireEvent.pointerDown(film);
  fireEvent.click(film);
  expect(useRideStore.getState()).toMatchObject({ riding: 'shipping-truck', film: true });
  fireEvent.click(film);
  expect(useRideStore.getState().film).toBe(false);
  truck.visible = false;
  run(2);
  expect(useRideStore.getState().riding).toBeNull();
});

it('goes with one sack down the line, on a slow machine too', () => {
  const sacks = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.Material(), 6);
  sacks.name = 'belt-sacks';
  const at = new THREE.Matrix4();
  const place = (travel: number) => {
    for (let i = 0; i < 6; i += 1) sacks.setMatrixAt(i, at.makeTranslation(i * 3 + travel, 1, 0));
  };
  place(0);
  scene.add(sacks);
  scene.updateMatrixWorld(true);
  const sack = rideSubjects(scene).find((s) => s.kind === 'sack')!;
  const seen = new THREE.Vector3();
  for (let i = 1; i <= 20; i += 1) {
    place(i * 0.9);
    expect(sack.read(seen)).toBe(true);
    expect(seen.x).toBeCloseTo(i * 0.9);
  }
  scene.remove(sacks);
});

it('passes from one journey to the next as a film, until a touch', () => {
  const tractor = new THREE.Group();
  tractor.name = 'valley-tractor';
  tractor.add(new THREE.Object3D());
  tractor.position.set(-60, 0, 150);
  scene.add(tractor);
  render(<Ride controls={controls} />);
  act(() => playFilm());
  const seen: (string | null)[] = [];
  for (let second = 0; second < 62; second += 1) {
    for (let i = 0; i < 10; i += 1) {
      truck.position.z += 0.05;
      tractor.position.z += 0.05;
      scene.updateMatrixWorld(true);
      run(6);
    }
    const { riding } = useRideStore.getState();
    if (seen.at(-1) !== riding) seen.push(riding);
  }
  expect(seen).toEqual([
    'shipping-truck',
    'valley-tractor',
    'shipping-truck',
    'valley-tractor',
    'shipping-truck',
  ]);
  scene.remove(tractor);
});
