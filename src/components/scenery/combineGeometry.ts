import * as THREE from 'three';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { KNIFE_Z } from '../../simulation/farmHarvest';
import type { DrivingStation } from './DrivingSeat';
import { artOn } from '../../runtime/artSwitches';

type Point = [number, number, number];
const iron = '#273439',
  seam = '#151d22',
  red = '#cb381e',
  oxblood = '#792515',
  shell = '#fbe6b1',
  saffron = '#f4a526',
  nickel = '#b6c0b5',
  graphite = '#434c4d';

export const DRIVE = { radius: 0.725, x: 0.94, z: 0.405, width: 0.48 };
export const STEER = { radius: 0.455, x: 0.82, z: -1.41, width: 0.355 };
// The tines lead the line where the cut disappears. Let them sweep over the
// feeder, with the two journal arms and their rams sharing the drum datum.
export const REEL_HEIGHT = 1.145;
export const REEL_Z = KNIFE_Z + 0.2;
export const INTAKE = { y: 0.489, z: 1.493 };
/**
 * ART finFields: 0 goes when finFields is on for good. The cab's roof and all that hangs
 * on it stand this much higher, and the seat and wheel a hand lower, so that the
 * driver's eyes are under the visor from in front.
 */
const RISE = artOn('finFields') ? 0.22 : 0;
const SIT = artOn('finFields') ? 0.06 : 0;
export const COMBINE_STATION: DrivingStation = {
  seat: [0, 1.875 - SIT, 0.49],
  scale: 0.87,
  // ART finFields: the first wheel and 0.86 go when finFields is on for good. That one stood
  // past the driver's reach with its top leaned at him; this one faces him, near enough for
  // both hands to close round the rim.
  wheel: artOn('finFields') ? [0, 2.185 - SIT, 0.79] : [0, 2.136 - SIT, 0.976],
  radius: 0.193,
  ...(artOn('finFields') ? { tilt: -1.05, tube: 0.019 } : { tilt: 0.86 }),
};

// The emitter mask travels with the coachwork, including the rotating head.
// UV1 addresses a nearest-filtered strip by part. Duplicating the sheet-metal
// draw just to switch on six lenses would also duplicate its shadow work.
const optics = {
  off: 0x000000,
  work: 0xffefc7,
  rear: 0xe22c12,
  amber: 0xfe8a18,
  instrument: 0x5fa291,
  chrome: 0x574628,
  rake: 0x382f20,
  wine: 0x491a0a,
};
const tones = Object.keys(optics);
export function combineLampMap() {
  const bytes = Object.values(optics).flatMap((v) => [v >>> 16, (v >>> 8) & 255, v & 255, 255]);
  const map = createColorDataTexture(Uint8Array.from(bytes), tones.length, 1);
  map.name = 'combine-work-optics';
  map.channel = 1;
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.anisotropy = 1;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  return map;
}

// Millbrook's hillside combine. Work in the machine's own frame, nose along
// +Z. Keep the sheet metal, fittings and cabin interior in one paint batch.
class Coachwork extends PlotGeometry {
  private illumination = new Map<THREE.BufferGeometry, keyof typeof optics>();
  lit(tone: keyof typeof optics) {
    this.illumination.set(this.parts.at(-1)!, tone);
  }
  enamel() {
    for (const part of this.parts) {
      const i = tones.indexOf(this.illumination.get(part) ?? 'off');
      const channel = Math.round((255 * (i + 0.5)) / tones.length);
      // One row, so V is immaterial. Set both components in a single fill.
      const coords = new Uint8Array(part.getAttribute('position').count * 2).fill(channel);
      part.setAttribute('uv1', new THREE.BufferAttribute(coords, 2, true));
    }
    return this.finish({ keepIndices: true });
  }
  tube(a: Point, b: Point, r: number, colour: string, sides = 8, end = r) {
    const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const shape = new THREE.CylinderGeometry(end, r, axis.length(), sides);
    shape.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize())
    );
    this.add(shape.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), colour);
  }
  line(path: Point[], r: number, colour: string) {
    for (let j = 1; j < path.length; j++) this.tube(path[j - 1], path[j], r, colour, 6);
  }
  // Side elevations are (station along the chassis, height).
  panel(x: number, width: number, path: [number, number][], colour: string, lip = 0) {
    const shape = new THREE.Shape(path.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: lip > 0,
      bevelSegments: 2,
      bevelThickness: lip,
      bevelSize: lip,
    });
    this.add(g.rotateY(-Math.PI / 2).translate(x + width / 2, 0, 0), colour);
  }
}

