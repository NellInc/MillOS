/**
 * WHAT PEOPLE WEAR AND CARRY TO WORK (art entry C9): a cap or a knitted hat, and a
 * satchel or a rucksack on its strap. They join the one near fitting a civilian
 * already has (`journeyFitting`), so nobody costs a draw more for them.
 *
 * The strap is laid over whatever its wearer has on: each point of it is found by a
 * ray against the finished shirt and coat, and moves with the cloth it lies on.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { WorkerAppearance } from './workerTypes';
import type { Course, TurnSection } from './workerTailoring';

const shade = (hex: string, by: number) => {
  const c = new THREE.Color(hex);
  return `#${(by < 1 ? c.multiplyScalar(by) : c.lerp(new THREE.Color('#fff4e0'), by - 1)).getHexString()}`;
};

/** Head coordinates in millimetres, as the coach's hats are (`workerTailoring.ts`). */
export function journeyHat(
  plot: PlotGeometry,
  hat: NonNullable<WorkerAppearance['hat']>,
  turn: TurnSection
) {
  const { cut, dye } = hat;
  const dark = shade(dye, 0.45);
  // C6 presses the hair under a hat, which then sits closer. ART C6: `snug` stays, 1 goes.
  const snug = artOn('C6') ? 0.91 : 1;
  const low = (h: number) => 150 + (h - 150) * (snug < 1 ? 0.9 : 1);
  if (cut === 'cap') {
    // A flat cap: a low crown, full at the back, drawn down on to its own peak.
    const courses: Course[] = [
      [92, 158, dark],
      [133, 150, dark],
      [138, 155, shade(dye, 0.78)],
      [140, 168, dye],
      [146, 184, dye],
      [148, 204, shade(dye, 1.06)],
      [142, 229, dye],
      [122, 250, shade(dye, 1.05)],
      [80, 264, dye],
      [30, 269, dye],
      [1, 269, dye],
    ];
    turn(
      plot,
      courses,
      (r, h, t) => {
        const ahead = Math.cos(t);
        const crown = THREE.MathUtils.smoothstep(h, 165, 235);
        // Drawn down to the front on to its peak, fuller behind, and high over the nape.
        return [
          snug * r * Math.sin(t) * (1 - 0.04 * crown),
          low(h) -
            crown * (20 * ahead * Math.min(1, r / 125) + 4) +
            22 * Math.max(0, -ahead) * (1 - crown),
          6 + snug * r * ahead * (1 + (ahead > 0 ? -0.05 : 0.09) * crown),
        ];
      },
      28
    );
    const peak = new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, Math.PI);
    plot.add(
      peak
        .scale(97 * snug, 7, 66)
        .rotateX(0.3)
        .translate(0, 153, 119 * snug),
      shade(dye, 0.86)
    );
    return;
  }
  // A knitted hat with a deep turned rib.
  const rib = shade(dye, 0.82);
  turn(
    plot,
    [
      [88, 160, dark],
      [131, 150, dark],
      [140, 153, rib],
      [143, 164, dye],
      [143, 182, rib],
      [140, 196, dye],
      [133, 199, dark],
      [133, 210, dye],
      [126, 236, shade(dye, 1.07)],
      [103, 262, dye],
      [60, 279, shade(dye, 1.07)],
      [1, 284, dye],
    ],
    (r, h, t) => {
      const rear = Math.max(0, -Math.cos(t));
      const top = THREE.MathUtils.smoothstep(h, 205, 280);
      const radius = snug * r * (1 + (h < 202 ? 0.016 : 0.01) * Math.cos(24 * t));
      return [
        radius * Math.sin(t),
        low(h) + 26 * rear ** 3 * (1 - top) + 3 * Math.sin(t) * (1 - top),
        11 + radius * Math.cos(t) - 14 * top,
      ];
    },
    48
  );
  if (hat.bobble)
    plot.add(new THREE.IcosahedronGeometry(30, 1).translate(0, low(307), -3), hat.bobble);
}

