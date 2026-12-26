/**
 * STEP-FREE PERSONNEL DOORS (2026-11-07): a level door in each gable wall
 * beside its dock, at the end of the east walkway, with what makes it a way
 * out for everyone (PERSONNEL_DOORS, accessibilityLayout.ts):
 *
 * - inside: the east walkway runs on to the door (OptimizedFactoryInfrastructure
 *   `buildWalkwayLanes`), a yellow pedestrian barrier along its west edge for
 *   the last five metres, an illuminated exit sign over the door and a
 *   directional one on a post where the protected run begins;
 * - the door: a steel frame through the plinth (the shell leaves the opening,
 *   `buildFactoryGlazing` and `buildFactoryLowerWallSegments`), a flush
 *   threshold plate and a leaf held open outward against its east jamb, with
 *   a push bar and a vision panel;
 * - outside: a level concrete landing, bollards at its corners, a painted walk
 *   and an assembly point with its sign.
 *
 * The exit signs are light sources (unlit material); everything else is paint
 * or solid matter and lit. World coordinates throughout.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  PERSONNEL_DOOR,
  PERSONNEL_DOORS,
  REAR_CROSS_PATH,
} from '../../constants/accessibilityLayout';
import {
  applyWorldSurface,
  type WorldSurfaceOverrides,
  type WorldSurfaceProfileName,
} from '../../utils/worldSurface';
import { artOn } from '../../runtime/artSwitches';
import { FRONT_DOOR } from '../../constants/frontEntrance';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { DrillExitSigns } from './DrillExitSigns';
import { EXIT_SIGNS, SIGN_BOX_DEPTH } from './exitSignLayout';

type Door = (typeof PERSONNEL_DOORS)[number];

const lit = (
  name: string,
  color: string,
  roughness = 0.7,
  metalness = 0,
  profile?: WorldSurfaceProfileName,
  overrides?: WorldSurfaceOverrides,
  envMapIntensity?: number
) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name,
      color,
      roughness,
      metalness,
      ...(envMapIntensity !== undefined ? { envMapIntensity } : {}),
    }),
    profile ?? (metalness >= 0.55 ? 'metal' : roughness >= 0.8 ? 'masonry' : 'painted'),
    overrides
  );

const M = {
  frame: lit('exit-door-frame', '#4a5056', 0.38, 0.25, undefined, { weatherWet: true }),
  leaf: lit('exit-door-leaf', '#3d5a4c', 0.42, 0.06, undefined, { weatherWet: true }),
  steel: lit('exit-door-hardware', '#b7bcc1', 0.22, 0.85, undefined, { weatherWet: true }, 1.12),
  concrete: lit('exit-landing-concrete', '#a7a49c', 0.82, 0, 'masonry', {
    lichen: 0,
    weatherWet: true,
  }),
  barrier: lit('exit-walk-barrier', '#e0b21a', 0.4, 0.06, 'signage', { weatherWet: true }),
  housing: lit('exit-sign-housing', '#e9e9e6', 0.46),
  post: lit('exit-sign-post', '#3b4148', 0.36, 0.55, undefined, { weatherWet: true }, 1.08),
  // ART finYard: the green goes when finYard is on for good; the back of a sign is bare metal.
  signBack: lit('assembly-sign-back', artOn('finYard') ? '#848c90' : '#1d7a46', 0.58, 0, 'signage'),
  walkFill: lit('exit-walk-green', '#2f7d4a', 0.85, 0, 'signage'),
  walkLine: lit('exit-walk-white', '#f2f2ee', 0.85, 0, 'signage'),
};
/** The bulkhead's diffuser is a light source: unlit. */
const LAMP = new THREE.MeshBasicMaterial({ name: 'exit-bulkhead-diffuser', color: '#fff1d6' });
const GLASS = new THREE.MeshStandardMaterial({
  name: 'exit-door-vision-panel',
  color: '#cfe3e6',
  roughness: 0.05,
  metalness: 0.1,
  envMapIntensity: 1.35,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
});

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const rbox = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  radius = 0.008,
  segments = 1
) => {
  const g = new RoundedBoxGeometry(w, h, d, segments, radius).translate(x, y, z);
  return g.index ? g.toNonIndexed() : g;
};
const cylinder = (r: number, h: number, x: number, y: number, z: number, segments = 14) =>
  new THREE.CylinderGeometry(r, r, h, segments).translate(x, y, z).toNonIndexed();