export function runningGear({ radius: r, x, z: station, width: w }: typeof DRIVE) {
  const g = new Coachwork();
  const big = station > 0,
    steps = big ? 26 : 20;
  g.tube([-x, 0, 0], [x, 0, 0], 0.11, iron);
  for (const side of [-1, 1]) {
    // Revolve the carcass, shoulder, pressed rim and dished wheel centre.
    const turn = (profile: [number, number][], colour: string) => {
      const surface = new THREE.LatheGeometry(
        profile.map(([u, v]) => new THREE.Vector2(u * r, v * w)),
        32
      );
      g.add(surface.rotateZ((-side * Math.PI) / 2).translate(x * side, 0, 0), colour);
    };
    turn(
      [
        [0.46, -0.4],
        [0.67, -0.51],
        [0.81, -0.49],
        [0.918, -0.38],
        [0.94, -0.22],
        [0.94, 0.22],
        [0.918, 0.38],
        [0.81, 0.49],
        [0.67, 0.51],
        [0.555, 0.455],
        [0.46, 0.4],
      ],
      '#303034'
    );
    turn(
      [
        [0.67, 0.51],
        [0.675, 0.516],
        [0.7, 0.516],
        [0.71, 0.501],
      ],
      '#45403a'
    );
    turn(
      [
        [0.485, -0.43],
        [0.56, -0.47],
        [0.56, 0.45],
        [0.59, 0.49],
        [0.58, 0.525],
        [0.536, 0.535],
        [0.51, 0.48],
        [0.49, 0.283],
      ],
      shell
    );
    turn(
      [
        [0.5, 0.29],
        [0.44, 0.256],
        [0.37, 0.265],
        [0.31, 0.34],
        [0.26, 0.455],
        [0.17, 0.455],
      ],
      big ? '#bc3723' : '#bb371e'
    );
    const hub = (from: number, to: number, radius: number, colour: string) =>
      g.tube([side * (x + from * w), 0, 0], [side * (x + to * w), 0, 0], r * radius, colour, 18);
    hub(-0.45, 0.27, 0.5, '#78291f');
    hub(0.265, 0.47, 0.22, '#681d14');
    hub(0.466, 0.52, 0.16, iron);
    hub(0.515, 0.545, 0.11, '#979682');
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4,
        y = r * 0.267 * Math.cos(a),
        z = r * 0.267 * Math.sin(a);
      g.tube([side * (x + w * 0.4), y, z], [side * (x + w * 0.48), y, z], 0.019, nickel, 6);
    }
    // The two staggered halves of a herringbone cleat wrap over the shoulder.
    for (let j = 0; j < steps; j++)
      for (const half of [-1, 1]) {
        const ang = ((j + (half === 1 ? 0.19 : 0)) * Math.PI * 2) / steps;
        g.add(
          new THREE.BoxGeometry(0.57 * w, r * 0.102, r * 0.112)
            .rotateY(half * 0.54)
            .rotateZ(-half * 0.125)
            .translate(side * x + half * w * 0.224, 0.931 * r, 0)
            .rotateX(ang),
          j % 3 ? '#4a443b' : '#554c40'
        );
      }
  }
  return g.finish();
}

