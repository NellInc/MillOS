import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import {
  FARM_GATES,
  MILL_CYCLE_STAND,
  MILL_STOP_FITTINGS,
  WAY_LAMPS,
  WAY_RAILS,
  WAY_TREES,
} from '../../constants/meadowWay';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { MEADOW_SHELTER } from '../../constants/publicRealmLayout';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { waysideFlowers } from './waysideFlowers';
import { BICYCLE_WHEELS } from './commuterBicycle';
import { meadowRow, rowFascias } from './meadowRow';
import { footprint } from './vehicleFootprint';
import { shopSpill } from './shopSpill';
import { END_SQUARE } from '../village/square/endSquare';

const iron = '#143d37',
  gilt = '#dea84f',
  edge = '#37715a',
  boot = '#192a2a';
type Patch = Parameters<typeof footprint>[number];
const { x: sx, z: sz, halfLength } = MEADOW_SHELTER;

function plantBaskets(b: PlotGeometry) {
  const plants = waysideFlowers();
  for (const side of [-1, 1]) {
    const end = sz + side * halfLength;
    // Fixings sit directly over the solid glass wind cheeks. The hanging
    // chains and trailing flowers are outside the boarding corridor.
    const x = sx + 0.68,
      z = end + side * 0.283;
    b.beam([x, 2.38, end], [x, 2.38, z], 0.036, iron);
    b.beam([x, 2.27, end], [x, 2.38, z - 0.045 * side], 0.019, gilt);
    for (let j = 0; j < 3; j++) {
      const a = (j * Math.PI * 2) / 3;
      b.beam([x, 2.38, z], [x + Math.cos(a) * 0.246, 1.53, z + Math.sin(a) * 0.246], 0.01, iron);
    }
    b.add(new THREE.CylinderGeometry(0.26, 0.135, 0.172, 12).translate(x, 1.451, z), '#6a3624');
    for (const [y, r] of [
      [1.537, 0.267],
      [1.435, 0.202],
      [1.365, 0.145],
    ])
      b.add(
        new THREE.CylinderGeometry(r, r, 0.031, 12).translate(x, y, z),
        y === 1.537 ? gilt : iron
      );
    for (let j = 0; j < 6; j++) {
      const dx = 0.14 * Math.cos(j * 2.4),
        dz = 0.14 * Math.sin(j * 2.4);
      const tint = ['#fc3724', '#ffea94', '#ed335e', '#7c70ff', '#fffad4', '#ff7247'][j];
      plants.plant(x + dx, 1.534, z + dz, 0.86 + 0.25 * Math.cos(j * 3), j, tint);
      if (j < 4) plants.trail(x + 0.084 * (j - 1.5), 1.52, z, side, j, tint);
    }
    // Brass-faced nameboards on the two fanlights.
    const zz = sz + side * 2.849;
    b.rolled([2.19, 0.415, 0.073], [sx + 1.35, 2.606, zz], gilt, 0.028);
    for (const dx of [0.48, 2.22])
      b.box([0.056, 0.125, 0.29], [sx + dx, 2.5, end + side * 0.159], iron);
  }
  plants.finish(b, 'meadow');
}

function lantern(b: PlotGeometry, glass: PlotGeometry, x: number, z: number, sign: number) {
  const head = x + sign * 0.89;
  const turn = (u: number, y: number, r: number, foot: number, h: number, col: string) =>
    b.add(new THREE.CylinderGeometry(r, foot, h, 8).translate(u, y, z), col);
  turn(x, 1.93, 0.054, 0.096, 3.86, iron);
  turn(x, 0.115, 0.158, 0.164, 0.23, boot);
  turn(x, 0.51, 0.106, 0.146, 0.56, edge);
  for (const [y, r, h] of [
    [0.24, 0.152, 0.041],
    [0.785, 0.122, 0.076],
    [0.886, 0.107, 0.036],
    [3.4, 0.083, 0.045],
    [3.74, 0.09, 0.048],
  ])
    turn(x, y, r, r, h, gilt);
  // Shepherd's crook, cast scroll brace and a ribbed copper hood.
  const arch = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x, 3.81, z),
    new THREE.Vector3(x + 0.18 * sign, 4.187, z),
    new THREE.Vector3(x + 0.57 * sign, 4.261, z),
    new THREE.Vector3(head, 4.065, z),
    new THREE.Vector3(head, 3.928, z),
  ]);
  b.add(new THREE.TubeGeometry(arch, 12, 0.048, 6), iron);
  b.add(new THREE.TorusGeometry(0.203, 0.024, 5, 14).translate(x + 0.25 * sign, 3.84, z), edge);
  b.beam([x, 3.56, z], [head, 4, z], 0.039, iron);
  turn(head, 3.927, 0.081, 0.152, 0.135, gilt);
  turn(head, 3.785, 0.143, 0.409, 0.184, iron);
  turn(head, 3.687, 0.418, 0.421, 0.039, gilt);
  glass.add(new THREE.CylinderGeometry(0.245, 0.16, 0.346, 8).translate(head, 3.5, z), '#fff0c1');
  turn(head, 3.319, 0.185, 0.151, 0.043, iron);
  turn(head, 3.254, 0.103, 0.032, 0.112, gilt);
  for (let j = 0; j < 4; j++) {
    const a = 0.7854 + j * 1.5708,
      dx = Math.cos(a),
      dz = Math.sin(a);
    b.beam(
      [head + dx * 0.249, 3.685, z + dz * 0.249],
      [head + dx * 0.164, 3.32, z + dz * 0.164],
      0.026,
      iron
    );
  }
}

