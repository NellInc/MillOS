/**
 * The wheat itself (E7): one patch of a drilled crop, planted many times.
 *
 * A patch covers 0.75 m across the drills by 0.6 m along them, with its straw
 * spread over the ground as it is in a field, so neighbours close up and no
 * bundle shows. Near, it is modelled ears on their own straws standing in front
 * of sheaves cut from the atlas; far, the sheaves alone with the crop's top
 * laid over them, about a sixtieth of the triangles. Both are one draw.
 *
 * Everything is built on first use. A page without the new wheat pays nothing.
 */
import * as THREE from 'three';
import { hash } from '../../utils/textureGenerator';
import {
  earUv,
  leafUv,
  PLAIN_UV,
  SHEAF_HEIGHT,
  SHEAF_LEAVES_ONLY,
  SHEAF_WIDTH,
  sheafUv,
  topsUv,
} from './wheatAtlas';

/** Metres across the drills and along them. */
export const PATCH = { x: 0.75, z: 0.6 } as const;
/** Two of the four drills of a patch, metres either side of its middle. */
const DRILL = 0.19;
/** All four, as a seed drill sets them. */
export const DRILL_ROWS = [-0.281, -0.094, 0.094, 0.281] as const;

type Vec = readonly [number, number, number];

class Plant {
  positions: number[] = [];
  normals: number[] = [];
  colours: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  /** `light` darkens toward the foot of the crop; the hue belongs to the instance. */
  vertex(p: Vec, n: Vec, uv: readonly [number, number], light: number, warm = 1) {
    this.positions.push(p[0], p[1], p[2]);
    const inverse = 1 / Math.max(1e-6, Math.hypot(n[0], n[1], n[2]));
    this.normals.push(n[0] * inverse, n[1] * inverse, n[2] * inverse);
    this.colours.push(light, light * (0.93 + 0.07 * warm), light * (0.82 + 0.18 * warm));
    this.uvs.push(uv[0], uv[1]);
    return this.positions.length / 3 - 1;
  }

  /** Two rows of a strip, bottom to top. */
  band(a: number, b: number, c: number, d: number) {
    this.indices.push(a, b, d, a, d, c);
  }

  /** Called once the sheaves are down: only they cast. See `castSheavesOnly`. */
  endShade() {
    this.shade = this.indices.length;
  }
  shade = Infinity;

  finish(name: string) {
    const g = new THREE.BufferGeometry();
    g.userData.shade = this.shade;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    g.name = name;
    return g;
  }
}

/** Light reaching a height in the crop, 0 at the ground and 1 at the ears. */
const depthOf = (t: number) => 0.24 + 0.76 * Math.min(1, Math.max(0, t)) ** 1.35;

/**
 * A sheaf standing on the ground, in one or two storeys. Its normals lean
 * back and up as the ears do, so both faces take the sky and neither goes black.
 */
function sheaf(
  plant: Plant,
  x: number,
  z: number,
  yaw: number,
  top: number,
  rows: number,
  flip: boolean,
  width = SHEAF_WIDTH,
  scale = 1
) {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  let last = [0, 0];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const y = t * SHEAF_HEIGHT * scale;
    const row_ = [-1, 1].map((side) => {
      const across = (side * width) / 2;
      return plant.vertex(
        [x + cos * across, y, z - sin * across],
        [cos * side * 0.35 + 0.1, 1, -sin * side * 0.35],
        sheafUv(side * (flip ? -1 : 1) * 0.5 + 0.5, t * top),
        depthOf(t * 1.25)
      );
    });
    if (row) plant.band(last[0], last[1], row_[0], row_[1]);
    last = row_;
  }
}

/** Where a straw's tip has bent to, at `t` up its height. */
const bent = (foot: Vec, height: number, dx: number, dz: number, t: number): Vec => [
  foot[0] + dx * t * t,
  height * t,
  foot[2] + dz * t * t,
];