function cab(g: Coachwork, glass: PlotGeometry) {
  const sill = 1.57,
    top = 2.715 + RISE;
  const ring = (upper: boolean): Point[] => {
    const x = upper ? 0.862 : 0.767,
      y = upper ? top : sill,
      z = upper ? 1.432 : 1.218;
    return [
      [-x, y, 0.125],
      [-x, y, z - 0.25],
      [0.19 - x, y, z - 0.035],
      [0, y, z],
      [x - 0.19, y, z - 0.035],
      [x, y, z - 0.25],
      [x, y, 0.125],
    ];
  };
  const low = ring(false),
    high = ring(true);
  const storm = new THREE.Color('#234554'),
    reflection = new THREE.Color('#b2deef');
  for (let j = 0; j < low.length - 1; j++) {
    const panel = new THREE.BufferGeometry().setIndex([0, 1, 2, 0, 2, 3]);
    panel.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([low[j], low[j + 1], high[j + 1], high[j]].flat(), 3)
    );
    panel.computeVertexNormals();
    glass.add(panel, '#ffffff');
    const c = panel.getAttribute('color');
    for (let k = 0; k < 4; k++) {
      const v = k < 2 ? storm : reflection;
      c.setXYZ(k, v.r, v.g, v.b);
    }
  }
  g.line(low, 0.049, iron);
  g.line(high, 0.057, iron);
  for (const j of [0, 1, 5, 6]) g.tube(low[j], high[j], j === 0 || j === 6 ? 0.057 : 0.036, iron);
  g.rolled([1.74, 0.098, 1.23], [0, 1.533, 0.65], red, 0.044);
  g.rolled([1.67, 1.142 + RISE, 0.102], [0, 2.125 + RISE / 2, 0.102], '#273637', 0.046);
  g.rolled([1.805, 0.096, 1.58], [0, 2.753 + RISE, 0.743], iron, 0.035);
  g.rolled([1.905, 0.137, 1.695], [0, 2.836 + RISE, 0.745], shell, 0.055);
  g.rolled([1.42, 0.093, 0.83], [0, 2.92 + RISE, 0.485], red, 0.04);
  g.rolled([1.78, 0.141, 0.162], [0, 2.706 + RISE, 1.476], graphite, 0.049);
  g.rolled([1.72, 0.104, 0.084], [0, 2.707 + RISE, 1.53], seam, 0.024);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * (0.43 + 0.144 * i);
      const y = 2.71 + RISE;
      if (artOn('finFields')) {
        // A dark can, its bright rim, the reflector and the bulb before it.
        g.tube([x, y, 1.554], [x, y, 1.592], 0.066, graphite, 22);
        g.tube([x, y, 1.588], [x, y, 1.598], 0.0615, seam, 22, 0.058);
        g.tube([x, y, 1.592], [x, y, 1.6], 0.053, '#c9cdc4', 22, 0.05);
        g.lit('work');
        g.tube([x, y, 1.598], [x, y, 1.602], 0.036, '#8f968f', 22, 0.034);
        g.lit('work');
        g.tube([x, y, 1.6], [x, y, 1.607], 0.029, '#fff6da', 22, 0.017);
        g.lit('work');
        continue;
      }
      // ART finFields: the twelve-sided lamps go when finFields is on for good
      g.tube([x, 2.71 + RISE, 1.554], [x, 2.71 + RISE, 1.586], 0.066, graphite, 12);
      g.tube([x, 2.71 + RISE, 1.583], [x, 2.71 + RISE, 1.595], 0.058, nickel, 12, 0.053);
      g.tube([x, 2.71 + RISE, 1.592], [x, 2.71 + RISE, 1.6], 0.051, '#fff3c9', 12, 0.043);
      g.lit('work');
    }
    g.tube([0.79 * s, 1.57, 0.153], [0.867 * s, 2.735 + RISE, 0.143], 0.048, shell);
    g.tube([0.78 * s, 1.57, 0.377], [0.858 * s, 2.735 + RISE, 0.382], 0.018, iron);
    g.box([0.057, 0.032, 0.145], [s * 0.808, 1.86, 0.488], nickel);
    g.line(
      [
        [0.78 * s, 2.691 + RISE, 1.214],
        [1.146 * s, 2.66 + RISE, 1.02],
        [1.16 * s, 2.459, 1.02],
      ],
      0.022,
      iron
    );
    g.rolled([0.178, 0.303, 0.091], [1.16 * s, 2.38, 1.02], iron, 0.036);
    g.rolled([0.137, 0.256, 0.018], [1.16 * s, 2.38, 0.972], '#9cbbbd', 0.008);
    // A marker wraps the mirror back so the outboard corners still read
    // from the side when the machine turns away from the cut.
    g.rolled([0.154, 0.044, 0.048], [1.183 * s, 2.411, 1.052], saffron, 0.015);
    g.lit('amber');
  }
  if (artOn('finFields')) {
    // One wiper, parked along the sill under the driver's view.
    g.tube([0.3, 1.628, 1.2], [0.3, 1.632, 1.252], 0.017, iron);
    g.line(
      [
        [0.3, 1.63, 1.244],
        [0.05, 1.668, 1.256],
        [-0.2, 1.664, 1.25],
      ],
      0.0065,
      seam
    );
    g.beam([-0.5, 1.65, 1.216], [0.0, 1.652, 1.245], 0.011, seam);
  } else {
    // ART finFields: the wiper that stood across the glass goes when finFields is on for good
    g.line(
      [
        [0, 2.665 + RISE, 1.455],
        [0.24, 2.124, 1.359],
        [-0.035, 1.761, 1.284],
      ],
      0.013,
      seam
    );
    g.beam([-0.135, 1.642, 1.251], [0.464, 2.409, 1.411], 0.023, iron);
  }
  g.tube([-0.637, 2.86 + RISE, 0.543], [-0.637, 2.966 + RISE, 0.543], 0.117, iron, 12, 0.095);
  g.tube([-0.637, 2.966 + RISE, 0.543], [-0.637, 3.122 + RISE, 0.543], 0.096, '#f7870c', 12, 0.077);
  g.lit('amber');
  g.round([-0.637, 3.12 + RISE, 0.543], [0.084, 0.036, 0.084], '#ffd668');
  g.lit('amber');
  // Seat, padded headrest, console, steering column and wheel behind actual glazing.
  g.rolled([0.55, 0.22, 0.55], [0, 1.775 - SIT, 0.55], iron, 0.065);
  g.rolled([0.565, 0.659, 0.155], [0, 2.105 - SIT, 0.32], '#345153', 0.075);
  g.rolled([0.385, 0.194, 0.17], [0, 2.494 - SIT, 0.326], graphite, 0.075);
  g.rolled([1.26, 0.157, 0.235], [0, 1.714, 1.054], graphite, 0.055);
  const { wheel, radius, tilt } = COMBINE_STATION;
  g.tube([0, 1.717, 1.071], wheel, 0.042, iron);
  g.add(new THREE.TorusGeometry(radius, 0.019, 6, 22).rotateX(-tilt).translate(...wheel), iron);
  g.box([radius * 2, 0.032, 0.032], wheel, graphite);
  g.rolled([0.27, 0.206, 0.54], [0.505, 1.83, 0.648], iron, 0.053);
  g.tube([0.53, 1.884, 0.68], [0.545, 2.089, 0.716], 0.021, nickel);
  g.round([0.545, 2.089, 0.716], [0.039, 0.056, 0.039], saffron);
  g.rolled([0.259, 0.18, 0.075], [0.495, 2.042, 1.051], graphite, 0.018);
  g.rolled([0.196, 0.108, 0.012], [0.495, 2.051, 1.011], '#478a82', 0.005);
  g.lit('instrument');
  g.tube([0.495, 1.749, 1.059], [0.495, 1.97, 1.057], 0.024, iron);
}

