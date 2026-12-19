import { it, expect } from 'vitest';
import * as T from 'three';
import { instanceRuns, pageStaticMerge } from './passBatches';
import { coachProgress } from '../../simulation/route42';
import { galleryAlarm } from '../infrastructure/processDisplay';
import {
  SILO_LEVEL_TAG_IDS,
  PACKER_FEED_TAG_IDS,
  MILL_FEED_TAG_IDS,
} from '../../scada/tagDatabase';
import {
  createWorkerGesture,
  sampleConsoleGesture,
  createWorkerGaze,
  sampleWorkerGaze,
} from '../workers/workerPose';

it('keeps unchanged rows resident and unions pending colour edits independently', () => {
  const runs = instanceRuns(),
    geometry = new T.BoxGeometry(),
    material = new T.MeshStandardMaterial();
  const sources = [0, 1].map((i) => {
    const m = new T.InstancedMesh(geometry, material, 8);
    m.setColorAt(i, new T.Color(0.5, 0.1, 0.7));
    return m;
  });
  function frame() {
    const list = sources.map((object, id) => ({
      object,
      id,
      geometry,
      material,
      groupOrder: 0,
      renderOrder: 0,
      z: 0,
      group: null,
      materialVariant: 2,
    }));
    runs.combine(list);
    expect(list).toHaveLength(1);
    return list[0].object;
  }
  const proxy = frame(),
    matrix = proxy.instanceMatrix,
    colour = proxy.instanceColor!;
  const versions = [matrix.version, colour.version];
  matrix.clearUpdateRanges();
  colour.clearUpdateRanges();
  for (let n = 0; n < 120; n++) frame();
  expect([matrix.version, colour.version]).toEqual(versions);
  sources[1].setColorAt(5, new T.Color(0.7, 0.3, 0.4));
  frame();
  expect(colour.updateRanges).toEqual([{ start: 39, count: 3 }]);
  sources[0].setColorAt(3, new T.Color(0.4, 0.3, 0.6));
  frame();
  expect(colour.updateRanges).toEqual([{ start: 9, count: 33 }]);
  expect(matrix.version).toBe(versions[0]);
  runs.dispose();
  geometry.dispose();
  material.dispose();
});

it('retains exact edge pages across eight-page block boundaries and empty views', () => {
  const g = new T.BufferGeometry(),
    positions = new Float32Array(35 * 1536 * 3);
  for (let i = 0; i < 35 * 1536; i++) {
    positions[i * 3] = Math.floor(i / 1536) * 4;
    positions[i * 3 + 2] = -4;
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  const mesh = new T.Mesh(g),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10),
    scene = new T.Scene(),
    group = new T.Group();
  pageStaticMerge(mesh);
  for (const i of [0, 7, 8, 16, 31, 34, 35]) {
    camera.position.x = i * 4;
    camera.updateMatrixWorld();
    const args = [{} as T.WebGLRenderer, scene, camera, g, mesh.material, group] as const;
    mesh.onBeforeRender(...args);
    expect(g.drawRange).toEqual({ start: i * 1536, count: i === 35 ? 0 : 1536 });
    mesh.onAfterRender(...args);
    expect(g.drawRange.count).toBe(Infinity);
  }
  g.dispose();
  mesh.material.dispose();
});

it('starts and ends on level springs, cruises without reversing or exceeding the prior peak speed', () => {
  let prev = 0;
  for (let i = 1; i <= 3000; i++) {
    const x = coachProgress(i / 3000);
    expect(x).toBeGreaterThan(prev);
    expect(x - prev).toBeLessThanOrEqual(0.000500000001);
    expect(x + coachProgress(1 - i / 3000)).toBeCloseTo(1, 12);
    prev = x;
  }
  expect(coachProgress(0.001)).toBeLessThan(2e-8);
  expect(prev).toBe(1);
});

it('selects only visible live alarms and gives safety holds priority over the readback', () => {
  const tagId = Object.values(SILO_LEVEL_TAG_IDS)[0].replace('.LT001.', '.MT001.');
  const live = { id: 'a', tagId, state: 'UNACK' as const };
  const alarm = galleryAlarm([
    { ...live, state: 'ACKED' },
    { ...live, disposition: 'SHELVED' },
    { ...live, tagId: 'unrelated' },
    live,
  ]);
  expect(alarm).toEqual({ id: 'a', wing: 1, upper: true });
  expect(
    galleryAlarm([
      { ...live, tagId: Object.values(PACKER_FEED_TAG_IDS)[0].replace('.FT001.', '.WT001.') },
    ])?.wing
  ).toBe(-1);
  expect(galleryAlarm([{ ...live, tagId: Object.values(MILL_FEED_TAG_IDS)[0] }])?.wing).toBe(0);
  const cue = { state: 'ordinary' as const, age: 1, alarm, alarmAge: 0.4 };
  const g = sampleConsoleGesture(2, 1, createWorkerGesture(), cue);
  expect(g.lookPitch).toBeLessThan(0);
  expect(g.workStroke).toBe(0);
  expect(sampleConsoleGesture(2, 1, createWorkerGesture(), { ...cue, state: 'stop' })).toEqual(
    sampleConsoleGesture(2, 1, createWorkerGesture(), { state: 'stop', age: 1 })
  );
});
it('fixates across a line of print without drifting on pause', () => {
  const g = createWorkerGesture(),
    eye = createWorkerGaze();
  sampleWorkerGaze(g, g, 1, eye, 0.2, 1);
  expect(eye.horizontal).toBeLessThan(0);
  const held = { ...eye };
  sampleWorkerGaze(g, g, 0, eye, 1.2, 1);
  expect(eye).toEqual(held);
  sampleWorkerGaze(g, g, 1, eye, 1.2, 1);
  expect(eye.horizontal).toBeGreaterThan(0);
});

it('merges the hedge crowns into the bank with finite upward normals and matching vertex streams', async () => {
  const { buildHillStreet } = await import('../environment/hillStreet');
  const g = buildHillStreet([], [], () => 0);
  try {
    const { position, normal, uv, color } = g.attributes;
    expect(uv.count).toBe(position.count);
    expect(color.count).toBe(position.count);
    let raised = 0,
      bad = 0;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i),
        up = normal.getY(i);
      if (!Number.isFinite(y + up)) bad++;
      if (y > 0.75 && Math.hypot(position.getX(i), position.getZ(i)) < 310) {
        raised++;
        if (up <= 0) bad++;
      }
    }
    expect(bad).toBe(0);
    expect(raised).toBeGreaterThan(100);
  } finally {
    g.dispose();
  }
});
