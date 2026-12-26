import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

import {
  SIFTER_LAYOUT,
  PACKER_HOPPER_LAYOUT,
  PROCESS_MACHINE_INSTALL_SCALE,
} from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import {
  packerDoorBlacks,
  packerDoorIronmongery,
  packerDoorPaint,
  sifterDoorBlacks,
  sifterDoorFascia,
} from './machineDoorCraft';
import { createSiloAnchorChairs } from './siloServiceCraft';

/**
 * Open motor-end cage, in the existing torus mount's unit coordinates.
 * Three rings and rear cross-braces share one instanced draw and hardware finish.
 * Working if apertures remain open and the retained 1.1 / 1.1 / 0.1 bounds hold.
 */
export function createMotorFanGuardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(1, 0.1, 4, 24)];
  for (const radius of [0.33, 0.66]) {
    parts.push(new THREE.TorusGeometry(radius, 0.035, 4, 16));
  }
  parts.push(new THREE.BoxGeometry(2, 0.045, 0.045).translate(0, 0, -0.045));
  parts.push(new THREE.BoxGeometry(0.045, 2, 0.045).translate(0, 0, -0.045));
  return finish(parts, 'mill-motor-open-fan-guard');
}

// A twin metering bin seats on the original feeder foot and inlet. The
// split sieve cassette rides the existing suspension and tray matrices.
// Both variants share the old draw calls and leave the ports untouched.
export function blendingFeeder() {
  const parts: THREE.BufferGeometry[] = [];
  box(parts, [0, -0.45, 0], [1, 0.1, 1]);
  box(parts, [0, 0.35, 0], [1.28, 0.14, 0.44]);
  box(parts, [0, 0.46, 0], [0.48, 0.08, 0.5]);
  for (const x of [-0.39, 0.39]) {
    parts.push(new THREE.CylinderGeometry(0.305, 0.305, 0.43, 24).translate(x, 0.095, 0));
    parts.push(new THREE.CylinderGeometry(0.305, 0.1, 0.28, 24).translate(x, -0.26, 0));
    for (const y of [-0.1, 0.27])
      parts.push(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 24).translate(x, y, 0));
  }
  return finish(parts, 'twin-blending-bins');
}
export function splitSieveCassette() {
  const parts: THREE.BufferGeometry[] = [];
  for (const y of [-0.88, 0.88]) box(parts, [0, y, 0], [1, 0.72, 1]);
  for (const x of [-0.39, 0.39])
    for (const z of [-0.5, 0.5]) box(parts, [x, 0, z], [0.07, 2.9, 0.022]);
  return finish(parts, 'double-sieve-cassette');
}

type Vec3 = readonly [number, number, number];
/** Shared drive position keeps the motor, fan, cooling fins and support together. */
export const MILL_DRIVE_Z = 1.8;

/** The control face follows the cast shoulder, clear of the feeder and intake. */
export const MILL_CONTROL_FACE = {
  rotationX: -Math.atan2(0.9, 0.8),
  position: [
    0,
    4.25 + (0.9 / Math.hypot(0.9, 0.8)) * 0.09,
    2.2 + (0.8 / Math.hypot(0.9, 0.8)) * 0.09,
  ] as const,
} as const;

/** Round service covers on the aisle side, clear of the serial plate and vents. */
export const MILL_INSPECTION_COVERS: readonly Vec3[] = [
  [-2.43, 1.2, 0.8],
  [-2.43, 3.95, 0.8],
];

/** The upper fitting carries the actual motor-load instrument inside its rim. */
export const MILL_LOAD_DIAL = {
  position: [-2.505, 3.95, 0.8] as const,
  diameter: 0.515,
} as const;

export const MILL_FEEDER_FASTENERS: readonly Vec3[] = [-1, 1].flatMap((x) =>
  [-1, 1].map((z) => [x * 1.22, 5.13, z * 1.08] as const)
);

/**
 * Authored in metres about the machine origin, before its operating motion.
 * The existing shared batches carry guards, cooling fins, sieve-frame clamps
 * and service panels. Replacing the two old sifter plates adds no draw calls.
 * No extra lights, transparent surfaces or per-bolt meshes. The upper dial's
 * reading is supplied separately by the current production telemetry.
 * Working if the fittings remain attached during operation and the chill rolls
 * remain visible through the inspection openings and the HMI stays on its shoulder.
 */
