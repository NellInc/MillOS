import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { incidentPlace } from '../../constants/incidentPlaces';
import { MILL_BANKS_ON } from '../../constants/millBank';
import type { Vec3Tuple } from '../../constants/siteLayout';
import type { IncidentKind } from '../../stores/operationsCampaignStore';
import { PROCESS_PAD_TOP } from '../infrastructure/hallDressingLayout';
import { LENS_PAINT } from './stackLamp';
import type { TroubleLamp } from './troubleState';

/**
 * WHAT SOMEBODY PUTS OUT WHEN SOMETHING IS WRONG (B5): a folding caution board
 * with a road lamp on top, or, out in the lake, the river's own gauge post with
 * the same lamp. A picture for each kind and no words (D-012). It takes the
 * place of the glowing post, ball, ring and floating title.
 */
const PAINT = {
  board: '#e8b411',
  edge: '#b98a08',
  ink: '#17191a',
  face: '#f3ecd8',
  steel: '#8e9896',
  rubber: '#26292a',
  timber: '#6d5a44',
  weed: '#4a5236',
  white: '#ece9df',
  red: '#b3261c',
  working: '#1f5f97',
  done: '#1d7a45',
} as const;

/** The board's own size and lean, m; its feet stand at y 0. */
export const BOARD = { width: 0.6, height: 0.98, lean: 0.17, lampY: 1.045 } as const;
export const GAUGE = { height: 2.7, lampY: 2.86 } as const;

type P2 = readonly [number, number];
/** A flat figure laid on the board's face, its thickness enough to catch the light. */
function figure(points: readonly P2[], holes: readonly (readonly P2[])[] = []) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hole of holes)
    shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 6 });
}
const round = (x: number, y: number, r: number, sides = 20): P2[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [x + r * Math.cos(a), y + r * Math.sin(a)] as const;
  });
const bar = (x: number, y: number, w: number, h: number): P2[] => [
  [x - w / 2, y - h / 2],
  [x + w / 2, y - h / 2],
  [x + w / 2, y + h / 2],
  [x - w / 2, y + h / 2],
];
/** A band of even width along a line of points, for waves and wires. */
function band(line: readonly P2[], width: number): P2[] {
  const left: P2[] = [];
  const right: P2[] = [];
  line.forEach(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / l) * (width / 2);
    const ny = ((bx - ax) / l) * (width / 2);
    left.push([x + nx, y + ny]);
    right.unshift([x - nx, y - ny]);
  });
  return [...left, ...right];
}
/** One flat piece of a picture: its outline, the holes in it, and whether it is pale (a gap cut across the ink). */
type Piece = readonly [readonly P2[], readonly (readonly P2[])[], boolean?];
/** The bar that strikes a thing out, with a pale edge so that it reads across the ink. */
const struck = (from: P2, to: P2): Piece[] => [
  [band([from, to], 0.036), [], true],
  [band([from, to], 0.017), []],
];
/**
 * Each kind's picture, drawn in the triangle, about 0.24 wide with its middle at the
 * origin. One bold figure each: it is read from an aisle away, so nothing in it is
 * thinner than two fingers.
 */
