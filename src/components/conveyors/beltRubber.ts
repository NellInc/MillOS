/**
 * Rubber for the belts at a grain that holds up beside a standing visitor (art
 * entry B10).
 *
 * The old tile spread 512 texels over 4 m of belt and drew each cleat as a soft
 * 6 cm ramp, so close to there was no edge on it anywhere. This tile covers 2 m
 * at 2 mm a texel along the belt: narrow moulded cleats with a 6 mm shoulder,
 * fine grooves running WITH the belt (they never strobe, however fast it goes),
 * smooth selvedges, a lane the sacks have polished, and flour lying behind each
 * cleat where the last sack shook it off.
 *
 * The cleat pitch is still 0.5 m: `ConveyorSystem` caps belt travel per frame
 * against it, and the eye reads the direction from it.
 */
import * as THREE from 'three';
import { floorOn } from '../../constants/floorFinish';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../../utils/textureGenerator';

/**
 * The rubber of a belt as wide as its sacks. On the wide one every cleat was scuffed
 * nearly white from edge to edge, so the belt read as a road of pale planks.
 */
// ART finFloor: the 2 m tile and its pale cleats go when finFloor is on for good
const SLIM = floorOn(4);

export const BELT_RUBBER = {
  /** Metres of belt one tile covers, along and across. */
  tile: 2,
  across: SLIM ? 0.6 : 2,
  /** Half the width the sacks have polished. */
  lane: SLIM ? 0.17 : 0.4,
  width: 1024,
  height: SLIM ? 256 : 512,
  cleatsPerTile: 4,
  cleat: { width: 0.07, shoulder: 0.006, height: 0.007 },
  groove: { pitch: 0.03125, depth: 0.0011 },
  selvedge: SLIM ? 0.03 : 0.09,
} as const;

export interface BeltRubber {
  readonly map: THREE.DataTexture;
  readonly normal: THREE.DataTexture;
  readonly roughness: THREE.DataTexture;
}

