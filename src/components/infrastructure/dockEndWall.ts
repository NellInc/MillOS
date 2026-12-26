/**
 * THE HALL'S DOCK ENDS: a brick wall in each of the two great openings.
 *
 * The openings were left to the sky. Each now has a wall of the hall's own brick
 * (`hallMasonry.ts`) standing 1.5 m inside the frontage's arch, where the truck
 * door has always been: the truck door in the middle bay, tall folding doors in
 * the bays beside it, a band of arched windows over them, and cast iron columns
 * on the hall side carrying the girder the doors hang from.
 *
 * Shapes only, in the dock end's own frame: x across, y up, z out of the hall,
 * from the old threshold line (world z 48 at shipping; -48 turned round at
 * receiving). `DockEnd.tsx` draws them.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  HALL_BRICK_TINT,
  HALL_INSIDE_PAINT,
  HALL_TRIM,
  HALL_WALL,
  courses,
  layBrick,
} from './hallMasonry';
import {
  boltHead,
  cornerBrace,
  flutedShaft,
  sootBetween,
  strapPlate,
  STRAP_BOLTS,
} from './dockEndCraft';
import { fanBricks } from './hallWalls';
import {
  DOCK_DOORWAY,
  addDockHood,
  addDockPlateFrame,
  addShutterTrack,
  bar,
  buried,
} from '../truckbay/dockDoorParts';
import type { DockId } from '../truckbay/dockServiceMotion';

/** Heights and depths both ends share. */
export const DOCK_WALL = {
  /** Hall face, the joint between the painted and the bare brick, and the yard face. */
  inner: 0.03,
  middle: 0.255,
  outer: 0.48,
  /** The end piers run out past the portal frame's jambs. */
  pierOuter: 1.86,
  /** Where the hall's own end wall takes over from the end piers' sides. */
  returnTo: 1.76,
  doorsTop: courses(44),
  sill: courses(60),
  spring: courses(77),
  crown: courses(82),
  /** Just over the foot of the portal's header (y 14). */
  top: courses(88),
  capTo: 0.95,
  girder: { bottom: 7.2, top: 7.76, from: -0.44, to: -0.02 },
  columnZ: -0.2,
} as const;

interface Bay {
  readonly x: number;
  readonly width: number;
}
export interface DockEndPlan {
  /** The dock's number, on an enamel plate in the hall. */
  readonly number: 1 | 2;
  /** Outer face of the end piers: the outside of the portal frame's jambs. */
  readonly half: number;
  /** Inner face of the end piers, where the folding doors close. */
  readonly pier: number;
  /** Half the middle bay's brickwork. */
  readonly middle: number;
  /** Folding leaves each side of the middle bay. */
  readonly leaves: number;
  readonly windows: readonly Bay[];
  readonly columns: readonly number[];
  /** The end columns, which carry the control boxes' back plates. */
  readonly endColumn: number;
}

const both = (bays: readonly Bay[]): Bay[] =>
  bays.flatMap((bay) => (bay.x === 0 ? [bay] : [{ ...bay, x: -bay.x }, bay]));

export const DOCK_END_PLANS: Readonly<Record<DockId, DockEndPlan>> = {
  shipping: {
    number: 1,
    half: 15.74,
    pier: 14.65,
    middle: 6.4,
    leaves: 6,
    windows: both([
      { x: 0, width: 3 },
      { x: 3.9, width: 3 },
      { x: 8.6, width: 3.2 },
      { x: 12.5, width: 3.2 },
    ]),
    columns: [-6.1, 6.1],
    endColumn: 15.4,
  },
  receiving: {
    number: 2,
    half: 9.74,
    pier: 8.65,
    middle: 4.7,
    leaves: 3,
    windows: both([
      { x: 1.95, width: 3 },
      { x: 6.85, width: 2.9 },
    ]),
    columns: [-4.4, 4.4],
    endColumn: 9.4,
  },
};

const DOOR = {
  frame: '#2c5a50',
  board: '#386d60',
  back: '#1f423b',
  iron: HALL_TRIM.coal,
  /** The same three on the hall side, painted paler to give the light back. */
  hall: { frame: '#4d7a6c', board: '#74988a', back: '#35584d' },
  thickness: 0.07,
  foot: 0.018,
  kick: 0.34,
  lock: 2.36,
  middle: 4.68,
  /** How far each leaf stands out of line with the next: they fold like a screen. */
  fold: 0.055,
} as const;

