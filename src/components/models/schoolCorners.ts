/**
 * The school's corner stones, laid again (ART A14).
 *
 * `quoins()` in `scripts/blender/rebuild_village_architecture.py` hung nine
 * separate blocks on each corner of the schoolhouse, 21 to 32 cm proud of its
 * walls with 32 cm of bare brick between them, so the corners stood out like the
 * teeth of a comb. This takes those blocks out of the delivered mesh and lays
 * long and short stones instead, close jointed and 3 cm proud, the way
 * `townhall_corner_quoins()` does the town hall's. They go into the same mesh on
 * the grey stone of its picture sheet, the one its sills and base course are cut
 * from, so they read against the cream wall and nothing more is drawn.
 */
import * as THREE from 'three';

/** The schoolhouse's walls, and the blocks its script hung on them (as delivered). */
const WALL = { x: 5, z: 3.5 } as const;
const OLD = { x: 5.01, z: 3.51, rows: 9, first: 0.5495, pitch: 0.62, height: 0.3 } as const;
/** Ends of the moulding under the front and back windows. */
const SILL_COURSE = { end: 4.955, low: 1.68, high: 1.82 } as const;
/** The grey masonry on the model's sheet: nine courses of blocks, lapped by two thirds. */
const GREY = {
  u: 0.25,
  v: 0.75 + 1 / 512,
  rows: 9,
  width: 24 / 512,
  height: 14 / 512,
  lap: 2 / 3,
  edge: 0.006,
} as const;
const OLD_TRIANGLES = OLD.rows * 4 * 12;
export const SCHOOL_CORNER_STONES = {
  courses: 13,
  // From the base course's top to the underside of the eaves moulding.
  bottom: 0.33,
  top: 5.855,
  long: 0.6,
  short: 0.38,
  proud: 0.03,
  joint: 0.012,
} as const;

/** Whether a point is a corner of one of the old blocks (to 4 mm). */
function onOldBlock(x: number, y: number, z: number): boolean {
  const near = (value: number, at: number) => Math.abs(value - at) < 0.004;
  const row = Math.round((y - OLD.first) / OLD.pitch);
  if (row < 0 || row >= OLD.rows) return false;
  if (!near(Math.abs(y - OLD.first - row * OLD.pitch), OLD.height / 2)) return false;
  const [halfX, halfZ] = row % 2 ? [0.21, 0.31] : [0.31, 0.21];
  return near(Math.abs(Math.abs(x) - OLD.x), halfX) && near(Math.abs(Math.abs(z) - OLD.z), halfZ);
}

/**
 * The school's mesh with its corners rebuilt, or the same geometry untouched if
 * the blocks are not the ones this module knows (a new export of the model).
 */
export function createSchoolCornerGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = source.index;
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const uv = source.getAttribute('uv');
  if (!index || !position || !normal || !uv) return source;
  const old = (i: number) => onOldBlock(position.getX(i), position.getY(i), position.getZ(i));
  const kept: number[] = [];
  let removed = 0;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!corners.every(old)) {
      kept.push(...corners);
      continue;
    }
    removed++;
  }
  if (removed !== OLD_TRIANGLES) return source;

  const read = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) => {
    const values: number[] = [];
    for (let i = 0; i < from.count; i++)
      for (let c = 0; c < size; c++) values.push(from.getComponent(i, c));
    return values;
  };
  const positions = read(position, 3);
  const normals = read(normal, 3);
  const uvs = read(uv, 2);
  const { courses, bottom, top, long, short, proud, joint } = SCHOOL_CORNER_STONES;
  // The sill course ran on behind the old blocks; stop it at the new stones.
  for (let i = 0; i < positions.length; i += 3)
    if (
      Math.abs(Math.abs(positions[i]) - SILL_COURSE.end) < 0.004 &&
      positions[i + 1] > SILL_COURSE.low &&
      positions[i + 1] < SILL_COURSE.high &&
      Math.abs(positions[i + 2]) > 3.46
    )
      positions[i] = Math.sign(positions[i]) * (WALL.x - short);
  const pitch = (top - bottom) / courses;
  type Point = readonly [number, number, number];
  let stone = 0;
  /** One flat face, wound to look along `out`, on its own patch of the stone. */
  const face = (points: readonly Point[], out: Point, width: number, height: number) => {
    const first = positions.length / 3;
    const [a, b, c] = points;
    const cross = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(
      new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    );
    const order =
      cross.dot(new THREE.Vector3(...out)) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    // One dressed block of the grey stone, between its painted joints; a
    // different one for each course, always the same.
    const row = (stone * 5) % GREY.rows;
    const column = (stone * 3) % 4;
    const u = GREY.u + (column + (row % 2 ? GREY.lap : 0)) * GREY.width + GREY.edge;
    const v = GREY.v + row * GREY.height + GREY.edge;
    const spanU = (GREY.width - 2 * GREY.edge) * Math.min(1, width / 0.64);
    const spanV = (GREY.height - 2 * GREY.edge) * Math.min(1, height / 0.42);
    points.forEach((p, i) => {
      positions.push(...p);
      normals.push(...out);
      uvs.push(u + (i === 1 || i === 2 ? spanU : 0), v + (i > 1 ? spanV : 0));
    });
    for (const i of order) kept.push(first + i);
  };
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (let i = 0; i < courses; i++) {
        stone++;
        const alongX = i % 2 === 0;
        const [reachX, reachZ] = alongX ? [long, short] : [short, long];
        const y0 = bottom + i * pitch + joint / 2;
        const y1 = bottom + (i + 1) * pitch - joint / 2;
        const x1 = sx * (WALL.x + proud);
        const z1 = sz * (WALL.z + proud);
        const x0 = sx * (WALL.x - reachX);
        const z0 = sz * (WALL.z - reachZ);
        const wallX = sx * WALL.x;
        const wallZ = sz * WALL.z;
        const upright = (a: readonly [number, number], b: readonly [number, number], out: Point) =>
          face(
            [
              [a[0], y0, a[1]],
              [b[0], y0, b[1]],
              [b[0], y1, b[1]],
              [a[0], y1, a[1]],
            ],
            out,
            Math.hypot(b[0] - a[0], b[1] - a[1]),
            y1 - y0
          );
        upright([x0, z1], [x1, z1], [0, 0, sz]);
        upright([x1, z0], [x1, z1], [sx, 0, 0]);
        upright([x0, wallZ], [x0, z1], [-sx, 0, 0]);
        upright([wallX, z0], [x1, z0], [0, 0, -sz]);
        // Its long arm passes the stones above and below: close that lip.
        for (const [y, up] of [
          [y0, -1],
          [y1, 1],
        ] as const)
          face(
            alongX
              ? [
                  [x0, y, wallZ],
                  [x1, y, wallZ],
                  [x1, y, z1],
                  [x0, y, z1],
                ]
              : [
                  [wallX, y, z0],
                  [wallX, y, z1],
                  [x1, y, z1],
                  [x1, y, z0],
                ],
            [0, up, 0],
            long,
            proud
          );
      }

  const geometry = new THREE.BufferGeometry();
  geometry.name = source.name;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(kept);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
