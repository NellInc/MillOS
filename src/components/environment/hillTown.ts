/**
 * THE TOWN AND THE FARMSTEADS AS THE VILLAGE IS BUILT (terms `atmCityTown`,
 * `atmHillDress`; fidelity judge: "looks like cardboard, at a different art
 * level from the mill").
 *
 * The town was boxes in dull grey and maroon with flat faces, one window dot
 * repeated, flat roofs and lollipop trees on a bare slope. Here every lot is a
 * short terrace of houses in the village's own language: cream and white
 * render, pale ochre, pink, stone and red brick under red pantile or blue slate,
 * gabled or hipped, chimneys on the ridge, a church tower with its spire. The
 * facade is drawn in the fragment shader from metres on the wall: storey bands,
 * framed windows, shopfronts with a painted fascia or an arcade at street
 * level, the eaves' shadow, each fading by its own footprint, and lit windows
 * after dark. Gardens behind low walls and hedges, and the crowns of the
 * scene's own leaf-cloud trees, stand between and in front of the houses.
 *
 * Everything built is ONE merged mesh (the farmsteads and field gates on the
 * near hill ride in it under `atmHillDress`) and every tree one instanced mesh:
 * two draws. D-004/D-005: British/Dutch character, the village's proportions.
 */
import * as THREE from 'three';
import type { NearCityBuildingSpec } from './NearHorizonCity';
import {
  ATM_HAZE_WARM,
  ATM_HILL_DRESS,
  END_HILLS,
  HILL_AIR_COLOUR,
  HILL_BACKDROP_AIR_GLSL,
  hillKeepOut,
} from './hillCountry';
import { groveShade, plantGrove, type GroveForm } from './hillGrove';
import { growBole, putStock, type StockFace } from './hillStock';
import type { HillDressLayout, HillDressPatch } from './hillCountry';
import type { HedgeRun } from './hillHedges';
import { artOn } from '../../runtime/artSwitches';
import { seasonHillCrown } from '../../shaders/seasonShade';
import { visualTerm } from '../../runtime/visualTerms';
import { LOW_SUN_KEY_GAIN_APPLIED } from './keyLight';
import { createFoliageMaterial, SPECIES_CROWN_HABITS } from '../scenery/InstancedFoliage';
import { createFarCloud } from '../scenery/leafCloud';

export const ATM_CITY_TOWN = visualTerm('atmCityTown');

export const HILL_TOWN = {
  /** Storey height (m) above the ground floor, and the ground floor plain or a shop. */
  storey: 2.9,
  groundFloor: [3.0, 3.5],
  /** Eaves height range (m) by street row, front to back; a landmark lot adds a storey. */
  eaves: [
    [5.6, 8.4],
    [5.8, 8.8],
    [6.0, 9.4],
  ],
  /** Roof rise over half the span: about 40-45 degrees, as the village's. */
  pitch: [0.82, 1.0],
  overhang: 0.32,
  /** House width (m) a lot is split into. */
  house: 5.4,
  /** Window bay (m): each face takes the whole number of bays nearest this. */
  bay: 2.6,
  church: { tower: 5.2, towerHeight: 17, spire: 9.5, naveEaves: 7.2, naveDepth: 8 },
  /** Mill: three storeys of brick and its stack (height, side). */
  mill: { eaves: 10.4, stack: [15, 1.3] },
  /** Front gardens before the front row and back gardens behind the back row (m). */
  gardens: { front: 5, back: 9 },
} as const;

/**
 * finHills: a town of brick, stone and render under slate, each house its own height,
 * and a low sun that warms it without painting it. The old numbers beside each use go
 * when finHills is on for good.
 */
const END_TOWN = artOn('endTown');
const FIN_TOWN = artOn('finHills') || END_TOWN;

// The village's palette (sRGB): cream and white render, pale ochre, pink, buff
// stone, red brick, sandstone; red pantile and blue slate; painted fascias.
const WALLS = FIN_TOWN
  ? [
      // Red brick, gritstone, buff brick, cream, limestone, dark brick, grey roughcast, white.
      '#a8694f',
      '#a69c88',
      '#cdb07c',
      '#ece0c4',
      '#c6bca2',
      '#8f5f4b',
      '#cfd0cb',
      '#f1ede2',
    ]
  : ['#ecdfc0', '#f3eee2', '#e8cf94', '#e3a99a', '#f1e9d8', '#e9d0a4', '#a65a42', '#d9c39a'];
const TILE = FIN_TOWN ? ['#8a4b38', '#6b4a3b', '#77513f'] : ['#a5513a', '#b25f3f', '#934530'];
const SLATE = ['#4d5869', '#5a6579', '#454e5b'];
const STONE = '#b4a68a';
const BRICK = '#8e4a35';
const HEDGE = '#3f5a2e';
const TRUNK = '#3b3026';
const GATE = '#9aa09c';

/** Eaves by street row, front to back (m). */
const EAVES = FIN_TOWN
  ? [
      [4.9, 8.9],
      [5.2, 9.4],
      [5.6, 10.4],
    ]
  : HILL_TOWN.eaves;

/** Facade kinds (aTown.w integer part); `DRESS` added for the near hill's own. */
export const TOWN_KIND = {
  wall: 0,
  shop: 1,
  arcade: 2,
  roof: 3,
  stone: 4,
  hedge: 5,
  plain: 6,
  church: 7,
} as const;
const DRESS = 10;

const rand = (index: number, channel: number): number => {
  const value = Math.sin(index * 127.1 + channel * 311.7 + 4.37) * 43758.5453;
  return value - Math.floor(value);
};
const colour = (hex: string) => new THREE.Color(hex);

export type V3 = [number, number, number];

/** Collects faces with their facade coordinates (metres) into one geometry. */
export class TownBuilder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly town: number[] = [];
  readonly bay: number[] = [];
  /** A convex face (3 or 4 points), its facade (u, v) per point, `top` the eaves or length. */
  face(
    points: V3[],
    uv: Array<[number, number]>,
    tint: THREE.Color,
    kind: number,
    seed: number,
    top: number,
    bay: number = HILL_TOWN.bay,
    groundFloor: number = HILL_TOWN.groundFloor[0]
  ) {
    const [a, b, c] = points;
    const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      .cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]))
      .normalize();
    const order = points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of order) {
      this.position.push(...points[i]);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(tint.r, tint.g, tint.b);
      this.town.push(uv[i][0], uv[i][1], top, kind + Math.min(0.99, seed));
      this.bay.push(bay, groundFloor);
    }
  }
  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setAttribute('aTown', new THREE.Float32BufferAttribute(this.town, 4));
    geometry.setAttribute('aTownBay', new THREE.Float32BufferAttribute(this.bay, 2));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** A frame on the ground: centre, the unit axes along (r) and across (f, the front normal). */
export interface Frame {
  x: number;
  z: number;
  r: [number, number];
  f: [number, number];
}
export const frameOf = (x: number, z: number, yaw: number): Frame => ({
  x,
  z,
  r: [Math.cos(yaw), -Math.sin(yaw)],
  f: [Math.sin(yaw), Math.cos(yaw)],
});
export const at = (fr: Frame, u: number, v: number, y: number): V3 => [
  fr.x + fr.r[0] * u + fr.f[0] * v,
  y,
  fr.z + fr.r[1] * u + fr.f[1] * v,
];

/**
 * An upright box's four sides and top. `wallKind` per side (front, right,
 * back, left), u running left to right seen from outside, v metres above `vBase`.
 */
