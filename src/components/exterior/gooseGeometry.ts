import * as THREE from 'three';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { CANAL_LOCK_ON } from '../../constants/canalLockLayout';

/**
 * White domestic goose, authored as smooth continuous forms for the merged
 * lakeside and canal craft meshes (one draw each, vertex colours).
 *
 * Local frame: the bird faces +Z, the waterline is y = 0. The hull is a ring
 * sweep in constant-z planes, so the folded wings can be lifted straight off
 * its own surface: they sit flush, and their edges sink into the body instead
 * of standing proud as slabs. A narrow darker strip of the same surface, just
 * proud of it, draws the feather-edge line. Neck, head and bill are tubes swept
 * along curves in the bird's mid plane, with radii that vary along the curve.
 *
 * Working if: every part's normals face outward, nothing sits below y -0.08
 * except the submerged keel, and the head stands about 0.66 m above the water.
 */

export interface GoosePlacement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface GoosePart {
  readonly geometry: THREE.BufferGeometry;
  readonly colour: string;
}

export const GOOSE_COLOURS = {
  plumage: '#e6e0d4',
  wing: '#d9d2c4',
  featherEdge: '#b9af9d',
  bill: '#e27d2c',
  nail: '#8a5634',
  eye: '#181512',
} as const;

/** The two geese on Parkland Lake, in front of the pier. */
export const LAKE_GEESE: readonly GoosePlacement[] = [
  { x: 127.6, y: LAKE_BASIN.waterLevel, z: 125.4, yaw: -0.85 },
  { x: 129.3, y: LAKE_BASIN.waterLevel, z: 124.0, yaw: -1.25 },
];

/**
 * The two geese on the canal below the lock gate (canal water at y 0.12); with the
 * lock at work (E8), off the boat's way, north of the wharf by the west bank.
 * ART E8: the second pair goes when E8 is on for good.
 */
export const CANAL_GEESE: readonly GoosePlacement[] = CANAL_LOCK_ON
  ? [
      { x: -148.7, y: 0.12, z: -19.4, yaw: 0.35 },
      { x: -147.5, y: 0.12, z: -21.2, yaw: 0.8 },
    ]
  : [
      { x: -143.2, y: 0.12, z: 57.5, yaw: 0.85 },
      { x: -145.6, y: 0.12, z: 59.1, yaw: 0.45 },
    ];

/**
 * The two geese on the West Pond (pond water at y 0.15), in the
 * `west-pond-parkland-craft` group's frame, which sits at the pond centre
 * (`SITE_LAYOUT.exteriorFeatures.ponds[0]`, world [-125, 0, 105]).
 */
export const WEST_POND_GEESE: readonly GoosePlacement[] = (
  [
    [-2.05, 5.2, 0.65],
    [-1.62, 5.65, 1.25],
  ] as const
).map(([angle, radius, yaw]) => ({
  x: Math.cos(angle) * radius,
  y: 0.15,
  z: Math.sin(angle) * radius,
  yaw,
}));

/** Invisible click box in the goose's local frame; it encloses the whole bird. */
export const GOOSE_HIT_BOX = {
  centre: [0, 0.31, 0.05] as const,
  size: [0.56, 0.86, 1.14] as const,
};

const TAU = Math.PI * 2;

type SurfacePoint = (u: number, v: number, out: THREE.Vector3) => void;

/**
 * Indexed grid surface. Rows run along u, columns along v; triangles are wound
 * so that d/du x d/dv is the front face. A closed-v grid repeats its seam
 * column, and the seam normals are averaged so no shading line shows. A row
 * that collapses to a point (a pole) takes the normal pointing away from the
 * neighbouring row, so tips shade as tips rather than as a pinched star.
 */
