import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../constants/siteLayout';
import { GeneratedBoundary } from './models/GeneratedModel';
import { GeneratedBoxSurface, GeneratedGeometrySurface } from './models/GeneratedGeometrySurface';
import React, { useRef, useMemo, useEffect, useLayoutEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { EndOfLineCell } from './conveyors/EndOfLineCell';
import { SackLine } from './conveyors/SackLine';
import { SACK_BELT_SPEED } from './conveyors/sackPath';
import {
  BELT_FRAME,
  beltEnds,
  beltMotor,
  GEARBOX_BACK,
  beltRunOf,
  createRollerBedFrame,
  plainUv,
  postsAt,
  SLIM_BELT,
} from './conveyors/beltFrameCraft';
import {
  createRollerLineFrame,
  createRollerLineGuard,
  createRollerLineMotor,
  createRollerLineStop,
  createZincMaterial,
  createZincRoller,
  ROLLER_LINE,
} from './conveyors/rollerLineCraft';
import { BELT_RUBBER, getBeltRubber } from './conveyors/beltRubber';
import { BeltLoop, OpenBeltFrame } from './conveyors/OpenBeltFrame';
import { BeltNightShade } from './conveyors/BeltNightShade';
import { artOn } from '../runtime/artSwitches';
import { PALLET_LINE, RING, RING_PACKER_INDEX } from '../constants/palletLineLayout';
import { PalletLine } from './conveyors/PalletLine';
import { PLACE_METRES, SACK_SECONDS } from './conveyors/palletLineMotion';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useShallow } from 'zustand/react/shallow';
import { audioManager } from '../utils/audioManager';
import { useAudioInitialized } from '../hooks/useAudioState';
import { useGraphicsStore } from '../stores/graphicsStore';
// Note: Production counting moved to App.tsx interval-based system (scales with gameSpeed)
// Conveyor animation is now purely visual - no bag counting here
import { selectSafetyHoldActive, useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { plantTimeScale } from '../simulation/pace';
import {
  clampFrameDelta,
  easeToward,
  isMachineDischarging,
  lineMotionRate,
  machineFlowState,
} from '../simulation/lineFlow';
import { ConveyorStockTooltip } from './ConveyorStockTooltip';
import { SHARED_GEOMETRIES } from '../utils/sharedMaterials';
// The conveyor branch's surface finish. See `conveyors/conveyorSurfaces.ts` for
// why these are treated clones of the shared singletons rather than the
// singletons themselves.
import { CONVEYOR_MATERIALS, createBeltMaterial } from './conveyors/conveyorSurfaces';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../constants/renderLayers';
import { shouldRunThisFrame } from '../utils/frameThrottle';
import { useModelTextures } from '../utils/machineTextures';
import { createColorDataTexture, createLinearDataTexture } from '../utils/textureGenerator';
import {
  getFlourSackGeometry,
  getFlourSackMaterial,
  FLOUR_SACK_PRINT_GEOMETRY,
  FLOUR_SACK_HEIGHT,
  FLOUR_STRIPE_MATERIAL,
} from '../utils/flourSacks';

// Shared, immutable normal-scale for belt materials (inline `new THREE.Vector2`
// in JSX re-created the object every render, forcing a material prop diff).
// Raised from 0.5: the belt normal map is now the only thing carrying cleat
// relief, so it has to be readable at grazing angles.
const BELT_NORMAL_SCALE = new THREE.Vector2(0.85, 0.85);

// === BELT KINEMATICS ====================================================
// Every rate that the eye can compare is derived from ONE number. Before this,
// belt surface UV ran at 1.2 units/s, bags at 4-6 units/s and the drive roller
// rim at 0.36 units/s - cargo visibly slid along a stalled belt.

/** Belt surface speed in world units/sec at productionSpeed 1. */
// ART B2: the 5.0 goes when B2 is on for good
const SACK_LINE = artOn('B2');
const BELT_LINEAR_SPEED = SACK_LINE ? SACK_BELT_SPEED : 5.0;
/** World units covered by one texture tile (belt `repeat.x = length / 4`). */
// ART B10: the 4 m tile, its 8 cleats, `createBeltTextureSet`, the solid frame box and
// the slab under the rollers go when B10 is on for good.
const OPEN_BELTS = artOn('B10');
const WORLD_UNITS_PER_TILE = OPEN_BELTS ? BELT_RUBBER.tile : 4;
// Belt UV advances by `beltTravelMetres / WORLD_UNITS_PER_TILE` tiles a frame.

/**
 * Roller spin is DELIBERATELY not derived from `BELT_LINEAR_SPEED`.
 *
 * Physically correct rim speed on a 0.12 m roller is 41.7 rad/s. Roller
 * matrices are rewritten on a 3-frame throttle, i.e. a ~0.05 s step, which is
 * 2.08 rad per update against a 12-segment cylinder whose angular period is
 * 0.524 rad - the roller would strobe or appear to counter-rotate at
 * productionSpeed 1. These rates read as "spinning fast" without aliasing.
 */
const DRIVE_ROLLER_SPIN = 3; // rad/sec at productionSpeed 1
const IDLER_ROLLER_SPIN = 5; // rad/sec at productionSpeed 1

/**
 * DIRECTION. Cargo travels toward local +x on every run (the main belt toward
 * the transfer, the transfer toward the shipping junction, the shipping run
 * toward its west end). On a box's top face u runs from x = -L/2 to +L/2 and
 * three samples `repeat * u + offset`, so a texel moves toward +x only while
 * the offset DECREASES. The belt used to add, which ran the cleats backwards
 * under the sacks at twice belt speed.
 */
export function scrollBeltOffset(offset: number, travelTiles: number): number {
  const next = (offset - travelTiles) % 1;
  return next < 0 ? next + 1 : next;
}

/**
 * A roller whose top surface moves toward local +x turns NEGATIVELY about its
 * axis: both the drive-roller group (spun about z) and the idlers (Euler
 * `(PI/2, angle, 0)`, barrel axis mapped to z) carry the top point (0, r, 0)
 * to (-r sin(angle), r cos(angle), 0).
 */
export function advanceRollerAngle(angle: number, radians: number): number {
  return (angle - radians) % (Math.PI * 2);
}

// Module-level registry for centralized conveyor audio updates
const conveyorAudioRegistry = new Map<string, { position: THREE.Vector3; isRunning: boolean }>();

export const registerConveyorAudio = (id: string, position: THREE.Vector3, isRunning: boolean) => {
  conveyorAudioRegistry.set(id, { position, isRunning });
};

export const unregisterConveyorAudio = (id: string) => {
  conveyorAudioRegistry.delete(id);
};

// Module-level constants for position arrays to avoid recreating on each render
const SUPPORT_LEG_POSITIONS = [-25, -15, -5, 5, 15, 25] as const;
/** A leg to every post of the lattice; 10 m apart they left the slim belt hanging. */
const legsOf = (length: number): readonly number[] => {
  const [start, end] = beltEnds(beltRunOf(length));
  return postsAt(start, end);
};
const SLIM_LEGS = new Map(
  [CONVEYOR_LAYOUT.main, CONVEYOR_LAYOUT.transfer, CONVEYOR_LAYOUT.shipping].map(
    ({ length }) => [length, SLIM_BELT ? legsOf(length) : []] as const
  )
);
const NO_LEGS: readonly number[] = [];
const ROLLER_SUPPORT_POSITIONS = [-10, 0, 10] as const;

// Pre-computed arrays for iteration (avoid Array.from on each render)

// Bag movement boundary (wraps from +BOUNDARY to -BOUNDARY)
export const BAG_BOUNDARY = (CONVEYOR_LAYOUT.shipping.length - 2) / 2;
export const FLOUR_BAG_BASE_Y = 0.5 + 0.3 + 0.1 / 2;

// === BELT SURFACE TEXTURES ==============================================
//
// The old belt map drew its ridges as `fillRect(0, y, size, 3)` - full-width
// bars at constant V, i.e. running ALONG the travel axis. Scrolling offset.x
// slid those bars along their own length and produced no perceptible motion.
// The one feature that WAS constant in U was a `#3b82f6` centre stripe, so the
// only motion cue on the belt was a row of bright blue bars.
//
// Cleats now run ACROSS the belt (constant U, spanning V) and are backed by a
// matching normal and roughness map generated from ONE height field.

/** Generated tile resolution. */
const BELT_TILE_PX = 512;
/**
 * Cleats per tile. A tile is 4 world units, so 8 gives a 0.5 m cleat pitch:
 * 64 px per cleat (well above the ~4-6 px mip floor) and, at
 * BELT_LINEAR_SPEED, only 0.33 cleat of travel per 60 Hz frame even at
 * productionSpeed 2 - comfortably clear of temporal aliasing.
 */
const BELT_CLEATS_PER_TILE = OPEN_BELTS ? BELT_RUBBER.cleatsPerTile : 8;
/** Metres between cleats (0.5). */
const BELT_CLEAT_PITCH = WORLD_UNITS_PER_TILE / BELT_CLEATS_PER_TILE;
/**
 * Most belt travel one rendered frame may show: 0.45 of a cleat. Past half a
 * cleat per frame the eye pairs each cleat with the one behind it and the belt
 * reads as crawling BACKWARDS. 4x pace asks for 16 m/s (0.53 cleat per 60 Hz
 * frame), so the belt and the sacks riding it share this cap: they stay in
 * lockstep and read as fast forward travel instead of a reversed belt.
 */
const MAX_BELT_TRAVEL_PER_FRAME = 0.45 * BELT_CLEAT_PITCH;

/** Metres of belt surface travel this frame, shared by belt UV and sacks. */
export function beltTravelMetres(delta: number, rate: number): number {
  if (!(rate > 0)) return 0;
  return Math.min(clampFrameDelta(delta) * rate * BELT_LINEAR_SPEED, MAX_BELT_TRAVEL_PER_FRAME);
}

/**
 * Rollers spin at the authored rate up to productionSpeed 1 and no faster:
 * see DRIVE_ROLLER_SPIN for why a faster spin strobes. They carry no cargo, so
 * capping them cannot open a slip against anything riding them.
 */
export const rollerSpinRate = (rate: number): number => Math.min(Math.max(0, rate), 1);
/** Height-to-slope gain for the belt normal map. */
const BELT_NORMAL_AMPLITUDE = 12;

interface BeltTextureSet {
  readonly map: THREE.DataTexture;
  readonly normal: THREE.DataTexture;
  readonly roughness: THREE.DataTexture;
}

let beltTextureSourceCache: BeltTextureSet | null = null;

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Build the belt albedo / normal / roughness trio.
 *
 * Lazy: ~0.8 MB of CPU pixel work that must not land in the startup critical
 * path. The first mounted belt pays for it, every later belt clones.
 */
const createBeltTextureSet = (): BeltTextureSet => {
  if (beltTextureSourceCache) return beltTextureSourceCache;

  const size = BELT_TILE_PX;
  const pitch = size / BELT_CLEATS_PER_TILE;

  // Cleat profile along U (belt travel): 8 px rise, 16 px crown, 8 px fall,
  // then a flat valley for the rest of the pitch.
  const cleat = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const p = x % pitch;
    cleat[x] = smoothstep(0, 8, p) * (1 - smoothstep(pitch * 0.375, pitch * 0.5, p));
  }

  // Lane profile across V: worn-down edges, and a polished centre lane where
  // product has been riding.
  const lane = new Float32Array(size);
  const laneMask = new Float32Array(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const edge = smoothstep(0, 0.06, v) * (1 - smoothstep(0.94, 1, v));
    const centre = 1 - smoothstep(0.16, 0.2, Math.abs(v - 0.5));
    laneMask[y] = centre;
    lane[y] = (0.45 + 0.55 * edge) * (1 - 0.45 * centre);
  }

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Deterministic rubber grain. Periods ~18 px and ~13 px, both above the
      // mip floor, so this survives minification instead of averaging flat.
      const grain = Math.sin(x * 0.35 + y * 0.21) * 0.5 + Math.sin(x * 0.11 - y * 0.47 + 1.7) * 0.5;
      height[y * size + x] = cleat[x] * lane[y] + grain * 0.04;
    }
  }

  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  // Dark rubber. Authored against the sRGB transfer function - verified
  // offline at mean 0.052 linear (valley 0.020, crown 0.130), which is real
  // conveyor-rubber reflectance.
  //
  // These bytes are NOT the old ones. The previous canvas was never tagged
  // sRGB, so `#1f2937` was fed to the shader as 0.122 linear; tagging that same
  // byte correctly would have dropped it to 0.014 - i.e. black - which is the
  // opposite of fixing "belts read as flat dark quads".
  const valley = [54, 56, 60];
  const crown = [96, 100, 106];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const hc = Math.min(1, Math.max(0, cleat[x] * lane[y]));

      // --- albedo -------------------------------------------------------
      const noise = Math.sin((x * 7 + y * 13) * 0.1) * 5;
      // Polished lane sits slightly darker and much shinier than the cleats.
      const laneDarken = 1 - 0.12 * laneMask[y];
      for (let c = 0; c < 3; c++) {
        const value = (valley[c] + (crown[c] - valley[c]) * hc) * laneDarken + noise;
        albedo[i + c] = Math.max(0, Math.min(255, Math.round(value)));
      }
      albedo[i + 3] = 255;

      // --- normal (signed central differences, X and Y independent) ------
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dhdx = (height[y * size + xp] - height[y * size + xm]) * BELT_NORMAL_AMPLITUDE;
      const dhdy = (height[yp * size + x] - height[ym * size + x]) * BELT_NORMAL_AMPLITUDE;
      const nx = -dhdx;
      const ny = -dhdy;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      normal[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normal[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normal[i + 2] = Math.round((1 / len) * 0.5 * 255 + 127.5);
      normal[i + 3] = 255;

      // --- roughness ----------------------------------------------------
      // Written to R, G AND B: three samples `roughnessMap.g`. An R-only map
      // multiplies material roughness by zero.
      const rough = (0.92 - 0.37 * hc) * (1 - laneMask[y]) + 0.42 * laneMask[y];
      const byte = Math.round(Math.max(0, Math.min(1, rough)) * 255);
      roughness[i] = byte;
      roughness[i + 1] = byte;
      roughness[i + 2] = byte;
      roughness[i + 3] = 255;
    }
  }

  beltTextureSourceCache = {
    map: createColorDataTexture(albedo, size, size), // sRGB - hand-authored albedo
    normal: createLinearDataTexture(normal, size, size), // linear - data, not colour
    roughness: createLinearDataTexture(roughness, size, size),
  };
  return beltTextureSourceCache;
};

