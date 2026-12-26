import * as THREE from 'three';
import { MEADOW_ROW } from '../../constants/meadowWay';
import {
  MEADOW_GATES as GATES,
  MEADOW_YARD_LINES as LINES,
  MEADOW_YARD_WALL as T,
  MEADOW_YARD_X as FAR,
} from '../../constants/meadowYards';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MIXED, planting, rootLeaves, ROSES } from '../village/square/foliage';
import { artOn } from '../../runtime/artSwitches';
import { BRICK, chance, type HouseMesh, type V3 } from '../village/square/houseMesh';
import { cask } from '../village/square/squareCask';
import { downpipe, Finishes, IRON, STONE } from '../village/square/squareJoinery';
import { MEADOW_FLOWERS } from './waysideSeason';
import {
  COPE,
  crate,
  facing,
  leanTo,
  logs,
  pier,
  run,
  sack,
  washing,
  yardGate,
} from '../village/square/yardKit';

const { back, start, bay } = MEADOW_ROW;
const CREAM = '#efe0bb';

/** The house and the four shops: the wall to the lane, the gate in it, and the back door. */
const PLOTS = [
  { brick: BRICK.red, height: 1.12, gate: GATES[0], paint: '#2f5f6b', door: 147, eave: 5.9 },
  {
    brick: BRICK.limewash,
    height: 1.3,
    gate: GATES[1],
    paint: '#2b6353',
    door: 152.82,
    eave: 6.4,
  },
  {
    brick: BRICK.plum,
    height: 1.6,
    gate: GATES[2],
    paint: '#7d4440',
    door: 158.82,
    eave: 8.85,
  },
  {
    brick: BRICK.garden,
    height: 0.66,
    gate: GATES[3],
    paint: '#415c78',
    door: 161.18,
    eave: 6.9,
  },
  {
    brick: BRICK.red,
    height: 1.34,
    gate: GATES[4],
    paint: '#587862',
    door: 167.18,
    eave: 8.35,
  },
] as const;

/** Whether a door or a lean-to stands where the row had a ground-floor back window. */
const TAKEN = [147, 152.82, 155.18, 158.82, 161.18, 167.18, 170.82] as const;
export const meadowBackTaken = (z: number) => TAKEN.some((at) => Math.abs(at - z) < 0.01);

/** A ledged back door with a stone frame, a light over it and a step, like the row's windows. */
function door(m: HouseMesh, paint: string) {
  const [w, h] = [0.94, 2.04];
  const half = w / 2;
  m.block(-half, half, 0.02, h + 0.42, 0, 0.012, '#20292b', 'kb');
  for (let i = 0; i < 6; i++) {
    const [a, b] = [-half + (w * i) / 6, -half + (w * (i + 1)) / 6];
    m.quad(
      [a + 0.005, 0.03, 0.03],
      [b - 0.005, 0.03, 0.03],
      [b - 0.005, h, 0.03],
      [a + 0.005, h, 0.03],
      paint,
      0.86 + 0.22 * chance(i, half)
    );
  }
  for (const y of [0.36, 1.66])
    m.block(-half, half - 0.24, y - 0.02, y + 0.02, 0.03, 0.045, IRON, 'k');
  m.block(half - 0.13, half - 0.07, 0.98, 1.12, 0.03, 0.075, '#c8a24e', 'k');
  // The light over the door, in two panes.
  m.quad(
    [-half, h + 0.07, 0.02],
    [half, h + 0.07, 0.02],
    [half, h + 0.4, 0.02],
    [-half, h + 0.4, 0.02],
    '#5b6f74'
  );
  m.block(-0.018, 0.018, h + 0.07, h + 0.4, 0.02, 0.05, CREAM, 'k');
  m.block(-half, half, h, h + 0.07, 0.012, 0.06, CREAM, 'k');
  for (const s of [-1, 1])
    m.block(
      s < 0 ? -half - 0.15 : half,
      s < 0 ? -half : half + 0.15,
      0,
      h + 0.42,
      0,
      0.095,
      CREAM,
      'kb'
    );
  m.block(-half - 0.2, half + 0.2, h + 0.42, h + 0.56, 0, 0.13, '#d3ad86', 'k');
  m.block(-half - 0.1, half + 0.1, -0.03, 0.06, 0, 0.4, '#b2a78f', 'kb');
}

