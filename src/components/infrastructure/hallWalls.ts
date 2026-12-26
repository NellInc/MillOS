import * as THREE from 'three';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  courses,
  HALL_BRICK_TINT,
  HALL_INSIDE_PAINT,
  HALL_SIDES,
  HALL_SMOOTH_UV,
  HALL_TRIM,
  HALL_WALL,
  hallBrickTile,
  layBrick,
  type HallSide,
} from './hallMasonry';
import { footStones } from './millBrickwork';
import { buildServiceDoorway } from './serviceDoorway';

/**
 * THE HALL'S LOWER WALLS (B15).
 *
 * Whitewashed brick 4 m high along the back and the west side, with low
 * iron windows beside the walks; a brick base with a stone sill, no higher than
 * a waist, under the glazing at the front and along the east side.
 *
 * Everything is worked out in a wall's own frame, seen from outside: `u` to the
 * right along the wall, `y` up from the hall floor, `v` out of the hall, zero on
 * the wall line. `MillFrontage` turns the outside onto the four sides with its
 * own brick and stone; `buildHallInside` does the same for the painted side.
 */

type Point = readonly [number, number, number];
type Pane = { readonly position: Point; readonly scale: Point };

const W = HALL_WALL;
const PORTALS = {
  front: SITE_LAYOUT.portals.shipping,
  back: SITE_LAYOUT.portals.receiving,
  west: Object.values(SITE_LAYOUT.portals).find((p) => p.normal[0] < 0)!,
  east: Object.values(SITE_LAYOUT.portals).find((p) => p.normal[0] > 0)!,
} as const;

/** World x or z along the wall, for a place `u` on it. */
export const alongHall = (side: HallSide, u: number): number =>
  Math.abs(Math.sin(side.yaw)) > 0.5 ? -Math.sin(side.yaw) * u : Math.cos(side.yaw) * u;
/** The same the other way: both turns are their own inverse. */
const acrossHall = alongHall;

/** Half the shallow recess the personnel doors stand in: as wide as their landing. */
const RECESS = { half: PERSONNEL_DOOR.landing.width / 2 + 0.01, head: courses(16), face: -0.01 };
/** The steel door frame fills the wall up to here. */
const DOOR_HEAD = PERSONNEL_DOOR.openingTop - 0.14;

export interface HallDoorway {
  readonly u: number;
  readonly half: number;
  readonly head: number;
  /** A personnel door, in its recess; otherwise a portal open through the wall. */
  readonly personnel: boolean;
}

/** The ways through a wall, left to right. */
export function hallDoorways(side: HallSide): HallDoorway[] {
  const portal = PORTALS[side.id];
  const along = portal.normal[2] ? portal.centre[0] : portal.centre[2];
  const doors: HallDoorway[] = [
    {
      u: acrossHall(side, along),
      half: portal.halfWidth + 0.01,
      head: portal.height + 0.02,
      personnel: false,
    },
  ];
  if (portal.normal[2])
    for (const door of PERSONNEL_DOORS)
      if (Math.sign(door.wallZ) === portal.normal[2])
        doors.push({
          u: acrossHall(side, door.x),
          half: PERSONNEL_DOOR.openingHalfWidth,
          head: DOOR_HEAD,
          personnel: true,
        });
  return doors.sort((a, b) => a.u - b.u);
}

/** A low window: seven bricks wide, standing on the dado line, under a flat arch. */
export const LOW_WINDOW = {
  half: courses(7),
  sill: courses(6),
  spring: courses(15),
  rise: 0.34,
  /** How far the painted reveal opens out towards the hall, each side and over the head. */
  splay: 0.17,
  /** The iron window's plane in the wall's thickness. */
  plane: 0.03,
} as const;

/** The windows of a solid wall: beside the walks, clear of doors, columns and alarms. */
export function hallLowWindows(side: HallSide): number[] {
  if (!side.solid) return [];
  if (side.id === 'west')
    return [-40, -20, 0, 20, 40].flatMap((bay) =>
      // The middle of the service door's bay is the door.
      [-4.3, 0, 4.3].filter((at) => bay !== -20 || at).map((at) => bay + at)
    );
  return [-34.3, -30, -25.7, -12.35, 12.35, 25.7, 30, 34.3];
}

