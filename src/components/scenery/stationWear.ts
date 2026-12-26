import * as THREE from 'three';
import {
  FRAME_BOTTOM,
  HALL_BAY,
  HALL_RUNS,
  HALL_SHELL,
  runPanels,
  WAITING_DOOR,
} from '../../constants/stationHallLayout';
import { MILL_BRICK_SHEET } from '../../textures/millBrick';
import type { RailwayGeometry, V3 } from './railwayGeometry';
import { Faces, type WeatheredWall } from './stationFinish';

/**
 * THE STATION'S FRONT, CLOSE TO (endStation): what sixty winters leave on a kept
 * building. A brick in twelve is burnt, pale or newer; rain that ran off a sill
 * has darkened the wall under it; the paint is worn at the joints of the frame
 * and grey where the splash reaches. Colour in the corners of faces, and faces in
 * batches the station draws already.
 */
const chance = (a: number, b = 0) => {
  const v = Math.sin(a * 113.9 + b * 271.3) * 37219.731;
  return v - Math.floor(v);
};
const ease = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const swell = (x: number, seed: number) => {
  const i = Math.floor(x);
  const t = x - i;
  const a = chance(i, seed);
  return a + (chance(i + 1, seed) - a) * t * t * (3 - 2 * t);
};

/** Where the wet runs off the sill: along the wall, how wide to each side, how far down, how dark. */
const RUNS = Array.from({ length: 16 }, (_, i) => ({
  z: 33 + i * 2.2 + 0.9 * (chance(i, 91) - 0.5),
  half: 0.18 + 0.36 * chance(i, 92),
  down: 0.7 + 0.45 * chance(i, 93),
  dark: 0.36 + 0.34 * chance(i, 94),
}));
/** Metres between the cuts where a wall's broad shades are set; they run straight from one to the next. */
const YARDS = 2.4;
/** The brick walls again: wet runs under the sill, a splashed foot, and no two yards quite alike. */
export function wornBrick(walls: readonly WeatheredWall[], sill: number): WeatheredWall[] {
  return walls.map((wall, k) => {
    // Only the long fronts have sills; the ends keep their quiet.
    if (wall.axis !== 'x') return wall;
    const shift = 0.31 * k;
    const ground = wall.cuts[0] - 0.12;
    const straight = (along: number, shade: (at: number) => number) => {
      const i = Math.floor(along / YARDS);
      const low = shade(i * YARDS);
      return low + (shade((i + 1) * YARDS) - low) * (along / YARDS - i);
    };
    return {
      ...wall,
      upright: Array.from({ length: 16 }, (_, i) => (13 + i) * YARDS),
      band: {
        from: sill - 1.15,
        to: sill,
        upright: RUNS.flatMap(({ z, half }) => [z - half, z, z + half].map((at) => at + shift)),
      },
      cuts: [...wall.cuts, sill - 1.15, sill - 0.65].sort((a, b) => a - b),
      tone: (y, along, middle, middleY) => {
        const broad = straight(along, (z) => 0.76 + 0.42 * swell(z * 0.42 + y * 0.35, 11 + k));
        const foot = 0.3 * straight(along, (z) => 0.4 + 0.6 * swell(z * 1.3, 29));
        let damp = 0;
        if (middleY < sill)
          for (const { z, half, down, dark } of RUNS) {
            const off = Math.abs(along - z - shift) / half;
            if (off < 0.999) damp = dark * (1 - off) * ease(sill - down, sill - 0.1, y);
          }
        const splash = foot * ease(ground + 0.5, ground, y);
        return wall.tone(y, along, middle, middleY) * broad * (1 - damp) * (1 - splash);
      },
    };
  });
}

/** Single bricks of the wall's own bond, burnt dark, washed pale, or put in last year. */
export function oddBricks(brick: RailwayGeometry, foot: number, top: number, platform: number) {
  const { stretcher, height, courses } = MILL_BRICK_SHEET;
  const course = height / courses;
  const faces = new Faces();
  const lay = (x: number, out: 1 | -1, z0: number, z1: number, low: number, seed: number) => {
    const first = Math.ceil(z0 / stretcher);
    const last = Math.floor(z1 / stretcher) - 1;
    // The stretcher courses are the even ones.
    for (let row = 2 * Math.ceil(low / course / 2); (row + 1) * course < top; row += 2)
      for (let i = first; i <= last; i++) {
        const h = chance(i + seed, row);
        if (h > 0.115) continue;
        const kind = chance(row * 3 + seed, i);
        const tint =
          kind < 0.5 ? [0.5, 0.46, 0.5] : kind < 0.82 ? [1.3, 1.34, 1.36] : [1.42, 1.12, 0.94];
        const k = 0.9 + 0.2 * chance(i, row + 7);
        const [a, b] = [i * stretcher + 0.006, (i + 1) * stretcher - 0.006];
        const [y0, y1] = [row * course + 0.006, (row + 1) * course - 0.006];
        const at = x + out * 0.003;
        faces.face(
          [
            [at, y0, a],
            [at, y0, b],
            [at, y1, b],
            [at, y1, a],
          ],
          new THREE.Color(tint[0] * k, tint[1] * k, tint[2] * k),
          [out, 0, 0]
        );
      }
  };
  const west = HALL_SHELL.minX - 0.1;
  lay(west, -1, 32.1, HALL_BAY.minZ - 0.05, foot, 1);
  lay(west, -1, HALL_BAY.maxZ + 0.05, 61, foot, 2);
  lay(west, -1, 64, 67.9, foot, 2);
  lay(HALL_BAY.front - 0.1, -1, HALL_BAY.minZ + 0.05, HALL_BAY.maxZ - 0.05, foot, 3);
  lay(HALL_SHELL.maxX + 0.1, 1, 32.1, 39, platform, 4);
  lay(HALL_SHELL.maxX + 0.1, 1, 40.8, 46.4, platform, 4);
  lay(HALL_SHELL.maxX + 0.1, 1, 48.6, 61.5, platform, 5);
  lay(HALL_SHELL.maxX + 0.1, 1, 63.5, 67.9, platform, 6);
  faces.into(brick);
}

