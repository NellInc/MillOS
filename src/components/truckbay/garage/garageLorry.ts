/** The lorry over the pit: the hauliers' cab on its bare frame, every wheel off (art entry D12). */
import * as THREE from 'three';
import { GARAGE } from '../../../constants/garageLayout';
import { turned } from '../../../utils/coachwork';
import { LORRY_CAB, LORRY_LAMPS, lorryCab } from '../lorryCabShape';
import { BayKit, cylinder, ENAMEL, MATT, PAINT, STEEL } from './bayKit';

const FRAME = '#33393a';
const CAST = '#5c5f5c';
const RUST = '#6e5446';
const BARE = '#b9c0be';
const YELLOW = '#e2a92c';
/** A deep red that no lorry on the road has: this one is not theirs. */
export const GARAGE_LORRY_COLOUR = '#7f2d27';

const { x: X, z: Z, lift } = GARAGE.lorry;
/** Half the width of the visor over its screen. */
const VISOR_HALF = 1.0;
const { floor } = GARAGE;
/** The open hub the fitter works at: middle of its face. */
export const OPEN_HUB = {
  x: X - LORRY_CAB.track - 0.1,
  y: LORRY_CAB.wheelY + lift,
  z: Z + LORRY_CAB.steerZ,
  /** The circle the studs stand on, and how many. */
  studs: 0.132,
  count: 8,
} as const;

