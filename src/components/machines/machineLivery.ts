import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { SIFTER_LAYOUT, type Vec3Tuple } from '../../constants/siteLayout';
import {
  MILL_CONCEPT_TRIM,
  SIFTER_CONCEPT_TRIM,
  PACKER_CONCEPT_TRIM,
  MILL_CONTROL_FACE,
  MILL_DRIVE_Z,
} from './machineFinishGeometry';
import { artOn } from '../../runtime/artSwitches';
import { packerDoorSeams, sifterDoorIronmongery } from './machineDoorCraft';
import { applyFinishStream } from '../performance/finishStream';
import { millOn } from '../../constants/millFinish';
import { dressLivery } from './liveryFinish';

// The finish rides the existing service fittings, including the mill's
// vibration, the plansifter's orbit and the inspection cutaway. All dimensions
// below use the same pre-installation frame as the respective casings.
const bone = '#efe5c8',
  ochre = '#da9345',
  brass = '#f6bd63',
  ink = '#152f35',
  enamel = '#247773',
  steel = '#c4cfca';

function moulding(g: PlotGeometry, size: Vec3Tuple, p: Vec3Tuple, tint: string, radius = 0.05) {
  g.add(new RoundedBoxGeometry(...size, 1, radius).translate(...p), tint);
}
function flange(g: PlotGeometry, y: number, r: number, h: number, shade: string) {
  g.add(new THREE.CylinderGeometry(r, r, h, 24).translate(0, y, 0), shade);
}
function bearing(g: PlotGeometry, x: number, y: number, z: number, r: number) {
  for (const [radius, depth, colour] of [
    [1, 0, ink],
    [0.916, 0.042, brass],
    [0.812, 0.073, enamel],
    [0.633, 0.081, ink],
    [0.54, 0.125, steel],
    [0.305, 0.158, ochre],
    [0.206, 0.19, ink],
  ] as const) {
    g.add(
      new THREE.CylinderGeometry(radius * r, radius * r, 0.082, 24)
        .rotateZ(-Math.PI / 2)
        .translate(x + depth, y, z),
      colour
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.add(
      new THREE.CylinderGeometry(0.054, 0.054, 0.052, 6)
        .rotateZ(-Math.PI / 2)
        .translate(x + 0.124, y + Math.sin(a) * r * 0.738, z + Math.cos(a) * r * 0.738),
      steel
    );
  }
}

function rollerMill() {
  const g = new PlotGeometry();
  g.add(MILL_CONCEPT_TRIM.clone(), steel);
  // Rolled cheeks flanking the four real openings in the roller guard.
  for (const s of [-1, 1]) {
    moulding(g, [0.49, 2.32, 0.119], [s * 1.694, 2.625, 2.648], bone);
    g.box([0.055, 2.23, 0.045], [s * 1.503, 2.622, 2.711], ochre);
    for (const y of [1.839, 3.301]) {
      for (let i = 0; i < 3; i++)
        g.box([0.248, 0.043, 0.059], [s * 1.738, y + 0.102 * i, 2.706], enamel);
    }
    moulding(g, [0.202, 2.74, 0.385], [s * 2.189, 2.621, 2.466], enamel);
    for (const z of [-1.77, 1.76]) {
      moulding(g, [0.235, 3.373, 0.24], [s * 2.34, 2.537, z], bone);
    }
    // Rolled lip on the sloped bonnet. The instrument remains proud of
    // the casting, with an open area all the way round the live display.
    const shoulder = new PlotGeometry();
    shoulder.box([1.451, 0.952, 0.069], [0, 0, 0], bone);
    shoulder.box([1.406, 0.096, 0.051], [0, -0.299, 0.035], enamel);
    shoulder.box([1.406, 0.038, 0.05], [0, -0.392, 0.035], ochre);
    for (let i = 0; i < 4; i++)
      shoulder.box([0.063, 0.32, 0.054], [s * (0.22 + 0.102 * i), 0.073, 0.06], ink);
    g.parts.push(
      shoulder
        .finish()
        .rotateX(MILL_CONTROL_FACE.rotationX)
        .translate(s * 1.315, 4.273, 2.255)
    );
    g.box([0.39, 0.152, 3.29], [s * 2.252, 3.954, 0], brass);
    g.box([0.265, 0.09, 3.34], [s * 2.345, 3.83, 0], ink);
    g.box([0.14, 0.14, 2.126], [s * 1.116, 5.2, 0], ochre);
  }
  moulding(g, [4.347, 0.115, 0.134], [0, 1.336, 2.677], brass, 0.034);
  moulding(g, [4.336, 0.09, 0.131], [0, 3.866, 2.716], ink, 0.033);
  // Radial drive cover over the blind east panel; real load dial on west.
  moulding(g, [0.105, 1.88, 2.97], [2.463, 2.638, 0], bone);
  bearing(g, 2.536, 2.672, -0.283, 0.822);
  for (let i = 0; i < 4; i++) g.box([0.035, 0.073, 0.535], [2.526, 2.784 + i * 0.165, 0.992], ink);
  for (const x of [2.65, 3.524])
    g.add(
      new THREE.TorusGeometry(0.697, 0.056, 5, 22)
        .rotateY(Math.PI / 2)
        .translate(x, 1.65, MILL_DRIVE_Z),
      ochre
    );
  // Cast feet, saddles and hold-downs sit on top of the 160 mm concrete.
  for (const x of [2.67, 3.39]) {
    g.box([0.315, 0.142, 1.477], [x, 0.467, MILL_DRIVE_Z], ink);
    g.box([0.159, 0.047, 1.269], [x, 0.541, MILL_DRIVE_Z], brass);
  }
  for (const y of [5.032, 5.712, 6.414]) {
    const radius = y > 6 ? 0.91 : 1.165;
    moulding(g, [radius * 2 + 0.162, 0.109, radius * 2], [0, y, 0], y > 6 ? steel : bone, 0.043);
  }
  flange(g, 6.609, 0.848, 0.118, ink);
  flange(g, 6.713, 0.786, 0.116, ochre);
  flange(g, 6.833, 0.702, 0.129, steel);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.add(
      new THREE.CylinderGeometry(0.06, 0.069, 0.125, 6).translate(
        Math.sin(a) * 0.721,
        6.793,
        Math.cos(a) * 0.721
      ),
      brass
    );
  }
  return g.finish();
}

