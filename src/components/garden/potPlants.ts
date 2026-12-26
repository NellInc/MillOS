/**
 * What grows in the boxes, baskets, barrels and pots at the station and the petrol
 * station, set as garden marks (art entry E3) for `PlantedBeds` to find. The pots
 * themselves are made by whoever owns them.
 */
import * as THREE from 'three';
import { bloomSpecies, PLANT, PlantMarks, placeChance, SPECIES } from './plantMarks';

type V3 = readonly [number, number, number];

const linear = (colour: string): V3 => {
  const c = new THREE.Color(colour);
  return [c.r, c.g, c.b];
};

const LEAF = {
  geranium: '#4f8a3f',
  fern: '#63a04a',
  box: '#35682f',
  trail: '#5d8f58',
  lavender: '#7d9a7c',
};
const LOBELIA = '#4a5fc4';

export class PotPlants extends PlantMarks {
  leaves(at: V3, half: V3, colour: string, species: number) {
    this.add(PLANT.leaf, species, at, half, linear(colour));
  }
  bloom(at: V3, half: number, colour: string, out: V3 = [0, 1, 0], species?: number) {
    const c = linear(colour);
    this.add(PLANT.bloom, species ?? bloomSpecies(...c), at, [half, half, half], c, out);
  }
  spike(at: V3, height: number, colour: string, up: V3 = [0, 1, 0]) {
    this.add(
      PLANT.spike,
      SPECIES.spire,
      at,
      [height * 0.2, height * 0.55, height * 0.2],
      linear(colour),
      up
    );
  }

  /** A geranium: round leaves, and a few full heads held above them. */
  geranium([x, y, z]: V3, size: number, colour: string, heads = 3) {
    this.leaves([x, y + size * 0.55, z], [size, size * 0.8, size], LEAF.geranium, SPECIES.geranium);
    const from = placeChance(x, z) * 6.28;
    for (let i = 0; i < heads; i++) {
      const a = from + (i * 6.28) / heads;
      const r = size * (0.42 + 0.3 * placeChance(x, z, i));
      this.bloom(
        [x + Math.cos(a) * r, y + size * (1.32 + 0.3 * placeChance(z, x, i)), z + Math.sin(a) * r],
        0.052,
        colour,
        [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5]
      );
    }
  }

  /** Leaves and small blue flowers hanging over a rim, `out` from the pot. */
  lobelia([x, y, z]: V3, out: V3, wide = 0.1) {
    const k = placeChance(x + y, z);
    const drop = 0.1 + 0.05 * k;
    this.leaves(
      [x + out[0] * 0.03, y - drop * 0.4, z + out[2] * 0.03],
      [
        Math.abs(out[0]) * 0.05 + Math.abs(out[2]) * wide,
        drop,
        Math.abs(out[2]) * 0.05 + Math.abs(out[0]) * wide,
      ],
      LEAF.trail,
      SPECIES.rose
    );
    for (let i = 0; i < 3; i++) {
      const along = (i - 1) * wide * 0.62;
      this.bloom(
        [
          x + out[0] * 0.075 - out[2] * along,
          y - drop * (0.15 + 0.5 * placeChance(z, x, i)),
          z + out[2] * 0.075 + out[0] * along,
        ],
        0.036,
        i === 1 && k > 0.6 ? '#8f9ce4' : LOBELIA,
        [out[0], 0.25, out[2]],
        SPECIES.daisy
      );
    }
  }

  /** A strip of earth along a sill: geraniums and ferns turn about, lobelia over the front. */
  trough(
    at: (out: number, up: number, along: number) => V3,
    t0: number,
    t1: number,
    seed: number,
    colours: readonly string[]
  ) {
    const count = Math.max(2, Math.round((t1 - t0) / 0.21));
    const step = (t1 - t0) / count;
    const o = at(1, 0, 0);
    const zero = at(0, 0, 0);
    const out: V3 = [o[0] - zero[0], 0, o[2] - zero[2]];
    for (let i = 0; i < count; i++) {
      const t = t0 + (i + 0.5) * step;
      if (i % 3 === (seed + 1) % 3)
        this.leaves(at(0.14, 0.12, t), [0.13, 0.15, 0.13], LEAF.fern, SPECIES.herb);
      else this.geranium(at(0.13, 0, t), 0.125, colours[(i + seed) % colours.length], 3);
      this.lobelia(at(0.29, 0.02, t + step * 0.2), out, step * 0.42);
    }
  }

