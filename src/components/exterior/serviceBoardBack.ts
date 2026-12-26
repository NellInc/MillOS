/**
 * THE BACK OF THE SERVICE DOORS' BOARDS (art step endYard). Each board carries the mill's
 * plan towards the yard; to anybody who came out of the door it was a blank dark slab. The
 * back now sends them on their way: the docks, by the side they lie on. Its own lamp hangs
 * over it as over the front. Painted into the board's own two meshes.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MILL_SIGN_GLYPHS } from '../truckbay/millSignGlyphs';
import { wheatBadge } from '../truckbay/millSigns';
import { lettering } from '../truckbay/truckWashBody';

const { green, greenDeep, cream, gold } = MILL_LIVERY;
const HALF = 0.42;

/** The burner under the hood, for the lamp field. */
export const boardBackLamp = (mx: number, mz: number): [number, number, number] => [
  mx - Math.sign(mx) * 0.32,
  2.45,
  mz,
];

export function addServiceBoardBack(
  g: PlotGeometry,
  lens: PlotGeometry,
  mx: number,
  mz: number
): void {
  // The hall is towards x 0, so the back faces it.
  const way = -Math.sign(mx);
  const place = new THREE.Matrix4()
    .makeTranslation(mx + way * 0.11, 0, mz)
    .multiply(new THREE.Matrix4().makeRotationY((way * Math.PI) / 2));
  const ink = (part: THREE.BufferGeometry, colour: string, off: number) =>
    g.add(part.translate(0, 0, off).applyMatrix4(place), colour);
  const words = (text: string, height: number, x: number, y: number, colour: string) => {
    for (const letter of lettering(text, height, y, 90, 24, MILL_SIGN_GLYPHS))
      ink(letter.translate(x, 0, 0), colour, 0.017);
  };
  // A green field in a gilt line, and the mill's ear of wheat at its head.
  ink(new THREE.BoxGeometry(2 * HALF, 2.04, 0.02).translate(0, 1.4, 0), green, 0);
  for (const x of [-HALF + 0.035, HALF - 0.035])
    ink(new THREE.PlaneGeometry(0.012, 1.96).translate(x, 1.4, 0), gold, 0.014);
  for (const y of [0.42, 2.38])
    ink(new THREE.PlaneGeometry(2 * HALF - 0.07, 0.012).translate(0, y, 0), gold, 0.014);
  wheatBadge(g, 0.17, place.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.12, 0.014)));
  // Which hand each dock is on. Facing the board, the gate's side (+z) is to the right on the
  // east board and to the left on the west one.
  const gate = way < 0 ? 1 : -1;
  const rows: readonly (readonly [string, 1 | -1, number])[] = [
    ['SHIPPING', gate, 1.76],
    ['GATEHOUSE', gate, 1.49],
    ['RECEIVING', gate > 0 ? -1 : 1, 1.22],
  ];
  for (const [text, hand, y] of rows) {
    words(text, 0.068, -hand * 0.068, y, cream);
    const tip = hand * 0.362;
    const arrow = new THREE.Shape();
    arrow.moveTo(tip, y);
    arrow.lineTo(tip - hand * 0.07, y + 0.05);
    arrow.lineTo(tip - hand * 0.07, y - 0.05);
    ink(new THREE.ShapeGeometry(arrow), gold, 0.016);
    ink(new THREE.PlaneGeometry(0.62, 0.008).translate(0, y - 0.135, 0), greenDeep, 0.014);
  }
  words('MIND THE LORRIES', 0.042, 0, 0.95, gold);
  // Hood and glass, as in front.
  g.box([0.36, 0.05, 0.88], [mx + way * 0.26, 2.51, mz], '#242c31');
  lens.box([0.12, 0.026, 0.76], [mx + way * 0.32, 2.475, mz], '#ffe8be');
}
