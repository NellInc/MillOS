import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';
import { endPeople } from './endPeople';
import {
  armAxis,
  blendWeights,
  createSheet,
  createTailor,
  TRUNK_Z,
  type P3,
  type Spot,
  type Wall,
} from './workerCut';

/**
 * A working coat cut in one piece (art entry C7), from the collar to the knee: no
 * seam round the chest, lapels turned back over a shirt, one row of buttons, and a
 * front that is lapped over and stays shut on the stride. Takes the place of
 * `workerWarehouseCoat.ts`, whose upper half was the shirt in the coat's colour.
 *
 * Working if, in front, side and walking pictures, no trousers show between its
 * fronts, and nothing of the shirt shows but in the opening at the neck.
 */
const HEM = {
  long: { masculine: 0.545, feminine: 0.575 },
  jacket: { masculine: 0.79, feminine: 0.85 },
} as const;
/** Where the fronts part: the top button. */
const TOP_BUTTON = { masculine: 1.295, feminine: 1.325 } as const;
/** Half the opening at the shoulder, and how far round each front laps, degrees. */
const NECK = 0.052;
const LAP = 16;
const COLUMNS = 56,
  UPPER = 9;
const SLEEVE_COLUMNS = 16;

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const rad = THREE.MathUtils.degToRad;