const PICTURES: Readonly<Record<IncidentKind, () => readonly Piece[]>> = {
  // A bearing, seen end on, with heat coming off it.
  bearing_overheat: () => [
    [round(0, -0.034, 0.078), [round(0, -0.034, 0.042)]],
    [round(0, -0.034, 0.021, 12), []],
    ...(
      [
        [-0.05, 3],
        [0, 4],
        [0.05, 3],
      ] as const
    ).map(
      ([x, long]) =>
        [
          band(
            Array.from(
              { length: long + 1 },
              (_, i) => [x + 0.009 * Math.sin(i * 1.7 + 0.4), 0.06 + i * 0.017] as const
            ),
            0.023
          ),
          [],
        ] as const
    ),
  ],
  // Specks held back behind a barred filter.
  dust_filter_pressure: () => [
    ...[0.012, 0.056, 0.1].map((x) => [bar(x, -0.022, 0.025, 0.14), []] as const),
    ...(
      [
        [-0.038, 0.035, 0.021],
        [-0.036, -0.032, 0.024],
        [-0.092, -0.06, 0.024],
        [-0.085, 0.0, 0.017],
      ] as const
    ).map(([x, y, r]) => [round(x, y, r, 12), []] as const),
  ],
  power_sag: () => [
    [
      [
        [0.036, 0.125],
        [-0.064, -0.026],
        [-0.014, -0.026],
        [-0.032, -0.118],
        [0.068, 0.026],
        [0.016, 0.026],
      ],
      [],
    ],
  ],
  // A lorry, and the clock it has missed.
  delayed_truck: () => [
    [bar(-0.04, -0.034, 0.136, 0.082), []],
    [
      [
        [0.038, -0.075],
        [0.108, -0.075],
        [0.108, -0.034],
        [0.078, 0.004],
        [0.038, 0.004],
      ],
      [],
    ],
    [round(-0.066, -0.08, 0.026, 12), []],
    [round(0.068, -0.08, 0.026, 12), []],
    [round(0, 0.066, 0.05), [round(0, 0.066, 0.031)]],
    [bar(0, 0.076, 0.013, 0.026), []],
  ],
  // An ear of wheat struck through.
  supplier_contamination: () => [
    [bar(0, -0.05, 0.02, 0.13), []],
    ...[-1, 1].flatMap((s) =>
      [0, 1, 2].map(
        (i) =>
          [
            [
              [s * 0.005, -0.045 + i * 0.045],
              [s * 0.058, -0.012 + i * 0.045 - i * 0.002],
              [s * (0.05 - 0.008 * i), 0.032 + i * 0.045],
              [s * 0.005, 0.0 + i * 0.045],
            ] as P2[],
            [],
          ] as const
      )
    ),
    ...struck([-0.115, -0.09], [0.095, 0.045]),
  ],
  // A tied sack struck through: there are none left.
  packaging_shortage: () => [
    [
      [
        [-0.084, -0.112],
        [0.084, -0.112],
        [0.088, -0.06],
        [0.066, 0.026],
        [0.022, 0.056],
        [0.044, 0.104],
        [-0.044, 0.104],
        [-0.022, 0.056],
        [-0.066, 0.026],
        [-0.088, -0.06],
      ],
      [],
    ],
    ...struck([-0.12, -0.1], [0.1, 0.045]),
  ],
  severe_rain: () => [],
  // Two stations and the line between them, broken.
  control_network_degraded: () => [
    [bar(-0.082, -0.03, 0.07, 0.084), []],
    [bar(0.082, -0.03, 0.07, 0.084), []],
    [bar(-0.034, -0.03, 0.034, 0.024), []],
    [bar(0.034, -0.03, 0.034, 0.024), []],
    [
      band(
        [
          [-0.018, 0.03],
          [0.018, -0.09],
        ],
        0.02
      ),
      [],
    ],
  ],
};

