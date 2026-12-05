// @vitest-environment node
import { test, expect } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GENERATED_ASSETS } from './normalize-model-assets.mjs';
import { decodeRGB } from './refine-authored-png.mjs';
import { SCHOOL_BELL_PIVOT } from '../src/components/scenery/schoolBellGeometry';

const civic = GENERATED_ASSETS.filter(
  (s) => s.preparationScript === 'scripts/blender/refine_civic_props.py'
);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
});
async function assembly(id) {
  const spec = GENERATED_ASSETS.find((s) => s.id === id);
  const doc = await io.read(`public/models/${spec.area}/${spec.slug}.glb`);
  const meshes = [];
  for (const node of doc.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(p.getAttribute('POSITION').getArray(), 3)
      );
      geometry.setIndex(new THREE.BufferAttribute(p.getIndices().getArray(), 1));
      geometry.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
      meshes.push(
        new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      );
    }
  }
  return { doc, meshes };
}
function heightAt(meshes, x, z) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObjects(meshes, false)[0]?.point.y;
}
function dispose(meshes) {
  for (const mesh of meshes) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}

test('crafted civic delivery remains one instancable material and mesh, with finite geometry', async () => {
  // 15 since 2026-11-28: the hay bale moved to its own sand3d authoring script
  // (scripts/blender/authored/haybale-body.py, D-121); its tests are below.
  expect(civic).toHaveLength(15);
  for (const spec of civic) {
    expect(spec.yaw, spec.id).toBe(0);
    const { doc, meshes } = await assembly(spec.id);
    expect(doc.getRoot().listMaterials(), spec.id).toHaveLength(1);
    expect(doc.getRoot().listMeshes(), spec.id).toHaveLength(1);
    for (const accessor of doc.getRoot().listAccessors()) {
      expect(Array.from(accessor.getArray()).every(Number.isFinite), spec.id).toBe(true);
    }
    dispose(meshes);
  }
}, 60000);

test('hay bale shoulders and both end caps face outward with back-face culling', async () => {
  const { meshes } = await assembly('farm-haybale');
  for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
  try {
    for (const [from, direction, axis, sign, minimum] of [
      [[2, 0.66, 0.2], [-1, 0, 0], 'x', 1, 0.6],
      [[-2, 0.66, 0.2], [1, 0, 0], 'x', -1, 0.6],
      [[0.12, 2, 0.2], [0, -1, 0], 'y', 1, 1.25],
      // The ends are dished 60 mm with the wound roll standing in the dish
      // (haybale-body.py), so an end ray lands inside the rim plane, not on it.
      [[0.13, 0.78, 2], [0, 0, -1], 'z', 1, 0.62],
      [[0.13, 0.78, -2], [0, 0, 1], 'z', -1, 0.62],
    ]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...direction));
      const hit = ray.intersectObjects(meshes, false)[0];
      expect(hit, `${axis} ${sign} outward surface`).toBeDefined();
      expect(hit.point[axis] * sign, `${axis} ${sign} outward surface`).toBeGreaterThan(minimum);
      // Culled from behind, a ray only finds a front face: it must face the ray.
      expect(
        hit.face.normal.dot(new THREE.Vector3(...direction)),
        `${axis} ${sign} faces out`
      ).toBeLessThan(0);
    }
  } finally {
    dispose(meshes);
  }
});

test('waste-bin rim surrounds an actually open liner', async () => {
  const { meshes } = await assembly('world-waste-bin');
  expect(heightAt(meshes, 0, 0)).toBeLessThan(0.2);
  expect(heightAt(meshes, 0.25, 0)).toBeGreaterThan(0.75);
  dispose(meshes);
});

test('fountain and pond retain the measured water datums consumed by live overlays', async () => {
  for (const [id, x, expected] of [
    ['village-fountain', 1, 1.25],
    ['village-duckpond', 0, 0.8],
  ]) {
    const { meshes } = await assembly(id);
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    expect(heightAt(meshes, x, 0), id).toBeCloseTo(expected, 3);
    dispose(meshes);
  }
});

test('sign face stays behind runtime lettering and shelter advert planes remain unobstructed', async () => {
  const sign = await assembly('world-info-sign');
  const signBounds = new THREE.Box3();
  for (const mesh of sign.meshes) signBounds.expandByObject(mesh);
  expect(signBounds.max.z).toBeLessThan(0.12);
  dispose(sign.meshes);
  const shelter = await assembly('world-bus-shelter');
  const ray = new THREE.Raycaster(new THREE.Vector3(5, 1.4, 0), new THREE.Vector3(-1, 0, 0));
  expect(ray.intersectObjects(shelter.meshes)[0].point.x).toBeLessThan(2.01);
  expect(ray.intersectObjects(shelter.meshes)[0].point.x).toBeGreaterThan(1.98);
  dispose(shelter.meshes);
});

// One measured underside point per rebuilt roof slope, in the prepared GLB's
// Y-up source coordinates. These rays caught the missing undersides concealed
// by two-sided modelling previews. Always intersect the delivered assembly.
const roofUndersideProbes = {
  'farm-barn': [
    [-0.142, 0.2456667, 0.1633333],
    [-0.2963333, 0.07, 0.1633333],
    [-0.4213333, -0.0853333, 0.1633333],
    [0.142, 0.2456667, -0.1633333],
    [0.2963333, 0.07, -0.1633333],
    [0.4213333, -0.0853333, -0.1633333],
  ],
  'farm-coop': [
    [-0.0813816, 0.2185341, 0.2334904],
    [-0.2877239, 0.2185341, -0.2334269],
  ],
  'farm-farmhouse': [
    [0.1306667, 0.0926667, 0.3133333],
    [-0.1736667, 0.0926667, -0.3133333],
  ],
};

test('rebuilt roof slopes have physical upper and lower faces with back-face culling', async () => {
  for (const [id, probes] of Object.entries(roofUndersideProbes)) {
    const spec = GENERATED_ASSETS.find((s) => s.id === id);
    const source = await io.read(`assets/source/models/${spec.area}/${spec.preparedSource}`);
    const { doc, meshes } = await assembly(id);
    const sourceNode = source
      .getRoot()
      .listNodes()
      .find((node) => node.getMesh());
    const deliveryNode = doc
      .getRoot()
      .listNodes()
      .find((node) => node.getMesh());
    // Read the real normalization transform, including yaw, scale and centring.
    const transform = new THREE.Matrix4()
      .fromArray(deliveryNode.getWorldMatrix())
      .multiply(new THREE.Matrix4().fromArray(sourceNode.getWorldMatrix()).invert());
    for (const material of doc.getRoot().listMaterials()) {
      expect(material.getDoubleSided(), id).toBe(false);
    }
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    try {
      for (const [x, y, z] of probes) {
        for (const [offset, directionY] of [
          [0, 1],
          [0.026, -1],
        ]) {
          const origin = new THREE.Vector3(x, y + offset, z).applyMatrix4(transform);
          const end = new THREE.Vector3(x, y + offset + directionY * 0.03, z).applyMatrix4(
            transform
          );
          const direction = end.clone().sub(origin).normalize();
          const ray = new THREE.Raycaster(origin, direction, 0, end.distanceTo(origin));
          expect(
            ray.intersectObjects(meshes, false).length,
            `${id} ${directionY > 0 ? 'underside' : 'top'} ${x},${z}`
          ).toBeGreaterThan(0);
        }
      }
    } finally {
      dispose(meshes);
    }
  }
}, 60000);

function downwardHit(meshes, x, z, fromY) {
  return new THREE.Raycaster(
    new THREE.Vector3(x, fromY, z),
    new THREE.Vector3(0, -1, 0)
  ).intersectObjects(meshes, false)[0]?.point.y;
}

