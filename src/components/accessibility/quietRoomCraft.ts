/**
 * THE QUIET ROOM, FURNISHED (B19).
 *
 * The same room on the same spot, with its door, its chair and its signs where
 * their user knows them: now with a window to look out of and a blind to draw
 * over it, a reading lamp, oak slats in place of the felt ribs, a carpet, and a
 * way in with no sill to roll over. Its frame is the room's own: x to the east,
 * the door on the -z face.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QUIET_ROOM } from '../../constants/accessibilityLayout';
import { QUIET_WINDOW } from '../../constants/quietRoomLayout';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  lampShade,
  lathe,
  openBox,
  rolled,
  shadeBy,
  softBox,
  steady,
  turned,
  type V3,
} from '../facilities/roomCraft';
import { addCabin } from './quietCabin';

const { width: W, depth: D, height: H, doorWidth, seatHeight } = QUIET_ROOM;
const HW = W / 2,
  HD = D / 2;
/** The room's outside is a panelled cabin (`quietCabin.ts`); its old slats, felt and rails go. */
const CABIN = artOn('finRooms');
const T = 0.07;
/** Felt walls stand back from the frame's face by this much. */
const INSET = 0.014;
const FELT = T - INSET;

/** The reading lamp's bulb, over the chair's left shoulder and clear of a head. */
export const QUIET_LAMP: V3 = [0.56, 1.5, 0.86];

const OAK = '#b98450';
const OAK_PALE = '#cfa06a';
const BRASS = '#b8904f';
const _tone = new THREE.Color();
const _pale = new THREE.Color(OAK_PALE);

/** Lamplight on what stands near the bulb, warm and gone within a metre. */
function lamplight(x: number, y: number, z: number, colour: THREE.Color) {
  const d2 = (x - QUIET_LAMP[0]) ** 2 + (y - QUIET_LAMP[1] + 0.12) ** 2 + (z - QUIET_LAMP[2]) ** 2;
  const pool = 1.15 * Math.exp(-d2 / 0.32);
  colour.r *= 1 + pool;
  colour.g *= 1 + pool * 0.74;
  colour.b *= 1 + pool * 0.4;
  return colour;
}

