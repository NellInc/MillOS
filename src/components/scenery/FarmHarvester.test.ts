// @vitest-environment node
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { COMBINE_BODY, COMBINE_PAINT, COMBINE_GRAIN, setHopperLevel } from './FarmHarvester';
import {
  makeGrainHeap,
  intakeDrum,
  INTAKE,
  runningGear,
  DRIVE,
  STEER,
  pickup,
  REEL_HEIGHT,
  REEL_Z,
} from './combineGeometry';
import {
  createHarvestSample,
  sampleFarmHarvest,
  HARVEST_LANES,
} from '../../simulation/farmHarvest';
import {
  cutStool,
  strawCrest,
  updateWindrow,
  populateResidue,
  placeStool,
  presentFeed,
  SWATH_COUNT,
  GRAIN_SHOOTS,
} from './harvestStraw';

it('keeps the rolled panels within their envelope with outward faces and unit shading normals', () => {
  const plot = new PlotGeometry();
  plot.rolled([1.42, 1.09, 1.02], [0, 0, 0], '#467888', 0.038);
  const geometry = plot.finish();
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  expect(position.count).toBe(44 * 3);
  expect(geometry.boundingBox!.getSize(new THREE.Vector3()).toArray()).toEqual(
    [1.42, 1.09, 1.02].map(Math.fround)
  );
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone(),
    n = a.clone();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    const outward = b.cross(c).normalize();
    expect(outward.dot(a)).toBeGreaterThan(0);
    for (let j = 0; j < 3; j++) {
      n.fromBufferAttribute(normal, i + j);
      expect(n.length()).toBeCloseTo(1, 5);
      expect(outward.dot(n)).toBeGreaterThan(0.5);
    }
  }
  geometry.dispose();
});

it('leaves the hopper open to its receiving floor across the whole mouth', () => {
  const body = new THREE.Mesh(COMBINE_BODY);
  const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  try {
    for (const x of [-0.69, -0.2, 0.5, 0.73]) {
      for (const z of [-1.54, -0.86, -0.31]) {
        down.ray.origin.set(x, 4, z);
        const bottom = down.intersectObject(body)[0]?.point.y;
        expect(bottom).toBeGreaterThan(2.49);
        expect(bottom).toBeLessThan(2.56);
      }
    }
  } finally {
    body.material.dispose();
  }
});

it('fills both flared walls through the cut and empties on the return, including a rewind', () => {
  const heap = new THREE.Mesh(makeGrainHeap());
  try {
    const p = heap.geometry.getAttribute('position'),
      n = heap.geometry.getAttribute('normal');
    heap.geometry.computeBoundingBox();
    const box = heap.geometry.boundingBox!;
    expect(box.min.y).toBe(0);
    expect(box.max.y).toBeGreaterThan(0.35);
    expect(p.array.every(Number.isFinite)).toBe(true);
    let up = 1;
    for (let i = 0; i < p.count; i++) up = Math.min(up, n.getY(i));
    expect(up).toBeGreaterThan(0.24);
    let last = 0;
    const sample = createHarvestSample();
    for (let i = 0; i <= 210; i++) {
      sampleFarmHarvest(9.5 + i / 120, sample);
      setHopperLevel(heap, sample.fraction, sample.growth);
      expect(heap.visible).toBe(sample.fraction > 0);
      const wall = (1.19 + (0.28 * (heap.position.y - 2.5115)) / 0.415) / Math.SQRT2;
      expect(box.max.x * heap.scale.x - wall).toBeCloseTo(0.004, 4);
      expect(box.max.z * heap.scale.z - wall * 0.863).toBeCloseTo(0.004, 4);
      const top = heap.position.y + box.max.y * heap.scale.y;
      expect(top).toBeGreaterThanOrEqual(last);
      expect(top).toBeLessThan(3.33);
      last = top;
    }
    expect(last).toBeGreaterThan(3.24);
    setHopperLevel(heap, 1, 1);
    expect(heap.visible).toBe(false);
    setHopperLevel(heap, 1, 0);
    expect(heap.visible).toBe(true);
    expect(heap.position.y + box.max.y * heap.scale.y).toBe(last);
  } finally {
    heap.geometry.dispose();
    heap.material.dispose();
  }
});

