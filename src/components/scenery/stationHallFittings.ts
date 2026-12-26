import { artOn } from '../../runtime/artSwitches';
import * as THREE from 'three';
import {
  HALL_BAY,
  HALL_BENCH,
  HALL_CEILING,
  HALL_CLOCK,
  HALL_DOOR,
  HALL_FLOOR as F,
  HALL_LAMPS,
  HALL_ROOMS,
  HALL_SETTLE,
  HALL_STOVE,
  HALL_TABLES,
  MANTEL_CLOCK,
  TEA_COUNTER,
  TICKET_OFFICE,
  WAITING_ARCH,
  WAITING_BENCHES,
  WAITING_DOOR,
  WAITING_HEARTH,
  WAITING_TABLE,
  WEIGHING_MACHINE,
  WING_SASH,
  WING_SASHES,
  type HallOpening,
} from '../../constants/stationHallLayout';
import type { RailwayGeometry } from './railwayGeometry';
import { HallParts, lightHall } from './stationHallLight';
import { HALL_OPENINGS, raiseWall, wallAround } from './stationHallShell';
import { hangPoster, HALL_POSTERS } from './stationHallPosters';

/**
 * Everything inside Riverside Station (art entry F6): the booking hall with
 * its ticket window, stove, benches and tea counter, the waiting room with its
 * fire, and the rooms only seen through a window. In the dining carriage's
 * green, brass and dark wood, as one mesh.
 */
const W = {
  green: '#1f5a42',
  greenDeep: '#17412f',
  greenPale: '#8fa98c',
  brass: '#c09242',
  wood: '#6b3d20',
  woodDark: '#43240f',
  oak: '#a86c34',
  cream: '#f0e2c0',
  creamPale: '#fbf2dc',
  tileCream: '#ecdcb8',
  tileRed: '#9c4a30',
  tileBlack: '#2b2a29',
  grout: '#6e6455',
  iron: '#24272a',
  leather: '#7c2f24',
  china: '#f7f1e4',
  paper: '#f3e8cc',
  ember: '#ff7426',
  fire: '#c22a1e',
  leaf: '#3f7a3a',
} as const;
const C = HALL_CEILING;
const { booking, waiting, office } = HALL_ROOMS;

/** Repeatable odds, by place. */
const chance = (n: number) => {
  const v = Math.sin(n * 91.17 + 4.31) * 24634.6345;
  return v - Math.floor(v);
};

// ---------------------------------------------------------------------------
// The rooms themselves
// ---------------------------------------------------------------------------

/** Cream octagons and dark dots inside a red and black border, tile by tile. */
function tiledFloor(b: HallParts, minX: number, maxX: number, minZ: number, maxZ: number) {
  const top = F + 0.012;
  b.slab([minX, F - 0.01, minZ], [maxX, top - 0.005, maxZ], W.grout, 1.2);
  // A thousand small tiles go in as one piece: a geometry each took longer to
  // make than everything else in the room.
  const positions: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const shade = new THREE.Color();
  const flat = (points: readonly (readonly [number, number])[], colour: string, gain = 1) => {
    const first = positions.length / 3;
    shade.set(colour);
    for (const [x, z] of points) {
      positions.push(x, top, z);
      colours.push(shade.r * gain, shade.g * gain, shade.b * gain);
    }
    for (let i = 1; i < points.length - 1; i++) index.push(first, first + i + 1, first + i);
  };
  const tint = (seed: number) => 0.9 + 0.17 * chance(seed);
  const gap = 0.004;
  const quad = (x0: number, z0: number, x1: number, z1: number, colour: string, gain: number) =>
    flat(
      [
        [x0 + gap, z0 + gap],
        [x1 - gap, z0 + gap],
        [x1 - gap, z1 - gap],
        [x0 + gap, z1 - gap],
      ],
      colour,
      gain
    );
  // Two border courses round the room: black outside, red inside.
  let inset = 0;
  for (const [wide, colour] of [
    [0.15, W.tileBlack],
    [0.15, W.tileRed],
    [0.06, W.tileBlack],
  ] as const) {
    const [x0, x1, z0, z1] = [minX + inset, maxX - inset, minZ + inset, maxZ - inset];
    const course = (from: number, to: number, put: (a: number, c: number, i: number) => void) => {
      const n = Math.max(1, Math.round((to - from) / 0.3));
      for (let i = 0; i < n; i++)
        put(from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n, i);
    };
    course(x0, x1, (a, c, i) => {
      quad(a, z0, c, z0 + wide, colour, tint(i + z0));
      quad(a, z1 - wide, c, z1, colour, tint(i + z1));
    });
    course(z0 + wide, z1 - wide, (a, c, i) => {
      quad(x0, a, x0 + wide, c, colour, tint(i + x0));
      quad(x1 - wide, a, x1, c, colour, tint(i + x1));
    });
    inset += wide;
  }
  const [x0, x1, z0, z1] = [minX + inset, maxX - inset, minZ + inset, maxZ - inset];
  const nx = Math.round((x1 - x0) / 0.36);
  const nz = Math.round((z1 - z0) / 0.36);
  const sx = (x1 - x0) / nx;
  const sz = (z1 - z0) / nz;
  const cut = 0.085;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const [a, c, d, e] = [x0 + i * sx, x0 + (i + 1) * sx, z0 + j * sz, z0 + (j + 1) * sz];
      flat(
        [
          [a + cut, d + gap],
          [c - cut, d + gap],
          [c - gap, d + cut],
          [c - gap, e - cut],
          [c - cut, e - gap],
          [a + cut, e - gap],
          [a + gap, e - cut],
          [a + gap, d + cut],
        ],
        W.tileCream,
        tint(i * 31 + j)
      );
      if (i > 0 && j > 0)
        flat(
          [
            [a, d - cut + gap * 2],
            [a + cut - gap * 2, d],
            [a, d + cut - gap * 2],
            [a - cut + gap * 2, d],
          ],
          (i + j) % 2 ? W.tileRed : W.tileBlack,
          tint(i + j * 17)
        );
    }
  b.addPainted(positions, colours, index);
}

type Side = 'west' | 'east' | 'north' | 'south';
const DADO = F + 1.12;

/** One wall of a room from the inside: skirting, panels, a brass line, cream above. */
function linedWall(
  b: HallParts,
  side: Side,
  face: number,
  from: number,
  to: number,
  openings: readonly HallOpening[] = [],
  thick = 0.1
) {
  const normal = side === 'west' || side === 'east' ? 'x' : 'z';
  // The way out of the room's wall and into the room.
  const inward = side === 'west' || side === 'north' ? 1 : -1;
  const layer = (
    depth: number,
    proud: number,
    y0: number,
    y1: number,
    colour: string,
    step = 0.7
  ) =>
    raiseWall(
      (min, max) => b.slab(min, max, colour, step),
      normal,
      Math.min(face - inward * depth, face + inward * proud),
      Math.max(face - inward * depth, face + inward * proud),
      [from, to, y0, y1],
      openings
    );
  layer(thick, 0, F, DADO, W.green);
  layer(thick, 0, DADO, C, W.cream);
  layer(0, 0.03, F, F + 0.17, W.woodDark, 2);
  layer(0, 0.045, DADO - 0.03, DADO + 0.035, W.wood, 2);
  layer(0, 0.022, DADO + 0.07, DADO + 0.085, W.brass, 2);
  layer(0, 0.07, C - 0.16, C, W.wood, 1.4);
  layer(0, 0.035, C - 0.2, C - 0.16, W.brass, 2);
  // Fielded panels, wherever a whole one fits between the doors.
  const doors = openings.filter((o) => o.y0 < F + 0.2);
  for (const [a0, a1, y0] of wallAround([from, to, F + 0.17, DADO - 0.03], doors)) {
    if (y0 > F + 0.2) continue;
    const n = Math.floor((a1 - a0) / 0.6);
    if (n < 1) continue;
    const pitch = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const mid = a0 + (i + 0.5) * pitch;
      const width = pitch - 0.13;
      const place = (proud: number, wide: number, high: number, colour: string) => {
        const at = face + (inward * proud) / 2;
        b.rolled(
          normal === 'x' ? [proud, high, wide] : [wide, high, proud],
          normal === 'x' ? [at, F + 0.63, mid] : [mid, F + 0.63, at],
          colour,
          0.008
        );
      };
      place(0.014, width, 0.76, W.greenDeep);
      place(0.026, width - 0.12, 0.64, W.green);
    }
  }
}

/** Dark sills and heads round every window, on the inside. */
function windowTrim(b: HallParts, side: Side, face: number, openings: readonly HallOpening[]) {
  const normal = side === 'west' || side === 'east' ? 'x' : 'z';
  const inward = side === 'west' || side === 'north' ? 1 : -1;
  const strip = (a0: number, a1: number, y0: number, y1: number, proud: number, colour: string) => {
    const [n0, n1] = [face, face + inward * proud].sort((p, q) => p - q);
    if (normal === 'x') b.slab([n0, y0, a0], [n1, y1, a1], colour, 1.2);
    else b.slab([a0, y0, n0], [a1, y1, n1], colour, 1.2);
  };
  for (const { a0, a1, y0, y1 } of openings) {
    if (y0 < F + 0.2) continue;
    const main = y1 - y0 > 0.6;
    if (main) strip(a0 - 0.12, a1 + 0.12, y0 - 0.055, y0, 0.15, W.wood);
    strip(a0 - 0.07, a0, y0, y1, 0.02, W.wood);
    strip(a1, a1 + 0.07, y0, y1, 0.02, W.wood);
    strip(a0 - 0.07, a1 + 0.07, y1, y1 + 0.07, 0.03, W.wood);
  }
}