function furnish() {
  const g = new PlotGeometry();
  /** What is too small to see from across the hall. */
  const small = new PlotGeometry();
  const glow: THREE.BufferGeometry[] = [];
  /** An oak board: no two quite the same colour, and lit by the lamp near it. */
  const ALL = [0, 1, 2, 3, 4, 5];
  const board = (size: V3, at: V3, seed: number, seen: readonly number[] = ALL, tall = 1) => {
    const geometry = openBox(size, at, seen, tall);
    const mix = steady(seed, 3.1);
    shadeBy(g, geometry, (x, y, z, nx) => {
      _tone.set(OAK).lerp(_pale, mix * 0.75);
      // The sides of a slat stand in its neighbours' shade.
      if (Math.abs(nx) > 0.5 && size[0] < 0.08) _tone.multiplyScalar(0.72);
      return lamplight(x, y, z, _tone);
    });
  };

  // Oak slats up the whole wall behind the chair, between two rails.
  const back = HD - T;
  for (let i = 0; i < 24; i++) {
    const x = -1.15 + (2.3 * i) / 23;
    board([0.048, 2.2, 0.03], [x, 1.24, back - 0.015], i, [0, 1, 5], 7);
  }
  board([W - 2 * T, 0.09, 0.034], [0, 0.095, back - 0.017], 40);
  board([W - 2 * T, 0.05, 0.036], [0, 2.365, back - 0.018], 41);

  const glass = CABIN ? addCabin(g, small) : [];
  // Outside, slats round the foot of the three felt walls.
  // ART finRooms: these go when finRooms is on for good.
  const bays = CABIN ? [] : [-0.82, 0, 0.82];
  bays.forEach((bay, b) => {
    for (let i = 0; i < 9; i++) {
      const u = bay - 0.32 + i * 0.08;
      board([0.05, 0.86, 0.016], [u, 0.56, HD - INSET + 0.008], b * 10 + i, [0, 1, 2, 4]);
      for (const s of [-1, 1])
        board([0.016, 0.86, 0.05], [s * (HW - INSET + 0.008), 0.56, u], 50 + b * 10 + i + s * 200, [
          s > 0 ? 0 : 1,
          2,
          4,
          5,
        ]);
    }
  });

  // The window's oak lining, its sill board and the architrave outside.
  const { minZ, maxZ, sill, head } = QUIET_WINDOW;
  const deep = 0.128;
  const mid = HW - 0.052;
  const wide = maxZ - minZ;
  board([deep, 0.022, wide], [mid, head - 0.011, 0], 60);
  board([deep + 0.075, 0.026, wide + 0.07], [mid - 0.038, sill + 0.013, 0], 61);
  for (const z of [minZ + 0.011, maxZ - 0.011])
    board([deep, head - sill, 0.022], [mid, (head + sill) / 2, z], 62 + z);
  for (const z of [minZ + 0.031, maxZ - 0.031])
    board([0.03, head - sill - 0.05, 0.018], [HW - 0.03, (head + sill) / 2, z], 65 + z);
  if (CABIN)
    // The architrave stands on the panelling, so the window belongs to the outside too.
    for (const s of [-1, 1])
      board(
        [0.034, head - sill + 0.1, 0.06],
        [HW + 0.013, (head + sill) / 2, s * (maxZ + 0.026)],
        68 + s
      );

  // A linen blind on its roller, a hand's breadth drawn down, with a cord to reach it by.
  const rollerX = HW - T - 0.036;
  g.add(
    turned([0, 0, 0], 0.024, 0.024, wide - 0.05, 14)
      .rotateX(Math.PI / 2)
      .translate(rollerX, head - 0.045, minZ + 0.025),
    '#e6d9bd'
  );
  g.add(rolled([0.004, 0.2, wide - 0.07], [rollerX - 0.022, head - 0.145, 0], 0.0015), '#e6d9bd');
  g.add(rolled([0.014, 0.018, wide - 0.06], [rollerX - 0.022, head - 0.245, 0], 0.005), OAK);
  small.add(
    bar([rollerX - 0.024, head - 0.25, 0.24], [rollerX - 0.024, 1.2, 0.24], 0.0022, 5),
    '#efe6d2'
  );
  small.add(
    lathe(
      [rollerX - 0.024, 1.165, 0.24],
      [
        [0, 0],
        [0.009, 0.006],
        [0.012, 0.016],
        [0.007, 0.03],
        [0.003, 0.038],
      ],
      10
    ),
    OAK
  );

  // A pot of ivy on the sill, trailing a little over its edge.
  const pot: V3 = [HW - T - 0.02, sill + 0.026, -0.2];
  small.add(
    lathe(
      pot,
      [
        [0, 0],
        [0.036, 0],
        [0.05, 0.07],
        [0.056, 0.072],
        [0.056, 0.088],
        [0.046, 0.088],
        [0.044, 0.076],
        [0, 0.076],
      ],
      16
    ),
    '#c1683f'
  );
  for (let s = 0; s < 8; s++) {
    // Each stem climbs out of the pot, leans into the room and hangs.
    const turn = (s * Math.PI * 2) / 8 + 0.3 * steady(s, 1.1);
    const inX = -Math.abs(Math.cos(turn)),
      inZ = Math.sin(turn);
    // Only a stem that clears the sill's edge can hang below it: the rest lie on the board.
    const over = inX < -0.6;
    const reach = over ? 0.128 / -inX : 0.055 + 0.03 * steady(s, 2.3);
    const low = over ? -0.03 - 0.13 * steady(s, 5.1) : 0.012;
    const stem = new THREE.CatmullRomCurve3(
      [
        [0.012, 0.075],
        [reach * 0.5, 0.135],
        [reach, 0.105],
        [reach + 0.012, low],
      ].map(([out, y]) => new THREE.Vector3(inX * out, y, inZ * out * 1.2))
    );
    small.add(new THREE.TubeGeometry(stem, 10, 0.0026, 4).translate(...pot), '#5c6f38');
    for (let i = 1; i <= 7; i++) {
      const n = s * 7 + i;
      const p = stem.getPoint(i / 7);
      const size = (0.019 - 0.0012 * i) * (0.85 + 0.3 * steady(n, 8.8));
      const green = ['#5f8a45', '#3f6d3a', '#7f9f55'][n % 3];
      for (const face of [1, -1]) {
        const leaf = new THREE.CircleGeometry(size, 7, 0.5, Math.PI * 2);
        const q = leaf.getAttribute('position');
        // Drawn out to a point at its tip.
        for (let k = 0; k < q.count; k++)
          if (q.getY(k) < -size * 0.6) q.setXY(k, q.getX(k) * 0.3, q.getY(k) * 1.45);
        if (face < 0) leaf.rotateY(Math.PI);
        small.add(
          leaf
            .translate(0, -size * 0.7, 0)
            .rotateX(-0.75 + 0.6 * steady(n, 2.2))
            .rotateY(-turn - Math.PI / 2 + (i % 2 ? 0.75 : -0.75))
            .translate(pot[0] + p.x, pot[1] + p.y, pot[2] + p.z),
          green
        );
      }
    }
  }

  // The reading lamp: a brass swan neck from a round oak block on the slats.
  const [lx, ly, lz] = QUIET_LAMP;
  small.add(
    lathe(
      [0, 0, 0],
      [
        [0, 0],
        [0.052, 0],
        [0.056, 0.008],
        [0.05, 0.018],
        [0.02, 0.022],
        [0.012, 0.03],
      ],
      20
    )
      .rotateX(-Math.PI / 2)
      .translate(lx, ly + 0.08, back - 0.03),
    BRASS
  );
  small.add(
    bentBar(
      [
        [lx, ly + 0.08, back - 0.05],
        [lx, ly + 0.11, back - 0.12],
        [lx, ly + 0.25, back - 0.17],
        [lx, ly + 0.31, back - 0.25],
        [lx, ly + 0.27, lz + 0.03],
        [lx, ly + 0.16, lz],
      ],
      0.0075,
      24,
      8
    ),
    BRASS
  );
  const shade = lampShade([lx, ly, lz], 0.64);
  g.add(shade.outside, '#2c6257');
  shadeBy(g, shade.inside, () => _tone.set('#fff0d2').multiplyScalar(1.9));
  g.add(shade.holder, BRASS);
  glow.push(shade.bulb);

  // The side table keeps its place; on it a book, a second one open on its face, and tissues.
  const table: V3 = [0.62, 0, 0.34];
  const top = 0.552;
  small.add(
    lathe(
      [table[0], 0, table[2]],
      [
        [0, 0],
        [0.15, 0],
        [0.15, 0.012],
        [0.06, 0.024],
        [0.024, 0.05],
        [0.02, 0.3],
        [0.024, top - 0.05],
        [0.06, top - 0.026],
        [0.218, top - 0.022],
        [0.224, top - 0.012],
        [0.218, top],
        [0, top],
      ],
      28
    ),
    OAK
  );
  const book = (at: V3, size: V3, yaw: number, cover: string) => {
    const [w, h, d] = size;
    const lay = (geometry: THREE.BufferGeometry, colour: string) =>
      small.add(geometry.rotateY(yaw).translate(...at), colour);
    lay(rolled([w - 0.008, h - 0.005, d - 0.01], [0.003, h / 2, 0], 0.001), '#efe6d0');
    for (const y of [0.0015, h - 0.0015]) lay(rolled([w, 0.003, d], [0, y, 0], 0.001), cover);
    lay(rolled([0.004, h, d], [-w / 2, h / 2, 0], 0.0018), cover);
  };
  book([table[0] - 0.05, top, table[2] + 0.03], [0.135, 0.026, 0.195], 0.35, '#7a2f2a');
  book([table[0] - 0.045, top + 0.026, table[2] + 0.03], [0.12, 0.019, 0.178], 0.1, '#2f5a6d');
  small.add(
    rolled([0.115, 0.062, 0.115], [table[0] + 0.11, top + 0.031, table[2] - 0.07], 0.006),
    '#c9d7cd'
  );
  for (const [turn, lean] of [
    [0.3, 0.35],
    [1.7, -0.3],
  ] as const)
    small.add(
      new THREE.ConeGeometry(0.026, 0.052, 5, 1, true)
        .rotateX(Math.PI + lean)
        .rotateY(turn)
        .translate(table[0] + 0.11, top + 0.082, table[2] - 0.07),
      '#fbf8f1'
    );

  // A wool carpet to the walls, thinner than a coin, with a woven border.
  g.add(rolled([W - 0.16, 0.007, D - 0.17], [0, 0.0035, 0.005], 0.002), '#8a7a5f');
  // The field is woven in bands across the room, with a teal line inside the border.
  g.add(rolled([W - 0.32, 0.003, D - 0.33], [0, 0.0075, 0.005], 0.0015), '#2f5f63');
  g.add(rolled([W - 0.36, 0.003, D - 0.37], [0, 0.0083, 0.005], 0.0015), '#a8977a');
  const bands = 17,
    field = D - 0.41;
  for (let i = 0; i < bands; i++) {
    const z = 0.005 - field / 2 + (field * (i + 0.5)) / bands;
    const tone = i % 4 === 1 ? '#8d5b45' : i % 4 === 3 ? '#56706c' : i % 2 ? '#b7a583' : '#c3b391';
    const deepBand = i % 2 ? 0.045 : field / bands + 0.03;
    g.add(
      new THREE.PlaneGeometry(W - 0.4, deepBand)
        .rotateX(-Math.PI / 2)
        .translate(0, i % 2 ? 0.0114 : 0.0106, z),
      tone
    );
  }
  // The door's flush brass strip.
  g.add(rolled([doorWidth, 0.008, 0.07], [0, 0.004, -HD + 0.03], 0.002), BRASS);

  // Two coat hooks beside the door, at a height anybody can reach.
  board([0.022, 0.085, 0.34], [-HW + T + 0.011, 1.16, -0.86], 70);
  for (const z of [-0.95, -0.77])
    small.add(
      bentBar(
        [
          [-HW + T + 0.022, 1.18, z],
          [-HW + T + 0.075, 1.165, z],
          [-HW + T + 0.09, 1.19, z],
          [-HW + T + 0.086, 1.212, z],
        ],
        0.006,
        10,
        7
      ),
      BRASS
    );

  lining(g);
  addArmchair(g, small);
  return { g, small, glow, glass };
}