export function box(
  out: TownBuilder,
  fr: Frame,
  width: number,
  depth: number,
  bottom: number,
  top: number,
  tint: THREE.Color,
  kinds: [number, number, number, number],
  seed: number,
  eaves: number,
  vBase = bottom,
  topKind: number | null = TOWN_KIND.plain,
  topTint = tint,
  groundFloor: number = HILL_TOWN.groundFloor[0]
) {
  const hw = width / 2,
    hd = depth / 2;
  // Corners counter-clockwise seen from above, starting front-left.
  const corners: Array<[number, number]> = [
    [-hw, hd],
    [hw, hd],
    [hw, -hd],
    [-hw, -hd],
  ];
  for (let s = 0; s < 4; s++) {
    const [u0, v0] = corners[s];
    const [u1, v1] = corners[(s + 1) % 4];
    const span = Math.hypot(u1 - u0, v1 - v0);
    const bay = span / Math.max(1, Math.round(span / HILL_TOWN.bay));
    out.face(
      [at(fr, u0, v0, bottom), at(fr, u1, v1, bottom), at(fr, u1, v1, top), at(fr, u0, v0, top)],
      [
        [0, bottom - vBase],
        [span, bottom - vBase],
        [span, top - vBase],
        [0, top - vBase],
      ],
      tint,
      kinds[s],
      seed,
      eaves,
      kinds[s] === TOWN_KIND.church && eaves > 12 ? span : bay,
      groundFloor
    );
  }
  if (topKind !== null)
    out.face(
      corners.map(([u, v]) => at(fr, u, v, top)),
      [
        [0, 0],
        [0, depth],
        [width, depth],
        [width, 0],
      ],
      topTint,
      topKind,
      seed,
      depth
    );
}

/**
 * A pitched roof over a W x D footprint at eaves height `eaves` (world y):
 * a gable (both ends walled up in `wallTint`) or a hip, ridge along r or f.
 */
export function roof(
  out: TownBuilder,
  fr: Frame,
  width: number,
  depth: number,
  eavesY: number,
  vBase: number,
  style: 'gable' | 'hip',
  ridgeAlongR: boolean,
  rise: number,
  roofTint: THREE.Color,
  wallTint: THREE.Color,
  wallKind: number,
  seed: number,
  flag: number
) {
  // Work in a frame whose r axis is the ridge.
  const rf: Frame = ridgeAlongR ? fr : { x: fr.x, z: fr.z, r: fr.f, f: [-fr.r[0], -fr.r[1]] };
  let length = ridgeAlongR ? width : depth;
  let span = ridgeAlongR ? depth : width;
  if (style === 'hip' && length < span) {
    // A hip runs its ridge along the longer side.
    return roof(
      out,
      fr,
      width,
      depth,
      eavesY,
      vBase,
      style,
      !ridgeAlongR,
      rise,
      roofTint,
      wallTint,
      wallKind,
      seed,
      flag
    );
  }
  const o = HILL_TOWN.overhang;
  const k = rise / (span / 2);
  const low = eavesY - o * k;
  const top = eavesY + rise;
  const hs = span / 2 + o;
  const slope = Math.hypot(hs, rise + o * k);
  const H = eavesY - vBase;
  const roofKind = TOWN_KIND.roof + flag;
  if (style === 'gable') {
    const hl = length / 2 + 0.22;
    for (const side of [1, -1]) {
      const pts: V3[] = [
        at(rf, -hl * side, hs * side, low),
        at(rf, hl * side, hs * side, low),
        at(rf, hl * side, 0, top),
        at(rf, -hl * side, 0, top),
      ];
      out.face(
        pts,
        [
          [0, 0],
          [length + 0.44, 0],
          [length + 0.44, slope],
          [0, slope],
        ],
        roofTint,
        roofKind,
        seed,
        slope
      );
    }
    // Gable ends: wall, its windows stopping at the eaves (v above H).
    length = length / 2;
    span = span / 2;
    for (const end of [1, -1]) {
      out.face(
        [
          at(rf, length * end, span * end, eavesY),
          at(rf, length * end, -span * end, eavesY),
          at(rf, length * end, 0, top),
        ],
        [
          [0, H],
          [span * 2, H],
          [span, H + rise],
        ],
        wallTint,
        wallKind,
        seed,
        H
      );
    }
    return;
  }
  // Hip: the ridge is shorter than the eaves by the span either end.
  const hl = length / 2 + o;
  const ridge = Math.max(0, (length - span) / 2);
  for (const side of [1, -1]) {
    out.face(
      [
        at(rf, -hl * side, hs * side, low),
        at(rf, hl * side, hs * side, low),
        at(rf, ridge * side, 0, top),
        at(rf, -ridge * side, 0, top),
      ],
      [
        [0, 0],
        [hl * 2, 0],
        [hl + ridge, slope],
        [hl - ridge, slope],
      ],
      roofTint,
      roofKind,
      seed,
      slope
    );
    out.face(
      [
        at(rf, hl * side, hs * side, low),
        at(rf, hl * side, -hs * side, low),
        at(rf, ridge * side, 0, top),
      ],
      [
        [0, 0],
        [hs * 2, 0],
        [hs, slope],
      ],
      roofTint,
      roofKind,
      seed,
      slope
    );
  }
}

export interface TownHouse {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
  readonly depth: number;
  /** Wall height above the plinth top (m). */
  readonly eaves: number;
  readonly baseY: number;
  readonly footY: number;
  readonly style: 'gable' | 'hip' | 'spire';
  readonly ridgeAlongR: boolean;
  readonly rise: number;
  readonly wall: string;
  readonly roof: string;
  readonly front: number;
  readonly sides: number;
  readonly chimneys: number;
  readonly seed: number;
  readonly flag: number;
}

type GroundAt = (x: number, z: number) => number;

/** Highest and lowest ground under a turned footprint (5 x 5 samples). */
function footing(fr: Frame, width: number, depth: number, groundAt: GroundAt) {
  let high = -Infinity,
    low = Infinity;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const [x, , z] = at(fr, (i / 4 - 0.5) * width, (j / 4 - 0.5) * depth, 0);
      const g = groundAt(x, z);
      high = Math.max(high, g);
      low = Math.min(low, g);
    }
  return { high, low };
}

function house(
  fr: Frame,
  yaw: number,
  width: number,
  depth: number,
  eaves: number,
  groundAt: GroundAt,
  seed: number,
  options: Partial<
    Pick<
      TownHouse,
      'style' | 'ridgeAlongR' | 'wall' | 'roof' | 'front' | 'sides' | 'chimneys' | 'flag'
    >
  > = {}
): TownHouse {
  const { high, low } = footing(fr, width, depth, groundAt);
  const ridgeAlongR = options.ridgeAlongR ?? rand(seed * 977, 1) < 0.78;
  const span = ridgeAlongR ? depth : width;
  const slate = rand(seed * 977, 2) < 0.42;
  const wall = options.wall ?? WALLS[Math.floor(rand(seed * 977, 5) * WALLS.length)];
  // finHills: brick goes under the darkest slate. Under tile, roof and wall were one
  // brown lump at dusk.
  const brick = FIN_TOWN && (wall === WALLS[0] || wall === WALLS[5]);
  const pitch =
    HILL_TOWN.pitch[0] + (HILL_TOWN.pitch[1] - HILL_TOWN.pitch[0]) * rand(seed * 977, 3);
  return {
    x: fr.x,
    z: fr.z,
    yaw,
    width,
    depth,
    eaves,
    // The near hill's farm buildings cut into the slope (half the fall).
    baseY: (options.flag ? (high + low) / 2 : high) + 0.15,
    footY: low,
    style: options.style ?? (rand(seed * 977, 4) < 0.3 ? 'hip' : 'gable'),
    ridgeAlongR,
    rise: options.style === 'spire' ? HILL_TOWN.church.spire : Math.min(4.6, (span / 2) * pitch),
    wall,
    roof:
      options.roof ??
      (brick ? SLATE[2] : (slate ? SLATE : TILE)[Math.floor(rand(seed * 977, 6) * 3)]),
    front: options.front ?? TOWN_KIND.wall,
    sides: options.sides ?? TOWN_KIND.wall,
    chimneys:
      options.chimneys ?? (rand(seed * 977, 7) < 0.75 ? (rand(seed * 977, 8) < 0.4 ? 2 : 1) : 0),
    seed: rand(seed * 977, 9),
    flag: options.flag ?? 0,
  };
}

