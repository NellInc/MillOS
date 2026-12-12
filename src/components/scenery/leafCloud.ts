/**
 * Leaf-cloud crowns: a broadleaf canopy built as a handful of clustered
 * foliage MASSES, each a shell of small alpha-cut leaf cards, instead of one
 * eight-card cage through the trunk axis.
 *
 * WHY. The cage put every card through the crown centre, so the crown read as
 * a single flat blob (one green, one size, the sky showing through its middle)
 * from every side, and it filled only the ellipse inscribed in its quads, so a
 * crown looked about a third smaller than its envelope. A real broadleaf crown
 * is a few sub-crowns hung off the scaffold limbs, each lit on its sun side and
 * dark underneath, with sky gaps BETWEEN the masses and the limbs showing under
 * the lower ones. That is what the clump layout below builds; the shading that
 * reads it (occlusion by depth into the crown, light through the outer leaves)
 * is `foliageShading.ts`, fed by the crown depth this file writes.
 *
 * COST. Every card is 12 non-indexed vertices (two triangles in both windings,
 * as `pushCard` in InstancedFoliage: exactly one winding survives culling, and
 * FrontSide keeps the outward-bent normals). One shared geometry per crown
 * variant drawn through an InstancedMesh, so the vertex count is a one-off; the
 * triangle count is per drawn tree, which is why each variant has a NEAR cloud
 * and a FAR cloud with the same masses and a quarter of the cards.
 *
 * DEPTH RIDES THE NORMAL. How deep a vertex sits in the crown (0 on the skin,
 * toward 1 at the core and underneath) is written as the LENGTH of its normal,
 * 1 + depth, which `foliageShading.ts` reads back as `length(normal) - 1`.
 * three normalises every normal before lighting, shadow bias or the world
 * surface sees it, so nothing else notices; and a geometry that was never
 * encoded (an old cage, a generated replacement, a GLB) has unit normals and
 * reads depth 0, which is exactly the old shading. A separate attribute would
 * read a stale generic value on any geometry that lacks it.
 */

import * as THREE from 'three';

/** One foliage mass, in crown units: x and z in crown radii, y in crown half-heights. */
export interface CrownClump {
  x: number;
  y: number;
  z: number;
  /** Mass radius as a fraction of the crown radius. */
  r: number;
}

export interface LeafCloudSpec {
  /** Horizontal crown half-extent, metres. */
  radius: number;
  /** Vertical crown half-extent, metres. */
  height: number;
  /** Crown centre height above the tree's root, metres. */
  centerY: number;
  clumps: readonly CrownClump[];
  /** Cards on each mass's outer shell. */
  shellCards: number;
  /** Cards on each mass's inner shell, which fills the mass so the sky only
   *  shows between masses, never through one. */
  innerCards: number;
  /** Card half-size as a fraction of the mass radius. */
  cardScale: number;
  /** Vertical squash of a mass (a crown mass is wider than it is tall). */
  squash: number;
  seed: number;
}

