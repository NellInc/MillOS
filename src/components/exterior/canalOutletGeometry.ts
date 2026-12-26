import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { MILLOS_RIVER_CONFIG } from '../terrain/splatMapGenerator';
import { artOn } from '../../runtime/artSwitches';
import { createOutletCoping } from './canalCoping';

// The branch footprint remains the shared woodland exclusion. Its western edge
// meets the main canal's INNER bank; its northern mouth lies inside the river.
const branch = SITE_LAYOUT.exteriorFeatures.canalBranch;
const mainCanal = SITE_LAYOUT.exteriorFeatures.canal;
export const CANAL_OUTLET = {
  /** Outer face of the main canal's west bank: the outlet's north wall runs on
   * across the canal's end to here and closes it (2026-11-07). */
  canalOuterWest: mainCanal.position[0] - mainCanal.width / 2 - 0.5,
  west: branch.position[0] - branch.width / 2,
  east: branch.position[0] + branch.width / 2,
  north: branch.position[2] - branch.length / 2,
  south: branch.position[2] + branch.length / 2,
  width: 8,
  upperLevel: 0.15,
  apronLevel: 0.1,
  lowerLevel: MILLOS_RIVER_CONFIG.waterLevel,
  foundation: -4.5,
  wallTop: 1.05,
} as const;

export const CANAL_WEIR_PROFILE = { radius: 0.28, fallSlope: 0.08, flatOffset: 0.035 } as const;
const fallHeight = CANAL_OUTLET.upperLevel - CANAL_OUTLET.lowerLevel;
const landingOffset =
  CANAL_WEIR_PROFILE.radius +
  (fallHeight - CANAL_WEIR_PROFILE.radius) * CANAL_WEIR_PROFILE.fallSlope;

/** Detailed-film landing; Low retains its original flat sheet. Both stay in the
 * carved river. Working if the detailed curtain and receiving froth meet here.
 */
export const CANAL_WEIR_IMPACT = {
  position: [
    CANAL_OUTLET.east - CANAL_OUTLET.width / 2,
    CANAL_OUTLET.north - landingOffset,
  ] as const,
  halfWidth: CANAL_OUTLET.width / 2,
  runMetres: 5,
} as const;

/** Local XY curtain under the retained pi-Y placement. Its upper edge alone
 * meets the apron; the quarter-round falls outside it, with no coplanar strip.
 */