/** A modelled ear: two ranks of grains round a stem that bows over, lit from its own faces. */
function modelledEar(
  plant: Plant,
  base: Vec,
  dx: number,
  dz: number,
  nod: number,
  bearded: boolean
) {
  const flat = Math.hypot(dx, dz) || 1;
  const ox = dx / flat,
    oz = dz / flat; // the way it bows
  const length = 0.112,
    nodes = 6;
  const start = 0.2;
  // Walk the stem as an arc from nearly upright to its nod.
  const along: { p: THREE.Vector3; angle: number }[] = [];
  const p = new THREE.Vector3(...base);
  const step = length / nodes;
  for (let i = 0; i <= nodes; i++) {
    const angle = start + nod * (i / nodes) ** 1.2;
    along.push({ p: p.clone(), angle });
    p.x += Math.sin(angle) * step * ox;
    p.y += Math.cos(angle) * step;
    p.z += Math.sin(angle) * step * oz;
  }
  const up = new THREE.Vector3(),
    side = new THREE.Vector3(),
    out = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    centre = new THREE.Vector3(),
    v = new THREE.Vector3(),
    n = new THREE.Vector3();
  const grain = (i: number, rank: number) => {
    const { p: at, angle } = along[i];
    up.set(Math.sin(angle) * ox, Math.cos(angle), Math.sin(angle) * oz);
    // The ranks stand either side of the bow, turned a little so both show.
    const twist = 0.5 + i * 0.12;
    side.set(-oz, 0, ox);
    out.crossVectors(side, up).normalize();
    side.multiplyScalar(Math.cos(twist)).addScaledVector(out, Math.sin(twist));
    out.crossVectors(side, up);
    const stout = 1 - 0.55 * (i / nodes - 0.36) ** 2;
    const tip = rank === 0;
    axis
      .copy(up)
      .addScaledVector(side, rank * 0.36)
      .normalize();
    const long = step * (tip ? 1.7 : 1.95) * stout,
      thick = 0.0066 * stout;
    centre
      .copy(at)
      .addScaledVector(side, rank * 0.0055 * stout)
      .addScaledVector(up, rank > 0 ? step * 0.42 : 0);
    // A three-sided husk: root, belly at two fifths, tip.
    const light = 0.84 + 0.18 * hash(i * 3 + rank, 5);
    const root = plant.vertex(
      centre.toArray(),
      [side.x * rank - up.x * 0.4, 0.25 + side.y * rank, side.z * rank - up.z * 0.4],
      PLAIN_UV,
      light * 0.62,
      0.55
    );
    const belly = [0, 1, 2].map((k) => {
      const turn = (k / 3) * Math.PI * 2 + (rank < 0 ? Math.PI : 0);
      n.copy(side)
        .multiplyScalar(Math.cos(turn))
        .addScaledVector(out, Math.sin(turn) * 1.15);
      v.copy(centre)
        .addScaledVector(axis, long * 0.42)
        .addScaledVector(n, thick);
      return plant.vertex(v.toArray(), [n.x, n.y + 0.2, n.z], PLAIN_UV, light, 0.8);
    });
    v.copy(centre).addScaledVector(axis, long);
    const end = plant.vertex(
      v.toArray(),
      [axis.x + side.x * rank * 0.5, axis.y, axis.z + side.z * rank * 0.5],
      PLAIN_UV,
      light * 1.1,
      1
    );
    for (let k = 0; k < 3; k++) {
      const a = belly[k],
        b = belly[(k + 1) % 3];
      plant.indices.push(root, a, b, end, b, a);
    }
    // The beard: a hair from each husk, long on red wheat and a stub on the rest.
    if (!bearded && i < nodes - 2) return;
    const hair = bearded ? 0.05 + 0.022 * (1 - i / nodes) : 0.02;
    const root2 = v.clone();
    const a = plant.vertex(root2.toArray(), up.toArray(), PLAIN_UV, 1.02);
    const b = plant.vertex(
      root2.clone().addScaledVector(out, 0.0022).toArray(),
      up.toArray(),
      PLAIN_UV,
      1.02
    );
    const c = plant.vertex(
      root2
        .clone()
        .addScaledVector(axis, hair)
        .addScaledVector(up, hair * 0.4)
        .toArray(),
      up.toArray(),
      PLAIN_UV,
      1.1
    );
    plant.indices.push(a, b, c);
  };
  for (let i = 0; i < nodes; i++) for (const rank of [-1, 1]) grain(i, rank);
  grain(nodes, 0);
}