/**
 * Each conveyor owns its animated texture transforms. Sharing the module-level
 * source directly makes every mounted belt advance the same offset each frame.
 * three keeps separate `mapTransform` / `normalMapTransform` /
 * `roughnessMapTransform` uniforms, so all three offsets must be advanced in
 * lockstep or the relief slides off the albedo.
 */
const useConveyorBeltTextures = (length: number, anisotropy: number): BeltTextureSet => {
  const source = useMemo(() => (OPEN_BELTS ? getBeltRubber() : createBeltTextureSet()), []);

  const textures = useMemo(() => {
    const repeatX = Math.max(1, length / WORLD_UNITS_PER_TILE);
    const cloneBelt = (texture: THREE.DataTexture): THREE.DataTexture => {
      const clone = texture.clone();
      clone.wrapS = THREE.RepeatWrapping;
      clone.wrapT = THREE.RepeatWrapping;
      clone.repeat.set(repeatX, 1);
      // A 55 m belt at 0.4-0.65 resolution scale shimmers badly without this.
      clone.anisotropy = anisotropy;
      clone.needsUpdate = true;
      return clone;
    };
    return {
      map: cloneBelt(source.map),
      normal: cloneBelt(source.normal),
      roughness: cloneBelt(source.roughness),
    };
  }, [length, source, anisotropy]);

  useEffect(
    () => () => {
      textures.map.dispose();
      textures.normal.dispose();
      textures.roughness.dispose();
    },
    [textures]
  );

  return textures;
};

// === BELT CONTACT DECAL =================================================

let beltContactTextureCache: THREE.DataTexture | null = null;

/**
 * 1x64 vertical alpha ramp used as an ambient contact shadow under each belt.
 *
 * A 55 m x 2.2 m structure floating 0.5 m off the floor laid down almost
 * nothing, so the belt read as pasted onto the slab. One triangle pair and one
 * texture fetch reads as contact darkening at EVERY tier - including `low`,
 * where there is no shadow-casting light at all.
 */
const getBeltContactTexture = (): THREE.DataTexture => {
  if (beltContactTextureCache) return beltContactTextureCache;

  const height = 64;
  const data = new Uint8Array(height * 4);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const t = Math.abs(v * 2 - 1);
    const alpha = 0.42 * (1 - smoothstep(0.5, 1, t));
    data[y * 4] = 0;
    data[y * 4 + 1] = 0;
    data[y * 4 + 2] = 0;
    data[y * 4 + 3] = Math.round(alpha * 255);
  }

  beltContactTextureCache = createColorDataTexture(data, 1, height);
  return beltContactTextureCache;
};

let beltContactMaterialCache: THREE.MeshBasicMaterial | null = null;

const getBeltContactMaterial = (): THREE.MeshBasicMaterial => {
  if (beltContactMaterialCache) return beltContactMaterialCache;
  beltContactMaterialCache = new THREE.MeshBasicMaterial({
    color: '#000000',
    map: getBeltContactTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
    polygonOffsetUnits: POLYGON_OFFSET.standard.units,
    toneMapped: false,
  });
  return beltContactMaterialCache;
};

/**
 * endNight: over the walking lane (6 mm above `wornPrimary`), as the machines' own contacts are.
 * The shipping belt runs along the lane, which covered its whole shade.
 */
const BELT_CONTACT_Y = artOn('endNight') ? FLOOR_LAYERS.wornSecondary : FLOOR_LAYERS.wornPrimary;

/**
 * Ambient contact shadow under a belt run.
 *
 * Mounted by `ConveyorSystem` in WORLD space rather than inside `ConveyorBelt`:
 * the central spine belt is wrapped in a group that already carries the 0.5
 * riser and a 90-degree Y rotation, so a decal positioned relative to the belt
 * component would float half a metre above the floor on that run.
 *
 * Y and polygon offset both come from `renderLayers.ts` - never invent a new
 * floor height (see the z-fighting decision tree in CLAUDE.md).
 */
const BeltContactShadow: React.FC<{
  x: number;
  z: number;
  length: number;
  width?: number;
  rotationY?: number;
}> = React.memo(({ x, z, length, width = 3.2, rotationY = 0 }) => (
  <mesh
    position={[x, BELT_CONTACT_Y, z]}
    rotation={[-Math.PI / 2, 0, rotationY]}
    renderOrder={RENDER_ORDER.floorEffects}
    material={getBeltContactMaterial()}
  >
    <planeGeometry args={[length, width]} />
  </mesh>
));

const cloneConveyorTexture = (
  source: THREE.Texture | null | undefined,
  repeatX: number
): THREE.Texture | null => {
  if (!source) return null;

  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, 1);
  texture.needsUpdate = true;
  return texture;
};

// === LINE DRIVE ==========================================================
//
// ONE rate per frame for every belt, roller and sack, so they cannot disagree.
// It is the line setpoint times plant time (0 under a clock or safety hold,
// 4x at 4x pace), times an eased interlock with the packers: the conveyors
// carry finished sacks, so they run while a packer is packing or sacks are
// still aboard, then ease to a stop. A broken or starved packer stops sending
// sacks, so its share of the belt thins out instead of streaming past it.

/** Packers in layout order; sack slot `i` is filled by packer `i % count`. */
const PACKER_IDS: readonly string[] = SITE_LAYOUT.machines.packers.map(({ id }) => id);
/** Machine state ticks at 2 Hz; re-reading it every 15 frames is ample. */
const DRIVE_STATE_REFRESH_FRAMES = 15;
/** Plant seconds for the line to ease to a stop or back up to speed. */
const LINE_INTERLOCK_EASE_SECONDS = 0.6;

interface ConveyorDrive {
  /** Multiple of the authored belt speed this frame; 0 when the line is still. */
  rate: number;
  /** Belt surface travel this frame in metres, shared by belt UV and sacks. */
  travel: number;
  /** Eased 0..1 interlock with the packers. */
  activity: number;
  /** Whether each packer (PACKER_IDS order) is discharging sacks. */
  packerDischarging: boolean[];
  /** Sacks visible on the shipping run, reported by the cargo loop. */
  sacksAboard: number;
  /** B1: PACK LINE 1's own rate, which its ring and everything after it runs at. */
  ring: number;
}

