/** Art entry F1: the opening on the wheat, who sees it and what it leaves alone. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  FILM_FROM,
  FILM_HOUR,
  FILM_SECONDS,
  frameOpening,
  isNewcomer,
  STILL_SECONDS,
  useOpeningFilm,
} from './openingScene';
import { OpeningFilm, OpeningSkip } from './OpeningFilm';
import { millTourMessages } from '../MillTour.messages';
import { MILL_SHOTS } from '../millTourPath';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  shownCropHour,
  shownHour,
  shownPace,
  showHour,
  skySeconds,
} from '../../runtime/openingHour';
import { sampleFarmHarvest } from '../../simulation/farmHarvest';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useUIStore } from '../../stores/uiStore';

const rig = vi.hoisted(() => {
  window.history.replaceState(null, '', '/?terms=F1,F1view&opening=1');
  return {
    state: {
      camera: null as unknown as THREE.PerspectiveCamera,
      gl: {},
    },
    frame: null as ((state: unknown, delta: number) => void) | null,
    startup: { ready: false, opened: false, prepared: false, settleFrames: 0 },
    reduced: false,
  };
});
vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (state: unknown) => unknown) => pick(rig.state),
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    rig.frame = callback;
  },
}));
vi.mock('./viewDissolve', () => ({
  dissolveView: (_gl: unknown, _now: unknown, atCut: () => void) => atCut(),
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => rig.reduced }));
vi.mock('../../utils/startupReadiness', async (whole) => ({
  ...(await whole<object>()),
  getStartupSnapshot: () => rig.startup,
}));

const target = new THREE.Vector3();
const stage = () => useOpeningFilm.getState().stage;
/** Runs frames until the film is over, or for so long. Gives the seconds it took. */
function run(seconds = 60) {
  let at = 0;
  while (stage() !== 'off' && at < seconds) {
    act(() => rig.frame?.({}, 1 / 60));
    at += 1 / 60;
  }
  return at;
}
const open = () =>
  render(
    <>
      <OpeningFilm controls={{ current: { target } as never }} />
      <OpeningSkip onGesture={sound} />
    </>
  );
const sound = vi.fn();

beforeEach(() => {
  rig.state.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 2000);
  rig.startup = { ready: false, opened: false, prepared: false, settleFrames: 0 };
  rig.reduced = false;
  sound.mockClear();
  useOpeningFilm.setState({ stage: 'waiting' });
  useUIStore.setState({ fpsMode: false });
});
afterEach(() => {
  cleanup();
  showHour(null);
});

it('is for a newcomer at the plain address, and for nobody else unless asked for', () => {
  const kept = (...names: string[]) => ({
    getItem: (key: string) => (names.includes(key) ? '{}' : null),
  });
  expect(isNewcomer('', kept(), false)).toBe(true);
  expect(isNewcomer('?lang=pt-BR&utm_source=x', kept('millos-graphics'), false)).toBe(true);
  expect(isNewcomer('', kept('millos-ui'), false)).toBe(false);
  expect(isNewcomer('', kept('millos-autonomous-simulation'), false)).toBe(false);
  expect(isNewcomer('', undefined, false)).toBe(false);
  expect(isNewcomer('', kept(), true)).toBe(false);
  expect(isNewcomer('?case=sieve', kept(), false)).toBe(false);
  expect(isNewcomer('?opening=0', kept(), false)).toBe(false);
  expect(isNewcomer('?opening=1', kept('millos-ui'), true)).toBe(true);
});