/** Walls, plinth, roof and chimneys of one house. */
function buildHouse(out: TownBuilder, h: TownHouse) {
  const fr = frameOf(h.x, h.z, h.yaw);
  // Render at 0.78 of its swatch: at full value the town's west faces took a
  // low sun as one flat salmon card with the panes lost in it (v12-gold packing).
  const wallTint = colour(h.wall).multiplyScalar(0.78);
  const stone = colour(STONE);
  const flag = h.flag;
  // Plinth: dressed stone from under the lowest ground to the floor.
  box(
    out,
    frameOf(h.x, h.z, h.yaw),
    h.width + 0.3,
    h.depth + 0.3,
    h.footY - 1,
    h.baseY,
    stone,
    [
      TOWN_KIND.stone + flag,
      TOWN_KIND.stone + flag,
      TOWN_KIND.stone + flag,
      TOWN_KIND.stone + flag,
    ],
    h.seed,
    h.baseY - h.footY + 1,
    h.footY - 1,
    null
  );
  const top = h.baseY + h.eaves;
  const groundFloor =
    h.front === TOWN_KIND.shop ? HILL_TOWN.groundFloor[1] : HILL_TOWN.groundFloor[0];
  box(
    out,
    fr,
    h.width,
    h.depth,
    h.baseY - 0.05,
    top,
    wallTint,
    [h.front + flag, h.sides + flag, h.sides + flag, h.sides + flag],
    h.seed,
    h.eaves,
    h.baseY,
    h.style === 'spire' ? TOWN_KIND.roof + flag : null,
    colour(h.roof),
    groundFloor
  );
  if (h.style === 'spire') {
    const o = 0.25,
      hw = h.width / 2 + o,
      hd = h.depth / 2 + o;
    const apex: V3 = [h.x, top + h.rise, h.z];
    const corners: Array<[number, number]> = [
      [-hw, hd],
      [hw, hd],
      [hw, -hd],
      [-hw, -hd],
    ];
    const slope = Math.hypot(hw, h.rise);
    for (let s = 0; s < 4; s++) {
      const [u0, v0] = corners[s];
      const [u1, v1] = corners[(s + 1) % 4];
      out.face(
        [at(fr, u0, v0, top - 0.2), at(fr, u1, v1, top - 0.2), apex],
        [
          [0, 0],
          [hw * 2, 0],
          [hw, slope],
        ],
        colour(h.roof),
        TOWN_KIND.roof + flag,
        h.seed,
        slope
      );
    }
    return;
  }
  roof(
    out,
    fr,
    h.width,
    h.depth,
    top,
    h.baseY,
    h.style,
    h.ridgeAlongR,
    h.rise,
    colour(h.roof),
    wallTint,
    h.sides + flag,
    h.seed,
    flag
  );
  // Chimneys stand on the ridge near its ends, brick or rendered.
  const brick = colour(rand(h.seed * 31, 1) < 0.6 ? BRICK : h.wall);
  const ridgeLength = h.ridgeAlongR ? h.width : h.depth;
  for (let c = 0; c < h.chimneys; c++) {
    const along = (c === 0 ? 1 : -1) * ridgeLength * (h.style === 'hip' ? 0.18 : 0.38);
    const u = h.ridgeAlongR ? along : 0,
      v = h.ridgeAlongR ? 0 : along;
    const [cx, , cz] = at(fr, u, v, 0);
    const size = 0.65 + rand(h.seed * 31, c + 2) * 0.3;
    box(
      out,
      frameOf(cx, cz, h.yaw),
      size,
      size * 0.75,
      top + h.rise * 0.4,
      top + h.rise + 1.1,
      brick,
      [
        TOWN_KIND.plain + flag,
        TOWN_KIND.plain + flag,
        TOWN_KIND.plain + flag,
        TOWN_KIND.plain + flag,
      ],
      h.seed,
      99,
      top,
      TOWN_KIND.plain + flag
    );
  }
}

/** A run of wall or hedge between two points, stepped down a slope in pieces of about 3 m. */
export function boundary(
  out: TownBuilder,
  a: [number, number],
  b: [number, number],
  height: number,
  thickness: number,
  kind: number,
  tint: THREE.Color,
  groundAt: GroundAt,
  seed: number
) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const pieces = Math.max(1, Math.round(length / 3));
  const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (let p = 0; p < pieces; p++) {
    const t0 = p / pieces,
      t1 = (p + 1) / pieces,
      tm = (t0 + t1) / 2;
    const x = a[0] + (b[0] - a[0]) * tm,
      z = a[1] + (b[1] - a[1]) * tm;
    const ends = [t0, t1].map((t) => groundAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    const ground = groundAt(x, z);
    const bottom = Math.min(ground, ...ends) - 0.4;
    // Frame r along the run: yaw for frameOf is measured so r = (cos, -sin).
    box(
      out,
      frameOf(x, z, -yaw),
      length / pieces + (kind === TOWN_KIND.hedge ? 0.3 : 0.02),
      thickness,
      bottom,
      ground + height * (0.9 + 0.2 * rand(seed + p, 3)),
      tint,
      [kind, kind, kind, kind],
      seed,
      ground + height - bottom,
      bottom,
      kind
    );
  }
}

/**
 * endTown: a hedge in the town's own mesh, one unbroken body along its line: wide at the
 * foot, narrow and uneven on top, following the ground. `boundary` makes it of boxes, and
 * below the terraces those stood like a row of green stairs.
 */
export function hedgerow(
  out: TownBuilder,
  line: ReadonlyArray<readonly [number, number]>,
  height: number,
  tint: THREE.Color,
  groundAt: GroundAt,
  seed: number
) {
  const stations: Array<{ x: number; z: number; w: number; foot: number; top: number }> = [];
  line.forEach(([x, z], i) => {
    const [x0, z0] = line[Math.max(0, i - 1)];
    const steps = i ? Math.max(1, Math.round(Math.hypot(x - x0, z - z0) / 2.6)) : 1;
    for (let k = 1; k <= steps; k++) {
      const n = stations.length;
      const px = x0 + ((x - x0) * k) / steps,
        pz = z0 + ((z - z0) * k) / steps;
      const foot = groundAt(px, pz);
      stations.push({
        x: px,
        z: pz,
        w: 0.55 + 0.35 * rand(seed + n, 21),
        foot,
        top: foot + height * (0.72 + 0.5 * rand(seed + n, 22)),
      });
    }
  });
  // Each station's five points: foot, shoulder, crown, shoulder, foot.
  const rings = stations.map((s, i) => {
    const a = stations[Math.max(0, i - 1)],
      b = stations[Math.min(stations.length - 1, i + 1)];
    const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = -(b.z - a.z) / run,
      nz = (b.x - a.x) / run;
    const end = i === 0 || i === stations.length - 1 ? 0.12 : 1;
    const shoulder = s.foot + (s.top - s.foot) * 0.68 * end;
    const at = (side: number, y: number): V3 => [s.x + nx * side, y, s.z + nz * side];
    return [
      at(-s.w, s.foot - 0.4),
      at(-s.w * 0.85, shoulder),
      at((rand(seed + i, 23) - 0.5) * 0.4, s.foot + (s.top - s.foot) * end),
      at(s.w * 0.85, shoulder),
      at(s.w, s.foot - 0.4),
    ];
  });
  const up = [0, 0.68 * height, height, 0.68 * height, 0];
  for (let i = 1; i < rings.length; i++)
    for (let k = 1; k < 5; k++) {
      out.face(
        [rings[i - 1][k - 1], rings[i - 1][k], rings[i][k], rings[i][k - 1]],
        [
          [0, up[k - 1]],
          [0, up[k]],
          [2.6, up[k]],
          [2.6, up[k - 1]],
        ],
        tint,
        TOWN_KIND.hedge,
        seed,
        height
      );
    }
}