  /** The planting of a hanging basket, its rim at `at`. */
  basket([x, y, z]: V3, radius: number, seed: number, colour: string) {
    this.geranium([x, y + 0.01, z], radius * 0.8, colour, 4);
    for (let i = 0; i < 7; i++) {
      const a = seed + (i * 6.283) / 7;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const long = 0.13 + 0.07 * placeChance(x + i, z, seed);
      const r = radius * 0.98;
      this.leaves(
        [x + c * r, y - long * 0.45, z + s * r],
        [0.075, long, 0.075],
        i % 2 ? LEAF.trail : LEAF.geranium,
        SPECIES.rose
      );
      this.bloom(
        [x + c * (r + 0.06), y - long * (0.2 + 0.5 * placeChance(z, x, i)), z + s * (r + 0.06)],
        i % 2 ? 0.05 : 0.038,
        i % 2 ? colour : LOBELIA,
        [c, 0.1, s],
        i % 2 ? undefined : SPECIES.daisy
      );
    }
  }

  /** Bedding in a round tub, its earth at `at`: tall in the middle, spilling at the rim. */
  bedding([x, y, z]: V3, radius: number, seed: number, colours: readonly string[]) {
    this.geranium([x, y + 0.05, z], radius * 0.52, colours[seed % colours.length], 4);
    for (let i = 0; i < 5; i++) {
      const a = seed * 0.9 + (i * 6.283) / 5;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      this.geranium(
        [x + c * radius * 0.6, y - 0.01, z + s * radius * 0.6],
        radius * 0.36,
        colours[(seed + 1 + (i % 2)) % colours.length],
        2
      );
    }
    for (let i = 0; i < 6; i++) {
      const a = seed * 1.7 + (i * 6.283) / 6;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const k = placeChance(x + i, z);
      this.leaves(
        [x + c * radius * 1.0, y - 0.02, z + s * radius * 1.0],
        [0.09, 0.1 + 0.05 * k, 0.09],
        LEAF.trail,
        SPECIES.rose
      );
      this.bloom(
        [x + c * (radius + 0.06), y - 0.03 - 0.06 * k, z + s * (radius + 0.06)],
        0.036,
        LOBELIA,
        [c, 0.4, s],
        SPECIES.daisy
      );
    }
  }

  /** A clipped ball of box over low flowers. The caller sets a dark ball inside it. */
  boxBall([x, y, z]: V3, radius: number, ball: number, seed: number, colour: string) {
    const up = y + ball * 1.12;
    // Small mounds close together all over the ball, so that it is clipped and not shaggy.
    for (let i = 0; i < 13; i++) {
      const h = 0.96 - (1.7 * (i + 0.5)) / 13;
      const r = Math.sqrt(1 - h * h) * ball * 0.62;
      const a = seed + i * 2.39996;
      this.leaves(
        [x + Math.cos(a) * r, up + h * ball * 0.62, z + Math.sin(a) * r],
        [ball * 0.46, ball * 0.46, ball * 0.46],
        i % 3 ? LEAF.box : '#417a38',
        SPECIES.box
      );
    }
    for (let i = 0; i < 7; i++) {
      const a = seed + (i * 6.283) / 7;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const r = radius * 0.84;
      this.leaves([x + c * r, y + 0.03, z + s * r], [0.09, 0.075, 0.09], LEAF.trail, SPECIES.rose);
      this.bloom(
        [x + c * (r + 0.02), y + 0.1, z + s * (r + 0.02)],
        0.05,
        i % 3 ? colour : '#f4f1ea',
        [c * 0.6, 1, s * 0.6]
      );
    }
  }

  /** A mound of lavender in flower. */
  lavender([x, y, z]: V3, radius: number, seed: number) {
    this.leaves(
      [x, y + 0.13, z],
      [radius * 0.62, 0.17, radius * 0.62],
      LEAF.lavender,
      SPECIES.herb
    );
    for (let i = 0; i < 6; i++) {
      const a = seed + (i * 6.283) / 6;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      this.leaves(
        [x + c * radius * 0.62, y + 0.08, z + s * radius * 0.62],
        [radius * 0.42, 0.14, radius * 0.42],
        LEAF.lavender,
        SPECIES.herb
      );
    }
    for (let i = 0; i < 20; i++) {
      const a = seed + i * 2.39996;
      const r = radius * 0.98 * Math.sqrt((i + 0.5) / 20);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      this.spike(
        [x + c * r, y + 0.33 - 0.12 * (r / radius) + 0.05 * placeChance(x + i, z), z + s * r],
        0.17,
        i % 3 ? '#7a63b8' : '#9480cc',
        [c * 0.45 * (r / radius), 1, s * 0.45 * (r / radius)]
      );
    }
  }
}
