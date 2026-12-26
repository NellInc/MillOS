/**
 * THE AMBER BEACONS ON THE MILLS AND THE PACKERS (art entry B6, the lights), and
 * the clock that drives them and the work lights through a stop.
 *
 * What the light does to the hall is worked out in `shaders/hallAlarmLight.ts`;
 * this component hangs the lamps it comes from, one on an arm off the front of
 * each bank of mills and one on each packer's casing, and writes `HALL_ALARM`
 * each frame. The drums turn on the render clock. In an emergency stop the work
 * lights go down a little and the beacons come up. When the stop is cleared the
 * beacons go out, the work lights come half way back, and the rest waits for
 * RESTART LINE (D-096), like the machines.
 *
 * Reduced motion: the drums stand still and the lamps burn evenly.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  BEACON_COUNT,
  HALL_ALARM,
  HALL_BEACONS,
  HALL_DIP,
  MILL_BEACON,
  beaconAngle,
  beaconAt,
} from '../../shaders/hallAlarmLight';
import { HALL_FILL_UNDO } from '../../shaders/interiorLighting';
import { selectRestartPending, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { applyWorldSurface } from '../../utils/worldSurface';

/** Metres from the hall's middle past which the fittings are a few pixels and are left out. */
const SEEN_WITHIN = 110;
const LENS = { radius: 0.14, height: 0.25 } as const;
/**
 * The glow round a lit lamp, in metres, and how far before the lens it is drawn. Glare keeps
 * its size in the eye while the lamp shrinks: past `from` metres the glow widens by itself
 * again every `every` metres, up to `widest`, so a stop shows from across the hall. It thins
 * as it widens, down to `far` of its strength, or the lamp and its machine are lost in a
 * haze; and in a sunlit hall it is `day` as wide and as strong as at night.
 */
const HALO = {
  radius: 0.8,
  before: 0.2,
  from: 10,
  every: 26,
  widest: 2,
  far: 0.55,
  day: { wide: 0.66, strong: 0.6 },
} as const;

/** Seconds the light takes to follow a stop and a start. A lamp dies faster than it warms. */
const EASE = { down: 0.5, up: 1.6, beacon: 0.45 } as const;

/** Moves `value` towards `target` by a share of the time that has passed. */
export function follow(value: number, target: number, seconds: number, ease: number): number {
  const next = target + (value - target) * Math.exp(-Math.max(0, seconds) / ease);
  return Math.abs(next - target) < 0.002 ? target : next;
}

/** How far the work lights are down: all the way in a stop, part of it in a drill or until the restart. */
export const dipFor = (stopped: boolean, waiting: boolean): number =>
  stopped ? 1 : waiting ? HALL_DIP.waiting / HALL_DIP.stopped : 0;

const paint = (geometry: THREE.BufferGeometry, colour: string) => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const c = new THREE.Color(colour);
  const count = flat.getAttribute('position').count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) values.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return flat;
};

const IRON = '#262b2e';
const HOUSING = '#1d2225';
const LENS_OFF = '#4f2208';

/**
 * The beacon that goes with the machine a cutaway has opened, or -1. A packer's stands on
 * the casing that is taken away. A mill's hangs before the rolls: from where the lesson
 * asks which of them turns faster, it hid a quarter of the back one.
 */
export function beaconTakenBy(inspected: string | null): number {
  const { rollerMills, packers } = SITE_LAYOUT.machines;
  return [...rollerMills, ...packers].findIndex(({ id }) => id === inspected);
}

/**
 * Every beacon where it hangs but the one `without`, in one piece: base, amber lens and
 * cap, and a mill's arm and its brace.
 */
export function beaconFittings(without = -1): THREE.BufferGeometry {
  const { radius: r, height: h } = LENS;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < BEACON_COUNT; i++) {
    if (i === without) continue;
    const [x, y, z] = beaconAt(i);
    const put = (geometry: THREE.BufferGeometry, colour: string) =>
      parts.push(paint(geometry.translate(x, y, z), colour));
    const foot = -h / 2 - 0.09;
    put(
      new THREE.CylinderGeometry(r * 1.12, r * 1.2, 0.09, 18).translate(0, foot + 0.045, 0),
      HOUSING
    );
    put(new THREE.CylinderGeometry(r * 0.92, r, h, 18, 1, true), LENS_OFF);
    put(
      new THREE.SphereGeometry(r * 0.92, 18, 5, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.4, 1) // under the lit skin's cap, or it shows through from the gallery
        .translate(0, h / 2, 0),
      LENS_OFF
    );
    if (i < HALL_BEACONS.mills.count) {
      // From the post's front face: the arm on a small plate, and a brace on another. One plate as
      // wide as the post looked like the post itself changing colour.
      const post = 0.093 - MILL_BEACON.z;
      const reach = 0.12 - post;
      for (const [tall, down] of [
        [0.13, 0.04],
        [0.1, 0.44],
      ])
        put(new THREE.BoxGeometry(0.105, tall, 0.02).translate(0, foot - down, post + 0.01), IRON);
      put(
        new THREE.BoxGeometry(0.07, 0.05, reach).translate(0, foot - 0.025, post + reach / 2),
        IRON
      );
      put(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.02, 18).translate(0, foot, 0), IRON);
      const rise = 0.42;
      const out = reach * 0.72;
      put(
        new THREE.BoxGeometry(0.045, 0.035, Math.hypot(rise, out))
          .rotateX(-Math.atan2(rise, out))
          .translate(0, foot - 0.04 - rise / 2, post + out / 2),
        IRON
      );
    } else {
      put(new THREE.CylinderGeometry(0.035, 0.05, 0.2, 12).translate(0, foot - 0.1, 0), IRON);
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return merged;
}

