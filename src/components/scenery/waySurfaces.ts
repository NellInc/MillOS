import * as THREE from 'three';
import {
  BAKERY,
  MEADOW_ROW,
  MEADOW_HOME_START,
  MEADOW_SEAT,
  WAY_RAILS,
  WAY_TREES,
} from '../../constants/meadowWay';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createColorDataTexture, createLinearDataTexture } from '../../utils/textureGenerator';
import { clippedHedge } from './clippedHedge';

// One strip of hawthorn, with a waved crest. The leaves use the town hall's
// existing atlas at the same world scale. No alpha test, overdraw or new map.
export function hedgeGeometry() {
  // ART finWater: the lumps below go when finWater is on for good.
  if (artOn('finWater')) return clippedHedge(WAY_RAILS);
  const vertices: number[] = [],
    colours: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  const c = new THREE.Color();
  const laurel = new THREE.Color('#b1c18b');
  const copper = new THREE.Color('#ffac61');
  const profile = [
    [-0.44, 0, 0.21],
    [-0.55, 0.46, 0.66],
    [-0.43, 0.9, 0.94],
    [-0.25, 1.08, 1.19],
    [0, 1.18, 1.46],
    [0.24, 1.06, 1.19],
    [0.44, 0.86, 0.96],
    [0.52, 0.37, 0.61],
    [0.43, 0, 0.21],
  ];
  for (const [x, start, end, side] of WAY_RAILS) {
    const count = Math.ceil((end - start) * 4.35);
    for (let i = 0; i <= count; i++) {
      const z = start + ((end - start) * i) / count;
      const taper = Math.min(1, Math.min(i, count - i) / 2.5),
        grow = 0.74 + Math.cos(z * 1.7) * 0.11 + Math.cos(z * 0.88) * 0.14;
      // A coppiced hedge regrows in stools. Stagger the high shoots
      // and leave the ends short where the farm gates swing.
      const run = z + x * 1.7;
      const stool = Math.sin(run * 0.73 + 0.5 * Math.sin(run * 1.7));
      const shoot = Math.max(0, Math.sin(run * 2.37)) ** 6;
      // Bronze new growth in short sprays on the exposed crest.
      const tips = taper * Math.max(0, Math.sin(1.18 * run + stool)) ** 3;
      const crown = taper * (0.19 * stool + 0.32 * shoot);
      let v = 0;
      for (const [j, [u, h, gain]] of profile.entries()) {
        const offset = u * (0.83 + 0.17 * taper) + Math.sin(z * 11 + j) * 0.052;
        const y =
          h * (grow + crown * h * 0.73 + 0.052 * Math.cos(z * 7.45 + j)) * (0.57 + 0.43 * taper);
        const k = vertices.length / 3,
          a = k - profile.length;
        vertices.push(x - side * 0.53 + offset, y, z);
        const prev = profile[j - 1];
        if (prev) v += Math.hypot(u - prev[0], h - prev[1]);
        uv.push(z / 0.72, v / 0.72);
        c.set('#fff7c6')
          .lerp(laurel, 0.32 - 0.28 * stool)
          .lerp(copper, tips * Math.max(0, h - 0.72) * (0.9 + shoot))
          .multiplyScalar(gain * (1.14 + 0.24 * Math.cos(2 * z + u) + 0.17 * shoot * h));
        colours.push(c.r, c.g, c.b);
        if (j && i) indices.push(a - 1, k - 1, k, k, a, a - 1);
        if ((i === 0 || i === count) && j >= 2) {
          if (!i) indices.push(k - j, k - 1, k);
          else indices.push(k - j, k, k - 1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}

// A single level, bound-gravel walk with brick margins. Along Railway Road
// its eastern edge ends 3 cm before the white line. Leave both farm crossings
// flush. The apron and this walk are neighbours, never coplanar duplicates.
export function vergeGround() {
  const b = new PlotGeometry();
  function rectangle(x: number, X: number, z: number, Z: number, colour: string, lawn = false) {
    const g = new THREE.PlaneGeometry(
      X - x,
      Z - z,
      lawn ? Math.ceil((X - x) * 1.7) : 1,
      lawn ? Math.ceil((Z - z) * 1.7) : 1
    )
      .rotateX(-Math.PI / 2)
      .translate((x + X) / 2, 0, (z + Z) / 2);
    b.add(g, colour);
    const { position, uv, color } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i),
        v = position.getZ(i);
      uv.setXY(i, u * 0.78, v * 0.78);
      if (!lawn) continue;
      const edge = Math.min(v - z, Z - v, u - x, X - u);
      const softness = THREE.MathUtils.smoothstep(edge, 0, 1.55);
      const gain =
        0.78 +
        0.24 * softness +
        0.15 * Math.sin(u * 2.54 + v * 1.41) +
        0.14 * Math.cos(u * 4 - v * 2.3);
      // Cooler, taller grass gives way to straw at the worn edge. Let
      // the cut wander along the kerb without displacing the footpath.
      const straw =
        (1 - THREE.MathUtils.smoothstep(edge, 0.04, 0.85)) *
        (0.59 + 0.28 * Math.sin(v * 1.8 + u) + 0.13 * Math.sin(4 * u - v));
      // Alternate mower passes bend the grass in opposing directions.
      // Break the bands at the headland and under the hedgerows.
      const lay = Math.sin(u * 1.97 + 0.43 * Math.sin(0.35 * v) + 0.2 * Math.sin(v * 0.72 + u));
      const stripe = 0.089 * softness * lay;
      let hedge = 0;
      for (const [post, lo, hi, side] of WAY_RAILS) {
        if (v < lo - 0.9 || v > hi + 0.9) continue;
        const distance = Math.abs(u - post + side * 0.53);
        if (distance > 1.67) continue;
        const end = Math.max(0, lo - v, v - hi);
        hedge = Math.max(
          hedge,
          1 - THREE.MathUtils.smoothstep(distance * distance + end * end, 0.12, 2.76)
        );
      }
      const turf = gain * (1 + stripe - 0.49 * hedge);
      const mottling = (0.11 * Math.sin(v * 0.7 + u * 0.95) + 0.32 * straw) * (1 - 0.76 * hedge);
      if (edge < 0.02) {
        // Scallop inwards. Leave the kerb and flush crossings exactly clear.
        const step = 0.09 + 0.09 * Math.sin(u * 18 + v * 9);
        if (u - x < 0.02 || X - u < 0.02) position.setX(i, u + (u - x < 0.02 ? step : -step));
        if (v - z < 0.02 || Z - v < 0.02) position.setZ(i, v + (v - z < 0.02 ? step : -step));
      }
      color.setXYZ(
        i,
        color.getX(i) * (turf + mottling),
        color.getY(i) * turf,
        color.getZ(i) * (turf - mottling + 0.19 * straw + 0.065 * hedge)
      );
    }
  }
  // With E4 on the lawn itself grows here, up to the kerb and under the hedges.
  // ART E4: these mats, and `lawn` above, go when E4 is on for good.
  const mats = [
    [1.1, 11.86, 150.4, 172.94],
    [1.1, 7, 172.94, 173.78],
    [1.1, 7, 176.25, 183.46],
    [1.1, 11.86, 183.46, 196.05],
    [28.16, 35.7, 164.2, 195.5],
    [28.16, 34.76, 143.09, 148.28],
    [30.63, 34.76, 136.13, 143.09],
    [31.18, 33.29, 125.98, 133.89],
    [31.18, 33.29, 101.1, 116.12],
    [40.84, 47.52, 98.1, 109.8],
    [40.84, 47.52, 121.12, 123.84],
    [40.84, 49.4, 126.16, 132.84],
    [40.84, 49.4, 135.16, 148.14],
  ];
  if (!artOn('E4')) for (const [x, X, z, Z] of mats) rectangle(x, X, z, Z, '#889346', true);
  // Crushed stone with a fired-clay soldier course. All three bands share
  // the walk datum; nothing to step over, even at the crown of the lane.
  for (const [z, end] of [
    [125, 59.5],
    [134, 54.2],
  ]) {
    rectangle(40.84, end, z - 0.985, z + 0.985, '#ccb78b');
    for (let x = 40.84, n = 0; x < end; x += 0.55, n++)
      for (const dz of [-1.16, 0.99])
        rectangle(
          x,
          Math.min(x + 0.542, end),
          z + dz,
          z + dz + 0.17,
          n % 3 ? '#b7845d' : '#a47451'
        );
  }
  const pavers = ['#cfb991', '#c9b694', '#dcc8a6', '#d1bd98', '#cdb592'];
  // Quarry tiles continue on the walk datum through the open shopfront.
  // ART F7: these go when F7 is on for good; the bakery then lays a floor of its own.
  for (let i = 0; i < (artOn('F7') ? 0 : 12); i++) {
    const z = MEADOW_ROW.start + i * 0.5;
    rectangle(BAKERY.counter - 0.09, MEADOW_ROW.front, z, z + 0.5, i % 2 ? '#ad7456' : '#b57c61');
  }
  // Flush doorstep and shop thresholds up to the west brick edging,
  // with a separate hardstanding under the seat across the gravel.
  for (let i = 0; i < 56; i++) {
    const z = MEADOW_HOME_START[1] - 2 + i * 0.5;
    rectangle(MEADOW_ROW.front, -3.2, z + 0.002, z + 0.498, pavers[i % pavers.length]);
  }
  for (let i = -3; i < 3; i++) {
    const z = MEADOW_SEAT.z + i * 0.5;
    rectangle(-0.8, 0.89, z + 0.002, z + 0.498, pavers[(i + 3) % pavers.length]);
  }
  // ART B23: the brick path has all but the stop's own two metres of this.
  for (let i = artOn('B23') ? 39 : 0; i < 41; i++) {
    const z = 95.09 + i;
    rectangle(33.48, 35.04, z + 0.008, z + 0.992, pavers[(i + i * i) % 5]);
    for (const x of [33.3, 35.05])
      for (const dz of [0, 0.5])
        rectangle(
          x,
          x + 0.17,
          z + dz + 0.006,
          z + dz + 0.494,
          (i + dz * 2) % 2 ? '#bd7651' : '#ac6949'
        );
  }
  for (let i = 0; i < 4; i++) {
    const x = 29.3 + i;
    rectangle(x + 0.006, x + 0.994, 134.1, 136.08, pavers[i]);
    rectangle(x + 0.006, x + 0.994, 133.92, 134.09, '#ba7953');
  }
  rectangle(29.3, 30.6, 136.09, 137.67, '#cdbc99');
  const g = b.finish({ keepIndices: true });
  // Pores and flecks are finer than the spacing of the lawn's vertices. One
  // deterministic tile under the broad vertex wash, mipmapped at distance.
  const size = 256,
    mask = size - 1,
    rgba = new Uint8Array(size * size * 4),
    normal = new Uint8Array(rgba.length),
    grain = new Float32Array(size * size);
  let state = 42;
  for (let i = 0; i < grain.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    grain[i] = (state >>> 8) / 16777216 - 0.5;
  }
  // Periodic value noise in three grain sizes. The old pair of diagonal
  // sines read as a repeating weave on the lawns at walking height.
  function patch(x: number, y: number, span: number) {
    const u = x & -span,
      v = y & -span,
      U = (u + span) & mask,
      V = (v + span) & mask;
    const s = (x - u) / span,
      t = (y - v) / span;
    return (
      ((1 - s) * grain[u + v * size] + s * grain[U + v * size]) * (1 - t) +
      ((1 - s) * grain[u + V * size] + s * grain[U + V * size]) * t
    );
  }
  for (let i = 0; i < grain.length; i++) {
    const x = i & mask,
      y = i >> 8;
    const value = Math.round(
      216 + grain[i] * 36 + patch(x, y, 4) * 39 + patch(x, y, 16) * 32 + patch(x, y, 32) * 19
    );
    const j = i * 4;
    rgba[j] = rgba[j + 1] = rgba[j + 2] = Math.min(255, value);
    rgba[j + 3] = 255;
  }
  // A two-texel central difference, signed in tangent space. Use the same
  // centimetre-sized aggregate for raking sunlight and diffuse flecks.
  const albedo = (x: number, y: number) => rgba[4 * ((x & mask) + (y & mask) * size)];
  for (let i = 0; i < grain.length; i++) {
    const x = i & mask,
      y = i >> 8;
    const dx = (albedo(x - 1, y) - albedo(x + 1, y)) * 0.0042,
      dy = (albedo(x, y - 1) - albedo(x, y + 1)) * 0.0042;
    const n = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
    normal[4 * i] = Math.round(127.5 + dx * n);
    normal[4 * i + 1] = Math.round(127.5 + dy * n);
    normal[4 * i + 2] = Math.round(127.5 + n);
    normal[4 * i + 3] = 255;
  }
  const map = createColorDataTexture(rgba, size, size);
  const normalMap = createLinearDataTexture(normal, size, size);
  normalMap.anisotropy = 2;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    normalMap,
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorTop.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorTop.units,
  });
  return { g, material };
}

/**
 * The path at the wetness all other ground has: dry up to the damp of a cloudy
 * day, wet at a rainy one's, soaked at a storm's. Gives back how wet, 0 to 1.
 */
export function wetGravel(gravel: THREE.MeshStandardMaterial, wetness: number): number {
  const wet = THREE.MathUtils.clamp((wetness - 0.08) / 0.74, 0, 1);
  const soaked = THREE.MathUtils.clamp((wetness - 0.82) / 0.18, 0, 1);
  gravel.roughness = 0.92 - 0.39 * wet - 0.16 * soaked;
  gravel.color.setScalar(1 - 0.21 * wet);
  return wet;
}

// Keep both banks in road order so a single indexed range can discard
// passed scenery. Stable within each half-metre band, including tied faces.
export function roadOrder(source: THREE.BufferGeometry) {
  const p = source.attributes.position,
    index = source.getIndex()!;
  const bins: number[][] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    const key = Math.max(0, Math.floor((z - 95) * 2));
    (bins[key] ??= []).push(a, b, c);
  }
  let cursor = 0;
  for (const bin of bins)
    if (bin) {
      index.array.set(bin, cursor);
      cursor += bin.length;
    }
  index.needsUpdate = true;
  return source;
}

