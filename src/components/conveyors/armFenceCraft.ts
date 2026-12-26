import * as THREE from 'three';
import { ARM_FENCE, ARM_FENCE_RUNS } from '../../constants/armFence';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const YELLOW = '#d2a021';
const BARS = '#20272b';
const DARK = '#29323a';
const RED = '#b3261e';
const LENS = '#4a1512';
const STEEL = '#a3adb2';

/** Room between two bars: a hand goes through, a head does not. */
const PITCH = 0.105;
const LOW = 0.14;

/**
 * The fence itself, into the sack lift's own geometry so that it costs no draw:
 * black bars between yellow posts, a gate with its lock and a red stop beside it,
 * and a light-curtain post at each end of the side the forklift works from.
 */
export function addArmFence(g: PlotGeometry): void {
  const { height, gate, eastX, westX, northZ } = ARM_FENCE;
  const post = (x: number, z: number, top = height + 0.05) => {
    g.box([0.07, top, 0.07], [x, top / 2, z], YELLOW);
    g.box([0.17, 0.014, 0.17], [x, 0.007, z], DARK);
  };
  /** Bars and two rails between two points of a straight run. */
  const panel = (a: readonly [number, number], b: readonly [number, number], colour = BARS) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (const y of [LOW, height - 0.02])
      g.box(alongX ? [long, 0.035, 0.03] : [0.03, 0.035, long], [mx, y, mz], colour);
    const count = Math.max(1, Math.round(long / PITCH) - 1);
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const bar = new THREE.CylinderGeometry(0.009, 0.009, height - 0.03 - LOW, 4, 1, true);
      bar.translate(a[0] + (b[0] - a[0]) * t, (height - 0.03 + LOW) / 2, a[1] + (b[1] - a[1]) * t);
      g.add(bar, BARS);
    }
  };

  for (const { id, from, to } of ARM_FENCE_RUNS) {
    if (id === 'east') continue;
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const bays = Math.round(long / 1.3);
    for (let i = 0; i < bays; i++) {
      const at = (k: number) =>
        [
          from[0] + ((to[0] - from[0]) * k) / bays,
          from[1] + ((to[1] - from[1]) * k) / bays,
        ] as const;
      // The lift's own corner ends the south run; the west one ends at the light curtain.
      if (i > 0 || id === 'west') post(...at(i));
      panel(at(i), at(i + 1));
    }
  }

  // The east side: a short panel, the gate in its own yellow frame, its latch post.
  const [first] = [ARM_FENCE_RUNS[2].from[1] + 0.02];
  post(eastX, gate.fromZ - 0.04);
  panel([eastX, first], [eastX, gate.fromZ - 0.04]);
  panel([eastX, gate.fromZ + 0.03], [eastX, gate.toZ - 0.03], YELLOW);
  for (const z of [gate.fromZ + 0.03, gate.toZ - 0.03])
    g.box([0.035, height - LOW + 0.02, 0.035], [eastX, (height + LOW) / 2, z], YELLOW);
  g.box(
    [0.04, 0.05, gate.toZ - gate.fromZ - 0.08],
    [eastX, 1.02, (gate.fromZ + gate.toZ) / 2],
    YELLOW
  );
  for (const y of [0.45, 1.5]) g.box([0.06, 0.09, 0.05], [eastX, y, gate.toZ], STEEL);
  // The lock, with a handle on the walk's side, and the stop under a yellow collar.
  g.box([0.09, 0.2, 0.09], [eastX + 0.02, 1.08, gate.fromZ + 0.01], DARK);
  g.box([0.03, 0.03, 0.14], [eastX + 0.085, 1.08, gate.fromZ + 0.09], STEEL);
  g.box([0.07, 0.16, 0.12], [eastX + 0.07, 1.36, gate.fromZ - 0.04], YELLOW);
  g.add(
    new THREE.CylinderGeometry(0.032, 0.026, 0.04, 12)
      .rotateZ(-Math.PI / 2)
      .translate(eastX + 0.125, 1.37, gate.fromZ - 0.04),
    RED
  );

  // The light curtain: two square posts, each with a dark lens facing the other.
  for (const [x, way] of [
    [westX, 1],
    [eastX, -1],
  ] as const) {
    g.box([0.1, height + 0.05, 0.1], [x, (height + 0.05) / 2, northZ], YELLOW);
    g.box([0.22, 0.02, 0.22], [x, 0.01, northZ], DARK);
    g.box([0.012, 1.5, 0.045], [x + way * 0.052, 1.02, northZ], LENS);
    g.box([0.11, 0.05, 0.11], [x, height + 0.075, northZ], DARK);
  }
}

/** Yellow hatching on the floor where a pallet stands in reach of the arm. */
export function paintArmBox(plot: PlotGeometry): void {
  const [minX, maxX, minZ, maxZ] = [-18.95, -15.1, 41.12, 42.88];
  const yellow = '#cfa32c';
  const line = 0.09;
  for (const z of [minZ, maxZ])
    plot.box([maxX - minX, 0.01, line], [(minX + maxX) / 2, 0.005, z], yellow);
  for (const x of [minX, maxX])
    plot.box([line, 0.01, maxZ - minZ], [x, 0.005, (minZ + maxZ) / 2], yellow);
  // Strokes at 45 degrees, each cut to the box.
  const deep = maxZ - minZ - line;
  const wide = maxX - minX - line;
  for (let s = 0.42; s < wide + deep; s += 0.42) {
    const from = Math.max(0, s - deep);
    const to = Math.min(wide, s);
    const [a, b] = [minX + line / 2 + from, minX + line / 2 + to];
    const middle = (from + to) / 2;
    plot.box(
      [(to - from) * Math.SQRT2 - 0.07, 0.008, 0.07],
      [(a + b) / 2, 0.004, minZ + line / 2 + (s - middle)],
      yellow,
      Math.PI / 4
    );
  }
}