export interface GarageLorryShape {
  readonly body: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
}
export function buildGarageLorry(): GarageLorryShape {
  const kit = new BayKit();
  const cab = lorryCab(GARAGE_LORRY_COLOUR, true);
  // The cab's shapes are kept and shared: these are copies.
  const own = (g: THREE.BufferGeometry) => g.clone().translate(X, lift, Z);
  kit.of(ENAMEL).parts.push(own(cab.paint));
  const cabMatt = own(cab.matt);
  // Its sun visor ran on past the corners of the roof: here it stops at them.
  const joints = cabMatt.getAttribute('position');
  for (let i = 0; i < joints.count; i += 1) {
    const [x, y, z] = [joints.getX(i) - X, joints.getY(i) - lift, joints.getZ(i) - Z];
    if (y > 3.1 && y < 3.23 && z > 4.42 && Math.abs(x) > VISOR_HALF)
      joints.setX(i, X + Math.sign(x) * VISOR_HALF);
  }
  kit.of(MATT).parts.push(cabMatt);
  kit.of(STEEL).parts.push(own(cab.bright));
  const lamps = own(cab.lamps);
  kit.of(STEEL).add(lamps, '#d9dcd6');
  // Unlit, a lamp is a bright rim round a dark bowl.
  const bowl = lamps.getAttribute('position');
  const silver = lamps.getAttribute('color');
  for (let i = 0; i < bowl.count; i += 1) {
    const deep = (LORRY_LAMPS.z + Z - bowl.getZ(i)) / 0.07;
    if (bowl.getY(i) - lift > 1.5 || deep < 0) continue;
    const by = 1 - 0.78 * Math.min(1, deep);
    silver.setXYZ(i, silver.getX(i) * by, silver.getY(i) * by, silver.getZ(i) * by);
  }
  for (const g of [cab.left, cab.right]) kit.of(ENAMEL).add(own(g), '#c96a1c');

  const at = (x: number, y: number, z: number) => [X + x, lift + y, Z + z] as const;
  const paint = kit.of(PAINT);
  const matt = kit.of(MATT);
  const steel = kit.of(STEEL);
  // Rails from the bumper to the tail, with their cross members.
  for (const s of [-1, 1]) {
    paint.box([0.02, 0.27, 6.0], at(s * 0.43, 0.86, 1.7), FRAME);
    for (const y of [0.735, 0.985]) paint.box([0.09, 0.02, 6.0], at(s * 0.4, y, 1.7), FRAME);
  }
  for (const z of [-1.24, -0.55, 0.4, 1.3, 2.4])
    paint.box([0.8, 0.16, 0.08], at(0, 0.86, z), FRAME);
  // The plate a trailer rides on, tipped to the back, and its bed.
  matt.box([0.9, 0.05, 0.8], at(0, 1.03, 0.3), '#3d4344');
  matt.add(
    new THREE.CylinderGeometry(0.46, 0.46, 0.06, 26).rotateX(0.16).translate(...at(0, 1.14, 0.26)),
    '#2b3031'
  );
  matt.box([0.13, 0.08, 0.5], at(0, 1.13, -0.04), '#15191a');
  // Tank and battery box, one to a side; two air bottles between the rails.
  steel.add(cylinder(0.3, 1.0, 'z', [X - 0.86, lift + 0.8, Z + 1.0], 22), '#aeb6b5');
  for (const z of [0.68, 1.32])
    paint.add(new THREE.TorusGeometry(0.305, 0.016, 5, 22).translate(...at(-0.86, 0.8, z)), FRAME);
  paint.rolled([0.44, 0.42, 0.66], at(0.84, 0.82, 1.06), FRAME, 0.03);
  for (const s of [-1, 1])
    paint.add(cylinder(0.11, 0.7, 'z', [X + s * 0.2, lift + 0.62, Z - 0.7], 14), CAST);
  paint.box([1.9, 0.12, 0.06], at(0, 0.8, -1.32), FRAME);
  for (const s of [-1, 1])
    kit.of(ENAMEL).box([0.34, 0.1, 0.03], at(s * 0.7, 0.8, -1.36), '#a02a20');

  // Drums on both axles, their wheels off. Steer: a dished hub with its studs. Drive: deeper.
  const hub = (s: number, z: number, steer: boolean) => {
    const face = steer ? LORRY_CAB.track + 0.1 : 1.0;
    const disc = turned(
      steer
        ? [
            [0.215, -0.2],
            [0.225, -0.16],
            [0.225, -0.03],
            [0.21, -0.012],
            [0.175, -0.01],
            [0.17, 0],
            [0.095, 0.006],
            [0.09, 0.07],
            [0.06, 0.085],
            [0.001, 0.09],
          ]
        : [
            [0.23, -0.3],
            [0.24, -0.24],
            [0.24, -0.02],
            [0.19, 0],
            [0.12, 0.01],
            [0.115, 0.16],
            [0.07, 0.175],
            [0.001, 0.18],
          ],
      28
    );
    if (s < 0) disc.rotateY(Math.PI);
    const middle = at(s * face, LORRY_CAB.wheelY, z);
    matt.add(disc.translate(...middle), steer ? CAST : RUST);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const r = steer ? OPEN_HUB.studs : 0.155;
      steel.add(
        cylinder(
          0.012,
          0.07,
          'x',
          [middle[0] + s * 0.03, middle[1] + Math.sin(a) * r, middle[2] + Math.cos(a) * r],
          6
        ),
        BARE
      );
    }
  };
  for (const s of [-1, 1]) {
    hub(s, LORRY_CAB.steerZ, true);
    hub(s, LORRY_CAB.driveZ, false);
    // Springs under the rails.
    for (const z of [LORRY_CAB.steerZ, LORRY_CAB.driveZ])
      for (let i = 0; i < 4; i += 1)
        matt.box([0.08, 0.016, 1.3 - i * 0.24], at(s * 0.46, 0.63 - i * 0.018, z), CAST);
  }
  paint.box([1.8, 0.11, 0.12], at(0, 0.53, LORRY_CAB.steerZ), CAST);
  matt.add(cylinder(0.075, 1.6, 'x', [X, lift + 0.58, Z + LORRY_CAB.driveZ], 14), RUST);
  matt.add(
    new THREE.SphereGeometry(0.24, 16, 12).scale(0.8, 1, 1).translate(...at(0, 0.58, 0.4)),
    RUST
  );
  matt.beam([X, lift + 0.6, Z + 0.62], [X, lift + 0.72, Z + 2.4], 0.09, CAST);

  // Four stands: each has a foot, three legs and a post up to what it carries.
  const stand = (x: number, z: number, top: number) => {
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      paint.beam(
        [x + 0.17 * Math.cos(a), floor, z + 0.17 * Math.sin(a)],
        [x + 0.045 * Math.cos(a), top - 0.16, z + 0.045 * Math.sin(a)],
        0.035,
        YELLOW
      );
    }
    paint.box([0.26, 0.02, 0.26], [x, 0.17, z], YELLOW);
    paint.box([0.1, 0.05, 0.1], [x, top - 0.17, z], YELLOW);
    steel.box([0.05, 0.16, 0.05], [x, top - 0.09, z], BARE);
    steel.box([0.17, 0.025, 0.08], [x, top - 0.0125, z], BARE);
  };
  for (const s of [-1, 1]) {
    stand(X + s * 0.72, Z + LORRY_CAB.steerZ, lift + 0.475);
    stand(X + s * 0.68, Z + LORRY_CAB.driveZ, lift + 0.505);
  }

  const pane = own(cab.glass);
  const alpha = new Float32Array(pane.getAttribute('position').count * 4);
  const tint = new THREE.Color('#8ea6a8');
  for (let i = 0; i < alpha.length; i += 4) alpha.set([tint.r, tint.g, tint.b, 0.24], i);
  pane.setAttribute('color', new THREE.BufferAttribute(alpha, 4));
  return { body: kit.done('garage-lorry'), glass: pane };
}