/** The stretches of wall between the ways through. */
export interface HallRun {
  readonly from: number;
  readonly to: number;
  /** Top of its brickwork. */
  readonly top: number;
}
export function hallRuns(side: HallSide): HallRun[] {
  const top = side.solid ? W.top : W.base;
  const reach = side.half + W.half;
  const runs: HallRun[] = [];
  let from = -reach;
  for (const door of hallDoorways(side)) {
    // A solid wall runs on over a door; only a dock is open past its top.
    if (door.head < top) continue;
    const half = door.personnel ? RECESS.half : door.half;
    runs.push({ from, to: door.u - half, top });
    from = door.u + half;
  }
  runs.push({ from, to: reach, top });
  return runs;
}

/** The segmental head of a window, from its left springing to its right. */
function arch(u: number, half: number, spring: number, rise: number, steps = 8) {
  const radius = (half * half + rise * rise) / (2 * rise);
  const lean = Math.asin(half / radius);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = lean * ((2 * i) / steps - 1);
    return new THREE.Vector2(u + radius * Math.sin(a), spring + rise - radius * (1 - Math.cos(a)));
  });
}

type Opening = readonly THREE.Vector2[];
/** Counter-clockwise from the right end of the sill, as seen from outside. */
const windowOpening = (u: number, half: number, sill: number, spring: number, rise: number) => [
  new THREE.Vector2(u - half, sill),
  new THREE.Vector2(u + half, sill),
  ...arch(u, half, spring, rise).reverse(),
];
const outerOpening = (u: number): Opening =>
  windowOpening(u, LOW_WINDOW.half, LOW_WINDOW.sill, LOW_WINDOW.spring, LOW_WINDOW.rise);
const innerOpening = (u: number): Opening =>
  windowOpening(
    u,
    LOW_WINDOW.half + LOW_WINDOW.splay,
    LOW_WINDOW.sill,
    LOW_WINDOW.spring + 0.05,
    LOW_WINDOW.rise + 0.07
  );

/** Triangles with flat normals and brick laid on them in the wall's frame. */
function panels(quads: readonly (readonly THREE.Vector3[])[]): THREE.BufferGeometry {
  const position: number[] = [];
  for (const [a, b, c, d] of quads)
    for (const q of [a, b, c, a, c, d]) position.push(q.x, q.y, q.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return layBrick(g);
}
const at = (q: THREE.Vector2, v: number) => new THREE.Vector3(q.x, q.y, v);

/** The faces round an opening, from the outline at `v0` to the one at `v1` further in. */
function reveal(outer: Opening, v0: number, inner: Opening, v1: number, skipSill = false) {
  const quads: THREE.Vector3[][] = [];
  outer.forEach((a, i) => {
    if (skipSill && i === 0) return;
    const j = (i + 1) % outer.length;
    quads.push([at(a, v0), at(outer[j], v0), at(inner[j], v1), at(inner[i], v1)]);
  });
  return panels(quads);
}

/** A flat stretch of wall with doors cut out of its foot and windows out of its middle. */
function face(
  from: number,
  to: number,
  bottom: number,
  top: number,
  v: number,
  doors: readonly { u: number; half: number; head: number }[],
  windows: readonly Opening[],
  inside = false
): THREE.BufferGeometry {
  const outline = new THREE.Shape();
  outline.moveTo(from, bottom);
  // Whatever stands on the foot of this stretch is a notch in its outline: a
  // hole may not touch the edge.
  const standing = windows.filter((w) => w[0].y <= bottom + 1e-6);
  const notches = [
    ...doors
      .filter((d) => d.u + d.half > from && d.u - d.half < to && d.head > bottom)
      .map((d) => [
        new THREE.Vector2(d.u - d.half, bottom),
        new THREE.Vector2(d.u - d.half, Math.min(top, d.head)),
        new THREE.Vector2(d.u + d.half, Math.min(top, d.head)),
        new THREE.Vector2(d.u + d.half, bottom),
      ]),
    ...standing.map((w) => [w[0], ...w.slice(2).reverse(), w[1]]),
  ].sort((a, b) => a[0].x - b[0].x);
  for (const notch of notches) for (const q of notch) outline.lineTo(q.x, q.y);
  outline.lineTo(to, bottom);
  outline.lineTo(to, top);
  outline.lineTo(from, top);
  outline.closePath();
  outline.holes = windows
    .filter((w) => !standing.includes(w))
    .map((w) => new THREE.Path([...w].reverse()));
  const g = new THREE.ShapeGeometry(outline).toNonIndexed().translate(0, 0, v);
  if (inside) {
    // The hall side of the same wall: turn every triangle over.
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i += 3) {
      const [x, y] = [p.getX(i + 1), p.getY(i + 1)];
      p.setXY(i + 1, p.getX(i + 2), p.getY(i + 2));
      p.setXY(i + 2, x, y);
      for (let j = 0; j < 3; j++) n.setXYZ(i + j, 0, 0, -1);
    }
  }
  return layBrick(g);
}