/** Cream boards on dark beams. */
function ceiling(
  b: HallParts,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  bay: number
) {
  const boards = Math.round((maxX - minX) / 0.31);
  for (let i = 0; i < boards; i++) {
    const w = (maxX - minX) / boards;
    b.slab(
      [minX + i * w + 0.006, C, minZ],
      [minX + (i + 1) * w - 0.006, C + 0.02, maxZ],
      i % 2 ? W.creamPale : W.cream,
      0.95
    );
  }
  b.slab([minX, C + 0.02, minZ], [maxX, C + 0.04, maxZ], W.woodDark, 9);
  const beams = Math.max(1, Math.round((maxZ - minZ) / bay));
  for (let i = 0; i < beams; i++) {
    const z = minZ + ((i + 0.5) * (maxZ - minZ)) / beams;
    b.slab([minX, C - 0.26, z - 0.1], [maxX, C, z + 0.1], W.wood, 0.75);
    b.slab([minX, C - 0.3, z - 0.06], [maxX, C - 0.26, z + 0.06], W.brass, 0.75);
    for (const [x, side] of [
      [minX, 1],
      [maxX, -1],
    ] as const)
      for (let k = 0; k < 5; k++) {
        // A quarter-round bracket under each end.
        const reach = 0.62 * Math.cos((k / 5) * 1.45);
        b.slab(
          [Math.min(x, x + side * reach), C - 0.3 - (k + 1) * 0.125, z - 0.05],
          [Math.max(x, x + side * reach), C - 0.3 - k * 0.125, z + 0.05],
          W.wood,
          1
        );
      }
  }
}

function pendant(b: HallParts, [x, y, z]: readonly [number, number, number], to = C) {
  b.cylinder(0.011, 0.011, to - y - 0.12, [x, (to + y + 0.12) / 2, z], W.brass, 6);
  b.cylinder(0.055, 0.075, 0.05, [x, to - 0.025, z], W.brass, 12);
  b.turned(
    [
      [0.035, 0.15],
      [0.06, 0.1],
      [0.2, 0.045],
      [0.235, 0],
      [0.225, 0],
      [0.05, 0.075],
    ],
    [x, y, z],
    W.green,
    20
  );
  b.cylinder(0.24, 0.24, 0.014, [x, y + 0.003, z], W.brass, 20);
  b.glow = 0.85;
  b.ball(0.125, [x, y - 0.045, z], '#fff4d8', [1, 0.92, 1], 14);
  b.glow = 0;
}

// ---------------------------------------------------------------------------
// Fittings
// ---------------------------------------------------------------------------

/** A slatted station bench. `out` is the way a sitter faces, along x or z. */
function bench(
  b: HallParts,
  at: readonly [number, number],
  length: number,
  out: readonly [number, number],
  back = 1.12
) {
  const alongZ = out[0] !== 0;
  const put = (
    n0: number,
    n1: number,
    y0: number,
    y1: number,
    a0: number,
    a1: number,
    colour: string,
    step = 0.7
  ) => {
    const dir = out[0] + out[1];
    const [p, q] = [n0 * dir, n1 * dir].sort((s, t) => s - t);
    if (alongZ)
      b.slab([at[0] + p, F + y0, at[1] + a0], [at[0] + q, F + y1, at[1] + a1], colour, step);
    else b.slab([at[0] + a0, F + y0, at[1] + p], [at[0] + a1, F + y1, at[1] + q], colour, step);
  };
  const half = length / 2;
  // n runs from the back of the bench, 0, to the sitter's knees, 0.56.
  for (let i = 0; i < 4; i++)
    put(0.12 + i * 0.112, 0.216 + i * 0.112, 0.43, 0.46, -half, half, i % 2 ? W.oak : '#b67a40');
  for (let i = 0; i < 5; i++)
    put(
      0.075 - i * 0.012,
      0.1 - i * 0.012,
      0.54 + i * 0.105,
      0.625 + i * 0.105,
      -half,
      half,
      i % 2 ? '#b67a40' : W.oak
    );
  put(-0.005, 0.07, back - 0.06, back, -half - 0.02, half + 0.02, W.wood);
  const ends = Math.max(1, Math.round(length / 1.5));
  for (let i = 0; i <= ends; i++) {
    const a = -half + (i * length) / ends;
    const [e0, e1] = [a - 0.03, a + 0.03];
    put(0.0, 0.07, 0, back - 0.06, e0, e1, W.greenDeep);
    put(0.44, 0.5, 0, 0.62, e0, e1, W.greenDeep);
    put(0.06, 0.54, 0.62, 0.66, e0 - 0.01, e1 + 0.01, W.wood);
    put(0.05, 0.5, 0.38, 0.43, e0, e1, W.greenDeep);
  }
}

function roundTable(b: HallParts, x: number, z: number, radius: number) {
  b.cylinder(radius, radius, 0.028, [x, F + 0.735, z], '#e9e2d2', 28);
  b.cylinder(radius + 0.012, radius + 0.004, 0.026, [x, F + 0.708, z], W.brass, 28);
  b.turned(
    [
      [0.2, 0],
      [0.19, 0.03],
      [0.05, 0.08],
      [0.032, 0.3],
      [0.045, 0.45],
      [0.032, 0.6],
      [0.12, 0.695],
    ],
    [x, F + 0.012, z],
    W.iron,
    14
  );
}

function bentwoodChair(b: HallParts, x: number, z: number, yaw: number) {
  const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, F + 0.012, z);
  const from = b.parts.length;
  b.cylinder(0.205, 0.195, 0.032, [0, 0.45, 0], W.oak, 18);
  b.add(
    new THREE.TorusGeometry(0.2, 0.014, 6, 20).rotateX(Math.PI / 2).translate(0, 0.45, 0),
    W.woodDark
  );
  for (const [lx, lz] of [
    [-0.15, 0.14],
    [0.15, 0.14],
    [-0.15, -0.14],
    [0.15, -0.14],
  ])
    b.beam([lx * 1.2, 0, lz * 1.25], [lx, 0.44, lz], 0.026, W.woodDark);
  b.add(
    new THREE.TorusGeometry(0.17, 0.01, 6, 18).rotateX(Math.PI / 2).translate(0, 0.2, 0),
    W.woodDark
  );
  // The bent back: one hoop inside another.
  for (const [r, h] of [
    [0.185, 0.43],
    [0.11, 0.3],
  ]) {
    const hoop = new THREE.CatmullRomCurve3(
      [-1, -0.98, -0.6, 0, 0.6, 0.98, 1].map(
        (u) =>
          new THREE.Vector3(
            u * r,
            0.45 + h * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 4)),
            -0.17 - 0.05 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 4))
          )
      )
    );
    b.add(new THREE.TubeGeometry(hoop, 16, 0.013, 6), W.woodDark);
  }
  for (const part of b.parts.slice(from)) part.applyMatrix4(turn);
}

function cup(b: HallParts, x: number, y: number, z: number) {
  b.cylinder(0.07, 0.045, 0.012, [x, y + 0.006, z], W.china, 14);
  b.turned(
    [
      [0.02, 0],
      [0.032, 0.02],
      [0.042, 0.055],
      [0.036, 0.05],
      [0, 0.045],
    ],
    [x, y + 0.012, z],
    W.china,
    12
  );
  b.cylinder(0.035, 0.035, 0.003, [x, y + 0.058, z], '#8a4d24', 12);
}

function suitcase(
  b: HallParts,
  x: number,
  y: number,
  z: number,
  size: readonly [number, number, number],
  colour: string,
  yaw = 0
) {
  b.box(size, [x, y + size[1] / 2, z], colour, yaw);
  const along = size[0] > size[2] ? 0 : 2;
  for (const u of [-0.3, 0.3]) {
    const strap: [number, number, number] = [size[0] + 0.01, size[1] + 0.01, size[2] + 0.01];
    strap[along] = 0.035;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const [lx, lz] = along === 0 ? [u * size[0], 0] : [0, u * size[2]];
    b.box(strap, [x + lx * c + lz * s, y + size[1] / 2, z - lx * s + lz * c], W.woodDark, yaw);
  }
  b.box(
    [along ? 0.03 : 0.14, 0.03, along ? 0.14 : 0.03],
    [x, y + size[1] + 0.02, z],
    W.woodDark,
    yaw
  );
}

function fern(b: HallParts, x: number, y: number, z: number, size: number, seed: number) {
  b.turned(
    [
      [0.55 * size, 0],
      [0.68 * size, 0.55 * size],
      [0.74 * size, 0.62 * size],
      [0.6 * size, 0.6 * size],
    ],
    [x, y, z],
    seed % 2 ? '#a5553a' : W.brass,
    12
  );
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + seed;
    const reach = size * (1.1 + 0.9 * chance(i + seed * 13));
    const rise = size * (0.7 + 1.1 * chance(i * 7 + seed));
    const blade = new THREE.BufferGeometry();
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const wide = size * 0.24;
    const points = [0, 0.4, 0.75, 1].flatMap((u) => {
      const r = u * reach;
      const h = size * 0.6 + rise * Math.sin(u * 2.3);
      const w = wide * Math.sin(Math.min(1, 0.25 + u) * Math.PI) + 0.002;
      return [
        [x + cx * r - cz * w, y + h, z + cz * r + cx * w],
        [x + cx * r + cz * w, y + h, z + cz * r - cx * w],
      ];
    });
    blade.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    blade.setIndex(
      [0, 2, 4].flatMap((k) => [
        k,
        k + 1,
        k + 2,
        k + 1,
        k + 3,
        k + 2,
        k,
        k + 2,
        k + 1,
        k + 1,
        k + 2,
        k + 3,
      ])
    );
    // Both faces share their corners, so the leaf is lit from above.
    blade.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        points.flatMap(() => [0, 1, 0]),
        3
      )
    );
    b.add(blade, i % 3 ? W.leaf : '#5b9447');
  }
}