/** Height of a window's segmental arch over its spring, `u` -1 to 1 across it. */
const archRise = (u: number, width: number): number => {
  const rise = DOCK_WALL.crown - DOCK_WALL.spring;
  const half = width / 2;
  const r = (half * half + rise * rise) / (2 * rise);
  return Math.sqrt(Math.max(0, r * r - (u * half) ** 2)) - (r - rise);
};
const ARCH_STEPS = 10;

const archedShape = (bay: Bay, grow = 0): THREE.Vector2[] => {
  const points: THREE.Vector2[] = [];
  const w = bay.width + 2 * grow;
  for (let i = 0; i <= ARCH_STEPS; i++) {
    const u = 1 - (2 * i) / ARCH_STEPS;
    points.push(
      new THREE.Vector2(bay.x + (u * w) / 2, DOCK_WALL.spring + archRise(u, bay.width) + grow * 1.1)
    );
  }
  return points;
};

/** The wall over the doors, with its windows cut through. */
function windowWall(half: number, windows: readonly Bay[], z0: number, z1: number) {
  const { doorsTop, sill, top } = DOCK_WALL;
  const shape = new THREE.Shape([
    new THREE.Vector2(-half, doorsTop),
    new THREE.Vector2(half, doorsTop),
    new THREE.Vector2(half, top),
    new THREE.Vector2(-half, top),
  ]);
  for (const bay of windows)
    shape.holes.push(
      new THREE.Path([
        new THREE.Vector2(bay.x - bay.width / 2, sill),
        ...archedShape(bay).reverse(),
        new THREE.Vector2(bay.x + bay.width / 2, sill),
      ])
    );
  return new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false }).translate(
    0,
    0,
    z0
  );
}

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    (z0 + z1) / 2
  );

function finishBrick(parts: PlotGeometry): THREE.BufferGeometry {
  for (const part of parts.parts) {
    layBrick(part);
    const ring = part.userData.fan as { x: number; y: number; radius: number } | undefined;
    if (ring) fanBricks(part, ring, ring.radius, 0, part.getAttribute('position').count);
  }
  return parts.finish({ keepIndices: true });
}

/** Bare brick: the yard face, the reveals' outer halves, and the end piers out to the frontage. */
export function buildDockBrick(plan: DockEndPlan): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const { middle: z0, outer: z1, doorsTop, top, pierOuter } = DOCK_WALL;
  const door = DOCK_DOORWAY;
  for (const s of [-1, 1]) {
    const side = (from: number, to: number) =>
      (s > 0 ? [from, to] : [-to, -from]) as [number, number];
    b.add(slab(...side(door.half, plan.middle), 0, door.height, z0, z1), HALL_BRICK_TINT.wall);
    b.add(slab(...side(plan.pier, plan.half - 0.1), 0, top, z1, pierOuter), HALL_BRICK_TINT.pier);
    b.add(slab(...side(plan.pier, plan.half - 0.1), 0, doorsTop, z0, z1), HALL_BRICK_TINT.pier);
    // Shallow pilasters run up the yard face over the columns.
    b.add(
      slab(...side(plan.middle - 0.62, plan.middle), 0, top - courses(3), z1 - 0.02, z1 + 0.09),
      HALL_BRICK_TINT.pier
    );
  }
  b.add(slab(-plan.middle, plan.middle, door.height, doorsTop, z0, z1), HALL_BRICK_TINT.wall);
  b.add(windowWall(plan.half - 0.1, plan.windows, z0, z1), HALL_BRICK_TINT.wall);
  // A ring of harder brick on edge over each window.
  for (const bay of plan.windows) {
    const outer = archedShape(bay, 0.32);
    const inner = archedShape(bay, 0);
    const ring = new THREE.Shape([...outer, ...inner.reverse()]);
    const g = new THREE.ExtrudeGeometry(ring, { depth: 0.05, bevelEnabled: false }).translate(
      0,
      0,
      z1 - 0.012
    );
    if (artOn('finBrick')) {
      const rise = DOCK_WALL.crown - DOCK_WALL.spring;
      const radius = (bay.width ** 2 / 4 + rise ** 2) / (2 * rise);
      g.userData.fan = { x: bay.x, y: DOCK_WALL.crown - radius, radius };
    }
    b.add(g, HALL_BRICK_TINT.arch);
  }
  return finishBrick(b);
}

