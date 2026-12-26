/**
 * THE PETROL SHOP'S MACHINES (art entry F13), in station-local metres: smooth
 * cases for the slush machine, the roller grill, the till and the card reader,
 * an open magazine rack, the back of the coffee machine, and the words on the
 * shop's boards. All of it is laid into the shop's own batches; only the two
 * screws of slush are drawn apart, because they turn.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { strokedLetters } from '../yardLife/plateLetters';

type V3 = [number, number, number];
/** The shop's own ways to make a painted piece (`StationRetailDetails`). */
export interface ShopKit {
  readonly box: (size: V3, at: V3, colour: string, radius?: number) => THREE.BufferGeometry;
  readonly styled: (
    shape: THREE.BufferGeometry,
    colour: string,
    tile?: number
  ) => THREE.BufferGeometry;
  /** True for the plain kit that is seen from 30 m. */
  readonly far: boolean;
}

const STEEL = '#c3c8c1';
const STEEL_DARK = '#7f8984';
const INK = '#1f2725';
const CREAM = '#ece1c8';
const FLAME = '#c24a28';
const EMERALD = '#1d5a49';
const BRASS = '#c29b42';
const OAK = '#a5764a';
const OAK_DARK = '#5a4130';

/** Middles of the two tanks. The machine stands at x -10.17, z -2, taps toward +z. */
export const SLUSH_TANKS = [-10.32, -10.02] as const;
const MACHINE = { x: -10.17, z: -2, front: -1.75 } as const;
const TANK = { half: 0.139, floor: 1.002, wall: 1.185, back: -2.2, front: -1.795 } as const;
/** The screw that turns in each tank: where its axis lies, how far it reaches, and its twist. */
const SCREW = { y: 1.137, radius: 0.12, back: -2.185, front: -1.812, twist: 44 } as const;
const SLUSH = [
  { deep: '#8f0713', ice: '#f2564e' },
  { deep: '#083f8f', ice: '#58b4f0' },
] as const;

/** Half round over straight sides, from the right foot over the top to the left foot. */
function tankOutline(half: number, floor: number, wall: number, steps: number): THREE.Vector2[] {
  const line = [new THREE.Vector2(half, floor)];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    line.push(new THREE.Vector2(Math.cos(a) * half, wall + Math.sin(a) * half));
  }
  line.push(new THREE.Vector2(-half, floor));
  return line;
}

function sheet(position: number[], normal: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  return g;
}

/** The outline drawn out along z, with its front closed. */
function tankSkin(x: number, outline: readonly THREE.Vector2[], back: number, front: number) {
  const position: number[] = [];
  const normal: number[] = [];
  for (let i = 0; i + 1 < outline.length; i++) {
    const [a, b] = [outline[i], outline[i + 1]];
    const [nx, ny] = new THREE.Vector2(b.y - a.y, a.x - b.x).normalize().toArray();
    for (const [p, z] of [
      [a, front],
      [a, back],
      [b, front],
      [b, front],
      [a, back],
      [b, back],
    ] as const) {
      position.push(x + p.x, p.y, z);
      normal.push(nx, ny, 0);
    }
  }
  const skin = sheet(position, normal);
  const face = new THREE.ShapeGeometry(new THREE.Shape([...outline])).toNonIndexed();
  face.translate(x, 0, front);
  const whole = mergeGeometries([skin, face]);
  if (!whole) throw new Error('A slush tank whose panes do not match');
  skin.dispose();
  face.dispose();
  return whole;
}

export function slushGlass(kit: ShopKit): THREE.BufferGeometry[] {
  const outline = tankOutline(TANK.half, TANK.floor, TANK.wall, 14);
  return SLUSH_TANKS.map((x) => kit.styled(tankSkin(x, outline, TANK.back, TANK.front), '#ffffff'));
}

