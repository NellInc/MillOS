import * as THREE from 'three';
import type { CelestialState } from '../../simulation/atmosphere';
import { SITE_LAYOUT } from '../../constants/siteLayout';

// A single deck frame for the shell, kerbs, lanterns, light and floating flour.
// "local" measures distance along a pitched half of the deck.
export const ROOF_PITCH = 0.05;
/** Absolute X of each half's centre. */
export const ROOF_HALF_CENTRE = SITE_LAYOUT.factory.floor.width / 4;
/** Roof deck height follows the shared shell and navigation envelope. */
export const ROOF_DECK_TOP = SITE_LAYOUT.factory.bounds.maxY + 0.63;

export const SKYLIGHT_Z = [-26, 0, 26] as const;
export const SKYLIGHT_SIZE = { x: 9, z: 11 } as const;
/** Deck-local X of a skylight centre, for the half at `ROOF_HALF_CENTRE * side`. */
export const skylightLocalX = (side: -1 | 1): number => -5 * side;
export const SKYLIGHT_KERB_HEIGHT = 0.9;
export const SKYLIGHT_TIE_HEIGHT = 0.38;

/** Slope of one roof half, as a rotation about Z. */
export const roofSlope = (side: -1 | 1): number => -ROOF_PITCH * side;

/** Transform a deck-local X offset into world (x, y) on that half's top face. */
export function deckPoint(side: -1 | 1, local: number): { x: number; y: number } {
  const slope = roofSlope(side);
  return {
    x: ROOF_HALF_CENTRE * side + local * Math.cos(slope),
    y: ROOF_DECK_TOP + local * Math.sin(slope),
  };
}

// The lower ties divide each opening into three clear lights on both axes.
// Project the steel thickness and both kerb faces onto the plane of the ties.
// Each pair stores the inner edges of one of those lights, in deck metres.
function openings(pairs: Float64Array, span: number, run: number) {
  const half = span * 0.5,
    step = span / 3;
  const edge = 0.14; // sill, its copper lip and the small pitch offset
  const near = -half + edge + Math.max(run * EXIT, -run * 0.2);
  const far = half - edge + Math.min(run * EXIT, -run * 0.2);
  const bar = 0.065 + 0.075 * Math.abs(run);
  for (let i = 0; i < 3; i++) {
    pairs[2 * i] = Math.max(near, (i - 1.5) * step + bar);
    pairs[2 * i + 1] = Math.min(far, (i - 0.5) * step - bar);
  }
}
// Down from the ties past the kerb underside.
const EXIT = SKYLIGHT_TIE_HEIGHT + SKYLIGHT_KERB_HEIGHT / 2 + 0.09;
const bounds = SITE_LAYOUT.factory.bounds;
const inset = 0.4; // keep light inside the glazed hall, including at grazing angles
export const DAYLIGHT_RIBBONS = 2 * SKYLIGHT_Z.length * 9;

function falloff(ranges: Float64Array, value: number) {
  for (let i = 0; i < 6; i += 2) {
    const left = value - ranges[i],
      right = ranges[i + 1] - value;
    if (left > 0 && right > 0) return Math.min(1, Math.min(left, right) * 2.4);
  }
  return 0;
}

function untilWall(p: number, width: number, heading: number, min: number, max: number) {
  if (heading === 0) return Infinity;
  return ((heading > 0 ? p - min : max - p) - inset - Math.abs(width) * 0.5) / Math.abs(heading);
}

export function beamTransmission(sun: CelestialState, overcast: number) {
  return (
    sun.sunOpacity * (1 - overcast) * THREE.MathUtils.smoothstep(sun.sunDirection[1], 0.08, 0.22)
  );
}

/** Same moving apertures for the air and the suspended flour. Each owner has
 * its own scratch, so the dust manager and the light rig can run in either order. */
