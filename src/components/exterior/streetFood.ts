/**
 * What stands on the taco truck's tables, and the paper flags over them (finishing
 * round, station 10): folded tortillas with their filling on a sheet of paper,
 * bottles with a nozzle, a round table with a steel rim. Food was a yellow and a
 * green ball on a plate. No dodecahedron here: a `GardenPlot` takes a green one for
 * a plant.
 */
import * as THREE from 'three';

type AddPart = (geometry: THREE.BufferGeometry, colour: string) => unknown;
type V3 = readonly [number, number, number];

/** Both faces of an open sheet, for a material that draws only fronts. */
function sheet(points: number[], index: number[]): THREE.BufferGeometry {
  const count = points.length / 3;
  const back: number[] = [];
  for (let i = 0; i < index.length; i += 3)
    back.push(index[i] + count, index[i + 2] + count, index[i + 1] + count);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...points, ...points], 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 4), 2));
  g.setIndex([...index, ...back]);
  g.computeVertexNormals();
  return g;
}

/** A grid of points `across` by `along`, joined into a sheet. */
function grid(across: number, along: number, at: (u: number, v: number) => V3) {
  const points: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= across; i++) points.push(...at(i / across, j / along));
  const row = across + 1;
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      const a = j * row + i;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  return sheet(points, index);
}

const TORTILLA = '#e2b765';
const TORTILLA_EDGE = '#c98f3e';

/** One taco along +x, its fold on y 0: a disc folded round its filling. */
function taco(add: AddPart, place: THREE.Matrix4, seed: number) {
  const r = 0.085;
  const put = (g: THREE.BufferGeometry, colour: string) => add(g.applyMatrix4(place), colour);
  // Across the fold and up one side: v runs over the fold from rim to rim.
  const shell = (grow: number) =>
    grid(8, 6, (u, v) => {
      const x = (u * 2 - 1) * r * 0.995;
      const rim = Math.sqrt(Math.max(0, r * r - x * x));
      const t = (v * 2 - 1) * (rim + 0.004);
      const open = 0.018 + 0.16 * Math.abs(t);
      const side = Math.sign(t) * Math.min(Math.abs(t), 0.012) * (open / 0.012);
      return [x, Math.abs(t) * 0.94 + 0.006 - grow, side * (1 + grow * 20)];
    });
  put(shell(0), TORTILLA);
  // Filling along the mouth: meat below, then crinkled lettuce, then tomato and cheese.
  const ribbon = (y: number, z: number, high: number, wave: number, turns: number) =>
    grid(14, 1, (u, v) => {
      const x = (u * 2 - 1) * r * 0.86;
      const arch = Math.sqrt(Math.max(0, 1 - (x / r) ** 2));
      const w = Math.sin(u * turns * Math.PI * 2 + seed) * wave;
      return [
        x,
        y * arch + v * high * (0.7 + 0.3 * Math.sin(u * turns * 9 + seed)),
        z + w * (0.4 + v),
      ];
    });
  put(ribbon(0.05, 0, 0.024, 0.008, 3), '#6d3a1e');
  put(ribbon(0.062, 0.008, 0.026, 0.01, 5), '#5fa33a');
  put(ribbon(0.06, -0.009, 0.024, 0.01, 4.3), '#7dbb45');
  for (let i = 0; i < 6; i++) {
    const x = (i / 5 - 0.5) * r * 1.35;
    const y = 0.078 * Math.sqrt(1 - (x / r) ** 2) + 0.012;
    const g = new THREE.BoxGeometry(0.013, 0.011, 0.012).rotateY(i * 1.3 + seed);
    put(
      g.translate(x, y, ((i * 7 + seed) % 3) * 0.005 - 0.005),
      i % 3 === 1 ? '#f3dfa0' : '#d2372a'
    );
  }
  // A darker, toasted lip.
  const lip = (side: number) =>
    grid(8, 1, (u, v) => {
      const x = (u * 2 - 1) * r * 0.99;
      const rim = Math.sqrt(Math.max(0, r * r - x * x));
      const t = rim + 0.004 - v * 0.007;
      return [x, t * 0.94 + 0.0065, side * (0.0185 + 0.16 * t)];
    });
  put(lip(1), TORTILLA_EDGE);
  put(lip(-1), TORTILLA_EDGE);
}

/** A sheet of paper, its corners lifting, with two tacos and half a lime on it. */
export function addTacos(add: AddPart, [x, y, z]: V3, yaw: number, seed = 0): void {
  const at = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const paper = grid(5, 4, (u, v) => {
    const [a, b] = [u * 2 - 1, v * 2 - 1];
    const lift = Math.max(0, Math.abs(a) - 0.55) * Math.max(0, Math.abs(b) - 0.4);
    return [a * 0.165, 0.004 + lift * 0.13, b * 0.125];
  });
  add(paper.applyMatrix4(at), '#efe7d3');
  for (const [i, dz] of [-0.045, 0.05].entries()) {
    const lean = i ? 0.22 : -0.16;
    const local = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(lean, i ? -0.14 : 0.1, 0, 'YXZ'))
      .setPosition(i ? -0.02 : 0.014, 0.007, dz);
    taco(add, at.clone().multiply(local), seed + i * 2.3);
  }
  const lime = new THREE.SphereGeometry(0.021, 9, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  add(lime.translate(0.125, 0.026, 0.0).applyMatrix4(at), '#4f8f2f');
  const cut = new THREE.CircleGeometry(0.021, 9).rotateX(-Math.PI / 2);
  add(cut.translate(0.125, 0.0265, 0.0).applyMatrix4(at), '#cfe08a');
}

