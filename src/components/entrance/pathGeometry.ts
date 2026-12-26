import * as THREE from 'three';
import {
  type EntrancePoint,
  FORECOURT,
  FRONT_DOOR,
  LANDING,
  PATH_FORK,
  PATH_SQUARE,
  PATH_WIDTH,
  pathPoints,
} from '../../constants/frontEntrance';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { BRICK_PATH_SHEET } from '../../textures/brickPath';
import { windowSpillAt } from '../infrastructure/windowSpill';

/** The last metres rise two centimetres to the landing: 1 in 66, and no lip. */
const RAMP = 1.2;
/** The brick's finish at the landing, a hair under it so that no two faces share a plane. */
const LANDING_TOP = -0.002;

/** Added to a lamp's amber, brick goes to orange long before stone does. */
const BRICK_TAKES = 0.7;

/** The brick path and the places it passes through, in one piece; `fork` where the valley's walk leaves it. */
export function buildBrickPath(fork = artOn('E9')): THREE.BufferGeometry {
  const line = pathPoints();
  // Points along the straights, so that light and the ramp have something to hold on to.
  const points: [number, number][] = [];
  line.forEach(([x, z], i) => {
    if (i) {
      const [px, pz] = line[i - 1];
      const parts = Math.max(1, Math.round(Math.hypot(x - px, z - pz) / 1.4));
      for (let k = 1; k < parts; k++)
        points.push([px + ((x - px) * k) / parts, pz + ((z - pz) * k) / parts]);
    }
    points.push([x, z]);
  });
  const height = (x: number, z: number) => {
    const off = Math.hypot(
      Math.max(0, LANDING.minX - x, x - LANDING.maxX),
      Math.max(0, z - LANDING.maxZ)
    );
    return THREE.MathUtils.lerp(LANDING_TOP, EXTERIOR_LAYERS.ground, Math.min(1, off / RAMP));
  };
  const position: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  const vertex = (x: number, z: number, u: number, v: number) => {
    position.push(x, height(x, z), z);
    uv.push(u, v / BRICK_PATH_SHEET.length);
    return position.length / 3 - 1;
  };
  let run = 0;
  points.forEach(([x, z], i) => {
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const long = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [-(bz - az) / long, (bx - ax) / long];
    if (i) run += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
    const h = PATH_WIDTH / 2;
    const a = vertex(x - nx * h, z - nz * h, 0, run);
    const b = vertex(x + nx * h, z + nz * h, 1, run);
    if (i) index.push(a - 2, b - 2, a, b - 2, b, a);
  });
  // The square's two sides, in the path's own herringbone without its margins.
  const { minX, maxX, minZ, maxZ } = PATH_SQUARE;
  const margin = 0.24 / PATH_WIDTH;
  for (const [x0, x1] of [
    [minX, FRONT_DOOR.x - PATH_WIDTH / 2],
    [FRONT_DOOR.x + PATH_WIDTH / 2, maxX],
  ]) {
    const wide = (x1 - x0) / BRICK_PATH_SHEET.width;
    const [a, b, c, d] = [
      vertex(x0, minZ, margin, minZ),
      vertex(x1, minZ, margin + wide, minZ),
      vertex(x0, maxZ, margin, maxZ),
      vertex(x1, maxZ, margin + wide, maxZ),
    ];
    index.push(a, c, b, b, c, d);
  }
  // The bays beside the path are as wide as its herringbone.
  const bay = PATH_WIDTH * (1 - 2 * margin);
  // The fork: from the path's east edge out to a straight one, in the same bays.
  if (fork) {
    const kerb = PATH_FORK.maxX - 0.24;
    const breaks = [PATH_FORK.maxX, kerb, kerb - bay, kerb - 2 * bay];
    const edge: EntrancePoint[] = [];
    for (let i = 1; i < points.length * 2; i += 2) {
      const at = [position[i * 3], position[i * 3 + 2]] as const;
      const last = [position[i * 3 - 6], position[i * 3 - 4]] as const;
      // A row wherever the edge passes from one bay to the next, and at the two ends.
      const cuts = i < 3 ? [] : breaks.map((x) => (x - last[0]) / (at[0] - last[0]));
      if (i > 1) cuts.push((PATH_FORK.minZ - last[1]) / (at[1] - last[1]));
      for (const t of cuts.filter((c) => c > 1e-4 && c < 1 - 1e-4).sort((a, b) => a - b))
        edge.push([last[0] + (at[0] - last[0]) * t, last[1] + (at[1] - last[1]) * t]);
      edge.push(at);
    }
    const rows = edge.filter(
      ([x, z]) => z > PATH_FORK.minZ - 1e-4 && z < PATH_FORK.maxZ && x < PATH_FORK.maxX
    );
    for (let k = 1; k < breaks.length; k++) {
      const [to, from] = [breaks[k - 1], breaks[k]];
      const u = (x: number) => (k === 1 ? 0 : margin) + (x - from) / BRICK_PATH_SHEET.width;
      rows.forEach(([x, z], i) => {
        const west = Math.min(to, Math.max(from, x));
        const a = vertex(west, z, u(west), z);
        vertex(to, z, u(to), z);
        // Rows run north, so the first of a pair lies to the south.
        if (i && u(rows[i - 1][0]) < u(to)) index.push(a - 2, a - 1, a);
        if (i && west < to) index.push(a - 1, a + 1, a);
      });
    }
  }
  // The forecourt, in bays from the path outward.
  const laid = (from: number, to: number, uFrom: number, z0: number) => {
    const [columns, rows] = [
      Math.max(1, Math.round(Math.abs(to - from) / 0.48)),
      Math.round((FORECOURT.maxZ - z0) / 0.44),
    ];
    const first = position.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const x = from + ((to - from) * i) / columns;
        const z = z0 + ((FORECOURT.maxZ - z0) * j) / rows;
        vertex(x, z, uFrom + Math.abs(x - from) / PATH_WIDTH, z);
      }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const a = first + j * (columns + 1) + i;
        const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2];
        if (to > from) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
  };
  for (const s of [-1, 1]) {
    const path = FRONT_DOOR.x + (s * PATH_WIDTH) / 2;
    const landing = s < 0 ? LANDING.minX : LANDING.maxX;
    const far = s < 0 ? FORECOURT.minX : FORECOURT.maxX;
    const kerb = far - s * 0.24;
    laid(path, landing, margin, LANDING.maxZ);
    for (let x = landing; s * (kerb - x) > 0.01; x += s * bay)
      laid(x, s * (kerb - x) < bay ? kerb : x + s * bay, margin, FORECOURT.minZ);
    laid(kerb, far, 0, FORECOURT.minZ);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // The setts' own light from the hall's windows (`lightFromWindows`).
  const light = new Float32Array(position.length / 3);
  for (let i = 0; i < light.length; i++)
    light[i] = windowSpillAt(position[i * 3], position[i * 3 + 2], true) * BRICK_TAKES;
  g.setAttribute('windowLight', new THREE.BufferAttribute(light, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.name = 'brick-path';
  return g;
}
