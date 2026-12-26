import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';

/**
 * A knee-length working coat (C8): long sleeves over the shirt's short ones, and a
 * skirt that hangs from the widest part of whoever wears it instead of following
 * the legs like shorts. Buttoned to the hip, one front lapped over the other and
 * open below. Cut after the figure is on (workerBuild.ts), so it fits every body.
 *
 * Working if it lies outside shirt and trousers all round, its two fronts part with
 * the knees, and the back stays one piece.
 */
/** C9: the hem of the same coat cut as a jacket. */
const JACKET_HEM = { masculine: 0.8, feminine: 0.86 } as const;
const CUT = {
  // `arm`: how far out the sleeve is let in, short of the shirt's own turned cuff.
  masculine: { top: 1.25, belt: 1.05, hip: 0.97, hem: 0.575, axisY: 1.432, fork: 0.9, arm: 0.202 },
  feminine: { top: 1.25, belt: 1.1, hip: 1.03, hem: 0.6, axisY: 1.443, fork: 0.96, arm: 0.184 },
} as const;

/** Round the skirt from one front edge to the other, degrees, 0 straight ahead. */
const FROM = -9,
  TO = 367;
const COLUMNS = 34,
  ROWS = 16;
const RING_Z = 0.05;
const SLEEVE_COLUMNS = 16;

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

type Weights = Map<number, number>;

interface Donor {
  p: THREE.Vector3;
  joints: number[];
  weights: number[];
  /** Of the arm itself, not of the sleeve on it. */
  bare: boolean;
}
/** One triangle of what is worn beneath: corners, their normals and what carries them. */
interface Wall {
  p: THREE.Vector3[];
  n: THREE.Vector3[];
  w: Weights[];
}
const crosses = ({ p: [a, b, c] }: Wall, axis: 'x' | 'y', at: number) =>
  Math.min(a[axis], b[axis], c[axis]) <= at && Math.max(a[axis], b[axis], c[axis]) >= at;
const armAxis = (body: WorkerBodyType, x: number) =>
  mix(0.06, body === 'masculine' ? 0.086 : 0.092, step(x, 0.33, 0.57));

/**
 * Once the coat is cut, the arm and short sleeve wholly inside its sleeve are left out,
 * or a bent arm would push them through it, and the shirt's tail draws in.
 */
export function tuckUnderCoat(geometry: THREE.BufferGeometry, body: WorkerBodyType): void {
  const cut = CUT[body];
  const { position } = geometry.attributes;
  const order = geometry.index;
  const covered = (v: number) => {
    const s = Math.abs(position.getX(v));
    return s > cut.arm + 0.004 && s < 0.5 && position.getY(v) > 1.3;
  };
  const seen: number[] = [];
  for (let i = 0; i < (order?.count ?? position.count); i += 3) {
    const corners = [0, 1, 2].map((c) => order?.getX(i + c) ?? i + c);
    if (!corners.every(covered)) seen.push(...corners);
  }
  geometry.setIndex(seen);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i) - RING_Z;
    const s = Math.abs(x);
    if (y > 1.3 && s > cut.arm + 0.006 && s < 0.32) {
      // What is left of the shoulder's own triangles, just past the seam.
      const axisZ = armAxis(body, s) - RING_Z,
        up = y - cut.axisY,
        along = z - axisZ;
      const keep = 1 - 0.005 / Math.max(0.03, Math.hypot(up, along));
      position.setY(i, cut.axisY + up * keep);
      position.setZ(i, RING_Z + axisZ + along * keep);
      continue;
    }
    const out = Math.hypot(x, z);
    if (y >= cut.top || out < 0.03) continue;
    const keep = 1 - (0.014 / out) * step(cut.top - y, 0.002, 0.04);
    position.setX(i, x * keep);
    position.setZ(i, RING_Z + z * keep);
  }
  position.needsUpdate = true;
}

function blend(a: Weights, b: Weights, t: number): Weights {
  const out: Weights = new Map();
  for (const [j, w] of a) out.set(j, w * (1 - t));
  for (const [j, w] of b) out.set(j, (out.get(j) ?? 0) + w * t);
  return out;
}

