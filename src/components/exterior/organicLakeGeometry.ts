import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';

/**
 * Art E4: the lake lies in the ground. The lawn's own turf rolls down to a
 * water line below it (`terrain/lakeShoreRing.ts`) in place of a raised bank
 * of earth round a pool that stood 17 cm over the grass. Read once, as the
 * layout is.
 */
export const LAKE_SUNK = artOn('E4');
/** Metres from the sunk water line up to the lawn. */
export const LAKE_BANK_RISE = 0.24;

// ART E4: 72 goes when E4 is on for good. Twice as many, so the water's edge
// is a curve and not 1.6 m straights when you stand beside it.
const DEFAULT_SEGMENTS = LAKE_SUNK ? 144 : 72;
export const LAKE_BED_RIM = 0.94;
export const LAKE_SHALLOW_DEPTH = 0.12;

/** Shared optical/physical profile, metres below the .15m water datum. */
export function lakeBedDepth(radius: number, depth: number): number {
  return THREE.MathUtils.lerp(
    LAKE_SHALLOW_DEPTH,
    depth,
    1 - THREE.MathUtils.smoothstep(radius, 0.42, 1)
  );
}

function shorelineFactor(angle: number, seed: number): number {
  return (
    1 +
    Math.sin(angle * 3 + seed) * 0.055 +
    Math.sin(angle * 5 - seed * 1.7) * 0.035 +
    Math.sin(angle * 11 + seed * 0.6) * 0.015
  );
}

/** The water's outline as a fraction of its radii at `angle` (the geometry's
 * plane angle, which is minus the world angle: plane y is -world z). */
export const lakeShorelineFactor = (angle: number, seed = 0.74) => shorelineFactor(angle, seed);

/**
 * How much bare margin the shore shows at `angle` (plane angle), 0 to 1: 0 is
 * turf to the water's edge over a dark silt bed, 1 an earth margin of up to
 * about 1.4 m over a pale sand shelf. Three unrelated periods make bays and
 * spits of every length. One width all round read as a dug pool lip (D-141).
 * Phased so the SE angler's deck (world angle 25-55 degrees) lands on turf
 * over dark water and its skiff does not lie over pale sand; the mean is 0.45.
 */
export function lakeMarginAt(angle: number, seed = 0.74): number {
  const hold = lakeReedHold(angle);
  const n =
    0.5 +
    Math.sin(angle * 2 + seed * 1.9 - 1.5) * 0.3 +
    Math.sin(angle * 5 - seed * 0.5 + 2.5) * 0.22 +
    Math.sin(angle * 9 + seed * 3.1) * 0.14;
  return Math.max(hold, THREE.MathUtils.smoothstep(n, 0.3, 0.8));
}

/**
 * Pale sand under the shallows at `angle` (plane angle), 0.15 to 1: the bare
 * margin's shelf, broken into bars of a few metres with silt between them.
 * One even pale band, lifted 2.2x, read as a concrete or plastic liner at
 * the water's edge (`lake` noon, west shore). Bed and bank row 0 share it.
 */
export function lakeShelfAt(angle: number, seed = 0.74): number {
  const bars =
    0.5 + 0.5 * Math.sin(angle * 13 + seed * 2.3) * Math.sin(angle * 31 - seed * 1.1 + 0.8);
  return THREE.MathUtils.lerp(0.25, 1, lakeMarginAt(angle, seed)) * (0.4 + 0.6 * bars);
}

/** Lift on the shelf sand's albedo: pale enough to read through the shallows
 * (unlifted it was a dark slate ring, D-141), never a bright liner. */
export const LAKE_SHELF_LIFT = 0.35;

/** Plane angles of the four planted shore reaches (lakeShoreDetails). */
export const LAKE_REED_REACHES = [0.65, 2.1, 3.8, 5.05] as const;

/**
 * 1 within 0.17 rad of a planted reach, 0 beyond 0.26. The shore reed beds
 * (lakeShoreDetails) stand on the bank at rows 1.65-2.85 there, so the bank
 * (and their roots) stays up over the lawn; sunk, the reeds went under the
 * turf and the dragonflies lost their perches.
 */