function grainTank(g: Coachwork) {
  g.add(
    new THREE.CylinderGeometry(1.274, 0.942, 0.617, 4, 1, false, Math.PI / 4)
      .scale(1, 1, 0.904)
      .translate(0, 2.221, -0.864),
    oxblood
  );
  g.rolled([1.89, 0.095, 1.701], [0, 2.484, -0.864], shell, 0.028);
  // Open extensions with inward-facing liners. The four rails surround an
  // actual mouth: with the tank empty a vertical ray reaches the floor.
  for (const inside of [false, true]) {
    const walls = new THREE.CylinderGeometry(
      inside ? 1.47 : 1.512,
      inside ? 1.19 : 1.226,
      0.415,
      4,
      1,
      true,
      Math.PI / 4
    );
    const plate = walls
      .toNonIndexed()
      .scale(inside ? -1 : 1, 1, 0.863)
      .translate(0, 2.719, -0.864);
    walls.dispose();
    plate.computeVertexNormals();
    g.add(plate, inside ? oxblood : red);
  }
  g.box([1.76, 0.021, 1.54], [0, 2.533, -0.864], seam);
  for (const s of [-1, 1]) {
    g.rolled([2.173, 0.092, 0.08], [0, 2.928, -0.864 + s * 0.909], iron, 0.019);
    g.rolled([0.082, 0.092, 1.75], [1.046 * s, 2.928, -0.864], iron, 0.019);
  }
  // A diagonal bubble-up elevator discharges just above the high point.
  g.tube([0.81, 2.58, -1.31], [-0.012, 3.48, -1.045], 0.083, shell, 12);
  g.tube([0.062, 3.398, -1.069], [0.024, 3.44, -1.057], 0.097, iron, 12);
  g.rolled([0.302, 0.178, 0.21], [-0.07, 3.47, -1.02], red, 0.032);
  g.box([0.142, 0.07, 0.16], [-0.151, 3.367, -1.02], seam);
  // Compression rings, inspection cover and gearbox on the top of the auger.
  // The bands share its axis, including the shallow angle across the bin.
  const shaft = (t: number): Point => [0.81 - 0.822 * t, 2.58 + 0.9 * t, -1.31 + 0.265 * t];
  for (const t of [0.08, 0.56, 0.83]) {
    g.tube(shaft(t - 0.017), shaft(t + 0.017), 0.095, t < 0.5 ? graphite : oxblood, 12);
    g.tube(shaft(t - 0.008), shaft(t + 0.002), 0.096, nickel, 12);
  }
  g.tube(shaft(-0.044), shaft(0.061), 0.131, iron, 12, 0.108);
  g.rolled([0.202, 0.025, 0.143], [-0.079, 3.56, -1.02], oxblood, 0.01);
  g.box([0.112, 0.021, 0.021], [-0.083, 3.575, -1.02], nickel);
  for (const s of [-1, 1]) {
    const z = -1.02 + s * 0.1;
    g.tube([-0.109, 3.467, z], [-0.109, 3.467, z + s * 0.018], 0.078, oxblood, 12);
    g.tube([-0.109, 3.467, z + s * 0.016], [-0.109, 3.467, z + s * 0.034], 0.051, nickel, 10);
    g.tube([-0.109, 3.467, z + s * 0.029], [-0.109, 3.467, z + s * 0.042], 0.025, iron, 6);
  }
  for (const s of [-1, 1]) {
    for (const z of [-1.561, -1.024, -0.485, -0.153])
      g.beam([0.889 * s, 2.515, z], [1.086 * s, 2.91, z], 0.041, '#ea5b32');
    g.box([0.071, 0.078, 1.7], [0.925 * s, 2.48, -0.864], graphite);
    for (const z of [-1.49, -0.373])
      g.line(
        [
          [0.729 * s, 2.003, z],
          [0.918 * s, 2.447, z],
          [0.951 * s, 2.513, z],
        ],
        0.034,
        nickel
      );
  }
}

