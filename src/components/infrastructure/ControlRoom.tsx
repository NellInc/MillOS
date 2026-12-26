import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useFrame } from '@react-three/fiber';
import { WorkerModel } from '../models/WorkerModel';
import {
  getWorkerAppearance,
  type WorkerMotionState,
  type WorkerAppearance,
} from '../workers/workerTypes';
import {
  selectRestartPending,
  selectSafetyHoldActive,
  useGameSimulationStore,
} from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import * as T from 'three';
import { CONTROL_ROOM as room, GALLERY_DECK_TOP as top } from '../../constants/galleryLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { registerWorldInteractable, type WorldInteractable } from '../../utils/worldInteractables';
import { useRoomConsole, lessonOpen, WATCH_STATIONS } from '../../hooks/useWalkLesson';
import { galleryLift } from '../../stores/galleryLift';
import { ProcessScreen } from './ProcessScreen';
import { galleryAlarm } from './processDisplay';
import { peekSCADAService } from '../../scada/SCADAService';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WatchCamera } from './WatchCamera';
import { SceneText } from '../shared/SceneText';
import { artOn } from '../../runtime/artSwitches';
import { addRoundRails } from './roundRails';
import { createGalleryStretch, stepGalleryStretch } from '../workers/galleryStretch';
import { postSecond } from '../workers/postJobs';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/** ART B19: the square return goes when B19 is on for good. */
const ROUND_RAILS_ON = artOn('B19');
/** ART C1: the two chairs roll, so they are not in the room's one piece. */
const STRETCH_ON = artOn('C1');

const teal = '#22605f',
  iron = '#172f35',
  oak = '#ad693b',
  brass = '#e4ae5e',
  ivory = '#f4dfb6';
const stations = [
  { device: 'levels', x: room.wing, yaw: 0.09 },
  { device: 'mills', x: 0, yaw: 0 },
  { device: 'packing', x: -room.wing, yaw: -0.09 },
] as const;
const plane = new T.PlaneGeometry();
const door = room.door - room.x;

type Annunciator = { current: ReturnType<typeof galleryAlarm>; elapsed: number };
function WatchTeam() {
  const panel = useMemo<Annunciator>(() => ({ current: undefined, elapsed: 1 }), []);
  useFrame((_, delta) => {
    if (delta <= 0 || !useGameSimulationStore.getState().gameSpeed) return;
    panel.elapsed += delta;
    if (panel.elapsed < 0.25) return;
    panel.elapsed = 0;
    const service = peekSCADAService();
    panel.current =
      useGraphicsStore.getState().graphics.enableSCADA &&
      service &&
      service.getReadingSource() !== 'disconnected'
        ? galleryAlarm(service.getActiveAlarms())
        : undefined;
  }, -2);
  return (
    <>
      <Operator side={1} panel={panel} />
      <Operator side={-1} panel={panel} />
    </>
  );
}