export interface TownTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly tone: number;
  readonly dress: boolean;
  /** endHills: which tree it is (`hillGrove.ts`). */
  readonly form?: GroveForm;
  /** endTown: its breadth and height over the crown's own. */
  readonly wide?: number;
  readonly tall?: number;
}

/** One trunk under each crown: the crowns' own habit starts 1.6 scale units up. */
function trunk(out: TownBuilder, tree: TownTree) {
  const s = tree.scale;
  const flag = tree.dress ? DRESS : 0;
  box(
    out,
    frameOf(tree.x, tree.z, tree.tone * 6),
    0.26 * s,
    0.26 * s,
    tree.y - 0.5,
    tree.y + 2.1 * s,
    colour(TRUNK),
    [
      TOWN_KIND.plain + flag,
      TOWN_KIND.plain + flag,
      TOWN_KIND.plain + flag,
      TOWN_KIND.plain + flag,
    ],
    tree.tone,
    99,
    tree.y - 0.5,
    null
  );
}

export interface HillTownLayout {
  readonly houses: TownHouse[];
  readonly trees: TownTree[];
  readonly patches: HillDressPatch[];
  readonly geometry: THREE.BufferGeometry;
  /** endTown: garden and paddock hedges, for the grove to grow (endHills). */
  readonly hedges?: HedgeRun[];
}

/** endTown: what a town set out in streets adds to. */
export interface TownParts extends Pick<HillTownLayout, 'houses' | 'trees' | 'patches'> {
  readonly out: TownBuilder;
  readonly hedges: HedgeRun[];
}

/**
 * The town on the formed lots (`buildNearCitySpecs(42, groundAt, true)`), the
 * near hill's farmsteads, gates and trees (`hillDressLayout`), and the crowns
 * already set out among the lots (`buildNearCityTrees`), as two draws.
 */
