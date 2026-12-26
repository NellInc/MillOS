import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SALOON_LENSES, lightInCoach } from './coachLighting';
import { footprint, tyreShade } from './vehicleFootprint';
import { COACH_ROWS, coachSeat } from './coachSeats';

const trim = visualTerm('journeyCoach'),
  contact = visualTerm('journeyLight');
const rail = '#bd8646',
  brass = '#f9cd76',
  bronze = '#633919',
  hide = '#aa512c',
  binding = '#71341a';
const mounts = [-2.68, -1.69, -0.7, 0.29, 1.28].flatMap((z) =>
  [-0.346, 0.346].map((x) => new THREE.Vector3(x, 2.483, z))
);

// Fluted ash over the seats, on the same window posts as the ventilators.
// A parcel shelf ends before the door. No fixture crosses the central aisle
// or the chair's turning and boarding rectangle at the front.
export function saloonJoinery(b: PlotGeometry) {
  const walnut = '#693b26',
    honey = '#b97038',
    bottle = '#174743';
  for (const side of [-1, 1]) {
    const at = (x: number, y: number, z: number): THREE.Vector3Tuple => [side * x, y, z];
    // Four longitudinal laths. They rest on the cast brackets; only the
    // inner edge has an upstand. Keep the sky visible between them.
    for (const x of [0.684, 0.784, 0.884, 0.984])
      b.box([0.06, 0.023, 5.07], at(x, 2.4415, -0.897), honey);
    b.box([0.032, 0.086, 5.07], at(0.64, 2.452, -0.897), bottle);
    b.box([0.041, 0.015, 5.079], at(0.64, 2.5, -0.897), brass);
    b.box([0.008, 0.008, 5.033], at(0.623, 2.427, -0.897), rail);
    for (const z of [-2.7, -1.5, -0.3, 0.9]) {
      b.box([0.059, 0.335, 0.073], at(1.001, 2.33, z), walnut);
      b.box([0.362, 0.037, 0.05], at(0.829, 2.4115, z), bronze);
      b.beam(at(0.97, 2.24, z), at(0.714, 2.399, z), 0.025, rail);
      b.add(new THREE.TorusGeometry(0.049, 0.009, 4, 10).translate(...at(0.913, 2.344, z)), brass);
      b.add(
        new THREE.CircleGeometry(0.022, 8)
          .rotateY((-side * Math.PI) / 2)
          .translate(...at(0.97, 2.204, z)),
        brass
      );
    }
    // Reading from the entrance, an amber arris runs along each seat
    // shoulder, with a recessed line either side of the moquette.
    for (const z of COACH_ROWS) {
      const back = z - 0.333;
      for (const edge of [-1, 1]) {
        b.box([0.013, 0.468, 0.012], at(0.65 + edge * 0.268, 1.43, back + 0.071), walnut);
        b.box([0.014, 0.434, 0.012], at(0.65 + edge * 0.267, 1.421, back - 0.071), honey);
      }
      b.box([0.544, 0.048, 0.017], at(0.65, 1.682, back + 0.071), walnut);
      b.box([0.525, 0.01, 0.009], at(0.65, 1.697, back + 0.081), brass);
    }
    // Compact buckled luggage. The top strap tucks into the valance;
    // the two bands meet under the leather lip, never in mid-air.
    const z = side > 0 ? 0.23 : -1.96;
    const colour = side > 0 ? '#984725' : '#38566a';
    b.rolled([0.304, 0.174, 0.606], at(0.831, 2.54, z), colour, 0.024);
    b.rolled([0.315, 0.031, 0.616], at(0.831, 2.577, z), binding, 0.009);
    for (const dz of [-0.193, 0.193]) {
      b.rolled([0.324, 0.18, 0.037], at(0.831, 2.542, z + dz), hide, 0.012);
      b.box([0.011, 0.041, 0.055], at(0.666, 2.547, z + dz), brass);
      b.box([0.006, 0.019, 0.032], at(0.66, 2.547, z + dz), walnut);
    }
    for (const dz of [-0.074, 0.074]) b.box([0.038, 0.019, 0.018], at(0.665, 2.546, z + dz), brass);
    b.box([0.022, 0.023, 0.159], at(0.642, 2.546, z), walnut);
  }
}

