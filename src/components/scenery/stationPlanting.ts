/**
 * The boxes, baskets and barrels that the station's flowers grow in (finishing
 * round, station 5). What was a painted bar with one cushion on it is a trough of
 * earth on brackets, and a basket hangs from a hook by its chains. The plants are
 * garden marks: give `marks.pack()` to the finished geometry as `userData.garden`.
 */
import * as THREE from 'three';
import { PotPlants } from '../garden/potPlants';
import { SPECIES } from '../garden/plantMarks';
import type { RailwayGeometry } from './railwayGeometry';

type V3 = readonly [number, number, number];

const EARTH = '#3a2c22';
const IRON = '#20272a';
const OAK = '#7d5a38';
const DARK_BOX = '#1f3d20';
export const BEDDING = ['#d2313a', '#e86fa8', '#f4f1ea', '#c43f7c', '#e8552f'] as const;

export interface TroughColours {
  readonly paint: string;
  readonly rim: string;
}

/** A trough on a wall facing -X or -Z, its rim at `top`, from `t0` to `t1` along the wall. */
export function windowTrough(
  paint: RailwayGeometry,
  plants: PotPlants,
  {
    face,
    top,
    t0,
    t1,
    seed,
    axis,
  }: {
    face: number;
    top: number;
    t0: number;
    t1: number;
    seed: number;
    axis: 'x' | 'z';
  },
  colours: TroughColours
): void {
  const at = (out: number, up: number, along: number): V3 =>
    axis === 'x' ? [face - out, up, along] : [along, up, face - out];
  const plank = (
    o0: number,
    y0: number,
    a0: number,
    o1: number,
    y1: number,
    a1: number,
    c: string
  ) => paint.span(at(o0, y0, a0), at(o1, y1, a1), c);
  const deep = 0.27;
  const bottom = top - 0.21;
  plank(0.02, bottom, t0, 0.045, top, t1, colours.paint);
  plank(deep - 0.025, bottom, t0, deep, top, t1, colours.paint);
  plank(0.045, bottom, t0, deep - 0.025, bottom + 0.02, t1, colours.paint);
  for (const [a, b] of [
    [t0, t0 + 0.025],
    [t1 - 0.025, t1],
  ])
    plank(0.045, bottom, a, deep - 0.025, top, b, colours.paint);
  // The capping: a moulded rim along the front and round the ends.
  plank(deep - 0.035, top, t0 - 0.02, deep + 0.022, top + 0.022, t1 + 0.02, colours.rim);
  for (const t of [t0 - 0.02, t1 - 0.02])
    plank(0.02, top, t, deep - 0.035, top + 0.022, t + 0.04, colours.rim);
  plank(deep, bottom + 0.03, t0 + 0.05, deep + 0.008, bottom + 0.05, t1 - 0.05, colours.rim);
  plank(0.045, bottom + 0.02, t0 + 0.025, deep - 0.025, top - 0.03, t1 - 0.025, EARTH);
  // Two iron brackets: a foot down the wall, a shelf under the trough and a strut.
  const inset = Math.min(0.24, (t1 - t0) * 0.22);
  for (const t of [t0 + inset, t1 - inset]) {
    plank(0, bottom - 0.2, t - 0.014, 0.02, bottom, t + 0.014, IRON);
    plank(0.0, bottom - 0.018, t - 0.014, deep - 0.02, bottom, t + 0.014, IRON);
    const strut = new THREE.BoxGeometry(0.29, 0.016, 0.02);
    strut.rotateZ(-Math.PI / 4);
    if (axis === 'z') strut.rotateY(-Math.PI / 2);
    paint.add(strut.translate(...at(0.11, bottom - 0.1, t)), IRON);
  }
  plants.trough((out, up, along) => at(out, top - 0.03 + up, along), t0 + 0.03, t1 - 0.03, seed, [
    BEDDING[seed % 5],
    BEDDING[(seed + 2) % 5],
  ]);
}

/** A wire basket hung by three chains from a hook on an arm `reach` out from its column. */
export function hangingBasket(
  paint: RailwayGeometry,
  plants: PotPlants,
  [cx, armY, z]: V3,
  reach: number,
  seed: number
): void {
  const x = cx + reach;
  const way = Math.sign(reach);
  const rim = armY - 0.44;
  const radius = 0.19;
  paint.span([cx, armY - 0.018, z - 0.016], [x + way * 0.05, armY + 0.018, z + 0.016], IRON);
  // A ball at its end, and a curved strut that springs from the column and meets the arm
  // two thirds of the way out.
  paint.smoothSphere(0.03, [x + way * 0.06, armY, z], IRON, [1, 1, 1], 8, 6);
  const bend = Math.abs(reach) * 0.66;
  const curl = new THREE.TorusGeometry(bend, 0.013, 5, 9, Math.PI / 2);
  if (way > 0) curl.rotateZ(Math.PI / 2);
  paint.add(curl.translate(cx + way * bend, armY - 0.012 - bend, z), IRON);
  // Hook, ring, then three chains to the rim.
  paint.add(new THREE.TorusGeometry(0.022, 0.006, 5, 10).translate(x, armY - 0.036, z), IRON);
  const knot = new THREE.Vector3(x, armY - 0.06, z);
  const foot = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = seed + (i * Math.PI * 2) / 3;
    foot.set(x + Math.cos(a) * radius, rim, z + Math.sin(a) * radius);
    const along = foot.clone().sub(knot);
    const link = new THREE.CylinderGeometry(0.0055, 0.0055, along.length(), 4, 1, true);
    link.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, along.normalize()));
    paint.add(link.translate(...knot.clone().add(foot).multiplyScalar(0.5).toArray()), IRON);
  }
  const bowl = new THREE.LatheGeometry(
    [0, 0.09, 0.145, 0.178, radius].map(
      (r) => new THREE.Vector2(Math.max(0.001, r), -0.72 * Math.sqrt(radius * radius - r * r))
    ),
    12
  );
  paint.add(bowl.translate(x, rim, z), '#5b4a2e');
  paint.add(
    new THREE.TorusGeometry(radius + 0.004, 0.009, 5, 14).rotateX(Math.PI / 2).translate(x, rim, z),
    IRON
  );
  paint.cylinder(radius * 0.94, radius * 0.94, 0.012, [x, rim - 0.02, z], EARTH, 12);
  plants.basket([x, rim, z], radius, seed, BEDDING[(seed * 3) % 5]);
}

