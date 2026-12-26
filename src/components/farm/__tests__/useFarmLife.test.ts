import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import type { RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { FARM_KINDS, HEN_RAMP, type FarmKind } from '../../../simulation/farmDay';
import { farmVisitors } from '../../../simulation/farmVisitors';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { playCritterSound } from '../../../utils/critterAudio';
import { firstPersonPose } from '../../../utils/firstPersonPose';
import { useFarmLife } from '../useFarmLife';

vi.mock('../../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));

const COUNT: Record<FarmKind, number> = { hen: 5, pig: 3, cow: 3, sheep: 4, horse: 1 };
const [FARM_X, , FARM_Z] = SITE_LAYOUT.landmarks.farm.position;

function mount(strains = false) {
  const roots = {} as Record<FarmKind, { current: THREE.Group }[]>;
  const rigs = {} as Record<FarmKind, { current: { setPose: ReturnType<typeof vi.fn> } | null }[]>;
  for (const kind of FARM_KINDS) {
    roots[kind] = Array.from({ length: COUNT[kind] }, (_, i) => {
      const group = new THREE.Group();
      group.position.set(i, 0, 40);
      group.rotation.y = 0.25;
      return { current: group };
    });
    rigs[kind] = roots[kind].map(() => ({
      current: { setPose: vi.fn((pose: object) => ({ ...pose })) },
    }));
  }
  const bodies = Object.fromEntries(
    FARM_KINDS.map((kind) => [kind, { roots: roots[kind], rigs: rigs[kind] }])
  ) as unknown as Parameters<typeof useFarmLife>[1];
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(FARM_X, 5, FARM_Z + 20);
  const state = { camera } as unknown as RootState;
  const hook = renderHook(({ on }) => useFarmLife(on, bodies, {}, strains), {
    initialProps: { on: true },
  });
  const run = (seconds: number, calm = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) hook.result.current!.update(state, 1 / 60, calm);
  };
  // The farm reuses one pose object, so each call's own copy is what counts.
  const pose = (kind: FarmKind, i: number) =>
    rigs[kind][i].current!.setPose.mock.results.at(-1)!.value;
  return { roots, rigs, hook, run, pose, camera };
}
const sky = (gameTime: number, weather = 'clear', gameSpeed = 30) =>
  useGameSimulationStore.setState({
    gameDay: 1,
    gameTime,
    weather: weather as 'clear',
    gameSpeed,
    isTabVisible: true,
  });

const before = useGameSimulationStore.getState();
beforeEach(() => vi.mocked(playCritterSound).mockClear());
afterEach(() => {
  cleanup();
  firstPersonPose.active = false;
  farmVisitors.clear();
  useGameSimulationStore.setState(before, true);
});

describe('the farm frame', () => {
  it('has hens in and cows lying at ten at night on the first frame, even when held', () => {
    sky(22, 'clear', 0);
    const { roots, run, pose } = mount();
    run(1 / 60);
    expect(roots.hen.map((r) => r.current.visible)).toEqual(Array(5).fill(false));
    expect([0, 1, 2].filter((i) => pose('cow', i).lieRear === 1).length).toBeGreaterThanOrEqual(2);
  });

  it('has the hens back out and the cows up in the morning', () => {
    sky(4);
    const { roots, run, pose } = mount();
    run(1);
    for (let hour = 5; hour < 8.4; hour += 0.2) {
      sky(hour);
      run(12);
    }
    expect(roots.hen.map((r) => r.current.visible)).toEqual(Array(5).fill(true));
    for (const { current } of roots.hen) expect(current.position.x).toBeGreaterThan(HEN_RAMP.foot);
    expect([0, 1, 2].map((i) => pose('cow', i).lieRear)).toEqual([0, 0, 0]);
  });

  it('stands still while the game is held, and takes up where it was', () => {
    sky(11);
    const { roots, run } = mount();
    run(30);
    const was = roots.cow.map((r) => r.current.position.clone());
    sky(11, 'clear', 0);
    run(20);
    roots.cow.forEach((r, i) => expect(r.current.position).toEqual(was[i]));
    sky(11);
    run(1 / 60);
    roots.cow.forEach((r, i) => expect(r.current.position.distanceTo(was[i])).toBeLessThan(0.05));
  });

  it('poses a body that arrives late, in the middle of a held game', () => {
    sky(22, 'clear', 0);
    const { rigs, run } = mount();
    const late = rigs.cow[0].current;
    rigs.cow[0].current = null;
    run(0.1);
    rigs.cow[0].current = late;
    run(0.1);
    expect(late!.setPose).toHaveBeenCalled();
    expect(late!.setPose.mock.results.at(-1)!.value).toMatchObject({ lieFront: 1, lieRear: 1 });
  });

  it('sends the hens out of the way of a player who walks among them, with one cluck', () => {
    sky(11);
    const { roots, run } = mount();
    run(1);
    const [hen] = roots.hen;
    const { x, z } = hen.current.position;
    firstPersonPose.active = true;
    for (let t = 0; t < 4; t += 1 / 60) {
      const away = Math.max(1.6, 6 - t * 2);
      firstPersonPose.x = FARM_X - (x + away);
      firstPersonPose.z = FARM_Z - z;
      run(1 / 60);
    }
    expect(Math.hypot(hen.current.position.x - x, hen.current.position.z - z)).toBeGreaterThan(0.5);
    expect(vi.mocked(playCritterSound).mock.calls).toEqual([['chicken']]);
  });

  it('notices anybody who is put in `farmVisitors`', () => {
    sky(11);
    const { roots, run, pose } = mount();
    run(1);
    const cow = roots.cow[1].current;
    farmVisitors.add({
      x: FARM_X - (cow.position.x + 5),
      z: FARM_Z - cow.position.z,
      speed: 1,
      size: 0,
    });
    run(4);
    expect(Math.abs(pose('cow', 1).look)).toBeGreaterThan(0.2);
  });

  it('puts animals where the hour has them, and no steps, for a player who asks for no motion', () => {
    sky(11);
    const { roots, run } = mount();
    run(5, true);
    const was = roots.cow.map((r) => r.current.position.clone());
    run(30, true);
    roots.cow.forEach((r, i) => expect(r.current.position).toEqual(was[i]));
    sky(12, 'rain');
    run(0.1, true);
    roots.cow.forEach((r) => expect(r.current.position.z).toBeLessThan(12.4));
  });

  it('asks nothing of a farm nobody can see', () => {
    sky(11);
    const { rigs, run, camera } = mount();
    camera.position.set(FARM_X - 260, 5, FARM_Z);
    run(1);
    expect(rigs.cow[0].current!.setPose).not.toHaveBeenCalled();
  });

  it('puts every body back when it is switched off', () => {
    sky(22);
    const { roots, run, hook } = mount();
    run(1);
    expect(roots.hen[2].current.position.x).toBe(HEN_RAMP.dark);
    hook.rerender({ on: false });
    expect(hook.result.current).toBeNull();
    const hen = roots.hen[2].current;
    expect(hen.position.toArray()).toEqual([2, 0, 40]);
    expect(hen.visible).toBe(true);
    expect([hen.rotation.y, hen.rotation.order]).toEqual([0.25, 'XYZ']);
  });

  it('has young and blinks only with coats of their own (G7), and sleep shuts the eyes', () => {
    sky(23, 'clear', 0);
    const plain = mount();
    plain.run(0.1);
    expect(plain.hook.result.current!.young).toBeNull();
    expect(plain.pose('cow', 0)).not.toHaveProperty('blink');
    const { hook, run, pose } = mount(true);
    run(0.1);
    // The lambs' mothers live in the flock's field (G4).
    expect(hook.result.current!.young!.young).toHaveLength(4);
    const down = [0, 1, 2].filter((i) => pose('cow', i).lieRear === 1);
    for (const i of down) expect(pose('cow', i).blink).toBe(1);
    expect(down.length).toBeGreaterThan(1);
  });
});
