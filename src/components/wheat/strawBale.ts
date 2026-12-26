/**
 * The round bales left in the stubble (E7): straw wound on in one long coil,
 * bound with twine, frayed at its shoulders and settled on its own weight.
 * Its straws are painted (`balePicture.ts`).
 */
import * as THREE from 'three';
import { FIELD_CENTRE_Z, HARVEST_LANES } from '../../simulation/farmHarvest';
import { hash, smoothNoise } from '../../utils/textureGenerator';
import { receiveHarvestLight } from '../scenery/harvestLights';
import { baleTexture, FRINGE, HALF, SIZE } from './balePicture';

/** Bales left in a plot's stubble: lane, then metres along it from the middle. */
const BALES = [
  [1, 3.6],
  [3, -4.2],
  [5, 4.6],
  [7, -2.6],
] as const;
/** Dropped as the baler turned: none square to the rows. */
const YAW = [0.5, -0.72, 0.85, -0.45];
export const BALE_COUNT = BALES.length;
export const BALE_RADIUS = 0.62;
const WIDTH = 1.2;
/** It stands on a flat this far below its axle, pressed a little into the stubble. */
const FLAT = BALE_RADIUS * 0.92;

export function placeBale(node: THREE.Object3D, i: number) {
  const [lane, along] = BALES[i];
  const size = 0.96 + 0.08 * hash(i, 813);
  node.position.set(HARVEST_LANES[lane], FLAT * size - 0.055, FIELD_CENTRE_Z + along);
  node.rotation.set(0, YAW[i] + (i % 3 === 1 ? Math.PI : 0), 0);
  node.scale.setScalar(size);
}

let straw: THREE.MeshLambertMaterial | undefined;
/** The same shader as the chopped straw in its rows, with another picture. */
export function baleMaterial(): THREE.MeshLambertMaterial {
  return (straw ??= receiveHarvestLight(
    new THREE.MeshLambertMaterial({
      name: 'straw-bale',
      vertexColors: true,
      side: THREE.DoubleSide,
      map: baleTexture(),
      alphaTest: 0.34,
    })
  ));
}

/**
 * A bale on its side, its axis along x and its flat underneath. The other two are for one that
 * people walk up to: round enough to show no corners, its ends as bright as its straw, its
 * fringe short. `stacked` lies on other bales: no flat, and no loose straw round a foot.
 */