/** Small deterministic stream (mulberry32): the geometry is identical every load. */
function stream(seed: number) {
  let a = Math.floor(seed * 1e6) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Crown masses for a broadleaf habit.
 *
 * One crowning mass on the leader, then `count - 1` masses spiralled down the
 * crown on the golden angle, each pushed out to `spread` of the radius and
 * shrinking toward the bottom. The lowest ring leaves the centre of the
 * underside open, which is where the scaffold limbs show.
 */
export function crownClumps({
  count,
  spread,
  topR,
  ringTop,
  ringBottom,
  lowest,
  seed,
}: {
  count: number;
  spread: number;
  topR: number;
  ringTop: number;
  ringBottom: number;
  /** Crown-unit height of the lowest ring centre (negative, below the middle). */
  lowest: number;
  seed: number;
}): CrownClump[] {
  const rand = stream(seed);
  const clumps: CrownClump[] = [{ x: 0, y: 0.42, z: 0, r: topR }];
  const ring = count - 1;
  for (let i = 0; i < ring; i++) {
    const t = (i + 0.5) / ring;
    const y = 0.36 + (lowest - 0.36) * t + (rand() - 0.5) * 0.12;
    const reach = spread * Math.sqrt(Math.max(0.2, 1 - y * y * 0.6)) * (0.9 + rand() * 0.2);
    const angle = i * 2.3999632297 + seed * 3.1 + (rand() - 0.5) * 0.4;
    clumps.push({
      x: Math.cos(angle) * reach,
      y,
      z: Math.sin(angle) * reach,
      r: (ringTop + (ringBottom - ringTop) * t) * (0.9 + rand() * 0.2),
    });
  }
  return clumps;
}

interface CloudBuilder {
  position: number[];
  normal: number[];
  uv: number[];
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** Leaf atlas cell rect (2x2 atlas), optionally mirrored in u. */
function cellRect(cell: number, mirror: boolean): [number, number, number, number] {
  const cx = (cell % 2) * 0.5;
  const cy = (cell >> 1) * 0.5;
  return mirror ? [cx + 0.5, cy, cx, cy + 0.5] : [cx, cy, cx + 0.5, cy + 0.5];
}

/**
 * Crown depth for a point in tree space: how far it sits inside the crown
 * ellipsoid, plus how far below its middle. 0 on the upper skin, toward 1 at
 * the core and under the crown.
 */
export function foliageDepthAt(
  x: number,
  y: number,
  z: number,
  centreY: number,
  radius: number,
  height: number
): number {
  const qx = x / radius;
  const qy = (y - centreY) / height;
  const qz = z / radius;
  const inside = 1 - Math.min(1, Math.hypot(qx, qy, qz));
  const below = Math.max(0, -qy);
  return Math.min(1, inside * 1.1 + below * 0.32);
}

/** Read back the depth `encodeFoliageDepth` wrote into a normal. */
export const decodeFoliageDepth = (nx: number, ny: number, nz: number): number =>
  Math.min(1, Math.max(0, Math.hypot(nx, ny, nz) - 1));

/**
 * Write a depth field into a card geometry's normals (length 1 + depth). Call
 * it LAST: `BufferGeometry.scale`/`applyMatrix4` renormalise normals and would
 * erase it.
 */
export function encodeFoliageDepth(
  geometry: THREE.BufferGeometry,
  depthAt: (x: number, y: number, z: number) => number
): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < position.count; i++) {
    const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) || 1;
    const depth = Math.min(
      1,
      Math.max(0, depthAt(position.getX(i), position.getY(i), position.getZ(i)))
    );
    const k = (1 + depth) / length;
    normal.setXYZ(i, normal.getX(i) * k, normal.getY(i) * k, normal.getZ(i) * k);
  }
  normal.needsUpdate = true;
  return geometry;
}

/**
 * Build a leaf cloud. See the file header for the design; the numbers per
 * habit live with the callers.
 */