function horizontalRuns(meshes, from, to, originY, minimumY) {
  let runs = 0;
  let occupied = false;
  for (let i = 0; i <= 600; i++) {
    const z = from + ((to - from) * i) / 600;
    const hit = downwardHit(meshes, 0, z, originY);
    const next = hit !== undefined && hit >= minimumY;
    if (next && !occupied) runs++;
    occupied = next;
  }
  return runs;
}

test('concept well has an open bore and a genuinely hollow suspended bucket', async () => {
  const { meshes } = await assembly('village-wishingwell');
  try {
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    // Below the roof/windlass: the bore remains open beside the bucket.
    expect(downwardHit(meshes, 0.4, 0.2, 1.2)).toBeLessThan(0.2);
    const floor = downwardHit(meshes, 0.065, 0.045, 1.2);
    const rim = downwardHit(meshes, 0.17, 0.04, 1.2);
    expect(floor).toBeGreaterThan(0.77);
    expect(floor).toBeLessThan(0.84);
    expect(rim).toBeGreaterThan(1.02);
    expect(rim).toBeLessThan(1.08);
    // The centre of the windlass now has real rope relief, not a colour stripe.
    expect(downwardHit(meshes, 0, 0, 1.7)).toBeGreaterThan(1.5);
  } finally {
    dispose(meshes);
  }
});

test('concept garden has grounded varied cabbage heads and three tall cane stations', async () => {
  const { meshes } = await assembly('farm-gardenbed');
  try {
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    const heads = [-0.93, 0, 0.93].map((x) => downwardHit(meshes, x, -0.66, 2));
    for (const height of heads) {
      expect(height).toBeGreaterThan(0.6);
      expect(height).toBeLessThan(0.7);
    }
    expect(Math.max(...heads) - Math.min(...heads)).toBeGreaterThan(0.01);
    for (const x of [-1.05, 0, 1.05]) {
      expect(downwardHit(meshes, x, 0.73, 2)).toBeCloseTo(1.233, 3);
    }
    // Above-soil hits with back-face culling catch inverted furrow triangles.
    // Unit-length normals alone passed while these ridges rendered as black cuts.
    for (const z of [-0.405, 0.247]) {
      const ridge = downwardHit(meshes, -1.23, z, 0.5);
      expect(ridge).toBeGreaterThan(0.408);
      expect(ridge).toBeLessThan(0.43);
    }
    // The root zone retains visible soil and open space between crop stations.
    expect(downwardHit(meshes, 0.525, -0.66, 2)).toBeLessThan(0.41);
    expect(downwardHit(meshes, 0.525, 0.73, 2)).toBeLessThan(0.41);
  } finally {
    dispose(meshes);
  }
});

test('refined furniture retains separate open slats rather than a solid cover', async () => {
  for (const [id, from, to, originY, minimumY, count] of [
    ['world-park-bench', -0.3, 0.3, 0.55, 0.44, 4],
    ['world-picnic-table', -0.4, 0.4, 1, 0.75, 5],
  ]) {
    const { meshes } = await assembly(id);
    try {
      expect(horizontalRuns(meshes, from, to, originY, minimumY), id).toBe(count);
    } finally {
      dispose(meshes);
    }
  }
});

test('concept asset normals are finite unit vectors and source envelopes survive delivery', async () => {
  for (const id of [
    'village-wishingwell',
    'farm-gardenbed',
    'world-park-bench',
    'world-picnic-table',
  ]) {
    const spec = GENERATED_ASSETS.find((s) => s.id === id);
    const { doc, meshes } = await assembly(id);
    try {
      const source = await io.read(`assets/source/models/${spec.area}/${spec.preparedSource}`);
      const bounds = (document) => {
        const box = new THREE.Box3();
        for (const node of document.getRoot().listNodes()) {
          const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
          for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
            const positions = primitive.getAttribute('POSITION').getArray();
            for (let i = 0; i < positions.length; i += 3) {
              box.expandByPoint(new THREE.Vector3().fromArray(positions, i).applyMatrix4(matrix));
            }
          }
        }
        return box;
      };
      const sourceSize = bounds(source).getSize(new THREE.Vector3());
      const deliveryBounds = bounds(doc);
      expect(deliveryBounds.getSize(new THREE.Vector3()).distanceTo(sourceSize), id).toBeLessThan(
        1e-5
      );
      expect(Math.abs(deliveryBounds.min.y), id).toBeLessThan(1e-5);
      for (const mesh of doc.getRoot().listMeshes()) {
        for (const primitive of mesh.listPrimitives()) {
          const normals = primitive.getAttribute('NORMAL').getArray();
          for (let i = 0; i < normals.length; i += 3) {
            expect(
              Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1),
              id
            ).toBeLessThan(1e-5);
          }
        }
      }
    } finally {
      dispose(meshes);
    }
  }
});

test('picnic stretcher pegs project through the timber faces rather than hiding inside', async () => {
  const { meshes } = await assembly('world-picnic-table');
  try {
    for (const x of [-0.58, 0.58]) {
      for (const side of [-1, 1]) {
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x, 0.3453, side * 0.15),
          new THREE.Vector3(0, 0, -side)
        ).intersectObjects(meshes, false);
        expect(hits.length).toBeGreaterThan(0);
        // Timber half-depth is 0.04182 m; peg ends must visibly clear it.
        expect(Math.abs(hits[0].point.z)).toBeGreaterThan(0.048);
        expect(Math.abs(hits[0].point.z)).toBeLessThan(0.06);
      }
    }
  } finally {
    dispose(meshes);
  }
});

test('shelter seating is beside the rear glass and leaves the front approach open', async () => {
  const { meshes } = await assembly('world-bus-shelter');
  try {
    for (const x of [-1, 0.4, 1]) {
      expect(downwardHit(meshes, x, -0.55, 1.2)).toBeCloseTo(0.522, 2);
      expect(downwardHit(meshes, x, 0.55, 1.2)).toBeLessThan(0.12);
      expect(downwardHit(meshes, x, -0.8, 1.2)).toBeGreaterThan(0.97);
    }
  } finally {
    dispose(meshes);
  }
});

test('postbox letter aperture has real recess depth beneath the rain hood', async () => {
  const { meshes } = await assembly('village-postbox');
  try {
    const front = (height) =>
      new THREE.Raycaster(
        new THREE.Vector3(0, height, 1),
        new THREE.Vector3(0, 0, -1)
      ).intersectObjects(meshes, false)[0].point.z;
    expect(front(1.23)).toBeGreaterThan(0.2);
    expect(front(1.23)).toBeLessThan(0.27);
    expect(front(1.16) - front(1.23)).toBeGreaterThan(0.06);
    expect(front(1.277)).toBeGreaterThan(0.32);
  } finally {
    dispose(meshes);
  }
});

