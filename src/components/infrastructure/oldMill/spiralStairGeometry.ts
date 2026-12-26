/**
 * The cast-iron spiral stair to the sifter gallery (art report B20).
 *
 * One tread is cast once and stacked forty-four times round the column, as the
 * real ones were: a pierced plate with its riser, collar and two balusters. The
 * column, the running handrail and the landing are one more piece. The near
 * tread is pierced through; the far one is the same outline without the holes.
 */
import * as THREE from 'three';
import { artOn } from '../../../runtime/artSwitches';
import { STAIR, STAIR_LANDING } from '../../../constants/oldMillLayout';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import type { BoxInstance } from '../OptimizedFactoryInfrastructure';
import { lathe, type Ironwork, type Point } from './ironwork';

// Eau-de-nil, as such stairs often were: the hall's own dark teal lost it from
// across the floor, and cream read as more flour sacks (looked at, 2026-12-24).
const IRON = '#5f8577',
  SHADE = '#3c594f',
  WORN = '#7f8683',
  // Faces that look up take the roof lamps full on, so what feet have bared is darker than it reads.
  NOSING = '#565c5a',
  TRODDEN = '#2b2f2e',
  BRASS = '#c08a45';

const { rise, step, treadRadius: R, railRadius, railHeight, columnRadius: C } = STAIR;
const PLATE = 0.022;
const NOSE = -0.026;
/** The guard under the low part of the first turn, angles as the treads'. */
const HOOP = { radius: 1.06, from: Math.PI * 0.62, to: Math.PI * 0.985 } as const;
/** `endHall`: the guard is tied in. Its low end runs on until the treads come down to it. */
const TIED = artOn('endHall');
/** Centre of the gallery's top rail over its deck (buildProcessGallery). */
const GALLERY_RAIL = 1.145;

const polar = (radius: number, angle: number): [number, number] => [
  radius * Math.cos(angle),
  radius * Math.sin(angle),
];
/** A flat casting drawn in plan (x, z), its top face at y 0. */
function casting(shape: THREE.Shape, depth: number, at = 0) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 })
    .rotateX(Math.PI / 2)
    .translate(0, at, 0);
}
function outline(points: readonly (readonly [number, number])[], path: THREE.Path) {
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}
/** The tread's plan: its front edge stands proud of the riser, its back runs under the next. */
function treadPlan(corners = 6) {
  const edge = Array.from({ length: corners }, (_, i) =>
    polar(R, NOSE + ((step - NOSE) * i) / (corners - 1))
  );
  return outline(
    [polar(C + 0.012, NOSE * 3), ...edge, polar(C + 0.012, step + 0.02)],
    new THREE.Shape()
  ) as THREE.Shape;
}
/** Paint gone from the part of a tread that feet use: between the hands' reach, near the nose. */
function walkOff(plate: THREE.BufferGeometry) {
  const at = plate.getAttribute('position'),
    facing = plate.getAttribute('normal'),
    paint = plate.getAttribute('color');
  const bare = new THREE.Color(TRODDEN),
    c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    if (facing.getY(i) < 0.5) continue;
    const x = at.getX(i),
      z = at.getZ(i),
      out = Math.hypot(x, z),
      back = Math.atan2(z, x) / step;
    const lane = Math.max(0, 1 - Math.abs(out - 0.66) / 0.5);
    const grain = 0.75 + 0.25 * Math.sin(x * 91 + z * 57);
    c.fromBufferAttribute(paint, i).lerp(
      bare,
      Math.min(0.94, 0.55 + 1.2 * lane * (1 - 0.5 * back) * grain)
    );
    paint.setXYZ(i, c.r, c.g, c.b);
  }
}
/** The stair's paint, `share` of it walked away. */
const worn = (share: number) =>
  '#' + new THREE.Color(IRON).lerp(new THREE.Color(TRODDEN), 0.6 + 0.34 * share).getHexString();
/** Rows of slots with the ribs left between them, wider rows further out. */
function pierce(plan: THREE.Shape) {
  for (const [inner, outer, count] of [
    [0.3, 0.5, 2],
    [0.54, 0.76, 4],
    [0.8, 1.035, 6],
  ] as const) {
    const middle = (inner + outer) / 2,
      margin = 0.045 / middle,
      rib = 0.021 / middle;
    const width = (step - NOSE - margin * 1.6 + rib) / count;
    for (let i = 0; i < count; i++) {
      const a = NOSE + margin + i * width,
        b = a + width - rib,
        mid = (a + b) / 2;
      // Pointed at both ends, like the lights of a small window.
      plan.holes.push(
        outline(
          [
            polar(inner + 0.02, a),
            polar(inner, mid),
            polar(inner + 0.02, b),
            polar(outer - 0.02, b),
            polar(outer, mid),
            polar(outer - 0.02, a),
          ],
          new THREE.Path()
        )
      );
    }
  }
  return plan;
}