/** The hall side: gloss green to elbow height, a dark line, limewash above. */
export function buildDockInside(plan: DockEndPlan): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const { inner: z0, middle: z1, doorsTop, top, returnTo } = DOCK_WALL;
  const dado = HALL_WALL.dadoTop;
  const line = dado + HALL_WALL.dadoLine;
  const door = DOCK_DOORWAY;
  const coats = [
    [0, dado, HALL_INSIDE_PAINT.dado],
    [dado, line, HALL_INSIDE_PAINT.line],
    [line, Infinity, HALL_INSIDE_PAINT.limewash],
  ] as const;
  const wall = (x0: number, x1: number, upTo: number, za: number, zb: number) => {
    for (const [from, to, colour] of coats)
      b.add(slab(x0, x1, from, Math.min(to, upTo), za, zb), colour);
  };
  for (const s of [-1, 1]) {
    const side = (from: number, to: number) =>
      (s > 0 ? [from, to] : [-to, -from]) as [number, number];
    wall(...side(door.half, plan.middle), door.height, z0, z1);
    wall(...side(plan.pier, plan.half), doorsTop, z0, z1);
    // The end pier's side, seen from the corner of the hall.
    const [a, c] = side(plan.half - 0.1, plan.half);
    wall(a, c, top, z1, returnTo);
  }
  b.add(slab(-plan.middle, plan.middle, door.height, doorsTop, z0, z1), HALL_INSIDE_PAINT.limewash);
  b.add(windowWall(plan.half, plan.windows, z0, z1), HALL_INSIDE_PAINT.limewash);
  return finishBrick(b);
}

/** Radius and height up one round cast iron column: a turned base, a banded shaft, a bell capital. */
function columnProfile(height: number): readonly (readonly [number, number])[] {
  const shaftTop = height - 0.62;
  return [
    [0.3, 0.26],
    [0.3, 0.33],
    [0.265, 0.37],
    [0.25, 0.47],
    [0.205, 0.52],
    [0.188, 0.72],
    [0.186, 2.02],
    [0.215, 2.05],
    [0.215, 2.13],
    [0.184, 2.16],
    [0.162, shaftTop - 0.12],
    [0.2, shaftTop - 0.07],
    [0.205, shaftTop - 0.02],
    [0.176, shaftTop + 0.18],
    [0.21, shaftTop + 0.33],
    [0.29, shaftTop + 0.45],
    [0.3, shaftTop + 0.5],
  ];
}

export function buildDockColumn(height: number, sides = 12): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    columnProfile(height).map(([r, y]) => new THREE.Vector2(r, y)),
    sides
  );
}

/** The same column with its shaft cut into flutes, and dirt at the collar and the capital. */
function addFlutedColumn(t: PlotGeometry, x: number, z: number, height: number, colour: string) {
  const shaft = [2.15, height - 0.62 - 0.115] as const;
  const turned = [
    [0, 2.05],
    [2.05, 2.17],
    [shaft[1] - 0.01, height],
  ] as const;
  const profile = columnProfile(height);
  for (const [from, to] of turned) {
    const part = profile.filter(([, y]) => y >= from - 1e-6 && y <= to + 1e-6);
    t.add(
      new THREE.LatheGeometry(
        part.map(([r, y]) => new THREE.Vector2(r, y)),
        20
      ).translate(x, 0, z),
      colour
    );
  }
  t.add(flutedShaft(shaft, [0.184, 0.163]), colour);
  const cut = t.parts[t.parts.length - 1];
  sootBetween(cut, ...shaft);
  cut.translate(x, 0, z);
}

/** The curved bracket between a column and the girder: a quarter ring, a roundel and its edge bead. */
function addBracket(
  t: PlotGeometry,
  trim: PlotGeometry,
  x: number,
  dir: 1 | -1,
  y: number,
  z: number,
  reach: number
) {
  const web = new THREE.Shape();
  web.moveTo(0, 0);
  web.lineTo(reach, 0);
  web.lineTo(reach, -0.09);
  web.absarc(reach, -reach, reach - 0.09, Math.PI / 2, Math.PI, false);
  web.lineTo(0, -reach);
  web.closePath();
  const eye = new THREE.Path();
  eye.absarc(reach * 0.235, -reach * 0.235, reach * 0.105, 0, Math.PI * 2, true);
  web.holes.push(eye);
  const turn = dir === 1 ? 0 : Math.PI;
  t.add(
    new THREE.ExtrudeGeometry(web, { depth: 0.07, bevelEnabled: false, curveSegments: 7 })
      .translate(0, 0, -0.035)
      .rotateY(turn)
      .translate(x, y, z),
    HALL_TRIM.steel
  );
  trim.add(
    new THREE.TorusGeometry(reach - 0.09, 0.038, 3, 8, Math.PI / 2)
      .rotateZ(Math.PI / 2)
      .translate(reach, -reach, 0)
      .rotateY(turn)
      .translate(x, y, z),
    HALL_TRIM.copper
  );
  trim.add(
    new THREE.TorusGeometry(reach * 0.115, 0.024, 3, 10)
      .translate(reach * 0.235, -reach * 0.235, 0)
      .rotateY(turn)
      .translate(x, y, z),
    HALL_TRIM.brass
  );
}

