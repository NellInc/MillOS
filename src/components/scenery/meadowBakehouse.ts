import * as THREE from 'three';
import { BAKERY, MEADOW_ROW } from '../../constants/meadowWay';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';
import { windowMiddle } from '../../constants/meadowBakery';
import { artOn } from '../../runtime/artSwitches';
import { bread } from './breadShapes';
import { crustLoaf } from './crustLoaf';
import type { Baked } from '../village/square/bakedLoaves';
import { END_SQUARE } from '../village/square/endSquare';
import { dressBakery, ovenGlow, ROOM_LAMPS } from './meadowBakeryRoom';
import { cames } from './shopFronts';
import { breadWindow, caseLamps, caseLights } from './shopGoods';
import { lampLitMaterial, lightShop, type Lamp } from './shopLight';

const mid = (BAKERY.left + BAKERY.end) / 2;
const x = BAKERY.counter;
const rear = MEADOW_ROW.back + 0.2;
const oak = '#b6713e',
  walnut = '#623720',
  brass = '#e7ad53',
  enamel = '#19534c';
const bays = [-1.8, 0, 1.8];
// Same centres as the lamp pools on the quarry tiles (waySurfaces).
const lampX = x + 0.25;
const lamps = [-1.6, 0, 1.6];

// Leave the underside flat on the board. The three diagonal cuts open up
// the crust itself rather than laying strips of pale mesh over the loaf.
function loaf(b: PlotGeometry, cx: number, base: number, z: number, brown: boolean) {
  const g = new THREE.SphereGeometry(1, 12, 12).rotateX(Math.PI / 2);
  const p = g.attributes.position;
  b.add(g, brown ? '#b6652c' : '#df9442');
  const color = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getY(i),
      w = p.getZ(i);
    const score = v > 0.48 && Math.abs(w) < 0.8 && Math.abs(Math.sin(2 * Math.PI * w)) < 0.18;
    const gain = 0.68 + v * 0.34;
    if (score) color.setXYZ(i, 0.98, 0.67, 0.27);
    else color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain);
    p.setXYZ(
      i,
      cx + u * 0.12,
      base + Math.max(0, 0.073 + v * 0.129 - (score ? 0.014 : 0)),
      z + w * 0.23 + u * 0.039
    );
  }
  g.computeVertexNormals();
}

/** The morning's bread on one board of the counter, a kind to a board, as it was slid off the peel. */
function counterBread(b: PlotGeometry, board: number, z: number) {
  const put = (kind: Baked, dx: number, dz: number, turn: number, bake: number, size = 1) =>
    crustLoaf(b, kind, [x + dx, 0.85, z + dz], { turn, bake, size, around: 26 });
  if (board === 0) {
    // The middle of the counter is the customer's: his loaf is laid last.
    put('cob', -0.32, -0.37, 0.3, 0.7);
    put('cob', -0.19, -0.17, 1.2, 0.35);
    return;
  }
  if (board < 0)
    for (let i = 0; i < 5; i++)
      put(
        'bloomer',
        -0.255 + 0.02 * (i % 2),
        (i - 2) * 0.2,
        1.57 + 0.14 * ((i % 3) - 1),
        (i * 0.37) % 1
      );
  else {
    for (let i = 0; i < 3; i++)
      put('tin', -0.25, -0.46 + i * 0.16, 1.57 + 0.05 * i, (i * 0.41) % 1, 1.1);
    put('ringed', -0.34, 0.13, 0.2, 0.55);
    put('cob', -0.16, 0.3, 0.9, 0.8);
    put('ringed', -0.35, 0.45, 1.9, 0.3);
  }
}

function dresser(b: PlotGeometry, z: number) {
  for (const side of [-1, 1])
    b.box([0.32, 2.36, 0.067], [rear + 0.17, 1.18, z + side * 0.83], walnut);
  b.box([0.36, 0.095, 1.76], [rear + 0.19, 2.365, z], oak);
  b.box([0.34, 0.89, 1.58], [rear + 0.18, 0.445, z], enamel);
  for (let row = 0; row < 3; row++) {
    const y = 0.94 + row * 0.45;
    b.box([0.35, 0.056, 1.605], [rear + 0.185, y - 0.028, z], oak);
    b.box([0.018, 0.014, 1.58], [rear + 0.368, y - 0.031, z], brass);
    if (row === 1 && artOn('F7')) {
      // Bread stands among the jars once the room is a baker's (F7).
      const side = Math.sign(z - mid);
      for (let i = 0; i < 4; i++)
        bread(b, side > 0 ? 'cob' : 'tin', [rear + 0.19, y, z + (i - 1.5) * 0.36], {
          turn: side > 0 ? i : Math.PI / 2 + 0.12 * ((i % 3) - 1),
          bake: (i * 0.37 + 0.3) % 1,
          seed: i + 3,
          size: 1.12,
        });
      continue;
    }
    for (let i = 0; i < 5; i++) {
      const u = z + (i - 2) * 0.29;
      if (row === 0) {
        b.rolled([0.23, 0.23, 0.24], [rear + 0.183, y + 0.115, u], '#dfbe83', 0.034);
        b.box([0.13, 0.048, 0.216], [rear + 0.183, y + 0.254, u], '#c5985e');
        b.box([0.012, 0.095, 0.126], [rear + 0.301, y + 0.108, u], enamel);
      } else {
        const h = 0.185 + ((i + row) % 3) * 0.05;
        const X = rear + 0.19;
        b.add(
          new THREE.CylinderGeometry(0.088, 0.096, h, 8).translate(X, y + h / 2, u),
          ['#7d3023', '#bf7022', '#356355'][(i + row) % 3]
        );
        b.add(
          new THREE.CylinderGeometry(0.09, 0.09, 0.025, 8).translate(X, y + h + 0.0125, u),
          brass
        );
        b.add(
          new THREE.CylinderGeometry(0.096, 0.098, 0.076, 8, 1, true).translate(X, y + h * 0.49, u),
          '#f6e3bc'
        );
      }
    }
  }
}