/** A round-headed opening in a board, standing in x and y. */
function archedBoard(
  b: HallParts,
  minX: number,
  maxX: number,
  y0: number,
  y1: number,
  arch: { x: number; half: number; sill: number; spring: number; rise: number },
  z: number,
  thick: number,
  colour: string
) {
  const shape = new THREE.Shape();
  shape.moveTo(minX, y0);
  shape.lineTo(maxX, y0);
  shape.lineTo(maxX, y1);
  shape.lineTo(minX, y1);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(arch.x - arch.half, arch.sill);
  hole.lineTo(arch.x - arch.half, arch.spring);
  hole.absellipse(arch.x, arch.spring, arch.half, arch.rise, Math.PI, 0, true);
  hole.lineTo(arch.x + arch.half, arch.sill);
  hole.closePath();
  shape.holes.push(hole);
  b.add(
    new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: false,
      curveSegments: 18,
    }).translate(0, 0, z),
    colour
  );
}

/** endPeople: whoever is served stands an arm's length from the grille and its counter. */
const FRAMED = artOn('endPeople');
/** Change in a turned wooden dish: coins lie flat, some on others. */
function change(b: HallParts, [x, y, z]: readonly [number, number, number]) {
  b.turned(
    [
      [0, 0.004],
      [0.068, 0.004],
      [0.077, 0.015],
      [0.087, 0.016],
      [0.092, 0.012],
      [0.084, 0],
    ],
    [x, y, z],
    W.oak,
    20
  );
  for (const [dx, dz, layer, r, colour] of [
    [-0.03, 0.012, 0, 0.0155, W.brass],
    [-0.027, 0.01, 1, 0.0155, W.brass],
    [-0.031, 0.013, 2, 0.0155, W.brass],
    [0.012, 0.026, 0, 0.013, '#8d5230'],
    [0.004, -0.024, 0, 0.0165, '#bdbab0'],
    [0.006, -0.021, 1, 0.0165, '#bdbab0'],
    [0.036, 0.0, 0, 0.0145, '#bdbab0'],
    [0.034, -0.031, 0, 0.012, '#8d5230'],
  ] as const)
    b.cylinder(r, r, 0.0032, [x + dx, y + 0.0058 + layer * 0.0034, z + dz], colour, 14);
}

function ticketOffice(b: HallParts, glass: RailwayGeometry) {
  const { minX, maxX, minZ, maxZ, height, window: win } = TICKET_OFFICE;
  const front = maxZ;
  const top = F + height;
  const ledge = F + 1.06;
  // Panelled base, front and side.
  b.slab([minX, F, front - 0.08], [maxX, ledge, front - 0.02], W.wood);
  b.slab([minX, F, minZ], [minX + 0.06, ledge, front], W.wood);
  b.slab([minX - 0.03, F, front - 0.02], [maxX, F + 0.16, front + 0.02], W.woodDark);
  b.slab([minX - 0.03, F, minZ], [minX, F + 0.16, front + 0.02], W.woodDark);
  const panel = (mid: number, wide: number, side: boolean, y: number, high: number) => {
    const at = (proud: number): [number, number, number] =>
      side ? [minX - proud / 2, y, mid] : [mid, y, front - 0.02 + proud / 2];
    const size = (proud: number, w: number, h: number): [number, number, number] =>
      side ? [proud, h, w] : [w, h, proud];
    b.rolled(size(0.02, wide, high), at(0.02), W.greenDeep, 0.008);
    b.rolled(size(0.036, wide - 0.11, high - 0.11), at(0.036), W.green, 0.012);
  };
  const cells = 5;
  const pitch = (maxX - minX) / cells;
  for (let i = 0; i < cells; i++)
    panel(minX + (i + 0.5) * pitch, pitch - 0.12, false, F + 0.6, 0.74);
  for (const z of [54.65, 53.95]) panel(z, 0.56, true, F + 0.6, 0.74);
  // Upper front: a solid arched board round the ticket window, glazed lights beside it.
  const boardMin = win.x - 0.82;
  const boardMax = win.x + 0.82;
  const frieze = F + 2.18;
  archedBoard(
    b,
    boardMin,
    boardMax,
    ledge,
    frieze,
    { x: win.x, half: win.half, sill: ledge + 0.001, spring: F + 1.66, rise: 0.4 },
    front - 0.08,
    0.07,
    W.wood
  );
  // A brass bead round the arch.
  const bead = new THREE.CatmullRomCurve3(
    Array.from({ length: 19 }, (_, i) => {
      const a = Math.PI - (i / 18) * Math.PI;
      return new THREE.Vector3(
        win.x + (win.half + 0.03) * Math.cos(a),
        F + 1.66 + 0.43 * Math.sin(a),
        front
      );
    })
  );
  b.add(new THREE.TubeGeometry(bead, 28, 0.016, 6), W.brass);
  for (const s of [-1, 1])
    b.cylinder(0.016, 0.016, 0.6, [win.x + s * (win.half + 0.03), F + 1.36, front], W.brass, 8);
  // The grille: open at the counter, where the tickets and the change go.
  for (let i = -5; i <= 5; i++) {
    const u = i / 6;
    const head = F + 1.66 + 0.4 * Math.sqrt(1 - u * u);
    const foot = F + (Math.abs(i) < 3 || (FRAMED && Math.abs(i) === 3) ? 1.42 : 1.08);
    b.cylinder(
      0.0075,
      0.0075,
      head - foot,
      [win.x + u * win.half, (head + foot) / 2, front - 0.045],
      W.brass,
      6
    );
  }
  for (const [y, half] of [
    [F + 1.42, 0.3],
    [F + 1.68, win.half],
  ])
    b.cylinder(0.009, 0.009, half * 2, [win.x, y, front - 0.045], W.brass, 6, 'x');
  if (FRAMED) {
    // The opening has a stouter frame, and the short bars stand on a rail along the counter.
    const [z, sill] = [front - 0.045, ledge + 0.02];
    for (const s of [-1, 1]) {
      const [frame, end] = [win.x + s * 0.3, win.x + s * win.half];
      b.cylinder(0.012, 0.012, 0.36, [frame, F + 1.25, z], W.brass, 8);
      b.cylinder(0.021, 0.024, 0.014, [frame, sill + 0.007, z], W.brass, 10);
      b.ball(0.019, [frame, F + 1.42, z], W.brass, [1, 1, 1], 10);
      b.cylinder(0.009, 0.009, 0.3, [(frame + end) / 2, sill + 0.012, z], W.brass, 6, 'x');
    }
    b.cylinder(0.012, 0.012, 0.6, [win.x, F + 1.42, z], W.brass, 8, 'x');
  }
  const side = (from: number, to: number) => {
    const n = Math.max(1, Math.round((to - from) / 0.62));
    for (let i = 0; i <= n; i++) {
      const x = from + ((to - from) * i) / n;
      b.slab([x - 0.035, ledge, front - 0.08], [x + 0.035, frieze, front - 0.01], W.wood);
    }
    for (const y of [ledge + 0.03, F + 1.72, frieze - 0.03])
      b.slab([from, y - 0.03, front - 0.075], [to, y + 0.03, front - 0.015], W.wood);
    glass.span([from, ledge, front - 0.05], [to, frieze, front - 0.04], '#ffffff');
  };
  side(minX + 0.04, boardMin);
  side(boardMax, maxX - 0.03);
  // The side toward the hall: a glazed screen with its door.
  for (const z of [minZ + 0.04, 53.55, 54.35, front - 0.045])
    b.slab([minX, ledge, z - 0.04], [minX + 0.06, frieze, z + 0.04], W.wood);
  b.slab([minX, F, 52.85 - 0.02], [minX + 0.065, frieze, 53.55], W.green);
  b.ball(0.032, [minX - 0.05, F + 1.0, 53.45], W.brass, [1, 1, 1], 10);
  b.slab([minX, F + 1.7, 53.55], [minX + 0.05, F + 1.75, front], W.wood);
  glass.span([minX + 0.025, ledge, 53.55], [minX + 0.035, frieze, front - 0.06], '#ffffff');
  b.slab([minX, F, minZ], [minX + 0.06, frieze, 52.85], W.wood);
  // The counter ledge and the frieze over all of it, for the lettering.
  b.slab([minX - 0.05, ledge - 0.02, front - 0.3], [maxX, ledge + 0.02, front + 0.24], W.wood, 0.4);
  b.slab(
    [minX - 0.05, ledge - 0.03, front + 0.225],
    [maxX, ledge + 0.025, front + 0.25],
    W.brass,
    0.6
  );
  b.slab([minX - 0.02, frieze, front - 0.1], [maxX, top - 0.1, front + 0.02], W.green, 0.5);
  b.slab([minX - 0.02, frieze, minZ], [minX + 0.08, top - 0.1, front + 0.02], W.green, 0.5);
  for (const [y, h, proud, colour] of [
    [frieze - 0.02, 0.035, 0.04, W.brass],
    [top - 0.13, 0.03, 0.05, W.brass],
    [top - 0.1, 0.05, 0.08, W.wood],
    [top - 0.05, 0.05, 0.13, W.wood],
  ] as const) {
    b.slab([minX - 0.02 - proud, y, front - 0.1], [maxX, y + h, front + 0.02 + proud], colour);
    b.slab([minX - 0.02 - proud, y, minZ], [minX + 0.08, y + h, front + 0.02 + proud], colour);
  }
  // Behind the window: the ticket rack, the ledger, the dating press, a lamp.
  const rackZ = minZ + 0.02;
  b.slab([145.9, F + 0.95, rackZ], [148.5, F + 2.25, rackZ + 0.05], W.woodDark);
  const stock = ['#d9543c', '#e8c15a', '#4c8f7a', '#efe6cf', '#5b7fb0', '#d98a3e'];
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 6; j++) {
      const [x, y] = [146.02 + i * 0.196, F + 1.06 + j * 0.198];
      b.slab([x - 0.092, y - 0.022, rackZ + 0.05], [x + 0.092, y - 0.006, rackZ + 0.17], W.oak, 1);
      const fill = 0.05 + 0.09 * chance(i * 7 + j * 3);
      b.box(
        [0.11, fill, 0.05],
        [x, y - 0.006 + fill / 2, rackZ + 0.105],
        stock[(i * 5 + j * 2 + (i >> 2)) % stock.length]
      );
    }
  b.slab([145.9, F + 0.86, rackZ], [148.6, F + 0.93, minZ + 0.42], W.wood);
  b.box([0.34, 0.03, 0.24], [146.35, ledge + 0.035, front - 0.17], W.paper, 0.2);
  b.box([0.36, 0.02, 0.26], [146.35, ledge + 0.018, front - 0.17], W.leather, 0.2);
  b.box([0.1, 0.14, 0.16], [147.75, ledge + 0.09, front - 0.18], W.iron);
  b.cylinder(0.05, 0.05, 0.05, [147.75, ledge + 0.2, front - 0.18], W.brass, 12);
  if (FRAMED) change(b, [147.05, ledge + 0.02, front + 0.07]);
  else
    for (let i = 0; i < 4; i++)
      b.cylinder(
        0.014,
        0.014,
        0.02 + i * 0.012,
        [146.98 + i * 0.045, ledge + 0.03 + i * 0.006, front + 0.05],
        W.brass,
        10
      );
}

