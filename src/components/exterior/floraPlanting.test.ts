import { describe, expect, it } from 'vitest';
import { onRealmWalk } from '../../constants/publicRealmLayout';
import { clearOfFarm, clearOfSightlines, lakeConifers } from './floraPlanting';
import { getFloraTreeFields } from './LandscapeDressing';
import { GROUND_COVER_KINDS, groundCoverPlacements } from './GroundCover';
import { MAIN_EXTERIOR_TREES } from './ExteriorVegetation';

describe('flora planting', () => {
  it('plants a wood on both tunnel hills and conifers on the lake shore', () => {
    const trees = getFloraTreeFields().flat();
    expect(lakeConifers().length).toBeGreaterThan(8);
    expect(trees.length).toBeGreaterThan(120);
    expect(trees.some(({ type }) => type === 'pine')).toBe(true);
    expect(trees.some(({ type }) => type === 'oak')).toBe(true);
    for (const { position } of trees) expect(position.every(Number.isFinite)).toBe(true);
  });

  it('keeps the lake conifers off the walks and the farm', () => {
    for (const {
      position: [x, , z],
      scale = 1,
    } of lakeConifers()) {
      expect(onRealmWalk(x, z, 2.5)).toBe(false);
      expect(clearOfFarm(x, z, 1.6 * scale)).toBe(true);
    }
  });

  it('refuses a tree on a camera line, so the sightline rule is not vacuous', () => {
    // Halfway along the lake camera's line, at its height.
    expect(clearOfSightlines(103, 103, 12, 3)).toBe(false);
    expect(clearOfSightlines(103, 103, 2, 3)).toBe(true);
  });

  it('adds woodland without moving a grove the valley already had', () => {
    expect(MAIN_EXTERIOR_TREES.length).toBeGreaterThan(330);
  });

  it('places ground cover off the walks, at finite heights, in every kind', () => {
    const placements = groundCoverPlacements(128);
    for (const kind of GROUND_COVER_KINDS) {
      const list = placements[kind];
      expect(list.length).toBeGreaterThan(0);
      expect(list.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < list.length; i += 9 * 37)
        expect(onRealmWalk(list[i], list[i + 2], 0.5)).toBe(false);
    }
  });

  it('plants the trees and ground cover of the pinned digests', () => {
    // Pinned 2026-12-09, when planting moved from import time to first use: the move had to
    // leave every tree and clump where it stood. An intended change to the terrain, the
    // ground character or the groves moves these digests; re-pin them with that change.
    const fnv = (values: ArrayLike<number>) => {
      let h = 2166136261;
      const f = new Float64Array(1);
      const b = new Uint8Array(f.buffer);
      for (let i = 0; i < values.length; i++) {
        f[0] = values[i];
        for (let k = 0; k < 8; k++) h = Math.imul(h ^ b[k], 16777619) >>> 0;
      }
      return h;
    };
    type Planted = { position: readonly number[]; scale?: number; type?: string };
    const trees = (list: readonly Planted[]) =>
      fnv(
        list.flatMap(({ position, scale = 1, type = '' }) => [
          ...position,
          scale,
          type === 'pine' ? 1 : type === 'oak' ? 2 : 0,
        ])
      );
    const fields = getFloraTreeFields();
    expect(`${fields.map((f) => f.length).join('/')} ${trees(fields.flat())}`).toBe(
      '68/87 2857595672'
    );
    expect(`${lakeConifers().length} ${trees(lakeConifers())}`).toBe('10 2824046726');
    expect(`${MAIN_EXTERIOR_TREES.length} ${trees(MAIN_EXTERIOR_TREES)}`).toBe('421 1735362465');
    const cover = (segments: number) => {
      const p = groundCoverPlacements(segments);
      return GROUND_COVER_KINDS.map((k) => `${k}:${p[k].length}:${fnv(p[k])}`).join(' ');
    };
    // Re-pinned 2026-12-11 (scape): reeds as blade clumps in the shallows, two
    // a step with wider gaps (reeds 3096 -> 2475 floats); a mown verge on the
    // lake loop and its approach turn (longGrass -414); the merged tree's
    // terrain moved the sampled heights of every kind.
    // Round 3 (scape): the lake's reed beds denser on the east shore, soft-edged
    // and of mixed height, kept off the jetties and boats (275 -> 357 clumps).
    // After the c6 blind round (scape): a thin reed fringe either side of the
    // lakeside camera's open arc (357 -> 377 clumps), and a dry-grass bed
    // inside the lake approach turn (+33 longGrass clumps).
    // Re-pinned 2026-12-12 (canal corner): the canal's towpath and footing and the
    // flattened front-pond ring are walks now, so the clumps that stood on them
    // are gone (floats: longGrass -63, wildflowers -81, fern -153) and the ground
    // character beside them moved; the reeds keep their count and their hash
    // moved with it. Values are the Linux ones CI computes; the hashes differ on
    // macOS.
    // Both grids lose clumps along the new step-free paths.
    const high = cover(128);
    expect(cover(64), `64 segments (128: ${high})`).toBe(
      'longGrass:263151:3988596758 wildflowers:78795:3853344634 reeds:3393:3539253864 fern:87588:1682587555'
    );
    expect(high).toBe(
      'longGrass:263151:375189850 wildflowers:78795:3216439587 reeds:3393:3539253864 fern:87588:3426638111'
    );
  });
});