/** What lies still: the pool of slush on the tank's floor, and the frost above it on the back wall. */
export function slushPool(kit: ShopKit): THREE.BufferGeometry[] {
  return SLUSH_TANKS.flatMap((x, i) => {
    const half = TANK.half - 0.006;
    const pool = tankOutline(half, TANK.floor, 1.075, 8).map(
      // A low mound, higher against the walls where the screw has pushed it.
      (p) => new THREE.Vector2(p.x, Math.min(p.y, 1.112 + 0.022 * Math.abs(p.x / half)))
    );
    return [
      kit.styled(tankSkin(x, pool, TANK.back + 0.004, SCREW.front - 0.012), SLUSH[i].deep),
      kit.styled(
        tankSkin(x, tankOutline(half, TANK.floor, TANK.wall, 8), TANK.back, TANK.back + 0.006),
        '#d5dcd8'
      ),
    ];
  });
}

/** One screw of frozen slush about its own axis (the z axis), for the mesh at `slushScrewPlace`. */
export function slushScrew(kit: ShopKit, tank: 0 | 1): THREE.BufferGeometry {
  const around = 28;
  const along = 26;
  const long = SCREW.front - SCREW.back;
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const deep = new THREE.Color(SLUSH[tank].deep);
  const ice = new THREE.Color(SLUSH[tank].ice);
  const at = new THREE.Color();
  const ridge = (turn: number, z: number) =>
    Math.pow(0.5 + 0.5 * Math.sin(turn - z * SCREW.twist), 2.2);
  // On the front end the thread runs in as three curling arms, so that the turning shows.
  const arms = (turn: number, ring: number) =>
    THREE.MathUtils.smoothstep(Math.sin(turn * 3 - ring * 1.15), -0.25, 0.45);
  const put = (turn: number, z: number, reach: number, high: number) => {
    position.push(Math.cos(turn) * reach, Math.sin(turn) * reach, z);
    // Crystals: a little salt and pepper over the thread, the same every time.
    const grain = (((Math.sin(turn * 91.7 + z * 517.3) * 4375.5) % 1) + 1) % 1;
    at.copy(deep)
      .lerp(ice, Math.min(1, high * 0.82 + grain * 0.12))
      .toArray(colour, colour.length);
  };
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= around; i++) {
      const z = (j / along) * long;
      const turn = (i / around) * Math.PI * 2;
      const high = ridge(turn, z);
      // The front end is rounded off, as slush lies against the glass.
      const nose = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (z - long + 0.03) / 0.03), 2)));
      put(turn, z, (SCREW.radius - 0.021 * (1 - high)) * (0.72 + 0.28 * nose), high);
    }
  const row = around + 1;
  for (let j = 0; j < along; j++)
    for (let i = 0; i < around; i++) {
      const a = j * row + i;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const rings = 5;
  const first = position.length / 3;
  for (let k = 0; k <= rings; k++)
    for (let i = 0; i <= around; i++) {
      const turn = (i / around) * Math.PI * 2;
      const reach = 1 - k / rings;
      const high = arms(turn, k);
      put(
        turn,
        long + 0.004 * (1 - reach) - 0.007 * (1 - high) * Math.min(1, k) * reach,
        SCREW.radius * 0.72 * reach,
        high
      );
    }
  for (let k = 0; k < rings; k++)
    for (let i = 0; i < around; i++) {
      const a = first + k * row + i;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  g.computeVertexNormals();
  kit.styled(g, '#ffffff');
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.name = `slush-screw-${tank}`;
  // Two blades of white plastic on the front end: they are what the eye follows round.
  const parts = [
    g,
    kit.box([0.186, 0.02, 0.009], [0, 0, long + 0.006], '#f4efe2', 0.003),
    kit.box([0.02, 0.186, 0.009], [0, 0, long + 0.006], '#f4efe2', 0.003),
  ].map((part) => (part.index ? part.toNonIndexed() : part));
  const screw = mergeGeometries(parts);
  if (!screw) throw new Error('A slush screw whose blades do not match');
  screw.name = g.name;
  [g, ...parts].forEach((part) => part.dispose());
  return screw;
}
export const slushScrewPlace = (tank: 0 | 1): V3 => [SLUSH_TANKS[tank], SCREW.y, SCREW.back];

/** Words of flat strokes, `height` tall about `at`, read from the side `yaw` turns them to. */
function words(kit: ShopKit, text: string, height: number, at: V3, colour: string, yaw = 0) {
  return kit.styled(
    strokedLetters(text, height, 0.8)
      .rotateY(yaw)
      .translate(...at),
    colour
  );
}

/** The rim of a tank's front and back pane: thick clear plastic seen on its edge. */
function rim(kit: ShopKit, x: number, z: number): THREE.BufferGeometry {
  const line = tankOutline(TANK.half, TANK.floor, TANK.wall, kit.far ? 5 : 12);
  const curve = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i + 1 < line.length; i++)
    curve.add(
      new THREE.LineCurve3(
        new THREE.Vector3(x + line[i].x, line[i].y, z),
        new THREE.Vector3(x + line[i + 1].x, line[i + 1].y, z)
      )
    );
  return kit.styled(new THREE.TubeGeometry(curve, kit.far ? 10 : 16, 0.0052, 4), '#dbe6e2');
}