/** The fruiterer has a low wall with an open paling on it, so the lane sees the fruit. */
const VINE_YARD = 3;
const PALING = 1.46;
function paling(m: HouseMesh, from: number, to: number, y: number) {
  const paint = '#dfe3dc';
  for (const at of [y + 0.12, PALING - 0.16])
    m.block(FAR - 0.02, FAR + 0.02, at, at + 0.06, from, to, paint, 'kf');
  const count = Math.max(1, Math.round((to - from) / 0.17));
  for (let i = 0; i < count; i++) {
    const z = from + ((to - from) * (i + 0.5)) / count;
    m.block(FAR - 0.045, FAR - 0.02, y + 0.03, PALING, z - 0.045, z + 0.045, paint, 'b');
  }
}

/** The walls, the gates and the paving of all five. */
function walls(s: Finishes) {
  PLOTS.forEach(({ brick, height, gate, paint }, i) => {
    const [z0, z1] = [LINES[i], LINES[i + 1]];
    run(s, 'z', FAR, z0 + T, gate[0], height, T, { brick, flat: true, seed: i + 2, hidden: 'k' });
    run(s, 'z', FAR, gate[1], z1 - T, height, T, { brick, flat: true, seed: i + 9, hidden: 'f' });
    const top = i === VINE_YARD ? PALING : height;
    s.within(facing(-Math.PI / 2, FAR, (gate[0] + gate[1]) / 2), () =>
      yardGate(s, gate[1] - gate[0], top - 0.06, paint)
    );
    if (i === VINE_YARD)
      for (const [from, to] of [
        [z0 + 0.17, gate[0]],
        [gate[1], z1 - 0.17],
      ])
        paling(s.trim, from, to, height + 0.07);
    s.trim.block(
      FAR,
      back - 0.1,
      -0.03,
      0.008,
      z0 + T,
      z1 - T,
      ['#8a8577', '#77736b'][i % 2],
      'blrkf'
    );
  });
  LINES.forEach((z, i) => {
    // A party wall goes with the taller of its two neighbours.
    const beside = [PLOTS[i - 1], PLOTS[i]].filter(Boolean);
    const { height, brick } = beside.reduce((a, b) => (b.height > a.height ? b : a));
    run(s, 'x', z, FAR + 0.1, back - 0.1, height, T, { brick, flat: true, seed: z, hidden: 'lr' });
    pier(s, FAR, z, 0.17, height + 0.17, { brick });
  });
}

