/**
 * What the valley's cloth flags are (`clothFlag.ts`) and what is painted on them. A startup
 * worker paints them (`utils/startupTextureRecipes.ts`), so keep React, materials and
 * stores out of here.
 */
import * as THREE from 'three';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';

export interface FlagSpec {
  readonly name: string;
  /** Top of the cloth where it meets its pole, in the frame it is mounted in. */
  readonly poles: readonly (readonly [number, number, number])[];
  /** Metres from pole to free end, and from foot to top. */
  readonly long: number;
  readonly tall: number;
  /** 0 to 1: how much of the lift it has even in a lull, for one that stands high. */
  readonly airy: number;
  readonly paint: 'parish' | 'castle' | 'mill';
  /** It goes up in a bundle and is broken out at the top (art entry C14). */
  readonly rolls?: boolean;
}

const inLeaf = (
  x: number,
  y: number,
  cx: number,
  cy: number,
  turn: number,
  a: number,
  b: number
) => {
  const dx = x - cx,
    dy = y - cy;
  const u = dx * Math.cos(turn) + dy * Math.sin(turn),
    v = -dx * Math.sin(turn) + dy * Math.cos(turn);
  return (u / a) ** 2 + (v / b) ** 2 < 1;
};

/** An ear of wheat, upright, its middle at 0, 0 and about 1 tall. */
function inEar(x: number, y: number) {
  if (Math.abs(x) < 0.016 && y > -0.5 && y < 0.36) return true;
  if (inLeaf(x, y, 0, 0.42, Math.PI / 2, 0.1, 0.042)) return true;
  for (let i = 0; i < 5; i++)
    if (inLeaf(Math.abs(x), y, 0.075, 0.3 - i * 0.115, 1.0, 0.09, 0.038)) return true;
  return inLeaf(Math.abs(x), y, 0.14, -0.3, 0.75, 0.17, 0.03);
}

/** `x` from the pole and `y` from the foot, in shares of the cloth. */
function paintAt(paint: FlagSpec['paint'], x: number, y: number, ratio: number): string | null {
  if (paint === 'castle') {
    // A swallowtail that narrows: gold edges, blue field, a gold lozenge by the pole.
    const half = 0.5 - 0.2 * x;
    const off = Math.abs(y - 0.5);
    if (off > half || off < (x - 0.68) * 0.75) return null;
    if (off > half - 0.1 || off < (x - 0.6) * 0.75) return '#d3a63c';
    return Math.abs(x - 0.27) * ratio + off < 0.2 ? '#d3a63c' : '#2c5fa3';
  }
  if (paint === 'mill') {
    // Three bands, green, cream and green, and the mill's own badge in the middle of them.
    if (x < 0.03) return '#e9e2d0';
    const [dx, dy] = [(x - 0.47) * ratio, y - 0.5];
    const away = Math.hypot(dx, dy);
    if (away < 0.345) {
      if (away > 0.305) return '#d6a13a';
      return inEar(dx * 1.85, dy * 1.85) ? '#f0c860' : '#1b5a43';
    }
    if (away < 0.385) return '#f1ead6';
    return Math.abs(dy) < 0.235 ? '#f1ead6' : '#1b5a43';
  }
  const edge = Math.min(x * ratio, y, (1 - x) * ratio, 1 - y);
  if (x < 0.035) return '#e9e2d0'; // the canvas sleeve on the halyard
  if (edge > 0.055 && edge < 0.1) return '#d9a738';
  if (inEar((x - 0.5) * ratio * 1.45, (y - 0.5) * 1.45)) return '#e2b64d';
  return '#1e5a64';
}

function createFlagPicture({ paint, long, tall }: FlagSpec): THREE.DataTexture {
  const width = 192,
    height = 128;
  const data = new Uint8Array(width * height * 4);
  const c = new THREE.Color(),
    sum = new THREE.Color();
  const out = { r: 0, g: 0, b: 0 };
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      let hits = 0;
      sum.setRGB(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const hex = paintAt(
          paint,
          (i + 0.25 + 0.5 * (k & 1)) / width,
          (j + 0.25 + 0.5 * (k >> 1)) / height,
          long / tall
        );
        if (!hex) continue;
        sum.add(c.set(hex));
        hits++;
      }
      // Bunting: a coarse even weave, and a seam at each third.
      const weave = 0.965 + 0.035 * ((i + j) % 2) - (Math.abs((j % 43) - 21) < 1 ? 0.05 : 0);
      if (hits) sum.multiplyScalar(weave / hits);
      else sum.set(paint === 'castle' ? '#d3a63c' : paint === 'mill' ? '#1b5a43' : '#1e5a64');
      sum.getRGB(out, THREE.SRGBColorSpace);
      const at = (j * width + i) * 4;
      data[at] = Math.round(out.r * 255);
      data[at + 1] = Math.round(out.g * 255);
      data[at + 2] = Math.round(out.b * 255);
      data[at + 3] = Math.round((hits / 4) * 255);
    }
  const texture = createColorDataTexture(data, width, height);
  texture.name = `flag-${paint}`;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** One picture for all flags of a paint: whoever takes a flag down leaves it. */
export const flagPicture = (spec: FlagSpec): THREE.DataTexture =>
  getTexture(`flag-${spec.paint}-v1`, () => createFlagPicture(spec));

export const PARISH_FLAG: FlagSpec = {
  name: 'parish',
  poles: [[6.35, 8.68, 6.55]],
  long: 1.6,
  tall: 0.98,
  airy: 0.5,
  paint: 'parish',
};
export const CASTLE_PENNANTS: FlagSpec = {
  name: 'castle',
  poles: [
    [-0.5, 18.1, 14.1],
    [14.9, 18.1, 14.1],
  ],
  long: 1.7,
  tall: 0.62,
  airy: 0.34,
  paint: 'castle',
};
