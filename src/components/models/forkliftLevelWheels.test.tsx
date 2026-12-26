import { act, advance, createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { createForkliftHandling, rockForklift } from './forkliftHandling';
import { ForkliftModel } from './ForkliftModel';

vi.mock('../../utils/modelLoader', async (original) => ({
  ...(await original<typeof import('../../utils/modelLoader')>()),
  // Not loaded yet, or not there at all: the stand-in is drawn above Low.
  useModelAvailable: () => false,
}));

const { graphics } = useGraphicsStore.getState();
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend(THREE as never);
});
afterAll(() => {
  useGraphicsStore.setState({ graphics });
  vi.unstubAllGlobals();
});

it.each(['low', 'medium'] as const)(
  'keeps the plain forklift’s wheels on the floor while its body rocks, on %s',
  async (quality) => {
    useGraphicsStore.setState({ graphics: { ...graphics, quality } });
    const canvas = {} as HTMLCanvasElement;
    const root = createRoot(canvas);
    await root.configure({
      gl: {
        domElement: canvas,
        render: vi.fn(),
        setSize: vi.fn(),
        setPixelRatio: vi.fn(),
      } as never,
      frameloop: 'never',
      dpr: 1,
      size: { width: 64, height: 64, top: 0, left: 0 },
    });
    const handling = createForkliftHandling();
    const vehicle = new THREE.Group();
    await act(async () => {
      root.render(
        <primitive object={vehicle}>
          <group name="body">
            <ForkliftModel isMoving={false} handling={handling} load="supplies" />
          </group>
        </primitive>
      );
    });
    handling.body = vehicle.getObjectByName('body') as THREE.Group;
    const { body, ground } = handling;
    expect(ground).not.toBeNull();
    const stand = (part: THREE.Object3D) => {
      vehicle.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(part, true);
    };
    await act(async () => advance(0.1));
    const wheels = stand(ground!);
    const whole = stand(body);
    // Both axles are in it.
    expect(wheels.max.z - wheels.min.z).toBeGreaterThan(1.9);

    handling.sway.pitch = 0.05;
    rockForklift(handling, vehicle, 0, false, 0);
    const rocked = stand(ground!);
    for (const end of ['min', 'max'] as const)
      for (const axis of ['x', 'y', 'z'] as const)
        expect(rocked[end][axis], `${end} ${axis}`).toBeCloseTo(wheels[end][axis], 3);
    // The body itself did rock.
    expect(Math.abs(stand(body).max.z - whole.max.z)).toBeGreaterThan(0.01);

    await act(async () => root.unmount());
    expect(handling.ground).toBeNull();
  }
);