// The full-width lift sweeps to +3.0. Keep every part of the driving
// position ahead of that edge, including the seat back and column.
/** A10: the wheel's far side stands higher than its near one, square on the column. */
const HELD = artOn('A10');
export const CAB_SEAT: THREE.Vector3Tuple = [0.51, 0.58, 3.26];
export const createCoachDrive = () => ({
  wheelX: 0,
  wheelY: 0.886,
  wheelZ: 0.468,
  radius: 0.183,
  tilt: HELD ? -0.825 : 0.825,
  tube: HELD ? 0.014 : undefined,
  rimTurn: 0,
  lookYaw: 0,
});
type CoachDrive = ReturnType<typeof createCoachDrive>;

export function steerCoach(drive: CoachDrive, bend: number, door: number, dt = Infinity) {
  // Local +Z is forwards. Positive yaw bends towards the driver's left.
  drive.rimTurn = THREE.MathUtils.damp(drive.rimTurn, 0.52 * bend, 8, dt);
  drive.lookYaw = THREE.MathUtils.damp(drive.lookYaw, 0.32 * bend - 0.61 * door, 5, dt);
}

export function drivingPosition() {
  const base = new PlotGeometry(),
    wheel = new PlotGeometry();
  const d = createCoachDrive();
  base.rolled([0.55, 0.12, 0.51], [0, 0.46, 0.084], '#274340', 0.042);
  base.box([0.28, 0.4, 0.31], [0, 0.2, 0.068], bronze);
  base.rolled([0.56, 0.692, 0.093], [0, 0.791, -0.116], '#224341', 0.044);
  for (const s of [-1, 1]) {
    base.box([0.014, 0.56, 0.008], [s * 0.236, 0.787, -0.165], brass);
    base.box([0.04, 0.49, 0.022], [s * 0.195, 0.701, -0.176], rail);
  }
  base.rolled([0.39, 0.151, 0.103], [0, 1.175, -0.116], '#213737', 0.04);
  // Leather map pocket, folded duty sheet and press-stud flap.
  // All three layers face the wheelchair bay, behind the backrest.
  base.rolled([0.364, 0.229, 0.036], [0, 0.702, -0.178], binding, 0.014);
  base.box([0.282, 0.154, 0.009], [0, 0.88, -0.177], '#e5ca96');
  for (const edge of [-1, 1]) {
    base.box([0.003, 0.132, 0.003], [edge * 0.049, 0.88, -0.182], '#b49a71');
    base.round([edge * 0.143, 0.776, -0.205], [0.009, 0.009, 0.005], brass);
  }
  base.rolled([0.354, 0.057, 0.012], [0, 0.787, -0.2], hide, 0.005);
  // Oak fascia, fluted demisters and brass toggles below the dial cluster.
  base.rolled([0.786, 0.236, 0.091], [0, 0.8, 0.649], '#783f26', 0.022);
  base.box([0.776, 0.012, 0.008], [0, 0.711, 0.6], brass);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 5; j++)
      base.box([0.008, 0.032, 0.011], [side * (0.279 + 0.014 * j), 0.751, 0.601], '#211a16');
    for (const dx of [0.088, 0.139, 0.19]) {
      base.beam([side * dx, 0.749, 0.608], [side * dx, 0.739, 0.58], 0.009, brass);
      base.round([side * dx, 0.739, 0.578], [0.012, 0.01, 0.01], '#232824');
    }
  }
  base.beam([0, 0.44, 0.636], [0, d.wheelY, d.wheelZ], 0.061, '#263432');
  base.rolled([0.69, 0.147, 0.08], [0, 0.857, 0.635], '#164846', 0.028);
  for (const x of [-0.217, 0, 0.217]) {
    base.add(new THREE.TorusGeometry(0.052, 0.005, 4, 20).translate(x, 0.86, 0.591), brass);
    base.add(
      new THREE.CircleGeometry(0.049, 20).rotateY(Math.PI).translate(x, 0.86, 0.592),
      '#0c2126'
    );
    for (let j = -4; j <= 4; j++) {
      const a = j * 0.526;
      base.add(
        new THREE.PlaneGeometry(0.003, j % 2 ? 0.005 : 0.008)
          .translate(0, 0.04, 0)
          .rotateZ(a)
          .rotateY(Math.PI)
          .translate(x, 0.86, 0.59),
        '#e4e2bf'
      );
    }
    const a = x === 0 ? -2.1 : x * 3;
    base.beam(
      [x, 0.86, 0.587],
      [x - 0.035 * Math.sin(a), 0.86 + 0.035 * Math.cos(a), 0.587],
      0.004,
      '#fbd797'
    );
    base.round([x, 0.86, 0.585], [0.006, 0.006, 0.005], brass);
  }
  wheel.add(new THREE.TorusGeometry(d.radius, 0.014, 8, 40), '#231c1b');
  for (const angle of [Math.PI, Math.PI * 0.41, -Math.PI * 0.41])
    wheel.beam([0, 0, 0], [d.radius * Math.sin(angle), d.radius * Math.cos(angle), 0], 0.021, rail);
  wheel.add(new THREE.CylinderGeometry(0.041, 0.041, 0.05, 20).rotateX(Math.PI / 2), bronze);
  wheel.add(new THREE.CircleGeometry(0.028, 16).rotateY(Math.PI).translate(0, 0, -0.026), brass);
  return { base: base.finish({ keepIndices: true }), rim: wheel.finish({ keepIndices: true }) };
}

