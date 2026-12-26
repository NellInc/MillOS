/**
 * The way through under the post office (finShops): old brick, light at both ends and dark
 * in the middle, two stones that keep cart wheels off the corners, the gates folded back
 * against the sides, and the lantern at the far end, where it draws you through.
 */
import * as THREE from 'three';
import { END_SQUARE } from './endSquare';
import { chip } from './squarePrint';
import { BRICK, type V2 } from './houseMesh';
import { SQUARE_PASSAGE } from './squarePlan';
import { IRON, type House } from './squareJoinery';

/** How bright the brick is at the mouth, a third in, two thirds in, and at the gardens. */
const DAYLIGHT = [0.8, 0.5, 0.4, 0.66] as const;
/** Metres from the garden end to the lantern. */
export const PASSAGE_LANTERN = 0.72;
const GATE = 0.055;

export function passageWork(house: House, arch: readonly V2[], stone: string) {
  const { x: way, halfWidth, spring, height } = SQUARE_PASSAGE;
  const { trim, brick } = house;
  const depth = house.plan.depth;
  // Dressed stone round the corner of each end, brick between.
  const lip = 0.16;
  for (const [from, to] of [
    [0, -lip],
    [-depth + lip, -depth],
  ])
    for (let i = 1; i < arch.length; i++) {
      const [x0, y0] = arch[i],
        [x1, y1] = arch[(i + 1) % arch.length];
      trim.quad([x0, y0, from], [x1, y1, from], [x1, y1, to], [x0, y0, to], stone, 0.8);
    }
  const steps = DAYLIGHT.length - 1;
  const at = (k: number) => -lip - ((depth - 2 * lip) * k) / steps;
  /** How far up the brick a point of the arch is: up the side, then round to the crown. */
  const upTheBrick = (x: number, y: number) =>
    y <= spring
      ? y
      : spring +
        halfWidth * Math.atan2((y - spring) / (height - spring), Math.abs(x - way) / halfWidth);
  for (let k = 0; k < steps; k++)
    for (let i = 1; i < arch.length; i++) {
      let [x0] = arch[i],
        [x1] = arch[(i + 1) % arch.length];
      const [, y0] = arch[i],
        [, y1] = arch[(i + 1) % arch.length];
      // Behind the gates the side is set back by their own thickness.
      if (k === 0 && x0 === x1) x0 = x1 += Math.sign(x0 - way) * GATE;
      // The crown is darker than the sides, which the pavement lights from below.
      const high = 1 - 0.22 * Math.max(0, ((y0 + y1) / 2 - spring) / (height - spring));
      const light: V2 = [DAYLIGHT[k] * high, DAYLIGHT[k + 1] * high];
      if (END_SQUARE) {
        // The bricks lie along the way and climb round it, so none is squashed in the crown.
        const [low, up] = [upTheBrick(x0, y0), upTheBrick(x1, y1)];
        brick.courses(
          [
            [x0, y0, at(k)],
            [x1, y1, at(k)],
            [x1, y1, at(k + 1)],
            [x0, y0, at(k + 1)],
          ],
          [
            [at(k), low],
            [at(k), up],
            [at(k + 1), up],
            [at(k + 1), low],
          ],
          BRICK.garden,
          light
        );
        continue;
      }
      // ART endSquare: goes when it is on for good.
      brick.quad(
        [x0, y0, at(k)],
        [x1, y1, at(k)],
        [x1, y1, at(k + 1)],
        [x0, y0, at(k + 1)],
        BRICK.garden,
        light
      );
    }
  const paint = '#3e5a50';
  for (const side of [-1, 1] as const) {
    const wall = way + side * (halfWidth + GATE);
    // The three narrow faces round that recess.
    const [a, b] = [Math.min(wall, wall - side * GATE), Math.max(wall, wall - side * GATE)];
    const [front, back] = [at(0), at(1)];
    const dim: [number, number] = [DAYLIGHT[1], DAYLIGHT[1]];
    brick.quad([a, 0, back], [b, 0, back], [b, spring, back], [a, spring, back], BRICK.garden, dim);
    brick.quad(
      [b, 0, front],
      [a, 0, front],
      [a, spring, front],
      [b, spring, front],
      BRICK.garden,
      dim
    );
    brick.quad(
      [a, spring, back],
      [b, spring, back],
      [b, spring, front],
      [a, spring, front],
      BRICK.garden,
      dim
    );
    /** From the wall inwards, whichever side it is. */
    const block = (
      d0: number,
      d1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      colour: string,
      hidden = ''
    ) =>
      trim.block(
        Math.min(wall - side * d0, wall - side * d1),
        Math.max(wall - side * d0, wall - side * d1),
        y0,
        y1,
        z0,
        z1,
        colour,
        hidden + (side < 0 ? 'l' : 'r')
      );
    // One leaf of the gate, boarded, on three straps.
    const [z0, z1] = [-1.36, -0.22];
    for (let i = 0; i < 6; i++) {
      const a = z0 + ((z1 - z0) * i) / 6;
      block(
        0.012,
        0.036,
        0.06,
        1.62 + 0.012 * (i % 2),
        a + 0.005,
        a + (z1 - z0) / 6 - 0.005,
        i % 2 ? paint : '#466459'
      );
    }
    for (const y of [0.3, 1.36])
      block(0.036, GATE - 0.006, y - 0.055, y + 0.055, z0 + 0.02, z1 - 0.02, '#365046');
    for (const y of [0.3, 1.36])
      block(GATE - 0.006, GATE, y - 0.02, y + 0.02, z0 + 0.3, z1 + 0.03, IRON);
    // The guard stone: worn round, and set a little into the paving.
    trim.add(
      new THREE.CylinderGeometry(0.075, 0.15, 0.56, 9, 2)
        .rotateZ(side * 0.14)
        .translate(way + side * (halfWidth + 0.15), 0.2, 0.13),
      '#b7ad97'
    );
    trim.add(
      new THREE.SphereGeometry(0.078, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2)
        .rotateZ(side * 0.14)
        .translate(way + side * (halfWidth + 0.11), 0.475, 0.13),
      '#c2b8a2'
    );
  }
  const z = -depth + PASSAGE_LANTERN;
  const y = height - 0.7;
  trim.bar([way, y + 0.2, z], [way, height, z], 0.02, IRON);
  trim.add(new THREE.ConeGeometry(0.17, 0.13, 6).translate(way, y + 0.2, z), IRON);
  trim.add(new THREE.CylinderGeometry(0.09, 0.05, 0.05, 6).translate(way, y - 0.15, z), IRON);
  house.print.add(
    new THREE.CylinderGeometry(0.115, 0.085, 0.25, 6).translate(way, y, z),
    '#ffffff',
    chip('lamp')
  );
}