function finish(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error(`Cannot assemble ${name}`);
  geometry.name = name;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function box(parts: THREE.BufferGeometry[], centre: Vec3, size: Vec3): void {
  parts.push(new THREE.BoxGeometry(...size).translate(...centre));
}

function castCover(parts: THREE.BufferGeometry[], centre: Vec3, size: Vec3): void {
  // A 35 mm edge break catches daylight without rounding off the casing.
  const rounded = new RoundedBoxGeometry(...size, 1, 0.035);
  // RoundedBoxGeometry is non-indexed; the shared batch uses indexed parts.
  const indexed = mergeVertices(rounded);
  rounded.dispose();
  parts.push(indexed.translate(...centre));
}

function cylinder(
  parts: THREE.BufferGeometry[],
  centre: Vec3,
  radius: number,
  depth: number,
  axis: 'x' | 'y' | 'z',
  sides = 16
): void {
  const part = new THREE.CylinderGeometry(radius, radius, depth, sides);
  if (axis === 'x') part.rotateZ(Math.PI / 2);
  else if (axis === 'z') part.rotateX(Math.PI / 2);
  parts.push(part.translate(...centre));
}

function frontFrame(
  parts: THREE.BufferGeometry[],
  centre: Vec3,
  width: number,
  height: number,
  rail: number,
  depth: number
): void {
  const [x, y, z] = centre;
  for (const side of [-1, 1]) {
    box(parts, [x + (side * (width - rail)) / 2, y, z], [rail, height, depth]);
    box(parts, [x, y + (side * (height - rail)) / 2, z], [width - rail * 2, rail, depth]);
  }
}

/** Folded terminal enclosure with four clipped vertical corners. Its compact
 * polygon keeps the seated lid/body legible inside the existing machine budget.
 */
function motorTerminalPart(parts: THREE.BufferGeometry[], centre: Vec3, size: Vec3) {
  const [width, height, depth] = size,
    x = width / 2,
    z = depth / 2,
    c = 0.025;
  const shape = new THREE.Shape(
    [
      [-x + c, -z],
      [x - c, -z],
      [x, -z + c],
      [x, z - c],
      [x - c, z],
      [-x + c, z],
      [-x, z - c],
      [-x, -z + c],
    ].map((p) => new THREE.Vector2(...p))
  );
  const raw = new THREE.ExtrudeGeometry(shape, { depth: height, steps: 1, bevelEnabled: false });
  raw.clearGroups();
  raw.rotateX(-Math.PI / 2).translate(centre[0], centre[1] - height / 2, centre[2]);
  parts.push(mergeVertices(raw));
  raw.dispose();
}

/** Small axial fins, chamfered at their ends and rooted inside the retained
 * .68m motor core. The lower mounting relief clears both original support feet.
 * Working if every rib stays inside the old .73m radius and cooling gaps remain
 * open throughout the existing12mm casing vibration, within the incumbent draw.
 */
export function createMillMotorFins(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const profile = new THREE.Shape(
    [
      [2.51, 0.65],
      [3.51, 0.65],
      [3.51, 0.695],
      [3.475, 0.7298],
      [2.545, 0.7298],
      [2.51, 0.695],
    ].map((p) => new THREE.Vector2(...p))
  );
  const raw = new THREE.ExtrudeGeometry(profile, { depth: 0.028, steps: 1, bevelEnabled: false });
  raw.clearGroups();
  const rib = mergeVertices(raw);
  raw.dispose();
  for (let i = 0; i < 12; i++) {
    if (i === 6) continue;
    parts.push(
      rib
        .clone()
        .translate(0, 0, -0.014)
        .rotateX((i * Math.PI) / 6)
        .translate(0, 1.65, MILL_DRIVE_Z)
    );
  }
  rib.dispose();
  return finish(parts, 'mill-axial-cooling-ribs');
}

/** Both ends enter glands whose backs overlap the existing cast faces.
 * Working if the short service lead meets the terminal and drive backplate
 * throughout their shared vibration, clear of the fan and access panel.
 */
export const MILL_MOTOR_CONDUIT = new THREE.CubicBezierCurve3(
  new THREE.Vector3(2.545, 2.39, MILL_DRIVE_Z),
  new THREE.Vector3(2.6, 2.39, MILL_DRIVE_Z),
  new THREE.Vector3(2.645, 2.43, MILL_DRIVE_Z),
  new THREE.Vector3(2.7, 2.43, MILL_DRIVE_Z)
);

/**
 * The Blender study's four-slot casting, kept in the existing procedural batch.
 * Its 10 mm bevel surrounds real openings; the upper and lower slots retain
 * the two moving-roll sight lines. No painted stripe substitutes for a hole.
 * Working if oblique views show slot depth and the active rolls remain visible.
 */
function millServicePanel(): THREE.BufferGeometry {
  const clippedRectangle = (
    left: number,
    right: number,
    bottom: number,
    top: number,
    corner: number
  ): THREE.Vector2[] =>
    [
      [left + corner, bottom],
      [right - corner, bottom],
      [right, bottom + corner],
      [right, top - corner],
      [right - corner, top],
      [left + corner, top],
      [left, top - corner],
      [left, bottom + corner],
    ].map(([x, y]) => new THREE.Vector2(x, y));

  // ExtrudeGeometry expands the outline and contracts its holes at the
  // straight wall. Inset the outline, enlarge the holes, and reserve the bevel
  // depth so the old 2.7 x 2.365 x 0.085 metre envelope is unchanged.
  const panel = new THREE.Shape(clippedRectangle(-1.34, 1.34, 1.455, 3.8, 0.03));
  for (const y of [2.25, 2.615, 2.985, 3.35]) {
    panel.holes.push(new THREE.Path(clippedRectangle(-1.26, 1.26, y - 0.0475, y + 0.0475, 0.025)));
  }
  const extruded = new THREE.ExtrudeGeometry(panel, {
    depth: 0.065,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  extruded.clearGroups();
  const geometry = mergeVertices(extruded);
  extruded.dispose();
  return geometry.translate(0, 0, 2.5625);
}

/** Folded leaves overlap the casing, while separated barrels expose a hinge pin. */
function hinge(parts: THREE.BufferGeometry[], x: number, y: number, z: number, sides = 8): void {
  for (const side of [-1, 1]) {
    box(parts, [x + side * 0.065, y, z - 0.025], [0.1, 0.24, 0.035]);
    cylinder(parts, [x, y + side * 0.067, z], 0.045, 0.125, 'y', sides);
  }
}

function millRecess(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  box(parts, [0, 2.82, 1.93], [3.65, 2.7, 0.1]);
  frontFrame(parts, [0, 2.64, 2.66], 4.13, 2.5, 0.045, 0.09);
  motorTerminalPart(parts, [2.95, 2.534, MILL_DRIVE_Z], [0.455, 0.012, 0.505]);
  parts.push(new THREE.TubeGeometry(MILL_MOTOR_CONDUIT, 6, 0.024, 6, false));
  return finish(parts, 'mill-panel-gasket-and-recess');
}

/**
 * Two-tone livery for the mill guard, drawn through `MATERIALS.millGuard`
 * (white base, `vertexColors`). The teal is the mill body's own colour so the
 * casting stays one piece; the service door is a light enamel, as on real
 * roller mills, so the door, its slots and the frame read apart at the
 * milling camera's distance instead of one teal block. Plates and legs under
 * the motor are bare dark steel. sRGB hexes, decoded by `THREE.Color`.
 */
export const MILL_GUARD_LIVERY = {
  casting: '#2d6872',
  door: '#b4b3a8',
  steel: '#3a4145',
  motor: '#385c68',
} as const;

/**
 * Vertex colour for every part pushed since `from`, kept indexed: the guard is
 * merged from indexed parts, and its tests read the merged index.
 */
function paintFrom(parts: THREE.BufferGeometry[], from: number, hex: string): number {
  const colour = new THREE.Color(hex);
  for (let p = from; p < parts.length; p++) {
    const count = parts[p].getAttribute('position').count;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colour.toArray(values, i * 3);
    parts[p].setAttribute('color', new THREE.BufferAttribute(values, 3));
  }
  return parts.length;
}

function millGuard(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const L = MILL_GUARD_LIVERY;
  let painted = 0;
  // Deep painted cheeks join the service door to the casting. The moving rolls
  // remain behind the slotted inspection grille, enclosed by the casting.
  frontFrame(parts, [0, 2.64, 2.295], 4.25, 2.6, 0.13, 0.75);
  for (const side of [-1, 1]) {
    box(parts, [side * 1.675, 2.62, 2.595], [0.65, 2.35, 0.085]);
  }
  painted = paintFrom(parts, painted, L.casting);
  parts.push(millServicePanel());
  painted = paintFrom(parts, painted, L.door);
  // A narrow folded painted land inside the dark gasket; the slots stay open.
  frontFrame(parts, [0, 2.64, 2.67], 4.03, 2.4, 0.03, 0.09);
  // Closed cast wedge: the shoulder must meet the cheek at oblique views.
  const shoulderProfile = new THREE.Shape();
  shoulderProfile.moveTo(-1.65, 3.82);
  shoulderProfile.lineTo(-2.683, 3.82);
  shoulderProfile.lineTo(-2.683, 3.887);
  shoulderProfile.lineTo(-1.783, 4.687);
  shoulderProfile.lineTo(-1.65, 4.687);
  shoulderProfile.closePath();
  const shoulder = new THREE.ExtrudeGeometry(shoulderProfile, {
    depth: 4.19,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
    steps: 1,
  });
  shoulder.translate(0, 0, -2.095).rotateY(Math.PI / 2);
  parts.push(mergeVertices(shoulder));
  shoulder.dispose();

  // The west access cover has real recesses instead of bright applied stripes.
  // The unchanged serial plate occupies its forward half, beyond z=0.175.
  for (const [z, width] of [
    [-1.3475, 0.345],
    [0.8475, 1.345],
  ]) {
    box(parts, [-2.425, 2.65, z], [0.08, 1.92, width]);
  }
  for (const [bottom, top] of [
    [1.69, 2.16],
    [2.34, 2.54],
    [2.72, 2.92],
    [3.1, 3.3],
    [3.48, 3.61],
  ]) {
    box(parts, [-2.425, (bottom + top) / 2, -0.5], [0.08, top - bottom, 1.35]);
  }
  for (const y of [2.25, 2.63, 3.01, 3.39]) {
    box(parts, [-2.45, y + 0.0675, -0.5], [0.07, 0.045, 1.35]);
  }
  castCover(parts, [2.425, 2.65, 0], [0.08, 1.92, 3.04]);
  castCover(parts, [2.4, 1.66, MILL_DRIVE_Z], [0.21, 1.63, 1.58]);
  painted = paintFrom(parts, painted, L.casting);
  // Motor base plate, 0.18 m: at 0.16 its top lay flush with the milling
  // plinth's and the two z-fought over the plate's full 2.3 m^2.
  box(parts, [3.02, 0.09, MILL_DRIVE_Z], [1.5, 0.18, 1.55]);
  for (const x of [2.65, 3.35]) box(parts, [x, 0.58, MILL_DRIVE_Z], [0.22, 0.84, 1.12]);
  painted = paintFrom(parts, painted, L.steel);
  for (const centre of MILL_INSPECTION_COVERS) cylinder(parts, centre, 0.31, 0.12, 'x', 16);
  painted = paintFrom(parts, painted, L.casting);
  // The terminal base overlaps the fixed motor by20mm at rest, retaining
  // 8..32mm of contact through the existing vibration sweep.
  motorTerminalPart(parts, [2.95, 2.42, MILL_DRIVE_Z], [0.45, 0.22, 0.5]);
  motorTerminalPart(parts, [2.95, 2.5525, MILL_DRIVE_Z], [0.47, 0.035, 0.52]);
  paintFrom(parts, painted, L.motor);
  return finish(parts, 'mill-cast-inspection-guard');
}

function millHardware(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Hinges and captive fasteners belong to the removable guard, clear of HMI.
  for (const x of [-2.04, 2.04]) {
    for (const y of [1.53, 2.8, 3.84]) {
      cylinder(parts, [x, y, 2.7], 0.085, 0.07, 'z', 6);
    }
    for (const y of [2.05, 3.45]) {
      hinge(parts, x, y, 2.71);
    }
  }
  // A folding handle and narrow screen bezel give the service face a scale.
  box(parts, [1.47, 2.8, 2.79], [0.42, 0.07, 0.07]);
  const bezel: THREE.BufferGeometry[] = [];
  frontFrame(bezel, [0, 0, 0.064], 0.94, 0.68, 0.065, 0.045);
  parts.push(
    finish(bezel, 'mill-sloped-hmi-bezel')
      .rotateX(MILL_CONTROL_FACE.rotationX)
      .translate(...MILL_CONTROL_FACE.position)
  );
  for (const centre of MILL_FEEDER_FASTENERS) {
    cylinder(parts, centre, 0.05, 0.075, 'y', 6);
  }
  parts.push(createMillMotorFins());
  for (const x of [2.79, 3.11])
    for (const z of [MILL_DRIVE_Z - 0.18, MILL_DRIVE_Z + 0.18])
      cylinder(parts, [x, 2.579, z], 0.026, 0.024, 'y', 6);
  cylinder(parts, [2.52, 2.39, MILL_DRIVE_Z], 0.047, 0.065, 'x', 12);
  cylinder(parts, [2.705, 2.43, MILL_DRIVE_Z], 0.047, 0.065, 'x', 12);
  for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    cylinder(
      parts,
      [3.745, 1.65 + Math.sin(angle) * 0.45, MILL_DRIVE_Z + Math.cos(angle) * 0.45],
      0.055,
      0.045,
      'x',
      6
    );
  }
  // Fasteners on the actual side covers. Broad bright outline strips would
  // read as white paint from the normal milling camera.
  for (const side of [-1, 1]) {
    for (const z of [-1.35, 1.35]) {
      for (const y of [1.83, 3.45]) {
        cylinder(parts, [side * 2.49, y, z], 0.065, 0.05, 'x', 6);
      }
    }
  }
  // Thin machined rims and captive hex bolts give the covers their scale.
  // The lower fitting remains a bolted access cover. The upper one has an open
  // centre for the load dial, whose ink shares the existing placard draw.
  // Working if both fittings remain seated, with no bolt over the dial face.
  for (const [index, [x, y, z]] of MILL_INSPECTION_COVERS.entries()) {
    parts.push(
      new THREE.RingGeometry(0.24, 0.31, 16).rotateY(-Math.PI / 2).translate(x - 0.068, y, z)
    );
    if (index === 0) cylinder(parts, [x - 0.072, y, z], 0.07, 0.018, 'x', 6);
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      cylinder(
        parts,
        [x - 0.076, y + Math.sin(angle) * 0.273, z + Math.cos(angle) * 0.273],
        0.027,
        0.016,
        'x',
        6
      );
    }
  }
  // Two stand-off handles sit on the solid cast margins beside the slotted
  // service panel. The same instanced metal draw carries sockets and grips.
  // Working if grips stand clear of their backing and leave all roll slots open.
  for (const x of [-1.76, 1.76]) {
    for (const y of [2.5, 2.88]) {
      box(parts, [x, y, 2.715], [0.13, 0.1, 0.08]);
      box(parts, [x, y, 2.79], [0.065, 0.06, 0.16]);
    }
    cylinder(parts, [x, 2.69, 2.87], 0.033, 0.44, 'y', 6);
  }
  return finish(parts, 'mill-machined-fittings');
}

function sifterHardware(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Front clamps sit beside the fascia; the seven real trays stay accessible
  // at the sides and rear. Square captive heads reuse the old fitting budget.
  // Working if all seven courses remain visible in the side and rear views.
  for (const side of [-1, 1]) {
    for (const sign of [-1, 1]) {
      const x = sign * (side === 1 ? 2.86 : 2.35);
      box(parts, [x, 3.12, side * 3.025], [0.11, 5.32, 0.1]);
      for (let tray = 0; tray < SIFTER_LAYOUT.trayCount; tray += 1) {
        const y = 0.67 + tray * SIFTER_LAYOUT.trayPitch;
        const shoe = new THREE.BoxGeometry(0.34, 0.16, 0.18);
        const positions = shoe.getAttribute('position');
        for (let vertex = 0; vertex < positions.count; vertex++) {
          if (positions.getZ(vertex) * side > 0)
            positions.setX(vertex, positions.getX(vertex) * 0.55);
        }
        shoe.computeVertexNormals();
        parts.push(shoe.translate(x, y, side * 3.055));
        box(parts, [x, y, side * 3.17], [0.12, 0.12, 0.07]);
      }
    }
    for (const z of [-1.9, 1.9]) {
      box(parts, [side * 3.445, 3.1, z], [0.11, 5.36, 0.11]);
      for (let tray = 0; tray < SIFTER_LAYOUT.trayCount; tray += 1) {
        const shoe = new THREE.BoxGeometry(0.16, 0.18, 0.26);
        const positions = shoe.getAttribute('position');
        for (let vertex = 0; vertex < positions.count; vertex++) {
          if (positions.getX(vertex) * side > 0) {
            positions.setY(vertex, (positions.getY(vertex) * 2) / 3);
            positions.setZ(vertex, positions.getZ(vertex) * 0.46);
          }
        }
        shoe.computeVertexNormals();
        parts.push(shoe.translate(side * 3.48, 0.67 + tray * SIFTER_LAYOUT.trayPitch, z));
      }
    }
  }
  frontFrame(parts, [0.45, 2.06, 3.177], 3.58, 2.3, 0.06, 0.045);
  box(parts, [0.45, 1.85, 3.19], [0.055, 1.8, 0.03]);
  frontFrame(parts, [0, 2.2, 3.205], 0.96, 0.64, 0.055, 0.045);
  for (const y of [3.74, 4.49, 5.28]) {
    box(parts, [0.45, y, 3.23], [0.36, 0.065, 0.04]);
    for (const x of [-1.18, 2.08]) box(parts, [x, y, 3.23], [0.075, 0.075, 0.035]);
  }
  for (const y of [1.5, 3.0, 4.65]) {
    cylinder(parts, [-2.05, y, 3.217], 0.12, 0.05, 'z', 8);
  }
  for (const x of [-2.1, 2.1]) {
    frontFrame(parts, [x, SIFTER_LAYOUT.capCentreY + 0.315, 0], 0.44, 0.32, 0.07, 0.12);
  }
  return finish(parts, 'plansifter-frame-clamps');
}

/** Folded front casing, seated over the tray lips with a lower access aperture.
 * Working if the service bay is recessed and upper covers remain separated at close range.
 */
function sifterServiceFace(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  frontFrame(parts, [0, 3.28, 3.0], 5.55, 4.88, 0.16, 0.32);
  box(parts, [-2.04, 3.28, 3.02], [1.13, 4.55, 0.28]);
  box(parts, [-1.4, 3.28, 3.02], [0.1, 4.55, 0.28]);
  box(parts, [2.44, 3.28, 3.02], [0.35, 4.55, 0.28]);
  for (const [y, height] of [
    [3.74, 0.66],
    [4.49, 0.72],
    [5.28, 0.75],
  ]) {
    box(parts, [0.45, y, 3.08], [3.55, height, 0.23]);
  }
  return finish(parts, 'plansifter-service-fascia');
}

function sifterServiceRecess(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  box(parts, [0.45, 2.06, 3.055], [3.53, 2.25, 0.1]);
  for (const y of [1.5, 3.0, 4.65]) cylinder(parts, [-2.05, y, 3.182], 0.23, 0.03, 'z', 12);
  return finish(parts, 'plansifter-access-recesses');
}

/** Side service covers occupy the flat cabinet course, clear of the working bay.
 * Working if the gasket lands on the body and front telemetry stays unobscured.
 */
function packerRecess(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  box(parts, [0, 3.05, 1.76], [2.65, 1.65, 0.1]);
  for (const side of [-1, 1]) {
    const frame: THREE.BufferGeometry[] = [];
    frontFrame(frame, [0, 3.1, 1.859], 2.55, 1.65, 0.055, 0.024);
    parts.push(finish(frame, 'packer-side-gasket').rotateY((side * Math.PI) / 2));
  }
  return finish(parts, 'packer-service-gaskets');
}
function packerCovers(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) box(parts, [side * 1.861, 3.1, 0], [0.034, 1.55, 2.45]);
  frontFrame(parts, [0, 3.05, 1.817], 2.67, 1.67, 0.035, 0.03);
  return finish(parts, 'packer-folded-service-covers');
}
/** ART B10: goes when B10 is on for good. */
function packerPlainFittings(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const fittings: THREE.BufferGeometry[] = [];
    for (const y of [2.6, 3.6]) hinge(fittings, -1.2, y, 1.904, 6);
    box(fittings, [1.09, 3.1, 1.905], [0.16, 0.065, 0.05]);
    parts.push(finish(fittings, 'packer-side-hinges').rotateY((side * Math.PI) / 2));
  }
  // Front cover hardware stays outside the nameplate and lockout roundel.
  for (const y of [2.52, 3.56]) {
    box(parts, [-1.29, y, 1.83], [0.18, 0.2, 0.035]);
    cylinder(parts, [-1.3, y, 1.86], 0.035, 0.2, 'y', 6);
  }
  box(parts, [1.22, 3.12, 1.845], [0.09, 0.22, 0.055]);
  return parts;
}
function packerHardware(): THREE.BufferGeometry {
  const parts = artOn('B10') ? packerDoorIronmongery() : packerPlainFittings();
  const bottom = PACKER_HOPPER_LAYOUT.centreY - PACKER_HOPPER_LAYOUT.scale[1] / 2;
  const radiusAt = (y: number) =>
    PACKER_HOPPER_LAYOUT.scale[0] * (1 - (0.55 * (y - bottom)) / PACKER_HOPPER_LAYOUT.scale[1]);
  const low = bottom + 0.025,
    high = bottom + 0.13;
  const band = new THREE.LatheGeometry(
    [
      new THREE.Vector2(radiusAt(low) - 0.003, low),
      new THREE.Vector2(radiusAt(low) + 0.026, low),
      new THREE.Vector2(radiusAt(high) + 0.026, high),
      new THREE.Vector2(radiusAt(high) - 0.003, high),
    ],
    24
  );
  band.normalizeNormals();
  parts.push(band);
  for (let index = 0; index < 4; index++) {
    const angle = Math.PI / 4 + (index * Math.PI) / 2;
    const lug: THREE.BufferGeometry[] = [];
    const y = (low + high) / 2;
    const radius = radiusAt(y);
    box(lug, [0, y, radius + 0.025], [0.12, 0.15, 0.08]);
    cylinder(lug, [0, y, radius + 0.078], 0.031, 0.026, 'z', 6);
    parts.push(finish(lug, 'hopper-clamp-lug').rotateY(angle));
  }
  return finish(parts, 'packer-service-and-hopper-hardware');
}