/**
 * Iron, steel, stone and lead: everything about the wall that is not brick, timber or glass.
 * What throws a shadow worth having goes to `t`; beads, bands and thin bars go to `trim`.
 */
function addIron(t: PlotGeometry, trim: PlotGeometry, plan: DockEndPlan): void {
  const { coal, steel, copper, stone, ashlar, brass } = HALL_TRIM;
  const w = DOCK_WALL;
  const g = w.girder;
  const door = DOCK_DOORWAY;
  const mid = (g.from + g.to) / 2;

  // Columns, standing free of the wall on square stones.
  const close = artOn('endFloor');
  const column = buildDockColumn(g.bottom);
  for (const x of [...plan.columns, -plan.endColumn, plan.endColumn]) {
    // ART endFloor: the plain column goes when endFloor is on for good
    if (close) addFlutedColumn(t, x, w.columnZ, g.bottom, steel);
    else t.add(column.clone().translate(x, 0, w.columnZ), steel);
    t.box([0.66, 0.26, 0.44], [x, 0.13, w.columnZ - 0.01], ashlar);
    t.box([0.62, 0.12, 0.44], [x, g.bottom - 0.06, w.columnZ - 0.02], copper);
    trim.add(
      new THREE.TorusGeometry(0.222, 0.016, 3, 12)
        .rotateX(Math.PI / 2)
        .translate(x, 2.09, w.columnZ),
      brass
    );
  }
  column.dispose();
  for (const x of plan.columns)
    for (const dir of [-1, 1] as const)
      addBracket(t, trim, x + dir * 0.15, dir, g.bottom - 0.1, w.columnZ, 1.18);
  for (const s of [-1, 1] as const)
    addBracket(
      t,
      trim,
      s * (plan.endColumn - 0.15),
      s === 1 ? -1 : 1,
      g.bottom - 0.1,
      w.columnZ,
      1.18
    );

  // The end columns' cast back plates, where the door controls are bolted
  // (their faces stand on z -0.479; the plate's own is 4 mm behind them).
  for (const s of [-1, 1]) {
    const x = s * plan.endColumn;
    t.box([0.52, 3.24, 0.04], [x, 3.1, -0.455], steel);
    // A narrow leg beside it takes the feeder down to the floor.
    t.box([0.1, 4.7, 0.04], [x + s * 0.36, 2.37, -0.455], steel);
    for (const y of [1.62, 3.1, 4.58]) {
      trim.box([0.66, 0.09, 0.05], [x + s * 0.08, y, -0.415], coal);
      trim.box([0.3, 0.09, 0.1], [x, y, -0.35], coal);
    }
  }

  // The riveted girder: web, flanges, stiffeners.
  const long = 2 * plan.half;
  t.box([long, g.top - g.bottom - 0.08, 0.05], [0, (g.top + g.bottom) / 2, mid], steel);
  t.box([long, 0.045, g.to - g.from], [0, g.bottom + 0.0225, mid], copper);
  t.box([long, 0.045, g.to - g.from], [0, g.top - 0.0225, mid], copper);
  const stiff = Math.round(long / 1.22);
  for (let i = 0; i <= stiff; i++)
    trim.add(
      bar(
        [0.035, g.top - g.bottom - 0.09, 0.3],
        [-plan.half + 0.03 + (i * (long - 0.06)) / stiff, (g.top + g.bottom) / 2, mid],
        'y'
      ),
      steel
    );
  trim.box([long, 0.03, 0.02], [0, g.bottom + 0.14, mid - 0.03], brass);

  // The girder's twin on the yard side is a channel over each pair of doors.
  for (const s of [-1, 1]) {
    const cx = (s * (plan.middle + plan.pier)) / 2;
    const len = plan.pier - plan.middle;
    t.box([len + 0.5, 0.34, 0.06], [cx, w.doorsTop + 0.15, w.outer + 0.02], steel);
    for (const y of [w.doorsTop - 0.005, w.doorsTop + 0.305])
      t.box([len + 0.5, 0.04, 0.13], [cx, y, w.outer + 0.05], copper);
    // Threshold rail, and the floor of the porch outside.
    t.box([len, 0.024, 0.16], [cx, 0.012, 0.15], coal);
    // Cast guards at the foot of the door openings.
    for (const x of [plan.middle + 0.02, plan.pier - 0.02])
      t.box([0.1, 1.1, w.outer - w.inner + 0.05], [s * x, 0.55, (w.outer + w.inner) / 2], coal);
  }
  for (const s of [-1, 1])
    t.box(
      [plan.pier - door.half + 0.02, 0.05, w.pierOuter + 0.36 - w.outer],
      [(s * (plan.pier + door.half + 0.02)) / 2, 0.005, (w.pierOuter + 0.36 + w.outer) / 2],
      '#8f8a7e'
    );

  // The truck door: a steel channel over it, and iron angles up its jambs.
  t.box([2 * door.half + 0.9, 0.3, 0.05], [0, door.height + 0.14, w.outer + 0.012], steel);
  for (const s of [-1, 1]) {
    const x = s * (door.half - 0.004);
    t.box(
      [0.02, door.height, w.outer - w.inner + 0.03],
      [x, door.height / 2, (w.outer + w.inner) / 2],
      coal
    );
    // Striped guards where a pallet would catch the brick.
    for (let i = 0; i < 6; i++)
      trim.add(
        bar(
          [0.034, 0.2, w.outer - w.inner + 0.05],
          [x, 0.1 + i * 0.2, (w.outer + w.inner) / 2],
          s > 0 ? '+x' : '-x'
        ),
        i % 2 ? '#25282a' : '#d9ad2c'
      );
  }
  t.box(
    [2 * door.half, 0.02, w.outer - w.inner + 0.02],
    [0, door.height - 0.004, (w.outer + w.inner) / 2],
    coal
  );

  // Stone foot, string course and sills on the yard side.
  for (const s of [-1, 1]) {
    const foot = HALL_WALL.foot;
    t.box(
      [plan.middle - door.half - 0.1, foot.height, 0.12],
      [(s * (plan.middle + door.half + 0.1)) / 2, foot.height / 2, w.outer + 0.05],
      ashlar
    );
  }
  t.box([2 * plan.pier, 0.2, 0.17], [0, w.sill - 0.1, w.outer + 0.055], stone);
  t.box([2 * plan.pier, 0.07, 0.12], [0, w.sill - 0.24, w.outer + 0.03], ashlar);
  // On the hall side a plain ledge, and a gutter-shaped cap that shuts the wall's
  // top against the portal's header.
  t.box([2 * plan.half - 0.04, 0.07, 0.12], [0, w.sill - 0.035, w.inner - 0.03], ashlar);
  t.box(
    [2 * plan.half + 0.08, 0.14, w.capTo + 0.06],
    [0, w.top + 0.07, (w.capTo - 0.06) / 2],
    steel
  );
  t.box([2 * plan.half + 0.12, 0.05, 0.07], [0, w.top + 0.155, -0.05], copper);
  t.box([2 * plan.half, 0.12, 0.06], [0, w.top - 0.08, w.inner - 0.02], copper);
  // The cap goes on over the end piers.
  for (const s of [-1, 1])
    t.box(
      [plan.half - plan.pier + 0.04, 0.12, w.pierOuter - w.capTo + 0.04],
      [(s * (plan.half + plan.pier)) / 2, w.top + 0.06, (w.pierOuter + w.capTo) / 2],
      steel
    );

  // Window frames and bars.
  const z = w.middle;
  for (const bay of plan.windows) {
    const at = (u: number) => w.spring + archRise(u, bay.width);
    const across = Math.round(bay.width / 0.6);
    for (let i = 0; i <= across; i++) {
      const u = (2 * i) / across - 1;
      const edge = i === 0 || i === across;
      const heavy = edge || i * 2 === across;
      const topY = at(u) + (edge ? 0 : 0.02);
      const thick = edge ? 0.09 : heavy ? 0.075 : 0.04;
      (edge ? t : trim).add(
        bar(
          [thick, topY - w.sill, edge ? 0.12 : 0.07],
          [bay.x + (u * (bay.width - (edge ? thick : 0))) / 2, (topY + w.sill) / 2, z],
          'y'
        ),
        edge ? steel : copper
      );
    }
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
      const y = w.sill + (i * (w.spring - w.sill)) / rows;
      const heavy = i === 0 || i === rows;
      (heavy ? t : trim).add(
        bar(
          [bay.width - 0.04, heavy ? 0.085 : 0.036, heavy ? 0.11 : 0.06],
          [bay.x, y + (i === 0 ? 0.04 : 0), z],
          'x'
        ),
        heavy ? steel : copper
      );
    }
    for (let i = 0; i < ARCH_STEPS; i++) {
      const u0 = (2 * i) / ARCH_STEPS - 1;
      const u1 = (2 * (i + 1)) / ARCH_STEPS - 1;
      t.beam(
        [bay.x + (u0 * bay.width) / 2, at(u0) - 0.035, z],
        [bay.x + (u1 * bay.width) / 2, at(u1) - 0.035, z],
        0.095,
        steel
      );
      buried(t.parts[t.parts.length - 1] as THREE.BoxGeometry, 'y', '-x');
    }
  }

  addDockHood(t, trim);
}