/** A straw of three sides in two lengths, its foot in the ground. */
function straw(plant: Plant, foot: Vec, height: number, dx: number, dz: number) {
  let last: number[] = [];
  for (let ring = 0; ring <= 2; ring++) {
    const t = ring / 2;
    const [x, y, z] = bent(foot, height, dx, dz, t);
    const r = 0.0046 - 0.0018 * t;
    const now = [0, 1, 2].map((k) => {
      const a = (k / 3) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      return plant.vertex([x + c * r, y, z + s * r], [c, 0.5, s], PLAIN_UV, depthOf(t) * 0.94, 0.8);
    });
    if (ring)
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        plant.indices.push(last[k], now[k], last[j], last[j], now[k], now[j]);
      }
    last = now;
  }
}

/** A flat straw with an ear from the atlas, folded down its middle. */
function drawnStraw(plant: Plant, foot: Vec, height: number, dx: number, dz: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let last = [0, 0];
  for (let row = 0; row <= 2; row++) {
    const t = row / 2;
    const [x, y, z] = bent(foot, height, dx, dz, t);
    const w = 0.0048 - 0.0018 * t;
    const now = [-1, 1].map((k) =>
      plant.vertex(
        [x + c * w * k, y, z + s * w * k],
        [c * k * 0.4, 1, s * k * 0.4],
        PLAIN_UV,
        depthOf(t) * 0.92
      )
    );
    if (row) plant.band(last[0], last[1], now[0], now[1]);
    last = now;
  }
  const [x, y, z] = bent(foot, height, dx, dz, 1);
  const lean = 0.05;
  const rows = [0, 1].map((t) =>
    [-1, 0, 1].map((k) =>
      plant.vertex(
        [
          x + c * k * 0.0175 + dx * t * 0.5 - s * (1 - Math.abs(k)) * 0.008,
          y - 0.006 + t * 0.15,
          z + s * k * 0.0175 + dz * t * 0.5 + c * (1 - Math.abs(k)) * 0.008 + lean * t * 0.2,
        ],
        [c * k * 0.6 - s * 0.3, 0.8, s * k * 0.6 + c * 0.3],
        earUv(0.5 + k * 0.5, t),
        0.98
      )
    )
  );
  plant.band(rows[0][0], rows[0][1], rows[1][0], rows[1][1]);
  plant.band(rows[0][1], rows[0][2], rows[1][1], rows[1][2]);
}

/** A leaf that rises from its joint, folds and hangs. */
function leaf(plant: Plant, from: Vec, yaw: number, length: number, rise: number, light: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const way: [number, number][] = [
    [0, 0],
    [0.48, rise],
    [1, rise * 0.1 - 0.35 * length],
  ];
  let last = [0, 0];
  way.forEach(([out, lift], row) => {
    const w = 0.0075 * (row === 2 ? 0.2 : 1);
    const now = [-1, 1].map((k) =>
      plant.vertex(
        [
          from[0] + c * out * length - s * w * k,
          from[1] + lift,
          from[2] + s * out * length + c * w * k,
        ],
        [c * (out - 0.4) - s * k * 0.3, 1, s * (out - 0.4) + c * k * 0.3],
        leafUv(0.5 + k * 0.42, row / 2),
        light,
        0.6
      )
    );
    if (row) plant.band(last[0], last[1], now[0], now[1]);
    last = now;
  });
}