function Operator({ side, panel }: { side: 1 | -1; panel: Annunciator }) {
  const appearance = useMemo<WorkerAppearance>(
    () => ({
      ...getWorkerAppearance('Operator', side > 0 ? '#237775' : '#425982', 'gallery-' + side),
      bodyType: side > 0 ? 'feminine' : 'masculine',
      skinTone: side > 0 ? '#af7152' : '#edba94',
      hairColor: side > 0 ? '#291919' : '#684131',
      hairStyle: side > 0 ? 'ponytail' : 'short',
      moustache: side > 0 ? 'clean' : 'neat',
      hasHardHat: false,
      hasHearingProtection: false,
      hasGloves: false,
      hasToolBelt: false,
      hasVest: false,
      hasRadio: true,
      tool: 'none',
      workAction: 'none',
      hasSafetyGlasses: side < 0,
    }),
    [side]
  );
  const motion = useMemo<WorkerMotionState>(
    () => ({
      activity: 'working',
      groundSpeed: 0,
      seated: true,
      enabled: true,
      phase: side > 0 ? 1 : 3,
      consoleSide: side,
      consoleWatch: { state: 'ordinary', age: 0 },
    }),
    [side]
  );
  const place = useRef<T.Group>(null);
  const chair = useMemo(() => (STRETCH_ON ? buildChair(side) : null), [side]);
  const stretch = useMemo(() => (STRETCH_ON ? createGalleryStretch() : null), []);
  const seen = useRef(-1);
  const reducedMotion = useReducedMotion();
  useFrame(({ camera }, delta) => {
    const p = camera.position;
    const near = (p.x - room.x) ** 2 + (p.y - top) ** 2 + (p.z - room.z) ** 2;
    const plant = useGameSimulationStore.getState();
    motion.enabled = near < 35 * 35 && plant.gameSpeed > 0;
    // Age off camera too: arriving late should find the watch already under way.
    const watch = motion.consoleWatch;
    if (watch && plant.gameSpeed > 0 && delta > 0) {
      const state = selectSafetyHoldActive(plant)
        ? 'stop'
        : selectRestartPending(plant)
          ? 'waiting'
          : 'ordinary';
      // Closing the newest incident must never announce an older one again.
      const { incidents, reports, elapsedMinutes, shiftStartedAtMinute } =
        useOperationsCampaignStore.getState();
      // The report closes once, including across midnight and the 12-report
      // cap. A new game or a move of the sun alone has no report to brief.
      const report = reports.at(-1);
      watch.handoverMinute =
        report && report.endedAtMinute === shiftStartedAtMinute
          ? elapsedMinutes - report.endedAtMinute
          : undefined;
      watch.handoverLead = report?.shiftKey.endsWith('afternoon') ? -1 : 1;
      const latest = incidents[incidents.length - 1];
      const fresh = latest && latest.id !== watch.incidentId;
      watch.incidentId = latest?.id;
      watch.age = state === watch.state && !(state === 'ordinary' && fresh) ? watch.age + delta : 0;
      watch.state = state;
      const alarm = state === 'ordinary' ? panel.current : undefined;
      watch.alarmAge = alarm && watch.alarm?.id === alarm.id ? (watch.alarmAge ?? 0) + delta : 0;
      watch.alarm = alarm;
      const order =
        state === 'ordinary' && !alarm && (!latest || latest.phase === 'resolved')
          ? useBreakdownStore
              .getState()
              .workOrders.find((item) => item.phase !== 'returned_to_service')
          : undefined;
      watch.serviceAge =
        order && watch.serviceId === order.id && watch.service === order.phase
          ? (watch.serviceAge ?? 0) + delta
          : 0;
      watch.serviceId = order?.id;
      watch.service = order?.phase;
      // The actual desk layout: packing left, roller loads in the
      // centre, grain levels right. Sifters have no dedicated wing.
      watch.serviceWing = order?.machineId.startsWith('packer-')
        ? -1
        : order?.machineId.startsWith('silo-')
          ? 1
          : order?.machineId.startsWith('rm-')
            ? 0
            : undefined;
      if (state !== 'ordinary' || !latest || latest.phase === 'resolved')
        watch.reporter = undefined;
      else if (fresh)
        watch.reporter =
          latest.kind === 'packaging_shortage' || latest.kind === 'delayed_truck' ? -1 : 1;
    }
    motion.animationInterval = near < 10 * 10 ? 0 : 1 / 15;
    if (stretch && motion.enabled) {
      const second = postSecond(plant.gameTime);
      const quiet =
        !reducedMotion &&
        watch?.state === 'ordinary' &&
        !watch.alarm &&
        watch.reporter === undefined &&
        !((watch.handoverMinute ?? 99) < 6);
      // The clock was moved, or nobody was looking until now.
      const cut = seen.current < 0 || Math.abs(second - seen.current) > 4;
      seen.current = second;
      const away = stepGalleryStretch(stretch, side, second, quiet, Math.min(delta, 0.1), cut);
      motion.seat = stretch.rise > 0 ? stretch.seat : undefined;
      motion.labTest = away ? stretch.hands : undefined;
      if (place.current) place.current.position.z = room.seatZ - stretch.back;
    } else if (stretch) seen.current = -1;
  }, -1);
  return (
    <group
      ref={place}
      name={'gallery-operator-' + side}
      position={[side * room.wing, 0, room.seatZ]}
    >
      <WorkerModel appearance={appearance} motion={motion} />
      {chair && (
        <mesh
          name={'gallery-chair-' + side}
          geometry={chair}
          castShadow
          receiveShadow
          userData={{ dynamic: true }}
        >
          <meshStandardMaterial vertexColors roughness={0.53} metalness={0.14} />
        </mesh>
      )}
    </group>
  );
}

