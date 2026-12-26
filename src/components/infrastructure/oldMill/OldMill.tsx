/**
 * The spiral stair at the west end of the gallery, and the old mill's stones,
 * line shaft and flywheel kept in the bay at its foot (art report B20).
 *
 * Nothing here is captioned (D-012). Across the hall it is two draws: all the
 * still work in one mesh, and the wheel (with B25 a third, the engine's rod). Within a few strides the pierced
 * treads, nuts, laced belts and the turning line shaft take over.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FLYWHEEL, LINE_SHAFT, OLD_ENGINE_ON } from '../../../constants/oldMillLayout';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { clampFrameDelta } from '../../../simulation/lineFlow';
import { plantTimeScale } from '../../../simulation/pace';
import { useForkliftDriveStore } from '../../../stores/forkliftDriveStore';
import { galleryStair } from '../../../stores/galleryStair';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { route42 } from '../../../stores/route42Ride';
import { useUIStore } from '../../../stores/uiStore';
import { useWheelchairMode } from '../../../stores/wheelchairMode';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { DistanceLod } from '../../performance/DistanceLod';
import { ENGINE, enginePose, GOVERNOR, GOVERNOR_TURNS } from './engineMotion';
import { Ironwork } from './ironwork';
import {
  addEngineLagging,
  addOldEngine,
  buildConnectingRod,
  buildCrosshead,
  buildGovernor,
} from './oldEngineGeometry';
import {
  addOldIron,
  addOldStone,
  addOldTimber,
  buildBeltLace,
  buildFlywheel,
  buildLineShaft,
} from './oldMachineryGeometry';
import { addStairFrame, buildStairTread, stairTreadMatrices } from './spiralStairGeometry';
import {
  LINE_TURNS,
  MOTOR_BELT,
  MOTOR_BELT_FEED,
  WHEEL_BELT,
  WHEEL_BELT_FEED,
  wheelSpeedAfter,
  wheelTurn,
  type BeltPoint,
} from './turning';

/** Metres at which the fine work gives way, and beyond which nothing turns. */
const CLOSE = 24;
const SEEN_TURNING = 90;
/** Where the detail swap is measured from. */
const HEART: [number, number, number] = [-24, 3, 16.8];
const AWAY: [number, number, number] = [-HEART[0], -HEART[1], -HEART[2]];
/** The angle every visit starts from, so that a still picture can be taken twice. */
const AT_REST = 0.42;

const place = new THREE.Object3D();
const belt: BeltPoint = { x: 0, y: 0, heading: 0 };
const pose = { pinX: 0, pinY: 0, slope: 0, crosshead: 0 };

function painted(roughness: number, metalness: number, moving = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  return applyWorldSurface(material, 'painted', {
    objectSpace: moving ? 1 : 0,
    indoorBounce: 0.85,
    // Walked on and wiped: settled flour turned every tread seen from above pale mint.
    dust: 0.03,
  }) as THREE.MeshStandardMaterial;
}

