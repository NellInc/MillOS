/**
 * endHills: the long grass on the lawn by the lake, where a mower does not go. It stands
 * in drifts beyond the strip that is cut beside the path, and round the feet of trees,
 * posts and benches; at the picnic tables feet and knees keep it down. Planted with the valley's own ground cover, so no draw more.
 */
import {
  LAKE_BARE,
  LAKE_LAWN,
  LAKE_SHORT_CUT,
  LAKE_TABLES,
  SWARD_ON,
} from '../terrain/meadowSward';
import { groundCharacterAt } from '../terrain/groundCharacter';
import { hash, noise, smooth } from '../environment/hillMaps';

type Plant = (
  kind: 'wildflowers' | 'longGrass',
  x: number,
  z: number,
  seed: number,
  water?: boolean,
  heightScale?: number
) => void;

/** What a mower goes round: middle, and how far out the grass is left. */
const LEFT_STANDING: readonly (readonly [number, number, number, number])[] = [
  [120, 142, 0.25, 0.7],
  [100, 145, 0.5, 1.5],
  [98.1, 153, 0.5, 1.7],
  [134.6, 143.1, 0.6, 1.7],
  ...LAKE_BARE.slice(0, 6).map(([x, z, r]) => [x, z, r * 0.7, r * 1.25] as const),
];
const fromLine = (x: number, z: number) => {
  let near = Infinity;
  for (let i = 1; i < LAKE_SHORT_CUT.length; i++) {
    const [ax, az] = LAKE_SHORT_CUT[i - 1],
      [bx, bz] = LAKE_SHORT_CUT[i];
    const ex = bx - ax,
      ez = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    near = Math.min(near, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return near;
};
/** Metres from the lake loop's middle line, outward. */
const fromLoop = (x: number, z: number) => {
  const { rx, rz } = LAKE_LAWN;
  const dx = (x - LAKE_LAWN.x) / rx,
    dz = (z - LAKE_LAWN.z) / rz;
  const ring = Math.hypot(dx, dz);
  return ((ring - 1) * ring) / Math.hypot(dx / rx, dz / rz);
};

/** At a picnic table, bench seats and the step round them included; never while the switch is off. */
export const byLakeTable = (x: number, z: number) =>
  SWARD_ON && LAKE_TABLES.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 2.6);

export function lawnTufts(plant: Plant, blocked: (x: number, z: number) => boolean) {
  const put = (x: number, z: number, key: number, height: number) => {
    if (fromLoop(x, z) < LAKE_LAWN.half + 0.5 || fromLine(x, z) < 0.75 || blocked(x, z)) return;
    if (groundCharacterAt(x, z).wear > 0.3) return;
    const kind = noise(x / 6 + 5, z / 6, 151) > 0.62 && hash(key, 4, 152) < 0.6 ? 'wildflowers' : 'longGrass'; // prettier-ignore
    plant(kind, x, z, hash(key, 5, 152), false, height);
  };
  LEFT_STANDING.forEach(([x, z, from, to], n) => {
    const count = Math.round(5 + to * 6);
    for (let k = 0; k < count; k++) {
      const key = 90000 + n * 100 + k;
      const a = ((k + hash(key, 1, 152) * 0.8) / count) * Math.PI * 2,
        r = from + (to - from) * hash(key, 2, 152);
      put(x + Math.cos(a) * r, z + Math.sin(a) * r, key, 0.5 + 0.45 * hash(key, 3, 152));
    }
  });
  for (let i = 0; i < 74; i++)
    for (let j = 0; j < 62; j++) {
      const key = i * 97 + j;
      const x = 96 + (i + hash(key, 1, 153)) * 0.82,
        z = 124 + (j + hash(key, 2, 153)) * 0.72;
      const off = fromLoop(x, z);
      if (off < LAKE_LAWN.half + LAKE_LAWN.mown[0] + 0.2) continue;
      const drift = noise(x / 7.5 + 2, z / 7.5, 154) * 0.7 + noise(x / 2.6, z / 2.6 + 6, 155) * 0.3;
      const thick = smooth(drift, 0.48, 0.68);
      if (hash(key, 3, 153) > thick * 0.85) continue;
      put(x, z, key, (0.45 + 0.55 * thick) * smooth(off, 2.6, 5) * (0.8 + 0.4 * hash(key, 6, 153)));
    }
}

/**
 * The hem between the lawn and the hills west of the village: rough grass on both sides
 * of it, so that no line shows where the one ends and the other begins.
 */
const HEM = { from: 2.44, to: 3.76, inner: 248, outer: 306 } as const;
export const onHem = (x: number, z: number) => x < 0 && Math.hypot(x, z) > HEM.inner;
export function hemTufts(plant: Plant) {
  for (let a = HEM.from, i = 0; a < HEM.to; a += 1.15 / 280, i++)
    for (let r: number = HEM.inner, j = 0; r < HEM.outer; r += 1.15, j++) {
      const key = i * 53 + j;
      const turn = a + (hash(key, 1, 156) * 1.3) / 280,
        out = r + hash(key, 2, 156) * 1.3;
      const x = Math.cos(turn) * out,
        z = Math.sin(turn) * out;
      const drift = noise(x / 9 + 4, z / 9, 157) * 0.65 + noise(x / 3.1, z / 3.1 + 8, 158) * 0.35;
      // Thickest along the hedge's foot, gone where the fields have it.
      const hem = smooth(out, HEM.inner, 270) * (1 - smooth(out, 291, HEM.outer));
      const thick = smooth(drift + 0.24 * hem, 0.52, 0.8) * hem;
      if (hash(key, 3, 156) > thick * 0.8) continue;
      const kind = noise(x / 13, z / 13 + 3, 159) > 0.66 && hash(key, 4, 156) < 0.5 ? 'wildflowers' : 'longGrass'; // prettier-ignore
      plant(kind, x, z, hash(key, 5, 156), false, 0.4 + 0.65 * thick);
    }
}
