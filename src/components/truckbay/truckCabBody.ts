import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * THE TRACTOR'S CAB AS ONE SHAPED SHELL (2026-12-09).
 *
 * Close-ups (`truck@shipping`, `trailer@shipping`): the truck read
 * as a toy made of blocks. The cab was a rounded box (later swapped for a
 * fitted glb) with a box back wall, four box pillars, six box side panels, a
 * box roof fairing, two corner chamfer plates and a tipped fairing-nose plate:
 * about twenty draws meeting at hard seams. It is now lofted, slice by slice
 * up its height, in the cab group's own metres (x across, y up, z forward):
 *
 * - each slice is a plan outline: rounded front corners (the pillars and
 *   corner deflectors are those corners), a bowed screen, tight back corners;
 * - the front stays upright and at the old z 4.9 up to the windscreen base,
 *   so the grille plate, bars, lamps and bumper still stand proud of it, then
 *   rakes back about 0.25 m and rolls over into a cambered roof;
 * - a roof air deflector, lofted the same way, rises to the trailer's roof
 *   line (4.5 against the box top at 4.575);
 * - one raked, bowed windscreen; a dark backing under it and under each side
 *   window, so the glass reads as glass on a closed cab;
 * - door shut lines, window frames and a pull handle on each side.
 */

/** One plan slice of a lofted body. */
export interface CabSlice {
  readonly y: number;
  readonly halfWidth: number;
  readonly front: number;
  /** How far the front bows forward at the centre line. */
  readonly bow: number;
  readonly back: number;
  readonly frontRadius: number;
  readonly backRadius: number;
}

const slice = (
  y: number,
  halfWidth: number,
  front: number,
  bow: number,
  back: number,
  frontRadius: number,
  backRadius: number
): CabSlice => ({ y, halfWidth, front, bow, back, frontRadius, backRadius });

/**
 * The cab shell, floor to roof. Footprint x +-1.275, z 1.4-4.9.
 *
 * The shell starts at the cab floor (y 1.22), not on the road at 0.475
 * (2026-12-11). Lofted down to 0.475 it was one painted wall from the bumper
 * back to the cab's rear, the steer tyre stood half outside it, and the
 * tractor read as a toy block set on wheels (judged 6.5 after five passes of
 * parts). A cab-over sits ON its chassis: under the floor there is the front
 * module carrying bumper and grille (`TRUCK_CAB_FRONT_MODULE`), the steer
 * tyre in its arch, the step well and the dark chassis.
 */
export const TRUCK_CAB_BODY: readonly CabSlice[] = [
  // The lower panel tucks 5 mm under at the floor and stands full width to
  // the waist; a crease at y 1.87-1.91 steps the upper body 25 mm in, and the
  // glasshouse leans in from there (tumblehome, about 1.5 degrees). The side
  // was one flat painted wall from floor to roof (2026-12-11).
  slice(1.22, 1.27, 4.9, 0, 1.4, 0.24, 0.08),
  slice(1.55, 1.275, 4.9, 0, 1.4, 0.24, 0.08),
  slice(1.87, 1.275, 4.9, 0, 1.4, 0.26, 0.08),
  slice(1.91, 1.25, 4.9, 0, 1.4, 0.26, 0.08),
  slice(2.6, 1.243, 4.8, 0.04, 1.4, 0.3, 0.08),
  slice(3.25, 1.23, 4.64, 0.04, 1.4, 0.3, 0.09),
  slice(3.55, 1.205, 4.55, 0.03, 1.42, 0.28, 0.1),
  slice(3.72, 1.17, 4.46, 0.02, 1.45, 0.25, 0.1),
  slice(3.83, 1.03, 4.38, 0.01, 1.5, 0.2, 0.1),
  slice(3.88, 0.85, 4.3, 0, 1.55, 0.15, 0.1),
];

/**
 * The front module under the cab floor: the panel that carries the bumper,
 * headlamps and lower grille, ahead of the steer tyre (its front at z 4.22).
 * Lofted on the shell's own plan corners, 1-1.5 cm inside the shell so the
 * floor line reads as a shut line, with a rolled bottom edge.
 */
