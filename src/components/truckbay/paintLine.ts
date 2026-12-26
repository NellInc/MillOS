import * as THREE from 'three';
import { createLinearDataTexture, fbmNoise } from '../../utils/textureGenerator';

/**
 * THIN DOCK PAINT, DRAWN SO IT CANNOT DASH.
 *
 * A 0.25 m line seen across the apron from the shipping camera covers under a
 * pixel at a grazing angle, and with no MSAA (the composer runs without
 * multisampling) the rasteriser keeps it on some pixels and drops it on the
 * next: bay edges, guide lines, stop bars and laser lines read as dotted dashes
 * over the coloured bands. Widening the paint would change the markings.
 *
 * Instead the quad is widened and the paint moved into a mipmapped mask: up
 * close the mask draws the line at its real width; far away the mip chain
 * averages it into a continuous, softer line over the wider quad. The mask
 * holds the same amount of paint as the line, so distance only softens it.
 *
 * Working if the dock lines read as unbroken strokes in `shipping` at both
 * 1280 and 2560 wide (`paintLine.test.ts` pins the geometry and the mask).
 */

/** Anything narrower than this is a line, not a fill. */
export const THIN_PAINT_LIMIT = 0.5;
/** The quad is at least three times the line and never under this, metres. */
export const PAINT_LINE_MIN_QUAD = 0.75;
const PAINT_LINE_PAD = 3;
const MASK_SIZE = 128;

export function paintLineQuad(width: number): { quadWidth: number; core: number } {
  if (width >= THIN_PAINT_LIMIT) return { quadWidth: width, core: 1 };
  const quadWidth = Math.max(width * PAINT_LINE_PAD, PAINT_LINE_MIN_QUAD);
  return { quadWidth, core: width / quadWidth };
}

/**
 * Coverage across the quad: the line's share of each texel, so a core
 * narrower than a texel still carries its full amount of paint.
 */
export function paintLineProfile(core: number, size: number = MASK_SIZE): number[] {
  const half = core / 2;
  return Array.from({ length: size }, (_, index) => {
    if (index === 0 || index === size - 1) return 0;
    const a = index / size - 0.5;
    const b = (index + 1) / size - 0.5;
    const overlap = Math.max(0, Math.min(b, half) - Math.max(a, -half));
    return Math.min(1, overlap * size);
  });
}

const masks = new Map<string, THREE.DataTexture>();

/**
 * The mask for one core fraction. `across` names the UV axis that crosses the
 * line: 'u' for a line running along the plane's height, 'v' for one running
 * along its width. alphaMap reads GREEN, so R, G and B all carry it.
 */
export function paintLineMask(core: number, across: 'u' | 'v'): THREE.DataTexture {
  const key = `${core.toFixed(4)}:${across}`;
  const cached = masks.get(key);
  if (cached) return cached;
  const profile = paintLineProfile(core);
  const width = across === 'u' ? MASK_SIZE : 4;
  const height = across === 'u' ? 4 : MASK_SIZE;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const byte = Math.round(profile[across === 'u' ? x : y] * 255);
      const offset = (y * width + x) * 4;
      data[offset] = byte;
      data[offset + 1] = byte;
      data[offset + 2] = byte;
      data[offset + 3] = 255;
    }
  }
  const texture = createLinearDataTexture(data, width, height);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  // A grazing view squeezes the mask across the line far harder than along
  // it; anisotropic filtering keeps the mip from blurring the line away.
  texture.anisotropy = 8;
  masks.set(key, texture);
  return texture;
}

/** Metres of line one worn mask covers before it repeats, and its texels along that. */
const WORN_METRES = 12;
const WORN_LONG = 256;

/**
 * The same mask with the paint worn along its length (finPaving): scuffed thin
 * where feet and wheels cross it, chipped at its edges, and gone in places.
 */
export function wornPaintLineMask(core: number, across: 'u' | 'v'): THREE.DataTexture {
  const key = `worn:${core.toFixed(4)}:${across}`;
  const cached = masks.get(key);
  if (cached) return cached;
  const profile = paintLineProfile(core);
  const width = across === 'u' ? MASK_SIZE : WORN_LONG;
  const height = across === 'u' ? WORN_LONG : MASK_SIZE;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [side, along] = across === 'u' ? [x, y] : [y, x];
      // Read round a circle, so the mask meets itself where it repeats.
      const turn = (along / WORN_LONG) * Math.PI * 2;
      const [cx, cz] = [Math.cos(turn), Math.sin(turn)];
      const long = fbmNoise(20 + cx * 2.2, 30 + cz * 2.2, 3);
      const chips = fbmNoise(60 + cx * 11 + side * 0.09, 70 + cz * 11 + side * 0.05, 2);
      const kept = Math.max(0, Math.min(1, 0.2 + (long * 0.75 + chips * 0.6 - 0.32) * 1.9));
      data.fill(
        Math.round(profile[side] * kept * 255),
        (y * width + x) * 4,
        (y * width + x) * 4 + 3
      );
      data[(y * width + x) * 4 + 3] = 255;
    }
  const texture = createLinearDataTexture(data, width, height);
  // The mesh gives its own length in repeats (`wornPaintRepeats`); the edge texels are bare.
  texture.wrapS = across === 'u' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapT = across === 'u' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  masks.set(key, texture);
  return texture;
}

/** A line's quad with its own stretch of the worn mask, so no two lines wear alike. */
export function wornPaintPlane(
  quadWidth: number,
  length: number,
  along: 'x' | 'z',
  place: number
): THREE.PlaneGeometry {
  const plane =
    along === 'z'
      ? new THREE.PlaneGeometry(quadWidth, length)
      : new THREE.PlaneGeometry(length, quadWidth);
  const uv = plane.getAttribute('uv');
  const from = Math.abs(place * 0.381) % 1;
  for (let i = 0; i < uv.count; i += 1)
    if (along === 'z') uv.setY(i, from + (uv.getY(i) * length) / WORN_METRES);
    else uv.setX(i, from + (uv.getX(i) * length) / WORN_METRES);
  return plane;
}
