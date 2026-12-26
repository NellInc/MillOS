/**
 * The balloon of a rare dawn (art E18), true to size: an envelope of 24 gores, 16 m
 * across and 19 m high, its skirt, the burner on its frame and a willow basket with
 * three people in it. The origin is the basket's floor.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ball, rod, turned, type P3 } from './craft';

const GORES = 24;
const TO_A_GORE = 3;
const MOUTH = 4.3;
/** `[radius, height over the mouth]`: round shoulders, a long cone down to the mouth. */
const SIDE: readonly (readonly [number, number])[] = [
  [1.55, 0],
  [2.1, 1.05],
  [2.95, 2.45],
  [3.95, 4.0],
  [4.95, 5.6],
  [5.9, 7.2],
  [6.75, 8.8],
  [7.42, 10.35],
  [7.85, 11.8],
  [7.98, 13.1],
  [7.8, 14.35],
  [7.3, 15.5],
  [6.45, 16.55],
  [5.3, 17.4],
  [3.95, 18.05],
  [2.4, 18.48],
  [1.0, 18.66],
  [0.001, 18.7],
];
const TOP = SIDE[SIDE.length - 1][1];

/** The gores bulge between their tapes, so the light models each of them. */
export function balloonEnvelope(): THREE.BufferGeometry {
  const around = GORES * TO_A_GORE;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  SIDE.forEach(([radius, y], row) => {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const bulge = i % TO_A_GORE === 0 ? 0.972 : 1;
      position.push(Math.sin(a) * radius * bulge, MOUTH + y, Math.cos(a) * radius * bulge);
      uv.push(i / around, y / TOP);
      if (row === SIDE.length - 1 || i === around) continue;
      const p = row * (around + 1) + i;
      const q = p + around + 1;
      index.push(p, p + 1, q + 1, p, q + 1, q);
    }
  });
  const g = new THREE.BufferGeometry();
  g.name = 'rare-balloon-envelope';
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // The first and the last line are one seam.
  const n = g.getAttribute('normal');
  for (let row = 0; row < SIDE.length; row++) {
    const [p, q] = [row * (around + 1), row * (around + 1) + around];
    const v = new THREE.Vector3().fromBufferAttribute(n, p);
    v.add(new THREE.Vector3().fromBufferAttribute(n, q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z);
    n.setXYZ(q, v.x, v.y, v.z);
  }
  g.computeBoundingSphere();
  return g;
}

const CREAM = '#efe3c6';
const MADDER = '#a52f27';
const MUSTARD = '#d8982c';
const TEAL = '#1e4c57';
/** Panels up a gore; the band round the widest part steps from gore to gore. */
const PANELS = 32;
function panel(gore: number, row: number): string {
  const step = [0, 1, 2, 1][gore % 4];
  const band = row - 14 - step;
  if (row >= 29) return TEAL;
  if (row >= 27) return MUSTARD;
  if (band >= 0 && band < 2) return MUSTARD;
  if (band >= 2 && band < 5) return TEAL;
  if (band >= 5 && band < 7) return MUSTARD;
  if (row < 2) return TEAL;
  return gore % 2 ? CREAM : MADDER;
}

/** The cloth's colours, and what of them shows when the burner lights it from inside. */
export function balloonCloth(): { map: THREE.DataTexture; glow: THREE.DataTexture } {
  const across = 8;
  const width = GORES * across;
  const up = 4;
  const height = PANELS * up;
  const cloth = new Uint8Array(width * height * 4);
  const light = new Uint8Array(width * height * 4);
  const dye = new THREE.Color();
  const lamp = new THREE.Color();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const gore = Math.floor(x / across);
      const tape = x % across === 0;
      const seam = y % up === 0;
      dye.set(panel(gore, Math.floor(y / up)));
      if (tape) dye.multiplyScalar(0.62);
      else if (seam) dye.multiplyScalar(0.88);
      const v = y / height;
      // Hot at the mouth, warm to the shoulders, dull at the crown.
      const reach = 0.16 + 0.84 * Math.exp(-(((v - 0.3) / 0.34) ** 2));
      lamp.copy(dye).multiplyScalar(reach);
      const at = (y * width + x) * 4;
      dye.convertLinearToSRGB();
      lamp.convertLinearToSRGB();
      for (const [out, c] of [
        [cloth, dye],
        [light, lamp],
      ] as const) {
        out[at] = Math.round(c.r * 255);
        out[at + 1] = Math.round(c.g * 255);
        out[at + 2] = Math.round(c.b * 255);
        out[at + 3] = 255;
      }
    }
  const texture = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, width, height);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { map: texture(cloth), glow: texture(light) };
}