/** Paired sheet-joint fasteners follow the actual corrugated shell's triangles.
 * The existing base gets four small anchor shoes, clear of ladder and hatch.
 * Working if every fastener back contacts the shell and feet remain on the slab.
 */
export function createSiloHardwareGeometry(
  shell: THREE.BufferGeometry,
  fasteners = true
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const material = new THREE.MeshBasicMaterial();
  const drum = new THREE.Mesh(shell, material);
  drum.position.y = 8.75;
  drum.scale.set(2.25, 12.5, 2.25);
  drum.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  // Second pass (`mchSiloSpecks`): the 45-degree "seams" these marked are no
  // seams now. The sheet seams sit under the sixteen stiffeners (k + 0.5
  // sixteenths), and the pairs, alone mid-bay in bright zinc, read as columns
  // of white specks on every bin and through the hall glazing.
  for (const seam of fasteners ? [Math.PI / 4, -Math.PI / 4] : []) {
    for (let row = 0; row < 12; row++) {
      const y = 2.8 + row * 1.08;
      for (const side of [-1, 1]) {
        const angle = seam + side * 0.018;
        const outward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
        ray.set(outward.clone().multiplyScalar(3).setY(y), outward.clone().negate());
        const hit = ray.intersectObject(drum)[0];
        if (!hit) throw new Error('Silo sheet fastener has no supporting shell');
        // Small domed captive head, eight triangles, with its back buried 2 mm.
        const head = new THREE.OctahedronGeometry(0.024, 0);
        head.scale(1, 1, 0.45).rotateY(angle);
        const point = hit.point.clone().addScaledVector(outward, 0.008);
        parts.push(mergeVertices(head).translate(point.x, point.y, point.z));
        head.dispose();
      }
    }
  }
  material.dispose();
  for (let index = 0; index < 4; index++) {
    const angle = Math.PI / 4 + (index * Math.PI) / 2;
    const foot: THREE.BufferGeometry[] = [];
    box(foot, [0, 0.035, 2.24], [0.2, 0.07, 0.24]);
    box(foot, [0, 0.18, 2.245], [0.05, 0.29, 0.15]);
    cylinder(foot, [0.055, 0.085, 2.31], 0.025, 0.035, 'y', 6);
    parts.push(finish(foot, 'silo-base-anchor-shoe').rotateY(angle));
  }
  return finish(parts, 'silo-sheet-joints-and-anchor-shoes');
}