test('postbox aperture returns bury the cut ends of the pillar shell', async () => {
  // The shell is cut from 240 to 300 degrees; its cut ends face (+-.866, 0, .5).
  // Single-sided, any ray that reaches one shows a lit sliver beside the slot.
  const { meshes } = await assembly('village-postbox');
  try {
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    const ray = new THREE.Raycaster();
    let exposed = 0;
    for (let vx = -1.2; vx <= 1.2; vx += 0.2) {
      for (const vy of [1.0, 1.23, 1.6]) {
        const eye = new THREE.Vector3(vx, vy, 1.6);
        for (let x = 0.138; x <= 0.162; x += 0.002) {
          for (let y = 1.208; y <= 1.252; y += 0.004) {
            for (const side of [-1, 1]) {
              const target = new THREE.Vector3(side * x, y, 0.258);
              ray.set(eye, target.clone().sub(eye).normalize());
              const hit = ray.intersectObjects(meshes, false)[0];
              const n = hit?.face?.normal;
              if (n && Math.abs(Math.abs(n.x) - 0.866) < 0.02 && Math.abs(n.z - 0.5) < 0.02)
                exposed++;
            }
          }
        }
      }
    }
    expect(exposed).toBe(0);
  } finally {
    dispose(meshes);
  }
  // 11,232 unaccelerated raycasts against the whole postbox, so the run time
  // tracks machine load. Measured alone 2026-10-20 (--maxWorkers=1, -t on this
  // test) at 66-75 runnable per core: 183, 202, 216, 225 and 284 s, against the
  // old fixed 60 s. 900 s is a hang guard about 3x the worst loaded run.
}, 900_000);

test('four fountain scuppers have open channels between their floors and hoods', async () => {
  const { meshes } = await assembly('village-fountain');
  try {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const direction = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
      const start = new THREE.Vector3(Math.cos(a) * 2, 2.531, Math.sin(a) * 2);
      const hit = new THREE.Raycaster(start, direction).intersectObjects(meshes, false)[0];
      expect(Math.hypot(hit.point.x, hit.point.z)).toBeLessThan(0.2);
      const x = Math.cos(a) * 0.75;
      const z = Math.sin(a) * 0.75 * (3.18 / 3.145);
      expect(downwardHit(meshes, x, z, 2.53)).toBeCloseTo(2.509, 3);
      expect(downwardHit(meshes, x, z, 2.7)).toBeCloseTo(2.5975, 3);
    }
  } finally {
    dispose(meshes);
  }
});

test('shop display loaves have rounded crowns inside the retained shallow window recess', async () => {
  const { doc, meshes } = await assembly('village-shop');
  try {
    const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    const positions = primitive.getAttribute('POSITION');
    const uv = primitive.getAttribute('TEXCOORD_0');
    const loaves = [];
    for (let i = 0; i < positions.getCount(); i++) {
      const [u, v] = uv.getElement(i, []);
      // The amber atlas slot, after the glTF V-axis conversion, belongs only
      // to these five display loaves in the delivered shop.
      if (u >= 0.75 && u < 1 && v >= 0.25 && v < 0.5) loaves.push(positions.getElement(i, []));
    }
    loaves.sort((a, b) => a[0] - b[0]);
    const groups = [];
    for (const point of loaves) {
      if (!groups.length || point[0] - groups.at(-1).at(-1)[0] > 0.1) groups.push([]);
      groups.at(-1).push(point);
    }
    expect(groups).toHaveLength(5);
    for (const points of groups) {
      const bounds = new THREE.Box3().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
      const size = bounds.getSize(new THREE.Vector3());
      expect(size.x).toBeLessThan(0.28);
      expect(size.y).toBeLessThan(0.121);
      expect(size.z).toBeLessThan(0.019);
      expect(new Set(points.map((p) => p[2].toFixed(6))).size).toBeGreaterThan(5);
      const centre = bounds.getCenter(new THREE.Vector3());
      const crown = points.find(
        (p) =>
          Math.abs(p[0] - centre.x) < 0.001 && Math.abs(p[1] - centre.y) < 0.001 && p[2] > centre.z
      );
      expect(crown?.[2]).toBeCloseTo(bounds.max.z, 5);
      expect(
        points.some(
          (p) => Math.abs(p[0] - bounds.max.x) < 0.001 && Math.abs(p[1] - bounds.max.y) < 0.001
        )
      ).toBe(false);
    }
  } finally {
    dispose(meshes);
  }
});

// The earlier Neuchatel draft was superseded by Nell's Neuschwanstein correction.
// Pin the actual delivered architecture, its silhouette and traversable openings.
test('Neuschwanstein castle preserves the landmark envelope with matte stone and slate', async () => {
  const { doc, meshes } = await assembly('village-castle');
  try {
    const bounds = new THREE.Box3();
    for (const mesh of meshes) bounds.expandByObject(mesh);
    const size = bounds.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(38.7, 2);
    expect(size.z).toBeCloseTo(38.3479, 2);
    expect(size.y).toBeCloseTo(41.9, 2);
    const material = doc.getRoot().listMaterials()[0];
    expect(doc.getRoot().listMaterials()).toHaveLength(1);
    expect(material.getMetallicFactor()).toBe(0);
    expect(material.getRoughnessFactor()).toBeGreaterThanOrEqual(0.85);
    expect(material.getEmissiveFactor()).toEqual([0, 0, 0]);
    expect(doc.getRoot().getAsset().copyright).toContain('Neuschwanstein');
  } finally {
    dispose(meshes);
  }
});

test('Neuschwanstein castle has one exposed paving surface above its supporting masonry', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    for (const [x, z] of [
      [6, 4.5],
      [3.1, -6.2],
      [7.2, 11.1],
    ]) {
      const hits = new THREE.Raycaster(
        new THREE.Vector3(x, 50, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes);
      const court = hits.filter((hit) => Math.abs(hit.point.y - 3.2) < 0.001);
      expect(court, `exposed court at ${x}, ${z}`).toHaveLength(1);
    }
  } finally {
    dispose(meshes);
  }
});

test('Neuschwanstein castle has an open court, through gateway and supported arcade', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    const down = (x, z) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, 50, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes)[0]?.point.y;
    for (const z of [4.5, -5.5]) expect(down(6, z), `court ${z}`).toBeCloseTo(3.2, 2);
    for (const y of [4.1, 5.2, 6.8]) {
      const passage = new THREE.Raycaster(
        new THREE.Vector3(7.2, y, 16),
        new THREE.Vector3(0, 0, -1)
      ).intersectObjects(meshes)[0];
      expect(passage?.point.z ?? -Infinity, `gateway height ${y}`).toBeLessThan(5);
    }
    const lintel = new THREE.Raycaster(
      new THREE.Vector3(7.2, 8.5, 20),
      new THREE.Vector3(0, 0, -1)
    ).intersectObjects(meshes)[0];
    expect(lintel.point.z).toBeGreaterThan(15.4);
    const arcade = new THREE.Raycaster(
      new THREE.Vector3(6, 10, 2),
      new THREE.Vector3(1, 0, 0)
    ).intersectObjects(meshes)[0];
    expect(arcade.point.x).toBeGreaterThan(10.5);
  } finally {
    dispose(meshes);
  }
});

test('Neuschwanstein castle has a steep palas roof and one dominant round tower', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    const top = (x, z) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, 50, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes)[0].point.y;
    expect(top(-5, -4)).toBeGreaterThan(34.7);
    expect(top(-11, -4)).toBeLessThan(27);
    expect(top(2.05, -14)).toBeCloseTo(41.9, 2);
    expect(top(12.65, -10.6)).toBeCloseTo(29.6, 2);
    expect(top(-11.5, 8)).toBeCloseTo(33.8, 2);
    expect(top(1.5, 8)).toBeCloseTo(32.8, 2);
  } finally {
    dispose(meshes);
  }
});

