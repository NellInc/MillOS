// The finishing round of the mills and their pipes (`finMills`), and the tests of what
// it changes once more with it on.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finMills'));
await import('./spoutFan.test');
await import('../machines/millWindows.test');

const { canonicalProcessMachines } = await import('../../simulation/materialTransport');
const { LIVERY_FINISH, dressLivery, liveryStuff } = await import('../machines/liveryFinish');
const { LIVERY, MILL_FITTINGS, PACKER_FITTINGS, SIFTER_FITTINGS } =
  await import('../machines/machineLivery');
const { createMillStandGeometry } = await import('../machines/millBankGeometry');
const { createMillFallGeometry } = await import('../machines/millWindowGeometry');
const { DECK_COLLAR } = await import('../infrastructure/hallBacks');
const { buildSpoutFan } = await import('./spoutFan');
const { createSpoutFanCraft } = await import('./spoutFanCraft');

const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('the finish of the machines', () => {
  it('reaches everything that wears their paint', () => {
    // Without the attribute a part has no roughness at all and shines like a mirror.
    expect(LIVERY.customProgramCacheKey()).toContain('finish');
    for (const g of [MILL_FITTINGS, SIFTER_FITTINGS, PACKER_FITTINGS])
      expect(g.getAttribute('millFinish').count).toBe(g.getAttribute('position').count);
    const files = fs
      .readdirSync('src/components', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx'));
    for (const file of files) {
      const text = fs.readFileSync(path.join('src/components', file), 'utf8');
      if (/\bLIVERY\b/.test(text)) expect(text, file).toContain('dressLivery(');
    }
  });

  it('tells brass, steel, iron and paint by their colours', () => {
    const of = (hex: string) =>
      liveryStuff(...(new THREE.Color(hex).toArray() as [number, number, number]));
    expect(['#e9b356', '#a1854c', '#b7c2be', '#3b4a4d', '#0b1517'].map(of)).toEqual([
      'brass',
      'dullBrass',
      'steel',
      'iron',
      'iron',
    ]);
    for (const paint of ['#247773', '#1b5553', '#efe5c8', '#d2c8ab', '#d9a520'])
      expect(of(paint), paint).toBe('paint');
    const g = dressLivery(createMillStandGeometry(false, true));
    const values = new Set(Array.from(g.getAttribute('millFinish').array, (v) => v.toFixed(2)));
    expect(values.has(LIVERY_FINISH.brass[0].toFixed(2))).toBe(true);
    expect(values.size).toBeGreaterThan(5);
  });

  it('leaves the small work off a mill across the hall', () => {
    const [near, mid] = [false, true].map((m) =>
      triangles(createMillStandGeometry(false, true, m))
    );
    expect(mid).toBeLessThan(near * 0.7);
    expect(triangles(createMillFallGeometry())).toBeLessThan(150);
  });
});

describe('the pipes between the mills and the sifters', () => {
  const fan = buildSpoutFan(canonicalProcessMachines());
  const climbing = [
    ...fan.routes.filter(({ family }) => family === 'pneumatic').map(({ curve }) => curve),
    ...fan.slim.filter(({ family }) => family === 'pneumatic').map(({ curve }) => curve),
  ];

  it('stand apart where they climb, no more than four within half a metre', () => {
    const at = climbing.map((curve) =>
      curve
        .getSpacedPoints(Math.ceil(curve.getLength() / 0.1))
        .filter(({ y, z }) => y > 4 && z > 23.6)
    );
    let most = 0;
    for (const [i, own] of at.entries())
      for (const p of own)
        most = Math.max(
          most,
          1 + at.filter((other, k) => k !== i && other.some((q) => q.distanceTo(p) < 0.5)).length
        );
    expect(climbing.length).toBeGreaterThan(12);
    expect(most).toBeLessThanOrEqual(4);
  });

  it('are each strapped to a bar halfway up', () => {
    const { members } = createSpoutFanCraft(fan);
    const bars = members.filter(
      ({ a, b }) => Math.abs(a[1] - b[1]) < 0.01 && Math.abs(a[1] - 10.7) < 0.01 && a[2] > 25
    );
    for (const curve of climbing) {
      const p = curve
        .getSpacedPoints(400)
        .reduce((best, q) => (Math.abs(q.y - 10.7) < Math.abs(best.y - 10.7) ? q : best));
      expect(
        bars.some(({ a, b }) => p.x > Math.min(a[0], b[0]) && p.x < Math.max(a[0], b[0])),
        `the pipe at ${p.x.toFixed(2)}`
      ).toBe(true);
      expect(Math.abs(p.z - 25.6)).toBeLessThan(0.6);
    }
  });
});

it('leaves a swinging sock clear of the collar round it', () => {
  expect(DECK_COLLAR.bore - DECK_COLLAR.sock).toBeGreaterThan(0.05);
});
