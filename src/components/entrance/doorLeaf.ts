import * as THREE from 'three';
import { FRONT_DOOR } from '../../constants/frontEntrance';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { HALL_TRIM } from '../infrastructure/hallMasonry';

/** Bottle green, with the mouldings a shade up so that the panels read in shade. */
const GREEN = '#2a6b47';
const PANEL = '#235c3d';
const EDGE = '#3b8159';

const WIDE = FRONT_DOOR.half - 0.003;
const [FOOT, TOP] = [0.012, FRONT_DOOR.height - 0.01];
const THICK = 0.056;
const STILE = 0.115;
const LOCK = [0.86, 1.02] as const;
const LIGHTS = { from: LOCK[1], to: TOP - 0.12 } as const;

/**
 * One leaf of the front doors, hinged on the Y axis and reaching along +X, the
 * same on both faces, so that the other leaf is this one turned half round.
 */
export function buildDoorLeaf(): { leaf: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const p = new PlotGeometry();
  const bar = (x0: number, x1: number, y0: number, y1: number, deep = THICK, colour = GREEN) =>
    p.box([x1 - x0, y1 - y0, deep], [(x0 + x1) / 2, (y0 + y1) / 2, 0], colour);
  const [x0, x1] = [STILE, WIDE - STILE];
  bar(0, x0, FOOT, TOP);
  bar(x1, WIDE, FOOT, TOP);
  bar(x0, x1, FOOT, 0.24);
  bar(x0, x1, LOCK[0], LOCK[1]);
  bar(x0, x1, LIGHTS.to, TOP);
  // Two raised panels under the lock rail.
  const middle = (x0 + x1) / 2;
  bar(middle - 0.045, middle + 0.045, 0.24, LOCK[0]);
  for (const [a, b] of [
    [x0, middle - 0.045],
    [middle + 0.045, x1],
  ]) {
    bar(a, b, 0.24, LOCK[0], 0.022, PANEL);
    bar(a + 0.055, b - 0.055, 0.295, LOCK[0] - 0.055, 0.042, GREEN);
    // The moulding round each panel.
    for (const [m0, m1, n0, n1] of [
      [a, b, 0.24, 0.258],
      [a, b, LOCK[0] - 0.018, LOCK[0]],
      [a, a + 0.018, 0.258, LOCK[0] - 0.018],
      [b - 0.018, b, 0.258, LOCK[0] - 0.018],
    ])
      bar(m0, m1, n0, n1, 0.046, EDGE);
  }
  // Six lights: two across, three up.
  bar(middle - 0.014, middle + 0.014, LIGHTS.from, LIGHTS.to, 0.044, EDGE);
  for (let i = 0; i <= 3; i++) {
    const y = LIGHTS.from + ((LIGHTS.to - LIGHTS.from) * i) / 3;
    const [a, b] = [i === 0 ? 0 : -0.014, i === 3 ? 0 : 0.014];
    for (const [m0, m1] of [
      [x0, middle - 0.014],
      [middle + 0.014, x1],
    ])
      bar(m0, m1, y + a, y + b, 0.044, EDGE);
  }
  // Brass: kick plates, a tall pull and its fixings on both faces.
  for (const s of [-1, 1]) {
    p.box([WIDE - 0.07, 0.15, 0.004], [WIDE / 2, 0.115, s * (THICK / 2 + 0.002)], HALL_TRIM.brass);
    const x = WIDE - STILE / 2;
    p.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.56, 10).translate(x, 1.12, s * (THICK / 2 + 0.05)),
      HALL_TRIM.brass
    );
    for (const y of [0.9, 1.34])
      p.add(
        new THREE.CylinderGeometry(0.01, 0.016, 0.05, 8)
          .rotateX(Math.PI / 2)
          .translate(x, y, s * (THICK / 2 + 0.025)),
        HALL_TRIM.brass
      );
  }
  const glass = new THREE.PlaneGeometry(x1 - x0, LIGHTS.to - LIGHTS.from).translate(
    middle,
    (LIGHTS.from + LIGHTS.to) / 2,
    0
  );
  return { leaf: p.finish({ keepIndices: true }), glass };
}
