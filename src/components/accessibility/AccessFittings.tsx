/**
 * ACCESS FITTINGS (D-058): what the plant and the village changed so disabled
 * colleagues and residents can use them on the same terms as everyone else.
 *
 * - The hall: a sit-stand quality bench and a table for the seated quality
 *   technician, a glazed quiet room, visual alarm devices (sounder and strobe)
 *   on the walls, and a visual alert lamp at the east roller mill's workpost.
 * - The town hall: a two-flight ramp to Approved Document M from the front
 *   landing down the east side, with handrails both sides and a flush foot
 *   landing; a level turning space on the door's axis, a threshold ramp to the
 *   door's rail and a push pad for its powered leaves (D-143); handrails,
 *   contrasting nosings and corduroy hazard paving on the front steps; an
 *   induction-loop sign by the door and a sign pointing to the ramp.
 * - The railway road's zebra: red blister paving on both dropped kerbs.
 * - The station car park: an accessible bay with a transfer zone.
 * - The hall's gables: a level personnel door beside each dock, its protected
 *   walk, exit signs and an assembly point (StepFreeExits.tsx).
 *
 * Positions and shapes are in accessibilityLayout.ts. Paint and solid matter
 * are lit (MeshStandardMaterial); the strobes, lamps and the pod's ceiling
 * light are light sources and stay unlit.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ACCESSIBLE_BAYS,
  HALL_VISUAL_ALARMS,
  QC_BENCH,
  QC_BREAK_TABLE,
  QUIET_ROOM,
  TOWN_HALL_ENTRANCE,
  TOWN_HALL_FRAME,
  TOWN_HALL_FRONT_STEPS,
  TOWN_HALL_LOOP_SIGN,
  TOWN_HALL_PORTICO,
  TOWN_HALL_RAMP,
  TOWN_HALL_RAMP_FINISH,
  TOWN_HALL_RAMP_KERBS,
  TOWN_HALL_RAMP_RAILS,
  TOWN_HALL_STEP_RAIL_END_Z,
  TOWN_HALL_STEP_TACTILE,
  WORKPOST_ALERT_LAMP,
  townHallFrontStepHeight,
  townHallRailPosts,
  townHallRampHeight,
  townHallStepNosing,
  townHallStepRailY,
} from '../../constants/accessibilityLayout';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { crossingTactilePads } from './accessGeometry';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useUIStore } from '../../stores/uiStore';
import { artOn } from '../../runtime/artSwitches';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SceneText } from '../shared/SceneText';
import { FLOUR_LAB_ON } from '../../constants/flourLab';
import { FlourLab } from '../facilities/FlourLab';
import { WORK_POSTS_ON } from '../../constants/workPosts';
import { WorkPosts } from '../work/WorkPosts';
import { withRoomGlow } from '../facilities/StaffFacilities';
import { ROOM_FINISH_ON } from '../../constants/quietRoomLayout';
import { createFurnishedQuietRoom } from './quietRoomCraft';
import { NearDetail } from '../infrastructure/NearDetail';
import { isAlarmSignalling, strobeOn } from './alarmSignal';
import { StepFreeExits } from './StepFreeExits';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { FrontEntrance } from '../entrance/FrontEntrance';
import { GateTree } from '../memory/GateTree';
import { quietRoomBookingSign } from '../../simulation/agreedAdjustments';
import {
  applyWorldSurface,
  type WorldSurfaceOverrides,
  type WorldSurfaceProfileName,
} from '../../utils/worldSurface';

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------

const lit = (
  name: string,
  color: string,
  roughness = 0.7,
  metalness = 0,
  profile?: WorldSurfaceProfileName,
  overrides?: WorldSurfaceOverrides,
  envMapIntensity?: number
) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name,
      color,
      roughness,
      metalness,
      ...(envMapIntensity !== undefined ? { envMapIntensity } : {}),
    }),
    profile ?? (metalness >= 0.55 ? 'metal' : roughness >= 0.8 ? 'masonry' : 'painted'),
    overrides
  );

const M = {
  benchTop: lit('qc-bench-top', '#d8d5ce', 0.52, 0, 'painted', { indoorBounce: 0.85 }),
  steel: lit('qc-bench-frame', '#3b4148', 0.32, 0.72, 'metal', { indoorBounce: 0.85 }, 1.08),
  instrument: lit('qc-instrument', '#eaeae6', 0.35, 0, 'painted', { indoorBounce: 0.85 }),
  tin: lit('qc-sample-tin', '#bcc2c8', 0.2, 0.86, 'metal', { indoorBounce: 0.85 }, 1.15),
  flour: lit('qc-flour', '#efe7d6', 0.95, 0, 'masonry', { lichen: 0, indoorBounce: 0.85 }),
  felt: lit('quiet-room-felt', '#3c5c5d', 0.92, 0, 'fabric', { indoorBounce: 0.85 }),
  frame: lit(
    'quiet-room-frame',
    artOn('finRooms') ? '#22362f' : '#2e3236',
    0.34,
    0.55,
    'metal',
    { indoorBounce: 0.85 },
    1.08
  ),
  upholstery: lit('quiet-room-chair', '#947356', 0.84, 0, 'fabric', { indoorBounce: 0.85 }),
  stone: lit('town-hall-ramp-stone', TOWN_HALL_RAMP_FINISH.landing, 0.8, 0, 'masonry', {
    lichen: 0,
    weatherWet: true,
  }),
  flight: lit('town-hall-ramp-flight', TOWN_HALL_RAMP_FINISH.flight, 0.82, 0, 'masonry', {
    lichen: 0,
    weatherWet: true,
  }),
  kerb: lit('town-hall-ramp-kerb', TOWN_HALL_RAMP_FINISH.kerb, 0.78, 0, 'masonry', {
    lichen: 0,
    weatherWet: true,
  }),
  rail: lit('town-hall-ramp-rail', '#26292c', 0.36, 0.6, 'metal', { weatherWet: true }, 1.08),
  tactile: lit('step-hazard-paving', '#d4c9a8', 0.78, 0, 'masonry', {
    lichen: 0,
    weatherWet: true,
  }),
  signBlue: lit('loop-sign-blue', '#1f4f9c', 0.42, 0, 'signage', { weatherWet: true }),
  signWhite: lit('loop-sign-white', '#f4f4f0', 0.42, 0, 'signage', { weatherWet: true }),
  alarmBase: lit('visual-alarm-base', '#b3201e', 0.42, 0, 'signage', { weatherWet: true }),
};
const glass = new THREE.MeshStandardMaterial({
  name: 'quiet-room-glass',
  color: '#cfe3e6',
  roughness: 0.06,
  metalness: 0.1,
  envMapIntensity: 1.35,
  transparent: true,
  // ART B19: 0.28 goes when B19 is on for good. There is something to see inside now.
  opacity: ROOM_FINISH_ON ? 0.15 : 0.28,
  depthWrite: false,
});
/**
 * Ground paint on the car park and the crossings: lit, overlay bias. It writes
 * depth: an opaque decal that does not is overdrawn by the asphalt or path
 * drawn after it (the first capture showed neither the bay nor the pads).
 */
const paint = (name: string, color: string) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name,
      color,
      roughness: 0.56,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
      polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
    }),
    'signage',
    { weatherWet: true }
  );
const BAY_YELLOW = paint('accessible-bay-yellow', '#e5b521');
const BAY_WHITE = paint('accessible-bay-white', '#f2f2ee');
const BLISTER_RED = paint('crossing-blister-red', '#9c3b38');
const BLISTER_DOME = lit('crossing-blister-dome', '#a3423e', 0.74, 0, 'masonry', {
  lichen: 0,
  weatherWet: true,
});

/** The walls' outer faces cast, so a low sun does not creep in past the inner ones (B19). */
if (ROOM_FINISH_ON) M.felt.shadowSide = THREE.FrontSide;