const crew = visualTerm('journeyDriver');

// Convex saloon glass picks up the existing environment probe. No second
// camera, texture upload or mirror render. Hinge and brackets sit on the
// solid header, above the driver's sight line.
function cabHeader(b: PlotGeometry) {
  b.rolled([1.49, 0.229, 0.064], [0, 2.553, 3.874], '#5f311f', 0.022);
  for (const y of [2.464, 2.642]) b.box([1.455, 0.009, 0.01], [0, y, 3.84], brass);
  for (const x of [-0.6, 0.551]) {
    b.rolled([0.206, 0.128, 0.026], [x, 2.553, 3.833], bronze, 0.011);
    for (let i = -2; i <= 2; i++) b.box([0.183, 0.01, 0.014], [x, 2.553 + 0.021 * i, 3.816], rail);
  }
  for (const x of [0.01, 0.226]) {
    b.beam([x, 2.532, 3.85], [x, 2.371, 3.656], 0.021, bronze);
    b.round([x, 2.532, 3.825], [0.03, 0.03, 0.022], brass);
  }
  b.rolled([0.458, 0.176, 0.049], [0.118, 2.347, 3.644], '#172322', 0.023);
  b.rolled([0.443, 0.159, 0.018], [0.118, 2.347, 3.619], rail, 0.008);
  const mirror = new THREE.PlaneGeometry(0.418, 0.139, 12, 4);
  const pos = mirror.attributes.position;
  for (let i = 0; i < pos.count; i++)
    pos.setZ(i, 0.024 - 0.43 * (pos.getX(i) ** 2 + pos.getY(i) ** 2));
  mirror.computeVertexNormals();
  b.add(mirror.rotateY(Math.PI).translate(0.118, 2.347, 3.609), '#85abb6');

  // A back-facing station clock reads the same time as the departure board.
  b.add(new THREE.TorusGeometry(0.101, 0.011, 5, 32).translate(-0.3, 2.553, 3.825), brass);
  b.add(
    new THREE.CircleGeometry(0.098, 32).rotateY(Math.PI).translate(-0.3, 2.553, 3.824),
    '#fff1cd'
  );
  for (let i = 0; i < 12; i++)
    b.add(
      new THREE.PlaneGeometry(i % 3 ? 0.005 : 0.01, i % 3 ? 0.011 : 0.018)
        .translate(0, 0.079, 0)
        .rotateZ((Math.PI * i) / 6)
        .rotateY(Math.PI)
        .translate(-0.3, 2.553, 3.822),
      '#202827'
    );
  b.round([-0.3, 2.553, 3.812], [0.009, 0.009, 0.007], bronze);
}

export function setSaloonClock(g: THREE.BufferGeometry, hour: number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const first = pos.count - 8;
  for (let i = 0; i < 2; i++) {
    const a = hour * Math.PI * (i === 0 ? 1 / 6 : 2);
    const sin = Math.sin(a),
      cos = Math.cos(a);
    for (let j = 0; j < 4; j++) {
      const x = (j % 2 ? -1 : 1) * (i ? 0.003 : 0.005);
      const y = j < 2 ? (i ? 0.071 : 0.052) : -0.013;
      pos.setXY(first + 4 * i + j, -0.3 + x * cos - y * sin, 2.553 + x * sin + y * cos);
    }
  }
  pos.clearUpdateRanges();
  pos.addUpdateRange(first * 3, 24);
  pos.needsUpdate = true;
}