/** The mesh that casts the shadows: the iron, the hood and the doors' frames. */
export function buildDockIron(plan: DockEndPlan): THREE.BufferGeometry {
  const t = new PlotGeometry();
  addIron(t, new PlotGeometry(), plan);
  addLeaves(t, plan, 'frame');
  return t.finish({ keepIndices: true });
}

/** Where each folding leaf stands: its centre, width and turn. */
export function dockLeaves(plan: DockEndPlan): { x: number; width: number; yaw: number }[] {
  const pitch = (plan.pier - plan.middle) / plan.leaves;
  const yaw = Math.asin(DOOR.fold / pitch);
  const width = pitch / Math.cos(yaw) - 0.006;
  return [-1, 1].flatMap((s) =>
    Array.from({ length: plan.leaves }, (_, i) => ({
      x: s * (plan.middle + (i + 0.5) * pitch),
      width,
      yaw: (i % 2 ? 1 : -1) * s * yaw,
    }))
  );
}
export const DOCK_LEAF_Z = 0.2;
const LEAF_TOP = DOCK_WALL.doorsTop - 0.02;

const HALL_COATS = (['frame', 'board', 'back'] as const).map(
  (part) => [new THREE.Color(DOOR[part]), new THREE.Color(DOOR.hall[part])] as const
);
/** Give the faces a leaf turns to the hall their paler coat, before it is hung. */
function paintHallSide(part: THREE.BufferGeometry): void {
  const colour = part.getAttribute('color');
  const normal = part.getAttribute('normal');
  const at = new THREE.Color().fromBufferAttribute(colour as THREE.BufferAttribute, 0);
  const coat = HALL_COATS.find(
    ([yard]) => Math.abs(yard.r - at.r) + Math.abs(yard.g - at.g) + Math.abs(yard.b - at.b) < 1e-4
  );
  if (!coat) return;
  for (let i = 0; i < colour.count; i++)
    if (normal.getZ(i) < -0.5) colour.setXYZ(i, coat[1].r, coat[1].g, coat[1].b);
}

