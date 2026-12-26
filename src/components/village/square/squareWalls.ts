import * as THREE from 'three';
import { BRICK, chance, curve, headOf, HouseMesh, opening, type V2, type V3 } from './houseMesh';
import { planting, ROSES } from './foliage';
import { CREAM, Finishes, IRON, STONE } from './squareJoinery';
import { cask } from './squareCask';
import { chip } from './squarePrint';
import { yard, YARD_LOOK, yardContents } from './squareYards';
import { ball, COPE, espalier, facing, FOOT, GARDEN_BRICK, pier, pyramid, run } from './yardKit';
import {
  CHURCH_RAILING,
  GARDEN_WALL,
  MARKET_SHELTER,
  PUB_GATEWAY,
  shelterPosts,
  SQUARE_YARDS,
  WEST_PARTY_WALL,
  WHARF_GATEWAY,
  YARD_WALL,
} from './squareWallsPlan';
import { tiledSlope } from './tiledRoof';
import { backGarden } from './backGarden';
import { END_SQUARE } from './endSquare';
import { jambStones, wedgeStones, type Arch } from './wedgeStones';

const OAK = '#7d5a3a',
  OLD_OAK = '#60452d';
const PAN = ['#b9573a', '#a94a31', '#c66645', '#9c432d'] as const;

/** Wedge stones round an arch, a keystone, and the blocks it springs from. */
function archStones(
  m: HouseMesh,
  hole: readonly V2[],
  o: { readonly z: number; readonly spring: number; readonly crown: number; readonly foot: number }
) {
  const ring = headOf(hole);
  const middle = (hole[0][0] + hole[1][0]) / 2,
    half = (hole[1][0] - hole[0][0]) / 2;
  for (let i = 0; i < ring.length - 1; i++)
    m.moulding(
      [ring[i], ring[i + 1]],
      0,
      i % 2 ? 0.3 : 0.23,
      o.z,
      o.z + (i % 2 ? 0.05 : 0.035),
      i % 2 ? STONE : COPE[2],
      'k'
    );
  m.block(middle - 0.13, middle + 0.13, o.crown - 0.05, o.crown + 0.4, o.z, o.z + 0.1, STONE, 'k');
  for (const side of [-1, 1]) {
    // Long and short stones up the jambs.
    for (let k = 0, y = o.foot; y < o.spring - 0.05; k++, y += 0.3) {
      const long = k % 2 ? 0.2 : 0.32;
      const [a, b] =
        side < 0 ? [middle - half - long, middle - half] : [middle + half, middle + half + long];
      m.block(a, b, y + 0.006, Math.min(o.spring, y + 0.294), o.z, o.z + 0.03, COPE[k % 4], 'k');
    }
    const x = middle + side * (half + 0.13);
    m.block(x - 0.17, x + 0.17, o.spring - 0.02, o.spring + 0.11, o.z, o.z + 0.08, STONE, 'k');
  }
}