export const TRUCK_CAB_FRONT_MODULE: readonly CabSlice[] = [
  slice(0.475, 1.22, 4.85, 0, 4.34, 0.2, 0.04),
  slice(0.53, 1.26, 4.89, 0, 4.3, 0.24, 0.06),
  slice(1.24, 1.26, 4.89, 0, 4.3, 0.24, 0.06),
];

/** The roof air deflector, faired up to the trailer's roof line. */
export const TRUCK_ROOF_DEFLECTOR: readonly CabSlice[] = [
  // Starts inside the roof's rolled edge, then flares out to the side
  // extenders (CAB_DETAILS) at x +-1.28.
  // Shaped, not boxed (2026-12-11): a broad rounded nose (0.55 m corners), a
  // full-width waist at 4.2 that meets the side extenders, then the sides roll
  // in and over a domed top, so the fairing reads as one moulding rather
  // than a crate on the roof.
  slice(3.75, 1.1, 4.2, 0.03, 1.47, 0.45, 0.1),
  slice(3.95, 1.22, 3.6, 0.08, 1.46, 0.55, 0.12),
  slice(4.2, 1.27, 2.85, 0.07, 1.46, 0.55, 0.14),
  slice(4.38, 1.23, 2.4, 0.05, 1.46, 0.5, 0.16),
  slice(4.48, 1.12, 2.2, 0.03, 1.48, 0.42, 0.16),
  slice(4.52, 0.92, 2.15, 0.02, 1.52, 0.35, 0.14),
];

/** The windscreen opening's height and its inset from the rounded corners. */
export const TRUCK_WINDSCREEN = { bottom: 1.98, top: 3.2, inset: 0.06 } as const;

/** Each side window pane: its plane (|x|), its y and z spans, its thickness. */
export const TRUCK_CAB_SIDE_GLASS = {
  // 1.262, not 1.285: the glasshouse leans in (TRUCK_CAB_BODY), and the pane
  // keeps 7-25 mm off it from sill to head.
  x: 1.262,
  y: [1.95, 3.15],
  z: [2.2, 4.35],
  thickness: 0.01,
} as const;

/** Door: the shut lines' rectangle on each side, round the window. */
export const TRUCK_DOOR = { bottom: 1.38, top: 3.21, back: 2.1, front: 4.42 } as const;

const ARC = 5;
const FRONT_EDGE = 7;