test('Neuschwanstein geometry is finite, front-facing and seated on the original datum', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    for (const mesh of meshes) {
      expect(Array.from(mesh.geometry.attributes.position.array).every(Number.isFinite)).toBe(true);
      mesh.material.side = THREE.FrontSide;
    }
    const gable = new THREE.Raycaster(
      new THREE.Vector3(-5, 30.7, 20),
      new THREE.Vector3(0, 0, -1)
    ).intersectObjects(meshes)[0];
    expect(gable.point.z).toBeGreaterThan(9.39);
    expect(gable.point.z).toBeLessThan(9.55);
    const underside = new THREE.Raycaster(
      new THREE.Vector3(-11.7, 24.9, -4),
      new THREE.Vector3(0, 1, 0)
    ).intersectObjects(meshes)[0];
    expect(underside.point.y).toBeCloseTo(25, 2);
    const { createCastleStepsGeometry } = await import('../src/components/scenery/CastleSteps');
    const { CASTLE_STEPS } = await import('../src/constants/castleAccess');
    const steps = new THREE.Mesh(createCastleStepsGeometry(), new THREE.MeshBasicMaterial());
    meshes.push(steps);
    steps.updateMatrixWorld();
    for (const step of CASTLE_STEPS) {
      const z = (step.minZ + step.maxZ) / 2;
      const hit = new THREE.Raycaster(
        new THREE.Vector3(7.2, 5, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes)[0];
      expect(hit?.point.y, `actual assembly tread at ${z}`).toBeCloseTo(step.height, 4);
    }
  } finally {
    dispose(meshes);
  }
});

test('castle blue spires have flared curved profiles rather than straight cones', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    const hit = new THREE.Raycaster(
      new THREE.Vector3(8, 35.5 + (41.9 - 35.5) * 0.15, -14),
      new THREE.Vector3(-1, 0, 0)
    ).intersectObjects(meshes)[0];
    expect(hit.point.x - 2.05).toBeCloseTo((1.85 + 0.29) * 0.74, 2);
    expect(hit.point.x - 2.05).toBeLessThan((1.85 + 0.29) * 0.85);
    const shoulder = new THREE.Raycaster(
      new THREE.Vector3(-5 + (13.8 / 2) * 0.74, 40, -4),
      new THREE.Vector3(0, -1, 0)
    ).intersectObjects(meshes)[0];
    expect(shoulder.point.y).toBeCloseTo(25 + 9.8 * 0.15, 2);
  } finally {
    dispose(meshes);
  }
});

test('white portal turrets are circular and retain the open gateway', async () => {
  const { meshes } = await assembly('village-castle');
  try {
    for (const x of [-0.5, 14.9]) {
      const front = (dx) =>
        new THREE.Raycaster(
          new THREE.Vector3(x + dx, 12.4, 20),
          new THREE.Vector3(0, 0, -1)
        ).intersectObjects(meshes)[0]?.point.z;
      expect(front(0)).toBeCloseTo(14.1 + 1.18, 2);
      expect(front(0.9)).toBeLessThan(front(0) - 0.35);
      expect(
        new THREE.Raycaster(
          new THREE.Vector3(x, 30, 14.1),
          new THREE.Vector3(0, -1, 0)
        ).intersectObjects(meshes)[0].point.y
      ).toBeCloseTo(17.2, 2);
    }
  } finally {
    dispose(meshes);
  }
});

test('the prepared castle atlas restores white stone and blue slate without emissive colour', async () => {
  const doc = await io.read('assets/source/models/village/castle-neuschwanstein-authored.glb');
  const material = doc.getRoot().listMaterials()[0];
  const texture = material.getBaseColorTexture();
  expect(texture.getMimeType()).toBe('image/png');
  const { raw, width, height } = decodeRGB(texture.getImage());
  const slotMean = (slot) => {
    const x = (((slot % 4) + 0.5) * width) / 4;
    const y = ((3 - Math.floor(slot / 4) + 0.5) * height) / 4;
    const sum = [0, 0, 0];
    for (let dy = -16; dy < 16; dy++)
      for (let dx = -16; dx < 16; dx++) {
        const offset = ((y + dy) * width + x + dx) * 3;
        for (let c = 0; c < 3; c++) sum[c] += raw[offset + c] / 1024;
      }
    return sum;
  };
  for (const slot of [0, 13]) expect(Math.min(...slotMean(slot))).toBeGreaterThan(225);
  for (const slot of [2, 8]) {
    const [r, g, b] = slotMean(slot);
    expect(b).toBeGreaterThan(r * 2);
    expect(g).toBeGreaterThan(r * 1.5);
  }
  expect(material.getMetallicFactor()).toBe(0);
  expect(material.getEmissiveFactor()).toEqual([0, 0, 0]);
});

// A front face and a back face on the same three points both draw under a
// doubleSided material and z-fight from either side. Single-sided materials are
// exempt: there each face is only seen from its own side, so a coincident pair
// is a legitimate two-sided sheet (cottage, forge and shop carry one interior
// quad that way). Measured 2026-10-19 on the castle and square cameras: no
// depth-flip pixels on the castle or the square's civic props.
test('no doubleSided village delivery has coincident front and back triangles', async () => {
  const key = (p, i) =>
    `${Math.round(p[i * 3] * 1e4)},${Math.round(p[i * 3 + 1] * 1e4)},${Math.round(p[i * 3 + 2] * 1e4)}`;
  const village = GENERATED_ASSETS.filter((spec) => spec.area === 'village');
  expect(village.map((spec) => spec.slug)).toContain('castle');
  for (const spec of village) {
    const doc = await io.read(`public/models/village/${spec.slug}.glb`);
    let pairs = 0;
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const primitive of mesh.listPrimitives()) {
        if (!primitive.getMaterial()?.getDoubleSided()) continue;
        const position = primitive.getAttribute('POSITION').getArray();
        const index = primitive.getIndices().getArray();
        const wound = new Map();
        for (let t = 0; t < index.length; t += 3) {
          const k = [0, 1, 2].map((c) => key(position, index[t + c]));
          if (new Set(k).size < 3) continue;
          // Rotate to start at the least key; the order after it is the winding.
          const r = k.indexOf([...k].sort()[0]);
          const sign = k[(r + 1) % 3] < k[(r + 2) % 3] ? 'p' : 'n';
          const id = [...k].sort().join('|');
          const seen = wound.get(id) ?? { p: 0, n: 0 };
          seen[sign]++;
          wound.set(id, seen);
        }
        for (const { p, n } of wound.values()) pairs += Math.min(p, n);
      }
    }
    expect(pairs, spec.slug).toBe(0);
  }
}, 60000);

/**
 * Visible area (m^2) of near-coplanar overlapping triangle pairs that both draw.
 * Two classes fight in the depth buffer:
 *  - same-facing faces 0.01-1 mm apart, on any material (a 0.29 mm step between
 *    tile courses is not separable at any viewing distance);
 *  - opposite-facing faces under 1 mm apart, including coincident ones, on a
 *    doubleSided material (each draws its back face through the other).
 * Deliberately NOT counted: same-facing faces under 0.01 mm apart. Those are the
 * flush faces of abutting authored solids on the same atlas tile, present in
 * every planar building and the castle; the castle and square depth-flip probe
 * (2026-10-19) found no flips on them. A pair counts only where it can be seen:
 * rays from its overlap must escape the asset (with the ground at its datum).
 */