/** The sheaves of a near patch: one along each drill, two leaning across. */
function sheaves(plant: Plant, top: number, scale: number) {
  const quarter = Math.PI / 2;
  sheaf(plant, -DRILL, 0.02, quarter + 0.1, top, 2, false, SHEAF_WIDTH, scale);
  sheaf(plant, DRILL, -0.03, quarter - 0.12, top, 2, true, SHEAF_WIDTH, scale * 0.97);
  sheaf(plant, 0.03, -0.15, 0.24, top, 2, false, SHEAF_WIDTH, scale * 0.98);
  sheaf(plant, -0.02, 0.16, -0.3, top, 2, true, SHEAF_WIDTH, scale * 1.01);
}

/** A ripe or ripening patch up close. */
function nearPatch(bearded: boolean) {
  const plant = new Plant();
  sheaves(plant, 1, 1);
  plant.endShade();
  for (let i = 0; i < 14; i++) {
    const drill = i % 2 ? 1 : -1;
    const x = drill * DRILL + (hash(i, 101) - 0.5) * 0.24,
      z = ((i + 0.5) / 14 - 0.5) * PATCH.z + (hash(i, 103) - 0.5) * 0.05;
    const height = 0.9 + 0.21 * hash(i, 107);
    const turn = hash(i, 109) * Math.PI * 2;
    const lean = 0.03 + 0.07 * hash(i, 113);
    // They share a set to the east, as a crop does after a wet week.
    const dx = Math.cos(turn) * lean + 0.035,
      dz = Math.sin(turn) * lean + 0.015;
    if (i % 5 < 2) {
      straw(plant, [x, 0, z], height, dx, dz);
      modelledEar(
        plant,
        bent([x, 0, z], height, dx, dz, 1),
        dx,
        dz,
        0.45 + 1.25 * hash(i, 127),
        bearded
      );
      const t = 0.42 + 0.2 * hash(i, 131);
      leaf(plant, bent([x, 0, z], height, dx, dz, t), turn + 1, 0.22, 0.075, 0.74);
    } else drawnStraw(plant, [x, 0, z], height * 0.97, dx, dz, turn);
  }
  return plant.finish(bearded ? 'wheat-near-red' : 'wheat-near');
}

/** Before the ears: leaves and stems, drawn at the ripe height and scaled down. */
function nearLeafy() {
  const plant = new Plant();
  sheaves(plant, SHEAF_LEAVES_ONLY, 0.76);
  plant.endShade();
  for (let i = 0; i < 16; i++) {
    const x = (i % 2 ? 1 : -1) * DRILL + (hash(i, 201) - 0.5) * 0.2,
      z = ((i + 0.5) / 16 - 0.5) * PATCH.z;
    leaf(
      plant,
      [x, 0.3 + 0.42 * hash(i, 203), z],
      hash(i, 207) * Math.PI * 2,
      0.3,
      0.2 + 0.1 * hash(i, 211),
      0.72 + 0.28 * hash(i, 213)
    );
  }
  return plant.finish('wheat-near-leafy');
}

/** Seedlings: tufts of blades in two clean drills, at their real height of a hand. */
function seedlings(near: boolean) {
  const plant = new Plant();
  const tufts = near ? 5 : 3;
  DRILL_ROWS.forEach((row, drill) => {
    for (let i = 0; i < tufts; i++) {
      const id = i + drill * 40;
      const x = row + (hash(id, 301) - 0.5) * 0.035,
        z = ((i + 0.5) / tufts - 0.5) * PATCH.z + (hash(id, 303) - 0.5) * 0.03;
      const blades = near ? 4 : 2;
      for (let b = 0; b < blades; b++) {
        const yaw = b * 2.4 + hash(id, 307 + b) * 1.4;
        const c = Math.cos(yaw),
          s = Math.sin(yaw);
        const h = 0.1 + 0.05 * hash(id, 311 + b),
          out = 0.035 + 0.035 * hash(id, 317 + b);
        const w = near ? 0.0055 : 0.016;
        const foot = [-1, 1].map((k) =>
          plant.vertex([x - s * w * k, 0, z + c * w * k], [c * 0.3, 1, s * 0.3], PLAIN_UV, 0.62)
        );
        const waist = [-1, 1].map((k) =>
          plant.vertex(
            [x + c * out * 0.4 - s * w * k * 0.9, h * 0.66, z + s * out * 0.4 + c * w * k * 0.9],
            [c * 0.4, 1, s * 0.4],
            PLAIN_UV,
            0.9
          )
        );
        const tip = plant.vertex(
          [x + c * out, h, z + s * out],
          [c * 0.6, 1, s * 0.6],
          PLAIN_UV,
          1.08
        );
        plant.band(foot[0], foot[1], waist[0], waist[1]);
        plant.indices.push(waist[0], waist[1], tip);
      }
    }
  });
  return plant.finish(near ? 'wheat-seedlings' : 'wheat-far-seedlings');
}

