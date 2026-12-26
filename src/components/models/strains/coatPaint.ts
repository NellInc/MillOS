import * as THREE from 'three';

/**
 * Coats painted in code, over an animal's own picture (art entry G7).
 *
 * The delivered animals have one picture each. Here every texel of it is given
 * the place it has on the standing animal, and a recipe says what colour that
 * place is: patches, a belt, spots or hackles that run on over the picture's
 * seams, with eyes, muzzle and hooves kept from the picture.
 *
 * The last column of the picture is a row of plain colours for whatever is
 * added to the body: eyes, lids, hair, a strap. A triangle with all its corners
 * on one of them has no width in the picture, so it reads the full-size column
 * at any distance.
 */
export const COAT_SIZE = 512;

/** Red, green and blue as the picture has them, 0 to 1. */
export type Colour = readonly [r: number, g: number, b: number];
export type MutableColour = [r: number, g: number, b: number];
/** What colour the place (x, y, z) of the standing animal is, where the picture had `from`. */
export type CoatRecipe = (
  x: number,
  y: number,
  z: number,
  from: Colour,
  out: MutableColour
) => void;

export interface Swatch {
  colour: Colour;
  /** 0 a wet eye, 1 dry hair. */
  rough: number;
}

/** Where on the standing animal each texel lies; `covered` is 0 where the picture is spare. */
export interface CoatGround {
  places: Float32Array;
  covered: Uint8Array;
}

/** `points` are the animal's own metres. The picture's rows run as the file has them. */
export function layOut(
  geometry: THREE.BufferGeometry,
  points: readonly THREE.Vector3[],
  size = COAT_SIZE
): CoatGround {
  const places = new Float32Array(size * size * 3);
  const covered = new Uint8Array(size * size);
  const uv = geometry.attributes.uv;
  const index = geometry.index!;
  const EDGE = -0.75 / 100;
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const [ax, ay] = [uv.getX(a) * size - 0.5, uv.getY(a) * size - 0.5];
    const [bx, by] = [uv.getX(b) * size - 0.5, uv.getY(b) * size - 0.5];
    const [cx, cy] = [uv.getX(c) * size - 0.5, uv.getY(c) * size - 0.5];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const [pa, pb, pc] = [points[a], points[b], points[c]];
    const top = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const bottom = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    const left = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const right = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    for (let y = top; y <= bottom; y += 1)
      for (let x = left; x <= right; x += 1) {
        const wb = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area,
          wc = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area,
          wa = 1 - wb - wc;
        if (wa < EDGE || wb < EDGE || wc < EDGE) continue;
        const at = y * size + x;
        covered[at] = 1;
        places[at * 3] = pa.x * wa + pb.x * wb + pc.x * wc;
        places[at * 3 + 1] = pa.y * wa + pb.y * wb + pc.y * wc;
        places[at * 3 + 2] = pa.z * wa + pb.z * wb + pc.z * wc;
      }
  }
  return { places, covered };
}

/** Texels painted between two pauses: a few milliseconds' worth. */
const SLICE = 24_000;

/**
 * Paints one coat into `out` (rows of RGBA). A generator, so that a dozen coats
 * need not hold up a frame.
 */
export function* paintCoat(
  { places, covered }: CoatGround,
  from: ArrayLike<number>,
  recipe: CoatRecipe,
  swatches: readonly Swatch[],
  out: Uint8Array,
  size = COAT_SIZE
): Generator<void, void> {
  const was: MutableColour = [0, 0, 0],
    is: MutableColour = [0, 0, 0];
  let done = 0;
  const rim: number[] = [];
  const reached = covered.slice();
  for (let at = 0; at < covered.length; at += 1) {
    if (!covered[at]) continue;
    for (let i = 0; i < 3; i += 1) was[i] = from[at * 4 + i] / 255;
    recipe(places[at * 3], places[at * 3 + 1], places[at * 3 + 2], was, is);
    for (let i = 0; i < 3; i += 1)
      out[at * 4 + i] = Math.round(255 * Math.min(1, Math.max(0, is[i])));
    out[at * 4 + 3] = 255;
    rim.push(at);
    done += 1;
    if (done % SLICE === 0) yield;
  }
  // The spare ground takes the colour next to it, so that no seam shows from far off.
  for (let n = 0; n < rim.length; n += 1) {
    const at = rim[n],
      x = at % size;
    for (const [next, ok] of [
      [at - 1, x > 0],
      [at + 1, x < size - 1],
      [at - size, at >= size],
      [at + size, at < size * (size - 1)],
    ] as const) {
      if (!ok || reached[next]) continue;
      reached[next] = 1;
      for (let i = 0; i < 4; i += 1) out[next * 4 + i] = out[at * 4 + i];
      rim.push(next);
    }
  }
  yield;
  for (let y = 0; y < size; y += 1) {
    const { colour } = swatches[Math.min(swatches.length - 1, Math.floor((y / size) * SWATCHES))];
    for (let i = 0; i < 3; i += 1) out[(y * size + size - 1) * 4 + i] = Math.round(colour[i] * 255);
    out[(y * size + size - 1) * 4 + 3] = 255;
  }
}

/** Room for this many plain colours down the last column. */
export const SWATCHES = 16;
export const swatchUv = (n: number): [u: number, v: number] => [
  1 - 0.5 / COAT_SIZE,
  (n + 0.5) / SWATCHES,
];

/** How rough each place is: hair all over, and each plain colour as it says. */
export function roughnessOf(swatches: readonly Swatch[], hair: number): THREE.DataTexture {
  const wide = COAT_SIZE;
  const data = new Uint8Array(wide * SWATCHES * 4);
  for (let y = 0; y < SWATCHES; y += 1)
    for (let x = 0; x < wide; x += 1) {
      const rough = x < wide - 1 ? hair : (swatches[y]?.rough ?? hair);
      data.set([0, Math.round(rough * 255), 0, 255], (y * wide + x) * 4);
    }
  const texture = new THREE.DataTexture(data, wide, SWATCHES);
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The pixels of a picture that has loaded, or null where there is no canvas to read it with. */
export function readPixels(texture: THREE.Texture | null, size = COAT_SIZE) {
  const image = texture?.image as CanvasImageSource | undefined;
  if (!image || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.drawImage(image, 0, 0, size, size);
  return pen.getImageData(0, 0, size, size).data;
}

/** An empty coat, to be painted; it reads as `from` until then. */
export function coatTexture(from: ArrayLike<number>, wide = COAT_SIZE, high = wide) {
  const texture = new THREE.DataTexture(Uint8Array.from(from), wide, high);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