const ConveyorLineDrive: React.FC<{
  drive: ConveyorDrive;
  productionSpeed: number;
  safetyHold: boolean;
  onRunningChange: (running: boolean) => void;
}> = ({ drive, productionSpeed, safetyHold, onRunningChange }) => {
  const frameRef = useRef(0);
  const runningRef = useRef(drive.rate > 0);
  const ringActivity = useRef(1);

  useFrame((_, delta) => {
    if (frameRef.current % DRIVE_STATE_REFRESH_FRAMES === 0) {
      const machines = useProductionStore.getState().machines;
      const buffers = useMaterialFlowStore.getState().machineBuffers;
      for (let index = 0; index < PACKER_IDS.length; index += 1) {
        drive.packerDischarging[index] = isMachineDischarging(
          machineFlowState(PACKER_IDS[index], machines, buffers)
        );
      }
    }
    frameRef.current = (frameRef.current + 1) % DRIVE_STATE_REFRESH_FRAMES;

    const { gameSpeed } = useGameSimulationStore.getState();
    const baseRate = lineMotionRate(productionSpeed, gameSpeed, safetyHold);
    const plantDelta = baseRate > 0 ? clampFrameDelta(delta) * plantTimeScale(gameSpeed) : 0;
    const target = drive.packerDischarging.some(Boolean) || drive.sacksAboard > 0 ? 1 : 0;
    drive.activity = easeToward(drive.activity, target, plantDelta, LINE_INTERLOCK_EASE_SECONDS);
    drive.rate = baseRate * drive.activity;
    drive.travel = beltTravelMetres(delta, drive.rate);
    if (PALLET_LINE) {
      ringActivity.current = easeToward(
        ringActivity.current,
        drive.packerDischarging[RING_PACKER_INDEX] ? 1 : 0,
        plantDelta,
        LINE_INTERLOCK_EASE_SECONDS
      );
      // It comes to rest: an easing's tail would creep for a minute.
      if (ringActivity.current < 0.01) ringActivity.current = 0;
      drive.ring = baseRate * ringActivity.current;
    }

    const running = drive.rate > 0;
    if (running !== runningRef.current) {
      runningRef.current = running;
      onRunningChange(running);
    }
  });
  return null;
};

// Centralized audio manager component - updates all conveyors in one pass
const ConveyorAudioManager: React.FC<{ drive: ConveyorDrive }> = ({ drive }) => {
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);

  useFrame(() => {
    // PERFORMANCE: Skip audio updates when tab hidden
    if (!isTabVisible) return;
    // Skip if no conveyors are registered (avoid per-frame loop when scene hidden)
    if (conveyorAudioRegistry.size === 0) return;
    // Throttle to every 4th frame (was 2nd frame per conveyor)
    // With 10-15 conveyors, this reduces from 150-225 updates/sec to 37-56 updates/sec
    if (!shouldRunThisFrame(4)) return;
    if (drive.rate <= 0) return;

    // Update all registered conveyors in one pass
    for (const [id, data] of conveyorAudioRegistry) {
      if (data.isRunning) {
        audioManager.updateConveyorSpatialVolume(id);
      }
    }
  });
  return null;
};

interface ConveyorSystemProps {
  productionSpeed: number;
}

interface FlourBag {
  id: string;
  position: [number, number, number];
  speed: number;
  rotation: number;
}

// Even slots preserve clear space at all three quality counts, including the
// wrap seam. Random X positions allowed sacks and their printing to intersect.
export const getFlourBagStartX = (index: number, count: number): number =>
  -BAG_BOUNDARY + ((index + 0.5) * BAG_BOUNDARY * 2) / count;

export const ConveyorSystem = React.memo<ConveyorSystemProps>(({ productionSpeed }) => {
  const graphicsQuality = useGraphicsStore(useShallow((state) => state.graphics.quality));
  // Production totals remain owned by the simulation, not this visual loop.
  const bagCount = graphicsQuality === 'low' ? 8 : graphicsQuality === 'medium' ? 16 : 32;
  // A fire drill or emergency stop halts every belt, sack and conveyor hum,
  // matching the machines and forklifts the hold has already stopped.
  const safetyHold = useGameSimulationStore(selectSafetyHoldActive);
  // Written by ConveyorLineDrive every frame and read by every belt, roller and
  // sack loop, so nothing here re-renders at frame rate. The belt starts
  // stocked and running, as authored; real state takes over on the first frame.
  const drive = useMemo<ConveyorDrive>(
    () => ({
      rate: 0,
      travel: 0,
      activity: 1,
      packerDischarging: PACKER_IDS.map(() => true),
      sacksAboard: 0,
      ring: 0,
    }),
    []
  );
  // Only the hum needs React: it starts and stops with the line.
  const [lineRunning, setLineRunning] = useState(false);

  const bags = useMemo(() => {
    const _bags: FlourBag[] = [];
    for (let i = 0; i < bagCount; i++) {
      _bags.push({
        id: `bag-${i}`,
        position: [getFlourBagStartX(i, bagCount), FLOUR_BAG_BASE_Y, 0],
        // Bags ride the belt: exactly belt surface speed, no per-bag variation.
        // Equal speed preserves the initial separation through every wrap.
        speed: BELT_LINEAR_SPEED,
        rotation: (Math.random() - 0.5) * 0.1,
      });
    }
    return _bags;
  }, [bagCount]);

  return (
    <group>
      {/* First child, so its frame callback runs before the belts read the rate. */}
      <ConveyorLineDrive
        drive={drive}
        productionSpeed={productionSpeed}
        safetyHold={safetyHold}
        onRunningChange={setLineRunning}
      />
      {/* Centralized audio manager - updates all conveyors in one pass */}
      <ConveyorAudioManager drive={drive} />

      {Object.values(CONVEYOR_LAYOUT).map((run) => (
        <BeltContactShadow
          key={run.id}
          x={run.position[0]}
          z={run.position[2]}
          length={run.length}
          width={SLIM_BELT && run.id !== CONVEYOR_LAYOUT.roller.id ? 1.7 : run.width + 0.6}
          rotationY={run.rotationY}
        />
      ))}
      {artOn('endNight') && <BeltNightShade />}

      <MemoizedConveyorBelt
        position={[CONVEYOR_LAYOUT.main.position[0], 0.5, CONVEYOR_LAYOUT.main.position[2]]}
        length={CONVEYOR_LAYOUT.main.length}
        drive={drive}
        running={lineRunning}
      />
      <group position={[...CONVEYOR_LAYOUT.main.position]}>
        {/* ART finFloor: the high rails go when finFloor is on for good */}
        {!SLIM_BELT && (
          <SideRails position={[-2, 1.3, 0]} length={CONVEYOR_LAYOUT.main.length - 4} />
        )}
        <ConveyorSupports
          positions={
            SLIM_BELT
              ? (SLIM_LEGS.get(CONVEYOR_LAYOUT.main.length) ?? NO_LEGS)
              : SUPPORT_LEG_POSITIONS
          }
        />
        <TensionMechanism position={[-30, 0.5, 0]} />
        <TensionMechanism position={[SLIM_BELT ? 28.7 : 30, 0.5, 0]} />
      </group>

      <RollerConveyor
        position={[CONVEYOR_LAYOUT.roller.position[0], 0.5, CONVEYOR_LAYOUT.roller.position[2]]}
        drive={drive}
        running={lineRunning}
      />
      {/* Where the roller line ends: accumulation, palletiser, wrapper, outfeed. */}
      {/* ART B1: goes when B1 is on for good, with EndOfLineSacks and endOfLineCraft */}
      {PALLET_LINE ? <PalletLine drive={drive} /> : <EndOfLineCell />}

      {/* The transfer runs down the right wall; its return delivers sacks along
          the mill row to the collection aisle. Cargo keeps two instanced draws. */}
      {[CONVEYOR_LAYOUT.transfer, CONVEYOR_LAYOUT.shipping].map((run) => (
        <group key={run.id} position={[...run.position]} rotation={[0, run.rotationY, 0]}>
          <MemoizedConveyorBelt
            position={[0, 0.5, 0]}
            length={run.length}
            drive={drive}
            running={lineRunning}
            enableAudio={false}
          />
          {!SLIM_BELT && (
            <SideRails
              position={[run.id === CONVEYOR_LAYOUT.shipping.id ? 2 : -2, 1.3, 0]}
              length={run.length - 4}
            />
          )}
          <ConveyorSupports
            positions={
              SLIM_BELT
                ? (SLIM_LEGS.get(run.length) ?? NO_LEGS)
                : SUPPORT_LEG_POSITIONS.filter((x) => Math.abs(x) < run.length / 2 - 1)
            }
          />
          {/* ART B2: goes when B2 is on for good, with InstancedFlourBags */}
          {!SACK_LINE && run.id === CONVEYOR_LAYOUT.shipping.id && (
            <InstancedFlourBags bags={bags} drive={drive} />
          )}
        </group>
      ))}
      {SACK_LINE && <SackLine drive={drive} />}
    </group>
  );
});

// Shared module-level conveyor coupler, nameplate, and roller-bed geometries
const CONVEYOR_COUPLER_GEO = new THREE.CylinderGeometry(0.065, 0.065, 0.28, 10);
const CONVEYOR_NAMEPLATE_GEO = new THREE.PlaneGeometry(0.16, 0.09);
const ROLLER_BED_GEO = new THREE.BoxGeometry(30, 0.2, 2.5);
// ART B10: the solid bed goes when B10 is on for good
const ROLLER_BED_SHAPE = OPEN_BELTS ? createRollerBedFrame() : ROLLER_BED_GEO;
/** The roller line as a conveyor on bolted legs (`rollerLineCraft.ts`); it needs the full bed. */
// ART endFloor: the drums, the bed, the two rails, the stop and the stub legs of the old
// one go when endFloor is on for good
const ZINC_LINE =
  artOn('endFloor') && artOn('A13')
    ? {
        frame: createRollerLineFrame(),
        guard: createRollerLineGuard(),
        motor: createRollerLineMotor(),
        stop: createRollerLineStop(),
        zinc: createZincMaterial(),
      }
    : null;
const ROLLER_SIDE_RAIL_GEO = new THREE.BoxGeometry(29.98, 0.35, 0.1);
const ROLLER_END_CAP_GEO = new THREE.BoxGeometry(0.3, 0.4, 2.6);
/** The slim stop at the roller line's east end (A13), between the side rails. */
const ROLLER_STOP_GEO = new THREE.BoxGeometry(0.06, 0.36, 2.3);

// Bracket count: 11 positions × 2 brackets (front + back) = 22 brackets
const BRACKET_COUNT = 22;

