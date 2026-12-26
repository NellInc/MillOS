/**
 * The drop yard at work (art entry D5): two empty trailers, a free bay, and the
 * mill's yard tractor moving them between the three. `yardShunt.ts` says where
 * everything is at any second; this keeps the clock and draws it.
 *
 * The round runs on plant time, like the lorries, so pausing the plant stops
 * it. It waits for anyone within a few metres, and a safety stop holds it.
 * `setVisualTerm('yardShuntAt', 0.12)` stands it at that part of the round.
 */
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getRuntimeMode } from '../../runtime/runtimeMode';
import { visualTerm } from '../../runtime/visualTerms';
import { plantTimeScale } from '../../simulation/pace';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';
import { DrivingSeat } from '../scenery/DrivingSeat';
import { artOn } from '../../runtime/artSwitches';
import { useDrawnFromTheStart } from './drawnFromTheStart';
import { TractorBadge } from './MillSign';
import {
  HollowParkedTrailers,
  trailerBounds,
  type HollowTrailerPlacement,
  type ParkedTrailerKit,
} from './HollowTrailer';
import { TRAILER_LINES } from './hollowTrailerParts';
import {
  SHUNT_BAYS,
  SHUNT_FIRST_BAYS,
  shuntFirstSecond,
  shuntPose,
  shuntRoundSeconds,
  YARD_TRACTOR,
} from './yardShunt';
import { metresToMovingShunt, yardShuntNow } from './yardShuntNow';
import {
  LAMP_Z,
  YARD_TRACTOR_BEACON,
  YARD_TRACTOR_BOOM,
  YARD_TRACTOR_DRIVER,
  YARD_TRACTOR_LINES,
  YARD_TRACTOR_STOWED,
  YARD_TRACTOR_WHEELS,
  yardDriverStandIn,
  yardTractorBody,
  yardTractorBoom,
  yardTractorFar,
  yardTractorLines,
  yardTractorPlate,
  yardTractorStowedLines,
  yardTractorWheel,
} from './yardTractorGeometry';

const MATERIALS = {
  paint: applyVehicleSurface(
    new THREE.MeshPhysicalMaterial({
      name: 'yard-tractor-paint',
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.5,
      metalness: 0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
    }),
    { grime: 0.8, grimeCeiling: 1.9, weatherWet: true }
  ),
  matt: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'yard-tractor-matt',
      vertexColors: true,
      roughness: 0.78,
      metalness: 0,
    }),
    'vehicle',
    { weatherWet: true }
  ),
  glass: new THREE.MeshStandardMaterial({
    name: 'yard-tractor-glass',
    color: '#8ea6a8',
    transparent: true,
    opacity: 0.22,
    roughness: 0.06,
    metalness: 0,
    depthWrite: false,
  }),
  headlamp: new THREE.MeshStandardMaterial({
    name: 'yard-tractor-headlamp',
    color: '#fff6df',
    emissive: '#ffe9bd',
    roughness: 0.2,
  }),
  work: new THREE.MeshStandardMaterial({
    name: 'yard-tractor-work-lamp',
    color: '#f4f6f4',
    emissive: '#f4f8ff',
    roughness: 0.2,
  }),
  beacon: new THREE.MeshStandardMaterial({
    name: 'yard-tractor-beacon',
    color: '#c96a10',
    emissive: '#ff8a1a',
    roughness: 0.25,
  }),
} as const;

const pair = (make: (side: -1 | 1) => THREE.BufferGeometry) => {
  const [a, b] = [make(-1).toNonIndexed(), make(1).toNonIndexed()];
  const both = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const [p, q] = [a.attributes[name], b.attributes[name]];
    const values = new Float32Array(p.array.length + q.array.length);
    values.set(p.array);
    values.set(q.array, p.array.length);
    both.setAttribute(name, new THREE.BufferAttribute(values, p.itemSize));
  }
  a.dispose();
  b.dispose();
  return both;
};
/** Lit faces, a hair in front of the lenses the body already has. */
const HEADLAMPS = pair((s) =>
  new THREE.CircleGeometry(0.066, 18).translate(s * 0.96, 1.11, LAMP_Z + 0.033)
);
const WORK_LAMPS = pair((s) =>
  new THREE.PlaneGeometry(0.12, 0.08).rotateY(Math.PI).translate(-0.52 + s * 0.42, 2.92, 0.894)
);
const BEACON = new THREE.CylinderGeometry(0.052, 0.062, 0.11, 16, 1).translate(
  ...YARD_TRACTOR_BEACON
);

