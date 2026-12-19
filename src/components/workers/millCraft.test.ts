// @vitest-environment node
import { expect, it } from 'vitest';
import { Color } from 'three';
import { buildNearCitySpecs, type NearCityTreeSpec } from '../environment/NearHorizonCity';
import { buildHillStreet } from '../environment/hillTown';
import {
  createWorkerGesture,
  sampleInspectionGesture,
  passengerGesture,
  sampleConsoleGesture,
} from './workerPose';

it('keeps the book registration during a crossing, including on the turning leaf', () => {
  for (const t of [3, 8.4, 17, 19.5]) {
    const read = (crossing: number) => {
      const g = createWorkerGesture();
      passengerGesture(g, { side: -1, door: 0.7, bend: 0, brake: 0, crossing }, t);
      return g;
    };
    const a = read(0),
      b = read(1);
    expect(b.sway).toBeLessThan(a.sway);
    for (const k of ['holdY', 'point', 'toolX', 'toolY', 'toolZ', 'toolPitch'] as const)
      expect(b[k]).toBe(a[k]);
  }
});
it('double checks verification, releases hands for parts and leaves a returned order alone', () => {
  const sample = (phase: Parameters<typeof sampleInspectionGesture>[1]) =>
    sampleInspectionGesture(createWorkerGesture(), phase, 5);
  expect(sample('verification').lookPitch).toBeGreaterThan(sample('repairing').lookPitch);
  expect(sample('awaiting_parts').workStroke).toBe(0);
  expect(sample('returned_to_service')).toEqual(createWorkerGesture());
});
it('hands the lead across for verification and yields to a real alarm', () => {
  const watch = { state: 'ordinary' as const, age: 2, serviceAge: 0.64 };
  const sample = (
    service: 'diagnosed' | 'verification',
    alarm?: { id: string; wing: 1; upper: boolean }
  ) => sampleConsoleGesture(1, 1, createWorkerGesture(), { ...watch, service, alarm });
  expect(sample('diagnosed').lookYaw).toBeLessThan(sample('verification').lookYaw);
  const alarm = { id: 'mill', wing: 1 as const, upper: true };
  expect(sample('diagnosed', alarm)).toEqual(sample('verification', alarm));
});
it('includes grazing stock on the dressed street with finite indexed streams', () => {
  const ground = () => 0;
  const trees: NearCityTreeSpec[] = [];
  const g = buildHillStreet(buildNearCitySpecs(42, ground), [], ground, trees);
  try {
    const fleece = new Color('#eee4c9');
    const { position, color, normal } = g.attributes;
    let flock = 0;
    for (let i = 0; i < position.count; i++) {
      if (!Number.isFinite(position.getY(i) + normal.getY(i)))
        throw Error('Invalid bank vertex ' + i);
      if (
        Math.abs(color.getX(i) - fleece.r) < 1e-6 &&
        Math.abs(color.getY(i) - fleece.g) < 1e-6 &&
        Math.abs(color.getZ(i) - fleece.b) < 1e-6
      )
        flock++;
    }
    expect(flock).toBeGreaterThan(0);
    expect(trees).toHaveLength(11);
    for (const tree of trees) expect(tree.y - tree.height * 0.8).toBeGreaterThan(0);
    expect(g.index).toBeTruthy();
  } finally {
    g.dispose();
  }
});