function stove(b: HallParts) {
  const { x, z, half } = HALL_STOVE;
  b.slab([x - half, F, z - half], [x + half, F + 0.045, z + half], W.tileRed, 0.3);
  b.slab(
    [x - half - 0.03, F, z - half - 0.03],
    [x + half + 0.03, F + 0.03, z + half + 0.03],
    W.tileBlack,
    0.3
  );
  const y = F + 0.045;
  for (const [dx, dz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [-0.17, 0.17],
    [0.17, 0.17],
  ])
    b.beam([x + dx * 1.25, y, z + dz * 1.25], [x + dx, y + 0.2, z + dz], 0.045, W.iron);
  b.turned(
    [
      [0.17, 0.17],
      [0.26, 0.2],
      [0.24, 0.26],
      [0.29, 0.42],
      [0.295, 0.55],
      [0.25, 0.72],
      [0.19, 0.84],
      [0.23, 0.88],
      [0.235, 0.92],
      [0.2, 0.95],
      [0, 0.96],
    ],
    [x, y, z],
    W.iron,
    24
  );
  for (const [r, h] of [
    [0.263, 0.2],
    [0.305, 0.5],
    [0.238, 0.9],
  ])
    b.add(
      new THREE.TorusGeometry(r, 0.011, 6, 28).rotateX(Math.PI / 2).translate(x, y + h, z),
      W.brass
    );
  // The fire door looks up the hall to the way in, its mica lit from behind.
  b.box([0.24, 0.22, 0.05], [x, y + 0.5, z - 0.285], W.iron);
  b.fire = 0.11;
  for (let i = 0; i < 4; i++)
    b.box([0.036, 0.13, 0.012], [x - 0.07 + i * 0.047, y + 0.51, z - 0.313], W.ember);
  b.box([0.17, 0.03, 0.012], [x, y + 0.31, z - 0.287], W.ember);
  b.fire = 0;
  b.cylinder(0.014, 0.014, 0.09, [x + 0.14, y + 0.5, z - 0.32], W.brass, 8);
  b.cylinder(0.085, 0.085, C - y - 0.93, [x, (C + y + 0.93) / 2, z], W.iron, 16);
  for (const h of [1.5, 2.55, C - y - 0.06])
    b.cylinder(0.1, 0.1, 0.05, [x, y + h, z], h > 3 ? W.brass : W.iron, 16);
  // A kettle keeping warm.
  b.turned(
    [
      [0.1, 0],
      [0.115, 0.03],
      [0.09, 0.12],
      [0.03, 0.145],
      [0, 0.17],
    ],
    [x + 0.1, y + 0.955, z + 0.03],
    W.brass,
    16
  );
  b.beam([x + 0.19, y + 1.0, z + 0.03], [x + 0.27, y + 1.09, z + 0.03], 0.02, W.brass);
  b.add(
    new THREE.TorusGeometry(0.075, 0.008, 6, 14, Math.PI).translate(x + 0.1, y + 1.07, z + 0.03),
    W.woodDark
  );
  // Rail and coal scuttle.
  for (const h of [0.22, 0.52])
    for (const s of [-1, 1]) {
      const e = half - 0.02;
      b.cylinder(0.012, 0.012, e * 2, [x, y + h, z + s * e], W.brass, 6, 'x');
      b.cylinder(0.012, 0.012, e * 2, [x + s * e, y + h, z], W.brass, 6, 'z');
    }
  for (const dx of [-1, 1])
    for (const dz of [-1, 1])
      b.cylinder(
        0.016,
        0.02,
        0.56,
        [x + dx * (half - 0.02), y + 0.28, z + dz * (half - 0.02)],
        W.brass,
        8
      );
  b.turned(
    [
      [0.1, 0],
      [0.13, 0.05],
      [0.16, 0.25],
      [0.14, 0.24],
      [0.1, 0.17],
      [0, 0.2],
    ],
    [x + half + 0.17, F + 0.012, z + 0.2],
    '#a9682f',
    14
  );
  for (let i = 0; i < 6; i++)
    b.round(
      [x + half + 0.17 + 0.07 * Math.cos(i * 1.7), F + 0.22, z + 0.2 + 0.07 * Math.sin(i * 1.7)],
      [0.04, 0.035, 0.04],
      '#1c1c1e'
    );
}

