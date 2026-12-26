import * as THREE from 'three';
import { WAY_RAILS } from '../../constants/meadowWay';
import { VALLEY_WALK_PATHS } from '../../constants/valleyWalk';
import { artOn } from '../../runtime/artSwitches';

/** The kerbed island the weighbridge's office stands on (`WEIGHBRIDGE_ISLAND`), where nothing grows. */
export const WEIGHBRIDGE_KERBS = { minX: 29, maxX: 34.1, minZ: 106.4, maxZ: 115.7 } as const;

// One small cutout sheet for seed spray, the close sward and branched
// flower heads. The front petals and broad leaves stay three dimensional.
// The top-left cell is solid white for their existing vertex colours.
export function vergeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d')!;
  let seed = 46282;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  const ellipse = (x: number, y: number, w: number, h: number, a: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(x, y, w, h, a, 0, Math.PI * 2);
    g.fill();
  };
  for (let cell = 1; cell < 16; cell++) {
    g.save();
    g.translate(128 * (cell % 4), 128 * Math.floor(cell / 4));
    g.beginPath();
    g.rect(2, 2, 124, 125);
    g.clip();
    const tuft = cell <= 6,
      oat = cell === 5 || cell === 6;
    for (let j = 0; j < (tuft ? 51 : 19); j++) {
      const foot = 30 + 65 * random(),
        height = (19 + random() * 93) * (tuft ? 0.92 : 0.54);
      const x = 64 + (random() - 0.5) * 118,
        tip = 128 - height + Math.abs(x - 64) * 0.47;
      const mid = foot * 0.85 + x * 0.15;
      const dark = cell % 2 === 1;
      const ink = g.createLinearGradient(foot, 127, x, tip);
      ink.addColorStop(0, '#403d24');
      ink.addColorStop(0.41, dark ? '#587539' : '#7c883e');
      ink.addColorStop(1, random() > 0.75 ? '#c5b963' : dark ? '#8eaa43' : '#acc45c');
      g.fillStyle = ink;
      const w = 1.48 + random() * 2.8;
      g.beginPath();
      g.moveTo(foot - w, 128);
      g.quadraticCurveTo(mid - w, tip + height * 0.14, x, tip);
      g.quadraticCurveTo(mid + w, tip + height * 0.25, foot + w, 128);
      g.fill();
    }
    if (cell > 4) {
      const count = oat ? 6 : cell < 10 ? 3 : 5;
      for (let j = 0; j < count; j++) {
        const x = 21 + 88 * ((j + 0.25 + 0.5 * random()) / count),
          y = 9 + (cell < 10 ? 9 : 3) + random() * 38;
        const r = 47 + 34 * random();
        g.strokeStyle = '#70863f';
        g.lineWidth = 1.85;
        g.beginPath();
        g.moveTo(r, 127);
        g.quadraticCurveTo(r * 0.46 + x * 0.54, y + 36, x, y);
        g.stroke();
        for (let i = 0; i < 6; i++) {
          const a = i % 2 === 0 ? 1 : -1;
          ellipse(
            x + (r - x) * (0.36 + 0.074 * i) + a * 5,
            y + 39 + i * 7,
            2.4,
            9,
            a * 1.04,
            i % 3 ? '#789736' : '#99aa3e'
          );
        }
        if (oat && artOn('endFarm')) {
          // Wild oats: a loose panicle, each grain hung on a hair of its own, still half green.
          for (let i = 0; i < 13; i++) {
            const a = i % 2 ? 1 : -1;
            const out = a * (2.5 + (i % 5) * 1.9) * (0.35 + i / 13);
            const [X, Y] = [x + out + (r - x) * 0.03 * i, y + 1 + 3.1 * i + (i % 3) * 1.4];
            g.strokeStyle = '#93994f';
            g.lineWidth = 0.7;
            g.beginPath();
            g.moveTo(x + (r - x) * 0.03 * i, Y - 5);
            g.quadraticCurveTo(X, Y - 6, X, Y - 2);
            g.stroke();
            ellipse(X, Y, 1.25, 3.7, a * 0.22, ['#c4b86e', '#a3a357', '#d3c184'][i % 3]);
          }
        } else if (oat) {
          // ART endFarm: the ladder of nine grains goes when endFarm is on for good.
          for (let i = 0; i < 9; i++) {
            const a = i % 2 ? 1 : -1;
            ellipse(
              x + a * (2 + i * 0.23),
              y + 3 * i,
              1.8,
              5,
              a * 0.76,
              i % 3 ? '#f6d284' : '#dfae5c'
            );
          }
        } else if (cell < 10) {
          // Foxglove spires: buds above hanging, pale-lipped bells.
          for (let i = 0; i < 11; i++) {
            const t = i / 11,
              a = i % 2 ? -1 : 1;
            const X = x + a * (1.5 + 5 * t) + (r - x) * 0.36 * t,
              Y = y + 3.47 * i;
            ellipse(X, Y, 2.1 + 2.6 * t, 3 + 2 * t, -a * 0.45, cell === 9 ? '#be4b82' : '#8774dc');
            if (i > 2)
              ellipse(
                X + a * 1.17,
                Y + 2.7,
                2.1 + 1.91 * t,
                1.6,
                a * 0.12,
                cell === 9 ? '#ffd3c6' : '#ccc9fa'
              );
          }
        } else {
          const red = cell === 10 || cell === 14;
          // Slightly nodding heads. Vary the exposed and folded sides of
          // each petal before the warm street lighting hits this atlas.
          const radius = red ? 3.5 + 1.38 * Math.sin(x * y) ** 2 : 3.8;
          const tilt = red ? 0.49 + 0.29 * Math.cos(x * 4) ** 2 : 0.69;
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + x;
            ellipse(
              x + Math.cos(a) * radius,
              y + Math.sin(a) * radius * tilt,
              red ? radius * (0.7 + 0.12 * Math.sin(y + i)) : 1.84,
              radius,
              a - 1.57,
              red
                ? ['#9b4545', '#bf534b', '#db7061', '#ca6354'][(i + j) % 4]
                : cell === 11
                  ? '#edb239'
                  : '#fff6df'
            );
          }
          ellipse(x, y, radius * 0.54, radius * tilt * 0.63, 0, red ? '#481e34' : '#de8e23');
          if (red) ellipse(x, y - 0.8, 0.98, 0.65, 0, '#ad9964');
        }
      }
    }
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}

