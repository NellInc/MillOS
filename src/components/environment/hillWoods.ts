/**
 * finHills: where the firs stand on the near hills.
 *
 * The old wood (`buildUplandWood`) strewed 1,500 of one fir over every slope in 106
 * clumps and took out singly those that fell on sown land, which left Christmas trees
 * alone in the pastures. English hills carry conifers as the forester set them: one
 * dark block, in rows, all of an age, with edges ruled across the slope. Two of them
 * stand here, in the same instanced draw. The round trees that took the others' place
 * are the hill's own hedge oaks and copses (`hillDressLayout`), in the town's draw.
 *
 * Pure numbers: no three, no store.
 */
import { hash } from './hillMaps';

/**
 * A plantation: angle and radius of its middle (rad, m from the mill), its length along
 * the slope and its depth up it (m), and how far its rows turn off the contour (rad).
 */
export const PLANTATIONS = [
  // Behind the town, over its roofs.
  { angle: -0.14, radius: 440, length: 112, depth: 44, turn: 0.05 },
  // On the crest north-west of the castle.
  { angle: -1.97, radius: 408, length: 72, depth: 42, turn: -0.08 },
] as const;

/** Metres between rows and between trees in a row; a tree strays by a tenth of it. */
export const PLANTATION_ROW = 4.3;

export interface PlantationFir {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  readonly tone: number;
}

/** Every fir of both plantations, seated on the hill. */
export function buildPlantations(groundAt: (x: number, z: number) => number): PlantationFir[] {
  const wood: PlantationFir[] = [];
  PLANTATIONS.forEach(({ angle, radius, length, depth, turn }, p) => {
    const [cx, cz] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const yaw = angle + Math.PI / 2 + turn;
    const [ax, az] = [Math.cos(yaw), Math.sin(yaw)];
    const rows = Math.round(depth / PLANTATION_ROW),
      each = Math.round(length / PLANTATION_ROW);
    for (let r = 0; r <= rows; r++)
      for (let i = 0; i <= each; i++) {
        const key = p * 7919 + r * 97 + i;
        const along = (i / each - 0.5) * length + (hash(key, 1, 61) - 0.5) * 0.9;
        const up = (r / rows - 0.5) * depth + (hash(key, 2, 61) - 0.5) * 0.9;
        const x = cx + ax * along - az * up,
          z = cz + az * along + ax * up;
        // All planted in one year: nine to eleven metres, a little shorter at the edge.
        const edge = Math.min(r, rows - r, i, each - i) === 0 ? 0.9 : 1;
        const height = (9.4 + 1.8 * hash(key, 3, 61)) * edge;
        wood.push({
          x,
          y: groundAt(x, z),
          z,
          height,
          radius: 2.5 + 0.5 * hash(key, 4, 61),
          tone: hash(key, 5, 61),
        });
      }
  });
  return wood;
}
