// The hall's own checks again, with B10's machines, belts and lettering in place.
// ART B10: goes when B10 is on for good, when the plain runs of these cover it.
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B10'));
await import('./machinePartGeometry.test');
await import('./plantAnatomyGeometry.test');
await import('./installedContacts.test');
await import('./millNameplates.test');
await import('../coplanarSweep.test');
await import('../scenery/selfCoplanarFaces.test');
await import('../infrastructure/OptimizedFactoryInfrastructure.test');

it('wears the sharp plates and the modelled doors', async () => {
  const { MACHINE_DECAL_MATERIAL } = await import('./machineDecals');
  const { getMachinePlateAtlas } = await import('./machinePlateAtlas');
  const { MACHINE_FINISH_GEOMETRY } = await import('./machineFinishGeometry');
  expect(MACHINE_DECAL_MATERIAL.map).toBe(getMachinePlateAtlas());
  expect(MACHINE_FINISH_GEOMETRY.packerRecess.name).toBe('packer-black-door-leaves');
  expect(MACHINE_FINISH_GEOMETRY.sifterServiceFace.name).toBe('plansifter-folded-front');
});
