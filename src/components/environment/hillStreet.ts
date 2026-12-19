import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createColorDataTexture } from '../../utils/textureGenerator';
import type {
  NearCityTreeSpec,
  NearCityBuildingSpec,
  WindowSpec,
  nearCityChimneys,
} from './NearHorizonCity';

// One opaque, front-facing panel per opening. Expose the glass to the night
// lighting, not the timber or stone. Both maps filter down to the same footprint.
export function makeHillSash() {
  const size = 64,
    pigment = new Uint8Array(size * size * 4),
    emission = new Uint8Array(pigment.length);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = Math.abs(x - 31.5);
      const border = y < 5 || y > 57;
      const shutter = u > 25 && !border;
      const pane =
        !shutter &&
        u < 22 &&
        u > 1 &&
        Math.abs(u - 7.5) > 1 &&
        y >= 8 &&
        y <= 55 &&
        (y + 3) % 12 > 1 &&
        (y < 31 || y > 33);
      const shade = y === 6 || y === 7 || y >= 51;
      const ink = border
        ? y === 0 || y === 57
          ? 0x584431
          : 0xf4edda
        : shutter
          ? y < 9 || y > 54 || u > 29 || u < 23
            ? 0x223633
            : y % 5 === 0
              ? 0x263f3f
              : 0x4c7367
          : pane
            ? y <= 34
              ? 0x23323e
              : 0x435868
            : u > 24
              ? 0x443227
              : 0xf1eee0;
      const i = 4 * (y * size + x),
        light = shade && !border ? 0.69 : 1;
      pigment[i] = (ink >>> 16) * light;
      pigment[i + 1] = ((ink >>> 8) & 255) * light;
      pigment[i + 2] = (ink & 255) * light;
      if (pane) {
        emission[i] = 255;
        emission[i + 1] = y < 34 ? 246 : 228;
        emission[i + 2] = 217;
      }
      pigment[i + 3] = emission[i + 3] = 255;
    }
  const map = createColorDataTexture(pigment, size, size);
  const emissiveMap = createColorDataTexture(emission, size, size);
  for (const t of [map, emissiveMap]) {
    t.anisotropy = 2;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  }
  return { map, emissiveMap };
}

const stone = '#ede3ce',
  slate = '#324456',
  gilt = '#e4ac50';
const brick = ['#793e34', '#623c35', '#925445', '#563633'];

// A stepped Dutch front, with a recessed attic shutter and projecting coping.
// The steps overlap the ridge end; none of the plaster faces share its plane.
function stepGable(g: PlotGeometry, width: number, height: number, front: number, clay: string) {
  const step = height / 4;
  for (let i = 0; i < 4; i++) {
    const w = width * (1 - 0.257 * i);
    // The stepped brickwork sits between a coping and the next step.
    // Keep both exposed returns, omit the hidden bed faces.
    const block = new THREE.BoxGeometry(w, step, 0.49);
    const index = block.index!;
    block.setIndex([...Array.from(index.array.slice(0, 12)), ...Array.from(index.array.slice(24))]);
    g.add(block.translate(0, (i + 0.5) * step, front + 0.16), clay);
    const lip = (i + 1) * step;
    g.add(new THREE.PlaneGeometry(w + 0.19, 0.15).translate(0, lip, front + 0.49), stone);
    g.add(
      new THREE.PlaneGeometry(w + 0.19, 0.64)
        .rotateX(-Math.PI / 2)
        .translate(0, lip + 0.075, front + 0.17),
      stone
    );
  }
  const span = Math.min(1.35, width * 0.24);
  g.add(
    new THREE.PlaneGeometry(span + 0.26, height * 0.49).translate(0, height * 0.302, front + 0.525),
    stone
  );
  g.add(
    new THREE.PlaneGeometry(span, height * 0.42).translate(0, height * 0.302, front + 0.565),
    '#253537'
  );
  g.add(
    new THREE.PlaneGeometry(0.13, height * 0.42).translate(0, height * 0.302, front + 0.6),
    stone
  );
  g.box([0.44, 0.39, 0.44], [0, height + 0.18, front + 0.14], stone);
}

// A square market tower with a recessed louvre stage and Portland-stone
// corner piers. An open parapet and a slate broach give distinct skylines.
function belfry(g: PlotGeometry, rise: number, size: number, market: boolean) {
  const w = size * 1.52,
    y = rise + 3.9;
  const brickwork = market ? '#734135' : '#806854';
  g.box([w, 6, w], [0, y - 3, 0], brickwork);
  for (const level of [y - 3.3, y - 0.1, y + 0.25])
    g.box([w + 0.42, 0.21, w + 0.42], [0, level, 0], stone);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      g.box([0.43, 6.55, 0.43], [x * w * 0.47, y - 2.7, z * w * 0.47], stone);
      g.box([0.64, 0.25, 0.64], [x * w * 0.47, y + 0.61, z * w * 0.47], stone);
    }
  for (let side = 0; side < 4; side++) {
    const start = g.parts.length;
    for (const sign of [-1, 1]) {
      const x = sign * w * 0.151;
      g.add(new THREE.PlaneGeometry(w * 0.24, 2).translate(x, y - 1.66, w * 0.5 + 0.07), '#1a2428');
      for (let i = 0; i < 5; i++)
        g.add(
          new THREE.PlaneGeometry(w * 0.246, 0.11).translate(x, y - 2.42 + i * 0.36, w * 0.5 + 0.1),
          '#575850'
        );
    }
    if (market) {
      for (const offset of [-0.27, 0, 0.27])
        g.box([w * 0.14, 0.66, 0.38], [w * offset, y + 0.48, w * 0.47], brickwork);
      const r = Math.min(1.11, w * 0.34);
      for (const [radius, z, colour] of [
        [r, 0.08, gilt],
        [r * 0.89, 0.14, '#172734'],
      ] as const)
        g.add(new THREE.CircleGeometry(radius, 24).translate(0, y - 4.62, w * 0.5 + z), colour);
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        g.add(
          new THREE.PlaneGeometry(0.08, 0.19)
            .translate(0, r * 0.72, 0)
            .rotateZ(a)
            .translate(0, y - 4.62, w * 0.5 + 0.18),
          gilt
        );
      }
      for (const angle of [-1.08, 1.19])
        g.add(
          new THREE.PlaneGeometry(0.09, r * 0.64)
            .translate(0, r * 0.28, 0)
            .rotateZ(angle)
            .translate(0, y - 4.62, w * 0.5 + 0.22),
          stone
        );
    }
    for (let i = start; i < g.parts.length; i++) g.parts[i].rotateY((side * Math.PI) / 2);
  }
  const h = market ? 1.15 : 7;
  g.add(
    new THREE.ConeGeometry(w * 0.68, h, 4).rotateY(Math.PI / 4).translate(0, y + 0.31 + h / 2, 0),
    slate
  );
  g.box([0.09, 2.2, 0.09], [0, y + h + 1.35, 0], gilt);
  g.box([1.1, 0.29, 0.08], [0.5, y + h + 2.2, 0], gilt);
}

