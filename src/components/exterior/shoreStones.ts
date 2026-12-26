/**
 * Field stones for the faceted balls that lie on the banks, along the walks and round the
 * ponds (endWater). A plot that was told to add a twelve-sided ball in a stone's colour gets a
 * worn stone of the same size in the same place: broad shoulders, one or two flat sides where
 * it split, a foot that sinks into the ground, damp and dark below and lichened on top.
 *
 * `StonyPlot` stands in for `GardenPlot`, so no place that sets a stone is edited, and with
 * the switch off it is that class.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { GardenPlot } from '../garden/gardenPlot';
import { ropesOf } from './mooringRope';

const STONES = artOn('endWater');
/** Half the length from which a ball is a stone and not a cobble, a finial or a fruit. */
const LEAST = 0.13;

const hash = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * A ball as unit directions, `rows` rings of `sides` from its top down to an open foot: the
 * ground closes that, and every triangle spent is one that shows.
 */
function dome(sides: number, rows: number) {
  const points = [new THREE.Vector3(0, 1, 0)];
  const index: number[] = [];
  for (let row = 1; row <= rows; row++) {
    const down = (row / rows) * Math.PI * 0.83;
    for (let k = 0; k < sides; k++) {
      const a = ((k + (row % 2) / 2) / sides) * Math.PI * 2;
      points.push(
        new THREE.Vector3(
          Math.sin(down) * Math.cos(a),
          Math.cos(down),
          Math.sin(down) * Math.sin(a)
        )
      );
      const [here, next] = [1 + (row - 1) * sides + k, 1 + (row - 1) * sides + ((k + 1) % sides)];
      if (row === 1) index.push(0, next, here);
      else {
        // Each ring stands half a side round from the one over it.
        const [over, beside] = [here - sides, next - sides];
        if (row % 2) index.push(over, beside, here, beside, next, here);
        else index.push(over, beside, next, over, next, here);
      }
    }
  }
  return { points, index };
}
const BOULDER = dome(9, 5);
const STONE = dome(7, 4);
const COBBLE = dome(6, 3);

/** Whether a colour is a stone's: greyish, neither coal nor whitewash, and not a leaf's green. */
export function isStoneColour(r: number, g: number, b: number): boolean {
  const { h, s, l } = new THREE.Color(r, g, b).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (l < 0.22 || l > 0.8) return false;
  // Olive moss is as grey as sandstone, and greener.
  if (h > 0.17 && h < 0.5) return s < 0.1;
  return s < (h > 0.05 && h < 0.17 ? 0.34 : 0.16);
}

/**
 * A worn stone filling the box from `min` to `max`, in the linear `colour` its ball had.
 * Its lowest eighth is its foot, spread flat for the ground to close round.
 */
