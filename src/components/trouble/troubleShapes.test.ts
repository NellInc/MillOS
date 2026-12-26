import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STEP_FREE_EGRESS } from '../../systems/accessibleEgress';
import { createConveyorObstacles, createMachineObstacles } from '../../constants/factoryObstacles';
import { incidentApproach } from '../../constants/incidentPlaces';
import { MILL_BANK } from '../../constants/millBank';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { INCIDENT_DEFINITIONS, type IncidentKind } from '../../stores/operationsCampaignStore';
import {
  BOARD,
  createAnswerCardGeometry,
  createGaugePostGeometry,
  createSignBoardGeometry,
  createSignGlassGeometry,
  createSignLampGeometry,
  signPlace,
} from './signBoard';
import {
  createLensGeometry,
  createStackPoleGeometry,
  LENS_COLOURS,
  LENS_PAINT,
  LENS_Y,
  STACK_LAMP_TOP,
} from './stackLamp';
import { troubleAnchors } from './troubleAnchors';
import {
  COVER_SIZE,
  createCoverGeometry,
  createHatchGeometry,
  createSpillGeometry,
  createTongueGeometry,
  spillHeight,
} from './troubleGeometry';
import {
  buildScreenSheet,
  createScreenPagesGeometry,
  pageCell,
  SCREEN_PAGES,
} from './troubleScreens';
import { MachineType } from '../../types';