// The light map is a two-texel irradiance ramp. Resolve the three pendants
// once at construction, retaining ordinary sun, shadow and surface response.
function finish(b: PlotGeometry) {
  const g = b.finish({ keepIndices: true });
  const { position: p, normal: n, color: c } = g.attributes;
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i),
      Y = p.getY(i),
      Z = p.getZ(i);
    let light = 0.064;
    for (const offset of lamps) {
      const dx = lampX - X,
        dy = 2.175 - Y,
        dz = mid + offset - Z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const facing = Math.max(
        0,
        (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / Math.sqrt(d2 + 0.001)
      );
      light += (0.084 + 0.54 * facing) / (0.6 + d2);
      if (d2 < 0.031 && Math.abs(dy) < 0.022) light = 1;
    }
    // Occluded cupboard interiors, shelf undersides and recessed plinth.
    const shade =
      (Y < 0.16 ? 0.44 : 1) *
      (n.getY(i) < -0.6 && Y < 2.1 ? 0.52 : 1) *
      (X < rear + 0.08 ? 0.72 : 1);
    c.setXYZ(i, c.getX(i) * shade, c.getY(i) * shade, c.getZ(i) * shade);
    uv.setXY(i, 0.25 + 0.5 * Math.min(1, light), 0.5);
  }
  g.setAttribute('uv1', uv);
  const map = createLinearDataTexture(new Uint8Array([0, 0, 0, 255, 255, 174, 92, 255]), 2, 1);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.channel = 1;
  const material = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      lightMap: map,
      lightMapIntensity: 6.2,
    }),
    'painted'
  );
  return { geometry: g, material };
}

/** The counter and the room round it, under all the lamps of both (F7). */
function finishRoom(b: PlotGeometry) {
  const m = windowMiddle(0);
  const all: Lamp[] = [
    ...lamps.map((d): Lamp => ({ at: [lampX, 2.161, mid + d], power: 1, bulb: 0.176 })),
    ...ROOM_LAMPS,
    ...caseLamps(m),
  ];
  const geometry = lightShop(b.finish({ keepIndices: true }), all, 0.075, (light, p, n) => {
    const [X, Y] = p;
    const behind = X < x + 0.02;
    return ovenGlow(
      light *
        (behind && Y < 0.16 ? 0.44 : 1) *
        (n[1] < -0.6 && Y < 2.1 ? 0.52 : 1) *
        (X < rear + 0.08 ? 0.72 : 1),
      p
    );
  });
  return { geometry, material: lampLitMaterial([255, 198, 134], 6.2) };
}

