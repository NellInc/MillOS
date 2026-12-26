import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { WorkerBodyType } from './workerTypes';

// Head-local millimetres, measured on the short and tied-back cuts. The
// intercom boom stays on the aisle side so it never crosses a sight line.
export function consoleHeadset(body: WorkerBodyType) {
  const small = body === 'feminine';
  const boom = small ? -1 : 1;
  const plot = new PlotGeometry();
  const shell = '#213443',
    rubber = '#161c23',
    nickel = '#a6b7be',
    dye = small ? '#ecaf42' : '#47c8c0';
  const y = small ? 90 : 96,
    z = small ? 36 : 38;
  // C6: hair lies closer to the head, and the band to the hair.
  const rise = (small ? 151 : 166) - (artOn('C6') ? (small ? 10 : 18) : 0);
  const width = small ? 128 : 139;
  const arc = (radius: number, degrees: number, depth: number, colour: string) => {
    const angle = (degrees * Math.PI) / 180;
    const band = new THREE.TorusGeometry(width, radius, 6, 24, angle)
      .rotateZ((Math.PI - angle) / 2)
      .scale(1, rise / width, 1.35)
      .translate(0, y, depth);
    plot.add(band, colour);
  };
  arc(5, 180, z - 6, shell);
  arc(4, 180, z + 6, nickel);
  arc(9, 78, z, rubber);
  for (const sign of [-1, 1]) {
    const cup = (x: number, radius: number, h: number, colour: string) => {
      plot.add(
        new THREE.CylinderGeometry(radius, radius, h, 18)
          .rotateZ(Math.PI / 2)
          .scale(1, 1.13, 1)
          .translate(sign * x, y, z),
        colour
      );
    };
    cup(119, 39, 22, rubber);
    cup(135, 34, 12, shell);
    cup(142, 29, 3, nickel);
    cup(145, 26, 4, dye);
    cup(148, 21, 4, shell);
    plot.rolled([12, 44, 25], [sign * width, y + 42, z], shell, 4);
    plot.rolled([4, 19, 16], [sign * (width + 6), y + 50, z], dye, 1.5);
    for (let i = -1; i <= 1; i++)
      plot.box([2, 17 - Math.abs(i) * 5, 3], [sign * 151, y, z + i * 6], nickel);
  }
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(boom * 144, y - 15, z + 14),
    new THREE.Vector3(boom * 135, 51, 92),
    new THREE.Vector3(boom * 96, 29, 136),
    new THREE.Vector3(boom * 40, 24, 152),
  ]);
  plot.add(new THREE.TubeGeometry(curve, 12, 3.9, 6, false), shell);
  plot.add(
    new THREE.SphereGeometry(12, 12, 8).scale(1.63, 1, 1).translate(boom * 39, 24, 152),
    rubber
  );
  plot.rolled([5, 14, 15], [boom * 57, 24, 150], dye, 2);
  return plot.finish({ keepIndices: true }).scale(0.001, 0.001, 0.001);
}