/** A face across the wall's thickness at `u`, looking along it: to the right when `s` is 1. */
function upright(u: number, y0: number, y1: number, vOut: number, vIn: number, s: number) {
  const quad = [
    new THREE.Vector3(u, y0, vOut),
    new THREE.Vector3(u, y0, vIn),
    new THREE.Vector3(u, y1, vIn),
    new THREE.Vector3(u, y1, vOut),
  ];
  return panels([s > 0 ? quad : quad.reverse()]);
}
/** The underside of the wall over an opening. */
const under = (from: number, to: number, y: number, vOut: number, vIn: number) =>
  panels([
    [
      new THREE.Vector3(from, y, vOut),
      new THREE.Vector3(from, y, vIn),
      new THREE.Vector3(to, y, vIn),
      new THREE.Vector3(to, y, vOut),
    ],
  ]);

/** A box's faces, in the order three builds them. */
const FACE = { right: 0, left: 1, top: 2, bottom: 3, front: 4, back: 5 } as const;
/** A box without the faces that are buried in what it stands against. */
function openBox(size: Point, centre: Point, buried: readonly number[]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size).translate(...centre);
  g.setIndex(Array.from(g.index!.array).filter((_, i) => !buried.includes(Math.floor(i / 6))));
  g.clearGroups();
  return g;
}

/** A box with brick on the faces that show. */
const block = (size: Point, centre: Point, buried: readonly number[] = []) =>
  layBrick(openBox(size, centre, buried).toNonIndexed());

const inRun = (run: HallRun, u: number) => u > run.from && u < run.to;

/** Turn the brick on part of an arch so the long side of each points at the arch's centre. */
export function fanBricks(
  g: THREE.BufferGeometry,
  centre: { readonly x: number; readonly y: number },
  radius: number,
  start: number,
  count: number
) {
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  const [across, up] = hallBrickTile();
  // One brick reaches across a ring 32 cm deep.
  const long = (across / 8 / 0.32) * (1 / across);
  for (let i = start; i < start + count; i++) {
    const [x, y] = [p.getX(i) - centre.x, p.getY(i) - centre.y];
    uv.setXY(i, (Math.hypot(x, y) - radius) * long, (Math.atan2(x, y) * (radius + 0.16)) / up);
  }
}

/** Bricks on end round the head of a window, a few millimetres proud. */
function flatArch(u: number): THREE.BufferGeometry {
  const { half, spring, rise } = LOW_WINDOW;
  const under = arch(u, half, spring, rise, 10);
  const deep = 0.32;
  const radius = (half * half + rise * rise) / (2 * rise);
  const centre = new THREE.Vector2(u, spring + rise - radius);
  const over = under.map((q) =>
    q
      .clone()
      .sub(centre)
      .setLength(radius + deep)
      .add(centre)
  );
  const front = W.half + 0.018;
  const quads: THREE.Vector3[][] = [];
  for (let i = 0; i + 1 < under.length; i++) {
    quads.push([
      at(under[i], front),
      at(under[i + 1], front),
      at(over[i + 1], front),
      at(over[i], front),
    ]);
    quads.push([
      at(over[i], front),
      at(over[i + 1], front),
      at(over[i + 1], W.half),
      at(over[i], W.half),
    ]);
  }
  for (const [a, b] of [
    [under[0], over[0]],
    [over[over.length - 1], under[under.length - 1]],
  ])
    quads.push([at(a, front), at(b, front), at(b, W.half), at(a, W.half)]);
  const g = panels(quads);
  fanBricks(g, centre, radius, 0, g.getAttribute('position').count);
  return g;
}