const merge = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(flat)!;
  parts.forEach((part, index) => {
    if (flat[index] !== part) flat[index].dispose();
    part.dispose();
  });
  return merged;
};
/**
 * Thermoplastic road paint, laid a few millimetres proud of the yard: a slab
 * from under the yard's -0.02 m datum up to `top`. Proud, not a biased decal,
 * because the back walk crosses a yard strip that a decal at the overlay layer
 * went under; the white lines stand 3 mm proud of the green so no face is shared.
 */
const PAINT_TOP = { fill: 0.004, line: 0.007 } as const;
const PAINT_BOTTOM = -0.03;
const ground = (minX: number, maxX: number, minZ: number, maxZ: number, top: number) =>
  box(
    maxX - minX,
    top - PAINT_BOTTOM,
    maxZ - minZ,
    (minX + maxX) / 2,
    (top + PAINT_BOTTOM) / 2,
    (minZ + maxZ) / 2
  );

// ---------------------------------------------------------------------------
// Sign faces (ISO 7010 safe-condition green, white symbols), drawn once
// ---------------------------------------------------------------------------

const SAFE_GREEN = '#00843d';

function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A running figure, its body leaning toward +x; `s` scales it from a 100-unit-tall figure. */
function runningFigure(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.strokeStyle = '#ffffff';
  c.fillStyle = '#ffffff';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = 11;
  c.beginPath();
  c.arc(14, -88, 10, 0, Math.PI * 2);
  c.fill();
  const limb = (points: [number, number][]) => {
    c.beginPath();
    c.moveTo(...points[0]);
    for (const point of points.slice(1)) c.lineTo(...point);
    c.stroke();
  };
  c.lineWidth = 13;
  limb([
    [6, -70],
    [-8, -38],
  ]);
  c.lineWidth = 10;
  limb([
    [4, -66],
    [24, -56],
    [36, -64],
  ]);
  limb([
    [4, -66],
    [-14, -58],
    [-24, -68],
  ]);
  limb([
    [-8, -38],
    [12, -26],
    [16, 0],
  ]);
  limb([
    [-8, -38],
    [-22, -22],
    [-40, -16],
  ]);
  c.restore();
}

/** E001-style exit sign: a figure running to a doorway; with an arrow ahead when `arrow`. */
function drawExitSign(c: CanvasRenderingContext2D, arrow: boolean) {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = SAFE_GREEN;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#ffffff';
  c.lineWidth = 8;
  c.strokeRect(6, 6, w - 12, h - 12);
  // The doorway: a white frame with the green opening the figure runs into.
  c.fillStyle = '#ffffff';
  c.fillRect(w * 0.66, h * 0.16, w * 0.2, h * 0.7);
  c.fillStyle = SAFE_GREEN;
  c.fillRect(w * 0.66 + 9, h * 0.16 + 9, w * 0.2 - 18, h * 0.7 - 9);
  runningFigure(c, w * 0.5, h * 0.84, h / 140);
  if (arrow) {
    // Straight on: an arrow pointing up, at the left.
    const x = w * 0.17;
    c.strokeStyle = '#ffffff';
    c.fillStyle = '#ffffff';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(x, h * 0.84);
    c.lineTo(x, h * 0.36);
    c.stroke();
    c.beginPath();
    c.moveTo(x - 24, h * 0.42);
    c.lineTo(x, h * 0.14);
    c.lineTo(x + 24, h * 0.42);
    c.closePath();
    c.fill();
  }
}

