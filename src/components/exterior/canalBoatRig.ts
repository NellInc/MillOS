/**
 * The narrowboat's ropes and fenders (ART E8), in the boat's own frame: they rise,
 * fall and turn with it. Two mooring lines run from the dollies fore and aft to
 * the shore, and come aboard, shore end first, into a coil on deck when the boat
 * casts off. Six rope fenders hang at the hull's full width.
 *
 * One mesh. Only the lines' corners are rewritten, and only while they are handled.
 */
import * as THREE from 'three';
import {
  CANAL_BOAT_BUILT,
  CANAL_BOAT_COILS,
  CANAL_BOAT_DOLLIES,
  CANAL_BOAT_HALF,
  canalBoatGunwale,
} from '../../constants/canalBoatShape';
import { CANAL_BOAT_BERTH } from '../../constants/siteLayout';
import {
  CANAL_LANDING_EYES,
  CANAL_LEVELS,
  CANAL_WHARF_EYES,
} from '../../constants/canalLockLayout';
import {
  CANAL_BERTH,
  CANAL_HULL,
  CANAL_LANDING,
  type CanalVoyageSample,
} from '../../simulation/canalVoyage';

const HEMP = '#b59c6c';
const PLAIT = '#4b443a';

/** The boat's frame floats this far below its water: `CANAL_BOAT_BERTH` at 0.15. */
export const CANAL_BOAT_DRAUGHT = CANAL_LEVELS.low - CANAL_BOAT_BERTH.position[1];

type Vec = readonly [number, number, number];
/** The dollies on deck: stern line first, then the bow's. */
// ART E8boat: the berth's cleats, and the other half of each choice below, go when it is on for good.
export const BOAT_DOLLIES: readonly Vec[] = CANAL_BOAT_BUILT
  ? CANAL_BOAT_DOLLIES
  : CANAL_BOAT_BERTH.lines
      .map((line): Vec => [line.cleat[0], line.cleat[1] - CANAL_BOAT_BERTH.keelSink, line.cleat[2]])
      .sort((a, b) => a[2] - b[2]);
const ashore = (eyes: readonly Vec[], at: { x: number; z: number }, water: number) =>
  eyes
    .map((eye): Vec => [eye[0] - at.x, eye[1] - (water - CANAL_BOAT_DRAUGHT), eye[2] - at.z])
    .sort((a, b) => a[2] - b[2]);
/** Where each line is made fast, seen from the boat lying there. */
export const BOAT_SHORE = {
  wharf: ashore(CANAL_WHARF_EYES, CANAL_BERTH, CANAL_LEVELS.low),
  landing: ashore(CANAL_LANDING_EYES, CANAL_LANDING, CANAL_LEVELS.high),
} as const;
/** The deck each line is coiled on: beside its dolly, clear of the tiller and the doors. */
const COILS: readonly Vec[] = CANAL_BOAT_BUILT
  ? CANAL_BOAT_COILS
  : [
      [0.66, 0.55, -4.95],
      [0.5, 0.55, 4.62],
    ];

const POINTS = 40;
const SIDES = 5;
const RADIUS = 0.019;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};

/** Fender: a fat plaited rope, thinner at both ends, on its lanyard. */
const FENDER = { radius: 0.058, off: CANAL_BOAT_BUILT ? 0.034 : 0.012 } as const;
/** Clear of the quay's three oak strakes, which they would else rub on. */
const FENDERS = (CANAL_BOAT_BUILT ? [-4.4, -1.7, 1.7, 4.1] : [-4.75, -1.8, 1.8, 4.75]).flatMap(
  (z) => [-1, 1].map((side) => ({ side, z }))
);
/** Top of the hull's edge (measured on the delivered hull): a little sheer to both ends. */
const GUNWALE = (z: number) =>
  CANAL_BOAT_BUILT ? canalBoatGunwale(z) : 0.414 + 0.034 * Math.min(1, (Math.abs(z) / 4.75) ** 2);