/** A soft mask in the green channel, which is where three reads an alpha map. */
const mask = (width: number, height: number, at: (u: number, v: number) => number) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const value = 255 * THREE.MathUtils.clamp(at((x + 0.5) / width, (y + 0.5) / height), 0, 1);
      data.fill(Math.round(value), (y * width + x) * 4, (y * width + x) * 4 + 3);
      data[(y * width + x) * 4 + 3] = 255;
    }
  const texture = createLinearDataTexture(data, width, height);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
};
const FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/**
 * The shade beneath a low vehicle, whatever the hour: the sky does not reach
 * there and Medium runs no ambient occlusion. Absence of light, so it is unlit.
 */
const SHADE = new THREE.MeshBasicMaterial({
  name: 'yard-vehicle-shade',
  color: '#000000',
  alphaMap: mask(32, 64, (u, v) => {
    const edge = (t: number, soft: number) =>
      THREE.MathUtils.smoothstep(0.5 - Math.abs(t - 0.5), 0, soft);
    return edge(u, 0.3) * edge(v, 0.12);
  }),
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});
/** Its patches: how wide and long, and how far behind the vehicle's origin its middle lies. */
const SHADES = { tractor: [3.1, 7.2, 0.45], trailer: [3.5, 12.6, -5.75] } as const;
const SHADE_Y = FLOOR_LAYERS.truckMarkings + 0.004;
/** What the two headlamps lay on the ground ahead, after dark. */
const POOL = new THREE.MeshBasicMaterial({
  name: 'yard-tractor-lamplight',
  color: '#ffdca0',
  alphaMap: mask(48, 64, (u, v) => {
    // v runs away from the tractor; each lamp's patch widens as it goes.
    const far = 1 - v;
    const lobe = (c: number) => Math.exp(-(((u - c) / (0.1 + 0.12 * far)) ** 2));
    const along =
      THREE.MathUtils.smoothstep(far, 0, 0.22) *
      (1 - THREE.MathUtils.smoothstep(far, 0.12, 1)) ** 1.5;
    return (lobe(0.36) + lobe(0.64)) * 0.75 * along;
  }),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});
const POOL_SIZE = [5.2, 8.5] as const;

/** Beyond this the tractor is its plain shape: from outside, and from inside the hall through its glass. */
const PLAIN = 75;
const PLAIN_INDOORS = 28;
const inHall = ({ x, y, z }: THREE.Vector3) => Math.abs(x) < 40 && Math.abs(z) < 48 && y < 16;
/** Metres to the camera at which the small parts and the driver's own body stop being drawn. */
const NEAR = 62;
const DRIVER = 48;
/** How close anything may come before it waits, and how far off it must go again. */
const KEEP_CLEAR = 4;
/** Below 1, the part of the round to stand at. */
const PINNED = visualTerm('yardShuntAt');
const PLACEMENTS: readonly HollowTrailerPlacement[] = [
  {
    position: [SHUNT_BAYS[SHUNT_FIRST_BAYS[0]].x, 0, SHUNT_BAYS[SHUNT_FIRST_BAYS[0]].z],
    rotation: 0,
    haulier: 'flourExpress',
  },
  {
    position: [SHUNT_BAYS[SHUNT_FIRST_BAYS[1]].x, 0, SHUNT_BAYS[SHUNT_FIRST_BAYS[1]].z],
    rotation: 0,
    haulier: 'bakery',
  },
];
const MOVES = { dynamic: true, noStaticBatch: true } as const;

/** The round's clock. It outlives a remount, so leaving and coming back finds the yard as it was. */
const clock = { seconds: Number.NaN, rate: 1 };