// The rectangular footprint meets the flared liner. The fall-cone blends
// into a smaller slide at the front rather than a dome with a flat seam.
export function makeGrainHeap() {
  const grain = new THREE.PlaneGeometry(2.06, 1.77, 31, 25).rotateX(-Math.PI / 2);
  const p = grain.getAttribute('position'),
    uv = grain.getAttribute('uv');
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 1.03,
      v = p.getZ(i) / 0.885;
    const base = 1 - Math.max(Math.abs(u), Math.abs(v));
    const ripple = Math.sin(13.7 * u + 4.1 * v) * Math.sin(12 * v - 2 * u);
    const feed = 1 - Math.hypot(u + 0.2, (v + 0.16) * 0.89);
    const slide = 0.74 - Math.hypot((u - 0.22) * 0.84, v - 0.24);
    const fall = Math.max(0.0, feed, slide);
    const jitter = Math.sin(i * 118.41 + Math.sin(i * 5) * 3.2);
    const slope = THREE.MathUtils.smoothstep(base, 0, 0.21);
    const h = (0.395 * fall + 0.025 * ripple + jitter * 0.011) * slope;
    p.setY(i, Math.max(0, h));
    // Twist the UVs down the slopes so a repeated seed cluster follows the heap.
    uv.setXY(i, uv.getX(i) * 2.35 + 0.08 * h, uv.getY(i) * 2.04 + 0.11 * h + 0.019 * ripple);
    const sun =
      (0.46 + 0.54 * THREE.MathUtils.smoothstep(base, 0, 0.26)) *
      (0.68 + 0.32 * THREE.MathUtils.smoothstep(Math.hypot(u - 0.55, v + 0.4), 0.07, 0.37)) *
      (1 + 0.14 * ripple + 0.21 * jitter);
    colours.set([sun, sun * (0.81 + 0.19 * fall), sun * (0.57 + 0.37 * fall)], i * 3);
  }
  grain.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  grain.computeVertexNormals();
  grain.computeBoundingSphere();
  return grain;
}
function thresher(g: Coachwork) {
  g.rolled([1.226, 0.77, 3.023], [0, 0.881, -0.555], iron, 0.083);
  g.panel(
    0,
    1.605,
    [
      [-2.284, 1.351],
      [-2.028, 0.994],
      [-0.499, 0.994],
      [-0.281, 1.478],
      [0.08, 1.544],
      [0.08, 1.91],
      [-1.946, 1.91],
      [-2.284, 1.709],
    ],
    oxblood,
    0.052
  );
  g.panel(
    0,
    1.722,
    [
      [-2.295, 1.324],
      [-2.095, 1.068],
      [-0.767, 1.066],
      [-0.419, 1.47],
      [0.092, 1.47],
      [0.092, 1.923],
      [-2.043, 1.923],
      [-2.293, 1.703],
    ],
    red,
    0.036
  );
  g.rolled([1.814, 0.102, 1.964], [0, 1.978, -1.029], shell, 0.032);
  for (const s of [-1, 1]) {
    const x = s * 0.917;
    g.panel(
      x,
      0.025,
      [
        [-2.244, 1.35],
        [-2.15, 1.236],
        [-0.7, 1.236],
        [-0.321, 1.616],
        [0.031, 1.616],
        [0.031, 1.757],
        [-0.377, 1.757],
        [-0.784, 1.35],
      ],
      shell
    );
    g.panel(
      x,
      0.022,
      [
        [-2.14, 1.209],
        [-2.106, 1.17],
        [-0.691, 1.17],
        [-0.331, 1.53],
        [-0.382, 1.53],
        [-0.709, 1.209],
      ],
      saffron
    );
    // Perforated rotary radiator screen and pressed concentric surrounds.
    const disc = (a: number, b: number, r: number, col: string) =>
      g.tube([s * a, 1.587, -1.642], [s * b, 1.587, -1.642], r, col, 30);
    disc(0.875, 0.945, 0.397, oxblood);
    disc(0.944, 0.972, 0.367, '#ec5734');
    disc(0.97, 0.992, 0.344, iron);
    disc(0.99, 1.007, 0.313, seam);
    for (let j = -8; j < 9; j++) {
      const h = j * 0.0335;
      g.box(
        [0.014, 0.012, 2 * Math.sqrt(0.298 ** 2 - h * h)],
        [1.014 * s, 1.587 + h, -1.642],
        graphite
      );
    }
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3;
      g.beam(
        [1.028 * s, 1.587, -1.642],
        [1.028 * s, 1.587 + 0.331 * Math.sin(a), -1.642 + 0.331 * Math.cos(a)],
        0.026,
        '#7f8377'
      );
    }
    disc(1.02, 1.064, 0.096, red);
    disc(1.062, 1.081, 0.052, shell);
    g.rolled([0.032, 0.34, 0.553], [s * 0.906, 1.682, -0.946], oxblood, 0.013);
    for (let i = 0; i < 6; i++) {
      const z = -1.154 + i * 0.083;
      g.panel(
        0.932 * s,
        0.025,
        [
          [z, 1.558],
          [z + 0.045, 1.558],
          [z + 0.101, 1.817],
          [z + 0.056, 1.817],
        ],
        iron
      );
      g.beam([s * 0.949, 1.558, z], [s * 0.949, 1.817, z + 0.056], 0.013, '#ee7651');
    }
    const badge = s * 0.945;
    g.beam([badge, 1.622, -0.4], [badge, 1.892, -0.4], 0.018, shell);
    for (let j = 0; j < 3; j++)
      for (const k of [-1, 1])
        g.beam(
          [badge, 1.661 + j * 0.067, -0.4],
          [badge, 1.732 + j * 0.067, -0.4 + 0.074 * k],
          0.029,
          saffron
        );
    // Folded rear mudguards, tail lights and the slatted chopper hood.
    g.panel(
      0.847 * s,
      0.363,
      [
        [-1.928, 0.811],
        [-1.681, 1.01],
        [-1.147, 1.01],
        [-0.887, 0.828],
        [-0.921, 0.79],
        [-1.17, 0.954],
        [-1.664, 0.954],
        [-1.9, 0.763],
      ],
      iron
    );
    g.rolled([0.201, 0.143, 0.08], [0.651 * s, 1.487, -2.339], iron, 0.022);
    g.rolled([0.159, 0.091, 0.049], [0.651 * s, 1.483, -2.38], '#ef4022', 0.018);
    g.lit('rear');
    g.box([0.044, 0.508, 0.124], [0.615 * s, 0.914, -2.089], graphite);
  }
  g.panel(
    0,
    1.236,
    [
      [-2.42, 0.912],
      [-2.043, 1.211],
      [-1.875, 1.211],
      [-1.875, 0.737],
      [-2.42, 0.708],
    ],
    iron,
    0.026
  );
  for (let j = -4; j <= 4; j++)
    g.beam([j * 0.127, 0.717, -2.402], [j * 0.152, 0.502, -2.563], 0.036, graphite);
  for (let j = 0; j < 6; j++)
    g.box([1.056, 0.027, 0.054], [0, 1.358 + j * 0.063, -2.334], graphite);
  // Air cleaner and a bent, sleeved exhaust.
  g.tube([0.692, 1.86, -1.906], [0.692, 2.657, -1.906], 0.113, graphite, 12);
  g.tube([0.692, 2.474, -1.906], [0.692, 3.047, -1.906], 0.066, seam, 12);
  g.tube([0.692, 3.018, -1.906], [0.692, 3.14, -2.087], 0.066, seam, 12);
  g.tube([0.337, 1.938, -1.889], [0.337, 2.388, -1.889], 0.135, iron, 12);
  g.tube([0.337, 2.361, -1.889], [0.337, 2.474, -1.889], 0.188, graphite, 16, 0.091);
  // Unloading auger parks on its saddle beyond the tail, above the screen.
  const pivot: Point = [-1.182, 2.38, -0.257],
    tip: Point = [-1.182, 2.489, -2.986];
  g.tube([-0.766, 1.45, -0.174], pivot, 0.143, red, 16);
  g.tube([-1.182, 2.423, -0.203], [-1.182, 2.199, -0.203], 0.176, oxblood, 16);
  g.tube(pivot, tip, 0.127, shell, 18);
  g.beam([-0.81, 1.917, -1.83], [-1.182, 2.414, -1.83], 0.066, iron);
  for (const z of [-0.37, -0.53, -1.83, -2.718, -2.934]) {
    const y = 2.38 - 0.04 * (z + 0.257);
    g.tube([-1.182, y, z], [-1.182, y, z - 0.047], 0.144, z === -1.83 ? iron : red, 16);
  }
  g.tube([-1.182, 2.49, -2.911], [-1.182, 2.35, -3.106], 0.139, iron, 16, 0.155);
  g.tube([-1.182, 2.38, -3.077], [-1.182, 2.076, -3.151], 0.153, graphite, 16, 0.192);
  g.tube([-1.182, 2.109, -3.142], [-1.182, 2.075, -3.15], 0.194, seam, 16);
  // A service platform with open treads, behind the front tyre.
  for (const s of [-1, 1]) {
    const X = 1.214 * s;
    g.rolled([0.484, 0.077, 1.452], [1.024 * s, 1.507, 0.33], graphite, 0.024);
    g.line(
      [
        [X, 1.509, -0.385],
        [X, 2.016, -0.385],
        [X, 2.125, -0.283],
        [X, 2.125, 0.89],
        [X, 2.009, 1.013],
        [X, 1.51, 1.013],
      ],
      0.023,
      saffron
    );
    g.line(
      [
        [X, 1.816, -0.384],
        [X, 1.816, 0.248],
        [X, 1.515, 0.248],
      ],
      0.017,
      saffron
    );
    g.tube([X, 1.515, 0.451], [X, 2.125, 0.451], 0.018, saffron);
    for (const z of [-0.373, 0.012])
      g.line(
        [
          [X, 1.514, z],
          [1.309 * s, 1.29, z],
          [1.345 * s, 0.372, z],
        ],
        0.029,
        graphite
      );
    for (let j = 0; j < 5; j++) {
      const y = 0.397 + j * 0.22;
      g.box([0.14, 0.048, 0.414], [1.334 * s, y, -0.18], iron);
      g.box([0.02, 0.037, 0.414], [1.402 * s, y, -0.18], nickel);
    }
  }
}