const half = (z: number) => {
  const i = Math.max(
    1,
    CANAL_HULL.findIndex(([along]) => along >= z)
  );
  const [z0, h0] = CANAL_HULL[i - 1];
  const [z1, h1] = CANAL_HULL[i];
  return h0 + ((h1 - h0) * (z - z0)) / (z1 - z0);
};
/** How far out the fenders hold the hull off a wall. */
export const FENDER_REACH =
  (CANAL_BOAT_BUILT ? CANAL_BOAT_HALF : 1.355) + FENDER.off + 2 * FENDER.radius;

interface Corner {
  p: number[];
  n: number[];
  c: number[];
}

function fenders(into: Corner) {
  const colour = new THREE.Color();
  const add = (geometry: THREE.BufferGeometry, tone: string, twist: number) => {
    const g = geometry.toNonIndexed();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      into.p.push(p.getX(i), p.getY(i), p.getZ(i));
      into.n.push(n.getX(i), n.getY(i), n.getZ(i));
      // The lay of the rope, by height.
      colour.set(tone).multiplyScalar(1 + twist * Math.sin(p.getY(i) * 78 + p.getZ(i) * 24));
      into.c.push(colour.r, colour.g, colour.b);
    }
    g.dispose();
    geometry.dispose();
  };
  for (const { side, z } of FENDERS) {
    const x = side * (half(z) + FENDER.off + FENDER.radius);
    const profile = [
      [0.012, -0.17],
      [0.044, -0.15],
      [0.058, -0.09],
      [0.058, 0.0],
      [0.058, 0.09],
      [0.042, 0.14],
      [0.012, 0.16],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(profile, 8).translate(x, 0.225, z), PLAIT, 0.22);
    if (CANAL_BOAT_BUILT) {
      // It hangs on its own rope: from an eye on the gunwale, over the edge, and down.
      const top = GUNWALE(z) + 0.02;
      const line = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.37, z),
        new THREE.Vector3(x - side * 0.012, top - 0.09, z + 0.004),
        new THREE.Vector3(x - side * 0.055, top - 0.004, z + 0.006),
        new THREE.Vector3(x - side * 0.15, top + 0.004, z),
      ]);
      add(new THREE.TubeGeometry(line, 9, 0.012, 5), HEMP, 0.16);
      add(
        new THREE.TorusGeometry(0.028, 0.009, 5, 10).translate(x - side * 0.17, top + 0.012, z),
        '#2a3134',
        0
      );
      continue;
    }
    // Its lanyard goes up over the gunwale and in to a stud on top of it.
    const rail = GUNWALE(z) + 0.01;
    const up = rail - 0.38;
    add(new THREE.CylinderGeometry(0.011, 0.011, up, 4).translate(x, 0.38 + up / 2, z), HEMP, 0);
    add(
      new THREE.CylinderGeometry(0.011, 0.011, 0.15, 4)
        .rotateZ(Math.PI / 2)
        .translate(x - side * 0.075, rail, z),
      HEMP,
      0
    );
    add(
      new THREE.CylinderGeometry(0.03, 0.036, 0.034, 6).translate(x - side * 0.155, rail, z),
      '#2a3134',
      0
    );
  }
}

