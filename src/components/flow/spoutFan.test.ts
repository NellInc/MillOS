import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CONTROL_ROOM, GALLERY_DECK_TOP, LIFT_WELL } from '../../constants/galleryLayout';
import { OLD_MILL_OVERHEAD, OLD_MILL_SOLIDS } from '../../constants/oldMillLayout';
import { PROCESS_MACHINE_INSTALL_SCALE, SITE_LAYOUT } from '../../constants/siteLayout';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { buildSpoutRuns } from '../../simulation/spoutRuns';
import { buildControlRoom } from '../infrastructure/ControlRoom';
import { hallDressingSolids } from '../infrastructure/hallDressingLayout';
import {
  buildCeilingFixtures,
  buildProcessGallery,
} from '../infrastructure/OptimizedFactoryInfrastructure';
import { SIFTER_SUSPENSION } from '../machines/sifterSuspension';
import { fitGrainGlass } from './grainGlass';
import { buildSpoutFan, SPOUT_FAN } from './spoutFan';
import { createSpoutFanCraft, FAN_STANDS_ON, FAN_TRUSSES } from './spoutFanCraft';
import { buildSpoutRoutes, createSpoutTubeGeometry, SPOUT_PIPE_RADIUS } from './spoutRoutes';

/**
 * The great fan (B9). Working if it joins what the plant's own spouts join and no
 * figure of theirs moves, its pipes slope as a mill's do, it meets nothing in the
 * hall, and every piece of its steel ends on something that holds it.
 */
const machines = canonicalProcessMachines();
const fan = buildSpoutFan(machines);
const own = buildSpoutRoutes(machines);
const craft = createSpoutFanCraft(fan);
const pipes = [
  ...fan.routes.map(({ curve, family, fromMachineId, toMachineId }, i) => ({
    id: `${fromMachineId} to ${toMachineId}`,
    curve,
    family,
    radius: fan.radii[i],
  })),
  ...fan.slim.map(({ from, to, curve, family, radius }, i) => ({
    id: `slim ${i} ${from} to ${to}`,
    curve,
    family,
    radius,
  })),
];
const walk = (curve: THREE.CurvePath<THREE.Vector3>, step = 0.05) =>
  curve.getSpacedPoints(Math.ceil(curve.getLength() / step));

const box = (centre: readonly number[], size: readonly number[]) =>
  new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(...(centre as [number, number, number])),
    new THREE.Vector3(...(size as [number, number, number]))
  );
const solid = (s: {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}) =>
  new THREE.Box3(
    new THREE.Vector3(s.minX, s.minY, s.minZ),
    new THREE.Vector3(s.maxX, s.maxY, s.maxZ)
  );
const gallery = buildProcessGallery();
const gantries = SITE_LAYOUT.machines.sifters.flatMap(({ position }) =>
  SIFTER_SUSPENSION.gantry.map(({ centre, size }) => {
    const k = PROCESS_MACHINE_INSTALL_SCALE.sifter;
    return box(
      centre.map((c, i) => position[i] + c * k),
      size.map((c) => c * k)
    );
  })
);
/** The control room: its shell as one box, and the beams under its floor each as they lie. */
const room = () => {
  const body = buildControlRoom().body.toNonIndexed();
  const at = body
    .translate(CONTROL_ROOM.x, GALLERY_DECK_TOP, CONTROL_ROOM.z)
    .getAttribute('position') as THREE.BufferAttribute;
  const shell = new THREE.Box3();
  const boxes = [shell];
  for (let i = 0; i < at.count; i += 3) {
    const face = new THREE.Box3().setFromPoints(
      [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, i + k))
    );
    const within =
      Math.max(CONTROL_ROOM.x - face.min.x, face.max.x - CONTROL_ROOM.x) <
      CONTROL_ROOM.width / 2 + 0.3;
    if (within && face.max.y > GALLERY_DECK_TOP - 0.17) shell.union(face);
    else boxes.push(face);
  }
  shell.min.y = GALLERY_DECK_TOP - 0.17;
  return boxes;
};
const steel = [...gallery.deck, ...gallery.supports, ...(gallery.rails ?? [])].map((part) =>
  box(part.position, part.scale)
);
const around: readonly (readonly [string, THREE.Box3])[] = [
  ...steel.map((b) => ['gallery', b] as const),
  ...gantries.map((b) => ['gantry', b] as const),
  ...room().map((b) => ['control room', b] as const),
  ['lift', solid(LIFT_WELL)],
  ['old mill', solid(OLD_MILL_OVERHEAD)],
  ...OLD_MILL_SOLIDS.map((s) => ['old mill', solid(s)] as const),
  ...hallDressingSolids().map((s) => [s.id, solid(s)] as const),
  ...buildCeilingFixtures().housings.map(
    ({ position, scale }) => ['light', box(position, scale)] as const
  ),
];