// Enhanced Side Rails with detail - using InstancedMesh for brackets (22 → 1 draw call)
const SideRails: React.FC<{ position: [number, number, number]; length: number }> = React.memo(
  ({ position, length }) => {
    const bracketsRef = useRef<THREE.InstancedMesh>(null);

    // Temp objects for matrix calculations
    const tempMatrix = useMemo(() => new THREE.Matrix4(), []);
    const tempPosition = useMemo(() => new THREE.Vector3(), []);
    const tempScale = useMemo(() => new THREE.Vector3(1, 2.24, 0.75), []);
    const identityQuaternion = useMemo(() => new THREE.Quaternion(), []);

    // Initialize bracket positions on mount
    useEffect(() => {
      if (!bracketsRef.current) return;

      let instanceIndex = 0;
      for (let i = 0; i < 11; i++) {
        const x = -length / 2 + 2.5 + (i * (length - 5)) / 10;
        // Front bracket
        tempPosition.set(x, -0.28, -1.065);
        tempMatrix.compose(tempPosition, identityQuaternion, tempScale);
        bracketsRef.current.setMatrixAt(instanceIndex++, tempMatrix);
        // Back bracket
        tempPosition.set(x, -0.28, 1.065);
        tempMatrix.compose(tempPosition, identityQuaternion, tempScale);
        bracketsRef.current.setMatrixAt(instanceIndex++, tempMatrix);
      }
      bracketsRef.current.instanceMatrix.needsUpdate = true;
    }, [length, tempMatrix, tempPosition, tempScale, identityQuaternion]);

    return (
      <group position={position}>
        {/* Front rail - main structure keeps shadow */}
        <mesh position={[0, 0, -1]} castShadow>
          <boxGeometry args={[length, 0.1, 0.15]} />
          <primitive object={CONVEYOR_MATERIALS.steelDark} attach="material" dispose={null} />
        </mesh>
        {/* Back rail */}
        <mesh position={[0, 0, 1]} castShadow>
          <boxGeometry args={[length, 0.1, 0.15]} />
          <primitive object={CONVEYOR_MATERIALS.steelDark} attach="material" dispose={null} />
        </mesh>

        {/* Instanced brackets - 22 brackets in 1 draw call - NO SHADOWS for small parts */}
        <instancedMesh
          ref={bracketsRef}
          args={[SHARED_GEOMETRIES.bracketSmall, undefined, BRACKET_COUNT]}
        >
          <primitive object={CONVEYOR_MATERIALS.paintedSlate} attach="material" dispose={null} />
        </instancedMesh>
      </group>
    );
  }
);

type ConveyorSupportPart = 'legs' | 'brace' | 'feet';
/** Under the open frame the legs stand at its sides: the return strand runs between them. */
const SUPPORT_Z = OPEN_BELTS ? BELT_FRAME.leg.z : 0.5;
const SUPPORT_PARTS = {
  legs: {
    // Under the open frame a leg is a post: it runs up past the angle to the channel it carries.
    size: OPEN_BELTS ? [0.12, 0.63, BELT_FRAME.leg.thick] : [0.3, 0.5, 0.15],
    y: OPEN_BELTS ? 0.315 : 0.25,
    z: [-SUPPORT_Z, SUPPORT_Z],
    rotationZ: 0,
    material: CONVEYOR_MATERIALS.paintedDarkGray,
    castShadow: true,
  },
  brace: {
    size: [0.08, 0.08, SLIM_BELT ? 0.74 : OPEN_BELTS ? 2 : 0.9],
    y: 0.25,
    z: [0],
    rotationZ: 0.3,
    material: CONVEYOR_MATERIALS.paintedMediumGray,
    castShadow: false,
  },
  feet: {
    size: OPEN_BELTS ? [0.28, 0.03, 0.2] : [0.4, 0.04, 0.25],
    y: 0.02,
    z: [-SUPPORT_Z, SUPPORT_Z],
    rotationZ: 0,
    material: CONVEYOR_MATERIALS.paintedBlack,
    castShadow: false,
  },
} satisfies Record<
  ConveyorSupportPart,
  {
    size: [number, number, number];
    y: number;
    z: number[];
    rotationZ: number;
    material: THREE.MeshStandardMaterial;
    castShadow: boolean;
  }
>;

export function getConveyorSupportMatrices(
  positions: readonly number[],
  part: ConveyorSupportPart
) {
  const spec = SUPPORT_PARTS[part];
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, spec.rotationZ));
  const scale = new THREE.Vector3(1, 1, 1);
  return positions.flatMap((x) =>
    spec.z.map((z) => new THREE.Matrix4().compose(new THREE.Vector3(x, spec.y, z), rotation, scale))
  );
}

/** Fixed fittings retain metre-sized geometry, both normal layers and world-space finish.
 * Working if each run draws its original five-piece supports in three instanced sets,
 * with unchanged local transforms, palette and leg-only shadow casting.
 */
const InstancedSupportPart: React.FC<{
  positions: readonly number[];
  part: ConveyorSupportPart;
}> = ({ positions, part }) => {
  const spec = SUPPORT_PARTS[part];
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(...spec.size);
    return OPEN_BELTS ? plainUv(box) : box;
  }, [spec]);
  const matrices = useMemo(() => getConveyorSupportMatrices(positions, part), [positions, part]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [matrices]);
  return (
    <instancedMesh
      name={`conveyor-support-${part}`}
      ref={meshRef}
      args={[geometry, spec.material, matrices.length]}
      castShadow={spec.castShadow}
    >
      {/* ART B10: the tiled steel unit goes from the legs when B10 is on for good. */}
      {!OPEN_BELTS && (
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface
            asset="factorySteelUnit"
            original={geometry}
            meshRef={meshRef}
            fitEnvelope
          />
        </GeneratedBoundary>
      )}
    </instancedMesh>
  );
};

const ConveyorSupports: React.FC<{ positions: readonly number[] }> = React.memo(({ positions }) => (
  <group name="conveyor-supports">
    {(['legs', 'brace', 'feet'] as const).map((part) => (
      <InstancedSupportPart key={part} positions={positions} part={part} />
    ))}
  </group>
));

/**
 * Head pulley for the tension mechanisms at both ends of the main belt.
 *
 * Rendered 0.4 m across x 2 m long at x = +-27.5, sitting proud of its frame
 * at the belt terminus - the only conveyor drum the camera can walk up to.
 * It was two inline `CylinderGeometry(0.2, 0.2, 2, 16)` allocations, i.e. two
 * bare tubes; this is one shared geometry with the three things that identify
 * a drive pulley:
 *
 *   - a CROWN. The shell swells from 0.1878 at the faces to 0.2000 at
 *     mid-span - 12 mm of barrel, which is what makes a belt self-track. Real
 *     crown is ~1% and would be invisible; 6% reads as a barrel in silhouette
 *     and concentrates the specular band on the centreline, which is the whole
 *     point of having it.
 *   - a 3 mm rim chamfer. Short segment beside a long one, so LatheGeometry's
 *     length-weighted normal average leaves the face reading square. Earlier
 *     passes used a 7 mm chamfer and the whole drum previewed as a pill.
 *   - a DISHED END DISC recessed 36 mm inside the rim plane, with a raised hub
 *     boss at its centre. The end is what you see standing beside the pulley,
 *     and it was previously a flat blank.
 *
 * Envelope identical to the cylinder it replaces - max radius 0.2 at the crown
 * apex, y in [-1, 1] at the rim edges - so the pulley still spans the 2 m belt
 * width exactly and sits in the same 2.4 m frame.
 */
function createTensionPulleyGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.984), // hub boss face centre (closes the end)
    new THREE.Vector2(0.046, -0.984), // hub boss OD
    new THREE.Vector2(0.052, -0.978), // boss chamfer
    new THREE.Vector2(0.052, -0.97), // boss wall
    new THREE.Vector2(0.058, -0.964), // boss root fillet
    new THREE.Vector2(0.15, -0.964), // end disc face, recessed 36 mm
    new THREE.Vector2(0.166, -0.98), // disc dish
    new THREE.Vector2(0.1848, -1.0), // shell rim edge - envelope y min
    new THREE.Vector2(0.1878, -0.997), // 3 mm rim chamfer
    new THREE.Vector2(0.1878, -0.92), // shell, straight before the crown
    new THREE.Vector2(0.194, -0.6), // crown rise
    new THREE.Vector2(0.1985, -0.3),
    new THREE.Vector2(0.2, 0.0), // crown apex - envelope max radius
    new THREE.Vector2(0.1985, 0.3),
    new THREE.Vector2(0.194, 0.6),
    new THREE.Vector2(0.1878, 0.92),
    new THREE.Vector2(0.1878, 0.997),
    new THREE.Vector2(0.1848, 1.0), // envelope y max
    new THREE.Vector2(0.166, 0.98),
    new THREE.Vector2(0.15, 0.964),
    new THREE.Vector2(0.058, 0.964),
    new THREE.Vector2(0.052, 0.97),
    new THREE.Vector2(0.052, 0.978),
    new THREE.Vector2(0.046, 0.984),
    new THREE.Vector2(0.0, 0.984),
  ];
  return new THREE.LatheGeometry(profile, 16);
}

const TENSION_PULLEY_GEOMETRY = createTensionPulleyGeometry();

function mergeNonIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    if (out !== g) g.dispose();
    if (!out.getAttribute('normal')) out.computeVertexNormals();
    if (!out.getAttribute('uv')) {
      const count = out.getAttribute('position').count;
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return out;
  });
  const merged = mergeGeometries(clean, false);
  clean.forEach((g) => g.dispose());
  return merged;
}

/**
 * Channel-flanged tension take-up housing with side cheeks, upper/lower flange
 * rails, vertical stiffener gussets, and cast pillow-block bearing caps
 * cradling the crowned head pulley. Identical 0.6 x 0.4 x 2.4 m outer envelope.
 */
const TENSION_FRAME_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [
    // Inner structural crossbeam recessed between the bearing cheeks.
    new THREE.BoxGeometry(0.46, 0.28, 2.02).translate(0, -0.02, 0),
    // Upper and lower C-channel flange lips along the frame.
    new THREE.BoxGeometry(0.58, 0.055, 2.38).translate(0, -0.172, 0),
    new THREE.BoxGeometry(0.58, 0.055, 2.38).translate(0, 0.165, 0),
  ];
  for (const side of [-1, 1]) {
    const z = side * 1.11;
    // Heavy end cheek plate + cast pillow-block bearing housing and cap bolts.
    parts.push(new THREE.BoxGeometry(0.6, 0.4, 0.18).translate(0, 0, z));
    parts.push(
      new THREE.CylinderGeometry(0.155, 0.175, 0.14, 14)
        .rotateX(Math.PI / 2)
        .translate(0, 0.05, side * 1.19)
    );
    parts.push(new THREE.BoxGeometry(0.36, 0.07, 0.14).translate(0, -0.1, side * 1.19));
    // Slide-guide rib rails for the take-up tension carriage.
    parts.push(new THREE.BoxGeometry(0.56, 0.045, 0.06).translate(0, 0.17, side * 1.21));
    parts.push(new THREE.BoxGeometry(0.56, 0.045, 0.06).translate(0, -0.17, side * 1.21));
    // A block closed round the end of the take-up screw.
    if (SLIM_BELT) parts.push(new THREE.BoxGeometry(0.2, 0.17, 0.36).translate(0.37, 0, side));
  }
  return mergeNonIndexedParts(parts);
})();

/** Made for the 2.2 m frame; a slim belt takes the same unit, narrower. */
const TENSION_NARROW = SLIM_BELT ? 0.4 : 1;