/**
 * The turned-down collar of an outdoor coat, open in front over the scarf. Chest
 * coordinates in millimetres, where the kerchief is.
 */
export function journeyCollar(plot: PlotGeometry, a: WorkerAppearance, turn: TurnSection) {
  const dye = a.coatColor ?? '#4a5a72';
  const small = a.bodyType === 'feminine';
  const under = shade(dye, 0.6);
  turn(
    plot,
    [
      [98, -4, under],
      [100, 34, under],
      [103, 47, dye],
      [111, 47, shade(dye, 1.1)],
      [121, 25, dye],
      [133, 3, dye],
      [130, -5, under],
      [116, -7, under],
    ],
    (r, h, t) => {
      const ahead = Math.max(0, Math.cos(t));
      // It ends in a point either side of the scarf; between them it goes in under the coat.
      const gap = THREE.MathUtils.smoothstep(ahead, 0.88, 0.95);
      const drop = 62 * ahead ** 4 * (r > 105 ? 1 : 0.6) + 90 * gap;
      return [
        r * Math.sin(t) * (1 - 0.3 * gap),
        (small ? 1500 : 1520) + h - drop,
        46 +
          r * Math.cos(t) * (1 - 0.5 * gap) +
          62 * ahead ** 4 * (small ? 0.45 : 0.36) * (1 - gap),
      ];
    },
    36
  );
}

// ---------------------------------------------------------------------------
// Bags
// ---------------------------------------------------------------------------

type Weights = readonly (readonly [bone: number, share: number])[];
interface Face {
  p: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  w: [Weights, Weights, Weights];
}
interface Laid {
  p: THREE.Vector3;
  /** Out of the cloth. */
  n: THREE.Vector3;
  w: Weights;
}
const ray = new THREE.Ray();
const hit = new THREE.Vector3();

/** The clothes on the trunk, in the metres they were fitted in. */
function trunkOf(worn: readonly THREE.Object3D[], skeleton: THREE.Skeleton): Face[] {
  const faces: Face[] = [];
  for (const object of worn) {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.skeleton !== skeleton) continue;
    if (!/Worker_(Body|Legs)$/.test(mesh.parent?.name ?? '')) continue;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) continue;
    const at = (v: number) =>
      new THREE.Vector3().fromBufferAttribute(position, v).applyMatrix4(mesh.bindMatrix);
    const carried = (v: number): Weights =>
      [0, 1, 2, 3]
        .map((c) => [skinIndex.getComponent(v, c), skinWeight.getComponent(v, c)] as const)
        .filter(([, share]) => share > 0);
    const order = mesh.geometry.index;
    for (let i = 0; i < (order?.count ?? position.count); i += 3) {
      const ids = [0, 1, 2].map((c) => order?.getX(i + c) ?? i + c);
      const p = ids.map(at) as Face['p'];
      if (p.some(({ x, y }) => Math.abs(x) > 0.25 || y < 0.7 || y > 1.62)) continue;
      faces.push({ p, w: ids.map(carried) as Face['w'] });
    }
  }
  return faces;
}
/** The outermost cloth from a point inside, along a direction. */
function lay(faces: readonly Face[], from: THREE.Vector3, along: THREE.Vector3): Laid | null {
  ray.origin.copy(from);
  ray.direction.copy(along);
  let reach = -1;
  let found: Laid | null = null;
  for (const { p, w } of faces) {
    if (!ray.intersectTriangle(p[0], p[1], p[2], false, hit)) continue;
    const d = hit.distanceTo(from);
    if (d <= reach) continue;
    reach = d;
    let near = 0;
    for (let i = 1; i < 3; i++)
      if (p[i].distanceToSquared(hit) < p[near].distanceToSquared(hit)) near = i;
    found = { p: hit.clone(), n: along.clone(), w: w[near] };
  }
  return found;
}

