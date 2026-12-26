/**
 * What a cardboard press stands in (finPaving): a cast pad, two bollards that keep
 * a fork's mast off its door, and a wire cage of boxes folded flat and waiting to go in.
 * In the baler's own frame (`yardCompactorCraft.ts`), its ground at y 0, so the pad
 * lies below and the machine is lifted by `BALER_PAD_HEIGHT`.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const BALER_PAD_HEIGHT = 0.1;
/** The pad's edges in the baler's frame; its door looks along +z. */
export const BALER_PAD = { minX: -3.85, maxX: 1.95, minZ: -1.3, maxZ: 2.35 } as const;

type Folded = (
  g: PlotGeometry,
  size: readonly [number, number],
  colour: string,
  seed: number,
  place: (part: THREE.BufferGeometry) => THREE.BufferGeometry
) => void;

const CAGE = { x: -3.2, z: -0.12, width: 0.94, depth: 1.5, height: 1.3 } as const;

export function addBalerPad(g: PlotGeometry, folded: Folded): void {
  const { minX, maxX, minZ, maxZ } = BALER_PAD;
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  // The ground is 2 cm below the yard's zero; the pad's foot goes well into it.
  g.box([maxX - minX, 0.16, maxZ - minZ], [cx, -0.092, cz], '#918d84');
  g.box([maxX - minX - 0.05, 0.012, maxZ - minZ - 0.05], [cx, -0.006, cz], '#a29e95');

  for (const x of [-1.62, 1.72]) {
    g.box([0.24, 0.016, 0.24], [x, 0.008, 2.1], '#3a3f41');
    g.add(new THREE.CylinderGeometry(0.076, 0.076, 1, 14).translate(x, 0.51, 2.1), '#c99a2a');
    g.add(
      new THREE.SphereGeometry(0.076, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.5, 1)
        .translate(x, 1.01, 2.1),
      '#c99a2a'
    );
    for (const y of [0.42, 0.78])
      g.add(new THREE.CylinderGeometry(0.0775, 0.0775, 0.12, 14).translate(x, y, 2.1), '#252b2d');
  }

  // The cage: open at the top and towards the door, on four feet.
  const { x, z, width, depth, height } = CAGE;
  const galv = '#929b9d';
  const foot = 0.12;
  const bar = 0.011;
  const [left, right] = [x - width / 2, x + width / 2];
  const [back, front] = [z - depth / 2, z + depth / 2];
  for (const px of [left, right])
    for (const pz of [back, front]) g.box([0.04, height, 0.04], [px, height / 2, pz], galv);
  for (const y of [foot, height - 0.02]) {
    for (const px of [left, right]) g.box([0.03, 0.03, depth], [px, y, z], galv);
    g.box([width, 0.03, 0.03], [x, y, back], galv);
  }
  g.box([width, 0.03, 0.03], [x, foot, front], galv);
  g.box([width, 0.012, depth], [x, foot + 0.02, z], '#767f81');
  const up = height - foot;
  for (let i = 1; i < 9; i += 1) {
    const pz = back + (depth * i) / 9;
    for (const px of [left, right]) g.box([bar, up, bar], [px, foot + up / 2, pz], galv);
  }
  for (let i = 1; i < 6; i += 1)
    g.box([bar, up, bar], [left + (width * i) / 6, foot + up / 2, back], galv);
  for (let i = 1; i < 5; i += 1) {
    const y = foot + (up * i) / 5;
    for (const px of [left, right]) g.box([bar, bar, depth], [px, y, z], galv);
    g.box([width, bar, bar], [x, y, back], galv);
  }

  // Boxes folded flat and stood on edge in it, none quite straight.
  const board = ['#b48a5a', '#a87d4e', '#bd9566', '#9d7348'];
  for (let i = 0; i < 9; i += 1) {
    const lean = Math.sin(i * 7.3);
    const long = 1 + 0.32 * Math.abs(Math.sin(i * 3.1));
    const tall = 0.86 + 0.42 * Math.abs(Math.sin(i * 5.7 + 1));
    folded(g, [long, tall], board[i % board.length], i + 31, (part) =>
      part
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI / 2)
        .rotateZ(0.05 + lean * 0.035)
        .translate(left + 0.13 + i * 0.082, foot + 0.03 + tall / 2, z + lean * 0.06)
    );
  }
}