/** The folding board: two leaning leaves, a picture on each, and a lamp's seat. */
export function createSignBoardGeometry(kind: IncidentKind): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { width: w, height: h, lean } = BOARD;
  for (const side of [1, -1]) {
    // Each leaf is drawn upright facing +z, then leant and turned to its side.
    const leaf = new PlotGeometry();
    leaf.rolled([w, h - 0.08, 0.026], [0, h / 2 + 0.05, 0], PAINT.board, 0.011, 0.05);
    leaf.box([w - 0.05, h - 0.13, 0.004], [0, h / 2 + 0.05, 0.0135], PAINT.edge);
    leaf.box([w - 0.066, h - 0.146, 0.004], [0, h / 2 + 0.05, 0.015], PAINT.board);
    for (const x of [-1, 1])
      leaf.box([0.07, 0.1, 0.034], [x * (w / 2 - 0.055), 0.045, 0], PAINT.rubber);
    // The warning triangle: ink, a pale field, and the picture in ink on it.
    const middle = h / 2 + 0.11;
    const at = (half: number, drop: number): P2[] => [
      [-half, middle - drop],
      [half, middle - drop],
      [0, middle - drop + half * 1.72],
    ];
    const add = (
      points: readonly P2[],
      holes: readonly (readonly P2[])[],
      z: number,
      colour: string
    ) => leaf.add(figure(points, holes).translate(0, 0, z), colour);
    add(at(0.262, 0.17), [], 0.017, PAINT.ink);
    add(at(0.222, 0.15), [], 0.0185, PAINT.face);
    const placed = (x: number, y: number): P2 => [x * 1.2, middle - 0.024 + y * 1.2];
    let over = 0.0205;
    for (const [points, holes, pale] of PICTURES[kind]()) {
      if (pale) over += 0.0015;
      add(
        points.map(([x, y]) => placed(x, y)),
        holes.map((hole) => hole.map(([x, y]) => placed(x, y))),
        over,
        pale ? PAINT.face : PAINT.ink
      );
      if (pale) over += 0.0015;
    }
    // Two reflective bars below, so the board shows from the side of the triangle nobody reads.
    for (let i = 0; i < 4; i++)
      leaf.box(
        [0.095, 0.05, 0.004],
        [-0.189 + i * 0.126, 0.225, 0.018],
        i % 2 ? PAINT.ink : PAINT.white
      );
    const panel = leaf.finish();
    panel.rotateX(-lean).translate(0, 0, lean * h * 0.98 + 0.004);
    if (side < 0) panel.rotateY(Math.PI);
    g.parts.push(panel);
  }
  // Hinge, handle and the lamp's clip along the top.
  g.box([w * 0.72, 0.03, 0.05], [0, h - 0.0, 0], PAINT.rubber);
  g.box([0.12, 0.045, 0.1], [0, h + 0.016, 0], PAINT.steel);
  g.beam([-w / 2 + 0.02, 0.24, 0.115], [-w / 2 + 0.02, 0.24, -0.115], 0.012, PAINT.steel);
  g.beam([w / 2 - 0.02, 0.24, 0.115], [w / 2 - 0.02, 0.24, -0.115], 0.012, PAINT.steel);
  return g.finish();
}

/**
 * What has been done about it, hung low on both faces, so the state reads by
 * shape and never by the lamp's colour alone: a spanner on blue once somebody
 * has answered, a tick on green once it is under control.
 */
export function createAnswerCardGeometry(
  answer: 'acknowledged' | 'mitigated',
  gauge = false
): THREE.BufferGeometry {
  const g = new PlotGeometry();
  for (const side of [1, -1]) {
    const card = new PlotGeometry();
    card.rolled([0.27, 0.27, 0.014], [0, 0, 0], PAINT.white, 0.006, 0.04);
    card.box(
      [0.238, 0.238, 0.004],
      [0, 0, 0.0075],
      answer === 'mitigated' ? PAINT.done : PAINT.working
    );
    const mark: readonly (readonly P2[])[] =
      answer === 'mitigated'
        ? [
            [
              [-0.082, -0.006],
              [-0.056, 0.022],
              [-0.024, -0.012],
              [0.058, 0.076],
              [0.086, 0.048],
              [-0.024, -0.07],
            ],
          ]
        : [
            // An open-ended spanner, head up and to the right.
            band(
              [
                [-0.066, -0.066],
                [0.03, 0.03],
              ],
              0.036
            ),
            [
              [0.012, 0.034],
              [0.014, 0.068],
              [0.04, 0.09],
              [0.072, 0.09],
              [0.042, 0.06],
              [0.06, 0.042],
              [0.09, 0.072],
              [0.09, 0.04],
              [0.068, 0.014],
              [0.034, 0.012],
            ],
            round(-0.066, -0.066, 0.03, 14),
          ];
    for (const points of mark) card.add(figure(points).translate(0, 0, 0.0085), PAINT.white);
    // Its two hooks over the board's rail.
    for (const x of [-0.08, 0.08]) card.box([0.016, 0.05, 0.02], [x, 0.14, -0.002], PAINT.steel);
    const panel = card.finish();
    if (gauge) panel.translate(0, 0.98, 0.15);
    else {
      const y = 0.225;
      panel
        .translate(0, y, 0.031)
        .rotateX(-BOARD.lean)
        .translate(0, 0, BOARD.lean * BOARD.height * 0.98 + 0.004);
    }
    if (side < 0) panel.rotateY(Math.PI);
    g.parts.push(panel);
  }
  return g.finish();
}