/** Threaded brass take-up screw with yoke collar, lock washer, and hex drive nut. */
const TENSION_SCREW_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const z = side * 1.0;
    if (SLIM_BELT) {
      // Only its cap shows, round again under the unit's own narrowing.
      const cap = new THREE.CylinderGeometry(0.046, 0.054, 0.03, 12).rotateZ(-Math.PI / 2);
      parts.push(cap.scale(1, 1, 1 / TENSION_NARROW).translate(0.484, 0, z));
      continue;
    }
    // Take-up threaded rod.
    parts.push(
      new THREE.CylinderGeometry(0.042, 0.042, 0.34, 10).rotateZ(Math.PI / 2).translate(0.35, 0, z)
    );
    // Sliding thrust collar against the frame cheek.
    parts.push(
      new THREE.CylinderGeometry(0.072, 0.072, 0.05, 12).rotateZ(Math.PI / 2).translate(0.24, 0, z)
    );
    // Mid-shaft jam nut + end hex adjustment head.
    parts.push(
      new THREE.CylinderGeometry(0.068, 0.068, 0.042, 6).rotateZ(Math.PI / 2).translate(0.41, 0, z)
    );
    parts.push(
      new THREE.CylinderGeometry(0.082, 0.082, 0.052, 6).rotateZ(Math.PI / 2).translate(0.525, 0, z)
    );
  }
  return mergeNonIndexedParts(parts);
})();

/**
 * Finned TEFC industrial drive motor barrel: cylindrical stator casing with
 * axial cooling fins, front drive-end flange bell, rear domed fan shroud, and
 * top electrical terminal conduit box.
 */
const CONVEYOR_MOTOR_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [
    // Main stator cylinder.
    new THREE.CylinderGeometry(0.22, 0.22, 0.56, 16).rotateZ(Math.PI / 2).translate(0, 0.05, 0),
    // Front drive-end bearing bell and rear cooling fan cowl.
    new THREE.CylinderGeometry(0.205, 0.22, 0.1, 16).rotateZ(Math.PI / 2).translate(-0.33, 0.05, 0),
    new THREE.CylinderGeometry(0.22, 0.195, 0.14, 16).rotateZ(Math.PI / 2).translate(0.35, 0.05, 0),
    // Top electrical terminal junction box with bevelled lid.
    new THREE.BoxGeometry(0.22, 0.13, 0.2).translate(-0.04, 0.29, 0),
    new THREE.BoxGeometry(0.24, 0.025, 0.22).translate(-0.04, 0.36, 0),
    // Cast mounting feet tying the barrel down onto the steel motor plinth.
    new THREE.BoxGeometry(0.54, 0.09, 0.08).translate(0, -0.14, -0.18),
    new THREE.BoxGeometry(0.54, 0.09, 0.08).translate(0, -0.14, 0.18),
  ];
  // 10 radial axial cooling fins running along the stator barrel.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const fin = new THREE.BoxGeometry(0.52, 0.018, 0.045);
    fin.rotateX(a);
    fin.translate(0, 0.05 + Math.cos(a) * 0.23, Math.sin(a) * 0.23);
    parts.push(fin);
  }
  if (SLIM_BELT) {
    // The gearbox on its drive end, bolted to the side of the frame where the drum is.
    const x = -GEARBOX_BACK;
    const frame = BELT_FRAME.outer - beltMotor(beltRunOf(CONVEYOR_LAYOUT.main.length)).z;
    const block = (size: [number, number, number], at: [number, number, number]) =>
      parts.push(new THREE.BoxGeometry(...size).translate(...at));
    const round = (r: number, long: number, at: [number, number, number], sides = 14) =>
      parts.push(
        new THREE.CylinderGeometry(r, r, long, sides).rotateX(Math.PI / 2).translate(...at)
      );
    parts.push(
      new THREE.CylinderGeometry(0.18, 0.18, 0.05, 16).rotateZ(Math.PI / 2).translate(-0.4, 0.05, 0)
    );
    block([0.27, 0.31, 0.29], [x, 0.045, 0.015]);
    block([0.31, 0.026, 0.33], [x, 0.203, 0.015]);
    block([0.31, 0.026, 0.33], [x, -0.113, 0.015]);
    for (const dx of [-0.09, -0.03, 0.03, 0.09]) block([0.016, 0.25, 0.024], [x + dx, 0.045, 0.17]);
    // Its shaft goes in through a bearing on a plate, with four bolts.
    round(0.12, 0.1, [x, 0.08, -0.16]);
    block([0.34, 0.3, 0.03], [x, 0.07, frame + 0.012]);
    for (const dx of [-0.135, 0.135])
      for (const dy of [-0.045, 0.185]) round(0.019, 0.022, [x + dx, dy, frame + 0.036], 6);
    block([0.14, 0.27, 0.16], [x, -0.262, 0.03]);
  }
  return mergeNonIndexedParts(parts);
})();

/** Rear fan grille bezel and shaft coupling shroud for the conveyor drive motor. */
const CONVEYOR_MOTOR_TRIM_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [
    // Rear intake guard ring and louver bars on the fan cowl end (+X face).
    new THREE.TorusGeometry(0.155, 0.014, 6, 16).rotateY(Math.PI / 2).translate(0.422, 0.05, 0),
    new THREE.BoxGeometry(0.016, 0.29, 0.022).translate(0.425, 0.05, 0),
    new THREE.BoxGeometry(0.016, 0.022, 0.29).translate(0.425, 0.05, 0),
  ];
  // Drive-side shaft coupling collar & guard flange facing the conveyor frame (-Z).
  if (!SLIM_BELT)
    parts.push(
      new THREE.CylinderGeometry(0.115, 0.115, 0.07, 14)
        .rotateX(Math.PI / 2)
        .translate(0, 0.08, -0.24)
    );
  return mergeNonIndexedParts(parts);
})();

const TENSION_SCALE: [number, number, number] = [1, 1, TENSION_NARROW];