/** A patch from beyond the near range: three sheaves under the crop's own top. */
function farPatch(eared: boolean) {
  const plant = new Plant();
  const top = eared ? 1 : SHEAF_LEAVES_ONLY;
  const scale = eared ? 1 : 0.76;
  sheaf(plant, 0, 0, Math.PI / 2 + 0.16, top, 1, false, SHEAF_WIDTH, scale);
  sheaf(plant, 0.02, -0.16, 0.2, top, 1, true, SHEAF_WIDTH, scale);
  sheaf(plant, -0.02, 0.15, -0.22, top, 1, false, SHEAF_WIDTH, scale * 0.98);
  // The top, a shallow tent just under the ears, so height never opens the crop to the soil.
  const lid = eared ? 0.87 : 0.62;
  const corners = [-1, 1].flatMap((z) =>
    [-1, 1].map((x) =>
      plant.vertex(
        [x * PATCH.x * 0.53, lid + 0.03 * x * z, z * PATCH.z * 0.54],
        [x * 0.12, 1, z * 0.12],
        topsUv(x * 0.5 + 0.5, z * 0.5 + 0.5),
        1
      )
    )
  );
  plant.band(corners[2], corners[3], corners[0], corners[1]);
  return plant.finish(eared ? 'wheat-far' : 'wheat-far-leafy');
}

/**
 * A clump of the crop's own edge, its +x out of the field: thin straws of every
 * height that lean and flop past the drills, a half-height sheaf behind them,
 * and dead leaves over the foot, so the crop ends as a crop and not as a wall.
 */
export function fringeGeometry(): THREE.BufferGeometry {
  let g = built.get('fringe');
  if (g) return g;
  const plant = new Plant();
  sheaf(plant, -0.02, 0, Math.PI / 2 + 0.2, 1, 2, true, 0.62, 0.8);
  // The sheaf leans out from its foot.
  for (let i = 0; i < plant.positions.length; i += 3)
    plant.positions[i] += 0.16 * (plant.positions[i + 1] / SHEAF_HEIGHT) ** 1.4;
  for (let i = 0; i < 11; i++) {
    const z = ((i + 0.5) / 11 - 0.5) * 0.58 + (hash(i, 731) - 0.5) * 0.06,
      x = 0.02 + 0.2 * hash(i, 733) ** 1.6;
    const height = 0.42 + 0.56 * hash(i, 735);
    const lean = 0.08 + 0.3 * hash(i, 737) ** 2;
    const turn = (hash(i, 739) - 0.5) * 2;
    drawnStraw(
      plant,
      [x, 0, z],
      height,
      Math.cos(turn) * lean,
      Math.sin(turn) * lean,
      hash(i, 741) * Math.PI
    );
  }
  for (let i = 0; i < 9; i++) {
    const turn = (hash(i, 743) - 0.5) * 2.4;
    leaf(
      plant,
      [0.02 + 0.12 * hash(i, 745), 0.03 + 0.2 * hash(i, 747) ** 2, (hash(i, 749) - 0.5) * 0.6],
      turn,
      0.2 + 0.16 * hash(i, 751),
      0.05,
      0.42 + 0.3 * hash(i, 753)
    );
  }
  // Nothing under the ground, whatever a leaf hangs to.
  for (let i = 1; i < plant.positions.length; i += 3)
    plant.positions[i] = Math.max(0.004, plant.positions[i]);
  g = plant.finish('wheat-fringe');
  built.set('fringe', g);
  return g;
}