function slushMachine(kit: ShopKit, p: THREE.BufferGeometry[]) {
  const { x, z, front } = MACHINE;
  const b = (s: V3, a: V3, c: string, r = 0.006) => p.push(kit.box(s, a, c, r));
  // Feet, plinth, one smooth case with soft corners, a steel waist, the cooler's head, the deck.
  b([0.62, 0.07, 0.42], [x, 0.115, z], INK);
  b([0.7, 0.5, 0.5], [x, 0.395, z], FLAME, 0.03);
  b([0.706, 0.022, 0.506], [x, 0.655, z], STEEL, 0.004);
  b([0.7, 0.3, 0.5], [x, 0.814, z], CREAM, 0.028);
  b([0.71, 0.034, 0.51], [x, 0.981, z], STEEL, 0.01);
  // Front: a door set in, its louvres, and the name.
  b([0.56, 0.36, 0.012], [x, 0.385, front + 0.002], '#a63c1f', 0.004);
  for (let i = 0; i < (kit.far ? 0 : 6); i++)
    b([0.44, 0.011, 0.014], [x, 0.24 + i * 0.024, front + 0.009], '#5e2110', 0.003);
  b([0.016, 0.1, 0.02], [x + 0.255, 0.43, front + 0.014], STEEL, 0.005);
  // Louvres on both sides.
  for (const side of [-1, 1])
    for (let i = 0; i < (kit.far ? 0 : 6); i++)
      b([0.012, 0.012, 0.3], [x + side * 0.351, 0.26 + i * 0.032, z], '#7c2a14', 0.003);
  // Tanks: rims, lids with a knob, and the light box that says what it is.
  for (const tank of SLUSH_TANKS) {
    p.push(rim(kit, tank, TANK.front), rim(kit, tank, TANK.back));
    b([0.29, 0.02, 0.022], [tank, TANK.floor + 0.006, TANK.front + 0.004], INK, 0.004);
    b([0.15, 0.022, 0.3], [tank, TANK.wall + TANK.half + 0.006, z], INK);
    b([0.05, 0.026, 0.05], [tank, TANK.wall + TANK.half + 0.028, z], BRASS);
    // The steel shaft and its bearing on the front pane.
    p.push(
      kit.styled(
        new THREE.CylinderGeometry(0.02, 0.024, 0.02, kit.far ? 6 : 14)
          .rotateX(Math.PI / 2)
          .translate(tank, SCREW.y, TANK.front + 0.008),
        STEEL
      )
    );
  }
  for (const side of [-1, 1])
    b([0.022, 0.46, 0.022], [x + side * 0.3, 1.22, z - 0.226], STEEL_DARK, 0.004);
  b([0.68, 0.24, 0.05], [x, 1.52, z - 0.226], EMERALD, 0.016);
  for (const face of [-0.2, -0.252]) b([0.64, 0.2, 0.006], [x, 1.52, z + face], CREAM, 0.002);
  if (kit.far) return;
  p.push(words(kit, 'SLUSH', 0.11, [x, 0.5, front + 0.0095], CREAM));
  for (const [i, [letter, colour]] of (
    [
      ['S', '#c2202a'],
      ['L', '#1b6fb8'],
      ['U', '#c2202a'],
      ['S', '#1b6fb8'],
      ['H', '#c2202a'],
    ] as const
  ).entries())
    p.push(
      words(kit, letter, 0.125, [x + (i - 2) * 0.114, 1.52, z - 0.1955], colour),
      // And on the back, for whoever comes in at the door.
      words(kit, letter, 0.125, [x - (i - 2) * 0.114, 1.52, z - 0.2575], colour, Math.PI)
    );
}