export function buildHillTown(
  lots: readonly NearCityBuildingSpec[],
  lotTrees: ReadonlyArray<{ x: number; z: number; radius: number }>,
  dress: HillDressLayout,
  groundAt: GroundAt,
  churchLot: number,
  /** endTown: a town laid out in streets, built in the place of the lots (`hillTerraces.ts`). */
  streets?: (town: TownParts) => void
): HillTownLayout {
  // ART endTown: the lots and what stands on them go when endTown is on for good.
  if (streets) lots = lotTrees = [];
  const out = new TownBuilder();
  const houses: TownHouse[] = [];
  const trees: TownTree[] = [];
  const patches: HillDressPatch[] = [];
  const stone = colour(STONE),
    hedge = colour(HEDGE);
  const seatTree = (
    x: number,
    z: number,
    scale: number,
    tone: number,
    dressTree: boolean,
    // endHills: the town's own trees are orchard and garden trees.
    form: GroveForm | undefined = END_HILLS ? (tone < 0.7 ? 'maple' : 'lime') : undefined
  ) => {
    const r = form ? 0.5 * scale : 1.6 * scale;
    const y = Math.min(
      groundAt(x, z),
      groundAt(x + r, z),
      groundAt(x - r, z),
      groundAt(x, z + r),
      groundAt(x, z - r)
    );
    trees.push({ x, y, z, scale, tone, dress: dressTree, form });
    patches.push({
      x,
      z,
      radius: form ? groveShade(form) * scale : 1.8 * scale,
      kind: 'shade',
    });
  };
  // The nave takes the church's neighbour along its row.
  const naveLot = churchLot + 3 < lots.length ? churchLot + 3 : churchLot - 3;
  const mill = lots.find((lot) => lot.districtBand === 2 && lot.roofStyle === 2);
  lots.forEach((lot, index) => {
    if (index === naveLot) return;
    const fr = frameOf(lot.x, lot.z, lot.yaw);
    if (index === churchLot) {
      const c = HILL_TOWN.church;
      houses.push(
        house(fr, lot.yaw, c.tower, c.tower, c.towerHeight, groundAt, index, {
          style: 'spire',
          wall: STONE,
          roof: SLATE[0],
          front: TOWN_KIND.church,
          sides: TOWN_KIND.church,
          chimneys: 0,
        })
      );
      // The nave runs from the tower along the row toward the neighbour lot.
      const next = lots[naveLot];
      const dx = next.x - lot.x,
        dz = next.z - lot.z;
      const gap = Math.hypot(dx, dz);
      const length = Math.max(10, gap - c.tower / 2 - 1.5);
      const mid = c.tower / 2 + length / 2 - 0.3;
      const nx = lot.x + (dx / gap) * mid,
        nz = lot.z + (dz / gap) * mid;
      // r runs along the row (toward the neighbour): frameOf's r is (cos, -sin).
      const naveFrame = frameOf(nx, nz, Math.atan2(-dz, dx));
      houses.push(
        house(
          naveFrame,
          Math.atan2(-dz, dx),
          length,
          c.naveDepth,
          c.naveEaves,
          groundAt,
          index + 500,
          {
            style: 'gable',
            ridgeAlongR: true,
            wall: STONE,
            roof: SLATE[2],
            front: TOWN_KIND.church,
            sides: TOWN_KIND.church,
            chimneys: 0,
          }
        )
      );
      return;
    }
    if (lot === mill) {
      houses.push(
        house(fr, lot.yaw, lot.width, lot.depth, HILL_TOWN.mill.eaves, groundAt, index, {
          style: 'hip',
          wall: BRICK,
          roof: SLATE[1],
          chimneys: 0,
        })
      );
      return;
    }
    // A lot is a short terrace: houses about 5.4 m wide, each its own height,
    // colour and roof, a few set back from the street line.
    const count = Math.max(1, Math.round(lot.width / HILL_TOWN.house));
    const shares = Array.from({ length: count }, (_, i) =>
      FIN_TOWN ? 0.65 + rand(index * 13 + i, 10) * 0.8 : 0.8 + rand(index * 13 + i, 10) * 0.4
    );
    const total = shares.reduce((a, b) => a + b, 0);
    let u = -lot.width / 2;
    const [lowEaves, highEaves] = EAVES[lot.districtBand];
    const landmark = rand(index, 11) > 0.86;
    shares.forEach((share, i) => {
      const width = (lot.width * share) / total;
      const seed = index * 13 + i;
      const setback = (rand(seed, 12) - 0.5) * 1.0;
      const depth = lot.depth * (0.85 + rand(seed, 13) * 0.15);
      const [x, , z] = at(fr, u + width / 2, setback - (lot.depth - depth) / 2, 0);
      const eaves =
        lowEaves +
        (highEaves - lowEaves) * rand(seed, 14) +
        (landmark && i === 0 ? HILL_TOWN.storey : 0);
      const shop = lot.districtBand === 0 ? rand(seed, 15) < 0.5 : rand(seed, 15) < 0.15;
      const arcade =
        Math.abs(index - churchLot) <= 4 && lot.districtBand !== 2 && rand(seed, 16) < 0.25;
      houses.push(
        house(frameOf(x, z, lot.yaw), lot.yaw, width - 0.02, depth, eaves, groundAt, seed, {
          front: arcade ? TOWN_KIND.arcade : shop ? TOWN_KIND.shop : TOWN_KIND.wall,
          // A Dutch gable to the street now and then.
          ridgeAlongR: rand(seed, 17) < (FIN_TOWN ? 0.6 : 0.82),
        })
      );
      u += width;
    });
  });
  for (const h of houses) {
    buildHouse(out, h);
    patches.push({ x: h.x, z: h.z, half: [h.width / 2, h.depth / 2], yaw: h.yaw, kind: 'shade' });
  }
  // The mill's stack.
  if (mill) {
    const [height, side] = HILL_TOWN.mill.stack;
    const millHouse = houses.find(
      (h) => Math.abs(h.x - mill.x) < 0.01 && Math.abs(h.z - mill.z) < 0.01
    );
    const base = millHouse ? millHouse.baseY : groundAt(mill.x, mill.z);
    const fr = frameOf(mill.x, mill.z, mill.yaw);
    const [sx, , sz] = at(fr, mill.width / 2 + 1.4, -mill.depth * 0.2, 0);
    box(
      out,
      frameOf(sx, sz, mill.yaw),
      side,
      side,
      base - 1,
      base + HILL_TOWN.mill.eaves + height * 0.55,
      colour(BRICK),
      [TOWN_KIND.plain, TOWN_KIND.plain, TOWN_KIND.plain, TOWN_KIND.plain],
      0.3,
      99,
      base - 1,
      TOWN_KIND.plain
    );
  }
  // Gardens: before the front row behind a low wall, behind the back row
  // inside a hedge, each with a tree or two.
  lots.forEach((lot, index) => {
    if (index === naveLot || index === churchLot || lot.districtBand === 1) return;
    const fr = frameOf(lot.x, lot.z, lot.yaw);
    const front = lot.districtBand === 0;
    const deep = front ? HILL_TOWN.gardens.front : HILL_TOWN.gardens.back;
    const near = front ? lot.depth / 2 + 0.6 : -lot.depth / 2 - 0.6;
    const far = front ? near + deep : near - deep;
    const hw = lot.width / 2;
    const corner = (u: number, v: number): [number, number] => {
      const [x, , z] = at(fr, u, v, 0);
      return [x, z];
    };
    const [gx, , gz] = at(fr, 0, (near + far) / 2, 0);
    patches.push({ x: gx, z: gz, half: [hw, deep / 2], yaw: lot.yaw, kind: 'garden' });
    const edgeKind = front ? TOWN_KIND.stone : TOWN_KIND.hedge;
    const sideKind = front ? TOWN_KIND.hedge : TOWN_KIND.stone;
    boundary(
      out,
      corner(-hw, far),
      corner(hw, far),
      front ? 0.9 : 1.6,
      front ? 0.35 : 0.8,
      edgeKind,
      front ? stone : hedge,
      groundAt,
      index * 7
    );
    for (const side of [-1, 1])
      boundary(
        out,
        corner(side * hw, near),
        corner(side * hw, far),
        front ? 1.3 : 1.4,
        front ? 0.7 : 0.35,
        sideKind,
        front ? hedge : stone,
        groundAt,
        index * 7 + side
      );
    const count = front ? (rand(index, 20) < 0.4 ? 1 : 0) : rand(index, 20) < 0.75 ? 2 : 1;
    for (let t = 0; t < count; t++) {
      const [x, , z] = at(
        fr,
        (rand(index, 21 + t) - 0.5) * lot.width * 0.8,
        near + (far - near) * (0.45 + rand(index, 23 + t) * 0.3),
        0
      );
      seatTree(x, z, 0.85 + rand(index, 25 + t) * 0.7, rand(index, 27 + t), false);
    }
  });
  // The street and garden trees laid out with the lots.
  lotTrees.forEach((tree, i) =>
    seatTree(tree.x, tree.z, Math.max(0.8, tree.radius / 2.3), rand(i, 30), false)
  );
  const hedges: HedgeRun[] = [];
  streets?.({ out, houses, trees, patches, hedges });
  // The near hill: farmsteads, field gates and trees (atmHillDress).
  dress.farmsteads.forEach((farm, f) => {
    const fr = frameOf(farm.x, farm.z, farm.yaw);
    const place = (
      u: number,
      v: number,
      w: number,
      d: number,
      eaves: number,
      opts: Parameters<typeof house>[7]
    ) => {
      const [x, , z] = at(fr, u, v, 0);
      houses.push(
        house(frameOf(x, z, farm.yaw), farm.yaw, w, d, eaves, groundAt, 900 + f * 7 + u, {
          ...opts,
          flag: DRESS,
        })
      );
      buildHouse(out, houses[houses.length - 1]);
      patches.push({ x, z, half: [w / 2, d / 2], yaw: farm.yaw, kind: 'shade' });
    };
    place(-6, 5, 9, 6.5, 5.4, {
      style: 'gable',
      ridgeAlongR: true,
      wall: FIN_TOWN ? WALLS[[3, 1, 4][f % 3]] : WALLS[f % 2],
      roof: FIN_TOWN ? SLATE[f % 3] : TILE[f % 3],
      chimneys: 2,
    });
    place(6, -3, 15, 8, 5, {
      style: 'gable',
      ridgeAlongR: true,
      // finHills: field stone, or boards tarred black. Red barns are another country's.
      wall: FIN_TOWN ? (f === 1 ? '#2b2723' : '#a89a80') : f === 1 ? '#4a3f37' : BRICK,
      roof: f === 1 ? TILE[FIN_TOWN ? 1 : 0] : SLATE[1],
      front: TOWN_KIND.arcade,
      sides: TOWN_KIND.plain,
      chimneys: 0,
    });
    place(-8, -7, 6, 4, 2.8, { style: 'hip', wall: STONE, roof: SLATE[2], chimneys: 0 });
  });
  for (const gate of dress.gates) {
    const fr = frameOf(gate.x, gate.z, gate.yaw - Math.PI / 2);
    const g = groundAt(gate.x, gate.z);
    const tint = colour(GATE);
    const k = TOWN_KIND.plain + DRESS;
    for (const side of [-1.85, 1.85]) {
      const [px, , pz] = at(fr, side, 0, 0);
      box(
        out,
        frameOf(px, pz, gate.yaw - Math.PI / 2),
        0.16,
        0.16,
        g - 0.4,
        g + 1.25,
        tint,
        [k, k, k, k],
        0.5,
        99,
        g - 0.4,
        k
      );
    }
    for (const rail of [0.35, 0.7, 1.05])
      box(out, fr, 3.6, 0.07, g + rail - 0.04, g + rail + 0.04, tint, [k, k, k, k], 0.5, 99, g, k);
  }
  for (const tree of dress.trees) seatTree(tree.x, tree.z, tree.scale, tree.tone, true, tree.form);
  if (END_HILLS) {
    const k = TOWN_KIND.plain + DRESS;
    const face: StockFace = (points, tint) =>
      out.face(
        points,
        points.map(() => [0, 0]),
        colour(tint),
        k,
        0.5,
        99
      );
    for (const tree of trees) growBole(face, tree);
    putStock(face, groundAt, (x, z) => hillKeepOut(x, z) > 0.5);
  } else
    // ART endHills: `trunk` goes when endHills is on for good.
    for (const tree of trees) trunk(out, tree);
  return { houses, trees, patches, geometry: out.geometry(), hedges };
}

/** Lamp level x 1.45 (as the old window material's emissive), set each frame. */
export const TOWN_LAMP = { value: 0 };
// v2: desaturated and lifted toward the air with distance (look9 overview 17.25).
export const HILL_TOWN_CACHE_KEY = 'millos-hill-town-v2';
const FIN_KEY = END_TOWN ? '_streets5' : FIN_TOWN ? '_slate1' : '';
/** Row air by the lot's radius, as the old town's (NEAR_CITY_ROW_AIR). */
// 0.22 greyed the back row's render to the hill's own tone (v12-noon packing).
const ROW_AIR = { from: 352, to: 386, air: 0.15 } as const;