/** The hues of the margin, linear. */
const POPPY = [0.5, 0.032, 0.014] as const,
  POPPY_DEEP = [0.2, 0.01, 0.008] as const,
  CORNFLOWER = [0.075, 0.115, 0.52] as const;

/**
 * One clump of a field's edge: grass in tufts, some gone to seed, poppies on
 * thin bent stems, and a cornflower. Its colours are its own, so the instance
 * colour only says the season. The grass is first in the index:
 * `MARGIN_GRASS` triangles draw it without the flowers.
 */
export function marginGeometry(): THREE.BufferGeometry {
  let g = built.get('margin');
  if (g) return g;
  const plant = new Plant();
  /** A strip that rises and bows over: `out` metres sideways, `fall` of its height lost at the tip. */
  const blade = (
    x: number,
    z: number,
    yaw: number,
    h: number,
    out: number,
    w: number,
    foot: Vec,
    tip: Vec,
    fall = 0.18,
    rows = 3
  ) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let last = [0, 0];
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const wide = w * (t < 0.5 ? 0.8 + 0.4 * t : 2 * (1 - t) + 0.06);
      const now = [-1, 1].map((k) => {
        const i = plant.vertex(
          [
            x + c * out * t * t - s * wide * k,
            h * (t - fall * t * t * t),
            z + s * out * t * t + c * wide * k,
          ],
          [c * 0.4 - s * k * 0.3, 1, s * 0.4 + c * k * 0.3],
          PLAIN_UV,
          1
        );
        for (let n = 0; n < 3; n++)
          plant.colours[i * 3 + n] = (foot[n] + (tip[n] - foot[n]) * t) * (1 + 0.1 * k);
        return i;
      });
      if (row) plant.band(last[0], last[1], now[0], now[1]);
      last = now;
    }
  };
  const around = (i: number, salt: number, reach = 0.36): [number, number, number] => {
    const a = hash(i, salt) * Math.PI * 2,
      r = reach * Math.sqrt(hash(i, salt + 1));
    return [Math.cos(a) * r, Math.sin(a) * r, a];
  };
  // Five tufts of fine blades, each springing from one foot.
  for (let tuft = 0; tuft < 5; tuft++) {
    const [x, z] = around(tuft, 701, 0.34);
    const strong = 0.7 + 0.5 * hash(tuft, 703);
    const dry = hash(tuft, 704);
    for (let b = 0; b < 9; b++) {
      const id = tuft * 9 + b;
      const yaw = b * 2.4 + hash(id, 705);
      const seeded = b === 8;
      blade(
        x + Math.cos(yaw) * 0.025,
        z + Math.sin(yaw) * 0.025,
        yaw,
        (seeded ? 0.62 : 0.2 + 0.24 * hash(id, 706)) * strong,
        seeded ? 0.1 : 0.08 + 0.2 * hash(id, 707),
        seeded ? 0.003 : 0.0064,
        [0.05, 0.075, 0.018],
        seeded ? [0.42, 0.33, 0.15] : [0.17 + 0.16 * dry, 0.235 + 0.05 * dry, 0.055],
        seeded ? 0.05 : 0.34,
        seeded ? 2 : 3
      );
      if (!seeded) continue;
      // The seed head: a soft spindle, two crossed slips.
      const tipX = x + Math.cos(yaw) * 0.125,
        tipZ = z + Math.sin(yaw) * 0.125,
        tipY = 0.55 * strong;
      for (const turn of [0, 1.57])
        blade(
          tipX,
          tipZ,
          yaw + turn,
          0.11,
          0.02,
          0.0075,
          [0.3, 0.23, 0.1],
          [0.46, 0.36, 0.17],
          0,
          2
        );
      for (let v = plant.positions.length - 36; v < plant.positions.length; v += 3)
        plant.positions[v + 1] += tipY;
    }
  }
  MARGIN_GRASS = plant.indices.length;
  /** A flower on its stem's end. `cup` 1 shut like a goblet, 0 open flat; `nod` tips it over. */
  const bloom = (
    at: Vec,
    yaw: number,
    petals: number,
    reach: number,
    cup: number,
    nod: number,
    hue: Vec,
    deep: Vec
  ) => {
    const axis = new THREE.Vector3(
      Math.cos(yaw) * Math.sin(nod),
      Math.cos(nod),
      Math.sin(yaw) * Math.sin(nod)
    );
    const side = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw)),
      fore = new THREE.Vector3().crossVectors(side, axis);
    const point = (turn: number, r: number, up: number, colour: Vec, light: number) => {
      const c = Math.cos(turn) * r,
        s = Math.sin(turn) * r;
      const i = plant.vertex(
        [
          at[0] + side.x * c + fore.x * s + axis.x * up,
          at[1] + side.y * c + fore.y * s + axis.y * up,
          at[2] + side.z * c + fore.z * s + axis.z * up,
        ],
        [
          axis.x - side.x * Math.cos(turn) * 0.5,
          axis.y + 0.4,
          axis.z - side.z * Math.cos(turn) * 0.5,
        ],
        PLAIN_UV,
        1
      );
      for (let n = 0; n < 3; n++) plant.colours[i * 3 + n] = colour[n] * light;
      return i;
    };
    const heart = point(0, 0, 0, deep, 0.5);
    for (let k = 0; k < petals; k++) {
      const mid = ((k + 0.5) / petals) * Math.PI * 2;
      const half = (Math.PI / petals) * 1.12;
      // Each petal a shallow bowl, its rim uneven, one behind the next.
      const inner = [-1, 1].map((n) =>
        point(mid + n * half * 0.8, reach * 0.55, reach * (0.1 + 0.55 * cup), deep, 1.3)
      );
      const rim = [-1, 0, 1].map((n) =>
        point(
          mid + n * half,
          reach * (1 - 0.35 * cup) * (n ? 0.9 : 1.05),
          reach * (0.16 + 0.95 * cup) * (n ? 0.9 : 1.06) + 0.002 * (k % 2),
          hue,
          0.8 + 0.3 * hash(k * 3 + n, 761) + 0.1 * n
        )
      );
      plant.indices.push(heart, inner[1], inner[0]);
      plant.indices.push(
        inner[0],
        inner[1],
        rim[1],
        inner[0],
        rim[1],
        rim[0],
        inner[1],
        rim[2],
        rim[1]
      );
    }
  };
  const stem = [0.08, 0.12, 0.035] as const,
    stemTip = [0.16, 0.22, 0.07] as const;
  for (let i = 0; i < 4; i++) {
    const [x, z, a] = around(i, 721, 0.27);
    const poppy = i < 3;
    const h = poppy ? 0.36 + 0.24 * hash(i, 725) : 0.42;
    const out = 0.05 + 0.07 * hash(i, 727);
    blade(x, z, a, h, out, 0.0028, stem, stemTip, 0.06, 3);
    // Leaves on the lower half of the stem.
    for (let l = 0; l < 2; l++)
      blade(
        x,
        z,
        a + 1.7 + l * 2.6,
        0.13 + 0.06 * l,
        0.11,
        0.008,
        stem,
        [0.12, 0.17, 0.055],
        0.5,
        2
      );
    const top: Vec = [x + Math.cos(a) * out, h * 0.94, z + Math.sin(a) * out];
    if (!poppy) bloom(top, a, 7, 0.017, 0.35, 0.5, CORNFLOWER, [0.05, 0.02, 0.16]);
    else if (i === 1) bloom([top[0], top[1] - 0.012, top[2]], a, 3, 0.012, 1.2, 2.5, stemTip, stem);
    else
      bloom(
        top,
        a,
        4,
        0.031 + 0.007 * hash(i, 729),
        0.42 + 0.35 * hash(i, 731),
        0.35 + 0.5 * hash(i, 733),
        POPPY,
        POPPY_DEEP
      );
  }
  g = plant.finish('wheat-margin');
  built.set('margin', g);
  return g;
}
/** Length of the grass in the margin's index, known once it is built. */
export let MARGIN_GRASS = 0;