/** The iron window: a frame that follows the arch and small panes. */
function ironWindow(t: PlotGeometry, u: number) {
  const { half, sill, spring, rise, plane } = LOW_WINDOW;
  const foot = sill + 0.1;
  const iron = HALL_TRIM.coal;
  const deep = 0.07;
  for (const s of [-1, 1])
    t.box(
      [0.07, spring - foot + 0.04, deep],
      [u + s * (half - 0.035), (spring + foot) / 2, plane],
      iron
    );
  t.box([2 * half, 0.07, deep], [u, foot + 0.035, plane], iron);
  const head = arch(u, half - 0.03, spring, rise - 0.02, 8);
  for (let i = 0; i + 1 < head.length; i++)
    t.beam([head[i].x, head[i].y, plane], [head[i + 1].x, head[i + 1].y, plane], 0.075, iron);
  // Five panes across and five up; the two bars round the casement are heavier.
  const wide = (2 * half - 0.14) / 5;
  for (let i = 1; i < 5; i++) {
    const x = u - half + 0.07 + i * wide;
    const top = spring + rise * (1 - ((x - u) / half) ** 2) - 0.02;
    const heavy = i === 1 || i === 4;
    t.add(
      openBox(
        [heavy ? 0.052 : 0.03, top - foot, heavy ? 0.06 : 0.042],
        [x, (top + foot) / 2, plane],
        [FACE.top, FACE.bottom]
      ),
      iron
    );
  }
  for (let j = 1; j < 5; j++) {
    const y = foot + (j * (spring - foot)) / 4.35;
    const heavy = j === 1 || j === 4;
    t.add(
      openBox(
        [2 * half - 0.1, heavy ? 0.052 : 0.03, heavy ? 0.058 : 0.04],
        [u, y, plane],
        [FACE.left, FACE.right]
      ),
      iron
    );
  }
  // The casement's stay, on the hall side.
  t.box([0.03, 0.2, 0.05], [u, foot + 0.2, plane - 0.055], HALL_TRIM.brass);
}

/** Where the frontage's slim steel posts come down, by the side's own turn. */
export function frontagePostFoot(yaw: number): number {
  return hallSideAt(yaw).solid ? W.copingTop - 0.01 : W.baseSill - 0.01;
}
const hallSideAt = (yaw: number): HallSide =>
  HALL_SIDES.find(
    (s) =>
      Math.abs(Math.sin(s.yaw) - Math.sin(yaw)) + Math.abs(Math.cos(s.yaw) - Math.cos(yaw)) < 1e-6
  )!;

/** The slim steel posts of the frontage's arcades, along a wall. */
function postsAlong(side: HallSide): number[] {
  const bays = side.half < 45 ? [-30, 30] : [-40, -20, 0, 20, 40];
  return bays.flatMap((x) => {
    const edge = Math.abs(x) > side.half - 11;
    const mid = edge ? x - Math.sign(x) * 0.239 : x;
    const w = edge ? 18.237 : 18.927;
    return [mid - w * 0.373, mid + w * 0.373];
  });
}