function teaCounter(b: HallParts, glass: RailwayGeometry) {
  const { minX, maxX, minZ, maxZ, backZ } = TEA_COUNTER;
  const top = F + 1.0;
  const length = maxX - minX;
  b.slab([minX, F + 0.1, minZ + 0.06], [maxX, top, maxZ], W.greenDeep);
  b.slab([minX, F, minZ + 0.12], [maxX, F + 0.1, maxZ], W.woodDark);
  const bays = 7;
  for (let i = 0; i < bays; i++) {
    const x = minX + ((i + 0.5) * length) / bays;
    b.rolled([length / bays - 0.1, 0.7, 0.03], [x, F + 0.56, minZ + 0.05], W.green, 0.012);
    b.rolled([length / bays - 0.26, 0.52, 0.045], [x, F + 0.56, minZ + 0.045], '#27694e', 0.014);
    b.cylinder(0.024, 0.024, 0.84, [x - length / bays / 2, F + 0.54, minZ + 0.035], W.oak, 10);
  }
  b.slab([minX - 0.04, top, minZ - 0.06], [maxX + 0.04, top + 0.035, maxZ + 0.04], '#e6dcc8', 0.35);
  b.slab(
    [minX - 0.05, top - 0.03, minZ - 0.07],
    [maxX + 0.05, top + 0.005, maxZ + 0.03],
    W.wood,
    0.5
  );
  b.cylinder(0.02, 0.02, length, [(minX + maxX) / 2, F + 0.17, minZ - 0.08], W.brass, 10, 'x');
  for (let i = 0; i <= 4; i++)
    b.cylinder(
      0.012,
      0.012,
      0.13,
      [minX + 0.1 + (i * (length - 0.2)) / 4, F + 0.17, minZ - 0.01],
      W.brass,
      6,
      'z'
    );
  const on = top + 0.035;
  const z = (minZ + maxZ) / 2;
  // Two domed cake stands and a tray of scones.
  for (const [x, kind] of [
    [142.85, 0],
    [143.4, 1],
  ] as const) {
    b.turned(
      [
        [0.09, 0],
        [0.02, 0.03],
        [0.02, 0.11],
        [0.17, 0.13],
        [0.17, 0.14],
        [0, 0.14],
      ],
      [x, on, z],
      W.china,
      20
    );
    if (kind === 0) {
      b.cylinder(0.12, 0.12, 0.05, [x, on + 0.165, z], '#d9a35c', 20);
      b.cylinder(0.122, 0.122, 0.012, [x, on + 0.193, z], W.fire, 20);
      b.cylinder(0.12, 0.12, 0.05, [x, on + 0.222, z], '#e3b26c', 20);
      b.cylinder(0.115, 0.118, 0.008, [x, on + 0.25, z], '#fffaf0', 20);
    } else
      for (let i = 0; i < 9; i++) {
        const [a, r, up] = i < 6 ? [i, 0.095, 0] : [i * 2.1, 0.04, 0.05];
        b.ball(
          0.042,
          [x + r * Math.cos(a * 1.05), on + 0.17 + up, z + r * Math.sin(a * 1.05)],
          '#b9752f',
          [1, 0.72, 1],
          10
        );
      }
    glass.add(
      new THREE.SphereGeometry(0.155, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 1.15, 1)
        .translate(x, on + 0.142, z),
      '#ffffff'
    );
    b.ball(0.018, [x, on + 0.34, z], W.brass, [1, 1, 1], 8);
  }
  b.slab([143.85, on, z - 0.2], [144.35, on + 0.02, z + 0.2], W.brass, 1);
  for (let i = 0; i < 12; i++)
    b.cylinder(
      0.045,
      0.05,
      0.05,
      [143.92 + (i % 4) * 0.12, on + 0.045, z - 0.13 + Math.floor(i / 4) * 0.13],
      i % 5 ? '#cf9148' : '#b87634',
      10
    );
  // Cups, a till, a bell.
  for (let i = 0; i < 6; i++)
    cup(b, 145.0 + (i % 3) * 0.17, on, z - 0.1 + Math.floor(i / 3) * 0.18);
  b.rolled([0.42, 0.24, 0.38], [146.6, on + 0.12, z + 0.03], W.woodDark, 0.02);
  b.box([0.36, 0.16, 0.05], [146.6, on + 0.32, z + 0.1], W.brass);
  for (let i = 0; i < 12; i++)
    b.cylinder(
      0.014,
      0.014,
      0.02,
      [146.46 + (i % 4) * 0.09, on + 0.25, z - 0.1 + Math.floor(i / 4) * 0.06],
      i % 3 ? W.china : W.fire,
      8
    );
  b.turned(
    [
      [0.05, 0],
      [0.05, 0.01],
      [0.035, 0.035],
      [0, 0.045],
    ],
    [147.1, on, z - 0.12],
    W.brass,
    14
  );
  // The back counter under the south windows: the urn, teapots, stacked cups.
  const back = F + 0.92;
  b.slab([minX - 1.05, F, backZ], [maxX + 1.35, back, booking.maxZ], W.greenDeep);
  b.slab(
    [minX - 1.08, back, backZ - 0.03],
    [maxX + 1.38, back + 0.035, booking.maxZ],
    W.wood,
    0.45
  );
  for (let i = 0; i < 11; i++)
    b.rolled([0.55, 0.62, 0.025], [minX - 0.72 + i * 0.66, F + 0.5, backZ - 0.004], W.green, 0.01);
  const shelf = back + 0.035;
  const uz = backZ + 0.2;
  for (const ux of [144.1, 145.75]) {
    b.turned(
      [
        [0.15, 0],
        [0.15, 0.03],
        [0.11, 0.06],
        [0.155, 0.12],
        [0.165, 0.42],
        [0.14, 0.5],
        [0.05, 0.55],
        [0.03, 0.6],
        [0.045, 0.63],
        [0, 0.66],
      ],
      [ux, shelf, uz],
      ux < 145 ? W.brass : '#c9ced0',
      24
    );
    b.cylinder(0.014, 0.014, 0.11, [ux, shelf + 0.16, uz - 0.2], W.brass, 8, 'z');
    b.cylinder(0.02, 0.012, 0.05, [ux, shelf + 0.13, uz - 0.24], W.brass, 8);
    for (const s of [-1, 1])
      b.add(
        new THREE.TorusGeometry(0.04, 0.01, 6, 12).translate(ux + s * 0.19, shelf + 0.36, uz),
        W.woodDark
      );
  }
  for (let i = 0; i < 3; i++) {
    const x = 144.55 + i * 0.34;
    b.ball(0.085, [x, shelf + 0.08, uz], ['#7a3b1f', W.china, '#2f5f7c'][i], [1, 0.86, 1], 14);
    b.beam(
      [x + 0.06, shelf + 0.07, uz],
      [x + 0.15, shelf + 0.13, uz],
      0.022,
      ['#7a3b1f', W.china, '#2f5f7c'][i]
    );
    b.ball(0.016, [x, shelf + 0.165, uz], W.brass, [1, 1, 1], 8);
  }
  // Dressers either side of the windows, plates and tins to the picture rail.
  for (const [x0, x1] of [
    [booking.minX + 0.02, 142.9],
    [147.0, booking.maxX - 0.02],
  ]) {
    for (const x of [x0, x1])
      b.slab([x - 0.02, shelf, backZ + 0.12], [x + 0.02, C - 0.5, booking.maxZ], W.wood);
    b.slab([x0 - 0.03, C - 0.5, backZ + 0.08], [x1 + 0.03, C - 0.4, booking.maxZ], W.wood);
    b.slab([x0, shelf, booking.maxZ - 0.03], [x1, C - 0.5, booking.maxZ - 0.01], W.green);
    for (let row = 0; row < 5; row++) {
      const y = shelf + 0.42 + row * 0.42;
      if (y > C - 0.75) continue;
      b.slab([x0, y - 0.025, backZ + 0.14], [x1, y, booking.maxZ], W.oak);
      const n = Math.floor((x1 - x0) / 0.25);
      for (let i = 0; i < n; i++) {
        const x = x0 + 0.16 + i * 0.25;
        const pick = (i * 3 + row * 5) % 7;
        if (row % 2 === 0)
          b.add(
            new THREE.CylinderGeometry(0.11, 0.08, 0.014, 18)
              .rotateX(-Math.PI / 2 + 0.16)
              .translate(x, y + 0.11, booking.maxZ - 0.07),
            pick % 3 ? W.china : '#86a8c4'
          );
        else {
          const h = 0.16 + 0.1 * chance(i + row * 11);
          const colour = [
            '#8c2f24',
            '#c08a2c',
            '#2d6150',
            '#33506e',
            '#a5552c',
            '#cfc09a',
            '#6c2f4a',
          ][pick];
          b.cylinder(0.075, 0.075, h, [x, y + h / 2, booking.maxZ - 0.13], colour, 12);
          b.cylinder(0.078, 0.078, 0.02, [x, y + h + 0.01, booking.maxZ - 0.13], W.brass, 12);
          b.cylinder(0.077, 0.077, h * 0.4, [x, y + h * 0.5, booking.maxZ - 0.13], W.paper, 12);
        }
      }
    }
  }
  // The board that names it, on two rods from the ceiling.
  b.slab([143.55, 4.42, 65.93], [146.15, 4.82, 65.99], W.green, 0.6);
  for (const y of [4.42, 4.79]) b.slab([143.5, y, 65.91], [146.2, y + 0.035, 66.01], W.brass, 0.6);
  for (const x of [143.8, 145.9])
    b.cylinder(0.009, 0.009, C - 4.82, [x, (C + 4.82) / 2, 65.96], W.brass, 6);
}

function clockFace(b: HallParts, x: number, y: number, z: number, radius: number, side: 1 | -1) {
  b.glow = 0.16;
  b.cylinder(radius, radius, 0.012, [x, y, z], W.creamPale, 32, 'z');
  b.glow = 0;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const long = i % 3 ? 0.1 : 0.17;
    b.add(
      new THREE.BoxGeometry(radius * 0.055, radius * long, 0.004)
        .translate(0, radius * (0.9 - long / 2), 0)
        .rotateZ(a)
        .translate(x, y, z + side * 0.009),
      '#17191a'
    );
  }
}

function hangingClock(b: HallParts) {
  const { x, y, z, radius } = HALL_CLOCK;
  b.cylinder(radius + 0.05, radius + 0.05, 0.17, [x, y, z], W.green, 32, 'z');
  for (const side of [-1, 1] as const) {
    b.add(
      new THREE.TorusGeometry(radius + 0.025, 0.024, 8, 36).translate(x, y, z + side * 0.088),
      W.brass
    );
    clockFace(b, x, y, z + side * 0.083, radius, side);
  }
  for (const dx of [-0.16, 0.16])
    b.cylinder(
      0.012,
      0.012,
      C - y - radius + 0.03,
      [x + dx, (C + y + radius - 0.03) / 2, z],
      W.brass,
      8
    );
  b.slab([x - 0.26, C - 0.05, z - 0.07], [x + 0.26, C, z + 0.07], W.brass, 1);
}

/** The settle with its high panelled back, under the platform windows. */
function windowBay(b: HallParts) {
  const { front, minZ, maxZ, openMinZ, openMaxZ, openTop, seatBack, seatFront } = HALL_BAY;
  const [z0, z1] = [minZ + 0.15, maxZ - 0.15];
  const sill = 2.76;
  raiseWall(
    (min, max) => b.slab(min, max, W.cream),
    'x',
    front + 0.15,
    front + 0.2,
    [z0, z1, sill, openTop],
    HALL_OPENINGS.bay
  );
  windowTrim(b, 'west', front + 0.2, HALL_OPENINGS.bay);
  b.slab([front + 0.15, openTop, z0], [booking.minX - 0.05, openTop + 0.04, z1], W.creamPale, 0.6);
  for (const [a, c] of [
    [z0, z0 + 0.03],
    [z1 - 0.03, z1],
  ])
    b.slab([front + 0.2, F, a], [booking.minX - 0.05, openTop, c], W.cream, 0.6);
  // A broad ledge at the sill, for the ferns, on the panelled back of the seat.
  b.slab([front + 0.2, sill - 0.05, z0], [seatBack + 0.1, sill, z1], W.wood, 0.5);
  b.slab([seatBack, F, z0], [seatBack + 0.05, sill - 0.05, z1], W.green, 0.6);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
    b.rolled([0.03, 0.78, (z1 - z0) / n - 0.13], [seatBack + 0.062, F + 0.9, z], W.greenDeep, 0.01);
    b.rolled([0.045, 0.66, (z1 - z0) / n - 0.26], [seatBack + 0.066, F + 0.9, z], W.green, 0.012);
  }
  b.slab([seatBack, F, z0], [seatFront - 0.04, F + 0.38, z1], W.wood, 0.6);
  b.slab([seatBack, F + 0.38, z0], [seatFront, F + 0.42, z1], W.woodDark, 0.8);
  // Buttoned leather squabs.
  const pads = 6;
  for (let i = 0; i < pads; i++) {
    const long = (z1 - z0) / pads;
    const z = z0 + (i + 0.5) * long;
    b.rolled(
      [seatFront - seatBack - 0.09, 0.09, long - 0.02],
      [(seatBack + seatFront) / 2 + 0.03, F + 0.462, z],
      W.leather,
      0.035
    );
  }
  for (const [z, size, seed] of [
    [53.1, 0.17, 1],
    [54.6, 0.13, 2],
    [56.25, 0.19, 3],
    [57.9, 0.13, 4],
    [59.4, 0.17, 5],
  ])
    fern(b, front + 0.42, sill, z, size, seed);
  // The opening's own frame, with a shallow cornice across the top.
  for (const z of [openMinZ, openMaxZ])
    b.slab(
      [booking.minX - 0.02, F, z - 0.09],
      [booking.minX + 0.07, openTop, z + 0.09],
      W.wood,
      0.7
    );
  b.slab(
    [booking.minX - 0.02, openTop - 0.1, openMinZ - 0.09],
    [booking.minX + 0.08, openTop + 0.1, openMaxZ + 0.09],
    W.wood,
    0.7
  );
  b.slab(
    [booking.minX + 0.08, openTop + 0.06, openMinZ - 0.14],
    [booking.minX + 0.14, openTop + 0.1, openMaxZ + 0.14],
    W.brass,
    0.9
  );
}

