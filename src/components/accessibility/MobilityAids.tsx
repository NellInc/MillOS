/**
 * The mobility aids people in the community use (D-058): a manual wheelchair,
 * a long cane, and a vibrating alert pager on the belt. Each is drawn in its
 * person's root group, from the same numbers that pose the body
 * (accessibilityLayout.ts), so the palms meet the push rims and the cane grip.
 *
 * Nothing here decides where anyone goes. CommunityLife steps the routes and
 * calls `advanceMobility` once a frame; these components read that state.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  LONG_CANE,
  WHEELCHAIR,
  WHEELCHAIR_PUSH,
  TOWN_HALL_ENTRANCE,
  TOWN_HALL_FRAME,
  townHallRampHeight,
  townHallPorticoHeight,
  townHallThresholdHeight,
  longCanePoints,
} from '../../constants/accessibilityLayout';
import type { MobilityAid } from '../../simulation/agreedAdjustments';
import type { WorkerMotionState } from '../workers/workerTypes';
import { isAlarmSignalling } from './alarmSignal';
import { SELF_PLACED } from '../workers/poseHold';

export interface MobilityState {
  aid: MobilityAid;
  /** Wheel turn, radians, from the ground actually covered. */
  wheelAngle: number;
  /** Opposed push-rim turn for manoeuvring in the coach doorway. */
  wheelTurn?: number;
  /** Push cycle, radians: one cycle per WHEELCHAIR_PUSH.metresPerPush. */
  push: number;
  /** 0 hands on the rims, 1 hands at the work surface. */
  reach: number;
  /** Ground covered with the cane, metres, for the sweep. */
  travel: number;
  /** -1..1 across the path. */
  sweep: number;
  lastX: number;
  lastZ: number;
  primed: boolean;
  /** Whether the aid is drawn this frame (a seated cane user folds it away). */
  shown: boolean;
}

export function createMobilityState(aid: MobilityAid | undefined): MobilityState | null {
  if (!aid) return null;
  return {
    aid,
    wheelAngle: 0,
    push: 0,
    reach: 0,
    travel: 0,
    sweep: 0,
    lastX: 0,
    lastZ: 0,
    primed: false,
    shown: true,
  };
}

/**
 * Advance an aid from the root's movement this frame and write the body's
 * cues into `motion`. Ground covered drives the wheels, the pushes and the
 * cane's sweep, so a held clock or a paused game holds them too.
 * Working if a cut (a clock jump or reframe) moves the root without spinning
 * a wheel, and stopping eases the cane back to straight ahead.
 */
export function advanceMobility(
  state: MobilityState,
  motion: WorkerMotionState,
  x: number,
  z: number,
  frame: { delta: number; moving: boolean; working: boolean; seated: boolean; cut: boolean }
): void {
  const covered =
    state.primed && !frame.cut && frame.moving && Number.isFinite(x) && Number.isFinite(z)
      ? Math.min(2, Math.hypot(x - state.lastX, z - state.lastZ))
      : 0;
  state.lastX = Number.isFinite(x) ? x : state.lastX;
  state.lastZ = Number.isFinite(z) ? z : state.lastZ;
  state.primed = true;
  const dt = frame.moving && Number.isFinite(frame.delta) ? Math.min(0.1, frame.delta) : 0;
  motion.mobility = state.aid;
  if (state.aid === 'wheelchair') {
    state.wheelAngle = (state.wheelAngle + covered / WHEELCHAIR.wheelRadius) % (Math.PI * 2);
    state.push =
      (state.push + (covered / WHEELCHAIR_PUSH.metresPerPush) * Math.PI * 2) % (Math.PI * 2);
    const reachTarget = frame.working && covered === 0 ? 1 : 0;
    state.reach = frame.cut ? reachTarget : THREE.MathUtils.damp(state.reach, reachTarget, 4, dt);
    state.shown = true;
    motion.cycling = true;
    motion.cyclePhase = state.push;
    motion.wheelReach = state.reach;
    return;
  }
  state.travel = (state.travel + covered) % (LONG_CANE.metresPerSweep * 1000);
  const sweepTarget =
    covered > 0 ? Math.sin((Math.PI * 2 * state.travel) / LONG_CANE.metresPerSweep) : 0;
  state.sweep =
    covered > 0 || frame.cut ? sweepTarget : THREE.MathUtils.damp(state.sweep, 0, 3, dt);
  state.shown = !frame.seated;
  motion.caneSweep = state.sweep;
}