/** Light sources: the strobe lens lit and dark, its glow, the lamps. */
const LENS_DARK = new THREE.MeshStandardMaterial({
  name: 'visual-alarm-lens',
  color: '#e8e2da',
  roughness: 0.2,
  transparent: true,
  opacity: 0.75,
});
const LENS_FLASH = new THREE.MeshBasicMaterial({ name: 'visual-alarm-flash', color: '#ffffff' });
const LENS_GLOW = new THREE.MeshBasicMaterial({
  name: 'visual-alarm-glow',
  color: '#fff3ea',
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const LAMP_DARK = lit('alert-lamp-lens', '#7a2a1c', 0.3);
const LAMP_FLASH = new THREE.MeshBasicMaterial({ name: 'alert-lamp-flash', color: '#ff5a2a' });
/** The furnished quiet room's oak, brass, cloth and paper, in the light of its own lamps (B19). */
const POD_FITTINGS = withRoomGlow(
  new THREE.MeshStandardMaterial({
    name: 'quiet-room-fittings',
    vertexColors: true,
    roughness: 0.8,
  })
);
const POD_LIGHT = new THREE.MeshBasicMaterial({ name: 'quiet-room-light', color: '#fff1d6' });
const POD_FREE = new THREE.MeshBasicMaterial({ name: 'quiet-room-free', color: '#2fbf5b' });
const POD_IN_USE = new THREE.MeshBasicMaterial({ name: 'quiet-room-in-use', color: '#e0412f' });

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const rbox = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  radius = 0.008,
  segments = 2
) => {
  const g = new RoundedBoxGeometry(w, h, d, segments, radius).translate(x, y, z);
  return g.index ? g.toNonIndexed() : g;
};
const cylinder = (r: number, h: number, x: number, y: number, z: number, segments = 14) =>
  new THREE.CylinderGeometry(r, r, h, segments).translate(x, y, z).toNonIndexed();
const merge = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(flat)!;
  parts.forEach((part, index) => {
    if (flat[index] !== part) flat[index].dispose();
    part.dispose();
  });
  return merged;
};
/** A tube between two points. */
const rod = (a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, radius: number) => {
  const from = new THREE.Vector3(...a),
    to = new THREE.Vector3(...b);
  const geometry = new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 10);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize()
    )
  );
  geometry.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return geometry.toNonIndexed();
};

// ---------------------------------------------------------------------------
// The quality bench, its tea table and the quiet room
// ---------------------------------------------------------------------------

function createQcBench() {
  const { width, depth, topHeight } = QC_BENCH;
  const frame: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.16);
    // A lifting column: outer and inner stage, chamfered telescopic collar, foot, glides and top bearer.
    frame.push(
      rbox(0.09, topHeight - 0.32, 0.07, x, (topHeight - 0.32) / 2 + 0.04, 0.12, 0.008, 1)
    );
    frame.push(rbox(0.104, 0.026, 0.084, x, topHeight - 0.282, 0.12, 0.006, 1));
    frame.push(rbox(0.075, 0.3, 0.058, x, topHeight - 0.2, 0.12, 0.007, 1));
    frame.push(rbox(0.07, 0.036, depth - 0.05, x, 0.024, 0, 0.006, 1));
    for (const fz of [-(depth / 2 - 0.08), depth / 2 - 0.08]) {
      frame.push(cylinder(0.026, 0.012, x, 0.006, fz, 12));
    }
    frame.push(rbox(0.05, 0.03, depth - 0.1, x, topHeight - 0.04, 0, 0.005, 1));
  }
  // The cross-member sits at the back, so the knees and footplate pass under.
  frame.push(box(width - 0.4, 0.06, 0.05, 0, topHeight - 0.2, 0.3));
  // Height control paddle under the front right edge.
  frame.push(
    rbox(0.12, 0.03, 0.06, -width / 2 + 0.22, topHeight - 0.045, -depth / 2 + 0.06, 0.006, 1)
  );
  const top = rbox(width, 0.035, depth, 0, topHeight - 0.0175, 0, 0.006, 1);

  // Precision analytical balance (x = 0.45) and digital moisture analyzer (x = -0.5).
  const balanceConsole = new RoundedBoxGeometry(0.22, 0.04, 0.072, 1, 0.006)
    .rotateX(0.36)
    .translate(0.45, topHeight + 0.038, -0.095);
  const moistureReadout = new RoundedBoxGeometry(0.18, 0.038, 0.056, 1, 0.005)
    .rotateX(0.42)
    .translate(-0.5, topHeight + 0.05, -0.005);
  const instruments = merge([
    // Analytical balance chamfered housing, leveling feet, console, and draft-shield collar.
    rbox(0.26, 0.066, 0.28, 0.45, topHeight + 0.042, 0.06, 0.012, 2),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        cylinder(0.012, 0.01, 0.45 + sx * 0.1, topHeight + 0.005, 0.06 + sz * 0.11, 10)
      )
    ),
    balanceConsole,
    new THREE.CylinderGeometry(0.088, 0.094, 0.018, 24).translate(0.45, topHeight + 0.082, 0.06),
    // Moisture analyzer chamfered chassis, hinged heating hood, front lift tab, and sloped readout.
    rbox(0.23, 0.102, 0.22, -0.5, topHeight + 0.055, 0.12, 0.014, 2),
    rbox(0.21, 0.032, 0.17, -0.5, topHeight + 0.122, 0.135, 0.008, 2),
    rbox(0.072, 0.012, 0.022, -0.5, topHeight + 0.124, 0.042, 0.003, 1),
    moistureReadout,
  ]);

  // Stainless analytical pan, flanged laboratory test sieve stack with clamp posts, and lidded sample tins.
  const sieveFlanges = [0.006, 0.05, 0.095, 0.136].map((dy) =>
    new THREE.TorusGeometry(0.122, 0.0045, 6, 24)
      .rotateX(Math.PI / 2)
      .translate(0.02, topHeight + dy, 0.15)
  );
  const tins = merge([
    // Balance weighing platter and rolled rim.
    new THREE.CylinderGeometry(0.076, 0.072, 0.009, 24).translate(0.45, topHeight + 0.096, 0.06),
    new THREE.TorusGeometry(0.076, 0.0035, 6, 24)
      .rotateX(Math.PI / 2)
      .translate(0.45, topHeight + 0.1, 0.06),
    // 3-tier test sieve stack with rolled rims and side clamping rods.
    cylinder(0.118, 0.048, 0.02, topHeight + 0.026, 0.15, 24),
    cylinder(0.118, 0.044, 0.02, topHeight + 0.073, 0.15, 24),
    cylinder(0.118, 0.04, 0.02, topHeight + 0.116, 0.15, 24),
    ...sieveFlanges,
    ...[-1, 1].map((side) =>
      cylinder(0.0055, 0.155, 0.02 + side * 0.136, topHeight + 0.078, 0.15, 10)
    ),
    ...[-1, 1].map((side) =>
      cylinder(0.011, 0.014, 0.02 + side * 0.136, topHeight + 0.158, 0.15, 10)
    ),
    // Moisture analyzer calibration rotary dials.
    ...[-0.43, -0.465].map((dx) =>
      new THREE.CylinderGeometry(0.009, 0.009, 0.014, 12)
        .rotateX(Math.PI / 2)
        .translate(dx, topHeight + 0.06, 0.008)
    ),
    // Cylindrical flour sample tins with slip-fit rolled lids and pull-tabs.
    ...[-0.18, -0.08].flatMap((x) => [
      cylinder(0.034, 0.066, x, topHeight + 0.033, -0.2, 16),
      cylinder(0.037, 0.014, x, topHeight + 0.065, -0.2, 16),
      new THREE.TorusGeometry(0.037, 0.0025, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(x, topHeight + 0.071, -0.2),
    ]),
  ]);
  const flour = merge([cylinder(0.112, 0.008, 0.02, topHeight + 0.139, 0.15, 24)]);
  return { frame: merge(frame), top, instruments, tins, flour };
}

