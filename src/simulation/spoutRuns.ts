/**
 * Where every spouting run goes and how long it is, in plain numbers.
 *
 * `components/flow/spoutRoutes.ts` turns these runs into curves for the scene;
 * the material ledger only needs their lengths. Kept free of the 3D library so
 * that Mill School's own page can run the ledger without downloading it
 * (`src/school/schoolGraph.test.ts` fails if that library comes back).
 *
 * Transit times rest on these lengths, so the arithmetic below follows the 3D
 * library's step for step. `spoutRuns.test.ts` compares the two bit for bit.
 */

import {
  MILL_PROCESS_PORTS,
  PACKER_HOPPER_LAYOUT,
  PROCESS_GALLERY_POST_X,
  SIFTER_LAYOUT,
  installMachinePoint,
} from '../constants/siteLayout';
import { type MachineData, MachineType } from '../types';

export type PipeRouteFamily = 'intake' | 'pneumatic' | 'finished';

/** Service lanes fit below the gallery and behind its sifter housings. */
export const SPOUT_SERVICE_LAYOUT = {
  /**
   * Overhead racks, in world metres. The intake rack is where the gallery
   * braces carry the silo runs (`PIPE_SUPPORT_SEGMENTS`); the lift rack is
   * the height the product lifts cross the milling aisle at. Both were set by
   * the mills when those stood 6.59 m tall. Real-size mills sit well below
   * them, so a spout drops vertically onto each mill instead of the racks
   * coming down to head height across the aisle.
   */
  intakeRackY: MILL_PROCESS_PORTS.intake[1] + 0.9,
  liftRackY: 5,
  intakeRise: 0.9,
  intakeSetback: 3.8,
  intakeLanePitch: 0.5,
  riserOffsetX: 0.85,
  rearSetback: 7,
  rearLanePitch: 0.42,
  topRise: 0.8,
  topLanePitch: 0.28,
  finishedRise: 0.7,
  bendSetback: 0.65,
} as const;

/** Riser banks sit alongside actual columns, clear of their 360 mm shafts. */
export function getSpoutRiserX(machineX: number): number {
  const post = PROCESS_GALLERY_POST_X.reduce((nearest, value) =>
    Math.abs(value - machineX) < Math.abs(nearest - machineX) ? value : nearest
  );
  return post + (machineX < post ? -1 : 1) * SPOUT_SERVICE_LAYOUT.riserOffsetX;
}

/**
 * Stable identity for a machine layout: ids, positions and sizes only.
 * Deliberately excludes `status` - status changes every simulation tick and
 * would rebuild every curve and merged geometry with it.
 */
export type SpoutMachine = Pick<MachineData, 'id' | 'type' | 'position' | 'size'>;

export const spoutMachineKey = (machines: readonly SpoutMachine[]): string =>
  machines
    .filter((m) =>
      [
        MachineType.SILO,
        MachineType.ROLLER_MILL,
        MachineType.PLANSIFTER,
        MachineType.PACKER,
      ].includes(m.type)
    )
    .map((m) => `${m.id}:${m.type}:${m.position.join(',')}:${m.size.join(',')}`)
    .join('|');

export type SpoutPoint = readonly [x: number, y: number, z: number];

/** A straight, or a bend when it has a corner (a quadratic through that corner). */
export interface SpoutPiece {
  readonly from: SpoutPoint;
  readonly corner?: SpoutPoint;
  readonly to: SpoutPoint;
}

export interface SpoutRun {
  readonly fromMachineId: string;
  readonly toMachineId: string;
  readonly family: PipeRouteFamily;
  /** The rack corners the run turns at, ends included. */
  readonly points: readonly SpoutPoint[];
  readonly pieces: readonly SpoutPiece[];
  /** Metres along the run. */
  readonly length: number;
}