const TOWN_VERTEX_PARS = /* glsl */ `
attribute vec4 aTown;
attribute vec2 aTownBay;
uniform float uAtmCityTown;
uniform float uAtmHillDress;
varying vec4 vTown;
varying vec2 vTownBay;
varying vec3 vTownPos;
`;
const TOWN_VERTEX = /* glsl */ `
vTown = aTown;
vTownBay = aTownBay;
vTownPos = position;
// The town and the near hill's own buildings are switched apart in one draw.
if ((aTown.w >= ${DRESS.toFixed(1)} ? uAtmHillDress : uAtmCityTown) < 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
`;
const TOWN_FRAGMENT_PARS = /* glsl */ `
uniform float uTownLamp;
${FIN_TOWN ? 'uniform float uTownKeyGain;\n' : ''}uniform float uAtmHillAir;
uniform float uAtmHazeWarm;
varying vec4 vTown;
varying vec2 vTownBay;
varying vec3 vTownPos;
vec3 townGlow = vec3(0.0);
float townHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float townNoise(vec2 p) {
  vec2 c = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(townHash(c), townHash(c + vec2(1.0, 0.0)), f.x),
    mix(townHash(c + vec2(0.0, 1.0)), townHash(c + vec2(1.0)), f.x), f.y);
}
// 1 inside |x| < h, antialiased over a pixel of w.
float townIn(float x, float h, float w) { return smoothstep(h + w, h - w, abs(x)); }
`;
/**
 * endTown: a house front as a mason leaves it. Every sash has a stone lintel and a sill,
 * every door its case and a light over it, so a brick wall shows a row of pale strokes
 * where it showed dark spots. `townStone` is written into the wall after the frames.
 */
const END_UPPER = END_TOWN
  ? /* glsl */ `
      townStone = (townIn(lx, ww + 0.17, tw.x) * townIn(ly - 2.43, 0.13, tw.y)
        + townIn(lx, ww + 0.13, tw.x) * townIn(ly - 0.76, 0.085, tw.y)) * upper;
      glassMask *= 1.0 - 0.8 * townIn(ly - 1.575, 0.045, tw.y);`
  : '';
const END_GROUND = END_TOWN
  ? /* glsl */ `
        float below = 1.0 - step(0.0, up);
        townStone += below * (door
          ? townIn(lx, 0.68, tw.x) * smoothstep(2.62 + tw.y, 2.62 - tw.y, tf.y) - d - townIn(lx, 0.44, tw.x) * townIn(tf.y - 2.31, 0.13, tw.y)
          : townIn(lx, ww + 0.17, tw.x) * townIn(tf.y - 2.45, 0.13, tw.y) + townIn(lx, ww + 0.13, tw.x) * townIn(tf.y - 0.79, 0.085, tw.y));
        if (door) glassMask += below * townIn(lx, 0.44, tw.x) * townIn(tf.y - 2.31, 0.13, tw.y);`
  : '';
/**
 * endTown: slates seen as slates. Each is a little lighter or darker than the next, the
 * ridge has its line of pale tiles, a gabled roof its stone verges (a roof carries its
 * length, less than nothing, in the facade's bay) and the rain washes soot down from the
 * stacks at its ends.
 */
const END_ROOF = END_TOWN
  ? /* glsl */ `
    {
      vec2 slate = vec2(tf.x / 0.62, tf.y / 0.4);
      slate.x += 0.5 * mod(floor(slate.y), 2.0);
      float slateSeen = 1.0 - smoothstep(0.3, 0.8, max(tw.x / 0.62, tw.y / 0.4));
      tAlbedo *= 1.0 + 0.34 * (townHash(floor(slate) + floor(townSeed * 41.0)) - 0.5) * slateSeen;
      // Broader courses, laid at another time or from another cart, last further off.
      float lay = tf.y / 1.15;
      tAlbedo *= 1.0 + 0.2 * (townHash(vec2(floor(lay), floor(townSeed * 77.0))) - 0.5) * (1.0 - smoothstep(0.3, 0.8, tw.y / 1.15));
      float roofLong = -vTownBay.x;
      float verge = 0.0;
      if (roofLong > 0.0) {
        float roofEnd = min(tf.x, roofLong - tf.x);
        tAlbedo *= 1.0 - 0.2 * (1.0 - smoothstep(0.3, 1.7, roofEnd)) * smoothstep(0.25, 1.0, tf.y / tH);
        verge = (1.0 - smoothstep(0.17 - tw.x, 0.17 + tw.x, roofEnd)) * min(1.0, 0.3 / tw.x);
      }
      float ridgeTile = smoothstep(tH - 0.24 - tw.y, tH - 0.24 + tw.y, tf.y) * min(1.0, 0.36 / tw.y);
      tAlbedo = mix(tAlbedo, tAlbedo * 1.35 + vec3(0.05, 0.044, 0.036), max(verge * 0.8, ridgeTile));
    }`
  : '';
