// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import {
  COMMUNITY_BUS_LAYOUT as L,
  COMMUNITY_TRANSIT_GEOMETRY as G,
  communityDoorPositions,
  setCommunityBusLampLevel,
  COMMUNITY_BICYCLE_LAYOUT as B,
  COMMUNITY_BICYCLE_GEOMETRY as BG,
  communityBicyclePedals,
} from './CommunityTransit';

function ray(
  geometry: THREE.BufferGeometry,
  origin: readonly [number, number, number],
  direction: readonly [number, number, number]
) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const hits = new THREE.Raycaster(
    new THREE.Vector3(...origin),
    new THREE.Vector3(...direction)
  ).intersectObject(mesh);
  mesh.material.dispose();
  return hits;
}

describe('authored village transit geometry', () => {
  it('has finite merged parts within the small transit triangle budget', () => {
    let triangles = 0;
    for (const geometry of Object.values(G)) {
      for (const name of ['position', 'normal', 'color']) {
        expect(geometry.getAttribute(name).count).toBe(geometry.getAttribute('position').count);
        expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite)).toBe(true);
      }
      expect(Number.isFinite(geometry.boundingSphere?.radius)).toBe(true);
      triangles += geometry.getAttribute('position').count / 3;
    }
    expect(triangles).toBeLessThan(5500);
  });
  it('closes the single-sided saloon around passengers while leaving the windscreens clear', () => {
    // A double-sided ray hits the back of the exterior paint and conceals the hole.
    const body = new THREE.Mesh(G.bus, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
    const sight = new THREE.Raycaster();
    try {
      for (const end of [-1, 1]) {
        sight.ray.direction.set(0, 0, end);
        for (const x of [-0.94, -0.38, 0, 0.42, 0.94])
          for (const y of [0.63, 1.32, 1.5, 2.49, 2.65]) {
            sight.ray.origin.set(x, y, end * 3.4);
            const hit = sight.intersectObject(body)[0];
            expect(hit?.distance).toBeGreaterThan(0.25);
            expect(hit.distance).toBeLessThan(0.61);
          }
        sight.ray.origin.set(0.45, 1.81, end * 3.4);
        sight.far = 0.51;
        expect(sight.intersectObject(body)).toHaveLength(0);
        sight.far = Infinity;
        for (const z of [-2.45, 1]) {
          sight.ray.origin.set(end * 0.94, 0.95, z);
          sight.ray.direction.set(0, -1, 0);
          const top = sight.intersectObject(body)[0];
          expect(top?.point.y).toBeGreaterThan(2 * L.wheelRadius);
          expect(top.point.y).toBeLessThan(0.95);
        }
      }
    } finally {
      body.material.dispose();
    }
  });
  it('seats both valley prints on the rear headbox, the right way up and round', () => {
    for (const side of [-1, 1]) {
      const origin = [0, 2.565, side === 1 ? -3.4 : -4.5] as const;
      const direction = [0, 0, -side] as const;
      const print = ray(G.transfers, origin, direction)[0];
      const panel = ray(G.bus, origin, direction)[0];
      expect(print.face!.normal.z).toBe(side);
      expect(panel.distance - print.distance).toBeCloseTo(0.002, 4);
      const corner = ray(G.transfers, [side * 0.64, 2.65, origin[2]], direction)[0];
      expect(corner.uv!.x).toBeGreaterThan(print.uv!.x);
      expect(corner.uv!.y).toBeGreaterThan(print.uv!.y);
      expect(corner.uv!.y).toBeLessThan(1 / 3);
    }
  });
  it('encloses both pairs of turning wheels right around the crowns, inside the painted arch', () => {
    for (const side of [-1, 1])
      for (const z of [1, -2.45]) {
        for (const x of [0.923, 1.076])
          for (let k = 2; k <= 10; k++) {
            const a = (k * Math.PI) / 12;
            const contact = ray(
              G.bus,
              [side * x, L.wheelRadius, z],
              [0, Math.sin(a), Math.cos(a)]
            )[0];
            expect(
              contact?.distance,
              `wheel well at ${side * x}, ${z}: ${k * 15} degrees`
            ).toBeGreaterThan(L.wheelRadius + 0.008);
            expect(contact.distance).toBeLessThan(0.467);
          }
      }
  });
  it('separates light and contact from the wheelchair lift and casts each patch upwards', () => {
    for (const g of [G.contact, G.roadBeams]) {
      const n = g.getAttribute('normal'),
        col = g.getAttribute('color');
      expect(col.itemSize).toBe(4);
      for (let i = 0; i < n.count; i++) {
        expect(n.getY(i)).toBeCloseTo(1);
        expect(col.getW(i)).toBeGreaterThan(0);
        expect(col.getW(i)).toBeLessThanOrEqual(1);
      }
    }
    for (const side of [-1, 1]) {
      for (const z of [1, -2.45])
        expect(ray(G.contact, [side * 0.995, 2, z], [0, -1, 0]).length).toBeGreaterThanOrEqual(3);
      expect(ray(G.roadBeams, [side * 0.7, 2, 7], [0, -1, 0]).length).toBeGreaterThan(0);
    }
    expect(G.transfers.boundingBox!.max.z).toBeLessThan(1.8);
  });
  it('fastens the woven faces to all eight backrests and keeps the pattern off the frame', () => {
    const p = G.bus.getAttribute('position'),
      uv = G.bus.getAttribute('uv');
    let woven = 0,
      exposed = 0,
      mixed = 0;
    for (let i = 0; i < p.count; i += 3) {
      let corners = 0;
      for (let j = i; j < i + 3; j++) {
        if (uv.getX(j) >= -1) continue;
        if (Math.abs(p.getX(j)) > 0.98 || p.getY(j) < 0.94 || p.getY(j) > 1.71) exposed++;
        corners++;
      }
      if (corners > 0 && corners < 3) mixed++;
      woven += corners;
    }
    expect({ exposed, mixed, woven }).toEqual({ exposed: 0, mixed: 0, woven: 8 * (44 + 2) * 3 });
    for (const z of [-2.6, -1.3, 0, 1.2])
      for (const side of [-1, 1])
        for (const u of [-0.13, 0.073]) {
          const [cloth, panel] = ray(G.bus, [side * 0.65 + u, 1.391, z], [0, 0, -1]);
          const gap = panel.distance - cloth.distance;
          expect(gap).toBeGreaterThan(0);
          expect(gap).toBeLessThan(0.003);
          expect(cloth.uv!.x).toBeCloseTo(u - 2, 5);
          expect(panel.uv!.x).toBeGreaterThanOrEqual(0);
          const squab = ray(G.bus, [side * 0.65 + u, 1.6, z], [0, -1, 0])[0];
          expect(squab.uv!.x).toBeCloseTo(u - 2, 5);
        }
  });
  it('has a continuous lift well and supports both wheels at road level', () => {
    for (const x of [-1.06, -0.7, -0.35, 0.22])
      for (const z of [2.05, 2.75]) {
        expect(ray(G.bus, [x, 2, z], [0, -1, 0])).toHaveLength(0);
        expect(ray(G.lift, [x, 2, z], [0, -1, 0])[0].point.y).toBeCloseTo(0, 2);
      }
  });
  it('carries an inside passenger through the whole stroke without a step in the boot sweep', () => {
    for (const x of [0.51, 0.67, 0.82, 0.94])
      for (const z of [1.92, 2.1, 2.4, 2.72, 2.88]) {
        expect(ray(G.bus, [x, 2, z], [0, -1, 0])).toHaveLength(0);
        expect(ray(G.lift, [x, 2, z], [0, -1, 0])[0].point.y).toBeCloseTo(0, 2);
      }
    expect(ray(G.bus, [1.02, 0.85, 2.4], [0, -1, 0])[0].point.y).toBeCloseTo(0.58, 5);
  });
  it('fits the eight-metre bus envelope with a three-metre roof', () => {
    const size = G.bus.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(L.width, 5);
    expect(size.z).toBeGreaterThanOrEqual(L.length);
    expect(size.z).toBeLessThan(L.length + 0.04); // Small front/rear lamp faces.
    expect(G.bus.boundingBox!.max.y).toBeCloseTo(L.height, 5);
  });
  it('leaves a physical nearside doorway through the shell and glazing', () => {
    for (const height of [0.85, 1.2, 1.8, 2.4]) {
      for (const z of [1.9, 2.4, 2.9]) {
        const hits = ray(G.bus, [-2, height, z], [1, 0, 0]);
        expect(hits.every((h) => h.point.x >= 0)).toBe(true);
        const panes = ray(G.windows, [-2, height, z], [1, 0, 0]);
        expect(panes.every((h) => h.point.x >= 0)).toBe(true);
      }
    }
  });
  it('seats front and rear optics proud of their casings without enlarging the bus envelope', () => {
    for (const x of [-0.7, 0.7]) {
      const lens = ray(G.headlamps, [x, 0.97, 5], [0, 0, -1])[0].point.z;
      const casing = ray(G.bus, [x, 0.97, 5], [0, 0, -1])[0].point.z;
      expect(lens).toBeGreaterThan(casing + 0.005);
      expect(lens).toBeLessThan(4.02);
    }
    for (const x of [-0.85, 0.85]) {
      const lens = ray(G.rearLamps, [x, 1.07, -5], [0, 0, 1])[0].point.z;
      const casing = ray(G.bus, [x, 1.07, -5], [0, 0, 1])[0].point.z;
      expect(lens).toBeLessThan(casing - 0.005);
      expect(lens).toBeGreaterThan(-4.02);
    }
    for (const z of [-2.6, -1.3, 0, 1.2]) {
      for (const x of [-0.65, 0.65])
        expect(ray(G.bus, [x, 2.3, z], [0, -1, 0])[0].point.y).toBeGreaterThan(1.05);
      expect(ray(G.bus, [0, 2, z], [0, -1, 0])[0].point.y).toBeCloseTo(0.58, 5);
    }
    const source = readFileSync('src/components/scenery/CommunityTransit.tsx', 'utf8');
    expect(source).toContain('setCommunityBusLampLevel(EXTERIOR_LAMP_LEVEL.value)');
    expect(source).toContain('depthWrite: false');
    expect(source).toContain('roof.quadraticCurveTo');
    for (const level of [0, 0.42, 1, -1, 2, NaN])
      expect(() => setCommunityBusLampLevel(level)).not.toThrow();
    setCommunityBusLampLevel(0);
  });
  it('frames genuinely clear door glass and keeps both surfaces inside each leaf', () => {
    for (const y of [1.65, 2.05, 2.5]) {
      expect(ray(G.door, [-1, y, 0], [1, 0, 0])).toHaveLength(0);
      expect(ray(G.doorGlass, [-1, y, 0], [1, 0, 0]).length).toBeGreaterThan(0);
    }
    expect(ray(G.door, [-1, 2.05, 0.265], [1, 0, 0]).length).toBeGreaterThan(0);
    expect(ray(G.door, [-1, 1.02, 0], [1, 0, 0]).length).toBeGreaterThan(0);
    for (const axis of ['y', 'z'] as const) {
      expect(G.doorGlass.boundingBox!.min[axis]).toBeGreaterThanOrEqual(
        G.door.boundingBox!.min[axis]
      );
      expect(G.doorGlass.boundingBox!.max[axis]).toBeLessThanOrEqual(G.door.boundingBox!.max[axis]);
    }
  });
  it('has rounded upholstery, accessible grab rails and ceiling optics above the aisle', () => {
    const p = G.bus.getAttribute('position'),
      n = G.bus.getAttribute('normal');
    let curved = 0;
    for (let i = 0; i < p.count; i++)
      if (
        p.getY(i) > 0.96 &&
        p.getY(i) < 1.1 &&
        Math.abs(n.getY(i)) > 0.05 &&
        Math.abs(n.getY(i)) < 0.95
      )
        curved++;
    expect(curved).toBeGreaterThan(100);
    for (const z of [-2.6, -1.3, 0, 1.2]) {
      for (const x of [-0.65, 0.65])
        expect(ray(G.bus, [x, 2.5, z - 0.4], [0, -1, 0])[0].point.y).toBeCloseTo(1.8075, 5);
      expect(ray(G.bus, [0, 2.5, z], [0, -1, 0])[0].point.y).toBeCloseTo(0.58, 5);
    }
    for (const z of [-2.4, -0.7, 1]) {
      const ceiling = ray(G.headlamps, [0, 1.8, z], [0, 1, 0])[0].point.y;
      expect(ceiling).toBeCloseTo(2.6775, 5);
      expect(ceiling).toBeLessThan(ray(G.bus, [0, 1.8, z], [0, 1, 0])[0].point.y);
    }
  });
  it('runs the sliding doors clear of the raised platform, jambs and side trim', () => {
    // Every point on the stroke has the same transverse clearance.
    const inside =
      L.doorTrackX + Math.max(G.door.boundingBox!.max.x, G.doorGlass.boundingBox!.max.x);
    for (const fixed of [G.bus, G.lift, G.transfers, G.windows])
      expect(fixed.boundingBox!.min.x - inside).toBeGreaterThan(0.0015);
    const [rear, front] = communityDoorPositions(0);
    const leaf = G.door.boundingBox!;
    expect(rear + leaf.max.z).toBeCloseTo(front - leaf.max.z, 5);
    expect(rear + leaf.min.z).toBeLessThan(1.77);
    expect(front - leaf.min.z).toBeGreaterThan(3.03);
  });
  it('the physical sliding leaves close at the seam and clear the opening when open', () => {
    expect(communityDoorPositions(0)).toEqual([2.1, 2.7]);
    const [rear, front] = communityDoorPositions(1);
    expect(rear + G.door.boundingBox!.max.z).toBeLessThan(1.8);
    expect(front + G.door.boundingBox!.min.z).toBeGreaterThan(3);
    expect(communityDoorPositions(-1)).toEqual(communityDoorPositions(0));
    expect(communityDoorPositions(Infinity)).toEqual(communityDoorPositions(0));
    expect(communityDoorPositions(5)).toEqual(communityDoorPositions(1));
  });
  it('puts the rotated doorway beside the designated east boarding kerb', () => {
    const position = new THREE.Vector3(...L.doorway)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
      .add(new THREE.Vector3(23, 0, 140));
    expect(position.x).toBeCloseTo(24.1, 5);
    expect(position.z).toBeCloseTo(137.6, 5);
  });
  it('grounds both wheel sizes and keeps cart sacks above its timber deck', () => {
    expect(G.busWheel.boundingBox!.min.y + L.wheelRadius).toBeCloseTo(0, 5);
    expect(G.cartWheel.boundingBox!.min.y + 0.27).toBeCloseTo(0, 5);
    expect(G.sacks.boundingBox!.min.y).toBeGreaterThan(0.46);
    expect(G.sacks.boundingBox!.max.x).toBeLessThan(0.4);
    expect(G.sacks.boundingBox!.min.x).toBeGreaterThan(-0.4);
  });
  it('seats each visible stitch into the actual faceted sack surface', () => {
    const cloth = new THREE.IcosahedronGeometry(1, 0)
      .scale(0.18, 0.25, 0.19)
      .translate(0.19, 0.68, 0.2);
    for (const y of [0.59, 0.64, 0.69, 0.74]) {
      const origin = [0.295, y, 0.6] as const;
      const base = ray(cloth, origin, [0, 0, -1])[0].point.z;
      const thread = ray(G.sacks, origin, [0, 0, -1])[0].point.z;
      expect(thread - base).toBeGreaterThan(0.002);
      expect(thread - base).toBeLessThan(0.01);
    }
    cloth.dispose();
  });
  it('raises the cart grips to the standing courier palms', () => {
    for (const x of [-0.32, 0.32])
      expect(ray(G.cart, [x, 2, -1.2], [0, -1, 0])[0]?.point.y).toBeCloseTo(1.085, 5);
  });
  it('reads mutable poses in the render loop without introducing drivers or lights', () => {
    const source = readFileSync('src/components/scenery/CommunityTransit.tsx', 'utf8');
    expect(source).toContain('root.current.position.set(pose.x, 0, pose.z)');
    expect(source).toContain('load.current.visible = pose.loaded');
    expect(source).toContain('THREE.MathUtils.damp');
    expect(source).toContain('42 MILL &amp; VILLAGE');
    expect(source).not.toMatch(/<(?:pointLight|spotLight|directionalLight|WorkerModel)/);
    expect(source.match(/noStaticBatch: true/g)).toHaveLength(3);
  });
  it('keeps the moving bus, handcart and bicycle out of the baked civic lamp shadows', () => {
    // exportCivicOccluders bakes every castShadow mesh not under a `dynamic` ancestor. With
    // reduced motion the bicycle waits at a stop inside the civic square, and was exported.
    const source = readFileSync('src/components/scenery/CommunityTransit.tsx', 'utf8');
    const roots = [
      ...source.matchAll(/name="(community-[a-z-]+)"\s+[^>]*?userData=\{\{([^}]*)\}\}/g),
    ];
    expect(roots.map((m) => m[1])).toEqual([
      'community-autonomous-village-bus',
      'community-flour-handcart',
      'community-upright-bicycle',
    ]);
    for (const [, , userData] of roots) expect(userData).toContain('dynamic: true');
  });
});

