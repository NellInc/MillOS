/**
 * WHAT HOLDS THE SMALL THINGS AT A DOCK UP.
 *
 * The two apron floods, the two mirrors, the extinguisher boards and the manifest
 * box used to hang in the air beside the door. Here each has its iron: an arm for
 * a lamp, a post for a mirror or a board, a post or the wall for the box. Dock frame: x across the bay, y up,
 * `u` metres out from the yard line (TruckBay's dock groups).
 *
 * `wall` is whether the dock end is a brick wall (`dockEndWall.ts`); without
 * one the lamps are carried by the door's own frame.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { hallBrickTile, HALL_SMOOTH_UV, HALL_TRIM } from '../infrastructure/hallMasonry';
import { DOCK_DOOR_FRAME, DOCK_FLOOD_HEADS } from './dockApronLayout';
import { DOCK_END_PLANS, DOCK_LEAF_Z, DOCK_WALL } from '../infrastructure/dockEndWall';
import { DOCK_HOOD, DOCK_V } from './dockDoorParts';
import type { DockId } from './dockServiceMotion';

type Point = [number, number, number];

/** The yard face of the dock wall in this frame (`DOCK_WALL.outer` less 2 m). */
export const DOCK_WALL_U = -1.52;

/** The flood heads: on the wall over the platforms, or where they have always been. */
export const floodHeads = (wall: boolean): { xs: readonly number[]; y: number; u: number } =>
  wall ? { xs: [-3.55, 3.55], y: DOCK_FLOOD_HEADS.y, u: -0.86 } : DOCK_FLOOD_HEADS;
/** Half the lamp housing's height, from TruckBay's box. */
const HOUSING_HALF = 0.15;

/** The bay's status lamps and the manifest box, screwed to the wall. */
export const WALL_STATUS_LAMPS: readonly Point[] = [
  [-3.35, 4, DOCK_WALL_U + 0.1],
  [3.35, 4, DOCK_WALL_U + 0.1],
];
export const manifestAt = (wall: boolean): Point =>
  wall ? [3.35, 3, DOCK_WALL_U + 0.03] : [5.5, 3, -1];

/** The mirrors: a post each, outside the cones and bollards, the head reaching in over them. */
export const DOCK_MIRROR = {
  postX: 6.62,
  headX: 6,
  y: 3.02,
  u: 5,
  radius: 0.4,
  /** Depth of the dome: a mirror that sees round a corner bulges. */
  dome: 0.11,
  /** Turned in to the bay and out to the yard. */
  turn: Math.PI / 4,
} as const;

const TUBE_STEPS = 9;
function tube(t: PlotGeometry, points: readonly Point[], radius: number, colour: string) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  curve.curveType = 'centripetal';
  t.add(new THREE.TubeGeometry(curve, TUBE_STEPS, radius, 6), colour);
}

/** Where a lamp's arm starts and where it takes the lamp. */
export function floodArm(wall: boolean, side: -1 | 1): readonly Point[] {
  const head = floodHeads(wall);
  const x = side * Math.abs(head.xs[0]);
  const top = head.y + HOUSING_HALF - 0.01;
  return wall
    ? [
        [x, head.y + 0.34, DOCK_WALL_U - 0.01],
        [x, head.y + 0.5, DOCK_WALL_U + 0.24],
        [x, head.y + 0.52, head.u - 0.1],
        [x, top, head.u],
      ]
    : [
        [side * (DOCK_DOOR_FRAME.halfWidth - 0.08), DOCK_DOOR_FRAME.top - 0.3, head.u],
        [side * (DOCK_DOOR_FRAME.halfWidth + 0.12), head.y + 0.44, head.u],
        [side * (Math.abs(x) - 0.25), head.y + 0.52, head.u],
        [x, top, head.u],
      ];
}