// ---------------------------------------------------------------------------
// Wheelchair
// ---------------------------------------------------------------------------

/** What a chair rolls on there: the ramp, the landing, the small ramp at the door, the floor behind its sill. */
function hallWayHeight(x: number, z: number): number | null {
  const { faceZ, halfOpening, thresholdTop } = TOWN_HALL_ENTRANCE.door;
  if (z <= faceZ && z > faceZ - 4 && Math.abs(x) <= halfOpening) return thresholdTop;
  return townHallThresholdHeight(x, z) ?? townHallRampHeight(x, z) ?? townHallPorticoHeight(x, z);
}

/**
 * Pitch the chair and its rider together, after easing the heading. The front
 * and rear tyres meet a change of grade at different times. The support line
 * between them also lifts the root a little at a concave landing join.
 * A held pose needs no extra key: x, z and yaw determine the correction.
 */
export function placeChairOnTownHallRamp(root: THREE.Group): void {
  const x = TOWN_HALL_FRAME.x - root.position.x;
  const z = TOWN_HALL_FRAME.z - root.position.z;
  const c = Math.cos(root.rotation.y);
  const rear = hallWayHeight(x, z - c * WHEELCHAIR.axleZ);
  const front = hallWayHeight(x, z - c * WHEELCHAIR.casterAxleZ);
  if (rear === null || front === null || rear === front) {
    // The way over the sill is one line from the door to the landing; the small ramp ends sooner.
    if (rear !== null && rear === front) root.position.y = rear;
    if (root.rotation.x !== 0) root.rotation.x = 0;
    return;
  }
  const pitch = Math.atan2(rear - front, WHEELCHAIR.casterAxleZ - WHEELCHAIR.axleZ);
  root.rotation.set(pitch, root.rotation.y, 0, 'YXZ');
  root.position.y = rear + WHEELCHAIR.axleZ * Math.sin(pitch);
}

const FRAME_METAL = new THREE.MeshStandardMaterial({
  name: 'wheelchair-frame',
  color: '#2c3c54',
  roughness: 0.28,
  metalness: 0.78,
  envMapIntensity: 1.12,
});
const RIM_METAL = new THREE.MeshStandardMaterial({
  name: 'wheelchair-push-rim',
  color: '#d0d4d9',
  roughness: 0.16,
  metalness: 0.92,
  envMapIntensity: 1.2,
});
const TYRE = new THREE.MeshStandardMaterial({
  name: 'wheelchair-tyre',
  color: '#1b1d20',
  roughness: 0.86,
});
const UPHOLSTERY = new THREE.MeshStandardMaterial({
  name: 'wheelchair-upholstery',
  color: '#272b31',
  roughness: 0.84,
});

const mergeParts = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(flat)!;
  parts.forEach((part, index) => {
    if (flat[index] !== part) flat[index].dispose();
    part.dispose();
  });
  return merged;
};

const tube = (from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, radius = 0.012) => {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to);
  const length = a.distanceTo(b);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 10);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize()
    )
  );
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return geometry;
};