export function strawBale(lies: 'field' | 'yard' | 'stacked' = 'field'): THREE.BufferGeometry {
  const points: number[] = [],
    normals: number[] = [],
    colours: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const near = lies !== 'field',
    stacked = lies === 'stacked';
  const segments = near ? 40 : 22;
  const vertex = (p: THREE.Vector3Tuple, n: THREE.Vector3Tuple, u: number, v: number, tone = 1) => {
    // Damp and shaded where it lies on the ground.
    const low =
      1 - (stacked ? 0.18 : 0.34) * (1 - THREE.MathUtils.smoothstep(p[1], -FLAT, -FLAT + 0.42));
    points.push(...p);
    normals.push(...new THREE.Vector3(...n).normalize().toArray());
    colours.push(tone * low, tone * low * 0.985, tone * low * 0.95);
    uvs.push(u, v);
    return points.length / 3 - 1;
  };
  /** Where the skin is at an angle from the top: lumpy, and flat below. */
  const skin = (k: number, r: number, lump: number): [number, number] => {
    const a = (k / segments) * Math.PI * 2;
    const bump = near
      ? smoothNoise(4 + 3 * Math.cos(a), 4 + 3 * Math.sin(a) + lump * 0.7)
      : hash(k % segments, 821 + lump);
    const reach = r * (1 + 0.03 * (bump - 0.5));
    const y = Math.cos(a) * reach;
    // What the weight pushes down goes out to the sides.
    const spread = 1 + 0.05 * Math.max(0, -Math.cos(a)) ** 2 * (r / BALE_RADIUS);
    return [stacked ? y : Math.max(-FLAT, y), Math.sin(a) * reach * spread];
  };
  const join = (last: number, first: number) => {
    for (let k = 0; k < segments; k++)
      indices.push(last + k, last + k + 1, first + k, last + k + 1, first + k + 1, first + k);
  };
  // The drum. The shoulders are rounded off by the last ring on each side.
  const rings = [-0.5, -0.47, -0.36, -0.2, -0.04, 0.13, 0.29, 0.41, 0.47, 0.5];
  let last = -1;
  rings.forEach((x, ring) => {
    const rim = Math.abs(x) > 0.49,
      shoulder = Math.abs(x) > 0.46;
    const first = points.length / 3;
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      const [y, z] = skin(k, BALE_RADIUS * (rim ? 0.955 : shoulder ? 0.99 : 1), ring);
      vertex(
        [x * WIDTH, y, z],
        [Math.sign(x) * (rim ? 0.9 : shoulder ? 0.35 : 0), Math.cos(a), Math.sin(a)],
        (0.5 + (x + 0.5) * (HALF - 1)) / SIZE,
        (k / segments) * 2
      );
    }
    if (ring) join(last, first);
    last = first;
  });
  const face = (r: number, a: number): [number, number] => [
    (HALF + HALF / 2 + Math.cos(a) * r * (HALF / 2 - 3)) / SIZE,
    (HALF / 2 + Math.sin(a) * r * (HALF / 2 - 3)) / SIZE,
  ];
  for (const side of [-1, 1]) {
    // The end sits a little proud at its heart, where the winding began.
    [0.955, 0.62, 0].forEach((r, ring) => {
      const first = points.length / 3;
      for (let k = 0; k <= segments; k++) {
        const a = (k / segments) * Math.PI * 2;
        const [y, z] = skin(k, BALE_RADIUS * r, side < 0 ? 0 : 9);
        vertex(
          [side * WIDTH * (0.5 + 0.018 * ring * ring * 0.5), y, z],
          [side, Math.cos(a) * 0.3 * r, Math.sin(a) * 0.3 * r],
          ...face(r, a),
          // Cut straw shows its hollow ends: a shade darker than the drum.
          near ? 1.12 : 0.84
        );
      }
      if (ring) {
        if (side < 0) join(first, last);
        else join(last, first);
      }
      last = first;
    });
  }
  // Fringe round both shoulders, standing off the drum.
  const tuft = (out: number) => (HALF + 8.5 + out * (FRINGE - 1)) / SIZE;
  /**
   * The fringe of a bale seen from close by has two faces, a few millimetres apart, each with the
   * light of the side it is seen from. As one face it was lit from behind wherever people look at
   * a sunny end, and ran round it as a dark ragged line.
   */
  const frill = (side: number, k: number, strip: number) => {
    // It thins out toward the ground, where the weight has pressed it in.
    const free = THREE.MathUtils.smoothstep(
      Math.cos(((k + 0.5) / segments) * Math.PI * 2),
      -0.92,
      -0.2
    );
    const long = (0.035 + 0.04 * hash(k, 845 + side)) * free,
      rise = long * (0.75 + 0.4 * hash(k, 843 + side));
    for (const face of [1, -1]) {
      const quad = [0, 1].flatMap((out) =>
        [0, 1].map((end) => {
          const a = ((k + end) / segments) * Math.PI * 2;
          const [y, z] = skin(
            k + end,
            BALE_RADIUS * 0.955 + out * rise - face * 0.003,
            side < 0 ? 0 : 9
          );
          return vertex(
            [side * (WIDTH * 0.494 + out * long + face * 0.003), y, z],
            face > 0
              ? [side, 0.55 * Math.cos(a), 0.55 * Math.sin(a)]
              : [side * -0.2, Math.cos(a), Math.sin(a)],
            0.5 + (strip + end * 0.16) * 0.5,
            // The part of the picture where the straws have parted.
            tuft(0.4 + 0.42 * out),
            0.72 + 0.16 * out
          );
        })
      );
      if (side * face < 0) indices.push(quad[0], quad[1], quad[3], quad[0], quad[3], quad[2]);
      else indices.push(quad[0], quad[3], quad[1], quad[0], quad[2], quad[3]);
    }
  };
  for (const side of [-1, 1])
    for (let k = 0; k < segments; k++) {
      if (Math.abs(k - segments / 2) < segments / 7.3) continue; // squashed flat underneath
      const strip = hash(k, 841 + side) * 0.7;
      if (near) {
        frill(side, k, strip);
        continue;
      }
      const quad = [0, 1].flatMap((out) =>
        [0, 1].map((end) => {
          const [y, z] = skin(k + end, BALE_RADIUS * (out ? 1.03 + 0.05 * hash(k, 843) : 0.95), 0);
          return vertex(
            [side * (WIDTH * 0.49 + out * (0.03 + 0.05 * hash(k, 845 + side))), y, z],
            [side * 0.5, y, z],
            0.5 + (strip + end * 0.29) * 0.5,
            tuft(out)
          );
        })
      );
      // Faced outward, so the side in view is the one the sun is on.
      if (side > 0) indices.push(quad[0], quad[1], quad[3], quad[0], quad[3], quad[2]);
      else indices.push(quad[0], quad[3], quad[1], quad[0], quad[2], quad[3]);
    }
  // Loose straw pressed out round its foot, dark where the drum shuts out the sky.
  const layers = near
    ? [[0, 0.8, 1.1]]
    : [
        [0, 0.8, 1.24],
        [1, 0.95, 1.5],
      ];
  for (const [layer, inner, outer] of stacked ? [] : layers)
    for (let k = 0; k < 18; k++) {
      const strip = hash(k, 853 + layer) * 0.7;
      const quad = [0, 1].flatMap((out) =>
        [0, 1].map((end) => {
          const a = ((k + end * 1.25 + layer * 0.5) / 18) * Math.PI * 2;
          const reach = out ? outer * (0.86 + 0.28 * hash(k, 857 + layer)) : inner;
          // Squarish, as the drum's foot is.
          const c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7,
            s = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.7;
          return vertex(
            [c * reach * 0.6, -FLAT + (out ? 0.062 : 0.13 - 0.03 * layer), s * reach * 0.42],
            [c * 0.2, 1, s * 0.2],
            0.5 + (strip + end * 0.29) * 0.5,
            tuft(out),
            out ? 0.95 : 0.3
          );
        })
      );
      indices.push(quad[0], quad[1], quad[3], quad[0], quad[3], quad[2]);
    }
  /**
   * What has fallen round a bale in a yard: single straws, lying every way, thick at the foot and
   * fewer further out. Each is a sliver of the drum's own picture.
   */
  const strew = () => {
    for (let k = 0; k < 420; k++) {
      const a = hash(k, 863) * Math.PI * 2,
        away = 0.34 * hash(k, 867) ** 3;
      const c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.4,
        s = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.4;
      const x = c * (WIDTH * 0.48 + away),
        z = s * (0.27 + away * 1.2);
      const turn = hash(k, 869) * Math.PI,
        long = 0.03 + 0.05 * hash(k, 871),
        wide = 0.0018 + 0.0014 * hash(k, 883);
      // Those that fell first lie flat; those on top of them lean.
      const y = -FLAT + 0.004 + 0.02 * hash(k, 873) * (1 - away / 0.34),
        lean = 0.03 * hash(k, 875) * (1 - away / 0.34);
      const u = 0.03 + 0.42 * hash(k, 877),
        v = hash(k, 879);
      const quad = [-1, 1].flatMap((end) =>
        [-1, 1].map((edge) =>
          vertex(
            [
              x + Math.cos(turn) * long * end - Math.sin(turn) * wide * edge,
              y + (end > 0 ? lean : 0),
              z + Math.sin(turn) * long * end + Math.cos(turn) * wide * edge,
            ],
            [0, 1, 0],
            u + edge * 0.002,
            v + end * 0.05,
            // `vertex` darkens what lies this low; these lie in the open.
            0.9 + 0.75 * hash(k, 881)
          )
        )
      );
      indices.push(quad[0], quad[1], quad[3], quad[0], quad[3], quad[2]);
    }
  };
  if (lies === 'yard') strew();
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.name = 'straw-bale';
  return g;
}