/** A free-standing wall with a way through it, faced on both sides, in its own frame. */
function gateway(
  s: Finishes,
  o: {
    readonly half: number;
    readonly thick: number;
    /** Along the top, left to right, from the left end to the right end. */
    readonly top: readonly V2[];
    readonly halfWidth: number;
    readonly spring: number;
    readonly crown: number;
    readonly brick: string;
    readonly steps?: number;
  }
) {
  const { half, thick, top, halfWidth, spring, crown, brick } = o;
  // An arch stone to every 28 cm, and one of them at the top.
  const stones = 2 * Math.round((Math.PI * (halfWidth + crown - spring)) / 1.12) + 1;
  const steps = END_SQUARE ? 2 * stones : (o.steps ?? 14);
  const hole = opening(-halfWidth, halfWidth, FOOT + 0.02, spring, crown - spring, steps);
  const outline: V2[] = [[-half, FOOT], [half, FOOT], ...top.slice().reverse()];
  s.brick.wall(outline, [hole], 0, brick);
  s.brick.wall(outline, [hole], -thick, brick, -1);
  s.brick.reveal(hole, 0, -thick, brick, 0.84);
  const [l, r] = [top[0][1], top[top.length - 1][1]];
  s.brick.quad([half, FOOT, 0], [half, FOOT, -thick], [half, r, -thick], [half, r, 0], brick);
  s.brick.quad([-half, FOOT, -thick], [-half, FOOT, 0], [-half, l, 0], [-half, l, -thick], brick);
  s.trim.moulding(top, -0.03, 0.09, -thick - 0.07, 0.07, STONE);
  const dress = (face: number) => {
    // ART endSquare: `archStones` goes when it is on for good.
    if (!END_SQUARE) return archStones(s.trim, hole, { z: 0, spring, crown, foot: FOOT });
    const arch: Arch = {
      middle: 0,
      halfWidth,
      spring,
      rise: crown - spring,
      stones,
      deep: 0.27,
      keyDeep: 0.4,
      out: 0.036,
      key: STONE,
    };
    wedgeStones(s.trim, arch);
    jambStones(s.trim, arch, FOOT, face);
  };
  dress(0);
  s.within(facing(Math.PI, 0, -thick), () => dress(1));
  // A stone sill level with the paving.
  s.trim.block(-halfWidth, halfWidth, -0.06, 0.004, -thick, 0, '#aaa08a', 'b');
}

/** A lantern on a scrolled bracket, lit with the street. Its wall is behind it. */
function wallLantern(s: Finishes, x: number, y: number) {
  const m = s.trim;
  const z = 0.42;
  m.block(x - 0.035, x + 0.035, y - 0.42, y + 0.1, 0, 0.03, IRON, 'k');
  m.bar([x, y + 0.02, 0.02], [x, y + 0.02, z], 0.03, IRON);
  m.bar([x, y - 0.36, 0.02], [x, y - 0.02, z * 0.72], 0.022, IRON);
  hangingLantern(s, x, y + 0.02, z, 0.05);
}

/** A six-sided lantern hanging from a point. */
function hangingLantern(s: Finishes, x: number, y: number, z: number, drop: number) {
  const m = s.trim;
  m.bar([x, y - drop, z], [x, y, z], 0.018, IRON);
  const top = y - drop;
  m.add(new THREE.ConeGeometry(0.17, 0.12, 6).translate(x, top - 0.06, z), IRON);
  m.add(new THREE.CylinderGeometry(0.085, 0.05, 0.045, 6).translate(x, top - 0.4, z), IRON);
  s.print.add(
    new THREE.CylinderGeometry(0.115, 0.08, 0.25, 6).translate(x, top - 0.25, z),
    '#ffffff',
    chip('lamp')
  );
  for (let k = 0; k < 6; k++) {
    const a = ((k + 0.5) * Math.PI) / 3;
    m.bar(
      [x + Math.sin(a) * 0.084, top - 0.38, z + Math.cos(a) * 0.084],
      [x + Math.sin(a) * 0.12, top - 0.12, z + Math.cos(a) * 0.12],
      0.014,
      IRON
    );
  }
}

