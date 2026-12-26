/**
 * A plot whose garden plants are drawn as plants (art entry E3).
 *
 * Use it in place of `PlotGeometry`. With the entry off it is that class. With
 * it on, `finish` takes the leaf and petal balls out of the plot and leaves
 * their places in `geometry.userData.garden`, for `PlantedBeds` to find. New
 * plants can be set with `leaves`, `bloom` and `spike`.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { SEASONS } from '../../shaders/seasonShade';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wearStones } from './fieldStone';
import { moveStems, stemsOf, takeStems } from './gardenStems';
import { flowerBunch, habitAt, hollyhock, mound, plantMounds } from './plantHabits';
import {
  bloomSpecies,
  flowersOn,
  MARK_STRIDE,
  PLANT,
  PlantMarks,
  SPECIES,
  takePlants,
} from './plantMarks';

type V3 = readonly [number, number, number];
const PLANTING = { mounds: plantMounds, bunch: flowerBunch, spire: hollyhock };

const linear = (colour: string): V3 => {
  const c = new THREE.Color(colour);
  return [c.r, c.g, c.b];
};

export class GardenPlot extends PlotGeometry {
  readonly marks = new PlantMarks();
  /** Whether plants set here are drawn: ask before leaving an old shape out. */
  readonly planted = artOn('E3');
  /** ART finShops: always, when finShops is on for good. */
  readonly loose = artOn('finShops');

  /** A pot plant of whatever habit grows here, up to the size of a bucket. */
  potted(at: V3, half: V3, colour: string, species: number) {
    if (!this.loose || !this.planted || Math.max(...half) > 0.3)
      this.leaves(at, half, colour, species);
    else mound(this.marks, { at, half, colour: linear(colour) }, habitAt(at) % 3);
  }
  leaves(at: V3, half: V3, colour: string, species: number = SPECIES.rose) {
    if (this.planted) this.marks.add(PLANT.leaf, species, at, half, linear(colour));
  }
  bloom(at: V3, radius: number, colour: string, out: V3 = [0, 1, 0], species?: number) {
    if (!this.planted) return;
    const c = linear(colour);
    this.marks.add(
      PLANT.bloom,
      species ?? bloomSpecies(...c),
      at,
      [radius, radius, radius],
      c,
      out
    );
  }
  /** Flowers on a mound set with `leaves`: one toward `at` and `more` smaller ones round it. */
  flowers(middle: V3, half: V3, at: V3, radius: number, colour: string, more = 2) {
    if (!this.planted) return;
    const c = linear(colour);
    if (this.loose && flowerBunch(this.marks, at, c, bloomSpecies(...c), 2)) return;
    flowersOn(this.marks, middle, half, at, radius, c, bloomSpecies(...c), more);
  }
  spike(at: V3, height: number, colour: string, up: V3 = [0, 1, 0]) {
    if (this.planted)
      this.marks.add(
        PLANT.spike,
        SPECIES.spire,
        at,
        [height * 0.2, height * 0.55, height * 0.2],
        linear(colour),
        up
      );
  }

  override finish(options?: { keepIndices?: boolean }) {
    if (!this.planted) return super.finish(options);
    // A plot of nothing but plants keeps its last ball: a mesh needs a shape.
    const rest = takePlants(this.parts, this.marks, this.loose ? PLANTING : undefined);
    this.parts = rest.length ? rest : this.parts.slice(0, 1);
    // What stands of the plants beside their leaves keeps the year too (E17).
    const grown = SEASONS && this.marks.count ? takeStems(this.parts, this.marks.values) : null;
    if (grown?.rest.length) this.parts = grown.rest;
    this.parts = wearStones(this.parts);
    const geometry = super.finish(options);
    if (this.marks.count) geometry.userData.garden = this.marks.pack();
    if (grown?.stems) geometry.userData.stems = grown.stems;
    return geometry;
  }
}

/** The marks a geometry carries, if it is a planted plot. */
export const gardenOf = (geometry: THREE.BufferGeometry | undefined): Float32Array | null =>
  geometry?.userData.garden instanceof Float32Array ? geometry.userData.garden : null;

/**
 * Keep the plants of `from` on a geometry made out of it: a merge or a copy drops
 * them. `where` says where a plant at (x, y, z) stands now, or null if it has gone.
 */
export function carryGarden(
  to: THREE.BufferGeometry,
  from: THREE.BufferGeometry,
  where?: (x: number, y: number, z: number) => V3 | null
) {
  const stems = stemsOf(from);
  if (stems) to.userData.stems = where ? moveStems(stems, where) : stems;
  const marks = gardenOf(from);
  if (!marks) return;
  if (!where) {
    to.userData.garden = marks;
    return;
  }
  const kept: number[] = [];
  for (let m = 0; m < marks.length; m += MARK_STRIDE) {
    const at = where(marks[m + 2], marks[m + 3], marks[m + 4]);
    if (!at) continue;
    const mark = marks.slice(m, m + MARK_STRIDE);
    mark.set(at, 2);
    kept.push(...mark);
  }
  if (kept.length) to.userData.garden = new Float32Array(kept);
}