/**
 * Continuous galvanised base flange collar + 16 gusseted anchor-bolt brackets
 * around the silo concrete plinth, plus a bolted shell-to-plinth ring at the
 * corrugated skirt transition (concept art 03-silos-receiving.png detail inset).
 * Drawn in one shared instanced mesh across all silos, clear of the +Z ladder
 * and hatch strip.
 */
export function createSiloBaseAnchorsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Continuous rolled steel base curb angle ring resting on the concrete pad.
  const baseFlange = new THREE.LatheGeometry(
    [
      new THREE.Vector2(2.22, 0.0),
      new THREE.Vector2(2.35, 0.0),
      new THREE.Vector2(2.35, 0.032),
      new THREE.Vector2(2.26, 0.032),
      new THREE.Vector2(2.26, 0.095),
      new THREE.Vector2(2.22, 0.095),
    ],
    32
  );
  baseFlange.normalizeNormals();
  parts.push(baseFlange);

  // Upper skirt-to-drum bolted transition collar at y = 2.50 (top of concrete plinth).
  const skirtRing = new THREE.LatheGeometry(
    [
      new THREE.Vector2(2.22, 2.47),
      new THREE.Vector2(2.31, 2.47),
      new THREE.Vector2(2.31, 2.525),
      new THREE.Vector2(2.22, 2.525),
    ],
    32
  );
  skirtRing.normalizeNormals();
  parts.push(skirtRing);

  // Gusseted anchor-bolt chairs with dual cheek ribs and hex anchor nuts around the base.
  // Skip the +Z ladder/hatch strip (angle near 0) and the four corner leg/anchor shoes (45 + 90k deg).
  const bracketCount = 16;
  for (let i = 0; i < bracketCount; i++) {
    const angle = (i / bracketCount) * Math.PI * 2;
    const norm = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.abs(norm) < 0.28 || Math.abs(Math.cos(angle * 2)) < 0.15) continue;
    const chair: THREE.BufferGeometry[] = [];
    // Sole plate + vertical web + twin side gusset ribs + hex anchor bolt & washer.
    box(chair, [0, 0.04, 2.305], [0.16, 0.035, 0.14]);
    for (const side of [-0.058, 0.058]) {
      box(chair, [side, 0.165, 2.275], [0.024, 0.23, 0.11]);
    }
    box(chair, [0, 0.145, 2.248], [0.14, 0.19, 0.03]);
    cylinder(chair, [0, 0.072, 2.325], 0.028, 0.032, 'y', 6);
    cylinder(chair, [0, 0.096, 2.325], 0.015, 0.022, 'y', 6);
    parts.push(finish(chair, 'silo-anchor-chair').rotateY(angle));
  }

  return finish(parts, 'silo-base-anchor-collar');
}