/** A chrome napkin holder: a pinched body, its dark mouth, and one napkin pulled half out. */
export function addNapkins(add: AddPart, [x, y, z]: V3, yaw: number): void {
  const put = (g: THREE.BufferGeometry, colour: string) =>
    add(g.rotateY(yaw).translate(x, y, z), colour);
  put(new THREE.BoxGeometry(0.104, 0.01, 0.078).translate(0, 0.005, 0), '#23272a');
  const body = new THREE.CylinderGeometry(0.056, 0.062, 0.105, 4, 1).rotateY(Math.PI / 4);
  put(body.scale(1.1, 1, 0.78).translate(0, 0.0625, 0), '#8b959b');
  put(new THREE.BoxGeometry(0.072, 0.008, 0.05).translate(0, 0.117, 0), '#c3cace');
  for (const side of [-1, 1]) {
    const mouth = new THREE.BoxGeometry(0.062, 0.066, 0.004);
    put(mouth.rotateX(-side * 0.045).translate(0, 0.062, side * 0.034), '#1d2124');
    const napkin = new THREE.BoxGeometry(0.052, 0.05, 0.003);
    put(napkin.rotateX(side * 0.2).translate(0, 0.056, side * 0.041), '#f3efe4');
  }
}

/** A squeeze bottle: body, shoulder, cone and tip. */
export function addSauce(add: AddPart, [x, y, z]: V3, colour: string): void {
  const profile = (
    [
      [0.001, 0],
      [0.025, 0],
      [0.026, 0.004],
      [0.026, 0.105],
      [0.021, 0.118],
      [0.019, 0.122],
      [0.0165, 0.132],
      [0.004, 0.176],
      [0.001, 0.176],
    ] as const
  ).map(([r, h]) => new THREE.Vector2(r, h));
  add(new THREE.LatheGeometry(profile, 12).translate(x, y, z), colour);
  add(new THREE.CylinderGeometry(0.0215, 0.0225, 0.012, 12).translate(x, y + 0.119, z), '#f3efe4');
}

/** A round oak top with a steel rim, its upper face at `y`. */
export function addRoundTop(add: AddPart, [x, y, z]: V3, radius: number): void {
  add(
    new THREE.CylinderGeometry(radius - 0.004, radius - 0.02, 0.04, 36).translate(x, y - 0.02, z),
    '#98683a'
  );
  const rim = (
    [
      [radius - 0.016, 0.001],
      [radius + 0.001, -0.022],
      [radius + 0.004, -0.016],
      [radius + 0.003, -0.003],
      [radius - 0.012, 0.0025],
    ] as const
  )
    .slice(1)
    .map(([r, h]) => new THREE.Vector2(r, h));
  add(new THREE.LatheGeometry(rim, 36).translate(x, y, z), '#7f878a');
}

const FLAG = (() => {
  const s = new THREE.Shape();
  const [w, h] = [0.105, 0.2];
  s.moveTo(-w, 0);
  s.lineTo(-w, -h * 0.82);
  // The foot is cut in three scallops.
  for (let i = 0; i < 3; i++) {
    const from = -w + (i * 2 * w) / 3;
    s.lineTo(from + w / 3, -h);
    s.lineTo(from + (2 * w) / 3, -h * 0.82);
  }
  s.lineTo(w, 0);
  const hole = (x: number, y: number, r: number) => {
    const p = new THREE.Path();
    p.moveTo(x - r, y);
    p.lineTo(x, y + r * 1.35);
    p.lineTo(x + r, y);
    p.lineTo(x, y - r * 1.35);
    s.holes.push(p);
  };
  hole(0, -h * 0.46, 0.03);
  hole(-0.062, -h * 0.4, 0.014);
  hole(0.062, -h * 0.4, 0.014);
  return s;
})();

/**
 * Cut-paper flags on a sagging line from `a` to `b`, one every 27 cm, each hanging
 * a little out of true.
 */
export function addPaperFlags(
  add: AddPart,
  a: V3,
  b: V3,
  sag: number,
  colours: readonly string[],
  cord: string
): void {
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  const count = Math.round(long / 0.27);
  const point = (t: number) =>
    new THREE.Vector3(
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
      a[2] + (b[2] - a[2]) * t
    );
  const up = new THREE.Vector3(0, 1, 0);
  const lines = 10;
  for (let i = 0; i < lines; i++) {
    const [p, q] = [point(i / lines), point((i + 1) / lines)];
    const d = q.clone().sub(p);
    const line = new THREE.CylinderGeometry(0.004, 0.004, d.length(), 4, 1, true);
    line.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
    add(line.translate(...p.add(q).multiplyScalar(0.5).toArray()), cord);
  }
  for (let i = 0; i < count; i++) {
    const at = point((i + 0.5) / count);
    const chance = Math.sin(i * 12.9 + a[0] * 7.1 + a[2] * 3.3);
    const flat = new THREE.ShapeGeometry(FLAG);
    const points = Array.from(flat.getAttribute('position').array);
    // Paper bellies: the foot blows out a little.
    for (let k = 0; k < points.length; k += 3) {
      const down = -points[k + 1] / 0.2;
      points[k + 2] = Math.sin(points[k] * 22 + i) * 0.006 * down + 0.02 * down * down * chance;
    }
    const flag = sheet(points, Array.from(flat.index!.array));
    flat.dispose();
    flag
      .rotateX(0.16 * Math.sin(i * 7.3 + a[2]))
      .rotateZ(0.05 * chance)
      .rotateY(yaw + 0.12 * chance)
      .translate(at.x, at.y - 0.004, at.z);
    add(flag, colours[i % colours.length]);
  }
}