/** The rigid frame, folding cross-brace, armrest supports, parking brakes, footplate and caster forks: one merged geometry. */
function createWheelchairFrame(): THREE.BufferGeometry {
  const W = WHEELCHAIR;
  const parts: THREE.BufferGeometry[] = [];
  const seatY = W.seatHeight - 0.07;
  const front = W.seatBackZ + W.seatDepth;
  const armTopY = W.seatHeight + 0.156;
  const armRearZ = W.seatBackZ + 0.02;
  const armFrontZ = W.seatBackZ + 0.2;
  for (const side of [-1, 1]) {
    const x = side * (W.seatWidth / 2 + 0.01);
    // Seat rail, back post, front hanger down to the footplate.
    parts.push(tube([x, seatY, W.seatBackZ], [x, seatY, front]));
    parts.push(
      tube([x, seatY, W.seatBackZ], [x, W.seatHeight + W.backrestHeight, W.seatBackZ - 0.04])
    );
    parts.push(tube([x, seatY, front], [x * 0.7, W.footplateY + 0.02, W.footplateZ]));
    // Lower rail to the caster housing, and the axle plate to the wheel hub.
    parts.push(tube([x, W.axleY - 0.02, W.axleZ], [x, W.casterRadius * 2 + 0.06, W.casterZ]));
    parts.push(tube([x, seatY, W.axleZ], [x, W.axleY, W.axleZ], 0.016));
    parts.push(tube([x, W.axleY, W.axleZ], [side * (W.wheelX - 0.02), W.axleY, W.axleZ], 0.01));
    // Desk-length armrest tubular support posts and rail (passes under the sit-stand bench).
    parts.push(tube([x, seatY, armRearZ], [x, armTopY, armRearZ], 0.0085));
    parts.push(tube([x, seatY, armFrontZ], [x, armTopY, armFrontZ], 0.0085));
    parts.push(tube([x, armTopY, armRearZ - 0.01], [x, armTopY, armFrontZ + 0.01], 0.0085));
    // Toggle wheel-lock parking brake mounted beside the front tread of each drive tyre.
    const brakeZ = W.axleZ + W.wheelRadius - 0.02;
    const brakeY = W.axleY + 0.045;
    parts.push(
      new RoundedBoxGeometry(0.024, 0.026, 0.04, 1, 0.004).translate(
        side * (W.seatWidth / 2 + 0.02),
        brakeY,
        brakeZ
      )
    );
    parts.push(
      tube(
        [side * (W.seatWidth / 2 + 0.022), brakeY + 0.005, brakeZ + 0.005],
        [side * (W.seatWidth / 2 + 0.044), brakeY + 0.075, brakeZ + 0.045],
        0.0055
      )
    );
    parts.push(
      new THREE.SphereGeometry(0.009, 8, 6).translate(
        side * (W.seatWidth / 2 + 0.044),
        brakeY + 0.075,
        brakeZ + 0.045
      )
    );
    // Caster stem and twin-blade fork.
    const cx = side * W.casterX;
    parts.push(
      tube([x, W.casterRadius * 2 + 0.06, W.casterZ], [cx, W.casterRadius * 2 + 0.06, W.casterZ])
    );
    parts.push(
      new THREE.CylinderGeometry(0.015, 0.015, 0.032, 10).translate(
        cx,
        W.casterRadius * 2 + 0.048,
        W.casterZ
      )
    );
    for (const forkSide of [-1, 1]) {
      parts.push(
        tube(
          [cx + forkSide * 0.014, W.casterRadius * 2 + 0.04, W.casterZ],
          [cx + forkSide * 0.018, W.casterRadius, W.casterAxleZ],
          0.0065
        )
      );
    }
    // Push handle stub at the back.
    parts.push(
      tube(
        [x, W.seatHeight + W.backrestHeight, W.seatBackZ - 0.04],
        [x, W.seatHeight + W.backrestHeight + 0.02, W.seatBackZ - 0.13],
        0.013
      )
    );
  }
  // Scissor X-brace under the seat (offset slightly in Z to avoid coplanar overlap at pivot).
  const braceZ = W.axleZ + 0.08;
  parts.push(
    tube(
      [-W.seatWidth / 2, seatY - 0.012, braceZ - 0.012],
      [W.seatWidth / 2, W.axleY - 0.04, braceZ - 0.012],
      0.01
    )
  );
  parts.push(
    tube(
      [W.seatWidth / 2, seatY - 0.012, braceZ + 0.012],
      [-W.seatWidth / 2, W.axleY - 0.04, braceZ + 0.012],
      0.01
    )
  );
  parts.push(
    new THREE.CylinderGeometry(0.014, 0.014, 0.042, 10)
      .rotateX(Math.PI / 2)
      .translate(0, (seatY - 0.012 + W.axleY - 0.04) / 2, braceZ)
  );
  // Horizontal rear camber tie-bar.
  parts.push(
    tube(
      [-W.seatWidth / 2, W.axleY - 0.02, W.axleZ - 0.02],
      [W.seatWidth / 2, W.axleY - 0.02, W.axleZ - 0.02],
      0.011
    )
  );
  // Beveled footplate with raised rear heel-stop lip.
  parts.push(
    new RoundedBoxGeometry(W.seatWidth * 0.62, 0.014, 0.16, 1, 0.004).translate(
      0,
      W.footplateY,
      W.footplateZ
    )
  );
  parts.push(
    new RoundedBoxGeometry(W.seatWidth * 0.6, 0.026, 0.012, 1, 0.003).translate(
      0,
      W.footplateY + 0.018,
      W.footplateZ - 0.074
    )
  );
  return mergeParts(parts);
}

