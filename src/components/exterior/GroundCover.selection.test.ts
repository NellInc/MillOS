import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../../test/blankPictures';
import {
  binGroundCover,
  GROUND_COVER_KINDS,
  GROUND_COVER_REACH,
  groundCoverPlacements,
  LOOK_AHEAD,
  selectGroundCover,
} from './GroundCover';
import { buildPerimeterKerbRuns } from './perimeterKerbLayout';
import { leanOnRidge } from './railRidge';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { grassAlbedoAt, groundCharacterAt } from '../terrain/groundCharacter';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { generateTerrainMacro } from '../terrain/terrainTextures';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { threadWorkMs } from '../../test/threadWork';

const STRIDE = 9;

/**
 * The selection as a full scan: every clump tested, matrix composed. Reach is
 * 3D from the camera to the clump's root, the distance the shader fades by.
 */
function legacySelect(
  placements: Float32Array,
  fx: number,
  fz: number,
  camX: number,
  camY: number,
  camZ: number
) {
  const reach2 = (GROUND_COVER_REACH + LOOK_AHEAD) ** 2;
  const rows: string[] = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const out = new Float32Array(16);
  for (let i = 0; i < placements.length; i += STRIDE) {
    const x = placements[i];
    const y = placements[i + 1];
    const z = placements[i + 2];
    if ((x - fx) ** 2 + (z - fz) ** 2 > reach2) continue;
    if ((x - camX) ** 2 + (y - camY) ** 2 + (z - camZ) ** 2 > GROUND_COVER_REACH ** 2) continue;
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), placements[i + 5]);
    // On the railway's hillside a clump grows out of the slope, its root in it.
    const sunk = leanOnRidge(x, z, quaternion) ? 0.1 : 0;
    matrix
      .compose(
        new THREE.Vector3(x, y - sunk, z),
        quaternion,
        new THREE.Vector3(placements[i + 3], placements[i + 4], placements[i + 3])
      )
      .toArray(out);
    rows.push([...out, placements[i + 6], placements[i + 7], placements[i + 8]].join(','));
  }
  return rows.sort();
}

/**
 * A camera path round the site: a loop through the meadows and woods, at
 * walking height on the ground, or `above` metres over it when given.
 */
function cameraPath(steps: number, above = 1.7) {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * Math.PI * 2;
    const x = Math.cos(t) * 150 + Math.sin(t * 3) * 40;
    const z = Math.sin(t) * 150 + Math.cos(t * 2) * 40;
    const y = sampleTerrainGroundHeight(x, z, 128) + above;
    const heading = t + Math.PI / 2;
    return {
      x,
      y,
      z,
      fx: x + Math.cos(heading) * LOOK_AHEAD,
      fz: z + Math.sin(heading) * LOOK_AHEAD,
    };
  });
}