// ART B10: createSiloBaseAnchorsGeometry goes when B10 is on for good.
export const SILO_BASE_ANCHORS = artOn('B10')
  ? createSiloAnchorChairs()
  : createSiloBaseAnchorsGeometry();

/**
 * Concept-art brushed-chrome horizontal door trim slats and countersunk hinge
 * fasteners for the roller mills (01-machinery.png hero & close-up inset).
 * Every horizontal bar sits strictly on the solid cast steel bands BETWEEN
 * the four open inspection slots (y = 2.25, 2.615, 2.985, 3.35) so every
 * chill-roll sightline remains 100% open.
 */
export function createMillConceptTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Four rounded brushed-chrome horizontal trim bars across the service door.
  for (const y of [2.04, 2.4325, 2.8, 3.1675]) {
    cylinder(parts, [0, y, 2.648], 0.032, 2.28, 'x', 10);
    for (const side of [-1, 1]) {
      parts.push(new THREE.SphereGeometry(0.032, 8, 6).translate(side * 1.14, y, 2.648));
    }
  }
  // Countersunk stainless hex/socket screws above and below each front hinge plate.
  for (const x of [-2.04, 2.04]) {
    for (const y of [1.82, 2.28, 3.22, 3.68]) {
      cylinder(parts, [x, y, 2.712], 0.034, 0.022, 'z', 8);
    }
  }
  // Machined chrome bezel rim around the west-side upper and lower inspection gauges.
  for (const [gx, gy, gz] of MILL_INSPECTION_COVERS) {
    parts.push(
      new THREE.TorusGeometry(0.305, 0.024, 6, 20)
        .rotateY(Math.PI / 2)
        .translate(gx - 0.062, gy, gz)
    );
  }
  // Four machined steel hold-down anchor brackets & hex nuts along the front plinth corners
  // matching 01-machinery.png.
  for (const x of [-2.18, -1.15, 1.15, 2.18]) {
    box(parts, [x, 0.14, 2.68], [0.16, 0.12, 0.16]);
    cylinder(parts, [x, 0.225, 2.69], 0.038, 0.05, 'y', 6);
  }
  return finish(parts, 'mill-concept-chrome-trim');
}

export const MILL_CONCEPT_TRIM = createMillConceptTrimGeometry();

/**
 * Concept-art bolted steel flanges for the plansifter east-side drive cylinder
 * and top spouting inlet drum (01-machinery.png top-right inset). Rendered as a
 * stationary sibling instanced mesh aligned to sifterDriveRef and sifterInletRef
 * so the 1788-triangle sifter finish pin stays untouched.
 */
export function createSifterConceptTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // East-side drive drum casing flange collar + 8 hex bolts (sifterDriveRef sits
  // at [3.68, 2.2, 0] with radius 0.62 and length 1.15 along X: x = 3.105..4.255).
  parts.push(
    new THREE.TorusGeometry(0.64, 0.072, 8, 24).rotateY(Math.PI / 2).translate(3.16, 2.2, 0)
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    cylinder(parts, [3.22, 2.2 + Math.sin(a) * 0.65, Math.cos(a) * 0.65], 0.036, 0.045, 'x', 6);
  }
  // Machined outer end-cap rim, central inspection boss, and 6 radial hex bolts.
  parts.push(
    new THREE.TorusGeometry(0.58, 0.042, 8, 24).rotateY(Math.PI / 2).translate(4.255, 2.2, 0)
  );
  cylinder(parts, [4.265, 2.2, 0], 0.19, 0.06, 'x', 12);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    cylinder(parts, [4.268, 2.2 + Math.sin(a) * 0.44, Math.cos(a) * 0.44], 0.034, 0.04, 'x', 6);
  }
  return finish(parts, 'plansifter-orbiting-drive-flanges');
}

// The receiving pipe stays on the fixed spout above the moving lid. Its two
// flanges used to share a batch with the drive on the orbiting side wall.
function fixedSifterInlet(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  cylinder(parts, [0, SIFTER_LAYOUT.inletCentreY, 0], 0.72, SIFTER_LAYOUT.inletHeight, 'y', 20);
  // Twin bolted circular spouting flange collars clamping the top inlet drum.
  const inletBot = SIFTER_LAYOUT.inletCentreY - SIFTER_LAYOUT.inletHeight * 0.42;
  const inletTop = SIFTER_LAYOUT.inletCentreY + SIFTER_LAYOUT.inletHeight * 0.44;
  for (const fy of [inletBot, inletTop]) {
    parts.push(
      new THREE.TorusGeometry(0.75, 0.055, 8, 24).rotateX(Math.PI / 2).translate(0, fy, 0)
    );
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      cylinder(parts, [Math.cos(a) * 0.76, fy + 0.045, Math.sin(a) * 0.76], 0.034, 0.045, 'y', 6);
    }
  }
  return finish(parts, 'plansifter-fixed-intake');
}

export const SIFTER_INLET = fixedSifterInlet();
export const SIFTER_CONCEPT_TRIM = createSifterConceptTrimGeometry();

/**
 * Grounded safety guard post geometry for packerGuardRef (scaled by [0.08, 1.9, 0.08]
 * at y + 1.05). Extends the flared bolted floor baseplate down to unit y = -0.5526
 * (world y = 0.00) with four corner anchor bolts and a bevelled top safety cap.
 */
