/**
 * THE MILL'S FLAG (art entry C14): a pole on the crown of the clock tower, and the house
 * flag that goes up it when a programme has been delivered (`simulation/goodShift/`).
 *
 * The pole is part of the frontage's own trim, so it costs no draw, and it stands there
 * bare on an ordinary day. The cloth is `scenery/clothFlag.ts`'s, which reads the wind at
 * its own pole. It goes up rolled and is broken out at the top.
 *
 * World metres; `z` is the tower's axis, 3.78 m behind the front wall.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { BELFRY_RISE } from '../infrastructure/belfry';
import type { FlagSpec } from '../scenery/flagPicture';

/** Above the gilded ball on the crown, whose own spike the pole takes the place of. */
const FOOT = 42.1;
const POLE = 7.7;
const TOWER_BACK = 3.78;

/** From the crown's ball up, in the frontage's own frame. `up`: how much taller the belfry has it. */
export function millFlagpole(t: PlotGeometry, z: number, up: number) {
  const foot = FOOT + up;
  const top = foot + POLE;
  t.add(
    new THREE.CylinderGeometry(0.052, 0.092, POLE, 10).translate(0, foot + POLE / 2, z),
    '#ece7da'
  );
  t.add(new THREE.CylinderGeometry(0.15, 0.19, 0.16, 10).translate(0, foot + 0.3, z), '#d29648');
  t.add(new THREE.CylinderGeometry(0.1, 0.075, 0.07, 10).translate(0, top, z), '#d29648');
  t.add(new THREE.SphereGeometry(0.15, 12, 8).translate(0, top + 0.16, z), '#d9a441');
  // The halyard, up one side and down the other, from the truck to a cleat over the crown.
  for (const [low, high] of [
    [0.17, 0.1],
    [-0.15, -0.1],
  ])
    t.beam([low, foot + 0.72, z + 0.05], [high, top - 0.03, z + 0.05], 0.034, '#7b6a4a');
  t.box([0.36, 0.07, 0.07], [0.01, foot + 0.72, z + 0.09], '#8d6a35');
  t.box([0.26, 0.05, 0.08], [0, top - 0.03, z + 0.04], '#8d6a35');
}

const up = artOn('F9') ? BELFRY_RISE : 0;
export const MILL_FLAG: FlagSpec = {
  name: 'mill',
  // The top of the cloth when it flies.
  poles: [[0, FOOT + up + POLE - 0.14, SITE_LAYOUT.factory.bounds.maxZ - TOWER_BACK]],
  long: 5.2,
  tall: 3.2,
  airy: 0.54,
  paint: 'mill',
  rolls: true,
};
/** How far below that the rolled bundle starts. */
export const FLAG_CLIMB = 4.4;