// The harvest colours cross the road twice, first square to the coach
// and then on the skew. Lash the spars to existing lamp shafts, outside
// the crooks. Even the longest point clears the road by 5.7 metres.
function harvestSwag(b: PlotGeometry, west: number, east: number) {
  const [x, z] = WAY_LAMPS[west],
    [X, Z] = WAY_LAMPS[east];
  const cord = (t: number): [number, number, number] => [
    x - 0.09 + (X - x + 0.18) * t,
    7.45 - 4.4 * t * (1 - t),
    z + (Z - z) * t,
  ];
  for (const end of [0, 1]) {
    const [u, y, v] = cord(end);
    b.beam([u, 2.94, v], [u, y + 0.1, v], 0.076, '#876143');
    for (const h of [3.04, 3.72])
      b.box([0.204, 0.082, 0.141], [u + (end ? -0.045 : 0.045), h, v], boot);
    b.round([u, y + 0.12, v], [0.083, 0.117, 0.083], gilt);
  }
  const cotton = ['#a43e32', '#ead6aa', '#376260', '#d69e49', '#eee1bd'];
  const count = Math.round(Math.hypot(X - x, Z - z) / 0.81);
  for (let i = 0; i < count; i++) {
    const a = cord(i / count),
      c = cord((i + 1) / count);
    b.beam(a, c, 0.023, '#74563e');
    if (!i || i === count - 1) continue;
    const [u, y, v] = cord((i + 0.5) / count);
    const fold = 0.065 * Math.sin(i * 3.74 + z);
    const cloth = new THREE.BufferGeometry();
    const left = cord((i + 0.13) / count),
      right = cord((i + 0.87) / count);
    const tip = [u + 0.075 * Math.sin(i), y - 0.58 - 0.05 * Math.cos(i), v + 0.12 + fold];
    // A small crease down each pennant, with a separately lit reverse
    // face for the return journey in the single-sided ironwork batch.
    const crease = [u, y - 0.26, v + 0.105 + fold * 0.5];
    const points = [...left, ...crease, ...right, ...tip];
    cloth.setAttribute('position', new THREE.Float32BufferAttribute([...points, ...points], 3));
    cloth.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(16), 2));
    cloth.setIndex([0, 3, 1, 1, 3, 2, 0, 1, 2, 4, 5, 7, 5, 6, 7, 4, 6, 5]);
    cloth.computeVertexNormals();
    b.add(cloth, cotton[(i + west) % cotton.length]);
  }
}

// Brass wheat on a dark enamel wheel, repeated along the walk from the
// stop to the works. Keep the brackets above head height on the verge.
function millBadge(b: PlotGeometry, lamp: number) {
  const [x, z, side] = WAY_LAMPS[lamp];
  const u = x + side * 0.55;
  b.beam([x, 3.08, z], [x + side * 1.02, 3.08, z], 0.052, iron);
  b.beam([x, 2.81, z], [x + side * 0.27, 3.08, z], 0.031, iron);
  for (const s of [-1, 1]) b.beam([u + s * 0.18, 3.08, z], [u + s * 0.18, 2.91, z], 0.026, gilt);
  b.add(
    new THREE.CylinderGeometry(0.38, 0.38, 0.042, 24).rotateX(Math.PI / 2).translate(u, 2.59, z),
    iron
  );
  b.add(new THREE.TorusGeometry(0.354, 0.032, 6, 24).translate(u, 2.59, z), gilt);
  b.box([0.026, 0.4, 0.083], [u, 2.53, z], gilt);
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1])
      b.add(
        new THREE.OctahedronGeometry(1)
          .scale(0.054, 0.118, 0.068)
          .rotateZ(-s * 0.84)
          .translate(u + s * 0.082, 2.493 + i * 0.122, z),
        '#ffd884'
      );
  b.round([u, 2.79, z], [0.048, 0.099, 0.067], gilt);
}