export function createWholeCoat(
  source: THREE.SkinnedMesh,
  body: WorkerBodyType,
  jacket = false
): THREE.BufferGeometry | null {
  const tailor = createTailor(source, body);
  if (!tailor) return null;
  const { cut, cast, walls } = tailor;
  const BREAK = TOP_BUTTON[body];
  // ART endPeople: the plain coat, with nothing on its back, goes when it is on for good.
  const made = endPeople('coat');
  const hem = HEM[jacket ? 'jacket' : 'long'][body] + (made && !jacket ? 0.045 : 0);
  const LOWER = made ? 22 : 17;
  const chest = walls.filter(
    ({ p }) => p.some((v) => v.y > 1.2) && p.every((v) => Math.abs(v.x) < 0.27)
  );
  // The armhole stands clear of however wide this chest is.
  let hole: number = cut.hole;
  const trunk = chest.filter(({ p }) => p.every((v) => v.y < 1.385));
  for (const y of [1.33, 1.36])
    for (const way of [1, -1]) {
      const found = cast(trunk, [0, y, TRUNK_Z], [way, 0, 0]);
      if (found) hole = Math.max(hole, Math.min(0.215, found.reach + 0.018));
    }
  const edge = hole + 0.012;

  /** Where a column leaves off: at the neck, over the shoulder, or round the armhole. */
  const FRONT = 48,
    BACK = 132;
  const leaves = (round: number): [x: number, pitch: number] => {
    if (round <= FRONT) {
      const f = round / FRONT;
      // ART endPeople: front and back only just met on the shoulder, and a raised arm drew
      // them apart. Now the front reaches a good way under the back.
      const over = made ? 17 * step(f, 0.04, 0.2) * (1 - 0.7 * step(f, 0.8, 1)) : 0;
      return [mix(NECK, edge, f), mix(74, 97, Math.min(1, f * 2.5)) + over];
    }
    if (round <= 90) return [edge, mix(97, -90, (round - FRONT) / (90 - FRONT))];
    if (round <= BACK) return [edge, mix(270, 92, (round - 90) / (BACK - 90))];
    const f = (round - BACK) / (180 - BACK);
    return [mix(edge, 0, f), mix(92, 124, f)];
  };
  /** The shirt's own surface on the way from the top button to there: `t` 0 to 1. */
  const surface = (angle: number, t: number): Spot | null => {
    const turned = ((((angle + 180) % 360) + 360) % 360) - 180;
    const side = turned < 0 ? -1 : 1;
    const [x, pitch] = leaves(Math.abs(turned));
    const s = step(t, 0, 1) * 0.35 + t * 0.65;
    const p = rad(pitch),
      a = rad(turned);
    const origin: P3 = [
      side * x * s,
      mix(BREAK, cut.axisY, s),
      mix(TRUNK_Z, armAxis(body, edge), s),
    ];
    const way: P3 = [
      Math.sin(a) * (1 - s),
      Math.sin(p) * s,
      Math.cos(a) * (1 - s) + Math.cos(p) * s,
    ];
    const found = cast(chest, origin, way);
    if (!found) return null;
    const ray = new THREE.Vector3(...way).normalize();
    // The back's edge lies over the front's, and flat again under the collar.
    const from = Math.abs(turned);
    const upper = made ? 0.0015 + 0.002 * t * step(from, 118, 140) * (1 - step(from, 150, 168)) : 0;
    // Out along the ray for ease; the shoulder keeps closer than the chest.
    return { p: found.p.addScaledVector(ray, mix(0.012, 0.009, t) + upper), w: found.w };
  };
  const angleOf = (c: number) => mix(-LAP, 360 + LAP, c / COLUMNS);
  /** Above the top button the two fronts draw back to either side of the neck. */
  const drawnBack = (angle: number, t: number) => {
    const from = angle > 180 ? 360 - angle : angle;
    if (from >= 14) return angle;
    const at = mix(from, mix(5, 14, (from + LAP) / (14 + LAP)), step(t, 0, 0.55));
    return angle > 180 ? 360 - at : at;
  };

  const rows: Spot[][] = [];
  const last: (Spot | null)[] = [];
  for (let r = 0; r < UPPER; r++) {
    // From the button up, so that a ray that finds nothing keeps the point below it.
    const t = (r + 1) / UPPER;
    rows.unshift(
      Array.from({ length: COLUMNS + 1 }, (_, c) => {
        const spot = surface(drawnBack(angleOf(c), t), t) ?? last[c];
        if (!spot) return { p: new THREE.Vector3(0, BREAK, TRUNK_Z), w: new Map() };
        last[c] = spot;
        return { p: spot.p.clone(), w: spot.w };
      })
    );
  }
  // From the top button down it hangs from the widest thing under it.
  const height = (r: number) => mix(BREAK, hem, (r / (LOWER - 1)) ** 0.96);
  const radii: number[][] = [];
  const needed: number[][] = [];
  for (let r = 0; r < LOWER; r++) {
    const y = height(r);
    const around = tailor.hull(y);
    const fall = r ? height(r - 1) - y : 0;
    const line = Array.from({ length: COLUMNS + 1 }, (_, c) => {
      const a = rad(angleOf(c));
      const clear =
        0.013 +
        0.02 * step(cut.hip - y, 0, 0.35) +
        0.012 * step(Math.abs(Math.sin(a)), 0.45, 0.8) * step(cut.hip - y, 0, 0.14) +
        0.012 * step(-Math.cos(a), -0.2, 0.6) * step(cut.belt - y, 0, 0.12);
      const draw = jacket ? 0 : mix(0.1, -0.09, step(cut.belt - y, 0, cut.belt - cut.fork + 0.05));
      return Math.max(around(a) + clear, r ? radii[r - 1][c] - draw * fall : 0);
    });
    radii.push(line);
    needed.push([...line]);
  }
  for (let c = 0; c <= COLUMNS; c++)
    for (let r = 1; r < LOWER - 1; r++)
      for (let i = 0; i < r; i++)
        for (let j = r + 1; j < LOWER; j++) {
          const t = (height(i) - height(r)) / (height(i) - height(j));
          radii[r][c] = Math.max(radii[r][c], mix(needed[i][c], needed[j][c], t) - 0.004);
        }
  for (let pass = 0; pass < 5; pass++) {
    const was = radii.map((line) => [...line]);
    for (let r = 0; r < LOWER; r++)
      for (let c = 0; c <= COLUMNS; c++) {
        const line = was[r];
        const beside = (line[Math.max(0, c - 1)] + line[Math.min(COLUMNS, c + 1)]) / 2;
        const along = r && r < LOWER - 1 ? (was[r - 1][c] + was[r + 1][c]) / 2 : line[c];
        // Two millimetres of give, so that the cloth rounds off what it hangs from.
        radii[r][c] = Math.max(needed[r][c] - 0.002, (beside + 2 * line[c] + along) / 4);
      }
  }
  const belted = made && !jacket;
  /** What the half-belt takes in, and the gathers it leaves under it. */
  const tucked = (y: number, a: number) => {
    if (!belted) return 0;
    const behind = step(-Math.cos(a), -0.75, 0.15);
    const waist = Math.exp(-(((y - cut.belt - 0.03) / 0.085) ** 2));
    const below = step(cut.belt + 0.01 - y, 0, 0.1);
    const pleat = Math.sin(a * 13 + 0.6) * step(-Math.cos(a), 0, 0.5);
    return (
      -0.034 * behind * waist +
      0.012 * behind * below +
      pleat * 0.007 * below * (1 - 0.35 * step(cut.hip - y, 0, 0.35))
    );
  };
  /** Sitting, the skirt lies on the thighs and is pressed flat under them. */
  const seated: Spot[][] = rows.map((line) => line);
  const lows = radii.map((line, r) => {
    const y = height(r);
    const around = tailor.hull(y);
    const down = step(cut.belt + 0.02 - y, 0, 0.12);
    return line.map((standing, c) => {
      const a = rad(angleOf(c));
      return mix(standing, around(a) + mix(0.007, 0.017, step(Math.cos(a), -0.45, 0.15)), down);
    });
  });
  for (let pass = 0; pass < 6; pass++) {
    const was = lows.map((line) => [...line]);
    for (let r = 1; r < LOWER - 1; r++)
      for (let c = 1; c < COLUMNS; c++)
        lows[r][c] = Math.max(
          was[r][c] - 0.003,
          (was[r][c - 1] + was[r][c + 1] + was[r - 1][c] + was[r + 1][c] + 2 * was[r][c]) / 6
        );
  }
  const vent = cut.hip - 0.09;
  for (let r = 0; r < LOWER; r++) {
    const y = height(r);
    const low = belted ? lows[r] : radii[r];
    const flat: Spot[] = [];
    rows.push(
      Array.from({ length: COLUMNS + 1 }, (_, c) => {
        const a = rad(angleOf(c));
        const fold =
          step(cut.hip + 0.03 - y, 0, 0.32) *
          0.0085 *
          Math.sin(a * 7 + 0.8) *
          (0.25 + 0.75 * step(Math.abs(Math.sin(a / 2)), 0.2, 0.7));
        const lap =
          0.005 * step(c, COLUMNS - 9, COLUMNS - 6) -
          0.005 * step(6 - c, 0, 3) +
          // The vent: its left side lies over its right.
          (belted && c > COLUMNS / 2 && c < COLUMNS / 2 + 5 ? 0.007 * step(vent - y, 0, 0.05) : 0);
        const radius = radii[r][c] + fold + lap + tucked(y, a);
        const [x, z] = [Math.sin(a) * radius, TRUNK_Z + Math.cos(a) * radius];
        const near = low[c] + lap + 0.3 * fold + tucked(y, a) * (1 - step(cut.belt - y, 0, 0.1));
        flat.push({
          p: new THREE.Vector3(Math.sin(a) * near, y, TRUNK_Z + Math.cos(a) * near),
          w: new Map(),
        });
        const above =
          y > cut.belt - 0.18
            ? (cast(chest, [0, y, TRUNK_Z], [Math.sin(a), 0, Math.cos(a)])?.w ?? undefined)
            : undefined;
        return { p: new THREE.Vector3(x, y, z), w: tailor.carried(x, y, z, above) };
      })
    );
    seated.push(flat);
  }
  const sheet = createSheet(rows);
  sheet.smooth(2, 1, UPPER + 2, 0.5);
  // One cloth over both legs: more of it, and no cleft opens between them on a stride.
  sheet.smooth(belted ? 7 : 3, 2, UPPER + LOWER, 0.5, false);
  const satSheet = belted ? createSheet(seated) : null;
  /** Where each corner goes when its wearer sits, in the order they are sewn. */
  const down: number[] = [];
  const sew = ({ p, w }: Spot, tone: number, low: THREE.Vector3 = p) => {
    const i = tailor.emit(p, w, tone);
    down[i * 3] = low.x;
    down[i * 3 + 1] = low.y;
    down[i * 3 + 2] = low.z;
    return i;
  };
  /** The same place on the sheet standing and sitting, sewn on. */
  const sewAt = (r: number, c: number, lift: number, tone: number) =>
    sew(sheet.at(r, c, lift), tone, satSheet?.at(r, c, lift).p);

  // --- Sleeves: tubes let in at the armhole, eased over the elbow ----------------
  for (const side of [-1, 1]) {
    const arm = walls.filter(
      ({ p }) =>
        p.every((v) => v.x * side > hole - 0.03) && p.some((v) => Math.abs(v.x) < 0.6 && v.y > 1.3)
    );
    // Long enough to cover the edge of a glove.
    const wrist = Math.abs(tailor.wrist(side > 0).x) + (made ? 0.014 : 0.004);
    const at = [
      hole - 0.004,
      hole + 0.008,
      hole + 0.03,
      hole + 0.06,
      0.265,
      0.295,
      0.32,
      0.342,
      0.366,
      0.41,
      0.465,
      ...(made ? [wrist - 0.07, wrist - 0.066, wrist - 0.061] : [0.52]),
      wrist - 0.006,
      wrist,
      wrist - 0.005,
    ];
    const near = at.map((x) =>
      arm.filter(
        ({ p }: Wall) =>
          Math.min(...p.map((v) => v.x * side)) <= x && Math.max(...p.map((v) => v.x * side)) >= x
      )
    );
    let before: number[] = [];
    const tube = at.map((x, r) => {
      const axisZ = armAxis(body, x);
      const found = Array.from({ length: SLEEVE_COLUMNS }, (_, c) => {
        const a = (c / SLEEVE_COLUMNS) * Math.PI * 2;
        return cast(near[r], [side * x, cut.axisY, axisZ], [0, Math.cos(a), Math.sin(a)]);
      });
      const raw = found.map((f) => Math.min(0.095, f?.reach ?? 0.036));
      const reach = raw.map((d, c) => {
        const eased =
          (raw[(c + SLEEVE_COLUMNS - 1) % SLEEVE_COLUMNS] + 2 * d + raw[(c + 1) % SLEEVE_COLUMNS]) /
          4;
        const wide = Math.max(d, eased, r > 2 ? before[c] - 0.12 * (x - at[r - 1]) : 0);
        // The last ring of a cuff meets the hand, which is broader: a cuff stays as wide as it was.
        return made && r > 11 ? Math.min(wide, before[c] + 0.0015) : wide;
      });
      before = reach;
      const lift =
        r === at.length - 1
          ? -0.004
          : // Let in deeper, or its first rings come out through a raised shoulder.
            ((made ? [-0.009, -0.001, 0.0062, 0.0105] : [-0.003, 0.004, 0.0075])[r] ?? 0.0115) +
            (made ? (r === 11 ? -0.001 : r > 11 ? 0.002 : r > 6 ? -0.002 : 0) : 0);
      return reach.map((d, c): Spot => {
        const a = (c / SLEEVE_COLUMNS) * Math.PI * 2;
        // Rucks where the arm bends, deepest inside the elbow, and slack above the cuff.
        const ruck = made
          ? (r >= 4 && r <= 10 ? 0.0045 : 0) * Math.sin(a * 2 + r * 2.1 * side + 0.6)
          : 0;
        const radius = d + lift + ruck;
        const p = new THREE.Vector3(
          side * x,
          cut.axisY + Math.cos(a) * radius,
          axisZ + Math.sin(a) * radius
        );
        return { p, w: found[c]?.w ?? tailor.nearest(tailor.spots, p.x, p.y, p.z) };
      });
    });
    // The elbow bends over a hand's breadth, not from one ring to the next.
    for (let pass = 0; pass < 4; pass++) {
      const was = tube.map((ring) => ring.map(({ w }) => w));
      for (let r = 3; r < at.length - 3; r++)
        for (const [c, cell] of tube[r].entries())
          cell.w = blendWeights(was[r][c], blendWeights(was[r - 1][c], was[r + 1][c], 0.5), 0.5);
    }
    const start = tailor.count();
    for (const [r, ring] of tube.entries())
      for (let c = 0; c <= SLEEVE_COLUMNS; c++) {
        // ART endPeople: only the plain tones in the else stay with it off.
        const tone = made
          ? ([0.7, 0.74, 0.96][r] ??
            (r === 11
              ? 0.5
              : r > 11
                ? r === at.length - 1
                  ? 0.5
                  : 1.06
                : // Slanting creases, dark in the trough as the ruck above is deep.
                  0.98 +
                  0.09 *
                    Math.sin((c / SLEEVE_COLUMNS) * Math.PI * 4 + r * 2.1 * side + 0.6) *
                    (r >= 4 ? 1 : 0)))
          : r >= at.length - 3
            ? 0.82
            : r < 2
              ? 0.8
              : 1;
        sew(ring[c % SLEEVE_COLUMNS], tone);
      }
    tailor.grid(SLEEVE_COLUMNS + 1, at.length, start, side > 0);
  }
  const tailStart = tailor.count();

  // --- The sheet itself, and what is sewn on it -----------------------------------
  /** Dye that folds and years have moved: dark under the arm, the belt and in a pleat. */
  const shadeOf = (r: number, c: number) => {
    const y = rows[r][c].p.y,
      a = rad(angleOf(c));
    const side = Math.abs(Math.sin(a)),
      behind = step(-Math.cos(a), -0.2, 0.4);
    const arm = 0.2 * step(side, 0.8, 0.98) * step(y, cut.belt, cut.belt + 0.14);
    const under = belted ? 0.26 * behind * Math.exp(-(((y - cut.belt + 0.03) / 0.035) ** 2)) : 0;
    const pleat =
      belted && y < cut.belt
        ? 0.13 * Math.sin(a * 13 + 0.6) * step(-Math.cos(a), 0, 0.5) * step(cut.belt - y, 0, 0.08)
        : 0;
    const crease = 0.07 * Math.sin(y * 70 + Math.sin(a * 3) * 2.6) * step(1.3 - y, 0, 0.1);
    const shoulder = 0.09 * step(y, 1.36, 1.44);
    return (1 - arm - under + pleat + crease * (y > cut.belt ? 1 : 0.25) + shoulder) * 0.98;
  };
  for (const [r, row] of rows.entries())
    for (const [c, spot] of row.entries()) {
      const front = c === 0 || c === COLUMNS ? 0.6 : c === COLUMNS - 1 ? 0.9 : 1;
      const end = r === rows.length - 1 ? 0.68 : r === 0 ? 0.86 : 1;
      sew(spot, Math.min(front, end) * (made ? shadeOf(r, c) : 1), seated[r][c].p);
    }
  tailor.grid(COLUMNS + 1, rows.length, tailStart);

  const lay = (cells: Spot[][], tones: readonly number[]) => {
    const start = tailor.count();
    for (const [r, row] of cells.entries()) for (const spot of row) sew(spot, tones[r]);
    tailor.grid(cells[0].length, cells.length, start);
  };
  // Lapels: from the top button up each opening, turned back over the chest.
  for (const right of [false, true]) {
    const sign = right ? -1 : 1;
    const cells: Spot[][] = [];
    const tones: number[] = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10,
        r = mix(UPPER - (right ? 1.9 : 3.2), 1.7, v);
      // Widest two thirds of the way up, then the notch under the collar.
      const wide = 0.05 + 4.1 * step(v, 0, 0.72) * (1 - 0.62 * step(v, 0.86, 0.94));
      const c0 = right ? COLUMNS : 0;
      const row = (
        [
          [0, 0.004],
          [0.16, 0.0125],
          [0.6, 0.0125],
          [0.96, 0.0095],
          [1, 0.002],
        ] as const
      ).map(([u, lift]) => sheet.at(r, c0 + sign * u * wide, lift * step(v, -0.05, 0.12) + 0.001));
      cells.unshift(right ? row.reverse() : row);
      tones.unshift(1.03);
    }
    lay(cells, tones);
  }
  // The collar stands round the neck and falls back on the shoulders.
  const ring: [x: number, pitch: number, out: number, outPitch: number][] = [];
  for (let i = 0; i <= 7; i++) {
    const f = i / 7;
    ring.push([
      NECK * (f < 0.45 ? 1 : 1 - (f - 0.45) / 0.55),
      mix(70, 124, step(f, 0, 0.85)),
      mix(0.036, 0.018, f) + NECK * (f < 0.45 ? 1 : 1 - (f - 0.45) / 0.55),
      mix(62, 151, step(f, 0, 0.9)),
    ]);
  }
  const round = [
    ...ring.map((at) => [1, ...at] as const),
    ...ring
      .slice(0, -1)
      .reverse()
      .map((at) => [-1, ...at] as const),
  ];
  const lie = (side: number, x: number, pitch: number, lift: number): Spot | null => {
    const p = rad(pitch);
    const found = cast(
      chest,
      [side * x, cut.axisY, armAxis(body, x)],
      [0, Math.sin(p), Math.cos(p)]
    );
    return (
      found && {
        p: found.p.add(new THREE.Vector3(0, Math.sin(p), Math.cos(p)).multiplyScalar(lift)),
        w: found.w,
      }
    );
  };
  const collar = round.map(([side, x, pitch, out, outPitch]) => {
    const foot = lie(side, x, pitch, 0.008);
    const fall = lie(side, out, outPitch, 0.021);
    if (!foot || !fall) return null;
    const tuck = lie(side, out + 0.002, outPitch, 0.006) ?? fall;
    const stand = {
      p: foot.p.clone().add(new THREE.Vector3(0, 0.026, 0)),
      w: foot.w,
    };
    const over = {
      p: foot.p
        .clone()
        .lerp(fall.p, 0.35)
        .add(new THREE.Vector3(0, 0.026, 0)),
      w: foot.w,
    };
    return [foot, stand, over, fall, tuck];
  });
  if (collar.every((c) => c))
    lay(
      [0, 1, 2, 3, 4].map((r) => collar.map((c) => c![r])),
      [0.62, 0.9, 1.06, 1.04, 0.6]
    );

  // Two patch pockets on the skirt and one on the breast, each with a turned top.
  const row = (y: number) => {
    let r = UPPER;
    while (r < rows.length - 2 && height(r + 1 - UPPER) > y) r++;
    return r + (height(r - UPPER) - y) / (height(r - UPPER) - height(r + 1 - UPPER) || 1);
  };
  const column = (angle: number) => ((angle + LAP) / (360 + 2 * LAP)) * COLUMNS;
  const pocket = (top: number, bottom: number, from: number, to: number) => {
    const rs = [0, 0.02, 0.17, 0.19, 0.55, 0.98, 1].map((v) => mix(top, bottom, v));
    const cs = [0, 0.05, 0.35, 0.65, 0.95, 1].map((v) => mix(from, to, v));
    const start = tailor.count();
    for (const [i, r] of rs.entries())
      for (const [k, c] of cs.entries()) {
        const rim = i === 0 || i === rs.length - 1 || k === 0 || k === cs.length - 1;
        sewAt(
          r,
          c,
          rim ? 0.0008 : i < 3 ? 0.0085 : 0.0065,
          rim ? (made ? 0.42 : 0.56) : i === 2 ? (made ? 0.55 : 0.8) : i < 2 ? 1.05 : 1
        );
      }
    tailor.grid(cs.length, rs.length, start);
  };
  const low = cut.belt - 0.075;
  pocket(row(low), row(Math.max(hem + 0.045, low - 0.165)), column(34), column(72));
  pocket(row(low), row(Math.max(hem + 0.045, low - 0.165)), column(288), column(326));
  pocket(UPPER * 0.6, UPPER + 0.5, column(24), column(51));

  const button = (r: number, c: number, size: number, lift = 0.006) => {
    const { p, w } = sheet.at(r, c, lift);
    const low = satSheet?.at(r, c, lift).p ?? p;
    const out = p.clone().sub(sheet.at(r, c).p).normalize();
    const across = new THREE.Vector3(0, 1, 0).cross(out).normalize();
    const rise = out.clone().cross(across);
    const spot = (x: number, y: number, z: number, from: THREE.Vector3) =>
      from.clone().addScaledVector(across, x).addScaledVector(rise, y).addScaledVector(out, z);
    const centre = sew({ p, w }, 0.44, low);
    for (let k = 0; k <= 8; k++) {
      const x = Math.cos((k / 8) * Math.PI * 2) * size,
        y = Math.sin((k / 8) * Math.PI * 2) * size;
      sew({ p: spot(x, y, -0.003, p), w }, 0.2, spot(x, y, -0.003, low));
      if (k) tailor.index.push(centre, centre + k, centre + k + 1);
    }
  };
  // One row of buttons down the lap, from the break to the hip.
  const seat = column(360);
  const buttons = jacket ? 4 : 5;
  for (let i = 0; i < buttons; i++) {
    const y = mix(BREAK - 0.012, Math.max(hem + 0.06, cut.hip - 0.13), i / (buttons - 1));
    if (made) {
      button(row(y), seat, 0.0115);
      continue;
    }
    const { p, w } = sheet.at(row(y), seat, 0.005);
    const centre = tailor.emit(p, w, 0.36);
    for (let k = 0; k <= 10; k++) {
      const turn = (k / 10) * Math.PI * 2;
      tailor.emit(
        new THREE.Vector3(
          p.x + Math.cos(turn) * 0.0095,
          p.y + Math.sin(turn) * 0.0095,
          p.z - 0.003
        ),
        w,
        0.24
      );
      if (k) tailor.index.push(centre, centre + k, centre + k + 1);
    }
  }
  if (made) {
    /** A felled seam: a raised welt with its own shadow beside it, metres either way. */
    const FELL = [
      [-0.0095, 0.0008, 0.98],
      [-0.0078, 0.0029, 1.05],
      [-0.0005, 0.0029, 1.05],
      [0.0013, 0.0012, 0.54],
      [0.0068, 0.0008, 0.94],
    ] as const;
    const wideAt = (r: number, c: number) =>
      sheet.at(r, c + 0.5).p.distanceTo(sheet.at(r, c - 0.5).p) || 0.03;
    const tallAt = (r: number, c: number) =>
      sheet
        .at(Math.min(r + 0.5, rows.length - 1), c)
        .p.distanceTo(sheet.at(Math.max(0, r - 0.5), c).p) || 0.03;
    const downSeam = (c: number, from: number, to: number) => {
      const start = tailor.count();
      // On every row of the sheet, or the cloth between two rows comes up through it.
      const on = [from];
      for (let r = Math.floor(from) + 1; r < to; r++) if (r - from > 0.2) on.push(r);
      on.push(to);
      for (const r of on) {
        const by = wideAt(r, c);
        for (const [off, lift, tone] of FELL) sewAt(r, c + off / by, lift, tone);
      }
      tailor.grid(FELL.length, on.length, start);
    };
    const last = rows.length - 1.02;
    // Down each side, across the shoulders, and from there down the middle of the back.
    for (const angle of [97, 263]) downSeam(column(angle), UPPER * 0.62, last);
    const yokeY = body === 'masculine' ? 1.375 : 1.36;
    const yoke: [number, number][] = [];
    for (let c = Math.ceil(column(112)); c <= column(248); c++) {
      let r = 0;
      while (r < UPPER + 2 && rows[r + 1][c].p.y > yokeY) r++;
      const [over, under] = [rows[r][c].p.y, rows[r + 1][c].p.y];
      if (over > yokeY) yoke.push([r + (over - yokeY) / (over - under || 1), c]);
    }
    if (yoke.length > 3) {
      const [top] = yoke[Math.floor(yoke.length / 2)];
      // As far as the vent, whose own edge goes on from there.
      downSeam(COLUMNS / 2, top + 0.1, belted ? row(vent + 0.01) : last);
      const start = tailor.count();
      for (const [off, lift, tone] of FELL)
        for (const [r, c] of yoke) sewAt(r + off / tallAt(r, c), c, lift, tone);
      tailor.grid(yoke.length, FELL.length, start);
    }
    if (belted) {
      // The half-belt that draws the back in, buttoned at each end.
      const from = column(118),
        to = column(242),
        across = 16;
      const start = tailor.count();
      for (const [y, lift, tone] of [
        [0.026, 0.0008, 0.5],
        [0.0235, 0.0065, 1.06],
        [-0.0235, 0.0065, 1.03],
        [-0.026, 0.0025, 0.5],
      ] as const)
        for (let i = 0; i <= across; i++) {
          const end = i === 0 || i === across;
          sewAt(
            row(cut.belt + 0.03 + y),
            mix(from, to, i / across),
            end ? 0.0008 : lift,
            end ? 0.45 : tone
          );
        }
      tailor.grid(across + 1, 4, start);
      for (const c of [from + 0.85, to - 0.85]) button(row(cut.belt + 0.03), c, 0.0125, 0.009);
    }
  }

  const geometry = tailor.finish();
  // The sleeve's seam columns lie on each other and must shade as one.
  const normal = geometry.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < tailStart; i += SLEEVE_COLUMNS + 1) {
    const j = i + SLEEVE_COLUMNS;
    n.set(
      normal.getX(i) + normal.getX(j),
      normal.getY(i) + normal.getY(j),
      normal.getZ(i) + normal.getZ(j)
    ).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(j, n.x, n.y, n.z);
  }
  geometry.userData.labCoatFit = { hem, tailStart };
  geometry.userData.wholeCoat = true;
  if (belted) geometry.userData.seatedCoat = new Float32Array(down);
  return geometry;
}