export type WheatStage = 'seedlings' | 'leafy' | 'eared';
const built = new Map<string, THREE.BufferGeometry>();

/**
 * The plant for a stage of the year, shared by every plot. `eared` and `leafy`
 * are drawn at the ripe height, 1.05 m to the ears; seedlings at their own.
 */
export function wheatGeometry(stage: WheatStage, near: boolean, red = false) {
  const key = `${stage}-${near}-${near && stage === 'eared' && red}`;
  let g = built.get(key);
  if (!g) {
    g =
      stage === 'seedlings'
        ? seedlings(near)
        : near
          ? stage === 'eared'
            ? nearPatch(red)
            : nearLeafy()
          : farPatch(stage === 'eared');
    built.set(key, g);
  }
  return g;
}

export const wheatStageAt = (height: number, ears: number): WheatStage =>
  ears > 0.02 ? 'eared' : height > 0.24 ? 'leafy' : 'seedlings';

/** The stage a height and the ears call for, and the Y scale that draws that height. */
export function wheatStage(height: number, ears: number): { stage: WheatStage; scale: number } {
  const stage = wheatStageAt(height, ears);
  if (stage === 'seedlings') return { stage, scale: Math.max(0.001, height / 0.13) };
  // The eared plant is a head taller than the leafy one, and starts at its height.
  return { stage, scale: stage === 'eared' ? height * (0.8 + 0.2 * ears) : height };
}

