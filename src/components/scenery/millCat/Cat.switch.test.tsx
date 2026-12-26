import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CAT_SPOTS } from '../../../simulation/millCatRound';
import { setVisualTerm } from '../../../runtime/visualTerms';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { Cat } from '../Cat';

vi.mock('../../models/RiggedCreatureModel', () => ({
  CreatureBody: () => <group name="old-sitting-cat" />,
}));
vi.mock('../../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));

// The real reconciler over a renderer that draws nothing.
const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({
    Group: THREE.Group,
    Mesh: THREE.Mesh,
    BoxGeometry: THREE.BoxGeometry,
    SphereGeometry: THREE.SphereGeometry,
    MeshBasicMaterial: THREE.MeshBasicMaterial,
    MeshStandardMaterial: THREE.MeshStandardMaterial,
  });
});
afterEach(async () => {
  await stop();
  setVisualTerm('artG3', 0);
  setVisualTerm('artG3curl', 1);
  useGameSimulationStore.setState({
    gameTime: before.gameTime,
    gameDay: before.gameDay,
    gameSpeed: before.gameSpeed,
  });
});
afterAll(() => vi.unstubAllGlobals());

const VILLAGE: [number, number, number] = [-190, -0.023, 0];
async function mount(hour: number, eye: THREE.Vector3) {
  useGameSimulationStore.setState({
    gameTime: hour,
    gameDay: 1,
    gameSpeed: 30,
    isTabVisible: true,
  });
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let scene!: THREE.Scene;
  await act(async () => {
    const store = root.render(
      <group position={VILLAGE}>
        <Cat position={[-10, 0.8, -4.3]} rotation={2.5} color="#1a1a1a" />
        <Cat position={[6.25, 0, -1]} rotation={0.5} color="#f97316" pose="sleeping" />
      </group>
    );
    const state = store.getState();
    scene = state.scene;
    state.camera.position.copy(eye);
  });
  stop = async () => {
    await act(async () => root.unmount());
    stop = async () => {};
  };
  let clock = 0;
  const tick = async (frames: number) => {
    for (let i = 0; i < frames; i += 1) await act(async () => void advance((clock += 1 / 60)));
    scene.updateMatrixWorld(true);
  };
  await tick(2);
  return { scene, tick };
}
const found = (scene: THREE.Scene, name: string) => scene.getObjectByName(name) !== undefined;

describe('the switch of the two cats', () => {
  it('off, leaves both cats as they were and makes nothing of the new ones', async () => {
    setVisualTerm('artG3', 0);
    const { scene } = await mount(12, new THREE.Vector3(-198, 1.6, -3));
    expect(found(scene, 'old-sitting-cat')).toBe(true);
    expect(found(scene, 'sleeping-cat-craft')).toBe(true);
    expect(found(scene, 'mill-cat-far')).toBe(false);
    expect(found(scene, 'curled-cat')).toBe(false);
  });

  it('on, puts the tabby where its hour says, in the world and not in the village', async () => {
    setVisualTerm('artG3', 1);
    for (const [hour, spot] of [
      [12, 'well'],
      [16, 'yard'],
      [23, 'bench'],
    ] as const) {
      const to = CAT_SPOTS[spot];
      const { scene } = await mount(hour, new THREE.Vector3(to.x + 14, 1.6, to.z + 14));
      expect(found(scene, 'old-sitting-cat')).toBe(false);
      expect(found(scene, 'sleeping-cat-craft')).toBe(false);
      expect(found(scene, 'curled-cat')).toBe(true);
      const at = new THREE.Vector3().setFromMatrixPosition(
        scene.getObjectByName('creature-cat')!.matrixWorld
      );
      expect(at.distanceTo(new THREE.Vector3(to.x, to.y, to.z)), spot).toBeLessThan(0.01);
      await stop();
    }
  }, 60_000);

  it('draws nothing of a cat too far off to see', async () => {
    setVisualTerm('artG3', 1);
    const { scene } = await mount(12, new THREE.Vector3(0, 2, 0));
    expect(scene.getObjectByName('creature-cat')!.visible).toBe(false);
  }, 60_000);

  it('lets the sleeping cat keep its old shape on its own', async () => {
    setVisualTerm('artG3', 1);
    setVisualTerm('artG3curl', 0);
    const { scene } = await mount(12, new THREE.Vector3(0, 2, 0));
    expect(found(scene, 'mill-cat-far')).toBe(true);
    expect(found(scene, 'sleeping-cat-craft')).toBe(true);
    expect(found(scene, 'curled-cat')).toBe(false);
  }, 60_000);
});
