import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PalletLine } from '../conveyors/PalletLine';
import { SackLine } from '../conveyors/SackLine';
import { HallStoredSacks } from '../infrastructure/HallStoredSacks';
import { StagedMillSacks } from '../truckbay/StagedMillSacks';
import { DISTANCE_LOD } from './DistanceLod';
import { nearestInstance, outlineCut, takeOutlineCut, type OutlineCut } from './outlineLod';

const CUTS: readonly OutlineCut[] = [0, 0.005, 0.015].map((stray) => ({
  geometry: new THREE.BufferGeometry(),
  stray,
}));

describe('the plainer cuts of a shape', () => {
  afterEach(() => {
    DISTANCE_LOD.enabled = true;
  });

  it('takes the plainest one that misses by less than half a pixel', () => {
    // On a lens 1000 pixels long, 15 mm are half a pixel at 30 m and 5 mm at 10 m.
    const at = (metres: number, focal = 1000) => outlineCut(CUTS, metres, focal);
    expect([5, 9.9, 10, 29.9, 30, 500].map((metres) => at(metres))).toEqual([0, 0, 1, 1, 2, 2]);
    // Twice the picture, or a lens twice as long, asks for the finer cut twice as far out.
    expect([19.9, 20, 59.9, 60].map((metres) => at(metres, 2000))).toEqual([0, 1, 1, 2]);
  });

  it('keeps the cut in use for a tenth of the way back, so an eye on the line does not flicker it', () => {
    const at = (metres: number, now: number) => outlineCut(CUTS, metres, 1000, now);
    expect([30, 27, 26.9, 9, 8.9].map((metres) => at(metres, 2))).toEqual([2, 2, 1, 1, 0]);
    expect([29.9, 9, 8.9].map((metres) => at(metres, 1))).toEqual([1, 1, 0]);
    expect([9.9, 10].map((metres) => at(metres, 0))).toEqual([0, 1]);
  });

  /** Two sacks and a spare that is not drawn, 40 and 60 m down the hall. */
  const line = () => {
    const mesh = new THREE.InstancedMesh(CUTS[0].geometry, undefined, 3);
    [20, 40, 1].forEach((z, i) =>
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, z))
    );
    mesh.count = 2;
    mesh.position.z = 20;
    mesh.updateMatrixWorld();
    return mesh;
  };

  it('goes by the nearest instance that is drawn, wherever its mesh stands', () => {
    expect(nearestInstance(line(), new THREE.Vector3(0, 30, 0))).toBeCloseTo(50, 6);
    expect(nearestInstance(line(), new THREE.Vector3(0, 0, 70))).toBeCloseTo(10, 6);
  });

  it('gives a mesh its cut for the camera, the lens and the height of the picture', () => {
    const mesh = line();
    const camera = new THREE.PerspectiveCamera(90, 1);
    const cut = (rows: number, z = 0) => {
      camera.position.z = z;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      takeOutlineCut(mesh, CUTS, camera, rows);
      return CUTS.findIndex(({ geometry }) => geometry === mesh.geometry);
    };
    // Half of the rows is the length of a 90 degree lens.
    expect(cut(2000)).toBe(2);
    expect(cut(2000, 12)).toBe(2); // 28 m: held
    expect(cut(2000, 14)).toBe(1);
    expect(cut(4000, 14)).toBe(1);
    expect(cut(2000, 35)).toBe(0);
    camera.zoom = 3;
    expect(cut(2000, 0)).toBe(1);
    camera.zoom = 1;
    expect(cut(2000, 0)).toBe(2);
    DISTANCE_LOD.enabled = false;
    expect(cut(2000, 0)).toBe(0);
    DISTANCE_LOD.enabled = true;
    expect(cut(2000, 0)).toBe(2);
    takeOutlineCut(mesh, CUTS, new THREE.OrthographicCamera(), 2000);
    expect(mesh.geometry).toBe(CUTS[0].geometry);
  });
});

describe('the sets of sacks that take a plainer cut from afar', () => {
  beforeAll(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
  });

  it('are on the belt, the pallet line, the hall floor and the staged loads', async () => {
    const canvas = { height: 800 } as HTMLCanvasElement;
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
    let store!: ReturnType<typeof root.render>;
    await act(async () => {
      store = root.render(
        <>
          <SackLine drive={{ travel: 0, packerDischarging: [true, true, true], sacksAboard: 0 }} />
          <PalletLine drive={{ ring: 0 }} />
          <HallStoredSacks palletMaterial={new THREE.MeshStandardMaterial()} />
          <StagedMillSacks count={24} />
        </>
      );
    });
    const { scene, camera } = store.getState();
    const sets: THREE.InstancedMesh[] = [];
    scene.traverseVisible((object) => {
      if (object.name.includes('sacks-')) sets.push(object as THREE.InstancedMesh);
    });
    expect([...new Set(sets.map(({ name }) => name.split('sacks-')[0]))].sort()).toEqual([
      'hall-',
      'line-',
      'pallet-line-',
      'staged-',
    ]);

    let now = 0;
    const drawn = () => sets.map(({ name, geometry }) => `${name}: ${geometry.name}`);
    const from = async (place: THREE.Vector3) => {
      camera.position.copy(place);
      camera.updateMatrixWorld();
      await act(async () => advance((now += 1 / 60)));
      return drawn();
    };
    const own = drawn();
    for (const cut of await from(new THREE.Vector3(0, 400, 0))) expect(cut).toMatch(/-far$/);
    for (const [i, set] of sets.entries()) {
      const sack = new THREE.Matrix4();
      set.getMatrixAt(0, sack);
      const over = new THREE.Vector3(0, 2, 0).applyMatrix4(sack.premultiply(set.matrixWorld));
      const near = (await from(over))[i];
      expect(near).toBe(own[i]);
      expect(near).not.toMatch(/-far$/);
    }
    await act(async () => root.unmount());
  });
});