/** Somebody standing in the basket, from the hips up; it is never nearer than thirty metres. */
function aboard(
  b: PlotGeometry,
  [x, y, z]: P3,
  yaw: number,
  coat: string,
  skin: string,
  hair: string,
  hand: P3
) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const at = (px: number, py: number, pz: number): P3 => [
    x + px * c + pz * s,
    y + py,
    z - px * s + pz * c,
  ];
  turned(
    b,
    [
      [0.14, 0.75],
      [0.17, 0.95],
      [0.21, 1.3],
      [0.17, 1.44],
      [0.06, 1.5],
    ],
    [x, y, z],
    coat,
    9
  );
  rod(b, at(0, 1.46, 0), at(0, 1.56, 0.01), 0.05, skin, 7);
  ball(b, at(0, 1.64, 0.02), [0.088, 0.115, 0.1], skin, 9, yaw);
  ball(b, at(0, 1.68, -0.012), [0.097, 0.1, 0.102], hair, 9, yaw);
  const elbow = at(0.27, 1.16, 0.08);
  rod(b, at(0.19, 1.39, 0), elbow, 0.05, coat, 6);
  rod(b, elbow, at(...hand), 0.04, coat, 6);
  ball(b, at(...hand), [0.045, 0.045, 0.045], skin, 6);
  rod(b, at(-0.19, 1.39, 0), at(-0.27, 1.14, 0.08), 0.05, coat, 6);
  rod(b, at(-0.27, 1.14, 0.08), at(-0.12, 1.1, 0.36), 0.04, coat, 6);
}