/** Mounted inside the drop yard's group, whose origin is the middle of its pad. */
export function YardShunt({ kit }: { readonly kit: ParkedTrailerKit }) {
  const tractor = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(tractor);
  const near = useRef<THREE.Group>(null);
  const boom = useRef<THREE.Mesh>(null);
  const plate = useRef<THREE.Mesh>(null);
  const work = useRef<THREE.Mesh>(null);
  const lines = useRef<THREE.Mesh>(null);
  const stowed = useRef<THREE.Mesh>(null);
  const standIn = useRef<THREE.Mesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const whole = useRef<THREE.Group>(null);
  const far = useRef<THREE.Mesh>(null);
  const shades = useRef<THREE.InstancedMesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const [driver, setDriver] = useState(false);
  const reduced = useReducedMotion();
  const crew = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const own = useMemo(() => {
    const mode = getRuntimeMode();
    return {
      /** A plain benchmark frame shows the same second every time. */
      held: mode.benchmark && !mode.motionCapture,
      drawn: Number.NaN,
      version: { current: 0 },
      cue: { rimTurn: 0, lookYaw: 0 },
      eye: new THREE.Vector3(),
      bounds: new THREE.Sphere(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
      matrix: new THREE.Matrix4(),
      scale: new THREE.Vector3(),
    };
  }, []);
  const live = useMemo(() => ({ poses: yardShuntNow.pose.trailers, version: own.version }), [own]);

  useMemo(() => {
    if (!Number.isFinite(clock.seconds)) clock.seconds = shuntFirstSecond();
    shuntPose(clock.seconds, yardShuntNow.pose);
  }, []);
  useEffect(() => {
    yardShuntNow.present = true;
    return () => {
      yardShuntNow.present = false;
    };
  }, []);

  const writeWheels = (steer: number, roll: number) => {
    const mesh = wheels.current;
    if (!mesh) return;
    YARD_TRACTOR_WHEELS.forEach(([x, z, side, steers], i) => {
      // The hub faces +x; the other side's wheel is turned half round, so it
      // must roll the other way about its own axle to go the same way.
      own.euler.set(side > 0 ? roll : -roll, (steers ? steer : 0) + (side > 0 ? 0 : Math.PI), 0);
      own.matrix.makeRotationFromEuler(own.euler).setPosition(x, YARD_TRACTOR.wheelRadius, z);
      mesh.setMatrixAt(i, own.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  /** The shade goes along with each of the three. */
  const writeShades = () => {
    const mesh = shades.current;
    if (!mesh) return;
    const { pose } = yardShuntNow;
    const put = (i: number, x: number, z: number, yaw: number, size: readonly number[]) => {
      const [width, length, ahead] = size;
      own.matrix.makeRotationY(yaw);
      own.matrix.scale(own.scale.set(width, 1, length));
      own.matrix.setPosition(x + ahead * Math.sin(yaw), SHADE_Y, z + ahead * Math.cos(yaw));
      mesh.setMatrixAt(i, own.matrix);
    };
    put(0, pose.x, pose.z, pose.yaw, SHADES.tractor);
    pose.trailers.forEach((t, i) => put(1 + i, t.x, t.z, t.yaw, SHADES.trailer));
    mesh.instanceMatrix.needsUpdate = true;
    // Round the trailers, and as far again as the tractor stands out of that.
    const bounds = trailerBounds(pose.trailers, own.bounds);
    const { center } = bounds;
    bounds.radius = Math.max(bounds.radius, Math.hypot(pose.x - center.x, pose.z - center.z) + 5);
    mesh.boundingSphere = bounds;
  };
  useLayoutEffect(() => {
    writeShades();
    writeWheels(yardShuntNow.pose.steer, yardShuntNow.pose.roll);
    wheels.current?.computeBoundingSphere();
    wheels.current?.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Once, on mount: every frame writes them after that.
  }, []);

  useFrame(({ camera, clock: render }, delta) => {
    const body = tractor.current;
    if (!body?.parent) return;
    const { pose } = yardShuntNow;
    const game = useGameSimulationStore.getState();

    // ---- The clock ----
    if (PINNED.value < 1) clock.seconds = Math.max(0, PINNED.value) * shuntRoundSeconds();
    else if (own.held) clock.seconds = shuntFirstSecond();
    else if (game.gameSpeed > 0) {
      let clear = !selectSafetyHoldActive(game);
      if (clear && firstPersonPose.active)
        clear = metresToMovingShunt(firstPersonPose.x, firstPersonPose.z) > KEEP_CLEAR;
      if (clear)
        for (const other of positionRegistry.getAllEntities())
          if (metresToMovingShunt(other.x, other.z) < KEEP_CLEAR) {
            clear = false;
            break;
          }
      const step = Math.min(delta, 0.1);
      clock.rate = THREE.MathUtils.damp(clock.rate, clear ? 1 : 0, 5, step);
      if (!clear && clock.rate < 0.02) clock.rate = 0;
      // At a faster pace the moves come round sooner; the tractor is never seen to race.
      const pace = Math.min(2, plantTimeScale(game.gameSpeed));
      clock.seconds = (clock.seconds + step * clock.rate * pace) % shuntRoundSeconds();
    }

    // ---- Where everything is ----
    if (clock.seconds !== own.drawn) {
      const held = pose.coupled;
      shuntPose(clock.seconds, pose);
      if (pose.coupled >= 0 || held >= 0 || PINNED.value < 1 || Number.isNaN(own.drawn))
        own.version.current += 1;
      own.drawn = clock.seconds;
      body.position.set(pose.x, 0, pose.z);
      body.rotation.y = pose.yaw;
      writeWheels(pose.steer, pose.roll);
      writeShades();
    }

    // ---- How much of it to draw ----
    own.eye.copy(camera.position);
    body.parent.worldToLocal(own.eye);
    const distance = Math.hypot(own.eye.x - pose.x, own.eye.y, own.eye.z - pose.z);
    const plain = distance > (inHall(camera.position) ? PLAIN_INDOORS : PLAIN);
    // Every part is drawn once with the first picture, whichever will be wanted.
    const first = waiting.current;
    const seat = !plain && distance < DRIVER + (driver ? 8 : 4);
    if (seat !== driver) setDriver(seat);
    if (standIn.current) standIn.current.visible = first || (distance >= DRIVER && !plain);
    if (whole.current) whole.current.visible = first || !plain;
    if (far.current) far.current.visible = first || plain;
    const dusk = EXTERIOR_LAMP_LEVEL.value;
    if (pool.current) {
      POOL.opacity = 0.3 * dusk;
      pool.current.visible = first || (dusk > 0.02 && !plain);
    }
    if (!near.current) return;
    near.current.visible = first || (distance < NEAR && !plain);
    if (!near.current.visible) return;

    // ---- Near only ----
    const { y, z, reach } = YARD_TRACTOR_BOOM;
    if (plate.current) plate.current.position.y = pose.plate;
    if (boom.current) {
      boom.current.position.set(0, y, z);
      boom.current.rotation.x = Math.asin((pose.plate - 0.085 - y) / reach);
    }
    // The air and light lines run out to the trailer as its nose comes up, and
    // follow it through the bends.
    if (lines.current) {
      const out = THREE.MathUtils.smoothstep(
        pose.plate,
        YARD_TRACTOR.plateMeets,
        YARD_TRACTOR.plateUp - 0.01
      );
      lines.current.visible = first || (pose.coupled >= 0 && out > 0.02);
      // The same three lines: what runs out is no longer hanging on the rail.
      if (stowed.current) {
        const hung = pose.coupled >= 0 ? 1 - out : 1;
        stowed.current.visible = first || hung > 0.05;
        stowed.current.scale.y = hung;
      }
      if (lines.current.visible && pose.coupled >= 0) {
        const trailer = pose.trailers[pose.coupled];
        const sin = Math.sin(trailer.yaw);
        const cos = Math.cos(trailer.yaw);
        const wx = trailer.x + TRAILER_LINES.x * cos + TRAILER_LINES.z * sin - pose.x;
        const wz = trailer.z - TRAILER_LINES.x * sin + TRAILER_LINES.z * cos - pose.z;
        const from = YARD_TRACTOR_LINES;
        const ts = Math.sin(pose.yaw);
        const tc = Math.cos(pose.yaw);
        const dx = wx * tc - wz * ts - from.x;
        const dz = wx * ts + wz * tc - from.z;
        const dy = TRAILER_LINES.y + trailer.lift - from.y;
        const flat = Math.hypot(dx, dz);
        lines.current.rotation.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, 'YXZ');
        lines.current.scale.set(1, 1, Math.hypot(flat, dy) * out);
      }
    }
    const reversing = pose.speed < -0.01 || (pose.act === 'gear' && pose.coupled >= 0);
    // Over the shoulder and down the trailer going back; into the bend going forward.
    own.cue.rimTurn = THREE.MathUtils.clamp(pose.steer * 0.95, -0.52, 0.52);
    own.cue.lookYaw =
      pose.speed < -0.01 || pose.act === 'gear' || pose.act === 'lower' || pose.act === 'lift'
        ? -0.9
        : THREE.MathUtils.clamp(pose.steer * 0.8, -0.5, 0.32);
    MATERIALS.headlamp.emissiveIntensity = 0.12 + 2.4 * dusk;
    MATERIALS.work.emissiveIntensity = 0.7 + 1.6 * dusk;
    if (work.current) work.current.visible = first || reversing;
    const working = pose.act !== 'rest';
    MATERIALS.beacon.emissiveIntensity = !working
      ? 0.1
      : reduced
        ? 1.1
        : 0.35 + 1.5 * (0.5 + 0.5 * Math.sin(render.elapsedTime * Math.PI * 1.6)) ** 2;
    // Before the trailers' own hook: a child's comes first at the same priority.
  }, -1);

  const shape = yardTractorBody();
  return (
    <>
      <HollowParkedTrailers placements={PLACEMENTS} kit={kit} doorsBack live={live} />
      <instancedMesh
        ref={shades}
        name="yard-vehicle-shades"
        args={[FLAT, SHADE, 3]}
        renderOrder={RENDER_ORDER.floorMarkings + 1}
        userData={MOVES}
        dispose={null}
      />
      <group ref={tractor} name="yard-tractor" userData={MOVES} dispose={null}>
        <mesh
          ref={far}
          name="yard-tractor-far"
          geometry={yardTractorFar()}
          material={MATERIALS.matt}
          visible={false}
          castShadow
          receiveShadow
        />
        <mesh
          ref={pool}
          name="yard-tractor-lamplight"
          geometry={FLAT}
          material={POOL}
          position={[0, SHADE_Y + 0.004, LAMP_Z + POOL_SIZE[1] / 2]}
          scale={[POOL_SIZE[0], 1, POOL_SIZE[1]]}
          renderOrder={RENDER_ORDER.floorMarkings + 2}
          visible={false}
        />
        <group ref={whole} name="yard-tractor-whole">
          <mesh
            name="yard-tractor-paint"
            geometry={shape.paint}
            material={MATERIALS.paint}
            castShadow
            receiveShadow
          />
          <mesh
            name="yard-tractor-matt"
            geometry={shape.matt}
            material={MATERIALS.matt}
            receiveShadow
          />
          <instancedMesh
            ref={wheels}
            name="yard-tractor-wheels"
            args={[yardTractorWheel(), MATERIALS.matt, YARD_TRACTOR_WHEELS.length]}
            castShadow
            receiveShadow
          />
        </group>
        <group ref={near} name="yard-tractor-near">
          <mesh ref={boom} geometry={yardTractorBoom()} material={MATERIALS.matt} receiveShadow />
          <mesh
            ref={plate}
            geometry={yardTractorPlate()}
            material={MATERIALS.matt}
            position={[0, YARD_TRACTOR.plateDown, -YARD_TRACTOR.hitch]}
            receiveShadow
          />
          <mesh
            ref={lines}
            name="yard-tractor-lines"
            geometry={yardTractorLines()}
            material={MATERIALS.matt}
            position={[YARD_TRACTOR_LINES.x, YARD_TRACTOR_LINES.y, YARD_TRACTOR_LINES.z]}
            visible={false}
          />
          <mesh
            ref={stowed}
            name="yard-tractor-lines-stowed"
            geometry={yardTractorStowedLines()}
            material={MATERIALS.matt}
            position={[...YARD_TRACTOR_STOWED]}
          />
          {artOn('D14') && <TractorBadge />}
          <mesh geometry={HEADLAMPS} material={MATERIALS.headlamp} />
          <mesh ref={work} geometry={WORK_LAMPS} material={MATERIALS.work} visible={false} />
          <mesh geometry={BEACON} material={MATERIALS.beacon} />
          <mesh
            name="yard-tractor-glass"
            geometry={shape.glass}
            material={MATERIALS.glass}
            renderOrder={RENDER_ORDER.vehicleGlass}
          />
        </group>
        {crew && (
          <mesh
            ref={standIn}
            name="yard-tractor-driver-far"
            geometry={yardDriverStandIn()}
            material={MATERIALS.matt}
            visible={false}
          />
        )}
        {driver && (
          <Suspense fallback={null}>
            <DrivingSeat
              station={YARD_TRACTOR_DRIVER}
              id="yard-tractor-driver"
              shirt={MILL_LIVERY.green}
              cue={own.cue}
            />
          </Suspense>
        )}
      </group>
    </>
  );
}