function nearCoplanarArea(doc) {
  const tris = [];
  for (const node of doc.getRoot().listNodes()) {
    const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const doubleSided = primitive.getMaterial()?.getDoubleSided() ?? false;
      const position = primitive.getAttribute('POSITION');
      const index = primitive.getIndices();
      const at = (k) =>
        new THREE.Vector3(...position.getElement(index.getScalar(k), [])).applyMatrix4(matrix);
      for (let t = 0; t < index.getCount(); t += 3) {
        const triangle = new THREE.Triangle(at(t), at(t + 1), at(t + 2));
        if (triangle.getArea() < 1e-10) continue;
        const n = triangle.getNormal(new THREE.Vector3());
        // Canonical orientation for bucketing; `sign` keeps the real facing.
        const sign = Math.sign(n.x || n.y || n.z);
        const cn = n.clone().multiplyScalar(sign);
        tris.push({ triangle, n, cn, cd: cn.dot(triangle.a), sign, doubleSided });
      }
    }
  }
  const minY = Math.min(...tris.flatMap(({ triangle: { a, b, c } }) => [a.y, b.y, c.y]));
  // Ray targets: the asset in 2 m cells (bounding-sphere culling stands in for a
  // BVH) plus a ground plane at the datum.
  const cells = new Map();
  for (const { triangle } of tris) {
    const m = triangle.getMidpoint(new THREE.Vector3());
    const key = [m.x, m.y, m.z].map((v) => Math.floor(v / 2)).join(',');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(...[triangle.a, triangle.b, triangle.c].flatMap((v) => v.toArray()));
  }
  const side = { side: THREE.DoubleSide };
  const targets = [...cells.values()].map((positions) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial(side));
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2).translate(0, minY, 0),
    new THREE.MeshBasicMaterial(side)
  );
  targets.push(ground);
  const directions = Array.from({ length: 48 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 48;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(i * 2.399963) * r, y, Math.sin(i * 2.399963) * r);
  });
  const ray = new THREE.Raycaster();
  const escapes = (point, normal) => {
    ray.ray.origin.copy(point).addScaledVector(normal, 0.0005);
    ray.far = 1000;
    return directions.some((d) => {
      if (d.dot(normal) < 0.15) return false;
      ray.ray.direction.copy(d);
      return ray.intersectObjects(targets, false).length === 0;
    });
  };
  const buckets = new Map();
  const bucketKey = (cn, cd) =>
    `${cn.toArray().map((v) => Math.round(v * 50))}|${Math.round(cd / 0.01)}`;
  tris.forEach((t, id) => {
    t.id = id;
    const key = bucketKey(t.cn, t.cd);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(t);
  });
  const area2 = (p) =>
    p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0) / 2;
  const clip = (subject, by) => {
    let out = subject;
    for (let i = 0; i < by.length && out.length; i++) {
      const [a, b] = [by[i], by[(i + 1) % by.length]];
      const inside = (p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
      const cross = (p, q) => {
        const d = new THREE.Vector2().subVectors(q, p);
        const e = new THREE.Vector2().subVectors(b, a);
        const s = ((a.x - p.x) * e.y - (a.y - p.y) * e.x) / (d.x * e.y - d.y * e.x);
        return p.clone().addScaledVector(d, s);
      };
      const input = out;
      out = [];
      input.forEach((cur, j) => {
        const prev = input[(j + input.length - 1) % input.length];
        if (inside(cur)) {
          if (!inside(prev)) out.push(cross(prev, cur));
          out.push(cur);
        } else if (inside(prev)) out.push(cross(prev, cur));
      });
    }
    return out;
  };
  let visible = 0;
  for (const t of tris) {
    const candidates = [-1, 0, 1].flatMap(
      (dd) => buckets.get(bucketKey(t.cn, t.cd + dd * 0.01)) ?? []
    );
    for (const u of candidates) {
      if (u.id <= t.id || t.cn.dot(u.cn) < 0.99985 || Math.abs(t.cd - u.cd) > 0.01) continue;
      const opposite = t.sign !== u.sign;
      if (opposite && !t.doubleSided && !u.doubleSided) continue;
      const uAxis = new THREE.Vector3()
        .crossVectors(
          t.cn,
          Math.abs(t.cn.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
        )
        .normalize();
      const vAxis = new THREE.Vector3().crossVectors(t.cn, uAxis);
      const flat = ({ a, b, c }) => {
        const p = [a, b, c].map((v) => new THREE.Vector2(v.dot(uAxis), v.dot(vAxis)));
        return area2(p) < 0 ? p.reverse() : p;
      };
      const overlap = clip(flat(t.triangle), flat(u.triangle));
      const area = overlap.length >= 3 ? Math.abs(area2(overlap)) : 0;
      if (area < 1e-4) continue;
      // The real gap is measured across the overlap, not between plane offsets:
      // radial planes through a lathe's axis share an offset of zero.
      const lift = (p) =>
        t.cn.clone().multiplyScalar(t.cd).addScaledVector(uAxis, p.x).addScaledVector(vAxis, p.y);
      const separation = Math.max(...overlap.map((p) => Math.abs(u.cn.dot(lift(p)) - u.cd)));
      const fights = opposite ? separation < 0.001 : separation > 0.00001 && separation < 0.001;
      if (!fights) continue;
      const centre = overlap
        .reduce((s, p) => s.add(p), new THREE.Vector2())
        .divideScalar(overlap.length);
      const point = lift(centre);
      // A face lying on the datum and facing down is against the terrain.
      if (Math.abs(t.n.y) > 0.99 && Math.abs(point.y - minY) < 0.01) continue;
      const front = escapes(point, t.n);
      const back = escapes(point, t.n.clone().negate());
      const seen = opposite || t.doubleSided ? front || back : front;
      if (seen) visible += area;
    }
  }
  for (const target of targets) {
    target.geometry.dispose();
    target.material.dispose();
  }
  return visible;
}

test('no village delivery has visible near-coplanar faces fighting for depth', async () => {
  const village = GENERATED_ASSETS.filter((spec) => spec.area === 'village');
  const found = {};
  for (const spec of village) {
    const area = nearCoplanarArea(await io.read(`public/models/village/${spec.slug}.glb`));
    if (area > 0) found[spec.slug] = Number(area.toFixed(4));
  }
  expect(found).toEqual({});
}, 300000);

// These village deliveries are completely new planar assemblies; farm probes
// above still address their retained source-coordinate roof replacements.
const villageRoofProbes = {
  cottage: [0.72, -0.6],
  shop: [0.8, -0.7],
  church: [-2, 1],
  townhall: [4.2, 2],
  pub: [-1.1, 0.6],
  school: [1.25, 1.1],
  forge: [1, -2],
};
test('all seven authored village deliveries have closed roof skins and planar wall normals', async () => {
  for (const [slug, [x, z]] of Object.entries(villageRoofProbes)) {
    const { doc, meshes } = await assembly('village-' + slug);
    try {
      expect(doc.getRoot().listMeshes(), slug).toHaveLength(1);
      expect(doc.getRoot().listMaterials(), slug).toHaveLength(1);
      expect(doc.getRoot().listMaterials()[0].getDoubleSided(), slug).toBe(false);
      const authored = doc
        .getRoot()
        .listNodes()
        .find((n) => n.getMesh());
      expect(authored.getExtras().construction, slug).toBe('authored-planar-village-v1');
      expect(authored.getExtras().providerVerticesRetained, slug).toBe(0);
      const normal = authored.getMesh().listPrimitives()[0].getAttribute('NORMAL').getArray();
      let planar = 0;
      for (let i = 0; i < normal.length; i += 3) {
        if (
          Math.max(Math.abs(normal[i]), Math.abs(normal[i + 2])) > 0.9999 &&
          Math.abs(normal[i + 1]) < 0.0001
        )
          planar++;
      }
      expect(planar / (normal.length / 3), slug + ' upright surfaces').toBeGreaterThan(0.28);
      for (const m of meshes) m.material.side = THREE.FrontSide;
      const roof = new THREE.Raycaster(
        new THREE.Vector3(x, 20, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes)[0];
      expect(roof, slug + ' upper roof face').toBeDefined();
      const below = new THREE.Raycaster(
        new THREE.Vector3(x, roof.point.y - 0.22, z),
        new THREE.Vector3(0, 1, 0),
        0,
        0.22
      ).intersectObjects(meshes)[0];
      if (below) {
        expect(roof.point.y - below.point.y, slug + ' roof thickness').toBeGreaterThan(0.02);
        expect(roof.point.y - below.point.y, slug + ' roof thickness').toBeLessThan(0.15);
      } else {
        // Asset loop 2026-11-06: the kept pub roof is a tiled skin over a
        // boxed attic (ceiling slab, soffits, gables) rather than a thin
        // slab. That is still a closed roof: from inside the attic, every ray
        // in 264 directions meets the assembly, so no face is seen from behind.
        const inside = new THREE.Vector3(x, roof.point.y - 0.3, z);
        let escaped = 0;
        for (const m of meshes) m.material.side = THREE.DoubleSide;
        for (let a = 0; a < 24; a++)
          for (let b = -5; b <= 5; b++) {
            const el = ((b / 6) * Math.PI) / 2,
              az = (a / 24) * Math.PI * 2;
            const direction = new THREE.Vector3(
              Math.cos(el) * Math.cos(az),
              Math.sin(el),
              Math.cos(el) * Math.sin(az)
            );
            if (!new THREE.Raycaster(inside, direction).intersectObjects(meshes)[0]) escaped++;
          }
        for (const m of meshes) m.material.side = THREE.FrontSide;
        expect(escaped, slug + ' closed roof volume (no underside within 0.22 m)').toBe(0);
      }
      const bounds = new THREE.Box3().setFromObject(meshes[0]);
      expect(bounds.min.y, slug + ' ground').toBeCloseTo(0, 4);
    } finally {
      dispose(meshes);
    }
  }
});

// Read the delivered geometry, not the Blender component inventory. These
// silhouettes and access datums are the features restored from the v0.30 source.
test('v0.30 village landmarks recover their distinct silhouettes and clear entrances', async () => {
  for (const slug of ['church', 'townhall', 'pub', 'school']) {
    const { meshes } = await assembly('village-' + slug);
    try {
      const bounds = new THREE.Box3().setFromObject(meshes[0]);
      const size = bounds.getSize(new THREE.Vector3());
      const ray = (p, d) =>
        new THREE.Raycaster(new THREE.Vector3(...p), new THREE.Vector3(...d)).intersectObjects(
          meshes
        )[0];
      if (slug === 'church') {
        expect(size.y / size.x).toBeGreaterThan(1.7);
        expect(size.z).toBeGreaterThan(size.x);
        // Spire remains at the rear; the approach and rose face the village.
        expect(heightAt(meshes, 0, -4.6)).toBeGreaterThan(18);
        expect(heightAt(meshes, 3, 0)).toBeLessThan(12);
        expect(ray([0, 6.14, 20], [0, 0, -1]).point.z).toBeGreaterThan(6);
      } else if (slug === 'townhall') {
        expect(size.x).toBeGreaterThan(13.8);
        expect(size.y).toBeGreaterThan(18);
        for (const side of [-1, 1]) {
          // Hands now belong to the live game clock. Only the enamel dial remains here.
          const dial = ray([side * 0.44, 12.34, side * 20], [0, 0, -side]);
          expect(Math.abs(dial.point.z)).toBeGreaterThan(2.1);
          expect(Math.abs(dial.point.z)).toBeLessThan(2.18);
        }
        expect(ray([2.6, 2, 20], [0, 0, -1]).point.z).toBeGreaterThan(5.8);
        // Door leaf stays in front of the wall, with no stringcourse across it.
        expect(ray([0, 1.15, 20], [0, 0, -1]).point.z).toBeLessThan(5.1);
        const stairHeights = [6.98, 6.5, 6.12, 5.76, 5.44].map(
          (z) => ray([0, 1, z], [0, -1, 0]).point.y
        );
        expect(stairHeights[0]).toBeCloseTo(0.16, 2);
        expect(stairHeights.slice(0, 4).every((y, i) => i === 0 || y > stairHeights[i - 1])).toBe(
          true
        );
      } else if (slug === 'pub') {
        expect(size.y).toBeGreaterThan(8);
        expect(size.z).toBeGreaterThan(8);
        expect(ray([0, 0.49, 20], [0, 0, -1]).point.z).toBeLessThan(3.14);
      } else {
        expect(size.y).toBeGreaterThan(12.7);
        // A real open belfry, not painted on a solid tower. Since 2026-11-07
        // the bell itself swings at runtime (SchoolBell), so the belfry is
        // open right through where it hangs; its bearings stay in the GLB.
        expect(ray([0.65, 9.9, 20], [0, 0, -1])).toBeUndefined();
        expect(ray([0, 9.8, 20], [0, 0, -1])).toBeUndefined();
        expect(ray([0.64, 10.39, 20], [0, 0, -1])).toBeDefined();
        expect(ray([0, 1.74, 20], [0, 0, -1]).point.z).toBeLessThan(3.62);
      }
    } finally {
      dispose(meshes);
    }
  }
});

// 2026-11-07: the bell, headstock and clapper moved out of school.glb into the
// runtime SchoolBell so they can swing; its casting rays live with that
// geometry (src/components/scenery/schoolBellGeometry.test.ts). The GLB keeps
// the two iron bearings the headstock turns in, and must leave the swing clear.
test('school belfry keeps the yoke bearings on the runtime bell axis and its swing clear', async () => {
  const { doc, meshes } = await assembly('village-school');
  try {
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
    expect(doc.getRoot().listMaterials()).toHaveLength(1);
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    const cast = (origin, direction, far = 40) =>
      new THREE.Raycaster(
        new THREE.Vector3(...origin),
        new THREE.Vector3(...direction),
        0,
        far
      ).intersectObjects(meshes, false)[0];
    // Nothing baked inside the swept volume of the bell (r 0.62, y 9.4-10.3).
    for (const y of [9.5, 9.7, 9.9, 10.1, 10.25]) {
      expect(cast([20, y, 0], [-1, 0, 0]), `x ray at ${y}`).toBeUndefined();
      expect(cast([0, y, 20], [0, 0, -1]), `z ray at ${y}`).toBeUndefined();
    }
    // Both bearings: their front faces, and their top and bottom straddle the
    // runtime yoke line.
    for (const x of [-0.64, 0.64]) {
      const front = cast([x, SCHOOL_BELL_PIVOT[1], 20], [0, 0, -1]);
      expect(front, `bearing at ${x}`).toBeDefined();
      expect(front.point.z).toBeCloseTo(0.12, 2);
      const under = cast([x, 9.5, 0], [0, 1, 0], 2);
      expect(under.point.y).toBeLessThan(SCHOOL_BELL_PIVOT[1]);
      expect(under.point.y).toBeGreaterThan(SCHOOL_BELL_PIVOT[1] - 0.1);
    }
  } finally {
    dispose(meshes);
  }
});

// 2026-11-07, Nell: "Door at town hall look fucked up." frame()'s door stiles
// stood at +-0.25 of the width while each panel was centred at +-0.23, so a
// dark stile ran down the middle of every panel, on every door. Doors are now
// framed leaves (door_leaves): scan across each door at a fifth of its height
// (inside the lower panels) and read the depth profile. A pair shows one
// narrow joint on the centre line; every panel's field is one unbroken run,
// centred in its bay.
const villageDoors = {
  townhall: { width: 2.6, height: 3.5, y: 2.55, pair: true },
  school: { width: 1.39, height: 2.69, y: 1.46, pair: true },
  pub: { width: 1.48, height: 2.43, y: 1.32, pair: true },
  church: { width: 2.0, height: 3.55, y: 1.92, pair: true },
  cottage: { width: 0.87, height: 1.87, y: 1.06, pair: false },
};
test('village doors hang framed leaves: one meeting joint, every panel whole', async () => {
  for (const [slug, door] of Object.entries(villageDoors)) {
    const { meshes } = await assembly('village-' + slug);
    try {
      for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
      const hu = door.width / 2 - 0.0425;
      const y = door.y - door.height / 2 + 0.0425 + (door.height - 0.085) * 0.2;
      const samples = [];
      for (let u = -hu + 0.004; u <= hu - 0.004; u += 0.0025) {
        const hit = new THREE.Raycaster(
          new THREE.Vector3(u, y, 30),
          new THREE.Vector3(0, 0, -1)
        ).intersectObjects(meshes, false)[0];
        samples.push({ u, z: hit?.point.z ?? -Infinity });
      }
      const members = Math.max(...samples.map((s) => s.z));
      const runs = (match) => {
        const out = [];
        for (const s of samples) {
          const last = out[out.length - 1];
          if (!match(s)) continue;
          if (last && s.u - last.end < 0.004) last.end = s.u;
          else out.push({ start: s.u, end: s.u });
        }
        return out.map((r) => ({ ...r, centre: (r.start + r.end) / 2, width: r.end - r.start }));
      };
      // Raised fields sit 22 mm behind the members' common face; the open
      // joint shows the back plate 68 mm behind it (the sunk channel round
      // each panel bottoms out at 42 mm, so it is neither).
      const fields = runs((s) => Math.abs(members - s.z - 0.022) < 0.0035);
      const joints = runs((s) => members - s.z > 0.055);
      expect(fields, `${slug} panel fields`).toHaveLength(2);
      if (door.pair) {
        expect(joints, `${slug} meeting joint`).toHaveLength(1);
        expect(Math.abs(joints[0].centre), `${slug} joint on the centre line`).toBeLessThan(0.005);
        expect(joints[0].width, `${slug} joint width`).toBeLessThan(0.012);
        // One field per leaf, centred in its leaf.
        for (const [field, sign] of [
          [fields[0], -1],
          [fields[1], 1],
        ]) {
          expect(Math.abs(field.centre - (sign * (hu + 0.003)) / 2), slug).toBeLessThan(0.012);
        }
      } else {
        expect(joints, `${slug} has no joint`).toHaveLength(0);
        // Two columns either side of the centre muntin, mirror images.
        expect(Math.abs(fields[0].centre + fields[1].centre), slug).toBeLessThan(0.006);
        expect(Math.abs(fields[0].width - fields[1].width), slug).toBeLessThan(0.006);
      }
    } finally {
      dispose(meshes);
    }
  }
  // Assembles five whole village buildings: about 3 s locally, past the 10 s
  // default on the two-core CI runner under coverage.
}, 60_000);

test('narrowboat chimney has an open outlet below its supported rain hood', async () => {
  const { meshes } = await assembly('world-canal-boat');
  for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
  try {
    const gap = new THREE.Raycaster(new THREE.Vector3(-0.63, 3.27, -3), new THREE.Vector3(0, 0, 1));
    expect(gap.intersectObjects(meshes)).toHaveLength(0);
    const pipe = new THREE.Raycaster(
      new THREE.Vector3(-0.63, 3.19, -3),
      new THREE.Vector3(0, 0, 1)
    );
    expect(pipe.intersectObjects(meshes)[0]?.point.z).toBeCloseTo(-2.11, 2);
    // The authoring envelope widens X by 1.028..., so probe the delivered
    // hood's actual peak rather than the unscaled builder coordinate.
    const crest = new THREE.Vector3();
    for (const mesh of meshes) {
      const positions = mesh.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++)
        if (positions.getY(i) > crest.y) crest.fromBufferAttribute(positions, i);
    }
    expect(crest.y).toBeCloseTo(3.39, 3);
    expect(heightAt(meshes, crest.x + 0.001, crest.z)).toBeGreaterThan(3.38);
  } finally {
    dispose(meshes);
  }
});

test('authored narrowboat has a tapered closed hull, cambered roof and eight seated glazing discs', async () => {
  const { doc, meshes } = await assembly('world-canal-boat');
  try {
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
    expect(doc.getRoot().listMaterials()).toHaveLength(1);
    const body = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getMesh());
    expect(body.getExtras().providerVerticesRetained).toBe(0);
    const ray = (p, d) =>
      new THREE.Raycaster(new THREE.Vector3(...p), new THREE.Vector3(...d)).intersectObjects(
        meshes
      )[0];
    const middle = ray([5, 0.6, 0], [-1, 0, 0]).point.x;
    const bow = ray([5, 0.6, 6], [-1, 0, 0]).point.x;
    expect(middle).toBeGreaterThan(1.1);
    expect(bow).toBeLessThan(0.5);
    expect(ray([0, -1, 0], [0, 1, 0]).point.y).toBeCloseTo(0, 4);
    expect(heightAt(meshes, 0, 1.4)).toBeGreaterThan(heightAt(meshes, 0.8, 1.4));
    for (const side of [-1, 1]) {
      for (const z of [-2.8, -1.2, 0.4, 2]) {
        const pane = ray([side * 3, 2.03, z], [-side, 0, 0]);
        expect(Math.abs(pane.point.x)).toBeGreaterThan(1.18);
        expect(Math.abs(pane.point.x)).toBeLessThan(1.2);
      }
    }
  } finally {
    dispose(meshes);
  }
});