export function wornStone(
  min: THREE.Vector3,
  max: THREE.Vector3,
  colour: readonly [number, number, number]
): THREE.BufferGeometry {
  const middle = min.clone().add(max).multiplyScalar(0.5);
  const half = max.clone().sub(min).multiplyScalar(0.5);
  const seed = hash(middle.x * 3.17 + middle.z * 7.31 + half.x);
  const wide = Math.max(half.x, half.z);
  const { points, index } = wide > 0.6 ? BOULDER : wide > 0.22 ? STONE : COBBLE;
  const turn = seed * Math.PI * 2;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // The planes it split along: a direction, and how far out the stone still goes there.
  const splits = [0, 1, 2, 3].map((k) => {
    const a = turn + k * 1.9 + hash(seed * 31 + k);
    const rise = [0.95, 0.35, 0.5, 0.2][k];
    return {
      n: new THREE.Vector3(
        Math.cos(a),
        rise * (0.6 + hash(seed * 17 + k)),
        Math.sin(a)
      ).normalize(),
      out: 0.76 + 0.16 * hash(seed * 23 + k),
    };
  });
  const positions = new Float32Array(points.length * 3);
  const p = new THREE.Vector3();
  points.forEach((d, i) => {
    // Rather a box with its corners worn off than an egg.
    const square = 1 / Math.pow(d.x ** 4 + d.y ** 4 + d.z ** 4, 0.13);
    const lumps =
      1 +
      0.075 * Math.sin(d.x * 3.1 + seed * 40) * Math.sin(d.z * 2.7 + seed * 23) +
      0.04 * Math.sin(d.y * 5.3 + d.x * 4.1 + seed * 60) +
      0.022 * Math.sin(d.z * 9.7 + d.y * 7.9 + seed * 80);
    p.copy(d).multiplyScalar(square * 0.94 * lumps);
    for (const { n, out } of splits) {
      const over = p.dot(n) - out;
      if (over > 0) p.addScaledVector(n, -over * 0.82);
    }
    const x = p.x * cos - p.z * sin;
    const z = p.x * sin + p.z * cos;
    // Under its shoulders it goes down nearly straight and stands on its flat foot.
    const y = Math.max(p.y, -0.92);
    const skirt = y < -0.2 ? 1 + 0.1 * Math.min(1, (-0.2 - y) / 0.5) : 1;
    positions.set(
      [middle.x + x * half.x * skirt, middle.y + y * half.y, middle.z + z * half.z * skirt],
      i * 3
    );
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex([...index]);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  const colours = new Float32Array(points.length * 3);
  const uv = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    const up = normal.getY(i);
    const [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const high = (y - min.y) / Math.max(max.y - min.y, 1e-3);
    const mottle =
      0.5 + 0.25 * Math.sin(x * 11.3 + y * 7.7 + seed * 9) + 0.25 * Math.sin(z * 13.1 - y * 9.1);
    // Dark and a little green where it is damp, pale where the rain has washed it.
    const damp = 1 - THREE.MathUtils.smoothstep(high, 0.1, 0.62);
    const tone = (0.8 + 0.2 * Math.max(0, up)) * (0.88 + 0.22 * mottle) * (1 - 0.42 * damp);
    const lichen = THREE.MathUtils.smoothstep(up * 0.7 + mottle * 0.6, 0.86, 1.15) * 0.3;
    const moss = damp * 0.3 * mottle;
    const grey = (colour[0] + colour[1] + colour[2]) / 3;
    colours[i * 3] = (colour[0] + (grey * 1.45 - colour[0]) * lichen) * tone * (1 - moss * 0.35);
    colours[i * 3 + 1] = (colour[1] + (grey * 1.45 - colour[1]) * lichen) * tone;
    colours[i * 3 + 2] = (colour[2] + (grey * 1.2 - colour[2]) * lichen) * tone * (1 - moss * 0.6);
    uv[i * 2] = x + z * 0.3;
    uv[i * 2 + 1] = y + z * 0.7;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** The worn stone for a part that is a faceted ball in a stone's colour, or null. */
export function stoneFor(part: THREE.BufferGeometry): THREE.BufferGeometry | null {
  if (part.type !== 'DodecahedronGeometry') return null;
  const colour = part.getAttribute('color');
  if (!colour) return null;
  const c = [colour.getX(0), colour.getY(0), colour.getZ(0)] as const;
  if (!isStoneColour(...c)) return null;
  part.computeBoundingBox();
  const { min, max } = part.boundingBox!;
  if (Math.max(max.x - min.x, max.z - min.z) < LEAST * 2 || max.y - min.y < 0.09) return null;
  return wornStone(min, max, c);
}

/** `GardenPlot` whose faceted boulders come out as field stones, and its hemp as laid rope. */
export class StonyPlot extends GardenPlot {
  override finish(options?: { keepIndices?: boolean }) {
    if (STONES) this.parts = ropesOf(this.parts).map((part) => stoneFor(part) ?? part);
    return super.finish(options);
  }
}