export function createCanalBoatRig() {
  const still: Corner = { p: [], n: [], c: [] };
  fenders(still);
  const ring = SIDES;
  const rope = 2 * POINTS * ring;
  const total = rope + still.p.length / 3;
  const position = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  (position.array as Float32Array).set(still.p, rope * 3);
  (normal.array as Float32Array).set(still.n, rope * 3);
  (color.array as Float32Array).set(still.c, rope * 3);
  const index: number[] = [];
  const tone = new THREE.Color();
  for (let line = 0; line < 2; line++)
    for (let i = 0; i < POINTS; i++)
      for (let k = 0; k < ring; k++) {
        const v = (line * POINTS + i) * ring + k;
        // A barber's pole of strands, dirtier to the shore end.
        tone.set(HEMP).multiplyScalar((k + i * 2) % 5 < 2 ? 0.74 : 1.04 - (0.1 * i) / POINTS);
        color.setXYZ(v, tone.r, tone.g, tone.b);
        if (i === POINTS - 1) continue;
        const w = (line * POINTS + i) * ring + ((k + 1) % ring);
        index.push(v, w, v + ring, v + ring, w, w + ring);
      }
  for (let i = rope; i < total; i++) index.push(i);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-boat-rig';
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('color', color);
  geometry.setIndex(index);

  const spine = new Float32Array(POINTS * 3);
  /** One line: `out` 0 made fast to `shore`, 1 coiled on deck. */
  const lay = (line: number, shore: Vec, out: number) => {
    const [dx, dy, dz] = BOAT_DOLLIES[line];
    const [cx, cy, cz] = COILS[line];
    const [sx, sy, sz] = shore;
    const fall = 0.2 + 0.1 * Math.hypot(sx - dx, sz - dz);
    for (let i = 0; i < POINTS; i++) {
      const u = i / (POINTS - 1);
      // Made fast: two turns on the dolly, over the side, and down to the ring.
      let fx: number;
      let fy: number;
      let fz: number;
      if (u < 0.3) {
        const a = (u / 0.3) * Math.PI * 4;
        fx = dx + 0.085 * Math.cos(a);
        fy = dy - 0.06 + 0.05 * (u / 0.3);
        fz = dz + 0.085 * Math.sin(a);
      } else {
        const t = (u - 0.3) / 0.7;
        fx = dx + 0.085 + (sx - dx - 0.085) * t;
        fy = dy - 0.01 + (sy - dy + 0.01) * t - fall * 4 * t * (1 - t) * (0.6 + 0.4 * t);
        fz = dz + (sz - dz) * t;
      }
      // Coiled down flat, from the outside in, and a second layer on top.
      const turns = u * Math.PI * 2 * 4.4;
      const r = 0.235 - 0.026 * (((u * 4.4) % 2.2) / 1);
      const kx = cx + r * Math.cos(turns);
      const ky = cy + RADIUS + (u > 0.5 ? 0.036 : 0) + 0.004 * Math.sin(turns * 3);
      const kz = cz + r * Math.sin(turns);
      // The shore end is let go first; the rest follows it aboard.
      const w = smooth(out * 1.7 - (1 - u) * 0.7);
      spine[i * 3] = fx + (kx - fx) * w;
      spine[i * 3 + 1] = fy + (ky - fy) * w + 0.42 * 4 * w * (1 - w) * u;
      spine[i * 3 + 2] = fz + (kz - fz) * w;
    }
    for (let i = 0; i < POINTS; i++) {
      const a = Math.max(0, i - 1) * 3;
      const b = Math.min(POINTS - 1, i + 1) * 3;
      let tx = spine[b] - spine[a];
      let ty = spine[b + 1] - spine[a + 1];
      let tz = spine[b + 2] - spine[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      // Across the rope and level, then the third way; a rope never stands plumb here.
      let nx = -tz;
      let nz = tx;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      const mx = ty * nz;
      const my = tz * nx - tx * nz;
      const mz = -ty * nx;
      for (let k = 0; k < ring; k++) {
        const angle = (k / ring) * Math.PI * 2;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const ox = nx * c + mx * s;
        const oy = my * s;
        const oz = nz * c + mz * s;
        const v = (line * POINTS + i) * ring + k;
        position.setXYZ(
          v,
          spine[i * 3] + ox * RADIUS,
          spine[i * 3 + 1] + oy * RADIUS,
          spine[i * 3 + 2] + oz * RADIUS
        );
        normal.setXYZ(v, ox, oy, oz);
      }
    }
  };
  let last = NaN;
  let where = '';
  /** Lay both lines for this moment. The stern line is let go a little before the bow's. */
  const pose = ({ lines, mooring }: Pick<CanalVoyageSample, 'lines' | 'mooring'>) => {
    if (last === lines && (lines === 1 || where === mooring)) return;
    last = lines;
    where = mooring;
    const shore = BOAT_SHORE[mooring];
    lay(0, shore[0], clamp(lines * 1.25));
    lay(1, shore[1], clamp(lines * 1.25 - 0.25));
    position.needsUpdate = true;
    normal.needsUpdate = true;
  };
  pose({ lines: 0, mooring: 'wharf' });
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-2.4, -0.1, -6.8),
    new THREE.Vector3(1.6, 1.8, 6.8)
  );
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  return { geometry, pose };
}

export function createCanalBoatRigMaterial() {
  return new THREE.MeshStandardMaterial({
    name: 'canal-boat-rig',
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
  });
}