function createWheelchairUpholstery(): THREE.BufferGeometry {
  const W = WHEELCHAIR;
  const seatY = W.seatHeight - 0.07;
  const parts: THREE.BufferGeometry[] = [];
  // Contoured padded seat cushion (top face stays on W.seatHeight).
  parts.push(
    new RoundedBoxGeometry(W.seatWidth, 0.072, W.seatDepth - 0.02, 2, 0.018).translate(
      0,
      W.seatHeight - 0.036,
      W.seatBackZ + W.seatDepth / 2 + 0.01
    )
  );
  // Contoured lumbar backrest sling.
  const back = new RoundedBoxGeometry(W.seatWidth, W.backrestHeight - 0.06, 0.036, 2, 0.012);
  back.rotateX(-0.08);
  back.translate(0, W.seatHeight + (W.backrestHeight - 0.06) / 2 + 0.02, W.seatBackZ - 0.02);
  parts.push(back);
  for (const side of [-1, 1]) {
    // Desk-length padded armrest cap.
    parts.push(
      new RoundedBoxGeometry(0.038, 0.024, 0.23, 2, 0.008).translate(
        side * (W.seatWidth / 2 + 0.012),
        W.seatHeight + 0.168,
        W.seatBackZ + 0.11
      )
    );
    // Side clothing skirt-guard sitting cleanly between seat cushion and drive tyre.
    parts.push(
      new RoundedBoxGeometry(0.012, 0.145, 0.24, 1, 0.004).translate(
        side * (W.seatWidth / 2 + 0.02),
        seatY + 0.085,
        W.seatBackZ + 0.11
      )
    );
    // Ergonomic rubber push-handle grip over rear handle stub.
    const grip = new THREE.CylinderGeometry(0.0165, 0.0165, 0.095, 10);
    grip.rotateX(Math.PI / 2 - 0.21);
    grip.translate(
      side * (W.seatWidth / 2 + 0.01),
      W.seatHeight + W.backrestHeight + 0.013,
      W.seatBackZ - 0.092
    );
    parts.push(grip);
  }
  return mergeParts(parts);
}

/** One drive wheel about its own axle (local X), at the origin. */
function createDriveWheel(): { tyre: THREE.BufferGeometry; metal: THREE.BufferGeometry } {
  const W = WHEELCHAIR;
  const tyre = new THREE.TorusGeometry(W.wheelRadius - 0.014, 0.014, 10, 44);
  tyre.rotateY(Math.PI / 2);
  const parts: THREE.BufferGeometry[] = [];
  const rim = new THREE.TorusGeometry(W.wheelRadius - 0.03, 0.0065, 8, 44);
  rim.rotateY(Math.PI / 2);
  parts.push(rim);
  const push = new THREE.TorusGeometry(W.rimRadius, 0.009, 8, 44);
  push.rotateY(Math.PI / 2);
  push.translate(W.rimX - W.wheelX, 0, 0);
  parts.push(push);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    // Push-rim stand-offs.
    parts.push(
      tube(
        [0, Math.cos(a) * W.rimRadius, Math.sin(a) * W.rimRadius],
        [W.rimX - W.wheelX, Math.cos(a) * W.rimRadius, Math.sin(a) * W.rimRadius],
        0.004
      )
    );
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = W.wheelRadius - 0.03;
    const flangeX = i % 2 === 0 ? 0.012 : -0.012;
    parts.push(tube([flangeX, 0, 0], [0, Math.cos(a) * r, Math.sin(a) * r], 0.0022));
  }
  // Flanged alloy hub barrel + dual spoke flanges + quick-release outer axle cap.
  parts.push(new THREE.CylinderGeometry(0.024, 0.024, 0.052, 14).rotateZ(Math.PI / 2));
  for (const fx of [-0.014, 0.014]) {
    parts.push(
      new THREE.CylinderGeometry(0.036, 0.036, 0.006, 16).rotateZ(Math.PI / 2).translate(fx, 0, 0)
    );
  }
  parts.push(
    new THREE.CylinderGeometry(0.014, 0.014, 0.016, 12).rotateZ(Math.PI / 2).translate(0.03, 0, 0)
  );
  return { tyre, metal: mergeParts(parts) };
}

function createCaster(): THREE.BufferGeometry {
  const W = WHEELCHAIR;
  const tyre = new THREE.TorusGeometry(W.casterRadius - 0.012, 0.012, 8, 22);
  tyre.rotateY(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(
    W.casterRadius - 0.016,
    W.casterRadius - 0.016,
    0.018,
    18
  );
  disc.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.016, 0.016, 0.028, 12);
  hub.rotateZ(Math.PI / 2);
  return mergeParts([tyre, disc, hub]);
}

