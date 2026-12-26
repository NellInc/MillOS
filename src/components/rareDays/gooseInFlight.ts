/**
 * A greylag goose in the air (art E18): one shape with three morph targets, so a
 * whole skein is one instanced draw with each bird at its own beat. Metres, bill
 * along +z, the origin in the middle of the body. A skein is seen from below and from
 * the side, forty metres off: neck, white stern, pale forewing and broad dark hand
 * are what tells it is geese.
 */
import * as THREE from 'three';

export const GOOSE_MORPHS = ['up', 'down', 'tip'] as const;
export const GOOSE_WING = { up: 0.78, down: 0.6 } as const;

type V = [number, number, number];
/** z, y, half width, half height, colour above, colour below. */
type Ring = readonly [number, number, number, number, string, string];
const BODY: readonly Ring[] = [
  [-0.47, 0.03, 0.012, 0.008, '#f1efe8', '#f1efe8'],
  [-0.41, 0.02, 0.05, 0.02, '#6d6458', '#f4f2ec'],
  [-0.33, 0.01, 0.075, 0.05, '#e9e6de', '#f4f2ec'],
  [-0.22, -0.005, 0.105, 0.09, '#8b8175', '#ded8cc'],
  [-0.08, -0.015, 0.128, 0.118, '#7d7266', '#a79c8d'],
  [0.08, -0.01, 0.122, 0.112, '#7d7266', '#a3988a'],
  [0.2, 0.01, 0.092, 0.086, '#857a6d', '#a59a8b'],
  [0.3, 0.032, 0.056, 0.056, '#83776a', '#9c9080'],
  [0.42, 0.05, 0.039, 0.041, '#7b6f62', '#8d8172'],
  [0.54, 0.062, 0.036, 0.038, '#776b5e', '#86796a'],
  [0.62, 0.068, 0.045, 0.05, '#74685b', '#807364'],
  [0.68, 0.064, 0.036, 0.04, '#74685b', '#807364'],
  [0.7, 0.056, 0.026, 0.028, '#d9853c', '#d9853c'],
  [0.77, 0.04, 0.012, 0.013, '#e0965a', '#e0965a'],
];
const SIDES = 9;
/** Metres out from the shoulder, leading edge, trailing edge; the wrist is the third. */
const WING: readonly (readonly [number, number, number])[] = [
  [0, 0.13, -0.17],
  [0.18, 0.17, -0.185],
  [0.38, 0.2, -0.17],
  [0.55, 0.15, -0.165],
  [0.68, 0.06, -0.15],
  [0.79, -0.045, -0.135],
];
const WRIST = 0.38;
const ACROSS = 4;

function corners(lift: number, tip: number): V[] {
  const out: V[] = [];
  for (const [z, y, rx, ry] of BODY)
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      out.push([Math.sin(a) * rx, y + Math.cos(a) * ry, z]);
    }
  const hand = lift + tip;
  for (const side of [1, -1])
    for (const top of [1, -1])
      for (const [o, lead, trail] of WING)
        for (let c = 0; c < ACROSS; c++) {
          const chord = c / (ACROSS - 1);
          const arm = Math.min(o, WRIST);
          const rest = o - arm;
          const thick =
            0.026 * Math.sin(Math.PI * Math.min(1, chord * 1.2 + 0.05)) * (1 - o) + top * 0.006;
          const x = 0.075 + arm * Math.cos(lift) + rest * Math.cos(hand) - thick * Math.sin(lift);
          const y = 0.055 + arm * Math.sin(lift) + rest * Math.sin(hand) + thick * Math.cos(lift);
          out.push([side * x, y, lead + (trail - lead) * chord]);
        }
  return out;
}

function skin() {
  const index: number[] = [];
  const colours: string[] = [];
  BODY.forEach(([, , , , above, below], r) => {
    for (let s = 0; s < SIDES; s++) {
      colours.push(Math.cos((s / SIDES) * Math.PI * 2) > 0.05 ? above : below);
      if (r === BODY.length - 1) continue;
      const n = (s + 1) % SIDES;
      const [a, b, c, d] = [r * SIDES + s, r * SIDES + n, (r + 1) * SIDES + n, (r + 1) * SIDES + s];
      index.push(a, d, c, a, c, b);
    }
  });
  let at = BODY.length * SIDES;
  for (const side of [1, -1])
    for (const top of [1, -1]) {
      WING.forEach((_, l) => {
        for (let c = 0; c < ACROSS; c++) {
          const flight = c === ACROSS - 1 || l >= 4;
          colours.push(
            flight
              ? top > 0
                ? '#37322d'
                : '#5a534b'
              : c === 0 || (c === 1 && l > 1)
                ? '#b7b6b0'
                : top > 0
                  ? '#80766a'
                  : '#8f8a80'
          );
          if (l === WING.length - 1 || c === ACROSS - 1) continue;
          const a = at + l * ACROSS + c;
          if (side * top > 0) index.push(a, a + ACROSS, a + ACROSS + 1, a, a + ACROSS + 1, a + 1);
          else index.push(a, a + ACROSS + 1, a + ACROSS, a, a + 1, a + ACROSS + 1);
        }
      });
      at += WING.length * ACROSS;
    }
  return { index, colours };
}

export function gooseInFlight(): THREE.BufferGeometry {
  const { index, colours } = skin();
  const flat = (points: readonly V[]) => new Float32Array(points.flat());
  const shape = (lift: number, tip: number) => {
    const position = flat(corners(lift, tip));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return { position, normal: g.getAttribute('normal').array as Float32Array };
  };
  const base = shape(0, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'rare-goose';
  geometry.setAttribute('position', new THREE.BufferAttribute(base.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(base.normal, 3));
  const paint = new Float32Array(colours.length * 3);
  const dye = new THREE.Color();
  colours.forEach((colour, i) => dye.set(colour).toArray(paint, i * 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  geometry.setIndex(index);
  const targets = [shape(GOOSE_WING.up, 0), shape(-GOOSE_WING.down, 0), shape(0, 0.62)];
  const minus = (a: Float32Array, b: Float32Array) =>
    new THREE.BufferAttribute(
      a.map((v, i) => v - b[i]),
      3
    );
  geometry.morphAttributes.position = targets.map((t) => minus(t.position, base.position));
  geometry.morphAttributes.normal = targets.map((t) => minus(t.normal, base.normal));
  geometry.morphTargetsRelative = true;
  return geometry;
}
