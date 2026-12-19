import { expect, it } from 'vitest';
import * as T from 'three';
import { EmitterField } from '../emitterField';
const eye = new T.Vector3();
it('tracks a 4 mm LED through switching, motion, occluded parents and removal without re-uploading stationary data', () => {
  const field = new EmitterField(),
    scene = new T.Scene(),
    parent = new T.Group();
  const mat = new T.MeshStandardMaterial({ emissive: 0xff0000, emissiveIntensity: 0 });
  const mesh = new T.Mesh(new T.SphereGeometry(0.002), mat);
  parent.add(mesh);
  scene.add(parent);
  const step = () => {
    field.update(scene, eye, 0);
    return field.count;
  };
  expect(step()).toBe(0);
  mat.emissiveIntensity = 1;
  expect(step()).toBe(1);
  const v = field.texture.version;
  expect(step()).toBe(1);
  expect(field.texture.version).toBe(v);
  parent.position.x = 0.1;
  step();
  expect(field.texture.version).toBe(v + 1);
  parent.visible = false;
  expect(step()).toBe(0);
  parent.visible = true;
  expect(step()).toBe(1);
  mat.emissiveIntensity = 0;
  expect(step()).toBe(0);
  mat.emissiveIntensity = 1;
  scene.remove(parent);
  expect(step()).toBe(0);
});
it('reads each status lens independently, excluding collapsed inspection instances', () => {
  const f = new EmitterField(),
    s = new T.Scene();
  const m = new T.InstancedMesh(
    new T.BoxGeometry(0.1, 0.1, 0.1),
    new T.MeshBasicMaterial({ name: 'machine-beacon' }),
    3
  );
  m.setColorAt(0, new T.Color('red'));
  m.setColorAt(1, new T.Color('green'));
  m.setMatrixAt(2, new T.Matrix4().makeScale(0, 0, 0));
  s.add(m);
  f.update(s, eye, 1);
  expect(f.count).toBe(2);
  m.setColorAt(0, new T.Color('black'));
  f.update(s, eye, 1);
  expect(f.count).toBe(1);
  expect(f.overflow).toBe(0);
});
it('keeps the night lamp pilot bias, overlays and distant sources out of the spill field', () => {
  const f = new EmitterField(),
    s = new T.Scene();
  const mat = new T.MeshStandardMaterial({
    name: 'exterior-lamp-lens',
    emissive: 0xffffff,
    emissiveIntensity: 0.08,
  });
  const mesh = new T.Mesh(new T.BoxGeometry(), mat);
  s.add(mesh, new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial()));
  f.update(s, eye, 1);
  expect(f.count).toBe(0);
  mat.emissiveIntensity = 2;
  f.update(s, eye, 1);
  expect(f.count).toBe(1);
  mesh.position.z = 100;
  f.update(s, eye, 1);
  expect(f.count).toBe(0);
});
it('reads the instrument pixels once per texture version and extinguishes a blank display', () => {
  const f = new EmitterField(),
    s = new T.Scene();
  const bytes = new Uint8Array([0, 218, 192, 255]);
  const map = new T.DataTexture(bytes, 1, 1);
  map.colorSpace = T.SRGBColorSpace;
  const m = new T.MeshStandardMaterial({
    name: 'machine-screen',
    emissive: 0xffffff,
    emissiveMap: map,
  });
  s.add(new T.Mesh(new T.BoxGeometry(), m));
  f.update(s, eye, 0);
  expect(f.count).toBe(1);
  bytes.fill(0);
  map.needsUpdate = true;
  f.update(s, eye, 0);
  expect(f.count).toBe(0);
});
it('culls by height and preserves collocated emitters through overflow links', () => {
  const field = new EmitterField(),
    scene = new T.Scene();
  const lamp = new T.Mesh(
    new T.SphereGeometry(0.01),
    new T.MeshStandardMaterial({ emissive: 0xff0000 })
  );
  lamp.position.set(1, 1, 1);
  scene.add(lamp, lamp.clone(), lamp.clone());
  const high = lamp.clone();
  high.position.y = 13;
  scene.add(high);
  field.update(scene, eye, 0);
  const d = field.texture.image.data as Float32Array;
  const first = (slice: number) => 4 * (1 + 16 + 32 * (16 + 32 * slice));
  const a = first(0),
    b = d[a + 1] * 4,
    c = d[b + 1] * 4;
  expect(new Set([d[a], d[b], d[c]]).size).toBe(3);
  expect(d[c]).toBeGreaterThan(0);
  expect(d[c + 1]).toBe(0);
  expect(d[first(2)]).toBe(0);
  expect(d[d[first(4)] * 4 + 1]).toBe(13);
});