const step = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Cheap repeatable hash in [0, 1). */
const hash = (x: number, y: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Value noise that repeats every `wrap` cells along x. */
function noise(x: number, y: number, wrap: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = step(0, 1, x - ix);
  const fy = step(0, 1, y - iy);
  const at = (i: number, j: number) => hash(((i % wrap) + wrap) % wrap, j);
  const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
  const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
}

/** How far into a cleat a point stands: 0 in the valley, 1 on the crown. `along`, `across` in metres. */
export function cleatProfile(along: number, across: number): number {
  const { tile, across: wide, cleatsPerTile, cleat, selvedge } = BELT_RUBBER;
  const pitch = tile / cleatsPerTile;
  const p = ((along % pitch) + pitch) % pitch;
  const rise =
    step(0, cleat.shoulder, p) * (1 - step(cleat.width - cleat.shoulder, cleat.width, p));
  // Moulded ends: the cleat stops short of the belt's edge with the same shoulder.
  const edge = Math.min(across, wide - across) - selvedge;
  return rise * step(0, cleat.shoulder * 1.6, edge);
}

type Texels = Readonly<Record<keyof BeltRubber, Uint8Array>>;

function paintRubber(): Texels {
  const { tile, across: wide, width: W, height: H } = BELT_RUBBER;
  const { cleat, groove, selvedge, cleatsPerTile, lane: polished } = BELT_RUBBER;
  const dx = tile / W;
  const dy = wide / H;
  const pitch = tile / cleatsPerTile;
  const relief = new Float32Array(W * H);
  const crown = new Float32Array(W * H);
  const lane = new Float32Array(H);
  const grooves = new Float32Array(H);
  for (let y = 0; y < H; y += 1) {
    const across = (y + 0.5) * dy;
    // Sacks ride the middle and have worn the grooves half away there.
    lane[y] = 1 - step(polished - 0.04, polished + 0.04, Math.abs(across - wide / 2));
    const edge = Math.min(across, wide - across);
    const cut = 0.5 - 0.5 * Math.cos((across / groove.pitch) * Math.PI * 2);
    grooves[y] = edge < selvedge ? 0 : cut ** 3 * (1 - 0.55 * lane[y]);
  }
  for (let y = 0; y < H; y += 1) {
    const across = (y + 0.5) * dy;
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const c = cleatProfile((x + 0.5) * dx, across);
      crown[i] = c;
      relief[i] = c * cleat.height * (1 - 0.12 * lane[y]) - (1 - c) * grooves[y] * groove.depth;
    }
  }

  const albedo = new Uint8Array(W * H * 4);
  const normal = new Uint8Array(W * H * 4);
  const rough = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    const across = (y + 0.5) * dy;
    const edge = Math.min(across, wide - across);
    const band = 1 - step(selvedge - 0.004, selvedge, edge);
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const o = i * 4;
      const along = (x + 0.5) * dx;
      const c = crown[i];
      const behind = pitch - (along % pitch);
      const cloud = noise(x / 64, y / 40, W / 64);
      const grain = noise(x / 4, y / 4, W / 4) - 0.5;
      // Flour settles in front of the next cleat, thickest off the polished lane.
      const flour =
        (1 - c) *
        Math.exp(-behind / 0.045) *
        (1 - band) *
        (0.35 + 0.65 * (1 - lane[y])) *
        (0.35 + 0.85 * cloud);
      // sRGB. Rubber is a dark warm grey; a crown is scuffed paler, a shoulder stays dirty.
      const shoulder = 4 * c * (1 - c);
      const wear = c * (0.62 + 0.38 * cloud);
      let tone =
        46 + (SLIM ? 20 : 68) * wear - 14 * shoulder - 12 * grooves[y] * (1 - c) + grain * 8;
      tone += (cloud - 0.5) * 9 - 7 * lane[y] * (1 - c) + 5 * band;
      const dust = flour * (SLIM ? 0.24 : 0.4);
      albedo[o] = Math.round(Math.min(255, tone + (202 - tone) * dust));
      albedo[o + 1] = Math.round(Math.min(255, tone + 1 + (198 - tone) * dust));
      albedo[o + 2] = Math.round(Math.min(255, tone + 6 + (188 - tone) * dust));
      albedo[o + 3] = 255;

      const xm = y * W + ((x - 1 + W) % W);
      const xp = y * W + ((x + 1) % W);
      const ym = Math.max(0, y - 1) * W + x;
      const yp = Math.min(H - 1, y + 1) * W + x;
      const nx = -(relief[xp] - relief[xm]) / (2 * dx);
      const ny = -(relief[yp] - relief[ym]) / (2 * dy);
      const length = Math.sqrt(nx * nx + ny * ny + 1);
      normal[o] = Math.round((nx / length / 2 + 0.5) * 255);
      normal[o + 1] = Math.round((ny / length / 2 + 0.5) * 255);
      normal[o + 2] = Math.round((1 / length / 2 + 0.5) * 255);
      normal[o + 3] = 255;

      const r =
        0.86 - 0.22 * wear - 0.3 * lane[y] * (1 - 0.35 * grooves[y]) - 0.1 * band + 0.3 * dust;
      const byte = Math.round(Math.min(1, Math.max(0.34, r + grain * 0.06)) * 255);
      rough[o] = byte;
      rough[o + 1] = byte;
      rough[o + 2] = byte;
      rough[o + 3] = 255;
    }
  }
  return { map: albedo, normal, roughness: rough };
}

/** The three maps, painted together on first use or by the startup bake. */
export function getBeltRubber(): BeltRubber {
  const { width, height } = BELT_RUBBER;
  let painted: Texels | undefined;
  const version = SLIM ? 'v2' : 'v1';
  const texels = () => (painted ??= paintRubber());
  return {
    map: getTexture(`belt-rubber-colour-${version}`, () =>
      createColorDataTexture(texels().map, width, height)
    ),
    normal: getTexture(`belt-rubber-normal-${version}`, () =>
      createLinearDataTexture(texels().normal, width, height)
    ),
    roughness: getTexture(`belt-rubber-roughness-${version}`, () =>
      createLinearDataTexture(texels().roughness, width, height)
    ),
  };
}