/** The leaves' lower panels: with endStation the door's own green, which the shade darkens enough. */
const DOOR_PANEL = artOn('endStation') ? '#1c523c' : W.greenDeep;

function doorLeaves(b: HallParts, glass: RailwayGeometry) {
  const { z, half, top } = HALL_DOOR;
  const [lo, hi] = [F + 0.02, top - 0.02];
  for (const [x0, x1] of [
    [booking.minX + 0.01, booking.minX + 0.72],
    [booking.maxX - 0.72, booking.maxX - 0.01],
  ])
    for (const side of [-1, 1]) {
      const near = z + side * half;
      const far = near + side * 0.045;
      const [z0, z1] = [Math.min(near, far), Math.max(near, far)];
      const bar = (a0: number, a1: number, y0: number, y1: number, colour: string = W.green) =>
        b.slab([a0, y0, z0], [a1, y1, z1], colour, 0.6);
      bar(x0, x0 + 0.1, lo, hi);
      bar(x1 - 0.1, x1, lo, hi);
      bar(x0 + 0.1, x1 - 0.1, lo, lo + 0.2);
      bar(x0 + 0.1, x1 - 0.1, lo + 0.86, lo + 1.02);
      bar(x0 + 0.1, x1 - 0.1, hi - 0.12, hi);
      bar((x0 + x1) / 2 - 0.018, (x0 + x1) / 2 + 0.018, lo + 1.02, hi - 0.12);
      bar(x0 + 0.1, x1 - 0.1, lo + 1.5, lo + 1.535);
      b.slab([x0 + 0.1, lo + 0.2, z0 + 0.012], [x1 - 0.1, lo + 0.86, z1 - 0.012], DOOR_PANEL, 0.6);
      b.slab([x0 + 0.06, lo + 0.02, z0 - 0.004], [x1 - 0.06, lo + 0.16, z1 + 0.004], W.brass, 0.6);
      glass.span(
        [x0 + 0.1, lo + 1.02, (z0 + z1) / 2 - 0.004],
        [x1 - 0.1, hi - 0.12, (z0 + z1) / 2 + 0.004],
        '#ffffff'
      );
      const knob = x0 < 145 ? x1 - 0.05 : x0 + 0.05;
      b.slab(
        [knob - 0.012, lo + 0.95, z0 - 0.045],
        [knob + 0.012, lo + 1.35, z1 + 0.045],
        W.brass,
        1
      );
    }
  // Casings right through both walls, proud of the openings they line, and the
  // lights over the doors.
  const proud = 0.016;
  for (const [x0, x1] of [
    [140.88, booking.minX + 0.04],
    [booking.maxX - 0.04, 149.12],
  ]) {
    for (const side of [-1, 1]) {
      const [a, c] = [z + side * (half - proud), z + side * (half + 0.06)].sort((p, q) => p - q);
      b.slab([x0, F, a], [x1, HALL_DOOR.lightTop + 0.08, c], W.wood, 0.6);
    }
    b.slab(
      [x0 + 0.004, top - proud, z - half],
      [x1 - 0.004, HALL_DOOR.lightBottom + proud, z + half],
      W.wood,
      0.6
    );
    b.slab(
      [x0 + 0.004, HALL_DOOR.lightTop - proud, z - half],
      [x1 - 0.004, HALL_DOOR.lightTop + 0.076, z + half],
      W.wood,
      0.6
    );
    b.slab([x0 + 0.02, F, z - half], [x1 - 0.02, F + 0.014, z + half], W.brass, 0.5);
  }
  glass.span(
    [149.02, HALL_DOOR.lightBottom, z - 0.65],
    [149.03, HALL_DOOR.lightTop, z + 0.65],
    '#ffffff'
  );
  // Coir mats in brass frames, inside each door.
  for (const x of [booking.minX + 1.3, booking.maxX - 1.3]) {
    b.slab([x - 0.42, F + 0.008, z - 0.62], [x + 0.42, F + 0.017, z + 0.62], W.brass, 1);
    b.slab([x - 0.4, F + 0.01, z - 0.6], [x + 0.4, F + 0.02, z + 0.6], '#8a6a3f', 0.4);
  }
}

function weighingMachine(b: HallParts) {
  const { x, z } = WEIGHING_MACHINE;
  b.rolled([0.5, 0.1, 0.5], [x, F + 0.06, z], W.iron, 0.02);
  b.rolled([0.42, 0.012, 0.42], [x, F + 0.116, z + 0.02], W.brass, 0.005);
  b.rolled([0.24, 1.0, 0.18], [x, F + 0.6, z - 0.14], W.fire, 0.03);
  b.cylinder(0.2, 0.2, 0.13, [x, F + 1.28, z - 0.14], W.fire, 28, 'z');
  b.add(new THREE.TorusGeometry(0.185, 0.016, 8, 28).translate(x, F + 1.28, z - 0.074), W.brass);
  clockFace(b, x, F + 1.28, z - 0.078, 0.165, 1);
  b.beam([x, F + 1.28, z - 0.064], [x - 0.07, F + 1.38, z - 0.064], 0.012, W.fire);
  b.box([0.1, 0.05, 0.02], [x, F + 0.98, z - 0.045], W.brass);
}

function fireBuckets(b: HallParts, x: number, y: number, z: number, count: number) {
  b.slab([x - 0.04, y + 0.3, z], [x + count * 0.34 - 0.1, y + 0.36, z + 0.035], W.wood, 1);
  for (let i = 0; i < count; i++) {
    const at = x + 0.12 + i * 0.34;
    b.turned(
      [
        [0.075, 0],
        [0.115, 0.22],
        [0.12, 0.23],
        [0.108, 0.22],
        [0, 0.2],
      ],
      [at, y, z + 0.15],
      W.fire,
      16
    );
    b.add(
      new THREE.TorusGeometry(0.112, 0.006, 5, 14, Math.PI).translate(at, y + 0.22, z + 0.15),
      W.iron
    );
  }
}

// ---------------------------------------------------------------------------
// The other rooms
// ---------------------------------------------------------------------------

