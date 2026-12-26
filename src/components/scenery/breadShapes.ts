/**
 * Bread for the Meadow bakery (art entries F7 and F10): the counter's own loaf, whose cuts are
 * opened in the crust itself, and its relations. A shape is a ball that has been pulled into a
 * loaf; its colour goes from a pale foot over a brown shoulder to a golden crown, darker the
 * longer it was baked, with flour where the baker dusted it.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { chance } from '../village/square/houseMesh';

export type Bread = 'bloomer' | 'cob' | 'tin' | 'cottage' | 'baguette' | 'bun' | 'plait';

interface Lie {
  /** Radians: turned on its board, and tipped up at its far end. */
  readonly turn?: number;
  readonly tip?: number;
  readonly size?: number;
  /** 0 pale, 1 well baked. */
  readonly bake?: number;
  /** Any whole number, for its own small differences. */
  readonly seed?: number;
}

/** Half width, height and half length, corners round and along, and how much flour. */
const SHAPE: Record<
  Exclude<Bread, 'cottage' | 'plait'>,
  { half: number; high: number; long: number; around: number; along: number; flour: number }
> = {
  bloomer: { half: 0.082, high: 0.112, long: 0.158, around: 12, along: 14, flour: 0.25 },
  cob: { half: 0.105, high: 0.108, long: 0.105, around: 14, along: 10, flour: 0.55 },
  tin: { half: 0.062, high: 0.15, long: 0.112, around: 12, along: 10, flour: 0.05 },
  baguette: { half: 0.034, high: 0.054, long: 0.25, around: 7, along: 18, flour: 0.2 },
  bun: { half: 0.047, high: 0.052, long: 0.047, around: 8, along: 6, flour: 0.35 },
};

const pale = new THREE.Color('#d99a4e'),
  brown = new THREE.Color('#8f4a1c'),
  crumb = new THREE.Color('#f7d79c'),
  dust = new THREE.Color('#fff0d0');
const c = new THREE.Color();

/** Whether a cut runs here: `u` across, `w` along, both -1 to 1 on the crown. */
function cut(kind: Bread, u: number, w: number) {
  if (kind === 'bloomer')
    return Math.abs(w) < 0.82 && Math.abs(Math.sin(2 * Math.PI * w + 1.1 * u)) < 0.2;
  if (kind === 'baguette')
    return Math.abs(w) < 0.9 && Math.abs(Math.sin(2.5 * Math.PI * w + 0.8 * u)) < 0.3;
  if (kind === 'cob') return Math.min(Math.abs(u), Math.abs(w)) < 0.1 && Math.hypot(u, w) < 0.72;
  if (kind === 'tin') return Math.abs(u) < 0.14 && Math.abs(w) < 0.74;
  return false;
}

/** One loaf on `at`, the middle of its underside. */
export function bread(
  b: PlotGeometry,
  kind: Bread,
  at: readonly [number, number, number],
  { turn = 0, tip = 0, size = 1, bake = 0.5, seed = 0 }: Lie = {}
) {
  const place = new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-tip, turn, 0, 'YXZ')),
    new THREE.Vector3(size, size, size)
  );
  if (kind === 'cottage') {
    // A small one sits on a large one, pressed in with a thumb.
    dough(b, 'cob', place, bake, seed, 1, 0.92);
    dough(
      b,
      'cob',
      place.clone().multiply(new THREE.Matrix4().makeTranslation(0.004, 0.085, 0)),
      bake * 0.8,
      seed + 1,
      0.62,
      0.7
    );
    return;
  }
  if (kind === 'plait') {
    for (let i = 0; i < 6; i++) {
      const w = (i - 2.5) / 3;
      const side = i % 2 ? 1 : -1;
      const strand = new THREE.Matrix4()
        .makeRotationY(side * 0.75)
        .setPosition(side * 0.02 * (1 - w * w), 0.004 * i * side, w * 0.15);
      dough(
        b,
        'bun',
        place.clone().multiply(strand),
        bake + 0.15,
        seed + i,
        0.98 - 0.35 * w * w,
        1.15,
        1.5
      );
    }
    return;
  }
  dough(b, kind, place, bake, seed, 1, 1);
}

function dough(
  b: PlotGeometry,
  kind: keyof typeof SHAPE,
  place: THREE.Matrix4,
  bake: number,
  seed: number,
  wide: number,
  tall: number,
  stretch = 1
) {
  const { half, high, long, around, along, flour } = SHAPE[kind];
  const g = new THREE.SphereGeometry(1, around, along).rotateX(Math.PI / 2);
  b.add(g, '#ffffff');
  const { position: p, color } = g.attributes;
  const boxy = kind === 'tin' ? 0.45 : 1;
  const square = (v: number) => Math.sign(v) * Math.abs(v) ** boxy;
  for (let i = 0; i < p.count; i++) {
    const [u, v, w] = [p.getX(i), p.getY(i), p.getZ(i)];
    const opened = v > 0.45 && cut(kind, u, w);
    // A tin holds its sides straight up to the rim; above that the top has risen and spread.
    const over = kind === 'tin' && v > 0.25 ? 1.1 : 1;
    const lump = 1 + 0.05 * (chance(i % 17, seed + 3) - 0.5);
    p.setXYZ(
      i,
      square(u) * half * wide * over * lump,
      Math.max(0, (0.36 + 0.64 * v) * high * tall - (opened ? 0.007 : 0)),
      square(w) * long * wide * stretch * (over > 1 ? 1.03 : 1)
    );
    const up = Math.max(0, v);
    // The shoulder takes the heat; the foot stood on the hearth and the crown on nothing.
    const heat = Math.min(1, 0.3 + 0.5 * bake + 0.5 * (1 - up) - (v < -0.2 ? 0.35 : 0));
    c.copy(pale).lerp(brown, Math.max(0, heat - 0.18));
    if (opened) c.copy(crumb).multiplyScalar(0.96 - 0.12 * bake);
    else if (v > 0.35 && chance(i, seed + 9) < flour) c.lerp(dust, 0.3 + 0.35 * up);
    c.multiplyScalar(0.72 + 0.28 * Math.max(0, 0.3 + v));
    color.setXYZ(i, c.r, c.g, c.b);
  }
  g.applyMatrix4(place);
  g.computeVertexNormals();
}
