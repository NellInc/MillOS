/**
 * The stones round an arch (endSquare): wedges cut to each other on lines that run square to the
 * curve, a joint of mortar as wide at the top as at the foot, and a key stone that stands out.
 */
import { chance, type HouseMesh, type V3 } from './houseMesh';

const TONES = ['#e4dac0', '#ebe3cc', '#e0d6bc'] as const;
const MORTAR = '#b9ad93';
/** Half a joint, m. A stone's sides run back into the wall, so that no slit opens below the ring. */
const JOINT = 0.0045;
const BACK = 0;
/** How far the mortar stands off the wall. */
const BEDDED = 0.03;

export interface Arch {
  readonly middle: number;
  readonly halfWidth: number;
  readonly spring: number;
  readonly rise: number;
  /** How many; an odd number, so that one of them is the key. */
  readonly stones: number;
  /** How deep a stone is up the wall, and the key; m. */
  readonly deep: number;
  readonly keyDeep: number;
  readonly out: number;
  readonly key: string;
  /** Where the wall's face is. */
  readonly z?: number;
}

/** The arch's opening wants twice as many steps as there are stones, so that both follow one line. */
export function wedgeStones(m: HouseMesh, arch: Arch) {
  const { middle, halfWidth, spring, rise, stones, z = 0 } = arch;
  const step = Math.PI / stones;
  /** The point `up` metres out from the curve at `a`, `aside` along it. */
  const on = (a: number, up: number, aside: number, out: number): V3 => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const n = Math.hypot(c / halfWidth, s / rise);
    const [nx, ny] = [-c / halfWidth / n, s / rise / n];
    return [
      middle - halfWidth * c + nx * up + ny * aside,
      spring + rise * s + ny * up - nx * aside,
      z + out,
    ];
  };
  for (let k = 0; k < stones; k++) {
    const key = k === (stones - 1) / 2;
    const [top, out] = key ? [arch.keyDeep, 2.2 * arch.out] : [arch.deep, arch.out];
    // The key hangs a little below its neighbours.
    const foot = key ? -0.035 : 0;
    const tone = key ? arch.key : TONES[(k * 5) % 3];
    const line = (up: number, z: number) =>
      [
        on(k * step, up, JOINT, z),
        on((k + 0.5) * step, up, 0, z),
        on((k + 1) * step, up, -JOINT, z),
      ] as const;
    const [i0, i1, i2] = line(foot, out),
      [o0, o1, o2] = line(top, out);
    const [i3, i4, i5] = line(foot, BACK),
      [o3, o4, o5] = line(top, BACK);
    m.quad(i0, i1, o1, o0, tone);
    m.quad(i1, i2, o2, o1, tone);
    m.quad(o0, o1, o4, o3, tone);
    m.quad(o1, o2, o5, o4, tone);
    m.quad(i3, i4, i1, i0, tone, 0.8);
    m.quad(i4, i5, i2, i1, tone, 0.8);
    m.quad(i3, i0, o0, o3, tone, 0.9);
    m.quad(i2, i5, o5, o2, tone, 0.9);
    if (key) {
      // What hangs into the opening is seen from behind too.
      const [w0, w1, w2] = line(0, BACK);
      m.quad(i4, i3, w0, w1, tone, 0.8);
      m.quad(i5, i4, w1, w2, tone, 0.8);
      continue;
    }
    // The mortar behind, as one ring.
    m.quad(
      on(k * step, 0, 0, BEDDED),
      on((k + 1) * step, 0, 0, BEDDED),
      on((k + 1) * step, arch.deep - 0.005, 0, BEDDED),
      on(k * step, arch.deep - 0.005, 0, BEDDED),
      MORTAR
    );
  }
}

/**
 * The jambs under it: long and short stones bonded into the wall, course on course from `foot`,
 * and the block the arch springs from. Nothing stands into the opening.
 */
export function jambStones(
  m: HouseMesh,
  { middle, halfWidth, spring, z = 0, key }: Arch,
  foot: number,
  seed = 0
) {
  const IMPOST = 0.13;
  const courses = Math.round((spring - IMPOST - foot) / 0.29);
  const high = (spring - IMPOST - foot) / courses;
  for (const side of [-1, 1]) {
    const lay = (long: number, y0: number, y1: number, out: number, colour: string) => {
      const [a, b] = [middle + side * halfWidth, middle + side * (halfWidth + long)];
      m.block(Math.min(a, b), Math.max(a, b), y0, y1, z, z + out, colour, 'k');
    };
    for (let k = 0; k < courses; k++) {
      const y = foot + k * high;
      const tone = TONES[Math.floor(3 * chance(k * 7 + side, 41 + seed))];
      const long = k % 2 ? 0.215 : 0.33;
      lay(long, y + JOINT, y + high - JOINT, 0.026, tone);
      lay(long + 0.007, y, y + high, 0.012, MORTAR);
    }
    lay(0.35, spring - IMPOST, spring - JOINT, 0.055, key);
  }
}