describe('upright village bicycle', () => {
  it('uses four compact finite merged parts and grounded spoked wheels', () => {
    let triangles = 0;
    for (const geometry of Object.values(BG)) {
      expect(Array.from(geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);
      expect(geometry.getAttribute('normal').count).toBe(geometry.getAttribute('position').count);
      expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
      triangles += geometry.getAttribute('position').count / 3;
    }
    expect(triangles).toBeLessThan(2500);
    expect(BG.wheel.boundingBox!.min.y + B.wheelRadius).toBeCloseTo(0, 5);
    expect(BG.wheel.boundingBox!.max.y).toBeCloseTo(0.34, 5);
  });
  it('physically meets the separately posed rider saddle and grip anchors', () => {
    expect(B.saddle).toEqual([0, 0.86, -0.1]);
    expect(ray(BG.frame, [0, 2, -0.1], [0, -1, 0])[0]?.point.y).toBeCloseTo(0.86, 5);
    for (const grip of B.grips) {
      expect(ray(BG.frame, [grip[0], 2, grip[2]], [0, -1, 0])[0]?.point.y).toBeCloseTo(
        grip[1] + 0.02,
        5
      );
    }
  });
  it('keeps both pedals opposite on the same .15m crank, above the ground', () => {
    for (const phase of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, 4.5]) {
      const [right, left] = communityBicyclePedals(phase);
      expect(right[0]).toBe(0.16);
      expect(left[0]).toBe(-0.16);
      expect((right[1] + left[1]) / 2).toBeCloseTo(B.pedalAxle[1], 6);
      expect((right[2] + left[2]) / 2).toBeCloseTo(B.pedalAxle[2], 6);
      expect(Math.hypot(right[1] - 0.36, right[2] - 0.04)).toBeCloseTo(B.crankRadius, 6);
      expect(Math.min(right[1], left[1]) + BG.pedal.boundingBox!.min.y).toBeGreaterThan(0.19);
    }
    expect(communityBicyclePedals(Infinity)).toEqual(communityBicyclePedals(0));
    expect(communityBicyclePedals(NaN)).toEqual(communityBicyclePedals(0));
  });
  it('uses the same phase for pedal targets and the actual rotating crank instances', () => {
    const source = readFileSync('src/components/scenery/CommunityTransit.tsx', 'utf8');
    expect(source).toContain('const targets = communityBicyclePedals(phase)');
    expect(source).toContain('phase + index * Math.PI');
    expect(source).toContain('name="community-upright-bicycle"');
  });
});
