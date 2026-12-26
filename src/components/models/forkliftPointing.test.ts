import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { useUIStore } from '../../stores/uiStore';
import { forkliftPoint } from '../../utils/forkliftPoint';
import { FORKLIFT_NUMBER_PLACES, forkliftNumberGeometry, paintedDigits } from './forkliftDigits';
import { forkliftNameShown } from './forkliftPointing';

const at = new THREE.Vector3(0, 0, 0);
const view = (x: number, z: number, lookX = 0) => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 500);
  camera.position.set(x, 1.6, z);
  camera.lookAt(lookX, 1.1, 0);
  camera.updateMatrixWorld(true);
  return camera;
};
const mouse = { x: 0, y: 0 };

describe('whose name floats over a forklift (B8)', () => {
  afterEach(() => {
    forkliftPoint.selectedId = null;
    useUIStore.setState({ fpsMode: false });
  });

  it('shows no name to somebody who is only passing', () => {
    expect(forkliftNameShown('forklift-1', at, { camera: view(0, 9), pointer: mouse }, false)).toBe(
      false
    );
  });

  it('shows it under the mouse, and lets it go once the truck has driven out from under', () => {
    const pointed = { camera: view(0, 9), pointer: mouse };
    expect(forkliftNameShown('forklift-1', at, pointed, true)).toBe(true);
    const gone = new THREE.Vector3(5, 0, 0);
    expect(forkliftNameShown('forklift-1', gone, pointed, true)).toBe(false);
  });

  it('shows it on the one selected and not on the other', () => {
    forkliftPoint.selectedId = 'forklift-2';
    const state = { camera: view(0, 9), pointer: mouse };
    expect(forkliftNameShown('forklift-2', at, state, false)).toBe(true);
    expect(forkliftNameShown('forklift-1', at, state, false)).toBe(false);
  });

  it('shows it on foot to whoever looks straight at it from near by', () => {
    useUIStore.setState({ fpsMode: true });
    const seen = (camera: THREE.Camera) =>
      forkliftNameShown('forklift-1', at, { camera, pointer: mouse }, false);
    expect(seen(view(0, 6))).toBe(true);
    expect(seen(view(0, 6, 3))).toBe(false);
    expect(seen(view(0, 20))).toBe(false);
    // Nor to somebody with their back to it.
    const away = view(0, 6);
    away.rotateY(Math.PI);
    away.updateMatrixWorld(true);
    expect(seen(away)).toBe(false);
  });
});

describe('the number painted on it (B8)', () => {
  it('reads from left to right on both flanks and the tail', () => {
    const { flank } = FORKLIFT_NUMBER_PLACES.authored;
    const position = forkliftNumberGeometry('01', 'authored').getAttribute('position');
    // The 0 is a ring of 22 points, two vertices each; the 1 has three.
    const perText = paintedDigits('01', 1).getAttribute('position').count;
    const zero = perText - 6;
    const middle = (from: number, count: number, axis: 'getX' | 'getZ') => {
      let sum = 0;
      for (let i = from; i < from + count; i += 1) sum += position[axis](i);
      return sum / count;
    };
    // Beside its +x flank the forks are to the left, so it reads toward the tail.
    expect(middle(0, zero, 'getX')).toBeCloseTo(flank.x, 5);
    expect(middle(0, zero, 'getZ')).toBeGreaterThan(middle(zero, 6, 'getZ'));
    expect(middle(perText, zero, 'getX')).toBeCloseTo(-flank.x, 5);
    expect(middle(perText, zero, 'getZ')).toBeLessThan(middle(perText + zero, 6, 'getZ'));
    expect(middle(perText * 2, zero, 'getX')).toBeGreaterThan(
      middle(perText * 2 + zero, 6, 'getX')
    );
  });

  it('faces outward everywhere', () => {
    for (const tier of ['authored', 'compact'] as const) {
      const flat = forkliftNumberGeometry('02', tier).toNonIndexed();
      const position = flat.getAttribute('position');
      const normal = flat.getAttribute('normal');
      const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
      for (let i = 0; i < position.count; i += 3) {
        a.fromBufferAttribute(position, i);
        b.fromBufferAttribute(position, i + 1).sub(a);
        c.fromBufferAttribute(position, i + 2).sub(a);
        n.fromBufferAttribute(normal, i);
        const facing = b.cross(c);
        if (facing.length() > 1e-9) expect(facing.dot(n)).toBeGreaterThan(0);
        expect(n.x * a.x + n.z * a.z).toBeGreaterThan(0);
      }
    }
  });
});