/**
 * The felt's inner face on the three walls and overhead, a hair in front of the
 * walls themselves, so the lamp and the ceiling panel light the room they are in.
 */
function lining(g: PlotGeometry) {
  const FELT_GREEN = '#466a66';
  const low = 0.012,
    high = H - T - 0.002;
  const south = -HD + 0.062,
    north = HD - T - 0.002;
  const pane = (across: number, up: number) =>
    new THREE.PlaneGeometry(
      across,
      up,
      Math.max(1, Math.round(across / 0.24)),
      Math.max(1, Math.round(up / 0.24))
    );
  const reach = HW - T - 0.002;
  g.add(
    pane(2 * reach, high - low)
      .rotateY(Math.PI)
      .translate(0, (low + high) / 2, north),
    FELT_GREEN
  );
  const side = (s: -1 | 1, z0: number, z1: number, y0: number, y1: number) =>
    g.add(
      pane(z1 - z0, y1 - y0)
        .rotateY((-s * Math.PI) / 2)
        .translate(s * reach, (y0 + y1) / 2, (z0 + z1) / 2),
      FELT_GREEN
    );
  side(-1, south, north, low, high);
  const { minZ, maxZ, sill, head } = QUIET_WINDOW;
  side(1, south, minZ, low, high);
  side(1, maxZ, north, low, high);
  side(1, minZ, maxZ, low, sill);
  side(1, minZ, maxZ, head, high);
  // The strip of ribbed glass under the eaves, from within: pale, between dark bars.
  if (CABIN)
    for (const s of [-1, 1])
      for (let k = 0; k < 6; k++) {
        const z = -1.03 + k * 0.41;
        for (const [across, up, out, colour] of [
          [0.4, 0.33, 0.004, '#35584f'],
          [0.34, 0.27, 0.008, '#dfe6d6'],
        ] as const)
          g.add(
            new THREE.PlaneGeometry(across, up)
              .rotateY((-s * Math.PI) / 2)
              .translate(s * (reach - out), 2.21, z),
            colour
          );
      }
  g.add(
    pane(2 * reach, north - south)
      .rotateX(Math.PI / 2)
      .translate(0, high, (north + south) / 2),
    '#5b726d'
  );
}

