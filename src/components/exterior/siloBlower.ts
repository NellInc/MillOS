/**
 * The fan that blows air into the silos, drawn as a fan (art entry finYard): a spiral case
 * that grows towards its outlet, a wire guard over a ringed inlet, a ribbed motor behind it
 * and a guarded shaft between. It stands on the old pad and its outlet meets the same duct.
 *
 * Yard metres, the machine's middle at (bx, bz), its inlet facing +z.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const CASE = '#2b6158';
const CASE_EDGE = '#234f48';
const MOTOR = '#6f7f86';
const DARK = '#252d31';
const ZINC = '#99a3a6';

/** The spiral's radius: tight at the tongue, widest where it turns up into the outlet. */
const TONGUE = 0.3;
const WIDEST = 0.46;

export function addSiloBlower(
  g: PlotGeometry,
  bx: number,
  bz: number,
  /** Where the motor's cable goes, by its bends. */
  cable?: readonly [number, number, number][]
): void {
  // Three centimetres proud of the apron it is cast on, whose top is at 0.16.
  g.box([1.68, 0.19, 2.24], [bx, 0.095, bz], '#8c9092');
  // Two channels bolted down, with feet up to the case.
  for (const x of [-0.42, 0.34]) g.box([0.12, 0.1, 1.72], [bx + x, 0.21, bz - 0.14], DARK);
  // The case. Air goes round it clockwise, seen from the inlet, and leaves upwards on the left.
  const [cx, cy, middle, deep] = [bx + 0.03, 0.75, bz - 0.18, 0.36];
  const outline: THREE.Vector2[] = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = 1.95 - t * (1.95 + Math.PI);
    const r = TONGUE + (WIDEST - TONGUE) * t;
    outline.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  outline.push(new THREE.Vector2(-WIDEST, 0.27), new THREE.Vector2(-0.08, 0.27));
  g.add(
    new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
      depth: deep,
      bevelEnabled: false,
    }).translate(cx, cy, middle - deep / 2),
    CASE
  );
  // The two side plates stand a finger proud of the rim, as pressed cases have them.
  const rim = outline.map((p) => p.clone().multiplyScalar(1.045));
  for (const z of [middle - deep / 2 - 0.012, middle + deep / 2 - 0.008])
    g.add(
      new THREE.ExtrudeGeometry(new THREE.Shape(rim), {
        depth: 0.02,
        bevelEnabled: false,
      }).translate(cx, cy, z),
      CASE_EDGE
    );
  // The outlet's flange, under the duct's square end.
  g.box([0.5, 0.03, 0.46], [bx - 0.24, 1.03, middle], ZINC);
  for (const x of [-0.42, 0.34]) g.box([0.06, 0.42, 0.3], [bx + x, 0.42, middle], CASE_EDGE);
  // The inlet: a turned lip, a dark throat with the wheel's blades in it, and a wire guard.
  const face = middle + deep / 2 + 0.012;
  const throat = 0.23;
  g.add(new THREE.CircleGeometry(throat, 18).translate(cx, cy, face + 0.002), '#0d1214');
  for (let i = 0; i < 10; i++)
    g.add(
      new THREE.PlaneGeometry(0.034, 0.15)
        .translate(0, 0.14, 0)
        .rotateZ((i * Math.PI) / 5)
        .translate(cx, cy, face + 0.004),
      '#4a5659'
    );
  g.add(new THREE.CircleGeometry(0.06, 12).translate(cx, cy, face + 0.006), '#5d696c');
  g.add(
    new THREE.CylinderGeometry(throat + 0.05, throat + 0.005, 0.11, 18, 1, true)
      .rotateX(Math.PI / 2)
      .translate(cx, cy, face + 0.055),
    CASE_EDGE
  );
  g.add(new THREE.TorusGeometry(throat + 0.052, 0.018, 4, 16).translate(cx, cy, face + 0.11), ZINC);
  for (const r of [0.07, 0.135, 0.2])
    g.add(new THREE.RingGeometry(r - 0.006, r + 0.006, 14).translate(cx, cy, face + 0.118), ZINC);
  for (let i = 0; i < 4; i++)
    g.add(
      new THREE.CylinderGeometry(0.0055, 0.0055, 2 * throat + 0.09, 3, 1, true)
        .rotateZ((i * Math.PI) / 4)
        .translate(cx, cy, face + 0.112),
      ZINC
    );
  // Behind: the shaft under its guard, then the motor in its ribs with a cowl at the end.
  const along = (r0: number, r1: number, from: number, to: number, colour: string, sides = 10) =>
    g.add(
      new THREE.CylinderGeometry(r1, r0, to - from, sides)
        .rotateX(Math.PI / 2)
        .translate(cx, cy, middle - (from + to) / 2),
      colour
    );
  along(0.1, 0.1, 0.18, 0.32, '#c9a43a');
  along(0.17, 0.17, 0.32, 0.8, MOTOR);
  for (let i = 0; i < 4; i++) along(0.2, 0.2, 0.37 + i * 0.105, 0.386 + i * 0.105, MOTOR);
  along(0.198, 0.19, 0.78, 0.92, '#56656b');
  g.box([0.16, 0.11, 0.16], [cx + 0.13, cy + 0.2, middle - 0.5], '#56656b');
  for (const z of [0.42, 0.7]) g.box([0.36, 0.34, 0.05], [cx, 0.43, middle - z], DARK);
  const run = (way: readonly (readonly [number, number, number])[], thick: number) =>
    way.slice(1).forEach((to, i) => g.beam(way[i], to, thick, DARK));
  if (cable) run([[cx + 0.2, cy + 0.2, middle - 0.5], ...cable], 0.026);
  else {
    // Conduit from the switch down its post, along the plinth outside the skid, over the
    // skid's channel and up the motor's flank into its box. A cast elbow at every turn.
    const [post, motor] = [bx + 0.56, cx + 0.19];
    const back = middle - 0.5;
    const way = [
      [post, 0.92, bz + 0.61],
      [post, 0.212, bz + 0.61],
      [post, 0.212, back],
      [post, 0.285, back],
      [motor, 0.285, back],
      [motor, cy + 0.16, back],
    ] as const;
    run(way, 0.03);
    for (const [x, y, z] of way.slice(1, -1)) g.box([0.046, 0.046, 0.046], [x, y, z], '#4a5459');
    // Two saddles hold the long length down.
    for (const z of [bz + 0.32, bz - 0.36]) g.box([0.1, 0.03, 0.03], [post, 0.215, z], ZINC);
  }
}

