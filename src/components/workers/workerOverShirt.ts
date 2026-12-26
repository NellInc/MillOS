import * as THREE from 'three';
import { mergeGeometries, deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorkerBodyType } from './workerTypes';

/** An uncovered shirt is exported as three materials: sleeves,
 * waistcoat and strap. They agree on position and weights but carry three
 * unrelated smoothing groups and dye ramps. Match only their shared edges;
 * keep the rolled hems, crease normals and separately sewn additions intact. */
type ShirtPanel = Pick<THREE.SkinnedMesh, 'geometry' | 'material'>;
function matchShirtEdges(panels: ShirtPanel[]) {
  const edges = new Map<number, { mesh: ShirtPanel; i: number }[]>();
  for (const mesh of panels) {
    const g = mesh.geometry,
      p = g.attributes.position;
    const count =
      g.userData.workerTailoring?.baseVertices ??
      g.userData.workerOverShirt?.baseVertices ??
      p.count;
    for (let i = 0; i < count; i++) {
      const key =
        (Math.round(p.getY(i) * 1000) * 1024 + Math.round(p.getX(i) * 1000)) * 1024 +
        Math.round(p.getZ(i) * 1000);
      const group = edges.get(key);
      if (group) group.push({ mesh, i });
      else edges.set(key, [{ mesh, i }]);
    }
  }
  const dir = new THREE.Vector3(),
    n = new THREE.Vector3(),
    dye = new THREE.Color(),
    c = new THREE.Color();
  for (const group of edges.values()) {
    if (group.length < 2 || group.every(({ mesh }) => mesh === group[0].mesh)) continue;
    dir.set(0, 0, 0);
    dye.setRGB(0, 0, 0);
    for (const { mesh, i } of group) {
      const a = mesh.geometry.attributes;
      dir.add(n.fromBufferAttribute(a.normal, i));
      dye.add(
        c
          .fromBufferAttribute(a.color, i)
          .multiply((mesh.material as THREE.MeshStandardMaterial).color)
      );
    }
    if (dir.lengthSq() < 0.0001) continue;
    dir.normalize();
    dye.multiplyScalar(1 / group.length);
    for (const { mesh, i } of group) {
      const a = mesh.geometry.attributes,
        b = (mesh.material as THREE.MeshStandardMaterial).color;
      a.normal.setXYZ(i, dir.x, dir.y, dir.z);
      a.color.setXYZ(i, b.r ? dye.r / b.r : 0, b.g ? dye.g / b.g : 0, b.b ? dye.b / b.b : 0);
    }
  }
}

/** The engineers wear a drill shirt rather than the mill's safety waistcoat.
 * All dimensions are millimetres in the two exported T poses. Use only the
 * existing shirt draw and its skeleton. These are private softened panels. */