class Kit {
  readonly parts: THREE.BufferGeometry[] = [];
  private put(g: THREE.BufferGeometry, weights: (v: number) => Weights) {
    const { count } = g.attributes.position;
    const index = new Uint16Array(count * 4);
    const weight = new Float32Array(count * 4);
    for (let v = 0; v < count; v++) {
      const own = weights(v);
      const total = own.reduce((sum, [, share]) => sum + share, 0) || 1;
      own.forEach(([bone, share], c) => {
        index[v * 4 + c] = bone;
        weight[v * 4 + c] = share / total;
      });
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    this.parts.push(g);
  }
  /** What hangs whole from one bone, drawn in millimetres. */
  rigid(plot: PlotGeometry, bone: number) {
    const g = plot.finish({ keepIndices: true });
    g.scale(0.001, 0.001, 0.001);
    this.put(g, () => [[bone, 1]]);
  }
  /** A webbing strap along points laid on the cloth. */
  strap(line: readonly Laid[], half: number, dye: string, thick = 0.011) {
    if (line.length < 3) return;
    const position: number[] = [];
    const colour: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const c = new THREE.Color(dye);
    const edge = c.clone().multiplyScalar(0.6);
    const along = new THREE.Vector3();
    const across = new THREE.Vector3();
    line.forEach(({ p, n }, i) => {
      along.copy(line[Math.min(line.length - 1, i + 1)].p).sub(line[Math.max(0, i - 1)].p);
      across.crossVectors(n, along).normalize();
      for (const [side, up, dyed] of [
        [-1, -0.004, edge],
        [-0.86, thick, c],
        [0.86, thick, c],
        [1, -0.004, edge],
      ] as const) {
        position.push(
          p.x + across.x * half * side + n.x * up,
          p.y + across.y * half * side + n.y * up,
          p.z + across.z * half * side + n.z * up
        );
        colour.push(dyed.r, dyed.g, dyed.b);
        uv.push(side * 0.5 + 0.5, i / line.length);
      }
      if (i)
        for (let k = 0; k < 3; k++) {
          const b = i * 4 + k;
          const a = b - 4;
          index.push(a, b, a + 1, b, b + 1, a + 1);
        }
    });
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.computeVertexNormals();
    this.put(g, (v) => line[Math.floor(v / 4)].w);
  }
}

/** Evens out where a strap leaves a fold, and takes its outward way from its own bend. */
function settle(line: Laid[]) {
  for (let pass = 0; pass < 2; pass++) {
    const before = line.map(({ p }) => p.clone());
    for (let i = 1; i < line.length - 1; i++) {
      const middle = before[i - 1]
        .clone()
        .add(before[i + 1])
        .multiplyScalar(0.5);
      // Cloth holds a strap out; only a hollow is bridged.
      const out = middle.clone().sub(before[i]).dot(line[i].n);
      line[i].p.addScaledVector(line[i].n, Math.max(0, out) * 0.8);
    }
  }
  const n = line.map(({ n: own }) => own.clone());
  for (let i = 1; i < line.length - 1; i++)
    line[i].n
      .copy(n[i - 1])
      .add(n[i])
      .add(n[i + 1])
      .normalize();
}

const FRONT = new THREE.Vector3(0, 0, 1);
const BACK = new THREE.Vector3(0, 0, -1);
const round = new THREE.Vector3();
const TRUNK_Z = 0.045;

/** One strap: up the front from `low`, over a shoulder, down the back to `end`. */
function overShoulder(
  faces: readonly Face[],
  low: readonly [x: number, y: number],
  shoulder: number,
  end: readonly [x: number, y: number],
  /** Before that, round the side of the body: turns from straight ahead, and heights. */
  side: readonly (readonly [turn: number, y: number])[] = []
): Laid[] {
  const line: Laid[] = [];
  const from = new THREE.Vector3();
  const add = (x: number, y: number, z: number, way: THREE.Vector3) => {
    const found = lay(faces, from.set(x, y, z), way);
    if (found) line.push(found);
  };
  const chest = 1.41;
  const climb = 11;
  for (const [turn, y] of side) add(0, y, TRUNK_Z, round.set(Math.sin(turn), 0, Math.cos(turn)));
  for (let i = 0; i <= climb; i++) {
    const t = i / climb;
    add(low[0] + (shoulder - low[0]) * t, low[1] + (chest - low[1]) * t, TRUNK_Z, FRONT);
  }
  // Round the shoulder on rays from inside it, so that no fold of the sleeve's seam is missed.
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    add(shoulder, chest - 0.02, TRUNK_Z, round.set(0, Math.sin(a), Math.cos(a)));
  }
  for (let i = 0; i <= climb; i++) {
    const t = i / climb;
    add(shoulder + (end[0] - shoulder) * t, chest + (end[1] - chest) * t, TRUNK_Z, BACK);
  }
  settle(line);
  return line;
}

