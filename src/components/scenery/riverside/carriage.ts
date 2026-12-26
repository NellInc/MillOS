import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishes } from './finishes';

type Point = [number, number, number];
type Profile = [number, number][];
const sides = [-1, 1];

// Model a bay once and instance the seven along the axis of RailwayTrain's
// coach. Geometry stays in metres, with the cabin floor as the local datum.
export function carriage(scene: T.Scene) {
  const m = finishes();
  const batches = new Map<T.Material, T.BufferGeometry[]>();
  function add(mat: T.Material, g: T.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat)!.push(g.index ? g.toNonIndexed() : g);
  }
  function assemble(repeat: number) {
    for (const [material, parts] of batches) {
      const geometry = mergeGeometries(parts);
      const mesh = new T.InstancedMesh(geometry, material, repeat);
      for (let i = 0; i < repeat; i++)
        mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(0, 0, (i - (repeat - 1) / 2) * 1.9));
      scene.add(mesh);
      for (const g of parts) g.dispose();
    }
    batches.clear();
  }
  const box = (
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    angle = 0
  ) =>
    add(
      mat,
      r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
      x,
      y,
      z,
      0,
      0,
      angle
    );
  const ball = (
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    angle = 0
  ) => add(mat, new T.SphereGeometry(1, 14, 10).scale(w, h, d), x, y, z, 0, 0, angle);
  function turn(mat: T.Material, x: number, y: number, z: number, profile: Profile, segments = 32) {
    add(
      mat,
      new T.LatheGeometry(
        profile.map((p) => new T.Vector2(...p)),
        segments
      ),
      x,
      y,
      z
    );
  }
  function ring(
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    wire: number,
    tilt = Math.PI / 2
  ) {
    add(mat, new T.TorusGeometry(r, wire, 6, 40), x, y, z, tilt);
  }
  function thread(mat: T.Material, r: number, ...points: Point[]) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    add(mat, new T.TubeGeometry(curve, points.length * 3, r, 6, false));
  }
  function cloth(mat: T.Material, u: number, v: number, shape: (a: number, b: number) => Point) {
    const g = new T.PlaneGeometry(1, 1, u, v);
    const p = g.getAttribute('position'),
      uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...shape(uv.getX(i), uv.getY(i)));
    g.computeVertexNormals();
    add(mat, g);
  }
  function arch(z: number, r: number, mat: T.Material) {
    const points: Point[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i * Math.PI) / 16;
      points.push([1.32 * Math.cos(a), 2.008 + 0.445 * Math.sin(a), z]);
    }
    thread(mat, r, ...points);
  }
  cloth(m.ceiling, 48, 2, (u, v) => [
    1.325 * Math.cos(u * Math.PI),
    2.015 + 0.45 * Math.sin(u * Math.PI),
    1.9 * (v - 0.5),
  ]);
  arch(0.88, 0.053, m.dark);
  arch(0.817, 0.009, m.gold);
  arch(0.941, 0.009, m.gold);
  for (const s of sides) {
    for (const x of [0.32, 0.875, 1.08]) {
      const y = 2.01 + 0.45 * Math.sqrt(1 - (x / 1.325) ** 2);
      box(m.oak, x * s, y, 0, 0.054, 0.039, 1.9);
      box(m.gold, x * s, y - 0.023, 0, 0.012, 0.008, 1.9);
    }
    box(m.dark, 1.312 * s, 0.465, 0, 0.065, 0.935, 1.9);
    box(m.oak, 1.31 * s, 1.989, 0, 0.08, 0.155, 1.9);
    box(m.oak, 1.31 * s, 1.42, 0.795, 0.084, 1.02, 0.31);
    box(m.oak, 1.31 * s, 1.42, -0.795, 0.084, 1.02, 0.31);
    for (const [y, w, h, mat] of [
      [0.91, 0.168, 0.063, m.oak],
      [0.949, 0.16, 0.014, m.gold],
      [0.961, 0.13, 0.018, m.dark],
      [1.908, 0.145, 0.034, m.gold],
      [1.95, 0.17, 0.05, m.dark],
      [2.008, 0.205, 0.064, m.oak],
      [2.047, 0.215, 0.014, m.gold],
      [2.079, 0.245, 0.033, m.dark],
    ] as const)
      box(mat, 1.286 * s, y, 0, w, h, 1.9);
    for (const e of sides) {
      box(m.gold, 1.265 * s, 1.44, e * 0.642, 0.025, 0.985, 0.03);
      box(m.dark, 1.23 * s, 1.447, e * 0.914, 0.125, 1.062, 0.07);
      box(m.gold, 1.165 * s, 1.49, e * 0.89, 0.012, 0.993, 0.012);
      // Swept velvet drapes with pinched folds at the tasseled cords.
      function drape(a: number, b: number): Point {
        const gather = (b - 0.32) ** 2;
        return [
          s * (1.17 + 0.038 * Math.sin(a * 31.416) + 0.07 * gather),
          0.88 + b * 1.062 + 0.015 * Math.cos(a * 31.416) * (1 - b),
          e * (0.855 - a * (0.135 + 0.59 * gather + 0.098 * (1 - b) ** 7)),
        ];
      }
      cloth(m.curtain, 40, 18, drape);
      for (const u of [0.96, 1])
        thread(m.gold, 0.004, ...Array.from({ length: 9 }, (_, i) => drape(u, i / 8)));
      for (const y of [1.195, 1.21])
        thread(
          m.gold,
          0.008,
          [1.176 * s, y + 0.032, e * 0.873],
          [1.097 * s, y, e * 0.791],
          [1.11 * s, y, e * 0.694],
          [1.19 * s, y + 0.04, e * 0.68]
        );
      thread(
        m.gold,
        0.005,
        [1.108 * s, 1.204, e * 0.734],
        [1.093 * s, 1.144, e * 0.689],
        [1.09 * s, 1.11, e * 0.678]
      );
      ball(m.gold, s * 1.09, 1.106, e * 0.678, 0.016);
      add(m.brass, new T.CylinderGeometry(0.009, 0.023, 0.069, 12), 1.09 * s, 1.065, e * 0.678);
    }
    // Deep channels and individual welted cushions rather than flat seat slabs.
    for (const e of sides) {
      const x = 0.839 * s;
      box(m.dark, x, 0.222, 0.656 * e, 0.84, 0.41, 0.53, 0.045);
      box(m.green, x, 0.457, 0.627 * e, 0.843, 0.146, 0.54, 0.062);
      box(m.oak, x, 0.782, 0.867 * e, 0.866, 0.91, 0.14, 0.058);
      box(m.leather, x, 0.823, 0.826 * e, 0.85, 0.78, 0.14, 0.064);
      for (let k = -3; k <= 3; k++) {
        const cx = x + 0.115 * k,
          h = 0.673 - 0.009 * k * k;
        box(m.green, cx, 0.811, 0.764 * e, 0.117, h, 0.126, 0.055);
        ball(m.brass, cx, 0.811, 0.7 * e, 0.009, 0.009, 0.004);
      }
      box(m.oak, x, 1.205, 0.871 * e, 0.882, 0.065, 0.153, 0.028);
      box(m.gold, x, 1.175, 0.797 * e, 0.84, 0.008, 0.011);
      box(m.oak, 0.428 * s, 0.492, 0.659 * e, 0.078, 0.278, 0.47, 0.024);
      box(m.leather, 0.428 * s, 0.641, 0.659 * e, 0.087, 0.076, 0.51, 0.028);
      box(m.gold, 0.428 * s, 0.594, 0.659 * e, 0.087, 0.01, 0.48);
      thread(
        m.piping,
        0.005,
        [0.441 * s, 0.49, 0.69 * e],
        [0.449 * s, 0.49, 0.392 * e],
        [0.55 * s, 0.49, 0.364 * e],
        [1.19 * s, 0.49, 0.364 * e],
        [1.228 * s, 0.49, 0.414 * e]
      );
      const ax = 0.387 * s;
      for (const dir of sides)
        for (const a of sides) {
          add(
            m.brass,
            new T.BoxGeometry(0.006, 0.007, 0.112),
            ax,
            0.493 + dir * 0.038,
            0.62 * e + a * 0.04,
            dir * a * 0.76
          );
        }
    }
    table(s);
  }

  function place(s: number, e: number) {
    const x = 0.81 * s,
      z = 0.224 * e;
    turn(
      m.china,
      x,
      0.772,
      z,
      [
        [0, 0.001],
        [0.092, 0.002],
        [0.144, 0.017],
        [0.143, 0.022],
        [0.116, 0.022],
        [0.083, 0.009],
        [0, 0.009],
      ],
      48
    );
    for (let k = 0; k < 40; k++) {
      const a = (k * Math.PI) / 20;
      const leaf = new T.SphereGeometry(1, 7, 5).scale(0.0066, 0.00072, 0.0024);
      add(
        k % 2 === 0 ? m.gold : m.green,
        leaf,
        x + 0.126 * Math.sin(a),
        0.7942,
        z + 0.126 * Math.cos(a),
        0,
        a + 0.56
      );
    }
    for (const r of [0.139, 0.136, 0.115, 0.113]) ring(m.gold, x, 0.7945, z, r, 0.0015);
    turn(
      m.china,
      x,
      0.785,
      z,
      [
        [0, 0],
        [0.078, 0.001],
        [0.109, 0.016],
        [0.108, 0.021],
        [0.083, 0.015],
        [0.068, 0.009],
        [0, 0.009],
      ],
      48
    );
    ring(m.gold, x, 0.805, z, 0.105, 0.0014);
    // A gathered, rolled napkin. Build both cloth and chased ring in the
    // same local frame so the cloth cannot pierce the metal at an angle.
    const angle = 0.29 * e * s;
    function fold(a: number, b: number): Point {
      const t = (a - 0.5) * 0.189;
      const flare = Math.abs(t) / 0.095;
      const theta = b * Math.PI * 2;
      const w =
        (0.023 + 0.016 * flare * flare + 0.003 * flare * Math.sin(theta * 6)) * Math.cos(theta);
      const y = 0.821 + 0.0185 * Math.sin(theta) + flare * 0.002 * Math.cos(theta * 4);
      const length = t + flare * 0.006 * Math.cos(theta * 3);
      return [
        x + Math.sin(angle) * w + Math.cos(angle) * length,
        y,
        z + Math.cos(angle) * w - Math.sin(angle) * length,
      ];
    }
    cloth(m.curtain, 16, 34, fold);
    for (const a of [0.02, 0.98])
      thread(m.piping, 0.0009, ...Array.from({ length: 25 }, (_, i) => fold(a, i / 24)));
    const band = new T.CylinderGeometry(0.025, 0.025, 0.027, 40, 1, true)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.86, 1);
    add(m.gold, band, x, 0.821, z, 0, angle);
    for (const k of [-0.012, -0.007, 0.007, 0.012]) {
      const line = new T.TorusGeometry(0.025, 0.0012, 6, 36).rotateY(Math.PI / 2).scale(1, 0.86, 1);
      add(m.brass, line, x + k * Math.cos(angle), 0.821, z - k * Math.sin(angle), 0, angle);
    }
    ball(m.gold, x, 0.842, z, 0.011, 0.0045, 0.011);
    ball(m.red, x, 0.846, z, 0.0075, 0.0032, 0.0075);
    for (const offset of [-0.177, 0.177]) {
      const cx = x + offset;
      const fork = offset * e < 0;
      ball(m.silver, cx, 0.779, z + e * 0.041, 0.009, 0.004, 0.073);
      box(m.silver, cx, 0.78, z - e * 0.016, 0.009, 0.006, 0.085, 0.002);
      if (fork) {
        box(m.silver, cx, 0.782, z - 0.053 * e, 0.025, 0.004, 0.026, 0.002);
        for (let k = 0; k < 4; k++)
          box(m.silver, cx + (k - 1.5) * 0.007, 0.782, z - 0.083 * e, 0.003, 0.003, 0.044);
      } else box(m.silver, cx, 0.782, z - 0.077 * e, 0.017, 0.005, 0.092, 0.002);
    }
    const gx = 1.075 * s,
      gz = z + 0.058 * e;
    turn(m.glass, gx, 0.773, gz, [
      [0, 0],
      [0.039, 0.002],
      [0.038, 0.004],
      [0.006, 0.009],
      [0.004, 0.018],
      [0.004, 0.082],
      [0.011, 0.094],
      [0.033, 0.107],
      [0.044, 0.128],
      [0.045, 0.158],
      [0.037, 0.19],
    ]);
    turn(m.wine, gx, 0.773, gz, [
      [0.006, 0.095],
      [0.031, 0.108],
      [0.042, 0.13],
      [0.043, 0.143],
      [0, 0.143],
    ]);
    ring(m.silver, gx, 0.963, gz, 0.037, 0.00085);
    ring(m.silver, gx, 0.776, gz, 0.037, 0.0011);
    const cx = 0.532 * s;
    turn(m.china, cx, 0.772, z, [
      [0, 0],
      [0.073, 0.008],
      [0.073, 0.01],
      [0, 0.009],
    ]);
    turn(m.china, cx, 0.782, z, [
      [0, 0],
      [0.029, 0.001],
      [0.044, 0.028],
      [0.046, 0.065],
      [0.042, 0.064],
      [0.039, 0.031],
      [0, 0.012],
    ]);
    ring(m.gold, cx, 0.846, z, 0.044, 0.0016);
    add(m.black, new T.CylinderGeometry(0.041, 0.037, 0.002, 28), cx, 0.837, z);
    ring(m.china, cx - s * 0.046, 0.816, z, 0.021, 0.0048, 0);
  }

  function table(s: number) {
    box(m.dark, s * 0.858, 0.724, 0, 0.828, 0.075, 0.8, 0.018);
    turn(m.brass, 0.818 * s, 0, 0, [
      [0.166, 0],
      [0.159, 0.031],
      [0.054, 0.074],
      [0.043, 0.63],
      [0.125, 0.698],
    ]);
    // Parametric linen, with an actual hem and scalloping on the free end.
    cloth(m.linen, 58, 32, (a, b) => {
      const t = Math.max(0, (0.245 - a) / 0.245);
      const z = (b - 0.5) * 0.838;
      const fall = Math.max(0, (Math.abs(z) - 0.381) * 25.9);
      return [
        s * (0.435 + Math.max(0, a - 0.245) * 1.095 - t * 0.022 + t * 0.019 * Math.sin(b * 39)),
        0.771 - t * 0.262 - fall * (0.108 + 0.017 * Math.sin(a * 36)),
        z + Math.sign(z) * fall * 0.008 * Math.sin(a * 47),
      ];
    });
    for (const e of sides) place(s, e);
    const x = 1.117 * s,
      z = -0.155;
    turn(m.gold, x, 0.772, z, [
      [0, 0.002],
      [0.092, 0.001],
      [0.093, 0.01],
      [0.071, 0.02],
      [0.044, 0.024],
      [0.019, 0.044],
      [0.014, 0.071],
      [0.01, 0.243],
      [0.021, 0.266],
      [0.022, 0.298],
      [0.056, 0.325],
    ]);
    ball(m.jade, x, 0.879, z, 0.031, 0.059, 0.031);
    for (const y of [0.83, 0.93, 1.03, 1.082]) ring(m.brass, x, y, z, 0.021, 0.005);
    cloth(m.shade, 144, 12, (a, b) => {
      const angle = a * Math.PI * 2;
      const radius = 0.1545 - 0.061 * b + 0.0032 * Math.cos(36 * angle);
      return [x + radius * Math.sin(angle), 1.093 + 0.196 * b, z + radius * Math.cos(angle)];
    });
    for (const [y, r] of [
      [1.093, 0.158],
      [1.11, 0.154],
      [1.278, 0.101],
      [1.29, 0.097],
    ])
      ring(m.brass, x, y, z, r, 0.003);
    ball(m.gold, x, 1.306, z, 0.013, 0.018, 0.013);
    // Candle, ceramic vase and spray of small red camellias.
    const candle = 0.647 * s;
    turn(m.gold, candle, 0.771, 0, [
      [0, 0],
      [0.045, 0],
      [0.046, 0.007],
      [0.011, 0.018],
      [0.009, 0.071],
      [0.027, 0.088],
      [0.028, 0.095],
      [0, 0.095],
    ]);
    add(m.napkin, new T.CylinderGeometry(0.016, 0.017, 0.116, 20), candle, 0.921, 0);
    add(m.black, new T.CylinderGeometry(0.001, 0.001, 0.008, 8), candle, 0.982, 0);
    turn(
      m.flame,
      candle,
      0.984,
      0,
      [
        [0.001, 0],
        [0.005, 0.003],
        [0.006, 0.009],
        [0.005, 0.014],
        [0.003, 0.019],
        [0, 0.032],
      ],
      14
    );
    turn(m.jade, s * 0.91, 0.771, 0.022, [
      [0.028, 0],
      [0.038, 0.009],
      [0.05, 0.057],
      [0.043, 0.101],
      [0.022, 0.133],
      [0.021, 0.166],
      [0.026, 0.174],
      [0.023, 0.178],
      [0.019, 0.172],
    ]);
    ring(m.gold, s * 0.91, 0.948, 0.022, 0.024, 0.0022);
    for (let j = 0; j < 6; j++) {
      const a = j * 2.4;
      const fx = s * (0.91 + 0.071 * Math.sin(a)),
        fz = 0.022 + 0.056 * Math.cos(a),
        fy = 1.011 + 0.058 * Math.sin(a * 1.36);
      thread(m.leaf, 0.003, [0.91 * s, 0.922, 0.022], [0.91 * s, 0.957, 0.022], [fx, fy, fz]);
      ball(m.leaf, fx, fy - 0.023, fz, 0.014, 0.038, 0.012, a);
      for (let k = 0; k < 13; k++) {
        const b = k * 2.4;
        const petal = new T.SphereGeometry(1, 8, 6).scale(0.011, 0.014, 0.003);
        const distance = 0.005 + 0.00145 * k;
        add(
          j === 3 ? m.napkin : m.red,
          petal,
          fx + distance * Math.sin(b),
          fy + 0.004 - k * 0.0006,
          fz + distance * Math.cos(b),
          0.23 + k * 0.055,
          b
        );
      }
      ball(m.gold, fx, fy + 0.012, fz, 0.004);
    }
  }

  // Ceiling roses and cut opaline pendants.
  turn(m.brass, 0, 0, 0, [
    [0.017, 2.163],
    [0.021, 2.331],
    [0.061, 2.356],
    [0.12, 2.38],
    [0.159, 2.413],
    [0.197, 2.43],
    [0.21, 2.46],
  ]);
  ball(m.opal, 0, 2.173, 0, 0.18, 0.098, 0.18);
  for (const [y, r] of [
    [2.155, 0.181],
    [2.205, 0.174],
    [2.24, 0.135],
    [2.078, 0.052],
  ])
    ring(m.gold, 0, y, 0, r, 0.007);
  ball(m.brass, 0, 2.067, 0, 0.027, 0.028, 0.027);
  assemble(7);

  box(m.under, 0, -0.039, 0, 2.68, 0.075, 13.7);
  add(m.carpet, new T.PlaneGeometry(0.812, 13.65), 0, 0.002, 0, -Math.PI / 2);
  for (const s of sides) {
    const z = 6.718 * s;
    box(m.dark, 0, 1.25, z, 2.68, 2.5, 0.065);
    box(m.oak, 0, 1.047, z - 0.048 * s, 0.835, 2.09, 0.058);
    box(m.green, 0, 1.46, z - 0.083 * s, 0.505, 0.839, 0.018, 0.009);
    ring(m.gold, 0, 1.46, z - 0.103 * s, 0.191, 0.008, 0);
    ring(m.gold, 0, 1.46, z - 0.103 * s, 0.165, 0.003, 0);
    ball(m.gold, 0, 1.46, z - 0.109 * s, 0.043, 0.043, 0.013);
    for (const x of [-0.336, 0.336]) box(m.gold, x, 0.616, z - 0.087 * s, 0.012, 1.024, 0.008);
    for (const y of [0.173, 0.716, 0.756, 2.008])
      box(m.gold, 0, y, z - 0.087 * s, 0.673, 0.011, 0.009);
    for (let i = 0; i < 12; i++) {
      box(m.gold, 0, 1.46, z - 0.101 * s, 0.319, 0.009, 0.006, 0, (i * Math.PI) / 12);
    }
    ball(m.gold, 0.282, 0.938, z - 0.112 * s, 0.035);
    for (const e of sides) {
      box(m.gold, e * 0.263, 1.46, z - 0.101 * s, 0.014, 0.878, 0.012);
      box(m.gold, 0, 1.46 + e * 0.43, z - 0.101 * s, 0.529, 0.016, 0.012);
      box(m.brass, e * 0.437, 1.04, z - 0.091 * s, 0.031, 2.1, 0.041);
      box(m.oak, e * 0.83, 1.36, z - 0.062 * s, 0.59, 1.25, 0.044);
      ball(m.opal, e * 0.723, 1.62, z - 0.164 * s, 0.067, 0.107, 0.067);
    }
  }
  assemble(1);
  return m.lightWindows;
}