/** Build one side's outside into the frontage's own brick and stone. */
export function addHallWalls(
  yaw: number,
  brick: PlotGeometry,
  t: PlotGeometry,
  /** B23: the front's personnel door has a porch, with a lining of its own. */
  porch = false
): void {
  const side = hallSideAt(yaw);
  const doors = hallDoorways(side);
  const cut = doors.map((d) =>
    d.personnel ? { u: d.u, half: RECESS.half, head: RECESS.head } : d
  );
  const windows = hallLowWindows(side);
  const { stone, ashlar, coal } = HALL_TRIM;
  // One foot round the hall in single stones, and a sill the window frames stand back on.
  const life = artOn('finBrick');

  for (const run of hallRuns(side)) {
    const here = windows.filter((u) => inRun(run, u));
    const mid = (run.from + run.to) / 2,
      long = run.to - run.from;
    const through = cut.filter((d) => inRun(run, d.u));
    brick.add(
      face(run.from, run.to, 0, run.top, W.half, through, here.map(outerOpening)),
      HALL_BRICK_TINT.wall
    );
    for (const u of here) {
      const hole = outerOpening(u);
      brick.add(reveal(hole, W.half, hole, LOW_WINDOW.plane - 0.02), HALL_BRICK_TINT.wall);
      brick.add(flatArch(u), HALL_BRICK_TINT.arch);
      ironWindow(t, u);
      // A stone sill with its nose out over the wall.
      t.box([2 * LOW_WINDOW.half + 0.3, 0.13, 0.41], [u, LOW_WINDOW.sill + 0.04, 0.162], stone);
    }
    // The ends at a dock, a door or the building's corner.
    for (const [u, s] of [
      [run.from, -1],
      [run.to, 1],
    ]) {
      brick.add(upright(u, 0, run.top, W.half, -W.half, s), HALL_BRICK_TINT.wall);
      // Long and short stones up the edge of an opening.
      if (Math.abs(u) < side.half - 0.5)
        for (let y = W.foot.height, i = 0; y + 0.32 <= run.top + 0.001; y += 0.32, i++) {
          const w = i % 2 ? 0.32 : 0.52;
          t.box([w, 0.306, 0.09], [u - s * (w / 2 + 0.004), y + 0.16, W.half - 0.008], stone);
        }
    }
    // The stone foot, broken at the doors.
    let from = run.from;
    for (const d of [...through, { u: run.to, half: 0 }]) {
      const to = d.u - d.half;
      if (life && to - from > 0.05)
        footStones(t, from, to, [0, W.foot.height], [W.half - 0.02, W.half + W.foot.proud], {
          left: from > run.from,
          right: to < run.to,
        });
      // ART finBrick: goes when finBrick is on for good.
      else if (to - from > 0.05)
        t.box(
          [to - from, W.foot.height, W.foot.proud],
          [(from + to) / 2, W.foot.height / 2, W.half + W.foot.proud / 2],
          ashlar
        );
      from = d.u + d.half;
    }
    if (!side.solid) {
      // The base's sill, right through the wall: the glazing stands on it.
      // Its nose used to end on the very face of the frames' lowest caps, which bit into it.
      const [deep, out] = life ? [0.8, 0.09] : [0.75, 0.065];
      t.box([long, W.baseSill - W.base, deep], [mid, (W.base + W.baseSill) / 2, out], stone);
      continue;
    }
    // Two corbelled courses, then the stone course the upper glazing stands on.
    const bed = W.top - courses(1);
    brick.add(
      block([long, courses(1), 0.125], [mid, bed + courses(1) / 2, W.half + 0.06]),
      HALL_BRICK_TINT.wall
    );
    const teeth = Math.floor(long / 0.64);
    for (let i = 0; i < teeth; i++)
      brick.add(
        block(
          [0.32, courses(1), 0.122],
          [mid + (i - (teeth - 1) / 2) * 0.64, bed - courses(1) / 2, W.half + 0.058],
          [FACE.top, FACE.back]
        ),
        HALL_BRICK_TINT.arch
      );
    t.box([long, W.copingTop - W.top, 0.29], [mid, (W.top + W.copingTop) / 2, 0.335], stone);
    t.box([long - 0.02, 0.05, 0.2], [mid, W.top - 0.02, 0.33], ashlar);
  }

  for (const door of doors) {
    if (door.personnel) {
      if (side.solid) {
        // The back of the recess, its sides and its head.
        brick.add(
          face(door.u - RECESS.half, door.u + RECESS.half, 0, RECESS.head, RECESS.face, [door], []),
          HALL_BRICK_TINT.wall
        );
        const [l, r, h] = [door.u - RECESS.half, door.u + RECESS.half, RECESS.head];
        brick.add(upright(l, 0, h, W.half, RECESS.face, 1), HALL_BRICK_TINT.wall);
        brick.add(upright(r, 0, h, W.half, RECESS.face, -1), HALL_BRICK_TINT.wall);
        brick.add(under(l, r, h, W.half, RECESS.face), HALL_BRICK_TINT.wall);
        // A stone head over the recess, clear of the canopy above it.
        t.box([2 * RECESS.half + 0.5, 0.2, 0.07], [door.u, h + 0.105, W.half + 0.01], stone);
      } else if (!porch) {
        // ART B23: goes when B23 is on for good.
        // The front stays glazed: two brick cheeks up to the light over the door.
        const wide = RECESS.half - door.half;
        for (const s of [-1, 1])
          brick.add(
            block(
              [wide, DOOR_HEAD, W.half + RECESS.face],
              [door.u + s * (door.half + wide / 2), DOOR_HEAD / 2, (RECESS.face - W.half) / 2]
            ),
            HALL_BRICK_TINT.wall
          );
      }
    } else if (side.solid && door.head < W.top) {
      // The service door: brick jambs, and a stone lintel with the soffit behind it.
      for (const s of [-1, 1])
        brick.add(
          upright(door.u + s * door.half, 0, door.head, W.half, -W.half, -s),
          HALL_BRICK_TINT.wall
        );
      t.box([2 * door.half + 0.9, 0.36, 0.36], [door.u, door.head + 0.18, 0.12], stone);
    }
  }

  // Tie-rod plates between the windows, and air bricks by the ground.
  if (side.solid) {
    const clear = (u: number, r: number) =>
      windows.every((w) => Math.abs(w - u) > LOW_WINDOW.half + r) &&
      cut.every((d) => Math.abs(d.u - u) > d.half + r);
    const bays = side.id === 'west' ? [-40, -20, 0, 20, 40] : [-30, 30];
    for (const bay of bays)
      for (const du of [-2.15, 2.15]) {
        if (!clear(bay + du, 0.3)) continue;
        t.add(
          new THREE.CylinderGeometry(0.26, 0.3, 0.05, 16)
            .rotateX(Math.PI / 2)
            .translate(bay + du, 3.1, W.half + 0.025),
          coal
        );
        t.box([0.09, 0.42, 0.05], [bay + du, 3.1, W.half + 0.06], coal);
        t.box([0.42, 0.09, 0.05], [bay + du, 3.1, W.half + 0.06], coal);
        t.box([0.32, 0.16, 0.03], [bay + du, courses(3) + 0.08 + 0.16, W.half + 0.008], coal);
      }
  }
  // What each slim steel post stands on.
  const doorway = (u: number, r: number) => cut.some((d) => Math.abs(d.u - u) < d.half + r);
  for (const u of postsAlong(side)) {
    if (doorway(u, 0.3)) continue;
    if (side.solid) t.box([0.44, 0.46, 0.46], [u, W.copingTop - 0.25, W.half + 0.215], ashlar);
    else t.box([0.4, W.baseSill + 0.012, 0.45], [u, W.baseSill / 2 + 0.006, W.half + 0.21], ashlar);
  }
  // A stone at each end takes the folded corner post.
  // ART finBrick: goes with that post when finBrick is on for good.
  for (const s of life ? [] : [-1, 1])
    t.box([1.02, 0.62, 0.5], [s * (side.half + 0.13), 0.31, 0.43], ashlar);
}

