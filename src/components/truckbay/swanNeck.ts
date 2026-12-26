/**
 * A small lamp on a bent iron arm, hung over a painted sign (art step endYard). It goes into
 * the sign's own painted mesh, so it costs no draw; what it lights is the lamp field's matter.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const LAMP_IRON = '#26332f';
const ENAMEL = '#23483f';
const WHITE = '#e9e3d2';

/**
 * A swan-necked wall lamp about its glass, leaning on something `out` metres behind it
 * (towards -z): the west wall's lamp (`WestWallLamps.tsx`), with its glass in the paint.
 */
export function swanNeck(
  g: PlotGeometry,
  [x, y, z]: readonly [number, number, number],
  out: number,
  way: 1 | -1 = 1
): void {
  const at = (part: THREE.BufferGeometry) =>
    way > 0 ? part.translate(x, y, z) : part.rotateY(Math.PI).translate(x, y, z);
  const line = new THREE.CatmullRomCurve3(
    [
      [-out, 0],
      [-out + 0.12, 0.13],
      [-0.42, 0.36],
      [-0.12, 0.4],
      [0, 0.22],
    ].map(([w, h]) => new THREE.Vector3(0, h, w))
  );
  g.add(at(new THREE.TubeGeometry(line, 9, 0.019, 5)), LAMP_IRON);
  g.add(
    at(
      new THREE.CylinderGeometry(0.07, 0.08, 0.04, 8)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -out + 0.01)
    ),
    LAMP_IRON
  );
  const dish = [
    [0.045, 0.2],
    [0.1, 0.17],
    [0.19, 0.095],
    [0.24, 0.02],
  ].map(([r, h]) => new THREE.Vector2(r, h));
  g.add(at(new THREE.LatheGeometry([...dish].reverse(), 14)), ENAMEL);
  g.add(
    at(
      new THREE.LatheGeometry(
        dish.map((p) => new THREE.Vector2(p.x - 0.006, p.y - 0.008)),
        14
      )
    ),
    WHITE
  );
  g.add(at(new THREE.SphereGeometry(0.07, 8, 6)), WHITE);
}