/**
 * One length of the row of straw a combine leaves (its picture is the chopped
 * straw's): a low loose mound, laid end over end with the next, in place of a
 * flat oval. White at the picture's near corner colours the stray straws.
 */
export function strawRow(): THREE.BufferGeometry {
  const across = 10,
    along = 5;
  const g = new THREE.PlaneGeometry(1.16, 1.24, across, along).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  const points = Array.from(p.array),
    tex: number[] = [],
    colours: number[] = [],
    indices = Array.from(g.index!.array);
  g.dispose();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const t = Math.min(1, Math.abs(x) / 0.58);
    const mound = (1 - t * t) ** 1.3;
    // Lumps as deep as a hand; the ends dip under the next length.
    const lump = 0.6 + 0.8 * smoothNoise(x * 6.1 + 3, z * 5.3 + 9);
    const dip = 1 - 0.55 * THREE.MathUtils.smoothstep(Math.abs(z), 0.36, 0.62);
    points[i * 3] = x + 0.05 * (hash(i, 861) - 0.5);
    points[i * 3 + 1] = 0.004 + 0.145 * mound * lump * dip;
    tex.push(0.033 + 0.95 * uv.getX(i), 0.06 + 0.88 * uv.getY(i));
    const light = (0.4 + 0.62 * mound) * (0.72 + 0.4 * lump * 0.8);
    colours.push(light, light, light);
  }
  // Straws that stand off it every way, thick at its sides.
  for (let j = 0; j < 22; j++) {
    const i = points.length / 3;
    const x = (hash(j, 863) - 0.5) * 1.0,
      z = (hash(j, 865) - 0.5) * 1.1,
      turn = hash(j, 867) * Math.PI * 2;
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const long = 0.13 + 0.16 * hash(j, 869),
      y = 0.02 + 0.13 * (1 - (x / 0.58) ** 2),
      up = 0.02 + 0.07 * hash(j, 871);
    const tone = 0.62 + 0.3 * hash(j, 873);
    for (const t of [0, 1])
      for (const side of [-1, 1]) {
        points.push(
          x + c * long * t - s * 0.0036 * side,
          Math.max(0.004, y + (t ? up : -0.03)),
          z + s * long * t + c * 0.0036 * side
        );
        colours.push(tone, tone * 0.79, tone * 0.42);
        tex.push(0.007, 0.015);
      }
    indices.push(i, i + 1, i + 3, i, i + 3, i + 2);
  }
  const row = new THREE.BufferGeometry().setIndex(indices);
  row.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  row.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  row.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  row.computeVertexNormals();
  row.name = 'straw-row';
  return row;
}
