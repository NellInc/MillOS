import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { healSlivers } from './frontageRepairs';
import { buildMillFrontage, type FrontageLooks } from './MillFrontage';
import { ROOF_DECK_TOP, ROOF_HALF_CENTRE, ROOF_PITCH } from './roofDaylight';

const off: FrontageLooks = { whole: false, lifted: false, walls: false };

function shortNormals(g: THREE.BufferGeometry): number {
  const n = g.getAttribute('normal');
  let short = 0;
  // Written so that a NaN counts as broken too.
  for (let i = 0; i < n.count; i++)
    if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) >= 0.5)) short++;
  return short;
}

/** Edges that only one triangle has: none in a closed solid. */
function openEdges(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position');
  const key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
  const edges = new Map<string, number>();
  const count = (edge: string, by: number) => edges.set(edge, (edges.get(edge) ?? 0) + by);
  for (let i = 0; i < p.count; i += 3)
    for (let j = 0; j < 3; j++) {
      const [a, b] = [key(i + j), key(i + ((j + 1) % 3))];
      if (a < b) count(`${a}|${b}`, 1);
      else count(`${b}|${a}`, -1);
    }
  return [...edges.values()].filter(Boolean).length;
}

function area(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position');
  const t = new THREE.Triangle();
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    t.a.fromBufferAttribute(p, i);
    t.b.fromBufferAttribute(p, i + 1);
    t.c.fromBufferAttribute(p, i + 2);
    sum += t.getArea();
  }
  return sum;
}

describe('stepped gables with no broken triangles (A2gables)', () => {
  it('turns the slivers out of a stepped face and leaves it closed and the same size', () => {
    const steps = new THREE.Shape();
    steps.moveTo(-9.23, -0.49);
    for (let j = -5; j <= 5; j++) {
      const y = 0.645 + (5 - Math.abs(j)) * 0.783;
      steps.lineTo((j - 0.5) * 1.676, y);
      steps.lineTo((j + 0.5) * 1.676, y);
    }
    steps.lineTo(9.23, -0.49);
    steps.closePath();
    const build = () => new THREE.ExtrudeGeometry(steps, { depth: 0.635, bevelEnabled: false });
    expect(shortNormals(build())).toBeGreaterThan(0);
    const healed = healSlivers(build());
    expect(shortNormals(healed)).toBe(0);
    expect(openEdges(healed)).toBe(0);
    expect(area(healed)).toBeCloseTo(area(build()), 3);
    // Every face still looks outwards.
    const p = healed.getAttribute('position'),
      n = healed.getAttribute('normal');
    for (let i = 0; i < p.count; i++)
      if (Math.abs(n.getZ(i)) > 0.5) expect(Math.sign(n.getZ(i))).toBe(p.getZ(i) > 0.3 ? 1 : -1);
  });

  it.each([
    { ...off, whole: true },
    { whole: true, lifted: true, walls: false },
    { whole: true, lifted: true, walls: true },
  ])('finds no normal shorter than 0.5 anywhere in the frontage (%o)', (looks) => {
    const frontage = buildMillFrontage(undefined, looks);
    for (const g of [frontage.brick, frontage.trim, frontage.lamps]) {
      expect(shortNormals(g)).toBe(0);
      expect(g.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
  });
});

describe('brick that starts at the roof (A6)', () => {
  /** Points of the frontage inside the hall and under its ceiling, by sampling every triangle. */
  function hanging(looks: FrontageLooks): THREE.Vector3[] {
    const { bounds } = SITE_LAYOUT.factory;
    const found: THREE.Vector3[] = [];
    const [a, b, c, q] = Array.from({ length: 4 }, () => new THREE.Vector3());
    const { brick, trim, lamps } = buildMillFrontage(undefined, looks);
    for (const g of [brick, trim, lamps]) {
      const p = g.getAttribute('position');
      const count = g.index?.count ?? p.count;
      for (let i = 0; i < count; i += 3) {
        const at = (j: number) => g.index?.getX(i + j) ?? i + j;
        a.fromBufferAttribute(p, at(0));
        b.fromBufferAttribute(p, at(1));
        c.fromBufferAttribute(p, at(2));
        for (let u = 0; u <= 12; u++)
          for (let v = 0; u + v <= 12; v++) {
            q.set(0, 0, 0)
              .addScaledVector(a, u / 12)
              .addScaledVector(b, v / 12)
              .addScaledVector(c, 1 - (u + v) / 12);
            // Inside the wall's own thickness is the wall.
            if (Math.abs(q.x) > bounds.maxX - 0.3 || Math.abs(q.z) > bounds.maxZ - 0.3) continue;
            const ceiling =
              ROOF_DECK_TOP + (ROOF_HALF_CENTRE - Math.abs(q.x)) * Math.tan(ROOF_PITCH) - 0.36;
            if (q.y < ceiling - 0.005) found.push(q.clone());
          }
      }
    }
    return found;
  }

  it('leaves nothing of the gables or the clock tower under the ceiling', () => {
    expect(hanging(off).length).toBeGreaterThan(0);
    expect(hanging({ ...off, lifted: true })).toEqual([]);
  });

  it('keeps the front walls down to the eave, and every house standing in the deck', () => {
    const { brick } = buildMillFrontage(undefined, { ...off, lifted: true });
    const mesh = new THREE.Mesh(brick, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    const { bounds } = SITE_LAYOUT.factory;
    const hit = (from: THREE.Vector3, to: THREE.Vector3) => {
      ray.set(from, to.clone().sub(from).normalize());
      return ray.intersectObject(mesh)[0];
    };
    // From outside, just over the parapet: brick at every gable and the tower.
    for (const x of [-29.76, 29.76, 0])
      for (const y of [bounds.maxY + 0.1, bounds.maxY + 0.5])
        expect(
          hit(new THREE.Vector3(x, y, 60), new THREE.Vector3(x, y, 0))?.point.z
        ).toBeGreaterThan(bounds.maxZ);
    for (const z of [-20, 20])
      expect(
        hit(new THREE.Vector3(60, bounds.maxY + 0.1, z), new THREE.Vector3(0, bounds.maxY + 0.1, z))
          ?.point.x
      ).toBeGreaterThan(bounds.maxX);
    // No daylight between a house and the roof it stands on.
    const deck = (x: number) =>
      ROOF_DECK_TOP + (ROOF_HALF_CENTRE - Math.abs(x)) * Math.tan(ROOF_PITCH);
    for (const [x, z] of [
      [24, 45.5],
      [35, 45.5],
      [-24, -45.5],
      [36, 15],
      [-36, 25],
      [3, 45],
    ]) {
      const from = new THREE.Vector3(x, 10, z);
      const under = hit(from, new THREE.Vector3(x, 60, z));
      expect(under.point.y).toBeLessThan(deck(x) - 0.05);
      expect(under.point.y).toBeGreaterThan(deck(x) - 0.36);
    }
  });
});
