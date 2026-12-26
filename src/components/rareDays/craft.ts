/**
 * Shapes the rare days share (art E18): turned pieces, ropes, sheaves, bunting. All go
 * into one vertex-coloured `PlotGeometry`, metres.
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

export type P3 = readonly [number, number, number];

/** The one material of everything built here. */
export const RARE_THINGS = new THREE.MeshStandardMaterial({
  name: 'rare-day-things',
  vertexColors: true,
  roughness: 0.8,
  metalness: 0,
});

export const chance = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A turned piece from `[radius, y]` rows, bottom to top. */
export function turned(
  b: PlotGeometry,
  rows: readonly (readonly [number, number])[],
  at: P3,
  colour: string,
  sides = 12
) {
  const points = rows.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  b.add(new THREE.LatheGeometry(points, sides).translate(...at), colour);
}
export function ball(b: PlotGeometry, at: P3, size: P3, colour: string, sides = 9, yaw = 0) {
  b.add(
    new THREE.SphereGeometry(1, sides, Math.max(5, sides - 3))
      .scale(...size)
      .rotateY(yaw)
      .translate(...at),
    colour
  );
}
const UP = new THREE.Vector3(0, 1, 0);
const from = new THREE.Vector3();
const to = new THREE.Vector3();
/** A round bar, tapering if it has two radii. */
export function rod(
  b: PlotGeometry,
  a: P3,
  c: P3,
  radius: number,
  colour: string,
  sides = 6,
  end = radius,
  open = true
) {
  from.set(...a);
  to.set(...c).sub(from);
  const long = to.length();
  const g = new THREE.CylinderGeometry(end, radius, long, sides, 1, open).translate(0, long / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, to.normalize()));
  b.add(g.translate(...a), colour);
}
export function hoop(
  b: PlotGeometry,
  at: P3,
  radius: number,
  tube: number,
  colour: string,
  sides = 24,
  round = 5
) {
  b.add(
    new THREE.TorusGeometry(radius, tube, round, sides).rotateX(Math.PI / 2).translate(...at),
    colour
  );
}
/** Any geometry of three's, with only what the merged one keeps. */
export function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes))
    if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  return g;
}

/** Points along a slack line, `sag` metres down in the middle. */
export function slack(a: P3, c: P3, sag: number, pieces: number): [number, number, number][] {
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const u = i / pieces;
    return [
      a[0] + (c[0] - a[0]) * u,
      a[1] + (c[1] - a[1]) * u - sag * 4 * u * (1 - u),
      a[2] + (c[2] - a[2]) * u,
    ];
  });
}
export function cord(b: PlotGeometry, points: readonly P3[], radius: number, colour: string) {
  for (let i = 1; i < points.length; i++) rod(b, points[i - 1], points[i], radius, colour, 4);
}

const FLAGS = ['#b03a30', '#f0e6cf', '#2f6a5b', '#e0a63a', '#345f86'] as const;
/** Pennants on a slack cord, each a little askew: cotton, seen from both sides. */
export function bunting(b: PlotGeometry, a: P3, c: P3, sag: number, salt: number) {
  const long = Math.hypot(c[0] - a[0], c[2] - a[2]);
  const count = Math.max(3, Math.round(long / 0.34));
  const line = slack(a, c, sag, count);
  cord(b, line, 0.006, '#d8cfb8');
  const [dx, dz] = [(c[0] - a[0]) / long, (c[2] - a[2]) / long];
  for (let i = 0; i < count; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const wide = 0.115;
    const [x, y, z] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    // The foot of each swings out of the line.
    const out = 0.07 * (chance(i, salt) - 0.5) + 0.03;
    const g = new THREE.BufferGeometry();
    const corners = [
      [x - dx * wide, y, z - dz * wide],
      [x + dx * wide, y, z + dz * wide],
      [x - dz * out, y - 0.27, z + dx * out],
    ];
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([...corners, corners[1], corners[0], corners[2]].flat(), 3)
    );
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
    g.setIndex([0, 1, 2, 3, 4, 5]);
    g.computeVertexNormals();
    b.add(g, FLAGS[(i + salt) % FLAGS.length]);
  }
}