export function roomTarget(): WorldInteractable {
  const { x, z, deskFront, deskRear } = room;
  return {
    id: 'gallery-scada-console',
    prompt: 'controlRoom',
    centre: new T.Vector3(x, top + 1.14, z + 3.1),
    radius: 1,
    reach: 2.35,
    casing: new T.Box3(
      new T.Vector3(x - room.deskHalf, top, z + deskFront),
      new T.Vector3(x + room.deskHalf, top + 1.99, z + deskRear)
    ),
    activate: () => {
      if (!galleryLift.upstairs || galleryLift.moving || lessonOpen()) return false;
      useRoomConsole.setState({ open: true });
      return true;
    },
  };
}

// Recessed vision mixer, within reach of the free central seat. The
// glass still has priority over its parent console when directly aimed.
// Place the key centres on the leading lip, where even a steep standing
// gaze reaches the key before the broad console volume behind it.
const keyZ = room.deskFront + 0.012;
export const cameraKeys = WATCH_STATIONS.map((camera, i) => ({
  id: 'gallery-camera-' + camera,
  prompt: 'controlRoom' as const,
  centre: new T.Vector3(room.x + (i - 1.5) * 0.151, top + 0.883, room.z + keyZ),
  radius: 0.068,
  reach: 2.1,
  activate() {
    if (!galleryLift.upstairs || galleryLift.moving || lessonOpen()) return false;
    useRoomConsole.setState({ open: true, tagIds: undefined, camera });
    return true;
  },
}));

/** Five-star chairs, gas lifts, upholstered lumbar pads and welt. */
function addChair(frame: PlotGeometry, side: number, a: number, b: number) {
  const fabric = side > 0 ? '#994d30' : '#2a5369';
  for (let i = 0; i < 5; i++) {
    const angle = (i * 2 * Math.PI) / 5;
    const u = a + 0.324 * Math.sin(angle),
      v = b + 0.324 * Math.cos(angle);
    frame.beam([a, 0.146, b], [u, 0.082, v], 0.047, iron);
    frame.rolled([0.07, 0.082, 0.08], [u, 0.043, v], iron, 0.022);
  }
  frame.box([0.095, 0.3, 0.095], [a, 0.25, b], iron);
  frame.box([0.063, 0.18, 0.063], [a, 0.282, b], brass);
  frame.rolled([0.55, 0.13, 0.51], [a, 0.395, b + 0.026], fabric, 0.045);
  frame.beam([a, 0.345, b], [a, 0.41, b - 0.273], 0.079, iron);
  frame.box([0.13, 0.495, 0.05], [a, 0.65, b - 0.273], iron);
  frame.rolled([0.506, 0.47, 0.108], [a, 0.795, b - 0.206], fabric, 0.05);
  frame.rolled([0.472, 0.436, 0.026], [a, 0.795, b - 0.263], iron, 0.012);
  for (const y of [0.625, 0.97]) frame.box([0.385, 0.009, 0.009], [a, y, b - 0.281], brass);
}
function buildChair(side: number) {
  const chair = new PlotGeometry();
  addChair(chair, side, 0, 0);
  return chair.finish({ keepIndices: true });
}