function gridSurface(
  rows: number,
  cols: number,
  point: SurfacePoint,
  closedV: boolean,
  flip = false
): THREE.BufferGeometry {
  const positions = new Float32Array((rows + 1) * (cols + 1) * 3);
  const uvs = new Float32Array((rows + 1) * (cols + 1) * 2);
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= rows; i += 1) {
    for (let j = 0; j <= cols; j += 1) {
      const k = i * (cols + 1) + j;
      point(i / rows, j / cols, p);
      p.toArray(positions, k * 3);
      uvs[k * 2] = i / rows;
      uvs[k * 2 + 1] = j / cols;
      if (i < rows && j < cols) {
        const b = k + cols + 1;
        if (flip) indices.push(k, k + 1, b, k + 1, b + 1, b);
        else indices.push(k, b, k + 1, k + 1, b, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const n = new THREE.Vector3();
  const m = new THREE.Vector3();
  if (closedV) {
    for (let i = 0; i <= rows; i += 1) {
      const a = i * (cols + 1);
      const b = a + cols;
      n.fromBufferAttribute(normal, a).add(m.fromBufferAttribute(normal, b));
      if (n.lengthSq() > 1e-12) {
        n.normalize();
        normal.setXYZ(a, n.x, n.y, n.z);
        normal.setXYZ(b, n.x, n.y, n.z);
      }
    }
  }
  const ringCentre = (row: number, out: THREE.Vector3) => {
    out.set(0, 0, 0);
    for (let j = 0; j < cols; j += 1) {
      out.add(m.fromArray(positions, (row * (cols + 1) + j) * 3));
    }
    return out.multiplyScalar(1 / cols);
  };
  const ringSpan = (row: number) => {
    let span = 0;
    const c = ringCentre(row, new THREE.Vector3());
    for (let j = 0; j < cols; j += 1) {
      span = Math.max(span, m.fromArray(positions, (row * (cols + 1) + j) * 3).distanceTo(c));
    }
    return span;
  };
  for (const [pole, next] of [
    [0, 1],
    [rows, rows - 1],
  ] as const) {
    // An open patch's collapsed row is sunk into the body; its own triangles
    // already give it the surface normal.
    if (!closedV || ringSpan(pole) > 1e-5) continue;
    const tip = ringCentre(pole, new THREE.Vector3());
    n.copy(tip).sub(ringCentre(next, new THREE.Vector3()));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    for (let j = 0; j <= cols; j += 1) normal.setXYZ(pole * (cols + 1) + j, n.x, n.y, n.z);
  }
  normal.needsUpdate = true;
  return geometry;
}

/**
 * Tube swept along a curve with an elliptical section. `side` is
 * tangent x refUp, `up` is side x tangent; rx runs along side, ry along up.
 */
function sweptTube(
  curve: THREE.Curve<THREE.Vector3>,
  rx: (t: number) => number,
  ry: (t: number) => number,
  refUp: THREE.Vector3,
  rings: number,
  radial: number
): THREE.BufferGeometry {
  const c = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  return gridSurface(
    rings,
    radial,
    (u, v, out) => {
      curve.getPointAt(u, c);
      curve.getTangentAt(u, tangent);
      side.crossVectors(tangent, refUp).normalize();
      up.crossVectors(side, tangent).normalize();
      const angle = v * TAU - Math.PI / 2;
      const a = Math.cos(angle) * rx(u);
      const b = Math.sin(angle) * ry(u);
      out.copy(c).addScaledVector(side, a).addScaledVector(up, b);
    },
    true
  );
}

const capFront = (t: number, span: number) =>
  t >= span ? 1 : Math.sqrt(Math.max(0, 1 - (1 - t / span) ** 2));
const capBack = (t: number, from: number) =>
  t <= from ? 1 : Math.sqrt(Math.max(0, 1 - ((t - from) / (1 - from)) ** 2));

// Hull: t = 0 at the breast (z +0.42), t = 1 at the tail tip (z -0.46).
const HULL_FRONT_Z = 0.42;
const HULL_LENGTH = 0.88;
const HULL_SHOULDER = 0.42;

/** Hull section at t: centre height, half width, half height, z. */
export function gooseHullSection(t: number) {
  const w = Math.max(0, (t - HULL_SHOULDER) / (1 - HULL_SHOULDER));
  const envelope = t < HULL_SHOULDER ? capFront(t, HULL_SHOULDER) : (1 - w * w) ** 0.9;
  return {
    z: HULL_FRONT_Z - HULL_LENGTH * t,
    // The tail lifts clear of the water and comes to a point.
    cy: 0.12 + 0.115 * w * w,
    rx: 0.215 * envelope,
    ry: 0.17 * envelope * (1 - 0.4 * w),
  };
}

function hullPoint(t: number, angle: number, lift: number, out: THREE.Vector3) {
  const s = gooseHullSection(t);
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  out.set(c * s.rx, s.cy + sn * s.ry, s.z);
  if (lift !== 0 && s.rx > 1e-6 && s.ry > 1e-6) {
    // Ellipse normal in the section plane; the hull's own taper is gentle
    // over a wing's few millimetres of lift.
    const nx = c / s.rx;
    const ny = sn / s.ry;
    const len = Math.hypot(nx, ny);
    out.x += (nx / len) * lift;
    out.y += (ny / len) * lift;
  }
}

const WING = { t0: 0.25, t1: 0.9, centre: 0.58, half: 0.46, lift: 0.024, sink: 0.006 };

/**
 * A folded wing lifted off the hull's upper flank. The band narrows to a point
 * at the rear and climbs toward the back, so the wingtips meet over the rump.
 * Lift goes negative at the band's edge, so the edge sinks into the body.
 * `across` picks a slice of the band (-1 lower edge, +1 upper edge); `raise`
 * floats that slice just above the wing, which is how the feather-edge line is
 * drawn: the same surface, a narrow strip, 1.5 mm proud.
 */
function foldedWing(
  sign: 1 | -1,
  across: readonly [number, number],
  raise: number,
  cols: number
): THREE.BufferGeometry {
  return gridSurface(
    12,
    cols,
    (u, v, out) => {
      const t = WING.t0 + u * (WING.t1 - WING.t0);
      // Band centre climbs from the upper flank toward the spine at the rear.
      const centre = WING.centre + 0.55 * u ** 1.5;
      const half = WING.half * capFront(u, 0.22) * (1 - u ** 2.2) ** 0.7;
      const a = across[0] + v * (across[1] - across[0]);
      const angle = centre + a * half;
      const bulge = (1 - a * a) ** 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.08)) ** 0.4;
      const lift = WING.lift * bulge - WING.sink + raise;
      // The left wing mirrors the angle about the spine.
      hullPoint(t, sign === 1 ? angle : Math.PI - angle, lift, out);
    },
    false,
    // Mirroring reverses v against the hull angle on the left wing; flip the
    // winding there so its front face stays outward.
    sign === -1
  );
}

function wingPair(): GoosePart[] {
  const parts: GoosePart[] = [];
  for (const sign of [1, -1] as const) {
    parts.push({ geometry: foldedWing(sign, [-1, 1], 0, 8), colour: GOOSE_COLOURS.wing });
    // About 1 cm wide along the lower edge, running out to the wingtip.
    parts.push({
      geometry: foldedWing(sign, [-0.93, -0.8], 0.0015, 2),
      colour: GOOSE_COLOURS.featherEdge,
    });
  }
  return parts;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const midPlane = (points: readonly (readonly [number, number])[]) =>
  new THREE.CatmullRomCurve3(
    points.map(([y, z]) => new THREE.Vector3(0, y, z)),
    false,
    'centripetal'
  );

/** All parts of one goose in its local frame. Callers own the geometries. */
export function createWhiteGooseParts(): GoosePart[] {
  const hull = gridSurface(
    24,
    16,
    (u, v, out) => hullPoint(u, v * TAU - Math.PI / 2, 0, out),
    true
  );

  // Thick neck carried upright: a smooth S only where it leaves the breast.
  const neck = sweptTube(
    midPlane([
      [0.17, 0.25],
      [0.27, 0.335],
      [0.38, 0.366],
      [0.5, 0.355],
      [0.6, 0.36],
      [0.648, 0.37],
    ]),
    (t) => (0.043 + 0.03 * (1 - t) ** 1.6) * 1.08,
    (t) => (0.043 + 0.03 * (1 - t) ** 1.6) * 0.92,
    X_AXIS,
    18,
    12
  );

  // Wedge head: deep rounded crown tapering down into the bill. Its front is
  // closed too: the bill comes out through the rounded face, so no open ring
  // shows around the bill base.
  const head = sweptTube(
    midPlane([
      [0.655, 0.312],
      [0.662, 0.37],
      [0.647, 0.43],
      [0.627, 0.475],
    ]),
    (t) => 0.043 * capFront(t, 0.3) * capBack(t, 0.78) * (1 - 0.3 * Math.max(0, (t - 0.3) / 0.7)),
    (t) =>
      0.053 *
      capFront(t, 0.3) *
      capBack(t, 0.78) *
      (1 - 0.38 * Math.max(0, (t - 0.3) / 0.7) ** 0.8),
    Y_AXIS,
    14,
    12
  );

  // Stout bill, deep at the base, rounded at the tip.
  const bill = sweptTube(
    midPlane([
      [0.629, 0.445],
      [0.617, 0.51],
      [0.604, 0.566],
    ]),
    (t) => THREE.MathUtils.lerp(0.027, 0.016, t) * capBack(t, 0.72),
    (t) => THREE.MathUtils.lerp(0.031, 0.013, t ** 0.8) * capBack(t, 0.72),
    Y_AXIS,
    10,
    10
  );

  const nail = new THREE.SphereGeometry(1, 8, 6)
    .scale(0.0125, 0.0075, 0.014)
    .translate(0, 0.611, 0.556);
  const eyes = [-1, 1].map((sx) =>
    new THREE.SphereGeometry(0.0105, 8, 6).translate(sx * 0.031, 0.668, 0.4)
  );

  return [
    { geometry: hull, colour: GOOSE_COLOURS.plumage },
    { geometry: neck, colour: GOOSE_COLOURS.plumage },
    { geometry: head, colour: GOOSE_COLOURS.plumage },
    ...wingPair(),
    { geometry: bill, colour: GOOSE_COLOURS.bill },
    { geometry: nail, colour: GOOSE_COLOURS.nail },
    ...eyes.map((geometry) => ({ geometry, colour: GOOSE_COLOURS.eye })),
  ];
}

/** Hands every part of one placed goose to `add` (a PlotGeometry's `add`). */
export function addWhiteGoose(
  placement: GoosePlacement,
  add: (geometry: THREE.BufferGeometry, colour: string) => void
) {
  for (const part of createWhiteGooseParts()) {
    part.geometry.rotateY(placement.yaw);
    part.geometry.translate(placement.x, placement.y, placement.z);
    add(part.geometry, part.colour);
  }
}