// ---------------------------------------------------------------------------
// The hall side
// ---------------------------------------------------------------------------

/** Flat paint: no brick shows through a board or sheet iron. */
function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  const uv = flat.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...HALL_SMOOTH_UV);
  return flat;
}

function addInside(side: HallSide, to: PlotGeometry) {
  const paint = HALL_INSIDE_PAINT;
  const doors = hallDoorways(side);
  const windows = hallLowWindows(side);
  const v = -W.half;
  const add = (g: THREE.BufferGeometry, colour: string) => {
    g.deleteAttribute('uv1');
    to.add(g, colour);
  };
  const line = W.dadoTop - W.dadoLine;
  for (const run of hallRuns(side)) {
    // The two walls that meet at a corner stop at each other's face.
    const from = Math.max(run.from, -side.half + W.half),
      end = Math.min(run.to, side.half - W.half);
    const band = (y0: number, y1: number, colour: string, holes: readonly Opening[] = []) =>
      add(face(from, end, y0, y1, v, doors, holes, true), colour);
    band(0, courses(1), paint.line);
    band(courses(1), line, paint.dado);
    band(line, W.dadoTop, paint.line);
    if (!side.solid) continue;
    const here = windows.filter((u) => inRun(run, u));
    band(W.dadoTop, W.top, paint.limewash, here.map(innerOpening));
    for (const u of here) {
      // Splayed cheeks and head, and a sloping sill nothing can lie on.
      add(reveal(outerOpening(u), LOW_WINDOW.plane - 0.02, innerOpening(u), v), paint.reveal);
    }
    // The top of the wall slopes up to the foot of the glass, so no dust settles.
    add(
      panels([
        [
          new THREE.Vector3(from, W.top, v),
          new THREE.Vector3(from, W.copingTop + 0.09, 0.24),
          new THREE.Vector3(end, W.copingTop + 0.09, 0.24),
          new THREE.Vector3(end, W.top, v),
        ],
      ]),
      paint.reveal
    );
    // A painted board along the edge, standing out over the wall's face.
    add(
      smooth(
        new THREE.BoxGeometry(end - from, 0.09, 0.13).translate(
          (from + end) / 2,
          W.top - 0.008,
          v + 0.025
        )
      ),
      paint.line
    );
  }
  for (const door of doors) {
    if (side.solid && door.head < W.top) {
      // The underside of the wall over a door.
      add(
        under(
          door.u - door.half,
          door.u + door.half,
          door.head,
          door.personnel ? RECESS.face : -0.05,
          v
        ),
        paint.reveal
      );
    } else if (door.personnel) {
      // Under the light over the front door, from the cheeks out to its frame.
      add(
        smooth(
          new THREE.BoxGeometry(2 * RECESS.half, 0.1, W.half + 0.36).translate(
            door.u,
            DOOR_HEAD + 0.05,
            (0.36 - W.half) / 2
          )
        ),
        paint.reveal
      );
    }
  }
}

/**
 * What hangs on the painted walls, by its place on the wall in world metres:
 * nothing stands more than a bucket's depth off the face.
 */
export const HALL_FIXTURES = [
  { kind: 'buckets', side: 'back', along: 22.6 },
  { kind: 'board', side: 'back', along: 17.6 },
  { kind: 'board', side: 'west', along: 12.35 },
  { kind: 'buckets', side: 'west', along: -12.3 },
] as const;

