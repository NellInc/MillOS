/**
 * The working lock and the boat that uses it (ART E8), mounted by `FactoryExterior`
 * in place of the shut gate and the moored boat. One frame reads the voyage at the
 * valley's own hour (`sampleCanalVoyage`) and carries everything to it: the boat and
 * its ropes, the chamber's water, the leaves and paddles, the bow lantern's
 * reflection, the wake. Nothing is worked out twice and nothing is drawn by hand.
 *
 * Working if a visitor who waits by the lock sees the gates open, the boat come in,
 * the water carry it up a metre, and the boat go on; if P holds all of it in place;
 * and if the plant's figures do not know that the boat exists.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CANAL_LEVELS,
  CANAL_X,
  canalGateState,
  canalGateStepOff,
} from '../../constants/canalLockLayout';
import { CANAL_BANKS_ON } from '../../constants/canalBanks';
import { CANAL_BOAT_BUILT, CANAL_BOAT_LAMP } from '../../constants/canalBoatShape';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { CANAL_SAIL } from '../../shaders/canalSail';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { sampleCanalVoyage } from '../../simulation/canalVoyage';
import { advanceCommunityPresentationClock } from '../../simulation/communityLife';
import { stoppedInTick } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { getTerrainGrassTexture } from '../terrain/terrainTextures';
import {
  CANAL_BOAT_LANTERN,
  EXTERIOR_LAMP_LENS_MATERIAL,
  ExteriorDownlight,
} from './ExteriorLighting';
import { canalFollowers, canalVoyageNow, type CanalFrame } from './canalVoyageNow';
import { CANAL_BOAT_DRAUGHT, createCanalBoatRig, createCanalBoatRigMaterial } from './canalBoatRig';
import { createCanalBankTurf } from './canalBankTurf';
import { LOCK_LAMPS, createCanalLockCraft } from './canalLockCraft';
import { artOn } from '../../runtime/artSwitches';
import { createLockGates, createLockGatesMaterial } from './canalLockGates';
import { createCanalLockLawnMaterial, createCanalLockLawns } from './canalLockLawn';
import {
  CANAL_WATER_CENTRE,
  createLockedCanalStain,
  createLockedCanalWalls,
  createLockedCanalWater,
} from './canalLockStone';

/** The banks with the lock in them, in place of the two straight walls. World metres. */
export const CanalLockBanks: React.FC<{
  wall: THREE.Material;
  stain: THREE.Material;
  tint: THREE.Color;
}> = React.memo(({ wall, stain, tint }) => {
  const walls = useMemo(() => createLockedCanalWalls(), []);
  const line = useMemo(() => createLockedCanalStain(tint), [tint]);
  const banked = useArtSwitch('finWater') && CANAL_BANKS_ON;
  const warm = useArtSwitch('A4'); // the banks are painted the lawn's green of the moment
  const low = useGraphicsStore((s) => s.graphics.quality === 'low');
  const turf = useMemo(() => {
    if (!banked) return null;
    const map = low ? PROCEDURAL_TEXTURES.grassColor : getTerrainGrassTexture();
    const geometry = createCanalBankTurf(map.repeat.x);
    return { warm, geometry, material: createCanalLockLawnMaterial(map) };
  }, [banked, warm, low]);
  useEffect(
    () => () => {
      turf?.geometry.dispose();
      turf?.material.dispose();
    },
    [turf]
  );
  useEffect(
    () => () => {
      walls.dispose();
      line.dispose();
    },
    [walls, line]
  );
  return (
    <>
      <mesh
        name="canal-lock-walls"
        geometry={walls}
        material={wall}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="canal-wall-waterline-stain"
        geometry={line}
        material={stain}
        receiveShadow
        dispose={null}
      />
      {turf && (
        <mesh
          name="canal-bank-turf"
          geometry={turf.geometry}
          material={turf.material}
          receiveShadow
          dispose={null}
        />
      )}
    </>
  );
});
CanalLockBanks.displayName = 'CanalLockBanks';

/** endGround: the lock's stone holds rain, which a merged batch would lose (`FactoryExterior.tsx`). */
const LOCK_STONE = artOn('endGround') ? { noStaticBatch: true } : undefined;
/** Beyond this nobody can see a leaf or a rope move, so their corners wait. */
const FINE_REACH = 240;
/** Beyond this the lawn's blades are less than a pixel. */
const BLADE_REACH = 34;
export { canalVoyageNow };