// Recess the gateposts round the bend in the field wall. Each pair carries
// a matching brass relief: a hen facing the gap or a four-sailed mill.
function farmGates(b: PlotGeometry, shadows: Patch[]) {
  const stones = ['#b19b78', '#a18b70', '#c7ac86', '#c4a273', '#a69976', '#ac845f'];
  for (const [x, lo, hi] of FARM_GATES) {
    const run = hi - lo;
    const bend = (t: number) => x + 0.31 * (2 * t - 1) ** 4;
    for (let j = 0; j < 5; j++) {
      const count = Math.ceil(run / (j === 4 ? 0.56 : 0.41 + 0.05 * (j % 2)));
      const top = j === 4;
      for (let i = 0; i < count; i++) {
        const s = i / count,
          t = (i + 1) / count;
        const a = bend(s),
          c = bend(t),
          centre = (a + c) * 0.5;
        const yaw = Math.atan2(c - a, run / count);
        const length = Math.hypot(c - a, run / count);
        const z = lo + (run * (s + t)) / 2;
        const lift = 0.41 * Math.abs(centre - x);
        b.box(
          [top ? 0.46 : 0.38 + Math.sin(i + j * 3.3) * 0.034, top ? 0.114 : 0.2, length + 0.004],
          [centre, (top ? 0.79 : 0.091 + j * 0.182) + lift, z],
          top ? '#d8be92' : stones[(i * 5 + j * j + Math.floor(z)) % 6],
          yaw
        );
        if (j === 0) shadows.push([centre, z, 0.86, 0.65, 0.46]);
      }
    }
    for (const z of [lo, hi]) {
      const u = x + 0.31;
      shadows.push([u, z, 0.94, 0.92, 0.72]);
      const outer = z === FARM_GATES[0][1] || z === FARM_GATES[2][2];
      const crown = outer ? 0.96 : 1.53;
      b.rolled([0.515, crown, 0.515], [u, crown * 0.5, z], '#bf9762', 0.035);
      b.rolled([0.626, 0.29, 0.626], [u, 0.145, z], '#786345', 0.018);
      b.box([0.56, 0.057, 0.56], [u, crown - 0.145, z], '#e1c495');
      b.rolled([0.65, 0.153, 0.65], [u, crown, z], '#efce9e', 0.026);
      if (outer) continue;
      b.add(
        new THREE.CylinderGeometry(0.155, 0.238, 0.12, 4, 1, false, Math.PI / 4).translate(
          u,
          crown + 0.126,
          z
        ),
        '#94734e'
      );
      b.add(new THREE.SphereGeometry(0.161, 10, 7).translate(u, crown + 0.317, z), '#d9ad74');
      const face = u - 0.26;
      const coin = (r: number, dz: number, y: number, colour: string, depth: number, h = r) =>
        b.add(
          new THREE.CylinderGeometry(r, r, 0.014, r > 0.1 ? 20 : 10)
            .rotateZ(Math.PI / 2)
            .scale(1, h / r, 1)
            .translate(face - depth, y, z + dz),
          colour
        );
      coin(0.225, 0, 1, gilt, 0);
      coin(0.203, 0, 1, iron, 0.009);
      if (z > 130) {
        for (let i = 0; i < 4; i++) {
          const a = Math.PI * (0.157 + i * 0.5);
          b.add(
            new THREE.BoxGeometry(0.016, 0.163, 0.049)
              .translate(0, 0.09, 0.019)
              .rotateX(a)
              .translate(face - 0.022, 1, z),
            gilt
          );
        }
        coin(0.039, 0, 1, '#ffdd90', 0.031);
      } else {
        const dir = z === lo ? -1 : 1;
        coin(0.102, -dir * 0.016, 0.968, gilt, 0.021, 0.077);
        coin(0.054, dir * 0.069, 1.046, gilt, 0.023);
        coin(0.015, dir * 0.079, 1.05, boot, 0.033);
        coin(0.024, dir * 0.065, 1.107, '#ec7042', 0.017);
        coin(0.025, dir * 0.126, 1.031, '#ffdb8f', 0.02, 0.014);
        coin(0.058, -dir * 0.029, 0.966, '#ffdb8f', 0.03, 0.035);
        b.beam(
          [face - 0.022, 0.958, z - dir * 0.077],
          [face - 0.022, 1.053, z - dir * 0.141],
          0.042,
          gilt
        );
      }
    }
  }
}

