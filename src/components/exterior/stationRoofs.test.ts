import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addStationRoofs, STATION_ROOFS } from './stationRoofs';

it('takes the canopy kerb round the corner with the fascia under it, and closes the ring', () => {
  const plot = new PlotGeometry();
  addStationRoofs(plot);
  const roofs = new THREE.Mesh(plot.finish(), new THREE.MeshBasicMaterial());
  const { halfX, halfZ, kerb } = STATION_ROOFS.canopy;
  const top = (x: number, z: number) =>
    new THREE.Raycaster(new THREE.Vector3(x, 9, z), new THREE.Vector3(0, -1, 0)).intersectObject(
      roofs
    )[0]?.point.y;
  // The shop's roof lies against the other side.
  for (const sz of [-1, 1]) {
    // Nothing stands out over the bowed corner; the coping goes round it, and along both sides.
    expect(top(halfX - 0.05, sz * (halfZ - 0.05))).toBeUndefined();
    expect(top(halfX - 0.2, sz * (halfZ - 0.2))).toBeCloseTo(kerb + 0.0225, 3);
    expect(top(halfX - 0.1, sz * 1.1)).toBeCloseTo(kerb + 0.0225, 3);
    expect(top(1.1, sz * (halfZ - 0.1))).toBeCloseTo(kerb + 0.0225, 3);
  }
});