const distance = (a: SpoutPoint, b: SpoutPoint): number => {
  const dx = a[0] - b[0],
    dy = a[1] - b[1],
    dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

const direction = (from: SpoutPoint, to: SpoutPoint): SpoutPoint => {
  const scale = 1 / (distance(to, from) || 1);
  return [(to[0] - from[0]) * scale, (to[1] - from[1]) * scale, (to[2] - from[2]) * scale];
};

const along = (from: SpoutPoint, way: SpoutPoint, metres: number): SpoutPoint => [
  from[0] + way[0] * metres,
  from[1] + way[1] * metres,
  from[2] + way[2] * metres,
];

/** Straight service runs with compact, bounded tangent bends. */
function servicePieces(points: readonly SpoutPoint[]): SpoutPiece[] {
  const pieces: SpoutPiece[] = [];
  const clean = points.filter(
    (point, index) => index === 0 || distance(point, points[index - 1]) > 1e-6
  );
  let cursor = clean[0];
  for (let index = 1; index < clean.length - 1; index++) {
    const before = clean[index - 1],
      corner = clean[index],
      after = clean[index + 1];
    const incoming = direction(before, corner);
    const outgoing = direction(corner, after);
    const turn = incoming[0] * outgoing[0] + incoming[1] * outgoing[1] + incoming[2] * outgoing[2];
    if (turn > 0.99999) continue;
    const setback = Math.min(
      SPOUT_SERVICE_LAYOUT.bendSetback,
      distance(corner, before) * 0.4,
      distance(corner, after) * 0.4
    );
    const entry = along(corner, incoming, -setback);
    const exit = along(corner, outgoing, setback);
    if (distance(cursor, entry) > 1e-6) pieces.push({ from: cursor, to: entry });
    pieces.push({ from: entry, corner, to: exit });
    cursor = exit;
  }
  const end = clean[clean.length - 1];
  if (distance(cursor, end) > 1e-6) pieces.push({ from: cursor, to: end });
  return pieces;
}

/** The 3D library measures each piece as 200 chords; so does this. */
const CHORDS = 200;

function pieceAt({ from, corner, to }: SpoutPiece, t: number): SpoutPoint {
  if (!corner) {
    if (t === 1) return to;
    return [
      (to[0] - from[0]) * t + from[0],
      (to[1] - from[1]) * t + from[1],
      (to[2] - from[2]) * t + from[2],
    ];
  }
  const k = 1 - t;
  const bend = (axis: 0 | 1 | 2) =>
    k * k * from[axis] + 2 * (1 - t) * t * corner[axis] + t * t * to[axis];
  return [bend(0), bend(1), bend(2)];
}

function piecesLength(pieces: readonly SpoutPiece[]): number {
  let total = 0;
  for (const piece of pieces) {
    let length = 0;
    let last = pieceAt(piece, 0);
    for (let step = 1; step <= CHORDS; step++) {
      const next = pieceAt(piece, step / CHORDS);
      length += distance(next, last);
      last = next;
    }
    total += length;
  }
  return total;
}

function rackPoints(
  start: SpoutPoint,
  end: SpoutPoint,
  family: PipeRouteFamily,
  lane: number
): SpoutPoint[] {
  const [sx, sy, sz] = start;
  const [ex, ey, ez] = end;
  if (family === 'intake') {
    const y = Math.max(
      Math.max(sy, ey) + SPOUT_SERVICE_LAYOUT.intakeRise,
      SPOUT_SERVICE_LAYOUT.intakeRackY
    );
    const z = ez - SPOUT_SERVICE_LAYOUT.intakeSetback + lane * SPOUT_SERVICE_LAYOUT.intakeLanePitch;
    return [start, [sx, y, sz], [sx, y, z], [ex, y, z], [ex, y, ez], end];
  }
  if (family === 'pneumatic') {
    const x = getSpoutRiserX(sx);
    const z = ez - SPOUT_SERVICE_LAYOUT.rearSetback + lane * SPOUT_SERVICE_LAYOUT.rearLanePitch;
    const y = ey + SPOUT_SERVICE_LAYOUT.topRise + lane * SPOUT_SERVICE_LAYOUT.topLanePitch;
    // Lift straight off the mill to the aisle rack before turning for the riser.
    const rack = Math.max(sy, SPOUT_SERVICE_LAYOUT.liftRackY);
    return [
      start,
      [sx, rack, sz],
      [x, rack, sz],
      [x, rack, z],
      [x, y, z],
      [ex, y, z],
      [ex, y, ez],
      end,
    ];
  }
  const y = Math.max(sy, ey) + SPOUT_SERVICE_LAYOUT.finishedRise;
  const x = getSpoutRiserX(sx);
  const z = sz - SPOUT_SERVICE_LAYOUT.rearSetback;
  return [start, [sx, y, sz], [x, y, sz], [x, y, z], [ex, y, z], [ex, y, ez], end];
}

/** Resolve the same service-rack run for a rendered or modeled connection. */
export function createSpoutRun(
  from: SpoutMachine,
  to: SpoutMachine,
  lane: number
): SpoutRun | null {
  if (![...from.position, ...to.position].every(Number.isFinite)) return null;
  let family: PipeRouteFamily;
  let start: SpoutPoint;
  let end: SpoutPoint;
  if (from.type === MachineType.SILO && to.type === MachineType.ROLLER_MILL) {
    family = 'intake';
    start = [from.position[0], from.position[1] + 3, from.position[2]];
    end = installMachinePoint(to, MILL_PROCESS_PORTS.intake);
  } else if (from.type === MachineType.ROLLER_MILL && to.type === MachineType.PLANSIFTER) {
    family = 'pneumatic';
    start = installMachinePoint(from, MILL_PROCESS_PORTS.pneumatic);
    end = installMachinePoint(to, [
      0,
      SIFTER_LAYOUT.inletCentreY + SIFTER_LAYOUT.inletHeight / 2,
      0,
    ]);
  } else if (from.type === MachineType.PLANSIFTER && to.type === MachineType.PACKER) {
    family = 'finished';
    start = [from.position[0], from.position[1] - 2, from.position[2]];
    end = installMachinePoint(to, [
      0,
      PACKER_HOPPER_LAYOUT.centreY + PACKER_HOPPER_LAYOUT.scale[1] / 2,
      0,
    ]);
  } else return null;
  const points = rackPoints(start, end, family, lane);
  const pieces = servicePieces(points);
  return {
    fromMachineId: from.id,
    toMachineId: to.id,
    family,
    points,
    pieces,
    length: piecesLength(pieces),
  };
}

/**
 * The runs the scene draws. Canonical pairing for steel, grain and process
 * signals: mill[i] is fed by silo[i % silos], lifts to sifter[i % sifters];
 * packer[i] is fed by sifter[i % sifters].
 */
export function buildSpoutRuns(machines: readonly SpoutMachine[]): SpoutRun[] {
  const silos = machines.filter((m) => m.type === MachineType.SILO);
  const mills = machines.filter((m) => m.type === MachineType.ROLLER_MILL);
  const sifters = machines.filter((m) => m.type === MachineType.PLANSIFTER);
  const packers = machines.filter((m) => m.type === MachineType.PACKER);
  const runs: SpoutRun[] = [];
  const join = (from: SpoutMachine | undefined, to: SpoutMachine | undefined, lane: number) => {
    const run = from && to ? createSpoutRun(from, to, lane) : null;
    if (run) runs.push(run);
  };
  mills.forEach((mill, lane) => join(silos[lane % silos.length], mill, lane));
  mills.forEach((mill, lane) => join(mill, sifters[lane % sifters.length], lane));
  packers.forEach((packer, lane) => join(sifters[lane % sifters.length], packer, lane));
  return runs;
}