export function lakeReedHold(angle: number): number {
  let hold = 0;
  for (const centre of LAKE_REED_REACHES) {
    hold = Math.max(
      hold,
      THREE.MathUtils.smoothstep(Math.cos(angle - centre), Math.cos(0.26), Math.cos(0.17))
    );
  }
  return hold;
}

/**
 * Height of the sunk lake's bank over its water line, metres, `ratio` of the
 * way from the water (0) to the lawn (1). Turf holds a short steep face and
 * rolls over at the top; bare margins come up as a shelving beach.
 */
export function lakeBankHeight(angle: number, ratio: number, seed = 0.74): number {
  const t = THREE.MathUtils.clamp(ratio, 0, 1);
  const beach = lakeMarginAt(angle, seed);
  // Undercut here, slumped there, over a few metres of shore.
  const hold = 2.5 + 0.7 * Math.sin(angle * 9 + seed * 4.3) + 0.4 * Math.sin(angle * 23 - seed);
  const turf = 1 - Math.pow(1 - t, hold);
  const shelve = t * t * (3 - 2 * t);
  return LAKE_BANK_RISE * THREE.MathUtils.lerp(turf, shelve, beach * 0.85);
}

/** Half-widths of the farm lake's water and of its bank's outer edge, metres. */
export const lakeBankRadii = {
  water: [
    SITE_LAYOUT.exteriorFeatures.lake.size[0] / 2 - 1,
    SITE_LAYOUT.exteriorFeatures.lake.size[1] / 2 - 1,
  ],
  shore: [
    SITE_LAYOUT.exteriorFeatures.lake.size[0] / 2 + 1.2,
    SITE_LAYOUT.exteriorFeatures.lake.size[1] / 2 + 1.2,
  ],
} as const;

/**
 * The bank's plan at `angle`, `ratio` of the way from the water line (0) to
 * its outer edge (1), in the lake's plane: the curve the bank mesh is built on.
 */
export function lakeBankPoint(
  angle: number,
  ratio: number,
  water: readonly [number, number],
  shore: readonly [number, number],
  seed = 0.74
): [number, number] {
  const inner = shorelineFactor(angle, seed);
  const outer =
    inner + Math.sin(angle * 7 - seed * 2.1) * 0.01 + Math.sin(angle * 13 + seed) * 0.006;
  const width = 0.65 + Math.sin(angle * 3 + seed) * 0.2 + Math.sin(angle * 7 - seed) * 0.1;
  const factor = THREE.MathUtils.lerp(inner, outer, ratio);
  return [
    Math.cos(angle) *
      THREE.MathUtils.lerp(water[0], THREE.MathUtils.lerp(water[0], shore[0], width), ratio) *
      factor,
    Math.sin(angle) *
      THREE.MathUtils.lerp(water[1], THREE.MathUtils.lerp(water[1], shore[1], width), ratio) *
      factor,
  ];
}

/** The bank's strip under the water: all of it that is drawn when the lake is sunk. */
export function submergedLakeBank(bank: THREE.BufferGeometry): THREE.BufferGeometry {
  const strip = bank.clone();
  const index = bank.index!;
  const kept: number[] = [];
  // Four quads a segment, the submerged one first.
  for (let i = 0; i < index.count; i += 24)
    for (let j = 0; j < 6; j += 1) kept.push(index.getX(i + j));
  strip.setIndex(kept);
  return strip;
}

/**
 * Build a softly irregular lake with concentric radial subdivisions. The extra
 * rings let vertex waves bend continuously across the surface instead of
 * stretching one centre-to-shore triangle over the full lake radius.
 */