function grill(kit: ShopKit, p: THREE.BufferGeometry[]) {
  const b = (s: V3, a: V3, c: string, r = 0.006) => p.push(kit.box(s, a, c, r));
  // Cupboard to y 0.7, then the steel case that carries the rollers (their axles at 1.1).
  b([0.58, 0.59, 0.47], [-10, 0.405, -0.5], EMERALD, 0.026);
  b([0.51, 0.1, 0.4], [-10, 0.13, -0.5], INK);
  b([0.6, 0.35, 0.5], [-10, 0.875, -0.5], STEEL, 0.03);
  b([0.606, 0.016, 0.506], [-10, 0.735, -0.5], STEEL_DARK, 0.004);
  // The tray under the rollers, turned up at its rim.
  b([0.61, 0.03, 0.51], [-10, 1.064, -0.5], STEEL, 0.012);
  b([0.52, 0.006, 0.44], [-10, 1.081, -0.5], INK, 0.002);
  // Doors on the two sides a customer sees, each a panel with a pull.
  b([0.4, 0.42, 0.012], [-10, 0.42, -0.264], '#236b57', 0.004);
  b([0.14, 0.018, 0.022], [-10, 0.592, -0.252], BRASS, 0.005);
  b([0.012, 0.42, 0.34], [-10.291, 0.42, -0.5], '#236b57', 0.004);
  b([0.022, 0.018, 0.12], [-10.302, 0.592, -0.5], BRASS, 0.005);
  if (kit.far) return;
  for (const [text, y] of [
    ['HOT', 0.935],
    ['DOGS', 0.835],
  ] as const) {
    p.push(words(kit, text, 0.068, [-10, y, -0.2485], FLAME));
    p.push(words(kit, text, 0.068, [-10.3015, y, -0.5], FLAME, -Math.PI / 2));
  }
}