type Roof = NearCityBuildingSpec & { rise: number };
export function buildHillTownTrim(
  lots: readonly Roof[],
  chimneys: ReturnType<typeof nearCityChimneys>
) {
  const g = new PlotGeometry();
  for (const b of lots) {
    const first = g.parts.length;
    const eaves = b.baseY + b.height - 0.85;
    const { width: w, depth: d, rise } = b;
    const clay = brick[Math.floor(b.tone * brick.length) % brick.length];
    g.box([w + 0.24, 0.23, d + 0.24], [0, -0.17, 0], '#47332a');
    g.box([w + 0.56, 0.17, d + 0.56], [0, -0.015, 0], stone);
    if (b.height > 11) g.box([w + 0.17, 0.26, d + 0.17], [0, 4.06 - b.height + 0.85, 0], stone);
    if (b.roofStyle !== 2) {
      const along = b.ridgeAxis === 1;
      g.box(along ? [w + 0.38, 0.2, 0.36] : [0.36, 0.2, d + 0.34], [0, rise - 0.04, 0], '#523931');
      const lantern =
        ((b.massing === 0 && b.height > 22) ||
          (b.districtBand === 2 && b.height > 16 && b.ridgeAxis === 1)) &&
        !chimneys.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < w * 0.5);
      if (lantern) {
        const start = g.parts.length;
        const round = b.districtBand === 0 && b.z > -160;
        belfry(g, rise, Math.min(w, d) * (round ? 0.47 : 0.33), round);
        for (let i = start; i < g.parts.length; i++)
          g.parts[i]
            .translate(0, -rise, 0)
            .scale(1, round ? 1.04 : 1.06, 1)
            .translate(0, rise, 0);
      }
      if (along && w > 12 && b.tone > 0.55 && !lantern) {
        // Narrow paired warehouse fronts, each with its own hoisting beam.
        for (const side of [-1, 1]) {
          const start = g.parts.length;
          stepGable(g, w * 0.486, rise + 1.5, d / 2, side === 1 ? clay : brick[1]);
          g.box([0.21, 0.23, 1.52], [0, (rise + 1.5) * 0.74, d / 2 + 0.87], '#372d25');
          for (let i = start; i < g.parts.length; i++) g.parts[i].translate(side * w * 0.25, 0, 0);
        }
      } else if (!along || (b.massing === 2 && b.tone > 0.33)) {
        stepGable(g, along ? Math.min(5.3, w * 0.36) : w, Math.max(3, rise + 0.88), d / 2, clay);
      }
    } else {
      g.box([w + 0.08, 0.46, d + 0.08], [0, 0.18, 0], clay);
      g.box([w + 0.36, 0.17, d + 0.36], [0, 0.45, 0], stone);
    }
    for (let j = first; j < g.parts.length; j++)
      g.parts[j].rotateY(b.yaw).translate(b.x, eaves, b.z);
  }
  for (const stack of chimneys) {
    const y = stack.y + stack.height / 2;
    g.box(
      [stack.width + 0.31, 0.25, stack.depth + 0.29],
      [stack.x, y, stack.z],
      brick[0],
      stack.yaw
    );
    for (const side of [-1, 1]) {
      const dx = side * stack.width * 0.27;
      g.add(
        new THREE.CylinderGeometry(0.18, 0.145, 0.52, 5, 1, true).translate(
          stack.x + dx * Math.cos(stack.yaw),
          y + 0.34,
          stack.z - dx * Math.sin(stack.yaw)
        ),
        '#a65b39'
      );
    }
  }
  return g.finish();
}

// Layer leaf sprays from shaded centre to sunlit tips. The upper-left
// swatch stays solid for the bark in the same instanced draw.
export function makeOrchardSpray() {
  const size = 256,
    pixels = new Uint8Array(size * size * 4);
  let state = 107;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let k = 0; k < pixels.length; k += 4) pixels.set([172, 169, 128, 0], k);
  for (let i = 0; i < 65; i++) {
    const a = 2.4 * i,
      reach = 80 * Math.sqrt(i / 65);
    const x = 128 + Math.cos(a) * reach,
      y = 128 + Math.sin(a) * reach;
    for (let j = 0; j < 100; j++) {
      const angle = rand() * 6.283,
        r = 34 * Math.sqrt(rand()),
        u = x + Math.cos(angle) * r,
        v = y + Math.sin(angle) * r;
      const l = rand() * 5 + 2.2;
      const shade = Math.min(255, 94 + rand() * 64 + 1.28 * (v - y) + v * 0.32);
      for (let row = Math.floor(v - l); row <= v + l; row++) {
        for (let col = Math.floor(u - l); col <= u + l; col++) {
          const dx = col - u,
            dy = row - v;
          if (dx * dx + dy * dy + Math.abs(dx * dy) > l * l) continue;
          const k = 4 * (row * size + col);
          pixels[k] = shade;
          pixels[k + 1] = shade * 0.98;
          pixels[k + 2] = shade * 0.79;
          pixels[k + 3] = 255;
        }
      }
    }
  }
  for (let y = 0; y < 30; y++)
    for (let x = 0; x < 30; x++) pixels.set([255, 255, 255, 255], 4 * (size * y + x));
  const map = createColorDataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 2;
  return map;
}