// Belt tension adjustment mechanism - using shared materials
const TensionMechanism: React.FC<{ position: [number, number, number] }> = React.memo(
  ({ position }) => {
    return (
      <group position={position} scale={TENSION_SCALE}>
        {/* Channel-flanged tension frame and pillow blocks - main structure keeps shadow */}
        <mesh
          castShadow
          geometry={TENSION_FRAME_GEOMETRY}
          material={CONVEYOR_MATERIALS.paintedMediumGray}
        />
        {/* Head pulley - NO SHADOW for small roller. Shared module-level
            geometry: the inline constructor here allocated one per mechanism. */}
        <mesh
          position={[0, 0.05, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={TENSION_PULLEY_GEOMETRY}
          material={CONVEYOR_MATERIALS.steel}
        />
        {/* Merged brass take-up screws, thrust collars and hex adjustment nuts */}
        <mesh geometry={TENSION_SCREW_GEOMETRY} material={CONVEYOR_MATERIALS.brass} />
      </group>
    );
  }
);

// Shared geometries and materials for drive rollers (created once at module level to avoid GC pressure)
//
// NOT redesigned, deliberately: these three are dead geometry. The group that
// draws them is gated on `showDetails = enableProceduralTextures`, which is
// `false` on all four presets (graphicsStore.ts, GRAPHICS_PRESETS low/medium/
// high/ultra), and even ungated the rollers sit at y in [0, 0.3] inside a
// frame box that spans [-0.25, 0.25] under a belt slab at [0.25, 0.35] - fully
// enclosed, as the comment on `showMotor` below already says. The conveyor drum
// that IS visible is the tension mechanism's head pulley; see
// `createTensionPulleyGeometry`.
const DRIVE_ROLLER_MAIN_GEOMETRY = new THREE.CylinderGeometry(0.12, 0.12, 1.9, 12);
const DRIVE_ROLLER_CAP_GEOMETRY = new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12);
const DRIVE_ROLLER_BEARING_GEOMETRY = new THREE.BoxGeometry(0.15, 0.15, 0.08);
// Use shared textured materials from sharedMaterials module
const DRIVE_ROLLER_MAIN_MATERIAL = CONVEYOR_MATERIALS.steel;
const DRIVE_ROLLER_CAP_MATERIAL = CONVEYOR_MATERIALS.steelDark;
const DRIVE_ROLLER_BEARING_MATERIAL = CONVEYOR_MATERIALS.paintedSlate;

export const ConveyorBelt: React.FC<{
  position: [number, number, number];
  length: number;
  drive: ConveyorDrive;
  running: boolean;
  enableAudio?: boolean;
}> = ({ position, length, drive, running, enableAudio = true }) => {
  const beltRef = useRef<THREE.Mesh>(null);
  const driveRollerRef = useRef<THREE.Group>(null);
  // Roller count derived from the belt's actual length (one every 4 units,
  // inset 2 from each end). The old module-level 13-roller constant was tuned
  // for the length=55 main belt (this formula still yields 13 there) and left
  // rollers floating 4-12 units past the end of the shorter length=38 central
  // spine belt.
  const driveRollerIndices = useMemo(
    () => Array.from({ length: Math.max(1, Math.floor((length - 4) / 4) + 1) }),
    [length]
  );
  const posX = position[0];
  const posY = position[1];
  const posZ = position[2];
  const conveyorId = `conveyor-main-${posX}-${posZ}`;
  const { quality, enableProceduralTextures, anisotropyLevel } = useGraphicsStore(
    useShallow((state) => ({
      quality: state.graphics.quality,
      enableProceduralTextures: state.graphics.enableProceduralTextures,
      anisotropyLevel: state.graphics.anisotropyLevel,
    }))
  );
  const beltTextures = useConveyorBeltTextures(length, anisotropyLevel);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  // Throttle roller animation more aggressively on non-ultra to cut per-frame work
  const movementThrottle = quality === 'ultra' ? 1 : 3;

  // Load conveyor PBR textures (high/ultra only)
  const sourceConveyorTextures = useModelTextures('conveyor');
  const conveyorTextures = useMemo(() => {
    const repeatX = Math.max(1, length / 4);
    return {
      color: cloneConveyorTexture(sourceConveyorTextures.color, repeatX),
      normal: cloneConveyorTexture(sourceConveyorTextures.normal, repeatX),
      roughness: cloneConveyorTexture(sourceConveyorTextures.roughness, repeatX),
    };
  }, [
    length,
    sourceConveyorTextures.color,
    sourceConveyorTextures.normal,
    sourceConveyorTextures.roughness,
  ]);

  useEffect(
    () => () => {
      conveyorTextures.color?.dispose();
      conveyorTextures.normal?.dispose();
      conveyorTextures.roughness?.dispose();
    },
    [conveyorTextures]
  );

  // Position vector for audio registry (reused, never recreated)
  const positionVec = useMemo(() => new THREE.Vector3(posX, posY, posZ), [posX, posY, posZ]);

  // Start conveyor sound and register for centralized audio updates. The hum
  // follows the belt: it stops when the belt stops (clock held, safety hold,
  // packing stopped) and restarts with it.
  const audioReady = useAudioInitialized();
  useEffect(() => {
    if (!enableAudio || !audioReady || !running) return;
    audioManager.startConveyorSound(conveyorId, posX, posY, posZ);
    registerConveyorAudio(conveyorId, positionVec, true);
    return () => {
      audioManager.stopConveyorSound(conveyorId);
      unregisterConveyorAudio(conveyorId);
    };
  }, [conveyorId, enableAudio, audioReady, running, posX, posY, posZ, positionVec]);

  // Exactly one map set is bound and scrolled. `enableMachineTextures` is
  // currently false on every tier so the KTX2 path is dead, but if it is turned
  // back on the procedural normal/roughness must not be silently dropped.
  const activeMaps = useMemo(
    () =>
      conveyorTextures.color
        ? {
            map: conveyorTextures.color,
            normal: conveyorTextures.normal ?? undefined,
            roughness: conveyorTextures.roughness ?? undefined,
          }
        : {
            map: beltTextures.map,
            normal: beltTextures.normal,
            roughness: beltTextures.roughness,
          },
    [conveyorTextures, beltTextures]
  );

  // The belt's own material object, so the analytic surface treatment can be
  // attached to it. `createBeltMaterial` owns the profile; this owns the
  // LIFETIME - R3F disposes materials it constructed from JSX, and this one it
  // did not.
  const beltMaterial = useMemo(
    () =>
      createBeltMaterial({
        map: activeMaps.map,
        normal: activeMaps.normal,
        roughness: activeMaps.roughness,
        normalScale: BELT_NORMAL_SCALE,
      }),
    [activeMaps]
  );
  useEffect(() => () => beltMaterial.dispose(), [beltMaterial]);

  useFrame((_, delta) => {
    // PERFORMANCE: Skip animations when tab hidden or the line is still
    // (clock held, safety hold, packing stopped).
    const rate = drive.rate;
    if (!isTabVisible || rate <= 0) return;

    // UV SCROLL RUNS EVERY FRAME, OUTSIDE THE THROTTLE, ON EVERY TIER. This is
    // three float writes. At the previous 3-frame throttle the belt advanced a
    // full cleat per update and simply looked stationary - the 60 Hz write is a
    // requirement of the cleats reading as motion at all, not polish. Low used
    // to skip it while the sacks still moved, so they slid over a dead belt.
    const scrollAmount = drive.travel / WORLD_UNITS_PER_TILE;
    // three keeps a SEPARATE transform uniform per map slot, so all three
    // offsets must advance together or the relief slides off the albedo.
    activeMaps.map.offset.x = scrollBeltOffset(activeMaps.map.offset.x, scrollAmount);
    if (activeMaps.normal) {
      activeMaps.normal.offset.x = scrollBeltOffset(activeMaps.normal.offset.x, scrollAmount);
    }
    if (activeMaps.roughness) {
      activeMaps.roughness.offset.x = scrollBeltOffset(activeMaps.roughness.offset.x, scrollAmount);
    }

    // Roller matrix work stays throttled - see DRIVE_ROLLER_SPIN.
    if (!driveRollerRef.current || !shouldRunThisFrame(movementThrottle)) return;
    const cappedDelta = Math.min(delta * movementThrottle, 0.1);

    // Animate drive rollers - wrap to prevent float precision issues
    driveRollerRef.current.rotation.z = advanceRollerAngle(
      driveRollerRef.current.rotation.z,
      cappedDelta * rollerSpinRate(rate) * DRIVE_ROLLER_SPIN
    );
    // Audio updates now handled by centralized ConveyorAudioManager
  });

  const showDetails = enableProceduralTextures;
  // The motor housing is the only detail group that sits OUTSIDE the frame box
  // (z=1.3 against a frame half-depth of 1.1), so it is the only one worth
  // ungating. The 13 drive rollers per belt are fully enclosed by that frame -
  // showing them costs draw calls for geometry the camera can never see.
  const showMotor = quality !== 'low';
  const motor = OPEN_BELTS ? beltMotor(beltRunOf(length)) : { x: -length / 2 + 1, z: 1.3 };

  return (
    <group position={position}>
      {/* Belt surface with scrolling texture - PBR on high/ultra, procedural fallback on low/medium */}
      <mesh ref={beltRef} receiveShadow position={[0, OPEN_BELTS ? 0 : 0.3, 0]}>
        {OPEN_BELTS ? <BeltLoop length={length} /> : <boxGeometry args={[length, 0.1, 2]} />}
        <primitive object={beltMaterial} attach="material" />
      </mesh>

      {/* Belt frame */}
      {OPEN_BELTS ? (
        <OpenBeltFrame length={length} />
      ) : (
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[length, 0.5, 2.2]} />
          <primitive
            object={CONVEYOR_MATERIALS.paintedMediumGray}
            attach="material"
            dispose={null}
          />
        </mesh>
      )}

      {/* Drive rollers at intervals - NO SHADOWS for small rotating parts */}
      {/* ART B10: they go when B10 is on for good; the open frame has idlers of its own. */}
      {showDetails &&
        !OPEN_BELTS &&
        driveRollerIndices.map((_, i) => {
          const x = -length / 2 + 2 + i * 4;
          return (
            <group key={i} ref={i === 0 ? driveRollerRef : undefined} position={[x, 0.15, 0]}>
              {/* Main roller */}
              <mesh
                rotation={[Math.PI / 2, 0, 0]}
                geometry={DRIVE_ROLLER_MAIN_GEOMETRY}
                material={DRIVE_ROLLER_MAIN_MATERIAL}
              />
              {/* Roller end caps */}
              <mesh
                position={[0, 0, -1]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={DRIVE_ROLLER_CAP_GEOMETRY}
                material={DRIVE_ROLLER_CAP_MATERIAL}
              />
              <mesh
                position={[0, 0, 1]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={DRIVE_ROLLER_CAP_GEOMETRY}
                material={DRIVE_ROLLER_CAP_MATERIAL}
              />
              {/* Bearing housings */}
              <mesh
                position={[0, 0, -1.05]}
                geometry={DRIVE_ROLLER_BEARING_GEOMETRY}
                material={DRIVE_ROLLER_BEARING_MATERIAL}
              />
              <mesh
                position={[0, 0, 1.05]}
                geometry={DRIVE_ROLLER_BEARING_GEOMETRY}
                material={DRIVE_ROLLER_BEARING_MATERIAL}
              />
            </group>
          );
        })}

      {/* Finned TEFC drive motor assembly on bolted steel baseplate */}
      {showMotor && (
        <group position={[motor.x, -0.1, motor.z]}>
          <group position={[0, -0.23, 0]}>
            <GeneratedBoxSurface
              asset="factorySteelUnit"
              size={[0.8, 0.14, 0.5]}
              material={CONVEYOR_MATERIALS.paintedDarkGray}
            />
          </group>
          <mesh
            geometry={CONVEYOR_MOTOR_GEOMETRY}
            material={CONVEYOR_MATERIALS.industrialBlue}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={CONVEYOR_MOTOR_TRIM_GEOMETRY}
            material={CONVEYOR_MATERIALS.paintedBlack}
          />
          {/* Motor shaft - NO SHADOW for small part. A slim belt's is inside its gearbox. */}
          {!SLIM_BELT && (
            <mesh
              position={[0, 0.08, -0.34]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={CONVEYOR_COUPLER_GEO}
              material={CONVEYOR_MATERIALS.shaft}
              dispose={null}
            />
          )}
          {/* Warning nameplate mounted on the side of the terminal junction box */}
          <mesh
            position={[-0.04, 0.29, 0.104]}
            geometry={CONVEYOR_NAMEPLATE_GEO}
            material={CONVEYOR_MATERIALS.warningYellow}
            dispose={null}
          />
        </group>
      )}
    </group>
  );
};

// Memoize ConveyorBelt to prevent re-renders when productionSpeed changes
const MemoizedConveyorBelt = React.memo(ConveyorBelt);

/**
 * Gravity-conveyor idler, rendered 0.3 m across x 2 m long and instanced 25
 * times down the packing line. It stands 25 mm proud of the side rails, so it
 * is the one conveyor part the camera looks straight down at.
 *
 * The barrel is DELIBERATELY straight. A drive drum is crowned so the belt
 * tracks (`createTensionPulleyGeometry` above); a free-spinning gravity roller
 * is not, and crowning one would be wrong hardware rather than extra detail.
 * Looking down the line you read 25 roller ENDS, so the whole design went
 * there: an 8 mm rolled rim chamfer, a 26 mm rim face, a 38 mm bearing pocket,
 * and a hub boss standing 16 mm PROUD of that pocket floor, on the axis the
 * axle stub at z = +-1.05 runs out along. Proud, not sunk: an earlier pass put
 * the hub face 56 mm inboard - deeper than the 38 mm floor it was supposed to
 * rise from - which builds a second counterbore, not a boss. Previewed from a
 * 30-degree elevation (the machine_part_preview camera is broadside and
 * physically cannot see an end face) and again at 9 degrees, because a shallow
 * recess and a low dome are the same image until something casts a shadow.
 *
 * Envelope identical to `CylinderGeometry(0.15, 0.15, 2, 16)` - max radius
 * 0.15 on the barrel, y in [-1, 1] at the rim faces - so the rollers still
 * meet the axle stubs and clear the rails at z = +-1.2.
 */
function createIdlerRollerGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.978), // hub boss face centre (closes the end)
    new THREE.Vector2(0.042, -0.978), // hub boss OD, 16 mm proud of the floor
    new THREE.Vector2(0.048, -0.972), // boss face chamfer
    new THREE.Vector2(0.048, -0.966), // boss wall
    new THREE.Vector2(0.054, -0.962), // boss root fillet, down on the floor
    new THREE.Vector2(0.098, -0.962), // bearing pocket floor, 38 mm deep
    new THREE.Vector2(0.104, -0.968), // pocket wall fillet
    new THREE.Vector2(0.104, -0.994), // pocket wall
    new THREE.Vector2(0.11, -1.0), // pocket mouth chamfer - envelope y min
    new THREE.Vector2(0.133, -1.0), // rim face, 26 mm annulus
    new THREE.Vector2(0.142, -0.991), // rolled rim chamfer
    new THREE.Vector2(0.15, -0.983), // chamfer meets the barrel - max radius
    new THREE.Vector2(0.15, 0.983), // straight barrel
    new THREE.Vector2(0.142, 0.991),
    new THREE.Vector2(0.133, 1.0), // envelope y max
    new THREE.Vector2(0.11, 1.0),
    new THREE.Vector2(0.104, 0.994),
    new THREE.Vector2(0.104, 0.968),
    new THREE.Vector2(0.098, 0.962),
    new THREE.Vector2(0.054, 0.962),
    new THREE.Vector2(0.048, 0.966),
    new THREE.Vector2(0.048, 0.972),
    new THREE.Vector2(0.042, 0.978),
    new THREE.Vector2(0.0, 0.978),
  ];
  return new THREE.LatheGeometry(profile, 16);
}