// Quarter-sawn oak. The little swirl winds the spring grain around the
// knot. A strip of clean white texels is reserved for the metal fittings,
// stone and flowers sharing this draw.
function railFinish(b: PlotGeometry, timberParts: number) {
  const w = 384,
    h = 128,
    data = new Uint8Array(w * h * 4).fill(255);
  let seed = 2043;
  for (let y = 0; y < 104; y++) {
    const a = y / 104;
    for (let x = 0; x < w; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = (x * 2 * Math.PI) / w;
      const dx = (x - 155) * 0.63,
        dy = y - 51;
      const knot = 1 / (1 + (dx * dx) / 556 + (dy * dy) / 108);
      const fibre =
        y + 0.89 * Math.sin(u * 2 + a * 3) + 2.2 * Math.sin(u + a * 8) + dy * 1.8 * knot;
      const dark = Math.sin(fibre * 1.47) + 0.56 * Math.cos(fibre * 0.55);
      const wash = Math.max(0, Math.cos(0.206 * fibre + Math.sin(u)));
      const value = 223 - 23 * dark - 68 * knot + (seed >>> 27);
      const i = 4 * (x + w * y);
      data[i] = Math.min(255, value + 3);
      data[i + 1] = Math.min(255, value + 8 * wash);
      data[i + 2] = Math.min(255, value + 23 * wash - 8 * knot);
    }
  }
  for (const [n, g] of b.parts.entries()) {
    const { position, uv, color } = g.attributes;
    if (n >= timberParts) {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 0.92);
      continue;
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const upright = max.y - min.y > 0.49;
    const across = upright ? min.z : min.y;
    const width = upright ? max.z - min.z : max.y - min.y;
    const wood = width > 0.085;
    for (let i = 0; i < uv.count; i++) {
      if (!wood) {
        uv.setXY(i, 0.75, 0.92);
        continue;
      }
      const y = position.getY(i),
        z = position.getZ(i);
      uv.setXY(
        i,
        (upright ? y * 0.61 : z * 0.365) + n * 0.311,
        0.048 + (((upright ? z : y) - across) / width) * 0.65
      );
      const shade =
        (0.82 + 0.25 * THREE.MathUtils.smoothstep(y, 0.1, 0.85)) * (1 + 0.13 * Math.sin(z * 2.64));
      color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
    }
  }
  return createColorDataTexture(data, w, h);
}

// Mill Gate sits on individual raised flags. Put each patch on its receiver,
// otherwise the stone hides every one on Low. All stay in the avenue draw.
function seatShadows(patches: Patch[]) {
  for (const [id, x, z, rx, rz, top] of MILL_STOP_FITTINGS) {
    const shadow = (dx: number, dz: number, w: number, d: number, strength: number) => {
      patches.push([
        x + dx,
        z + dz,
        w,
        d,
        strength,
        undefined,
        0,
        top - EXTERIOR_LAYERS.groundOverlay,
      ]);
    };
    if (id === 'seat') {
      shadow(0, 0, 0.56, 1.07, 0.42);
      for (const dz of [-0.72, 0.72]) shadow(0, dz, 0.44, 0.23, 0.79);
    } else if (id === 'cycles') {
      for (const dx of [-0.55, 0.55]) {
        shadow(dx, 0, 0.36, 0.72, 0.38);
        for (const [, , dz] of BICYCLE_WHEELS)
          shadow(dx, dz * MILL_CYCLE_STAND.scale, 0.115, 0.14, 0.72);
      }
    } else if (id === 'rail') {
      for (const dz of [-2.05, -0.68, 0.68, 2.05]) shadow(0, dz, 0.14, 0.18, 0.72);
    } else if (id === 'north-bed' || id === 'south-bed') {
      for (let d = 0.65 - rz; d < rz; d += 1.32) shadow(0, d, 1.1, 1.26, 0.68);
    } else {
      shadow(0, 0, rx * 1.45 + 0.18, rz * 1.45 + 0.18, 0.72);
    }
  }
  return footprint(...patches);
}