/** The armchair where it always stood, leaning back rather than forward. */
function addArmchair(g: PlotGeometry, small: PlotGeometry) {
  const z0 = 0.55;
  const cloth = '#947356';
  const dark = '#7d5f45';
  const put = (geometry: THREE.BufferGeometry, colour: string) =>
    g.add(geometry.translate(0, 0, z0), colour);
  put(softBox([0.62, 0.15, 0.6], [0, seatHeight - 0.075, 0.0], 0.045, 2), cloth);
  put(softBox([0.74, 0.12, 0.64], [0, seatHeight - 0.19, 0.03], 0.025, 2), dark);
  put(
    softBox([0.63, 0.56, 0.14], [0, 0, 0], 0.05, 2)
      .rotateX(0.16)
      .translate(0, seatHeight + 0.24, 0.27),
    cloth
  );
  put(
    softBox([0.5, 0.17, 0.1], [0, 0, 0], 0.042, 2)
      .rotateX(0.16)
      .translate(0, seatHeight + 0.45, 0.235),
    '#a5845f'
  );
  for (const s of [-1, 1]) {
    put(softBox([0.11, 0.28, 0.62], [s * 0.355, seatHeight + 0.02, 0.04], 0.034, 2), cloth);
    put(
      new THREE.CapsuleGeometry(0.062, 0.52, 4, 12)
        .rotateX(Math.PI / 2)
        .translate(s * 0.355, seatHeight + 0.145, 0.04),
      cloth
    );
    for (const f of [-1, 1])
      put(
        new THREE.CylinderGeometry(0.026, 0.018, seatHeight - 0.21, 10)
          .rotateZ(s * 0.08)
          .rotateX(-f * 0.08)
          .translate(s * 0.3, (seatHeight - 0.21) / 2, 0.03 + f * 0.24),
        OAK
      );
  }
  // A striped wool blanket hung over the back.
  const fold: [number, number][] = [
    [0.146, 0.8],
    [0.154, 0.87],
    [0.168, 0.935],
    [0.2, 0.985],
    [0.255, 1.0],
    [0.315, 0.99],
    [0.36, 0.955],
    [0.388, 0.9],
    [0.396, 0.8],
    [0.386, 0.66],
    [0.374, 0.5],
  ];
  const stripes = 14;
  const positions: number[] = [],
    paint: number[] = [],
    index: number[] = [];
  const a = new THREE.Color('#c58a35'),
    b = new THREE.Color('#efe3c6'),
    c = new THREE.Color('#2f5f63');
  for (let i = 0; i <= stripes; i++)
    for (let j = 0; j < fold.length; j++) {
      const x = -0.27 + (0.33 * i) / stripes;
      const [z, y] = fold[j];
      positions.push(x, y + 0.004 * Math.sin(i * 1.4), z + 0.003 * Math.sin(i * 2.1 + j) + z0);
      const tone = i === 2 || i === 12 ? c : i === 4 || i === 5 || i === 9 || i === 10 ? b : a;
      paint.push(tone.r, tone.g, tone.b);
      if (i < stripes && j < fold.length - 1) {
        const k = i * fold.length + j,
          n = k + fold.length;
        index.push(k, k + 1, n, n, k + 1, n + 1);
      }
    }
  const count = positions.length / 3;
  // Two faces of one cloth, a few millimetres apart.
  const sheet = new THREE.BufferGeometry().setIndex([
    ...index,
    ...index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))] + count),
  ]);
  sheet.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...positions, ...positions.map((v) => v - 0.0012)], 3)
  );
  sheet.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 4), 2));
  sheet.computeVertexNormals();
  small.add(sheet, '#ffffff');
  sheet.setAttribute('color', new THREE.Float32BufferAttribute([...paint, ...paint], 3));
}