// Shared geometries for instanced rollers (created once at module level)
const ROLLER_GEOMETRY = ZINC_LINE ? createZincRoller() : createIdlerRollerGeometry();
const ROLLER_RADIUS = ZINC_LINE ? ROLLER_LINE.radius : 0.15;
/** Middle of a roller over the line's group. */
const ROLLER_Y = ZINC_LINE ? ROLLER_LINE.y : 0.25;
/**
 * Axle stub, left as a plain 8-sided slug on purpose.
 *
 * A waisted two-collar spring axle was designed and previewed
 * (`roller_axle_rejected` in scripts/blender/specs/conveyors-spouting.json):
 * at the true 0.1 m x 0.1 m size it rendered as two soft octagonal lumps
 * rather than hardware. The physically correct answer - a hex prism - cannot
 * hold the envelope, because a regular hexagon's max|x| and max|z| differ by
 * 13.4% and the harness reports that as 6.7 mm of drift. An octagonal slug at
 * this size is already inside the site's stylization budget.
 */
const AXLE_GEOMETRY = new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8);
/**
 * Idler pitch. It was 1 m - 0.3 m barrels with 0.7 m of air between, a rack
 * rather than a roller bed (final4 packing: "about 0.5 m apart; real ones are
 * 0.1-0.15 m"). A bed pitches its rollers at 1.25-1.5 barrel diameters: 0.4 m
 * over the same 24 m run, 61 instances in the same single draw.
 */
const IDLER_ROLLER_PITCH = ZINC_LINE ? ROLLER_LINE.pitch : 0.4;
/**
 * A13: the rollers fill the bed, from the sack table at its west end to the
 * stop at its east. They used to leave three metres of bare tray at each end.
 * ART A13: the short run goes when A13 is on for good.
 */
const FULL_BED = artOn('A13');
const ROLLER_RUN = FULL_BED ? { from: -14.8, length: 29.2 } : { from: -12, length: 24 };
export const IDLER_ROLLER_COUNT = Math.round(ROLLER_RUN.length / IDLER_ROLLER_PITCH) + 1;
const ROLLER_COUNT = IDLER_ROLLER_COUNT;
/** Local x of idler `i`, from -12 to 12 (A13: from -14.8 to 14.4). */
export const idlerRollerX = (i: number): number => ROLLER_RUN.from + i * IDLER_ROLLER_PITCH;

// Module-level temp objects to avoid GC pressure in useFrame
const _tempEuler = new THREE.Euler();