const TOWN_COLOR = /* glsl */ `
{
  float townCode = floor(vTown.w + 0.001);
  float townKind = mod(townCode, ${DRESS.toFixed(1)});
  float townSeed = fract(vTown.w + 0.001);
  vec2 tf = vTown.xy;
  float tH = vTown.z;
  vec2 tw = max(fwidth(tf), vec2(1e-4));
  float tfp = max(tw.x, tw.y);
  vec3 tAlbedo = diffuseColor.rgb;
  float tGrain = townNoise(vTownPos.xz * 0.9 + vTownPos.y * 0.7) * 0.5 + townNoise(vTownPos.xz * 0.21 + 3.0) * 0.5;
  if (townKind < 2.5 || townKind > 6.5) {
    // WALLS: windows in bays, storey bands, the eaves' shadow, a shopfront,
    // an arcade or a church's openings at street level.
    float bay = max(vTownBay.x, 0.8);
    float gf = vTownBay.y;
    float lx = (fract(tf.x / bay) - 0.5) * bay;
    float bayId = floor(tf.x / bay);
    float up = tf.y - gf;
    float storey = ${HILL_TOWN.storey.toFixed(2)};
    float floorId = floor(up / storey);
    float ly = up - floorId * storey;
    float ww = min(0.52, bay * 0.21);
    float glassMask = 0.0, frameMask = 0.0, darkMask = 0.0, fasciaMask = 0.0, glowLevel = 0.0;${END_TOWN ? '\n    float townStone = 0.0;' : ''}
    float lit = step(0.48, townHash(vec2(bayId * 1.7 + townSeed * 91.0, floorId * 3.1 + 7.0)));
    if (townKind > 6.5) {
      // Church: the tower's one belfry opening a face, the nave's tall lancets.
      bool tower = tH > 12.0;
      float halfW = tower ? 0.55 : 0.5;
      float sill = tower ? tH - 4.4 : 2.0;
      float spring = tower ? tH - 1.9 : tH - 2.2;
      float archTop = spring + halfW * sqrt(max(0.0, 1.0 - lx * lx / (halfW * halfW)));
      float open = townIn(lx, halfW, tw.x) * smoothstep(sill - tw.y, sill + tw.y, tf.y)
        * smoothstep(archTop + tw.y, archTop - tw.y, tf.y);
      darkMask = open * (tower ? 1.0 : 0.0);
      glassMask = open * (tower ? 0.0 : 1.0);
      glowLevel = tower ? 0.0 : 0.25;
      tAlbedo *= 1.0 - 0.12 * townIn(tf.y - (tower ? tH - 5.0 : 1.0), 0.14, tw.y) * (1.0 - smoothstep(0.08, 0.16, tw.y));
    } else {
      // Upper floors: 1.04 x 1.45 m sashes, sill 0.85 m up, clear of the eaves.
      float upper = step(0.0, up) * step(gf + floorId * storey + 2.3, tH - 0.4);
      float outer = townIn(lx, ww, tw.x) * townIn(ly - 1.575, 0.725, tw.y) * upper;
      float inner = townIn(lx, ww - 0.09, tw.x) * townIn(ly - 1.575, 0.635, tw.y) * upper;
      glassMask = inner;
      frameMask = outer - inner;${END_UPPER}
      glowLevel = lit;
      if (townKind < 0.5) {
        // Ground floor: a window a bay and a door in one.
        bool door = abs(bayId - floor(townSeed * 3.0)) < 0.5;
        float gOuter = townIn(lx, ww, tw.x) * townIn(tf.y - 1.6, 0.72, tw.y) * (1.0 - step(0.0, up));
        float gInner = townIn(lx, ww - 0.09, tw.x) * townIn(tf.y - 1.6, 0.63, tw.y) * (1.0 - step(0.0, up));
        float d = townIn(lx, 0.48, tw.x) * smoothstep(2.15 + tw.y, 2.15 - tw.y, tf.y);
        if (door) { fasciaMask = d; } else { glassMask += gInner; frameMask += gOuter - gInner; }${END_GROUND}
      } else if (townKind < 1.5) {
        // Shopfront: glazing between piers over a stall riser, a painted fascia.
        float shop = townIn(lx, bay * 0.5 - 0.22, tw.x) * smoothstep(0.5 - tw.y, 0.5 + tw.y, tf.y)
          * smoothstep(gf - 0.8 + tw.y, gf - 0.8 - tw.y, tf.y);
        glassMask += shop;
        fasciaMask = smoothstep(gf - 0.74 - tw.y, gf - 0.74 + tw.y, tf.y) * smoothstep(gf - 0.16 + tw.y, gf - 0.16 - tw.y, tf.y);
        tAlbedo *= 1.0 - 0.25 * (1.0 - smoothstep(0.45, 0.5 + tw.y, tf.y));
        glowLevel = max(glowLevel, 0.6 * shop);
      } else {
        // Arcade: round-headed openings, deep in shade.
        float archTop = 1.95 + 1.0 * sqrt(max(0.0, 1.0 - lx * lx));
        darkMask = townIn(lx, 1.0, tw.x) * smoothstep(archTop + tw.y, archTop - tw.y, tf.y);
      }
    }
    // The facade's rhythm reads to about 0.3 m a pixel, then settles to its
    // mean so it never aliases: glass about a sixth of the wall.
    float settle = smoothstep(${FIN_TOWN ? '0.6, 1.1' : '0.28, 0.6'}, tfp);
${
  FIN_TOWN
    ? `    // Past that the panes of a storey run together to one dark band, which still says
    // how many storeys a house has; it settles in its turn by 2 m a pixel.
    float townBand = mix(0.3 * townIn((up >= 0.0 ? ly : tf.y) - 1.575, 0.725, tw.y) * step(tf.y, tH - 0.4),
      0.16, smoothstep(1.1, 2.0, tw.y))${END_TOWN ? ' * step(vTownBay.x, 50.0)' : ''};
`
    : ''
}    float frameSeen = 1.0 - smoothstep(0.03, 0.09, tfp);
    vec3 frameTone = vec3(0.6, 0.58, 0.52);
    vec3 glass = vec3(0.03, 0.04, 0.05) + vec3(0.035, 0.045, 0.06) * townHash(vec2(bayId + townSeed * 37.0, floorId));
    glass = mix(glass, frameTone, 0.22 * (1.0 - frameSeen));
    vec3 fascia = vec3(0.03, 0.06, 0.04);
    float fi = floor(townSeed * 5.0);
    fascia = fi < 0.5 ? vec3(0.028, 0.068, 0.043) : fi < 1.5 ? vec3(0.14, 0.024, 0.024)
      : fi < 2.5 ? vec3(0.02, 0.033, 0.066) : fi < 3.5 ? vec3(0.024) : vec3(0.19, 0.1, 0.024);
    // Storey bands, a shade under the render, and the eaves' shadow.
    float bandLine = gf + floor((tf.y - gf) / storey + 0.5) * storey;
    tAlbedo *= 1.0 - 0.13 * townIn(tf.y - bandLine, 0.1, tw.y) * step(gf - 0.3, tf.y) * step(tf.y, tH - 0.6)
      * (1.0 - smoothstep(0.07, 0.15, tw.y));
    tAlbedo *= 1.0 - 0.5 * smoothstep(tH - ${END_TOWN ? '0.6' : '0.85'}, tH - 0.02, tf.y) * step(tf.y, tH);
    tAlbedo *= 0.93 + 0.14 * tGrain;
    vec3 wallTone = tAlbedo;
    tAlbedo = mix(tAlbedo, frameTone, frameMask * frameSeen * (1.0 - settle));
${
  END_TOWN
    ? `    tAlbedo = mix(tAlbedo, vec3(0.40, 0.365, 0.29) * (0.85 + 0.3 * tGrain), clamp(townStone, 0.0, 1.0) * (1.0 - smoothstep(0.22, 0.5, tfp)));
`
    : ''
}    tAlbedo = mix(tAlbedo, glass, mix(glassMask, ${FIN_TOWN ? 'townBand' : '0.16'}, settle));
    tAlbedo = mix(tAlbedo, fascia, fasciaMask * (1.0 - settle * 0.6));
    tAlbedo = mix(tAlbedo, wallTone * 0.08, darkMask * (1.0 - settle * 0.5));
    float glowMask = mix(glassMask, 0.16, settle) * glowLevel;
    vec3 glowTint = mix(vec3(1.18, 0.72, 0.40), vec3(1.14, 1.02, 0.80), townHash(vec2(bayId, floorId + townSeed * 13.0)));
    townGlow = glowTint * glowMask * uTownLamp * mix(0.6, 1.2, townHash(vec2(floorId, bayId * 2.3)));
  } else if (townKind < 3.5) {
    // ROOF: tile courses that settle with distance, a darker ridge and eaves,
    // and the weathering of old tile and slate.
    float course = townIn(fract(tf.y / 0.3) - 0.5, 0.36, tw.y / 0.3 + 0.02);
    tAlbedo *= 1.0 - 0.22 * (1.0 - course) * (1.0 - smoothstep(0.05, 0.11, tw.y));
    tAlbedo *= 1.0 - ${END_TOWN ? '0.0' : '0.18'} * smoothstep(tH - 0.32 - tw.y, tH - 0.32 + tw.y, tf.y);
    tAlbedo *= 1.0 - 0.3 * smoothstep(0.18 + tw.y, 0.18 - tw.y, tf.y);
    tAlbedo *= 0.84 + 0.32 * tGrain;${END_ROOF}
    tAlbedo = mix(tAlbedo, vec3(0.16, 0.17, 0.09), 0.2 * smoothstep(0.6, 0.8, townNoise(vTownPos.xz * 1.3 + 9.0)));
  } else if (townKind < 4.5) {
    // STONE: coursed, a paler coping.
    float course = townIn(fract(tf.y / 0.34) - 0.5, 0.42, tw.y / 0.34 + 0.02);
    tAlbedo *= (1.0 - 0.16 * (1.0 - course) * (1.0 - smoothstep(0.05, 0.12, tw.y))) * (0.82 + 0.3 * tGrain);
    tAlbedo *= 1.0 + 0.18 * smoothstep(tH - 0.16, tH - 0.06, tf.y);
  } else if (townKind < 5.5) {
    // HEDGE: leafy lumps, dark at the foot, sky-lit on top.
    tAlbedo *= (0.7 + 0.6 * townNoise(vTownPos.xz * 1.6 + vTownPos.y * 1.3)) * (0.85 + 0.3 * tGrain);
    tAlbedo *= mix(0.55, 1.0, smoothstep(0.0, 0.7, tf.y)) * (1.0 + 0.3 * smoothstep(tH - 0.35, tH, tf.y));
  } else {
    tAlbedo *= 0.88 + 0.24 * tGrain;
  }
  // Every wall meets its ground in shade.
  if (townKind != ${TOWN_KIND.roof.toFixed(1)}) tAlbedo *= mix(0.68, 1.0, smoothstep(0.0, 1.3, tf.y));
  diffuseColor.rgb = tAlbedo;
}
`;