const WHEELCHAIR_GEOMETRY = (() => {
  const wheel = createDriveWheel();
  return {
    frame: createWheelchairFrame(),
    upholstery: createWheelchairUpholstery(),
    tyre: wheel.tyre,
    wheelMetal: wheel.metal,
    caster: createCaster(),
  };
})();

function Wheelchair({ state }: { state: MobilityState }) {
  const wheels = useRef<Array<THREE.Group | null>>([]);
  useFrame(() => {
    const steer = state.wheelTurn ?? 0;
    for (let i = 0; i < 2; i++) {
      const wheel = wheels.current[i];
      const angle = state.wheelAngle + (i === 0 ? steer : -steer);
      if (wheel && wheel.rotation.x !== angle) wheel.rotation.x = angle;
    }
  });
  const W = WHEELCHAIR;
  return (
    <group name="mobility-wheelchair" userData={{ [SELF_PLACED]: true }}>
      <mesh geometry={WHEELCHAIR_GEOMETRY.frame} material={FRAME_METAL} castShadow />
      <mesh geometry={WHEELCHAIR_GEOMETRY.upholstery} material={UPHOLSTERY} castShadow />
      {[-1, 1].map((side, index) => (
        <group
          key={side}
          position={[side * W.wheelX, W.axleY, W.axleZ]}
          scale={[side, 1, 1]}
          ref={(node) => {
            wheels.current[index] = node;
          }}
        >
          <mesh geometry={WHEELCHAIR_GEOMETRY.tyre} material={TYRE} castShadow />
          <mesh geometry={WHEELCHAIR_GEOMETRY.wheelMetal} material={RIM_METAL} />
        </group>
      ))}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          geometry={WHEELCHAIR_GEOMETRY.caster}
          material={TYRE}
          position={[side * W.casterX, W.casterRadius, W.casterAxleZ]}
        />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Long cane
// ---------------------------------------------------------------------------

const CANE_WHITE = new THREE.MeshStandardMaterial({
  name: 'long-cane-white',
  color: '#f2f2ee',
  roughness: 0.45,
});
const CANE_RED = new THREE.MeshStandardMaterial({
  name: 'long-cane-red',
  color: '#b3121b',
  roughness: 0.5,
});
const CANE_GRIP = new THREE.MeshStandardMaterial({
  name: 'long-cane-grip',
  color: '#1b1c1e',
  roughness: 0.8,
});

/** Along local -Y from the grip (origin) to the tip at -LONG_CANE.length. */
const CANE_GEOMETRY = (() => {
  const L = LONG_CANE.length;
  const segment = (from: number, to: number, radiusTop: number, radiusBottom = radiusTop) => {
    const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, to - from, 12);
    g.translate(0, -(from + to) / 2, 0);
    return g;
  };
  const gripParts: THREE.BufferGeometry[] = [
    segment(-0.04, 0.2, 0.0135, 0.012),
    new THREE.SphereGeometry(0.0135, 12, 8).translate(0, 0.04, 0),
    // Elastic wrist loop anchored at the top cap.
    new THREE.TorusGeometry(0.024, 0.0026, 6, 16).rotateY(Math.PI / 2).translate(0, 0.056, -0.014),
    // Lower grip ferrule collar.
    segment(0.195, 0.215, 0.0125, 0.01),
  ];
  const whiteParts: THREE.BufferGeometry[] = [
    segment(0.21, L - LONG_CANE.bandTo, 0.0085),
    segment(L - LONG_CANE.bandFrom, L - 0.022, 0.0085),
    // Folding-section joint ferrules along the white shaft.
    segment(0.43, 0.452, 0.0102),
    segment(0.67, 0.692, 0.0102),
    segment(0.91, 0.932, 0.0102),
  ];
  const tipParts: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(0.022, 14, 10).translate(0, -L, 0),
    segment(L - 0.036, L - 0.014, 0.0105, 0.013),
  ];
  return {
    grip: mergeParts(gripParts),
    white: mergeParts(whiteParts),
    red: segment(L - LONG_CANE.bandTo, L - LONG_CANE.bandFrom, 0.0088),
    tip: mergeParts(tipParts),
  };
})();

const _grip = { x: 0, y: 0, z: 0 };
const _tip = { x: 0, y: 0, z: 0 };
const _down = new THREE.Vector3(0, -1, 0);
const _dir = new THREE.Vector3();