function createBreakTable() {
  const { radius, height } = QC_BREAK_TABLE;
  return {
    top: merge([
      cylinder(radius - 0.008, 0.03, 0, height - 0.015, 0, 32),
      new THREE.TorusGeometry(radius - 0.008, 0.015, 8, 32)
        .rotateX(Math.PI / 2)
        .translate(0, height - 0.015, 0),
    ]),
    base: merge([
      // Stepped weighted cast-iron base plate, collar ring, central column, and under-top spider flange.
      cylinder(0.27, 0.016, 0, 0.008, 0, 28),
      new THREE.CylinderGeometry(0.135, 0.24, 0.024, 24).translate(0, 0.028, 0),
      cylinder(0.056, 0.028, 0, 0.052, 0, 18),
      cylinder(0.036, height - 0.068, 0, (height - 0.068) / 2 + 0.038, 0, 18),
      box(0.42, 0.018, 0.05, 0, height - 0.04, 0),
      box(0.05, 0.018, 0.42, 0, height - 0.04, 0),
      // Cordless electric kettle power dock base resting on the table.
      cylinder(0.088, 0.016, 0.15, height + 0.008, 0.07, 20),
    ]),
    mug: merge([
      // Primary stoneware mug for the seated technician (front-left) and a second visitor mug.
      ...(
        [
          [-0.14, -0.17, 0],
          [0.18, -0.15, Math.PI * 0.65],
        ] as const
      ).flatMap(([mx, mz, yaw]) => [
        cylinder(0.038, 0.094, mx, height + 0.047, mz, 18),
        new THREE.TorusGeometry(0.038, 0.0035, 6, 18)
          .rotateX(Math.PI / 2)
          .translate(mx, height + 0.094, mz),
        new THREE.TorusGeometry(0.025, 0.0055, 8, 14, Math.PI)
          .rotateZ(-Math.PI / 2)
          .translate(0.038, 0.052, 0)
          .rotateY(yaw)
          .translate(mx, height, mz),
      ]),
      // Stoneware biscuit plate with rolled rim and three shortbread biscuits.
      new THREE.CylinderGeometry(0.102, 0.074, 0.014, 22).translate(-0.08, height + 0.007, 0.16),
      new THREE.TorusGeometry(0.102, 0.004, 6, 22)
        .rotateX(Math.PI / 2)
        .translate(-0.08, height + 0.014, 0.16),
      cylinder(0.026, 0.012, -0.11, height + 0.02, 0.15, 14),
      cylinder(0.026, 0.012, -0.055, height + 0.02, 0.18, 14),
      cylinder(0.026, 0.012, -0.075, height + 0.031, 0.155, 14),
    ]),
    kettle: merge([
      // Brushed stainless cordless tea kettle: tapered body, domed lid, finial knob, curved spout and handle.
      new THREE.CylinderGeometry(0.066, 0.082, 0.165, 20).translate(0.15, height + 0.098, 0.07),
      new THREE.CylinderGeometry(0.052, 0.066, 0.026, 18).translate(0.15, height + 0.193, 0.07),
      cylinder(0.016, 0.018, 0.15, height + 0.214, 0.07, 12),
      new THREE.TorusGeometry(0.048, 0.009, 7, 14, Math.PI)
        .rotateZ(-Math.PI / 2)
        .translate(0.224, height + 0.115, 0.07),
      box(0.055, 0.022, 0.024, 0, 0, 0)
        .rotateZ(-0.55)
        .translate(0.072, height + 0.162, 0.07),
    ]),
  };
}

/** The pod's acoustic felt walls and roof, framed glazing front, lounge chair and side table. */
/** ART B19: goes when B19 is on for good. */
function createQuietRoom() {
  const { width, depth, height, doorWidth, seatHeight } = QUIET_ROOM;
  const t = 0.07;
  const wallInset = 0.014;
  const wallT = t - wallInset;
  const hw = width / 2,
    hd = depth / 2;
  // Acoustic vertical baffle ribs lining the inner rear wall.
  const acousticRibs = Array.from({ length: 11 }, (_, i) => {
    const rx = -hw + 0.24 + (i * (width - 0.48)) / 10;
    return rbox(0.045, height - 0.34, 0.032, rx, height / 2, hd - t - 0.016, 0.008, 1);
  });
  // Modular acoustic wall panels proud of the inset felt backing inside each framed bay.
  const bayCentres = [-0.82, 0, 0.82] as const;
  const panelTiers = [
    [0.56, 0.84],
    [1.74, 1.24],
  ] as const;
  const exteriorPanels = [
    ...bayCentres.flatMap((cx) =>
      panelTiers.map(([cy, ph]) => rbox(0.72, ph, 0.008, cx, cy, hd - wallInset + 0.004, 0.004, 1))
    ),
    ...[-1, 1].flatMap((s) =>
      bayCentres.flatMap((cz) =>
        panelTiers.map(([cy, ph]) =>
          rbox(0.008, ph, 0.72, s * (hw - wallInset + 0.004), cy, cz, 0.004, 1)
        )
      )
    ),
  ];
  const felt = merge([
    // Inset opaque felt walls and recessed roof cassette deck (strictly inside 2.6 x 2.6 x 2.5 m).
    box(
      width - 2 * wallInset,
      height - 0.02,
      wallT,
      0,
      (height - 0.02) / 2,
      hd - wallInset - wallT / 2
    ),
    box(wallT, height - 0.02, depth - t, -hw + wallInset + wallT / 2, (height - 0.02) / 2, -t / 2),
    box(wallT, height - 0.02, depth - t, hw - wallInset - wallT / 2, (height - 0.02) / 2, -t / 2),
    box(width - 0.08, t - 0.022, depth - 0.08, 0, height - 0.022 - (t - 0.022) / 2, 0),
    ...acousticRibs,
    ...exteriorPanels,
  ]);
  const side = (width - doorWidth) / 2;
  const mullionOffsets = [-0.41, 0.41] as const;
  const roofLouvres = Array.from({ length: 6 }, (_, i) => {
    const lz = -0.05 + i * 0.08;
    return box(0.62, 0.012, 0.032, 0, height - 0.006, lz);
  });
  const frame = merge([
    // Front glazed doorway framing (-Z face).
    box(width, 0.06, 0.06, 0, height - t - 0.03, -hd + 0.03),
    box(width, 0.04, 0.06, 0, 0.02, -hd + 0.03),
    ...[-hw + 0.03, -doorWidth / 2 - 0.03, doorWidth / 2 + 0.03, hw - 0.03].map((x) =>
      box(0.06, height - t, 0.06, x, (height - t) / 2, -hd + 0.03)
    ),
    box(doorWidth + 0.12, 0.06, 0.06, 0, 2.1, -hd + 0.03),
    // Perimeter base kick plinth on +Z, -X, and +X walls (clears -Z front sill).
    box(width, 0.09, 0.026, 0, 0.045, hd - 0.013),
    ...[-1, 1].map((s) => box(0.026, 0.09, depth - 0.086, s * (hw - 0.013), 0.045, 0.017)),
    // Perimeter top roof fascia collar (sits above -Z header and QUIET ROOM sign).
    rbox(width, 0.09, 0.045, 0, height - 0.045, hd - 0.0225, 0.008, 1),
    rbox(width, 0.07, 0.045, 0, height - 0.035, -hd + 0.0225, 0.008, 1),
    ...[-1, 1].map((s) =>
      rbox(0.045, 0.09, depth - 0.09, s * (hw - 0.0225), height - 0.045, 0, 0.008, 1)
    ),
    // Chamfered rear corner stiles (+Z/-X and +Z/+X) between plinth and fascia.
    ...[-1, 1].map((sx) =>
      rbox(0.055, height - 0.18, 0.055, sx * (hw - 0.0275), height / 2, hd - 0.0275, 0.008, 1)
    ),
    // Modular vertical mullions and mid-rails across +Z, -X, and +X exterior walls.
    ...mullionOffsets.map((mx) => box(0.036, height - 0.18, 0.022, mx, height / 2, hd - 0.011)),
    ...[-1, 1].flatMap((s) =>
      mullionOffsets.map((mz) => box(0.022, height - 0.18, 0.036, s * (hw - 0.011), height / 2, mz))
    ),
    box(width - 0.11, 0.05, 0.024, 0, 1.045, hd - 0.012),
    ...[-1, 1].map((s) => box(0.024, 0.05, depth - 0.115, s * (hw - 0.012), 1.045, 0.0025)),
    // Roof cassette seam battens and flush silent-ventilation louvre plenum.
    ...[-0.45, 0.45].map((rx) => box(0.03, 0.012, depth - 0.24, rx, height - 0.016, 0)),
    rbox(0.76, 0.018, 0.56, 0, height - 0.013, 0.15, 0.005, 1),
    ...roofLouvres,
    // Compact side table inside the pod beside the lounge armchair (clear of chair & door).
    cylinder(0.22, 0.024, 0.62, 0.54, 0.34, 20),
    cylinder(0.024, 0.52, 0.62, 0.26, 0.34, 12),
    cylinder(0.15, 0.018, 0.62, 0.009, 0.34, 18),
  ]);
  const panes = merge(
    [-1, 1].map((s) =>
      box(
        side - 0.06,
        height - t - 0.1,
        0.012,
        s * (doorWidth / 2 + side / 2),
        (height - t) / 2,
        -hd + 0.03
      )
    )
  );
  const door = box(doorWidth - 0.04, 2.06, 0.03, 0, 1.06, 0);
  // Contoured lounge armchair: plump cushion, reclined winged lumbar backrest, rolled arms, tapered legs.
  const backCushion = new RoundedBoxGeometry(0.66, 0.54, 0.15, 2, 0.048)
    .rotateX(-0.14)
    .translate(0, seatHeight + 0.23, 0.26);
  const headrest = new RoundedBoxGeometry(0.56, 0.14, 0.11, 2, 0.04)
    .rotateX(-0.14)
    .translate(0, seatHeight + 0.48, 0.22);
  const chair = merge([
    // Deep contoured seat cushion (exact top at seatHeight) + upholstered base rail.
    rbox(0.68, 0.15, 0.6, 0, seatHeight - 0.075, 0.01, 0.045, 2),
    rbox(0.74, 0.12, 0.64, 0, seatHeight - 0.19, 0.03, 0.025, 2),
    backCushion,
    headrest,
    // Rolled padded side armrests.
    ...[-1, 1].flatMap((s) => [
      rbox(0.11, 0.28, 0.62, s * 0.355, seatHeight + 0.02, 0.04, 0.036, 2),
      new THREE.CylinderGeometry(0.062, 0.062, 0.58, 12)
        .rotateX(Math.PI / 2)
        .translate(s * 0.355, seatHeight + 0.145, 0.04),
    ]),
    // Four slightly splayed tapered timber legs.
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        new THREE.CylinderGeometry(0.026, 0.018, seatHeight - 0.21, 10)
          .rotateZ(sx * 0.08)
          .rotateX(-sz * 0.08)
          .translate(sx * 0.3, (seatHeight - 0.21) / 2, 0.03 + sz * 0.24)
      )
    ),
  ]);
  const light = box(0.9, 0.02, 0.9, 0, height - t - 0.011, 0.3);
  const signal = rbox(0.075, 0.075, 0.024, doorWidth / 2 + 0.16, 2.25, -hd - 0.008, 0.008, 1);
  return { felt, frame, panes, door, chair, light, signal };
}

