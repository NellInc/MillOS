/** Small shapes the grain elevator and its gallery are put together from (art entry B12). */
import * as THREE from 'three';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';

export type P3 = readonly [number, number, number];

/** Adds flat faces given as corners, wound so the front is on the left-hand turn. */
export function quads(
  g: PlotGeometry,
  faces: readonly (readonly [P3, P3, P3, P3])[],
  colour: string
) {
  const position: number[] = [];
  for (const [a, b, c, d] of faces) for (const p of [a, b, c, a, c, d]) position.push(...p);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  shape.computeVertexNormals();
  g.add(shape, colour);
}

/** An upright sheet facing `out`, between two heights. `at` is its plane, `from`/`to` its run. */
export type Facing = '+x' | '-x' | '+z' | '-z';
export function sheet(
  facing: Facing,
  at: number,
  [from, to]: readonly [number, number],
  [y0, y1]: readonly [number, number]
): readonly [P3, P3, P3, P3] {
  switch (facing) {
    case '+z':
      return [
        [from, y0, at],
        [to, y0, at],
        [to, y1, at],
        [from, y1, at],
      ];
    case '-z':
      return [
        [to, y0, at],
        [from, y0, at],
        [from, y1, at],
        [to, y1, at],
      ];
    case '+x':
      return [
        [at, y0, to],
        [at, y0, from],
        [at, y1, from],
        [at, y1, to],
      ];
    default:
      return [
        [at, y0, from],
        [at, y0, to],
        [at, y1, to],
        [at, y1, from],
      ];
  }
}

/** A box on the plane of a `sheet`, `proud` of it, centred on (run, y). */
export function onSheet(
  g: PlotGeometry,
  facing: Facing,
  at: number,
  run: number,
  y: number,
  [long, high, deep]: P3,
  colour: string
) {
  const out = facing[0] === '+' ? 1 : -1;
  const middle = at + (out * deep) / 2;
  if (facing[1] === 'z') g.box([long, high, deep], [run, y, middle], colour);
  else g.box([deep, high, long], [middle, y, run], colour);
}

/** A half-round cover along z: an arch `rx` wide each side and `ry` high, standing on `y`. */
export function arch(
  g: PlotGeometry,
  [z0, z1]: readonly [number, number],
  {
    rx,
    ry,
    y,
    x = 0,
    steps = 8,
    ends = false,
  }: {
    rx: number;
    ry: number;
    y: number;
    x?: number;
    steps?: number;
    ends?: boolean;
  },
  colour: string
) {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const n = Math.hypot(c / rx, s / ry);
    for (const z of [z0, z1]) {
      position.push(x + c * rx, y + s * ry, z);
      normal.push(c / rx / n, s / ry / n, 0);
    }
    if (i === steps) continue;
    const k = i * 2;
    index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  if (ends)
    for (const [z, facing] of [
      [z0, -1],
      [z1, 1],
    ] as const) {
      const base = position.length / 3;
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * Math.PI;
        position.push(x + Math.cos(a) * rx, y + Math.sin(a) * ry, z);
        normal.push(0, 0, facing);
      }
      for (let i = 1; i < steps; i += 1)
        if (facing > 0) index.push(base, base + i, base + i + 1);
        else index.push(base, base + i + 1, base + i);
    }
  const shape = new THREE.BufferGeometry().setIndex(index);
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  g.add(shape, colour);
}

/** Finishes a part once, under its name. */
export const madeOnce = (name: string, make: (g: PlotGeometry) => void) => {
  let made: THREE.BufferGeometry | undefined;
  return (): THREE.BufferGeometry => {
    if (made) return made;
    const g = new PlotGeometry();
    make(g);
    made = g.finish({ keepIndices: true });
    made.name = name;
    return made;
  };
};

/**
 * A thing in two pieces: its `outline`, which is drawn from anywhere and casts
 * the shadow, and its `fittings`, which nobody can make out from far off.
 */
export const madeInTwo = (
  name: string,
  make: (outline: PlotGeometry, fittings: PlotGeometry) => void
) => {
  let made: { outline: THREE.BufferGeometry; fittings: THREE.BufferGeometry } | undefined;
  return () => {
    if (made) return made;
    const [outline, fittings] = [new PlotGeometry(), new PlotGeometry()];
    make(outline, fittings);
    made = {
      outline: outline.finish({ keepIndices: true }),
      fittings: fittings.finish({ keepIndices: true }),
    };
    made.outline.name = name;
    made.fittings.name = `${name}-fittings`;
    return made;
  };
};