export function createOrganicLakeSurfaceGeometry(
  radiusX: number,
  radiusZ: number,
  segments = DEFAULT_SEGMENTS,
  seed = 0.74,
  radialSegments = 6
): THREE.BufferGeometry {
  const safeRadiusX = Math.max(0.1, radiusX);
  const safeRadiusZ = Math.max(0.1, radiusZ);
  const safeSegments = Math.max(12, Math.floor(segments));
  const safeRadialSegments = Math.max(2, Math.floor(radialSegments));
  const positions: number[] = [0, 0, 0];
  const uvs: number[] = [0.5, 0.5];
  const indices: number[] = [];

  for (let ring = 1; ring <= safeRadialSegments; ring += 1) {
    const radialRatio = ring / safeRadialSegments;
    for (let segment = 0; segment <= safeSegments; segment += 1) {
      const progress = segment === safeSegments ? 0 : segment / safeSegments;
      const angle = progress * Math.PI * 2;
      const edgeFactor = shorelineFactor(angle, seed);
      const factor = THREE.MathUtils.lerp(1, edgeFactor, radialRatio * radialRatio);
      const x = Math.cos(angle) * safeRadiusX * radialRatio * factor;
      const z = Math.sin(angle) * safeRadiusZ * radialRatio * factor;
      positions.push(x, z, 0);
      uvs.push(
        0.5 + Math.cos(angle) * radialRatio * 0.5,
        0.5 + Math.sin(angle) * radialRatio * 0.5
      );
    }
  }

  for (let segment = 0; segment < safeSegments; segment += 1) {
    indices.push(0, 1 + segment, 2 + segment);
  }
  const ringStride = safeSegments + 1;
  for (let ring = 1; ring < safeRadialSegments; ring += 1) {
    const innerStart = 1 + (ring - 1) * ringStride;
    const outerStart = innerStart + ringStride;
    for (let segment = 0; segment < safeSegments; segment += 1) {
      const innerLeft = innerStart + segment;
      const innerRight = innerLeft + 1;
      const outerLeft = outerStart + segment;
      const outerRight = outerLeft + 1;
      indices.push(innerLeft, outerLeft, innerRight, innerRight, outerLeft, outerRight);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Build one non-overlapping bank mesh with a damp inner edge, aggregate
 * middle, and grass-tinted outer transition.
 */
export function createOrganicLakeBankGeometry(
  waterRadiusX: number,
  waterRadiusZ: number,
  shoreRadiusX: number,
  shoreRadiusZ: number,
  segments = DEFAULT_SEGMENTS,
  seed = 0.74
): THREE.BufferGeometry {
  const safeSegments = Math.max(12, Math.floor(segments));
  const rows = 5;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // Natural earth, not a pale cream ring: submerged silt, damp waterline earth
  // (the shore-wetness term darkens it further), dry gravelly crest, then earth
  // going to grass. The crest was #ebe0c5 and read as a paved path ring around
  // the water (base-land lake). Each is multiplied by the shore mineral map
  // (mean ~0.27 linear).
  const rowColors = [
    // Row 0 is the submerged slope from the bed's rim to the waterline. It
    // takes the bed's lifted shelf sand (lakeShelfAt, createOrganicLakeBedGeometry;
    // the colour is set per segment below, this entry is unused): at #857c62,
    // unlifted, it showed through the clear shallows as a dark slate ring
    // between the pale shelf and the bank, the hard dark lip (D-141).
    new THREE.Color('#b6a483').multiplyScalar(1 + LAKE_SHELF_LIFT),
    new THREE.Color('#a69478'),
    new THREE.Color('#c0ad8b'),
    // The landward rows go to turf, so the earth is a narrow margin and not a
    // brown ring around the lake (`lake` at noon).
    new THREE.Color('#8c9660'),
    new THREE.Color('#7f9a55'),
  ];
  // Across-bank metres from the waterline (row 1), for the shore-wetness
  // term: rows 3 and 4 dip back below the water's level landward, so a height
  // test would wet the grass side.
  const rowShore = [-0.3, 0, 0.45, 0.9, 1.35] as const;
  // Pale gravel beaches, dark mud and greener reaches alternate along the shore.
  const beach = new THREE.Color('#b3a482');
  const mud = new THREE.Color('#7d6f58');
  const shore: number[] = [];
  // The bank is placed at world y=0.08. Sink its outside edge through the
  // ground datum (-0.02), rather than leaving a raised cut edge above the lawn.
  // No berm: the crest stands 25 mm over the .15 m water line (it was 120 mm,
  // a raised tube whose landward face read as a dark band at 17.25), and
  // where the margin is turf (lakeMarginAt) rows 2 and 3 go under the lawn,
  // so the terrain's own grass meets the water. Sunk rows dive 1.1 m under it:
  // the terrain's exteriorBase polygon offset (factor 6) is worth about 0.2 m
  // of depth at the `water` camera's 45 m and 29 degrees, so a bank sunk 0.2 m
  // still drew over the lawn, out to its full width: a bladeless olive crescent
  // (grass vertex colour x the mineral map) that no terrain term moved.
  const rowHeights = [-0.05, 0.07, 0.095, 0.03, -1.2] as const;
  const sunkRow = -1.2;
  const grassEdge = rowColors[4];
  const colour = new THREE.Color();
  const silt = new THREE.Color('#7a7256');
  const gravel = new THREE.Color('#b6a483');

  for (let segment = 0; segment <= safeSegments; segment += 1) {
    const progress = segment === safeSegments ? 0 : segment / safeSegments;
    const angle = progress * Math.PI * 2;
    const innerFactor = shorelineFactor(angle, seed);
    const outerFactor =
      innerFactor + Math.sin(angle * 7 - seed * 2.1) * 0.01 + Math.sin(angle * 13 + seed) * 0.006;

    // Broad banks alternate with narrow vegetated reaches, wholly inside the
    // existing footprint. The water's outline remains the shared inner curve.
    const width = 0.65 + Math.sin(angle * 3 + seed) * 0.2 + Math.sin(angle * 7 - seed) * 0.1;
    const bankRadiusX = THREE.MathUtils.lerp(waterRadiusX, shoreRadiusX, width);
    const bankRadiusZ = THREE.MathUtils.lerp(waterRadiusZ, shoreRadiusZ, width);
    const margin = lakeMarginAt(angle, seed);
    const shelf = lakeShelfAt(angle, seed);
    // Turf creeping onto the bare earth in tongues a few metres apart, so the
    // margin is broken ground, not an exposed ring (`water` 17.25).
    const creep = THREE.MathUtils.smoothstep(
      Math.sin(angle * 17 + seed) * 0.6 + Math.sin(angle * 29 - 1.3) * 0.4,
      0.3,
      0.8
    );
    const heights = [
      rowHeights[0],
      rowHeights[1],
      THREE.MathUtils.lerp(sunkRow, rowHeights[2], THREE.MathUtils.smoothstep(margin, 0, 0.35)),
      // Row 3 is under the lawn everywhere but the planted reaches, so the
      // earth shows only as far as row 2 stands (lakeMarginAt): no margin to
      // about 0.7 m of it, and the terrain's turf beyond.
      THREE.MathUtils.lerp(sunkRow, rowHeights[3], lakeReedHold(angle)),
      rowHeights[4],
    ];
    const grassy = [
      0,
      Math.max(1 - margin, 0.4 * creep),
      Math.max(1 - margin, 0.85 * creep),
      1 - 0.7 * margin,
      1,
    ];

    for (let row = 0; row < rows; row += 1) {
      const baseRatio = row / (rows - 1);
      // Vary the width of each band without moving either boundary or adding
      // vertices. The bounded derivative stays positive, so rows cannot fold.
      const sweep = Math.sin(angle * 3 + seed) * 0.08 + Math.sin(angle * 7 - seed) * 0.035;
      // Row1 IS the rendered water boundary, pinned at world .15m. Row0
      // continues below it into the basin. Five rows retain reed-root sampling.
      const ratio = row < 2 ? 0 : (row - 1) / 3 + sweep * Math.sin((Math.PI * (row - 1)) / 3);
      const innerScale = row === 0 ? LAKE_BED_RIM : 1;
      const radiusX = THREE.MathUtils.lerp(waterRadiusX * innerScale, bankRadiusX, ratio);
      const radiusZ = THREE.MathUtils.lerp(waterRadiusZ * innerScale, bankRadiusZ, ratio);
      const factor = THREE.MathUtils.lerp(innerFactor, outerFactor, ratio);
      positions.push(
        Math.cos(angle) * radiusX * factor,
        Math.sin(angle) * radiusZ * factor,
        LAKE_SUNK && row > 0
          ? rowHeights[1] + lakeBankHeight(angle, ratio, seed)
          : // ART E4: goes when E4 is on for good.
            heights[row] +
              (row > 1 ? Math.sin(angle * 5 + seed) * 0.018 * Math.sin(Math.PI * baseRatio) : 0)
      );
      // World-metre grain density follows the bank, independent of ring width.
      uvs.push((Math.cos(angle) * radiusX * factor) / 2, (Math.sin(angle) * radiusZ * factor) / 2);
      if (row === 0) {
        // The bed's own rim colour (createOrganicLakeBedGeometry), so the joint is seamless.
        colour
          .copy(silt)
          .lerp(gravel, shelf)
          .multiplyScalar(1 + LAKE_SHELF_LIFT * shelf);
      } else colour.copy(rowColors[row]);
      if (row >= 1 && row <= 2) {
        const reach = Math.sin(angle * 5 + seed * 3.1) * 0.6 + Math.sin(angle * 11 - seed) * 0.4;
        colour.lerp(reach > 0 ? beach : mud, Math.min(1, Math.abs(reach)) * 0.45);
      }
      // The waterline earth is wet, a shade darker than the crest behind it.
      if (row === 1) colour.multiplyScalar(0.72);
      colour.lerp(grassEdge, grassy[row]);
      const shade = 0.9 + 0.1 * Math.sin(angle * 4 + seed + baseRatio * 2);
      colors.push(colour.r * shade, colour.g * shade, colour.b * shade);
      shore.push(rowShore[row] * (0.75 + width * 0.4));
    }
  }

  for (let segment = 0; segment < safeSegments; segment += 1) {
    for (let row = 0; row < rows - 1; row += 1) {
      const innerLeft = segment * rows + row;
      const innerRight = (segment + 1) * rows + row;
      const outerLeft = innerLeft + 1;
      const outerRight = innerRight + 1;
      indices.push(innerLeft, outerLeft, innerRight, innerRight, outerLeft, outerRight);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('watShore', new THREE.Float32BufferAttribute(shore, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Shade the bank as the level ground it stands for: its 0.2 m of fall from
  // the water line to the lawn over a metre or so is a modelling necessity
  // (the water stands over the lawn datum), and lit as a slope it drew a dark
  // band on the grass at a low sun. The waterline row keeps its own normal.
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < normal.count; i += 1) {
    if (i % rows < 2) continue;
    const nx = normal.getX(i) * 0.2;
    const ny = normal.getY(i) * 0.2;
    const nz = normal.getZ(i) * 0.2 + 0.8;
    const length = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i, nx / length, ny / length, nz / length);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

/** Lit mineral basin, physically below all wave troughs. Its outer vertices
 * meet bank row0 exactly, with a half-metre centre and a .12m shallow shelf.
 */
export function createOrganicLakeBedGeometry(radiusX: number, radiusZ: number, depth = 0.5) {
  const geometry = createOrganicLakeSurfaceGeometry(radiusX, radiusZ, DEFAULT_SEGMENTS, 0.74, 12);
  const p = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv');
  const colors: number[] = [];
  // Olive-brown silt in the middle, gravel over the shelf; the caustic
  // injection's wet-silt term darkens both further under water. The pale
  // grey-green silt and cream gravel read as a pool floor (base-land lakeside).
  const silt = new THREE.Color('#7a7256'),
    gravel = new THREE.Color('#b6a483'),
    c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const r = Math.min(1, Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5) * 2);
    p.setXYZ(i, p.getX(i) * LAKE_BED_RIM, p.getY(i) * LAKE_BED_RIM, -lakeBedDepth(r, depth));
    uv.setXY(i, p.getX(i) / 1.7, p.getY(i) / 1.7);
    // Pale sand only where the margin is bare earth (lakeMarginAt); under the
    // turfed reaches the silt runs dark to the edge, as below a vegetated bank.
    const angle = Math.atan2(p.getY(i) / radiusZ, p.getX(i) / radiusX);
    const shelf = THREE.MathUtils.smoothstep(r, 0.45, 0.95) * lakeShelfAt(angle);
    // The bed shares the shore mineral map (mean ~0.27 linear), which left the
    // shelf sand a dark olive under the water (`lake` at noon). Lift the shelf
    // toward the real albedo of pale sand (~0.28 linear after the map), so the
    // shallows read pale and warm within metres of the bank.
    c.copy(silt)
      .lerp(gravel, shelf)
      .multiplyScalar(1 + LAKE_SHELF_LIFT * shelf);
    const shade = 0.94 + 0.06 * Math.sin(p.getX(i) * 0.8 + p.getY(i) * 0.47);
    colors.push(c.r * shade, c.g * shade, c.b * shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.name = 'lake-mineral-basin';
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
