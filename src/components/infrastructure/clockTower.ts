/**
 * WHAT THE CLOCK TOWER STANDS ON, AND ITS LOUVRES (art entry finYard).
 *
 * The tower rested on the rim of the glass arch over the dock, and its tall side
 * windows were sheets of lamp glass. Two brick piers now come down either side of the
 * dock's sign to stone corbels on the dock's own wall, and slatted louvres stand in the
 * windows, dark between the slats, as a bell chamber has them.
 *
 * In the frontage's own frame: x along the wall, y up, z out from the wall line.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { HALL_TRIM } from './hallMasonry';

const { stone, ashlar } = HALL_TRIM;
const DARK = '#0b1214';
const SLATS = ['#55665f', '#4e5e58', '#5a6b63'];

/** One window of the tower's side: a black room, slats that throw the rain out, a post up the middle. */
export function towerLouvre(t: PlotGeometry, side: number, cy: number, z: number): void {
  const half = 0.797;
  const foot = cy - 2.07;
  const spring = cy + 2.023;
  const at = side * 4.436;
  t.box([0.02, spring - foot, 2 * half], [at, (spring + foot) / 2, z], DARK);
  t.add(
    new THREE.CircleGeometry(half, 16, 0, Math.PI)
      .rotateY((side * Math.PI) / 2)
      .translate(side * 4.452, spring, z),
    DARK
  );
  const pitch = 0.335;
  for (let i = 0, y = foot + 0.2; y < spring + half - 0.12; i++, y += pitch) {
    // Up in the arch a slat is as long as the arch is wide where its upper edge is.
    const over = y + 0.1 - spring;
    const wide = 2 * (over > 0 ? Math.sqrt(Math.max(0, half * half - over * over)) : half) - 0.03;
    if (wide < 0.3) break;
    t.add(
      new THREE.BoxGeometry(0.034, 0.235, wide).rotateZ(side * 0.62).translate(side * 4.528, y, z),
      SLATS[(i * 2 + Math.round(z)) % 3 === 0 ? 0 : i % 3]
    );
  }
  t.box([0.05, 4.7, 0.075], [side * 4.62, cy + 0.2, z], '#46554f');
}

/** The dock's own wall ends at 14.08 m under a steel beam and a stone band; the cornice starts at 20.41 m. */
export const TOWER_PIER = {
  x: 4.3,
  width: 1.2,
  foot: 14.96,
  top: 20.42,
  back: 0.2,
  face: 1.17,
} as const;

/** The two piers. Returns their brick, which no cornice lamp shines on. */
export function towerPiers(b: PlotGeometry, t: PlotGeometry): THREE.BufferGeometry[] {
  const { x, width, foot, top, back, face } = TOWER_PIER;
  const deep = face - back;
  const mid = (face + back) / 2;
  const bricks: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const at = s * x;
    b.box([width, top - foot, deep], [at, (top + foot) / 2, mid], '#f4e5dc');
    bricks.push(b.parts[b.parts.length - 1]);
    // Two courses of stone at the foot, a band where the arch passes behind, a cap in three steps.
    t.box([width + 0.26, 0.3, deep + 0.13], [at, foot + 0.15, mid + 0.065], stone);
    t.box([width + 0.13, 0.14, deep + 0.065], [at, foot + 0.37, mid + 0.033], ashlar);
    t.box([width + 0.13, 0.14, deep + 0.065], [at, top - 0.62, mid + 0.033], ashlar);
    t.box([width + 0.22, 0.17, deep + 0.11], [at, top - 0.38, mid + 0.055], stone);
    t.box([width + 0.36, 0.22, deep + 0.2], [at, top - 0.19, mid + 0.1], stone);
    // Corbels take it back to the dock's wall under the steel beam, above the dock's clear 14 m.
    for (const dx of [-0.36, 0.36]) {
      t.box([0.36, 0.17, 0.98], [at + dx, 14.24, 0.66], stone);
      t.box([0.32, 0.14, 0.7], [at + dx, 14.09, 0.52], ashlar);
    }
  }
  return bricks;
}
