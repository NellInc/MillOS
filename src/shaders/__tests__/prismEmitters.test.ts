// @vitest-environment node
import { expect, it } from 'vitest';
import * as T from 'three';
import { COMMUNITY_TRANSIT_GEOMETRY } from '../../components/scenery/CommunityTransit';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { EmitterField } from '../emitterField';

function sample(scene: T.Scene, eye = new T.Vector3()) {
  const field = new EmitterField();
  field.update(scene, eye, 0);
  expect(field.overflow).toBe(0);
  const data = field.texture.image.data as Float32Array;
  const records = new Set<number>();
  for (let i = 4; i < 4 * (1 + 32 * 32 * 8); i += 4) {
    for (let j = i; data[j]; j = 4 * data[j + 1]) {
      records.add(data[j]);
      if (!data[j + 1]) break;
    }
  }
  expect(records.size).toBe(field.count);
  return Array.from(records, (id) => Array.from(data.slice(4 * id, 4 * id + 12)));
}
it('places every Route 42 optic in its moving frame and removes all ten at daylight bias', () => {
  const bus = new T.Group(),
    scene = new T.Scene();
  scene.add(bus);
  const front = new T.MeshStandardMaterial({
    name: 'community-bus-headlamp-optics',
    emissive: 0xffcc80,
  });
  const rear = new T.MeshStandardMaterial({
    name: 'community-bus-rear-lamp-optics',
    emissive: 0xff2200,
  });
  bus.add(
    new T.Mesh(COMMUNITY_TRANSIT_GEOMETRY.headlamps, front),
    new T.Mesh(COMMUNITY_TRANSIT_GEOMETRY.rearLamps, rear)
  );
  bus.rotation.y = Math.PI / 2;
  bus.position.x = 10;
  const lamps = sample(scene);
  expect(lamps).toHaveLength(10);
  expect(lamps.filter((r) => r[8] > 0.99)).toHaveLength(4);
  expect(lamps.filter((r) => r[9] < -0.99)).toHaveLength(3);
  expect(lamps.filter((r) => r[8] < -0.99)).toHaveLength(2);
  expect(lamps.filter((r) => r[10] > 0.99)).toHaveLength(1);
  expect(Math.max(...lamps.map((r) => r[0]))).toBeCloseTo(14.014, 4);
  front.emissiveIntensity = 0.04;
  rear.emissiveIntensity = 0.025;
  expect(sample(scene)).toHaveLength(0);
});
it('fails closed on an undocked transfer request and switches both indoor lenses together', () => {
  const s = new T.Scene(),
    mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  mesh.name = 'rear-gallery-receiving-deck-hardware-craft';
  s.add(mesh);
  const state = useTruckScheduleStore.getState(),
    eye = new T.Vector3(-9, 2, -46);
  try {
    state.setTruckDocked('receiving', false);
    state.setTruckTransferReady('receiving', true);
    const stop = sample(s, eye);
    expect(stop).toHaveLength(2);
    expect(stop.every((r) => r[4] > r[5])).toBe(true);
    expect(Math.max(...stop.map((r) => r[1]))).toBeCloseTo(2.93);
    state.setTruckDocked('receiving', true);
    state.setTruckTransferReady('receiving', true);
    const go = sample(s, eye);
    expect(go).toHaveLength(2);
    expect(go.every((r) => r[5] > r[4])).toBe(true);
    expect(Math.max(...go.map((r) => r[1]))).toBeCloseTo(2.55);
    mesh.visible = false;
    expect(sample(s, eye)).toHaveLength(0);
  } finally {
    useTruckScheduleStore.setState(state);
  }
});
it('selects one MCC pilot from the live display and rotates it with the panel', () => {
  const s = new T.Scene(),
    group = new T.Group(),
    m = new T.MeshStandardMaterial({ emissive: 0xffffff });
  const screen = new T.Mesh(new T.PlaneGeometry(), m);
  screen.name = 'west-mcc-02-milling-mimic';
  group.add(screen);
  s.add(group);
  group.rotation.y = Math.PI / 2;
  for (const [i, tone] of ['normal', 'warning', 'fault'].entries()) {
    m.userData.instrumentTone = tone;
    const pilots = sample(s).filter((r) => r[11] > 0);
    expect(pilots).toHaveLength(1);
    expect(pilots[0][2]).toBeCloseTo(-0.24 - 0.12 * i, 4);
    expect(pilots[0][0]).toBeCloseTo(0.366, 4);
  }
});

