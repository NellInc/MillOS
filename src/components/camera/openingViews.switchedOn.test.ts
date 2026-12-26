import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

// The flights' own tests once more, with the main view where F1view puts it.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F1,F1view'));
await import('./flightPlan.test');
const { getVisibleSiteCellsForView, SITE_LAYOUT } = await import('../../constants/siteLayout');
const { yardLabelDistance, YARD_LABEL_GATE } = await import('../truckbay/dockYardDressingLayout');

const { position, target, fov } = SITE_LAYOUT.cameras.overview;

it('loads the whole mill for the main view, and paints the yard for it however it arrives', () => {
  const gaze = target.map((value, i) => value - position[i]) as [number, number, number];
  expect(getVisibleSiteCellsForView(position, gaze)).toEqual(
    expect.arrayContaining(['interior', 'shipping', 'receiving'])
  );
  expect(yardLabelDistance(...position)).toBeLessThan(YARD_LABEL_GATE.visible - 0.75);
});

// Working if nothing stands behind the open lantern, and the castle and the
// small office's roof are out of the picture.
it('gives the bell the sky to itself', () => {
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.5, 900);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  const seen = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera);

  // The lantern's open part begins 36.2 m up.
  const { elevator } = SITE_LAYOUT.bulkStorage;
  const lantern = seen(0, 36.2, 46.7);
  const [x, , z] = elevator.position;
  // The elevator's head: 10 m square, its railing 51.5 m up.
  for (const dx of [-5, 5])
    for (const dz of [-5, 5]) expect(seen(x + dx, 51.5, z + dz).y).toBeLessThan(lantern.y);

  // The castle's highest tower is behind the clock's own four walls (8.66 m wide, to 31.4 m).
  const { castle } = SITE_LAYOUT.landmarks;
  const spire = seen(castle.position[0], castle.position[1] + castle.height, castle.position[2]);
  expect(spire.x).toBeGreaterThan(seen(-4.3, 31.4, 51.4).x);
  expect(spire.x).toBeLessThan(seen(4.3, 31.4, 51.4).x);
  expect(spire.y).toBeLessThan(seen(0, 31.4, 51.4).y);

  // The office's near roof corner, vent and all, is a good way below the picture's edge (-1).
  expect(seen(-42, 9.3, 107.7).y).toBeLessThan(-1.05);
});