/** The market shelter: pantiles on oak posts, a long bench, and the parish's notices. */
function shelter(s: Finishes) {
  const { from, to, posts, eaves, post, bench } = MARKET_SHELTER;
  const m = s.trim;
  const wall = GARDEN_WALL.x + GARDEN_WALL.half;
  const HIGH = 2.98,
    LOW = 2.2;
  const run2 = Math.hypot(eaves - wall, HIGH - LOW);
  const [c, sn] = [(eaves - wall) / run2, (HIGH - LOW) / run2];
  const under = (x: number) => HIGH - ((x - wall) * (HIGH - LOW)) / (eaves - wall);
  tiledSlope(m, {
    foot: [eaves, LOW, to + 0.12],
    along: [0, 0, -1],
    up: [-c, sn, 0],
    length: to - from + 0.24,
    slope: run2,
    tile: 0.29,
    course: 0.33,
    colours: PAN,
    rolled: true,
    seed: 83,
  });
  // Boards under the tiles, and lead where the roof meets the wall.
  m.quad(
    [wall, HIGH - 0.03, from - 0.12],
    [eaves, LOW - 0.03, from - 0.12],
    [eaves, LOW - 0.03, to + 0.12],
    [wall, HIGH - 0.03, to + 0.12],
    '#8d6e4c',
    0.8
  );
  m.block(wall, wall + 0.1, HIGH + 0.01, HIGH + 0.1, from - 0.1, to + 0.1, '#5b646a', 'lb');
  for (const z of [from - 0.12, to + 0.12]) {
    const side = z < from ? -1 : 1;
    const [a, b] = side < 0 ? [z - 0.03, z + 0.01] : [z - 0.01, z + 0.03];
    const quad = (Z: number, flip: boolean) => {
      const p: V3[] = [
        [wall, HIGH - 0.13, Z],
        [eaves + 0.02, LOW - 0.13, Z],
        [eaves + 0.02, LOW + 0.05, Z],
        [wall, HIGH + 0.05, Z],
      ];
      if (flip) m.quad(p[1], p[0], p[3], p[2], CREAM);
      else m.quad(p[0], p[1], p[2], p[3], CREAM);
    };
    quad(b, false);
    quad(a, true);
  }
  const plate = under(posts) - 0.05;
  m.block(posts - 0.075, posts + 0.075, plate - 0.17, plate, from, to, OAK, 't');
  const at = shelterPosts();
  for (const [i, z] of at.entries()) {
    m.block(posts - 0.14, posts + 0.14, FOOT, 0.16, z - 0.14, z + 0.14, '#b2a78f', 'b');
    m.block(posts - post, posts + post, 0.16, plate - 0.16, z - post, z + post, OAK, 'bt');
    // Braces to the plate, and a tie back to a stone in the wall.
    for (const side of [-1, 1])
      if (!(i === 0 && side < 0) && !(i === at.length - 1 && side > 0))
        m.bar(
          [posts, plate - 0.66, z + side * 0.05],
          [posts, plate - 0.12, z + side * 0.5],
          0.085,
          OAK
        );
    m.block(wall, posts, plate - 0.12, plate, z - 0.055, z + 0.055, OLD_OAK, 'lr');
    m.bar([wall + 0.02, plate - 0.62, z], [wall + 0.5, plate - 0.08, z], 0.075, OLD_OAK);
    m.block(wall, wall + 0.09, plate - 0.76, plate - 0.56, z - 0.1, z + 0.1, STONE, 'l');
  }
  for (let i = 0; i < 12; i++) {
    const z = from + ((to - from) * (i + 0.5)) / 12;
    m.bar([wall, HIGH - 0.075, z], [eaves - 0.02, LOW - 0.075, z], 0.06, OLD_OAK);
  }
  // The bench: three planks on stone corbels, and a back rail.
  for (let k = 0; k < 3; k++)
    m.block(
      wall + 0.05 + k * 0.137,
      wall + 0.17 + k * 0.137,
      0.44,
      0.475,
      bench.from,
      bench.to,
      k % 2 ? '#94693f' : '#86603a',
      ''
    );
  for (const z of [bench.from + 0.25, (bench.from + bench.to) / 2, bench.to - 0.25])
    m.block(wall, wall + 0.36, 0.02, 0.44, z - 0.06, z + 0.06, '#b2a78f', 'lbt');
  m.block(wall, wall + 0.035, 0.74, 0.88, bench.from, bench.to, '#86603a', 'l');
  // The notice board.
  const [n0, n1] = [4.02, 5.42];
  m.block(wall, wall + 0.05, 1.14, 1.98, n0, n1, '#24473a', 'l');
  m.block(wall + 0.05, wall + 0.056, 1.2, 1.92, n0 + 0.06, n1 - 0.06, '#a98b60', 'l');
  for (let i = 0; i < 8; i++) {
    const z = n0 + 0.2 + (i % 4) * 0.33 + 0.04 * chance(i, 4),
      y = 1.4 + Math.floor(i / 4) * 0.33 + 0.03 * chance(i, 5);
    const [w, h] = [0.1 + 0.03 * chance(i, 6), 0.12 + 0.02 * chance(i, 7)];
    const lean = 0.02 * (chance(i, 8) - 0.5);
    const X = wall + 0.06;
    const name = (['paper', 'cream', 'rose', 'white', 'paper', 'sage', 'cream', 'paper'] as const)[
      i
    ];
    const [u, v] = chip(name);
    s.print.quad(
      [X, y - h, z + w],
      [X, y - h + lean, z - w],
      [X, y + h + lean, z - w],
      [X, y + h, z + w],
      '#ffffff',
      1,
      [u, v, u, v]
    );
  }
  cask(m, -17.54, 6.5);
}