/** Whether a root here would stand on the valley walk (ART E9), whose paths are square-ended. */
const onWalk = (x: number, z: number) =>
  artOn('E9') &&
  VALLEY_WALK_PATHS.some(({ start, end, width }) =>
    [x, z].every((v, k) => {
      const reach = 0.2 + (start[k] === end[k] ? width / 2 : 0);
      return v > Math.min(start[k], end[k]) - reach && v < Math.max(start[k], end[k]) + reach;
    })
  );

// The brighter heads run in short drifts rather than a random sprinkling of
// confetti. All the stalks, blades, petals and seeds share one wind draw.
// Roots are at the datum; only tips travel with the field wind.
export function valleyBorders() {
  const vertices: number[] = [],
    colours: number[] = [],
    uv: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const paint = new THREE.Color();
  let seed = 4217;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Soft curved normals keep the very thin leaves translucent in low sun.
  function point(x: number, y: number, z: number, gain: number, nx = 0, nz = 0) {
    colours.push(paint.r * gain, paint.g * gain, paint.b * gain);
    normals.push(nx, 1, nz);
    uv.push(0.125, 0.875);
    return vertices.push(x, y, z) / 3 - 1;
  }
  function tuft(x: number, z: number, h: number, w: number, angle: number, cell: number) {
    const u = (Math.cos(angle) * w) / 2,
      v = (Math.sin(angle) * w) / 2;
    const lean = (rand() - 0.5) * 0.22;
    paint.set('#fffaf1');
    const k = point(x - u, 0, z - v, 0.35, v, -u);
    point(x + u, 0, z + v, 0.42, v, -u);
    point(x - u + lean, h, z - v, 1.21, v, -u);
    point(x + u + lean, h, z + v, 1.13, v, -u);
    indices.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
    const left = (cell % 4) * 0.25 + 0.003,
      base = 0.753 - Math.floor(cell / 4) * 0.25;
    uv.splice(
      k * 2,
      8,
      left,
      base,
      left + 0.244,
      base,
      left,
      base + 0.244,
      left + 0.244,
      base + 0.244
    );
  }
  function grass(x: number, z: number, h: number, angle: number, blade: number) {
    const a = Math.cos(angle),
      b = Math.sin(angle),
      len = h * (0.32 + rand() * 0.55);
    const k = point(x - blade * b, 0, z + blade * a, 0.23, -b, a);
    point(x + blade * b, 0, z - blade * a, 0.36, b, -a);
    point(
      x + a * len * 0.32 - b * blade * 0.69,
      h * 0.65,
      z + b * len * 0.32 + a * blade * 0.69,
      0.91,
      -b,
      a
    );
    point(
      x + a * len * 0.32 + b * blade * 0.69,
      h * 0.65,
      z + b * len * 0.32 - a * blade * 0.69,
      1.08,
      b,
      -a
    );
    point(x + a * len, h, z + b * len, 1.4, a, b);
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
  }
  function flower(x: number, z: number, h: number, angle: number, spike: number) {
    const a = Math.cos(angle),
      b = Math.sin(angle),
      dx = x + a * 0.126,
      dz = z + b * 0.126;
    paint.set('#789137');
    const n = point(x + 0.011, 0, z - 0.006, 0.38);
    point(x - 0.011, 0, z + 0.006, 0.38);
    point(dx - 0.004, h, dz + 0.006, 1);
    point(dx + 0.004, h, dz - 0.006, 1);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    if (spike > 2) {
      // Oat panicles and tall blue larkspur stand above the lower poppies.
      paint.set(spike === 3 ? '#f6ce75' : '#8677fb');
      const w = spike === 3 ? 0.023 : 0.035;
      for (let i = 0; i < 3; i++) {
        const s = i * 2.4 + angle,
          u = Math.cos(s) * w,
          v = Math.sin(s) * w;
        const k = point(dx, h - 0.028, dz, 0.42);
        point(dx - u * 1.2 - v, h + 0.083, dz - v * 1.2 + u, 1.3);
        point(dx - u * 1.2 + v, h + 0.096, dz - v * 1.2 - u, 1);
        point(dx - u * 0.6, h + 0.18 + 0.04 * rand(), dz - v * 0.6, 1.65);
        indices.push(k, k + 1, k + 2, k + 1, k + 2, k + 3);
      }
      return;
    }
    const r = 0.041 + rand() * 0.048;
    // Patches seed along the verge rather than changing species
    // at every stalk. Keep the same seed consumption and blade count.
    const colony = Math.sin(0.74 * z + 0.42 * x + 0.55 * Math.sin(1.8 * z));
    const bloom = colony > 0.52 ? 0 : colony < -0.53 ? 1 : spike;
    const tint = [angle < 3.14 ? '#e44832' : '#ad2333', '#fff2d6', '#ecac31'][bloom];
    paint.set(bloom === 0 ? '#391833' : '#ff8c10');
    const centre = point(dx, h + 0.017, dz, 1.32, -a, -b);
    for (let i = 0; i < 7; i++) {
      const s = (i * Math.PI * 2) / 7 + angle,
        u = Math.cos(s) * r,
        v = Math.sin(s) * r;
      const inner = point(dx + u * 0.33, h + 0.006 + 0.16 * (u * a + v * b), dz + v * 0.33, 0.78);
      indices.push(centre, i === 6 ? centre + 1 : inner + 1, inner);
    }
    paint.set(tint);
    for (let i = 0; i < 7; i++) {
      const s = ((i + 0.5) * Math.PI * 2) / 7 + angle,
        u = Math.cos(s) * r,
        v = Math.sin(s) * r;
      const inner = centre + 1 + i,
        next = i === 6 ? centre + 1 : inner + 1;
      // Fold back one edge of the corolla, with the normals facing
      // inward on the cupped side. No extra triangles or wind vertices.
      const fold = 0.5 + 0.5 * Math.sin(s * 5 + angle);
      const high = h + 0.014 + (bloom === 0 ? 0.026 : 0) + 0.014 * fold + 0.54 * (a * u + b * v);
      const nx = -0.52 * a - (u * 0.46) / r;
      const nz = -0.52 * b - (v * 0.46) / r;
      const k = point(dx + u + v * 0.32, high, dz + v - u * 0.32, 0.84 + fold * 0.21, nx, nz);
      point(
        dx + u - v * 0.3,
        high + 0.011,
        dz + v + u * 0.3,
        1.12 + fold * 0.24,
        nx + (0.43 * v) / r,
        nz - (0.43 * u) / r
      );
      indices.push(inner, k + 1, k, inner, next, k + 1);
    }
  }
  // ART A15: whatever was just sown on the weighbridge's island comes out again. It was
  // sown first, so every other border keeps its own stalks. (Always, when A15 is on for good.)
  const planted = [vertices, colours, uv, normals, indices];
  let kept = planted.map((list) => list.length);
  function pullUp(x: number, z: number) {
    const { minX, maxX, minZ, maxZ } = WEIGHBRIDGE_KERBS;
    const reach = 0.6;
    if (
      artOn('A15') &&
      x > minX - reach &&
      x < maxX + reach &&
      z > minZ - reach &&
      z < maxZ + reach
    )
      planted.forEach((list, i) => (list.length = kept[i]));
    else kept = planted.map((list) => list.length);
  }
  function border(x: number, from: number, to: number, width: number, lush = 1) {
    const phase = rand() * 16;
    for (let i = 0; i < (to - from) * 6.5 * lush; i++) {
      const planted = indices.length;
      const z = from + rand() * (to - from),
        p = rand(),
        u = x + p * width;
      const sway = 0.55 + Math.sin(z * 1.45 + phase) * 0.19 + Math.sin(z * 0.72) * 0.2;
      const stand = 0.94 + 0.19 * Math.sin(z * 0.91 + phase + p * 0.83);
      const size = (0.12 + 0.38 * rand()) * (1.1 - p * 0.54) * (sway + 0.55) * stand;
      paint.set(['#627c2f', '#819335', '#b8a041', '#719443', '#a4a63d'][Math.floor(rand() * 5)]);
      const a = rand() * 6.28;
      for (let j = 0; j < 3; j++)
        grass(u, z, size * (0.56 + 0.48 * rand()), a + j * 2.4, 0.017 + 0.031 * rand());
      const group = 7 + (Math.floor((z + phase + rand() * 0.7) * 0.5) % 9);
      const height = (group < 10 ? 0.38 : 0.23) + size * 1.17;
      tuft(u, z, height, 0.39 + size, a, group);
      tuft(u, z, height * 0.88, 0.49 + size, a + 1.57, group);
      if (rand() < sway + 0.12) {
        const variety = Math.floor((z + phase + rand() * 0.86) * 0.91) % 7;
        flower(u, z, size + 0.13 + rand() * 0.12, a, [0, 3, 1, 4, 0, 2, 1][variety]);
      }
      // Taken out again, not left out, so that every other plant keeps its own chance.
      if (onWalk(u, z)) indices.length = planted;
      pullUp(u, z);
    }
    for (let i = 0; i < (to - from) * 10 * lush; i++) {
      const p = rand(),
        u = x + p * width,
        z = from + rand() * (to - from);
      const h = (0.24 + rand() * 0.27) * (1.4 - 0.87 * p);
      const planted = indices.length;
      tuft(u, z, h, 0.59 + h, Math.PI / 2 + (rand() - 0.5) * 2, 1 + Math.floor(rand() * 6));
      if (onWalk(u, z)) indices.length = planted;
      pullUp(u, z);
    }
  }
  for (const [x, lo, hi, sign, width = 1.56] of WAY_RAILS)
    border(x + sign * 0.14, lo - 0.24, hi + 0.24, sign * width);
  border(6.81, 176.52, 183.33, -1.22, 1.6);
  border(7.28, 183.67, 184.83, 3.85, 3.4);
  border(7.4, 171.7, 172.74, 3.33, 3);
  border(32.25, 136.7, 143.05, 1.12, 1.3);
  border(32.25, 126.9, 132.92, 0.86);
  border(32.32, 102.2, 115.8, 0.83);
  border(42.95, 121.42, 123.53, -1.68, 1.6);
  border(42.91, 126.49, 132.49, -1.72, 1.35);
  border(42.94, 135.61, 138.42, -1.86, 1.6);
  border(44.19, 127.36, 132.4, 4.11, 1.5);
  border(45.4, 137.6, 146.3, 3.18, 1.2);
  const geometry = new THREE.BufferGeometry().setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingBox();
  return geometry;
}