/** ART B18: the bench and the tea table on the open floor go when B18 is on for good. */
function OpenFloorBench() {
  const bench = useMemo(createQcBench, []);
  const table = useMemo(createBreakTable, []);
  useEffect(
    () => () => {
      for (const geometry of [...Object.values(bench), ...Object.values(table)]) geometry.dispose();
    },
    [bench, table]
  );
  const [bx, , bz] = QC_BENCH.centre;
  const [tx, , tz] = QC_BREAK_TABLE.centre;
  return (
    <>
      <group name="qc-sit-stand-bench" position={[bx, 0, bz]}>
        <mesh geometry={bench.frame} material={M.steel} castShadow receiveShadow />
        <mesh geometry={bench.top} material={M.benchTop} castShadow receiveShadow />
        <mesh geometry={bench.instruments} material={M.instrument} />
        <mesh geometry={bench.tins} material={M.tin} />
        <mesh geometry={bench.flour} material={M.flour} />
      </group>
      <group name="qc-tea-table" position={[tx, 0, tz]}>
        <mesh geometry={table.top} material={M.benchTop} castShadow receiveShadow />
        <mesh geometry={table.base} material={M.steel} castShadow />
        <mesh geometry={table.mug} material={M.instrument} />
        <mesh geometry={table.kettle} material={M.tin} />
      </group>
    </>
  );
}

const _occupant = new THREE.Vector3();

function HallFittings() {
  const pod = useMemo(() => (ROOM_FINISH_ON ? createFurnishedQuietRoom() : createQuietRoom()), []);
  useEffect(
    () => () => {
      for (const geometry of Object.values(pod)) geometry.dispose();
    },
    [pod]
  );
  const door = useRef<THREE.Mesh>(null);
  const signal = useRef<THREE.Mesh>(null);
  const occupant = useRef<THREE.Object3D | null>(null);
  const lookup = useRef(0);
  const doorOpen = useRef(0);
  // The door slides aside as its user comes to it and closes behind them; the
  // lamp above it shows the room in use while they are inside.
  useFrame(({ scene, camera }, delta) => {
    // Look the room's user up rarely: a missed lookup walks the whole scene.
    if (!occupant.current?.parent && lookup.current-- <= 0) {
      lookup.current = 120;
      occupant.current = scene.getObjectByName('mill-packing-quiet') ?? null;
    }
    const person = occupant.current;
    let target = 0,
      inside = false;
    if (person?.visible) {
      person.getWorldPosition(_occupant);
      const dx = _occupant.x - QUIET_ROOM.centre[0],
        dz = _occupant.z - QUIET_ROOM.centre[2];
      inside =
        Math.abs(dx) < QUIET_ROOM.width / 2 - 0.1 && Math.abs(dz) < QUIET_ROOM.depth / 2 - 0.1;
      const doorZ = QUIET_ROOM.centre[2] - QUIET_ROOM.depth / 2;
      const nearDoor = Math.abs(dx) < 1.2 && Math.abs(_occupant.z - doorZ) < 1.6;
      const seated = person.userData.seated === true;
      target = nearDoor && !seated ? 1 : 0;
    }
    // The room's walls stop a visitor on foot (A24), so its door opens to them too.
    if (artOn('A24') && useUIStore.getState().fpsMode) {
      const { x, y, z } = camera.position;
      const doorZ = QUIET_ROOM.centre[2] - QUIET_ROOM.depth / 2;
      if (y < 3 && Math.abs(x - QUIET_ROOM.doorX) < 1.2 && Math.abs(z - doorZ) < 1.8) target = 1;
    }
    if (signal.current) {
      const nextMat = inside ? POD_IN_USE : POD_FREE;
      if (signal.current.material !== nextMat) signal.current.material = nextMat;
    }
    if (Math.abs(target - doorOpen.current) <= 1e-4) {
      if (doorOpen.current !== target) {
        doorOpen.current = target;
        if (door.current) door.current.position.x = QUIET_ROOM.doorWidth * 0.98 * target;
      }
      return;
    }
    doorOpen.current = THREE.MathUtils.damp(doorOpen.current, target, 5, Math.min(0.1, delta));
    if (door.current) door.current.position.x = QUIET_ROOM.doorWidth * 0.98 * doorOpen.current;
  });
  const [px, , pz] = QUIET_ROOM.centre;
  return (
    <group name="hall-access-fittings">
      {FLOUR_LAB_ON ? <FlourLab /> : <OpenFloorBench />}
      {WORK_POSTS_ON && <WorkPosts />}
      <group name="quiet-room" position={[px, 0, pz]}>
        <mesh geometry={pod.felt} material={M.felt} castShadow receiveShadow />
        <mesh geometry={pod.frame} material={M.frame} castShadow />
        <mesh geometry={pod.panes} material={glass} />
        <group position={[0, 0, -QUIET_ROOM.depth / 2 + 0.07]}>
          <mesh ref={door} geometry={pod.door} material={glass} />
        </group>
        {'fittings' in pod ? (
          <>
            <mesh geometry={pod.fittings} material={POD_FITTINGS} receiveShadow />
            <NearDetail
              name="quiet-room-small-things"
              geometry={pod.small}
              material={POD_FITTINGS}
              within={14}
            />
          </>
        ) : (
          <mesh geometry={pod.chair} material={M.upholstery} position={[0, 0, 0.55]} />
        )}
        <mesh geometry={pod.light} material={POD_LIGHT} />
        <mesh ref={signal} geometry={pod.signal} material={POD_FREE} />
        <SceneText
          surface="painted"
          position={[0, 2.32, -QUIET_ROOM.depth / 2 - 0.012]}
          rotation={[0, Math.PI, 0]}
          fontSize={0.13}
          color="#f1efe9"
          anchorX="center"
          anchorY="middle"
        >
          QUIET ROOM
        </SceneText>
        {/* The room's own bookings, from the register: its schedule, not a person's. */}
        <SceneText
          surface="painted"
          position={[0, 2.17, -QUIET_ROOM.depth / 2 - 0.012]}
          rotation={[0, Math.PI, 0]}
          fontSize={0.06}
          color="#f1efe9"
          anchorX="center"
          anchorY="middle"
        >
          {quietRoomBookingSign()}
        </SceneText>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Visual alarm devices and the workpost alert lamp
// ---------------------------------------------------------------------------

function createAlarmDevice() {
  const base = merge([
    // Flanged wall mounting backplate, chamfered sounder drum, and front lens bezel collar.
    new THREE.CylinderGeometry(0.095, 0.098, 0.016, 22).rotateX(Math.PI / 2).translate(0, 0, 0.008),
    new THREE.CylinderGeometry(0.076, 0.086, 0.062, 22).rotateX(Math.PI / 2).translate(0, 0, 0.042),
    new THREE.TorusGeometry(0.062, 0.009, 8, 22).translate(0, 0, 0.074),
  ]);
  const lens = merge([
    new THREE.SphereGeometry(0.056, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 0.072),
    new THREE.TorusGeometry(0.054, 0.0045, 6, 20).translate(0, 0, 0.088),
  ]);
  const glow = new THREE.SphereGeometry(0.16, 12, 8).translate(0, 0, 0.1);
  return { base, lens, glow };
}

/**
 * The same device on an arm, `reach` metres off a glazing bar (art report A15): a
 * clamp on the bar, the arm, a back box, and its red conduit down the bar to the sill.
 */
export function createAlarmOnArm(reach: number, device: THREE.BufferGeometry) {
  const wall = -reach;
  const foot = -1.84;
  return merge([
    device.clone(),
    box(0.13, 0.24, 0.02, 0, 0, wall + 0.01),
    ...[-0.08, 0.08].map((y) =>
      new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6)
        .rotateX(Math.PI / 2)
        .translate(0.042, y, wall + 0.026)
    ),
    box(0.042, 0.042, reach - 0.05, 0, 0, -reach / 2 - 0.015),
    // A gusset under the arm, and the round back box the sounder screws to.
    new THREE.CylinderGeometry(0.012, 0.012, 0.15, 6)
      .rotateX(Math.PI / 4)
      .translate(0, -0.055, wall + 0.075),
    new THREE.CylinderGeometry(0.082, 0.082, 0.045, 22)
      .rotateX(Math.PI / 2)
      .translate(0, 0, -0.0225),
    cylinder(0.012, -0.12 - foot, 0, (foot - 0.12) / 2, wall + 0.016, 8),
    ...[-0.4, -0.95, -1.5].map((y) => box(0.062, 0.022, 0.034, 0, y, wall + 0.017)),
  ]);
}

function createAlertLamp() {
  const { height } = WORKPOST_ALERT_LAMP;
  return {
    post: merge([
      cylinder(0.03, height - 0.14, 0, (height - 0.14) / 2, 0, 16),
      // Bolted floor base plate with four anchor bosses and tapered column collar.
      cylinder(0.145, 0.026, 0, 0.013, 0, 24),
      new THREE.CylinderGeometry(0.042, 0.065, 0.055, 16).translate(0, 0.05, 0),
      ...[0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        return cylinder(0.012, 0.016, Math.cos(a) * 0.105, 0.03, Math.sin(a) * 0.105, 8);
      }),
      // Flared lamp head cup beneath the beacon and protective top crown cap.
      new THREE.CylinderGeometry(0.082, 0.042, 0.045, 20).translate(0, height - 0.145, 0),
      cylinder(0.076, 0.016, 0, height + 0.016, 0, 20),
    ]),
    lens: merge([
      cylinder(0.07, 0.14, 0, height - 0.06, 0, 20),
      new THREE.TorusGeometry(0.071, 0.0045, 6, 20)
        .rotateX(Math.PI / 2)
        .translate(0, height - 0.09, 0),
      new THREE.TorusGeometry(0.071, 0.0045, 6, 20)
        .rotateX(Math.PI / 2)
        .translate(0, height - 0.03, 0),
    ]),
    glow: new THREE.SphereGeometry(0.22, 12, 8).translate(0, height - 0.06, 0),
  };
}