/**
 * A canvas satchel worn soft: flat to the body behind, its load sunk to the bottom, the lower
 * corners round and the top edge dipping between its rings. Millimetres, +z away from the body.
 */
const bagHalf = (down: number) => {
  const foot = THREE.MathUtils.clamp((down - 0.68) / 0.32, 0, 1);
  return (126 + 22 * THREE.MathUtils.smoothstep(down, 0.05, 0.7)) * Math.sqrt(1 - 0.72 * foot ** 3);
};
/** How far the bag's front stands off the body at `x`, `down` 0 at its mouth to 1 underneath. */
const bagFront = (x: number, down: number) => {
  const across = Math.min(1, Math.abs(x) / bagHalf(down));
  const load = 22 + 44 * THREE.MathUtils.smoothstep(down, 0, 0.7);
  const foot = THREE.MathUtils.clamp((down - 0.74) / 0.26, 0, 1);
  const slack = 3.5 * Math.sin(x * 0.047 + down * 5) * (1 - foot);
  return (load + slack) * (1 - across ** 3.2) ** 0.55 * Math.sqrt(Math.max(0, 1 - foot * foot));
};
function slouch(plot: PlotGeometry, dye: string, flap: string) {
  const COLS = 10;
  /** Front or back of the bag, from its mouth to `end`, standing `proud` of itself. */
  const face = (end: number, proud: number, colour: string, back = false) => {
    // Nobody sees more of its back than the outline.
    const ROWS = back ? 4 : 7;
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let k = 0; k <= ROWS; k++)
      for (let i = 0; i <= COLS; i++) {
        const u = (i / COLS) * 2 - 1;
        // The flap's lower edge hangs in a shallow curve.
        const down = (k / ROWS) * (end - (end < 1 ? 0.06 * u * u : 0));
        const x = u * (bagHalf(down) + (back ? 0 : proud));
        const dip = 9 * (1 - u * u) * (1 - down) + 7 * u * down;
        const z = back ? 0 : bagFront(u * bagHalf(down), down) + proud;
        at.push(x, 106 - 226 * down - dip, z);
        uv.push(i / COLS, k / ROWS);
        if (!k || !i) continue;
        const d = k * (COLS + 1) + i;
        const [a, b, c] = [d - COLS - 2, d - COLS - 1, d - 1];
        if (back) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    plot.add(g, colour);
  };
  face(1, 0, dye);
  face(1, 0, dye, true);
  face(0.68, 6, flap);
  // The flap turns over the mouth on to the back.
  plot.add(new THREE.CapsuleGeometry(9, 236, 3, 8).rotateZ(Math.PI / 2).translate(0, 99, 12), flap);
}

/**
 * The near fitting with a bag added: `worn` is everything the wearer has on, coat and
 * all, after their figure is cut. Hands back the same geometry if it does not fit.
 */
