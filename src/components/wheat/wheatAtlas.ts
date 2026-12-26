/**
 * The picture every wheat plant is cut from (E7): a sheaf of standing straw, a
 * single ear, a leaf, a look down on the crop, and a plain patch for the
 * modelled parts, so a whole plot of near wheat is one draw.
 *
 * Painted near white. The colour of the crop (green, turning, gold) comes from
 * the instance colour, so the year needs no second picture.
 */
import * as THREE from 'three';
import { createColorDataTexture, getTexture, hash } from '../../utils/textureGenerator';

const SIZE = 512;
/** Alpha below this is cut away. */
export const WHEAT_CUTOFF = 0.42;

interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Pixels. y runs up the plant. */
const SHEAF: Region = { x: 0, y: 0, w: 348, h: 512 };
const EAR: Region = { x: 360, y: 312, w: 60, h: 200 };
const LEAF: Region = { x: 432, y: 312, w: 28, h: 200 };
const TOPS: Region = { x: 360, y: 48, w: 152, h: 248 };
const PLAIN: Region = { x: 472, y: 400, w: 40, h: 112 };

/** The sheaf in metres: every stalk in it stands at its real size. */
export const SHEAF_WIDTH = 0.92;
export const SHEAF_HEIGHT = (SHEAF_WIDTH * SHEAF.h) / SHEAF.w;
/** Above this share of the sheaf's height there are only ears. */
export const SHEAF_LEAVES_ONLY = 0.6;

const at = ({ x, y, w, h }: Region, u: number, v: number): [number, number] => [
  (x + 0.5 + u * (w - 1)) / SIZE,
  (y + 0.5 + v * (h - 1)) / SIZE,
];
export const sheafUv = (u: number, v: number) => at(SHEAF, u, v);
export const earUv = (u: number, v: number) => at(EAR, u, v);
export const leafUv = (u: number, v: number) => at(LEAF, u, v);
export const topsUv = (u: number, v: number) => at(TOPS, u, v);
export const PLAIN_UV = at(PLAIN, 0.6, 0.6);

/** Light, warmth (0 cool, 1 warm) and cover for each pixel. */
class Canvas {
  light = new Float32Array(SIZE * SIZE);
  warm = new Float32Array(SIZE * SIZE).fill(0.5);
  cover = new Float32Array(SIZE * SIZE);

  dot(px: number, py: number, amount: number, light: number, warm: number, r: Region) {
    if (px < r.x || py < r.y || px >= r.x + r.w || py >= r.y + r.h || amount <= 0) return;
    const i = py * SIZE + px;
    const a = Math.min(1, amount);
    this.light[i] += (light - this.light[i]) * (this.cover[i] > 0.02 ? a : 1);
    this.warm[i] += (warm - this.warm[i]) * (this.cover[i] > 0.02 ? a : 1);
    this.cover[i] = Math.max(this.cover[i], a);
  }