export function createCanalWeirCurtain() {
  const { radius, fallSlope, flatOffset } = CANAL_WEIR_PROFILE;
  const columns = 24;
  const rows = 20;
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const uv = new Float32Array((columns + 1) * (rows + 1) * 2);
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const angle = (Math.min(row, 6) / 6) * Math.PI * 0.5;
    const drop =
      row <= 6 ? radius * (1 - Math.cos(angle)) : radius + ((row - 6) / 14) * (fallHeight - radius);
    const outward = row <= 6 ? radius * Math.sin(angle) : radius + (drop - radius) * fallSlope;
    for (let col = 0; col <= columns; col++) {
      const i = row * (columns + 1) + col;
      positions.set(
        [(col / columns - 0.5) * CANAL_OUTLET.width, fallHeight / 2 - drop, outward - flatOffset],
        i * 3
      );
      uv.set([col / columns, 1 - drop / fallHeight], i * 2);
      if (row < rows && col < columns) {
        const below = i + columns + 1;
        indices.push(i, below, i + 1, i + 1, below, below + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createCanalOutletSurface() {
  const { west, east, north, south, width } = CANAL_OUTLET;
  const shape = new THREE.Shape([
    new THREE.Vector2(west, -south),
    new THREE.Vector2(east, -south),
    new THREE.Vector2(east, -north),
    new THREE.Vector2(east - width, -north),
    new THREE.Vector2(east - width, -south + width),
    new THREE.Vector2(west, -south + width),
  ]);
  const geometry = new THREE.ShapeGeometry(shape);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (position.getX(i) - west) / (east - west),
      (-position.getY(i) - north) / (south - north)
    );
  return geometry;
}

/** Shallow relief inside the existing wall envelope; the caller retains the
 * rounded copings, wet-colour field and map ownership.
 */
function createOutletAshlarGeometry(
  width: number,
  height: number,
  depth: number,
  treatment: 'wall' = 'wall'
) {
  if (![width, height, depth].every((value) => Number.isFinite(value) && value > 0))
    throw new Error('Outlet stone dimensions must be finite and positive');
  const length = Math.max(width, depth),
    thickness = Math.min(width, depth);
  const recess = 0.018;
  const rim = recess * 2;
  if (Math.min(length, height, thickness) <= rim * 2)
    throw new Error('Outlet stone is too small for its recessed joints');
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  type Point = [number, number, number];
  const quad = (points: Point[], expected: Point, color = 1) => {
    const a = new THREE.Vector3(...points[0]);
    const normal = new THREE.Vector3(...points[1])
      .sub(a)
      .cross(new THREE.Vector3(...points[2]).sub(a))
      .normalize();
    if (normal.dot(new THREE.Vector3(...expected)) < 0) {
      [points[1], points[3]] = [points[3], points[1]];
      normal.negate();
    }
    const start = positions.length / 3;
    for (const point of points) {
      positions.push(...point);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(color, color, color);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  const surface = (axis: 'x' | 'y' | 'z', side: number) => {
    const transform = ([u, v, n]: Point): Point =>
      axis === 'x' ? [n, v, -u] : axis === 'y' ? [u, n, -v] : [u, v, n];
    return (points: Point[], color = 1) =>
      quad(points.map(transform), transform([0, 0, side]), color);
  };
  const rectangle = (u0: number, u1: number, v0: number, v1: number, n: number): Point[] => [
    [u0, v0, n],
    [u1, v0, n],
    [u1, v1, n],
    [u0, v1, n],
  ];
  const pocket = (
    uSize: number,
    vSize: number,
    outside: number,
    axis: 'x' | 'y' | 'z',
    side: number
  ) => {
    const face = surface(axis, side);
    const outer = rectangle(-uSize / 2, uSize / 2, -vSize / 2, vSize / 2, outside);
    const inner = rectangle(
      -uSize / 2 + rim,
      uSize / 2 - rim,
      -vSize / 2 + rim,
      vSize / 2 - rim,
      outside - side * recess
    );
    face(inner, 0.88);
    // A rim wider than the recess keeps adjacent corner returns distinct.
    for (let edge = 0; edge < 4; edge++) {
      const next = (edge + 1) % 4;
      face([outer[edge], outer[next], inner[next], inner[edge]], 0.97);
    }
  };
  for (const side of [-1, 1]) {
    pocket(length, height, (side * thickness) / 2, 'z', side);
    pocket(thickness, height, (side * length) / 2, 'x', side);
    surface(
      'y',
      side
    )(rectangle(-length / 2, length / 2, -thickness / 2, thickness / 2, (side * height) / 2));
  }
  const backingTriangles = indices.length / 3;
  let patches = 0;
  const courses = Math.max(1, Math.ceil(height / 0.8));
  const module = 2.4,
    joint = 0.025;
  const start = -length / 2 + rim,
    end = length / 2 - rim;
  for (let row = 0; row < courses; row++) {
    const low = Math.max(
      -height / 2 + rim,
      -height / 2 + (row * height) / courses + (row === 0 ? 0 : joint / 2)
    );
    const high = Math.min(
      height / 2 - rim,
      -height / 2 + ((row + 1) * height) / courses - (row === courses - 1 ? 0 : joint / 2)
    );
    const offset = row % 2 ? module / 2 : 0;
    for (let column = -1; column <= Math.ceil((end - start) / module); column++) {
      const edge0 = start + column * module + offset,
        edge1 = edge0 + module;
      const left = Math.max(start, edge0 + (edge0 > start ? joint / 2 : 0));
      const right = Math.min(end, edge1 - (edge1 < end ? joint / 2 : 0));
      if (right <= left) continue;
      for (const side of [-1, 1]) {
        surface('z', side)(rectangle(left, right, low, high, (side * thickness) / 2));
        patches++;
      }
    }
    for (const side of [-1, 1]) {
      surface(
        'x',
        side
      )(rectangle(-thickness / 2 + rim, thickness / 2 - rim, low, high, (side * length) / 2));
      patches++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  geometry.setIndex(indices);
  if (depth > width) geometry.rotateY(Math.PI / 2);

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = `canal-outlet-${treatment}`;
  geometry.userData.outletMasonry = {
    treatment,
    patches,
    backingTriangles,
    courses: courses,
    recess,
  };
  return geometry;
}

/** Meter-scaled UVs and lit linear vertex colour survive the ordinary batcher.
 * Working if the actual waterline is damp, coping stays dry and bounds do not move.
 */
export function createOutletStoneGeometry(
  width: number,
  height: number,
  depth: number,
  origin: readonly [number, number, number] = [0, 0, 0],
  coping = false,
  ashlar = false
) {
  // ART finWater: the one long slab goes when finWater is on for good.
  if (coping && artOn('finWater')) return createOutletCoping(width, height, depth);
  const geometry = ashlar
    ? createOutletAshlarGeometry(width, height, depth)
    : coping
      ? new RoundedBoxGeometry(width, height, depth, 2, 0.045)
      : new THREE.BoxGeometry(
          width,
          height,
          depth,
          Math.min(24, Math.max(1, Math.ceil(width / 3))),
          Math.min(18, Math.max(1, Math.ceil(height / 0.35))),
          Math.min(24, Math.max(1, Math.ceil(depth / 3)))
        );
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const colour = new Float32Array(p.count * 3);
  let face = 0;
  for (let i = 0; i < p.count; i++) {
    // RoundedBox keeps six non-indexed original face groups. Smooth bevel
    // normals cross axes inside a triangle; they cannot choose its UV plane.
    while (coping && face + 1 < geometry.groups.length && i >= geometry.groups[face + 1].start)
      face++;
    const side = coping ? face < 2 : Math.abs(n.getX(i)) > 0.5;
    const horizontal = coping ? face === 2 || face === 3 : Math.abs(n.getY(i)) > 0.5;
    const u = side ? p.getZ(i) : p.getX(i);
    const v = horizontal ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / 2, v / 2);
    const x = p.getX(i) + origin[0];
    const y = p.getY(i) + origin[1];
    const z = p.getZ(i) + origin[2];
    const uneven = Math.sin(x * 1.3 + Math.sin(z * 0.6)) * Math.cos(z * 0.91) * 0.08;
    const level = CANAL_OUTLET.upperLevel + uneven;
    const damp = coping ? 0 : 1 - THREE.MathUtils.smoothstep(y, level - 0.22, level + 0.42);
    const moss = coping
      ? 0
      : (1 - THREE.MathUtils.smoothstep(Math.abs(y - level - 0.09), 0.03, 0.24)) *
        (1 - Math.abs(n.getY(i)));
    // Linear RGB multiplier on the retained sRGB stone map, no emissive decal.
    const reliefShade = ashlar ? geometry.getAttribute('color').getX(i) : 1;
    colour.set(
      [
        (1 - damp * 0.34 - moss * 0.07) * reliefShade,
        (1 - damp * 0.32) * reliefShade,
        (1 - damp * 0.36 - moss * 0.05) * reliefShade,
      ],
      i * 3
    );
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return geometry;
}

/** The positive-Z head. It spans the canal's full outer width and the banks
 * stop at its inner face, so its outer face is flush with the bank ends and
 * caps them, at the banks' height and thickness. It used to sit between the
 * banks centred on their ends: 0.5 m proud of them outside, with the banks'
 * 1 x 1.5 m end faces (110 texture repeats across 1 m) showing as pale blocks
 * either side (2026-11-07, Nell: "The other end of the canal isn't flush").
 * Working if the head and banks read as one coursed wall at both corners.
 */
export function canalClosedEndSpec(width: number, length: number) {
  return {
    position: [0, 0.3, length / 2 - 0.5] as [number, number, number],
    size: [width + 1, 1.5, 1] as [number, number, number],
  };
}

/**
 * Inner faces of the main canal's two heads, canal-local z. The south head is
 * the closed end above; the north head is the outlet's north wall carried on
 * across the canal (CANAL_OUTLET.canalOuterWest). The water and the west bank
 * run between them. The canal used to run 1 m past the outlet to an open end:
 * its water stopped in mid-air over the grass, beside a 1 m bank stub whose
 * inner face shared a plane with the outlet wall's end (2026-11-07, Nell:
 * "Canal end near river, end is fucked", "Z-fighting here also").
 */
export function canalHeads(length: number, centerZ: number) {
  return {
    north: CANAL_OUTLET.south - CANAL_OUTLET.width - centerZ,
    south: length / 2 - 1,
  };
}

/** The bank maps repeat 110 times over u = 1 and once over v = 1, authored for
 * the 220 m bank's long faces. Remap every face to that metre scale (2 m by
 * 1.5 m per tile) so a bank's top and ends, and every shorter piece, carry the
 * same stone instead of 110 repeats squeezed across 1 m.
 */
export function createCanalWallGeometry(size: readonly [number, number, number]) {
  const geometry = new THREE.BoxGeometry(...size);
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i);
    const v = Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / 220, v / 1.5);
  }
  return geometry;
}

/**
 * The paved footing along the canal's outside, canal-local x/z rectangles
 * `[minX, maxX, minZ, maxZ]`: the 3 m west towpath it always had, and a gravel
 * mowing strip `strip` wide along the east bank's foot and the closed head's,
 * wrapping the towpath's end, so no bank rises straight out of the lawn
 * (2026-12-12, Nell's screenshot). They meet edge to edge, none overlapping.
 */
export const CANAL_FOOTING = { towpath: 3, strip: 0.4 } as const;
export function canalFootingRects(width: number, length: number, eastStart: number) {
  const outer = width / 2 + 0.5;
  const { towpath, strip } = CANAL_FOOTING;
  return [
    [-outer - towpath, -outer, -length / 2, length / 2],
    [outer, outer + strip, eastStart, length / 2],
    [-outer - towpath, outer + strip, length / 2, length / 2 + strip],
  ] as const;
}

/** One up-facing mesh of the footing rectangles, with the towpath map's old
 * texel density (u over 3 m, v over 220 m, as its scaled unit plane had).
 * Vertices sit about a metre apart at `ground(x, z)`, canal-local, so the
 * footing lies on the rendered terrain as the footpaths do
 * (`createGroundPathGeometry`): held flat, it hung 0.25-0.34 m over the dip
 * at the north head and sank 0.16 m under the rise just south of it on the
 * 64 grid. */
export function createCanalFootingGeometry(
  width: number,
  length: number,
  eastStart: number,
  ground: (x: number, z: number) => number = () => 0
) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const [x0, x1, z0, z1] of canalFootingRects(width, length, eastStart)) {
    const base = positions.length / 3;
    const nx = Math.max(1, Math.ceil(x1 - x0));
    const nz = Math.max(1, Math.ceil(z1 - z0));
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++) {
        const x = x0 + ((x1 - x0) * i) / nx;
        const z = z0 + ((z1 - z0) * j) / nz;
        positions.push(x, ground(x, z), z);
        uvs.push(x / CANAL_FOOTING.towpath, -z / 220);
      }
    // Wound so each face looks up (+y).
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const a = base + i * (nz + 1) + j;
        const c = a + nz + 1;
        indices.push(a, a + 1, c, c, a + 1, c + 1);
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-footing';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The waterline stain on a canal wall (`watCanalStain`): a wet, algae-dark
 * band from just below the water up a wandering `height`, opaque at the water
 * (`alpha[0]`) and fading out at its top (`alpha[1]`), `standoff` off the wall. */
export const CANAL_WALL_STAIN = {
  below: 0.06,
  height: [0.26, 0.5],
  alpha: [0.75, 0],
  standoff: 0.004,
  step: 0.5,
} as const;

/**
 * One merged strip of waterline stain along each canal wall face. A face is
 * `[x, zStart, zEnd, facing]` in the canal group's frame, `facing` +1 for a
 * face looking toward +x. A fifth element `'z'` reads the face across the
 * canal instead (a head): `[z, xStart, xEnd, facing]`, `facing` +1 toward +z.
 * Vertex colour carries the stain's tint and alpha (RGBA): a lit, transparent
 * decal, so the masonry no longer meets the water on a clean ruler line.
 * Working if the walls and both heads carry a dark wet band at the waterline
 * whose top edge wanders.
 */
export function createCanalWallStainGeometry(
  faces: readonly (readonly [number, number, number, number, ('x' | 'z')?])[],
  waterY: number,
  tint: THREE.Color
) {
  const { below, height, alpha, standoff, step } = CANAL_WALL_STAIN;
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (const [x, zStart, zEnd, facing, axis = 'x'] of faces) {
    const across = axis === 'z';
    const segments = Math.max(1, Math.ceil(Math.abs(zEnd - zStart) / step));
    const base = positions.length / 3;
    for (let s = 0; s <= segments; s++) {
      const z = zStart + ((zEnd - zStart) * s) / segments;
      const wander = 0.5 + 0.3 * Math.sin(z * 0.71 + x) + 0.2 * Math.sin(z * 2.3 - x * 0.5);
      const top = waterY + height[0] + (height[1] - height[0]) * wander;
      const wx = x + facing * standoff;
      if (across) {
        positions.push(z, waterY - below, wx, z, top, wx);
        normals.push(0, 0, facing, 0, 0, facing);
      } else {
        positions.push(wx, waterY - below, z, wx, top, z);
        normals.push(facing, 0, 0, facing, 0, 0);
      }
      colors.push(tint.r, tint.g, tint.b, alpha[0], tint.r, tint.g, tint.b, alpha[1]);
      if (s < segments) {
        const a = base + s * 2;
        // Wound so the face looks along `facing` (for zEnd > zStart); swapping
        // the axes for a head mirrors the winding.
        if (facing > 0 !== across) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        else indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-wall-stain';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createCanalClosedEndGeometry(width: number) {
  return createCanalWallGeometry(canalClosedEndSpec(width, 1).size);
}

/**
 * The east bank, canal-local z: from the outer face of the outlet's south wall,
 * which owns the corner across the bank's thickness, to the closed head. It
 * butts both: an end face meeting a face that points the other way, so no two
 * visible faces share a plane. North of the mouth there is no bank any more;
 * the outlet's north wall closes the canal there.
 */
export function canalEastBankSections(length: number, centerZ: number) {
  return [[CANAL_OUTLET.south + 0.8 - centerZ, canalHeads(length, centerZ).south]] as const;
}