function waitingRoom(b: HallParts, glass: RailwayGeometry) {
  const { minX, maxX, minZ, maxZ } = WAITING_HEARTH;
  const mid = (minX + maxX) / 2;
  // Chimney breast with a tiled fireplace.
  b.slab([minX, F + 1.25, minZ], [maxX, C, maxZ - 0.1], W.cream);
  for (const [a, c] of [
    [minX, mid - 0.42],
    [mid + 0.42, maxX],
  ])
    b.slab([a, F, minZ], [c, F + 1.25, maxZ - 0.1], W.green, 0.4);
  b.slab([mid - 0.42, F + 0.82, minZ], [mid + 0.42, F + 1.25, maxZ - 0.1], W.green, 0.4);
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++)
      b.rolled(
        [0.13, 0.13, 0.02],
        [mid + s * 0.5, F + 0.1 + i * 0.14, maxZ - 0.095],
        i % 2 ? '#2f7a60' : W.cream,
        0.006
      );
  b.slab([mid - 0.42, F, minZ], [mid + 0.42, F + 0.82, minZ + 0.03], '#1d1614', 0.3);
  for (const s of [-1, 1]) {
    b.slab(
      [mid + s * 0.72 - 0.09, F, maxZ - 0.12],
      [mid + s * 0.72 + 0.09, F + 1.22, maxZ - 0.02],
      W.wood,
      0.5
    );
    b.rolled([0.12, 0.84, 0.03], [mid + s * 0.72, F + 0.66, maxZ - 0.015], W.woodDark, 0.01);
  }
  b.slab([mid - 0.95, F + 1.22, minZ], [mid + 0.95, F + 1.29, maxZ + 0.08], W.wood, 0.4);
  b.slab([mid - 0.88, F + 1.12, minZ], [mid + 0.88, F + 1.22, maxZ + 0.02], W.wood, 0.4);
  b.slab([mid - 0.8, F, maxZ - 0.1], [mid + 0.8, F + 0.04, maxZ + 0.35], W.tileRed, 0.3);
  // The basket of coals.
  for (let i = 0; i < 8; i++)
    b.cylinder(0.01, 0.01, 0.2, [mid - 0.27 + i * 0.077, F + 0.24, maxZ - 0.17], W.iron, 6);
  b.slab([mid - 0.3, F + 0.13, minZ + 0.08], [mid + 0.3, F + 0.16, maxZ - 0.16], W.iron, 1);
  for (let i = 0; i < 26; i++) {
    const live = chance(i * 3.1) > 0.36;
    b.fire = live ? 0.05 + 0.09 * chance(i) : 0;
    b.round(
      [
        mid - 0.25 + 0.5 * chance(i * 5.7),
        F + 0.2 + 0.13 * chance(i * 2.3),
        minZ + 0.1 + 0.2 * chance(i * 9.1),
      ],
      [0.05, 0.042, 0.05],
      live ? W.ember : '#201c1c'
    );
  }
  // Small flames, each with a paler heart, none of them the same height.
  for (let i = 0; i < 9; i++) {
    const x = mid - 0.21 + 0.42 * chance(i * 4.3 + 2);
    const z = minZ + 0.13 + 0.12 * chance(i * 2.9);
    const h = (0.09 + 0.16 * chance(i + 40)) * (1.1 - Math.abs(x - mid) * 2.6);
    for (const [size, colour, front] of [
      [1, '#ff8f2e', 0],
      [0.55, '#ffdf86', 0.022],
    ] as const) {
      b.fire = size === 1 ? 0.13 : 0.16;
      b.turned(
        [
          [0.012 * size, 0],
          [0.036 * size, h * 0.28 * size],
          [0.022 * size, h * 0.62 * size],
          [0, h * size],
        ],
        [x, F + 0.29, z + front],
        colour,
        7
      );
    }
  }
  b.fire = 0;
  // A brass fender, irons, a mirror, vases and the small clock.
  b.cylinder(0.02, 0.02, 1.5, [mid, F + 0.16, maxZ + 0.33], W.brass, 8, 'x');
  for (const s of [-1, 1]) {
    b.cylinder(0.02, 0.02, 0.4, [mid + s * 0.75, F + 0.16, maxZ + 0.13], W.brass, 8, 'z');
    b.ball(0.035, [mid + s * 0.75, F + 0.2, maxZ + 0.33], W.brass, [1, 1, 1], 10);
  }
  b.slab([mid - 0.62, F + 1.62, maxZ - 0.1], [mid + 0.62, F + 2.62, maxZ - 0.07], W.wood, 0.5);
  b.slab([mid - 0.55, F + 1.69, maxZ - 0.07], [mid + 0.55, F + 2.55, maxZ - 0.062], '#b9c7c6', 0.3);
  // The room's light sliding across the glass.
  for (const [u, wide, colour] of [
    [-0.3, 0.16, '#dfe9e6'],
    [-0.08, 0.05, '#d3dfdc'],
  ] as const) {
    const g = new THREE.PlaneGeometry(1, 1);
    const p = g.attributes.position;
    for (let k = 0; k < 4; k++) {
      const up = p.getY(k) > 0;
      const x = mid + u + (p.getX(k) > 0 ? wide : 0) + (up ? 0.3 : 0);
      p.setXYZ(k, x, F + (up ? 2.55 : 1.69), maxZ - 0.0605);
    }
    b.add(g, colour);
  }
  b.slab([mid - 0.57, F + 1.67, maxZ - 0.075], [mid + 0.57, F + 1.69, maxZ - 0.05], W.brass, 1);
  const shelf = F + 1.29;
  const c = MANTEL_CLOCK;
  b.rolled([0.3, 0.26, 0.13], [c.x, shelf + 0.13, c.z - 0.07], W.woodDark, 0.03);
  b.add(new THREE.TorusGeometry(c.radius + 0.008, 0.01, 6, 24).translate(c.x, c.y, c.z), W.brass);
  clockFace(b, c.x, c.y, c.z - 0.005, c.radius, 1);
  for (const s of [-1, 1]) {
    b.turned(
      [
        [0.05, 0],
        [0.07, 0.08],
        [0.03, 0.18],
        [0.045, 0.22],
      ],
      [mid + s * 0.62, shelf, minZ + 0.28],
      '#2f5f7c',
      14
    );
    for (let i = 0; i < 6; i++)
      b.round(
        [
          mid + s * 0.62 + 0.06 * Math.cos(i),
          shelf + 0.28 + 0.03 * (i % 3),
          minZ + 0.28 + 0.06 * Math.sin(i),
        ],
        [0.035, 0.03, 0.035],
        i % 2 ? '#e8b83c' : '#d9543c'
      );
  }
  // A rug, the table of papers and the benches round the walls.
  b.slab([143.3, F + 0.012, 47.4], [146.7, F + 0.024, 50.9], W.leather, 0.4);
  b.slab([143.45, F + 0.013, 47.55], [146.55, F + 0.027, 50.75], '#c9a35a', 0.4);
  b.slab([143.52, F + 0.014, 47.62], [146.48, F + 0.03, 50.68], '#7a2a22', 0.4);
  b.slab([144.1, F + 0.015, 48.3], [145.9, F + 0.033, 50.0], '#28503f', 0.4);
  roundTable(b, WAITING_TABLE.x, WAITING_TABLE.z, WAITING_TABLE.radius);
  const on = F + 0.75;
  for (let i = 0; i < 4; i++)
    b.box(
      [0.3, 0.008, 0.22],
      [WAITING_TABLE.x - 0.16 + i * 0.02, on + 0.005 + i * 0.008, WAITING_TABLE.z - 0.1],
      i % 2 ? W.paper : '#d9d3c4',
      0.3 + i * 0.35
    );
  cup(b, WAITING_TABLE.x + 0.24, on, WAITING_TABLE.z + 0.16);
  fern(b, WAITING_TABLE.x + 0.12, on, WAITING_TABLE.z - 0.24, 0.085, 7);
  const [west, south] = WAITING_BENCHES;
  bench(b, [west.minX + 0.02, (west.minZ + west.maxZ) / 2], west.maxZ - west.minZ - 0.1, [1, 0]);
  bench(
    b,
    [(south.minX + south.maxX) / 2, south.maxZ - 0.02],
    south.maxX - south.minX - 0.1,
    [0, -1]
  );
  suitcase(b, 142.15, F + 0.012, 51.3, [0.24, 0.42, 0.6], '#8a5a30', 0.2);
  // Its own platform door, shut.
  const door = WAITING_DOOR;
  const [x0, x1] = [waiting.maxX + 0.05, waiting.maxX + 0.12];
  for (const s of [-1, 1]) {
    const inner = door.z + s * 0.01;
    const outer = door.z + s * door.half;
    const bar = (z0: number, z1: number, y0: number, y1: number, colour: string = W.green) =>
      b.slab([x0, y0, Math.min(z0, z1)], [x1, y1, Math.max(z0, z1)], colour, 0.6);
    bar(inner, inner + s * 0.11, F, door.top);
    bar(outer - s * 0.11, outer, F, door.top);
    bar(inner, outer, F, F + 0.95);
    bar(inner, outer, door.top - 0.12, door.top);
    bar(inner, outer, F + 1.55, F + 1.59);
    b.rolled([0.1, 0.62, 0.6], [(x0 + x1) / 2, F + 0.52, (inner + outer) / 2], DOOR_PANEL, 0.012);
    glass.span(
      [(x0 + x1) / 2, F + 0.95, Math.min(inner, outer) + 0.11],
      [(x0 + x1) / 2 + 0.008, door.top - 0.12, Math.max(inner, outer) - 0.11],
      '#ffffff'
    );
    b.ball(0.034, [x0 - 0.04, F + 1.02, inner + s * 0.055], W.brass, [1, 1, 1], 10);
    b.ball(0.034, [x1 + 0.04, F + 1.02, inner + s * 0.055], W.brass, [1, 1, 1], 10);
    const [a, e] = [outer - s * 0.016, outer + s * 0.07].sort((p, q) => p - q);
    b.slab([waiting.maxX - 0.03, F, a], [149.13, door.top + 0.1, e], W.wood, 0.7);
  }
  // ART endStation: a strip laps the leaves' meeting edges, inside and out; the room had shone between them.
  if (artOn('endStation'))
    for (const [from, to] of [
      [x0 - 0.014, x0 + 0.02],
      [x1 - 0.02, x1 + 0.014],
    ])
      b.slab([from, F + 0.012, door.z - 0.028], [to, door.top, door.z + 0.028], W.greenDeep, 0.6);
  b.slab(
    [waiting.maxX - 0.026, door.top - 0.016, door.z - door.half],
    [149.126, door.top + 0.1, door.z + door.half],
    W.wood,
    0.7
  );
}

/** Between the booking hall and the waiting room: a wide cased opening. */
function waitingArch(b: HallParts) {
  const { minX, maxX, top } = WAITING_ARCH;
  const opening: HallOpening[] = [{ a0: minX, a1: maxX, y0: F, y1: top }];
  linedWall(b, 'south', waiting.maxZ, waiting.minX, waiting.maxX, opening);
  linedWall(b, 'north', booking.minZ, booking.minX, booking.maxX, opening);
  for (const x of [minX, maxX]) b.slab([x - 0.06, F, 51.86], [x + 0.06, top, 52.14], W.wood, 0.6);
  b.slab([minX - 0.12, top, 51.84], [maxX + 0.12, top + 0.14, 52.16], W.wood, 0.6);
  // A pediment board for the lettering.
  b.slab([minX - 0.05, top + 0.16, 52.1], [maxX + 0.05, top + 0.5, 52.16], W.green, 0.5);
  for (const y of [top + 0.14, top + 0.49])
    b.slab([minX - 0.09, y, 52.1], [maxX + 0.09, y + 0.03, 52.18], W.brass, 0.7);
  // The curtain drawn back each side.
  b.cylinder(0.018, 0.018, maxX - minX, [(minX + maxX) / 2, top - 0.08, 51.95], W.brass, 8, 'x');
}