function till(kit: ShopKit, p: THREE.BufferGeometry[]) {
  const b = (s: V3, a: V3, c: string, r = 0.006) => p.push(kit.box(s, a, c, r));
  // Cash drawer, then a body whose deck rises toward the customer. Same outline as
  // the model it replaces, so the keys and both displays keep their seats.
  b([0.5, 0.085, 0.4], [-9, 1.0925, -1], '#2b3436', 0.012);
  const side = new THREE.Shape(
    [
      [-0.246, 0],
      [0.246, 0],
      [0.246, 0.212],
      [0.238, 0.219],
      [-0.232, 0.092],
      [-0.246, 0.08],
    ].map(([x, y]) => new THREE.Vector2(x, y))
  );
  const body = new THREE.ExtrudeGeometry(side, {
    depth: 0.38,
    bevelEnabled: !kit.far,
    bevelSize: 0.004,
    bevelThickness: 0.008,
    bevelSegments: 1,
  });
  p.push(kit.styled(body.translate(-9, 1.128, -1.19), '#3b4749'));
  if (kit.far) return;
  const lean = Math.atan(0.27);
  const deck = (x: number, z: number, size: V3, colour: string, lift: number) =>
    p.push(
      kit
        .box(size, [0, 0, 0], colour, 0.003)
        .rotateZ(lean)
        .translate(-9 + x, 1.2825 + x * 0.27 + lift, -1 + z)
    );
  // Key bed, a pay key, department keys in colour, and a wrist rest.
  deck(-0.085, 0.0, [0.2, 0.008, 0.33], '#222a2b', 0.003);
  for (let row = 0; row < 3; row++) {
    const x = -0.14 + row * 0.05;
    deck(x, 0.085, [0.042, 0.011, 0.037], ['#4f8f6b', '#c7a03e', '#5b87a8'][row], 0.009);
    deck(x, -0.115, [0.042, 0.011, 0.037], ['#b5513d', '#8d9a94', '#8d9a94'][row], 0.009);
  }
  deck(-0.09, 0.133, [0.142, 0.011, 0.04], '#3f9d63', 0.009);
  // Figures on the nine cream keys, read from where the shopkeeper stands.
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const x = -0.14 + (2 - row) * 0.05;
    const figure = strokedLetters('789456123'[i], 0.02, 0.7)
      .rotateX(-Math.PI / 2)
      .rotateY(-Math.PI / 2)
      .rotateZ(lean)
      .translate(-9 + x, 1.2825 + x * 0.27 + 0.0128, -1.063 + (i % 3) * 0.047);
    p.push(kit.styled(figure, '#28302e'));
  }
  // The shopkeeper's screen on its neck, tipped back a little.
  b([0.03, 0.09, 0.05], [-8.83, 1.37, -1], '#2b3436', 0.008);
  p.push(
    kit
      .box([0.03, 0.2, 0.31], [0, 0, 0], '#2b3436', 0.012)
      .rotateZ(-0.2)
      .translate(-8.84, 1.475, -1)
  );
}

/** Lit faces, for the shop's own unlit display batch: the shopkeeper's screen and the card reader's. */
export function shopScreens(kit: ShopKit): THREE.BufferGeometry[] {
  const lit = (shape: THREE.BufferGeometry, colour: string, out: number) =>
    kit.styled(
      shape
        .rotateY(-Math.PI / 2)
        .translate(-0.0155 - out, 0, 0)
        .rotateZ(-0.2)
        .translate(-8.84, 1.475, -1),
      colour
    );
  const reader = (shape: THREE.BufferGeometry, colour: string, out: number) =>
    kit.styled(
      shape
        .rotateX(-Math.PI / 2)
        .rotateY(-Math.PI / 2)
        .translate(-9, 1.1435 + out, -0.337),
      colour
    );
  const line = (text: string, height: number, x: number, y: number) =>
    strokedLetters(text, height, 0.7).translate(x, y, 0);
  return [
    lit(new THREE.PlaneGeometry(0.28, 0.17), '#0d2b2c', 0),
    lit(new THREE.PlaneGeometry(0.28, 0.034).translate(0, 0.068, 0), '#2c7a62', 0.001),
    lit(line('DEAD DINO', 0.017, 0, 0.068), '#d8f3df', 0.002),
    lit(line('TOTAL', 0.02, -0.072, 0.018), '#8fd6b2', 0.002),
    lit(line('\u00a34.20', 0.044, 0.03, -0.034), '#c8f5d6', 0.002),
    reader(new THREE.PlaneGeometry(0.04, 0.1), '#8fc7ae', 0),
  ];
}

function cardReader(kit: ShopKit, p: THREE.BufferGeometry[]) {
  p.push(kit.box([0.15, 0.062, 0.2], [-9, 1.108, -0.4], '#2b3436', 0.018));
  p.push(kit.box([0.17, 0.024, 0.22], [-9, 1.068, -0.4], INK));
  // A card left in the slot at the reader's near end.
  p.push(kit.box([0.054, 0.003, 0.07], [-9, 1.112, -0.515], '#c9a245', 0.001));
}

