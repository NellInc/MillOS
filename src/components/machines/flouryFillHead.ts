import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { flourGrain, flourOn } from '../../utils/flourOn';
import { PACKER_SACK_LAYOUT } from './machineFinishGeometry';

const RUBBER = '#26383b';
const STEEL = '#a9b4b2';
const DUCT = '#3c4448';
const HOOD = '#c3ccca';

const tube = (points: readonly (readonly [number, number, number])[], r: number, rows: number) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    rows,
    r,
    12,
    false
  );

/** Where the hood draws the dust in, over the sack's mouth, from the packer's own place. */
export const FILL_HOOD = { y: 1.03, z: PACKER_SACK_LAYOUT.z, radius: 0.17 } as const;

/**
 * THE FILLING SPOUT WITH ITS HOOD (B4), on the old hose's own path and in its draw:
 * flour falls through the hose, and the ring round its mouth draws off the dust the
 * sack breathes out, up the second, ribbed pipe. White where the flour has been.
 */
export function createFlouryFillHead(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const z = PACKER_SACK_LAYOUT.z;
  const cover = (y: number, x: number, d: number, much: number) =>
    much *
    THREE.MathUtils.smoothstep(
      1.5 - y + 0.42 * (flourGrain(x * 26, y * 22, d * 26) - 0.5),
      0.16,
      0.62
    );
  const floured = (part: THREE.BufferGeometry, colour: string, much: number) => {
    g.add(part, colour);
    // White on what faces up, less on what hangs under.
    const normal = part.getAttribute('normal');
    flourOn(part, (x, y, d, i) => cover(y, x, d, much) * (0.55 + 0.45 * normal.getY(i)));
  };
  // The flour's hose, its root flange and its clips.
  floured(
    tube(
      [
        [0, 1.72, 1.49],
        [0, 1.7, 1.82],
        [0, 1.4, 2.17],
        [0, 1.08, 2.3],
        [0, 0.94, z],
      ],
      0.068,
      16
    ),
    RUBBER,
    1
  );
  g.add(
    new THREE.CylinderGeometry(0.15, 0.15, 0.07, 18).rotateX(Math.PI / 2).translate(0, 1.72, 1.465),
    STEEL
  );
  g.add(
    new THREE.CylinderGeometry(0.085, 0.085, 0.09, 14)
      .rotateX(Math.PI / 2)
      .translate(0, 1.72, 1.54),
    STEEL
  );
  floured(
    new THREE.CylinderGeometry(0.076, 0.076, 0.045, 14).rotateX(0.5).translate(0, 1.2, 2.265),
    STEEL,
    0.8
  );
  // The open lip the sack's mouth is held to.
  const profile = (points: readonly (readonly [number, number])[]) =>
    new THREE.LatheGeometry(
      points.map((p) => new THREE.Vector2(...p)),
      20
    );
  floured(
    profile([
      [0.071, 0],
      [0.098, 0],
      [0.1, 0.012],
      [0.1, 0.1],
      [0.071, 0.1],
      [0.071, 0],
    ]).translate(0, 0.88, z),
    STEEL,
    1
  );
  // The hood: a shallow bell round the spout, open below.
  floured(
    profile([
      [0.176, -0.05],
      [0.186, -0.045],
      [0.178, 0.0],
      [0.128, 0.05],
      [0.082, 0.062],
    ]).translate(0, FILL_HOOD.y, z),
    HOOD,
    0.8
  );
  g.add(
    profile([
      [0.082, 0.05],
      [0.124, 0.04],
      [0.168, -0.004],
      [0.176, -0.05],
    ]).translate(0, FILL_HOOD.y, z),
    '#1b2124'
  );
  // The pipe that draws it off: ribbed, up beside the hose and into the cabinet.
  const pipe = [
    [0.12, 1.06, z - 0.02],
    [0.2, 1.24, z - 0.07],
    [0.27, 1.52, z - 0.26],
    [0.3, 1.74, z - 0.56],
    [0.3, 1.78, 1.47],
  ] as const;
  const path = new THREE.CatmullRomCurve3(pipe.map((p) => new THREE.Vector3(...p)));
  floured(tube(pipe, 0.043, 18), DUCT, 0.7);
  const forward = new THREE.Vector3(0, 0, 1);
  for (let i = 1; i < 14; i++) {
    const t = i / 14;
    const rib = new THREE.TorusGeometry(0.043, 0.0065, 4, 12)
      .applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(forward, path.getTangentAt(t).normalize())
      )
      .translate(...path.getPointAt(t).toArray());
    floured(rib, DUCT, 0.9);
  }
  g.add(
    new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14)
      .rotateX(Math.PI / 2)
      .translate(0.3, 1.78, 1.45),
    STEEL
  );
  const geometry = g.finish({ keepIndices: true });
  geometry.name = 'packer-filling-head-with-hood';
  return geometry;
}