/** Plan outline of one slice, a fixed point count so slices loft together. */
function outline(s: CabSlice): [number, number][] {
  const pts: [number, number][] = [];
  const fr = Math.min(s.frontRadius, s.halfWidth * 0.95);
  const br = Math.min(s.backRadius, s.halfWidth * 0.95);
  const inner = s.halfWidth - fr;
  // Front edge, left to right, bowed.
  for (let i = 0; i < FRONT_EDGE; i++) {
    const t = -1 + (2 * i) / (FRONT_EDGE - 1);
    pts.push([t * inner, s.front + s.bow * (1 - t * t)]);
  }
  // An arc after a straight run keeps its first point, so the run stays flat;
  // the front right corner's first point is the front edge's last.
  const arc = (cx: number, cz: number, r: number, from: number, to: number, first: number) => {
    for (let i = first; i <= ARC; i++) {
      const a = from + ((to - from) * i) / ARC;
      pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
  };
  // Front right corner, down the right side, back right corner, then the
  // back left corner, up the left side and the front left corner.
  arc(s.halfWidth - fr, s.front - fr, fr, Math.PI / 2, 0, 1);
  arc(s.halfWidth - br, s.back + br, br, 0, -Math.PI / 2, 0);
  arc(-s.halfWidth + br, s.back + br, br, -Math.PI / 2, -Math.PI, 0);
  arc(-s.halfWidth + fr, s.front - fr, fr, -Math.PI, -1.5 * Math.PI, 0);
  pts.pop(); // The last arc point repeats the front edge's first.
  return pts;
}

/**
 * Loft the slices into a closed body. The walls share vertices, so their
 * normals are smooth; each cap has its own ring, so only the cap edge creases.
 * Wound so every face points out: along a ring is +x across the front, up the
 * loft is +y, and (along) x (up) faces +z.
 */
function loft(slices: readonly CabSlice[], domeRise: number): THREE.BufferGeometry {
  const rings = slices.map((s) => outline(s).map(([x, z]) => [x, s.y, z] as const));
  const n = rings[0].length;
  const wallPositions: number[] = [];
  for (const ring of rings) for (const p of ring) wallPositions.push(...p);
  const wallIndex: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      const c = (r + 1) * n + i;
      const d = (r + 1) * n + ((i + 1) % n);
      wallIndex.push(a, b, c, b, d, c);
    }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
  walls.setIndex(wallIndex);
  walls.computeVertexNormals();

  const cap = (ring: readonly (readonly [number, number, number])[], rise: number, up: boolean) => {
    const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const cz = ring.reduce((sum, p) => sum + p[2], 0) / ring.length;
    const positions = [...ring.flatMap((p) => [...p]), cx, ring[0][1] + rise, cz];
    const index: number[] = [];
    for (let i = 0; i < n; i++)
      if (up) index.push(i, (i + 1) % n, n);
      else index.push(i, n, (i + 1) % n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  return merge(
    [walls, cap(rings[rings.length - 1], domeRise, true), cap(rings[0], 0, false)],
    'truck-loft'
  );
}

/** The shell's slice at height y, interpolated. */
export function truckCabSliceAt(slices: readonly CabSlice[], y: number): CabSlice {
  if (y <= slices[0].y) return slices[0];
  for (let i = 0; i + 1 < slices.length; i++) {
    const a = slices[i];
    const b = slices[i + 1];
    if (y <= b.y) {
      const t = (y - a.y) / (b.y - a.y);
      const mix = (u: number, v: number) => u + (v - u) * t;
      return slice(
        y,
        mix(a.halfWidth, b.halfWidth),
        mix(a.front, b.front),
        mix(a.bow, b.bow),
        mix(a.back, b.back),
        mix(a.frontRadius, b.frontRadius),
        mix(a.backRadius, b.backRadius)
      );
    }
  }
  return slices[slices.length - 1];
}

/** The shell's front surface at (x, y), on the bowed flat between the corners. */
export function truckCabFrontZ(x: number, y: number): number {
  const s = truckCabSliceAt(TRUCK_CAB_BODY, y);
  const t = Math.min(1, Math.abs(x) / (s.halfWidth - s.frontRadius));
  return s.front + s.bow * (1 - t * t);
}

/** The shell's side plane at height y. */
export function truckCabSideX(y: number): number {
  return truckCabSliceAt(TRUCK_CAB_BODY, y).halfWidth;
}

/** A grid over the windscreen opening, `out` metres in front of the shell. */
function windscreenSheet(out: number, grow: number): THREE.BufferGeometry {
  const W = TRUCK_WINDSCREEN;
  const cols = 8;
  const rows = 4;
  const positions: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = W.bottom - grow + ((W.top - W.bottom + 2 * grow) * j) / rows;
    const s = truckCabSliceAt(TRUCK_CAB_BODY, y);
    const half = s.halfWidth - s.frontRadius - W.inset + grow;
    for (let i = 0; i <= cols; i++) {
      const x = -half + (2 * half * i) / cols;
      positions.push(x, y, truckCabFrontZ(x, y) + out);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      // Along a row is +x, up a column is +y: (x) x (y) faces +z.
      index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * A thin plate on one cab side, its inner face `out` metres off the shell at
 * every height: the shell narrows about 8 mm up the window, and a flat plate
 * set off at its mid height stood up to 7 mm proud at the top.
 */
function sidePlate(
  side: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  out: number,
  depth = 0.006
): THREE.BufferGeometry {
  const mid = (y0 + y1) / 2;
  const x = side * (truckCabSideX(mid) + out + depth / 2);
  // 3 cm rows, so a plate follows the waist crease's 6 cm step as well as the
  // tumblehome.
  const rows = Math.max(4, Math.ceil((y1 - y0) / 0.03));
  const g = new THREE.BoxGeometry(depth, y1 - y0, z1 - z0, 1, rows, 1).translate(
    x,
    mid,
    (z0 + z1) / 2
  );
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setX(i, p.getX(i) + side * (truckCabSideX(p.getY(i)) - truckCabSideX(mid)));
  g.computeVertexNormals();
  return g;
}

function merge(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const plain = parts.map((g) => {
    const p = g.index ? g.toNonIndexed() : g;
    for (const key of Object.keys(p.attributes))
      if (key !== 'position' && key !== 'normal') p.deleteAttribute(key);
    return p;
  });
  const merged = mergeGeometries(plain, false);
  new Set([...parts, ...plain]).forEach((g) => g.dispose());
  if (!merged) throw new Error(`Could not merge ${name}`);
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** The cab shell alone, floor to roof. */
export function createTruckCabShellGeometry(): THREE.BufferGeometry {
  return merge([loft(TRUCK_CAB_BODY, 0.03)], 'truck-cab-shell');
}

/** The front module alone. */
export function createTruckCabFrontModuleGeometry(): THREE.BufferGeometry {
  return merge([loft(TRUCK_CAB_FRONT_MODULE, 0)], 'truck-cab-front-module');
}

/** The cab shell and its front module, in the cab paint: one draw. */
export function createTruckCabBodyGeometry(): THREE.BufferGeometry {
  return merge([loft(TRUCK_CAB_BODY, 0.03), loft(TRUCK_CAB_FRONT_MODULE, 0)], 'truck-cab-body');
}

/** The roof air deflector, in the accent paint. */
export function createTruckRoofDeflectorGeometry(): THREE.BufferGeometry {
  return merge([loft(TRUCK_ROOF_DEFLECTOR, 0.02)], 'truck-roof-deflector');
}

/** One-piece raked windscreen, in the glass. */
export function createTruckWindscreenGeometry(): THREE.BufferGeometry {
  return merge([windscreenSheet(0.018, 0)], 'truck-windscreen');
}

/** Both side panes in the cab's metres, following the shell's taper. */
export function createTruckSideGlassGeometry(): THREE.BufferGeometry {
  const g = TRUCK_CAB_SIDE_GLASS;
  const out = g.x - g.thickness / 2 - truckCabSideX((g.y[0] + g.y[1]) / 2);
  return merge(
    [-1, 1].map((side) => sidePlate(side, g.y[0], g.y[1], g.z[0], g.z[1], out, g.thickness)),
    'truck-side-glass'
  );
}

/**
 * Dark trim on the shell, one draw: the backing under the windscreen (6 cm
 * larger all round, so its margin is the rubber surround) and under each side
 * window, the window frames, the door shut lines and the pull handles.
 */
export function createTruckCabTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [windscreenSheet(0.006, 0.06)];
  const g = TRUCK_CAB_SIDE_GLASS;
  const [y0, y1] = g.y;
  const [z0, z1] = g.z;
  const d = TRUCK_DOOR;
  const f = 0.035;
  for (const side of [-1, 1]) {
    parts.push(sidePlate(side, y0, y1, z0, z1, 0.001));
    parts.push(sidePlate(side, y0 - f, y0, z0 - f, z1 + f, 0.001, 0.016));
    parts.push(sidePlate(side, y1, y1 + f, z0 - f, z1 + f, 0.001, 0.016));
    parts.push(sidePlate(side, y0, y1, z0 - f, z0, 0.001, 0.016));
    parts.push(sidePlate(side, y0, y1, z1, z1 + f, 0.001, 0.016));
    // Door shut lines: back, front and bottom, 22 mm (12 mm did not read at
    // pose range).
    parts.push(sidePlate(side, d.bottom, d.top, d.back - 0.022, d.back, 0));
    parts.push(sidePlate(side, d.bottom, d.top, d.front, d.front + 0.022, 0));
    parts.push(sidePlate(side, d.bottom - 0.022, d.bottom, d.back, d.front, 0));
    // A black rubbing strip in the waist crease, from the cab's back corner
    // round to the front one, so the crease reads as a line from the yard.
    parts.push(sidePlate(side, 1.872, 1.9, 1.5, 4.6, 0.002, 0.012));
    // Pull handle below the window's back corner, on a recessed plate.
    parts.push(sidePlate(side, 1.68, 1.84, d.back + 0.14, d.back + 0.46, 0.001));
    parts.push(sidePlate(side, 1.73, 1.78, d.back + 0.17, d.back + 0.43, 0.007, 0.03));
  }
  return merge(parts, 'truck-cab-trim');
}