const RACK = { x: -10.5, z: 3, half: 0.4, low: 0.09, top: 1.2 } as const;
/** Three open shelves that step back as they rise. y of the board, z of its front lip. */
const SHELVES = [
  [0.2, 3.185],
  [0.52, 3.15],
  [0.84, 3.115],
] as const;
const LEAN = 0.27;

function rack(kit: ShopKit, p: THREE.BufferGeometry[]) {
  const { x, z, half, low, top } = RACK;
  const b = (s: V3, a: V3, c: string, r = 0.006) => p.push(kit.box(s, a, c, r));
  b([half * 2, 0.03, 0.4], [x, top - 0.015, z], OAK, 0.006);
  b([half * 2 - 0.03, 0.045, 0.37], [x, low + 0.022, z], OAK_DARK, 0.006);
  b([half * 2 - 0.05, top - low - 0.05, 0.016], [x, (top + low) / 2, z - 0.186], OAK_DARK, 0.003);
  for (const side of [-1, 1]) {
    const edge = x + side * (half - 0.018);
    for (const depth of [-0.182, 0.182])
      b([0.034, top - low - 0.02, 0.034], [edge, (top + low) / 2 - 0.004, z + depth], OAK, 0.006);
    for (const [y] of SHELVES) b([0.016, 0.03, 0.34], [edge, y + 0.03, z], OAK, 0.004);
  }
  for (const [y, lip] of SHELVES) {
    const deep = lip - (z - 0.18);
    b([half * 2 - 0.06, 0.014, deep], [x, y, lip - deep / 2], OAK, 0.003);
    b([half * 2 - 0.06, 0.05, 0.012], [x, y + 0.022, lip], BRASS, 0.004);
  }
  // Magazines behind the ones in front: page edges, a little out of line.
  const cover = 0.24;
  for (const [row, [y, lip]] of SHELVES.entries())
    for (let i = 0; i < 3; i++)
      for (let copy = 0; copy < (kit.far ? 1 : 3); copy++)
        p.push(
          kit
            .box(
              [0.226, cover + (copy === 0 ? 0 : 0.008), 0.007],
              [0, cover / 2, 0],
              ['#efe6d0', '#4f6f78', '#a85a3c'][(copy + row + i) % 3],
              0.001
            )
            .rotateX(-LEAN)
            .translate(x + (i - 1) * 0.236, y + 0.012, lip - 0.022 - copy * 0.0095)
        );
}

/** The covers that face out, for the shop's print batch: `tiles` are cells of its picture. */
export function rackCovers(kit: ShopKit): THREE.BufferGeometry[] {
  const tiles = [10, 11, 12, 12, 15, 10, 11, 12, 11];
  // The coffee machine's own poster, on the side the shop sees.
  const poster = kit.styled(
    new THREE.PlaneGeometry(0.4, 0.42).translate(-9.56, 1.6, -3.0805),
    '#ffffff',
    15
  );
  const covers = SHELVES.flatMap(([y, lip], row) =>
    [0, 1, 2].map((i) =>
      kit.styled(
        new THREE.PlaneGeometry(0.224, 0.236)
          .translate(0, 0.12, 0.0046)
          .rotateX(-LEAN)
          .translate(RACK.x + (i - 1) * 0.236, y + 0.012, lip - 0.022),
        '#ffffff',
        tiles[row * 3 + i]
      )
    )
  );
  return [poster, ...covers];
}