function platform(g: Coachwork) {
  g.panel(
    0,
    1.085,
    [
      [0.73, 0.586],
      [0.875, 1.055],
      [1.229, 0.608],
      [1.271, 0.323],
    ],
    oxblood,
    0.031
  );
  g.panel(
    0,
    2.893,
    [
      [1.181, 0.199],
      [1.17, 0.691],
      [1.25, 0.728],
      [1.34, 0.31],
      [1.998, 0.227],
      [1.998, 0.174],
    ],
    red
  );
  g.lit('wine');
  for (const s of [-1, 1]) {
    g.tube([s * 1.407, INTAKE.y, INTAKE.z], [s * 1.46, INTAKE.y, INTAKE.z], 0.138, seam, 16);
    const x = s * 1.488;
    g.panel(
      x,
      0.075,
      [
        [1.06, 0.378],
        [1.126, 0.731],
        [1.498, 0.68],
        [2.291, 0.171],
        [2.35, 0.124],
        [1.178, 0.198],
      ],
      red,
      0.014
    );
    // The swept cream inlay sits proud of the rolled cheek on its outside only.
    g.panel(
      x + s * 0.05,
      0.016,
      [
        [1.569, 0.545],
        [2.29, 0.169],
        [2.048, 0.183],
        [1.617, 0.404],
      ],
      shell
    );
    // Carry the platform on the feeder, between the two driving tyres.
    g.beam([s * 0.55, 0.658, 0.72], [s * 0.55, 0.465, 1.21], 0.099, iron);
    g.beam([x, 0.636, 1.141], [x, REEL_HEIGHT, REEL_Z], 0.077, iron);
    const pinY = (0.636 + REEL_HEIGHT) / 2,
      pinZ = (1.141 + REEL_Z) / 2;
    const arm = s * 1.575;
    // Outboard of the folded cheek, seated on two through-pins.
    for (const [y, z] of [
      [0.373, 1.234],
      [pinY, pinZ],
    ]) {
      g.tube([x, y, z], [s * 1.603, y, z], 0.047, iron, 12);
      g.tube([s * 1.599, y, z], [s * 1.609, y, z], 0.026, nickel, 6);
    }
    g.tube([arm, 0.373, 1.234], [arm, pinY, pinZ], 0.018, nickel);
    g.lit('chrome');
    g.tube([arm, 0.373, 1.234], [arm, (0.373 + pinY) / 2, (1.234 + pinZ) / 2], 0.031, oxblood);
  }
  for (let j = -19; j <= 19; j++) {
    g.add(
      new THREE.ConeGeometry(0.057, 0.204, 4, 1, false, Math.PI / 4)
        .scale(1, 1, 0.43)
        .rotateX(Math.PI / 2)
        .translate(j * 0.074, 0.205, 2.037),
      nickel
    );
    g.lit('chrome');
  }
}

