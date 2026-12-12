import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  TRUCK_CAB_BODY,
  TRUCK_CAB_SIDE_GLASS,
  TRUCK_DOOR,
  TRUCK_ROOF_DEFLECTOR,
  createTruckCabBodyGeometry,
  createTruckCabFrontModuleGeometry,
  createTruckCabShellGeometry,
  createTruckCabTrimGeometry,
  createTruckRoofDeflectorGeometry,
  createTruckSideGlassGeometry,
  createTruckWindscreenGeometry,
  truckCabFrontZ,
  truckCabSideX,
} from './truckCabBody';

/** Every face's normal points away from a point inside the body. */
function facesOutward(geometry: THREE.BufferGeometry, inside: THREE.Vector3): number {
  const pos = geometry.getAttribute('position');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  let inward = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-12) continue;
    const centre = a.clone().add(b).add(c).divideScalar(3);
    if (n.dot(centre.sub(inside)) < 0) inward += 1;
  }
  return inward;
}

describe('lofted cab body', () => {
  it('winds every face of the shell, the front module and the deflector outward', () => {
    // The body draw is the shell plus the front module (2026-12-11), so each is
    // checked about a point inside itself.
    const shell = createTruckCabShellGeometry();
    const front = createTruckCabFrontModuleGeometry();
    const deflector = createTruckRoofDeflectorGeometry();
    expect(facesOutward(shell, new THREE.Vector3(0, 2, 3))).toBe(0);
    expect(facesOutward(front, new THREE.Vector3(0, 0.9, 4.6))).toBe(0);
    expect(facesOutward(deflector, new THREE.Vector3(0, 4.1, 2))).toBe(0);
  });

  it('stands the shell on the cab floor, with the steer tyre clear below it', () => {
    // Lofted down to the road, the shell walled in the steer tyre's top half
    // and the tractor read as a block on wheels. The tyre top is 1.10.
    expect(TRUCK_CAB_BODY[0].y).toBeGreaterThan(1.1);
    const front = createTruckCabFrontModuleGeometry().boundingBox!;
    // The front module stays ahead of the steer tyre (axle z 3.7, radius 0.52).
    expect(front.min.z).toBeGreaterThan(3.7 + 0.52 + 0.05);
    expect(front.max.y).toBeGreaterThan(TRUCK_CAB_BODY[0].y);
    expect(front.max.x).toBeLessThan(TRUCK_CAB_BODY[0].halfWidth);
  });

  it('keeps the old footprint and leaves the grille, lamps and bumper proud of the front', () => {
    const box = createTruckCabBodyGeometry().boundingBox!;
    expect(box.min.x).toBeCloseTo(-1.275, 3);
    expect(box.max.x).toBeCloseTo(1.275, 3);
    expect(box.min.z).toBeCloseTo(1.4, 3);
    expect(box.min.y).toBeCloseTo(0.475, 3);
    for (let y = 0.5; y <= 1.6; y += 0.1)
      for (const x of [0, 0.5, 0.9]) expect(truckCabFrontZ(x, y)).toBeLessThanOrEqual(4.91);
  });

  it('rakes the windscreen back and rolls the roof over into a deflector at trailer height', () => {
    expect(truckCabFrontZ(0, 3.2)).toBeLessThan(truckCabFrontZ(0, 1.98) - 0.15);
    const top = TRUCK_ROOF_DEFLECTOR[TRUCK_ROOF_DEFLECTOR.length - 1];
    expect(top.y).toBeGreaterThan(4.4);
    expect(top.y).toBeLessThanOrEqual(4.575);
    for (let i = 1; i < TRUCK_ROOF_DEFLECTOR.length; i++)
      expect(TRUCK_ROOF_DEFLECTOR[i].front).toBeLessThan(TRUCK_ROOF_DEFLECTOR[i - 1].front);
    // The deflector starts inside the cab roof, so no gap shows between them.
    expect(TRUCK_ROOF_DEFLECTOR[0].y).toBeLessThan(TRUCK_CAB_BODY[TRUCK_CAB_BODY.length - 1].y);
  });

  it('rounds both front corners back to the sides', () => {
    // Up to the roof's roll-over, where the slice itself narrows.
    for (const s of TRUCK_CAB_BODY.filter(({ y }) => y < 3.6))
      expect(s.frontRadius).toBeGreaterThanOrEqual(0.2);
  });

  it('seats the side glass just off the shell, inside the door', () => {
    const g = TRUCK_CAB_SIDE_GLASS;
    for (const y of g.y) {
      const gap = g.x - g.thickness / 2 - truckCabSideX(y);
      expect(gap).toBeGreaterThan(0.002);
      expect(gap).toBeLessThan(0.03);
    }
    expect(TRUCK_DOOR.back).toBeLessThan(g.z[0] - 0.05);
    expect(TRUCK_DOOR.front).toBeGreaterThan(g.z[1] + 0.035);
    expect(TRUCK_DOOR.top).toBeGreaterThan(g.y[1] + 0.035);
  });

  it('keeps the built side panes at one gap off the tapering shell', () => {
    // A flat pane set off at mid height stood up to 7 mm proud at its top.
    const pos = createTruckSideGlassGeometry().getAttribute('position');
    const gap = TRUCK_CAB_SIDE_GLASS.x - TRUCK_CAB_SIDE_GLASS.thickness / 2;
    const mid = (TRUCK_CAB_SIDE_GLASS.y[0] + TRUCK_CAB_SIDE_GLASS.y[1]) / 2;
    const inner = gap - truckCabSideX(mid);
    for (let i = 0; i < pos.count; i++) {
      const off = Math.abs(pos.getX(i)) - truckCabSideX(pos.getY(i));
      expect(off).toBeGreaterThan(inner - 1e-4);
      expect(off).toBeLessThan(inner + TRUCK_CAB_SIDE_GLASS.thickness + 1e-4);
    }
  });

  it('builds the screen and trim without stray attributes', () => {
    for (const g of [createTruckWindscreenGeometry(), createTruckCabTrimGeometry()]) {
      expect(Object.keys(g.attributes).sort()).toEqual(['normal', 'position']);
      expect(g.boundingSphere!.radius).toBeGreaterThan(0.5);
    }
  });
});
