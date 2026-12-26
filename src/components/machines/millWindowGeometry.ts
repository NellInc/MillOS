import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { STOCK_METRES } from '../flow/grainPicture';
import { MILL_STAND_DOOR, MILL_WINDOW_ROOM } from './millBankGeometry';
import { ROLL_FLUTES } from './millDrive';
import { millOn } from '../../constants/millFinish';

/** ART finMills: true when finMills is on for good. */
const CALM = millOn(2);

/**
 * WHAT STANDS BEHIND THE PANES (B3), in metres about one machine's centre.
 *
 * A pair of fluted break rolls lying slantwise, the fast one above and behind,
 * so that somebody in the aisle sees wheat come down past it, land on the slow
 * one and go in between, and meal come out underneath.
 */
export const MILL_ROLLS = {
  radius: 0.15,
  halfLength: 1.255,
  /** Centres, [y, z]: a grain's breadth further apart than two radii. */
  upper: [1.06, 0.3],
  lower: [0.845, 0.52],
} as const;

/** The two sheets of falling stock: from where to where, and in which plane. */
export const MILL_FALLS = {
  /** Down past the upper roll, onto the lower one's shoulder. */
  wheat: { z: 0.472, from: 1.3, to: 0.982 },
  /** Out of the nip, behind the lower roll, into the floor of the box. */
  meal: { z: 0.392, from: 0.93, to: 0.45 },
} as const;

// ART finMills: the brighter steel goes when finMills is on for good
const STEEL = CALM
  ? (['#6d7675', '#68716f', '#727b79', '#646d6c'] as const)
  : (['#8d9796', '#87918f', '#939d9b', '#818b8a'] as const);
/** How far a flute's own faces show against the round of the roll. */
const FLUTE_RELIEF = 0.22;

/** One value in [0, 1) for a whole number, the same on every visit. */
const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * One break roll about x. The flutes are fine saw teeth with a slow twist, a few
 * of them caked with meal: a plain bar turning about its own axis would look as
 * if it stood still. They are lit almost as the round bar they are cut in, so the
 * light falls away over the roll instead of striping it like slats.
 */
export function createMillRollGeometry(): THREE.BufferGeometry {
  const { radius, halfLength } = MILL_ROLLS;
  const depth = 0.0085;
  const twist = 0.34;
  const lengths = 2;
  const pitch = (2 * Math.PI) / ROLL_FLUTES;
  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const at = (r: number, a: number, k: number) => {
    const turn = a + twist * (k / lengths);
    return new THREE.Vector3(
      -halfLength + (2 * halfLength * k) / lengths,
      Math.sin(turn) * r,
      Math.cos(turn) * r
    );
  };
  const face = (corners: THREE.Vector3[], tint: THREE.Color) => {
    const [a, b, c, d] = corners;
    const n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, b));
    n.normalize();
    // The outside of a roll faces away from its axis.
    const out = n.y * (a.y + c.y) + n.z * (a.z + c.z) > 0;
    if (!out) n.negate();
    for (const p of out ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      position.push(p.x, p.y, p.z);
      const lit = new THREE.Vector3(0, p.y, p.z).normalize().lerp(n, FLUTE_RELIEF).normalize();
      normal.push(lit.x, lit.y, lit.z);
      colour.push(tint.r, tint.g, tint.b);
    }
  };
  for (let i = 0; i < ROLL_FLUTES; i++) {
    const caked = chance(i + 40) > 0.85;
    const land = new THREE.Color(caked ? '#a59a7e' : STEEL[Math.floor(chance(i) * STEEL.length)]);
    const gullet = land.clone().multiplyScalar(caked ? 0.72 : 0.5);
    const ridge = i * pitch;
    const valley = ridge + pitch * 0.68;
    const next = ridge + pitch;
    for (let k = 0; k < lengths; k++) {
      face(
        [
          at(radius, ridge, k),
          at(radius, ridge, k + 1),
          at(radius - depth, valley, k + 1),
          at(radius - depth, valley, k),
        ],
        land
      );
      face(
        [
          at(radius - depth, valley, k),
          at(radius - depth, valley, k + 1),
          at(radius, next, k + 1),
          at(radius, next, k),
        ],
        gullet
      );
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', plainUv(position.length / 3));
  return g;
}

/** The middle of a strip, for parts that wear their own colours. */
function plainUv(count: number) {
  return new THREE.Float32BufferAttribute(new Float32Array(count * 2).fill(0.5), 2);
}

/**
 * A curtain of stock as long as the rolls are, a metre high and hung from y 0:
 * a feed gate lets it down along its whole length, and its ends are out of sight
 * behind the door posts. The picture's strip is seamless across, so whole strips
 * stand side by side without a join.
 */
export function createMillFallGeometry(): THREE.BufferGeometry {
  if (CALM) return heapedFall(); // ART finMills: the plain sheet below goes when it is on for good
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const width = MILL_ROLLS.halfLength * 2 - 0.02;
  const strips = Math.round(width / STOCK_METRES.across);
  for (let i = 0; i < strips; i++) {
    const x0 = (i / strips - 0.5) * width;
    const base = position.length / 3;
    for (const [dx, y] of [
      [0, -1],
      [1, -1],
      [1, 0],
      [0, 0],
    ] as const) {
      position.push(x0 + (dx * width) / strips, y, 0);
      uv.push(0.004 + 0.992 * dx, y / STOCK_METRES.down);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const count = position.length / 3;
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 0.5, 0.866]).flat(), 3)
  );
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * The same curtain with a foot: the stock comes to rest in a low uneven bank, on the
 * roll's shoulder or on the floor of the box, and not along a ruled line.
 */