export function makeCombine() {
  const body = new Coachwork(),
    windows = new PlotGeometry();
  cab(body, windows);
  grainTank(body);
  thresher(body);
  platform(body);
  return { body: body.enamel(), glass: windows.finish() };
}

// The two flights are continuous folded strips. For a positive rotation
// around X, a ridge at a fixed clock angle travels inwards on both halves.
export function intakeDrum() {
  const g = new Coachwork();
  g.tube([-1.461, 0, 0], [1.461, 0, 0], 0.118, graphite, 20);
  for (const s of [-1, 1]) {
    const flight = new THREE.BoxGeometry(0.018, 0.064, 1, 1, 1, 48);
    const p = flight.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = p.getZ(i) + 0.5;
      const phase = 4.25 * Math.PI * t;
      const r = 0.14 + p.getY(i);
      p.setXYZ(i, s * (0.168 + 1.19 * t) + p.getX(i), r * Math.cos(phase), r * Math.sin(phase));
    }
    flight.computeVertexNormals();
    g.add(flight, nickel);
    g.lit('chrome');
  }
  for (let i = 0; i < 3; i++) {
    g.add(
      new THREE.BoxGeometry(0.25, 0.054, 0.036)
        .translate(0, 0.13, 0)
        .rotateX(i * ((2 * Math.PI) / 3)),
      shell
    );
  }
  return g.enamel();
}

export function pickup() {
  const g = new Coachwork();
  g.tube([-1.59, 0, 0], [1.59, 0, 0], 0.071, iron, 14);
  for (const s of [-1, 1]) {
    g.tube([1.516 * s, 0, 0], [1.589 * s, 0, 0], 0.114, red, 14);
    g.tube([1.59 * s, 0, 0], [1.609 * s, 0, 0], 0.068, shell, 10);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      b = a + Math.PI / 3;
    const y = 0.399 * Math.cos(a),
      z = 0.399 * Math.sin(a);
    for (const x of [-1.398, 0, 1.398]) {
      g.beam([x, 0, 0], [x, y, z], 0.044, x === 0 ? graphite : red);
      g.beam([x, y, z], [x, 0.399 * Math.cos(b), 0.399 * Math.sin(b)], 0.032, iron);
    }
    g.tube([-1.427, y, z], [1.427, y, z], 0.028, iron, 8);
    g.lit('rake');
    for (let j = -10; j <= 10; j++) {
      g.add(
        new THREE.BoxGeometry(0.012, 0.164, 0.018).translate(j * 0.131, 0.474, -0.026).rotateX(a),
        nickel
      );
      g.lit('chrome');
    }
  }
  return g.enamel();
}