export function tailorWorkerShirt(
  sleeve: THREE.SkinnedMesh,
  panels: THREE.SkinnedMesh[],
  body: WorkerBodyType,
  engineer: boolean,
  /** C7: everybody's shirt gets turned-up sleeves, and a collar where no scarf is worn. */
  plain?: { collar: boolean; vest: boolean }
) {
  const small = body === 'feminine';
  if (
    panels.length !== 3 ||
    panels.some(
      (m) =>
        m.skeleton !== sleeve.skeleton ||
        !m.bindMatrix.equals(sleeve.bindMatrix) ||
        !m.geometry.index ||
        !m.geometry.attributes.position?.count ||
        !m.geometry.hasAttribute('color') ||
        !m.geometry.hasAttribute('normal') ||
        Array.isArray(m.material) ||
        !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial
    )
  )
    return null;
  // Both civilians and engineers lose the material discontinuities. Keep
  // civilian fittings and the unsupported-mesh fallback exactly as drawn.
  if (!engineer && !plain) {
    matchShirtEdges(panels);
    return null;
  }
  const original = sleeve.geometry,
    a = original.attributes;
  if (!(a.skinIndex?.array instanceof Uint8Array) || !a.uv || !a.skinWeight) return null;
  if (!original.boundingBox) original.computeBoundingBox();
  if (Math.abs(original.boundingBox!.max.x - (small ? 0.234 : 0.284)) > 0.002) return null;
  const pos: number[] = [],
    uv: number[] = [],
    skin: number[] = [],
    weights: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const dye = (sleeve.material as THREE.MeshStandardMaterial).color;
  const swatch = (name: string) =>
    new THREE.Color(name).multiply(
      new THREE.Color(
        1 / Math.max(0.001, dye.r),
        1 / Math.max(0.001, dye.g),
        1 / Math.max(0.001, dye.b)
      )
    );
  // In a plain shirt the trimmings are its own cloth, a little darker than the body of it.
  const own = (share: number) => new THREE.Color(share, share, share);
  const trim = plain && !engineer;
  const navy = trim ? own(0.76) : swatch('#283b45'),
    braid = trim ? own(0.6) : swatch('#e4ad57'),
    dark = trim ? own(0.4) : swatch('#15232d');
  const edge = trim ? own(0.98) : swatch('#425760');
  // The badge is a child of Chest. Following the nearest shoulder here
  // instead pushes a collar point through its print on the running clip.
  const chest = sleeve.skeleton.bones.findIndex((b) => b.name === 'Chest');
  if (chest < 0 || chest > 255) return null;
  const v = new THREE.Vector3(),
    probe = new THREE.Vector3();
  function point(x: number, y: number, z: number, ink: THREE.Color, donor = -1) {
    pos.push(x * 0.001, y * 0.001, z * 0.001);
    uv.push(x * 0.001, (y + z) * 0.001);
    rgb.push(ink.r, ink.g, ink.b);
    if (donor < 0) {
      skin.push(chest, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    } else
      for (let j = 0; j < 4; j++) {
        skin.push(a.skinIndex.getComponent(donor, j));
        weights.push(a.skinWeight.getComponent(donor, j));
      }
    return pos.length / 3 - 1;
  }
  const roll: [number, number, THREE.Color][] = [
    [-32, -3, dark],
    [-27, 11, navy],
    [-20, 11, navy],
    [-18, 11, braid],
    [-15, 11, navy],
    [1, 9, navy],
    [3, -5, dark],
  ];
  for (const side of [-1, 1]) {
    // Both loops run from the inside turn to the visible face. Reverse
    // winding once per reflected side, including the underside of the fold.
    function band(prev: number[], row: number[]) {
      if (side > 0) [prev, row] = [row, prev];
      for (let i = 1; i < row.length; i++)
        indices.push(prev[i - 1], prev[i], row[i], prev[i - 1], row[i], row[i - 1]);
    }
    // Rolled sleeves. The last course returns into the sleeve, not the arm.
    const x = small ? 227 : 277,
      y = small ? 1451 : 1443,
      z = small ? 62 : 55;
    let prev: number[] = [],
      start: number[] = [];
    for (let j = 0; j < 10; j++) {
      const theta = (j * Math.PI) / 5,
        C = Math.cos(theta),
        S = Math.sin(theta);
      const sx = side * (x + 5 * C),
        sy = y + (small ? 38 : 48) * C,
        sz = z + (small ? 39 : 48) * S;
      // Bind each course to its closest sleeve vertex, so the lower edge
      // follows the blend into the forearm through reaching and loading.
      probe.set(sx, sy, sz).multiplyScalar(0.001);
      let d = 0.025 * 0.025,
        donor = -1;
      for (let i = 0; i < a.position.count; i++) {
        if (a.position.getX(i) * side < x * 0.001 - 0.022) continue;
        const r = v.fromBufferAttribute(a.position, i).distanceToSquared(probe);
        if (r < d) {
          d = r;
          donor = i;
        }
      }
      if (donor < 0) return null;
      const row = roll.map(([offset, r, ink]) =>
        point(sx + side * offset, sy + r * C, sz + r * S, ink, donor)
      );
      if (j) band(prev, row);
      else start = row;
      prev = row;
    }
    band(prev, start);
    if (plain && !plain.collar) continue;
    // Pressed collar: a raised stand rolls down to a pair of points.
    const course = small
      ? [
          [
            [0, 1518, 5],
            [0, 1540, 5],
            [0, 1540, -1],
            [0, 1505, -10],
          ],
          [
            [42, 1520, 15],
            [41, 1544, 10],
            [46, 1542, 4],
            [59, 1503, -2],
          ],
          [
            [52, 1520, 49],
            [52, 1544, 48],
            [58, 1541, 49],
            [82, 1508, 50],
          ],
          [
            [42, 1518, 81],
            [45, 1541, 83],
            [52, 1535, 90],
            [72, 1498, 107],
          ],
          [
            [22, 1515, 96],
            [27, 1534, 100],
            [39, 1526, 108],
            [29, 1479, 132],
          ],
          [
            [22, 1517, 98],
            [22, 1523, 101],
            [22, 1516, 105],
            [10, 1490, 122],
          ],
        ]
      : [
          [
            [0, 1519, -15],
            [0, 1551, -18],
            [0, 1550, -23],
            [0, 1500, -29],
          ],
          [
            [44, 1526, -6],
            [48, 1555, -7],
            [53, 1554, -13],
            [68, 1515, -15],
          ],
          [
            [60, 1533, 42],
            [62, 1557, 42],
            [68, 1552, 42],
            [88, 1527, 42],
          ],
          [
            [50, 1525, 84],
            [53, 1551, 86],
            [59, 1548, 90],
            [88, 1512, 112],
          ],
          [
            [24, 1525, 102],
            [28, 1546, 103],
            [42, 1540, 110],
            [39, 1479, 141],
          ],
          [
            [22, 1529, 100],
            [20, 1535, 102],
            [22, 1527, 109],
            [10, 1497, 130],
          ],
        ];
    for (let i = 0; i < course.length; i++) {
      const row = course[i].map(([x, y, z], k) =>
        point(x * side, y, z, [dark, navy, edge, navy][k])
      );
      const [x, y, z] = course[i][3];
      row.push(point(x * side, y - 2, z - 3, dark));
      if (i) band(prev, row);
      prev = row;
    }
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cut.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cut.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  cut.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skin, 4));
  cut.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  cut.setIndex(indices);
  cut.computeVertexNormals();
  const base = original.clone();
  deinterleaveGeometry(base);
  const result = mergeGeometries([base, cut]);
  cut.dispose();
  base.dispose();
  if (!result) return null;
  result.userData.workerOverShirt = {
    baseVertices: a.position.count,
    baseIndices: original.index!.count,
    triangles: indices.length / 3,
  };
  // Only a complete fitting may recolour the adjoining panel seams. A vest is no part of the shirt.
  if (!plain?.vest)
    matchShirtEdges(
      panels.map((m) => (m === sleeve ? { geometry: result, material: m.material } : m))
    );
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}