/** An enamelled iron plate with the dock's number, read from the hall. */
function addNumberPlate(t: PlotGeometry, plan: DockEndPlan): void {
  const plate = new PlotGeometry();
  const enamel = '#1d463c';
  const cream = '#efe6cf';
  plate.add(new THREE.CylinderGeometry(0.46, 0.46, 0.024, 30).rotateX(Math.PI / 2), enamel);
  plate.add(new THREE.TorusGeometry(0.455, 0.02, 4, 26), HALL_TRIM.coal);
  plate.add(new THREE.RingGeometry(0.385, 0.41, 30, 1).translate(0, 0, 0.0135), cream);
  const stroke = 0.09;
  if (plan.number === 1) {
    plate.box([stroke, 0.46, 0.012], [0.02, 0, 0.016], cream);
    plate.box([0.24, 0.055, 0.012], [0.02, -0.2025, 0.016], cream);
    plate.add(
      new THREE.ShapeGeometry(
        new THREE.Shape([
          new THREE.Vector2(-0.025, 0.23),
          new THREE.Vector2(-0.12, 0.155),
          new THREE.Vector2(-0.12, 0.08),
          new THREE.Vector2(-0.025, 0.14),
        ])
      ).translate(0, 0, 0.0215),
      cream
    );
  } else {
    const r = 0.105;
    plate.add(
      new THREE.RingGeometry(
        r - stroke / 2,
        r + stroke / 2,
        18,
        1,
        -0.55,
        Math.PI + 0.55
      ).translate(0, 0.08, 0.0205),
      cream
    );
    // The tail runs from where the bowl ends down to the foot.
    plate.add(
      new THREE.ShapeGeometry(
        new THREE.Shape([
          new THREE.Vector2(0.128, 0.0016),
          new THREE.Vector2(0.0512, 0.0486),
          new THREE.Vector2(-0.15, -0.17),
          new THREE.Vector2(-0.15, -0.23),
          new THREE.Vector2(-0.032, -0.17),
        ])
      ).translate(0, 0, 0.0205),
      cream
    );
    plate.box([0.3, 0.07, 0.012], [0, -0.195, 0.016], cream);
  }
  for (const s of [-1, 1])
    plate.add(
      new THREE.SphereGeometry(0.016, 6, 4).translate(s * 0.345, 0, 0.014),
      HALL_TRIM.brass
    );
  const x = (DOCK_DOORWAY.half + 0.7 + plan.middle - 0.3) / 2;
  for (const part of plate.parts) {
    part.rotateY(Math.PI).translate(x, 3.35, DOCK_WALL.inner - 0.014);
    t.parts.push(part);
  }
}