/** Service side of the coffee machine: its model stays, and is blank from every side but the front. */
function coffeeBack(kit: ShopKit, p: THREE.BufferGeometry[]) {
  const b = (s: V3, a: V3, c: string, r = 0.006) => p.push(kit.box(s, a, c, r));
  const x = -9.96;
  const z = -3.5;
  // Two doors on the side toward the shop, hinged at the wall, with a gap between.
  b([0.016, 0.92, 0.62], [x - 0.002, 1.56, z], CREAM, 0.005);
  b([0.016, 0.84, 0.62], [x - 0.002, 0.63, z], '#d9cdb2', 0.005);
  b([0.012, 0.05, 0.64], [x - 0.004, 1.075, z], EMERALD, 0.004);
  if (kit.far) return;
  for (const y of [1.3, 1.86, 0.34, 0.92])
    b([0.02, 0.07, 0.022], [x - 0.012, y, z - 0.3], STEEL, 0.004);
  for (const y of [1.56, 0.66]) b([0.03, 0.15, 0.02], [x - 0.02, y, z + 0.25], STEEL, 0.006);
  // Louvres low down, where the warm air goes out, and a filter's grille high up.
  for (let i = 0; i < 8; i++)
    b([0.014, 0.012, 0.4], [x - 0.013, 0.3 + i * 0.03, z - 0.02], '#5d5a4e', 0.003);
  for (let i = 0; i < 4; i++)
    b([0.014, 0.012, 0.4], [x - 0.013, 1.86 + i * 0.03, z - 0.02], '#5d5a4e', 0.003);
  b([0.01, 0.2, 0.44], [x - 0.012, 1.6, z - 0.02], EMERALD, 0.003);
  p.push(words(kit, 'COFFEE', 0.062, [x - 0.019, 1.632, z - 0.02], CREAM, -Math.PI / 2));
  p.push(words(kit, 'FRESH BEANS', 0.026, [x - 0.019, 1.545, z - 0.02], BRASS, -Math.PI / 2));
  // A pressure dial and a rating plate.
  p.push(
    kit.styled(
      new THREE.CylinderGeometry(0.036, 0.036, 0.012, 18)
        .rotateZ(Math.PI / 2)
        .translate(x - 0.014, 1.38, z - 0.12),
      STEEL
    ),
    kit.styled(
      new THREE.CircleGeometry(0.029, 18)
        .rotateY(-Math.PI / 2)
        .translate(x - 0.0208, 1.38, z - 0.12),
      '#f4efe0'
    )
  );
  b([0.004, 0.022, 0.004], [x - 0.0215, 1.388, z - 0.114], FLAME, 0.001);
  b([0.004, 0.05, 0.1], [x - 0.0115, 1.38, z + 0.06], STEEL_DARK, 0.001);
  // The two narrow sides: an upper and a lower door in enamel, the band between, a latch and vents.
  for (const side of [-1, 1]) {
    const at = z + side * 0.404;
    b([0.6, 0.92, 0.016], [x + 0.4, 1.56, at], CREAM, 0.005);
    b([0.6, 0.84, 0.016], [x + 0.4, 0.63, at], '#d9cdb2', 0.005);
    b([0.62, 0.05, 0.012], [x + 0.4, 1.075, at], EMERALD, 0.004);
    for (const y of [1.2, 0.95])
      b([0.12, 0.02, 0.024], [x + 0.4, y, at + side * 0.014], STEEL, 0.006);
    for (let i = 0; i < 8; i++)
      b([0.42, 0.012, 0.014], [x + 0.4, 0.3 + i * 0.03, at + side * 0.011], '#5d5a4e', 0.003);
    if (side > 0) b([0.43, 0.45, 0.01], [x + 0.4, 1.6, at + 0.009], EMERALD, 0.004);
  }
}