// Source dimensions are consumed at a fixed 0.45 m runtime sink.
test('duck pond has level, jointed coping and a flat navigable water basin', async () => {
  const { meshes } = await assembly('village-duckpond');
  for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
  try {
    for (let i = 0; i < 32; i += 1) {
      const a = ((i + 0.27) * Math.PI * 2) / 32;
      expect(heightAt(meshes, 4.85 * Math.cos(a), (4.85 * Math.sin(a) * 10.956) / 11)).toBeCloseTo(
        1.12,
        3
      );
      expect(heightAt(meshes, 3.8 * Math.cos(a), 3.8 * Math.sin(a))).toBeCloseTo(0.8, 3);
    }
    const inner = new THREE.Raycaster(new THREE.Vector3(0, 0.93, 0), new THREE.Vector3(1, 0, 0));
    expect(inner.intersectObjects(meshes)[0]?.point.x).toBeCloseTo(4.635, 2);
  } finally {
    dispose(meshes);
  }
});

test('delivered town hall glazing UVs exclude timber, and clock dials contain no fixed hands', async () => {
  const { doc, meshes } = await assembly('village-townhall');
  const primitives = doc
    .getRoot()
    .listNodes()
    .flatMap((node) => node.getMesh()?.listPrimitives() ?? []);
  meshes.forEach((mesh, index) =>
    mesh.geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(primitives[index].getAttribute('TEXCOORD_0').getArray(), 2)
    )
  );
  const ray = (x, y, z = 9) =>
    new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 0, -1)).intersectObjects(
      meshes,
      false
    )[0];
  const glazing = (hit) => hit.uv.x >= 0.5 && hit.uv.x < 0.75 && hit.uv.y >= 0.25 && hit.uv.y < 0.5;
  expect(glazing(ray(4.65, 3.8))).toBe(true);
  expect(glazing(ray(0.35, 2))).toBe(false);
  expect(ray(0.4, 12.32).point.z).toBeLessThan(2.18);
  dispose(meshes);
});