describe('ground cover selection', () => {
  // The terrain's shared lazy data (height field, splat map, ground
  // character) is built first: the terrain builds it at load anyway, and it
  // is not ground cover's cost. The same goes for the hills' meshes, which the
  // sky builds to draw them: grass stands on their hem since endHills. And for the
  // turf's macro map, which the terrain samples: the clumps take their tint from it. And
  // for the kerb's runs, which the kerb itself is laid from: grass stands along its foot.
  sampleTerrainGroundHeight(0, 0, 128);
  sampleTerrainGroundHeight(0, 0, 256);
  sampleSceneryGroundHeight(0, 0, 128);
  groundCharacterAt(0, 0);
  grassAlbedoAt(0, 0);
  generateTerrainMacro(256);
  buildPerimeterKerbRuns();
  // The first call lays the site out once and samples its heights; a later
  // call on another grid (a quality change) only samples the heights.
  let started = threadWorkMs();
  const placements = groundCoverPlacements(128);
  const layoutMs = threadWorkMs() - started;
  started = threadWorkMs();
  groundCoverPlacements(256);
  const regridMs = threadWorkMs() - started;
  const fields = Object.fromEntries(
    GROUND_COVER_KINDS.map((kind) => [kind, binGroundCover(placements[kind])])
  ) as Record<(typeof GROUND_COVER_KINDS)[number], ReturnType<typeof binGroundCover>>;

  it('places the site within budget, and reports the census', () => {
    const census = GROUND_COVER_KINDS.map((kind) => `${kind} ${fields[kind].count}`).join(', ');
    console.info(
      `ground cover: ${census}; layout and heights ${layoutMs.toFixed(0)} ms, new grid ${regridMs.toFixed(0)} ms`
    );
    // Regression guards on a shared, loaded box, not the targets (see the report).
    expect(layoutMs).toBeLessThan(1500);
    expect(regridMs).toBeLessThan(600);
  });

  it('keeps the layout across grids and moves only the heights', () => {
    const other = groundCoverPlacements(256);
    for (const kind of GROUND_COVER_KINDS) {
      const a = placements[kind];
      const b = other[kind];
      expect(b.length).toBe(a.length);
      let moved = 0;
      for (let i = 0; i < a.length; i++) if (i % STRIDE !== 1 && !Object.is(a[i], b[i])) moved++;
      expect(moved, kind).toBe(0);
    }
  });

  it('selects exactly what the full scan selected, at walking height and raised', () => {
    for (const above of [1.7, 32]) {
      for (const kind of GROUND_COVER_KINDS) {
        const field = fields[kind];
        const matrices = new Float32Array(field.count * 16);
        const colors = new Float32Array(field.count * 3);
        for (const { x, y, z, fx, fz } of cameraPath(24, above)) {
          const count = selectGroundCover(field, fx, fz, x, y, z, matrices, colors, field.count);
          const rows = Array.from({ length: count }, (_, i) => {
            const matrix = matrices.subarray(i * 16, i * 16 + 16);
            return [...matrix, ...colors.subarray(i * 3, i * 3 + 3)].join(',');
          }).sort();
          expect(rows, `${kind} at ${x.toFixed(0)},${y.toFixed(0)},${z.toFixed(0)}`).toEqual(
            legacySelect(placements[kind], fx, fz, x, y, z)
          );
        }
      }
    }
  });

  it('selects nothing a raised camera would draw at zero size', () => {
    // The overview and farm cameras, and one high enough that no clump is in reach.
    const { overview, farm } = SITE_LAYOUT.cameras;
    const poses = [
      { name: 'overview', position: overview.position, target: overview.target },
      { name: 'farm', position: farm.position, target: farm.target },
    ];
    for (const { name, position, target } of poses) {
      const [x, y, z] = position;
      const heading = Math.atan2(target[2] - z, target[0] - x);
      const fx = x + Math.cos(heading) * LOOK_AHEAD;
      const fz = z + Math.sin(heading) * LOOK_AHEAD;
      let flat = 0;
      let reached = 0;
      for (const kind of GROUND_COVER_KINDS) {
        const field = fields[kind];
        const matrices = new Float32Array(field.count * 16);
        const colors = new Float32Array(field.count * 3);
        const count = selectGroundCover(field, fx, fz, x, y, z, matrices, colors, field.count);
        reached += count;
        // Every selected root (the matrix's translation) is within reach in 3D.
        let farthest = 0;
        for (let i = 0; i < count; i++) {
          const m = i * 16;
          farthest = Math.max(
            farthest,
            Math.hypot(matrices[m + 12] - x, matrices[m + 13] - y, matrices[m + 14] - z)
          );
        }
        expect(farthest).toBeLessThanOrEqual(GROUND_COVER_REACH + 1e-3);
        // What the ground-plane reach took: every clump inside the 2D disc.
        for (let i = 0; i < field.count; i++) {
          const px = field.xz[i * 2];
          const pz = field.xz[i * 2 + 1];
          if ((px - x) ** 2 + (pz - z) ** 2 > GROUND_COVER_REACH ** 2) continue;
          if ((px - fx) ** 2 + (pz - fz) ** 2 > (GROUND_COVER_REACH + LOOK_AHEAD) ** 2) continue;
          flat++;
        }
      }
      console.info(`${name} camera at y ${y}: ${reached} clumps in 3D reach, ${flat} on the plane`);
      expect(reached).toBeLessThanOrEqual(flat);
    }
    const high = cameraPath(1, GROUND_COVER_REACH + 1)[0];
    for (const kind of GROUND_COVER_KINDS) {
      const field = fields[kind];
      const matrices = new Float32Array(field.count * 16);
      const colors = new Float32Array(field.count * 3);
      expect(
        selectGroundCover(field, high.fx, high.fz, high.x, high.y, high.z, matrices, colors, 1e6)
      ).toBe(0);
    }
  });

  it('reselects the largest kind in well under a frame', () => {
    const field = fields.longGrass;
    const capacity = 18000;
    const matrices = new Float32Array(capacity * 16);
    const colors = new Float32Array(capacity * 3);
    const path = cameraPath(400);
    for (const { x, y, z, fx, fz } of path.slice(0, 40))
      selectGroundCover(field, fx, fz, x, y, z, matrices, colors, capacity);
    // Best of three passes, each the mean over the whole path: the box is
    // shared, and another process's burst is not the selection's cost.
    let selected = 0;
    let meanMs = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      selected = 0;
      const t0 = performance.now();
      for (const { x, y, z, fx, fz } of path)
        selected += selectGroundCover(field, fx, fz, x, y, z, matrices, colors, capacity);
      meanMs = Math.min(meanMs, (performance.now() - t0) / path.length);
    }
    console.info(
      `longGrass reselection: ${meanMs.toFixed(3)} ms mean, ${(selected / path.length).toFixed(0)} clumps`
    );
    expect(selected).toBeGreaterThan(0);
    expect(meanMs).toBeLessThan(0.3);
  });
});
