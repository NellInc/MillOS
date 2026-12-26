import { vi } from 'vitest';

// The hall's own tests once more, with the walls lane's three switches on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=A2gables,A6,B15'));
await import('./MillFrontage.test');
await import('./hallWalls.test');
await import('./dockOpeningFrame.test');
await import('./HallDressing.test');
await import('./hallShell.test');
await import('./glazingFresnel.test');
await import('./OptimizedFactoryInfrastructure.test');
await import('./factoryEnvelopeFaces.test');
await import('../../utils/__tests__/hallWalls.test');
await import('../../constants/__tests__/siteLayout.test');
await import('../../shaders/__tests__/shaderContracts.test');

const { expect, it } = await import('vitest');
const THREE = await import('three');
const { SITE_LAYOUT } = await import('../../constants/siteLayout');

it('starts the tour inside the hall, under the trusses, with all four mills in the picture', () => {
  const { position, target, fov } = SITE_LAYOUT.cameras.interior;
  expect(position[2]).toBeLessThan(SITE_LAYOUT.factory.bounds.maxZ - 5);
  expect(position[1]).toBeLessThan(SITE_LAYOUT.factory.bounds.maxY - 3.5);
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.5, 300);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  for (const mill of SITE_LAYOUT.machines.rollerMills) {
    const at = new THREE.Vector3(mill.position[0], 1.4, mill.position[2]).project(camera);
    expect(Math.abs(at.x), mill.id).toBeLessThan(0.95);
    expect(Math.abs(at.y), mill.id).toBeLessThan(0.95);
  }
});

it('hangs the gable wall plates close under the pitched deck from eave to ridge', async () => {
  const { buildFactoryRoofTrim } = await import('./OptimizedFactoryInfrastructure');
  const { ROOF_DECK_TOP, ROOF_HALF_CENTRE, ROOF_PITCH } = await import('./roofDaylight');
  const plates = buildFactoryRoofTrim();
  expect(plates).toHaveLength(4);
  for (const { position, scale, rotation } of plates) {
    const at = new THREE.Matrix4().makeRotationZ(rotation![2]).setPosition(...position);
    for (const end of [-0.5, 0, 0.5]) {
      const top = new THREE.Vector3(end * scale[0], scale[1] / 2, 0).applyMatrix4(at);
      const deck =
        ROOF_DECK_TOP +
        (ROOF_HALF_CENTRE - Math.abs(top.x)) * Math.tan(ROOF_PITCH) -
        0.36 / Math.cos(ROOF_PITCH);
      expect(deck - top.y).toBeGreaterThan(0.005);
      expect(deck - top.y).toBeLessThan(0.05);
    }
  }
});