export function buildControlRoom() {
  const frame = new PlotGeometry(),
    glass = new PlotGeometry(),
    lamps = new PlotGeometry(),
    lights = new PlotGeometry();
  const w = room.width,
    d = room.depth;
  // Cantilevered steel bay. Bearing beams return below the old gallery.
  // Bake the light pools and contact patches into the lino once.
  const lino = new T.BoxGeometry(w, 0.16, d, 54, 1, 46).translate(0, -0.08, d / 2);
  frame.add(lino, '#728889');
  const { position, color } = lino.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)),
      z = position.getZ(i);
    const under = Math.exp(-((x - room.wing) ** 2 + (z - room.seatZ) ** 2) * 6);
    const toe = Math.exp(-((x - 2.11) ** 2 + (z - 3.04) ** 2) * 5);
    const pool =
      Math.exp(-0.65 * (z - 1.6) ** 2) * Math.exp(-Math.min(x * x, (x - 1.6) ** 2) * 2.3);
    const gain =
      (1 - 0.76 * under - 0.81 * toe) *
      (1 - 0.53 * T.MathUtils.smoothstep(z, 2.3, 3.1)) *
      (1 - 0.56 * T.MathUtils.smoothstep(x, 2.3, 2.72));
    color.setXYZ(
      i,
      color.getX(i) * gain * (1 + 0.95 * pool),
      color.getY(i) * gain * (1 + 0.61 * pool),
      color.getZ(i) * gain * (1 + 0.24 * pool)
    );
  }
  for (const x of [-2.49, 0, 2.49]) {
    frame.box([0.09, 0.39, d + 1.35], [x, -0.355, (d - 1.35) / 2], iron);
    frame.box([0.23, 0.055, d + 1.35], [x, -0.57, (d - 1.35) / 2], teal);
    frame.beam([x, -1.75, -0.32], [x, -0.57, 2.48], 0.13, teal);
    frame.box([0.17, 1.58, 0.18], [x, -0.96, -0.32], iron);
  }
  frame.box([w, 0.36, 0.12], [0, -0.32, d - 0.06], teal);
  frame.box([w + 0.18, 0.15, d + 0.16], [0, 3.17, d / 2], teal);
  frame.box([w, 0.045, d], [0, 3.07, d / 2], ivory);
  // Mullions, low sills and narrow brass sight lines keep the machinery
  // visible at seated eye height. The north wall has no threshold.
  const wall = (cx: number, cz: number, length: number, side: boolean, bays: number) => {
    const part = (
      u: number,
      y: number,
      width: number,
      height: number,
      depth: number,
      colour: string,
      batch = frame
    ) =>
      batch.box(
        side ? [depth, height, width] : [width, height, depth],
        side ? [cx, y, cz + u] : [cx + u, y, cz],
        colour
      );
    part(0, 0.22, length, 0.44, 0.125, teal);
    part(0, 0.055, length, 0.11, 0.14, iron);
    part(0, 0.46, length, 0.04, 0.155, brass);
    part(0, 2.95, length, 0.29, 0.135, teal);
    part(0, 2.38, length, 0.054, 0.091, iron);
    part(0, 2.43, length, 0.02, 0.092, brass);
    for (let i = 0; i <= bays; i++)
      part((i / bays - 0.5) * (length - 0.075), 1.625, 0.075, 2.36, 0.105, iron);
    // Rubber glazing beads and a slim head rail catch the strip lights.
    for (const y of [0.495, 2.78]) part(0, y, length - 0.08, 0.025, 0.048, '#202f2e');
    part(0, 2.748, length - 0.08, 0.011, 0.051, brass);
    part(0, 1.63, length - 0.08, 2.3, 0.012, '#a4d7df', glass);
  };
  wall(0, d - 0.07, w, false, 4);
  for (const side of [-1, 1]) wall(side * (w / 2 - 0.07), d / 2, d - 0.28, true, 4);
  const l = door - room.halfDoor,
    r = door + room.halfDoor;
  // Match the existing gallery rail at the east jamb, including the toe board.
  const eastEnd = 21.35 - room.x;
  const eastReturn = [
    [0.12, 0.24, 0.07],
    [0.57, 0.11, 0.11],
    [1.145, 0.11, 0.11],
  ];
  if (ROUND_RAILS_ON)
    addRoundRails(
      frame,
      eastReturn.map(([y, h, depth]) => ({
        position: [(r + eastEnd) / 2, y, -0.15] as const,
        scale: [eastEnd - r, h, depth] as const,
      })),
      '#e6bd4e',
      { deckTop: 0, middle: [0, -5], gates: [{ x: r }] }
    );
  else
    for (const [y, h, depth] of eastReturn) {
      frame.box([eastEnd - r, h, depth], [(r + eastEnd) / 2, y, -0.15], '#e6bd4e');
    }
  wall((l - w / 2) / 2, 0.07, w / 2 + l, false, 1);
  wall((r + w / 2) / 2, 0.07, w / 2 - r, false, 3);
  frame.box([r - l, 0.72, 0.14], [door, 2.73, 0.07], iron);
  frame.rolled([2.16, 0.42, 0.064], [door, 2.64, -0.04], teal, 0.025);
  frame.box([2.06, 0.022, 0.018], [door, 2.48, -0.08], brass);
  lights.box([1.74, 0.038, 0.12], [door, 2.35, 0.07], ivory);
  for (const x of [-1.6, 0, 1.6]) {
    frame.rolled([0.33, 0.12, 3.4], [x, 2.99, 2.3], iron, 0.035);
    lights.box([0.255, 0.034, 3.24], [x, 2.919, 2.3], ivory);
    for (let j = 0; j <= 12; j++)
      frame.box([0.29, 0.052, 0.015], [x, 2.914, 0.68 + j * 0.27], brass);
  }
  // Clear knee bay between end pedestals. Low monitor brows leave a view
  // above the instruments, with a return at each wing.
  // Quarter-cut oak writing surface with inset leather pads. Contact
  // shadows baked onto the top only, out of the floor's shadow atlas.
  frame.rolled([4.8, 0.077, 1.01], [0, 0.806, 3.045], oak, 0.029);
  const desk = new T.BoxGeometry(4.752, 0.007, 0.961, 152, 1, 40).translate(0, 0.847, 3.045);
  frame.add(desk, '#ac693a');
  const grain = desk.attributes.color,
    at = desk.attributes.position;
  for (let i = 0; i < grain.count; i++) {
    const x = Math.abs(at.getX(i)),
      z = at.getZ(i),
      dx = Math.min(x, Math.abs(x - room.wing));
    const edge = Math.max(dx - 0.34, Math.abs(z - 2.748) - 0.1);
    const contact = 1 - 0.76 * (1 - T.MathUtils.smoothstep(edge, -0.016, 0.068));
    const rear = 0.43 + 0.57 * (1 - T.MathUtils.smoothstep(z, 2.91, 3.29));
    const cut =
      1 +
      0.103 * Math.sin(z * 92 + Math.sin(3 * at.getX(i))) +
      0.056 * Math.sin(z * 49 + at.getX(i));
    // Contact from the real log covers, enamel coasters and keyed pads.
    // Fade only outside their footprints; never darken the loose paper.
    const log = Math.max(Math.abs(x - 0.672) - 0.147, Math.abs(z - 2.86) - 0.1825);
    const cup = Math.hypot(x - 2.087, z - 2.85) - 0.076;
    const pad = Math.max(Math.abs(x - 1.02) - 0.109, Math.abs(z - 2.89) - 0.22);
    const occlusion = 0.38 + 0.62 * T.MathUtils.smoothstep(Math.min(log, cup, pad), -0.004, 0.048);
    // The recessed vision mixer sits proud of the oak. Bake its
    // contact shadow into the existing vertex colours.
    const mixer = Math.max(x - 0.317, Math.abs(z - keyZ) - 0.0495);
    const lip = 0.74 + 0.26 * T.MathUtils.smoothstep(mixer, -0.012, 0.043);
    const gain = contact * rear * cut * occlusion * lip;
    grain.setXYZ(i, grain.getX(i) * gain, grain.getY(i) * gain, grain.getZ(i) * gain);
  }
  frame.box([4.67, 0.012, 0.008], [0, 0.816, 2.539], brass);
  frame.rolled([4.72, 0.127, 0.126], [0, 0.91, 3.467], iron, 0.016);
  for (const x of [-room.wing, 0, room.wing]) {
    frame.rolled([0.57, 0.034, 0.208], [x, 0.868, 3.1], iron, 0.013);
    frame.box([0.48, 0.008, 0.01], [x, 0.873, 2.995], brass);
    for (let i = -6; i <= 6; i++)
      frame.box([0.031, 0.044, 0.012], [x + i * 0.054, 0.911, 3.405], teal);
  }
  frame.rolled([4.78, 0.035, 0.995], [0, 0.76, 3.045], brass, 0.014);
  for (const side of [-1, 1]) {
    const x = side * 2.11;
    const a = side * room.wing,
      b = room.seatZ;
    if (!STRETCH_ON) addChair(frame, side, a, b);
    // Angled secondary instrument and smoked sun hood.
    frame.box([0.073, 0.9, 0.08], [a, 1.33, 3.36], iron);
    frame.rolled([0.84, 0.49, 0.108], [a, 1.766, 3.27], iron, 0.025);
    frame.box([0.84, 0.026, 0.21], [a, 2.005, 3.21], teal);
    frame.box([0.72, 0.012, 0.012], [a, 1.531, 3.211], brass);
    // Indexed ring binders and a shift book in the side pockets.
    for (let k = 0; k < 4; k++) {
      const u = x + side * (0.013 + k * 0.062);
      frame.rolled(
        [0.058, 0.32, 0.245],
        [u, 1.012, 3.34],
        ['#863d32', teal, iron, '#bf8834'][k],
        0.007
      );
      frame.box([0.043, 0.132, 0.005], [u, 1.038, 3.215], ivory);
      frame.box([0.022, 0.02, 0.006], [u, 0.915, 3.214], iron);
    }
    const book = side * 0.672;
    frame.rolled([0.294, 0.038, 0.365], [book, 0.873, 2.86], side > 0 ? '#8d3b27' : teal, 0.008);
    frame.box([0.268, 0.007, 0.342], [book, 0.894, 2.86], ivory);
    for (let k = 0; k < 10; k++)
      frame.box([0.209, 0.002, 0.004], [book, 0.898, 2.75 + 0.023 * k], k === 0 ? teal : '#8d9992');
    frame.box([0.013, 0.013, 0.175], [book, 0.908, 2.835], iron, side * 0.69);
    // Enamel mug, rolled lip, tea surface and loop handle.
    const cup = side * 2.087;
    const disc = (radius: number, height: number, y: number, tint: string) =>
      frame.add(new T.CylinderGeometry(radius, radius, height, 20).translate(cup, y, 2.85), tint);
    disc(0.076, 0.008, 0.855, iron);
    disc(0.054, 0.112, 0.915, side > 0 ? ivory : '#af502c');
    disc(0.056, 0.009, 0.971, teal);
    disc(0.049, 0.002, 0.9768, '#3d2014');
    frame.add(
      new T.TorusGeometry(0.033, 0.008, 6, 16).translate(cup + side * 0.059, 0.923, 2.85),
      ivory
    );
    // Brass reading lamps over the logs.
    frame.rolled([0.18, 0.025, 0.165], [book, 0.864, 3.26], iron, 0.009);
    frame.beam([book, 0.87, 3.26], [book, 1.243, 3.39], 0.024, brass);
    frame.beam([book, 1.243, 3.39], [book, 1.37, 2.95], 0.024, brass);
    frame.rolled([0.31, 0.074, 0.125], [book, 1.36, 2.95], teal, 0.025);
    lamps.box([0.272, 0.014, 0.099], [book, 1.321, 2.95], ivory);
    // Channel keys, tracker ball and keyed selector bank.
    const bank = side * 1.02;
    frame.rolled([0.218, 0.048, 0.44], [bank, 0.875, 2.89], iron, 0.012);
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 4; k++)
        frame.box(
          [0.042, 0.024, 0.039],
          [bank + (j - 1) * 0.061, 0.91, 2.86 + k * 0.062],
          k === 3 ? brass : j === 0 ? teal : '#b9c6c7'
        );
    frame.add(new T.SphereGeometry(0.05, 14, 10).translate(bank, 0.896, 2.757), '#b54734');
    frame.rolled([0.48, 0.72, 0.87], [x, 0.38, 3.07], teal, 0.045);
    frame.box([0.43, 0.1, 0.8], [x, 0.05, 3.08], iron);
    for (const y of [0.23, 0.46, 0.65]) {
      frame.rolled([0.412, 0.155, 0.04], [x, y, 2.615], iron, 0.015);
      frame.box([0.21, 0.026, 0.034], [x, y + 0.035, 2.582], brass);
    }
  }
  for (const { x, yaw } of stations) {
    const z = x ? 3.13 : 3.25;
    // Recessed key caps and an articulated monitor yoke.
    for (const sign of [-1, 1]) {
      frame.beam([x, 0.895, z + 0.032], [x + sign * 0.204, 1.109, z + 0.064], 0.031, teal);
      frame.box([0.049, 0.12, 0.026], [x + sign * 0.204, 1.1, z + 0.06], iron);
    }
    frame.box([0.13, 0.21, 0.09], [x, 0.94, z], iron, yaw);
    frame.rolled([0.96, 0.586, 0.096], [0, 0, 0], iron, 0.025);
    frame.parts[frame.parts.length - 1].rotateY(yaw).translate(x, 1.207, z);
    frame.rolled([0.69, 0.028, 0.206], [x, 0.866, 2.748], iron, 0.012);
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 14; k++)
        frame.box(
          [0.039, 0.012, 0.032],
          [x + (k - 6.5) * 0.046, 0.885, 2.68 + row * 0.044],
          row === 0 && k > 11 ? brass : k === 0 || k === 13 || row === 3 ? '#365253' : '#9caca8'
        );
  }
  // Four enamel source keys with raised, tactile station pictograms.
  frame.rolled([0.634, 0.024, 0.099], [0, 0.863, keyZ], iron, 0.009);
  for (const [i, key] of cameraKeys.entries()) {
    const x = key.centre.x - room.x;
    frame.rolled([0.132, 0.018, 0.076], [x, 0.883, keyZ], teal, 0.006);
    if (i === 0) {
      for (const sign of [-1, 1])
        frame.add(
          new T.TorusGeometry(0.016, 0.003, 5, 12)
            .rotateX(Math.PI / 2)
            .translate(x + 0.019 * sign, 0.894, keyZ),
          ivory
        );
    } else if (i === 1) {
      for (const sign of [-1, 0, 1])
        frame.box([0.064, 0.003, 0.006], [x, 0.894, keyZ + 0.014 * sign], ivory);
    } else if (i === 2) {
      frame.rolled([0.041, 0.004, 0.042], [x, 0.894, keyZ], ivory, 0.002);
      frame.box([0.006, 0.002, 0.043], [x, 0.897, keyZ], brass);
    } else {
      for (const sign of [-1, 0, 1])
        frame.rolled([0.014, 0.004, 0.042], [x + 0.02 * sign, 0.894, keyZ], ivory, 0.002);
    }
  }
  const lightGeometry = lights.finish({ keepIndices: true });
  const downlight = (x: number, y: number, z: number, range: number, radius: number) => ({
    centre: [x, y, z],
    axis: [0, -1, 0],
    range,
    radius,
    tint: '#fff0ca',
  });
  const lampGeometry = lamps.finish({ keepIndices: true });
  lampGeometry.userData.lenses = [
    downlight(-0.672, 1.31, 2.95, 0.87, 0.115),
    downlight(0.672, 1.31, 2.95, 0.87, 0.115),
  ];
  lightGeometry.userData.lenses = [
    downlight(door, 2.33, 0.07, 2.5, 0.32),
    ...[-1.6, 0, 1.6].flatMap((x) => [1.5, 3.1].map((z) => downlight(x, 2.9, z, 2.9, 0.5))),
  ];
  return {
    body: frame.finish({ keepIndices: true }),
    glass: glass.finish({ keepIndices: true }),
    lamps: lampGeometry,
    lights: lightGeometry,
  };
}