export function createLeafCloud(spec: LeafCloudSpec): THREE.BufferGeometry {
  const { radius: R, height: H, centerY, clumps, cardScale, squash } = spec;
  const rand = stream(spec.seed + 0.137);
  const b: CloudBuilder = { position: [], normal: [], uv: [] };
  const crownC = new THREE.Vector3(0, centerY, 0);
  const masses = clumps.map((c) => ({
    centre: new THREE.Vector3(c.x * R, centerY + c.y * H, c.z * R),
    r: c.r * R,
  }));
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3(1, 0, 0);

  const occludedByOther = (p: THREE.Vector3, self: number) =>
    masses.some((m, j) => {
      if (j === self) return false;
      _a.copy(p).sub(m.centre);
      _a.y /= squash;
      return _a.length() < m.r * 0.62;
    });

  const vertexNormal = (v: THREE.Vector3, mass: (typeof masses)[number], out: THREE.Vector3) => {
    // Mostly the mass's own sphere, so each mass has a lit and an unlit side;
    // partly the whole crown's, so the crown still reads as one volume.
    _a.copy(v).sub(mass.centre);
    _a.y /= squash;
    if (_a.lengthSq() < 1e-8) _a.set(0, 1, 0);
    _a.normalize();
    _b.copy(v).sub(crownC);
    _b.x /= R;
    _b.y /= H;
    _b.z /= R;
    if (_b.lengthSq() < 1e-8) _b.set(0, 1, 0);
    _b.normalize();
    out.copy(_a).multiplyScalar(0.62).addScaledVector(_b, 0.38);
    if (out.lengthSq() < 1e-8) out.set(0, 1, 0);
    return out.normalize();
  };

  const corner = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const normals = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const pushCard = (
    centre: THREE.Vector3,
    facing: THREE.Vector3,
    half: number,
    mass: (typeof masses)[number],
    inner: boolean
  ) => {
    const n = facing.clone().normalize();
    const t = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.92 ? up : side).normalize();
    const bt = new THREE.Vector3().crossVectors(n, t);
    const roll = rand() * Math.PI * 2;
    const tr = t.clone().multiplyScalar(Math.cos(roll)).addScaledVector(bt, Math.sin(roll));
    const br = new THREE.Vector3().crossVectors(n, tr);
    const signs = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let k = 0; k < 4; k++) {
      corner[k]
        .copy(centre)
        .addScaledVector(tr, signs[k][0] * half)
        .addScaledVector(br, signs[k][1] * half);
      vertexNormal(corner[k], mass, normals[k]);
    }
    const [u0, v0, u1, v1] = cellRect(Math.floor(rand() * 4) % 4, rand() > 0.5);
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    const depthBias = inner ? 0.12 : 0;
    const emit = (i: number) => {
      const p = corner[i];
      const depth = Math.min(1, foliageDepthAt(p.x, p.y, p.z, centerY, R, H) + depthBias);
      b.position.push(p.x, p.y, p.z);
      b.normal.push(
        normals[i].x * (1 + depth),
        normals[i].y * (1 + depth),
        normals[i].z * (1 + depth)
      );
      b.uv.push(uvs[i][0], uvs[i][1]);
    };
    for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) emit(i);
  };

  const dir = new THREE.Vector3();
  const random = new THREE.Vector3();
  const centre = new THREE.Vector3();
  masses.forEach((mass, index) => {
    for (const [cards, shell, scale, inner] of [
      [spec.shellCards, 0.74, cardScale, false],
      [spec.innerCards, 0.3, cardScale * 1.25, true],
    ] as const) {
      for (let i = 0; i < cards; i++) {
        // Fibonacci directions with jitter: even cover of the mass, no grid.
        const fy = 1 - ((i + 0.5) / cards) * 2;
        const ring = Math.sqrt(Math.max(0, 1 - fy * fy));
        const phi = i * 2.3999632297 + index * 1.7 + rand() * 0.6;
        dir.set(Math.cos(phi) * ring, fy, Math.sin(phi) * ring);
        dir.x += (rand() - 0.5) * 0.3;
        dir.z += (rand() - 0.5) * 0.3;
        dir.normalize();
        centre.copy(dir).multiplyScalar(mass.r * shell);
        centre.y *= squash;
        centre.add(mass.centre);
        // A card buried in a neighbouring mass is never seen: skip it.
        if (!inner && occludedByOther(centre, index)) continue;
        // Half the facing is the shell direction (leaves turn to the light,
        // outward), half random, so the silhouette breaks into cards seen
        // at every angle rather than a scaled shell seen edge-on.
        random.set(rand() - 0.5, rand() - 0.5, rand() - 0.5);
        if (random.lengthSq() < 1e-6) random.set(0, 1, 0);
        random.normalize();
        const facing = dir.clone().multiplyScalar(0.55).addScaledVector(random, 0.45);
        if (facing.lengthSq() < 1e-6) facing.copy(dir);
        pushCard(centre, facing, mass.r * scale * (0.85 + rand() * 0.3), mass, inner);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** A crown habit: its masses and the card budget of its two levels of detail. */
export interface CrownHabit {
  radius: number;
  height: number;
  centerY: number;
  clumps: readonly CrownClump[];
  squash: number;
  seed: number;
}

/** Near and far clouds of one habit. Same masses, so the switch keeps the silhouette. */
export function createCrownLevels(habit: CrownHabit) {
  const base = {
    radius: habit.radius,
    height: habit.height,
    centerY: habit.centerY,
    clumps: habit.clumps,
    squash: habit.squash,
    seed: habit.seed,
  };
  return {
    // Twelve cards at 0.54 of a mass (was nine at 0.66): the same leaf area in
    // smaller cards, so a crown is not read as a handful of chunky discs.
    near: createLeafCloud({ ...base, shellCards: 12, innerCards: 2, cardScale: 0.54 }),
    far: createFarCloud(habit),
  };
}

/**
 * The far level of a habit: its largest masses only (six in ten), three big
 * cards each. Past the switch distance a crown is tens of pixels across, and
 * the far level is drawn for most of the trees in any wide view, so it is the
 * level that sets the frame's tree cost: 72-96 triangles a crown, against
 * 440-528 near.
 */
export function createFarCloud(habit: CrownHabit): THREE.BufferGeometry {
  const keep = Math.ceil(habit.clumps.length * 0.6);
  const clumps = [...habit.clumps].sort((a, b) => b.r - a.r).slice(0, keep);
  return createLeafCloud({
    radius: habit.radius,
    height: habit.height,
    centerY: habit.centerY,
    clumps,
    squash: habit.squash,
    seed: habit.seed,
    shellCards: 3,
    innerCards: 1,
    cardScale: 1.25,
  });
}
