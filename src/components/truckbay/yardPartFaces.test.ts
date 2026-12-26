import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  hollowTrailerLining,
  hollowTrailerMatte,
  hollowTrailerMetal,
  hollowTrailerSkin,
  parkedTrailerMatte,
  parkedTrailerMetal,
} from './hollowTrailerParts';
import {
  yardDriverStandIn,
  yardTractorBody,
  yardTractorBoom,
  yardTractorFar,
  yardTractorLines,
  yardTractorPlate,
  yardTractorStowedLines,
  yardTractorWheel,
} from './yardTractorGeometry';

/**
 * The hollow trailer and the yard tractor are merged shapes, so two flush faces
 * of one body fight for depth where no scene sweep of single draws can see it.
 * Faces that look the same way, lie within 1.5 mm of one plane and overlap by
 * more than 1 cm2 in two colours are listed (`truckCoplanarFaces.test.ts` does
 * the same for the lorry's boxes).
 */
interface Face {
  readonly part: string;
  readonly tint: number;
  readonly n: THREE.Vector3;
  readonly at: number;
  readonly p: readonly THREE.Vector3[];
}
const facesOf = (part: string, geometry: THREE.BufferGeometry): Face[] => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position, color } = g.attributes;
  const faces: Face[] = [];
  for (let i = 0; i + 2 < position.count; i += 3) {
    const p = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, i + k)
    );
    const n = new THREE.Vector3()
      .subVectors(p[1], p[0])
      .cross(new THREE.Vector3().subVectors(p[2], p[0]));
    if (n.length() < 2e-5) continue;
    n.normalize();
    const tint = color ? color.getX(i) + color.getY(i) * 7 + color.getZ(i) * 31 : 0;
    faces.push({ part, tint, n, at: n.dot(p[0]), p });
  }
  return faces;
};
/** Square metres in which two triangles of one plane overlap. */
function overlap(a: Face, b: Face): number {
  const u = new THREE.Vector3(a.n.y, a.n.z, a.n.x).cross(a.n).normalize();
  const v = a.n.clone().cross(u);
  const flat = (f: Face) => {
    const q = f.p.map((c) => [c.dot(u), c.dot(v)]);
    const twice =
      (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
    return twice < 0 ? q.reverse() : q;
  };
  let out = flat(a);
  const by = flat(b);
  for (let i = 0; i < 3 && out.length; i += 1) {
    const [ax, ay] = by[i];
    const [bx, bb] = by[(i + 1) % 3];
    const side = ([x, y]: number[]) => (bx - ax) * (y - ay) - (bb - ay) * (x - ax);
    const before = out;
    out = [];
    before.forEach((now, k) => {
      const last = before[(k + before.length - 1) % before.length];
      const [s, r] = [side(now), side(last)];
      if (s >= 0 !== r >= 0) {
        const t = r / (r - s);
        out.push([last[0] + (now[0] - last[0]) * t, last[1] + (now[1] - last[1]) * t]);
      }
      if (s >= 0) out.push(now);
    });
  }
  let area = 0;
  out.forEach(([x, y], i) => {
    const [x2, y2] = out[(i + 1) % out.length];
    area += (x * y2 - x2 * y) / 2;
  });
  return area;
}
function fights(parts: Record<string, THREE.BufferGeometry>): string[] {
  const cells = new Map<string, Face[]>();
  const found = new Map<string, number>();
  const all = Object.entries(parts).flatMap(([part, g]) => facesOf(part, g));
  const key = (n: THREE.Vector3, at: number) =>
    `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)},${at}`;
  for (const face of all) {
    const cell = Math.floor(face.at / 0.0015);
    for (const near of [cell - 1, cell, cell + 1])
      for (const other of cells.get(key(face.n, near)) ?? []) {
        if (other.part === face.part && Math.abs(other.tint - face.tint) < 0.15) continue;
        if (Math.abs(other.at - face.at) >= 0.0015 || other.n.dot(face.n) < 0.9999) continue;
        const area = overlap(face, other);
        if (area < 1e-4) continue;
        const where = face.p[0].toArray().map((v) => v.toFixed(2));
        const name = `${other.part} / ${face.part} near ${where}, facing ${face.n
          .toArray()
          .map((v) => v.toFixed(1))}`;
        found.set(name, (found.get(name) ?? 0) + area * 1e4);
      }
    const own = key(face.n, cell);
    cells.set(own, [...(cells.get(own) ?? []), face]);
  }
  return [...found].map(([name, area]) => `${name}: ${area.toFixed(1)} cm2`);
}

describe('flush faces', () => {
  it('has none in a towed hollow trailer', () => {
    expect(
      fights({
        skin: hollowTrailerSkin(),
        metal: hollowTrailerMetal(),
        matte: hollowTrailerMatte(),
        lining: hollowTrailerLining(),
      })
    ).toEqual([]);
  });
  it('has none in a parked one', () => {
    expect(
      fights({
        skin: hollowTrailerSkin(),
        metal: parkedTrailerMetal(),
        matte: parkedTrailerMatte(),
        lining: hollowTrailerLining(),
      })
    ).toEqual([]);
  });
  it('has none in the yard tractor', () => {
    const { paint, matt } = yardTractorBody();
    expect(fights({ paint, matt })).toEqual([]);
    expect(fights({ wheel: yardTractorWheel() })).toEqual([]);
  });
});

describe('what the merged shapes cost', () => {
  it('stays inside what one draw may hold', () => {
    const { paint, matt, glass } = yardTractorBody();
    for (const g of [
      hollowTrailerSkin(),
      hollowTrailerMetal(),
      hollowTrailerMatte(),
      hollowTrailerLining(),
      parkedTrailerMetal(),
      parkedTrailerMatte(),
      paint,
      matt,
      glass,
      yardTractorWheel(),
      yardTractorBoom(),
      yardTractorFar(),
      yardTractorPlate(),
      yardTractorLines(),
      yardTractorStowedLines(),
      yardDriverStandIn(),
    ]) {
      expect(g.attributes.position.count).toBeLessThanOrEqual(32767);
      expect(g.index?.count ?? g.attributes.position.count).toBeLessThanOrEqual(24000);
      expect([...g.attributes.position.array].every(Number.isFinite)).toBe(true);
    }
  });
});