/** What hangs on the houses' own back walls. */
function onTheWalls(s: Finishes) {
  s.within(facing(-Math.PI / 2, back, 0), () => {
    // From here x is the world's z, and z comes out of the wall.
    for (const { paint, door: at } of PLOTS)
      s.within(new THREE.Matrix4().makeTranslation(at, 0, 0), () => door(s.trim, paint));
    // The roofs drain into the valleys between the gables; each valley has its pipe.
    for (let i = 0; i < 4; i++)
      downpipe(s, start + i * bay + 0.16, Math.min(PLOTS[i].eave, PLOTS[i + 1].eave) - 0.42, 0.075);
    downpipe(s, start + 4 * bay - 0.2, 7.9, 0.075);
    // The cycle shop's workshop, and the cheese room's cold store.
    s.within(new THREE.Matrix4().makeTranslation(155.31, 0, 1.75), () =>
      leanTo(s, {
        width: 2.06,
        depth: 1.75,
        low: 2.3,
        high: 3.12,
        door: [0.12, 1.24, 1.98],
        brick: BRICK.plum,
        paint: '#7d4440',
      })
    );
    s.within(new THREE.Matrix4().makeTranslation(170.74, 0, 1.6), () =>
      leanTo(s, {
        width: 2.06,
        depth: 1.6,
        low: 2.22,
        high: 2.98,
        door: [-0.3, 0.86, 1.92],
        brick: BRICK.limewash,
        paint: '#587862',
      })
    );
    // The fruiterer's vine: up beside the door, then along wires between the two floors.
    const m = s.trim;
    m.bar([160.42, 0, 0.09], [160.5, 3.1, 0.09], 0.05, '#55402c');
    for (const y of [3.08, 3.46])
      m.bar([160.4, y, 0.08], [165.6, y + 0.02, 0.08], 0.024, '#55402c');
    planting(
      m,
      {
        leaves: 270,
        blooms: 40,
        colours: ['#5b3c66', '#6d4a78', '#4a3158'],
        seed: 53,
        leaf: 0.165,
        bloom: 0.11,
        sheds: true,
      },
      (u, v) => {
        // One leaf in six is on the stem.
        const stem = u < 0.16;
        const x = stem ? 160.45 + 0.24 * (v - 0.5) : 160.3 + 5.4 * ((u - 0.16) / 0.84);
        const y = stem ? 0.7 + (2.4 * u) / 0.16 : 3.28 + 0.62 * (v - 0.55) + 0.1 * Math.sin(x * 5);
        return [
          [x, y, 0.13 + 0.07 * Math.sin(u * 47 + v * 9)],
          [0.2 * Math.sin(u * 31), 0.3, 1],
        ];
      }
    );
  });
}

/** A bicycle wheel leaning on a wall that faces the houses. */
function wheel(m: HouseMesh, z: number, lean: number) {
  const place = new THREE.Matrix4()
    .makeRotationZ(lean)
    .setPosition(FAR + T + 0.05 + 0.33 * Math.sin(lean), 0.335, z);
  m.add(
    new THREE.TorusGeometry(0.31, 0.02, 3, 16).rotateY(Math.PI / 2).applyMatrix4(place),
    '#2a2f2c'
  );
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4 + z;
    const [c, d] = [Math.cos(a) * 0.3, Math.sin(a) * 0.3];
    const at = (x: number, y: number, w: number) =>
      new THREE.Vector3(x, y, w).applyMatrix4(place).toArray();
    m.bar(at(0, c, d), at(0, -c, -d), 0.009, '#b7b9ae');
  }
}

const FRUIT = ['#ae3933', '#d59b34', '#91ab47', '#843443'] as const;

/**
 * A rambler from the garden: five canes that come over the coping, each a little further
 * than the last and drifting its own way, with its leaves along it and its flowers in
 * bunches towards the end (finShops).
 */