export function createPackerGuardPostGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tint = (geom: THREE.BufferGeometry, hex: string) => {
    const count = geom.getAttribute('position').count;
    const c = new THREE.Color(hex);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geom;
  };
  const addBox = (pos: [number, number, number], size: [number, number, number], hex: string) => {
    parts.push(tint(new THREE.BoxGeometry(...size).translate(...pos), hex));
  };
  const addCyl = (pos: [number, number, number], r: number, h: number, hex: string, segs = 8) => {
    parts.push(tint(new THREE.CylinderGeometry(r, r, h, segs).translate(...pos), hex));
  };

  const yellow = '#c6a748';
  const darkSteel = '#242d33';
  const boltMetal = '#9aa6ae';

  // Main safety-yellow steel guard post shaft (unit X/Z +-0.5 -> 8 cm; Y -0.535..0.482 -> 0.03..1.96 m).
  addBox([0, -0.0265, 0], [1.0, 1.017, 1.0], yellow);
  // Twin dark-charcoal safety hazard contrast bands wrapping upper & lower shaft zones.
  addBox([0, 0.34, 0], [1.06, 0.095, 1.06], darkSteel);
  addBox([0, -0.34, 0], [1.06, 0.095, 1.06], darkSteel);
  // Floor-seated heavy dark-steel bolted baseplate flange (24 cm square) + 4 hex anchor bolts.
  addBox([0, -0.5426, 0], [3.0, 0.022, 3.0], darkSteel);
  addBox([0, -0.515, 0], [1.55, 0.035, 1.55], darkSteel);
  for (const bx of [-1.1, 1.1]) {
    for (const bz of [-1.1, 1.1]) {
      addCyl([bx, -0.522, bz], 0.18, 0.02, boltMetal, 6);
    }
  }
  // Stepped bevelled dark-steel safety collar & domed top cap.
  addBox([0, 0.491, 0], [1.28, 0.022, 1.28], darkSteel);
  addBox([0, 0.506, 0], [0.92, 0.012, 0.92], darkSteel);
  return finish(parts, 'packer-grounded-guard-post');
}

export const PACKER_GUARD_POST_GEOMETRY = createPackerGuardPostGeometry();

/**
 * Shared vertex-color helper for concept-art machine safety plates, control cabinets,
 * and operator floor mats using `MATERIALS.packerGuardPost`.
 */
function tintMachinePart(geom: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const normalized = geom.index ? geom.toNonIndexed() : geom;
  if (normalized !== geom) geom.dispose();
  const c = new THREE.Color(hex);
  const pos = normalized.getAttribute('position');
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  normalized.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return normalized;
}

/**
 * Concept-art diagonal yellow-and-black safety hazard kick-plate bolted across
 * the front vertical face (+Z = 2.20 in authored metres) of every Roller Mill
 * base plinth (`01-machinery.png`, RM101-104).
 */
function createMillPlinthHazardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (pos: [number, number, number], size: [number, number, number], hex: string) => {
    parts.push(tintMachinePart(new THREE.BoxGeometry(...size).translate(...pos), hex));
  };
  const addCyl = (pos: [number, number, number], r: number, h: number, hex: string, segs = 6) => {
    parts.push(
      tintMachinePart(
        new THREE.CylinderGeometry(r, r, h, segs).rotateX(Math.PI / 2).translate(...pos),
        hex
      )
    );
  };

  const darkSteel = '#1c2228';
  const lipSteel = '#2c353d';
  const hazardYellow = '#d9a520';
  const hazardBlack = '#171c21';
  const boltMetal = '#9aa6ae';

  // Recessed dark-steel backing plate seated cleanly proud of mill plinth front face (z = 2.20),
  // positioned above the 0.16 m milling process pad (authored y = 0.40..0.64 -> world 0.16..0.256 m).
  addBox([0, 0.52, 2.222], [3.2, 0.21, 0.036], darkSteel);
  // Top and bottom bevelled retaining lip bars + 4 corner hex mounting bolts.
  addBox([0, 0.622, 2.238], [3.22, 0.022, 0.044], lipSteel);
  addBox([0, 0.418, 2.238], [3.22, 0.022, 0.044], lipSteel);
  for (const bx of [-1.48, 1.48]) {
    for (const by of [0.418, 0.622]) {
      addCyl([bx, by, 2.264], 0.022, 0.018, boltMetal, 6);
    }
  }

  // Diagonal 45-degree yellow/black safety chevron stripes clipped inside x = -1.50..1.50, y = 0.432..0.608.
  const y0 = 0.432;
  const y1 = 0.608;
  const h = y1 - y0;
  const xMin = -1.5;
  const xMax = 1.5;
  const zBack = 2.238;
  const zFront = 2.256;
  const pitch = 0.22;
  for (let idx = -9; idx <= 10; idx++) {
    const base = idx * pitch;
    const isYellow = ((idx % 2) + 2) % 2 === 0;
    const color = isYellow ? hazardYellow : hazardBlack;
    // Build clipped parallelogram vertices in XY (slanted +45 deg from bottom-left to top-right).
    const shape = new THREE.Shape();
    const xBL = base;
    const xBR = base + pitch;
    const xTR = xBR + h;
    const xTL = xBL + h;
    // Clip polygon to [xMin, xMax] using Sutherland-Hodgman on the 4 corners.
    const poly: [number, number][] = [
      [xBL, y0],
      [xBR, y0],
      [xTR, y1],
      [xTL, y1],
    ];
    const clipX = (pts: [number, number][], limit: number, keepGreater: boolean) => {
      const out: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const aIn = keepGreater ? a[0] >= limit : a[0] <= limit;
        const bIn = keepGreater ? b[0] >= limit : b[0] <= limit;
        if (aIn) out.push(a);
        if (aIn !== bIn) {
          const t = (limit - a[0]) / (b[0] - a[0]);
          out.push([limit, a[1] + t * (b[1] - a[1])]);
        }
      }
      return out;
    };
    const clipped = clipX(clipX(poly, xMin, true), xMax, false);
    if (clipped.length < 3) continue;
    shape.moveTo(clipped[0][0], clipped[0][1]);
    for (let i = 1; i < clipped.length; i++) shape.lineTo(clipped[i][0], clipped[i][1]);
    shape.closePath();
    const stripe = new THREE.ExtrudeGeometry(shape, {
      depth: zFront - zBack,
      bevelEnabled: false,
      curveSegments: 1,
    });
    stripe.translate(0, 0, zBack);
    parts.push(tintMachinePart(stripe, color));
  }

  return finish(parts, 'mill-plinth-hazard-plate');
}

export const MILL_PLINTH_HAZARD_GEOMETRY = createMillPlinthHazardGeometry();

/**
 * Concept-art floor-mounted cream/ivory NEMA electrical control cabinet beside
 * each flour packer (`02-packing-logistics.png`), seated cleanly on the rubber
 * packing station mat (`y = 0.011 m`).
 */
function createPackerControlCabinetGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (pos: [number, number, number], size: [number, number, number], hex: string) => {
    parts.push(tintMachinePart(new THREE.BoxGeometry(...size).translate(...pos), hex));
  };
  const addCyl = (
    pos: [number, number, number],
    r: number,
    h: number,
    hex: string,
    axis: 'x' | 'y' | 'z' = 'y',
    segs = 8
  ) => {
    const g = new THREE.CylinderGeometry(r, r, h, segs);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    parts.push(tintMachinePart(g.translate(...pos), hex));
  };

  const plinthSteel = '#232b31';
  const ivoryBody = '#d8d0be';
  const ivoryHood = '#cbc2ad';
  const ivoryDoor = '#e3dbca';
  const gasketDark = '#1a2026';
  const latchMetal = '#9aa6ae';
  const hazardYellow = '#d9a520';
  const stopRed = '#b83228';
  const conduitDark = '#303a42';

  const baseY = 0.174;
  // Dark steel floor plinth seated cleanly on the 0.1735 m rubber packing mat above the 0.16 m process pad.
  addBox([0, baseY + 0.04, 0], [0.64, 0.08, 0.46], plinthSteel);
  // Main satin ivory NEMA enclosure.
  addBox([0, baseY + 0.54, 0], [0.6, 0.92, 0.42], ivoryBody);
  // Overhanging sloped-feel drip cap.
  addBox([0, baseY + 1.016, 0.01], [0.635, 0.032, 0.455], ivoryHood);
  // Recessed dark door-gasket frame & raised chamfered front door panel.
  addBox([0, baseY + 0.54, 0.214], [0.51, 0.8, 0.008], gasketDark);
  addBox([0, baseY + 0.54, 0.223], [0.48, 0.77, 0.012], ivoryDoor);
  // Twin brushed-steel quarter-turn cam latches on left edge of door.
  for (const ly of [0.35, 0.72]) {
    addCyl([-0.195, baseY + ly, 0.234], 0.018, 0.014, latchMetal, 'z', 8);
    addBox([-0.195, baseY + ly, 0.243], [0.012, 0.044, 0.008], plinthSteel);
  }
  // Upper-right yellow/red rotary E-stop isolator switch + brushed aluminum nameplate.
  addBox([0.135, baseY + 0.78, 0.236], [0.092, 0.092, 0.016], hazardYellow);
  addBox([0.135, baseY + 0.78, 0.25], [0.056, 0.02, 0.018], stopRed);
  addBox([-0.06, baseY + 0.81, 0.233], [0.16, 0.044, 0.008], latchMetal);
  // Left-side steel gland collar & horizontal armored flex conduit leading toward packer body.
  addCyl([-0.312, baseY + 0.68, -0.02], 0.036, 0.03, latchMetal, 'x', 8);
  addCyl([-0.47, baseY + 0.68, -0.02], 0.022, 0.3, conduitDark, 'x', 8);

  return finish(parts, 'packer-control-cabinet');
}

export const PACKER_CONTROL_CABINET_GEOMETRY = createPackerControlCabinetGeometry();

/**
 * Concept-art dark-slate bevelled anti-fatigue rubber packing station floor mat
 * seated cleanly beneath each packer, its control cabinet, and guard bollards
 * (`02-packing-logistics.png`).
 */
function createPackerFloorMatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (pos: [number, number, number], size: [number, number, number], hex: string) => {
    parts.push(tintMachinePart(new THREE.BoxGeometry(...size).translate(...pos), hex));
  };

  const outerRubber = '#2f353b';
  const innerDeck = '#3d444b';
  const trimStripe = '#9c833a';

  // Stepped bevelled outer rubber perimeter pad seated cleanly on top of the 0.160 m concrete packing process pad.
  addBox([0, 0.1645, 0], [4.95, 0.008, 4.05], outerRubber);
  // Slightly raised textured inner mat field (y = 0.1685..0.1735 m).
  addBox([0, 0.171, 0], [4.72, 0.005, 3.82], innerDeck);
  // Subtle muted-ochre safety edge marker strips along front (+Z) and back (-Z) bevels.
  addBox([0, 0.1705, 1.97], [4.76, 0.004, 0.055], trimStripe);
  addBox([0, 0.1705, -1.97], [4.76, 0.004, 0.055], trimStripe);

  return finish(parts, 'packer-floor-mat');
}

export const PACKER_FLOOR_MAT_GEOMETRY = createPackerFloorMatGeometry();

/**
 * Concept-art eight-bracket bolted conical hopper collar, stepped cone stiffening
 * band, and upper safety-bumper end brackets for the flour packers
 * (02-packing-logistics.png close-up inset). Adds the four cardinal U-clamp
 * brackets between the existing 45-degree lugs so all eight clamps read crisply.
 */
export function createPackerConceptTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bottom = PACKER_HOPPER_LAYOUT.centreY - PACKER_HOPPER_LAYOUT.scale[1] / 2;
  const radiusAt = (y: number) =>
    PACKER_HOPPER_LAYOUT.scale[0] * (1 - (0.55 * (y - bottom)) / PACKER_HOPPER_LAYOUT.scale[1]);
  const low = bottom + 0.025;
  const high = bottom + 0.13;
  const midY = (low + high) / 2;
  const midR = radiusAt(midY);

  // Four cardinal bolted U-clamp brackets (completing the 8-clamp ring).
  for (let index = 0; index < 4; index++) {
    const angle = (index * Math.PI) / 2;
    const clamp: THREE.BufferGeometry[] = [];
    box(clamp, [0, midY, midR + 0.028], [0.135, 0.175, 0.088]);
    for (const dy of [-0.042, 0.042]) {
      cylinder(clamp, [0, midY + dy, midR + 0.082], 0.024, 0.024, 'z', 6);
    }
    parts.push(finish(clamp, 'packer-cardinal-hopper-clamp').rotateY(angle));
  }

  // Secondary stepped stiffening collar halfway up the dark conical hopper.
  const upperY0 = bottom + 0.52;
  const upperY1 = bottom + 0.585;
  const upperBand = new THREE.LatheGeometry(
    [
      new THREE.Vector2(radiusAt(upperY0) - 0.004, upperY0),
      new THREE.Vector2(radiusAt(upperY0) + 0.022, upperY0),
      new THREE.Vector2(radiusAt(upperY1) + 0.022, upperY1),
      new THREE.Vector2(radiusAt(upperY1) - 0.004, upperY1),
    ],
    24
  );
  upperBand.normalizeNormals();
  parts.push(upperBand);

  // Machined steel retainer end-brackets wrapping the yellow upper front bumper bar
  // (packerAccentRef sits at [0, 4.82, 1.77] with scale [3.05, 0.2, 0.12]).
  for (const side of [-1, 1]) {
    box(parts, [side * 1.525, 4.82, 1.77], [0.09, 0.225, 0.14]);
    cylinder(parts, [side * 1.525, 4.82, 1.848], 0.022, 0.022, 'z', 6);
  }

  return finish(parts, 'packer-concept-hopper-trim');
}

export const PACKER_CONCEPT_TRIM = createPackerConceptTrimGeometry();

export const MACHINE_FINISH_GEOMETRY = {
  millGuard: millGuard(),
  millHardware: millHardware(),
  millRecess: millRecess(),
  sifterHardware: sifterHardware(),
  // ART B10: the plain fronts go when B10 is on for good.
  sifterServiceFace: artOn('B10') ? sifterDoorFascia() : sifterServiceFace(),
  sifterServiceRecess: artOn('B10') ? sifterDoorBlacks() : sifterServiceRecess(),
  packerRecess: artOn('B10') ? packerDoorBlacks() : packerRecess(),
  packerCovers: artOn('B10') ? packerDoorPaint() : packerCovers(),
  packerHardware: packerHardware(),
} as const;

/** A closed filled cloth sack in the existing unit envelope.
 * Rounded rectangular rings form the belly, shoulder and pinched neck. The
 * rolled seal intersects the closed neck, with no floating strip or extra draw.
 * Working if the complete unit bounds remain +/- .5, and the existing cloth
 * material reads as a bag with a flat foot and folded closure at close range.
 */
