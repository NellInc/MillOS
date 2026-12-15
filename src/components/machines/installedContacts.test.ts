import { expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { MachineType } from '../../types';
import { FLOOR_LAYERS } from '../../constants/renderLayers';
import { PROCESS_PAD_TOP } from '../infrastructure/hallDressingLayout';
import { installedContactGeometry } from './MachineContactShadows';

const machines = canonicalProcessMachines();
// The local footprint test checks the falloff. This checks the world placement
// against the actual concrete datum (verified by hallDressingLayout.test.ts).
it.each(machines.filter((m) => m.type !== MachineType.PLANSIFTER))(
  'keeps the contact shadow for $id above its concrete pad',
  (machine) => {
    const geometry = installedContactGeometry([machine]);
    const p = geometry.getAttribute('position');
    const [x, , z] = machine.position;
    const centres = Array.from({ length: p.count }, (_, i) => i).filter(
      (i) => Math.abs(p.getX(i) - x) < 0.001 && Math.abs(p.getZ(i) - z) < 0.001
    );
    expect(centres.length).toBeGreaterThan(0);
    expect(p.getY(centres[0])).toBeCloseTo(PROCESS_PAD_TOP + FLOOR_LAYERS.wornSecondary);
    geometry.dispose();
  }
);

it('leaves the spout openings clear and shades the plates up to their edges', () => {
  const geometry = installedContactGeometry(machines);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1);
  const hits = (x: number, z: number) => {
    ray.ray.origin.set(x, SITE_LAYOUT.datum.mezzanine + 0.4, z);
    return ray.intersectObject(mesh, false).length;
  };
  for (const {
    position: [x, , z],
  } of SITE_LAYOUT.machines.sifters) {
    for (const u of [-0.54, 0.01, 0.54]) {
      for (const v of [-0.54, -0.02, 0.54]) expect(hits(x + u, z + v)).toBe(0);
      for (const sign of [-1, 1]) {
        expect(hits(x + u, z + sign * 0.56)).toBe(1);
        expect(hits(x + sign * 0.56, z + u)).toBe(1);
      }
    }
  }
  mesh.material.dispose();
  geometry.dispose();
});

it('softens occlusion across the gallery and lands the penumbra on the raised milling pad', () => {
  const geometry = installedContactGeometry([]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const color = geometry.getAttribute('color');
  const sample = (x: number, z: number, pad = 0) => {
    ray.ray.origin.set(x, 1, z);
    const hits = ray.intersectObject(mesh, false);
    expect(hits).toHaveLength(1);
    const { face, barycoord, point } = hits[0];
    expect(point.y).toBeCloseTo(pad + FLOOR_LAYERS.wornSecondary, 5);
    return (
      color.getW(face!.a) * barycoord!.x +
      color.getW(face!.b) * barycoord!.y +
      color.getW(face!.c) * barycoord!.z
    );
  };
  const z = SITE_LAYOUT.factory.zones.sifting;
  const centre = sample(4.138, z - 0.33),
    outer = sample(4.138, z - 3.33);
  expect(centre).toBeGreaterThan(outer + 0.008);
  expect(outer).toBeGreaterThan(sample(4.138, z - 7.83));
  expect(sample(4.138, SITE_LAYOUT.factory.zones.milling - 2.83, PROCESS_PAD_TOP)).toBeGreaterThan(
    0.025
  );
  mesh.material.dispose();
  geometry.dispose();
});