const FIXTURE = {
  red: '#a2281f',
  white: '#e8e2d2',
  oak: '#7a5a38',
  baize: '#3f5f4a',
  iron: '#2f3536',
  ink: '#5b5a58',
  papers: ['#efe9d8', '#e6dcc0', '#f1ede2', '#d9e0dc', '#ecd9a8'],
} as const;

/** Three red fire buckets on their hooks, under a red rail. */
function fireBuckets(to: PlotGeometry, u: number, v: number) {
  const add = (g: THREE.BufferGeometry, colour: string) =>
    to.add(smooth(g).translate(u, 0, v), colour);
  const box = (size: Point, at: Point, colour: string) =>
    add(new THREE.BoxGeometry(...size).translate(...at), colour);
  box([1.5, 0.16, 0.03], [0, 1.99, -0.015], FIXTURE.red);
  for (const x of [-0.5, 0, 0.5]) {
    box([0.03, 0.05, 0.17], [x, 1.98, -0.1], FIXTURE.iron);
    // The bucket: round under the rim, narrower at the foot, sand to the brim.
    const pail = new THREE.CylinderGeometry(0.145, 0.095, 0.27, 14, 1, true);
    add(pail.translate(x, 1.585, -0.17), FIXTURE.red);
    add(
      new THREE.CircleGeometry(0.096, 14).rotateX(Math.PI / 2).translate(x, 1.45, -0.17),
      FIXTURE.red
    );
    add(
      new THREE.CircleGeometry(0.14, 14).rotateX(-Math.PI / 2).translate(x, 1.7, -0.17),
      '#b59b6c'
    );
    add(
      new THREE.TorusGeometry(0.147, 0.011, 4, 14).rotateX(Math.PI / 2).translate(x, 1.72, -0.17),
      FIXTURE.white
    );
    // The handle goes up to its hook.
    add(
      new THREE.TorusGeometry(0.145, 0.007, 3, 12, Math.PI)
        .scale(1, 1.75, 1)
        .translate(x, 1.715, -0.17),
      FIXTURE.iron
    );
  }
}

/** An oak notice board with its papers: rotas, a tide of old notices, one just pinned up. */
function noticeBoard(to: PlotGeometry, u: number, v: number) {
  const box = (size: Point, at: Point, colour: string) =>
    to.add(smooth(new THREE.BoxGeometry(...size).translate(u + at[0], at[1], v + at[2])), colour);
  const [w, h, y] = [1.9, 1.15, 1.95];
  box([w, h, 0.03], [0, y, -0.015], FIXTURE.baize);
  for (const s of [-1, 1]) {
    box([w + 0.12, 0.07, 0.055], [0, y + (s * (h + 0.03)) / 2, -0.0275], FIXTURE.oak);
    box([0.07, h, 0.055], [(s * (w + 0.03)) / 2, y, -0.0275], FIXTURE.oak);
  }
  const sheets: readonly (readonly [number, number, number, number, number])[] = [
    [-0.72, 0.24, 0.3, 0.42, 0],
    [-0.37, 0.27, 0.27, 0.37, 1],
    [0.05, 0.2, 0.42, 0.3, 2],
    [0.62, 0.23, 0.42, 0.52, 3],
    [-0.64, -0.29, 0.42, 0.3, 4],
    [-0.12, -0.24, 0.21, 0.3, 0],
    [0.17, -0.27, 0.27, 0.38, 1],
    [0.55, -0.32, 0.21, 0.28, 2],
  ];
  sheets.forEach(([x, dy, sw, sh, c], i) => {
    const sheet = new THREE.PlaneGeometry(sw, sh)
      .rotateZ((((i * 7) % 5) - 2) * 0.012)
      .rotateY(Math.PI)
      .translate(u + x, y + dy, v - 0.034);
    to.add(smooth(sheet), FIXTURE.papers[c]);
    // A heading and a few lines of writing.
    const lines = Math.max(3, Math.round(sh / 0.075));
    for (let line = 0; line < lines; line++) {
      const long = sw * (line ? 0.62 + 0.16 * (((i + line) * 3) % 3 === 0 ? 0 : 1) : 0.5);
      to.add(
        smooth(
          new THREE.PlaneGeometry(long, line ? 0.008 : 0.024)
            .rotateY(Math.PI)
            .translate(u + x, y + dy + sh * (0.36 - (0.74 * line) / lines), v - 0.037)
        ),
        line ? FIXTURE.ink : FIXTURE.red
      );
    }
  });
}