// One footprint lookup on the new planting, joinery and path. A lit leaf
// receives a warm diffuse response too, instead of standing black over a
// bright decal. Reuses the same clock and site coordinates as the lenses.
export function lamplight(
  points: THREE.Vector3[],
  surfaces: [THREE.BufferGeometry, THREE.MeshStandardMaterial][]
) {
  const w = 160,
    h = 256,
    data = new Uint8Array(4 * w * h);
  // Preserve the original 40 cm texels on the avenue; extend west to the
  // party walls. Shop spill lights goods in this bake, never the flare rig.
  const west = 12.8;
  const sources = [
    ...points,
    ...Array.from(
      { length: MEADOW_ROW.count },
      (_, i) =>
        new THREE.Vector3(
          MEADOW_ROW.front + 0.6,
          1.65,
          MEADOW_ROW.start + (i + 0.5) * MEADOW_ROW.bay + 0.79
        )
    ),
  ];
  // Bake broad ambient shelter once. Sample it into the existing GPU
  // colours, leaving the lamp atlas independent of daylight and wetness.
  const shelter = new Uint8Array(w * h).fill(255);
  for (const [tx, tz, scale] of WAY_TREES) {
    const radius = scale * 2.65;
    for (
      let j = Math.max(0, Math.floor((tz - radius - 95) / 0.4));
      j < Math.min(h, (tz + radius - 95) / 0.4);
      j++
    )
      for (
        let i = Math.max(0, Math.floor((tx - radius + west) / 0.4));
        i < Math.min(w, (tx + radius + west) / 0.4);
        i++
      ) {
        const d = ((i + 0.5) * 0.4 - west - tx) ** 2 + ((j + 0.5) * 0.4 + 95 - tz) ** 2;
        const shade = Math.max(0, 1 - d / (radius * radius));
        shelter[j * w + i] *= 1 - 0.38 * shade * shade;
      }
  }
  // Outside this support the clipped quadratic is exactly zero.
  // Accumulate one scanline at a time in source order and double precision
  // so the resulting atlas is byte identical even at quantisation edges.
  const row = new Float64Array(w);
  for (let j = 0; j < h; j++) {
    row.fill(0);
    const z = 95 + (j + 0.5) * 0.4;
    for (const p of sources) {
      const dy2 = p.y * p.y;
      const dz2 = (p.z - z) ** 2;
      if (dz2 * 0.28 > dy2) continue;
      const radius = Math.sqrt(Math.max(0, dy2 / 0.28 - dz2));
      const first = Math.max(0, Math.floor((p.x + west - radius) / 0.4));
      const end = Math.min(w, Math.ceil((p.x + west + radius) / 0.4));
      for (let i = first; i < end; i++) {
        const x = (i + 0.5) * 0.4 - west;
        const r2 = ((p.x - x) ** 2 + dz2) / dy2;
        row[i] += Math.max(0, 1 - r2 * 0.28) ** 2 / (1 + r2);
      }
    }
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * 0.4 - west;
      let lux = row[i];
      // Contain the pendant pools inside the party walls.
      if (x > MEADOW_ROW.back && x < MEADOW_ROW.front && z > BAKERY.left && z < BAKERY.end) {
        for (const d of [-1.6, 0, 1.6]) {
          const dx = x - (BAKERY.counter + 0.25);
          const dz = z - (BAKERY.left + BAKERY.end) / 2 - d;
          lux += 0.91 / (1 + dx * dx + dz * dz);
        }
      }
      const offset = 4 * (j * w + i);
      data[offset] = Math.min(255, 235 * lux);
      data[offset + 1] = Math.min(214, 143 * lux);
      data[offset + 2] = Math.min(175, 56 * lux);
      data[offset + 3] = 255;
    }
  }
  const map = createLinearDataTexture(data, w, h);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.channel = 1;
  for (const [g, m] of surfaces) {
    const pos = g.attributes.position;
    const uv = new THREE.BufferAttribute(new Float32Array(2 * pos.count), 2);
    for (let i = 0; i < pos.count; i++)
      uv.setXY(i, (pos.getX(i) + west) / (0.4 * w), (pos.getZ(i) - 95) / (0.4 * h));
    g.setAttribute('uv1', uv);
    const colour = g.attributes.color;
    if (colour)
      for (let i = 0; i < pos.count; i++) {
        const x = Math.floor(uv.getX(i) * w),
          z = Math.floor(uv.getY(i) * h);
        if (x < 0 || z < 0 || x >= w || z >= h) continue;
        const occlusion =
          (1 - shelter[z * w + x] / 255) * (1 - THREE.MathUtils.smoothstep(pos.getY(i), 0.3, 4));
        if (occlusion > 0)
          colour.setXYZ(
            i,
            colour.getX(i) * (1 - 0.84 * occlusion),
            colour.getY(i) * (1 - 0.73 * occlusion),
            colour.getZ(i) * (1 - 0.51 * occlusion)
          );
      }
    m.lightMap = map;
    m.lightMapIntensity = 0;
  }
}