function LongCane({ state }: { state: MobilityState }) {
  const group = useRef<THREE.Group>(null);
  const lastSweepRef = useRef(Number.NaN);
  useFrame(() => {
    const node = group.current;
    if (!node) return;
    node.visible = state.shown;
    if (!state.shown || state.sweep === lastSweepRef.current) return;
    lastSweepRef.current = state.sweep;
    longCanePoints(state.sweep, _grip, _tip);
    node.position.set(_grip.x, _grip.y, _grip.z);
    _dir.set(_tip.x - _grip.x, _tip.y - _grip.y, _tip.z - _grip.z).normalize();
    node.quaternion.setFromUnitVectors(_down, _dir);
  });
  return (
    <group ref={group} name="mobility-long-cane" userData={{ [SELF_PLACED]: true }}>
      <mesh geometry={CANE_GEOMETRY.grip} material={CANE_GRIP} />
      <mesh geometry={CANE_GEOMETRY.white} material={CANE_WHITE} />
      <mesh geometry={CANE_GEOMETRY.red} material={CANE_RED} />
      <mesh geometry={CANE_GEOMETRY.tip} material={CANE_WHITE} />
    </group>
  );
}

export function MobilityAidProp({ state }: { state: MobilityState }) {
  return state.aid === 'wheelchair' ? <Wheelchair state={state} /> : <LongCane state={state} />;
}

// ---------------------------------------------------------------------------
// Vibrating alert pager
// ---------------------------------------------------------------------------

const PAGER_CASE = new THREE.MeshStandardMaterial({
  name: 'alert-pager-case',
  color: '#202326',
  roughness: 0.6,
});
/** The pager's indicator is a light source: unlit, so it reads at night. */
const PAGER_LED_IDLE = new THREE.MeshBasicMaterial({ name: 'alert-pager-led', color: '#1f7a3a' });
const PAGER_LED_ALERT = new THREE.MeshBasicMaterial({
  name: 'alert-pager-led-alert',
  color: '#ff3b2f',
});
const _hips = new THREE.Vector3();

/**
 * A pager clipped to the belt on the left hip. It follows the Hips bone of the
 * body it is mounted beside, and its lamp shows red while an alarm is
 * signalling (the vibration itself is what the person feels; the AI confirms
 * it was delivered, aiAccommodation.ts).
 */
export function AlertPager() {
  const group = useRef<THREE.Group>(null);
  const led = useRef<THREE.Mesh>(null);
  const hips = useRef<THREE.Object3D | null>(null);
  const geometry = useMemo(() => {
    const body = mergeParts([
      new RoundedBoxGeometry(0.06, 0.085, 0.026, 2, 0.006),
      // Top LCD status bezel collar and twin side acknowledge buttons.
      new RoundedBoxGeometry(0.046, 0.026, 0.005, 1, 0.002).translate(0, 0.014, 0.013),
      new RoundedBoxGeometry(0.005, 0.014, 0.009, 1, 0.0015).translate(0.031, 0.016, 0),
      new RoundedBoxGeometry(0.005, 0.012, 0.009, 1, 0.0015).translate(0.031, -0.004, 0),
      // Rear belt clip arm.
      new RoundedBoxGeometry(0.022, 0.058, 0.006, 1, 0.002).translate(0, -0.002, -0.017),
    ]);
    const lamp = new RoundedBoxGeometry(0.018, 0.01, 0.006, 1, 0.002).translate(0, 0.03, 0.015);
    return { body, lamp };
  }, []);
  useEffect(
    () => () => {
      geometry.body.dispose();
      geometry.lamp.dispose();
    },
    [geometry]
  );
  useFrame(({ clock }) => {
    const node = group.current,
      root = node?.parent;
    if (!node || !root) return;
    if (!hips.current || !hips.current.parent) hips.current = root.getObjectByName('Hips') ?? null;
    if (!hips.current) {
      node.visible = false;
      return;
    }
    node.visible = true;
    hips.current.getWorldPosition(_hips);
    root.worldToLocal(_hips);
    node.position.set(_hips.x + 0.17, _hips.y - 0.02, _hips.z + 0.02);
    if (led.current) {
      const alert = isAlarmSignalling();
      led.current.material =
        alert && Math.floor(clock.elapsedTime * 2) % 2 === 0 ? PAGER_LED_ALERT : PAGER_LED_IDLE;
    }
  });
  return (
    <group
      ref={group}
      name="alert-pager"
      rotation={[0, Math.PI / 2, 0]}
      userData={{ [SELF_PLACED]: true }}
    >
      <mesh geometry={geometry.body} material={PAGER_CASE} />
      <mesh ref={led} geometry={geometry.lamp} material={PAGER_LED_IDLE} />
    </group>
  );
}