/**
 * The folding doors: their `frame` (stiles, rails, glazing bars, the panel behind
 * the boards) is all that a shadow needs; the `boarding` is what is nailed on it.
 */
function addLeaves(t: PlotGeometry, plan: DockEndPlan, part: 'frame' | 'boarding'): void {
  const framing = part === 'frame';
  const close = artOn('endFloor');
  // A round meeting bead down every joint of the screen, and at each jamb.
  const pitch = (plan.pier - plan.middle) / plan.leaves;
  for (const s of framing ? [-1, 1] : [])
    for (let i = 0; i <= plan.leaves; i++)
      t.add(
        new THREE.CylinderGeometry(0.045, 0.045, LEAF_TOP - 0.02, 6, 1, true).translate(
          s * (plan.middle + i * pitch),
          (LEAF_TOP + 0.02) / 2,
          DOCK_LEAF_Z + (i % 2 ? 1 : -1) * (DOOR.fold / 2)
        ),
        DOOR.frame
      );
  dockLeaves(plan).forEach(({ x, width, yaw }, index) => {
    const leaf = new PlotGeometry();
    const d = DOOR.thickness;
    const stile = 0.115;
    const inner = width - 2 * stile;
    const rail = (y0: number, y1: number) =>
      leaf.add(bar([inner, y1 - y0, d - 0.006], [0, (y0 + y1) / 2, 0], 'x'), DOOR.frame);
    if (framing) {
      for (const s of [-1, 1])
        leaf.add(
          bar(
            [stile, LEAF_TOP - DOOR.foot, d],
            [s * (width / 2 - stile / 2), (LEAF_TOP + DOOR.foot) / 2, 0],
            'y'
          ),
          DOOR.frame
        );
      rail(DOOR.foot, DOOR.kick);
      rail(DOOR.lock, DOOR.lock + 0.2);
      rail(DOOR.middle, DOOR.middle + 0.2);
      rail(LEAF_TOP - 0.14, LEAF_TOP);
    } else leaf.box([width - 0.03, 0.26, d + 0.016], [0, DOOR.foot + 0.15, 0], DOOR.iron);
    const fields = [
      [DOOR.kick, DOOR.lock],
      [DOOR.lock + 0.2, DOOR.middle],
    ] as const;
    const boards = Math.max(4, Math.round(inner / 0.2));
    for (const [y0, y1] of fields) {
      if (framing) {
        leaf.add(bar([inner, y1 - y0, 0.012], [0, (y0 + y1) / 2, 0], 'x', 'y'), DOOR.back);
        continue;
      }
      for (let i = 0; i < boards; i++) {
        const w = inner / boards;
        leaf.add(
          bar(
            [w - 0.014, y1 - y0, 0.032],
            [-inner / 2 + (i + 0.5) * w, (y0 + y1) / 2, 0],
            'x',
            'y'
          ),
          DOOR.board
        );
      }
      // Braces rise from the hanging side, on the hall face and the yard face.
      const up = index % 2 ? 1 : -1;
      for (const s of [-1, 1] as const) {
        if (close) {
          leaf.add(cornerBrace(inner / 2, [y0, y1], up, s), DOOR.frame);
          continue;
        }
        // ART endFloor: goes when endFloor is on for good
        leaf.beam(
          [(-up * inner) / 2 + up * 0.03, y0 + 0.05, s * 0.018],
          [(up * inner) / 2 - up * 0.03, y1 - 0.05, s * 0.018],
          0.032,
          DOOR.frame
        );
        buried(leaf.parts[leaf.parts.length - 1] as THREE.BoxGeometry, 'y');
      }
    }
    const glassFrom = DOOR.middle + 0.2;
    const glassTo = LEAF_TOP - 0.14;
    if (framing) {
      leaf.add(
        bar([0.034, glassTo - glassFrom, 0.05], [0, (glassFrom + glassTo) / 2, 0], 'y'),
        DOOR.frame
      );
      for (let i = 1; i < 4; i++)
        leaf.add(
          bar([inner, 0.034, 0.05], [0, glassFrom + ((glassTo - glassFrom) * i) / 4, 0], 'x'),
          DOOR.frame
        );
    }
    // Strap hinges in pairs across every joint, on both faces; a bow handle and bolt by the lock rail.
    const face = d / 2 - 0.002;
    for (const y of framing || !close ? [] : [0.62, 2.46, 4.78, 6.72]) {
      for (const s of [-1, 1] as const)
        for (const e of [-1, 1] as const) {
          leaf.add(strapPlate((e * width) / 2, y, -e as 1 | -1, s, face), DOOR.iron);
          // The bolts show from the hall floor, not up by the glass nor across the yard.
          if (s < 0 && y < 6)
            for (const u of STRAP_BOLTS)
              leaf.add(boltHead(e * (width / 2 - u), y, s, face + 0.01), HALL_TRIM.steel);
        }
      // The knuckle about the pin, one to a joint; the top one is out of sight.
      if (y > 6) continue;
      leaf.add(
        new THREE.CylinderGeometry(0.053, 0.053, 0.09, 5, 1, true).translate(width / 2, y, 0),
        DOOR.iron
      );
    }
    // ART endFloor: goes when endFloor is on for good
    for (const y of framing || close ? [] : [0.62, 2.46, 4.78, 6.72])
      for (const s of [-1, 1])
        for (const e of [-1, 1])
          leaf.add(
            bar(
              [0.3, 0.06, 0.012],
              [e * (width / 2 - 0.15), y, s * (d / 2 + 0.004)],
              'x',
              s < 0 ? '+z' : '-z'
            ),
            DOOR.iron
          );
    if (!framing)
      leaf.box([0.03, 0.9, 0.03], [-width / 2 + 0.06, 0.62, -(d / 2 + 0.014)], DOOR.iron);
    if (!framing && index % plan.leaves === (index < plan.leaves ? plan.leaves - 1 : 0)) {
      for (const dy of [-0.17, 0.17])
        leaf.box([0.03, 0.03, 0.07], [0.18, 1.32 + dy, -(d / 2 + 0.03)], HALL_TRIM.brass);
      leaf.box([0.034, 0.42, 0.03], [0.18, 1.32, -(d / 2 + 0.072)], HALL_TRIM.brass);
    }
    for (const piece of leaf.parts) {
      paintHallSide(piece);
      t.parts.push(piece.rotateY(yaw).translate(x, 0, DOCK_LEAF_Z));
    }
  });
}