/** Only ever seen through its windows. */
function stationMastersOffice(b: HallParts) {
  b.slab([office.minX, F, office.minZ], [office.maxX, F + 0.012, office.maxZ], W.oak, 0.6);
  // A roll-top desk under the lamp, a tall case of ledgers, a map of the line.
  b.slab([144.1, F, 43.6], [145.9, F + 0.76, 44.4], W.wood);
  b.slab([144.05, F + 0.76, 43.55], [145.95, F + 0.8, 44.45], W.leather, 0.4);
  b.slab([144.1, F + 0.8, 43.55], [145.9, F + 1.2, 43.75], W.wood);
  b.slab([146.6, F, office.minZ], [148.5, C - 0.7, office.minZ + 0.34], W.woodDark);
  for (let row = 0; row < 7; row++)
    for (let i = 0; i < 20; i++)
      b.box(
        [0.07, 0.24 + 0.08 * chance(i + row * 23), 0.22],
        [146.71 + i * 0.089, F + 0.3 + row * 0.42, office.minZ + 0.26],
        ['#7a2a22', '#28503f', '#2c4763', '#a8782f', '#5a3a22'][(i * 3 + row) % 5]
      );
  b.slab([142.2, F + 1.5, office.minZ], [144.4, F + 3.0, office.minZ + 0.05], W.wood);
  b.slab(
    [142.28, F + 1.58, office.minZ + 0.05],
    [144.32, F + 2.92, office.minZ + 0.06],
    '#dfe3c6',
    0.4
  );
  const route = new THREE.CatmullRomCurve3(
    [
      [142.45, F + 2.75],
      [142.9, F + 2.45],
      [143.4, F + 2.3],
      [143.7, F + 1.95],
      [144.15, F + 1.7],
    ].map(([x, y]) => new THREE.Vector3(x, y, office.minZ + 0.066))
  );
  b.add(new THREE.TubeGeometry(route, 24, 0.012, 5), W.fire);
  const river = new THREE.CatmullRomCurve3(
    [
      [142.4, F + 1.75],
      [142.9, F + 1.95],
      [143.3, F + 1.85],
      [144.2, F + 2.5],
    ].map(([x, y]) => new THREE.Vector3(x, y, office.minZ + 0.064))
  );
  b.add(new THREE.TubeGeometry(river, 24, 0.02, 5), '#6f9fbf');
  for (const u of [0, 0.3, 0.62, 1])
    b.ball(
      0.035,
      route.getPoint(u).toArray() as [number, number, number],
      W.woodDark,
      [1, 1, 0.4],
      10
    );
}

/** The brick wing's sashes: papered walls, drawn-back curtains, something on the sill. */
function wingRecesses(b: HallParts) {
  const { half, bottom, top, depth } = WING_SASH;
  const papers = ['#d8c49a', '#a9bfa6', '#d9b8a0', '#c7cdb4', '#dfcf9f'];
  WING_SASHES.forEach(({ side, at }, i) => {
    const from = b.parts.length;
    // Built looking out along +z from the origin, then turned to its wall.
    const wide = half + 0.1;
    const back = -0.2 - depth;
    b.slab([-wide, bottom - 0.08, back], [wide, top + 0.08, back + 0.02], papers[i], 0.25);
    for (const s of [-1, 1]) {
      b.slab(
        [Math.min(s * wide, s * (wide - 0.02)), bottom - 0.08, back],
        [Math.max(s * wide, s * (wide - 0.02)), top + 0.08, -0.2],
        papers[i],
        0.25
      );
      for (let k = 0; k < 4; k++) {
        const x = s * (half - 0.02 - k * 0.055);
        b.cylinder(
          0.03,
          0.036,
          top - bottom + 0.02,
          [x, (top + bottom) / 2, -0.26 - 0.02 * (k % 2)],
          i % 2 ? '#7a2a22' : '#28503f',
          8
        );
      }
    }
    b.slab([-wide, bottom - 0.1, back], [wide, bottom - 0.03, -0.18], W.creamPale, 0.3);
    b.slab([-wide, top + 0.03, back], [wide, top + 0.08, -0.2], W.cream, 0.3);
    if (i % 2 === 0) {
      b.turned(
        [
          [0.07, 0],
          [0.08, 0.02],
          [0.03, 0.06],
          [0.05, 0.16],
          [0.02, 0.22],
        ],
        [0.08, bottom - 0.03, -0.42],
        W.brass,
        14
      );
      b.glow = 0.6;
      b.turned(
        [
          [0.13, 0],
          [0.075, 0.17],
        ],
        [0.08, bottom + 0.19, -0.42],
        '#ffe2a8',
        16
      );
      b.glow = 0;
    } else fern(b, -0.05, bottom - 0.03, -0.42, 0.12, i + 3);
    const turn = new THREE.Matrix4();
    if (side === 'street') turn.makeRotationY(-Math.PI / 2).setPosition(140.9, 0, at);
    else if (side === 'platform') turn.makeRotationY(Math.PI / 2).setPosition(149.1, 0, at);
    else turn.makeRotationY(Math.PI).setPosition(at, 0, 32);
    for (const part of b.parts.slice(from)) part.applyMatrix4(turn);
  });
}

// ---------------------------------------------------------------------------

/** All of it. Extra panes (doors, booth, cake domes) go into `glass`. */
export function buildHallFittings(glass: RailwayGeometry): THREE.BufferGeometry {
  const b = new HallParts();
  const boothFloor = { ...booking };
  tiledFloor(b, boothFloor.minX, boothFloor.maxX, boothFloor.minZ, boothFloor.maxZ);
  tiledFloor(b, waiting.minX, waiting.maxX, waiting.minZ, waiting.maxZ);
  // The sills between them, under the shut door, and under the lip of the window seat.
  b.slab(
    [WAITING_ARCH.minX, F - 0.01, waiting.maxZ],
    [WAITING_ARCH.maxX, F + 0.014, booking.minZ],
    W.wood,
    0.3
  );
  b.slab(
    [waiting.maxX, F - 0.01, WAITING_DOOR.z - WAITING_DOOR.half],
    [149.1, F + 0.012, WAITING_DOOR.z + WAITING_DOOR.half],
    W.brass,
    0.6
  );
  b.slab(
    [HALL_BAY.seatBack, F - 0.01, HALL_BAY.openMinZ - 0.1],
    [booking.minX, F + 0.012, HALL_BAY.openMaxZ + 0.1],
    W.tileBlack,
    0.5
  );
  for (const room of [booking, waiting, office]) {
    // A wall's lining stops where its room does.
    const within = (openings: readonly HallOpening[]) =>
      openings.filter((o) => o.a0 > room.minZ - 0.05 && o.a1 < room.maxZ + 0.05);
    const street = within(HALL_OPENINGS.street);
    const platform = within(HALL_OPENINGS.platform);
    const bay: HallOpening[] =
      room === booking
        ? [{ a0: HALL_BAY.openMinZ, a1: HALL_BAY.openMaxZ, y0: F, y1: HALL_BAY.openTop }]
        : [];
    linedWall(b, 'west', room.minX, room.minZ, room.maxZ, [...street, ...bay]);
    linedWall(b, 'east', room.maxX, room.minZ, room.maxZ, platform);
    windowTrim(b, 'west', room.minX, street);
    windowTrim(b, 'east', room.maxX, platform);
    ceiling(b, room.minX, room.maxX, room.minZ, room.maxZ, 2.6);
  }
  linedWall(b, 'south', booking.maxZ, booking.minX, booking.maxX, HALL_OPENINGS.south);
  windowTrim(b, 'south', booking.maxZ, HALL_OPENINGS.south);
  linedWall(b, 'north', waiting.minZ, waiting.minX, waiting.maxX);
  linedWall(b, 'south', office.maxZ, office.minX, office.maxX);
  linedWall(b, 'north', office.minZ, office.minX, office.maxX);
  waitingArch(b);
  for (const lamp of HALL_LAMPS) pendant(b, lamp);

  windowBay(b);
  doorLeaves(b, glass);
  ticketOffice(b, glass);
  stove(b);
  teaCounter(b, glass);
  hangingClock(b);
  weighingMachine(b);
  fireBuckets(b, 141.45, F + 1.5, 52.1, 1);

  const double = HALL_BENCH;
  const midX = (double.minX + double.maxX) / 2;
  const midZ = (double.minZ + double.maxZ) / 2;
  for (const out of [-1, 1])
    bench(b, [midX + out * 0.02, midZ], double.maxZ - double.minZ - 0.1, [out, 0]);
  bench(
    b,
    [HALL_SETTLE.maxX - 0.02, (HALL_SETTLE.minZ + HALL_SETTLE.maxZ) / 2],
    HALL_SETTLE.maxZ - HALL_SETTLE.minZ - 0.1,
    [-1, 0]
  );
  for (const [i, { x, z }] of HALL_TABLES.entries()) {
    roundTable(b, x, z, 0.36);
    bentwoodChair(b, x, z - 0.58, 0.15 - i * 0.4);
    bentwoodChair(b, x + (i ? 0.12 : -0.1), z + 0.6, Math.PI + 0.25);
    cup(b, x + 0.12, F + 0.75, z - 0.12);
    cup(b, x - 0.1, F + 0.75, z + 0.14);
    b.cylinder(0.09, 0.07, 0.012, [x + 0.02, F + 0.757, z + 0.02], W.china, 14);
    b.cylinder(0.045, 0.05, 0.045, [x + 0.02, F + 0.785, z + 0.02], '#cf9148', 10);
  }
  // What people have put down.
  suitcase(b, 144.45, F + 0.012, 59.35, [0.24, 0.46, 0.66], '#8a5a30', -0.12);
  suitcase(b, 144.42, F + 0.012, 58.9, [0.2, 0.36, 0.5], '#3b5a4c', 0.16);
  suitcase(b, 147.95, F + 0.012, 57.1, [0.5, 0.22, 0.34], '#6d3324', 0.1);
  suitcase(b, 147.95, F + 0.242, 57.1, [0.4, 0.18, 0.3], '#b28a4c', -0.12);
  b.box([0.28, 0.006, 0.36], [145.75, F + 0.47, 57.6], W.paper, 0.3);
  // An umbrella along the window seat: furled, with a cane handle.
  b.cylinder(0.026, 0.012, 0.56, [141.0, F + 0.534, 54.4], '#28344a', 8, 'z');
  b.cylinder(0.009, 0.009, 0.16, [141.0, F + 0.534, 54.76], W.wood, 6, 'z');

  waitingRoom(b, glass);
  stationMastersOffice(b);
  wingRecesses(b);
  for (const poster of HALL_POSTERS) hangPoster(b, poster);
  return lightHall(b);
}