function VisualAlarms() {
  const reducedMotion = useReducedMotion();
  const device = useMemo(createAlarmDevice, []);
  const lamp = useMemo(createAlertLamp, []);
  // A15: every arm is as long as the next, so one shape serves them all.
  const onArm = useMemo(() => {
    const reach = HALL_VISUAL_ALARMS.find(({ arm }) => arm)?.arm;
    return reach ? createAlarmOnArm(reach, device.base) : null;
  }, [device]);
  useEffect(
    () => () => {
      for (const geometry of [...Object.values(device), ...Object.values(lamp)]) geometry.dispose();
      onArm?.dispose();
    },
    [device, lamp, onArm]
  );
  const lenses = useRef<Array<THREE.Mesh | null>>([]);
  const glows = useRef<Array<THREE.Mesh | null>>([]);
  const lastFlashRef = useRef<boolean | null>(null);
  // All devices flash together, as synchronised strobes must.
  useFrame(({ clock }) => {
    const flash = isAlarmSignalling() && strobeOn(clock.elapsedTime, reducedMotion);
    if (flash === lastFlashRef.current) return;
    lastFlashRef.current = flash;
    const lamp = lenses.current.length - 1;
    for (let index = 0; index < lenses.current.length; index++) {
      const lens = lenses.current[index];
      // The workpost lamp is last; it flashes amber-red, the wall devices white.
      if (lens)
        lens.material =
          index === lamp ? (flash ? LAMP_FLASH : LAMP_DARK) : flash ? LENS_FLASH : LENS_DARK;
    }
    for (const glow of glows.current) if (glow) glow.visible = flash;
  });
  const [lx, ly, lz] = WORKPOST_ALERT_LAMP.position;
  const count = HALL_VISUAL_ALARMS.length;
  return (
    <group name="hall-visual-alarms">
      {HALL_VISUAL_ALARMS.map(({ position, facing, arm }, index) => (
        <group key={index} position={position} rotation={[0, facing, 0]}>
          <mesh geometry={(arm && onArm) || device.base} material={M.alarmBase} />
          <mesh
            ref={(node) => {
              lenses.current[index] = node;
            }}
            geometry={device.lens}
            material={LENS_DARK}
          />
          <mesh
            ref={(node) => {
              glows.current[index] = node;
            }}
            geometry={device.glow}
            material={LENS_GLOW}
            visible={false}
          />
        </group>
      ))}
      <group name="workpost-alert-lamp" position={[lx, ly, lz]}>
        <mesh geometry={lamp.post} material={M.steel} castShadow />
        <mesh
          ref={(node) => {
            lenses.current[count] = node;
          }}
          geometry={lamp.lens}
          material={LAMP_DARK}
        />
        <mesh
          ref={(node) => {
            glows.current[count] = node;
          }}
          geometry={lamp.glow}
          material={LENS_GLOW}
          visible={false}
        />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// The town hall ramp, step paving and loop sign
// ---------------------------------------------------------------------------

/** The village paving's height: the ramp's solids stand on it, not 2 cm above it. */
const GROUND = EXTERIOR_LAYERS.ground;

/**
 * A solid under a side profile in (z, y), extruded across x in [minX, maxX].
 * The profile runs from `fromZ` to `toZ` along `top(z)`, through every z in
 * `breaks` between them, and closes on the paving.
 */
function sideSolid(
  minX: number,
  maxX: number,
  fromZ: number,
  toZ: number,
  breaks: readonly number[],
  top: (z: number) => number
) {
  const zs = [fromZ, ...breaks.filter((z) => z < fromZ && z > toZ), toZ];
  const profile = new THREE.Shape();
  profile.moveTo(fromZ, GROUND);
  for (const z of zs) profile.lineTo(z, top(z));
  profile.lineTo(toZ, GROUND);
  profile.closePath();
  const solid = new THREE.ExtrudeGeometry(profile, { depth: maxX - minX, bevelEnabled: false });
  // Shape x -> world z, extrusion -> world -x.
  solid.rotateY(-Math.PI / 2).translate(maxX, 0, 0);
  return solid;
}

/** Flat-shaded triangles of a convex solid, each turned to face away from its centre. */
function convexSolid(triangles: readonly (readonly THREE.Vector3Tuple[])[]) {
  const centre = new THREE.Vector3();
  let count = 0;
  for (const t of triangles)
    for (const p of t) {
      centre.add(new THREE.Vector3(...p));
      count++;
    }
  centre.divideScalar(Math.max(1, count));
  const positions: number[] = [];
  const uvs: number[] = [];
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (const [p0, p1, p2] of triangles) {
    a.set(...p0);
    b.set(...p1);
    c.set(...p2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const out = a.clone().add(b).add(c).divideScalar(3).sub(centre).dot(n) >= 0;
    for (const p of [p0, out ? p1 : p2, out ? p2 : p1]) {
      positions.push(...p);
      // Plan metres, like the extruded parts it merges with.
      uvs.push(p[0], p[2]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The foot landing (TOWN_HALL_RAMP.footLanding): level with the flight's toe
 * where it meets it, falling to 2 mm above the paving at its far end, its two
 * sides chamfered at 45 degrees down to the paving.
 */
function createFootLanding() {
  const r = TOWN_HALL_RAMP;
  const f = r.footLanding;
  const x0 = r.minX,
    x1 = r.clearMaxX + r.kerb.width;
  const cn = 0 - GROUND,
    cf = f.endY - GROUND;
  const b: THREE.Vector3Tuple[] = [
    [x0, GROUND, f.fromZ],
    [x1, GROUND, f.fromZ],
    [x1, GROUND, f.toZ],
    [x0, GROUND, f.toZ],
  ];
  const t: THREE.Vector3Tuple[] = [
    [x0 + cn, 0, f.fromZ],
    [x1 - cn, 0, f.fromZ],
    [x1 - cf, f.endY, f.toZ],
    [x0 + cf, f.endY, f.toZ],
  ];
  const tris: THREE.Vector3Tuple[][] = [
    [t[0], t[1], t[2]],
    [t[0], t[2], t[3]],
  ];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tris.push([b[i], b[j], t[j]], [b[i], t[j], t[i]]);
  }
  return convexSolid(tris);
}

/**
 * The threshold ramp (TOWN_HALL_ENTRANCE.threshold): from the landing up at
 * 1:12 to the top of the door's threshold rail, hipped down at both sides at
 * the same pitch, so its height is townHallThresholdHeight's.
 */
function createThresholdRamp() {
  const { door, threshold: t } = TOWN_HALL_ENTRANCE;
  const y0 = TOWN_HALL_RAMP.landingY,
    yt = door.thresholdTop;
  const zf = door.faceZ,
    ze = door.faceZ + t.run;
  const xll = t.minX - t.run,
    xrr = t.maxX + t.run;
  const tl: THREE.Vector3Tuple = [t.minX, yt, zf],
    tr: THREE.Vector3Tuple = [t.maxX, yt, zf];
  const bl: THREE.Vector3Tuple = [t.minX, y0, ze],
    br: THREE.Vector3Tuple = [t.maxX, y0, ze];
  const ll: THREE.Vector3Tuple = [xll, y0, zf],
    rr: THREE.Vector3Tuple = [xrr, y0, zf];
  const cl: THREE.Vector3Tuple = [xll, y0, ze],
    cr: THREE.Vector3Tuple = [xrr, y0, ze];
  return convexSolid([
    [tl, tr, br],
    [tl, br, bl],
    [ll, tl, cl],
    [tl, bl, cl],
    [rr, tr, cr],
    [tr, br, cr],
    [ll, tl, tr],
    [ll, tr, rr],
  ]);
}

/**
 * Contrasting nosings on the front steps beside the apron (TOWN_HALL_FRONT_STEPS):
 * a strip on each nosing's tread and down its riser, 3 mm proud. The landing's
 * nosing stops at the west column's base.
 */
function createStepNosings() {
  const s = TOWN_HALL_FRONT_STEPS;
  const n = s.nosing;
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < s.risers; k++) {
    const [z, y] = townHallStepNosing(k);
    const maxX =
      k === 0 ? TOWN_HALL_PORTICO.columnX - TOWN_HALL_PORTICO.columnRadius : s.halfWidth(k) - 0.005;
    const w = maxX - s.minX,
      cx = (maxX + s.minX) / 2;
    parts.push(
      box(
        w,
        n.proud + 0.001,
        n.tread + n.proud,
        cx,
        y + (n.proud - 0.001) / 2,
        z - (n.tread - n.proud) / 2
      )
    );
    parts.push(box(w, n.riser, n.proud + 0.001, cx, y - n.riser / 2, z + (n.proud - 0.001) / 2));
  }
  return parts;
}

/** The surface under a point of the front steps' handrails: a tread, the landing or the paving. */
function stepRailFoot(x: number, z: number) {
  if (z <= TOWN_HALL_FRONT_STEPS.topNosingZ) return TOWN_HALL_RAMP.landingY;
  return townHallFrontStepHeight(x, z) ?? GROUND;
}

/**
 * The town hall ramp as three surfaces that contrast (TOWN_HALL_RAMP_FINISH):
 * the level landings (head landing and apron as one slab, and the mid
 * landing), the two flights, and the kerbs on every open side. Each surface
 * stops at the kerb's inner face, so no two faces share a plane. Exported for
 * the Approved Document M tests, which raycast it.
 */
export function createTownHallRamp() {
  const r = TOWN_HALL_RAMP;
  const [f1, f2] = r.flights;
  const w = r.kerb.width;
  const breaks = [f1.fromZ, f1.toZ, f2.fromZ, f2.toZ];
  const surfaceAt = (x: number, z: number) => townHallRampHeight(x, z) ?? 0;
  // The flights, between the outer kerb and the wall (or the inner kerb), and
  // the front steps' dark nosings in the same granite.
  const flights = merge([
    ...r.flights.map((f) =>
      sideSolid(r.clearMinX, r.maxX, f.fromZ, f.toZ, [], (z) =>
        surfaceAt((r.clearMinX + r.clearMaxX) / 2, z)
      )
    ),
    ...createStepNosings(),
  ]);
  // The head landing and the apron in front of the east column as one slab
  // (their union outline in plan; shape y is -z), and the mid landing.
  const outline = new THREE.Shape();
  const top = r.top.maxZ - w,
    apronFront = r.apron.maxZ - w,
    jog = r.apron.minX + w,
    edge = r.apron.maxX - w;
  outline.moveTo(r.clearMinX, -r.top.minZ);
  for (const [x, z] of [
    [r.top.maxX, r.top.minZ],
    [r.top.maxX, r.apron.minZ],
    [edge, r.apron.minZ],
    [edge, apronFront],
    [jog, apronFront],
    [jog, top],
    [r.clearMinX, top],
  ])
    outline.lineTo(x, -z);
  outline.closePath();
  const slab = new THREE.ExtrudeGeometry(outline, {
    depth: r.landingY - GROUND,
    bevelEnabled: false,
  });
  slab.rotateX(-Math.PI / 2).translate(0, GROUND, 0);
  const mid = r.midLanding;
  // The foot landing and the door's threshold ramp are landing stone too.
  const landings = merge([
    slab,
    box(
      r.maxX - r.clearMinX,
      mid.y - GROUND,
      mid.fromZ - mid.toZ,
      (r.maxX + r.clearMinX) / 2,
      (mid.y + GROUND) / 2,
      (mid.fromZ + mid.toZ) / 2
    ),
    createFootLanding(),
    createThresholdRamp(),
  ]);
  // Kerbs: the side ones follow the surface beside them, the rest are level.
  const kerbs = merge(
    TOWN_HALL_RAMP_KERBS.map((k) =>
      k.minZ < r.top.minZ
        ? sideSolid(k.minX, k.maxX, k.maxZ, k.minZ, breaks, (z) => surfaceAt(r.clearMinX, z) + w)
        : box(
            k.maxX - k.minX,
            r.landingY + r.kerb.height - GROUND,
            k.maxZ - k.minZ,
            (k.minX + k.maxX) / 2,
            (r.landingY + r.kerb.height + GROUND) / 2,
            (k.minZ + k.maxZ) / 2
          )
    )
  );

  // Handrails 0.9 m and 0.6 m above the surface along every rail line
  // (TOWN_HALL_RAMP_RAILS, which the walker also stops at): pieces break where
  // the pitch changes, joined with spherical knuckle elbows; every post seats
  // in a circular bolted base escutcheon and ends close with vertical returns.
  const rails: THREE.BufferGeometry[] = [];
  const posts = new Set<string>();
  const knuckle = (x: number, y: number, z: number, rad: number) =>
    new THREE.SphereGeometry(rad, 8, 6).translate(x, y, z).toNonIndexed();
  for (const { from, to } of TOWN_HALL_RAMP_RAILS) {
    const cuts = [0, 1];
    if (from[0] === to[0])
      for (const z of breaks) {
        const t = (z - from[1]) / (to[1] - from[1]);
        if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t);
      }
    cuts.sort((a, b) => a - b);
    const at = (t: number): [number, number] => [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
    ];
    for (let i = 1; i < cuts.length; i++) {
      const [x0, z0] = at(cuts[i - 1]),
        [x1, z1] = at(cuts[i]);
      const y0 = surfaceAt(x0, z0),
        y1 = surfaceAt(x1, z1);
      for (const h of [r.railHeight, 0.6]) {
        rails.push(rod([x0, y0 + h, z0], [x1, y1 + h, z1], r.railRadius));
        if (i > 1) rails.push(knuckle(x0, y0 + h, z0, r.railRadius * 1.12));
      }
    }
    // The full-height post closes both rails. Share it at joined lengths.
    for (const [x, z] of townHallRailPosts({ from, to })) {
      const key = `${Math.fround(x)},${Math.fround(z)}`;
      if (posts.has(key)) continue;
      posts.add(key);
      const y = surfaceAt(x, z);
      // Circular cast-iron base flange + tapered collar + post + upper rail tee knuckle.
      rails.push(cylinder(0.048, 0.014, x, y + 0.007, z, 12));
      rails.push(
        new THREE.CylinderGeometry(0.025, 0.036, 0.024, 10)
          .translate(x, y + 0.024, z)
          .toNonIndexed()
      );
      rails.push(rod([x, y, z], [x, y + r.railHeight, z], 0.02));
      rails.push(knuckle(x, y + r.railHeight, z, r.railRadius * 1.16));
      rails.push(knuckle(x, y + 0.6, z, r.railRadius * 1.12));
    }
  }

  // The front steps' handrails (TOWN_HALL_FRONT_STEPS): 0.9 m over the pitch
  // line, level on the landing and past the pitch line's foot. The left one is
  // bracketed off the apron edge guard's posts; each has a post at either end.
  const s = TOWN_HALL_FRONT_STEPS;
  const pitchFootZ = TOWN_HALL_STEP_RAIL_END_Z - s.railExtension;
  const guard = TOWN_HALL_RAMP_RAILS[TOWN_HALL_RAMP_RAILS.length - 1];
  for (const [index, rail] of s.rails.entries()) {
    const zs = [rail.fromZ, s.topNosingZ, pitchFootZ, TOWN_HALL_STEP_RAIL_END_Z].filter(
      (z, i, all) => z >= rail.fromZ && (i === 0 || z > all[i - 1])
    );
    for (let i = 1; i < zs.length; i++) {
      const a: THREE.Vector3Tuple = [rail.x, townHallStepRailY(zs[i - 1]), zs[i - 1]],
        b: THREE.Vector3Tuple = [rail.x, townHallStepRailY(zs[i]), zs[i]];
      rails.push(rod(a, b, s.railRadius), knuckle(...b, s.railRadius * 1.12));
    }
    const ends = [rail.fromZ, TOWN_HALL_STEP_RAIL_END_Z];
    const length = ends[1] - ends[0];
    const mids =
      index === 0
        ? []
        : Array.from(
            { length: Math.max(0, Math.round(length / 1.2) - 1) },
            (_, i) => ends[0] + (length * (i + 1)) / Math.round(length / 1.2)
          );
    for (const z of [...ends, ...mids]) {
      const y = townHallStepRailY(z);
      const foot = stepRailFoot(rail.x, z);
      rails.push(cylinder(0.04, 0.012, rail.x, foot + 0.006, z, 12));
      rails.push(rod([rail.x, foot, z], [rail.x, y, z], 0.018));
    }
    if (index === 0)
      for (const [gx, gz] of townHallRailPosts(guard)) {
        const y = townHallStepRailY(gz);
        rails.push(rod([gx, y, gz], [rail.x, y, gz], 0.012));
      }
  }
  return { landings, flights, kerbs, rails: merge(rails) };
}

/** Corduroy: 6 mm bars, 20 mm wide at 50 mm centres, across the direction of travel. */
function createCorduroy() {
  const parts: THREE.BufferGeometry[] = [];
  const bars: THREE.BufferGeometry[] = [];
  for (const pad of TOWN_HALL_STEP_TACTILE) {
    const w = pad.maxX - pad.minX,
      d = pad.maxZ - pad.minZ;
    // A pad at y 0 lies on the paving, not 2 cm above it.
    const y = pad.y > 0 ? pad.y : GROUND;
    parts.push(box(w, 0.008, d, (pad.minX + pad.maxX) / 2, y + 0.004, (pad.minZ + pad.maxZ) / 2));
    for (let z = pad.minZ + 0.025; z < pad.maxZ; z += 0.05)
      bars.push(box(w - 0.02, 0.006, 0.02, (pad.minX + pad.maxX) / 2, y + 0.011, z));
  }
  return { slab: merge(parts), bars: merge(bars) };
}

export function createLoopSign() {
  const s = TOWN_HALL_LOOP_SIGN.size;
  const plate = rbox(s, s, 0.014, 0, 0, 0, 0.004, 1);
  // The ear: an open ring and a smaller inner curl, the international loop symbol,
  // plus four subtle corner screw bosses seated on the bevelled plaque.
  const ear = new THREE.TorusGeometry(s * 0.2, s * 0.035, 6, 24, Math.PI * 1.45)
    .rotateZ(-Math.PI * 0.2)
    .translate(-s * 0.06, s * 0.06, 0.009);
  const curl = new THREE.TorusGeometry(s * 0.09, s * 0.025, 6, 16, Math.PI * 1.2)
    .rotateZ(-Math.PI * 0.1)
    .translate(-s * 0.05, s * 0.06, 0.009);
  const lobe = new THREE.CylinderGeometry(s * 0.035, s * 0.035, s * 0.22, 8)
    .rotateZ(0.5)
    .translate(-s * 0.16, -s * 0.12, 0.009);
  const screws = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sy) =>
      new THREE.CylinderGeometry(s * 0.022, s * 0.022, 0.006, 8)
        .rotateX(Math.PI / 2)
        .translate(sx * s * 0.42, sy * s * 0.42, 0.008)
        .toNonIndexed()
    )
  );
  // The door's push pad and the direction sign share these two meshes; the
  // group sits at the loop sign, so they are placed relative to it.
  const [ox, oy, oz] = TOWN_HALL_LOOP_SIGN.position;
  const { pushPad: pad, routeSign: rs } = TOWN_HALL_ENTRANCE;
  const symbolAt = (facing: 1 | -1, height: number, x: number, y: number, z: number) => {
    const scale = height / 1.12;
    return merge(accessSymbolParts(facing))
      .scale(scale, scale, 1)
      .translate(x - ox, y - oy, z - oz);
  };
  const padFront = pad.z + pad.depth / 2,
    signFront = rs.z + 0.007;
  const arrowLength = rs.width * 0.36,
    arrowX = rs.x + rs.arrow * rs.width * 0.24;
  const arrow = [
    [-0.5, -0.09],
    [0.12, -0.09],
    [0.12, -0.26],
    [0.5, 0],
    [0.12, 0.26],
    [0.12, 0.09],
    [-0.5, 0.09],
  ].map(([x, y]) => new THREE.Vector2(x * arrowLength * rs.arrow, y * arrowLength));
  if (rs.arrow < 0) arrow.reverse();
  return {
    plate: merge([
      plate,
      rbox(pad.size, pad.size, pad.depth, pad.x - ox, pad.y - oy, pad.z - oz, 0.006, 1),
      rbox(rs.width, rs.height, 0.014, rs.x - ox, rs.y - oy, rs.z - oz, 0.006, 1),
    ]),
    symbol: merge([
      ear.toNonIndexed(),
      curl.toNonIndexed(),
      lobe.toNonIndexed(),
      ...screws,
      symbolAt(1, pad.size * 0.72, pad.x, pad.y, padFront + 0.0015),
      symbolAt(
        rs.arrow,
        rs.height * 0.72,
        rs.x - rs.arrow * rs.width * 0.2,
        rs.y,
        signFront + 0.0015
      ),
      new THREE.ShapeGeometry(new THREE.Shape(arrow)).translate(
        arrowX - ox,
        rs.y - oy,
        signFront + 0.0015 - oz
      ),
    ]),
  };
}

function TownHallAccess() {
  const ramp = useMemo(createTownHallRamp, []);
  const corduroy = useMemo(createCorduroy, []);
  const sign = useMemo(createLoopSign, []);
  const barsRef = useRef<THREE.Mesh>(null);
  useEffect(
    () => () => {
      for (const geometry of [
        ...Object.values(ramp),
        ...Object.values(corduroy),
        ...Object.values(sign),
      ])
        geometry.dispose();
    },
    [ramp, corduroy, sign]
  );
  // The 20 mm bars only resolve near; further off they would shimmer, and the
  // slab's colour carries the warning.
  useFrame(({ camera }) => {
    if (!barsRef.current) return;
    const dx = camera.position.x - TOWN_HALL_FRAME.x,
      dz = camera.position.z - (TOWN_HALL_FRAME.z - 6.5);
    barsRef.current.visible = dx * dx + dz * dz < 18 * 18;
  });
  const [sx, sy, sz] = TOWN_HALL_LOOP_SIGN.position;
  return (
    <group
      name="town-hall-access"
      position={[TOWN_HALL_FRAME.x, 0, TOWN_HALL_FRAME.z]}
      rotation={[0, TOWN_HALL_FRAME.yaw, 0]}
    >
      <mesh
        name="town-hall-ramp"
        geometry={ramp.landings}
        material={M.stone}
        castShadow
        receiveShadow
      />
      <mesh
        name="town-hall-ramp-flights"
        geometry={ramp.flights}
        material={M.flight}
        castShadow
        receiveShadow
      />
      <mesh
        name="town-hall-ramp-kerbs"
        geometry={ramp.kerbs}
        material={M.kerb}
        castShadow
        receiveShadow
      />
      <mesh name="town-hall-ramp-rails" geometry={ramp.rails} material={M.rail} castShadow />
      <mesh
        name="town-hall-step-hazard-paving"
        geometry={corduroy.slab}
        material={M.tactile}
        receiveShadow
      />
      <mesh ref={barsRef} geometry={corduroy.bars} material={M.tactile} />
      <group name="town-hall-loop-sign" position={[sx, sy, sz]}>
        <mesh geometry={sign.plate} material={M.signBlue} />
        <mesh geometry={sign.symbol} material={M.signWhite} />
        <SceneText
          surface="painted"
          position={[TOWN_HALL_LOOP_SIGN.size * 0.24, -TOWN_HALL_LOOP_SIGN.size * 0.2, 0.01]}
          fontSize={TOWN_HALL_LOOP_SIGN.size * 0.32}
          color="#f4f4f0"
          anchorX="center"
          anchorY="middle"
        >
          T
        </SceneText>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Crossing blisters and the accessible bay
// ---------------------------------------------------------------------------

type XZ = readonly [number, number];

const inQuad = (x: number, z: number, quad: readonly XZ[]) => {
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const [xi, zi] = quad[i],
      [xj, zj] = quad[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

function createBlisters(segments: number) {
  const ground = (x: number, z: number) => sampleTerrainGroundHeight(x, z, segments);
  const pads = crossingTactilePads();
  const slab: number[] = [];
  const domes: THREE.Vector3[] = [];
  for (const quad of pads) {
    // Two triangles, draped on the terrain at the overlay datum.
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const [x, z] = quad[index];
      slab.push(x, ground(x, z) + EXTERIOR_LAYERS.groundOverlay, z);
    }
    const xs = quad.map((p) => p[0]),
      zs = quad.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.0667)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.0667)
        if (inQuad(x, z, quad))
          domes.push(new THREE.Vector3(x, ground(x, z) + EXTERIOR_LAYERS.groundOverlay, z));
  }
  const slabGeometry = new THREE.BufferGeometry();
  slabGeometry.setAttribute('position', new THREE.Float32BufferAttribute(slab, 3));
  slabGeometry.computeVertexNormals();
  // Keep the normals up whichever way the quad winds.
  const normal = slabGeometry.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  const dome = new THREE.SphereGeometry(0.0125, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(
    1,
    0.45,
    1
  );
  return { slab: slabGeometry, dome, domes };
}

function CrossingBlisters() {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(() => createBlisters(segments), [segments]);
  const domesRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = domesRef.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    geometry.domes.forEach((point, index) =>
      mesh.setMatrixAt(index, matrix.makeTranslation(point.x, point.y, point.z))
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [geometry]);
  useEffect(
    () => () => {
      geometry.slab.dispose();
      geometry.dome.dispose();
    },
    [geometry]
  );
  const centre = geometry.domes[0];
  useFrame(({ camera }) => {
    if (!domesRef.current || !centre) return;
    domesRef.current.visible = camera.position.distanceToSquared(centre) < 14 * 14;
  });
  return (
    <group name="zebra-blister-paving">
      <mesh geometry={geometry.slab} material={BLISTER_RED} receiveShadow />
      <instancedMesh
        ref={domesRef}
        args={[geometry.dome, BLISTER_DOME, Math.max(1, geometry.domes.length)]}
        frustumCulled={false}
      />
    </group>
  );
}

/**
 * The International Symbol of Access upright in the XY plane, facing +Z, about
 * 1.1 m tall, the figure facing +X (`facing` 1) or -X (-1).
 */
function accessSymbolParts(facing: 1 | -1): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  // Wheel, open where the frame meets it (mirrored: theta -> pi - theta).
  const arc = Math.PI * 1.55;
  const start = facing > 0 ? Math.PI * 0.62 : Math.PI - Math.PI * 0.62 - arc;
  parts.push(new THREE.RingGeometry(0.3, 0.38, 32, 1, start, arc).translate(0, -0.18, 0));
  parts.push(new THREE.CircleGeometry(0.085, 20).translate(-0.05 * facing, 0.47, 0));
  const bar = (x: number, y: number, w: number, h: number, angle = 0) =>
    new THREE.PlaneGeometry(w, h).rotateZ(angle * facing).translate(x * facing, y, 0);
  parts.push(bar(-0.06, 0.15, 0.1, 0.42)); // back
  parts.push(bar(0.08, 0.0, 0.3, 0.09)); // seat
  parts.push(bar(0.24, -0.16, 0.09, 0.36, 0.32)); // shin
  parts.push(bar(0.31, -0.33, 0.16, 0.08)); // foot
  parts.push(bar(0.07, 0.2, 0.22, 0.07)); // arm
  return parts;
}

/** The International Symbol of Access, flat in the XZ plane, about 1.1 m tall, head toward +Z. */
function createAccessSymbol(): THREE.BufferGeometry {
  // Lay it on the ground, then turn so the head points along +Z.
  return merge(accessSymbolParts(1).map((part) => part.rotateX(-Math.PI / 2).rotateY(Math.PI)));
}

function AccessibleBays() {
  const geometry = useMemo(() => {
    const yellow: THREE.BufferGeometry[] = [];
    const white: THREE.BufferGeometry[] = [];
    const y = EXTERIOR_LAYERS.groundOverlay;
    const line = (x: number, z: number, w: number, d: number, angle = 0) =>
      new THREE.PlaneGeometry(w, d)
        .rotateX(-Math.PI / 2)
        .rotateY(angle)
        .translate(x, y, z)
        .toNonIndexed();
    for (const bay of ACCESSIBLE_BAYS) {
      const [cx, cz] = bay.centre;
      const inset = 0.12;
      const minX = cx - bay.width / 2 + inset,
        maxX = cx + bay.width / 2 - inset;
      const minZ = cz - bay.depth / 2 + inset,
        maxZ = cz + bay.depth / 2 - inset;
      const zoneEdge = bay.transferSide < 0 ? minX + 1.1 : maxX - 1.1;
      const lineW = 0.1;
      // Outline of the bay and of its transfer zone.
      for (const x of [minX, zoneEdge, maxX]) yellow.push(line(x, cz, lineW, maxZ - minZ));
      for (const z of [minZ, maxZ]) yellow.push(line((minX + maxX) / 2, z, maxX - minX, lineW));
      // Hatching across the transfer zone.
      const zoneMin = Math.min(zoneEdge, bay.transferSide < 0 ? minX : maxX),
        zoneMax = Math.max(zoneEdge, bay.transferSide < 0 ? minX : maxX);
      for (let z = minZ + 0.45; z < maxZ - 0.3; z += 0.6)
        yellow.push(
          line(
            (zoneMin + zoneMax) / 2,
            z,
            Math.hypot(zoneMax - zoneMin, 0.6) * 0.92,
            lineW,
            Math.atan2(0.6, zoneMax - zoneMin)
          )
        );
      const symbolX = (bay.transferSide < 0 ? zoneEdge + maxX : minX + zoneEdge) / 2;
      white.push(createAccessSymbol().translate(symbolX, y, cz + 0.6));
    }
    return { yellow: merge(yellow), white: merge(white) };
  }, []);
  useEffect(
    () => () => {
      geometry.yellow.dispose();
      geometry.white.dispose();
    },
    [geometry]
  );
  return (
    <group name="accessible-parking-bays">
      <mesh geometry={geometry.yellow} material={BAY_YELLOW} receiveShadow />
      <mesh geometry={geometry.white} material={BAY_WHITE} receiveShadow />
    </group>
  );
}

/** Every access fitting, in world coordinates. Mounted once from MillScene. */
export function AccessFittings() {
  const entrance = useArtSwitch('B23');
  const gateTree = useArtSwitch('B25');
  return (
    <group name="access-fittings" userData={{ noStaticBatch: true }}>
      <HallFittings />
      <VisualAlarms />
      <StepFreeExits />
      {entrance && <FrontEntrance />}
      {gateTree && <GateTree />}
      <TownHallAccess />
      <CrossingBlisters />
      <AccessibleBays />
    </group>
  );
}