export function coachCabin() {
  const b = new PlotGeometry(),
    strap = new PlotGeometry();
  saloonJoinery(b);
  for (const side of [-1, 1]) {
    // The empty front pair has short aisle-side handrails, entirely
    // behind the turning area and above the outer cushion edge.
    const x = side * 0.374;
    for (const z of [0.96, 1.355]) b.beam([x, 1.019, z], [x, 1.42, z], 0.031, bronze);
    b.beam([x, 1.42, 0.94], [x, 1.42, 1.375], 0.037, brass);
    b.beam([x, 1.42, 1.08], [x, 1.42, 1.29], 0.043, '#593b27');
    b.rolled([0.073, 0.069, 0.081], [x, 1.422, 1.339], rail, 0.011);
    b.round([x, 1.462, 1.334], [0.031, 0.014, 0.032], '#bc3521');
  }
  // Willow market basket on the otherwise empty seat opposite the
  // reader. The loaf and leeks stay well below the parcel rack.
  const basket = -1.435;
  b.rolled([0.394, 0.243, 0.292], [0.65, 1.222, basket], '#ab6a37', 0.037);
  for (let j = 0; j < 6; j++)
    b.rolled(
      [0.401, 0.012, 0.299],
      [0.65, 1.13 + 0.039 * j, basket],
      j % 2 ? '#c1894a' : '#d69e56',
      0.005
    );
  for (const x of [0.48, 0.56, 0.65, 0.74, 0.82])
    b.box([0.012, 0.217, 0.302], [x, 1.22, basket], '#8d5829');
  b.rolled([0.413, 0.025, 0.316], [0.65, 1.342, basket], '#e2b164', 0.011);
  b.box([0.366, 0.012, 0.27], [0.65, 1.357, basket], '#5d371e');
  for (const z of [basket - 0.11, basket + 0.11]) {
    b.add(new THREE.TorusGeometry(0.15, 0.012, 5, 14, Math.PI).translate(0.65, 1.35, z), '#af733a');
  }
  b.add(
    new THREE.SphereGeometry(1, 10, 7)
      .scale(0.154, 0.074, 0.065)
      .rotateZ(0.34)
      .translate(0.62, 1.39, basket - 0.05),
    '#d88e37'
  );
  for (let i = 0; i < 5; i++) {
    const x = 0.67 + i * 0.035;
    b.beam(
      [x, 1.345, basket + 0.071],
      [x + 0.078, 1.485 + i * 0.022, basket + 0.034],
      0.024,
      '#658144'
    );
    b.beam([x, 1.345, basket + 0.071], [x + 0.02, 1.392, basket + 0.061], 0.026, '#c8d393');
  }
  // Leather tool bag and a folded broadsheet on the other spare seat.
  b.rolled([0.39, 0.262, 0.292], [-0.65, 1.231, -0.135], '#70422c', 0.029);
  b.rolled([0.405, 0.067, 0.306], [-0.65, 1.342, -0.135], '#955133', 0.021);
  for (const x of [-0.776, -0.524]) {
    b.box([0.039, 0.245, 0.316], [x, 1.25, -0.135], '#422a20');
    b.box([0.054, 0.051, 0.015], [x, 1.284, 0.028], brass);
    b.box([0.031, 0.028, 0.017], [x, 1.284, 0.03], bronze);
  }
  b.add(
    new THREE.TorusGeometry(0.077, 0.014, 6, 12, Math.PI).translate(-0.65, 1.373, -0.134),
    binding
  );
  b.rolled([0.232, 0.185, 0.021], [-0.657, 1.198, 0.059], '#d9cdaa', 0.008);
  b.box([0.205, 0.022, 0.003], [-0.657, 1.262, 0.071], '#3d504b');
  b.box([0.089, 0.063, 0.003], [-0.707, 1.207, 0.071], '#788375');
  for (let j = 0; j < 8; j++)
    b.box([0.086, 0.004, 0.003], [-0.6, 1.232 - j * 0.012, 0.071], '#666153');
  // Full height over the accessible bay. The suspended handles end 2.21 m
  // above the road on the seated rows, just outboard of the aisle.
  for (const x of [-0.346, 0.346]) {
    b.add(
      new THREE.CylinderGeometry(0.02, 0.02, 4.67, 10)
        .rotateX(Math.PI / 2)
        .translate(x, 2.483, -0.7),
      brass
    );
    for (const z of [-2.98, -1.93, -0.3, 1.55]) {
      b.add(new THREE.CylinderGeometry(0.019, 0.019, 0.211, 8).translate(x, 2.59, z), rail);
      b.add(new THREE.CylinderGeometry(0.05, 0.034, 0.032, 10).translate(x, 2.68, z), bronze);
      b.add(
        new THREE.CylinderGeometry(0.033, 0.033, 0.062, 10)
          .rotateX(Math.PI / 2)
          .translate(x, 2.483, z),
        bronze
      );
    }
  }
  for (const z of SALOON_LENSES) {
    b.rolled([0.256, 0.031, 0.608], [0, 2.71, z], bronze, 0.013);
    for (const s of [-1, 1]) {
      b.rolled([0.028, 0.032, 0.56], [s * 0.094, 2.686, z], brass, 0.009);
      b.rolled([0.195, 0.032, 0.032], [0, 2.687, z + s * 0.263], rail, 0.011);
    }
    for (const dz of [-0.148, 0, 0.148]) b.box([0.17, 0.008, 0.009], [0, 2.673, z + dz], rail);
  }
  // The brass ring is concentric with the pole; stitch the tab on both faces.
  strap.add(new THREE.TorusGeometry(0.029, 0.009, 6, 12), bronze);
  strap.rolled([0.041, 0.119, 0.019], [0, -0.084, 0], hide, 0.006);
  for (const s of [-1, 1]) {
    strap.box([0.003, 0.084, 0.021], [0.013 * s, -0.084, 0], brass);
    strap.round([0, -0.115, s * 0.011], [0.007, 0.007, 0.003], brass);
    strap.beam([0, -0.137, 0], [s * 0.067, -0.247, 0], 0.023, binding);
  }
  strap.rolled([0.158, 0.031, 0.033], [0, -0.252, 0], '#e3c99b', 0.012);
  const material = applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.24, roughness: 0.38 }),
    'painted'
  );
  lightInCoach(material, false, true);
  const floor: Parameters<typeof footprint> = [];
  for (const z of COACH_ROWS)
    for (const side of [-1, 1]) {
      const x = side * 0.65;
      floor.push([x, z - 0.135, 0.6, 0.61, 0.52], [x, z - 0.135, 0.195, 0.183, 0.77]);
    }
  const seats = [];
  for (const s of [-1, 1]) {
    const {
      origin: [x],
      row,
      surface,
      boot,
      stance,
    } = coachSeat(s);
    seats.push(
      footprint(
        [x, row - 0.126, 0.26, 0.205, 0.81],
        [x, row + 0.003, 0.227, 0.079, 0.52]
      ).translate(0, surface + 0.003, 0)
    );
    for (const side of [-1, 1]) floor.push([x + side * stance, boot, 0.105, 0.164, 0.76]);
  }
  const contacts = mergeGeometries([footprint(...floor).translate(0, 0.583, 0), ...seats]);
  cabHeader(b);
  b.rolled([0.183, 0.088, 0.025], [-0.089, 2.551, 3.823], bronze, 0.01);
  b.add(
    new THREE.PlaneGeometry(0.154, 0.061).rotateY(Math.PI).translate(-0.089, 2.551, 3.809),
    '#341c12'
  );
  for (const z of [3.818, 3.815])
    b.add(
      new THREE.PlaneGeometry(0.01, 0.05).rotateY(Math.PI).translate(-0.3, 2.553, z),
      '#172322'
    );
  return {
    ...drivingPosition(),
    mount: b.finish({ keepIndices: true }),
    handle: strap.finish({ keepIndices: true }),
    material,
    contacts,
  };
}
const stopDark = new THREE.Color('#341c12');
// The four vertices before the clock hands belong to the request lamp.
export function setStopLamp(g: THREE.BufferGeometry, on: boolean) {
  const c = g.getAttribute('color') as THREE.BufferAttribute;
  const first = c.count - 12;
  for (let i = first; i < first + 4; i++)
    c.setXYZ(i, on ? 3.6 : stopDark.r, on ? 0.48 : stopDark.g, on ? 0.048 : stopDark.b);
  c.addUpdateRange(first * 3, 12);
  c.needsUpdate = true;
}
let cabin: ReturnType<typeof coachCabin> | undefined;