/** The painted side of the walls, and what hangs on them, in one mesh. */
export function buildHallInside(): THREE.BufferGeometry {
  const all = new PlotGeometry();
  for (const side of HALL_SIDES) {
    const one = new PlotGeometry();
    addInside(side, one);
    for (const { kind, side: on, along } of HALL_FIXTURES)
      if (on === side.id)
        (kind === 'board' ? noticeBoard : fireBuckets)(one, acrossHall(side, along), -W.half);
    if (artOn('endFloor'))
      for (const door of hallDoorways(side))
        if (!door.personnel && door.half < 3)
          for (const part of buildServiceDoorway(!side.solid).parts)
            one.parts.push(smooth(part).translate(door.u, 0, 0));
    for (const part of one.parts)
      all.parts.push(part.translate(0, 0, side.reach).rotateY(side.yaw));
  }
  return all.finish();
}

// ---------------------------------------------------------------------------
// The glazing over the walls
// ---------------------------------------------------------------------------

/** Where the upper glass starts: its 0.14 m frame sits 2 cm down in the stone. */
export const hallGlassFoot = (side: HallSide): number =>
  (side.solid ? W.copingTop : W.baseSill) + 0.12;

/** The panes of `buildFactoryGlazing` that are left over the walls, and the low windows' own. */
export function glazingOverWalls<T extends Pane>(panes: readonly T[]): Pane[] {
  const kept: Pane[] = [];
  for (const pane of panes) {
    const axis = pane.scale[0] > pane.scale[2] ? 0 : 2;
    const out = Math.sign(pane.position[2 - axis]);
    const side = HALL_SIDES.find(
      (s) => s.id === (axis === 0 ? (out > 0 ? 'front' : 'back') : out < 0 ? 'west' : 'east')
    )!;
    const top = pane.position[1] + pane.scale[1] / 2;
    let bottom = pane.position[1] - pane.scale[1] / 2;
    let from = pane.position[axis] - pane.scale[axis] / 2,
      to = pane.position[axis] + pane.scale[axis] / 2;
    if (bottom < hallGlassFoot(side)) bottom = hallGlassFoot(side);
    if (top - bottom < 0.4) continue;
    // Beside the front's personnel door the glass stops at the brick cheeks.
    for (const door of hallDoorways(side)) {
      if (!door.personnel || top > door.head + 1) continue;
      const at = alongHall(side, door.u);
      const clear = RECESS.half + 0.14;
      if (from < at && to > at - clear) to = at - clear;
      else if (to > at && from < at + clear) from = at + clear;
    }
    if (to - from < 0.3) continue;
    const position: [number, number, number] = [...pane.position];
    const scale: [number, number, number] = [...pane.scale];
    position[1] = (top + bottom) / 2;
    scale[1] = top - bottom;
    position[axis] = (from + to) / 2;
    scale[axis] = to - from;
    kept.push({ position, scale });
  }
  return kept;
}

/** The glass of the low windows. Its corners are inside the wall, behind the arch. */
export function lowWindowGlass(): Pane[] {
  const { half, sill, spring, rise, plane } = LOW_WINDOW;
  const [y0, y1] = [sill + 0.12, spring + rise];
  return HALL_SIDES.flatMap((side) =>
    hallLowWindows(side).map((u): Pane => {
      const along = alongHall(side, u);
      const out = side.reach + plane;
      const size = 2 * half - 0.04;
      const front = Math.abs(Math.cos(side.yaw)) > 0.5;
      const sign = front ? Math.sign(Math.cos(side.yaw)) : Math.sign(Math.sin(side.yaw));
      return front
        ? { position: [along, (y0 + y1) / 2, sign * out], scale: [size, y1 - y0, 0.02] }
        : { position: [sign * out, (y0 + y1) / 2, along], scale: [0.02, y1 - y0, size] };
    })
  );
}

/**
 * How much of the hall's light reaches the yard at night, `out` metres from a
 * solid wall: none at its foot but in front of the low windows, and all of it
 * where the light over the wall comes down. 1 everywhere along the glazed sides.
 */
export function yardLight(yaw: number, u: number, out: number): number {
  const side = hallSideAt(yaw);
  if (!side.solid) return 1;
  const over = THREE.MathUtils.smoothstep(out, 1.6, 6);
  const near = hallLowWindows(side).reduce((most, w) => {
    const wide = LOW_WINDOW.half + 0.22 * out;
    return Math.max(most, 1 - THREE.MathUtils.smoothstep(Math.abs(u - w), wide * 0.6, wide * 1.35));
  }, 0);
  return Math.max(over, near * 0.9 * (1 - THREE.MathUtils.smoothstep(out, 1.5, 5)));
}