describe('the great fan of pipes (B9)', () => {
  it('joins the same mouths, in the same order, and leaves the plant’s own runs alone', () => {
    const before = JSON.stringify(buildSpoutRuns(machines));
    expect(fan.routes).toHaveLength(own.length);
    own.forEach((route, i) => {
      const drawn = fan.routes[i];
      expect([drawn.family, drawn.fromMachineId, drawn.toMachineId]).toEqual([
        route.family,
        route.fromMachineId,
        route.toMachineId,
      ]);
      for (const t of [0, 1])
        expect(drawn.curve.getPointAt(t).distanceTo(route.curve.getPointAt(t))).toBeLessThan(1e-6);
      // Each glass stands where it stood, at its own size, and reads the same machine.
      const port = (r: typeof route) =>
        fitGrainGlass(r, SPOUT_PIPE_RADIUS, createSpoutTubeGeometry(r.curve, 8), true)!;
      const [now, then] = [port(drawn), port(route)];
      expect(now.position.distanceTo(then.position)).toBeLessThan(1e-6);
      expect([now.machineId, now.soundId]).toEqual([then.machineId, then.soundId]);
    });
    expect(JSON.stringify(buildSpoutRuns(machines))).toBe(before);
  });

  it('climbs steeply from every mill to the sifters, and falls steeply to every packer', () => {
    const steepest = (curve: THREE.CurvePath<THREE.Vector3>) => {
      const lines = curve.curves.filter((c) => c instanceof THREE.LineCurve3);
      return lines
        .map(({ v1, v2 }) => ({
          length: v1.distanceTo(v2),
          level: Math.hypot(v2.x - v1.x, v2.z - v1.z),
          angle: THREE.MathUtils.radToDeg(Math.asin(Math.abs(v2.y - v1.y) / v1.distanceTo(v2))),
        }))
        .filter(({ level }) => level > 1)
        .sort((a, b) => b.angle * Math.min(b.length, 5) - a.angle * Math.min(a.length, 5))[0];
    };
    for (const { id, curve, family } of pipes) {
      if (family === 'intake') continue;
      const { angle, length } = steepest(curve);
      expect(angle, id).toBeGreaterThan(38);
      expect(length, id).toBeGreaterThan(5);
    }
    // No level pipe crosses between mills and sifters under the beam that carries them.
    for (const { id, curve } of pipes.filter((p) => p.family === 'pneumatic'))
      for (const c of curve.curves)
        if (c instanceof THREE.LineCurve3 && Math.abs(c.v1.y - c.v2.y) < 0.5)
          expect(c.v1.y, id).toBeGreaterThan(SPOUT_FAN.beam.y);
  });

  it('runs straight down out of every sock', () => {
    for (const { curve } of fan.routes.filter((r) => r.family === 'finished')) {
      expect(curve.getPointAt(0).y).toBeCloseTo(7, 5);
      const down = curve.curves[0] as THREE.LineCurve3;
      expect(down.v1.y - down.v2.y).toBeGreaterThan(0.4);
      expect(Math.hypot(down.v1.x - down.v2.x, down.v1.z - down.v2.z)).toBeLessThan(1e-9);
    }
  });

  it('meets nothing that stands or hangs in the hall', () => {
    const hits: string[] = [];
    for (const { id, curve, radius } of pipes) {
      const at = walk(curve).filter(({ x }) => x < 44);
      const highest = Math.max(...at.map(({ y }) => y)) + radius;
      expect(highest, id).toBeLessThan(SITE_LAYOUT.factory.bounds.maxY - 3.4);
      for (const [name, b] of around) {
        const p = at.find((q) => b.distanceToPoint(q) < radius);
        if (p && !hits.some((h) => h.startsWith(`${id} meets ${name}`)))
          hits.push(`${id} meets ${name} at ${p.toArray().map((v) => v.toFixed(2))}`);
      }
    }
    if (hits.length) throw new Error(hits.join('; '));
  });

  it('keeps its pipes apart until they run into one receiver', () => {
    const close: string[] = [];
    const lines = pipes.map((p) => ({ ...p, at: walk(p.curve, 0.1) }));
    lines.forEach((a, i) =>
      lines.slice(i + 1).forEach((b) => {
        const gap = a.radius + b.radius + 0.01;
        for (const p of a.at) {
          // Inside a receiver, and where two pipes come together over a packer.
          const inside =
            (Math.abs(p.z - 20) < 0.7 && p.y > 12) || (p.z < -9.3 && (p.y > 12 || p.y < 6.7));
          if (!inside && b.at.some((q) => q.distanceTo(p) < gap)) {
            close.push(`${a.id} and ${b.id} at ${p.toArray().map((v) => v.toFixed(2))}`);
            return;
          }
        }
      })
    );
    expect(close).toEqual([]);
  });

  it('is carried by frames that end on the hall’s own steel', () => {
    // The gantries' figures the posts are cut to are the gantries' own.
    expect(Math.max(...gantries.map((b) => b.max.y))).toBeCloseTo(FAN_STANDS_ON.top, 2);
    const holds = (p: THREE.Vector3) =>
      steel.some((b) => b.distanceToPoint(p) < 0.12) ||
      gantries.some((b) => b.distanceToPoint(p) < 0.12) ||
      (Math.abs(p.y - (SITE_LAYOUT.factory.bounds.maxY - 3.2)) < 0.12 &&
        FAN_TRUSSES.some((z) => Math.abs(z - p.z) < 0.2));
    const parts = craft.members.map(({ a, b, width }) => ({
      line: new THREE.Line3(new THREE.Vector3(...a), new THREE.Vector3(...b)),
      width,
      held: false,
    }));
    for (const part of parts) part.held = holds(part.line.start) || holds(part.line.end);
    const near = new THREE.Vector3();
    for (let grew = true; grew; ) {
      grew = false;
      for (const part of parts) {
        if (part.held) continue;
        part.held = parts.some(
          (other) =>
            other.held &&
            [
              [part, other],
              [other, part],
            ].some(([one, two]) =>
              [one.line.start, one.line.end].some(
                (p) =>
                  two.line.closestPointToPoint(p, true, near).distanceTo(p) <
                  (one.width + two.width) / 2 + 0.16
              )
            )
        );
        grew ||= part.held;
      }
    }
    expect(parts.filter(({ held }) => !held).map(({ line }) => line.start.toArray())).toEqual([]);
    // And none of it goes through a machine, a light, the control room or the lift.
    for (const { line, width } of parts)
      for (let i = 1; i < 20; i++) {
        const p = line.at(i / 20, new THREE.Vector3());
        for (const [name, b] of around)
          if (!['gallery', 'gantry'].includes(name) && b.distanceToPoint(p) < width / 2)
            throw new Error(`steel meets ${name} at ${p.toArray()}`);
      }
  });

  it('hangs over nobody’s head and stays within its budget', () => {
    const p = craft.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (![x, y, z].every(Number.isFinite)) throw new Error('a corner at no place');
      // Low steel only on the trunks behind the mills, where nobody walks.
      if (y < 2.3 && Math.abs(z - 29.3) > 0.3) throw new Error(`low steel at ${x}, ${y}, ${z}`);
    }
    for (const { id, curve } of pipes)
      for (const at of walk(curve))
        if (at.y < 2.3 && at.x < 44) expect(Math.abs(at.z - 29.6), id).toBeLessThan(0.6);
    expect(craft.geometry.index!.count / 3).toBeLessThan(18_000);
    expect(p.count).toBeLessThanOrEqual(65_535);
  });
});