function rosesOnCanes(m: HouseMesh) {
  const CANES = 5;
  const top = PLOTS[0].height + 0.09;
  /** A cane from the garden side (0) over the wall to its hanging end (1). */
  const cane = (i: number, t: number): V3 => {
    const start = 144.6 + 0.35 * i + 0.1 * (chance(i, 75) - 0.5);
    const drop = 0.42 + 0.42 * chance(i, 76);
    const drift = (i - 1.6) * 0.09 + 0.3 * (chance(i, 77) - 0.4);
    if (t < 0.28) {
      const s = t / 0.28;
      return [
        FAR + T + 0.1 - (T + 0.2) * s,
        top - 0.24 + 0.36 * Math.sin((s * Math.PI) / 2),
        start + 0.05 * s,
      ];
    }
    const s = (t - 0.28) / 0.72;
    // It arches clear of the coping, then leans back on the wall.
    return [
      FAR - 0.1 - 0.1 * Math.sin(Math.PI * Math.min(1, s * 1.3)),
      top + 0.12 - drop * s ** 1.35 - 0.02 * Math.sin(s * 9),
      start + 0.05 + drift * s,
    ];
  };
  for (let i = 0; i < CANES; i++)
    for (let k = 0; k < 8; k++)
      m.bar(cane(i, k / 8), cane(i, (k + 1) / 8), 0.016 - 0.001 * k, '#5d5236');
  const beside =
    (spread: number, from: number, bunched: boolean) =>
    (u: number, v: number): readonly [V3, V3] => {
      const i = Math.min(CANES - 1, Math.floor(u * CANES));
      const s = (u * CANES) % 1;
      // Three bunches of flowers to a cane; the leaves run all along it.
      const t =
        from + (1 - from) * (bunched ? (Math.floor(s * 3) + 0.62 + 0.3 * (v - 0.5)) / 3 : s);
      const [x, y, z] = cane(i, Math.min(1, t));
      const a = v * 23 + s * 40;
      const r = spread * (0.35 + 0.65 * Math.abs(Math.sin(v * 31 + s * 17)));
      return [
        [x - Math.abs(Math.cos(a)) * r * 0.6, y + Math.sin(a) * r * 0.8, z + Math.cos(a * 1.7) * r],
        [-1, 0.45, 0.5 * Math.cos(a)],
      ];
    };
  planting(
    m,
    { leaves: 190, blooms: 0, colours: ROSES, seed: 67, leaf: 0.085, sheds: true },
    beside(0.1, 0.05, false)
  );
  planting(
    m,
    { leaves: 0, blooms: 44, colours: ROSES, seed: 68, bloom: 0.066, sheds: true },
    beside(0.07, 0.34, true)
  );
}