/** Everything that stands still, for the shop's hardware batch. */
export function shopMachines(kit: ShopKit): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  slushMachine(kit, p);
  grill(kit, p);
  till(kit, p);
  cardReader(kit, p);
  rack(kit, p);
  coffeeBack(kit, p);
  if (kit.far) return p;
  // Words where there were bars: over the drinks cooler, over the coffee bar, on the bread table.
  p.push(kit.box([2.6, 0.26, 0.04], [-12, 3.15, -3.62], EMERALD, 0.012));
  p.push(words(kit, 'COLD DRINKS', 0.15, [-12, 3.15, -3.598], CREAM));
  p.push(words(kit, 'COFFEE BAR', 0.085, [-15.6635, 2.66, 3.65], CREAM, Math.PI / 2));
  for (const [i, [name, price]] of (
    [
      ['ESPRESSO', '\u00a31.90'],
      ['FLAT WHITE', '\u00a32.40'],
      ['TEA', '\u00a31.50'],
    ] as const
  ).entries()) {
    const y = 2.47 - i * 0.165;
    p.push(words(kit, name, 0.066, [-15.6735, y, 3.86], CREAM, Math.PI / 2));
    p.push(words(kit, price, 0.066, [-15.6735, y, 3.22], BRASS, Math.PI / 2));
  }
  // The bread's little board stands between two aisles: the same words on both its faces.
  for (const [yaw, face] of [
    [0, 1],
    [Math.PI, -1],
  ]) {
    p.push(words(kit, 'FRESH BREAD', 0.034, [-12.15, 1.16, -1.67 + face * 0.0205], CREAM, yaw));
    p.push(words(kit, 'BAKED TODAY', 0.026, [-12.15, 1.07, -1.67 + face * 0.0195], CREAM, yaw));
  }
  return p;
}

/** What each board in the shop and on its walls says. `at` is the middle of the line. */
export interface BoardLine {
  readonly text: string;
  readonly height: number;
  readonly at: V3;
  readonly colour: string;
  readonly yaw?: number;
}
const CHALK = '#ece3ce';
const CHALK_GOLD = '#e2a922';
const MENU = [
  ['COFFEE', '\u00a32.20'],
  ['HOT DOG', '\u00a33.50'],
  ['SLUSH', '\u00a32.00'],
  ['BUN', '\u00a31.40'],
] as const;
export const SHOP_BOARDS: readonly BoardLine[] = [
  // Slate over the coffee machine (its face at z -4.729).
  { text: 'DEAD DINO MENU', height: 0.075, at: [-9.18, 3.06, -4.7195], colour: CHALK },
  ...MENU.flatMap(([name, price], i): BoardLine[] => {
    const y = 2.885 - i * 0.135;
    return [
      { text: name, height: 0.07, at: [-9.44, y, -4.727], colour: CHALK },
      { text: price, height: 0.07, at: [-8.83, y, -4.727], colour: CHALK_GOLD },
    ];
  }),
  // The two signs that hang from the ceiling, read from both sides.
  ...[1, -1].flatMap((side): BoardLine[] => [
    {
      text: 'SNACKS',
      height: 0.15,
      at: [-13.4 + side * 0.0235, 3.865, 1.05],
      colour: CHALK,
      yaw: (side * Math.PI) / 2,
    },
    {
      text: 'BAKERY',
      height: 0.15,
      at: [-11.85, 3.865, -1.35 + side * 0.0235],
      colour: CHALK,
      yaw: side > 0 ? 0 : Math.PI,
    },
  ]),
  // The ice chest and the gas cage by the front, toward the pumps.
  { text: 'ICE', height: 0.13, at: [-7.121, 0.54, 2.69], colour: CHALK, yaw: Math.PI / 2 },
  {
    text: 'BOTTLED GAS',
    height: 0.075,
    at: [-7.0905, 1.36, -2.95],
    colour: '#25302c',
    yaw: Math.PI / 2,
  },
];

/** Those lines as shapes, each to be laid into a painted batch in its own colour. */
export function boardLine({ text, height, at, yaw = 0 }: BoardLine): THREE.BufferGeometry {
  return strokedLetters(text, height, 0.8)
    .rotateY(yaw)
    .translate(...at);
}