const STRAW = ['#d9b45f', '#cfa650', '#e2c273', '#c59a45'] as const;
/** A sheaf of wheat on its feet, tied at the waist, `tall` metres to the ears. */
export function sheaf(b: PlotGeometry, at: P3, tall: number, salt: number, lean: P3 = [0, 0, 0]) {
  const count = 34;
  const [x, y, z] = at;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963;
    const r = Math.sqrt((i + 0.5) / count);
    const own = chance(i, salt);
    const colour = STRAW[i % STRAW.length];
    const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
    const foot: P3 = [x + c * 0.17, y, z + s * 0.17];
    const waist: P3 = [
      x + c * 0.085 + lean[0] * 0.5,
      y + tall * 0.5,
      z + s * 0.085 + lean[2] * 0.5,
    ];
    const head = tall * (0.93 + 0.12 * own - 0.12 * r);
    const top: P3 = [x + c * 0.23 + lean[0], y + head, z + s * 0.23 + lean[2]];
    rod(b, foot, waist, 0.013, colour, 3);
    rod(b, waist, top, 0.012, colour, 3, 0.007);
    // The ear nods outward.
    const nod: P3 = [top[0] + c * 0.045, top[1] + 0.085 - 0.03 * r, top[2] + s * 0.045];
    rod(b, top, nod, 0.013, '#e3bd62', 4, 0.005, false);
  }
  const band: P3 = [x + lean[0] * 0.5, y + tall * 0.5, z + lean[2] * 0.5];
  hoop(b, band, 0.1, 0.016, '#b98a3a', 12, 4);
}

/** One ring of a loft: where on the YZ plane, how far it lies to one side, half its width and height. */
export type Ring = readonly [y: number, z: number, x: number, wide: number, high: number];
/**
 * A rounded body along a curve, from one ring to the next: a horse's barrel and neck, a
 * leg, a tail. `fine` rings are put between each two, on a smooth curve.
 */
export function loft(
  b: PlotGeometry,
  rings: readonly Ring[],
  colour: string,
  sides = 10,
  fine = 3,
  [scale, up, along]: P3 = [1, 0, 0]
) {
  const rows: number[][] = [];
  const last = rings.length - 1;
  for (let i = 0; i <= last * fine; i++) {
    const k = Math.min(last - 1, Math.floor(i / fine));
    const t = i / fine - k;
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((d) => rings[Math.max(0, Math.min(last, k + d))]);
    rows.push(
      p1.map((v, n) => {
        const smooth =
          v +
          0.5 *
            t *
            (p2[n] -
              p0[n] +
              t * (2 * p0[n] - 5 * v + 4 * p2[n] - p3[n] + t * (3 * (v - p2[n]) + p3[n] - p0[n])));
        return n > 2 ? Math.max(0.002, smooth) : smooth;
      })
    );
  }
  const position: number[] = [];
  const index: number[] = [];
  rows.forEach(([y, z, x, wide, high], i) => {
    const before = rows[Math.max(0, i - 1)];
    const after = rows[Math.min(rows.length - 1, i + 1)];
    const [dy, dz] = [after[0] - before[0], after[1] - before[1]];
    const long = Math.hypot(dy, dz) || 1;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const [c, n] = [Math.cos(a) * wide, Math.sin(a) * high];
      position.push(
        (x + c) * scale,
        (y + (n * dz) / long) * scale + up,
        (z - (n * dy) / long) * scale + along
      );
      if (!i) continue;
      const [p, q] = [i * sides + s, i * sides + ((s + 1) % sides)];
      index.push(p - sides, q - sides, p, q - sides, q, p);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  b.add(g, colour);
}
/** A striped cloth cone, seen from both sides, with a scalloped valance; it sags between its ribs. */
export function tilt(
  b: PlotGeometry,
  at: P3,
  radius: number,
  rise: number,
  gores: number,
  dyes: readonly string[],
  inside: string,
  valance = 0.22
) {
  const [x, y, z] = at;
  const point = (a: number, u: number, off: number): number[] => {
    const rib = Math.abs((((a * gores) / (Math.PI * 2)) % 1) - 0.5) * 2;
    const r = radius * u;
    // A cloth cone hangs in a curve from its peak, and lower between the ribs.
    const h = rise * (1 - u) ** 1.35 - 0.05 * (1 - rib) * u * (1.2 - u) * radius;
    return [x + Math.cos(a) * r, y + h - off, z + Math.sin(a) * r];
  };
  for (let g = 0; g < gores; g++) {
    for (const under of [false, true]) {
      const position: number[] = [];
      const index: number[] = [];
      const [across, down] = [4, 5];
      for (let i = 0; i <= across; i++) {
        const a = ((g + i / across) / gores) * Math.PI * 2;
        for (let k = 0; k <= down; k++)
          position.push(...point(a, 0.02 + (0.98 * k) / down, under ? 0.012 : 0));
        // The valance, longest in the middle of each gore.
        const [px, py, pz] = point(a, 1, 0);
        const drop = valance * (0.62 + 0.38 * Math.sin((Math.PI * i) / across));
        position.push(px, py - drop, pz);
        if (i === across) continue;
        for (let k = 0; k <= down; k++) {
          const p = i * (down + 2) + k;
          const q = p + down + 2;
          if (under) index.push(p, p + 1, q, q, p + 1, q + 1);
          else index.push(p, q, p + 1, q, q + 1, p + 1);
        }
      }
      const cloth = new THREE.BufferGeometry();
      cloth.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      cloth.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
      );
      cloth.setIndex(index);
      cloth.computeVertexNormals();
      b.add(cloth, under ? inside : dyes[g % dyes.length]);
    }
  }
}

/** A soft patch of shade on the paving: middle, half its size, how far it fades out, how dark. */
export type Shade = readonly [
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  soft: number,
  dark: number,
];
/** What keeps the sky's light off the ground under a table or an engine, in one draw. */
export function groundShade(patches: readonly Shade[]): THREE.Mesh {
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const round = 24;
  for (const [x, z, halfX, halfZ, soft, dark] of patches) {
    const first = position.length / 3;
    const corner = Math.min(halfX, halfZ);
    const edge = (a: number, out: number) => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // A box with round ends; a disc when it is as wide as it is deep.
      position.push(
        x + Math.sign(c) * (halfX - corner) * Math.min(1, Math.abs(c) * 4) + c * (corner + out),
        0,
        z + Math.sign(s) * (halfZ - corner) * Math.min(1, Math.abs(s) * 4) + s * (corner + out)
      );
      colour.push(0, 0, 0, out > 0 ? 0 : dark);
    };
    position.push(x, 0, z);
    colour.push(0, 0, 0, dark);
    for (let i = 0; i < round; i++) {
      const a = ((i + 0.5) / round) * Math.PI * 2;
      edge(a, -Math.min(soft, corner * 0.6));
      edge(a, soft);
      const p = first + 1 + i * 2;
      const q = first + 1 + ((i + 1) % round) * 2;
      index.push(first, q, p, p, q, q + 1, p, q + 1, p + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  g.setIndex(index);
  const { factor, units } = POLYGON_OFFSET.exteriorOverlay;
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      name: 'rare-day-ground-shade',
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: factor,
      polygonOffsetUnits: units,
    })
  );
  mesh.name = 'rare-day-ground-shade';
  mesh.position.y = 0.015;
  mesh.raycast = () => {};
  return mesh;
}