/** Every bracket and post at one dock, as one still mesh, with the lamp board's case if it has one (art B8). */
export function buildDockFittings(
  wall: boolean,
  board?: (t: PlotGeometry) => void
): THREE.BufferGeometry {
  const t = new PlotGeometry();
  board?.(t);
  const { coal, steel, brass } = HALL_TRIM;
  const m = DOCK_MIRROR;
  for (const side of [-1, 1] as const) {
    const arm = floodArm(wall, side);
    const [root, , , end] = arm;
    tube(t, arm, 0.032, coal);
    t.box([0.13, 0.05, 0.13], [end[0], end[1] + 0.03, end[2]], coal);
    if (wall) {
      t.box([0.2, 0.34, 0.035], [root[0], root[1], DOCK_WALL_U + 0.012], coal);
      // The stay that keeps the arm from nodding.
      t.beam(
        [root[0], root[1] - 0.12, DOCK_WALL_U + 0.02],
        [root[0], arm[1][1] - 0.01, arm[1][2] + 0.06],
        0.022,
        coal
      );
    } else {
      t.box([0.1, 0.36, 0.24], [root[0] + side * 0.1, root[1], root[2]], coal);
      t.beam(
        [root[0] + side * 0.1, root[1] - 0.1, root[2]],
        [arm[2][0] - side * 0.3, arm[2][1] - 0.03, arm[2][2]],
        0.03,
        coal
      );
    }

    // The extinguisher board's own post, down its back (TruckBay hangs the board at x 5.5).
    const ex = side * 5.575;
    t.box([0.06, 1.74, 0.09], [ex, 0.87, 0], steel);
    t.rolled([0.26, 0.03, 0.26], [ex, -0.002, 0], coal, 0.008);

    // Mirror: a base plate on the ground, a post, an arm in to the head.
    const px = side * m.postX;
    const hx = side * m.headX;
    t.rolled([0.34, 0.03, 0.34], [px, -0.002, m.u], coal, 0.008);
    for (const dx of [-0.12, 0.12])
      for (const dz of [-0.12, 0.12])
        t.box([0.035, 0.03, 0.035], [px + dx, 0.022, m.u + dz], '#8b9296');
    t.add(
      new THREE.CylinderGeometry(0.045, 0.045, m.y + 0.34, 10).translate(px, (m.y + 0.34) / 2, m.u),
      steel
    );
    t.add(new THREE.CylinderGeometry(0.075, 0.09, 0.24, 10).translate(px, 0.13, m.u), coal);
    t.add(new THREE.SphereGeometry(0.06, 8, 4).translate(px, m.y + 0.37, m.u), brass);
    // Bands of paint at bumper height, as on the bollards beside them.
    for (const [y, colour] of [
      [0.78, '#d9ad2c'],
      [0.98, '#25282a'],
      [1.18, '#d9ad2c'],
    ] as const)
      t.add(
        new THREE.CylinderGeometry(0.0475, 0.0475, 0.2, 10, 1, true).translate(px, y, m.u),
        colour
      );
    const back = 0.2;
    const seat: Point = [hx + side * Math.sin(m.turn) * back, m.y, m.u - Math.cos(m.turn) * back];
    for (const dy of [0.16, -0.16])
      t.beam([px, m.y + dy, m.u], [seat[0], m.y + dy * 0.55, seat[2]], 0.034, coal);
    t.box([0.13, 0.42, 0.13], [px, m.y, m.u], coal);

    // The head: a shallow bowl behind, a rolled rim, a peak against rain.
    const head = new PlotGeometry();
    head.add(
      new THREE.LatheGeometry(
        [
          [0.001, -0.16],
          [0.16, -0.15],
          [0.31, -0.1],
          [m.radius + 0.02, -0.01],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        18
      ).rotateX(Math.PI / 2),
      steel
    );
    head.add(new THREE.TorusGeometry(m.radius + 0.012, 0.028, 4, 26), '#c8702a');
    head.box([0.1, 0.24, 0.07], [0, 0, -0.17], coal);
    const peak = new THREE.CylinderGeometry(
      m.radius + 0.045,
      m.radius + 0.045,
      0.2,
      16,
      1,
      true,
      -1.05,
      2.1
    )
      .rotateX(-Math.PI / 2)
      .translate(0, 0, 0.09);
    head.add(peak, '#c8702a');
    head.box([0.62, 0.15, 0.018], [0, -m.radius - 0.14, 0], '#e2ddcf');
    for (const dx of [-0.2, 0.2])
      head.box([0.03, 0.14, 0.02], [dx, -m.radius - 0.05, -0.014], coal);
    for (const part of head.parts) {
      part.rotateY(-side * m.turn).translate(hx, m.y, m.u);
      t.parts.push(part);
    }
  }
  if (!wall) {
    const [x, y, u] = manifestAt(false);
    t.box([0.07, y + 0.3, 0.07], [x, (y + 0.3) / 2, u - 0.065], steel);
    t.rolled([0.3, 0.03, 0.3], [x, -0.002, u - 0.065], coal, 0.008);
  }
  return t.finish({ keepIndices: true });
}

/** Both mirrors' glass: domes that bulge out of their rims. */
export function buildMirrorDomes(): THREE.BufferGeometry {
  const t = new PlotGeometry();
  const { radius: r, dome, headX, y, u, turn } = DOCK_MIRROR;
  const sphere = (r * r + dome * dome) / (2 * dome);
  const angle = Math.asin(r / sphere);
  for (const side of [-1, 1])
    t.add(
      new THREE.SphereGeometry(sphere, 26, 4, 0, Math.PI * 2, 0, angle)
        .rotateX(Math.PI / 2)
        .translate(0, 0, dome - sphere + 0.004)
        .rotateY(-side * turn)
        .translate(side * headX, y, u),
      '#ffffff'
    );
  return t.finish({ keepIndices: true });
}

/** Lamplight on brick and on the doors' paint, as linear tints of the brick picture. */
const GLOW = new THREE.Color('#ffd09a');
const DOOR_OVER_BRICK = (() => {
  const door = new THREE.Color('#386d60');
  const brick = new THREE.Color('#aa5336');
  return new THREE.Color(door.r / brick.r, door.g / brick.g, door.b / brick.b);
})();
/** What the canopy's lamps give the wall, next to the brightest place under a flood. */
const CANOPY_SHARE = 0.13;
/** Where the lens hangs over the wall's foot, and how far off the wall. */
const LENS_DROP = 0.17;

/**
 * How brightly one flood lights the wall at `dx` beside it and `dy` below its
 * lens, `off` metres in front of the wall: the wall's own share of a downward
 * lamp's light, 1 at the brightest place.
 */
export function wallLight(dx: number, dy: number, off: number): number {
  if (dy <= 0) return 0;
  const light = (x: number, y: number) => {
    const r2 = x * x + y * y + off * off;
    return ((y / Math.sqrt(r2)) * off) / (r2 * Math.sqrt(r2));
  };
  // Straight below, y off / r^4 is greatest at off / sqrt(3).
  return light(dx, dy) / light(0, off / Math.sqrt(3));
}

/**
 * The light the two wall floods throw down the brick at night, drawn over it:
 * a strip on the wall, one on its pilaster and one on the doors in their
 * recess. Each lamp's light fades to nothing inside its strips.
 */
export function buildWallGlow(dock: DockId): THREE.BufferGeometry {
  const { middle, pier } = DOCK_END_PLANS[dock];
  const head = floodHeads(true);
  const lens = head.y - LENS_DROP;
  const lampX = Math.abs(head.xs[0]);
  const foot = 0.5;
  const [sheetWide, sheetHigh] = hallBrickTile();
  const doorsTo = Math.min(pier, middle + 5);
  const strips = [
    { from: DOCK_HOOD.half + 0.05, to: middle - 0.62, z: DOCK_WALL.outer + 0.006, door: false },
    { from: middle - 0.62, to: middle, z: DOCK_WALL.outer + 0.096, door: false },
    { from: middle, to: doorsTo, z: DOCK_LEAF_Z + 0.075, door: true },
  ];
  const t = new PlotGeometry();
  for (const side of [-1, 1])
    for (const { from, to, z, door } of strips) {
      const across = Math.max(3, Math.round((to - from) / (door ? 0.25 : 0.16)));
      const plane = new THREE.PlaneGeometry(to - from, lens - foot, across, 22).translate(
        side * ((from + to) / 2),
        (lens + foot) / 2,
        z - DOCK_V
      );
      t.add(plane, '#ffffff');
      const p = plane.getAttribute('position');
      const uv = plane.getAttribute('uv');
      const colour = plane.getAttribute('color');
      for (let i = 0; i < p.count; i += 1) {
        const x = Math.abs(p.getX(i));
        const y = p.getY(i);
        let e = wallLight(x - lampX, lens - y, head.u - (z - DOCK_V));
        if (door) {
          // The jamb keeps the light off the first of the recess.
          const cut = (middle - lampX) * ((head.u - (z - DOCK_V)) / (head.u - DOCK_WALL_U));
          e *= THREE.MathUtils.smoothstep(x - lampX, cut - 0.12, cut + 0.22);
          uv.setXY(i, HALL_SMOOTH_UV[0], HALL_SMOOTH_UV[1]);
        }
        // An eye sees more of the dim end of it than a straight scale would show.
        // The lamps under the truck canopy reach all of it, faintly.
        e = 0.85 * e ** 0.7 + CANOPY_SHARE * (1 - THREE.MathUtils.smoothstep(y, lens - 2.2, lens));
        // It runs out towards the strips' foot and far edge.
        e *= THREE.MathUtils.smoothstep(y, foot, foot + 1.2);
        e *= 1 - THREE.MathUtils.smoothstep(x, doorsTo - 3, doorsTo);
        // No lamplight lies on the doors' glass.
        if (door) e *= 1 - THREE.MathUtils.smoothstep(y, 4.55, 4.85);
        else uv.setXY(i, p.getX(i) / sheetWide, y / sheetHigh);
        const tint = door ? DOOR_OVER_BRICK : { r: 1, g: 1, b: 1 };
        colour.setXYZ(i, e * GLOW.r * tint.r, e * GLOW.g * tint.g, e * GLOW.b * tint.b);
      }
    }
  return t.finish({ keepIndices: true });
}