export function createTownTree() {
  const g = new PlotGeometry();
  g.add(new THREE.CylinderGeometry(0.036, 0.079, 1.3, 6).translate(0, -0.45, 0), '#694339');
  for (let i = 0; i < 6; i++) {
    const a = 2.4 * i;
    g.beam(
      [0, -0.42 + i * 0.05, 0],
      [0.49 * Math.cos(a), 0.04 + 0.11 * (i % 3), 0.49 * Math.sin(a)],
      0.059,
      '#694339'
    );
  }
  for (const part of g.parts) part.attributes.uv.array.fill(0.05);
  // Intersecting sprays carry rounded normals rather than the flat normal
  // of each plane. Never rotate them to follow the viewer.
  for (let i = 0; i < 15; i++) {
    const theta = i * 2.4,
      r = i < 8 ? 0.54 : i < 13 ? 0.37 : 0.09;
    const at = new THREE.Vector3(
      Math.sin(theta) * r,
      i < 8 ? 0.02 + 0.18 * Math.sin(i * 7) : i < 13 ? 0.42 : 0.65,
      Math.cos(theta) * r
    );
    for (let side = 0; side < 2; side++) {
      const plane = new THREE.PlaneGeometry(1.03, 0.95, 2, 2)
        .rotateX(-0.25 - 0.25 * Math.sin(i))
        .rotateY(theta + (side * Math.PI) / 2)
        .translate(...at.toArray());
      const { position, normal, uv } = plane.attributes;
      const n = new THREE.Vector3();
      for (let j = 0; j < position.count; j++) {
        n.fromBufferAttribute(position, j).sub(at).multiplyScalar(1.25).add(at);
        n.y += 0.48;
        n.normalize();
        normal.setXYZ(j, n.x, n.y, n.z);
        // Keep the bark texel off the corner of the spray.
        uv.setXY(j, 0.11 + 0.87 * uv.getX(j), 0.11 + 0.87 * uv.getY(j));
      }
      g.add(plane, i < 8 ? '#ced799' : '#fff7bd');
      const reverse = plane.clone(),
        idx = reverse.index!;
      for (let j = 0; j < idx.count; j += 3) {
        const v = idx.getX(j);
        idx.setX(j, idx.getX(j + 1));
        idx.setX(j + 1, v);
      }
      g.add(reverse, i < 8 ? '#ced799' : '#fff7bd');
    }
  }
  return g.finish({ keepIndices: true });
}
// Shared with the window layout and the orchard clearances.
export const frontBays = (w: number) => Math.max(3, Math.min(6, Math.floor(w / 2.7)));
export const doorBay = (columns: number) => Math.floor((columns - 1) / 2);
export const laneRadius = (a: number) => 331 + 4 * Math.sin(19 * a) + 1.4 * Math.cos(38 * a);

export function doorCenter(w: number) {
  const n = frontBays(w);
  return (0.5 - (doorBay(n) + 0.5) / n) * w * 0.76;
}