/** The boarding, the truck door's still parts and all the trim: seen, but casting no shadow. */
export function buildDockDoors(plan: DockEndPlan): THREE.BufferGeometry {
  const t = new PlotGeometry();
  addIron(new PlotGeometry(), t, plan);
  addLeaves(t, plan, 'boarding');
  // The truck door's still ironwork is painted the same way and shares the mesh.
  addShutterTrack(t);
  addDockPlateFrame(t);
  addNumberPlate(t, plan);
  return t.finish({ keepIndices: true });
}

export interface Pane {
  readonly position: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly yaw: number;
}
/** Real glass: one light in each window and one in each leaf. */
export function dockPanes(plan: DockEndPlan): Pane[] {
  const w = DOCK_WALL;
  const panes: Pane[] = plan.windows.map((bay) => ({
    position: [bay.x, (w.sill + w.crown) / 2, w.middle],
    size: [bay.width + 0.02, w.crown - w.sill + 0.04, 0.014],
    yaw: 0,
  }));
  const from = DOOR.middle + 0.2;
  const to = LEAF_TOP - 0.14;
  for (const leaf of dockLeaves(plan))
    panes.push({
      position: [leaf.x, (from + to) / 2, DOCK_LEAF_Z],
      size: [leaf.width - 0.2, to - from, 0.012],
      yaw: leaf.yaw,
    });
  return panes;
}