export class RoofDaylight {
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);
  private readonly ray = new THREE.Vector3();
  private readonly cross = new THREE.Vector3();
  private readonly extent = new THREE.Box3(
    new THREE.Vector3(bounds.minX, 0, bounds.minZ),
    new THREE.Vector3(bounds.maxX, ROOF_DECK_TOP + 1, bounds.maxZ)
  ).getBoundingSphere(new THREE.Sphere());
  private readonly matrix = new THREE.Matrix4();
  private readonly rows = ([-1, 1] as const).map((side) => {
    const seat = deckPoint(side, skylightLocalX(side)),
      angle = roofSlope(side);
    return {
      x: seat.x,
      y: seat.y + SKYLIGHT_TIE_HEIGHT,
      c: Math.cos(angle),
      s: Math.sin(angle),
      widths: new Float64Array(6),
      depths: new Float64Array(6),
      normal: 0,
      along: 0,
    };
  });

  aim(sun: readonly [number, number, number]) {
    this.eye.x = Infinity;
    const { x, y, z } = this.ray.fromArray(sun);
    for (const row of this.rows) {
      row.normal = y * row.c - x * row.s;
      if (row.normal <= 0.06) continue;
      row.along = x * row.c + y * row.s;
      openings(row.widths, SKYLIGHT_SIZE.x, row.along / row.normal);
      openings(row.depths, SKYLIGHT_SIZE.z, z / row.normal);
    }
  }

  at(x: number, y: number, z: number) {
    if (this.ray.y <= 0.08 || y <= 5 || y >= bounds.maxY) return 0;
    for (const row of this.rows) {
      if (row.normal <= 0.06) continue;
      const u = x - row.x,
        v = y - row.y;
      const t = (row.s * u - row.c * v) / row.normal;
      const width = falloff(row.widths, row.c * u + row.s * v + row.along * t);
      if (!width) continue;
      const along = z + t * this.ray.z;
      for (const centre of SKYLIGHT_Z) {
        const dz = along - centre;
        if (Math.abs(dz) <= SKYLIGHT_SIZE.z / 2) return width * falloff(row.depths, dz);
      }
    }
    return 0;
  }

  write(mesh: THREE.InstancedMesh, eye: THREE.Vector3) {
    if (this.eye.equals(eye)) return mesh.count;
    this.eye.copy(eye);
    let count = 0;
    const { x: sx, y: sy, z: sz } = this.ray;
    if (sy > 0.08)
      for (const row of this.rows) {
        if (row.normal <= 0.06) continue;
        const drop = EXIT / row.normal;
        for (let i = 0; i < 3; i++) {
          const left = row.widths[2 * i],
            width = row.widths[2 * i + 1] - left;
          if (width < 0.08) continue;
          const u = left + width / 2,
            x = row.x + row.c * u - drop * sx,
            y = row.y + row.s * u - drop * sy;
          for (let j = 0; j < 3; j++) {
            const near = row.depths[2 * j],
              depth = row.depths[2 * j + 1] - near;
            if (depth < 0.08) continue;
            // A broader pencil under the crown; the outer panes are pitched.
            const spread = (i === 1 ? 0.58 : 0.4) * (j === 1 ? 1.16 : 1);
            for (const centre of SKYLIGHT_Z) {
              const z = centre + near + depth / 2 - drop * sz;
              // Face the slice across the line of sight, never rotating its
              // solar axis. Ease it away as the eye enters the shaft.
              const n = this.cross.set(eye.x - x, eye.y - y, eye.z - z).cross(this.ray);
              const blend = spread / Math.sqrt(n.lengthSq() + 2.1);
              const du = (n.x * row.c + n.y * row.s) * width * blend;
              const dx = du * row.c,
                dy = du * row.s,
                dz = n.z * depth * blend;
              if (Math.abs(du) + Math.abs(dz) < 0.001) continue;
              const length = Math.min(
                (y - Math.abs(dy) * 0.5 - 0.18) / sy,
                untilWall(x, dx, sx, bounds.minX, bounds.maxX),
                untilWall(z, dz, sz, bounds.minZ, bounds.maxZ)
              );
              if (length < 0.5) continue;
              const a = length * sx,
                b = length * sy,
                d = length * sz;
              n.set(dx, dy, dz).cross(this.ray);
              this.matrix.set(
                dx,
                a,
                n.x,
                x - a * 0.5,
                dy,
                b,
                n.y,
                y - b * 0.5,
                dz,
                d,
                n.z,
                z - d * 0.5,
                0,
                0,
                0,
                1
              );
              mesh.setMatrixAt(count++, this.matrix);
            }
          }
        }
      }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    // The ribbons shear. Max-axis sphere scaling can crop their tips.
    mesh.boundingSphere = this.extent;
    return count;
  }
}