export function makeBakehouse() {
  const b = new PlotGeometry();
  // Split the tiled wall and oak worktop into bays so the light pools
  // interpolate from each pendant rather than across the whole shop.
  b.box([0.51, 0.75, 5.62], [x - 0.32, 0.375, mid], enamel);
  b.box([0.032, 0.06, 5.62], [x - 0.051, 0.126, mid], walnut);
  b.box([0.025, 0.021, 5.62], [x - 0.054, 0.692, mid], brass);
  for (const [i, d] of bays.entries()) {
    const z = mid + d;
    for (const side of [-1, 1]) {
      const u = z + side * 0.45;
      b.box([0.64, 0.06, 0.9], [x - 0.32, 0.78, u], oak);
      b.rolled([0.042, 0.433, 0.789], [x - 0.044, 0.415, u], '#2c6c5b', 0.015);
      b.box([0.018, 0.35, 0.692], [x - 0.022, 0.419, u], enamel);
    }
    b.box([0.44, 0.04, 1.2], [x - 0.254, 0.83, z], walnut);
    if (END_SQUARE) counterBread(b, d, z);
    // ART endSquare: `loaf` goes when it is on for good; its bread is half a metre long.
    for (const side of END_SQUARE ? [] : [-1, 1])
      if (d !== 0 || side < 0) loaf(b, x - 0.23, 0.85, z + side * 0.28, side > 0);
    const lampZ = mid + lamps[i];
    b.box([0.022, 0.396, 0.022], [lampX, 2.5, lampZ], walnut);
    b.add(new THREE.CylinderGeometry(0.081, 0.248, 0.17, 16).translate(lampX, 2.27, lampZ), enamel);
    b.add(new THREE.CylinderGeometry(0.25, 0.25, 0.021, 16).translate(lampX, 2.185, lampZ), brass);
    b.add(
      new THREE.CylinderGeometry(0.151, 0.138, 0.029, 16).translate(lampX, 2.161, lampZ),
      '#fff5d6'
    );
    b.box([0.045, 2.57, 1.8], [rear + 0.023, 1.285, z], '#8e6349');
    for (let r = 0; r < 7; r++)
      for (let j = 0; j < 5; j++)
        b.add(
          new THREE.PlaneGeometry(0.352, 0.217)
            .rotateY(Math.PI / 2)
            .translate(rear + 0.049, 0.974 + 0.225 * r, z + (j - 2) * 0.36),
          (r + j) % 3 === 0 ? '#e1c6a1' : '#f3dfb8'
        );
    if (d !== 0) dresser(b, z);
  }
  // An enamelled set of shop scales with an empty brass pan. Nest it
  // between the bread boards, clear of the baker's moving tray.
  const sx = x - 0.3,
    sz = mid - 0.9;
  b.rolled([0.37, 0.075, 0.398], [sx, 0.8475, sz], enamel, 0.019);
  b.add(new THREE.CylinderGeometry(0.112, 0.147, 0.24, 12).translate(sx, 1.005, sz), enamel);
  for (const [radius, dx, colour] of [
    [0.139, 0.102, brass],
    [0.121, 0.124, '#f0e7c9'],
  ] as const)
    b.add(
      new THREE.CylinderGeometry(radius, radius, 0.036, 24)
        .rotateZ(Math.PI / 2)
        .translate(sx + dx, 1.024, sz),
      colour
    );
  for (let i = -4; i <= 4; i++) {
    const a = (i * Math.PI) / 5;
    b.add(
      new THREE.BoxGeometry(0.006, 0.022, 0.008)
        .rotateX(a)
        .translate(sx + 0.144, 1.024 + 0.095 * Math.cos(a), sz + 0.095 * Math.sin(a)),
      '#35291c'
    );
  }
  b.box([0.008, 0.094, 0.008], [sx + 0.145, 1.063, sz], '#9e3220');
  b.add(new THREE.CylinderGeometry(0.034, 0.034, 0.086, 8).translate(sx, 1.168, sz), brass);
  b.add(new THREE.CylinderGeometry(0.21, 0.124, 0.058, 20).translate(sx, 1.24, sz), brass);
  // A boxed lintel and four spans of exposed joists tie the shop ceiling
  // into the long walls. Keep even the end returns overhead.
  for (const offset of [-2.72, -0.9, 0.9, 2.72]) {
    b.box([6.958, 0.127, 0.111], [rear + 3.5, 2.633, mid + offset], walnut);
    b.box([6.958, 0.018, 0.116], [rear + 3.5, 2.561, mid + offset], oak);
  }
  b.box([0.166, 0.129, 5.61], [rear + 0.09, 2.489, mid], walnut);
  // Keep the door open all the way to the existing lintel. A high picture
  // rail around the room sits entirely above the occupied route.
  for (const side of [-1, 1]) {
    b.box([6.99, 0.143, 0.126], [rear + 3.5, 2.469, mid + side * 2.747], enamel);
    b.box([6.99, 0.023, 0.13], [rear + 3.5, 2.393, mid + side * 2.747], brass);
  }
  if (artOn('F7')) {
    dressBakery(b);
    breadWindow(b, windowMiddle(0), false);
    caseLights(b, 0, windowMiddle(0));
    cames(b, 0);
  }
  // Removing the customer's loaf shortens this one draw, with no rebuild.
  const count = b.parts.reduce((n, g) => n + (g.index?.count ?? g.attributes.position.count), 0);
  if (END_SQUARE)
    crustLoaf(b, 'bloomer', [x - 0.25, 0.85, mid + 0.27], {
      turn: 1.35,
      bake: 0.5,
      around: 26,
    });
  else loaf(b, x - 0.23, 0.85, mid + 0.28, true);
  // ART F7: `finish` goes when F7 is on for good.
  const { geometry, material } = artOn('F7') ? finishRoom(b) : finish(b);
  return {
    geometry,
    material,
    setLoaf(onTray: boolean) {
      geometry.setDrawRange(0, onTray ? geometry.index!.count : count);
    },
  };
}