const kinds = Object.keys(INCIDENT_DEFINITIONS) as IncidentKind[];
const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const whole = (g: THREE.BufferGeometry, name: string) => {
  expect(g.attributes.position.array.every(Number.isFinite), name).toBe(true);
  expect(g.attributes.normal.array.every(Number.isFinite), name).toBe(true);
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('the shapes of trouble', () => {
  it('are whole, and light enough to have several about', () => {
    let sum = 0;
    for (const [name, make] of Object.entries({
      cover: createCoverGeometry,
      hatch: createHatchGeometry,
      spill: createSpillGeometry,
      tongue: createTongueGeometry,
      gauge: createGaugePostGeometry,
      done: () => createAnswerCardGeometry('mitigated'),
      working: () => createAnswerCardGeometry('acknowledged'),
      lens: createLensGeometry,
      pole: () => createStackPoleGeometry([1, 1, 1]),
      lamp: createSignLampGeometry,
      glass: () => createSignGlassGeometry('red', true),
    })) {
      const g = make();
      whole(g, name);
      sum += triangles(g);
    }
    expect(sum).toBeLessThan(14_000);
  });

  it('heaps loose stock highest in the middle and flat on the floor at its edge', () => {
    expect(spillHeight(0, 0)).toBeGreaterThan(0.1);
    const box = whole(createSpillGeometry(), 'spill');
    expect(box.min.y).toBeGreaterThanOrEqual(-0.05);
    expect(box.max.y).toBeLessThan(0.6);
  });

  it('stacks red over amber over green, a lit lens far brighter than a dark one', () => {
    expect(LENS_COLOURS).toEqual(['green', 'amber', 'red']);
    expect(LENS_Y[2]).toBeGreaterThan(LENS_Y[1]);
    expect(LENS_Y[1]).toBeGreaterThan(LENS_Y[0]);
    expect(STACK_LAMP_TOP).toBeLessThan(0.75);
    const seat = [2, 1.5, 2] as const;
    const box = whole(createStackPoleGeometry(seat), 'pole');
    expect(box.max.y * seat[1]).toBeCloseTo(STACK_LAMP_TOP, 5);
    for (const { on, off } of Object.values(LENS_PAINT))
      expect(on.r + on.g + on.b).toBeGreaterThan(4 * (off.r + off.g + off.b));
  });

  it('keeps every page of the screens apart from the others, lit and between blinks', () => {
    const sheet = buildScreenSheet();
    const wide = 128 * SCREEN_PAGES.length;
    const prints = SCREEN_PAGES.flatMap((page) =>
      [true, false].map((lit) => {
        const [column, row] = pageCell(page, lit)!;
        let print = '';
        for (let y = 4; y < 80; y += 8)
          for (let x = 4; x < 128; x += 8)
            print += `${sheet[((row * 80 + y) * wide + column * 128 + x) * 4]},`;
        return print;
      })
    );
    expect(new Set(prints).size).toBe(10);
    expect(pageCell('process', true)).toBeNull();
    expect(createScreenPagesGeometry(3).drawRange.count).toBe(0);
  });

  it('hangs the cover upright: its hinges and its edge lie on the line it turns about', () => {
    const p = createCoverGeometry().attributes.position;
    const box = whole(createCoverGeometry(), 'cover');
    // Nothing of it reaches past the hinge line but the barrels, and its top is level with them.
    expect(box.min.x).toBeGreaterThan(-0.02);
    expect(box.max.x - box.min.x).toBeCloseTo(COVER_SIZE[0], 1);
    const onLine = Array.from({ length: p.count }, (_, i) => i).filter(
      (i) => Math.hypot(p.getX(i), p.getZ(i)) < 0.0152
    );
    const heights = onLine.map((i) => p.getY(i));
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(COVER_SIZE[1] * 0.6);
  });

  it('puts signs on every kind of machine the plant has', () => {
    for (const type of [
      MachineType.ROLLER_MILL,
      MachineType.PLANSIFTER,
      MachineType.PACKER,
      MachineType.SILO,
    ])
      expect(troubleAnchors(type)?.spill.radius, type).toBeGreaterThan(0.5);
  });
});

describe('the lamp on a board', () => {
  const corners = (lit: 'red' | 'amber' | 'green' | null, board: boolean) => {
    const g = createSignGlassGeometry(lit, board);
    whole(g, `${lit}`);
    const { position: p, color: c } = g.attributes;
    return Array.from({ length: p.count }, (_, i) => ({
      y: p.getY(i),
      light: c.getX(i) + c.getY(i) + c.getZ(i),
      solid: c.getW(i),
    }));
  };
  it('has a bright bulb and a glow that ends in nothing while lit, and neither while dark', () => {
    for (const colour of ['red', 'amber', 'green'] as const) {
      const lit = corners(colour, false);
      const { r, g, b } = LENS_PAINT[colour].on;
      expect(Math.max(...lit.map((v) => v.light))).toBeGreaterThan(5);
      expect(r + g + b).toBeLessThan(3);
      expect(Math.min(...lit.map((v) => v.solid))).toBe(0);
    }
    const dark = corners(null, false);
    expect(Math.max(...dark.map((v) => v.light))).toBeLessThan(3.5);
    expect(dark.every((v) => v.solid === 1)).toBe(true);
  });
  it('darkens the floor under a board whether it is lit or dark, and never the river', () => {
    const low = (lit: 'red' | null, board: boolean) =>
      corners(lit, board).filter((v) => v.y < -0.5);
    expect(low('red', false)).toEqual([]);
    for (const lit of ['red', null] as const) {
      const shade = low(lit, true);
      expect(shade.every((v) => v.light === 0)).toBe(true);
      expect(Math.max(...shade.map((v) => v.solid))).toBeGreaterThan(0.3);
      expect(shade.at(-1)!.solid).toBe(0);
    }
  });
});

describe('the board by an incident', () => {
  it('is a small thing that stands on its own feet, with a picture of its own', () => {
    const sizes = new Set<number>();
    for (const kind of kinds) {
      if (kind === 'severe_rain') continue;
      const g = createSignBoardGeometry(kind);
      const box = whole(g, kind);
      expect(box.min.y, kind).toBeGreaterThan(-0.03);
      expect(box.min.y, kind).toBeLessThan(0.02);
      expect(box.max.y, kind).toBeLessThan(BOARD.lampY + 0.05);
      expect(box.max.x - box.min.x, kind).toBeLessThan(0.7);
      expect(box.max.z - box.min.z, kind).toBeLessThan(0.6);
      expect(triangles(g), kind).toBeLessThan(3500);
      let print = 0;
      for (const v of g.attributes.position.array) print += v * v;
      sizes.add(Math.round(print * 1e4));
    }
    expect(sizes.size).toBe(kinds.length - 1);
  });

  const cases = kinds.flatMap((kind): [IncidentKind, string | null][] => {
    const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
    const units =
      kind === 'bearing_overheat'
        ? rollerMills
        : kind === 'dust_filter_pressure'
          ? sifters
          : kind === 'packaging_shortage'
            ? packers
            : null;
    return units ? units.map((unit) => [kind, unit.id]) : [[kind, null]];
  });

  it.each(cases)(
    '%s at %s stands in reach, out of the way out and off the machines',
    (kind, id) => {
      const [x, y, z] = signPlace(kind, id);
      const approach = incidentApproach(kind, id);
      if (approach) {
        const [sx, sz] = approach.path.at(-1)!;
        expect(Math.hypot(sx - x, sz - z)).toBeLessThan(3.5);
        expect(Math.hypot(sx - x, sz - z)).toBeGreaterThan(0.75);
      }
      for (const { route, zoneId } of STEP_FREE_EGRESS)
        for (let i = 1; i < route.length; i++) {
          const [[ax, az], [bx, bz]] = [route[i - 1], route[i]];
          const t = Math.min(
            1,
            Math.max(
              0,
              ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)
            )
          );
          const away = Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
          if (y < 2) expect(away, zoneId).toBeGreaterThan(0.95);
        }
      if (y > 2) return;
      for (const box of [...createMachineObstacles(0), ...createConveyorObstacles()])
        expect(
          x + 0.3 > box.minX && x - 0.3 < box.maxX && z + 0.22 > box.minZ && z - 0.22 < box.maxZ,
          box.id
        ).toBe(false);
      if (kind === 'bearing_overheat') {
        // Clear of a bank of three as well (B11), and of the spill in front of its middle machine.
        const mill = SITE_LAYOUT.machines.rollerMills.find((unit) => unit.id === id)!.position;
        expect(z - 0.22).toBeGreaterThan(mill[2] + MILL_BANK.casing.front);
        expect(mill[0] - 0.55 - 1.2).toBeGreaterThan(x + 0.2);
      }
    }
  );
});