export function meadowIronwork() {
  const b = new PlotGeometry(),
    glass = new PlotGeometry();
  const shadows: Patch[] = [],
    pools: Patch[] = [];
  // ART finWater: whole patches under the trunks go when finWater is on for good (treeContact.ts).
  const trunks = artOn('finWater') ? [] : WAY_TREES;
  for (const [x, z, scale] of trunks) {
    shadows.push(
      [x, z, 0.95 * scale, 0.95 * scale, 0.71],
      [x, z, 3.37 * scale, 2.75 * scale, 0.29]
    );
  }
  for (const [x, lo, hi, side] of WAY_RAILS) {
    const bays = Math.ceil((hi - lo) / 2.52),
      span = (hi - lo) / bays;
    for (let i = 0; i <= bays; i++) {
      const z = lo + i * span,
        phase = z * 14.7,
        top = 1.083 + 0.031 * Math.cos(phase);
      b.rolled([0.157, top, 0.17], [x, top / 2, z], i % 2 ? '#7f5c41' : '#856744', 0.016);
      b.rolled([0.17, 0.049, 0.18], [x, top, z], '#b29368', 0.018);
      b.box([0.167, 0.162, 0.184], [x, 0.081, z], '#493a2e');
      shadows.push([x, z, 0.46, 0.41, 0.67]);
      if (i === bays) continue;
      shadows.push([x, z + span / 2, 1.31, span * 0.9, 0.39]);
      for (const y of [0.49, 0.897]) {
        b.rolled([0.066, 0.135, span - 0.012], [x + side * 0.11, y, z + span / 2], '#a77c53', 0.01);
        b.box([0.073, 0.013, span - 0.012], [x + side * 0.11, y + 0.057, z + span / 2], '#d3ad79');
        for (const d of [0.05, span - 0.05])
          b.box([0.014, 0.033, 0.033], [x + side * 0.144, y, z + d], boot);
      }
      // Weathered end-grain and a short, blackened shake at the nail.
      b.beam(
        [x + side * 0.081, 0.988, z - 0.032],
        [x + side * 0.082, top, z + 0.007],
        0.007,
        '#473128'
      );
    }
  }
  const timberParts = b.parts.length;
  harvestSwag(b, 1, 4);
  harvestSwag(b, 2, 5);
  for (const lamp of [5, 6, 7, 8]) millBadge(b, lamp);
  farmGates(b, shadows);
  plantBaskets(b);
  shadows.push([sx + 0.5, sz, 1.18, 3.24, 0.36], [sx + 0.59, sz - 1.2, 0.77, 1.87, 0.56]);
  for (const side of [-1, 1]) {
    shadows.push([sx + 0.74, sz + side * halfLength, 1.26, 0.24, 0.7]);
    for (const d of [0, MEADOW_SHELTER.wing])
      shadows.push([sx + d, sz + side * halfLength, 0.33, 0.33, 0.87]);
    pools.push([sx + 1.78, sz + side * 1.26, 2.4, 2.21, 0.154, '#ffbe72']);
  }
  for (const [x, z, side] of WAY_LAMPS) {
    lantern(b, glass, x, z, side);
    shadows.push([x, z, 0.62, 0.62, 0.67]);
    pools.push(
      [x + side * 1.15, z, 4.63, 5.9, 0.12, '#ffa154'],
      [x + side * 1.19, z, 2.92, 3.32, 0.087, '#ffda8c']
    );
  }
  if (END_SQUARE) pools.push(...shopSpill());
  return {
    row: meadowRow(b),
    grain: railFinish(b, timberParts),
    frame: b.finish({ keepIndices: true }),
    lens: glass.finish({ keepIndices: true }),
    occlusion: seatShadows(shadows),
    spill: footprint(...pools),
  };
}

// Reverse-reading from the other side is avoided by giving each enamel a
// face of its own. As elsewhere on the vehicles, place names are permanent.
export function meadowEnamel() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 2048;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#073f34';
  c.fillRect(0, 0, 1024, 180);
  c.strokeStyle = '#efbf65';
  c.lineWidth = 5;
  c.strokeRect(12, 12, 1000, 156);
  c.fillStyle = '#fff3cb';
  c.font = 'bold 126px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('MEADOW', 512, 102, 666);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(512 + side * 379, 91);
    c.scale(side, 1);
    c.beginPath();
    c.moveTo(-55, 39);
    c.quadraticCurveTo(2, 25, 55, -45);
    c.stroke();
    for (let i = 0; i < 5; i++) {
      const x = i * 18 - 34,
        y = 30 - i * 14;
      for (const n of [-1, 1]) {
        c.beginPath();
        c.ellipse(x + n * 11, y + n * 13, 17, 6.3, n > 0 ? -0.12 : 1.29, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const b = new PlotGeometry();
  for (const s of [-1, 1])
    b.add(
      new THREE.PlaneGeometry(2.134, 0.372)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(sx + 1.35, 2.606, sz + s * 2.89),
      '#ffffff'
    );
  for (const g of b.parts) {
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - ((1 - uv.getY(j)) * 180) / canvas.height);
  }
  rowFascias(b, c);
  return { sign: b.finish(), map };
}