/** The upright under a tread's nose, an arcade of small round heads. */
function riser(g: PlotGeometry) {
  const height = rise - PLATE;
  const plan = outline(
    [
      [C, 0],
      [R - 0.03, 0],
      [R - 0.03, height],
      [C, height],
    ],
    new THREE.Shape()
  ) as THREE.Shape;
  for (let i = 0; i < 5; i++) {
    const w = 0.066,
      x = 0.24 + i * 0.17;
    const arch = new THREE.Path();
    arch.moveTo(x - w, 0.034);
    arch.lineTo(x + w, 0.034);
    arch.lineTo(x + w, 0.082);
    for (let k = 1; k < 5; k++)
      arch.lineTo(x + w * Math.cos((k * Math.PI) / 5), 0.082 + w * Math.sin((k * Math.PI) / 5));
    arch.lineTo(x - w, 0.082);
    arch.closePath();
    plan.holes.push(arch);
  }
  for (const side of [1, -1]) {
    const face = new THREE.ShapeGeometry(plan);
    if (side < 0) {
      const index = face.index!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
      const n = face.getAttribute('normal');
      for (let i = 0; i < n.count; i++) n.setZ(i, -1);
    }
    g.add(face.translate(0, -height - PLATE, side * 0.004), IRON);
  }
}

/** The same from across the hall: its two bars, and the light between them. */
function farRiser(g: PlotGeometry) {
  const height = rise - PLATE;
  for (const [low, high] of [
    [0, 0.05],
    [0.11, height],
  ])
    for (const turn of [0, Math.PI])
      g.add(
        new THREE.PlaneGeometry(R - 0.03 - C, high - low)
          .rotateY(turn)
          .translate((R - 0.03 + C) / 2, (low + high) / 2 - height - PLATE, 0),
        IRON
      );
}

/** A turned bar standing on a tread, up to the underside of the handrail. */
function baluster(g: PlotGeometry, angle: number, radius: number, thick: number, near: boolean) {
  const [x, z] = polar(radius, angle);
  const top = railHeight + (angle / step) * rise - 0.012;
  const foot = -PLATE - 0.03;
  g.add(
    new THREE.CylinderGeometry(thick, thick, top - foot, near ? 6 : 3, 1, true).translate(
      x,
      (top + foot) / 2,
      z
    ),
    IRON
  );
  if (!near) return;
  for (const [y, size] of [
    [0.46, 0.026],
    [0.055, 0.021],
  ] as const)
    g.add(
      new THREE.CylinderGeometry(size, size, 0.034, 6)
        .toNonIndexed()
        .translate(x, y + (angle / step) * rise * (y > 0.2 ? 1 : 0), z),
      y > 0.2 ? BRASS : IRON
    );
}

/** One tread, its front edge along +x at the origin, its walking face at y 0. */
export function buildStairTread(near = true): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const plan = near ? pierce(treadPlan()) : treadPlan(3);
  g.add(casting(plan, PLATE), IRON);
  walkOff(g.parts[0]);
  // The nose is bright: a century of boots.
  const [ax, az] = polar(C + 0.02, NOSE),
    [bx, bz] = polar(R, NOSE);
  g.beam([ax, -0.011, az], [bx, -0.011, bz], 0.026, NOSING);
  if (near) {
    // A skirt under the outer edge carries the balusters.
    for (let i = 0; i < 3; i++) {
      const a = polar(R - 0.012, NOSE + ((step - NOSE) * i) / 3),
        b = polar(R - 0.012, NOSE + ((step - NOSE) * (i + 1)) / 3);
      g.beam([a[0], -0.044, a[1]], [b[0], -0.044, b[1]], 0.028, SHADE);
    }
    g.add(new THREE.CylinderGeometry(C + 0.02, C + 0.03, 0.055, 10).translate(0, -0.024, 0), SHADE);
  }
  if (near) riser(g);
  else farRiser(g);
  baluster(g, 0.02, railRadius, 0.0125, near);
  baluster(g, 0.02 + step / 2, railRadius, 0.0105, near);
  return g.finish({ keepIndices: true });
}

/** Where each of the treads stands. */
export function stairTreadMatrices(): THREE.Matrix4[] {
  return Array.from({ length: STAIR.treads }, (_, i) =>
    new THREE.Matrix4()
      .makeRotationY(-(STAIR.start + i * step))
      .setPosition(STAIR.x, (i + 1) * rise, STAIR.z)
  );
}