const FACE = {
  street: [HALL_SHELL.minX, -1],
  bay: [HALL_BAY.front, -1],
  platform: [HALL_SHELL.maxX, 1],
} as const;

/** The long board that carries the station's name, on the gable. */
const BOARD = {
  at: HALL_BAY.front - 0.14,
  from: HALL_BAY.minZ + 0.78,
  to: HALL_BAY.maxZ - 0.78,
  top: 5.45,
  seams: [5.05, 5.25],
} as const;

/** The frame's own planes: grey from the splash low down, each length painted a shade of its own. */
export function wornFrame(): WeatheredWall[] {
  const foot = FRAME_BOTTOM;
  const walls: WeatheredWall[] = [];
  for (const [wall, out] of Object.values(FACE))
    for (const proud of [0.05, 0.06]) {
      const post = proud === 0.05;
      walls.push({
        axis: 'x',
        at: wall + out * proud,
        cuts: post ? [foot + 0.75] : [foot + 0.12],
        upright: post ? undefined : Array.from({ length: 14 }, (_, i) => 42.6 + i * 1.9),
        tone: (y, along, middle, middleY) => {
          const own =
            0.84 + 0.42 * chance(Math.round(middle * 2.1), post ? 3 : Math.round(middleY));
          // The rail lies in the frame's own shade already: only its lower edge is dirty.
          const dirt =
            1 -
            (post ? 0.36 * ease(foot + 0.72, foot + 0.24, y) : 0.26 * ease(foot + 0.12, foot, y));
          return own * dirt * (0.92 + 0.18 * swell(along * 1.7 + y * 0.8, 41));
        },
      });
    }
  // The nameboard: three boards, each faded its own way, and soot washed down from the top edge.
  walls.push({
    axis: 'x',
    at: BOARD.at,
    cuts: [...BOARD.seams, BOARD.top - 0.07],
    upright: Array.from({ length: 9 }, (_, i) => BOARD.from + 0.4 + i * 0.77),
    tone: (y, along, _middle, middleY) => {
      const board = BOARD.seams.filter((seam) => middleY > seam).length;
      const faded = [0.92, 1.12, 1.02][board] * (0.86 + 0.3 * swell(along * 0.9, 61 + board));
      return faded * (1 - 0.34 * swell(along * 1.31, 71) * ease(BOARD.top - 0.3, BOARD.top, y));
    },
  });
  return walls;
}

