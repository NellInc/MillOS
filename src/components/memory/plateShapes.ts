/**
 * Where a machine was mended (art entry B25): a riveted plate on a mill's back door,
 * a packer's side, a bolted sleeve round a feed pipe, each in paint that
 * was never quite matched. All of them are one shape in the hall's own metres.
 */
import * as THREE from 'three';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { PALLET_LINE, RING, RING_PACKER_ID } from '../../constants/palletLineLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** Marks one machine carries: a fourth repair would lie on top of the first. */
export const MOST_PLATES = 3;

interface Mend {
  /** From the machine's floor anchor, metres. */
  readonly at: readonly [number, number, number];
  /** Which way a flat plate looks, turned about y; 0 is +z. */
  readonly turn?: number;
  /** Width and height; a sleeve is as wide as its pipe. */
  readonly size: readonly [number, number];
  /** The pipe's radius, for a sleeve. */
  readonly pipe?: number;
}

const { column, offsets, casing } = MILL_BANK;
/** The face of the service doors along a bank's back (`createMillStandGeometry`). */
const BACK_DOOR = casing.back - 0.012;
const SPOTS: Readonly<Record<string, readonly Mend[]>> = {
  // Over the louvres of two back doors, then round the steel of a feed pipe.
  rm: MILL_BANKS_ON
    ? [
        { at: [offsets[2] - 0.6, 1.23, BACK_DOOR], turn: Math.PI, size: [0.42, 0.2] },
        { at: [offsets[1] + 0.6, 1.23, BACK_DOOR], turn: Math.PI, size: [0.34, 0.2] },
        { at: [offsets[2], column.bottom + 0.42, 0], size: [0, 0.36], pipe: column.radius },
      ]
    : [],
  // On the bone covers, under the louvres, at the height of a hand.
  packer: [
    { at: [1.171, 1.57, -0.26], turn: Math.PI / 2, size: [0.4, 0.2] },
    { at: [-1.171, 1.57, -0.3], turn: -Math.PI / 2, size: [0.34, 0.2] },
    { at: [1.171, 2.22, -0.2], turn: Math.PI / 2, size: [0.3, 0.1] },
  ],
  // None on a sifter: it hangs on canes and sways, and a plate would stay behind.
};
/** The turning packer's covers stand higher (`createRingHousingGeometry`): on its doors, then under the louvres. */
const cover = RING.halfX + 0.012;
const RING_PACKER: readonly Mend[] = [
  { at: [cover, 2.27, 0.52], turn: Math.PI / 2, size: [0.36, 0.2] },
  { at: [-cover, 2.27, 0.52], turn: -Math.PI / 2, size: [0.34, 0.2] },
  { at: [cover, 2.27, -0.44], turn: Math.PI / 2, size: [0.34, 0.16] },
];

/** The places on a machine that can carry a mark, by its id. */
export const mendsOf = (id: string): readonly Mend[] =>
  PALLET_LINE && id === RING_PACKER_ID ? RING_PACKER : (SPOTS[id.split('-')[0]] ?? []);

/** Red lead under everything; then a green and a grey that were near enough on the day. */
const PAINTS = ['#7d4030', '#3f7f6d', '#5f6f73'] as const;
const RIM = '#23302f';
const BOLT = '#a9b0ac';

const hash = (n: number) => {
  const s = Math.sin(n * 61.3 + 4.7) * 9871.13;
  return s - Math.floor(s);
};

/** A flat plate facing +z, its back at z 0, with rivets round its edge. */
function plate([w, h]: readonly [number, number], paint: string, seed: number) {
  const g = new PlotGeometry();
  g.box([w + 0.012, h + 0.012, 0.003], [0, 0, 0.0015], RIM);
  g.rolled([w, h, 0.007], [0, 0, 0.0055], paint, 0.003, 0.02);
  const gap = 0.075;
  const across = Math.max(2, Math.round((w - 0.04) / gap)),
    up = Math.max(1, Math.round((h - 0.04) / gap));
  const rivet = (x: number, y: number) =>
    g.add(
      new THREE.SphereGeometry(0.0085, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)
        .rotateX(Math.PI / 2)
        .scale(1, 1, 0.7)
        .translate(x, y, 0.009),
      paint
    );
  for (let i = 0; i <= across; i++)
    for (const s of [-1, 1]) rivet((i / across - 0.5) * (w - 0.04), s * (h / 2 - 0.02));
  for (let i = 1; i < up; i++)
    for (const s of [-1, 1]) rivet(s * (w / 2 - 0.02), (i / up - 0.5) * (h - 0.04));
  // Nobody hangs a patch quite straight.
  return g.finish().rotateZ((hash(seed) - 0.5) * 0.05);
}

/** A sleeve about y: sheet bent round the pipe, its seam to the front, two clamps over it. */
function sleeve(radius: number, height: number, paint: string) {
  const g = new PlotGeometry();
  const r = radius + 0.012;
  const band = (y: number, h: number, out: number, colour: string) =>
    g.add(new THREE.CylinderGeometry(out, out, h, 24, 1, true).translate(0, y, 0), colour);
  band(0, height, r, paint);
  for (const s of [-1, 1]) {
    // The sheet's own edge, and a clamp near each end with its two ears and a bolt.
    g.add(
      new THREE.RingGeometry(radius, r, 24)
        .rotateX(-s * (Math.PI / 2))
        .translate(0, (s * height) / 2, 0),
      RIM
    );
    const y = s * (height / 2 - 0.07);
    band(y, 0.05, r + 0.009, BOLT);
    for (const e of [-1, 1])
      g.add(
        new THREE.RingGeometry(r, r + 0.009, 24)
          .rotateX(-e * (Math.PI / 2))
          .translate(0, y + e * 0.025, 0),
        BOLT
      );
    for (const e of [-1, 1]) g.box([0.012, 0.05, 0.06], [e * 0.016, y, r + 0.034], BOLT);
    g.add(
      new THREE.CylinderGeometry(0.009, 0.009, 0.085, 6)
        .rotateZ(Math.PI / 2)
        .translate(0, y, r + 0.044),
      '#6f7775'
    );
    for (const e of [-1, 1])
      g.add(
        new THREE.CylinderGeometry(0.016, 0.016, 0.014, 6)
          .rotateZ(Math.PI / 2)
          .translate(e * 0.031, y, r + 0.044),
        '#6f7775'
      );
  }
  g.box([0.012, height - 0.004, 0.006], [0, 0, r + 0.002], RIM);
  return g.finish().rotateY((hash(height * 31) - 0.5) * 0.9);
}

export interface MendedMachine {
  readonly id: string;
  readonly position: readonly [number, number, number];
  readonly times: number;
}

/** Every mark in the hall, or null when nothing was ever mended. */
export function buildMendedPlates(machines: readonly MendedMachine[]): THREE.BufferGeometry | null {
  const all = new PlotGeometry();
  for (const { id, position, times } of machines) {
    const seed = [...id].reduce((n, c) => n * 7 + c.charCodeAt(0), 0) % 997;
    mendsOf(id)
      .slice(0, Math.min(times, MOST_PLATES))
      .forEach((mend, i) => {
        const paint = PAINTS[(seed + i) % PAINTS.length];
        const part = mend.pipe
          ? sleeve(mend.pipe, mend.size[1], paint)
          : plate(mend.size, paint, seed + i).rotateY(mend.turn ?? 0);
        all.parts.push(
          part.translate(
            position[0] + mend.at[0],
            position[1] + mend.at[1],
            position[2] + mend.at[2]
          )
        );
      });
  }
  return all.parts.length > 0 ? all.finish() : null;
}