/**
 * How much of the room's own light each point takes (`withRoomGlow`): from the
 * panel overhead, and far more close under the reading lamp. None on the slats
 * outside, which stand in the hall's light.
 */
function lightWithin(geometry: THREE.BufferGeometry) {
  const at = geometry.getAttribute('position'),
    facing = geometry.getAttribute('normal');
  const glow = new Float32Array(at.count);
  const toward = (i: number, x: number, y: number, z: number) => {
    const dx = x - at.getX(i),
      dy = y - at.getY(i),
      dz = z - at.getZ(i);
    const d = Math.hypot(dx, dy, dz) || 1;
    const facingIt = (facing.getX(i) * dx + facing.getY(i) * dy + facing.getZ(i) * dz) / d;
    return [d, Math.max(0, facingIt)] as const;
  };
  for (let i = 0; i < at.count; i++) {
    if (Math.abs(at.getX(i)) > HW - 0.02 || at.getZ(i) > HD - 0.03) continue;
    // The cabin's roof and its front eaves are the hall's.
    if (CABIN && (at.getY(i) > H - 0.05 || at.getZ(i) < -HD - 0.012)) continue;
    const [, panel] = toward(i, 0, H - T, 0.3);
    const [d, lamp] = toward(i, QUIET_LAMP[0], QUIET_LAMP[1] - 0.02, QUIET_LAMP[2]);
    glow[i] = 0.7 + 1.1 * panel + 5.5 * Math.exp((-d * d) / 0.34) * (0.2 + 0.8 * lamp);
  }
  return geometry.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
}