/** The river's gauge: a timber pile with a graduated board on each face, red above the safe mark. */
export function createGaugePostGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { height } = GAUGE;
  g.box([0.2, height + 2.1, 0.2], [0, height / 2 - 1.05, 0], PAINT.timber);
  g.box([0.215, 0.5, 0.215], [0, 0.02, 0], PAINT.weed);
  for (const s of [-1, 1]) {
    for (const turn of [0, Math.PI / 2]) {
      const face = new PlotGeometry();
      face.box([0.26, 2.3, 0.02], [0, 1.45, 0.112], PAINT.white);
      face.box([0.26, 0.78, 0.006], [0, 2.21, 0.123], PAINT.red);
      // Blocks of a tenth of a metre, stepping side to side like the rungs of an E.
      for (let i = 0; i < 22; i++)
        face.box(
          [i % 5 === 0 ? 0.2 : 0.11, 0.048, 0.006],
          [i % 5 === 0 ? 0.018 : i % 2 ? 0.05 : -0.05, 0.39 + i * 0.1, 0.127],
          i > 14 ? PAINT.white : PAINT.ink
        );
      const panel = face.finish();
      panel.rotateY(turn + (s < 0 ? Math.PI : 0));
      g.parts.push(panel);
    }
  }
  g.box([0.3, 0.05, 0.3], [0, height + 0.02, 0], PAINT.steel);
  g.box([0.12, 0.07, 0.12], [0, height + 0.07, 0], PAINT.steel);
  return g.finish();
}

/** The lamp's own box and bezel on top; its lenses are `createSignGlassGeometry`. */
export function createSignLampGeometry(): THREE.BufferGeometry {
  const body = new PlotGeometry();
  body.rolled([0.13, 0.1, 0.075], [0, -0.01, 0], PAINT.board, 0.014, 0.05);
  body.add(
    new THREE.CylinderGeometry(0.098, 0.098, 0.07, 22).rotateX(Math.PI / 2).translate(0, LAMP.y, 0),
    PAINT.rubber
  );
  return body.finish();
}

/** Where the lamp's middle is over its seat, and how wide its lens and the glow round it are, m. */
const LAMP = { y: 0.115, radius: 0.082, glow: 0.27 } as const;
/** The bulb seen through each colour of lens. */
const BULB = { red: '#ffd2b4', amber: '#fff0c4', green: '#e2ffe4' } as const;
/** Half-width, how far it stands out, gain, how much of it is bulb, how solid it is. */
type Ring = readonly [number, number, number, number, number];
const DOME: readonly Ring[] = [
  [0, 0.034, 1.14, 1, 1],
  [0.018, 0.0338, 1.14, 0.9, 1],
  [0.034, 0.032, 1.1, 0.42, 1],
  [0.052, 0.0265, 1.02, 0.12, 1],
  [0.07, 0.016, 0.86, 0, 1],
  [LAMP.radius, 0, 0.72, 0, 1],
];
const GLOW: readonly Ring[] = [
  [0.05, 0.05, 1.1, 0.1, 0.5],
  [0.09, 0.052, 1, 0, 0.42],
  [0.13, 0.052, 1, 0, 0.21],
  [0.19, 0.05, 1, 0, 0.07],
  [LAMP.glow, 0.046, 1, 0, 0],
];
/** The soft dark a board's feet stand in: how far past them, and how deep. */
const SHADE: readonly (readonly [number, number])[] = [
  [-0.12, 0.44],
  [0, 0.54],
  [0.05, 0.33],
  [0.13, 0.11],
  [0.24, 0],
];