/** The handrail's line: up with the nosings, then level round the landing. */
class RailLine extends THREE.Curve<THREE.Vector3> {
  constructor() {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()) {
    const at = t * STAIR.treads;
    const angle = STAIR.start + at * step;
    return target.set(
      STAIR.x + railRadius * Math.cos(angle),
      (at + 1) * rise + railHeight,
      STAIR.z + railRadius * Math.sin(angle)
    );
  }
}

/** A turned post: a plinth, a slender shaft, a ring and a ball. */
function newel(g: Ironwork, x: number, y: number, z: number, height: number) {
  g.add(
    lathe(
      [
        [0.062, 0],
        [0.062, 0.05],
        [0.036, 0.09],
        [0.028, 0.2],
        [0.026, height - 0.16],
        [0.044, height - 0.13],
        [0.044, height - 0.1],
        [0.024, height - 0.075],
      ],
      g.fine ? 10 : 6
    ).translate(x, y, z),
    IRON
  );
  g.add(
    new THREE.SphereGeometry(0.052, g.fine ? 10 : 6, g.fine ? 7 : 4).translate(
      x,
      y + height - 0.03,
      z
    ),
    BRASS
  );
}

/** The column, the handrail, the foot and the landing, all standing still. */
export function addStairFrame(g: Ironwork) {
  const { x, z, top } = STAIR;
  // The landing's rail runs into the gallery's own, at the same height.
  const rail = top + GALLERY_RAIL;
  // Column: a spreading foot on the slab, one tall shaft, and a finial over the landing.
  g.add(
    lathe(
      [
        [0.3, 0],
        [0.3, 0.03],
        [0.17, 0.055],
        [0.12, 0.12],
        [C, 0.17],
        [C, top + 0.02],
        [C + 0.02, top + 0.04],
        [0.05, top + 0.1],
        [0.045, rail - 0.03],
        [0.075, rail],
        [0.075, rail + 0.035],
        [0.03, rail + 0.06],
      ],
      g.fine ? 14 : 9
    ).translate(x, 0, z),
    IRON
  );
  for (let i = 0; g.fine && i < 6; i++) {
    const [dx, dz] = polar(0.235, (i / 6) * Math.PI * 2 + 0.3);
    g.add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).translate(x + dx, 0.045, z + dz), WORN);
  }
  g.add(
    new THREE.SphereGeometry(0.078, g.fine ? 12 : 7, g.fine ? 9 : 5).translate(x, rail + 0.13, z),
    BRASS
  );

  g.add(
    new THREE.TubeGeometry(new RailLine(), g.fine ? 120 : 66, 0.021, g.fine ? 6 : 4, false),
    WORN
  );

  const { minX, maxX, minZ, maxZ } = STAIR_LANDING;
  const front = z - railRadius;
  // First and last posts of the rail.
  newel(g, x, 0, front, rise + railHeight + 0.09);
  newel(g, x, top, front, GALLERY_RAIL + 0.14);
  newel(g, maxX + 0.1, top, front, GALLERY_RAIL + 0.14);
  newel(g, maxX + 0.1, top, maxZ - 0.035, GALLERY_RAIL + 0.14);

  // Where the underside comes down to head height a hoop keeps people out from
  // beneath it: three posts and two rails, on the turn the solid closes.
  const hoop = (y: number, radius: number, colour: string) => {
    const bends = (g.fine ? 10 : 5) * (TIED ? 2 : 1);
    // Where a tread's underside is at this height, a stride inside its front edge.
    const meets = STAIR.start + (y / rise - 0.35) * step;
    const from = TIED ? meets : HOOP.from;
    for (let i = 0; i < bends; i++) {
      const [ax, az] = polar(HOOP.radius, from + ((HOOP.to - from) * i) / bends),
        [bx, bz] = polar(HOOP.radius, from + ((HOOP.to - from) * (i + 1)) / bends);
      g.bar([x + ax, y, z + az], [x + bx, y, z + bz], radius, colour, 6);
    }
    if (!TIED) return;
    // Its other end turns in and is clamped round the column.
    const [ex, ez] = polar(HOOP.radius, HOOP.to);
    g.bar([x + ex, y, z + ez], [x, y, z], radius, colour, 6);
    if (g.fine)
      g.add(new THREE.CylinderGeometry(C + 0.018, C + 0.018, 0.06, 12).translate(x, y, z), IRON);
  };
  hoop(1.0, 0.02, WORN);
  hoop(0.52, 0.013, IRON);
  for (const share of [0, 0.5, 1]) {
    const [dx, dz] = polar(HOOP.radius, HOOP.from + (HOOP.to - HOOP.from) * share);
    newel(g, x + dx, 0, z + dz, 1.07);
  }

  // Landing: an iron frame, its slats left open like the treads, bolted to the slab.
  const width = maxX - minX,
    depth = maxZ - minZ;
  for (const [a, b] of [
    [minZ + 0.02, 0.04],
    [maxZ - 0.02, 0.04],
  ] as const)
    g.box([width, 0.11, b], [minX + width / 2, top - 0.055, a], SHADE);
  g.box([0.04, 0.11, depth], [minX + 0.02, top - 0.055, minZ + depth / 2], SHADE);
  g.box([0.012, 0.15, depth], [maxX - 0.006, top - 0.08, minZ + depth / 2], SHADE);
  const slats = g.fine ? 11 : 5;
  for (let i = 0; i < slats; i++)
    g.box(
      [width - 0.05, 0.022, (depth - 0.08) / slats - 0.022],
      [minX + width / 2 + 0.005, top - 0.0112, minZ + 0.04 + ((depth - 0.08) * (i + 0.5)) / slats],
      worn(1 - Math.abs((2 * i + 1) / slats - 1) ** 1.6)
    );
  for (const share of [0.33, 0.67])
    g.box(
      [0.035, 0.07, depth - 0.08],
      [minX + width * share, top - 0.058, minZ + depth / 2],
      SHADE
    );
  // Two pierced knees carry its weight back to the column and out under the slab.
  const knee = new THREE.Shape();
  knee.moveTo(0, 0);
  knee.lineTo(0.92, 0);
  knee.lineTo(0.92, -0.05);
  knee.absarc(0.92, -0.72, 0.67, Math.PI / 2, Math.PI, false);
  knee.lineTo(0.25, -0.78);
  knee.lineTo(0, -0.78);
  knee.closePath();
  const eye = new THREE.Path();
  eye.absarc(0.27, -0.24, 0.12, 0, Math.PI * 2, true);
  knee.holes.push(eye);
  for (const turn of [0, Math.PI / 2])
    g.add(
      new THREE.ExtrudeGeometry(knee, { depth: 0.03, bevelEnabled: false, curveSegments: 6 })
        .translate(0.07, 0, -0.015)
        .rotateY(turn)
        .translate(x, top - 0.1, z - (turn ? 0 : 0.022)),
      IRON
    );
  for (const dz of g.fine ? [0.2, 0.55, 0.9] : [])
    g.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.02, 6)
        .rotateZ(Math.PI / 2)
        .translate(maxX - 0.02, top - 0.1, minZ + dz),
      WORN
    );

  // Rails on the landing's two open sides.
  const mid = top + 0.57;
  for (const [a, b] of [
    [
      [x, rail, front],
      [maxX + 0.1, rail, front],
    ],
    [
      [x, rail, maxZ - 0.035],
      [maxX + 0.1, rail, maxZ - 0.035],
    ],
  ] as [Point, Point][])
    g.bar(a, b, 0.021, WORN);
  for (const at of [front, maxZ - 0.035]) {
    g.bar([x, mid, at], [maxX + 0.1, mid, at], 0.012, IRON, 6);
    for (let i = 1; i < 6; i++) {
      const px = x + ((maxX + 0.1 - x) * i) / 6;
      g.bar([px, top - 0.02, at], [px, rail - 0.01, at], 0.0115, IRON, 6);
    }
  }
  g.box([maxX + 0.12 - x, 0.09, 0.012], [(x + maxX + 0.12) / 2, top + 0.045, front - 0.01], IRON);
}

/** The gallery's west rail, with the landing's gate cut out of every bar that crosses it. */
export function openStairGate(rails: readonly BoxInstance[]): BoxInstance[] {
  const { maxX, minZ, maxZ } = STAIR_LANDING;
  return rails.flatMap((rail) => {
    const [x, y, z] = rail.position,
      [w, h, d] = rail.scale;
    const from = z - d / 2,
      to = z + d / 2;
    if (Math.abs(x - maxX) > 0.4 || from >= maxZ || to <= minZ) return [rail];
    return (
      [
        // Each cut end is let into the gatepost beside it.
        [from, minZ + 0.03],
        [maxZ - 0.03, to],
      ] as const
    )
      .filter(([a, b]) => b > a)
      .map(
        ([a, b]): BoxInstance => ({ ...rail, position: [x, y, (a + b) / 2], scale: [w, h, b - a] })
      );
  });
}