export function balloonBasket(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const [halfX, halfZ, tall] = [0.85, 0.62, 1.12];
  const willow = ['#a9783f', '#96672f', '#b5854a'];
  // The weave: rounds of willow, each a little in or out of the last.
  for (let i = 0; i < 9; i++) {
    const y = 0.06 + (i + 0.5) * ((tall - 0.1) / 9);
    const out = i % 2 ? 0.012 : 0;
    const high = (tall - 0.1) / 9 + 0.004;
    for (const side of [1, -1]) {
      b.box([2 * (halfX + out), high, 0.05], [0, y, side * (halfZ + out)], willow[i % 3]);
      b.box([0.05, high, 2 * (halfZ + out)], [side * (halfX + out), y, 0], willow[(i + 1) % 3]);
    }
  }
  b.box([2 * halfX, 0.06, 2 * halfZ], [0, 0.03, 0], '#6d4a27');
  // Skids, hide round the foot, a padded suede rim.
  for (const x of [-0.5, 0, 0.5]) b.box([0.08, 0.07, 1.36], [x, -0.03, 0], '#4d341d');
  for (const side of [1, -1]) {
    b.box([2 * halfX + 0.09, 0.15, 0.07], [0, 0.08, side * (halfZ + 0.012)], '#5b3a22');
    b.box([0.07, 0.15, 2 * halfZ + 0.09], [side * (halfX + 0.012), 0.08, 0], '#5b3a22');
    rod(b, [-halfX, tall, side * halfZ], [halfX, tall, side * halfZ], 0.062, '#6e3f24', 8);
    rod(b, [side * halfX, tall, -halfZ], [side * halfX, tall, halfZ], 0.062, '#6e3f24', 8);
  }
  // Four padded uprights, the burner's frame, and the wires to the mouth.
  const frame = 2.12;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      ball(b, [x * halfX, tall, z * halfZ], [0.075, 0.07, 0.075], '#6e3f24', 7);
      rod(b, [x * halfX, tall, z * halfZ], [x * 0.52, frame, z * 0.42], 0.035, '#33414a', 6);
      for (const spread of [-0.32, 0.32]) {
        const a = Math.atan2(x, z) + spread;
        rod(
          b,
          [x * 0.52, frame, z * 0.42],
          [Math.sin(a) * 1.55, MOUTH + 0.05, Math.cos(a) * 1.55],
          0.011,
          '#4c5257',
          4
        );
      }
    }
  for (const side of [1, -1]) {
    rod(b, [-0.52, frame, side * 0.42], [0.52, frame, side * 0.42], 0.03, '#8b9196', 6);
    rod(b, [side * 0.52, frame, -0.42], [side * 0.52, frame, 0.42], 0.03, '#8b9196', 6);
    // Two cans side by side on a bar.
    turned(
      b,
      [
        [0.09, 0],
        [0.13, 0.05],
        [0.13, 0.42],
        [0.11, 0.46],
      ],
      [side * 0.17, frame - 0.04, 0],
      '#a7adb0',
      12
    );
    rod(b, [side * 0.17, frame - 0.02, 0], [side * 0.52, frame, 0], 0.022, '#8b9196', 5);
    // Gas in two corners.
    turned(
      b,
      [
        [0.13, 0.06],
        [0.14, 0.12],
        [0.14, 0.78],
        [0.07, 0.86],
      ],
      [side * 0.66, 0, -side * 0.44],
      '#8d3a2e',
      10
    );
  }
  // The skirt under the mouth, open to the wind on one side as a scoop is.
  const cloth: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const pieces = 24;
  for (let i = 0; i <= pieces; i++) {
    const a = (i / pieces) * Math.PI * 2;
    const drop = 1.15 - 0.45 * Math.max(0, Math.cos(a));
    for (const [r, y] of [
      [1.55, MOUTH + 0.02],
      [1.32, MOUTH - drop],
    ]) {
      cloth.push(Math.sin(a) * r, y, Math.cos(a) * r);
      normal.push(Math.sin(a), 0.1, Math.cos(a));
    }
    if (i === pieces) continue;
    const p = i * 2;
    index.push(p, p + 1, p + 3, p, p + 3, p + 2, p, p + 3, p + 1, p, p + 2, p + 3);
  }
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(cloth, 3));
  skirt.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  skirt.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pieces + 1) * 4), 2));
  skirt.setIndex(index);
  b.add(skirt, '#c9b78e');
  // The pilot has a hand on the burner; one passenger points down, one leans on the rim.
  aboard(b, [0.05, 0.08, 0.16], 0.1, '#33475c', '#dba788', '#4a3222', [0.14, 1.92, 0.1]);
  aboard(b, [-0.5, 0.08, 0.2], -0.5, '#8f3d34', '#8a5a41', '#1a1512', [0.3, 1.14, 0.62]);
  aboard(b, [0.52, 0.02, -0.06], 1.35, '#c08a34', '#ecc3aa', '#d9d2c3', [0.2, 1.08, 0.36]);
  const g = b.finish({ keepIndices: true });
  g.name = 'rare-balloon-basket';
  return g;
}

/** The flame over the burner's cans: `scale.y` is how high it stands. */
export function balloonFlame(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  for (const x of [-0.17, 0.17]) {
    turned(
      b,
      [
        [0.06, 0],
        [0.17, 0.35],
        [0.2, 0.9],
        [0.13, 1.7],
        [0.001, 2.6],
      ],
      [x, 0, 0],
      '#ff9a3c',
      9
    );
    turned(
      b,
      [
        [0.05, 0.02],
        [0.09, 0.3],
        [0.1, 0.7],
        [0.05, 1.2],
        [0.001, 1.6],
      ],
      [x, 0, 0],
      '#ffe9b0',
      8
    );
  }
  const g = b.finish({ keepIndices: true });
  g.name = 'rare-balloon-flame';
  return g;
}
export const FLAME_FOOT = 2.5;