function build() {
  const still = (fine: boolean, ...work: ((g: Ironwork) => void)[]) => {
    const g = new Ironwork(fine);
    work.forEach((add) => add(g));
    return g.finish({ keepIndices: true });
  };
  const stairs = stairTreadMatrices();
  const treads = (fine: boolean) => {
    const mesh = new THREE.InstancedMesh(buildStairTread(fine), iron, stairs.length);
    stairs.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const iron = painted(0.64, 0.2),
    dry = painted(0.86, 0),
    burr = applyWorldSurface(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
      'masonry',
      // Kept indoors: no rain has run down it and nothing grows on it.
      {
        indoorBounce: 0.85,
        streak: 0,
        damp: 0,
        lichen: 0,
        grime: 0.12,
        mesoPeriod: 0.16,
        reliefMetres: 0.006,
      }
    ) as THREE.MeshStandardMaterial,
    far = painted(0.62, 0.1),
    turning = painted(0.52, 0.2, true),
    hide = painted(0.8, 0, true);
  // ART B25: the empty lists go when B25 is on for good.
  const engineIron = OLD_ENGINE_ON ? [addOldEngine] : [],
    engineWood = OLD_ENGINE_ON ? [addEngineLagging] : [];
  const near = new THREE.Group().add(
    mesh(still(true, addStairFrame), iron),
    mesh(still(true, addOldIron, ...engineIron), iron),
    mesh(still(true, addOldTimber, ...engineWood), dry),
    mesh(still(true, addOldStone), burr),
    treads(true)
  );
  const laces = new THREE.InstancedMesh(buildBeltLace(), hide, 4);
  laces.userData.dynamic = true;
  laces.frustumCulled = false;
  near.add(laces);
  const wheel = mesh(buildFlywheel(), turning),
    farWheel = mesh(buildFlywheel(false), turning),
    line = mesh(buildLineShaft(), turning);
  for (const w of [wheel, farWheel]) w.position.set(FLYWHEEL.x, FLYWHEEL.y, FLYWHEEL.z);
  line.position.set(LINE_SHAFT.x, LINE_SHAFT.y, LINE_SHAFT.driving.z);
  // Its shadow falls on the wheel's own, five metres down: not worth a draw.
  line.castShadow = false;
  near.add(wheel, line);
  const engine = OLD_ENGINE_ON
    ? {
        rod: mesh(buildConnectingRod(), turning),
        crosshead: mesh(buildCrosshead(), turning),
        governor: mesh(buildGovernor(), turning),
        // The rod still swings beside the wheel across the hall, or it would hang there.
        farRod: mesh(buildConnectingRod(false), turning),
      }
    : null;
  if (engine) {
    engine.governor.position.set(GOVERNOR.x, GOVERNOR.head, GOVERNOR.z);
    // Two small parts in the shade of the wheel: their own shadows are not worth a draw each.
    engine.crosshead.castShadow = engine.governor.castShadow = false;
    near.add(engine.rod, engine.crosshead, engine.governor);
  }
  const allTreads = (g: Ironwork) => {
    const tread = buildStairTread(false);
    for (const m of stairs) g.parts.push(tread.clone().applyMatrix4(m));
    // Nobody can follow so thin a shaft from there: it is drawn with the still work.
    g.parts.push(buildLineShaft(false).translate(...line.position.toArray()));
  };
  const distant = new THREE.Group().add(
    mesh(
      still(
        false,
        addStairFrame,
        addOldIron,
        addOldTimber,
        addOldStone,
        ...engineIron,
        ...engineWood,
        allTreads
      ),
      far
    ),
    farWheel
  );
  if (engine) distant.add(engine.farRod);
  for (const part of engine ? Object.values(engine) : []) part.userData.dynamic = true;
  near.position.set(...AWAY);
  distant.position.set(...AWAY);
  wheel.userData.dynamic = farWheel.userData.dynamic = line.userData.dynamic = true;
  wheel.name = 'old-mill-flywheel';
  line.name = 'old-mill-line-shaft';
  near.name = 'old-mill-near';
  distant.name = 'old-mill-far';
  return {
    near,
    distant,
    wheel,
    farWheel,
    line,
    laces,
    engine,
    materials: [iron, dry, burr, far, turning, hide],
  };
}

/** Puts the wheel, the line shaft and the belts' lacings where one angle says. */
export function setOldMillAngle(parts: ReturnType<typeof build>, angle: number) {
  parts.wheel.rotation.z = parts.farWheel.rotation.z = -angle;
  const { engine } = parts;
  if (engine) {
    enginePose(angle, pose);
    for (let i = 0; i < 2; i++) {
      const rod = i ? engine.farRod : engine.rod;
      rod.position.set(FLYWHEEL.x + pose.pinX, FLYWHEEL.y + pose.pinY, ENGINE.z);
      rod.rotation.z = pose.slope;
    }
    engine.crosshead.position.set(FLYWHEEL.x + pose.crosshead, FLYWHEEL.y, ENGINE.z);
    engine.governor.rotation.y = angle * GOVERNOR_TURNS;
  }
  if (!parts.near.visible) return;
  parts.line.rotation.z = -angle * LINE_TURNS;
  for (let i = 0; i < 4; i++) {
    const onWheel = i < 2;
    const run = onWheel ? WHEEL_BELT : MOTOR_BELT;
    const feed = onWheel ? WHEEL_BELT_FEED : MOTOR_BELT_FEED;
    run.at(angle * feed + (i % 2) * run.length * 0.46 + i * 0.7, belt);
    place.position.set(belt.x, belt.y, onWheel ? FLYWHEEL.pulley.z : LINE_SHAFT.driven.z);
    place.rotation.set(0, 0, belt.heading);
    place.updateMatrix();
    parts.laces.setMatrixAt(i, place.matrix);
  }
  parts.laces.instanceMatrix.needsUpdate = true;
}

/** Carries whoever is on the stair. Draws nothing. */
function StairWalker() {
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    galleryStair.install();
    return () => galleryStair.remove();
  }, []);
  useLayoutEffect(() => {
    galleryStair.reduced = reduced;
  }, [reduced]);
  useFrame(({ camera }, delta) => {
    galleryStair.update(
      camera,
      delta,
      useUIStore.getState().fpsMode,
      route42.riding || !!useForkliftDriveStore.getState().drivenId,
      useWheelchairMode.getState().enabled
    );
  });
  return null;
}

export function OldMill() {
  const parts = useMemo(build, []);
  const run = useRef({ angle: AT_REST, speed: 1, drawn: NaN, near: false });

  useEffect(
    () => () => {
      for (const root of [parts.near, parts.distant])
        root.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
          if (o instanceof THREE.InstancedMesh) o.dispose();
        });
      parts.materials.forEach((m) => m.dispose());
    },
    [parts]
  );

  useFrame(({ camera }, delta) => {
    const now = run.current;
    const game = useGameSimulationStore.getState();
    const seconds = clampFrameDelta(delta);
    const rate = plantTimeScale(game.gameSpeed);
    if (rate > 0)
      now.speed = wheelSpeedAfter(
        now.speed,
        game.emergencyActive || game.drillMetrics.active,
        seconds
      );
    now.angle += wheelTurn(now.speed, rate, seconds);
    const near = parts.near.visible;
    if (now.drawn === now.angle && now.near === near) return;
    const dx = camera.position.x - FLYWHEEL.x,
      dz = camera.position.z - FLYWHEEL.z;
    if (now.drawn === now.drawn && dx * dx + dz * dz > SEEN_TURNING ** 2) return;
    now.drawn = now.angle;
    now.near = near;
    setOldMillAngle(parts, now.angle);
  });

  return (
    <group name="old-mill">
      <StairWalker />
      <DistanceLod distances={[0, CLOSE]} hysteresis={0.08} position={HEART}>
        <primitive object={parts.near} />
        <primitive object={parts.distant} />
      </DistanceLod>
    </group>
  );
}