export function withBag(
  fitting: THREE.SkinnedMesh,
  worn: readonly THREE.Object3D[],
  { bag, coatColor }: Pick<WorkerAppearance, 'bag' | 'coatColor'>
): THREE.BufferGeometry {
  if (!bag) return fitting.geometry;
  const { bones } = fitting.skeleton;
  const [hips, chest] = ['Hips', 'Chest'].map((name) => bones.findIndex((b) => b.name === name));
  const faces = trunkOf(worn, fitting.skeleton);
  if (hips < 0 || chest < 0 || !faces.length) return fitting.geometry;
  const kit = new Kit();
  const plot = new PlotGeometry();
  const { dye } = bag;
  const flap = shade(dye, 1.12);
  const dark = shade(dye, 0.55);
  const brass = '#c79a4e';
  if (bag.cut === 'satchel') {
    // Over the left buttock, where a hanging arm goes by outside it.
    const y = 0.93;
    const [ax, az] = [0.62, -0.785];
    const side = lay(faces, new THREE.Vector3(0, y, TRUNK_Z), new THREE.Vector3(ax, 0, az));
    const out = side ? Math.hypot(side.p.x, side.p.z - TRUNK_Z) + 0.004 : 0.2;
    const turned = new THREE.Matrix4()
      .makeRotationY(Math.atan2(ax, az))
      .multiply(new THREE.Matrix4().makeRotationZ(0.07))
      .setPosition(out * ax * 1000, y * 1000, (TRUNK_Z + out * az) * 1000);
    slouch(plot, dye, shade(dye, 1.03));
    for (const x of [-74, 78]) {
      const [low, top] = [bagFront(x, 0.66), bagFront(x, 0.2)];
      const lean = Math.atan2(low - top, 110);
      const strip = new THREE.BoxGeometry(17, 116, 4).rotateX(-lean);
      plot.add(strip.translate(x, 20, (low + top) / 2 + 9), dark);
      plot.box([23, 19, 6], [x, -36, low + 9], brass);
    }
    for (const part of plot.parts) part.applyMatrix4(turned);
    kit.rigid(plot, hips);
    const line = overShoulder(
      faces,
      [0.15, 1.08],
      -0.105,
      [0.12, 1.0],
      [
        [1.95, 0.99],
        [1.7, 1.01],
        [1.45, 1.03],
        [1.2, 1.05],
      ]
    );
    kit.strap(line, 0.019, dark);
  } else {
    const back = lay(faces, new THREE.Vector3(0, 1.24, TRUNK_Z), BACK);
    const z = (back ? back.p.z : -0.1) * 1000 - 68;
    plot.rolled([300, 370, 130], [0, 1205, z], dye, 44);
    plot.rolled([306, 116, 142], [0, 1362, z - 2], flap, 42);
    plot.rolled([214, 150, 46], [0, 1120, z - 76], shade(dye, 0.9), 18);
    plot.rolled([220, 46, 52], [0, 1184, z - 76], flap, 16);
    for (const x of [-68, 68]) {
      plot.box([20, 150, 6], [x, 1290, z - 74], dark);
      plot.box([26, 20, 8], [x, 1246, z - 77], brass);
    }
    plot.add(new THREE.TorusGeometry(26, 5, 5, 10, Math.PI).translate(0, 1414, z + 30), dark);
    kit.rigid(plot, chest);
    for (const s of [-1, 1])
      kit.strap(overShoulder(faces, [s * 0.155, 1.17], s * 0.115, [s * 0.1, 1.36]), 0.023, dark);
  }
  // ART C7: goes when C7 is on for good; the one-piece coat laps over by itself.
  if (coatColor && !artOn('C7')) {
    // The coat's front, lapped over from the collar to the first button of its skirt.
    const front: Laid[] = [];
    for (let i = 0; i <= 8; i++) {
      const found = lay(faces, new THREE.Vector3(0.012, 1.215 + 0.0275 * i, TRUNK_Z), FRONT);
      if (found) front.push(found);
    }
    settle(front);
    kit.strap(front, 0.024, coatColor, 0.004);
  }
  const added = mergeGeometries(kit.parts);
  if (!added) return fitting.geometry;
  added.applyMatrix4(fitting.bindMatrix.clone().invert());
  const whole = mergeGeometries([fitting.geometry, added]);
  for (const part of kit.parts) part.dispose();
  added.dispose();
  if (!whole) return fitting.geometry;
  fitting.geometry.dispose();
  return whole;
}