  /** A tapering ribbon along a quadratic curve, lit from the left, in region pixels. */
  ribbon(
    r: Region,
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
    from: number,
    to: number,
    light: number,
    warm: number,
    crease = false
  ) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]);
    const steps = Math.ceil(length * 1.6);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        s = 1 - t;
      const x = r.x + s * s * a[0] + 2 * s * t * b[0] + t * t * c[0];
      const y = r.y + s * s * a[1] + 2 * s * t * b[1] + t * t * c[1];
      let dx = 2 * s * (b[0] - a[0]) + 2 * t * (c[0] - b[0]);
      let dy = 2 * s * (b[1] - a[1]) + 2 * t * (c[1] - b[1]);
      const inverse = 1 / Math.max(1e-6, Math.hypot(dx, dy));
      dx *= inverse;
      dy *= inverse;
      const half = (from + (to - from) * t) / 2;
      const reach = Math.ceil(half + 1);
      for (let oy = -reach; oy <= reach; oy++)
        for (let ox = -reach; ox <= reach; ox++) {
          const px = Math.round(x) + ox,
            py = Math.round(y) + oy;
          const across = (px - x) * dy - (py - y) * dx,
            along = (px - x) * dx + (py - y) * dy;
          if (Math.abs(along) > 0.9) continue;
          const edge = half + 0.5 - Math.abs(across);
          const side = half > 0.8 ? across / half : 0;
          const shade = crease
            ? 1 - 0.2 * Math.exp(-side * side * 22) + 0.1 * Math.sign(-side)
            : 1.02 - 0.16 * side;
          this.dot(px, py, edge, light * shade, warm, r);
        }
    }
  }

  /** One ear: two ranks of fat grains up a stem that leans over, with short awns. */
  ear(
    r: Region,
    x: number,
    y: number,
    lean: number,
    length: number,
    width: number,
    light: number,
    warm: number
  ) {
    const rows = 7;
    const point = (t: number): [number, number] => [
      x + Math.sin(lean * (0.35 + 0.65 * t)) * length * t,
      y + Math.cos(lean * (0.35 + 0.65 * t)) * length * t,
    ];
    for (let row = 0; row < rows; row++) {
      const t = row / rows;
      const [cx, cy] = point(t * 0.9);
      const turn = lean * (0.35 + 0.9 * t);
      const stout = 1 - 0.7 * (t - 0.36) ** 2;
      for (const side of row === rows - 1 ? [0] : [-1, 1]) {
        const splay = turn + side * 0.42;
        const grain = (length / rows) * 1.85;
        const sx = cx + side * width * 0.13 * stout * Math.cos(turn),
          sy = cy - side * width * 0.13 * stout * Math.sin(turn) + (side > 0 ? grain * 0.14 : 0);
        const steps = Math.max(5, Math.ceil(grain * 1.4));
        for (let i = 0; i <= steps; i++) {
          const g = i / steps;
          const half =
            width * 0.21 * stout * Math.sqrt(Math.max(0, 1 - (g * 2 - 0.85) ** 2 * 0.76));
          const gx = sx + Math.sin(splay) * grain * g,
            gy = sy + Math.cos(splay) * grain * g;
          const reach = Math.ceil(half + 1);
          for (let oy = -reach; oy <= reach; oy++)
            for (let ox = -reach; ox <= reach; ox++) {
              const px = Math.round(gx) + ox,
                py = Math.round(gy) + oy;
              const across = (px - gx) * Math.cos(splay) - (py - gy) * Math.sin(splay),
                along = (px - gx) * Math.sin(splay) + (py - gy) * Math.cos(splay);
              if (Math.abs(along) > 0.9) continue;
              const u = across / Math.max(0.5, half);
              const keel = Math.exp(-((u + 0.25) ** 2) * 9);
              this.dot(
                px,
                py,
                half + 0.5 - Math.abs(across),
                light * (0.6 + 0.3 * g + 0.2 * keel - 0.26 * u * u + 0.04 * side),
                warm + 0.2 * (1 - g),
                r
              );
            }
        }
        const tipX = sx + Math.sin(splay) * grain,
          tipY = sy + Math.cos(splay) * grain;
        const awn = length * (0.14 + 0.14 * t);
        this.ribbon(
          r,
          [tipX - r.x, tipY - r.y],
          [tipX - r.x + Math.sin(splay) * awn * 0.5, tipY - r.y + Math.cos(splay) * awn * 0.5],
          [
            tipX - r.x + Math.sin(turn + side * 0.3) * awn,
            tipY - r.y + Math.cos(turn + side * 0.3) * awn,
          ],
          Math.max(0.9, width * 0.045),
          0.8,
          light * 1.04,
          warm
        );
      }
    }
  }
}

function paint() {
  const c = new Canvas();
  const px = SHEAF.w / SHEAF_WIDTH; // pixels per metre
  // Back to front: 46 stalks, the front ones paler. Real spacing along two drills.
  const stalks = 46;
  for (let i = 0; i < stalks; i++) {
    const front = i / (stalks - 1);
    const x = (0.03 + 0.94 * ((i * 0.61803 + 0.02 * hash(i, 3)) % 1)) * SHEAF.w;
    const height = (0.88 + 0.22 * hash(i, 7)) * px;
    const lean = 0.03 + 0.17 * (hash(i, 11) - 0.45);
    const tipX = Math.min(SHEAF.w - 16, Math.max(16, x + height * lean));
    const light = 0.7 + 0.24 * front + 0.1 * hash(i, 5);
    const warm = 0.35 + 0.4 * hash(i, 17);
    const joint = 0.42 + 0.2 * hash(i, 23);
    const mid: [number, number] = [x + (tipX - x) * 0.32, height * 0.5];
    c.ribbon(SHEAF, [x, 0], mid, [tipX, height], 2.9, 2, light * 0.88, warm);
    // One or two dry leaves, folded over at the joint and hanging.
    for (let leaf = 0; leaf < (hash(i, 29) > 0.45 ? 2 : 1); leaf++) {
      const t = leaf ? joint * 0.55 : joint;
      const lx = (1 - t) ** 2 * x + 2 * t * (1 - t) * mid[0] + t * t * tipX,
        ly = 2 * t * (1 - t) * mid[1] + t * t * height;
      const side = hash(i, 31 + leaf) > 0.5 ? 1 : -1;
      const reach = side * (22 + 34 * hash(i, 37 + leaf));
      c.ribbon(
        SHEAF,
        [lx, ly],
        [lx + reach * 0.45, ly + 34 + 26 * hash(i, 41 + leaf)],
        [lx + reach, ly - 6 - 44 * hash(i, 43 + leaf)],
        4.6,
        1.2,
        light * 0.86,
        warm - 0.15,
        true
      );
    }
    const nod = (hash(i, 47) - 0.32) * 1.5;
    c.ear(
      SHEAF,
      SHEAF.x + tipX,
      SHEAF.y + height - 2,
      nod,
      0.112 * px * (0.86 + 0.28 * hash(i, 53)),
      0.024 * px,
      light * 1.12,
      warm
    );
  }
  // The single ear, five times larger.
  c.ribbon(EAR, [30, 0], [30, 10], [30, 30], 5, 4, 0.8, 0.5);
  c.ear(EAR, EAR.x + 30, EAR.y + 8, 0.02, 138, 42, 1, 0.5);
  // One leaf blade.
  c.ribbon(LEAF, [14, 0], [14, 80], [14, 199], 24, 1.5, 0.95, 0.4, true);
  // Straight down on the crop: ears lying every way over their own shade.
  for (let y = 0; y < TOPS.h; y++)
    for (let x = 0; x < TOPS.w; x++) c.dot(TOPS.x + x, TOPS.y + y, 1, 0.52, 0.55, TOPS);
  for (let i = 0; i < 260; i++) {
    const front = i / 259;
    c.ear(
      TOPS,
      TOPS.x + hash(i, 61) * TOPS.w,
      TOPS.y + hash(i, 67) * TOPS.h - 10,
      0.5 + (hash(i, 71) - 0.5) * 3.4,
      21 + 9 * hash(i, 73),
      8.5,
      0.58 + 0.46 * front,
      0.3 + 0.5 * hash(i, 79)
    );
  }
  for (let y = 0; y < PLAIN.h; y++)
    for (let x = 0; x < PLAIN.w; x++) c.dot(PLAIN.x + x, PLAIN.y + y, 1, 1, 0.5, PLAIN);
  return c;
}