/** The allotment's wall: high behind the shelter, then a sweep down to the gateway. */
function gardenWall(s: Finishes) {
  const g = GARDEN_WALL;
  const HIGH = 3.14,
    LOW = 1.86;
  const pierTo = g.gate[0] - 2 * g.pier;
  const face = g.x + g.half;
  const middle = (g.from + pierTo) / 2,
    half = (pierTo - g.from) / 2;
  // In a frame that looks out over the square: x runs from the gateway towards the house.
  s.within(facing(Math.PI / 2, face, middle), () => {
    const end = -half,
      bend = -(g.high - middle);
    const top: V2[] = [
      [end, 2.42],
      ...curve([end, 2.42], [end + 0.16, 2.5], [bend - 0.12, HIGH - 0.35], [bend, HIGH], 6),
      [half, HIGH],
    ];
    const outline: V2[] = [[-half, FOOT], [half, FOOT], ...top.slice().reverse()];
    s.brick.wall(outline, [], 0, GARDEN_BRICK);
    s.brick.wall(outline, [], -2 * g.half, GARDEN_BRICK, -1);
    s.trim.moulding(top, -0.02, 0.1, -2 * g.half - 0.06, 0.06, COPE[0], 'lr');
    // The seen half of the foot; the shelter's bench hides the rest.
    s.brick.block(-half, half, FOOT, 0.22, 0, 0.045, GARDEN_BRICK, 'bklr');
  });
  shelter(s);
  for (const z of [g.gate[0] - g.pier, g.gate[1] + g.pier])
    pier(s, g.x, z, g.pier, 2.4, { ball: 0.19 });
  run(s, 'z', g.x, g.gate[1] + 2 * g.pier, g.gap[0] - 2 * g.pier, LOW, g.half, { seed: 5 });
  pier(s, g.x, g.gap[0] - g.pier, g.pier, 2.06);
  pier(s, g.x, (g.gap[1] + g.to) / 2, g.pier, 2.06);
  // A climbing rose, trained along the wall and let go over the top of it.
  const from = g.gate[1] + 0.75,
    to = g.gap[0] - 0.75;
  planting(
    s.trim,
    { leaves: 520, blooms: 84, colours: ROSES, seed: 11, leaf: 0.105, bloom: 0.08, sheds: true },
    (u, v) => {
      const z = from + (to - from) * u;
      const reach = 0.5 + 0.5 * Math.abs(Math.sin(u * 7.3 + 0.4));
      const y = LOW + 0.24 - (1.62 * reach + 0.1) * v * v ** 0.4;
      // Over the coping it bulges; lower down it keeps to the bricks.
      const out = 0.05 + 0.2 * Math.max(0, 1 - Math.abs(y - LOW) / 0.4);
      return [
        [face + out, y, z],
        [1, y > LOW ? 0.9 : 0.25, 0.3 * Math.sin(u * 40)],
      ];
    }
  );
  for (const [z0, z1] of [
    [from + 0.5, from + 1.5],
    [from + 0.6, from + 0.2],
    [to - 0.5, to - 1.4],
    [to - 0.45, to - 0.1],
  ])
    s.trim.bar(
      [face + 0.03, 0, (z0 + z1) / 2 - (z1 - z0) * 0.3],
      [face + 0.05, LOW - 0.1, z1],
      0.026,
      '#4d3a28'
    );
}

