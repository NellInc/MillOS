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
    // The railway's hills have a wood of their own (endHills, `ridgePlanting`).
    expect(trees.length).toBeGreaterThan(80);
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
      '38/49 1979163006'
    );
    expect(`${lakeConifers().length} ${trees(lakeConifers())}`).toBe('10 2824046726');
    // 421 trees until 2026-12-24; art entry D20 plants the yard's beds.
    // One fewer: an oak stood in the shops of Meadow Row.
    expect(`${MAIN_EXTERIOR_TREES.length} ${trees(MAIN_EXTERIOR_TREES)}`).toBe('440 3400000957');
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
    // Re-pinned 2026-12-24 (art entry A4): the clumps take the greener turf's
    // tint. Every clump stands where it stood; the counts are the same.
    // And again (art entry E7): no clump grows in the wheat or within 2 m of it,
    // cell by cell. 2,028 of long grass, 673 of flowers and 69 of fern are gone;
    // the others stand where they stood.
    // And again (art entries E4 and A9): nothing grows in the road tunnels (the
    // clumps gone at z 220 to 260), the lawn's own clumps grow where the flat mats
    // lay, and every reed stands about 0.41 lower, with the sunk lake.
    // And again: that oak no longer shades the ground round it.
    // And again (finPaving): tufts stand against the back of the lorry yards' kerbs.
    // And again (A15): 4 clumps of grass and 14 of flowers are gone from the petrol
    // station's lay-by, where cars stand.
    // And again (finWater): the canal's banks are grassed, and what grew on the towpath's
    // edge stands on them.
    // And again (finFields): each clump is weighed where it stands, so a drift thins out
    // towards its edge, and none stands in the stubble or on a path.
    // And the reeds alone (26 December, finWater): the west pond's stand nearer its bank and
    // every root is just under the water. The same 377 clumps.
    // And again (endHills): longer grass where the lawn meets the hills, and round the lake.
    // And again (A15, 26 December): 19 clumps of grass and 32 of flowers are gone from the
    // tarmac between the petrol station's access road and its lay-by. The rest stand where they stood.
    // The flowers' two values are those of Node 22, which CI runs: Node 24 rounds the last
    // bit of one clump's width the other way, so there this test fails by those two alone.
    const high = cover(128);
    expect(cover(64), `64 segments (128: ${high})`).toBe(
      'longGrass:296955:454604362 wildflowers:80433:56017701 reeds:3393:257496677 fern:84051:536580032'
    );
    expect(high).toBe(
      'longGrass:296955:3073090188 wildflowers:80433:549401403 reeds:3393:257496677 fern:84051:719179684'
    );
  });
});