/**
 * What the finished coat hides is left out, so that a bent arm or a lifted knee can
 * never come through it: the shirt but for the opening at the neck, the arms under
 * the sleeves, and the trousers down to a hand above the hem.
 */
export function clearUnderWholeCoat(
  geometry: THREE.BufferGeometry,
  part: 'body' | 'legs',
  hem: number,
  body?: WorkerBodyType
): void {
  const { position, normal } = geometry.attributes;
  const order = geometry.index;
  const button = body === undefined ? 1.3 : TOP_BUTTON[body];
  const covered = (v: number) => {
    const s = Math.abs(position.getX(v)),
      y = position.getY(v),
      z = position.getZ(v);
    if (part === 'legs') return y > hem + 0.11;
    if (s > 0.52) return false;
    // The opening, with the shirt and its collar in it.
    if (y > button - 0.02 && z > TRUNK_Z && s < 0.035 + 0.16 * (y - button)) return false;
    return !(y > 1.49 && s < 0.07);
  };
  const seen: number[] = [];
  for (let i = 0; i < (order?.count ?? position.count); i += 3) {
    const corners = [0, 1, 2].map((c) => order?.getX(i + c) ?? i + c);
    if (!corners.every(covered)) seen.push(...corners);
  }
  geometry.setIndex(seen);
  if (part === 'legs' || !normal) return;
  // What is left of the shirt lies a little closer, clear of lapel and collar.
  for (let i = 0; i < position.count; i++) {
    const s = Math.abs(position.getX(i)),
      y = position.getY(i);
    if (s > 0.2 || y > 1.56) continue;
    const by = 0.007 * Math.max(step(s, 0.02, 0.05), step(1.36 - y, 0, 0.05));
    position.setXYZ(
      i,
      position.getX(i) - normal.getX(i) * by,
      y - normal.getY(i) * by,
      position.getZ(i) - normal.getZ(i) * by
    );
  }
  position.needsUpdate = true;
}