function createPackerSackGeometry(): THREE.BufferGeometry {
  const rings = [
    [-0.5, 0.38, 0.31],
    [-0.46, 0.44, 0.4],
    [-0.32, 0.485, 0.47],
    [-0.08, 0.5, 0.5],
    [0.14, 0.49, 0.48],
    [0.3, 0.46, 0.39],
    [0.4, 0.43, 0.2],
    [0.445, 0.415, 0.08],
    [0.47, 0.41, 0.045],
  ];
  const segments = 24,
    stride = segments + 1;
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  rings.forEach(([y, width, depth], row) => {
    for (let segment = 0; segment <= segments; segment++) {
      const angle = (segment / segments) * Math.PI * 2;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      // Two restrained vertical gusset folds, strongest through the full body.
      const fold =
        1 -
        0.065 *
          Math.exp(-(((Math.abs(c) - 0.82) / 0.12) ** 2)) *
          Math.sin((Math.PI * (y + 0.5)) / 0.97);
      positions.push(
        width * Math.sign(c) * Math.abs(c) ** 0.6,
        y,
        depth * Math.sign(s) * Math.abs(s) ** 0.6 * fold
      );
      uvs.push(segment / segments, y + 0.5);
      if (row < rings.length - 1 && segment < segments) {
        const a = row * stride + segment,
          b = a + stride;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  // Separate cap vertices keep a genuinely flat foot rather than rounding it
  // into the wall normals. Both caps are closed and wound outwards.
  for (const row of [0, rings.length - 1]) {
    const start = positions.length / 3,
      y = rings[row][0];
    positions.push(0, y, 0);
    uvs.push(0.5, 0.5);
    for (let segment = 0; segment <= segments; segment++) {
      const i = (row * stride + segment) * 3;
      positions.push(positions[i], positions[i + 1], positions[i + 2]);
      uvs.push(0.5 + positions[i], 0.5 + positions[i + 2]);
      if (segment < segments) {
        const a = start + segment + 1;
        indices.push(...(row === 0 ? [start, a, a + 1] : [start, a + 1, a]));
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  body.setIndex(indices);
  body.computeVertexNormals();
  const normals = body.getAttribute('normal'),
    seamNormal = new THREE.Vector3();
  for (let row = 0; row < rings.length; row++) {
    const a = row * stride,
      b = a + segments;
    seamNormal
      .fromBufferAttribute(normals, a)
      .add(new THREE.Vector3().fromBufferAttribute(normals, b))
      .normalize();
    normals.setXYZ(a, seamNormal.x, seamNormal.y, seamNormal.z);
    normals.setXYZ(b, seamNormal.x, seamNormal.y, seamNormal.z);
  }
  const seal = new THREE.CylinderGeometry(0.025, 0.025, 0.82, 8)
    .rotateZ(Math.PI / 2)
    .translate(0, 0.475, 0);
  const stitches = Array.from({ length: 8 }, (_, i) =>
    new THREE.BoxGeometry(0.035, 0.006, 0.008).translate(-0.28 + i * 0.08, 0.481, 0.024)
  );
  return finish([body, seal, ...stitches], 'packer-filled-cloth-sack');
}
export const PACKER_SACK_GEOMETRY = createPackerSackGeometry();
/** Representative ordinary bag, never an inventory or weight authority.
 * Its complete operating sweep stays beyond the base and before the unchanged
 * QC/packing posts. Working if people remain clear without moving their routes.
 */
export const PACKER_SACK_LAYOUT = {
  scale: [0.54, 0.84, 0.26] as const,
  centreY: 0.84 / 2 + 0.002,
  z: 2.32,
  travel: 0.24,
  guideX: 0.38,
  guidePosition: [0, 0.52, 2.44] as const,
  guideSize: [0.05, 1, 0.05] as const,
} as const;

/**
 * The fill station - spout, sack, bag guides and guards - is drawn at real size
 * and stays at real size when the cabinet is installed at
 * `PROCESS_MACHINE_INSTALL_SCALE.packer`. It moves back by this much so the
 * spout's root flange keeps the 32 mm stand-proud it had on the authored
 * cabinet: the authored flange sat on the sack-bay face (sz 0.845); installed,
 * the spout's 1.72-1.86 m travel lands on the full instrument face (sz 1.0).
 * Working if the flange is seated and the whole sack sweep stays clear of the
 * installed base and before the QC and packing posts.
 */
const PACKER_CABINET_HALF_DEPTH = 3.45 / 2;
export const PACKER_STATION_SHIFT_Z =
  PACKER_CABINET_HALF_DEPTH * PROCESS_MACHINE_INSTALL_SCALE.packer -
  0.845 * PACKER_CABINET_HALF_DEPTH;

/** Shared by initial layout and every moving frame, keeping the foot seated. */
export function getPackerSackPosition(
  origin: Vec3,
  cycle = 0,
  shiftZ = 0
): [number, number, number] {
  return [
    origin[0],
    origin[1] + PACKER_SACK_LAYOUT.centreY,
    origin[2] + shiftZ + PACKER_SACK_LAYOUT.z + cycle * PACKER_SACK_LAYOUT.travel,
  ];
}

/** Same approved raster as the mill signs, fitted onto actual cloth facets.
 * Working if installed aspect is 1536:379 and every triangle is supported within
 * 1.1mm, rather than a flat card hovering in front of the gusset.
 */
export const PACKER_SACK_PRINT_GEOMETRY = (() => {
  const [sx, sy] = PACKER_SACK_LAYOUT.scale;
  const width = 0.7;
  const material = new THREE.MeshBasicMaterial();
  const sack = new THREE.Mesh(PACKER_SACK_GEOMETRY, material);
  const plate = new DecalGeometry(
    sack,
    new THREE.Vector3(0, 0.1, 0.43),
    new THREE.Euler(),
    new THREE.Vector3(width, (width * sx * 379) / (sy * 1536), 0.3)
  );
  const p = plate.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setZ(i, p.getZ(i) + 0.004);
  }
  material.dispose();
  plate.computeBoundingBox();
  plate.computeBoundingSphere();
  plate.name = 'packer-fitted-millos-print';
  return plate;
})();

/** Formed outlet replaces the oversized soft block in the same shared draw.
 * Metre-authored flange meets the actual lower cabinet face. The open lip
 * stands above the sealed representative bag, then lifts as that bag leaves.
 * Working if the rim has a real aperture and every operating pose stays clear
 * of the unchanged observation posts and original housing/hopper/guards.
 */
export const PACKER_FILL_HEAD_GEOMETRY = (() => {
  const path = new THREE.CatmullRomCurve3(
    [
      [0, 1.72, 1.49],
      [0, 1.7, 1.82],
      [0, 1.4, 2.17],
      [0, 1.08, 2.3],
      [0, 0.94, 2.32],
    ].map((p) => new THREE.Vector3(...p))
  );
  const parts: THREE.BufferGeometry[] = [new THREE.TubeGeometry(path, 12, 0.07, 10, false)];
  cylinder(parts, [0, 1.72, 1.49], 0.15, 0.12, 'z', 16);
  for (const t of [0.23, 0.63]) {
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      path.getTangent(t).normalize()
    );
    parts.push(
      new THREE.TorusGeometry(0.073, 0.009, 4, 12)
        .applyQuaternion(rotation)
        .translate(...path.getPoint(t).toArray())
    );
  }
  parts.push(
    new THREE.LatheGeometry(
      [
        [0.071, 0],
        [0.098, 0],
        [0.1, 0.012],
        [0.1, 0.07],
        [0.071, 0.07],
        [0.071, 0],
      ].map((p) => new THREE.Vector2(...p)),
      12
    ).translate(0, 0.88, PACKER_SACK_LAYOUT.z)
  );
  return finish(parts, 'packer-formed-outlet-and-open-lip');
})();

/** Same layout and operating transform, driven only by the incumbent clock. */
export function getPackerHeadPosition(
  origin: Vec3,
  cycle = 0,
  shiftZ = 0
): [number, number, number] {
  return [origin[0], origin[1] + cycle * 0.14, origin[2] + shiftZ];
}