function arcade(
  g: PlotGeometry,
  b: NearCityBuildingSpec,
  ground: (x: number, z: number) => number
) {
  const { width: w, depth: d, height: h } = b;
  const front = d / 2;
  const center = doorCenter(w);
  const oak = '#402920';
  // Give the lower quay deep shop blinds and paired crow steps. Keep these
  // in the street's indexed draw, clear of the lit sash and the doorway.
  if (b.districtBand === 0) {
    const red = b.tone > 0.5;
    const colour = red ? '#933628' : '#155354';
    if (b.roofStyle === 2 || (b.ridgeAxis === 1 && b.massing !== 2)) {
      for (const side of [-1, 1]) {
        const start = g.parts.length;
        const rise = 3.6 + 2.6 * b.tone;
        stepGable(g, w * 0.48, rise, front, side < 0 ? '#844137' : '#66332b');
        g.box([0.2, 0.22, 1.82], [0, rise * 0.8, front + 0.95], oak);
        for (let j = start; j < g.parts.length; j++)
          g.parts[j].translate(w * 0.248 * side, h - 0.33, 0);
      }
    }
    for (const side of [-1, 1]) {
      const span = w / 2 - side * center - 1.64;
      if (span < 2) continue;
      const n = Math.ceil(span / 0.64);
      const middle = center + side * (1.33 + span / 2);
      g.box([span, 0.29, 0.33], [middle, 3.69, front + 0.15], colour);
      for (let j = 0; j < n; j++) {
        const x = middle + ((j + 0.5) / n - 0.5) * span;
        const canvas = j % 2 ? colour : '#e2cf9f';
        g.add(
          new THREE.PlaneGeometry(span / n, 1.97).rotateX(-1.26).translate(x, 3.17, front + 1.04),
          canvas
        );
        g.add(new THREE.PlaneGeometry(span / n, 0.29).translate(x, 2.724, front + 1.98), canvas);
      }
    }
  }
  // The arch and its reveal are nested opaque faces, with a separate keystone.
  for (const [r, z, colour] of [
    [1.07, 0.075, stone],
    [0.87, 0.1, '#261e20'],
    [0.74, 0.13, oak],
  ] as const) {
    const shape = new THREE.Shape();
    shape.moveTo(-r, 0.14);
    shape.lineTo(-r, 1.98);
    shape.absarc(0, 1.98, r, Math.PI, 0, true);
    shape.lineTo(r, 0.14);
    g.add(new THREE.ShapeGeometry(shape, 5).translate(center, 0, front + z), colour);
  }
  g.box([0.3, 0.43, 0.19], [center, 3, front + 0.09], stone);
  g.box([0.06, 2.5, 0.04], [center, 1.45, front + 0.15], '#1d1512');
  // Each uphill house has a short stone stoop. The lower street continues
  // out to the promenade. Measure downhill in the plot's own radial frame.
  const r = Math.hypot(b.x, b.z),
    a = Math.atan2(b.z, b.x);
  const run = b.districtBand === 0 ? r - front - laneRadius(a) - 1.1 : Math.min(3.15, 14 - d);
  const grade = (u: number) =>
    ground(
      b.x + center * Math.cos(b.yaw) + (front + u) * Math.sin(b.yaw),
      b.z - center * Math.sin(b.yaw) + (front + u) * Math.cos(b.yaw)
    ) - b.baseY;
  const toe = Math.min(3.15, run);
  const count = 8;
  const foot = grade(toe) + 0.24;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      height = 0.17 + (foot - 0.17) * t;
    const depth = toe / count;
    g.box(
      [2.45, 4, depth],
      [center, height - 2, front + (i + 0.5) * depth],
      i % 2 ? '#b09270' : '#cab38c'
    );
  }
  if (run > toe) {
    const length = run - toe;
    const end = grade(run) + 0.43;
    const path = new THREE.BoxGeometry(2.36, 1.3, length);
    const pos = path.getAttribute('position');
    for (let j = 0; j < pos.count; j++)
      pos.setY(j, pos.getY(j) + (pos.getZ(j) > 0 ? end : foot) - 0.65);
    path.computeVertexNormals();
    g.add(path.translate(center, 0, front + toe + length / 2), '#b59974');
  }
  for (const side of [-1, 1]) {
    const width = w / 2 - side * center - 1.4;
    if (width < 0.45) continue;
    const x = center + side * (1.42 + width / 2);
    g.box([width, 4.2, 1.4], [x, -2.13, front + 0.73], '#92795d');
    g.box([width + 0.06, 0.16, 1.52], [x, 0, front + 0.73], stone);
    for (let i = 0; i < Math.floor(width / 1.25); i++) {
      g.round(
        [x + side * (i * 1.25 - width / 2 + 0.64), 0.35, front + 0.69],
        [0.85, 0.68, 0.72],
        i % 2 ? '#638033' : '#48642d'
      );
    }
  }
  // Deep returns on the corners, and a dark timber sill below the cornice.
  for (const side of [-1, 1]) {
    g.box(
      [0.33, h - 1, 0.21],
      [side * (w / 2 - 0.18), (h - 1) / 2, front],
      b.tone > 0.45 ? '#d5b884' : '#976647'
    );
  }
  g.box([w + 0.1, 0.22, 0.48], [0, h - 1.26, front - 0.08], oak);
}
export function buildHillStreet(
  lots: readonly NearCityBuildingSpec[],
  windows: readonly WindowSpec[],
  ground: (x: number, z: number) => number,
  pastureTrees?: NearCityTreeSpec[],
  orchardTrees?: NearCityTreeSpec[]
) {
  const g = new PlotGeometry();
  for (const b of lots) {
    const first = g.parts.length;
    arcade(g, b, ground);
    const z = b.depth / 2;
    const bays = windows.filter(
      (p) =>
        p.yaw === b.yaw &&
        p.y > b.baseY + 3 &&
        Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(b.width, b.depth) / 2 + 0.1
    );
    const shutters = b.tone < 0.38 ? '#27483f' : b.tone < 0.76 ? '#3b4140' : '#6e3020';
    for (const pane of bays) {
      const x = (pane.x - b.x) * Math.cos(b.yaw) - (pane.z - b.z) * Math.sin(b.yaw);
      const y = pane.y - b.baseY;
      // Front boards, not an extra glass layer. The reveal covers only the
      // painted margins of the original sash.
      const half = pane.width * 0.74;
      g.box([2 * half + 0.12, 0.14, 0.29], [x, y - 0.91, z + 0.105], stone);
      if (b.tone < 0.82) {
        for (const side of [-1, 1]) {
          g.box(
            [half * 0.34, 1.56, 0.16],
            [x + side * half * 0.8, y, z + 0.08],
            shutters,
            side * 0.17
          );
        }
      }
    }
    // Split the long ridges with slate-capped attic lights.
    if (b.roofStyle !== 2 && b.ridgeAxis === 1 && b.width > 11) {
      for (const side of [-1, 1]) {
        const x = side * b.width * 0.3,
          cap = b.height + 0.87;
        g.box([1.44, 1.48, 1.48], [x, cap - 0.78, z - 1.05], stone);
        g.box([0.94, 0.98, 0.12], [x, cap - 0.61, z - 0.26], '#28373a');
        g.box([0.09, 1, 0.13], [x, cap - 0.61, z - 0.22], stone);
        for (const dir of [-1, 1]) {
          g.add(
            new THREE.BoxGeometry(1.14, 0.16, 1.83)
              .rotateZ(-dir * 0.51)
              .translate(x + dir * 0.46, cap + 0.07, z - 1.04),
            slate
          );
        }
      }
    }
    if (bays.length) {
      const pane = bays[Math.floor(b.tone * bays.length)];
      const x = (pane.x - b.x) * Math.cos(b.yaw) - (pane.z - b.z) * Math.sin(b.yaw);
      const y = pane.y - b.baseY - 1.02;
      const timber = '#48261b';
      g.box([2.46, 0.21, 1], [x, y, z + 0.46], timber);
      for (const side of [-1, 1]) {
        g.beam([x + side * 0.83, y - 0.68, z], [x + side * 0.83, y, z + 0.84], 0.13, timber);
        g.box([0.12, 0.85, 0.12], [x + side * 1.06, y + 0.49, z + 0.88], timber);
      }
      for (let j = -2; j <= 2; j++)
        g.box([0.08, 0.68, 0.08], [x + j * 0.36, y + 0.44, z + 0.88], timber);
      g.box([2.36, 0.28, 0.36], [x, y + 0.83, z + 0.9], '#713825');
      for (let i = -2; i <= 2; i++) {
        g.round(
          [x + i * 0.42, y + 1.02, z + 1.01],
          [0.33, 0.25 + 0.05 * Math.sin(i), 0.26],
          i % 2 ? '#547633' : b.tone > 0.45 ? '#ed3c24' : '#ffc44a'
        );
      }
    }
    for (let i = first; i < g.parts.length; i++)
      g.parts[i].rotateY(b.yaw).translate(b.x, b.baseY, b.z);
  }
  // Sweep a continuous cut-stone wall, coping, road and grassy uphill
  // verge around the contour. Sink both skirts into the actual ridge mesh.
  const colours = [
    '#786250',
    '#ad8b68',
    '#e2c794',
    '#8e7359',
    '#d2bb93',
    '#938165',
    '#657a32',
    '#48632d',
  ];
  const positions: number[] = [],
    indices: number[] = [],
    paint: number[] = [];
  const steps = 184;
  const inks = colours.map((c) => new THREE.Color(c));
  for (let i = 0; i <= steps; i++) {
    const a = -0.64 + (0.89 * i) / steps,
      c = Math.cos(a),
      s = Math.sin(a),
      r = laneRadius(a);
    const y =
      ground((r + 2) * c, (r + 2) * s) + 0.35 - 4 * Math.max(0, 1 - Math.min(i, steps - i) / 10);
    const profile = [
      [-3.4, -4.4],
      [-3.4, -0.63],
      [-3.42, 0.14],
      [-3.55, 0.35],
      [-2.98, 0.35],
      [-2.98, 0],
      [2, 0],
      [3, 0.32],
      [6, -0.3],
    ];
    for (let j = 0; j < inks.length; j++) {
      const base = positions.length / 3;
      const shade = (j === 1 && i % 3 === 0 ? 0.78 : 1) * (0.92 + 0.08 * Math.sin(i * 1.78));
      for (const [u, v] of [profile[j], profile[j + 1]]) {
        positions.push((r + u) * c, y + v, (r + u) * s);
        const k = inks[j];
        paint.push(k.r * shade, k.g * shade, k.b * shade);
      }
      if (i > 0) {
        const prev = base - inks.length * 2;
        indices.push(prev, base, prev + 1, prev + 1, base, base + 1);
      }
    }
    if (i % 5 === 0) {
      const yaw = Math.PI / 2 - a;
      g.box([0.62, 1.28, 0.66], [(r - 3.25) * c, y + 0.19, (r - 3.25) * s], '#ad9175', yaw);
      g.box([0.76, 0.17, 0.8], [(r - 3.25) * c, y + 0.87, (r - 3.25) * s], stone, yaw);
    }
    const entry = lots.some(
      (b) =>
        b.districtBand === 0 &&
        Math.abs(a - Math.atan2(b.z, b.x) - doorCenter(b.width) / r) * r < 2.8
    );
    if (!entry && i % 10 === 4 && i > 9 && i < steps - 9) {
      // Narrow junipers at the bends give the low stone wall a vertical beat.
      const h = 2.6 + 2.7 * (0.5 + 0.5 * Math.sin(i * 24.43));
      const px = (r + 3.85) * c,
        pz = (r + 3.85) * s;
      g.round([px, y + h * 0.43, pz], [0.86, h * 0.64, 0.86], '#324934');
      g.round([px + 0.26, y + h * 0.71, pz], [0.56, h * 0.52, 0.56], '#526531');
    }
    if (!entry && i % 23 > 4) {
      g.round(
        [(r + 2.9) * c, y + 0.63, (r + 2.9) * s],
        [1.44, 1.1 + 0.31 * Math.cos(i), 1.45],
        i % 3 ? '#53692c' : '#74883c'
      );
    }
  }
  const road = new THREE.BufferGeometry().setIndex(indices);
  road.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  road.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((positions.length * 2) / 3), 2)
  );
  road.computeVertexNormals();
  g.add(road, stone);
  road.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  // A grass bank over the bare blue rock below the road. Fold the outer
  // edges back into the hillside, including both ends along the contour.
  const rows = 80;
  const bank = new THREE.PlaneGeometry(1, 1, steps, rows);
  const points = bank.getAttribute('position');
  const turf = new THREE.Color(),
    forest = new THREE.Color('#384f35'),
    rim = new THREE.Color('#587747');
  g.add(bank, '#ffffff');
  const dye = bank.getAttribute('color');
  // Follow the contour in crooked strips of pasture. Use the bank's own
  // vertices for contact shade; the narrow crown has its own silhouette.
  const meadow = ['#879746', '#a39e52', '#708743', '#899e56', '#a9a35d'].map(
    (c) => new THREE.Color(c)
  );
  const thorn = new THREE.Color('#354e30');
  const stubble = new THREE.Color('#bc934d');
  const clover = new THREE.Color('#688c50');
  const verge = new THREE.Color('#48652d');
  // Carry the nearest lower street entrance down to a pair of crofts.
  const entrance = lots
    .filter((b) => b.districtBand === 0)
    .sort(
      (a, b) => Math.abs(Math.atan2(a.z, a.x) + 0.099) - Math.abs(Math.atan2(b.z, b.x) + 0.099)
    )[0];
  const drive = entrance
    ? Math.round(((Math.atan2(entrance.z, entrance.x) + 0.72) * steps) / 1.03)
    : -100;
  const track = new THREE.Color('#ba995e'),
    ditch = new THREE.Color('#284d46');
  const growth = new Float32Array(points.count);
  const crowns: number[] = [],
    faces: number[] = [],
    leaf: number[] = [];
  // Two sloping faces per side of a run. The ends taper into the turf
  // at gates; the same sampled ground supports the hedge and its shadow.
  function section(i: number, along: boolean) {
    const step = along ? 1 : steps + 1;
    const prev = growth[i - step] > 0,
      next = growth[i + step] > 0;
    if (!prev && !next) return;
    const k = crowns.length / 3;
    const x = points.getX(i),
      y = points.getY(i),
      z = points.getZ(i);
    const a = Math.atan2(z, x) + (along ? 0 : Math.PI / 2);
    const h = growth[i] * (prev && next ? 1 : 0.2);
    const w = (0.65 + 0.17 * Math.sin(i * 2.96)) * growth[i];
    const dx = w * Math.cos(a),
      dz = w * Math.sin(a);
    crowns.push(
      x - dx,
      y - 0.32,
      z - dz,
      x,
      y + h * (1.12 + 0.29 * Math.cos(i * 3.72)),
      z,
      x + dx,
      y - 0.32,
      z + dz
    );
    const sun = 0.85 + 0.16 * Math.sin(i * 1.42);
    leaf.push(0.024, 0.058, 0.019, 0.148 * sun, 0.235 * sun, 0.054 * sun, 0.034, 0.079, 0.02);
    if (prev) for (let j = k; j < k + 2; j++) faces.push(j - 3, j, j - 2, j - 2, j, j + 1);
  }
  for (let i = 0; i < points.count; i++) {
    const u = i % (steps + 1),
      v = Math.floor(i / (steps + 1));
    const curl =
      THREE.MathUtils.smoothstep(v, 37, 56) *
      (1 - THREE.MathUtils.smoothstep(v, 70, 80)) *
      THREE.MathUtils.smoothstep(Math.min(u, steps - u), 0, 12);
    const winding =
      curl * (2.6 * Math.sin(v * 0.244 + u * 0.087) + 1.65 * Math.sin(v * 0.37 - u * 0.135));
    const a = -0.72 + (1.03 * (u + winding)) / steps,
      r = 416 + 9 * Math.sin(23 * a) + 3.5 * Math.sin(65 * a) - v * 2.23;
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const edge = Math.min(u, steps - u, v, rows - v);
    // Carry the apron past the ridge toe, then bury its lip below the
    // valley datum. A shallow skirt leaves exposed rock in the hollows.
    const apron = THREE.MathUtils.smoothstep(r + 2 * Math.sin(a * 42), 235, 266);
    // Cross the valley mesh decisively, keeping a broad green verge
    // above the buried return instead of grazing the terrain.
    const lift =
      edge === 0
        ? -6
        : 0.19 +
          0.042 * Math.sin(0.8 * u + v) -
          2.1 * (1 - THREE.MathUtils.smoothstep(apron, 0.36, 0.64));
    const band = Math.floor(v / 12);
    const width = band % 2 === 0 ? 18 : 23;
    const column = u + band * 7;
    const field = Math.floor(column / width);
    const pasture =
      apron *
      THREE.MathUtils.smoothstep(edge, 0, 10) *
      (1 - THREE.MathUtils.smoothstep(r, 310, 324));
    const border = Math.min(v % 12, 12 - (v % 12), column % width, width - (column % width));
    const gate = v % 12 === 0 && (column % width === 6 || column % width === 7);
    const way = u - drive;
    // Preserve the deformed bank's curvilinear coordinates all the way to
    // the fragment. A metre-wide verge can carry two tracks without an overlay.
    bank.attributes.uv.setXY(i, 512 + way + 0.5, v);
    const farm =
      (Math.abs(way + 6) < 5 && Math.abs(v - 55) < 4) ||
      (Math.abs(way - 9) < 5 && Math.abs(v - 62) < 4);
    const ford = (v === 55 && way >= -6 && way <= 0) || (v === 62 && way >= 0 && way <= 9);
    const hedge = border === 0 && !gate && Math.abs(way) > 2 && !farm && !ford ? pasture : 0;
    growth[i] = hedge > 0.61 ? hedge : 0;
    points.setXYZ(i, x, ground(x, z) + lift + hedge * 0.09, z);
    turf
      .set('#849647')
      .lerp(forest, THREE.MathUtils.smoothstep(r, 345, 402))
      .lerp(
        rim,
        1 - THREE.MathUtils.smoothstep(r, 263, 315) * THREE.MathUtils.smoothstep(edge, 0, 9)
      )
      .multiplyScalar(
        (0.78 + 0.09 * Math.sin(0.32 * u + v * 0.8) + 0.055 * Math.cos(i * 5.21)) *
          (0.48 + 0.52 * THREE.MathUtils.smoothstep(Math.abs(r - laneRadius(a)), 3, 7))
      );
    // Pasture cut in alternating directions along the contour. Keep the
    // darker, uncut headland and the damp hollow at the foot of each field.
    // The cut follows the long dimension of each parcel. Neighbouring
    // farms leave different amounts of standing crop along their boundary.
    const harvest = (field * 5 + band * 3) % 7;
    const along =
      harvest % 2 === 0
        ? u + 0.73 * Math.sin(v * 0.51 + field)
        : v + 0.57 * Math.sin(u * 0.38 + band);
    const swath = Math.cos((along * Math.PI) / 2);
    const drift = 0.5 + 0.5 * Math.sin(0.43 * u + 0.25 * v + Math.sin(0.41 * v));
    const headland = THREE.MathUtils.smoothstep(border, 0, 2);
    const hollow = (1 - THREE.MathUtils.smoothstep(v % 12, 0, 4)) * pasture;
    turf
      .lerp(meadow[(field * 3 + band * 2) % meadow.length], pasture * 0.68)
      .lerp(
        harvest < 2 ? stubble : clover,
        pasture * headland * (harvest < 2 ? 0.57 + 0.23 * drift : 0.07 + 0.21 * drift)
      )
      .lerp(ditch, 0.29 * hollow)
      .multiplyScalar(1 + pasture * (0.092 * swath * headland - 0.15 * (1 - headland)))
      .lerp(thorn, hedge * 0.52)
      .multiplyScalar(1 + pasture * (border === 1 ? -0.07 : 0.042 * Math.sin(1.83 * u + 0.24 * v)));
    // Keep the apron opaque. Blend the turf itself into the valley grass
    // before it dives below the valley, so the seam survives minification.
    const foot = 1 - THREE.MathUtils.smoothstep(r + 3 * Math.sin(a * 42), 254, 279);
    turf.lerp(verge, foot).multiplyScalar(1 + 0.13 * foot * Math.cos(u * 2.15 + v));
    // Washed-out wheel edges and a darker grass centre to the lane.
    const vergeWeight = THREE.MathUtils.smoothstep(v, 36, 40) * (1 - foot);
    if (ford || way === 0 || way === -1)
      turf
        .lerp(track, vergeWeight * (0.79 + 0.16 * Math.cos(i)))
        .multiplyScalar(way === 0 ? 0.86 : 1);
    else if (way === 2) {
      turf.lerp(ditch, vergeWeight);
      points.setY(i, points.getY(i) - 0.48 * vergeWeight);
    }
    dye.setXYZ(i, turf.r, turf.g, turf.b);
  }
  for (let v = 12; v < rows; v += 12)
    for (let u = 1; u < steps; u++) {
      const i = v * (steps + 1) + u;
      if (growth[i]) section(i, true);
    }
  for (let u = 1; u < steps; u++)
    for (let v = 1; v < rows; v++) {
      const i = v * (steps + 1) + u;
      if (growth[i]) section(i, false);
    }
  const hedges = new THREE.BufferGeometry().setIndex(faces);
  hedges.setAttribute('position', new THREE.Float32BufferAttribute(crowns, 3));
  hedges.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((crowns.length / 3) * 2), 2)
  );
  hedges.setAttribute('color', new THREE.Float32BufferAttribute(leaf, 3));
  hedges.computeVertexNormals();
  g.parts.push(hedges);
  // Dress the inhabited valley on the same mesh as the bank. All roots,
  // hooves and foundations use the deformed grid, including its apron.
  if (drive >= 40 && drive <= steps - 40) {
    const anchor = (du: number, v: number, shade: number) => {
      const i = v * (steps + 1) + drive + du;
      for (let j = -2; j <= 2; j++)
        for (let k = -2; k <= 2; k++) {
          const n = i + j * (steps + 1) + k;
          const occlusion = 1 - shade * Math.max(0, 1 - (j * j + k * k) * 0.22);
          dye.setXYZ(n, dye.getX(n) * occlusion, dye.getY(n) * occlusion, dye.getZ(n) * occlusion);
        }
      return [points.getX(i), points.getY(i), points.getZ(i)];
    };
    // The dyke follows the grade of the channel bed. Stitch the water
    // to its sloping sides and stop either side of the working ford.
    for (const [from, to] of [
      [43, 61],
      [63, 66],
    ]) {
      const ribbon = new THREE.PlaneGeometry(1, 1, 1, to - from);
      const edge = ribbon.attributes.position;
      for (let v = from; v <= to; v++) {
        const i = v * (steps + 1) + drive + 2;
        const level = points.getY(i) + 0.185;
        for (const s of [-1, 1]) {
          const k = 2 * (v - from) + (s > 0 ? 1 : 0);
          const t = THREE.MathUtils.clamp(
            0.195 / Math.max(0.01, points.getY(i + s) - points.getY(i)),
            0.21,
            0.81
          );
          edge.setXYZ(
            k,
            THREE.MathUtils.lerp(points.getX(i), points.getX(i + s), t),
            level,
            THREE.MathUtils.lerp(points.getZ(i), points.getZ(i + s), t)
          );
          ribbon.attributes.uv.setXY(k, 900 + s, v);
        }
      }
      ribbon.computeVertexNormals();
      if (ribbon.attributes.normal.getY(0) < 0) {
        const idx = ribbon.index!;
        for (let i = 0; i < idx.count; i += 3) {
          const b = idx.getX(i + 1);
          idx.setX(i + 1, idx.getX(i + 2));
          idx.setX(i + 2, b);
        }
        ribbon.computeVertexNormals();
      }
      g.add(ribbon, '#50766f');
    }
    // A short double row of fruit trees left open at the cart track.
    // Feed all the crowns into the existing orchard and light atlas.
    for (let row = 0; row < 2; row++)
      for (let n = 0; n < 6; n++) {
        const du = -31 + n * 3 + row;
        const [x, y, z] = anchor(du, 46 + row * 3, 0.39);
        const h = 2.7 + 0.6 * Math.cos(n * 4.1 + row);
        orchardTrees?.push({
          x,
          y: y + h * 0.81,
          z,
          radius: h * 0.83,
          height: h,
          tone: 0.37 + 0.18 * Math.sin(n + row),
        });
      }
    // Irregular thorn clumps, dog roses and short oak gates in the
    // openings. Fit each rail between the actual sloping bank vertices.
    for (let v = 48; v <= 60; v += 12) {
      for (let u = drive - 39; u <= drive + 39; u++) {
        const i = v * (steps + 1) + u;
        if (growth[i] && i % 4 !== 1) {
          const [x, y, z] = anchor(u - drive, v, 0.18);
          const h = 0.95 + 0.44 * Math.sin(i * 8.21);
          g.round([x, y + h * 0.78, z], [0.83, h * 0.94, 1.18], i % 3 ? '#455d25' : '#66752e');
          if (i % 5 === 0)
            g.round([x - 0.58, y + h, z + 0.28], [0.38, 0.31, 0.65], i % 2 ? '#e2d3b9' : '#ae7458');
        }
        if (
          !growth[i] ||
          growth[i + 1] ||
          growth[i + 2] ||
          !growth[i + 3] ||
          Math.abs(u - drive) < 5
        )
          continue;
        const [x, y, z] = anchor(u - drive, v, 0.17),
          [ex, ey, ez] = anchor(u + 3 - drive, v, 0.17);
        for (const [a, b, c] of [
          [x, y, z],
          [ex, ey, ez],
        ])
          g.box([0.23, 1.72, 0.23], [a, b + 0.63, c], '#62472d');
        for (const h of [0.39, 0.82, 1.25])
          g.beam([x, y + h, z], [ex, ey + h, ez], 0.13, '#cba778');
        g.beam([x, y + 0.39, z], [ex, ey + 1.25, ez], 0.11, '#846749');
      }
    }
    for (const [du, v, size] of [
      [-34, 59, 1.05],
      [-27, 54, 0.64],
      [-19, 61, 1.16],
      [-17, 62, 0.62],
      [-12, 52, 0.85],
      [-3, 59, 0.66],
      [5, 54, 0.93],
      [16, 61, 1.17],
      [18, 60, 0.68],
      [26, 56, 0.89],
      [32, 65, 1.08],
    ]) {
      const [x, y, z] = anchor(du, v, 0.56);
      // Match the orchard's spray and its light atlas in the same instanced draw.
      const height = 5.1 * size;
      pastureTrees?.push({
        x,
        y: y + height * 0.8,
        z,
        radius: 4.65 * size,
        height,
        tone: 0.42 + 0.24 * Math.sin(du * 5),
      });
    }
    for (const [du, v] of [
      [-6, 55],
      [9, 62],
    ]) {
      const [x, y, z] = anchor(du, v, 0.57);
      const cottage = du < 0;
      g.box([6, 5.1, 10], [x, y + 1, z], cottage ? '#e2cb99' : '#9c4935');
      // A glazed lean-to on the cottage and a slatted open cart shed on the barn.
      const end = z + (cottage ? -1 : 1) * 6.55;
      const timber = cottage ? '#d6cead' : '#653921';
      g.box([5.9, 0.32, 3.28], [x, y + 0.08, end], '#807563');
      g.add(
        new THREE.BoxGeometry(6.3, 0.22, 3.74)
          .rotateX(cottage ? -0.27 : 0.27)
          .translate(x, y + 2.43, end),
        cottage ? '#495c58' : '#57433b'
      );
      for (const dx of [-2.72, 0, 2.72]) {
        g.box([0.18, 3.4, 0.19], [x + dx, y + 0.45, end + (cottage ? -1 : 1) * 1.34], timber);
      }
      if (cottage) {
        g.box([5.39, 1.9, 0.11], [x, y + 1.06, end - 1.27], '#375351');
        for (let j = -3; j <= 3; j++)
          g.box([0.09, 2.12, 0.13], [x + 0.69 * j, y + 1.09, end - 1.4], timber);
        g.box([5.6, 0.105, 0.12], [x, y + 1.37, end - 1.42], timber);
        // Clay pots on the paired flues, and a lead porch kept clear
        // of the two sash windows. Anchor the brackets in the brickwork.
        for (const side of [-1, 1]) {
          g.add(
            new THREE.CylinderGeometry(0.148, 0.18, 0.59, 8).translate(
              x - 0.87 + side * 0.235,
              y + 7.19,
              z + 3.1
            ),
            '#ae5836'
          );
          g.beam(
            [x - 3.13, y + 2.23, z + side * 0.86],
            [x - 4.04, y + 2.87, z + side * 0.86],
            0.105,
            timber
          );
          const boxZ = z + 3 * side;
          g.box([0.48, 0.32, 1.66], [x - 3.34, y + 1.14, boxZ], '#83452f');
          for (const j of [-1, 0, 1])
            g.add(
              new THREE.IcosahedronGeometry(0.34)
                .scale(0.79, 1, 1.15)
                .translate(x - 3.41, y + 1.39, boxZ + j * 0.52),
              j ? '#536826' : '#b44538'
            );
        }
        g.add(
          new THREE.BoxGeometry(1.42, 0.16, 2.35).rotateZ(0.23).translate(x - 3.64, y + 3.09, z),
          '#454a47'
        );
      } else {
        for (const dx of [-1.34, 1.34])
          g.add(
            new THREE.CylinderGeometry(0.77, 0.77, 2.06, 10)
              .rotateZ(Math.PI / 2)
              .translate(x + dx, y + 1.01, end),
            '#cca451'
          );
      }
      // A tiled pitched roof with a dark eave and a brick ridge stack.
      for (const sign of [-1, 1]) {
        g.add(
          new THREE.BoxGeometry(4.24, 0.32, 10.8)
            .rotateZ(-sign * 0.59)
            .translate(x + sign * 1.69, y + 4.57, z),
          cottage ? '#793d2a' : '#394149'
        );
        // A bargeboard follows the actual tile pitch at each end.
        for (const endSign of [-1, 1]) {
          g.add(
            new THREE.BoxGeometry(4.25, 0.23, 0.105)
              .rotateZ(-sign * 0.59)
              .translate(x + sign * 1.69, y + 4.53, z + endSign * 5.42),
            cottage ? '#e8d6ac' : '#744534'
          );
        }
        g.box([0.17, 0.18, 10.85], [x + 3.43 * sign, y + 3.32, z], '#353b39');
      }
      // Close the triangular loft exactly, without eight interpenetrating
      // blocks. Set the two faces behind the roof overhang.
      for (const dir of [-1, 1]) {
        const face = z + dir * 5;
        const wall = new THREE.BufferGeometry();
        wall.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [x - 3 * dir, y + 3.55, face, x + 3 * dir, y + 3.55, face, x, y + 5.62, face],
            3
          )
        );
        wall.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
        wall.computeVertexNormals();
        g.add(wall, cottage ? '#dec698' : '#944331');
        if (cottage) {
          g.box([1.24, 1.18, 0.12], [x, y + 4.23, face + dir * 0.05], '#efe0bc');
          g.box([1, 0.97, 0.08], [x, y + 4.23, face + dir * 0.13], '#304649');
          g.box([0.085, 1, 0.09], [x, y + 4.23, face + dir * 0.18], '#e8d9b0');
          g.box([1, 0.085, 0.09], [x, y + 4.29, face + dir * 0.18], '#e8d9b0');
        } else {
          // The barn vents taper with the roof, dark below the lintel.
          for (let row = 0; row < 3; row++)
            for (let j = row - 2; j <= 2 - row; j++)
              g.add(
                new THREE.PlaneGeometry(0.19, 0.29)
                  .rotateY(dir < 0 ? Math.PI : 0)
                  .translate(x + j * 0.48, y + 3.86 + row * 0.42, face + dir * 0.035),
                '#392c26'
              );
        }
      }
      g.box([0.81, 3, 0.85], [x - 0.87, y + 5.35, z + 3.1], '#803f30');
      g.box([0.98, 0.25, 1.04], [x - 0.87, y + 6.8, z + 3.1], '#54392a');
      g.box([0.36, 0.32, 10.96], [x, y + 5.72, z], cottage ? '#904027' : '#26313b');
      g.box([0.26, 0.27, 10.82], [x - 3.29, y + 3.4, z], '#382f27');
      g.box([0.22, 0.32, 10.08], [x - 3.04, y + 0.47, z], '#635747');
      for (const off of [-3, 0, 3]) {
        if (off) {
          g.box([0.14, 0.14, 1.72], [x - 3.18, y + 1.32, z + off], '#eed7b3');
          g.box([0.11, 1.56, 0.105], [x - 3.16, y + 2.07, z + off], '#c6bca4');
          g.box([0.115, 0.1, 1.46], [x - 3.16, y + 2.27, z + off], '#c6bca4');
        } else if (!cottage) {
          for (const sign of [-1, 1])
            g.beam([x - 3.22, y + 0.28, z + sign * 1.86], [x - 3.22, y + 2.72, z], 0.14, '#9a7860');
        }
        g.box(
          [0.18, off ? 1.5 : 3, off ? 1.4 : cottage ? 1.45 : 4],
          [x - 3.04, y + (off ? 2.07 : 1.42), z + off],
          '#273932'
        );
        g.box([0.31, 0.16, off ? 1.79 : 2], [x - 3.11, y + (off ? 2.91 : 3), z + off], '#f0d8ab');
      }
    }
    // Fruit trees trained into two rows on the croft's uphill side.
    // Use the same deformed ground as the dyke, not a flat orchard plane.
    for (const du of [-16, -13])
      for (let v = 55; v <= 59; v += 2) {
        const [x, y, z] = anchor(du, v, 0.34);
        const stagger = Math.sin(du * 3 + v * 7);
        const crown = 2.47 + 0.36 * stagger;
        const fork = x + 0.32 * stagger;
        g.beam([x, y - 0.44, z], [fork, y + 1.72, z], 0.24, '#564434');
        for (const side of [-1, 1]) {
          const limb = fork + side * 0.84;
          g.beam([fork, y + 1.21, z], [limb, y + 2.12, z + side * 0.4], 0.14, '#624832');
          g.add(
            new THREE.DodecahedronGeometry(1)
              .scale(1.32, 1.16, 1.49)
              .translate(limb, y + crown + 0.22 * side, z + side * 0.34),
            side === 1 ? '#779042' : stagger > 0 ? '#455f32' : '#567238'
          );
        }
      }
    // Pollard willows along the drainage cut, with clear gaps at both fords.
    for (const v of [50, 53, 57, 65]) {
      const [x, y, z] = anchor(3, v, 0.34);
      g.beam([x, y - 0.48, z], [x + 0.28, y + 2.36, z], 0.36, '#55422a');
      for (let j = 0; j < 5; j++) {
        const a = v + j * 2.4;
        const dx = 1.41 * Math.cos(a),
          dz = 1.24 * Math.sin(a);
        g.beam([x + 0.26, y + 1.92, z], [x + dx, y + 3.76, z + dz], 0.11, '#685036');
        g.round(
          [x + dx, y + 3.3 + 0.51 * Math.cos(j * 7), z + dz],
          [1.17, 2.26, 1.35],
          j % 2 ? '#819445' : '#5f7537'
        );
      }
    }
    for (const [du, v] of [
      [-26, 60],
      [-23, 59],
      [-25, 61],
      [-22, 61],
      [-24, 63],
      [21, 55],
      [23, 54],
      [24, 56],
      [20, 57],
    ]) {
      const [x, y, z] = anchor(du, v, 0.28);
      const dir = du % 2 ? 1 : -1;
      g.round([x, y + 0.71, z], [0.47, 0.46, 0.85], '#eee4c9');
      g.round([x, y + (v % 2 ? 0.54 : 0.92), z + dir * 0.72], [0.25, 0.3, 0.31], '#433a2f');
      for (const leg of [-0.43, 0.43]) g.box([0.24, 0.68, 0.16], [x, y + 0.22, z + leg], '#47392b');
    }
  }
  bank.computeVertexNormals();
  return g.finish({ keepIndices: true });
}