test('pub chimney has a recessed open flue and inward-facing pot walls', async () => {
  const { doc, meshes } = await assembly('village-pub');
  try {
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
    expect(doc.getRoot().listMaterials()).toHaveLength(1);
    for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
    const x = 3; // Actual pub flue and mounted smoke origin, unchanged metre envelope.
    const down = new THREE.Raycaster(
      new THREE.Vector3(x, 9, 0),
      new THREE.Vector3(0, -1, 0)
    ).intersectObjects(meshes, false)[0];
    expect(down, 'recessed flue floor').toBeDefined();
    expect(down.point.y).toBeLessThan(7.8);
    expect(down.point.y).toBeGreaterThan(7.6);
    for (const direction of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const hit = new THREE.Raycaster(
        new THREE.Vector3(x, 8.02, 0),
        new THREE.Vector3(...direction),
        0,
        0.4
      ).intersectObjects(meshes, false)[0];
      expect(hit, 'visible inward-facing pot casting').toBeDefined();
      expect(hit.distance).toBeGreaterThan(0.14);
      expect(hit.distance).toBeLessThan(0.24);
    }
    // The rounded foot must seal the square cap's diagonal corners.
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const seat = new THREE.Raycaster(
          new THREE.Vector3(x + sx * 0.205, 9, sz * 0.205),
          new THREE.Vector3(0, -1, 0)
        ).intersectObjects(meshes, false)[0];
        expect(seat, 'closed cap corner beneath the pot foot').toBeDefined();
        expect(seat.point.y).toBeGreaterThan(7.8);
        expect(seat.point.y).toBeLessThan(7.85);
      }
    const bounds = new THREE.Box3().setFromObject(new THREE.Group().add(...meshes));
    expect(bounds.max.y).toBeCloseTo(8.18, 5);
  } finally {
    dispose(meshes);
  }
});