/** The lit lens, a skin just outside the dark one: ribbed, brightest at the height of its bulb. */
function lensGeometry(): THREE.BufferGeometry {
  const { radius: r, height: h } = LENS;
  const ribs = 6;
  // Radius, height, light, and how much of the bulb shows: up the ribbed side, then over the cap.
  const section: [number, number, number, number][] = [];
  for (let i = 0; i <= ribs * 2; i++) {
    const t = i / (ribs * 2);
    const bulb = Math.exp(-(((t - 0.52) / 0.2) ** 2));
    section.push([
      r * (1.03 - 0.08 * t + (i % 2 ? 0.02 : 0)),
      h * (t - 0.5) * 0.98,
      (i % 2 ? 0.62 : 0.4) + 0.85 * bulb,
      bulb * bulb,
    ]);
  }
  for (const a of [25, 50, 72, 90]) {
    const angle = (a * Math.PI) / 180;
    section.push([
      r * 0.95 * Math.cos(angle),
      h * 0.49 + r * 0.56 * Math.sin(angle),
      0.42 - 0.1 * Math.sin(angle),
      0,
    ]);
  }
  const lens = new THREE.LatheGeometry(
    section.map(([radius, height]) => new THREE.Vector2(Math.max(radius, 0), height)),
    18
  );
  const count = lens.getAttribute('position').count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [, , light, bulb] = section[i % section.length];
    // The bulb itself is near white, so the lamp stays to be seen inside its own glow.
    values.set([light, light * (1 + 1.4 * bulb), light * (1 + 50 * bulb)], i * 3);
  }
  lens.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return lens;
}

/** A soft round glow, bright in the middle and gone at the edge. */
function haloGeometry(): THREE.BufferGeometry {
  const rings = 7;
  const sides = 28;
  const position: number[] = [];
  const color: number[] = [];
  const corner = (ring: number, side: number) => {
    const t = ring / rings;
    const a = (side / sides) * Math.PI * 2;
    position.push(Math.cos(a) * t * HALO.radius, Math.sin(a) * t * HALO.radius, 0);
    const lit = (1 - t) ** 2.4;
    color.push(lit, lit, lit);
  };
  for (let ring = 0; ring < rings; ring++)
    for (let side = 0; side < sides; side++) {
      corner(ring, side);
      corner(ring + 1, side);
      corner(ring + 1, side + 1);
      if (!ring) continue;
      corner(ring, side);
      corner(ring + 1, side + 1);
      corner(ring, side + 1);
    }
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  halo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return halo;
}

const LENS_LIT = new THREE.Color().setRGB(1.75, 0.55, 0.015);
const HALO_LIT = new THREE.Color().setRGB(0.8, 0.31, 0.03);