export type TubPlanting = 'bedding' | 'ball' | 'lavender';

/** A half barrel: staves that swell to the middle, two hoops, earth below the rim. */
export function plantedBarrel(
  paint: RailwayGeometry,
  plants: PotPlants,
  [x, y, z]: V3,
  radius: number,
  kind: TubPlanting,
  seed: number
): void {
  const high = radius * 1.22;
  const profile = (
    [
      [0.8, 0],
      [0.92, 0.35],
      [0.98, 0.7],
      [1, 1],
      [0.93, 1],
      [0.9, 0.9],
    ] as const
  ).map(([r, t]) => new THREE.Vector2(r * radius, t * high));
  const cask = new THREE.LatheGeometry(profile, 14);
  paint.add(cask.translate(x, y, z), OAK);
  for (const [r, t] of [
    [0.9, 0.24],
    [0.995, 0.8],
  ])
    paint.add(
      new THREE.CylinderGeometry(
        radius * r * 1.022,
        radius * r * 0.985,
        0.045,
        14,
        1,
        true
      ).translate(x, y + high * t, z),
      IRON
    );
  const earth = y + high * 0.9;
  paint.cylinder(radius * 0.91, radius * 0.91, 0.02, [x, earth, z], EARTH, 14);
  if (kind === 'lavender') plants.lavender([x, earth, z], radius * 0.86, seed);
  else if (kind === 'ball') {
    const ball = radius * 0.74;
    paint.smoothSphere(ball * 0.84, [x, earth + ball * 1.12, z], DARK_BOX, [1, 1, 1], 8, 6);
    paint.cylinder(0.022, 0.028, ball * 0.5, [x, earth + ball * 0.2, z], '#4b3a2a', 6);
    plants.boxBall([x, earth, z], radius, ball, seed, BEDDING[seed % 5]);
  } else plants.bedding([x, earth, z], radius * 0.88, seed, BEDDING);
}

/** The long beds at the ends of platform 1, their earth at `top`. */
export function platformGarden(
  paint: RailwayGeometry,
  plants: PotPlants,
  g: { minX: number; maxX: number; minZ: number; maxZ: number },
  top: number,
  gi: number
): void {
  const midX = (g.minX + g.maxX) / 2;
  const cz = (g.minZ + g.maxZ) / 2;
  // Clipped edging: a dark core with leaves on it.
  for (const x of [g.minX + 0.34, g.maxX - 0.34]) {
    paint.span([x - 0.1, top, g.minZ + 0.26], [x + 0.1, top + 0.2, g.maxZ - 0.26], DARK_BOX);
    const count = Math.round((g.maxZ - g.minZ - 0.5) / 0.4);
    for (let i = 0; i < count; i++) {
      const z = g.minZ + 0.25 + ((i + 0.5) * (g.maxZ - g.minZ - 0.5)) / count;
      plants.leaves(
        [x, top + 0.13, z],
        [0.17, 0.16, 0.23],
        i % 2 ? '#35682f' : '#3d7236',
        SPECIES.box
      );
    }
  }
  const shrubs = [-3.3, 0, 3.3];
  for (const [si, dz] of shrubs.entries()) {
    const at: V3 = [midX, top + 0.4, cz + dz];
    paint.smoothSphere(0.3, at, DARK_BOX, [1, 1, 1], 8, 6);
    plants.leaves(at, [0.38, 0.4, 0.38], '#3b6f33', SPECIES.box);
    plants.leaves(at, [0.36, 0.41, 0.36], si % 2 ? '#467f3b' : '#35682f', SPECIES.box);
  }
  let row = 0;
  for (let z = g.minZ + 0.62; z < g.maxZ - 0.5; z += 0.62, row++) {
    if (shrubs.some((dz) => Math.abs(z - (cz + dz)) < 0.55)) continue;
    const band = Math.floor((z - g.minZ) / 1.9) + gi;
    const colour = BEDDING[band % 5];
    for (const [xi, x] of (row % 2
      ? [g.minX + 0.76, midX, g.maxX - 0.76]
      : [g.minX + 1.0, g.maxX - 1.0]
    ).entries())
      if (band % 3 === 2 && xi === 1)
        plants.leaves([x, top + 0.17, z], [0.2, 0.22, 0.2], '#63a04a', SPECIES.herb);
      else plants.geranium([x, top, z], 0.19, colour, 3);
  }
}