/**
 * Metres from the middle of a rare day at which its plain shapes stand in, out and back,
 * and past which they cast no shadow but the soft one under them.
 */
export const AFAR = { out: 58, back: 54, shadow: 76 } as const;
const corner = new THREE.Vector3();
/**
 * What `parts` look like from `AFAR` on, in one shape: corners of one colour that lie
 * within `size` metres, a pixel out there, are drawn together, and what folds up is left
 * out. A thin rod keeps its corners, or it would be gone.
 */
export function fromAfar(
  parts: readonly { shape: THREE.BufferGeometry; at?: THREE.Matrix4; dye?: THREE.Color }[],
  size = 0.09
): THREE.BufferGeometry {
  const [position, colour, index]: number[][] = [[], [], []];
  for (const { shape, at = new THREE.Matrix4(), dye } of parts) {
    const { position: p, color: c } = shape.attributes;
    const pieces = new Map<string, number>();
    const to = new Uint32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      corner.fromBufferAttribute(p, i).applyMatrix4(at);
      const own = [0, 1, 2].map((k) => c.getComponent(i, k) * (dye?.toArray()[k] ?? 1));
      const key = [
        ...corner.toArray().map((v) => Math.round(v / size)),
        ...own.map((v) => Math.round(v * 9)),
      ].join();
      let piece = pieces.get(key);
      if (piece === undefined) {
        piece = position.length / 3;
        pieces.set(key, piece);
        position.push(...corner.toArray());
        colour.push(...own);
      }
      to[i] = piece;
    }
    const seen = new Set<string>();
    const many = shape.index?.count ?? p.count;
    for (let i = 0; i < many; i += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => to[shape.index?.getX(i + k) ?? i + k]);
      const key = [a, b, d].sort((x, y) => x - y).join();
      if (a === b || b === d || a === d || seen.has(key)) continue;
      seen.add(key);
      index.push(a, b, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  // Flat sides, as the whole shapes have: a face has its own normal.
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

const PLAIN_BULB = new THREE.SphereGeometry(0.056, 5, 4);
/** Shows the whole of something, or from afar its plain shape. */
export class NearOrFar {
  far = false;
  private readonly bulb: THREE.BufferGeometry;
  constructor(
    private readonly middle: THREE.Vector3,
    private readonly whole: readonly THREE.Object3D[],
    private readonly plain: readonly THREE.Object3D[],
    private readonly bulbs: THREE.InstancedMesh
  ) {
    this.bulb = bulbs.geometry;
    this.show();
  }
  step(eye: THREE.Vector3): boolean {
    const away = eye.distanceTo(this.middle);
    const far = away > (this.far ? AFAR.back : AFAR.out);
    for (const thing of this.plain) thing.castShadow = away < AFAR.shadow;
    if (far === this.far) return far;
    this.far = far;
    this.show();
    return far;
  }
  private show() {
    for (const thing of this.whole) thing.visible = !this.far;
    for (const thing of this.plain) thing.visible = this.far;
    this.bulbs.geometry = this.far ? PLAIN_BULB : this.bulb;
  }
  dispose() {
    this.bulb.dispose();
  }
}