export function createWarehouseCoat(
  source: THREE.SkinnedMesh,
  body: WorkerBodyType,
  jacket = false
): THREE.BufferGeometry | null {
  const cut = jacket ? { ...CUT[body], hem: JACKET_HEM[body] } : CUT[body];
  const bones = source.skeleton.bones;
  const joint = (name: string) => bones.findIndex((bone) => bone.name === name);
  const hips = joint('Hips'),
    legs = [joint('UpperLegR'), joint('UpperLegL')],
    wrists = [joint('WristR'), joint('WristL')];
  if ([hips, ...legs, ...wrists].some((j) => j < 0 || j > 255)) return null;
  const rest = (j: number) =>
    new THREE.Vector3().setFromMatrixPosition(source.skeleton.boneInverses[j].clone().invert());

  // What is worn already, and the arms, in the one bind frame they share.
  const trunk: Donor[] = [],
    arms: Donor[] = [],
    walls: Wall[] = [],
    shoulders: Wall[] = [];
  source.parent?.parent?.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (
      !mesh.isSkinnedMesh ||
      mesh.skeleton !== source.skeleton ||
      !mesh.bindMatrix.equals(source.bindMatrix) ||
      !/Worker_(Body|Legs)$/.test(mesh.parent?.name ?? '')
    )
      return;
    const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !normal || !skinIndex || !skinWeight) return;
    let inner = Infinity;
    for (let i = 0; i < position.count; i++)
      if (position.getY(i) > 1.3 && Math.abs(position.getX(i)) > 0.12)
        inner = Math.min(inner, Math.abs(position.getX(i)));
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i);
      const s = Math.abs(p.x);
      const low = p.y < cut.top + 0.05 && p.y > cut.hem - 0.05 && s < 0.3;
      if (!low && !(s > 0.19 && s < 0.6 && p.y > 1.3)) continue;
      const donor: Donor = { p, joints: [], weights: [], bare: inner > 0.21 };
      for (let c = 0; c < 4; c++) {
        const weight = skinWeight.getComponent(i, c);
        if (weight <= 0) continue;
        donor.joints.push(skinIndex.getComponent(i, c));
        donor.weights.push(weight);
      }
      (low ? trunk : arms).push(donor);
    }
    const order = mesh.geometry.index;
    for (let i = 0; i < (order?.count ?? position.count); i += 3) {
      const corners = [0, 1, 2].map((c) => order?.getX(i + c) ?? i + c);
      const p = corners.map((v) => new THREE.Vector3().fromBufferAttribute(position, v));
      const near = p.some((v) => Math.abs(v.x) > 0.16 && Math.abs(v.x) < 0.32 && v.y > 1.3);
      const waist =
        p.some((v) => v.y > cut.belt - 0.02 && v.y < cut.top + 0.06) &&
        p.every((v) => Math.abs(v.x) < 0.24);
      if (!near && !waist) continue;
      const n = corners.map((v) => new THREE.Vector3().fromBufferAttribute(normal, v));
      const w = corners.map((v) => {
        const own: Weights = new Map();
        for (let c = 0; c < 4; c++) {
          const share = skinWeight.getComponent(v, c);
          const j = skinIndex.getComponent(v, c);
          if (share > 0) own.set(j, (own.get(j) ?? 0) + share);
        }
        return own;
      });
      if (near) shoulders.push({ p, n, w });
      if (waist) walls.push({ p, n, w });
    }
  });
  if (trunk.length < 100 || arms.length < 100) return null;
  const weightsAt = (from: readonly Donor[], x: number, y: number, z: number): Weights => {
    let best: Donor | null = null,
      least = Infinity;
    for (const donor of from) {
      const d = (donor.p.x - x) ** 2 + (donor.p.y - y) ** 2 + (donor.p.z - z) ** 2;
      if (d < least) {
        least = d;
        best = donor;
      }
    }
    return new Map(best!.joints.map((j, i) => [j, best!.weights[i]]));
  };

  const position: number[] = [],
    colour: number[] = [],
    skinIndex: number[] = [],
    skinWeight: number[] = [],
    index: number[] = [];
  const emit = (x: number, y: number, z: number, weights: Weights, tone: number) => {
    const kept = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = kept.reduce((sum, [, w]) => sum + w, 0);
    position.push(x, y, z);
    colour.push(tone, tone, tone);
    for (let c = 0; c < 4; c++) {
      skinIndex.push(kept[c]?.[0] ?? 0);
      skinWeight.push((kept[c]?.[1] ?? 0) / total);
    }
    return position.length / 3 - 1;
  };
  // Where it comes out from beneath, the coat takes the light as the cloth it leaves does.
  const joins: { vertex: number; n: THREE.Vector3; share: number }[] = [];
  const ray = new THREE.Ray(),
    hit = new THREE.Vector3(),
    bary = new THREE.Vector3(),
    facing = new THREE.Vector3();
  let bearing: Weights = new Map();
  /** How far out the cloth beneath stands along the ray, which way it faces and what carries it. */
  const cast = (from: readonly Wall[]) => {
    let reach = 0;
    for (const { p, n, w } of from) {
      if (!ray.intersectTriangle(p[0], p[1], p[2], false, hit)) continue;
      const d = hit.distanceTo(ray.origin);
      if (d <= reach) continue;
      reach = d;
      THREE.Triangle.getBarycoord(hit, p[0], p[1], p[2], bary);
      facing
        .set(0, 0, 0)
        .addScaledVector(n[0], bary.x)
        .addScaledVector(n[1], bary.y)
        .addScaledVector(n[2], bary.z)
        .normalize();
      const ab = bary.x + bary.y;
      bearing = blend(ab > 1e-6 ? blend(w[0], w[1], bary.y / ab) : w[2], w[2], bary.z);
    }
    return reach;
  };
  const grid = (columns: number, rows: number, start: number, flip = false) => {
    for (let r = 1; r < rows; r++)
      for (let c = 1; c < columns; c++) {
        const d = start + r * columns + c,
          b = d - columns;
        if (flip) index.push(b - 1, b, d - 1, d - 1, b, d);
        else index.push(b - 1, d - 1, b, b, d - 1, d);
      }
  };

  // Sleeves: a tube on the arm, let out over the end of the short sleeve beneath.
  for (const side of [-1, 1]) {
    const own = arms.filter((d) => d.p.x * side > 0);
    const wrist = Math.abs(rest(wrists[side > 0 ? 1 : 0]).x) + 0.008;
    const at = [
      cut.arm - 0.004,
      cut.arm,
      cut.arm + 0.012,
      0.24,
      0.285,
      0.315,
      0.335,
      0.358,
      0.4,
      0.46,
      0.515,
      wrist - 0.008,
      wrist,
      wrist - 0.004,
    ];
    let last: number[] = [];
    const tube = at.map((x, r) => {
      const axisZ = armAxis(body, x);
      const band = own.filter((d) => d.bare && Math.abs(Math.abs(d.p.x) - x) < 0.03);
      const beneath = x < 0.29 ? shoulders.filter((w) => crosses(w, 'x', side * x)) : [];
      const ring: number[] = [];
      const cells = Array.from({ length: SLEEVE_COLUMNS + 1 }, (_, c) => {
        const a = (c / SLEEVE_COLUMNS) * Math.PI * 2;
        const uy = Math.cos(a),
          uz = Math.sin(a);
        ray.origin.set(side * x, cut.axisY, axisZ);
        ray.direction.set(0, uy, uz);
        const cloth = cast(beneath);
        let reach = 0.03;
        // It lies as the shirt does where it leaves it; from there it comes in slowly to the arm.
        if (r < 3 && cloth) reach = cloth;
        else {
          for (const { p } of band)
            reach = Math.max(reach, (p.y - cut.axisY) * uy + (p.z - axisZ) * uz);
          if (r && x < 0.45) reach = Math.max(reach, last[c] - 0.16 * (x - at[r - 1]));
        }
        ring.push(reach);
        // It comes out from under the shoulder seam, and the cuff turns back inside.
        const radius =
          reach + (r === at.length - 1 ? -0.004 : ([-0.012, 0.0025, 0.0045][r] ?? 0.01));
        const y = cut.axisY + uy * radius,
          z = axisZ + uz * radius;
        const w = cloth ? bearing : weightsAt(own, side * x, y, z);
        return { x: side * x, y, z, w, n: r < 3 && cloth ? facing.clone() : null };
      });
      last = ring;
      return cells;
    });
    // The elbow bends over a hand's breadth, not from one ring to the next.
    for (let pass = 0; pass < 3; pass++) {
      const before = tube.map((cells) => cells.map(({ w }) => w));
      for (let r = 3; r < at.length - 3; r++)
        for (const [c, cell] of tube[r].entries())
          cell.w = blend(before[r][c], blend(before[r - 1][c], before[r + 1][c], 0.5), 0.5);
    }
    const start = position.length / 3;
    for (const [r, cells] of tube.entries())
      for (const { x, y, z, w, n } of cells) {
        const vertex = emit(x, y, z, w, r >= at.length - 3 ? 0.86 : 1);
        if (n) joins.push({ vertex, n, share: [1, 1, 0.7][r] });
      }
    grid(SLEEVE_COLUMNS + 1, at.length, start, side > 0);
  }

  // The skirt. How far anything under it stands out in a direction, by height.
  const tailStart = position.length / 3;
  const DIRECTIONS = 48;
  const ways = Array.from({ length: DIRECTIONS }, (_, k) => {
    const a = (k / DIRECTIONS) * Math.PI * 2;
    return [Math.sin(a), Math.cos(a)] as const;
  });
  const support = (y: number) => {
    const out = new Float32Array(DIRECTIONS).fill(0.02);
    for (const { p } of trunk) {
      if (Math.abs(p.y - y) > 0.035) continue;
      for (let k = 0; k < DIRECTIONS; k++)
        out[k] = Math.max(out[k], p.x * ways[k][0] + (p.z - RING_Z) * ways[k][1]);
    }
    return out;
  };
  // Along a ray, the hull is where the nearest of those tangents crosses it.
  const hull = (out: Float32Array, a: number) => {
    let reach = Infinity;
    for (let k = 0; k < DIRECTIONS; k++) {
      const turn = Math.cos(a - (k / DIRECTIONS) * Math.PI * 2);
      if (turn > 0.2) reach = Math.min(reach, out[k] / turn);
    }
    return reach;
  };
  /** The shirt itself, for the top edge that has to go in under it. */
  const surface = (a: number, y: number, walls: readonly Wall[]) => {
    ray.origin.set(0, y, RING_Z);
    ray.direction.set(Math.sin(a), 0, Math.cos(a));
    return cast(walls);
  };
  // The first row turns in under the shirt, right behind the second: one level waist seam.
  const height = (r: number) =>
    r < 1 ? cut.top + 0.004 * (1 - r) : mix(cut.top, cut.hem, ((r - 1) / (ROWS - 2)) ** 0.94);
  const seam: { n: THREE.Vector3; w: Weights | null }[][] = [];
  const angle = (c: number) => THREE.MathUtils.degToRad(mix(FROM, TO, c / COLUMNS));
  const radii: number[][] = [];
  for (let r = 0; r < ROWS; r++) {
    const y = height(r),
      out = support(y);
    const previous = radii[r - 1];
    const level = r < 4 ? walls.filter((w) => crosses(w, 'y', y)) : [];
    const fall = r ? height(r - 1) - y : 0;
    const line = Array.from({ length: COLUMNS + 1 }, (_, c) => {
      const clear =
        0.01 +
        0.013 * step(cut.hip - y, 0, 0.35) +
        // The trousers' own thigh pockets swing about under the sides.
        0.012 * step(Math.abs(Math.sin(angle(c))), 0.45, 0.8) * step(cut.hip - y, 0, 0.14) +
        0.01 * step(-Math.cos(angle(c)), -0.2, 0.6) * step(cut.belt - y, 0, 0.12);
      const around = hull(out, angle(c));
      if (r < 4) {
        const found = surface(angle(c), y, level),
          cloth = found || around;
        (seam[r] ??= []).push({ n: facing.clone(), w: found ? bearing : null });
        return [cloth - 0.009, cloth + 0.0025, cloth + 0.006, mix(cloth, around, 0.8) + 0.012][r];
      }
      // Above the fork it may draw in a little; below, it only ever widens to the hem.
      // C9: a jacket is cut straight, and falls from the chest without drawing in at all.
      const draw = jacket
        ? 0
        : mix(0.16, -0.05, step(cut.belt - y, 0.05, cut.belt - cut.fork + 0.05));
      return Math.max(around + clear, previous[c] - draw * fall);
    });
    radii.push(line);
  }
  // Cloth does not follow a hollow: from the belt it falls straight from one support to the next.
  const FALL = 4;
  const needed = radii.map((line) => [...line]);
  for (let c = 0; c <= COLUMNS; c++)
    for (let r = FALL + 1; r < ROWS - 1; r++)
      for (let i = FALL; i < r; i++)
        for (let j = r + 1; j < ROWS; j++) {
          const t = (height(i) - height(r)) / (height(i) - height(j));
          radii[r][c] = Math.max(radii[r][c], mix(needed[i][c], needed[j][c], t));
        }
  for (let pass = 0; pass < 2; pass++)
    for (let r = FALL; r < ROWS; r++) {
      const line = [...radii[r]];
      for (let c = 1; c < COLUMNS; c++)
        radii[r][c] = Math.max(needed[r][c], (line[c - 1] + 2 * line[c] + line[c + 1]) / 4);
    }
  const place = (c: number, r: number, lift: number) => {
    const a = angle(c),
      y = height(r);
    const c0 = Math.min(COLUMNS - 1, Math.floor(c)),
      r0 = Math.min(ROWS - 2, Math.floor(r));
    const across = mix(
      mix(radii[r0][c0], radii[r0][c0 + 1], c - c0),
      mix(radii[r0 + 1][c0], radii[r0 + 1][c0 + 1], c - c0),
      r - r0
    );
    // Broad folds below the hip, none on the buttoned front.
    const loose = step(cut.hip - y, 0, 0.3);
    const fold =
      loose *
      0.007 *
      Math.sin(a * 7 + 0.8) *
      (0.3 + 0.7 * step(Math.abs(Math.sin(a / 2)), 0.2, 0.7));
    // One front laps over the other.
    const lap = 0.005 * step(c, COLUMNS - 5, COLUMNS - 1);
    const radius = across + fold + lap + lift;
    return [Math.sin(a) * radius, y, RING_Z + Math.cos(a) * radius] as const;
  };
  const weigh = (c: number, x: number, y: number, z: number): Weights => {
    const above = weightsAt(trunk, x, y, z);
    // Which leg carries it: shared behind, each front on its own side below the buttons.
    const round = c / COLUMNS;
    const own = Math.max(-1, Math.min(1, x / 0.1));
    const front = Math.max(1 - round / 0.16, 1 - (1 - round) / 0.16, 0);
    const open = step(cut.hip - y, 0.03, 0.3) * step(front, 0, 0.7);
    const edge = round < 0.5 ? 1 : -1;
    const left = 0.5 + 0.5 * mix(own * (1.4 - 0.4 * Math.abs(own)), edge * 0.8, open);
    const follow =
      (0.93 + 0.06 * Math.abs(own)) * step(cut.belt + 0.02 - y, 0, cut.belt - cut.fork + 0.06);
    const skirt: Weights = new Map([
      [hips, 1 - follow],
      [legs[1], follow * THREE.MathUtils.clamp(left, 0, 1)],
      [legs[0], follow * (1 - THREE.MathUtils.clamp(left, 0, 1))],
    ]);
    return blend(above, skirt, step(cut.belt + 0.03 - y, 0, 0.07 + 0.13 * (1 - front)));
  };
  // Even out the hand-over from the body's own weights to the skirt's.
  let borne = Array.from({ length: ROWS }, (_, r) =>
    Array.from(
      { length: COLUMNS + 1 },
      (_, c) => (r < 3 && seam[r][c].w) || weigh(c, ...place(c, r, 0))
    )
  );
  for (let pass = 0; pass < 3; pass++)
    borne = borne.map((line, r) =>
      line.map((own, c) => {
        if (r < 3) return own;
        const beside = blend(line[Math.max(0, c - 1)], line[Math.min(COLUMNS, c + 1)], 0.5);
        const along = blend(borne[r - 1][c], borne[Math.min(ROWS - 1, r + 1)][c], 0.5);
        return blend(own, blend(beside, along, 0.4), 0.55);
      })
    );
  /** What carries a point of the finished skirt, so that a pocket moves with its cloth. */
  const carried = (c: number, r: number): Weights => {
    const c0 = Math.min(COLUMNS - 1, Math.floor(c)),
      r0 = Math.min(ROWS - 2, Math.floor(r));
    return blend(
      blend(borne[r0][c0], borne[r0][c0 + 1], c - c0),
      blend(borne[r0 + 1][c0], borne[r0 + 1][c0 + 1], c - c0),
      r - r0
    );
  };
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c <= COLUMNS; c++) {
      const [x, y, z] = place(c, r, 0);
      const edge = c === COLUMNS || c === 0 ? 0.62 : c === COLUMNS - 1 ? 0.9 : 1;
      const hem = r === ROWS - 1 ? 0.7 : 1;
      const vertex = emit(x, y, z, borne[r][c], r < 3 ? 1 : Math.min(edge, hem));
      if (r < 4 && seam[r][c].w)
        joins.push({ vertex, n: seam[r][c].n, share: [1, 1, 0.75, 0.35][r] });
    }
  grid(COLUMNS + 1, ROWS, tailStart);
  // A patch pocket on each side with a turned top, and two buttons on the lap.
  for (const middle of [0.145, 0.832]) {
    const start = position.length / 3;
    const cs = [-1.35, -1.3, 0, 1.3, 1.35].map((d) => middle * COLUMNS + d);
    const top = 7.3,
      rs = [top - 0.05, top, top + 0.55, top + 1.6, top + 2.7, top + 2.75];
    for (const [i, r] of rs.entries())
      for (const [k, c] of cs.entries()) {
        const rim = i === 0 || i === rs.length - 1 || k === 0 || k === cs.length - 1;
        const [x, y, z] = place(c, r, rim ? 0.0005 : 0.0065);
        emit(x, y, z, carried(c, r), rim ? 0.6 : i === 1 ? 0.84 : 1.06);
      }
    grid(cs.length, rs.length, start);
  }
  for (const r of [3.1, 5.1, 7.1]) {
    const c = COLUMNS - 0.9;
    const middle = place(c, r, 0.004);
    const weights = carried(c, r);
    const a = angle(c);
    const centre = emit(...middle, weights, 0.34);
    for (let k = 0; k <= 8; k++) {
      const turn = (k / 8) * Math.PI * 2,
        w = Math.cos(turn) * 0.0075;
      emit(
        middle[0] + Math.cos(a) * w - Math.sin(a) * 0.002,
        middle[1] + Math.sin(turn) * 0.0075,
        middle[2] - Math.sin(a) * w - Math.cos(a) * 0.002,
        weights,
        0.26
      );
      if (k) index.push(centre, centre + k, centre + k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.computeVertexNormals();
  // The sleeve's seam columns lie on each other and must shade as one.
  const normal = geometry.attributes.normal;
  for (let i = 0; i < tailStart; i += SLEEVE_COLUMNS + 1) {
    const j = i + SLEEVE_COLUMNS;
    const n = new THREE.Vector3(
      normal.getX(i) + normal.getX(j),
      normal.getY(i) + normal.getY(j),
      normal.getZ(i) + normal.getZ(j)
    ).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(j, n.x, n.y, n.z);
  }
  const n = new THREE.Vector3();
  for (const { vertex, n: worn, share } of joins) {
    n.fromBufferAttribute(normal, vertex).lerp(worn, share).normalize();
    if (n.lengthSq() > 0.5) normal.setXYZ(vertex, n.x, n.y, n.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  // The hem's follow-through is the laboratory coat's (workerGarmentMotion.ts).
  geometry.userData.labCoatFit = { hem: cut.hem, tailStart };
  return geometry;
}