it('locates emissive material groups at their own indexed faces and respects the draw range', () => {
  const s = new T.Scene();
  const g = new T.BoxGeometry(2, 0.12, 0.08);
  const off = new T.MeshStandardMaterial();
  const red = new T.MeshStandardMaterial({ emissive: 0xff0000 });
  const green = new T.MeshStandardMaterial({ emissive: 0x00ff00 });
  const mesh = new T.Mesh(g, [red, green, off, off, off, off]);
  mesh.position.x = 5;
  s.add(mesh);
  const f = new EmitterField();
  f.update(s, new T.Vector3(), 0);
  expect(f.count).toBe(2);
  const records = sample(s);
  expect(records.find((r) => r[4] > 0)?.[0]).toBe(6);
  expect(records.find((r) => r[5] > 0)?.[0]).toBe(4);
  g.setDrawRange(6, 6);
  f.update(s, new T.Vector3(), 0);
  expect(f.count).toBe(1);
  green.visible = false;
  f.update(s, new T.Vector3(), 0);
  expect(f.count).toBe(0);
});

it('keeps the three dispatch patches and power pilot aligned after rotating the desk', () => {
  const scene = new T.Scene(),
    desk = new T.Group();
  const panel = new T.Mesh(
    new T.PlaneGeometry(),
    new T.MeshStandardMaterial({ name: 'console-dispatch-strip-screen', emissive: 0xffffff })
  );
  panel.name = 'shipping-dispatch-desk-hutch-screen';
  panel.position.set(0, 1.44, -0.095);
  panel.scale.set(1.44, 0.09, 1);
  desk.rotation.y = Math.PI / 2;
  desk.add(panel);
  scene.add(desk);
  const entries = sample(scene);
  const strip = entries.filter((a) => a[11] === -6);
  expect(strip).toHaveLength(3);
  expect(strip.every((a) => Math.abs(a[0] - 0.025) < 0.00001)).toBe(true);
  expect(strip.map((a) => Math.round(100 * a[2])).sort((a, b) => a - b)).toEqual([-48, 0, 48]);
  const pilot = entries.find((a) => a[11] > 0)!;
  expect(pilot[0]).toBeCloseTo(0.191);
  expect(pilot[1]).toBeCloseTo(1.13);
  expect(pilot[2]).toBeCloseTo(-0.08);
});

it('preserves every covered subcell through linked records at negative grid coordinates', () => {
  const scene = new T.Scene(),
    field = new EmitterField();
  const g = new T.SphereGeometry(0.01),
    m = new T.MeshStandardMaterial({ emissive: 0xff0000 });
  for (let i = 0; i < 16; i++) {
    const bulb = new T.Mesh(g, m);
    bulb.position.set(-3 + ((i % 4) + 0.5) * 0.75, 1, -3 + (Math.floor(i / 4) + 0.5) * 0.75);
    scene.add(bulb);
  }
  field.update(scene, new T.Vector3(), 0);
  const d = field.texture.image.data as Float32Array;
  let mask = 0;
  for (let h = 4 * (1 + 15 + 32 * 15); h; h = d[h + 1] * 4) {
    const id = d[h] * 4;
    const x = Math.floor((d[id] + 3) / 0.75),
      z = Math.floor((d[id + 2] + 3) / 0.75);
    expect(d[h + 2]).toBe(1 << (x + 4 * z));
    mask |= d[h + 2];
  }
  expect(mask).toBe(65535);
});
