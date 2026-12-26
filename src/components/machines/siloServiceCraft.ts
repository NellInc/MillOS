/**
 * The feet of the grain silos and what is plumbed into them (art entry B10).
 *
 * THE DARK BARS. Four square posts stood half inside each skirt, axis-aligned, so
 * a dark corner poked through the sheet at each diagonal and ran a metre past the
 * collar. In front of every post, and at eleven places between them, an anchor
 * was three loose slabs with nothing across the top. Here a post is a galvanised
 * tube turned to face out, standing on a bolted foot and ending under the collar,
 * and an anchor is a chair: a sole, two tapered gussets, a cap and a holding-down
 * bolt through both.
 *
 * The aeration ducts were square timber-like beams. They are rolled round duct
 * now: a riser off the fan, one bend, a Y, and a flanged branch entering each
 * skirt square to the sheet. Each silo also has the outlet it empties through.
 */
import * as THREE from 'three';
import { SILO_ACCESS_LAYOUT, SILO_ASSEMBLY_SIZE, SITE_LAYOUT } from '../../constants/siteLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { block, join, rod, type Parts } from './machineDoorCraft';

/** Installed size of a silo over its authored size: the feet are drawn in metres. */
const INSTALLED = SITE_LAYOUT.machineDimensions.silo.map(
  (size, axis) => size / SILO_ASSEMBLY_SIZE[axis]
) as [number, number, number];

/** Installed metres: the skirt sheet, and the underside of the collar at its top. */
export const SILO_FOOT = {
  skirt: SILO_ACCESS_LAYOUT.baseRadius * INSTALLED[0],
  collar: 2.47 * INSTALLED[1],
  post: 0.21,
  chair: 0.42,
} as const;

