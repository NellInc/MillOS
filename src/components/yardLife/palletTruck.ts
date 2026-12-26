/**
 * The front yard's pallet truck (art entry D7), in two shapes: the truck on its
 * wheels, and the handle, which turns on the hinge. Frame as `PALLET_TRUCK` in
 * `simulation/yardCrew.ts`: the load wheels are the origin, the handle is
 * toward +z.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PALLET_TRUCK } from '../../simulation/yardCrew';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

const STEEL = '#59605f';
const RUBBER = '#222321';
const PAINT = '#d8a02a';

export function palletTruckBody(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { hinge } = PALLET_TRUCK;
  for (const s of [-1, 1] as const) {
    // A fork: flat on top, tapering to its tip past the load wheel.
    const side = new THREE.Shape([
      new THREE.Vector2(-0.16, 0.035),
      new THREE.Vector2(-0.12, 0.028),
      new THREE.Vector2(hinge - 0.24, 0.028),
      new THREE.Vector2(hinge - 0.24, 0.092),
      new THREE.Vector2(-0.02, 0.092),
      new THREE.Vector2(-0.16, 0.062),
    ]);
    g.add(
      new THREE.ExtrudeGeometry(side, { depth: 0.16, bevelEnabled: false })
        .rotateY(-Math.PI / 2)
        .translate(s * 0.255 + 0.08, 0, 0),
      PAINT
    );
    g.add(
      new THREE.CylinderGeometry(0.036, 0.036, 0.09, 14)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.255, 0.036, 0),
      '#c9c3b2'
    );
    for (const x of [0.055, -0.055]) {
      if (s > 0) continue;
      g.add(
        new THREE.CylinderGeometry(0.088, 0.088, 0.052, 18)
          .rotateZ(Math.PI / 2)
          .translate(x, 0.088, hinge),
        RUBBER
      );
    }
  }
  // Heel, pump and the lamp-green panel over them.
  g.rolled([0.68, 0.11, 0.15], [0, 0.135, hinge - 0.22], PAINT, 0.02);
  g.rolled([0.4, 0.3, 0.07], [0, 0.31, hinge - 0.19], MILL_LIVERY.green, 0.02);
  g.add(new THREE.CylinderGeometry(0.052, 0.058, 0.26, 16).translate(0, 0.27, hinge - 0.07), STEEL);
  g.add(
    new THREE.CylinderGeometry(0.028, 0.028, 0.16, 12).translate(0, 0.45, hinge - 0.07),
    '#c4cac4'
  );
  g.box([0.12, 0.05, 0.16], [0, 0.17, hinge - 0.02], STEEL);
  return g.finish();
}

/** Handle, origin at the hinge on the ground, leaning to its grip along +z. */
export function palletTruckHandle(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { tiller, gripY } = PALLET_TRUCK;
  const foot: [number, number, number] = [0, 0.2, 0.02];
  const fork: [number, number, number] = [0, gripY - 0.16, tiller - 0.09];
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, tone: string) => {
    const along = b.clone().sub(a);
    g.add(
      new THREE.CylinderGeometry(r, r, along.length(), 10)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            along.clone().normalize()
          )
        )
        .translate(...a.clone().add(b).multiplyScalar(0.5).toArray()),
      tone
    );
  };
  const v = (p: readonly [number, number, number]) => new THREE.Vector3(...p);
  rod(v(foot), v(fork), 0.022, STEEL);
  g.box([0.09, 0.07, 0.07], foot, STEEL);
  // A wide bow: two hands on it, a shoulder's width apart.
  for (const s of [-1, 1] as const) {
    rod(v(fork), v([s * 0.3, gripY - 0.05, tiller - 0.03]), 0.016, STEEL);
    rod(v([s * 0.3, gripY - 0.05, tiller - 0.03]), v([s * 0.4, gripY, tiller]), 0.016, STEEL);
    rod(v([s * 0.24, gripY, tiller]), v([s * 0.4, gripY, tiller]), 0.021, RUBBER);
  }
  rod(v([-0.25, gripY, tiller]), v([0.25, gripY, tiller]), 0.015, STEEL);
  g.box([0.05, 0.1, 0.022], [0.05, gripY - 0.11, tiller - 0.05], '#b4382c');
  return g.finish();
}