export function ControlRoom() {
  const parts = useMemo(buildControlRoom, []);
  useLayoutEffect(() => {
    const releases = [roomTarget(), ...cameraKeys].map(registerWorldInteractable);
    return () => releases.forEach((release) => release());
  }, []);
  return (
    <group name="gallery-control-room" position={[room.x, top, room.z]}>
      <WatchCamera />
      <mesh geometry={parts.body} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.53} metalness={0.14} />
      </mesh>
      <mesh geometry={parts.glass}>
        <meshStandardMaterial
          vertexColors
          transparent
          opacity={0.12}
          depthWrite={false}
          roughness={0.15}
          metalness={0.2}
        />
      </mesh>
      <mesh geometry={parts.lights}>
        <meshStandardMaterial vertexColors emissive="#ffdfa2" emissiveIntensity={2.3} />
      </mesh>
      <mesh geometry={parts.lamps}>
        <meshStandardMaterial vertexColors emissive="#ffc077" emissiveIntensity={3.2} />
      </mesh>
      <SceneText
        position={[door, 2.66, -0.078]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.182}
        letterSpacing={0.08}
        color="#ffe3a8"
        anchorX="center"
        anchorY="middle"
      >
        CONTROL ROOM
      </SceneText>
      <Suspense fallback={null}>
        <WatchTeam />
      </Suspense>
      {([-1, 1] as const).map((side) => (
        <ProcessScreen
          key={side}
          device={side > 0 ? 'moisture' : 'scales'}
          name={'control-room-upper-' + side}
          geometry={plane}
          position={[side * room.wing, 1.766, 3.213]}
          rotation={[0, Math.PI, 0]}
          scale={[0.763, 0.447, 1]}
          dispose={null}
        />
      ))}
      {stations.map(({ device, x, yaw }) => (
        <group key={device} position={[x, 1.207, x ? 3.13 : 3.25]} rotation={[0, yaw, 0]}>
          <ProcessScreen
            device={device}
            name={'control-room-' + device}
            geometry={plane}
            position={[0, 0, -0.051]}
            rotation={[0, Math.PI, 0]}
            scale={[0.889, 0.521, 1]}
            dispose={null}
          />
        </group>
      ))}
    </group>
  );
}