it('has the wheat, the whole windmill and the mill in every frame', () => {
  const { camera } = rig.state;
  for (let t = 0; t <= FILM_SECONDS; t += 0.25) {
    frameOpening(camera, t);
    const seen = {
      tower: [4, 43, 50],
      hall: [30, 20, 50],
      sailTop: [57, 14, 135],
      windmillFoot: [60, 0.5, 135],
      wheat: [66, 1, 156],
    };
    for (const [name, [x, y, z]] of Object.entries(seen)) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      expect(p.z, name).toBeLessThan(1);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${name} at ${t}`).toBeLessThan(0.97);
    }
    // Never down among the stalks: the ears stand 1.2 m high.
    expect(camera.position.y).toBeGreaterThan(1.4);
  }
});

it('lets the scarecrow in small, once, and stands it clear of the barn door', () => {
  const { camera } = rig.state;
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera);
  let inside = false;
  for (let t = 0; t <= FILM_SECONDS; t += 0.1) {
    frameOpening(camera, t);
    const edge = at(74, 1.8, 162).x;
    if (inside) expect(edge, `still in at ${t}`).toBeLessThan(1);
    else if (edge < 1) {
      inside = true;
      // Two fifths of the picture's height as its near arm comes in; it was over half.
      expect((at(75, 3.1, 162).y - at(75, 0, 162).y) / 2).toBeLessThan(0.4);
    }
  }
  expect(at(76, 1.8, 162).x).toBeLessThan(0.95);
  expect(at(74, 1.8, 162).x).toBeGreaterThan(at(77, 1, 126).x);
});

it('waits for the cover, plays, and gives the plant back its own hour and view', () => {
  const plant = JSON.stringify(useGameSimulationStore.getState());
  open();
  // Behind the cover the views that come after it are drawn first, in their own light, so that
  // the melt into them does not stall.
  for (const view of ['overview', 'silos'] as const) {
    rig.startup.settleFrames = 0;
    run(1);
    expect(rig.state.camera.position.toArray(), view).toEqual(SITE_LAYOUT.cameras[view].position);
    expect(shownHour(10)).toBe(10);
    rig.startup.settleFrames = 5;
    run(0.1);
  }
  run(1);
  expect(stage()).toBe('waiting');
  expect(rig.state.camera.position.toArray()).toEqual(FILM_FROM.eye);
  expect(shownHour(10)).toBe(FILM_HOUR);
  expect(shownPace(0)).toBeGreaterThan(0);
  // The wheat is whole, though at the hour of this light it is half down.
  expect(sampleFarmHarvest(shownCropHour(10)).fraction).toBeLessThan(0.05);
  expect(sampleFarmHarvest(FILM_HOUR).fraction).toBeGreaterThan(0.3);

  rig.startup.ready = true;
  let seconds = run(FILM_SECONDS + 0.5);
  // A stall as the light changes is not taken off the melt.
  act(() => rig.frame?.({}, 5));
  expect(stage()).toBe('melting');
  seconds += run();
  expect(seconds).toBeGreaterThan(FILM_SECONDS);
  expect(seconds).toBeLessThan(FILM_SECONDS + 3);
  const { position, target: aim, fov } = SITE_LAYOUT.cameras.overview;
  expect(rig.state.camera.position.toArray()).toEqual(position);
  expect(rig.state.camera.fov).toBe(fov);
  expect(target.toArray()).toEqual(aim);
  expect(shownHour(10)).toBe(10);
  expect(shownPace(0)).toBe(0);
  // The sky is handed the time to arrive at once, and then its own seconds again.
  expect(skySeconds(0.016)).toBeGreaterThan(10);
  expect(skySeconds(0.016)).toBe(0.016);
  expect(JSON.stringify(useGameSimulationStore.getState())).toBe(plant);
});

it('ends on any key or click, which nothing underneath hears but the sound', () => {
  const underneath = vi.fn();
  window.addEventListener('keydown', underneath);
  const { getByRole } = open();
  rig.startup.ready = true;
  run(1);
  fireEvent.keyDown(document.body, { key: 'Shift' });
  fireEvent.keyDown(document.body, { key: 'r', metaKey: true });
  expect(stage()).toBe('playing');
  underneath.mockClear();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(underneath).not.toHaveBeenCalled();
  expect(sound).toHaveBeenCalledOnce();
  expect(run()).toBeLessThan(1.2);
  expect(shownHour(10)).toBe(10);
  window.removeEventListener('keydown', underneath);

  act(() => useOpeningFilm.setState({ stage: 'playing' }));
  fireEvent.click(getByRole('button', { name: 'Skip the opening' }));
  expect(stage()).toBe('melting');
});

it('stands still, and for less long, for reduced motion or a machine opened early', () => {
  for (const early of [false, true]) {
    rig.reduced = !early;
    rig.startup = { ready: !early, opened: true, prepared: true, settleFrames: 0 };
    act(() => useOpeningFilm.setState({ stage: 'waiting' }));
    open();
    run(2);
    expect(rig.state.camera.position.toArray()).toEqual(FILM_FROM.eye);
    expect(run()).toBeLessThan(STILL_SECONDS + 1);
    cleanup();
  }
  // Skipped on such a machine, it is over in one frame: a melt would take that machine many seconds.
  act(() => useOpeningFilm.setState({ stage: 'waiting' }));
  open();
  run(1);
  fireEvent.keyDown(document.body, { key: ' ' });
  expect(run()).toBeLessThan(0.02);
  expect(rig.state.camera.position.toArray()).toEqual(SITE_LAYOUT.cameras.overview.position);
});

it('leaves somebody who starts on foot where they stand', () => {
  useUIStore.setState({ fpsMode: true });
  rig.startup.ready = true;
  const before = rig.state.camera.position.toArray();
  open();
  expect(run()).toBeLessThan(0.1);
  expect(rig.state.camera.position.toArray()).toEqual(before);
  expect(shownHour(10)).toBe(10);
});

it('gives the tour the wheat first, named in both languages', () => {
  expect(MILL_SHOTS.map((shot) => shot.name)).toEqual(
    expect.arrayContaining(['wheat', 'hall', 'castle'])
  );
  expect(MILL_SHOTS[0].name).toBe('wheat');
  expect(millTourMessages.en.wheat).toBe('The wheat field');
  expect(millTourMessages['pt-BR'].wheat).toBe('O campo de trigo');
});

it('keeps the clock tower whole and the long west wall in the main view', () => {
  const { position, target: aim, fov } = SITE_LAYOUT.cameras.overview;
  const { camera } = rig.state;
  camera.position.fromArray(position);
  camera.fov = fov;
  camera.lookAt(...aim);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // Its tip stays under the bar along the top of the screen.
  expect(new THREE.Vector3(0, 45, 48).project(camera).y).toBeLessThan(0.85);
  // The west wall, end to end and seen from the side as well as the front.
  const { minX, minZ, maxZ } = SITE_LAYOUT.factory.bounds;
  const across = (z: number) => new THREE.Vector3(minX, 10, z).project(camera).x;
  expect(across(minZ)).toBeGreaterThan(-0.95);
  expect(across(maxZ) - across(minZ)).toBeGreaterThan(0.15);
});
