/**
 * Rope for the smooth yellow rings and rods that stood for it (endWater): three strands laid
 * together, dirty in the lay, a few uneven turns round a bollard, and on the stone a loose
 * coil with its tail lying out and its end whipped.
 *
 * `StonyPlot` hands its parts to `ropesOf`, which knows a rope by its colour, so none of the
 * places that lay one down is edited.
 */
import * as THREE from 'three';

type V3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

/** The colours the wharf and jetty builders gave their hemp. */
const HEMP = new Set(
  ['#b89e6b', '#b89f6d', '#a88c5c', '#9a8460', '#a18a62', '#b89c6f', '#b79e72'].map((hex) =>
    new THREE.Color(hex).getHex()
  )
);
const STRAND = new THREE.Color('#b09a70').toArray() as [number, number, number];
const LAY = new THREE.Color('#54452c').toArray() as [number, number, number];
const TWINE = new THREE.Color('#3c3a36').toArray() as [number, number, number];
/**
 * Corners round the rope: two crowns and the two hollows between them, a quarter turn on at
 * every step. It costs what the smooth rings did, a few turns more.
 */
const SIDES = 4;

const hash = (n: number) => {
  const v = Math.sin(n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** A laid rope along `path`, `radius` thick; its last hand's breadth whipped with twine. */
export function ropeAlong(
  path: readonly V3[],
  radius: number,
  whipped = false,
  /** 1: the lay as dark as in a coil; less for a line seen thin against the water. */
  dirt = 1
): THREE.BufferGeometry {
  // Even steps along the line: each turns the lay by one corner.
  const points = path.map((p) => new THREE.Vector3(...p));
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = lengths[lengths.length - 1];
  const steps = Math.max(2, Math.round(total / (radius * 3.5)));
  const line: THREE.Vector3[] = [];
  for (let i = 0, k = 1; i <= steps; i++) {
    const want = (total * i) / steps;
    while (k < points.length - 1 && lengths[k] < want) k++;
    const t = (want - lengths[k - 1]) / Math.max(1e-6, lengths[k] - lengths[k - 1]);
    line.push(points[k - 1].clone().lerp(points[k], t));
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const [along, side, up, out] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const world = new THREE.Vector3(0, 1, 0);
  line.forEach((at, i) => {
    along
      .copy(line[Math.min(i + 1, steps)])
      .sub(line[Math.max(i - 1, 0)])
      .normalize();
    side.crossVectors(along, Math.abs(along.y) > 0.94 ? world.set(1, 0, 0) : world.set(0, 1, 0));
    side.normalize();
    up.crossVectors(side, along);
    const bound = whipped && steps - i < 2;
    const worn = 0.82 + 0.34 * hash(Math.floor(i / 5) + total * 7);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      const hollow = (k + i) % 2 === 1;
      const r = radius * (bound ? 1.05 : hollow ? 0.88 : 1.24);
      out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      positions.push(at.x + out.x * r, at.y + out.y * r, at.z + out.z * r);
      normals.push(out.x, out.y, out.z);
      const c: Rgb = bound
        ? TWINE
        : hollow
          ? ([0, 1, 2].map((j) => STRAND[j] + (LAY[j] - STRAND[j]) * dirt) as unknown as Rgb)
          : STRAND;
      const tone = bound ? 1 : worn;
      colours.push(c[0] * tone, c[1] * tone, c[2] * tone);
      if (i === steps) continue;
      const [p, q] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES)];
      // The quad's own diagonal follows the lay, so a strand is one unbroken band.
      index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
    }
  });
  for (const end of [0, steps]) {
    const first = end * SIDES;
    for (let k = 1; k < SIDES - 1; k++)
      if (end) index.push(first, first + k, first + k + 1);
      else index.push(first, first + k + 1, first + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(index);
  // Whichever way the line runs, its skin faces out.
  const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromArray(positions, index[i] * 3));
  const face = b.sub(a).cross(c.sub(a));
  if (face.dot(new THREE.Vector3().fromArray(normals, index[0] * 3)) < 0) {
    for (let i = 0; i < index.length; i += 3)
      [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.setIndex(index);
  }
  return g;
}

/** A slack line from `from` to `to`, hanging `sag` metres under the straight one. */
export function slackLine(from: V3, to: V3, sag: number, radius: number): THREE.BufferGeometry {
  const path = Array.from({ length: 15 }, (_, i): V3 => {
    const t = i / 14;
    const [x, y, z] = [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t);
    return [x, y - sag * 4 * t * (1 - t), z];
  });
  return ropeAlong(path, radius, false, 0.45);
}

/** Two turns drawn round something, riding a little over each other. */
function turnsRound(x: number, y: number, z: number, ring: number, thick: number) {
  const seed = hash(x * 3.1 + z * 5.7);
  const path = Array.from({ length: 49 }, (_, i): V3 => {
    const t = i / 48;
    const a = seed * 6 + t * Math.PI * 2 * 1.7;
    const r = ring - thick * 0.35 + thick * 0.5 * Math.sin(a * 0.8 + seed * 9);
    const lift = (t - 0.5) * thick * 2.1 + thick * 0.35 * Math.sin(a * 2 + seed * 20);
    return [x + Math.cos(a) * r, y + lift, z + Math.sin(a) * r];
  });
  // Its end comes away and hangs.
  const [ex, ey, ez] = path[path.length - 1];
  const a = seed * 6 + Math.PI * 2 * 1.7;
  for (const [out, down] of [
    [0.02, 0.03],
    [0.035, 0.09],
    [0.03, 0.16],
  ])
    path.push([ex + Math.cos(a) * out, ey - down, ez + Math.sin(a) * out]);
  return ropeAlong(path, thick * 0.72, true);
}

/** One turn and a bit of a coil lying on the stone; the widest turn lets its tail run out. */
function lyingTurn(
  x: number,
  floor: number,
  z: number,
  ring: number,
  thick: number,
  tail: boolean
) {
  const seed = hash(x * 4.7 + z * 2.3 + ring * 11);
  const r = thick * 0.8;
  const turns = tail ? 1.6 : 1.05;
  const path: V3[] = [];
  const count = Math.round(turns * 24);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const a = seed * 6 + t * Math.PI * 2 * turns;
    const wide =
      ring * (1.06 - 0.24 * (1 - t) * (tail ? 1.3 : 0.5) + 0.05 * Math.sin(a * 2 + seed * 30));
    path.push([
      x + Math.cos(a) * wide,
      floor + r + r * 0.5 * Math.max(0, Math.sin(a * 1.5 + seed * 12)),
      z + Math.sin(a) * wide,
    ]);
  }
  if (tail) {
    const a = seed * 6 + Math.PI * 2 * turns;
    const [dx, dz] = [-Math.sin(a), Math.cos(a)];
    const [ex, , ez] = path[path.length - 1];
    for (let i = 1; i <= 5; i++) {
      const d = i * 0.065;
      const swing = 0.03 * Math.sin(i * 1.5 + seed * 5);
      path.push([ex + dx * d + Math.cos(a) * swing, floor + r, ez + dz * d + Math.sin(a) * swing]);
    }
  }
  return ropeAlong(path, r, tail);
}

const colourOf = (part: THREE.BufferGeometry) => {
  const c = part.getAttribute('color');
  return c ? new THREE.Color(c.getX(0), c.getY(0), c.getZ(0)).getHex() : -1;
};
type Sized = THREE.BufferGeometry & {
  parameters?: {
    tube?: number;
    radius?: number;
    arc?: number;
    radiusTop?: number;
    radialSegments?: number;
  };
};

/** `parts` with every hemp ring and rod among them laid as rope. */
export function ropesOf(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  if (!parts.some((part) => part.type === 'TorusGeometry' || part.type === 'CylinderGeometry'))
    return [...parts];
  const boxes = parts.map((part) => {
    part.computeBoundingBox();
    return part.boundingBox!;
  });
  const middle = new THREE.Vector3();
  const rings = parts.flatMap((part, i) =>
    part.type === 'TorusGeometry' && HEMP.has(colourOf(part)) ? [i] : []
  );
  return parts.map((part, i) => {
    const { parameters } = part as Sized;
    if (!parameters || !HEMP.has(colourOf(part))) return part;
    const box = boxes[i];
    if (part.type === 'TorusGeometry') {
      const [wide, tall] = [box.max.x - box.min.x, box.max.y - box.min.y];
      const tube = parameters.tube ?? 0.03;
      // Only a whole ring that lies flat; a hung coil or half a hoop stays as it is.
      if (tall > tube * 2.6 || wide < 0.16 || (parameters.arc ?? 7) < 6) return part;
      box.getCenter(middle);
      const ring = wide / 2 - tube;
      const { x, y, z } = middle;
      const held = boxes.some(
        (b, k) =>
          k !== i &&
          !rings.includes(k) &&
          b.min.x < x - 0.03 &&
          b.max.x > x + 0.03 &&
          b.min.z < z - 0.03 &&
          b.max.z > z + 0.03 &&
          b.max.x - b.min.x < (ring + tube) * 2.6 &&
          b.min.y < y &&
          b.max.y > y + 0.07
      );
      // The widest of the turns that share a middle is the one with the tail.
      const widest = !rings.some((k) => {
        if (k === i) return false;
        const b = boxes[k];
        const near =
          Math.hypot((b.min.x + b.max.x) / 2 - x, (b.min.z + b.max.z) / 2 - z) < 0.12 &&
          Math.abs((b.min.y + b.max.y) / 2 - y) < 0.1;
        return near && b.max.x - b.min.x > wide + 1e-4;
      });
      return held
        ? turnsRound(x, y, z, ring, tube)
        : lyingTurn(x, box.min.y, z, ring, tube, widest);
    }
    if (part.type === 'CylinderGeometry' && (parameters.radiusTop ?? 1) <= 0.036) {
      // The first two rows of a cylinder's corners are its two ends.
      const row = (parameters.radialSegments ?? 8) + 1;
      const p = part.getAttribute('position');
      if (p.count < row * 2) return part;
      const end = (from: number): V3 => {
        const sum = [0, 0, 0];
        for (let k = 0; k < row - 1; k++) {
          sum[0] += p.getX(from + k);
          sum[1] += p.getY(from + k);
          sum[2] += p.getZ(from + k);
        }
        return [sum[0] / (row - 1), sum[1] / (row - 1), sum[2] / (row - 1)];
      };
      const [a, b] = [end(0), end(row)];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.1) return part;
      return ropeAlong([a, b], parameters.radiusTop!);
    }
    return part;
  });
}
