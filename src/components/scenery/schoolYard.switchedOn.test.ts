import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F8'));
const { SCHOOL_YARD, SCHOOL_YARD_LAID, inRealmPatch } =
  await import('../../constants/publicRealmLayout');
const { VILLAGE_REALM_GEOMETRY } = await import('./WorldPublicRealm');
const { SCHOOLYARD_CRAFT_GEOMETRY } = await import('../VillageArea');

const mesh = new THREE.Mesh(VILLAGE_REALM_GEOMETRY.paving, new THREE.MeshBasicMaterial());
const down = new THREE.Raycaster();
const faces = (x: number, z: number) => {
  down.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
  return down.intersectObject(mesh).length;
};
const { minX, maxX, minZ, maxZ, house, margin } = SCHOOL_YARD;
const laidOn = (x: number, z: number, by = 0) =>
  SCHOOL_YARD_LAID.some((patch) => inRealmPatch(x, z, patch, by));

it('paves the school yard once over, round the schoolhouse, with grass at its walls', () => {
  let [paved, asked] = [0, 0];
  for (let x = minX + 0.13; x < maxX; x += 0.61)
    for (let z = minZ + 0.17; z < maxZ; z += 0.53) {
      if (x > house.minX - 1 && x < house.maxX + 1 && z > house.minZ - 1 && z < house.maxZ + 1)
        continue;
      if (laidOn(x, z)) continue;
      const found = faces(x, z);
      expect(found, `${x},${z}`).toBeLessThan(2);
      asked++;
      paved += found;
    }
  // All but the odd ray that falls down a joint.
  expect(paved / asked).toBeGreaterThan(0.9);
  // Grass between the paving and the three walls (z 32.1 and 47.9, x 29).
  for (const [x, z] of [
    [22, minZ - margin - 0.3],
    [22, maxZ + margin + 0.3],
    [maxX + margin + 0.2, 40],
  ])
    expect(faces(x, z)).toBe(0);
});

// The paving is drawn over what is lower than about 6 cm: the hopscotch and the
// swings' mat once lay in the yard and could not be seen.
it('leaves out every flat thing that lies in the yard', () => {
  // As the village stands it: <School position={[22, 0, 40]} rotation={-Math.PI / 2} />
  const craft = SCHOOLYARD_CRAFT_GEOMETRY.clone()
    .rotateY(-Math.PI / 2)
    .translate(22, 0, 40);
  const p = craft.getAttribute('position');
  const index = craft.getIndex();
  const step = 0.08;
  const across = Math.ceil((maxX + margin - minX) / step);
  const along = Math.ceil((maxZ + margin * 2 - minZ) / step);
  // The highest thing over each spot of the yard.
  const top = new Float32Array(across * along).fill(-1);
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const face = new THREE.Triangle(...(corner as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
  const normal = new THREE.Vector3();
  const [a, b, c] = corner;
  const spot = (v: number, from: number, last: number) =>
    Math.min(last, Math.max(0, Math.floor((v - from) / step)));
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    corner.forEach((v, k) => v.fromBufferAttribute(p, index ? index.getX(i + k) : i + k));
    const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(area) < 1e-9) continue;
    // The sloping foot of a lamp is no flat thing.
    const level = Math.abs(face.getNormal(normal).y) > 0.95;
    const [j0, j1] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)].map((v) =>
      spot(v, minX, across - 1)
    );
    const [k0, k1] = [Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)].map((v) =>
      spot(v, minZ - margin, along - 1)
    );
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++) {
        const x = minX + (j + 0.5) * step,
          z = minZ - margin + (k + 0.5) * step;
        const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / area;
        const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const y = level ? u * a.y + v * b.y + (1 - u - v) * c.y : 1;
        if (y > top[k * across + j]) top[k * across + j] = y;
      }
  }
  const missed: string[] = [];
  let low = 0;
  top.forEach((y, n) => {
    if (y < 0 || y > 0.06) return;
    const x = minX + ((n % across) + 0.5) * step,
      z = minZ - margin + (Math.floor(n / across) + 0.5) * step;
    low++;
    if (!laidOn(x, z, 0.02)) missed.push(`${x.toFixed(2)},${z.toFixed(2)} at ${y.toFixed(3)}`);
  });
  expect(low).toBeGreaterThan(1000);
  expect(missed).toEqual([]);
  // And no stone or brick of the paving is left there.
  for (const { x, z, halfX, halfZ } of SCHOOL_YARD_LAID)
    for (const u of [-0.98, -0.5, 0, 0.5, 0.98])
      for (const v of [-0.98, -0.5, 0, 0.5, 0.98])
        expect(faces(x + u * halfX, z + v * halfZ), `${x},${z}`).toBe(0);
});