test('cottage and forge highest flues are actually recessed and have inward-facing walls', async () => {
  for (const id of ['village-cottage', 'village-forge']) {
    const { meshes } = await assembly(id);
    try {
      for (const mesh of meshes) mesh.material.side = THREE.FrontSide;
      const points = meshes.flatMap((mesh) => {
        const p = mesh.geometry.getAttribute('position');
        return Array.from({ length: p.count }, (_, i) =>
          new THREE.Vector3().fromBufferAttribute(p, i)
        );
      });
      // Both retained silhouettes have the flue as their highest component.
      // Derive its real delivered centre and scale, never copy normalizer ratios.
      const top = Math.max(...points.map((p) => p.y));
      const rim = new THREE.Box3().setFromPoints(points.filter((p) => p.y > top - 0.0001));
      const centre = rim.getCenter(new THREE.Vector3());
      const span = rim.max.x - rim.min.x;
      const floor = new THREE.Raycaster(
        new THREE.Vector3(centre.x, top + 0.1, centre.z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes, false)[0];
      expect(floor, id + ' recessed floor').toBeDefined();
      expect(floor.point.y).toBeLessThan(top - 0.1);
      for (const direction of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
      ]) {
        const inner = new THREE.Raycaster(
          new THREE.Vector3(centre.x, top - span * 0.3, centre.z),
          new THREE.Vector3(...direction),
          0,
          span
        ).intersectObjects(meshes, false)[0];
        expect(inner, id + ' inward-facing flue wall').toBeDefined();
        expect(inner.distance).toBeGreaterThan(span * 0.25);
        expect(inner.distance).toBeLessThan(span * 0.5);
      }
    } finally {
      dispose(meshes);
    }
  }
});

// The bale is authored in sand3d (scripts/blender/authored/haybale-body.py, D-121):
// one untextured matte material, straw and twine carried in COLOR_0. Twine is
// the only vertex colour whose blue exceeds its red.
async function haybaleColours() {
  const doc = await io.read('public/models/farm/haybale.glb'),
    material = doc.getRoot().listMaterials()[0],
    primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0],
    colour = primitive.getAttribute('COLOR_0');
  return {
    doc,
    material,
    primitive,
    positions: primitive.getAttribute('POSITION').getArray(),
    colours: colour.getArray(),
    size: colour.getElementSize(),
    indices: primitive.getIndices().getArray(),
  };
}

test('hay carries golden straw and twine in vertex colour on one matte untextured material', async () => {
  const { doc, material, positions, colours, size } = await haybaleColours();
  expect(doc.getRoot().listMaterials()).toHaveLength(1);
  expect(doc.getRoot().listMeshes()).toHaveLength(1);
  expect(doc.getRoot().listTextures()).toHaveLength(0);
  expect(material.getMetallicFactor()).toBe(0);
  expect(material.getRoughnessFactor()).toBeGreaterThan(0.85);
  expect(material.getDoubleSided()).toBe(false);
  const levels = [];
  let barrel = 0,
    ends = 0,
    twine = 0;
  for (let i = 0; i < positions.length / 3; i++) {
    const [r, g, b] = [colours[i * size], colours[i * size + 1], colours[i * size + 2]];
    if (b > r) {
      twine++;
      continue;
    }
    const z = positions[i * 3 + 2],
      radial = Math.hypot(positions[i * 3], positions[i * 3 + 1] - 0.6555);
    const onBarrel = Math.abs(z) < 0.4 && radial > 0.55,
      onEnd = Math.abs(z) > 0.66 && radial < 0.54;
    if (!onBarrel && !onEnd) continue;
    // Golden straw: red over green over blue, everywhere on the barrel and ends.
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    if (onBarrel) {
      barrel++;
      levels.push((r + g + b) / 3);
    } else ends++;
  }
  expect(barrel).toBeGreaterThan(1000);
  expect(ends).toBeGreaterThan(500);
  expect(twine).toBeGreaterThan(300);
  // The wall's layers are painted crest to groove: varied, not a flat field.
  const mean = levels.reduce((a, b) => a + b) / levels.length,
    cv = Math.sqrt(levels.reduce((a, b) => a + (b - mean) ** 2, 0) / levels.length) / mean;
  expect(cv).toBeGreaterThan(0.05);
  expect(cv).toBeLessThan(0.6);
});

test('both delivered twine courses face outward and sit seated on the actual barrel, with no floating ring', async () => {
  const { positions, colours, size, indices } = await haybaleColours();
  const blue = (j) => colours[j * size + 2] > colours[j * size];
  const parts = { body: [], rope: [] };
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    const region = ids.every(blue) ? 'rope' : ids.some(blue) ? null : 'body';
    if (region)
      for (const j of ids)
        parts[region].push(positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2]);
  }
  const meshes = Object.fromEntries(
    Object.entries(parts).map(([name, a]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
      m.updateMatrixWorld();
      return [name, m];
    })
  );
  try {
    expect(parts.rope.length).toBeGreaterThan(1000);
    for (const sign of [-1, 1]) {
      const axial = [];
      for (let i = 0; i < parts.rope.length; i += 3)
        if (parts.rope[i + 2] * sign > 0) axial.push(parts.rope[i + 2]);
      axial.sort((a, b) => a - b);
      // The median skips the knot and tails, which hang off the course.
      const z = axial[axial.length >> 1];
      expect(Math.abs(z)).toBeGreaterThan(0.43);
      expect(Math.abs(z)).toBeLessThan(0.49);
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8,
          from = new THREE.Vector3(2 * Math.cos(a), 0.6555 + 2 * Math.sin(a), z),
          direction = new THREE.Vector3(-Math.cos(a), -Math.sin(a), 0),
          ray = new THREE.Raycaster(from, direction),
          body = ray.intersectObject(meshes.body)[0],
          rope = ray.intersectObject(meshes.rope)[0];
        expect(body).toBeDefined();
        expect(rope).toBeDefined();
        // The 32 mm cord is seated 5 mm into the straw: its crown stands proud of
        // the barrel everywhere round (no floating ring, no buried stretch).
        const gap = body.distance - rope.distance;
        expect(gap).toBeGreaterThan(0.005);
        expect(gap).toBeLessThan(0.04);
      }
    }
  } finally {
    dispose(Object.values(meshes));
  }
});