/** The furniture and the cabin's lit glass in one buffer. */
function withGlass(fittings: THREE.BufferGeometry, glass: THREE.BufferGeometry[]) {
  if (!glass.length) return fittings;
  const all = mergeGeometries([fittings, ...glass]);
  if (!all) throw new Error('The glass and the fittings must have matching attributes');
  for (const part of [fittings, ...glass]) part.dispose();
  return all;
}

/** One buffer in one colour: the paint is the material's own. */
function plain(parts: THREE.BufferGeometry[]) {
  const g = new PlotGeometry();
  for (const part of parts) g.add(part, '#ffffff');
  const geometry = g.finish();
  geometry.deleteAttribute('color');
  return geometry;
}
const slab = (size: V3, at: V3) => new THREE.BoxGeometry(...size).translate(...at);

export function createFurnishedQuietRoom() {
  const { g, small, glow, glass } = furnish();
  const { minZ, maxZ, sill, head } = QUIET_WINDOW;
  const tall = H - 0.02;
  const wallX = HW - INSET - FELT / 2;
  // The walls start behind the front posts: no face of theirs shares a post's plane.
  const south = -HD + 0.05,
    north = HD - T;
  const bays = [-0.82, 0, 0.82];
  /** A felt panel outside a bay, from `low` to `high`. */
  const panel = (side: -1 | 0 | 1, bay: number, low: number, high: number) =>
    side === 0
      ? rolled([0.72, high - low, 0.008], [bay, (low + high) / 2, HD - INSET + 0.004], 0.004)
      : rolled(
          [0.008, high - low, 0.72],
          [side * (HW - INSET + 0.004), (low + high) / 2, bay],
          0.004
        );
  const felt = plain([
    slab([W - 2 * INSET, tall, FELT], [0, tall / 2, HD - INSET - FELT / 2]),
    slab([FELT, tall, north - south], [-wallX, tall / 2, (north + south) / 2]),
    // The east wall, round its window.
    slab([FELT, tall, minZ - south], [wallX, tall / 2, (minZ + south) / 2]),
    slab([FELT, tall, north - maxZ], [wallX, tall / 2, (north + maxZ) / 2]),
    slab([FELT, sill, maxZ - minZ], [wallX, sill / 2, 0]),
    slab([FELT, tall - head, maxZ - minZ], [wallX, (tall + head) / 2, 0]),
    slab([W - 0.08, T - 0.022, D - 0.08], [0, H - 0.022 - (T - 0.022) / 2, 0]),
    // ART finRooms: the outer panels go when finRooms is on for good.
    ...(CABIN ? [] : bays).flatMap((bay) => [
      panel(0, bay, 1.12, 2.36),
      panel(-1, bay, 1.12, 2.36),
      bay === 0 ? panel(1, bay, head + 0.05, 2.36) : panel(1, bay, 1.12, 2.36),
    ]),
  ]);

  const mullions = [-0.41, 0.41];
  // ART finRooms: the metal strips on the felt walls go when finRooms is on for good.
  const hallSide = () => [
    slab([W, 0.09, 0.026], [0, 0.045, HD - 0.013]),
    ...[-1, 1].map((s) => slab([0.026, 0.09, D - 0.086], [s * (HW - 0.013), 0.045, 0.017])),
    rolled([W, 0.09, 0.045], [0, H - 0.045, HD - 0.0225], 0.008),
    ...[-1, 1].map((s) =>
      rolled([0.045, 0.09, D - 0.09], [s * (HW - 0.0225), H - 0.045, 0], 0.008)
    ),
    ...[-1, 1].map((s) =>
      rolled([0.055, H - 0.18, 0.055], [s * (HW - 0.0275), H / 2, HD - 0.0275], 0.008)
    ),
    ...mullions.map((x) => slab([0.036, H - 0.18, 0.022], [x, H / 2, HD - 0.011])),
    ...[-1, 1].flatMap((s) =>
      mullions.map((z) => slab([0.022, H - 0.18, 0.036], [s * (HW - 0.011), H / 2, z]))
    ),
    slab([W - 0.11, 0.05, 0.024], [0, 1.045, HD - 0.012]),
    ...[-1, 1].map((s) => slab([0.024, 0.05, D - 0.115], [s * (HW - 0.012), 1.045, 0.0025])),
    // Over the window's head, the same rail again.
    slab([0.024, 0.045, 0.78], [HW - 0.012, head + 0.022, 0]),
    ...[-0.45, 0.45].map((x) => slab([0.03, 0.012, D - 0.24], [x, H - 0.016, 0])),
    rolled([0.76, 0.018, 0.56], [0, H - 0.013, 0.15], 0.005),
    ...Array.from({ length: 6 }, (_, i) =>
      slab([0.62, 0.012, 0.032], [0, H - 0.006, -0.05 + i * 0.08])
    ),
  ];
  const frame = plain([
    slab([W, 0.06, 0.06], [0, H - T - 0.03, -HD + 0.03]),
    // The front sill runs under the glass only, so the doorway is level.
    ...[-1, 1].map((s) =>
      slab([(W - doorWidth) / 2, 0.04, 0.06], [(s * (W / 2 + doorWidth / 2)) / 2, 0.02, -HD + 0.03])
    ),
    ...[-HW + 0.03, -doorWidth / 2 - 0.03, doorWidth / 2 + 0.03, HW - 0.03].map((x) =>
      slab([0.06, H - T, 0.06], [x, (H - T) / 2, -HD + 0.03])
    ),
    slab([doorWidth + 0.12, 0.06, 0.06], [0, 2.1, -HD + 0.03]),
    rolled([W, 0.07, 0.045], [0, H - 0.035, -HD + 0.0225], 0.008),
    ...(CABIN ? [] : hallSide()),
  ]);

  const side = (W - doorWidth) / 2;
  const panes = plain([
    ...[-1, 1].map((s) =>
      slab(
        [side - 0.06, H - T - 0.1, 0.012],
        [s * (doorWidth / 2 + side / 2), (H - T) / 2, -HD + 0.03]
      )
    ),
    slab([0.008, head - sill - 0.05, maxZ - minZ - 0.05], [HW - 0.03, (head + sill) / 2, 0]),
  ]);
  return {
    felt,
    frame,
    panes,
    door: plain([slab([doorWidth - 0.04, 2.06, 0.03], [0, 1.06, 0])]),
    /** Oak, brass, cloth and paper: everything with a colour of its own. */
    fittings: withGlass(lightWithin(g.finish({ keepIndices: true })), glass),
    /** The same, for what only somebody near can make out. */
    small: lightWithin(small.finish({ keepIndices: true })),
    light: plain([slab([0.9, 0.02, 0.9], [0, H - T - 0.011, 0.3]), ...glow]),
    signal: plain([
      rolled([0.075, 0.075, 0.024], [doorWidth / 2 + 0.16, 2.25, -HD - 0.008], 0.008),
    ]),
  };
}