export function HallAlarm() {
  const reducedMotion = useReducedMotion();
  const drill = useGameSimulationStore((state) => state.emergencyDrillMode);
  // A drill is a check of the exits, and the signs over the doors speak for it (D-010, A16):
  // the work lights go half way down with the line, the beacons stay dark.
  const stopped = useGameSimulationStore((state) => state.emergencyActive) && !drill;
  const waiting = useGameSimulationStore(selectRestartPending) || drill;
  const taken = useProcessInspectionStore((state) => beaconTakenBy(state.active?.id ?? null));
  const fittings = useMemo(() => beaconFittings(taken), [taken]);
  const root = useRef<THREE.Group>(null);
  const level = useRef(0);
  const lit = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(
    () => ({
      lens: lensGeometry(),
      halo: haloGeometry(),
      paint: applyWorldSurface(
        new THREE.MeshStandardMaterial({
          name: 'hall-beacon',
          vertexColors: true,
          roughness: 0.42,
          metalness: 0,
        }),
        'painted'
      ),
      lensLit: new THREE.MeshBasicMaterial({ name: 'hall-beacon-lens', vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({
        name: 'hall-beacon-halo',
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    }),
    []
  );
  const scratch = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      colour: new THREE.Color(),
      at: Array.from({ length: BEACON_COUNT }, (_, i) => new THREE.Vector3(...beaconAt(i))),
      place: new THREE.Vector3(),
      size: new THREE.Vector3(1, 1, 1),
    }),
    []
  );

  useEffect(() => {
    for (const mesh of [lit.current, halos.current]) {
      if (!mesh) continue;
      scratch.at.forEach((at, i) =>
        mesh.setMatrixAt(i, scratch.matrix.makeTranslation(at.x, at.y, at.z))
      );
      mesh.computeBoundingSphere();
      if (taken >= 0) mesh.setMatrixAt(taken, scratch.matrix.makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, [scratch, taken]);

  useEffect(() => () => fittings.dispose(), [fittings]);

  useEffect(
    () => () => {
      HALL_ALARM.x = HALL_ALARM.y = HALL_ALARM.z = HALL_ALARM.w = 0;
      for (const part of Object.values(parts)) part.dispose();
    },
    [parts]
  );

  useFrame(({ camera, clock }, delta) => {
    const seconds = Math.min(delta, 0.25);
    const dip = dipFor(stopped, waiting);
    HALL_ALARM.z = follow(HALL_ALARM.z, dip, seconds, dip > HALL_ALARM.z ? EASE.down : EASE.up);
    level.current = follow(level.current, stopped ? 1 : 0, seconds, EASE.beacon);
    const { day, night } = HALL_BEACONS.gain;
    HALL_ALARM.x = level.current * (day + (night - day) * HALL_FILL_UNDO.key.y);
    HALL_ALARM.w = reducedMotion ? 1 : 0;
    const eye = camera.position;
    if (root.current) root.current.visible = Math.hypot(eye.x, eye.y, eye.z) < SEEN_WITHIN;
    if (!lit.current || !halos.current) return;
    const on = level.current;
    lit.current.visible = halos.current.visible = on > 0;
    if (on <= 0) return;
    const turn = reducedMotion ? 0 : ((clock.elapsedTime / HALL_BEACONS.period) % 1) * Math.PI * 2;
    HALL_ALARM.y = turn;
    const { matrix, colour, at, place, size } = scratch;
    const dark = HALL_FILL_UNDO.key.y;
    const wideNow = HALO.day.wide + (1 - HALO.day.wide) * dark;
    const strongNow = HALO.day.strong + (1 - HALO.day.strong) * dark;
    for (let i = 0; i < BEACON_COUNT; i++) {
      const angle = beaconAngle(i, turn);
      const dx = eye.x - at[i].x;
      const dz = eye.z - at[i].z;
      // The lens flares as a beam comes round to whoever is looking.
      const off = Math.abs(dx * Math.sin(angle) - dz * Math.cos(angle)) / Math.hypot(dx, dz, 0.01);
      const flare = reducedMotion ? 0.45 : Math.exp(-off * off * 9);
      lit.current.setColorAt(i, colour.copy(LENS_LIT).multiplyScalar(on * (0.55 + 0.45 * flare)));
      place.copy(eye).sub(at[i]);
      const away = Math.max(place.length(), 0.01);
      const wide = Math.min(1 + Math.max(0, away - HALO.from) / HALO.every, HALO.widest);
      const thin = 1 - ((1 - HALO.far) * (wide - 1)) / (HALO.widest - 1);
      size.setScalar(i === taken ? 0 : wide * wideNow);
      place.multiplyScalar(HALO.before / away).add(at[i]);
      halos.current.setMatrixAt(i, matrix.compose(place, camera.quaternion, size));
      halos.current.setColorAt(
        i,
        colour.copy(HALO_LIT).multiplyScalar(on * thin * strongNow * (0.3 + 0.7 * flare))
      );
    }
    halos.current.instanceMatrix.needsUpdate = true;
    if (lit.current.instanceColor) lit.current.instanceColor.needsUpdate = true;
    if (halos.current.instanceColor) halos.current.instanceColor.needsUpdate = true;
  });

  return (
    <group ref={root} name="hall-alarm-beacons">
      <mesh name="hall-beacons" geometry={fittings} material={parts.paint} dispose={null} />
      <instancedMesh
        ref={lit}
        name="hall-beacon-lenses"
        args={[parts.lens, parts.lensLit, BEACON_COUNT]}
        visible={false}
        dispose={null}
      />
      <instancedMesh
        ref={halos}
        name="hall-beacon-halos"
        args={[parts.halo, parts.glow, BEACON_COUNT]}
        visible={false}
        dispose={null}
      />
    </group>
  );
}
