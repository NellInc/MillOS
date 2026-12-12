import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createMillAnatomyGeometry,
  createSiloAccessGeometry,
  createSiloLadderGeometry,
  createSiloPlinthGeometry,
  createSiloStructureGeometry,
  MILL_ANATOMY_VARIANTS,
  MILL_GLASS_INLET,
  SILO_ACCESS_PAINT,
  SILO_PLINTH,
  SILO_ROOF_SLOPE,
  SILO_STIFFENER,
  siloStiffenerAngle,
} from './plantAnatomyGeometry';
import { MILL_GUARD_LIVERY, MACHINE_FINISH_GEOMETRY } from './machineFinishGeometry';
import {
  SILO_ACCESS_LAYOUT,
  PROCESS_MACHINE_INSTALL_SCALE,
  SITE_LAYOUT,
} from '../../constants/siteLayout';
import { SPOUT_PIPE_RADIUS } from '../flow/spoutRoutes';

const triangles = (geometry: THREE.BufferGeometry) =>
  (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

describe('silo anatomy', () => {
  it('sets every stiffener between the ladder, the hatch and the anchor chairs', () => {
    const ladder = Math.atan2(
      SILO_ACCESS_LAYOUT.ladderHalfWidth + 0.02,
      SILO_ACCESS_LAYOUT.ladderZ
    );
    const hatchHalf = SILO_ACCESS_LAYOUT.hatchSize[0] / 2 / SILO_ACCESS_LAYOUT.hatchRadius;
    const half = SILO_STIFFENER.innerHalfWidth / SILO_STIFFENER.innerRadius;
    for (let k = 0; k < SILO_STIFFENER.count; k++) {
      const angle = siloStiffenerAngle(k);
      const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
      expect(Math.abs(wrapped)).toBeGreaterThan(ladder + half);
      expect(Math.abs(wrapped - SILO_ACCESS_LAYOUT.hatchAngle)).toBeGreaterThan(hatchHalf + half);
      // Anchor chairs stand on whole sixteenths.
      const sixteenth = (angle / (Math.PI * 2)) * 16;
      expect(Math.abs(sixteenth - Math.round(sixteenth))).toBeCloseTo(0.5, 6);
    }
  });

  it('keeps the stiffeners inside the rings and seated in the corrugation', () => {
    const geometry = createSiloStructureGeometry();
    const position = geometry.getAttribute('position');
    let maxWallRadius = 0;
    let minWallRadius = Infinity;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y > SILO_STIFFENER.topY + 1e-6) continue;
      const r = Math.hypot(position.getX(i), position.getZ(i));
      maxWallRadius = Math.max(maxWallRadius, r);
      minWallRadius = Math.min(minWallRadius, r);
    }
    // Ring bands are 2.28 in the assembly frame; the corrugation's crest 2.25.
    expect(maxWallRadius).toBeLessThan(2.28);
    expect(minWallRadius).toBeLessThan(2.25);
    expect(geometry.groups).toHaveLength(0);
    expect(triangles(geometry)).toBeLessThan(2000);
    geometry.dispose();
  });

  it('lays the roof ribs on the cone, between eave and collar', () => {
    const geometry = createSiloStructureGeometry();
    const position = geometry.getAttribute('position');
    const [r0, y0] = SILO_ROOF_SLOPE.eave;
    const [r1, y1] = SILO_ROOF_SLOPE.peak;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y <= SILO_STIFFENER.topY + 1e-6) continue;
      const r = Math.hypot(position.getX(i), position.getZ(i));
      const cone = y0 + ((r0 - r) * (y1 - y0)) / (r0 - r1);
      // Within a rib's height of the true cone, and never inside the collar.
      expect(Math.abs(y - cone)).toBeLessThan(0.05);
      expect(r).toBeGreaterThan(r1);
    }
    geometry.dispose();
  });

  it('cages the ladder to the eave and keeps the roof ladder on the +Z line', () => {
    const geometry = createSiloAccessGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.z).toBeGreaterThan(0);
    expect(box.max.y).toBeLessThan(SILO_ROOF_SLOPE.peak[1] + 0.6);
    expect(box.min.y).toBeGreaterThan(1);
    expect(Math.abs(box.min.x)).toBeLessThan(0.4);
    geometry.dispose();
  });

  it('paints every access part, yellow cage and zinc ladders, for the vertex-coloured cage stock', () => {
    // `siloCage` is vertexColors: an unpainted part would draw black.
    for (const geometry of [createSiloAccessGeometry(), createSiloLadderGeometry()]) {
      const colour = geometry.getAttribute('color');
      expect(colour?.count).toBe(geometry.getAttribute('position').count);
      geometry.dispose();
    }
  });

  it('draws the wall ladder where the machine assembly drew its stiles and rungs', () => {
    const geometry = createSiloLadderGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const l = SILO_ACCESS_LAYOUT;
    expect(box.min.x).toBeCloseTo(-l.ladderHalfWidth - l.railWidth / 2, 6);
    expect(box.max.x).toBeCloseTo(l.ladderHalfWidth + l.railWidth / 2, 6);
    expect(box.min.y).toBeCloseTo(
      Math.min(l.railCentreY - l.railHeight / 2, l.firstRungY - l.rungHeight / 2),
      6
    );
    expect(box.max.y).toBeCloseTo(l.railCentreY + l.railHeight / 2, 6);
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(l.ladderZ, 6);
    const colour = new THREE.Color(SILO_ACCESS_PAINT.ladder);
    expect(geometry.getAttribute('color').getX(0)).toBeCloseTo(colour.r, 6);
    geometry.dispose();
  });

  it('leaves a joint between neighbouring footings and darkens them toward the drum', () => {
    const silos = SITE_LAYOUT.machines.silos;
    const pitch = Math.abs(silos[0].position[2] - silos[1].position[2]);
    const scale = 12 / 4.5; // installed silo diameter over the assembly frame's
    expect(SILO_PLINTH.outerRadius * scale * 2).toBeLessThan(pitch);
    // Above the 0.16 m process pad (2 x the frame's y), below the base flange top.
    expect(SILO_PLINTH.topY * 2).toBeGreaterThan(0.16);
    expect(SILO_PLINTH.topY).toBeLessThan(0.095);
    const geometry = createSiloPlinthGeometry();
    const position = geometry.getAttribute('position');
    const colour = geometry.getAttribute('color');
    let inner = 1;
    let outer = 0;
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i), position.getZ(i));
      if (r < 2.25) inner = Math.min(inner, colour.getX(i));
      if (r > SILO_PLINTH.outerRadius - 1e-6) outer = Math.max(outer, colour.getX(i));
    }
    expect(inner).toBeCloseTo(SILO_PLINTH.wallStain, 5);
    expect(outer).toBeCloseTo(1, 5);
    geometry.dispose();
  });
});