function heapedFall(): THREE.BufferGeometry {
  const width = MILL_ROLLS.halfLength * 2 - 0.02;
  const strips = Math.round(width / STOCK_METRES.across);
  const columns = 3;
  /** Forward of the sheet, and up from its foot, down the face of the bank. */
  const bank = [
    [0, 0.17],
    [0.055, 0.11],
    [0.11, -0.03],
  ] as const;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const colour: number[] = [];
  const rows = bank.length + 1;
  /** Dark under the feed roll, full in the lamp's light at its foot, dim beside the box's ends. */
  const shade = [0.42, 0.92, 1, 1] as const;
  for (let strip = 0; strip < strips; strip++)
    for (let i = 0; i <= columns; i++) {
      const at = strip * columns + i;
      const x = (at / (strips * columns) - 0.5) * width;
      const heap = 0.75 + 0.6 * chance(at + 7);
      const base = position.length / 3;
      for (let row = 0; row < rows; row++) {
        const [z, up] = row ? bank[row - 1] : [0, 1];
        const y = row ? -1 + up * heap : 0;
        position.push(x, y, z);
        normal.push(0, row > 1 ? 0.88 : 0.5, row > 1 ? 0.47 : 0.866);
        uv.push(0.004 + (0.992 * i) / columns, (y - z) / STOCK_METRES.down);
        const lit = shade[row] * (1 - 0.55 * Math.abs((2 * x) / width) ** 8);
        colour.push(lit, lit, lit);
        if (i === columns || row === rows - 1) continue;
        const a = base + row;
        index.push(a, a + 1, a + rows, a + 1, a + rows + 1, a + rows);
      }
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** The box they stand in: a dark painted back, a sloping floor under the meal, and its two ends. */
export function createMillWindowRoomGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { back, floor, ceiling } = MILL_WINDOW_ROOM;
  const half = MILL_ROLLS.halfLength + 0.01;
  const front = 0.735;
  const panel = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
  g.add(
    panel(half * 2, ceiling - floor).translate(0, (ceiling + floor) / 2, back + 0.008),
    '#1d302f'
  );
  g.add(
    panel(half * 2, front - back)
      .rotateX(-Math.PI / 2 + 0.09)
      .translate(0, floor + 0.034, (front + back) / 2),
    CALM ? '#c9c0a4' : '#b59c68'
  );
  for (const s of [-1, 1])
    g.add(
      panel(front - back, ceiling - floor)
        .rotateY(-s * (Math.PI / 2))
        .translate(s * half, (ceiling + floor) / 2, (front + back) / 2),
      '#263d3b'
    );
  // The post the two doors meet on, and the scraper bar that keeps the lower roll clean.
  g.box([0.1, ceiling - floor, 0.03], [0, (ceiling + floor) / 2, front - 0.02], '#1f3533');
  g.box([half * 2, 0.02, 0.05], [0, 0.672, 0.6], CALM ? '#4a4a40' : '#6d6044');
  // The feed gate the wheat leaves by.
  g.box([half * 2, 0.05, 0.05], [0, 1.265, 0.5], CALM ? '#4d5a57' : '#d6a24a');
  // Before the sheet, the feed roll that lets it down so evenly.
  if (CALM)
    g.add(
      new THREE.CylinderGeometry(0.036, 0.036, half * 2, 10, 1, true)
        .rotateZ(Math.PI / 2)
        .translate(0, 1.185, 0.51),
      '#5b6563'
    );
  const room = g.finish({ keepIndices: true });
  room.setAttribute('uv', plainUv(room.getAttribute('position').count));
  return room;
}

/** Two panes to a machine. */
export function createMillPaneGeometry(): THREE.BufferGeometry {
  const { leafX, pane } = MILL_STAND_DOOR;
  const g = new PlotGeometry();
  for (const s of [-1, 1])
    g.add(
      new THREE.PlaneGeometry(pane.width, pane.height).translate(s * leafX, pane.y, pane.z),
      '#ffffff'
    );
  const panes = g.finish({ keepIndices: true });
  panes.deleteAttribute('color');
  return panes;
}