/** How much of its height the crop's loose edge has: it comes up as the first ears do. */
export const fringeRise = (ears: number) => Math.min(1, ears / 0.35);

const GREEN = new THREE.Color('#7a9c5e'),
  WINTER = new THREE.Color('#6a9058'),
  JUNE = new THREE.Color('#90a86e'),
  TURNING = new THREE.Color('#c3b36c'),
  GOLD = new THREE.Color('#e6c284'),
  PALE = new THREE.Color('#f0d6a4'),
  RED = new THREE.Color('#dcb283'),
  RED_PALE = new THREE.Color('#e9c79c');

/**
 * The colour of one patch of crop. `late` is 0 to 1: how far behind its
 * neighbours this patch ripens, which in ripe wheat is only a shade of gold.
 */
export function wheatTint(
  out: THREE.Color,
  { height, ripeness, ears }: { height: number; ripeness: number; ears: number },
  late: number,
  red = false
) {
  out.copy(WINTER).lerp(GREEN, Math.min(1, Math.max(0, (height - 0.13) / 0.3)));
  out.lerp(JUNE, ears);
  // Each patch takes three fifths of the time to turn, the late ones starting last.
  const turn = Math.min(1, Math.max(0, (ripeness - 0.4 * late) / 0.6));
  if (turn > 0) {
    if (turn < 0.5) out.lerp(TURNING, turn * 2);
    else out.copy(TURNING).lerp(red ? RED : GOLD, turn * 2 - 1);
    const shade = red ? RED_PALE : PALE;
    out.lerp(shade, turn * turn * (0.75 - late) * 0.8 * Number(late < 0.75));
  }
  // Thin land and good land: a tenth in tone, in drifts a dozen metres across.
  return out.multiplyScalar(1.05 - 0.11 * late);
}

/**
 * The sheaves alone cast the crop's shadow: 16 triangles a patch in place of
 * 674, and nobody can tell the shadow of a drawn ear from that of a modelled
 * one. The sheaves come first in the index, so the pass draws a shorter run.
 */
export function castSheavesOnly(mesh: THREE.Mesh) {
  mesh.onBeforeShadow = (_, __, ___, ____, geometry) => {
    const { shade } = geometry.userData as { shade?: number };
    if (shade !== undefined) geometry.setDrawRange(0, shade);
  };
  mesh.onAfterShadow = (_, __, ___, ____, geometry) => geometry.setDrawRange(0, Infinity);
}
