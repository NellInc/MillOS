// @vitest-environment node
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { COMMUNITY_ROSTER, sampleCommunityPerson } from '../../simulation/communityLife';
import { WHEELCHAIR as chair } from '../../constants/accessibilityLayout';
import { dustVeil, makeSwallows } from './harvestAir';
import { rainKit, makeCanopy, poseCanopy, exposeKit } from '../workers/showerCanopy';

it('keeps real commuting covers on the open walk, unencumbered at the bus, closed on dry days and mounted on the back post for wheels', () => {
  const commuters = COMMUNITY_ROSTER.filter((p) => rainKit(p.id));
  expect(commuters).toHaveLength(4);
  for (const person of commuters) {
    const kit = rainKit(person.id)!;
    const cover = makeCanopy(kit);
    const geometry = cover.geometry;
    expect(geometry.index!.count / 3).toBeLessThan(850);
    expect(geometry.boundingSphere?.radius).toBeLessThan(1);
    expect(geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    const reef = geometry.morphAttributes.position[0];
    expect(reef.array.every(Number.isFinite)).toBe(true);
    expect(reef.count).toBe(geometry.attributes.position.count);
    let outbound = false,
      returning = false,
      folded = false;
    const { open, close } = person.day!;
    for (let h = open; h < close; h += 0.001) {
      const p = sampleCommunityPerson(person, h);
      exposeKit(kit, false, p);
      if (kit.open) throw Error('opened in dry conditions');
      exposeKit(kit, true, p);
      if (kit.open) {
        if (p.task === 'Walking to the mill') outbound = true;
        if (p.task === 'Heading home' || p.task === 'Catching Route 42 home') returning = true;
        if (kit.open < 1) folded = true;
        if (p.aboard || p.seated !== kit.mounted || !p.visible || p.activity !== 'walking')
          throw Error([person.id, p.task, h].join(' '));
      }
    }
    expect([outbound, returning, folded], person.id).toEqual([true, true, true]);
    poseCanopy(cover, kit, 1, 5, 1);
    expect(cover.visible).toBe(true);
    if (person.mobility === 'wheelchair') {
      expect(kit.mounted).toBe(true);
      expect(cover.position.toArray()).toEqual([
        chair.seatWidth / 2 + 0.01,
        chair.seatHeight + chair.backrestHeight,
        chair.seatBackZ - 0.04,
      ]);
    }
    poseCanopy(cover, kit, 0, 5, 1);
    expect(cover.visible).toBe(false);
    geometry.dispose();
  }
});

it('separates the outer hands and the wet hems on the shared walk', () => {
  const points = ['mill-west-relief', 'mill-west-round'].map((id) => {
    const kit = rainKit(id)!;
    const pose = sampleCommunityPerson(COMMUNITY_ROSTER.find((p) => p.id === id)!, 16.58);
    exposeKit(kit, true, pose);
    const mesh = makeCanopy(kit);
    poseCanopy(mesh, kit, kit.open, 1, 1);
    expect(mesh.visible).toBe(true);
    expect(mesh.morphTargetInfluences![0]).toBe(0);
    mesh.updateMatrixWorld(true);
    const center = new THREE.Vector3(0, 0.82, 0)
      .applyMatrix4(mesh.matrixWorld)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.rotation)
      .add(new THREE.Vector3(...pose.position));
    mesh.geometry.dispose();
    return center;
  });
  expect(points[0].distanceTo(points[1])).toBeGreaterThan(1.06);
});

it('keeps a soft border and intermediate density, and freezes, hides and rewinds actual flock vertices', () => {
  const map = dustVeil();
  const { data, width: w } = map.image;
  expect(map.colorSpace).toBe(THREE.NoColorSpace);
  const alpha = new Set<number>();
  for (let i = 0; i < w * w; i++) {
    const a = data![4 * i + 3];
    alpha.add(a);
    if (i % w === 0 || i % w === w - 1 || i < w || i >= w * (w - 1)) expect(a).toBe(0);
  }
  expect(alpha.size).toBeGreaterThan(125);
  map.dispose();
  const f = makeSwallows();
  const p = f.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  f.sample(13.4, true, 0);
  const first = p.array.slice(),
    version = p.version;
  expect(f.mesh.visible).toBe(true);
  f.sample(13.4, true, 0);
  expect(p.version).toBe(version);
  for (let i = 0; i < 95; i++) {
    f.sample(13.4 + 0.001 * i, true, 1);
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j);
      if (v.y < 4 || !f.mesh.geometry.boundingSphere!.containsPoint(v))
        throw Error('bad flight at ' + v.toArray());
    }
  }
  expect(p.array.some((x, i) => x !== first[i])).toBe(true);
  f.sample(13.4, true, 0);
  expect(p.array).toEqual(first);
  f.sample(13.5, false, 1);
  expect(f.mesh.visible).toBe(false);
  f.sample(22, true, 1);
  expect(f.mesh.visible).toBe(false);
  f.dispose();
});
