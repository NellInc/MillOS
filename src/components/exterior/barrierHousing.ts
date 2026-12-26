/**
 * What the gate's booms turn on: a drive cabinet beside the arm, waist high, and the lane's
 * signal on a slim mast behind it.
 *
 * About the pivot, on the ground: the arm lies along +x, the lorry comes from -z, and the
 * cabinet stands on +z, so the arm sweeps past its face and never through it. The mast is on
 * the counterweight's side, where the raised arm does not hide the lamp. The other lane's is
 * the same thing turned half round.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wheatBadge } from '../truckbay/millSigns';

const { green, greenDeep, cream, steel } = MILL_LIVERY;
const DARK = '#1f2937';
const PAD = '#8c8b84';

/** The signal's middle; its lens stands a centimetre before the head's face. */
export const BARRIER_SIGNAL = [-0.28, 2.16, 0.31] as const;
/** The arm and its counterweight reach 0.15 to either side of their own line. */
const FACE = 0.2;
const CABINET = { x: -0.08, wide: 0.56, deep: 0.42, low: 0.12, high: 1.2 } as const;
/** `BARRIER_ARM_HEIGHT` in FactoryExterior. */
const PIVOT = 1.05;

export function barrierHousingGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { x, wide, deep, low, high } = CABINET;
  const z = FACE + deep / 2;
  const back = FACE + deep;
  g.box([0.86, 0.1, 0.78], [x, 0.03, z - 0.04], PAD);
  // Base plate and its four bolts.
  g.box([wide + 0.14, 0.025, deep + 0.14], [x, 0.092, z], steel);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).translate(
          x + sx * (wide / 2 + 0.04),
          0.118,
          z + sz * (deep / 2 + 0.04)
        ),
        DARK
      );
  g.box([wide - 0.03, 0.09, deep - 0.03], [x, low + 0.02, z], DARK);
  g.rolled([wide, high - low - 0.05, deep], [x, (high + low + 0.05) / 2, z], green, 0.03);
  // The cap throws the rain clear of the door.
  g.rolled([wide + 0.07, 0.05, deep + 0.07], [x, high + 0.022, z], greenDeep, 0.018);
  // The door at the back: its seam all round, two hinges, a lock and a run of louvres.
  const door = { wide: wide - 0.1, low: low + 0.13, high: high - 0.08 };
  const middle = (door.low + door.high) / 2;
  const tall = door.high - door.low;
  for (const s of [-1, 1]) {
    g.box([0.008, tall, 0.006], [x + (s * door.wide) / 2, middle, back + 0.001], DARK);
    g.box([door.wide, 0.008, 0.006], [x, middle + (s * tall) / 2, back + 0.001], DARK);
    g.box([0.03, 0.09, 0.022], [x + door.wide / 2, middle + s * 0.28, back + 0.008], steel);
  }
  g.box([0.035, 0.11, 0.024], [x - door.wide / 2 + 0.05, middle + 0.04, back + 0.01], steel);
  for (let i = 0; i < 4; i++)
    g.box([0.26, 0.012, 0.008], [x + 0.03, door.low + 0.07 + i * 0.035, back + 0.002], DARK);
  // The mill's line and mark on the side the lorry sees, under the arm.
  g.box([wide + 0.006, 0.045, 0.012], [x, 0.84, FACE - 0.002], cream);
  wheatBadge(
    g,
    0.13,
    new THREE.Matrix4()
      .makeRotationY(Math.PI)
      .premultiply(new THREE.Matrix4().makeTranslation(x, 0.56, FACE - 0.006))
  );
  // The shaft out of the cabinet to the arm, on a bolted bearing.
  const shaft = (r: number, from: number, to: number, colour: string) =>
    g.add(
      new THREE.CylinderGeometry(r, r, to - from, 14)
        .rotateX(Math.PI / 2)
        .translate(0, PIVOT, (from + to) / 2),
      colour
    );
  shaft(0.12, FACE - 0.022, FACE + 0.02, DARK);
  shaft(0.05, 0.05, FACE, steel);
  // The mast, and the signal's head under a hood.
  const [mx, my, lens] = BARRIER_SIGNAL;
  const mast = z - 0.02;
  g.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12).translate(mx, high + 0.06, mast), DARK);
  g.add(
    new THREE.CylinderGeometry(0.032, 0.032, my - high, 10).translate(mx, (my + high) / 2, mast),
    greenDeep
  );
  const head = { front: lens + 0.01, deep: 0.17, side: 0.36 };
  g.rolled([head.side, head.side, head.deep], [mx, my, head.front + head.deep / 2], DARK, 0.025);
  const hood = new THREE.Shape();
  hood.absarc(0, 0, 0.172, 0, Math.PI, false);
  hood.absarc(0, 0, 0.158, Math.PI, 0, true);
  g.add(
    new THREE.ExtrudeGeometry(hood, {
      depth: 0.12,
      bevelEnabled: false,
      curveSegments: 9,
    }).translate(mx, my, head.front - 0.115),
    DARK
  );
  const made = g.finish({ keepIndices: true });
  made.name = 'gate-barrier-housing';
  return made;
}
