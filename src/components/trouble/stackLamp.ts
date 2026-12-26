import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TroubleLamp } from './troubleState';

/**
 * A THREE-COLOUR STACK LAMP (B5): red over amber over green on a short pole,
 * the lamp every machine hall has. It stands where the single lamp stood and
 * takes that lamp's own two draws: the pole and caps in one, all the lenses in
 * the other.
 *
 * Metres, from the lamp's seat. `writeMachineLamp` seats and scales the old
 * base; the pole is authored through that same scale, so one line of the
 * machines' code keeps both lamps in place, orbit, shake and inspection too.
 */
export const LENS = { radius: 0.082, height: 0.125, pitch: 0.137 } as const;
const POLE_TOP = 0.2;
/** Middle of each lens over the seat, green lowest. */
export const LENS_Y = [0, 1, 2].map((i) => POLE_TOP + 0.03 + LENS.height / 2 + i * LENS.pitch);
export const STACK_LAMP_TOP = LENS_Y[2] + LENS.height / 2 + 0.05;
export const LENS_COLOURS: readonly TroubleLamp[] = ['green', 'amber', 'red'];

const turned = (points: readonly (readonly [number, number])[], sides = 10) => {
  const g = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    sides
  );
  // Flat faces and crisp rings: a lathe smooths its own corners away.
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
};

/** Pole, collars and cap, divided by the scale the seat applies to them. */
export function createStackPoleGeometry(
  seat: readonly [number, number, number]
): THREE.BufferGeometry {
  const r = LENS.radius;
  const collar = (y: number, grow: number) =>
    turned([
      [r * 0.5, y - 0.012],
      [r + grow, y - 0.012],
      [r + grow, y + 0.012],
      [r * 0.5, y + 0.012],
    ]);
  const parts = [
    turned([
      [0.078, -0.05],
      [0.078, 0.012],
      [0.05, 0.03],
      [0.024, 0.036],
      [0.024, POLE_TOP - 0.02],
    ]),
    collar(POLE_TOP + 0.018, 0.012),
    collar(LENS_Y[0] + LENS.pitch / 2, 0.006),
    collar(LENS_Y[1] + LENS.pitch / 2, 0.006),
    turned([
      [r + 0.012, STACK_LAMP_TOP - 0.052],
      [r + 0.012, STACK_LAMP_TOP - 0.028],
      [r * 0.72, STACK_LAMP_TOP - 0.006],
      [0, STACK_LAMP_TOP],
    ]),
  ];
  const g = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!g) throw new Error('A stack lamp needs matching parts');
  g.scale(1 / seat[0], 1 / seat[1], 1 / seat[2]);
  g.computeBoundingSphere();
  return g;
}

/**
 * One lens: ribbed plastic with a bright core, its gains in the vertex colours,
 * so that one unlit paint and a colour per instance make a lit lens and a dark one.
 */
export function createLensGeometry(): THREE.BufferGeometry {
  const { radius: r, height: h } = LENS;
  const section: readonly (readonly [number, number, number])[] = [
    [0.94, -0.5, 0.64],
    [1, -0.24, 1.08],
    [0.95, 0, 0.74],
    [1, 0.24, 1.1],
    [0.93, 0.5, 0.62],
  ];
  const g = new THREE.LatheGeometry(
    section.map(([radius, y]) => new THREE.Vector2(radius * r, y * h)),
    12
  );
  const p = g.getAttribute('position');
  const values = new Float32Array(3 * p.count);
  for (let i = 0; i < p.count; i++) {
    const gain =
      section[i % section.length][2] * (0.92 + (0.16 * p.getX(i) + 0.08 * p.getZ(i)) / r);
    values.fill(gain, 3 * i, 3 * i + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return g;
}

/** A lens with its lamp on, and the same plastic with it off. */
export const LENS_PAINT: Readonly<Record<TroubleLamp, { on: THREE.Color; off: THREE.Color }>> = {
  green: { on: new THREE.Color('#2ee06a'), off: new THREE.Color('#16402a') },
  amber: { on: new THREE.Color('#ffb01f'), off: new THREE.Color('#5a3d12') },
  red: { on: new THREE.Color('#ff3b2b'), off: new THREE.Color('#54160f') },
};