// Exact damped oscillator for a constant load during this frame. No
// iteration at low frame rates and no drift when the render clock holds.
export function stepCoachStrap(
  axis: { value: number; velocity: number },
  load: number,
  dt: number
) {
  if (dt <= 0) return;
  const offset = axis.value - load;
  const decay = Math.exp(-3.8 * dt);
  const c = Math.cos(7 * dt);
  const s = Math.sin(7 * dt) / 7;
  axis.value = load + decay * (offset * c + (axis.velocity + 3.8 * offset) * s);
  axis.velocity = decay * (axis.velocity * (c - 3.8 * s) - (49 + 3.8 ** 2) * offset * s);
  if (Math.abs(axis.value - load) < 0.0001 && Math.abs(axis.velocity) < 0.001) {
    axis.value = load;
    axis.velocity = 0;
  }
}

export function CoachCabin({
  cue,
  drive,
  children,
}: {
  cue: { bend: number; brake: number; door: number; bell?: boolean };
  drive: CoachDrive;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const wheel = useRef<THREE.Mesh>(null),
    seat = useRef<THREE.Group>(null);
  const rails = useRef<THREE.Mesh>(null),
    root = useRef<THREE.Group>(null),
    loops = useRef<THREE.InstancedMesh>(null),
    shade = useRef<THREE.Mesh>(null);
  const state = useRef({
    pitch: { value: 0, velocity: 0 },
    lean: { value: 0, velocity: 0 },
    minute: -1,
    bell: undefined as boolean | undefined,
    x: Infinity,
    z: Infinity,
    m: new THREE.Matrix4(),
    turn: new THREE.Euler(),
  });
  const asset = (cabin ??= coachCabin());
  useFrame(({ camera }, delta) => {
    if (!rails.current || !root.current || !loops.current || !shade.current || !root.current.parent)
      return;
    const c = root.current.parent;
    root.current.visible = c.visible && camera.position.distanceToSquared(c.position) < 36 * 36;
    const s = state.current;
    if (!root.current.visible) {
      s.pitch.value = s.lean.value = s.pitch.velocity = s.lean.velocity = 0;
      return;
    }
    if (seat.current && wheel.current) {
      seat.current.visible = crew.value > 0;
      wheel.current.rotation.z = -drive.rimTurn;
    }
    const p = useGraphicsStore.getState().graphics.perfDebug;
    shade.current.visible =
      contact.value > 0 && !p.disableAmbientOcclusion && !p.disableDepthPolish;
    rails.current.visible = loops.current.visible = trim.value > 0;
    if (!loops.current.visible) return;
    const game = useGameSimulationStore.getState();
    if (s.bell !== !!cue.bell) {
      s.bell = !!cue.bell;
      setStopLamp(asset.mount, s.bell);
    }
    const minute = Math.floor(game.gameTime * 60);
    if (s.minute !== minute) {
      setSaloonClock(asset.mount, minute / 60);
      s.minute = minute;
    }
    if (reduced) {
      s.pitch.value = s.lean.value = s.pitch.velocity = s.lean.velocity = 0;
    } else if (game.gameSpeed > 0 && !game.emergencyActive && !game.emergencyDrillMode) {
      stepCoachStrap(s.pitch, cue.brake, delta);
      stepCoachStrap(s.lean, cue.bend, delta);
    }
    if (s.x === s.pitch.value && s.z === s.lean.value) return;
    s.x = s.pitch.value;
    s.z = s.lean.value;
    for (let i = 0; i < mounts.length; i++) {
      const length = 1 + (i % 3) * 0.06;
      s.turn.set(-s.x * 0.25 * length, 0, s.z * 0.19 * length);
      loops.current.setMatrixAt(i, s.m.makeRotationFromEuler(s.turn).setPosition(mounts[i]));
    }
    loops.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group ref={root} name="saloon-handrails" dispose={null}>
      <group name="route-42-cab" ref={seat} position={CAB_SEAT}>
        <mesh geometry={asset.base} material={asset.material} receiveShadow />
        <mesh
          ref={wheel}
          position={[drive.wheelX, drive.wheelY, drive.wheelZ]}
          rotation={[-drive.tilt, 0, 0]}
          geometry={asset.rim}
          material={asset.material}
          receiveShadow
        />
        {children}
      </group>
      <mesh ref={rails} geometry={asset.mount} material={asset.material} receiveShadow />
      <instancedMesh
        ref={loops}
        args={[asset.handle, asset.material, mounts.length]}
        receiveShadow
        frustumCulled={false}
      />
      <mesh ref={shade} geometry={asset.contacts} material={tyreShade} />
    </group>
  );
}
