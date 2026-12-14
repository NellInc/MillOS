import * as THREE from 'three';
import {
  getSiloAssemblyScale,
  SITE_LAYOUT,
  BULK_STORAGE_GALLERY,
} from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { SILO_RING_HEIGHTS } from './machineSurfaces';

// Authored silo frame: radius 2.25, eave at 14.825. One shared draw for all
// five bins. Keep the hatch, the +Z ladder, the top inlet and the aisle free.
const teal = '#1c625f',
  under = '#1b363c',
  seam = '#678687',
  zinc = '#afbcba',
  gilding = '#e5a842';

function buildIronwork() {
  const g = new PlotGeometry();
  const at = (angle: number, r: number, y: number): [number, number, number] => [
    Math.sin(angle) * r,
    y,
    Math.cos(angle) * r,
  ];
  // Rolled channels with a dark soffit. The lathe shares the shell's angular
  // phase, so even at low angles the flanges meet the corrugated sheets.
  function collar(radius: number, y: number, height: number, color: string, gap = 0) {
    g.add(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(2.215, y - height / 2),
          new THREE.Vector2(radius, y - height / 2),
          new THREE.Vector2(radius, y + height / 2),
          new THREE.Vector2(2.215, y + height / 2),
        ],
        32,
        gap,
        Math.PI * 2 - 2 * gap
      ),
      color
    );
  }
  for (const y of SILO_RING_HEIGHTS) {
    collar(2.298, y - 0.084, 0.075, under);
    collar(2.301, y + 0.078, 0.064, seam);
  }
  collar(2.307, 2.74, 0.322, teal);
  collar(2.322, 2.96, 0.106, under);
  collar(2.296, 3.086, 0.054, gilding);

  // Enamel fascia and rolled eaves over the receiving lane.
  collar(2.303, 14.157, 1.048, teal);
  collar(2.321, 13.608, 0.106, under);
  collar(2.315, 13.76, 0.068, gilding);
  collar(2.352, 14.744, 0.169, under);
  collar(2.359, 14.852, 0.057, zinc);
  const pitch = Math.PI / 8;
  for (let i = 0; i < 16; i++) {
    const a = (i + 0.5) * pitch;
    g.box([0.067, 10.78, 0.073], at(a, 2.252, 8.302), seam, a);
    g.box([0.038, 10.564, 0.035], at(a, 2.304, 8.306), zinc, a);
    for (const y of SILO_RING_HEIGHTS) {
      g.box([0.107, 0.274, 0.054], at(a, 2.302, y), under, a);
      g.box([0.064, 0.186, 0.023], at(a, 2.337, y), seam, a);
    }
    // Radial standing seams, toe board and guard rails with an access break.
    g.beam(at(a, 2.321, 14.953), at(a, 0.27, 16.214), 0.039, seam);
    g.box([0.031, 0.584, 0.034], at(a, 2.31, 15.198), under, a);
    if (i < 15) {
      for (const y of [15.192, 15.475])
        g.beam(at(a, 2.31, y), at(a + pitch, 2.31, y), 0.029, y > 15.3 ? gilding : seam);
    }
  }
  // Capped vents set into the standing seams at the roof's middle radius.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const [x, , z] = at(a, 1.55, 0);
    g.add(new THREE.CylinderGeometry(0.119, 0.145, 0.347, 8).translate(x, 15.521, z), under);
    g.add(new THREE.CylinderGeometry(0.086, 0.18, 0.096, 8).translate(x, 15.705, z), zinc);
  }

  // The gallery's lower chord is 1.34 m below its centre, its walkway
  // soffit 0.56 m below. Fit a saddle and an offset feed around the centre
  // signal. The crosshead also backs the end of the walkway on bins 1 and 5.
  const [sx, sy] = getSiloAssemblyScale(SITE_LAYOUT.machineDimensions.silo);
  const [, height] = BULK_STORAGE_GALLERY.nearBin;
  const soffit = (height - 0.56) / sy;
  const foot = (height - 1.38) / sy;
  for (const side of [-1, 1]) {
    const x = (side * 1.14) / sx;
    g.box([0.159, 0.092, 0.32], [x, foot - 0.046, 0], teal);
    g.beam([x, 16.024, 0], [x, foot - 0.042, 0], 0.12, seam);
    g.beam([side * 0.887, 15.775, 0], [x, foot - 0.063, 0], 0.079, seam);
    g.box([0.136, 0.088, 0.289], [side * 0.887, 15.824, 0], under);
    g.box([0.06, soffit - foot, 0.085], [x, (soffit + foot) / 2, 0], teal);
  }
  g.box([0.94, 0.083, 0.318], [0, soffit - 0.0415, 0], under);
  g.box([0.922, 0.038, 0.325], [0, soffit - 0.051, 0], gilding);
  g.add(
    new THREE.CylinderGeometry(0.092, 0.074, soffit - 16.417, 12).translate(
      -0.162,
      (soffit + 16.417) / 2,
      0
    ),
    zinc
  );
  g.add(new THREE.CylinderGeometry(0.101, 0.101, 0.057, 12).translate(-0.162, 16.514, 0), teal);
  g.add(
    new THREE.CylinderGeometry(0.095, 0.095, 0.105, 12).translate(-0.162, soffit - 0.131, 0),
    seam
  );

  // Pressed wheat ears on the outward faces. The medallion is circular
  // after installation, which stretches X and Z more than Y.
  for (const a of [-Math.PI / 2, Math.PI / 2]) {
    const relief = new PlotGeometry();
    const face = (r: number, z: number, color: string) => {
      relief.add(
        new THREE.CylinderGeometry(r, r, 0.035, 32).rotateX(Math.PI / 2).translate(0, 0, z),
        color
      );
    };
    face(0.766, 2.304, under);
    face(0.715, 2.33, gilding);
    face(0.663, 2.349, teal);
    relief.box([0.037, 0.821, 0.03], [0, -0.071, 2.375], gilding);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const kernel = new THREE.SphereGeometry(1, 6, 4).scale(0.071, 0.149, 0.026);
        relief.add(
          kernel.rotateZ(-s * 0.75).translate(s * 0.123, k * 0.147 - 0.225, 2.387),
          k % 2 ? '#f8cf76' : gilding
        );
      }
      relief.beam([0.035 * s, -0.426, 2.377], [0.357 * s, -0.226, 2.377], 0.042, gilding);
      relief.beam([0.357 * s, -0.226, 2.377], [0.431 * s, -0.027, 2.377], 0.032, gilding);
    }
    relief.add(
      new THREE.SphereGeometry(1, 6, 4).scale(0.072, 0.136, 0.026).translate(0, 0.392, 2.387),
      '#ffdc8a'
    );
    g.parts.push(
      relief
        .finish()
        .scale(1, 4 / 3, 1)
        .translate(0, 14.107, 0)
        .rotateY(a)
    );
  }
  return g.finish();
}

export const SILO_IRONWORK = buildIronwork();
export const SILO_ENAMEL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'machine-silo-enamel',
    vertexColors: true,
    roughness: 0.498,
    metalness: 0.315,
  }),
  'painted'
);
