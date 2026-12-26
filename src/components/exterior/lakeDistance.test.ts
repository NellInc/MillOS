import { describe, expect, it } from 'vitest';
import { BufferGeometry, DataUtils, Float32BufferAttribute, NoColorSpace } from 'three';
import { bakeShore, bakeCapillaries, bindShoreReeds, LAKE_SPAN } from './lakeDistance';
import { setVisualTerm } from '../../runtime/visualTerms';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import {
  createOrganicLakeBankGeometry,
  createOrganicLakeSurfaceGeometry,
} from './organicLakeGeometry';
import { createLakeShoreDetails } from './lakeShoreDetails';
import { createLakeDragonflyContacts, createLakeDragonflyPerches } from './LakeDragonflies';

describe('lake distance field', () => {
  it('bends the installed plants without moving the fitted dragonfly feet', () => {
    const { graphics } = useGraphicsStore.getState();
    const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
    const details = createLakeShoreDetails(bank);
    const reeds = details.vegetation;
    const perches = createLakeDragonflyPerches(reeds);
    const contacts = createLakeDragonflyContacts(reeds, perches);
    const positions = reeds.getAttribute('position').array;
    const original = positions.slice();
    const unbind = bindShoreReeds(reeds, perches);
    try {
      useGraphicsStore.setState({
        graphics: { ...graphics, quality: 'medium', enableDistanceFields: true },
      });
      expect(positions.some((v, i) => Math.abs(v - original[i]) > 0.05)).toBe(true);
      expect(createLakeDragonflyPerches(reeds)).toEqual(perches);
      expect(createLakeDragonflyContacts(reeds, perches)).toEqual(contacts);
    } finally {
      unbind();
      useGraphicsStore.setState({ graphics });
      for (const item of Object.values(details)) if (item instanceof BufferGeometry) item.dispose();
      bank.dispose();
    }
  }, 60000);
  it('roots stay fixed, tips lean into open water and the switch restores exact positions', () => {
    const { graphics } = useGraphicsStore.getState();
    const g = new BufferGeometry();
    const p = new Float32BufferAttribute([0, 0.16, 14, 0, 1.5, 14], 3);
    g.setAttribute('position', p);
    const original = p.array.slice();
    const unbind = bindShoreReeds(g);
    try {
      useGraphicsStore.setState({
        graphics: { ...graphics, quality: 'medium', enableDistanceFields: true },
      });
      expect(p.getZ(1)).toBeLessThan(14);
      expect(p.getZ(0)).toBe(14);
      setVisualTerm('sdfReeds', 0);
      expect(p.array).toEqual(original);
      setVisualTerm('sdfReeds', 1);
      expect(p.getZ(1)).toBeLessThan(14);
    } finally {
      unbind();
      setVisualTerm('sdfReeds', 1);
      useGraphicsStore.setState({ graphics });
      g.dispose();
    }
    expect(p.array).toEqual(original);
  });
  it('tracks the actual bank on reflected rays, including oblique approaches', () => {
    const { radiusX: rx, radiusZ: ry } = LAKE_BASIN;
    const mesh = createOrganicLakeSurfaceGeometry(rx, ry);
    const p = mesh.getAttribute('position'),
      uv = mesh.getAttribute('uv');
    const tex = bakeShore(),
      size = tex.image.width;
    const values = Float32Array.from(
      tex.image.data as unknown as Uint16Array,
      DataUtils.fromHalfFloat
    );
    const sample = (x: number, y: number) => {
      const u = (x / LAKE_SPAN + 0.5) * size - 0.5,
        v = (y / LAKE_SPAN + 0.5) * size - 0.5;
      const i = Math.floor(u) + size * Math.floor(v),
        f = u - Math.floor(u),
        h = v - Math.floor(v);
      return (
        (1 - h) * ((1 - f) * values[i] + f * values[i + 1]) +
        h * ((1 - f) * values[i + size] + f * values[i + size + 1])
      );
    };
    expect(sample(0, 0)).toBeGreaterThan(10);
    expect(sample(rx, ry)).toBeLessThan(0);
    const rim = Array.from({ length: p.count }, (_, i) => i).filter(
      (i) => Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5) > 0.4999
    );
    const errors: number[] = [],
      old: number[] = [];
    const segments = rim.length - 1;
    const origins = [
      0,
      ...[2, 4].flatMap((r) =>
        Array.from({ length: 8 }, (_, j) => 1 + r * (segments + 1) + Math.floor((j * segments) / 8))
      ),
    ];
    for (const origin of origins)
      for (let angle = 0; angle < 360; angle++) {
        const x = p.getX(origin),
          y = p.getY(origin),
          dx = Math.cos((angle * Math.PI) / 180),
          dy = Math.sin((angle * Math.PI) / 180);
        let hit = Infinity;
        for (let i = 1; i < rim.length; i++) {
          const a = rim[i - 1],
            b = rim[i],
            ex = p.getX(b) - p.getX(a),
            ey = p.getY(b) - p.getY(a);
          const denom = dx * ey - dy * ex,
            ax = p.getX(a) - x,
            ay = p.getY(a) - y;
          const u = (ax * dy - ay * dx) / denom,
            t = (ax * ey - ay * ex) / denom;
          if (u >= 0 && u <= 1 && t >= 0) hit = Math.min(hit, t);
        }
        const u = uv.getX(origin) * 2 - 1,
          v = uv.getY(origin) * 2 - 1;
        const a = (dx / rx) ** 2 + (dy / ry) ** 2,
          b = (u * dx) / rx + (v * dy) / ry;
        const ellipse = (-b + Math.sqrt(b * b - a * (u * u + v * v - 1))) / a;
        let t = 0,
          distance = ellipse;
        for (let i = 0; i < 12; i++) {
          const d = sample(x + dx * t, y + dy * t);
          if (d < 0.02) {
            distance = t + Math.max(d, 0);
            break;
          }
          t += d;
        }
        errors.push(Math.abs(distance - hit));
        old.push(Math.abs(ellipse - hit));
      }
    const p95 = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(0.95 * a.length)];
    console.info('shore rays, ellipse and field p95 metres', errors.length, p95(old), p95(errors));
    expect(p95(errors)).toBeLessThan(0.05);
    expect(p95(errors)).toBeLessThan(0.1 * p95(old));
    mesh.dispose();
    tex.dispose();
  });
  it('keeps both slope pairs centred, linear, mip filtered and reproducible', () => {
    const tex = bakeCapillaries(),
      repeat = bakeCapillaries();
    expect(tex.colorSpace).toBe(NoColorSpace);
    expect(tex.generateMipmaps).toBe(true);
    const data = tex.image.data as Uint8Array;
    const repeated = repeat.image.data as Uint8Array;
    expect(data.every((n, i) => n === repeated[i])).toBe(true);
    for (let c = 0; c < 4; c++) {
      let sum = 0,
        abs = 0;
      for (let i = c; i < data.length; i += 4) {
        sum += data[i] - 127.5;
        abs += Math.abs(data[i] - 127.5);
      }
      expect(Math.abs((sum * 4) / data.length)).toBeLessThan(0.35);
      expect((abs * 4) / data.length).toBeGreaterThan(5);
    }
    tex.dispose();
    repeat.dispose();
  });
});