/** What stands about, by trade. */
function belongings(s: Finishes) {
  const m = s.trim;
  // No. 42: washing out, a bed under the garden wall, a butt for the rain.
  for (const z of [144.5, 147.66])
    m.block(-14.36, -14.28, 0, 2.26, z - 0.04, z + 0.04, '#7d5a3a', 'b');
  washing(m, [-14.32, 2.2, 144.52], [-14.32, 2.2, 147.64], [CREAM, '#8fb0b0', CREAM, '#d9939a']);
  m.block(-13.9, -11.9, 0, 0.2, LINES[0] + T, LINES[0] + 0.62, '#54402e', 'bk');
  planting(
    m,
    { leaves: 74, blooms: 26, colours: MIXED, seed: 61, leaf: 0.13, bloom: 0.09 },
    (u, v) => [
      [
        -13.86 + 1.92 * u,
        0.24 + 0.34 * Math.sin(u * 17) ** 2 * (1 - v * 0.5),
        LINES[0] + 0.2 + 0.36 * v,
      ],
      [0, 1, 0.5],
    ]
  );
  cask(m, -11.98, 144.98, 0.92);
  if (artOn('finShops')) rosesOnCanes(m);
  // Roses from the garden, over the wall to the lane.
  // ART finShops: goes when finShops is on for good (confetti on the wall, with no stem).
  else
    planting(
      m,
      { leaves: 210, blooms: 38, colours: ROSES, seed: 67, leaf: 0.11, bloom: 0.08, sheds: true },
      (u, v) => [
        [
          FAR - 0.17 - 0.06 * Math.sin(u * 29),
          1.22 - 0.8 * v * (0.45 + 0.55 * Math.sin(u * 5.3 + 0.6) ** 2),
          144.5 + 1.75 * u,
        ],
        [-1, v < 0.25 ? 0.9 : 0.2, 0],
      ]
    );
  // The baker: a winter's wood for the oven, flour, trays airing.
  logs(m, -15.3, -13, 148.27, 8, 1);
  for (const [x, z, t] of [
    [-12.1, 149.1, 0.3],
    [-12.55, 149.16, 1.3],
    [-12.3, 149.52, 2.2],
  ])
    sack(m, x, z, t);
  for (let k = 0; k < 4; k++) crate(m, -12.2, 0.01 + k * 0.17, 151.2, 0.44, 0.15, 0.68, k);
  cask(m, -15.1, 153.45, 0.86);
  // The cycle maker: wheels along the wall, a crate of parts.
  wheel(m, 158.35, 0.17);
  wheel(m, 158.98, 0.2);
  wheel(m, 159.32, 0.32);
  crate(m, -14.3, 0.01, 154.5, 0.7, 0.36, 0.5, 1);
  crate(m, -14.25, 0.38, 154.48, 0.62, 0.3, 0.46, 2);
  // The fruiterer: crates in and crates out.
  for (let k = 0; k < 6; k++) {
    const [x, z] = [-12.2 - 0.62 * Math.floor(k / 2), 165.2 - 0.74 * (k % 2)];
    const high = [2, 1, 1, 2, 1, 1][k];
    for (let y = 0; y < high; y++) crate(m, x, 0.01 + y * 0.31, z, 0.52, 0.3, 0.66, k + y);
    for (let n = 0; n < 6; n++)
      m.add(
        new THREE.OctahedronGeometry(0.085).translate(
          x - 0.13 + 0.26 * (n % 2),
          0.26 + (high - 1) * 0.31,
          z - 0.2 + 0.2 * Math.floor(n / 2)
        ),
        FRUIT[k % 4]
      );
  }
  // The cheese room: churns on a stone stand by the gate.
  m.block(-15.36, -14.86, 0, 0.42, 166.5, 168.3, COPE[1], 'b');
  m.block(-15.4, -14.82, 0.42, 0.5, 166.46, 168.34, STONE);
  const churn = [
    [0.17, 0],
    [0.175, 0.44],
    [0.1, 0.56],
    [0.1, 0.63],
    [0.125, 0.65],
    [0, 0.7],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  for (const z of [166.78, 167.26, 167.94])
    m.add(new THREE.LatheGeometry(churn, 11).translate(-15.1, 0.5, z), '#a9b0af');
}

/** Back windows with the blind down: the middle of each pane, as height and z. */
export const MEADOW_BLINDS = [
  [4.32, 145],
  [1.68, 145],
  [4.76, 151],
  [4.76, 157],
  [7.24, 158.82],
  [4.76, 164.82],
  [1.76, 169],
  [4.76, 167.18],
] as const;

/**
 * Four window cloths, painted at the ends of the plate that carries the house number.
 * The same picture is the cloth by day and what the lamp behind it shows at night, so
 * each has a brighter patch where its lamp stands and is dim at the edges.
 */
export function paintBackWindows(c: CanvasRenderingContext2D, top: number) {
  for (const [x, cloth, lamp, folds] of [
    [0, '#7d5f45', '#d9ab6c', 9], // curtains
    [102, '#6f6652', '#cdb07a', 7],
    [819, '#a08a68', '#dcb980', 0], // blinds
    [921, '#8d6a55', '#d39a66', 0],
  ] as const) {
    c.fillStyle = cloth;
    c.fillRect(x, top, 103, 108);
    const light = c.createRadialGradient(x + 58, top + 64, 4, x + 52, top + 58, 62);
    light.addColorStop(0, lamp);
    light.addColorStop(1, cloth);
    c.fillStyle = light;
    c.fillRect(x, top, 103, 108);
    c.fillStyle = 'rgba(38, 24, 16, 0.3)';
    for (let k = 0; k < folds; k++) c.fillRect(x + 4 + (k * 100) / folds, top, 4, 108);
    if (folds) c.fillRect(x + 48, top, 7, 108);
    else c.fillRect(x, top + 96, 103, 5);
  }
}

/** The yards and the back walls' own fittings, added to the row's two geometries (F2). */
export function meadowRowBacks(trim: PlotGeometry, brick: PlotGeometry) {
  const s = new Finishes();
  walls(s);
  onTheWalls(s);
  belongings(s);
  const place = new THREE.Matrix4();
  trim.parts.push(s.trim.finish(place)!);
  brick.parts.push(s.brick.finish(place)!);
  // With a season on them the vine, the bed and the roses are not in the trim (E17).
  if (s.planted) MEADOW_FLOWERS.push(rootLeaves(s.planted.finish(place)!));
}
