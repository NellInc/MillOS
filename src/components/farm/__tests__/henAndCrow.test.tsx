import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { CROW_PERCH } from '../../../simulation/crowFlight';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useMotionPreferenceStore } from '../../../stores/motionPreferenceStore';
import { firstPersonPose } from '../../../utils/firstPersonPose';
import { Chicken } from '../../FarmArea';
import { FieldCrow } from '../FieldCrow';

vi.mock('../../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));
vi.mock('../../shared/SceneText', () => ({ SceneText: () => null }));
vi.mock('../../models/RiggedCreatureModel', async (original) => ({
  ...(await original<object>()),
  CreatureBody: () => null,
}));

const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh });
});
afterEach(async () => {
  await stop();
  firstPersonPose.active = false;
  useMotionPreferenceStore.setState({ mode: 'system' });
  useGameSimulationStore.setState(before, true);
  document.body.style.cursor = 'auto';
});
afterAll(() => vi.unstubAllGlobals());

async function open(children: ReactNode) {
  useGameSimulationStore.setState({ gameTime: 11, gameDay: 1, gameSpeed: 30, isTabVisible: true });
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  await act(async () => {
    store = root.render(children);
  });
  stop = async () => {
    await act(async () => root.unmount());
    stop = async () => {};
  };
  let now = 0;
  const run = (seconds: number) =>
    act(async () => {
      for (let t = 0; t < seconds; t += 1 / 60) advance((now += 1 / 60));
    });
  return { ...store.getState(), run };
}

it('sets the crow back on its hat when the player asks for no motion while it is up', async () => {
  const { scene, run } = await open(<FieldCrow fallback={null} />);
  const crow = scene.getObjectByName('scarecrow-crow')!;
  await run(0.1);
  Object.assign(firstPersonPose, { active: true, x: 2, z: 0 });
  await run(5);
  expect(crow.position.y).toBeGreaterThan(7);
  await act(async () => useMotionPreferenceStore.setState({ mode: 'reduce' }));
  await run(0.1);
  expect(crow.position.toArray()).toEqual([CROW_PERCH.x, CROW_PERCH.y, CROW_PERCH.z]);
});

it('neither moves the crow nor looks for combines while nobody is near enough to see it', async () => {
  const { scene, camera, run } = await open(<FieldCrow fallback={null} />);
  const crow = scene.getObjectByName('scarecrow-crow')!;
  const search = vi.spyOn(scene, 'traverse');
  camera.position.set(0, 5, 260);
  Object.assign(firstPersonPose, { active: true, x: 2, z: 0 });
  await run(5);
  expect(search).not.toHaveBeenCalled();
  expect(crow.position.y).toBe(CROW_PERCH.y);
  camera.position.set(0, 5, 30);
  await run(1);
  expect(search).toHaveBeenCalled();
  expect(crow.position.y).toBeGreaterThan(CROW_PERCH.y);
});

it('leaves a click and the pointer alone while the hen is shut in', async () => {
  const pet = vi.fn(),
    stopPropagation = vi.fn(),
    hen = { current: null as THREE.Group | null };
  await open(
    <Chicken
      position={[0, 0, 0]}
      groupRef={hen}
      animRef={{ current: null }}
      rigRef={{ current: null }}
      onClick={pet}
    />
  );
  const { handlers } = (
    hen.current as unknown as {
      __r3f: { handlers: Record<'onClick' | 'onPointerOver', (event: object) => void> };
    }
  ).__r3f;
  hen.current!.visible = false;
  handlers.onPointerOver({});
  handlers.onClick({ stopPropagation });
  expect(document.body.style.cursor).not.toBe('pointer');
  expect(stopPropagation).not.toHaveBeenCalled();
  expect(pet).not.toHaveBeenCalled();
  hen.current!.visible = true;
  handlers.onPointerOver({});
  handlers.onClick({ stopPropagation });
  expect(document.body.style.cursor).toBe('pointer');
  expect(pet).toHaveBeenCalledTimes(1);
});