/** Metres back to the assembly's authored frame. */
function authored(parts: Parts, name: string): THREE.BufferGeometry {
  const geometry = join(parts, name);
  geometry.scale(1 / INSTALLED[0], 1 / INSTALLED[1], 1 / INSTALLED[2]);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const facing = (parts: Parts, from: number, angle: number) => {
  for (const part of parts.slice(from)) part.rotateY(angle);
};

/**
 * One post in the unit box its instance is scaled from. All four corners share
 * one matrix but for the corner, so the section has to look the same turned by a
 * quarter: a square tube set on the diagonal, flat to the sheet it stiffens.
 */
export function createSiloPost(): THREE.BufferGeometry {
  const parts: Parts = [];
  const { post, collar } = SILO_FOOT;
  // Foot plate top at 0.14: the plinth's own flange ends there.
  block(parts, [0, collar / 2 + 0.05, 0], [post, collar - 0.1, post]);
  block(parts, [0, collar - 0.015, 0], [post * 1.55, 0.03, post * 1.55]);
  block(parts, [0, 0.125, 0], [post * 2.3, 0.05, post * 2.3]);
  const geometry = join(parts, 'silo-post');
  geometry.rotateY(Math.PI / 4);
  // The instance is centred at 1.5 authored metres and scaled by (width, 3, width).
  geometry.translate(0, -1.5 * INSTALLED[1], 0);
  geometry.scale(
    1 / (SILO_ACCESS_LAYOUT.supportWidth * INSTALLED[0]),
    1 / (3 * INSTALLED[1]),
    1 / (SILO_ACCESS_LAYOUT.supportWidth * INSTALLED[2])
  );
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** A tapered rib standing on the foot, thin along x, leaning back to the sheet. */
function gusset(parts: Parts, x: number, back: number, depth: number, y0: number, y1: number) {
  const half = 0.012;
  const front = back + depth;
  const top = back + depth * 0.42;
  const p: [number, number, number][] = [
    [x - half, y0, back],
    [x - half, y0, front],
    [x - half, y1, top],
    [x - half, y1, back],
    [x + half, y0, back],
    [x + half, y0, front],
    [x + half, y1, top],
    [x + half, y1, back],
  ];
  const quads = [
    [0, 1, 2, 3],
    [5, 4, 7, 6],
    [1, 5, 6, 2],
  ];
  const position: number[] = [];
  const index: number[] = [];
  for (const quad of quads) {
    const base = position.length / 3;
    for (const corner of quad) position.push(...p[corner]);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const rib = new THREE.BufferGeometry().setIndex(index);
  rib.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  rib.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  rib.computeVertexNormals();
  parts.push(rib);
}

/** Holding-down bolts and corner ribs of the four posts, in place of the slabs. */
export function createSiloPostFeet(): THREE.BufferGeometry {
  const parts: Parts = [];
  const { skirt, post } = SILO_FOOT;
  for (let corner = 0; corner < 4; corner += 1) {
    const from = parts.length;
    const face = skirt + post / 2 - 0.004;
    gusset(parts, 0, face, 0.12, 0.15, 0.46);
    for (const x of [-0.17, 0.17]) {
      rod(parts, [x, 0.168, face + 0.055], 0.034, 0.036, 'y', 6);
    }
    facing(parts, from, Math.PI / 4 + (corner * Math.PI) / 2);
  }
  return authored(parts, 'silo-post-feet');
}

/** Azimuths of the anchor chairs, clear of the ladder strip and the four posts. */
export const SILO_CHAIR_ANGLES = Array.from(
  { length: 16 },
  (_, i) => (i / 16) * Math.PI * 2
).filter((angle) => {
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
  return Math.abs(turn) >= 0.28 && Math.abs(Math.cos(angle * 2)) >= 0.15;
});

/** Base flange, collar and eleven anchor chairs, one merged ring as before. */
export function createSiloAnchorChairs(): THREE.BufferGeometry {
  const parts: Parts = [];
  const { skirt, chair, collar } = SILO_FOOT;
  // One lathe to a face: a rolled section has crisp folds, and a shared one rounds them.
  const lathe = (profile: readonly (readonly [number, number])[]) => {
    const ring = profile.map(([out, y]) => new THREE.Vector2(skirt + out, y));
    for (let i = 1; i < ring.length; i += 1) {
      parts.push(new THREE.LatheGeometry([ring[i - 1], ring[i]], 32));
    }
  };
  // Rolled angle: its foot on the slab, its leg up the sheet.
  lathe([
    [0.27, 0],
    [0.27, 0.075],
    [0.03, 0.075],
    [0.03, 0.19],
    [-0.02, 0.19],
  ]);
  lathe([
    [-0.02, collar],
    [0.15, collar],
    [0.15, collar + 0.11],
    [-0.02, collar + 0.11],
  ]);
  for (const angle of SILO_CHAIR_ANGLES) {
    const from = parts.length;
    const back = skirt - 0.01;
    for (const x of [-0.13, 0.13]) gusset(parts, x, back, 0.25, 0.075, chair);
    block(parts, [0, chair + 0.014, back + 0.075], [0.34, 0.028, 0.17]);
    const head = new THREE.CylinderGeometry(0.042, 0.042, 0.036, 6, 1, true);
    const crown = new THREE.CircleGeometry(0.042, 6).rotateX(-Math.PI / 2).translate(0, 0.018, 0);
    for (const bolt of [head, crown]) parts.push(bolt.translate(0, chair + 0.045, back + 0.085));
    rod(parts, [0, chair / 2 + 0.08, back + 0.085], 0.018, chair + 0.06, 'y', 5, true);
    facing(parts, from, angle);
  }
  return authored(parts, 'silo-anchor-chairs');
}

const GALV = '#a3aeb4';
const GALV_SHADE = '#7d898f';
const STEEL_DARK = '#2d353b';
const CONCRETE = '#8c9092';
const UP = new THREE.Vector3(0, 1, 0);

type Point = readonly [number, number, number];

function duct(g: PlotGeometry, path: readonly Point[], radius: number, rings: number): void {
  const curve = new THREE.CatmullRomCurve3(
    path.map((point) => new THREE.Vector3(...point)),
    false,
    'centripetal'
  );
  g.add(new THREE.TubeGeometry(curve, rings, radius, 10, false), GALV);
}

/** A bolted joint: two thin flanges back to back round a duct. */
function flange(g: PlotGeometry, at: Point, along: THREE.Vector3, radius: number, depth = 0.055) {
  g.add(
    new THREE.CylinderGeometry(radius, radius, depth, 10)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
      .translate(...at),
    GALV_SHADE
  );
}

/** Where a branch enters the skirt, measured round from the line between two silos. */
const BRANCH_AZIMUTH = THREE.MathUtils.degToRad(54);
const DUCT = { y: 1.56, trunk: 0.19, branch: 0.15, teeX: 70.28 } as const;

/** Centre line of one branch, from the Y to 0.3 m inside the skirt. */
export function aerationBranch(bz: number, side: 1 | -1): Point[] {
  const [siloX] = SITE_LAYOUT.machines.silos[0].position;
  const pitch = 6.5;
  const at = (r: number): Point => [
    siloX + Math.cos(BRANCH_AZIMUTH) * r,
    DUCT.y,
    bz + side * (pitch - Math.sin(BRANCH_AZIMUTH) * r),
  ];
  const { skirt } = SILO_FOOT;
  return [
    [DUCT.teeX, DUCT.y, bz],
    [DUCT.teeX - 0.42, DUCT.y, bz + side * 0.17],
    at(skirt + 0.85),
    at(skirt + 0.3),
    at(skirt - 0.3),
  ];
}

/** Round ducts for one fan of the east apron, whose scroll is at (bx + 0.08, bz - 0.18). */
export function addAerationDucts(g: PlotGeometry, bx: number, bz: number): void {
  const riser = bx - 0.24;
  // Square-to-round transition out of the scroll, then one sweep to the Y.
  g.add(
    new THREE.CylinderGeometry(DUCT.trunk, 0.27, 0.3, 4, 1, true)
      .rotateY(Math.PI / 4)
      .translate(riser, 1.05, bz - 0.18),
    GALV
  );
  duct(
    g,
    [
      [riser, 1.14, bz - 0.18],
      [riser, 1.3, bz - 0.18],
      [riser - 0.13, 1.5, bz - 0.14],
      [riser - 0.42, DUCT.y, bz - 0.04],
      [DUCT.teeX, DUCT.y, bz],
    ],
    DUCT.trunk,
    7
  );
  flange(g, [riser, 1.2, bz - 0.18], UP, DUCT.trunk + 0.045);
  g.add(
    new THREE.CylinderGeometry(0.23, 0.23, 0.44, 12, 1, true).translate(DUCT.teeX, DUCT.y, bz),
    GALV
  );
  flange(g, [DUCT.teeX, DUCT.y + 0.23, bz], UP, 0.265, 0.035);
  // The Y stands on its own leg and pad: a duct this size is never left hanging.
  g.box([0.1, DUCT.y - 0.3, 0.1], [DUCT.teeX, (DUCT.y - 0.3) / 2 + 0.08, bz], STEEL_DARK);
  g.box([0.42, 0.1, 0.42], [DUCT.teeX, 0.17, bz], CONCRETE);
  for (const side of [-1, 1] as const) {
    const path = aerationBranch(bz, side);
    duct(g, path, DUCT.branch, 5);
    const [ax, ay, az] = path[3];
    const [ex, , ez] = path[4];
    const inward = new THREE.Vector3(ex - ax, 0, ez - az).normalize();
    flange(g, [ax, ay, az], inward, DUCT.branch + 0.05);
    // Sealing ring bolted to the sheet the duct goes through.
    flange(g, [ax + inward.x * 0.27, ay, az + inward.z * 0.27], inward, DUCT.branch + 0.1, 0.06);
  }
}

/** Along the skirt from due east, clear of the bin cabinets in front of two silos. */
export const SILO_OUTLET = { round: 0.27, sill: 1.22, width: 0.62 } as const;

/**
 * The outlet a silo is emptied through: a sloped boot out of the skirt, a rack
 * gate worked by a handwheel, a canvas sock, and a tray with what the last load
 * left. Laid out facing +x at the origin, then turned about the silo.
 */
export function addSiloOutlet(g: PlotGeometry, siloX: number, siloZ: number): void {
  const start = g.parts.length;
  const { sill, width } = SILO_OUTLET;
  const face = SILO_FOOT.skirt;
  const profile = new THREE.Shape(
    [
      [-0.12, sill + 0.95],
      [0.16, sill + 0.95],
      [0.66, sill + 0.42],
      [0.66, sill],
      [0.24, sill],
      [-0.12, sill + 0.34],
    ].map(([x, y]) => new THREE.Vector2(x, y))
  );
  g.add(
    new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false }).translate(
      face,
      0,
      -width / 2
    ),
    GALV
  );
  // Collar plate on the sheet, and a rolled stiffener across the slope.
  g.box([0.05, 0.86, width + 0.26], [face + 0.02, sill + 0.65, 0], GALV_SHADE);
  g.beam(
    [face + 0.41, sill + 0.705, -width / 2 - 0.03],
    [face + 0.41, sill + 0.705, width / 2 + 0.03],
    0.05,
    GALV_SHADE
  );
  for (const y of [sill + 0.3, sill + 1.0]) {
    for (const z of [-0.38, 0.38]) {
      g.add(
        new THREE.CylinderGeometry(0.02, 0.02, 0.03, 5)
          .rotateZ(Math.PI / 2)
          .translate(face + 0.055, y, z),
        '#c4ccd0'
      );
    }
  }
  // An inspection plate on the boot's front, held by two dogs.
  g.box([0.014, 0.23, 0.36], [face + 0.666, sill + 0.24, 0], GALV_SHADE);
  for (const z of [-0.13, 0.13])
    g.box([0.03, 0.09, 0.03], [face + 0.676, sill + 0.35, z], STEEL_DARK);
  // Rack gate: a frame under the mouth, its blade drawn part way out to the side.
  const mouth = face + 0.45;
  // The boot's flange, bolted down to the gate's frame along the three sides that show.
  g.box([0.58, 0.026, width + 0.18], [mouth, sill + 0.018, 0], GALV_SHADE);
  const bolts = [-0.2, 0, 0.2];
  for (const [x, z] of [
    ...bolts.flatMap((x) => [-0.355, 0.355].map((z) => [x, z])),
    ...bolts.map((z) => [0.25, z]),
  ])
    g.add(
      new THREE.CylinderGeometry(0.017, 0.017, 0.024, 6).translate(mouth + x, sill + 0.043, z),
      '#c4ccd0'
    );
  g.box([0.54, 0.07, width + 0.1], [mouth, sill - 0.03, 0], STEEL_DARK);
  for (const x of [-0.24, 0.24]) {
    g.box([0.05, 0.07, 0.62], [mouth + x, sill - 0.03, width / 2 + 0.33], STEEL_DARK);
  }
  g.box([0.42, 0.018, 0.5], [mouth, sill - 0.03, width / 2 + 0.24], '#b9c1c5');
  // Its end is turned up, for a hand.
  g.box([0.42, 0.07, 0.016], [mouth, sill - 0.004, width / 2 + 0.49], '#b9c1c5');
  // Shaft, bearing and handwheel facing the apron.
  const wheelZ = width / 2 + 0.52;
  g.add(
    new THREE.CylinderGeometry(0.018, 0.018, 0.62, 5)
      .rotateZ(Math.PI / 2)
      .translate(mouth + 0.07, sill + 0.05, wheelZ),
    '#c4ccd0'
  );
  const wheelX = mouth + 0.38;
  g.add(
    new THREE.TorusGeometry(0.19, 0.017, 4, 14)
      .rotateY(Math.PI / 2)
      .translate(wheelX, sill + 0.05, wheelZ),
    '#c2352b'
  );
  for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    g.add(
      new THREE.BoxGeometry(0.016, 0.37, 0.026)
        .rotateX(turn)
        .translate(wheelX, sill + 0.05, wheelZ),
      '#c2352b'
    );
  }
  // Canvas sock clamped to the mouth, hanging clear of the tray.
  g.add(
    new THREE.CylinderGeometry(0.2, 0.2, 0.09, 16, 1, true).translate(mouth, sill - 0.1, 0),
    GALV_SHADE
  );
  // Six even pleats over wire rings, a worm clamp at the top and a hoop in the hem.
  const pleats = 6;
  g.add(
    new THREE.LatheGeometry(
      Array.from(
        { length: pleats * 2 + 1 },
        (_, i) => new THREE.Vector2(i % 2 ? 0.19 : 0.172, 0.62 + (i * 0.49) / (pleats * 2))
      ),
      16
    ).translate(mouth, 0, 0),
    '#8a8470'
  );
  for (const [y, r, high] of [
    [1.062, 0.2, 0.034],
    [0.63, 0.186, 0.026],
  ])
    g.add(new THREE.CylinderGeometry(r, r, high, 16, 1, true).translate(mouth, y, 0), '#a9b2b6');
  g.box([0.05, 0.03, 0.06], [mouth + 0.205, 1.062, 0.03], STEEL_DARK);
  // The tray stands on the silos' pad, whose top is 16 cm up.
  const pad = SITE_LAYOUT.bulkStorage.siloPad.size[1];
  g.box([0.86, 0.05, 0.86], [mouth, pad + 0.02, 0], STEEL_DARK);
  g.add(
    new THREE.ConeGeometry(0.33, 0.13, 10, 1, true).translate(mouth, pad + 0.109, 0),
    '#c79a4b'
  );
  for (const part of g.parts.slice(start)) {
    part.rotateY(-SILO_OUTLET.round).translate(siloX, 0, siloZ);
  }
}