type Level = { data: Uint8Array<ArrayBuffer>; width: number; height: number };

/** Halve a level, weighing colour by cover so the clear ground never bleeds in. */
function halve({ data, width }: Level): Level {
  const size = width / 2;
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = (y * 2 * width + x * 2) * 4,
        b = a + 4,
        c = a + width * 4,
        d = c + 4;
      const cover = data[a + 3] + data[b + 3] + data[c + 3] + data[d + 3];
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++)
        out[i + k] = cover
          ? (data[a + k] * data[a + 3] +
              data[b + k] * data[b + 3] +
              data[c + k] * data[c + 3] +
              data[d + k] * data[d + 3]) /
            cover
          : (data[a + k] + data[b + k] + data[c + k] + data[d + k]) / 4;
      out[i + 3] = cover / 4;
    }
  return { data: out, width: size, height: size };
}

/** The share of the sheaf that survives the cut on one level, with its alpha multiplied. */
function kept({ data, width }: Level, boost: number) {
  const right = Math.max(1, Math.floor((SHEAF.w / SIZE) * width));
  let shown = 0;
  for (let y = 0; y < width; y++)
    for (let x = 0; x < right; x++)
      if (data[(y * width + x) * 4 + 3] * boost >= WHEAT_CUTOFF * 255) shown++;
  return shown / (right * width);
}

/** Built on first use: a page without the new wheat never paints it. */
export const wheatAtlas = (): THREE.DataTexture => getTexture('wheat-atlas-v1', createAtlas);

function createAtlas(): THREE.DataTexture {
  const { light, warm, cover } = paint();
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const shown = cover[i] > 0.02;
    const l = shown ? Math.max(0, light[i]) : 0.75;
    const w = shown ? Math.min(1, Math.max(0, warm[i])) : 0.5;
    data[i * 4] = Math.min(255, 250 * l);
    data[i * 4 + 1] = Math.min(255, (250 - 22 * w) * l);
    data[i * 4 + 2] = Math.min(255, (236 - 58 * w) * l);
    data[i * 4 + 3] = shown ? 255 * Math.min(1, cover[i]) : 0;
  }
  const atlas = createColorDataTexture(data, SIZE, SIZE);
  atlas.name = 'wheat-atlas';
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.anisotropy = 4;
  // Thin straws average away in the small levels and the crop would go bald
  // with distance. Lift each level's alpha until as much of the sheaf is
  // drawn as in the full picture.
  const full: Level = { data, width: SIZE, height: SIZE };
  const target = kept(full, 1);
  const levels: Level[] = [full];
  let raw = full;
  while (raw.width > 1) {
    raw = halve(raw);
    let lo = 1,
      hi = 6;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (kept(raw, mid) < target) lo = mid;
      else hi = mid;
    }
    const lifted = raw.data.slice();
    for (let i = 3; i < lifted.length; i += 4) lifted[i] = Math.min(255, lifted[i] * hi);
    levels.push({ data: lifted, width: raw.width, height: raw.height });
  }
  atlas.mipmaps = levels;
  atlas.generateMipmaps = false;
  return atlas;
}
