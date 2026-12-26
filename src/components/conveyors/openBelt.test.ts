import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  BELT_FRAME,
  beltEnds,
  beltRunOf,
  createBeltFrame,
  createBeltLoop,
  createBeltRollers,
  createRollerBedFrame,
  idlerXs,
  postsAt,
} from './beltFrameCraft';
import { BELT_RUBBER, cleatProfile, getBeltRubber } from './beltRubber';
import { addPullCord, PULL_CORD, pullCordPath } from './pullCord';

const lengths = [
  CONVEYOR_LAYOUT.main.length,
  CONVEYOR_LAYOUT.transfer.length,
  CONVEYOR_LAYOUT.shipping.length,
];
const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromObject(new THREE.Mesh(g));
const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('open belt frames (art B10)', () => {
  it('stays inside the solid box it replaces and stands a post on every leg', () => {
    for (const length of lengths) {
      const run = beltRunOf(length);
      // A run stops where a curve of rollers takes its sacks round the corner.
      const [from, to] = beltEnds(run);
      const frame = box(createBeltFrame(run));
      expect(frame.max.x - frame.min.x).toBeCloseTo(to - from, 2);
      expect(to - from).toBeLessThanOrEqual(length);
      expect(frame.max.y).toBeLessThanOrEqual(0.2501);
      expect(frame.min.z).toBeGreaterThanOrEqual(-1.1001);
      // The legs are 10 m apart about the middle.
      const posts = postsAt(-length / 2, length / 2);
      for (let x = 0; x < length / 2 - 1; x += 10) {
        expect(posts.some((p) => Math.abs(p - x) < 1e-6)).toBe(true);
      }
    }
  });

  it('carries the belt on idlers that touch it, and the strand on idlers of its own', () => {
    const { idler, strand, stringer } = BELT_FRAME;
    expect(idler.y + idler.radius).toBeCloseTo(0.25, 6);
    expect(stringer.y[1]).toBeCloseTo(0.25, 6);
    expect(strand.y).toBeLessThan(idler.y - idler.radius);
    for (const length of lengths) {
      for (const x of idlerXs(length)) {
        expect(Math.abs(x)).toBeLessThan(length / 2 - 0.3);
        const post = Math.round(x / BELT_FRAME.bay) * BELT_FRAME.bay;
        expect(Math.abs(x - post)).toBeGreaterThan(BELT_FRAME.post);
      }
    }
  });

  it('is one loop of rubber: same carrying face, and a cleat keeps its length round the nose', () => {
    for (const length of lengths) {
      const run = beltRunOf(length);
      const loop = createBeltLoop(run);
      const size = box(loop);
      expect(size.max.y).toBeCloseTo(0.35, 6);
      expect(size.min.x).toBeCloseTo(beltEnds(run)[0], 5);
      expect(size.max.x).toBeLessThan(length / 2 + (run.nose ? 0.31 : 0.001));
      const position = loop.getAttribute('position');
      const uv = loop.getAttribute('uv');
      const normal = loop.getAttribute('normal');
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      for (let i = 0; i < position.count; i += 3) {
        // Outer face only: the inner one and the edges show the selvedge.
        if (Math.abs(uv.getY(i) - uv.getY(i + 2)) < 0.5) continue;
        for (const [m, n] of [
          [i, i + 1],
          [i + 1, i + 2],
        ]) {
          const du = Math.abs(uv.getX(m) - uv.getX(n)) * length;
          if (du < 1e-4) continue;
          a.fromBufferAttribute(position, m);
          b.fromBufferAttribute(position, n);
          expect(du / Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(1, 1);
        }
        expect(normal.getZ(i)).toBe(0);
      }
    }
  });

  it('costs a bounded number of triangles', () => {
    let sum = 0;
    for (const length of lengths) {
      const run = beltRunOf(length);
      sum += triangles(createBeltFrame(run)) + triangles(createBeltRollers(run));
      sum += triangles(createBeltLoop(run));
    }
    expect(sum + triangles(createRollerBedFrame())).toBeLessThan(11_000);
  });
});

describe('belt rubber (art B10)', () => {
  it('keeps the cleat pitch the belt speed is capped against, with a hard shoulder', () => {
    const pitch = BELT_RUBBER.tile / BELT_RUBBER.cleatsPerTile;
    expect(pitch).toBe(0.5);
    const middle = BELT_RUBBER.across / 2;
    for (const along of [0.035, 0.535, 1.035])
      expect(cleatProfile(along, middle)).toBeCloseTo(1, 5);
    expect(cleatProfile(0.25, middle)).toBe(0);
    // The old one rose over 6 cm.
    expect(cleatProfile(0.007, middle)).toBeGreaterThan(0.99);
    expect(cleatProfile(0.035, BELT_RUBBER.selvedge / 2)).toBe(0);
  });

  it('is dark rubber in sRGB with linear relief and roughness', () => {
    const { map, normal, roughness } = getBeltRubber();
    expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(normal.colorSpace).toBe(THREE.NoColorSpace);
    expect(roughness.colorSpace).toBe(THREE.NoColorSpace);
    const data = map.image.data as Uint8Array;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i];
    expect(sum / (data.length / 4)).toBeGreaterThan(40);
    expect(sum / (data.length / 4)).toBeLessThan(95);
  });
});

describe('pull cord (art B10)', () => {
  const eyes = [-10, -2, 6].map((z) => [31, 0.96, z] as const);

  it('passes every eye and hangs a little between them', () => {
    const path = pullCordPath(eyes);
    for (const eye of eyes) {
      expect(path.some((p) => p.distanceTo(new THREE.Vector3(...eye)) < 1e-6)).toBe(true);
    }
    const lowest = Math.min(...path.map((p) => p.y));
    expect(0.96 - lowest).toBeGreaterThan(0.02);
    expect(0.96 - lowest).toBeLessThan(0.08);
  });

  it('is a round cord', () => {
    const g = new PlotGeometry();
    addPullCord(g, eyes, { cord: '#c02020', steel: '#a0a0a0' });
    const cord = g.finish({ keepIndices: true });
    const position = cord.getAttribute('position');
    for (let i = 0; i < 7; i += 1) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i);
      expect(Math.hypot(p.x - 31, p.y - 0.96)).toBeCloseTo(PULL_CORD.radius, 3);
    }
  });
});