const _mount = new THREE.Vector3();
const _frame: CanalFrame = {
  hour: 0,
  moving: false,
  boat: new THREE.Object3D(),
  camera: new THREE.Camera(),
};
/** Her crew and her load, once she has been placed. */
function follow(camera: THREE.Camera, boat: THREE.Object3D, hour: number, moving: boolean) {
  _frame.camera = camera;
  _frame.boat = boat;
  _frame.hour = hour;
  _frame.moving = moving;
  canalFollowers.forEach((each) => each(_frame));
}

export const CanalLockWorks: React.FC<{
  /** The canal's own water material, in its sailing variant. */
  water: React.ReactNode;
  /** The lockside furniture's material. */
  craft: THREE.Material;
  /** The bow lantern as the water's mirror reads it: xyz here, w by the lantern itself. */
  bow: THREE.Vector4;
  /** The boat, at the origin of its own frame. */
  children: React.ReactNode;
}> = ({ water, craft, bow, children }) => {
  const boatRef = useRef<THREE.Group>(null);
  const clock = useRef<{ hour: number; world: number; moving: boolean } | null>(null);
  const drawn = useRef(NaN);
  const bladesRef = useRef<THREE.Mesh>(null);
  const low = useGraphicsStore((s) => s.graphics.quality === 'low');
  // The very picture `TerrainGround` lays at this quality.
  const lawn = useMemo(() => {
    const map = low ? PROCEDURAL_TEXTURES.grassColor : getTerrainGrassTexture();
    return { ...createCanalLockLawns(map.repeat.x), material: createCanalLockLawnMaterial(map) };
  }, [low]);
  useEffect(
    () => () => {
      lawn.turf.dispose();
      lawn.blades.dispose();
      lawn.material.dispose();
    },
    [lawn]
  );
  const lampsDark = useGraphicsStore((s) => s.graphics.perfDebug.disableLightingPolish);
  const parts = useMemo(
    () => ({
      water: createLockedCanalWater(),
      gates: createLockGates(),
      timber: createLockGatesMaterial(),
      craft: createCanalLockCraft(),
      rig: createCanalBoatRig(),
      rope: createCanalBoatRigMaterial(),
    }),
    []
  );
  useEffect(
    () => () => {
      parts.water.geometry.dispose();
      parts.gates.geometry.dispose();
      parts.timber.dispose();
      parts.craft.body.dispose();
      parts.craft.lens.dispose();
      parts.rig.geometry.dispose();
      parts.rope.dispose();
      canalGateState.lower = canalGateState.upper = 0;
    },
    [parts]
  );

  useFrame(({ camera }, delta) => {
    const boat = boatRef.current;
    if (!boat) return;
    const game = useGameSimulationStore.getState();
    const worldHour = game.gameDay * 24 + game.gameTime;
    if (!clock.current) clock.current = { hour: worldHour, world: worldHour, moving: false };
    const state = clock.current;
    const held = game.emergencyActive || game.emergencyDrillMode || !game.isTabVisible;
    // A picture page holds the hour and sets it: there the boat is where that hour has it.
    if (isBenchmarkRuntime()) state.hour = worldHour;
    // The boat keeps the valley's clock, as the bus and the train do: held with
    // everyone else by a safety stop or a hidden tab, still while the game pauses,
    // also when it stops itself in the very tick that moved the hour.
    else if (!held && !stoppedInTick(state.moving, game.gameSpeed, worldHour - state.world))
      state.hour = advanceCommunityPresentationClock(
        state.hour,
        worldHour,
        worldHour - state.world,
        delta,
        game.gameSpeed,
        true,
        false
      );
    state.world = worldHour;
    state.moving = !held && game.gameSpeed > 0;

    // Anybody left on a gate that opens is walked off it to the lockside.
    const off = canalGateStepOff(camera.position.x, camera.position.z, camera.position.y - 1.7);
    if (off) camera.position.x += off * Math.min(delta, 0.1);

    const near =
      (camera.position.x - CANAL_X) ** 2 + (camera.position.z - 55) ** 2 < FINE_REACH ** 2;
    if (bladesRef.current)
      bladesRef.current.visible =
        Math.hypot(camera.position.x - CANAL_X, camera.position.y, camera.position.z - 61) <
        BLADE_REACH;
    if (near) {
      parts.gates.pose(
        canalVoyageNow.lower,
        canalVoyageNow.upper,
        canalVoyageNow.lowerPaddle,
        canalVoyageNow.upperPaddle
      );
      parts.rig.pose(canalVoyageNow);
    }
    if (drawn.current === state.hour) {
      follow(camera, boat, state.hour, false);
      return;
    }
    drawn.current = state.hour;
    const now = sampleCanalVoyage(state.hour, canalVoyageNow);

    // A hull is never quite still: a finger's breadth of heave, and a lean into a turn.
    const beat = now.seconds < 0 ? state.hour * 60 : now.seconds;
    const alive = 0.35 + 0.65 * Math.min(1, Math.abs(now.speed) + Math.abs(now.flow));
    boat.position.set(
      now.x,
      now.water - CANAL_BOAT_DRAUGHT + 0.006 * alive * Math.sin(beat * 1.13),
      now.z
    );
    boat.rotation.set(
      -0.0016 * now.speed + 0.0009 * alive * Math.sin(beat * 0.83 + 1.2),
      now.yaw,
      -0.055 * now.turning + 0.0035 * alive * Math.sin(beat * 0.97),
      'YXZ'
    );
    canalGateState.lower = now.lower;
    canalGateState.upper = now.upper;
    parts.water.setLevel(now.chamber);
    if (near) {
      parts.gates.pose(now.lower, now.upper, now.lowerPaddle, now.upperPaddle);
      parts.rig.pose(now);
    }

    const sin = Math.sin(now.yaw);
    const cos = Math.cos(now.yaw);
    CANAL_SAIL.uBoat.value.set(now.x, now.z, sin, cos);
    CANAL_SAIL.uBoatWay.value.set(now.speed, now.turning, now.water, now.water - CANAL_LEVELS.low);
    CANAL_SAIL.uSluice.value.set(Math.max(0, now.flow), Math.max(0, -now.flow));
    // The lantern (or, on the plain hull, the roof light) says for itself whether it is
    // mounted: its own height is above the water, or zero when there is none.
    if (bow.y !== 0) {
      // ART E8boat: the other goes with the old boat.
      _mount.set(...(CANAL_BOAT_BUILT ? CANAL_BOAT_LAMP : CANAL_BOAT_LANTERN.mount));
      bow.x = now.x + _mount.x * cos + _mount.z * sin;
      bow.y = boat.position.y + _mount.y - 0.01;
      bow.z = now.z - _mount.x * sin + _mount.z * cos;
    }
    follow(camera, boat, state.hour, true);
  });

  return (
    <group name="canal-lock-works">
      <mesh
        name="canal-lock-craft"
        geometry={parts.craft.body}
        material={craft}
        userData={LOCK_STONE}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="canal-lock-turf"
        geometry={lawn.turf}
        material={lawn.material}
        receiveShadow
        dispose={null}
      />
      <group userData={{ dynamic: true }}>
        <mesh
          ref={bladesRef}
          name="canal-lock-blades"
          geometry={lawn.blades}
          material={lawn.material}
          receiveShadow
          visible={false}
          dispose={null}
        />
      </group>
      <mesh
        name="canal-lock-lamp-glass"
        geometry={parts.craft.lens}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      {LOCK_LAMPS.map((lamp, i) => (
        <ExteriorDownlight
          key={lamp.z}
          name={`canal-lock-lamp:${i}`}
          position={[lamp.x, lamp.light - 0.16, lamp.z]}
          intensity={lampsDark ? 0 : 26}
          distance={9.5}
          color="#ffe0a0"
        />
      ))}
      <group userData={{ dynamic: true }}>
        <mesh
          name="canal-lock-water"
          position={[CANAL_X, 0, CANAL_WATER_CENTRE]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={parts.water.geometry}
          receiveShadow
          renderOrder={RENDER_ORDER.waterSurface}
          dispose={null}
        >
          {water}
        </mesh>
        <mesh
          name="canal-lock-gates"
          geometry={parts.gates.geometry}
          material={parts.timber}
          castShadow
          receiveShadow
          dispose={null}
        />
        <group ref={boatRef} name="canal-boat-under-way">
          {children}
          <mesh
            name="canal-boat-rig"
            geometry={parts.rig.geometry}
            material={parts.rope}
            castShadow
            receiveShadow
            dispose={null}
          />
        </group>
      </group>
    </group>
  );
};