it('fills the open tank with kernels, with colour and relief wrapping at the same seams', () => {
  const texture = COMBINE_GRAIN.map as THREE.DataTexture;
  const normals = COMBINE_GRAIN.normalMap as THREE.DataTexture;
  const roughness = COMBINE_GRAIN.roughnessMap as THREE.DataTexture;
  expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
  expect(normals.colorSpace).toBe(THREE.NoColorSpace);
  expect(roughness.colorSpace).toBe(THREE.NoColorSpace);
  const data = texture.image.data as Uint8Array,
    normal = normals.image.data as Uint8Array,
    rough = roughness.image.data as Uint8Array;
  const n = texture.image.width;
  let occupied = 0,
    high = 0,
    low = 0,
    xTilt = 0,
    yTilt = 0,
    edge = 0,
    internal = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const a = data[i + 1];
      if (rough[i + 1] < 236) {
        occupied++;
        high += a;
      } else low += a;
      xTilt += Math.abs(normal[i] - 127.5);
      yTilt += Math.abs(normal[i + 1] - 127.5);
      const dx = Math.abs(a - data[4 * (y * n + ((x + 1) % n)) + 1]);
      const dy = Math.abs(a - data[4 * (((y + 1) % n) * n + x) + 1]);
      if (x === n - 1) edge += dx;
      else internal += dx;
      if (y === n - 1) edge += dy;
      else internal += dy;
    }
  }
  // A sparse dot in every cell left nearly nine tenths of the load bare.
  expect(occupied / (n * n)).toBeGreaterThan(0.6);
  expect(occupied / (n * n)).toBeLessThan(0.95);
  expect(high / occupied - low / (n * n - occupied)).toBeGreaterThan(25);
  expect(xTilt / yTilt).toBeGreaterThan(0.88);
  expect(xTilt / yTilt).toBeLessThan(1.12);
  expect((edge * (n - 1)) / internal).toBeLessThan(1.45);
});