describe('roller mill anatomy', () => {
  it('builds four distinct, vertex-coloured service histories inside the mill envelope', () => {
    const counts = new Set<number>();
    for (let variant = 0; variant < MILL_ANATOMY_VARIANTS; variant++) {
      const geometry = createMillAnatomyGeometry(variant);
      expect(geometry.getAttribute('color')).toBeDefined();
      expect(geometry.groups).toHaveLength(0);
      const box = geometry.boundingBox!;
      expect(box.min.y).toBeGreaterThanOrEqual(0.4 - 1e-6);
      expect(box.max.y).toBeLessThan(MILL_GLASS_INLET.baseY + 0.8);
      expect(Math.abs(box.min.x)).toBeLessThan(3.8);
      expect(box.max.x).toBeLessThan(3.8);
      expect(box.max.z).toBeLessThan(3.25);
      expect(box.min.z).toBeGreaterThan(-3.25);
      expect(triangles(geometry)).toBeLessThan(3000);
      counts.add(geometry.getAttribute('position').count);
      geometry.dispose();
    }
    expect(counts.size).toBe(MILL_ANATOMY_VARIANTS);
  });

  it('makes the sight glass wider than the intake spout that drops through it', () => {
    const installed = MILL_GLASS_INLET.glassRadius * PROCESS_MACHINE_INSTALL_SCALE.rollerMill;
    expect(installed).toBeGreaterThan(SPOUT_PIPE_RADIUS);
  });

  it('paints the guard in two tones without changing its triangles or index', () => {
    const guard = MACHINE_FINISH_GEOMETRY.millGuard;
    expect(guard.index).not.toBeNull();
    const colour = guard.getAttribute('color');
    expect(colour.count).toBe(guard.getAttribute('position').count);
    const seen = new Set<string>();
    for (let i = 0; i < colour.count; i++) {
      seen.add(
        `${colour.getX(i).toFixed(3)},${colour.getY(i).toFixed(3)},${colour.getZ(i).toFixed(3)}`
      );
    }
    const expected = Object.values(MILL_GUARD_LIVERY).map((hex) => {
      const c = new THREE.Color(hex);
      return `${c.r.toFixed(3)},${c.g.toFixed(3)},${c.b.toFixed(3)}`;
    });
    expect([...seen].sort()).toEqual([...new Set(expected)].sort());
  });
});
