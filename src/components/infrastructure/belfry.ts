/**
 * The lantern over the clock as a belfry (art entry F9): its eight sides stand
 * open, two girders carry the bell, and what lights it is the ceiling over the
 * bell, so the bell stands dark against it from the yard. All of it goes into the
 * frontage's own batches; only the bell itself is drawn by `MillBell`.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** How much taller the lantern stands than the glazed one it takes the place of. */
export const BELFRY_RISE = 1.28;
/** The bell's axle, on the tower's own axis, in the frontage's own metres. */
export const BELL_HANG = 38.95;
/** The school's casting, this many times larger: 2.4 m across the lip. */
export const BELL_SCALE = 1.9;
/** The girders' lines either side of the bell. */
const GIRDER = 1.25;
export const BELFRY = { floor: 35.773, ceiling: 38.17 + BELFRY_RISE, side: 1.87 } as const;

const coal = '#182e35',
  brass = '#d29648',
  cream = '#decba9';

/** Four lamps on the ceiling, on the diagonals: x and z from the axis. */
export const BELFRY_LAMPS = [0, 1, 2, 3].map((quarter) => {
  const turn = Math.PI / 4 + (quarter * Math.PI) / 2;
  return [0.8 * Math.cos(turn), 0.8 * Math.sin(turn)] as const;
});

/** Half an opening's width, and what an arch leaves of its top: from the ceiling down, about x 0. */
export const ARCH_HALF = BELFRY.side * Math.tan(Math.PI / 8) - 0.09;
export function archHead(): THREE.Shape {
  const half = ARCH_HALF;
  const head = new THREE.Shape();
  head.moveTo(-half, 0);
  head.lineTo(-half, -0.74);
  head.absellipse(0, -0.74, half - 0.05, 0.6, Math.PI, 0, true);
  head.lineTo(half, -0.74);
  head.lineTo(half, 0);
  head.closePath();
  return head;
}

export function openBelfry(t: PlotGeometry, lit: PlotGeometry, z: number) {
  const { ceiling, side } = BELFRY;
  // The ceiling, seen from below: lamplit by night, a pool round each lamp and dim at the
  // rim, and by day white boards with the sun off the leads under them.
  const boards = new THREE.RingGeometry(0, 1.93, 24, 7).rotateX(Math.PI / 2);
  const at = boards.getAttribute('position');
  const light = Array.from({ length: at.count }, (_, i) =>
    BELFRY_LAMPS.reduce((sum, [x, y]) => {
      const off = Math.hypot(at.getX(i) - x, at.getZ(i) - y) / 0.34;
      return sum + (1 + off * off) ** -1.5;
    }, 0)
  );
  lit.add(boards.translate(0, ceiling, z), cream);
  const shade = boards.getAttribute('color');
  light.forEach((pool, i) => {
    const k = 0.55 + 2.7 * Math.min(1, pool);
    shade.setXYZ(i, shade.getX(i) * k, shade.getY(i) * k, shade.getZ(i) * k);
  });
  const arch = new THREE.ExtrudeGeometry(archHead(), {
    depth: 0.12,
    bevelEnabled: false,
    curveSegments: 12,
  }).translate(0, ceiling, side - 0.03);
  for (let i = 0; i < 8; i++)
    t.add(
      arch
        .clone()
        .rotateY((i * Math.PI) / 4)
        .translate(0, 0, z),
      cream
    );
  arch.dispose();
  for (const s of [-1, 1]) {
    t.box([3.0, 0.2, 0.13], [0, BELL_HANG - 0.15, z + s * GIRDER], coal);
    t.box([0.3, 0.2, 0.22], [0, BELL_HANG + 0.03, z + s * GIRDER], brass);
  }
}