/** endTown: how far the sun, not the sky, lights this wall: 0 in its own shade, 1 square on. */
const TOWN_SUN_SHARE = /* glsl */ `
  float townDirect = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
  townSunny = smoothstep(0.25, 0.65,
    townDirect / max(townDirect + dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)), 1e-4));`;

/**
 * finHills: the key is raised 2.4 times toward sunset for level ground, which a low sun
 * hardly lights. A wall that faces it took all of it and burned to one salmon card with
 * its roof. Three quarters of the raise come back out here, as in the hall and on the
 * silos, and half of its amber: on brick and cream together that is what read as pink.
 */
const TOWN_LOW_SUN = /* glsl */ `${END_TOWN ? 'float townSunny;' : ''}
{
  float townKey = mix(1.0, 1.0 / max(uTownKeyGain, 1.0), ${END_TOWN ? '0.62' : '0.75'});
  reflectedLight.directDiffuse *= townKey;
  vec3 townSun = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.13, 1.01, 0.72);
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, townSun,
    0.65 * smoothstep(1.15, 2.0, uTownKeyGain));
  reflectedLight.directSpecular *= townKey;${END_TOWN ? TOWN_SUN_SHARE : ''}
}`;
/**
 * And the evening's lilac haze over warm walls made candy pink. The town's share of the
 * air goes to its own grey, a little cool, as the sun goes down; no lighter, no darker.
 */
const TOWN_COOL_AIR = /* glsl */ `
        float townPink = max(0.0, min(gl_FragColor.r, gl_FragColor.b) - gl_FragColor.g) * ${END_TOWN ? 'max(townDusk, townFar)' : 'townDusk'};
        gl_FragColor.rgb += ${END_TOWN ? 'mix(vec3(-0.75, 0.5, -0.6), vec3(-0.5, 0.2, -0.42), townDusk)' : 'vec3(-0.75, 0.5, -0.6)'} * townPink;
        // What is left redder than amber is brick gone to rose: half of it turns to brown.
        float townRose = max(0.0, gl_FragColor.r - 2.0 * gl_FragColor.g + gl_FragColor.b) * ${END_TOWN ? 'max(0.65, townFar)' : 'townDusk'};
        gl_FragColor.rgb += vec3(-0.26, 0.14, 0.0) * townRose;${
          END_TOWN
            ? `
        // A wall the evening sun lies on stays amber through the air; its shaded end does not.
        // Not its roof or a hedge, and not under rain, whose light has no side.
        #ifdef FOG_EXP2
        townSunny *= 1.0 - smoothstep(0.0033, 0.0038, abs(fogDensity));
        #endif
        float townFace = mod(floor(vTown.w + 0.001), ${DRESS.toFixed(1)});
        gl_FragColor.rgb *= mix(vec3(1.0), mix(vec3(1.15, 0.985, 0.82), vec3(1.09, 0.98, 0.9), townFar),
          townSunny * townDusk * (townFace == ${TOWN_KIND.roof.toFixed(1)} || townFace == ${TOWN_KIND.hedge.toFixed(1)} ? 0.2 : 1.0));`
            : ''
        }`;

/** The town's one material: vertex albedo, facade drawn from `aTown`, the hill's air. */
export function createHillTownMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    name: 'hill-town',
    vertexColors: true,
    roughness: 0.86,
    metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTownLamp = TOWN_LAMP;
    if (FIN_TOWN) shader.uniforms.uTownKeyGain = LOW_SUN_KEY_GAIN_APPLIED;
    shader.uniforms.uAtmCityTown = ATM_CITY_TOWN;
    shader.uniforms.uAtmHillDress = ATM_HILL_DRESS;
    shader.uniforms.uAtmHillAir = visualTerm('atmHillAir');
    shader.uniforms.uAtmHazeWarm = ATM_HAZE_WARM;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TOWN_VERTEX_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${TOWN_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TOWN_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TOWN_COLOR}`)
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += townGlow;'
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        ${HILL_BACKDROP_AIR_GLSL}
        #ifdef USE_FOG
        // At 450-600 m the town takes the hill's haze as the hill does: its
        // bright render kept full colour while the dark slope round it went to
        // air, and at 17.25 it read as pink-red pasted fragments (look9
        // overview). Desaturated and lifted toward the air with distance;
        // the luminance keeps walls, roofs and shaded sides apart.
        ${FIN_TOWN ? 'float townDusk = smoothstep(1.15, 2.0, uTownKeyGain);' : ''}
        float townFar = smoothstep(260.0, 600.0, length(vFogViewPosition)) * uAtmHillAir;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), ${END_TOWN ? 'mix(0.12, 0.12 + 0.3 * (1.0 - townSunny), townDusk)' : FIN_TOWN ? 'mix(0.3, 0.7, townDusk)' : '0.6'} * townFar);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, ${HILL_AIR_COLOUR}, ${END_TOWN ? '0.06' : '0.25'} * townFar);
        // Each street back stands in a little more air (NEAR_CITY_ROW_AIR).
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor,
          smoothstep(${ROW_AIR.from.toFixed(1)}, ${ROW_AIR.to.toFixed(1)}, length(vTownPos.xz)) * ${(END_TOWN ? 0.04 : ROW_AIR.air).toFixed(2)} * uAtmHillAir);
        ${FIN_TOWN ? TOWN_COOL_AIR : ''}
        #endif`
      );
    if (FIN_TOWN)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>\n${TOWN_LOW_SUN}`
      );
  };
  material.customProgramCacheKey = () => HILL_TOWN_CACHE_KEY + FIN_KEY;
  return material;
}

/** The crowns: the scene's own oak leaf cloud at its far level, in the hill's air. */
export const TOWN_CROWN = createFarCloud(SPECIES_CROWN_HABITS.oak);
export const HILL_FOLIAGE_CACHE_SUFFIX = '_hillair_v1';
export function createHillFoliageMaterial(): THREE.MeshStandardMaterial {
  const material = createFoliageMaterial('broadleaf');
  const inner = material.onBeforeCompile;
  const innerKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    inner.call(material, shader, renderer);
    shader.uniforms.uAtmHillAir = visualTerm('atmHillAir');
    shader.uniforms.uAtmHazeWarm = ATM_HAZE_WARM;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uAtmHillAir;\nuniform float uAtmHazeWarm;'
      )
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n${HILL_BACKDROP_AIR_GLSL}`);
    shader.fragmentShader = seasonHillCrown(shader.fragmentShader);
  };
  // finHills: the backdrop's air is another number, so another program.
  material.customProgramCacheKey = () =>
    `${innerKey()}${HILL_FOLIAGE_CACHE_SUFFIX}${FIN_TOWN ? '_air30' : ''}${END_TOWN ? '_shower2' : ''}`;
  return END_HILLS ? plantGrove(material) : material;
}

export * from './hillStreet';