/**
 * All of a sign that is see-through, for one draw: the lamp's two lenses, a dome each side
 * of its case, and the dark on the floor under the board's feet. Unlit (`lit` null) a lens
 * is dull plastic. Lit, it has a white-hot bulb in its middle and a soft glow about it, and
 * both go with its blink. The corners' colours multiply the lamp's own; the fourth is how
 * solid each is.
 */
export function createSignGlassGeometry(
  lit: TroubleLamp | null,
  board: boolean
): THREE.BufferGeometry {
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const own = lit && LENS_PAINT[lit].on;
  const bulb = lit && new THREE.Color(BULB[lit]);
  const channels = ['r', 'g', 'b'] as const;
  const sides = 24;
  const rings = (count: number, put: (ring: number, angle: number) => void, up: boolean) => {
    const from = position.length / 3;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < sides; k++) put(i, ((k + (up ? 0.5 : 0)) / sides) * Math.PI * 2);
    for (let i = 1; i < count; i++)
      for (let k = 0; k < sides; k++) {
        const a = from + (i - 1) * sides + k;
        const b = from + (i - 1) * sides + ((k + 1) % sides);
        if (up) index.push(a, b, a + sides, b, b + sides, a + sides);
        else index.push(a, a + sides, b, b, a + sides, b + sides);
      }
  };
  for (const side of [1, -1])
    for (const section of lit ? [DOME, GLOW] : [DOME])
      rings(
        section.length,
        (i, a) => {
          const [r, out, gain, share, solid] = section[i];
          position.push(side * r * Math.cos(a), LAMP.y + r * Math.sin(a), side * (0.036 + out));
          for (const c of channels)
            colour.push(own && bulb ? gain * (1 - share + (share * bulb[c]) / own[c]) : gain);
          colour.push(solid);
        },
        false
      );
  if (board) {
    const [halfX, halfZ] = [BOARD.width / 2 - 0.02, BOARD.lean * BOARD.height * 0.98 + 0.02];
    rings(
      SHADE.length,
      (i, a) => {
        const [past, deep] = SHADE[i];
        // The innermost ring is drawn together in the middle, so no floor shows bright in it.
        const round = 0.12 + past;
        const wide = i === 0 ? 0 : 1;
        position.push(
          wide * (Math.sign(Math.cos(a)) * (halfX - 0.12) + round * Math.cos(a)),
          0.036 - BOARD.lampY,
          wide * (Math.sign(Math.sin(a)) * (halfZ - 0.12) + round * Math.sin(a))
        );
        colour.push(0, 0, 0, deep);
      },
      true
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** From an incident's own place to its board, m: clear of a mill's spill, and off the way out. */
const BESIDE_MILL = MILL_BANKS_ON
  ? ({ x: 0.25, z: -0.55 } as const) // a bank's incident is at its front, a ring's width off (B11)
  : ({ x: 0.25, z: 1.15 } as const); // ART B11: goes when B11 is on for good
const OFF_THE_WAY_OUT = -1.35;
/** The gallery deck lies this far under a sifter's incident. */
const DECK_DROP = 0.23;
/** The ground outside; indoors it only sinks the rubber feet a little. */
const GROUND = -0.02;

/**
 * Where an incident's board stands: the incident's own place, set on the floor
 * that is really there. By a mill it comes round to the front corner, in reach
 * of the stand the walk leads to; at the east door it stands beside the
 * step-free way out, which the old marker stood in.
 */
export function signPlace(kind: IncidentKind, machineId?: string | null): Vec3Tuple {
  const [x, y, z] = incidentPlace(kind, machineId);
  switch (kind) {
    case 'bearing_overheat':
      return [x + BESIDE_MILL.x, PROCESS_PAD_TOP, z + BESIDE_MILL.z];
    case 'packaging_shortage':
      return [x + 0.4, PROCESS_PAD_TOP, z];
    case 'dust_filter_pressure':
      return [x, y - DECK_DROP, z];
    case 'severe_rain':
      return [x, y, z];
    case 'control_network_degraded':
      return [x, GROUND, z + OFF_THE_WAY_OUT];
    default:
      return [x, GROUND, z];
  }
}