/** Crow steps over the alley to the pub's court. */
function pubGateway(s: Finishes) {
  const g = PUB_GATEWAY;
  const half = (g.to - g.from) / 2;
  s.within(facing(Math.PI / 2, g.x, (g.from + g.to) / 2), () => {
    const top: V2[] = [
      [-half, 3.0],
      [-1.13, 3.0],
      [-1.13, 3.36],
      [-0.74, 3.36],
      [-0.74, 3.72],
      [-0.35, 3.72],
      [-0.35, 4.14],
      [0.35, 4.14],
      [0.35, 3.72],
      [0.74, 3.72],
      [0.74, 3.36],
      [1.13, 3.36],
      [1.13, 3.0],
      [half, 3.0],
    ];
    gateway(s, { ...g, half, top, crown: g.height, brick: BRICK.plum });
    // A round stone with a wheel cut in it, where a mill town would put one.
    const m = s.trim;
    const y = 3.46;
    m.add(
      new THREE.CylinderGeometry(0.27, 0.27, 0.07, 18).rotateX(Math.PI / 2).translate(0, y, 0.03),
      STONE
    );
    m.add(new THREE.TorusGeometry(0.2, 0.026, 5, 18).translate(0, y, 0.07), COPE[1]);
    m.add(
      new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10).rotateX(Math.PI / 2).translate(0, y, 0.08),
      COPE[1]
    );
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      m.bar(
        [Math.cos(a) * 0.05, y + Math.sin(a) * 0.05, 0.07],
        [Math.cos(a) * 0.19, y + Math.sin(a) * 0.19, 0.07],
        0.028,
        COPE[1]
      );
    }
    ball(m, 0, 4.14 + 0.09 + 0.15, -g.thick / 2, 0.16);
    wallLantern(s, 1.2, 2.44);
  });
}

/** The carriage arch over the way to the canal, with a curved gable like the baker's. */
function wharfGateway(s: Finishes) {
  const g = WHARF_GATEWAY;
  const brick = GARDEN_BRICK;
  s.within(facing(-Math.PI / 2, g.x, g.middle), () => {
    const side = (k: 1 | -1): V2[] => {
      const from: V2 = [k * g.half, 3.02];
      return [
        from,
        [k * (g.half - 0.34), 3.02],
        ...curve(
          [k * (g.half - 0.34), 3.02],
          [k * 1.35, 3.1],
          [k * 1.62, 4.12],
          [k * 0.86, 4.26],
          9
        ),
      ];
    };
    const crown = Array.from({ length: 7 }, (_, i): V2 => {
      const a = (Math.PI * (i + 1)) / 8;
      return [-0.86 * Math.cos(a), 4.26 + 0.4 * Math.sin(a)];
    });
    const top: V2[] = [...side(-1), ...crown, ...side(1).reverse()];
    gateway(s, { ...g, top, crown: g.height, brick, steps: 18 });
    const m = s.trim;
    for (const k of [-1, 1]) {
      m.block(
        k * (g.half - 0.18) - 0.17,
        k * (g.half - 0.18) + 0.17,
        3.11,
        3.24,
        -g.thick + 0.06,
        -0.06,
        STONE,
        'b'
      );
      ball(m, k * (g.half - 0.18), 3.42, -g.thick / 2, 0.17);
    }
    ball(m, 0, 4.92, -g.thick / 2, 0.16);
    m.add(
      new THREE.CylinderGeometry(0.07, 0.12, 0.1, 9, 1, true).translate(0, 4.78, -g.thick / 2),
      STONE
    );
    wallLantern(s, -g.half + 0.36, 2.72);
    wallLantern(s, g.half - 0.36, 2.72);
    // Creeper from the foot of the north pier up over its shoulder.
    const creeper = { leaves: 230, blooms: 0, colours: ROSES, seed: 23, leaf: 0.12, sheds: true };
    planting(m, creeper, (u, v) => {
      const y = 3.18 * v;
      const wide = 0.62 * (0.35 + 0.75 * Math.sin(Math.min(1, v + 0.12) * 2.3));
      return [
        [g.half + 0.05 - wide * u, y, 0.05 + 0.05 * Math.sin(v * 19 + u * 7)],
        [0.1, 0.2, 1],
      ];
    });
  });
  run(s, 'z', g.wallX, g.from, g.middle - g.half, 2.3, 0.17, { brick, seed: 9 });
  run(s, 'z', g.wallX, g.middle + g.half, g.to - 0.46, 1.86, 0.17, { brick, seed: 13 });
  pier(s, g.wallX, g.to - 0.23, 0.23, 2.12, { ball: 0.18 });
}