function plansifter() {
  const g = new PlotGeometry();
  g.add(SIFTER_CONCEPT_TRIM.clone(), steel);
  for (const s of [-1, 1]) {
    for (let i = 0; i < SIFTER_LAYOUT.trayCount; i++) {
      const y = 0.62 + i * SIFTER_LAYOUT.trayPitch;
      g.box([0.116, 0.144, 5.96], [s * 3.398, y, 0], i % 2 ? enamel : ink);
      g.box([6.765, 0.11, 0.075], [0, y, s * 2.976], bone);
      for (const z of [-2.54, 2.54]) {
        g.box([0.206, 0.241, 0.28], [s * 3.462, y, z], ochre);
        g.box([0.085, 0.145, 0.148], [s * 3.578, y, z], steel);
      }
    }
    for (const z of [-2.54, 2.54]) {
      g.box([0.143, 5.55, 0.15], [s * 3.477, 3.055, z], ink);
      g.box([0.064, 5.4, 0.063], [s * 3.552, 3.055, z], steel);
    }
    for (const x of [-2.637, 2.637]) {
      g.box([0.334, 5.384, 0.172], [x, 3.141, s * 3.016], enamel);
      g.box([0.095, 5.419, 0.043], [x, 3.14, s * 3.116], brass);
    }
    for (const y of [0.327, 5.829]) {
      g.box([6.678, 0.193, 0.227], [0, y, s * 2.893], ink);
      g.box([0.253, 0.215, 5.693], [s * 3.222, y, 0], enamel);
    }
  }
  // The floating lid bears on a broad flexible seal beneath the fixed spout.
  flange(g, 6.362, 1.09, 0.125, ink);
  for (const y of [3.74, 4.49, 5.28]) {
    g.box([3.283, 0.085, 0.085], [0.45, y - 0.23, 3.228], ink);
    g.box([1.032, 0.088, 0.128], [0.45, y - 0.018, 3.272], bone);
  }
  if (artOn('B10')) for (const part of sifterDoorIronmongery()) g.add(part, steel);
  return g.finish();
}

function bagger() {
  const g = new PlotGeometry();
  g.add(PACKER_CONCEPT_TRIM.clone(), steel);
  for (const s of [-1, 1]) {
    // Stiffening ribs on the upper cone and banded collar at the intake.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      g.beam(
        [s * 1.669 * Math.sin(a), 5.027, s * 1.669 * Math.cos(a)],
        [s * 0.795 * Math.sin(a), 6.443, s * 0.795 * Math.cos(a)],
        0.068,
        steel
      );
    }
    moulding(g, [0.374, 1.983, 0.19], [s * 1.597, 3.16, 1.688], bone);
    g.box([0.077, 1.831, 0.045], [s * 1.666, 3.16, 1.793], ochre);
    g.box([0.075, 0.178, 3.307], [s * 1.857, 4.111, 0], brass);
    g.box([0.156, 0.247, 3.425], [s * 1.802, 2.185, 0], ink);
    moulding(g, [0.12, 1.443, 2.368], [s * 1.886, 3.106, 0], bone);
    for (let i = 0; i < 5; i++)
      g.box([0.079, 0.085, 1.052], [s * 1.968, 2.925 + i * 0.159, -0.384], ink);
    g.box([0.077, 1.382, 0.137], [s * 1.972, 3.091, 0.424], enamel);
    g.box([0.09, 0.112, 0.427], [s * 1.98, 3.106, 0.859], steel);
    for (const z of [-1.171, 1.171]) {
      moulding(g, [0.263, 1.689, 0.305], [s * 1.635, 1.379, z], enamel);
      g.box([0.08, 1.362, 0.062], [s * 1.776, 1.39, z], steel);
    }
  }
  moulding(g, [3.551, 0.132, 0.133], [0, 4.075, 1.747], ink);
  flange(g, 6.467, 0.832, 0.109, ochre);
  flange(g, 6.574, 0.783, 0.108, steel);
  if (artOn('B10')) for (const part of packerDoorSeams()) g.add(part, ink);
  return g.finish();
}

export const MILL_FITTINGS = dressLivery(rollerMill());
export const SIFTER_FITTINGS = dressLivery(plansifter());
export const PACKER_FITTINGS = dressLivery(bagger());
export const LIVERY = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'machine-stove-enamel',
    vertexColors: true,
    roughness: 0.365,
    metalness: 0.236,
    envMapIntensity: 1.26,
  }),
  'painted',
  { indoorBounce: 0.85 }
);
// Every shape's own finish in place of the one above (`liveryFinish.ts`).
// ART finMills: the condition goes when finMills is on for good
if (millOn(2)) applyFinishStream(LIVERY);
