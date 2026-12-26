/**
 * The second hose on the pump nearest the road (art entry D7): the one a
 * customer takes. It hangs in its own cradle until somebody carries its nozzle
 * across to the car, and its shape follows the nozzle all the way.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Spot = readonly [x: number, y: number, z: number];

const RINGS = 22;
const SIDES = 7;
const RADIUS = 0.017;
/** Metres of hose, hanging. */
const LONG = 2.9;

/** The hose as an empty tube, to be bent by `bendHose`. */
export function hoseGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.name = 'pump-hose';
  const count = (RINGS + 1) * SIDES;
  for (const name of ['position', 'normal'])
    g.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    );
  const index: number[] = [];
  for (let i = 0; i < RINGS; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = i * SIDES + k;
      const b = i * SIDES + ((k + 1) % SIDES);
      index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
  g.setIndex(index);
  return g;
}

const at = new THREE.Vector3();
const next = new THREE.Vector3();
const along = new THREE.Vector3();
const across = new THREE.Vector3();
const up = new THREE.Vector3();

/** Hangs the hose from the pump's swivel to the nozzle's tail, resting on the ground where it is slack. */
export function bendHose(g: THREE.BufferGeometry, from: Spot, to: Spot, ground: number): void {
  const reach = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  // A parabola's own length is close to reach + 8/3 sag^2 / reach.
  const sag = Math.sqrt(Math.max(0, LONG - reach) * reach * 0.375);
  const point = (t: number, out: THREE.Vector3) => {
    out.set(
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t),
      from[2] + (to[2] - from[2]) * t
    );
    // Slack lies along the concrete.
    const low = ground + RADIUS;
    if (out.y < low + 0.05) out.y = low + 0.05 * Math.exp((out.y - low - 0.05) / 0.05);
    return out;
  };
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    point(Math.max(0, t - 0.01), at);
    point(Math.min(1, t + 0.01), next);
    along.subVectors(next, at).normalize();
    point(t, at);
    across.set(-along.z, 0, along.x);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    up.crossVectors(across, along);
    for (let k = 0; k < SIDES; k++) {
      const a = (k * Math.PI * 2) / SIDES;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [nx, ny, nz] = [
        across.x * c + up.x * s,
        across.y * c + up.y * s,
        across.z * c + up.z * s,
      ];
      const j = i * SIDES + k;
      position.setXYZ(j, at.x + nx * RADIUS, at.y + ny * RADIUS, at.z + nz * RADIUS);
      normal.setXYZ(j, nx, ny, nz);
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
  g.computeBoundingSphere();
}

/**
 * The nozzle: grip toward -z, spout toward +z and down, the hose leaving its
 * tail. Held by the grip at the origin.
 */
export function nozzleGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const steel = '#a9aeae';
  const grip = '#2f6b46';
  g.rolled([0.034, 0.04, 0.19], [0, 0, -0.04], grip, 0.014);
  g.rolled([0.05, 0.075, 0.1], [0, 0.012, 0.09], grip, 0.02);
  g.add(
    new THREE.CylinderGeometry(0.011, 0.013, 0.2, 9)
      .rotateX(Math.PI / 2 + 0.32)
      .translate(0, -0.014, 0.22),
    steel
  );
  // The lever inside its guard.
  g.beam([0, -0.036, 0.07], [0, -0.03, -0.09], 0.012, steel);
  g.beam([0, -0.02, 0.1], [0, -0.075, 0.05], 0.009, '#1f2223');
  g.beam([0, -0.075, 0.05], [0, -0.075, -0.08], 0.009, '#1f2223');
  g.beam([0, -0.075, -0.08], [0, -0.01, -0.125], 0.009, '#1f2223');
  const shape = g.finish();
  shape.deleteAttribute('uv');
  shape.name = 'pump-nozzle';
  return shape;
}

/** The cradle on the pump's cheek and the swivel the hose leaves by, in world metres. */
export function cradleGeometry(swivel: Spot, cradle: Spot): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const [cx, cy, cz] = cradle;
  g.rolled([0.13, 0.24, 0.07], [cx, cy + 0.02, cz + 0.045], '#24282a', 0.02);
  g.rolled([0.09, 0.05, 0.05], [cx, cy + 0.11, cz], '#2f6b46', 0.015);
  const [sx, sy, sz] = swivel;
  g.add(
    new THREE.CylinderGeometry(0.028, 0.034, 0.07, 10)
      .rotateX(Math.PI / 2)
      .translate(sx, sy, sz + 0.035),
    '#8d9393'
  );
  const shape = g.finish();
  shape.deleteAttribute('uv');
  shape.name = 'pump-cradle';
  return shape;
}

/** The filler's dark mouth in a car's wing with its flap standing open, about its middle; the wing faces +z. */
export function fillerGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const round = (r: number, depth: number) =>
    new THREE.CylinderGeometry(r, r, depth, 18).rotateX(Math.PI / 2);
  g.add(round(0.066, 0.012).translate(0, 0, 0.004), '#5c6061');
  g.add(round(0.056, 0.014).translate(0, 0, 0.006), '#0d0e0e');
  g.add(round(0.03, 0.02).translate(0, 0, 0.006), '#3c3f40');
  // Hinged on its forward edge, a little past square.
  g.add(
    new THREE.CylinderGeometry(0.06, 0.06, 0.01, 18)
      .rotateX(Math.PI / 2)
      .translate(0.062, 0, 0)
      .rotateY(-1.85)
      .translate(-0.066, 0, 0.012),
    '#3a3d3e'
  );
  const shape = g.finish();
  shape.deleteAttribute('uv');
  shape.name = 'pump-filler';
  return shape;
}