/** Railings before the church. The gateway stands open, a lantern hanging in its arch. */
function churchRailings(s: Finishes) {
  const g = CHURCH_RAILING;
  const m = s.trim;
  const WALL = 0.5,
    TOP = 1.36;
  for (const side of [-1, 1]) {
    pier(s, side * g.gate, g.z, g.gatePier, 2.05, { ball: 0.22 });
    pier(s, side * g.middle, g.z, g.pier, 1.42);
    pier(s, side * g.end, g.z, g.pier, 1.6, { ball: 0.16 });
    for (const [a, b] of [
      [g.gate + g.gatePier, g.middle - g.pier],
      [g.middle + g.pier, g.end - g.pier],
    ]) {
      const [from, to] = side < 0 ? [-b, -a] : [a, b];
      run(s, 'x', g.z, from, to, WALL, g.half, { flat: true, seed: 20 + a });
      for (const y of [WALL + 0.2, TOP - 0.13])
        m.block(from, to, y, y + 0.035, g.z - 0.016, g.z + 0.016, IRON, 'lr');
      const count = Math.round((to - from) / 0.15);
      for (let i = 0; i < count; i++) {
        const x = from + ((to - from) * (i + 0.5)) / count;
        const tall = i % 5 === 2 ? 0.09 : 0;
        m.block(
          x - 0.012,
          x + 0.012,
          WALL + 0.07,
          TOP + tall,
          g.z - 0.012,
          g.z + 0.012,
          IRON,
          'bt'
        );
        pyramid(m, x, g.z, 0.027, TOP + tall, TOP + tall + 0.11, IRON);
      }
    }
  }
  // The overthrow: two arches of iron from pier to pier, with scrolls between them.
  const reach = g.gate - g.gatePier + 0.1,
    spring = 2.0;
  const arc = (r: number, rise: number, t: number): V3 => {
    const a = Math.PI * t;
    return [-r * Math.cos(a), spring + rise * Math.sin(a), g.z];
  };
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    m.bar(arc(reach, 1.36, i / steps), arc(reach, 1.36, (i + 1) / steps), 0.042, IRON);
    m.bar(
      arc(reach - 0.02, 1.08, i / steps),
      arc(reach - 0.02, 1.08, (i + 1) / steps),
      0.032,
      IRON
    );
  }
  for (const t of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) {
    const [x, y] = arc(reach - 0.01, 1.22, t);
    m.add(new THREE.TorusGeometry(0.1, 0.014, 4, 12).translate(x, y, g.z), IRON);
  }
  m.bar([0, spring + 1.36, g.z], [0, spring + 1.72, g.z], 0.035, IRON);
  m.add(
    new THREE.OctahedronGeometry(0.075).scale(0.8, 1.5, 0.8).translate(0, spring + 1.8, g.z),
    '#d6a945'
  );
  hangingLantern(s, 0, spring + 1.08, g.z, 0.14);
}

/** Everything between the houses, in the village's own frame. */
export function squareWalls(): Finishes {
  const s = new Finishes();
  gardenWall(s);
  pubGateway(s);
  wharfGateway(s);
  churchRailings(s);
  for (const y of SQUARE_YARDS) yard(s, y);
  const west = SQUARE_YARDS[2];
  run(s, 'x', WEST_PARTY_WALL, west.minX + YARD_WALL, west.maxX, 1.5, YARD_WALL, {
    brick: YARD_LOOK.west.brick,
    flat: true,
    seed: 3,
  });
  // The long wall towards the allotment: piers to steady it, and a trained pear.
  for (const z of [west.minZ, WEST_PARTY_WALL, west.maxZ])
    pier(s, west.minX, z, 0.18, YARD_LOOK.west.height + 0.16, { brick: YARD_LOOK.west.brick });
  espalier(s.trim, west.minX - YARD_WALL, -2.78);
  yardContents(s);
  if (END_SQUARE) backGarden(s.trim);
  return s;
}