it('joins both hopper walls to the combine under the rolled rim', () => {
  const mesh = new THREE.Mesh(COMBINE_BODY);
  try {
    for (const side of [-1, 1]) {
      for (const y of [1.96, 2.18, 2.34]) {
        const hits = new THREE.Raycaster(
          new THREE.Vector3(2 * side, y, -0.77),
          new THREE.Vector3(-side, 0, 0)
        ).intersectObject(mesh);
        expect(hits.some((hit) => hit.point.x * side > 0.62 && hit.point.x * side < 0.91)).toBe(
          true
        );
      }
    }
    for (const attribute of Object.values(COMBINE_BODY.attributes)) {
      expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
  } finally {
    mesh.material.dispose();
  }
});

it('grows windrows behind the tail, never ahead of it or in an uncut lane', () => {
  const material = new THREE.MeshLambertMaterial();
  const blades = new THREE.InstancedMesh(cutStool(), material, 1);
  const rows = new THREE.InstancedMesh(strawCrest(), material, SWATH_COUNT);
  try {
    const root = { x: HARVEST_LANES[0] + 0.375, z: -2, seed: 23.671, cut: 0.05 };
    populateResidue(blades, rows, [root], false);
    const matrix = new THREE.Matrix4();
    const p = blades.geometry.getAttribute('position');
    blades.getMatrixAt(0, matrix);
    const original = new THREE.Object3D();
    placeStool(original, root);
    original.updateMatrix();
    for (const [i, [x, z]] of GRAIN_SHOOTS.entries()) {
      const base = new THREE.Vector3();
      for (let j = 0; j < 3; j++)
        base.add(new THREE.Vector3().fromBufferAttribute(p, 6 * i + 2 * j));
      base.divideScalar(3).applyMatrix4(matrix);
      expect(
        base.distanceTo(new THREE.Vector3(x, 0, z).applyMatrix4(original.matrix))
      ).toBeLessThan(1e-6);
    }
    const pose = createHarvestSample();
    let changes = 0,
      previous = 0,
      first = false,
      last = false;
    for (let step = 0; step < 2100; step++) {
      sampleFarmHarvest(9.5 + step / 1200, pose);
      const feeding = updateWindrow(rows, pose);
      if (!feeding && pose.cutting) first = true;
      if (feeding && !pose.cutting) last = true;
      if (rows.count === previous) continue;
      expect(rows.count).toBe(previous + 1);
      rows.getMatrixAt(previous, matrix);
      const distance = (pose.z - matrix.elements[14]) * (pose.pass % 2 ? 1 : -1);
      expect(distance).toBeGreaterThan(3.3);
      expect(distance).toBeLessThan(3.6);
      expect(Math.abs(pose.x - matrix.elements[12])).toBeLessThan(0.2);
      previous = rows.count;
      changes++;
    }
    expect([first, last, changes]).toEqual([true, true, SWATH_COUNT]);
    sampleFarmHarvest(9.619, pose);
    updateWindrow(rows, pose);
    const held = rows.instanceMatrix.version;
    const state = rows.instanceMatrix.array.slice();
    updateWindrow(rows, pose);
    expect(rows.instanceMatrix.version).toBe(held);
    updateWindrow(rows, sampleFarmHarvest(10.218));
    updateWindrow(rows, pose);
    expect(rows.instanceMatrix.array).toEqual(state);
    updateWindrow(rows, sampleFarmHarvest(11.496));
    expect(rows.count).toBe(0);
    expect(
      blades.geometry.index!.count * 800 + rows.geometry.index!.count * SWATH_COUNT
    ).toBeLessThanOrEqual(43200 * 3);
  } finally {
    for (const mesh of [blades, rows]) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
  }
});

it('lights all six working optics and both rear lamps without making the bonnet glow', () => {
  const face = new THREE.Mesh(COMBINE_BODY);
  const lamp = COMBINE_PAINT.emissiveMap;
  expect(lamp).toBeInstanceOf(THREE.DataTexture);
  expect(lamp?.channel).toBe(1);
  expect(lamp?.colorSpace).toBe(THREE.SRGBColorSpace);
  expect(lamp?.minFilter).toBe(THREE.NearestFilter);
  expect(lamp?.generateMipmaps).toBe(false);
  const image = (lamp as THREE.DataTexture).image;
  const data = image.data!;
  function lens(x: number, y: number, side: number) {
    const hit = new THREE.Raycaster(
      new THREE.Vector3(x, y, side * 4),
      new THREE.Vector3(0, 0, -side)
    ).intersectObject(face)[0];
    expect(hit?.uv1).toBeDefined();
    const pixel = 4 * Math.floor(hit.uv1!.x * image.width);
    return [data[pixel], data[pixel + 1], data[pixel + 2]];
  }
  try {
    for (const s of [-1, 1]) {
      for (const x of [0.43, 0.574, 0.718]) {
        const [r, g, b] = lens(s * x, 2.71, 1);
        expect(r).toBeGreaterThanOrEqual(250);
        expect(g).toBeGreaterThan(218);
        expect(b).toBeGreaterThan(172);
      }
      const [r, g, b] = lens(s * 0.651, 1.483, -1);
      expect(r).toBeGreaterThan(180);
      expect(g + b).toBeLessThan(r / 2);
    }
    expect(lens(0, 2.837, 1)).toEqual([0, 0, 0]);
  } finally {
    face.material.dispose();
  }
});

it('keeps both tyre treads and the reel clear of the body through a full rotation', () => {
  const p = COMBINE_BODY.getAttribute('position');
  const index = COMBINE_BODY.getIndex()!;
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone(),
    hit = a.clone();
  function clearance(moving: THREE.BufferGeometry, y: number, z: number, hub: number) {
    const ring = moving.getAttribute('position');
    let inner = Infinity,
      outer = 0,
      radius = 0;
    for (let i = 0; i < ring.count; i++) {
      const r = Math.hypot(ring.getY(i), ring.getZ(i));
      if (r <= hub) continue; // shaft and bearings engage by design
      const x = Math.abs(ring.getX(i));
      inner = Math.min(inner, x);
      outer = Math.max(outer, x);
      radius = Math.max(radius, r);
    }
    moving.dispose();
    // Conservative full rotation: distance from the axis to every fixed
    // triangle spanning the drum or a tyre, including the long face interiors.
    const axis = new THREE.Ray(new THREE.Vector3(-3, y, z), new THREE.Vector3(1, 0, 0));
    let nearest = Infinity;
    expect(radius).toBeGreaterThan(hub);
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      b.fromBufferAttribute(p, index.getX(i + 1));
      c.fromBufferAttribute(p, index.getX(i + 2));
      const lo = Math.min(a.x, b.x, c.x),
        hi = Math.max(a.x, b.x, c.x);
      if (lo > outer || hi < -outer || (lo > -inner && hi < inner)) continue;
      if (axis.intersectTriangle(a, b, c, false, hit)) return -radius;
      nearest = Math.min(
        nearest,
        axis.distanceSqToSegment(a, b),
        axis.distanceSqToSegment(b, c),
        axis.distanceSqToSegment(c, a)
      );
    }
    return Math.sqrt(nearest) - radius;
  }
  expect(clearance(pickup(), REEL_HEIGHT, REEL_Z, 0.115)).toBeGreaterThan(0.01);
  expect(clearance(intakeDrum(), INTAKE.y, INTAKE.z, 0.119)).toBeGreaterThan(0.01);
  for (const wheel of [DRIVE, STEER])
    expect(
      clearance(runningGear(wheel), wheel.radius, wheel.z, wheel.radius * 0.6)
    ).toBeGreaterThan(0.01);
});

