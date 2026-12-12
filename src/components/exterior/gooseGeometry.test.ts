import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import {
  CANAL_GEESE,
  GOOSE_COLOURS,
  GOOSE_HIT_BOX,
  LAKE_GEESE,
  addWhiteGoose,
  createWhiteGooseParts,
} from './gooseGeometry';

const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** Signed volume by the divergence theorem: positive when faces wind outward. */
function signedVolume(g: THREE.BufferGeometry) {
  const plain = g.index ? g.toNonIndexed() : g;
  const p = plain.getAttribute('position');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let volume = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    volume += a.dot(b.clone().cross(c)) / 6;
  }
  return volume;
}

describe('white goose geometry', () => {
  const parts = createWhiteGooseParts();
  const bounds = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    bounds.union(part.geometry.boundingBox!);
  }

  it('reads as a goose: upright head about 0.66 m up, raised tail, riding the water', () => {
    expect(bounds.max.y).toBeGreaterThan(0.65);
    expect(bounds.max.y).toBeLessThan(0.78);
    // Keel only just under the surface; the bill points forward (+z).
    expect(bounds.min.y).toBeGreaterThan(-0.08);
    expect(bounds.max.z).toBeGreaterThan(0.54);
    const hull = parts[0].geometry;
    const p = hull.getAttribute('position');
    let tailTipY = -Infinity;
    let tailTipZ = Infinity;
    for (let i = 0; i < p.count; i += 1) {
      if (p.getZ(i) < tailTipZ) {
        tailTipZ = p.getZ(i);
        tailTipY = p.getY(i);
      }
    }
    expect(tailTipY).toBeGreaterThan(0.2);
  });

  it('every part shares the merge attribute set and has finite normals', () => {
    for (const { geometry } of parts) {
      expect(Object.keys(geometry.attributes).sort()).toEqual(['normal', 'position', 'uv']);
      const n = geometry.getAttribute('normal');
      for (let i = 0; i < n.count; i += 1) {
        expect(Number.isFinite(n.getX(i) + n.getY(i) + n.getZ(i))).toBe(true);
      }
    }
  });

  it('winds hull, neck, head and bill outward', () => {
    const closed = parts.filter(
      (part, index) =>
        index < 3 || part.colour === GOOSE_COLOURS.bill || part.colour === GOOSE_COLOURS.nail
    );
    for (const { geometry } of closed) expect(signedVolume(geometry)).toBeGreaterThan(0);
  });

  it('closes the head at both ends, so no ring opens around the bill base', () => {
    const head = parts[2].geometry;
    const p = head.getAttribute('position');
    const uv = head.getAttribute('uv');
    for (const end of [0, 1]) {
      const ring: THREE.Vector3[] = [];
      for (let i = 0; i < p.count; i += 1) {
        if (uv.getX(i) === end) ring.push(new THREE.Vector3().fromBufferAttribute(p, i));
      }
      expect(ring.length).toBeGreaterThan(0);
      for (const v of ring) expect(v.distanceTo(ring[0])).toBeLessThan(1e-5);
    }
  });

  it('lays both folded wings flush on the flanks, facing outward', () => {
    const wings = parts.filter(
      (part) => part.colour === GOOSE_COLOURS.wing || part.colour === GOOSE_COLOURS.featherEdge
    );
    expect(wings).toHaveLength(4);
    for (const { geometry } of wings) {
      const p = geometry.getAttribute('position');
      const n = geometry.getAttribute('normal');
      const uv = geometry.getAttribute('uv');
      let outward = 0;
      let counted = 0;
      for (let i = 0; i < p.count; i += 1) {
        // The two end rows collapse to points sunk inside the hull.
        if (uv.getX(i) === 0 || uv.getX(i) === 1) continue;
        counted += 1;
        if (n.getX(i) * p.getX(i) + n.getY(i) * (p.getY(i) - 0.12) > 0) outward += 1;
      }
      expect(outward / counted).toBeGreaterThan(0.95);
      geometry.computeBoundingBox();
      // Flush: no wing stands more than 3 cm out from the widest hull section.
      const box = geometry.boundingBox!;
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(0.245);
    }
  });

  it('stays inside its triangle budget and merges into one PlotGeometry draw', () => {
    const total = parts.reduce((sum, part) => sum + triangles(part.geometry), 0);
    expect(total).toBeLessThanOrEqual(3000);
    const plot = new PlotGeometry();
    for (const placement of [...LAKE_GEESE, ...CANAL_GEESE])
      addWhiteGoose(placement, (g, c) => plot.add(g, c));
    const merged = plot.finish();
    expect(merged.groups).toHaveLength(0);
    expect(merged.getAttribute('color')).toBeDefined();
  });

  it('the click box encloses the whole bird', () => {
    const [cx, cy, cz] = GOOSE_HIT_BOX.centre;
    const [sx, sy, sz] = GOOSE_HIT_BOX.size;
    const hit = new THREE.Box3(
      new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
      new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2)
    );
    expect(hit.containsBox(bounds)).toBe(true);
  });

  it('places the lake pair on the lake water', () => {
    for (const goose of LAKE_GEESE) {
      expect(goose.y).toBe(LAKE_BASIN.waterLevel);
      const dx = (goose.x - LAKE_BASIN.x) / LAKE_BASIN.radiusX;
      const dz = (goose.z - LAKE_BASIN.z) / LAKE_BASIN.radiusZ;
      expect(dx * dx + dz * dz).toBeLessThan(0.8);
    }
  });
});