// Instanced roller conveyor - IDLER_ROLLER_COUNT rollers rendered in 1 draw call
export const RollerConveyor: React.FC<{
  position: [number, number, number];
  drive: ConveyorDrive;
  running: boolean;
  enableAudio?: boolean;
}> = ({ position, drive, running, enableAudio = true }) => {
  const rollersRef = useRef<THREE.InstancedMesh>(null);
  const axlesRef = useRef<THREE.InstancedMesh>(null);
  const posX = position[0];
  const posY = position[1];
  const posZ = position[2];
  const conveyorId = `conveyor-roller-${posX}-${posZ}`;
  const { quality, enableProceduralTextures } = useGraphicsStore(
    useShallow((state) => ({
      quality: state.graphics.quality,
      enableProceduralTextures: state.graphics.enableProceduralTextures,
    }))
  );
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  // B1's sacks ride these rollers, so they turn on every frame.
  const movementThrottle = PALLET_LINE || quality === 'ultra' ? 1 : 3;

  // Position vector for audio registry (reused, never recreated)
  const positionVec = useMemo(() => new THREE.Vector3(posX, posY, posZ), [posX, posY, posZ]);

  // Store rotations per roller for animation
  const rotationsRef = useRef<Float32Array>(new Float32Array(ROLLER_COUNT));

  // Temp objects for matrix calculations (reused each frame)
  const tempMatrix = useMemo(() => new THREE.Matrix4(), []);
  const tempPosition = useMemo(() => new THREE.Vector3(), []);
  const tempQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const tempScale = useMemo(() => new THREE.Vector3(1, 1, 1), []);

  // Initialize roller positions on mount
  useEffect(() => {
    if (!rollersRef.current) return;

    const baseRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

    for (let i = 0; i < ROLLER_COUNT; i++) {
      tempPosition.set(idlerRollerX(i), ROLLER_Y, 0);
      tempMatrix.compose(tempPosition, baseRotation, tempScale);
      rollersRef.current.setMatrixAt(i, tempMatrix);
    }
    rollersRef.current.instanceMatrix.needsUpdate = true;
  }, [tempMatrix, tempPosition, tempScale]);

  // Initialize axle positions on mount
  useEffect(() => {
    if (!axlesRef.current || quality === 'low') return;

    const baseRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

    for (let i = 0; i < ROLLER_COUNT; i++) {
      // Front axle
      tempPosition.set(idlerRollerX(i), ROLLER_Y, -1.05);
      tempMatrix.compose(tempPosition, baseRotation, tempScale);
      axlesRef.current.setMatrixAt(i * 2, tempMatrix);

      // Back axle
      tempPosition.set(idlerRollerX(i), ROLLER_Y, 1.05);
      tempMatrix.compose(tempPosition, baseRotation, tempScale);
      axlesRef.current.setMatrixAt(i * 2 + 1, tempMatrix);
    }
    axlesRef.current.instanceMatrix.needsUpdate = true;
  }, [tempMatrix, tempPosition, tempScale, quality]);

  // Start roller conveyor sound and register for centralized audio updates;
  // silent while the rollers are stopped.
  const audioReady = useAudioInitialized();
  useEffect(() => {
    if (!enableAudio || !audioReady || !running) return;
    audioManager.startConveyorSound(conveyorId, posX, posY, posZ);
    registerConveyorAudio(conveyorId, positionVec, true);
    return () => {
      audioManager.stopConveyorSound(conveyorId);
      unregisterConveyorAudio(conveyorId);
    };
  }, [conveyorId, enableAudio, audioReady, running, posX, posY, posZ, positionVec]);

  useFrame((_, delta) => {
    // PERFORMANCE: Skip animations when tab hidden or the line is still.
    // Runs on Low too: 61 instance matrices every third frame is trivial, and a
    // stationary roller line beside moving belts read as broken.
    const rate = PALLET_LINE ? drive.ring : drive.rate;
    if (!isTabVisible || rate <= 0) return;
    if (!rollersRef.current) return;
    if (!shouldRunThisFrame(movementThrottle)) return;

    // Cap delta to prevent huge jumps when tab regains focus (max 100ms)
    const cappedDelta = Math.min(delta * movementThrottle, 0.1);

    // Update rotations for each roller
    for (let i = 0; i < ROLLER_COUNT; i++) {
      // B1: the bed is driven from the turning packer to the arm, and rests beyond it.
      if (PALLET_LINE && posX + idlerRollerX(i) > RING.x + 0.6) break;
      const speedVariation = PALLET_LINE ? 1 : 1 + Math.sin(i * 0.5) * 0.1;
      rotationsRef.current[i] = advanceRollerAngle(
        rotationsRef.current[i],
        // Tops towards the arm, at the sacks' own speed.
        PALLET_LINE
          ? (-cappedDelta * rate * PLACE_METRES) / SACK_SECONDS / ROLLER_RADIUS
          : cappedDelta * rollerSpinRate(rate) * IDLER_ROLLER_SPIN * speedVariation
      );

      // Update instance matrix with new rotation (reuse module-level Euler).
      //
      // The spin goes in the Y slot, NOT Z. three composes an 'XYZ' Euler as
      // Rx * Ry * Rz, so the Z term is applied to the vector FIRST, before the
      // X term stands the cylinder up: `set(PI/2, 0, theta)` swung the roller
      // axis from +Z at theta=0 to -X at theta=PI/2, i.e. every roller slewed
      // from across the line to along it as it "span". Verified against three
      // directly - (0,1,0) through set(PI/2, 0, PI/2) lands at (-1, 0, 0),
      // through set(PI/2, theta, 0) it stays (0, 0, 1) for every theta.
      // A smooth tube half hid this; the designed roller ends do not.
      tempPosition.set(idlerRollerX(i), ROLLER_Y, 0);
      _tempEuler.set(Math.PI / 2, rotationsRef.current[i], 0);
      tempQuaternion.setFromEuler(_tempEuler);
      tempMatrix.compose(tempPosition, tempQuaternion, tempScale);
      rollersRef.current.setMatrixAt(i, tempMatrix);
    }
    rollersRef.current.instanceMatrix.needsUpdate = true;

    // Audio updates now handled by centralized ConveyorAudioManager
  });

  // `enableProceduralTextures` is false on every tier, so this used to hide the
  // axles unconditionally. They are one instanced draw call; gate them on the
  // tier instead and leave the store flag meaning "generate texture atlases".
  const showDetails = enableProceduralTextures || quality !== 'low';

  if (ZINC_LINE)
    return (
      <group position={position}>
        <mesh
          geometry={ZINC_LINE.frame}
          material={CONVEYOR_MATERIALS.paintedSlate}
          castShadow
          receiveShadow
          dispose={null}
        />
        <mesh
          geometry={ZINC_LINE.guard}
          material={CONVEYOR_MATERIALS.paintedMediumGray}
          dispose={null}
        />
        <mesh
          geometry={ZINC_LINE.motor}
          material={CONVEYOR_MATERIALS.industrialBlue}
          dispose={null}
        />
        <mesh
          geometry={ZINC_LINE.stop}
          material={CONVEYOR_MATERIALS.warningYellow}
          dispose={null}
        />
        <instancedMesh
          ref={rollersRef}
          args={[ROLLER_GEOMETRY, undefined, ROLLER_COUNT]}
          material={ZINC_LINE.zinc}
          receiveShadow
          dispose={null}
        />
      </group>
    );

  return (
    <group position={position}>
      {/* Frame with detail */}
      <mesh
        position={[0, -0.05, 0]}
        geometry={ROLLER_BED_SHAPE}
        material={CONVEYOR_MATERIALS.steelDark}
        dispose={null}
      />

      {/* Side rails - main structure gets shadows. At z +/-1.2 their outer
          faces sat exactly on the frame's (+/-1.25) where the two overlap in
          height; at +/-1.21 they stand 1 cm proud. They also stop 1 cm short of
          each frame end: at 30 m their end faces lay on the frame's. */}
      <mesh
        position={[0, 0.2, -1.21]}
        geometry={ROLLER_SIDE_RAIL_GEO}
        material={CONVEYOR_MATERIALS.paintedSlate}
        castShadow
        dispose={null}
      />
      <mesh
        position={[0, 0.2, 1.21]}
        geometry={ROLLER_SIDE_RAIL_GEO}
        material={CONVEYOR_MATERIALS.paintedSlate}
        castShadow
        dispose={null}
      />

      {/* Instanced Rollers - one draw call - NO SHADOW for rotating parts */}
      <instancedMesh ref={rollersRef} args={[ROLLER_GEOMETRY, undefined, ROLLER_COUNT]}>
        {/* The branch's one flat row (25 m over 25 instances), now finished in
            OBJECT space because these spin - see `conveyorSurfaces.ts`. */}
        <primitive object={CONVEYOR_MATERIALS.roller} attach="material" dispose={null} />
      </instancedMesh>

      {/* Instanced Axle ends - 50 axles in 1 draw call (only on medium+ quality) */}
      {showDetails && (
        <instancedMesh ref={axlesRef} args={[AXLE_GEOMETRY, undefined, ROLLER_COUNT * 2]}>
          <primitive object={CONVEYOR_MATERIALS.steelDark} attach="material" dispose={null} />
        </instancedMesh>
      )}

      {/* End stops. A13: one slim steel stop at the closed east end; the west
          end runs straight onto the sack table. */}
      {FULL_BED ? (
        <mesh
          position={[14.95, 0.32, 0]}
          geometry={ROLLER_STOP_GEO}
          material={CONVEYOR_MATERIALS.steelDark}
          dispose={null}
        />
      ) : (
        // ART A13: goes when A13 is on for good
        <>
          <mesh
            position={[-14.5, 0.3, 0]}
            geometry={ROLLER_END_CAP_GEO}
            material={CONVEYOR_MATERIALS.warningRed}
            dispose={null}
          />
          <mesh
            position={[14.5, 0.3, 0]}
            geometry={ROLLER_END_CAP_GEO}
            material={CONVEYOR_MATERIALS.warningRed}
            dispose={null}
          />
        </>
      )}

      {/* Support legs - using shared materials, no shadows for small parts */}
      {ROLLER_SUPPORT_POSITIONS.map((x, i) => (
        <group key={i} position={[x, -0.3, 0]}>
          <mesh position={[0, 0, -1]} geometry={SHARED_GEOMETRIES.legVertical}>
            <primitive
              object={CONVEYOR_MATERIALS.paintedDarkGray}
              attach="material"
              dispose={null}
            />
          </mesh>
          <mesh position={[0, 0, 1]} geometry={SHARED_GEOMETRIES.legVertical}>
            <primitive
              object={CONVEYOR_MATERIALS.paintedDarkGray}
              attach="material"
              dispose={null}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// === FLOUR SACK ==========================================================

export {
  getFlourSackGeometry,
  FLOUR_STRIPE_GEOMETRY,
  FLOUR_STRIPE_MATERIAL,
} from '../utils/flourSacks';

export const BAG_BODY_OFFSET = new THREE.Matrix4().makeTranslation(0, FLOUR_SACK_HEIGHT / 2, 0);
// Body and all five printed faces share the same belt-contact datum.
export const BAG_STRIPE_OFFSET = BAG_BODY_OFFSET.clone();
const BAG_UP = new THREE.Vector3(0, 1, 0);
const BAG_IDLE_COLOR = new THREE.Color('#ffffff');
const BAG_HOVER_COLOR = new THREE.Color('#ffd99a');
const BAG_PRINT_COLOR = new THREE.Color('#245c55');

export function advanceBagPosition(
  currentX: number,
  speed: number,
  productionSpeed: number,
  delta: number
): number {
  const cappedDelta = Math.min(Math.max(delta, 0), 0.1);
  const next = currentX + speed * Math.max(0, productionSpeed) * cappedDelta;
  return wrapBagPosition(next);
}

/** Wrap a sack slot that has run past the tail back to the head. */
export function wrapBagPosition(next: number): number {
  if (next <= BAG_BOUNDARY) return next;
  return -BAG_BOUNDARY + ((next - BAG_BOUNDARY) % (BAG_BOUNDARY * 2));
}

/**
 * Belt length over which a sack scales in at the head and out at the tail.
 * The slot still wraps 42 m in one frame, but it does so at BAG_MIN_SCALE on
 * both sides, so no sack blinks out of or into existence mid-belt.
 */
const BAG_FADE_METRES = 1.2;
/** Never 0: InstancedMesh raycasting inverts each instance matrix. */
export const BAG_MIN_SCALE = 0.01;

export function bagEdgeScale(x: number): number {
  return Math.max(
    BAG_MIN_SCALE,
    smoothstep(BAG_BOUNDARY, BAG_BOUNDARY - BAG_FADE_METRES, Math.abs(x))
  );
}

/**
 * A slot keeps its sack mid-belt. When it wraps back to the head it is refilled
 * only if its packer is packing, so a broken or starved packer thins the belt
 * and an idle line runs its sacks off the end instead of streaming forever.
 */
export function nextBagOccupied(
  previousX: number,
  nextX: number,
  occupied: boolean,
  packerDischarging: boolean
): boolean {
  return nextX < previousX ? packerDischarging : occupied;
}

/**
 * Medium previously rendered 30 sacks as 60 individual draws. The body and
 * printed brand now remain independently shaded, animated and pickable in two
 * instanced draws. One tooltip follows the selected instance.
 */
const InstancedFlourBags: React.FC<{
  bags: FlourBag[];
  drive: ConveyorDrive;
}> = React.memo(({ bags, drive }) => {
  const bodiesRef = useRef<THREE.InstancedMesh>(null);
  const stripesRef = useRef<THREE.InstancedMesh>(null);
  const tooltipRef = useRef<THREE.Group>(null);
  const positionsRef = useRef<number[]>(bags.map((bag) => bag.position[0]));
  const occupiedRef = useRef<boolean[]>(bags.map(() => true));
  const bagScale = useMemo(() => new THREE.Vector3(), []);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const groupPosition = useMemo(() => new THREE.Vector3(), []);
  const groupRotation = useMemo(() => new THREE.Quaternion(), []);
  const groupMatrix = useMemo(() => new THREE.Matrix4(), []);
  const instanceMatrix = useMemo(() => new THREE.Matrix4(), []);
  const writeMatrices = (): void => {
    const bodies = bodiesRef.current;
    const stripes = stripesRef.current;
    if (!bodies || !stripes) return;

    for (let index = 0; index < bags.length; index += 1) {
      const bag = bags[index];
      const x = positionsRef.current[index];
      groupPosition.set(x, bag.position[1], bag.position[2]);
      groupRotation.setFromAxisAngle(BAG_UP, bag.rotation);
      // Scaling the group shrinks the sack into its belt-contact datum.
      bagScale.setScalar(occupiedRef.current[index] ? bagEdgeScale(x) : BAG_MIN_SCALE);
      groupMatrix.compose(groupPosition, groupRotation, bagScale);

      instanceMatrix.multiplyMatrices(groupMatrix, BAG_BODY_OFFSET);
      bodies.setMatrixAt(index, instanceMatrix);
      instanceMatrix.multiplyMatrices(groupMatrix, BAG_STRIPE_OFFSET);
      stripes.setMatrixAt(index, instanceMatrix);
    }

    bodies.instanceMatrix.needsUpdate = true;
    stripes.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    const bodies = bodiesRef.current;
    const stripes = stripesRef.current;
    if (!bodies || !stripes) return;

    positionsRef.current = bags.map((bag) => bag.position[0]);
    occupiedRef.current = bags.map(() => true);
    drive.sacksAboard = bags.length;
    bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    stripes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let index = 0; index < bags.length; index += 1) {
      bodies.setColorAt(index, BAG_IDLE_COLOR);
      stripes.setColorAt(index, BAG_PRINT_COLOR);
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (stripes.instanceColor) stripes.instanceColor.needsUpdate = true;
    writeMatrices();
    bodies.computeBoundingSphere();
    stripes.computeBoundingSphere();
    setHoveredIndex(null);
  }, [bags, drive]);

  useEffect(() => {
    const bodies = bodiesRef.current;
    if (!bodies) return;
    for (let index = 0; index < bags.length; index += 1) {
      bodies.setColorAt(index, index === hoveredIndex ? BAG_HOVER_COLOR : BAG_IDLE_COLOR);
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  }, [bags.length, hoveredIndex]);

  useFrame(() => {
    // Sacks ride the belt: they move by exactly the belt's own travel this
    // frame, so cargo and cleats cannot slip against each other.
    const travel = drive.travel;
    if (isTabVisible && travel > 0) {
      const packers = drive.packerDischarging;
      let aboard = 0;
      for (let index = 0; index < bags.length; index += 1) {
        const previous = positionsRef.current[index];
        const next = wrapBagPosition(previous + travel);
        const occupied = nextBagOccupied(
          previous,
          next,
          occupiedRef.current[index],
          packers.length === 0 || packers[index % packers.length]
        );
        positionsRef.current[index] = next;
        occupiedRef.current[index] = occupied;
        if (occupied) aboard += 1;
      }
      drive.sacksAboard = aboard;
      writeMatrices();
    }

    if (hoveredIndex !== null && tooltipRef.current) {
      const bag = bags[hoveredIndex];
      tooltipRef.current.position.set(
        positionsRef.current[hoveredIndex],
        bag.position[1] + 0.8,
        bag.position[2]
      );
    }
  });

  const hoveredBag = hoveredIndex === null ? null : bags[hoveredIndex];

  return (
    <group dispose={null}>
      <instancedMesh
        name="belt-sacks"
        ref={bodiesRef}
        args={[getFlourSackGeometry(), getFlourSackMaterial(), bags.length]}
        castShadow
        receiveShadow
        onPointerOver={(event) => {
          event.stopPropagation();
          // An empty slot is a sub-centimetre speck; it offers no hover target.
          if (event.instanceId !== undefined && occupiedRef.current[event.instanceId]) {
            setHoveredIndex(event.instanceId);
          }
        }}
        onPointerOut={() => setHoveredIndex(null)}
      >
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface
            asset={'flourSackUnit'}
            original={getFlourSackGeometry()}
            meshRef={bodiesRef}
          />
        </GeneratedBoundary>
      </instancedMesh>
      <instancedMesh
        ref={stripesRef}
        args={[FLOUR_SACK_PRINT_GEOMETRY, FLOUR_STRIPE_MATERIAL, bags.length]}
        receiveShadow
      />

      {hoveredBag && (
        <group ref={tooltipRef}>
          <Html center distanceFactor={10}>
            <ConveyorStockTooltip />
          </Html>
        </group>
      )}
    </group>
  );
});