/** Where post meets rail: a fine dark line, and here and there the bare wood. */
export function frameJoints(paint: RailwayGeometry, green: string) {
  const faces = new Faces();
  const dark = new THREE.Color(green).multiplyScalar(0.3);
  const shade = new THREE.Color(green).multiplyScalar(0.5);
  // Wood gone grey under the paint, no paler than the paint it shows through.
  const bare = new THREE.Color('#3f3a2e');
  for (const run of HALL_RUNS) {
    if (run.side === 'south') continue;
    const [wall, out] = FACE[run.side];
    const front: V3 = [out, 0, 0];
    const flat = (
      z0: number,
      z1: number,
      y0: number,
      y1: number,
      proud: number,
      c: THREE.Color
    ) => {
      const x = wall + out * proud;
      faces.face(
        [
          [x, y0, z0],
          [x, y0, z1],
          [x, y1, z1],
          [x, y1, z0],
        ],
        c,
        front
      );
    };
    const count = runPanels(run);
    const { from, to, top } = run;
    for (let i = 0; i <= count; i++) {
      const z = from + (i * (to - from)) / count;
      const [a, b] = [z - 0.07, z + 0.07];
      // The rail lies over the post's end: the joint is the rail's edge.
      for (const y of [top - 0.82, top - 0.16]) flat(a, b, y - 0.011, y, 0.0515, dark);
      flat(a, b, top - 0.7, top - 0.69, 0.0515, dark);
      if (i === 0 || i === count) continue;
      // Every third post a rail begins anew, scarfed on the post.
      if (i % 3 === 1)
        flat(z - 0.004, z + 0.004, FRAME_BOTTOM + 0.01, FRAME_BOTTOM + 0.21, 0.0615, dark);
      if (i % 4 === 2) flat(z - 0.004, z + 0.004, top - 0.81, top - 0.71, 0.0615, dark);
    }
    // Chips along the rail's edges, where barrows and brooms reach.
    for (let i = 0; i < (to - from) * 1.5; i++) {
      const z = from + 0.1 + (to - from - 0.2) * chance(i, Math.round(from));
      const [w, h] = [0.012 + 0.04 * chance(i, 2), 0.006 + 0.013 * chance(i, 3)];
      const y = chance(i, 5) < 0.6 ? FRAME_BOTTOM + 0.002 : FRAME_BOTTOM + 0.2 - h;
      flat(z, z + w * 0.7, y, y + h * 0.6, 0.0612, bare);
    }
    // The ledge the frame stands on is never washed: it had shone as a broken line.
    const [x0, x1] = [wall + out * 0.055, wall + out * 0.158];
    const y = FRAME_BOTTOM + 0.004;
    faces.face(
      [
        [x0, y, from],
        [x1, y, from],
        [x1, y, to],
        [x0, y, to],
      ],
      shade,
      [0, 1, 0]
    );
  }
  // Paint that has let go at the feet of some posts, where the wet sits: ragged, grey wood under it.
  for (const run of HALL_RUNS) {
    if (run.side === 'south') continue;
    const [wall, out] = FACE[run.side];
    const count = runPanels(run);
    for (let i = 0; i <= count; i++) {
      if (chance(i, 81 + run.from) > 0.45) continue;
      const post = run.from + (i * (run.to - run.from)) / count;
      const foot = FRAME_BOTTOM + 0.225;
      // One flake and one or two crumbs of it, none of them the same shape.
      for (let j = 0; j < 2 + (i % 2); j++) {
        const seed = i * 7 + j * 31 + run.from;
        const z = post + 0.075 * (chance(seed, 82) - 0.5);
        const y = foot + (j ? 0.05 + 0.16 * chance(seed, 85) : 0.02);
        const [w, h] = [0.045 + 0.02 * chance(seed, 83), 0.05 + 0.08 * chance(seed, 84)];
        const size = j ? 0.36 : 1;
        const edge = Array.from({ length: 6 }, (_, n): V3 => {
          const turn = ((n + 0.5 * chance(seed, n)) / 6) * Math.PI * 2;
          const far = (0.6 + 0.4 * chance(seed + 3, n)) * size;
          return [
            wall + out * 0.0517,
            Math.max(foot, y + Math.sin(turn) * h * far),
            Math.min(post + 0.068, Math.max(post - 0.068, z + Math.cos(turn) * w * far)),
          ];
        });
        faces.face(edge, bare, [out, 0, 0]);
      }
    }
  }
  // The nameboard's seams, and a butt joint in each board.
  const { at, from, to, top, seams } = BOARD;
  const line = (y0: number, y1: number, z0: number, z1: number) =>
    faces.box([at - 0.002, y0, z0], [at, y1, z1], dark, '-x');
  for (const y of seams) line(y - 0.004, y + 0.004, from, to);
  for (const [y0, y1, z] of [
    [4.85, seams[0], from + 4.62],
    [seams[0], seams[1], from + 1.9],
    [seams[1], top, from + 5.4],
  ])
    line(y0, y1, z - 0.004, z + 0.004);
  // The corner posts reach the corner: a hand of plaster beside them had stood as a white line.
  for (const [x, z, out, high] of [
    [HALL_BAY.front, HALL_BAY.minZ, -1, 4.85],
    [HALL_BAY.front, HALL_BAY.maxZ, 1, 4.85],
    [HALL_SHELL.minX, HALL_SHELL.wingZ, -1, 5.6],
  ])
    faces.box(
      [x - 0.052, FRAME_BOTTOM - 0.02, z + Math.min(-out * 0.16, out * 0.02)],
      [x + 0.06, high, z + Math.max(-out * 0.16, out * 0.02)],
      new THREE.Color(green),
      `-x ${out < 0 ? '-z' : '+z'}`
    );
  // The runs stop 3 cm short of the shut door's frame, and the plaster shone through.
  const { z, half } = WAITING_DOOR;
  for (const side of [-1, 1]) {
    const [a, b] = [z + side * (half + 0.065), z + side * (half + 0.11)];
    faces.box(
      [HALL_SHELL.maxX, FRAME_BOTTOM - 0.12, Math.min(a, b)],
      [HALL_SHELL.maxX + 0.055, 4.78, Math.max(a, b)],
      new THREE.Color(green),
      '+x'
    );
  }
  faces.into(paint);
}