/**
 * The west side's duct (endYard): off the fan's flange at (x, z), over the walkway's edge at
 * chest height and down on to the row's manifold at x 60.48, in lengths with flanges between.
 */
export function addBlowerDuct(g: PlotGeometry, x: number, z: number): void {
  const [end, top, foot] = [60.48, 1.62, 0.88];
  const bend = 0.3;
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = (px: number, py: number) => new THREE.Vector3(px, py, z);
  path.add(new THREE.LineCurve3(v(x, 1.04), v(x, top - bend)));
  path.add(new THREE.QuadraticBezierCurve3(v(x, top - bend), v(x, top), v(x + bend, top)));
  path.add(new THREE.LineCurve3(v(x + bend, top), v(end - bend, top)));
  path.add(new THREE.QuadraticBezierCurve3(v(end - bend, top), v(end, top), v(end, top - bend)));
  path.add(new THREE.LineCurve3(v(end, top - bend), v(end, foot)));
  g.add(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 26, 0.15, 12), ZINC);
  const flange = (px: number, py: number, flat: boolean) => {
    const ring = new THREE.CylinderGeometry(0.19, 0.19, 0.035, 14);
    g.add((flat ? ring.rotateZ(Math.PI / 2) : ring).translate(px, py, z), '#7f8a8d');
  };
  flange(x, 1.06, false);
  flange(x + bend + 0.06, top, true);
  flange(end - bend - 0.06, top, true);
  flange(end, foot + 0.05, false);
  // A strap over the long length, on a post of its own.
  const post = (x + end) / 2 + 0.22;
  g.box([0.07, top - 0.3, 0.07], [post, (top - 0.3) / 2 + 0.14, z], DARK);
  g.box([0.16, 0.02, 0.16], [post, 0.17, z], DARK);
  flange(post, top, true);
}
