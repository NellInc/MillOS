/**
 * THE BUILDER'S SKIP on the west apron (art step endYard): raked ends, pressed ribs, a rolled
 * rim worn to bright metal, the round pins the lorry's chains take, rust running down from
 * them, the hire firm's name and number, and what the mill threw in it: broken pallets, burst
 * sacks and strapping. It was a plain green box.
 *
 * Local metres: floor on y 0, long side along x. Its parts carry position, normal and colour.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wearHash } from '../props/wornPaint';
import { MILL_SIGN_GLYPHS } from './millSignGlyphs';
import { lettering } from './truckWashBody';

const PAINT = new THREE.Color('#3f6a4a');
const RUST = new THREE.Color('#7a4526');
const BARE = new THREE.Color('#a9a79d');
const DEEP = '#33563c';
const PIN = '#7f827c';
const LETTER = '#e6dcbf';
const TIMBER = ['#8f7a58', '#a18a63', '#7d6b4e', '#b39a6e'];

/** Pins stand here along the side, and rust runs from under each. */
const PINS = [-1.02, 1.02] as const;

export function builderSkip(length: number, width: number): THREE.BufferGeometry[] {
  const g = new PlotGeometry();
  const height = 1.34;
  const [top, foot] = [length / 2, length / 2 - 0.62];
  const half = width / 2;
  const low = 0.1;
  const reach = (y: number) => foot + ((top - foot) * (y - low)) / (height - low);
  const c = new THREE.Color();
  /** Paint at a place on a panel: bare along the rim, streaked under it, dirty at the foot. */
  const paint = (along: number, y: number, side: number) => {
    const t = (y - low) / (height - low);
    const r = wearHash(Math.round(along * 7), Math.round(y * 9), side);
    c.copy(PAINT).multiplyScalar(0.82 + 0.2 * r + 0.12 * t);
    const column = wearHash(Math.round(along * 5), 3.1, side + 0.4);
    const run = column > 0.62 ? (column - 0.62) * 2.2 * (0.35 + 0.65 * t) : 0;
    const under =
      Math.max(...PINS.map((x) => 1 - Math.abs(along - x) / 0.14)) * (t < 0.62 ? 0.8 : 0);
    c.lerp(RUST, Math.min(0.85, Math.max(run, under, 0.5 * (1 - t) ** 3)));
    return t > 0.9 && r > 0.45 ? c.lerp(BARE, 0.5 * r) : c;
  };
  const panel = (part: THREE.BufferGeometry, side: number, inside: boolean) => {
    g.add(part, '#ffffff');
    const at = part.getAttribute('position');
    const colour = part.getAttribute('color');
    for (let i = 0; i < at.count; i += 1) {
      paint(Math.abs(side) === 1 ? at.getX(i) : at.getZ(i), at.getY(i), side);
      if (inside) c.lerp(RUST, 0.45).multiplyScalar(0.55 + 0.3 * at.getY(i));
      colour.setXYZ(i, c.r, c.g, c.b);
    }
  };
  /** A side, cut to the raked ends; `dent` lets the sheet belly between its ribs. */
  const sideSheet = (side: 1 | -1, off: number, dent: number) => {
    const sheet = new THREE.PlaneGeometry(2, height - low, off ? 8 : 18, off ? 3 : 5);
    const at = sheet.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const y = at.getY(i) + (height + low) / 2;
      const x = at.getX(i) * reach(y);
      const t = (y - low) / (height - low);
      const belly =
        dent * Math.sin(Math.PI * t) * (0.4 + wearHash(Math.round(x * 3), Math.round(y * 4), side));
      at.setXYZ(i, x * side, y, half - off + belly);
    }
    sheet.computeVertexNormals();
    return side > 0 ? sheet : sheet.rotateY(Math.PI);
  };
  const endSheet = (end: 1 | -1, off: number) => {
    const long = Math.hypot(top - foot, height - low);
    const sheet = new THREE.PlaneGeometry(width - 0.02, long, off ? 4 : 7, off ? 3 : 5);
    const at = sheet.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const t = at.getY(i) / long + 0.5;
      const y = low + (height - low) * t;
      at.setXYZ(i, reach(y) - off, y, -at.getX(i));
    }
    sheet.computeVertexNormals();
    return end > 0 ? sheet : sheet.rotateY(Math.PI);
  };
  for (const side of [1, -1] as const) {
    panel(sideSheet(side, 0, 0.022), side, false);
    panel(sideSheet(side, 0.03, 0.022), side, true);
    panel(endSheet(side, 0), side * 2, false);
    panel(endSheet(side, 0.035), side * 2, true);
  }
  // Pressed ribs up the sides, following the rake outwards, and one along the ends' middles.
  for (const side of [1, -1] as const) {
    for (const x of [-1.38, -0.69, 0, 0.69, 1.38]) {
      const lean = Math.abs(x) > 1 ? 0.24 * Math.sign(x) : 0;
      const [a, b] = [x - lean / 2, x + lean];
      g.beam(
        [a, low + 0.06, side * (half + 0.018)],
        [b, height - 0.1, side * (half + 0.018)],
        0.072,
        DEEP
      );
    }
    g.box([2 * foot + 0.1, 0.1, 0.05], [0, low + 0.03, side * (half + 0.012)], DEEP);
    for (const z of [-0.45, 0.45])
      g.beam(
        [side * (reach(0.2) + 0.015), 0.2, z],
        [side * (reach(1.22) + 0.015), 1.22, z],
        0.07,
        DEEP
      );
    // The plate a chain's pin is welded to, the pin and its collar.
    for (const x of PINS) {
      g.box([0.3, 0.3, 0.02], [x, 0.86, side * (half + 0.045)], DEEP);
      for (const [r, deep, colour] of [
        [0.075, 0.05, DEEP],
        [0.043, 0.17, PIN],
        [0.062, 0.022, PIN],
      ] as const)
        g.add(
          new THREE.CylinderGeometry(r, r, deep, 10)
            .rotateX(Math.PI / 2)
            .translate(x, 0.86, side * (half + 0.055 + (r === 0.062 ? 0.165 : deep / 2))),
          colour
        );
    }
    // The firm that hires it out.
    for (const letter of lettering('HOLLOWAY', 0.17, 0.93, 90, 26, MILL_SIGN_GLYPHS))
      g.add(letter.rotateY(side > 0 ? 0 : Math.PI).translate(0, 0, side * (half + 0.071)), LETTER);
    for (const letter of lettering('SKIP HIRE · 27', 0.105, 0.68, 90, 22, MILL_SIGN_GLYPHS))
      g.add(letter.rotateY(side > 0 ? 0 : Math.PI).translate(0, 0, side * (half + 0.071)), LETTER);
    g.box([1.42, 0.48, 0.014], [0, 0.82, side * (half + 0.06)], '#345c40');
  }
  // The rim: a rolled tube, bright where a digger's bucket has rested.
  const rim = (
    long: number,
    place: (part: THREE.BufferGeometry) => THREE.BufferGeometry,
    seed: number
  ) => {
    const tube = place(new THREE.CylinderGeometry(0.042, 0.042, long, 6, 9).rotateZ(Math.PI / 2));
    g.add(tube, DEEP);
    const colour = tube.getAttribute('color');
    const at = tube.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const r = wearHash(Math.round((at.getX(i) + at.getZ(i)) * 6), seed, 1.7);
      if (r < 0.42) continue;
      c.set(DEEP).lerp(r > 0.86 ? RUST : BARE, 0.35 + 0.6 * (r - 0.42));
      colour.setXYZ(i, c.r, c.g, c.b);
    }
  };
  for (const side of [1, -1]) {
    rim(2 * top + 0.06, (part) => part.translate(0, height, side * half), side + 4);
    rim(width, (part) => part.rotateY(Math.PI / 2).translate(side * top, height, 0), side + 9);
  }
  g.box([2 * foot, 0.05, width - 0.06], [0, low, 0], '#4a3a29');
  for (const z of [-0.62, 0.62]) g.box([2 * foot - 0.1, 0.09, 0.12], [0, 0.05, z], DEEP);

  // ---- What is in it: a heap of sweepings, and on it the broken things. ----
  const heap = new THREE.PlaneGeometry(2 * reach(0.84) - 0.1, width - 0.09, 12, 6).rotateX(
    -Math.PI / 2
  );
  const lie = (x: number, z: number) => {
    const edge = Math.min(1, (top - Math.abs(x)) / 0.8) * Math.min(1, (half - Math.abs(z)) / 0.4);
    return (
      0.86 +
      0.32 * Math.max(0, edge) * (0.55 + 0.45 * Math.sin(x * 1.7 + 0.6)) +
      0.1 * wearHash(Math.round(x * 4), Math.round(z * 5), 2.2)
    );
  };
  const at = heap.getAttribute('position');
  for (let i = 0; i < at.count; i += 1) at.setY(i, lie(at.getX(i), at.getZ(i)));
  heap.computeVertexNormals();
  g.add(heap, '#ffffff');
  const dust = heap.getAttribute('color');
  for (let i = 0; i < dust.count; i += 1) {
    c.set(['#8b7b62', '#6f614e', '#a4957a', '#5f5445'][Math.floor(wearHash(i, 2.7, 5) * 4)]);
    dust.setXYZ(i, c.r, c.g, c.b);
  }
  const drop = (
    part: THREE.BufferGeometry,
    x: number,
    z: number,
    up: number,
    turn: readonly [number, number, number],
    colour: string
  ) =>
    g.add(
      part
        .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)))
        .translate(x, lie(x, z) + up, z),
      colour
    );
  // Two broken pallets: boards still on their blocks, one end stove in.
  for (const [x, z, turn, count] of [
    [-0.72, 0.08, [0.16, 0.5, 0.34], 5],
    [0.92, -0.2, [-0.3, -0.35, -0.2], 4],
  ] as const) {
    const pallet = new PlotGeometry();
    for (let i = 0; i < count; i += 1)
      pallet.box(
        [i === 1 ? 0.62 : 1.16, 0.022, 0.12],
        [i === 1 ? -0.26 : 0, 0.13, -0.44 + i * 0.2],
        TIMBER[i % 4]
      );
    for (const px of [-0.5, 0, 0.5]) {
      pallet.box([0.1, 0.022, 0.95], [px, 0.108, 0], TIMBER[2]);
      for (const pz of [-0.42, 0, 0.42]) pallet.box([0.1, 0.09, 0.1], [px, 0.052, pz], TIMBER[0]);
    }
    g.parts.push(
      pallet
        .finish()
        .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)))
        .translate(x, lie(x, z) + 0.05, z)
    );
  }
  // Loose boards, some over the rim.
  for (const [i, [x, z, yaw, tip, long]] of (
    [
      [0.2, 0.5, 0.25, 0.16, 1.5],
      [0.35, -0.55, -0.12, -0.1, 1.2],
      [-1.2, -0.45, 0.9, 0.42, 1.25],
      [1.35, 0.42, -0.7, 0.5, 1.1],
      [-0.1, -0.1, 1.2, 0.24, 1.3],
    ] as const
  ).entries())
    drop(
      new THREE.BoxGeometry(long, 0.024, 0.11),
      x,
      z,
      0.13,
      [0.1 * (i - 2), yaw, tip],
      TIMBER[i % 4]
    );
  // Burst sacks, and the bands off a hundred pallets.
  for (const [x, z, yaw, tone] of [
    [-0.05, 0.42, 0.4, '#d9cdb2'],
    [0.5, 0.18, -0.7, '#cbbd9d'],
    [-1.28, 0.4, 1.1, '#e0d7c0'],
    [1.42, -0.46, 0.2, '#c5a676'],
  ] as const) {
    const sack = new PlotGeometry();
    sack.rolled([0.62, 0.13, 0.4], [0, 0, 0], tone, 0.055, 0.3);
    g.parts.push(
      sack
        .finish()
        .rotateZ(0.12)
        .rotateY(yaw)
        .translate(x, lie(x, z) + 0.06, z)
    );
  }
  for (const [i, x] of [-0.5, 0.15, 0.7, 1.1].entries())
    drop(
      new THREE.TorusGeometry(0.17 + 0.03 * i, 0.007, 3, 12, 4.6),
      x,
      i % 2 ? 0.3 : -0.35,
      0.09,
      [1.25 + 0.2 * i, i, 0.4 * i],
      i % 2 ? '#d8a62c' : '#3a6fa0'
    );
  return g.parts;
}
