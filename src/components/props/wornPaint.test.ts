import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { paintRibbon, weatherGeometry, wornBox } from './wornPaint';

const luma = (g: THREE.BufferGeometry, i: number) => {
  const c = g.getAttribute('color');
  return c.getX(i) + c.getY(i) + c.getZ(i);
};

describe('worn paint', () => {
  const box = wornBox([0.6, 1.2, 0.4], { colour: '#3b5640', chamfer: 0.02, chips: 0.4, seed: 3 });

  it('builds a closed, outward-facing chamfered box inside its size', () => {
    box.computeBoundingBox();
    const b = box.boundingBox!;
    expect(b.max.x).toBeCloseTo(0.3, 5);
    expect(b.max.y).toBeCloseTo(0.6, 5);
    expect(b.min.z).toBeCloseTo(-0.2, 5);
    const p = box.getAttribute('position');
    const n = box.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const dot = p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i);
      expect(dot).toBeGreaterThan(0);
    }
    expect(box.getAttribute('uv').count).toBe(p.count);
  });

  it('chips some edge pieces and darkens the foot', () => {
    const p = box.getAttribute('position');
    const n = box.getAttribute('normal');
    let worn = 0;
    let lowest = Infinity;
    let highest = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const axial = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))) > 0.99;
      if (!axial && luma(box, i) > 0.4) worn += 1;
      if (axial && Math.abs(n.getY(i)) < 0.5) {
        if (p.getY(i) < -0.57) lowest = Math.min(lowest, luma(box, i));
        if (p.getY(i) > 0.5) highest = Math.max(highest, luma(box, i));
      }
    }
    expect(worn).toBeGreaterThan(0);
    expect(lowest).toBeLessThan(highest);
  });

  it('is deterministic', () => {
    const again = wornBox([0.6, 1.2, 0.4], {
      colour: '#3b5640',
      chamfer: 0.02,
      chips: 0.4,
      seed: 3,
    });
    expect(Array.from(again.getAttribute('color').array)).toEqual(
      Array.from(box.getAttribute('color').array)
    );
  });

  it('weathers any geometry with a dirt band from its ground', () => {
    const post = weatherGeometry(
      new THREE.CylinderGeometry(0.1, 0.1, 1, 12, 8).translate(0, 0.5, 0),
      {
        colour: '#d6a51f',
        chips: 0.2,
      }
    );
    const p = post.getAttribute('position');
    expect(post.index).toBeNull();
    let foot = Infinity;
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0.01) foot = Math.min(foot, luma(post, i));
      if (p.getY(i) > 0.99) top = Math.max(top, luma(post, i));
    }
    expect(foot).toBeLessThan(top);
  });

  it('lays a ground ribbon face up whichever way it runs', () => {
    const runs: (readonly [number, number])[][] = [
      [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
      [
        [0, 2],
        [0, 1],
        [0, 0],
      ],
      [
        [0, 0],
        [1, 0.5],
        [2, 2],
      ],
      [
        [2, 0],
        [1, 0],
        [0, 0],
      ],
    ];
    for (const points of runs) {
      const g = paintRibbon(points, 0.2, '#ffffff', () => 1).toNonIndexed();
      const p = g.getAttribute('position');
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, i + 1).sub(a);
        c.fromBufferAttribute(p, i + 2).sub(a);
        expect(b.cross(c).y).toBeGreaterThan(0);
      }
    }
  });

  it('chips a weathered post in soft blots at its rims, never per face', () => {
    const post = weatherGeometry(
      new THREE.CylinderGeometry(0.11, 0.11, 1.06, 18, 10).translate(0, 0.53, 0),
      { colour: '#d6a51f', wear: '#4f4b45', chips: 0.16, grime: 0.5, grimeHeight: 0.32, seed: 4 }
    );
    const p = post.getAttribute('position');
    const c = post.getAttribute('color');
    const seen = new Map<string, number>();
    const rim = new Set<string>();
    const mid = new Set<string>();
    const rimAll = new Set<string>();
    const midAll = new Set<string>();
    const paint = new THREE.Color('#d6a51f');
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(',');
      const r = c.getX(i);
      // Every copy of one vertex carries one colour, so no chip has a face's shape.
      if (seen.has(key)) expect(seen.get(key)).toBeCloseTo(r, 5);
      seen.set(key, r);
      // Above the dirt band, so only chips darken the paint.
      if (p.getY(i) < 0.4) continue;
      const atRim = p.getY(i) > 0.97;
      (atRim ? rimAll : midAll).add(key);
      if (r < paint.r * 0.9) (atRim ? rim : mid).add(key);
    }
    // Per vertex position, chips are far denser at the rim than between.
    expect(rim.size / rimAll.size).toBeGreaterThan((mid.size / midAll.size) * 2);
  });
});
