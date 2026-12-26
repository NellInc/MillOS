import * as THREE from 'three';
import { MILL_WORDMARK, STAMP_CAP_HEIGHT, STAMP_GLYPHS } from '../../../textures/millStampShapes';

type Rings = readonly (readonly number[])[];

const toPoints = (ring: readonly number[]) =>
  Array.from(
    { length: ring.length / 2 },
    (_, i) => new THREE.Vector2(ring[2 * i], -ring[2 * i + 1])
  );
const inside = (p: THREE.Vector2, ring: THREE.Vector2[]) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      odd = !odd;
  }
  return odd;
};

/** Even-odd rings, y down, as shapes with holes, y up. */
function shapesOf(rings: Rings): THREE.Shape[] {
  const outlines = rings.map(toPoints);
  const owner = outlines.map((ring, i) =>
    outlines.findIndex((other, j) => j !== i && inside(ring[0], other))
  );
  return outlines.flatMap((ring, i) => {
    if (owner[i] >= 0) return [];
    const shape = new THREE.Shape(ring);
    shape.holes = outlines.filter((_, j) => owner[j] === i).map((hole) => new THREE.Path(hole));
    return [shape];
  });
}

/** Flat paint facing +z, centred on x, standing on y 0, `scale` metres to a unit. */
function paint(shapes: THREE.Shape[], width: number, height: number, scale: number) {
  return new THREE.ShapeGeometry(shapes, 1).translate(-width / 2, height, 0).scale(scale, scale, 1);
}

/** One ink of a drawing `height` metres tall. */
export const paintedRings = (
  rings: Rings,
  sheet: { readonly width: number; readonly height: number },
  height: number
): THREE.BufferGeometry => paint(shapesOf(rings), sheet.width, sheet.height, height / sheet.height);

/** The mill's own wordmark, `height` metres tall. */
export const paintedWordmark = (height: number): THREE.BufferGeometry =>
  paintedRings(MILL_WORDMARK.ink, MILL_WORDMARK, height);

/** Capitals of the mill's stamp alphabet, `height` metres tall. `space` is extra, in units. */
export function paintedWords(text: string, height: number, space = 12): THREE.BufferGeometry {
  let x = 0;
  const shapes = [...text].flatMap((letter) => {
    const glyph = STAMP_GLYPHS[letter];
    if (!glyph) {
      x += STAMP_CAP_HEIGHT * 0.36;
      return [];
    }
    const [advance, rings] = glyph;
    const moved = rings.map((ring) => ring.map((v, i) => (i % 2 ? v : v + x)));
    x += advance + space;
    return shapesOf(moved);
  });
  return paint(shapes, x - space, STAMP_CAP_HEIGHT, height / STAMP_CAP_HEIGHT);
}

/** Turns flat paint out to one side of a vehicle, `x` from its middle. */
export const onSide = (paintwork: THREE.BufferGeometry, x: number, y: number, z = 0) =>
  paintwork.rotateY((Math.sign(x) * Math.PI) / 2).translate(x, y, z);