it('shows the cream inlay on both divider cheeks, outside the rolled red lip', () => {
  const face = new THREE.Mesh(COMBINE_BODY);
  const pigment = COMBINE_BODY.getAttribute('color');
  try {
    for (const side of [-1, 1]) {
      const hit = new THREE.Raycaster(
        new THREE.Vector3(side * 2, 0.33, 1.85),
        new THREE.Vector3(-side, 0, 0)
      ).intersectObject(face)[0];
      expect(hit.face).toBeDefined();
      expect(new THREE.Color().fromBufferAttribute(pigment, hit.face!.a).getHex()).toBe(0xfbe6b1);
    }
  } finally {
    face.material.dispose();
  }
});

it('follows only the next cut on a seek, including the first approach and reversal', () => {
  const feed = new THREE.Vector4();
  const point = (x: number, z: number) => ({ x, z, seed: 0 });
  const a = HARVEST_LANES[0],
    b = HARVEST_LANES[1];
  const stools = [point(b, 6.9), point(a, 6.95), point(a, 6.85), point(a, -7.68)];
  const show = (time: number, count: number, reduced = false) => {
    const pose = sampleFarmHarvest(9.5 + time / 120);
    presentFeed(feed, stools, count, pose, 162, reduced);
    return feed.clone();
  };
  expect(show(0, 4).z).toBe(0);
  const approaching = show(0.32, 4);
  expect(approaching.x).toBe(3);
  expect(approaching.z).toBeGreaterThan(0);
  expect(approaching.z).toBeLessThan(1);
  const last = show(16, 3);
  expect(last.x).toBe(1);
  expect(last.z).toBe(1);
  expect(show(24, 1).x).toBe(1);
  const reverse = show(27.5, 1);
  expect(reverse.x).toBe(0);
  expect(reverse.z).toBe(-1);
  expect(show(16, 3, true).z).toBe(0);
  expect(show(213, 0).z).toBe(0);
  expect(show(16, 3)).toEqual(last);
});

it('turns both flights towards the centre inside the gap below the reel', () => {
  const auger = new THREE.Mesh(intakeDrum());
  const reel = pickup();
  try {
    function reach(mesh: THREE.BufferGeometry) {
      const p = mesh.getAttribute('position');
      let r = 0;
      for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getY(i), p.getZ(i)));
      return r;
    }
    const gap = Math.hypot(REEL_HEIGHT - INTAKE.y, REEL_Z - INTAKE.z);
    expect(gap - reach(auger.geometry) - reach(reel)).toBeGreaterThan(0.01);
    // A fixed sightline just outside the core. The nearest turn of each
    // flight must advance towards the feeder as the two halves turn together.
    function ridge(side: number, angle: number) {
      auger.rotation.x = angle;
      auger.updateMatrixWorld();
      return Math.abs(
        new THREE.Raycaster(
          new THREE.Vector3(side * 1.6, 0.145, 0),
          new THREE.Vector3(-side, 0, 0)
        ).intersectObject(auger)[0].point.x
      );
    }
    for (const s of [-1, 1]) {
      const before = ridge(s, 0);
      expect(before).toBeGreaterThan(1.05);
      expect(ridge(s, 0.8)).toBeLessThan(before - 0.05);
    }
  } finally {
    auger.geometry.dispose();
    auger.material.dispose();
    reel.dispose();
  }
});