/** E007-style assembly point: four people drawn together by four arrows, and the words. */
function drawAssemblySign(c: CanvasRenderingContext2D) {
  const bw = 256;
  const bh = 352;
  c.save();
  c.scale(c.canvas.width / bw, c.canvas.height / bh);
  c.fillStyle = SAFE_GREEN;
  c.fillRect(0, 0, bw, bh);
  c.strokeStyle = '#ffffff';
  c.lineWidth = 6;
  c.strokeRect(7, 7, bw - 14, bh - 14);
  c.fillStyle = '#ffffff';
  const cx = bw / 2,
    cy = bw / 2;
  for (const [dx, dy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    // A person: head and shoulders.
    const px = cx + dx * 26,
      py = cy + dy * 26;
    c.beginPath();
    c.arc(px, py - 13, 8, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(px - 13, py + 16);
    c.quadraticCurveTo(px - 13, py - 2, px, py - 2);
    c.quadraticCurveTo(px + 13, py - 2, px + 13, py + 16);
    c.closePath();
    c.fill();
    // An arrow from the corner toward them.
    const ax = cx + dx * 96,
      ay = cy + dy * 96,
      bx = cx + dx * 60,
      by = cy + dy * 60;
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
    c.stroke();
    c.beginPath();
    c.moveTo(bx - dx * 4, by - dy * 4);
    c.lineTo(bx + dx * 22, by - dy * 2);
    c.lineTo(bx - dx * 2, by + dy * 22);
    c.closePath();
    c.fill();
  }
  // The words, high-contrast white on green, under the pictogram.
  c.fillStyle = '#ffffff';
  c.fillRect(10, bw - 4, bw - 20, 5);
  c.font = '800 34px "Helvetica Neue", Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('ASSEMBLY', bw / 2, bw + (bh - bw) * 0.31);
  c.fillText('POINT', bw / 2, bw + (bh - bw) * 0.7);
  c.restore();
}

// ---------------------------------------------------------------------------
// Geometry, one merged set per material for both doors
// ---------------------------------------------------------------------------

/** Distance `d` out from the wall line toward the yard (negative: into the hall). */
const out = (door: Door, d: number) => door.wallZ + door.outward * d;

const D = PERSONNEL_DOOR;
const JAMB_FROM = D.openingHalfWidth + 0.02; // 2 cm into the plinth's end, no shared face
const JAMB_TO = D.clearWidth / 2;
const HEAD_TOP = D.openingTop - 0.12; // 2 cm into the light's bottom rail above
const LANDING_TO = D.landing.depth + 0.28;
const ASSEMBLY_HALF = D.assemblySize / 2;
const BARRIER_X = 35.25;
const BARRIER_FROM = 44.5;
const BARRIER_TO = 49.35;
const SIGN_POST = { x: 39, d: -6 } as const;
/** The assembly sign's post stands this far east of the square's middle: people
 * come up from the coach along the middle (x 37). ART A21: 0 goes when A21 is on for good. */
// ART finYard: 1.3 goes when finYard is on for good; the post now stands a metre off the bricks.
export const ASSEMBLY_SIGN_ASIDE = artOn('finYard') ? 1.95 : artOn('A21') ? 1.3 : 0;
/** In front, the brick path from the foot gate comes up behind the assembly sign. */
const readFromBehind = (door: Door) => artOn('finYard') && door.outward > 0;

function doorGeometry(door: Door) {
  const { x } = door;
  // The front has a porch, two leaves, a lamp and a brick path of its own
  // (`components/entrance`). ART B23: the steel door's parts stay for the back.
  const porch = artOn('B23') && door.wallZ > 0;
  const frame = [
    ...[-1, 1].map((side) =>
      box(
        JAMB_FROM - JAMB_TO,
        HEAD_TOP,
        D.depth,
        x + side * ((JAMB_FROM + JAMB_TO) / 2),
        HEAD_TOP / 2,
        door.wallZ
      )
    ),
    box(
      2 * JAMB_FROM,
      HEAD_TOP - D.clearHeight,
      D.depth,
      x,
      (D.clearHeight + HEAD_TOP) / 2,
      door.wallZ
    ),
  ];
  // The leaf, open 90 degrees outward on its hinge at the east jamb's outer edge.
  const hingeX = x + JAMB_TO,
    leafFrom = D.depth / 2,
    leafTo = leafFrom + D.clearWidth;
  const leafMid = (leafFrom + leafTo) / 2;
  const leafX = hingeX + D.leafThickness / 2 + 0.01;
  const leaf = [
    box(
      D.leafThickness,
      D.clearHeight - 0.02,
      D.clearWidth,
      leafX,
      D.clearHeight / 2,
      out(door, leafMid)
    ),
  ];
  const visionMid = leafFrom + D.clearWidth * 0.62;
  const glass = [box(D.leafThickness + 0.01, 0.7, 0.22, leafX, 1.5, out(door, visionMid))];
  // Beveled steel trim collar around the door's vision panel.
  frame.push(
    rbox(D.leafThickness + 0.022, 0.032, 0.27, leafX, 1.86, out(door, visionMid), 0.006, 1),
    rbox(D.leafThickness + 0.022, 0.032, 0.27, leafX, 1.14, out(door, visionMid), 0.006, 1),
    rbox(D.leafThickness + 0.022, 0.72, 0.03, leafX, 1.5, out(door, visionMid - 0.12), 0.006, 1),
    rbox(D.leafThickness + 0.022, 0.72, 0.03, leafX, 1.5, out(door, visionMid + 0.12), 0.006, 1)
  );
  // Threshold plate (6 mm), rounded panic crash-bar with end mounts, kickplate, 3 butt hinges, and overhead closer.
  const barX = hingeX - 0.038;
  const hardware = [
    box(porch ? 2 * FRONT_DOOR.half : D.clearWidth, 0.006, D.depth, x, 0.003, door.wallZ),
    // Cylindrical brushed-stainless panic push bar + rounded bracket housings.
    new THREE.CylinderGeometry(0.016, 0.016, 0.76, 12)
      .rotateX(Math.PI / 2)
      .translate(barX, 1.0, out(door, leafMid)),
    ...[-0.36, 0.36].map((dz) =>
      rbox(0.044, 0.068, 0.048, hingeX - 0.008, 1.0, out(door, leafMid + dz), 0.008, 1)
    ),
    // Stainless kickplate along the lower leaf edge (both faces proud 3 mm).
    box(D.leafThickness + 0.006, 0.24, D.clearWidth - 0.06, leafX, 0.14, out(door, leafMid)),
    // Three stainless barrel hinges seated along the east jamb line.
    ...[0.35, 1.15, 1.92].map((hy) =>
      cylinder(0.012, 0.085, hingeX + 0.008, hy, out(door, leafFrom), 10)
    ),
    // Overhead hydraulic door-closer body and arm near the top of the leaf.
    rbox(
      0.042,
      0.056,
      0.22,
      hingeX - 0.014,
      D.clearHeight - 0.08,
      out(door, leafFrom + 0.18),
      0.008,
      1
    ),
    box(0.018, 0.018, 0.22, hingeX - 0.018, D.clearHeight - 0.035, out(door, leafFrom + 0.08)),
  ];
  // Outside: the level landing and its domed corner bollards with steel base flanges.
  const landing = [
    box(D.landing.width, 0.08, LANDING_TO - 0.28, x, -0.04, out(door, (0.28 + LANDING_TO) / 2)),
  ];
  const bollards = [-1, 1].flatMap((side) => {
    const bx = x + side * (D.landing.width / 2 - 0.1);
    const bz = out(door, LANDING_TO - 0.1);
    return [
      cylinder(0.145, 0.024, bx, 0.012, bz, 16),
      cylinder(0.1, 0.94, bx, 0.47, bz, 16),
      new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(bx, 0.94, bz),
    ];
  });
  // Inside: the barrier on the walkway's west edge, rails at 0.55 and 1.05 m, with base flanges and dome caps.
  const barrierZ = [door.outward * BARRIER_FROM, door.outward * BARRIER_TO];
  const posts = 5;
  const barrier = [
    ...Array.from({ length: posts }, (_, i) => {
      const pz = barrierZ[0] + ((barrierZ[1] - barrierZ[0]) * i) / (posts - 1);
      return [
        cylinder(0.085, 0.02, BARRIER_X, 0.01, pz, 12),
        cylinder(0.04, 1.08, BARRIER_X, 0.54, pz, 12),
        new THREE.SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(
          BARRIER_X,
          1.08,
          pz
        ),
      ];
    }).flat(),
    ...[0.55, 1.05].map((y) =>
      rbox(
        0.05,
        0.05,
        BARRIER_TO - BARRIER_FROM,
        BARRIER_X,
        y,
        (barrierZ[0] + barrierZ[1]) / 2,
        0.01,
        1
      )
    ),
  ];
  // The exit sign over the door (housing, bracket down to the head), the
  // directional sign's post and arm where the barrier begins, and high-visibility
  // white reflective bands around the yellow landing bollards.
  const signZ = out(door, -0.26);
  const postZ = out(door, SIGN_POST.d);
  const bollardBands = [-1, 1].map((side) => {
    const bx = x + side * (D.landing.width / 2 - 0.1);
    const bz = out(door, LANDING_TO - 0.1);
    return cylinder(0.103, 0.085, bx, 0.78, bz, 16);
  });
  const signs = [
    rbox(0.64, 0.34, 0.08, x, 2.78, signZ, 0.012, 1),
    box(0.04, 2.61 - HEAD_TOP, 0.04, x, (HEAD_TOP + 2.61) / 2, signZ),
    rbox(0.64, 0.34, 0.08, SIGN_POST.x - 0.35, 2.35, postZ, 0.012, 1),
    ...bollardBands,
  ];
  const signPosts = [
    cylinder(0.095, 0.022, SIGN_POST.x, 0.011, postZ, 12),
    cylinder(0.04, 2.6, SIGN_POST.x, 1.3, postZ, 12),
    new THREE.SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      .translate(SIGN_POST.x, 2.6, postZ)
      .toNonIndexed(),
    rbox(0.08, 0.04, 0.04, SIGN_POST.x - 0.04, 2.55, postZ, 0.008, 1),
  ];
  // The assembly point sign on its post at the far side of the square, with twin U-clamp collars.
  const [ax, az] = door.assembly;
  const px = ax + ASSEMBLY_SIGN_ASIDE;
  const signFar = az + door.outward * (ASSEMBLY_HALF + 0.3);
  const postFar = signFar + door.outward * 0.05;
  signPosts.push(
    cylinder(0.11, 0.024, px, 0.012, postFar, 12),
    cylinder(0.05, 2.5, px, 1.25, postFar, 14),
    new THREE.SphereGeometry(0.05, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      .translate(px, 2.5, postFar)
      .toNonIndexed(),
    cylinder(0.062, 0.045, px, 1.76, postFar, 14),
    cylinder(0.062, 0.045, px, 2.24, postFar, 14)
  );
  const assemblyBack = [rbox(0.62, 0.84, 0.032, px, 2.0, signFar, 0.008, 1)];
  // Two channels across the back behind the clamps, with a clip at each end.
  if (artOn('finYard'))
    for (const y of [1.76, 2.24]) {
      assemblyBack.push(rbox(0.54, 0.05, 0.026, px, y, signFar + door.outward * 0.029, 0.005, 1));
      for (const side of [-1, 1])
        signPosts.push(
          rbox(0.03, 0.075, 0.02, px + side * 0.2, y, signFar + door.outward * 0.05, 0.004, 1)
        );
      if (readFromBehind(door))
        assemblyBack.push(rbox(0.54, 0.05, 0.026, px, y, signFar + door.outward * 0.071, 0.005, 1));
    }
  // A second board on the post's other side, for whoever comes from the gate.
  if (readFromBehind(door))
    assemblyBack.push(rbox(0.62, 0.84, 0.032, px, 2.0, signFar + door.outward * 0.1, 0.008, 1));
  // Ground paint: the walk from the landing to the square, its edge lines,
  // and the square with its border.
  const walkFrom = LANDING_TO,
    walkTo = Math.abs(az - door.wallZ) - ASSEMBLY_HALF;
  const zRange = (a: number, b: number) =>
    [Math.min(out(door, a), out(door, b)), Math.max(out(door, a), out(door, b))] as const;
  const [wz0, wz1] = zRange(walkFrom, walkTo);
  // The walk's runs along z: where it meets the cross path behind the hall it
  // stops at the path's edging and starts again past it.
  const p = REAR_CROSS_PATH;
  const crosses = x > p.minX && x < p.maxX && wz0 < p.z - p.halfWidth && wz1 > p.z + p.halfWidth;
  const runs: (readonly [number, number])[] = crosses
    ? [
        [wz0, p.z - p.halfWidth],
        [p.z + p.halfWidth, wz1],
      ]
    : [[wz0, wz1]];
  const half = D.walkWidth / 2;
  const fill = [
    ...runs.map(([a, b]) => ground(x - half, x + half, a, b, PAINT_TOP.fill)),
    ground(
      ax - ASSEMBLY_HALF,
      ax + ASSEMBLY_HALF,
      az - ASSEMBLY_HALF,
      az + ASSEMBLY_HALF,
      PAINT_TOP.fill
    ),
  ];
  // The lines reach 5 mm past the green on their outer side, so no side face
  // of a line lies in the plane of the green's.
  const line = 0.1,
    lip = 0.005,
    border = 0.15,
    [s0, s1] = [ax - ASSEMBLY_HALF, ax + ASSEMBLY_HALF],
    [t0, t1] = [az - ASSEMBLY_HALF, az + ASSEMBLY_HALF];
  const lines = [
    ...[-1, 1].flatMap((side) => {
      const inner = x + side * (half - line),
        outer = x + side * (half + lip);
      return runs.map(([a, b]) =>
        ground(Math.min(inner, outer), Math.max(inner, outer), a, b, PAINT_TOP.line)
      );
    }),
    ground(s0 - lip, s1 + lip, t0 - lip, t0 + border, PAINT_TOP.line),
    ground(s0 - lip, s1 + lip, t1 - border, t1 + lip, PAINT_TOP.line),
    ground(s0 - lip, s0 + border, t0 + border, t1 - border, PAINT_TOP.line),
    ground(s1 - border, s1 + lip, t0 + border, t1 - border, PAINT_TOP.line),
  ];
  // Die-cast ribbed emergency bulkhead over the door outside: bevelled backplate,
  // chamfered ribbed body, stainless corner screws, and moulded bevelled prism diffuser.
  const bulkZ = out(door, 0.385 + 0.082);
  const bulkhead = [
    rbox(0.37, 0.135, 0.024, x, 2.53, out(door, 0.385 + 0.012), 0.006, 1),
    rbox(0.34, 0.115, 0.165, x, 2.53, bulkZ, 0.018, 2),
    ...[-0.095, 0, 0.095].map((rx) => rbox(0.016, 0.014, 0.14, x + rx, 2.592, bulkZ, 0.004, 1)),
  ];
  hardware.push(
    ...[-0.145, 0.145].flatMap((sx) =>
      [2.495, 2.565].map((sy) =>
        new THREE.CylinderGeometry(0.007, 0.007, 0.012, 8)
          .rotateX(Math.PI / 2)
          .translate(x + sx, sy, out(door, 0.385 + 0.166))
          .toNonIndexed()
      )
    )
  );
  const lamp = [rbox(0.295, 0.028, 0.125, x, 2.466, out(door, 0.385 + 0.092), 0.008, 1)];
  return {
    frame: porch ? [] : [...frame, ...bulkhead],
    leaf: porch ? [] : leaf,
    glass: porch ? [] : glass,
    hardware: porch ? hardware.slice(0, 1) : hardware,
    landing,
    barrier: porch ? barrier : [...bollards, ...barrier],
    housing: porch ? signs.slice(0, 3) : signs,
    lamp: porch ? [] : lamp,
    post: [...signPosts],
    signBack: assemblyBack,
    walkFill: porch ? [] : fill,
    // The assembly square keeps its white border on the bricks.
    walkLine: porch ? lines.slice(-4) : lines,
  };
}

/** The sign faces: planes just in front of their housings, facing where people come from. */
function signFaces() {
  const exit: THREE.BufferGeometry[] = [];
  const directional: THREE.BufferGeometry[] = [];
  const assembly: THREE.BufferGeometry[] = [];
  // The print shared one plane with its board, which showed through it from the path (finYard).
  const proud = artOn('finYard') ? 0.005 : 0;
  for (const door of PERSONNEL_DOORS) {
    // Facing into the hall (toward -outward): a plane faces +z, so turn it
    // half round at the front wall.
    const inward = door.outward > 0 ? Math.PI : 0;
    exit.push(
      new THREE.PlaneGeometry(0.6, 0.3)
        .rotateY(inward)
        .translate(door.x, 2.78, out(door, -0.26 - 0.041))
        .toNonIndexed()
    );
    directional.push(
      new THREE.PlaneGeometry(0.6, 0.3)
        .rotateY(inward)
        .translate(SIGN_POST.x - 0.35, 2.35, out(door, SIGN_POST.d - 0.041))
        .toNonIndexed()
    );
    const [ax, az] = door.assembly;
    assembly.push(
      new THREE.PlaneGeometry(0.6, 0.82)
        .rotateY(inward)
        .translate(
          ax + ASSEMBLY_SIGN_ASIDE,
          2.0,
          az + door.outward * (ASSEMBLY_HALF + 0.3 - 0.016 - proud)
        )
        .toNonIndexed()
    );
    if (readFromBehind(door))
      assembly.push(
        new THREE.PlaneGeometry(0.6, 0.82)
          .rotateY(inward + Math.PI)
          .translate(
            ax + ASSEMBLY_SIGN_ASIDE,
            2.0,
            az + door.outward * (ASSEMBLY_HALF + 0.3 + 0.116 + proud)
          )
          .toNonIndexed()
      );
  }
  return { exit: merge(exit), directional: merge(directional), assembly: merge(assembly) };
}

type GeometrySet = ReturnType<typeof doorGeometry>;

/** ART A16: the boxes of the signs over the service doors, bolted to the doors' steel heads. */
const serviceSignBoxes = () =>
  EXIT_SIGNS.filter(({ zone }) => zone === 'west' || zone === 'east').map(({ at, yaw, width }) =>
    rbox(
      width + 0.05,
      width / 2 + 0.05,
      SIGN_BOX_DEPTH,
      0,
      0,
      -SIGN_BOX_DEPTH / 2 - 0.001,
      0.012,
      1
    )
      .rotateY(yaw)
      .translate(...at)
  );

export function StepFreeExits() {
  const signs = useArtSwitch('A16');
  const geometry = useMemo(() => {
    const sets = PERSONNEL_DOORS.map(doorGeometry);
    if (signs) sets[0].housing.push(...serviceSignBoxes());
    const keys = Object.keys(sets[0]) as (keyof GeometrySet)[];
    return Object.fromEntries(keys.map((key) => [key, merge(sets.flatMap((set) => set[key]))])) as {
      [K in keyof GeometrySet]: THREE.BufferGeometry;
    };
  }, [signs]);
  const faces = useMemo(signFaces, []);
  const materials = useMemo(() => {
    const exitMap = canvasTexture(256, 128, (c) => drawExitSign(c, false));
    const directionalMap = canvasTexture(256, 128, (c) => drawExitSign(c, true));
    const assemblyMap = canvasTexture(512, 704, drawAssemblySign);
    return {
      // Illuminated exit signs are light sources: unlit.
      exit: new THREE.MeshBasicMaterial({
        name: 'exit-sign-face',
        map: exitMap,
        color: exitMap ? '#ffffff' : SAFE_GREEN,
      }),
      directional: new THREE.MeshBasicMaterial({
        name: 'exit-sign-directional-face',
        map: directionalMap,
        color: directionalMap ? '#ffffff' : SAFE_GREEN,
      }),
      // The assembly sign is a painted panel: lit.
      assembly: new THREE.MeshStandardMaterial({
        name: 'assembly-sign-face',
        map: assemblyMap,
        color: assemblyMap ? '#ffffff' : SAFE_GREEN,
        roughness: 0.6,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const g of [...Object.values(geometry), ...Object.values(faces)]) g.dispose();
      for (const m of Object.values(materials)) {
        m.map?.dispose();
        m.dispose();
      }
    },
    [geometry, faces, materials]
  );
  return (
    <group name="step-free-exits">
      <mesh
        name="exit-door-frames"
        geometry={geometry.frame}
        material={M.frame}
        castShadow
        receiveShadow
      />
      <mesh
        name="exit-door-leaves"
        geometry={geometry.leaf}
        material={M.leaf}
        castShadow
        receiveShadow
      />
      <mesh name="exit-door-vision-panels" geometry={geometry.glass} material={GLASS} />
      <mesh
        name="exit-door-hardware"
        geometry={geometry.hardware}
        material={M.steel}
        receiveShadow
      />
      <mesh name="exit-landings" geometry={geometry.landing} material={M.concrete} receiveShadow />
      <mesh
        name="exit-barriers"
        geometry={geometry.barrier}
        material={M.barrier}
        castShadow
        receiveShadow
      />
      <mesh name="exit-sign-housings" geometry={geometry.housing} material={M.housing} />
      <mesh name="exit-sign-posts" geometry={geometry.post} material={M.post} castShadow />
      <mesh
        name="assembly-sign-backs"
        geometry={geometry.signBack}
        material={M.signBack}
        castShadow
      />
      <mesh name="exit-walks" geometry={geometry.walkFill} material={M.walkFill} receiveShadow />
      <mesh
        name="exit-walk-lines"
        geometry={geometry.walkLine}
        material={M.walkLine}
        receiveShadow
      />
      <mesh name="exit-bulkhead-diffusers" geometry={geometry.lamp} material={LAMP} />
      {signs ? (
        <DrillExitSigns face={materials.exit} />
      ) : (
        // ART A16: the two doors' faces in one still mesh go when A16 is on for good.
        <mesh name="exit-signs" geometry={faces.exit} material={materials.exit} />
      )}
      <mesh
        name="exit-signs-directional"
        geometry={faces.directional}
        material={materials.directional}
      />
      <mesh
        name="assembly-signs"
        geometry={faces.assembly}
        material={materials.assembly}
        receiveShadow
      />
    </group>
  );
}
