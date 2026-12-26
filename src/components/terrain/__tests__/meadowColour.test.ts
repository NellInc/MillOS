import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { setVisualTerm } from '../../../runtime/visualTerms';
import { GRASS_PALETTE, grassAlbedoAt } from '../groundCharacter';
import { TER_LAWN_DESATURATE } from '../TerrainMaterial';
import {
  LAWN_GREY,
  MEADOW_MEAN,
  lawnDrawnAt,
  meadowAlbedoAt,
  meadowClumpTint,
  meadowPasture,
  meadowTurf,
} from '../meadowColour';

// A4 is on for everybody: a case that checks the other side starts from here.
beforeEach(() => setVisualTerm('artA4', 0));

describe('the meadow colour (A4)', () => {
  it('is the old lawn exactly while the switch is off', () => {
    for (const [x, z] of [
      [0, 180],
      [-140, 5],
      [212, -90],
    ]) {
      const now = meadowAlbedoAt(x, z).toArray();
      expect(now).toEqual(grassAlbedoAt(x, z, new THREE.Color()).toArray());
    }
  });

  it('knows the lawn as it is drawn, for whatever stands on it with one switch on', () => {
    const at = [0, 180] as const;
    const cold = lawnDrawnAt(...at).clone();
    expect(cold.b).toBeGreaterThan(cold.r); // the teal of the old pasture step
    setVisualTerm('artA4', 1);
    const warm = lawnDrawnAt(...at);
    expect(warm.toArray()).toEqual(meadowAlbedoAt(...at).toArray());
    expect(warm.b).toBeLessThan(warm.r);
  });

  it('is green before red before blue at every end of its fields, and never without blue', () => {
    for (const lush of [0, 0.5, 1])
      for (const kept of [0, 1])
        for (const ripe of [0, 0.38, 1]) {
          const [r, g, b] = meadowTurf(lush, kept, ripe);
          const at = `lush ${lush} kept ${kept} ripe ${ripe}`;
          expect(g, at).toBeGreaterThan(r);
          expect(r, at).toBeGreaterThan(b * 1.35);
          expect(b, at).toBeGreaterThan(g * 0.12);
        }
  });

  it('keeps fresh and dry ground close enough to read as weather, not stains', () => {
    const fresh = meadowTurf(0.5, 0, 0);
    const dry = meadowTurf(0.5, 0, 1);
    for (let k = 0; k < 3; k++) {
      const ratio = dry[k] / fresh[k];
      expect(ratio).toBeGreaterThan(0.8);
      expect(ratio).toBeLessThan(1.25);
    }
  });

  it('greys the sward by the share the terrain shader does', () => {
    expect(LAWN_GREY).toBe(TER_LAWN_DESATURATE);
  });

  it('adds blue as a share of green and nothing else', () => {
    const [r, g, b] = meadowPasture([0.1, 0.2, 0], 0);
    expect(r).toBeCloseTo(0.098, 6);
    expect(g).toBeCloseTo(0.204, 6);
    expect(b).toBeCloseTo(0.006, 6);
  });

  it('follows the switch, and stays near its own mean over the open valley', () => {
    setVisualTerm('artA4', 1);
    const colour = new THREE.Color();
    for (let x = -230; x <= 230; x += 46)
      for (let z = 110; z <= 230; z += 40) {
        meadowAlbedoAt(x, z, colour);
        expect(colour.b, `${x}, ${z}`).toBeGreaterThan(0);
        expect(colour.b, `${x}, ${z}`).toBeLessThan(colour.r);
        expect(colour.g / MEADOW_MEAN.g).toBeGreaterThan(0.45);
        expect(colour.g / MEADOW_MEAN.g).toBeLessThan(2.2);
      }
  });

  it('tints a clump toward the turf under it, and leaves one on bare earth green', () => {
    const meadow = new THREE.Color(GRASS_PALETTE.meadow);
    const tinted = (turf: THREE.Color) => {
      const [r, g, b] = meadowClumpTint(turf);
      return [meadow.r * r, meadow.g * g, meadow.b * b];
    };
    for (const turf of [MEADOW_MEAN, new THREE.Color(GRASS_PALETTE.earth)]) {
      const [r, g, b] = tinted(turf);
      expect(g).toBeGreaterThan(r);
      expect(r).toBeGreaterThan(b);
    }
  });
});
