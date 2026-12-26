import React, {
  useRef,
  useMemo,
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  FACTORY_BOUNDS,
  SIFTER_LAYOUT,
  SITE_LAYOUT,
  getMachineAssemblyScale,
  installMachinePoint,
} from '../constants/siteLayout';
import { MachineType } from '../types';
import { RoofDaylight, beamTransmission } from './infrastructure/roofDaylight';
import {
  createAtmosphereState,
  createCelestialState,
  getOvercastWeight,
  sampleAtmosphere,
  sampleCelestial,
} from '../simulation/atmosphere';
import { useGraphicsStore } from '../stores/graphicsStore';
import { selectSafetyHoldActive, useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { plantTimeScale } from '../simulation/pace';
import { isMachineDischarging, machineFlowState } from '../simulation/lineFlow';
import { shouldRunThisFrame, getThrottleLevel } from '../utils/frameThrottle';
import { useShallow } from 'zustand/react/shallow';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { artOn } from '../runtime/artSwitches';
import { floorOn } from '../constants/floorFinish';
import { createColorDataTexture } from '../utils/textureGenerator';
import { buildVapourSpriteAlpha, STEAM_PUFF, VAPOUR_SPRITE_SIZE } from './flow/vapourSprite';
import { MILL_VENT_OFFSET, seedVentPuff } from './flow/ventPlume';
import { fieldDust, hallDistance } from '../shaders/hallDistance';

// ============================================================
// Shared particle sprite
// ============================================================

/**
 * One 32x32 radial-falloff sprite, shared by every point-based system here.
 *
 * Without it a `pointsMaterial` draws an opaque SQUARE: grain and steam popped
 * as hard-edged tiles against everything behind them. The soft edge is also
 * what makes the geometry-intersection seam nearly invisible without a scene
 * depth texture - a particle's contribution is already ~0 at its silhouette.
 */
let particleSpriteCache: THREE.DataTexture | null = null;

const getParticleSprite = (): THREE.DataTexture => {
  if (particleSpriteCache) return particleSpriteCache;

  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const linear = 1 - d;
      // Smoothstep the falloff so the sprite has no visible ring at any mip.
      const alpha = linear * linear * (3 - 2 * linear);
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }

  const texture = createColorDataTexture(data, size, size);
  // gl_PointCoord runs 0..1 across the sprite; repeat wrapping would fold the
  // falloff back on itself at the edges.
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  particleSpriteCache = texture;
  return texture;
};

/** The steam vents' Gaussian vapour sprite (flow/vapourSprite.ts), shared. */
let vapourSpriteCache: THREE.DataTexture | null = null;

const getVapourSprite = (): THREE.DataTexture => {
  if (vapourSpriteCache) return vapourSpriteCache;
  const texture = createColorDataTexture(
    buildVapourSpriteAlpha(),
    VAPOUR_SPRITE_SIZE,
    VAPOUR_SPRITE_SIZE
  );
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  vapourSpriteCache = texture;
  return texture;
};

// ============================================================
// Dust Animation Manager - Centralized useFrame for all particle systems
// ============================================================

interface DustParticlesEntry {
  type: 'dustParticles';
  meshRef: React.RefObject<THREE.InstancedMesh | null>;
  pool: ParticlePool;
  colorArray: Float32Array;
  colorAttr: React.RefObject<THREE.InstancedBufferAttribute | null>;
  hiddenMatrix: THREE.Matrix4;
  count: number;
  isDaytime: boolean;
  isGoldenWindow: boolean;
  throttleLevel: number;
}

interface MachineSteamEntry {
  type: 'machineSteam';
  particlesRef: React.RefObject<THREE.Points | null>;
  velocities: Float32Array;
  lifetimes: Float32Array;
  lifeAttr: React.RefObject<THREE.BufferAttribute | null>;
  count: number;
  steamType: 'steam' | 'dust' | 'exhaust';
}

type DustEntry = DustParticlesEntry | MachineSteamEntry;

interface DustAnimationContextValue {
  register: (id: string, entry: DustEntry) => void;
  unregister: (id: string) => void;
}

const DustAnimationContext = createContext<DustAnimationContextValue | null>(null);

export const DustAnimationManager: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const entriesRef = useRef<Map<string, DustEntry>>(new Map());
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const prefersReducedMotion = useReducedMotion();

  const register = useCallback((id: string, entry: DustEntry) => {
    entriesRef.current.set(id, entry);
  }, []);

  const unregister = useCallback((id: string) => {
    entriesRef.current.delete(id);
  }, []);

  useFrame((_, delta) => {
    if (!isTabVisible) return;

    // Accessibility gate. Every system here now SEEDS itself on mount, so under
    // `prefers-reduced-motion` the fields are still rendered - they simply hold
    // still. Previously the gate left dust as an unwritten (zero-matrix, black)
    // buffer, which is why it never appeared at all.
    if (prefersReducedMotion) return;

    // Machine exhaust is plant motion: the puffs hold with the shift
    // clock and run at the pace. Dust motes are air and stay on the frame clock.
    const gameSpeed = useGameSimulationStore.getState().gameSpeed;
    const plantScale = plantTimeScale(gameSpeed);

    for (const entry of entriesRef.current.values()) {
      switch (entry.type) {
        case 'dustParticles':
          if (!shouldRunThisFrame(entry.throttleLevel)) continue;
          animateDustParticles(entry, dustTicks(entry.throttleLevel, delta));
          break;
        case 'machineSteam':
          if (plantScale <= 0 || !shouldRunThisFrame(3)) continue;
          // Capped so a 4x step stays a stable integration step for the puffs.
          animateMachineSteam(entry, Math.min(delta * 3 * plantScale, 0.2));
          break;
      }
    }
  });

  const contextValue = React.useMemo(() => ({ register, unregister }), [register, unregister]);

  return (
    <DustAnimationContext.Provider value={contextValue}>{children}</DustAnimationContext.Provider>
  );
};

function useDustAnimation() {
  return useContext(DustAnimationContext);
}

// Pure animation functions

/**
 * Dust steps in 60 Hz ticks of elapsed time, not one per drawn frame: it drifted
 * twice as fast on a 120 Hz display and kept moving under a held frame clock,
 * where delta is 0. A throttled pass runs one frame in `throttleLevel`, so it
 * covers that many frames of this one's delta. Identical to the old step at 60 fps.
 */
export const dustTicks = (throttleLevel: number, delta: number): number =>
  throttleLevel * Math.min(Math.max(delta, 0), 0.1) * 60;

/**
 * Write every dust instance's matrix and colour.
 *
 * `ticks` is 0 for the mount-time seed pass. three zero-fills
 * `instanceMatrix` and the colour buffer, so without a seed every mote carried
 * a degenerate zero matrix and a pure-black vertex colour until the first
 * animation tick - and never got one at all under reduced motion.
 */
function animateDustParticles(entry: DustParticlesEntry, ticks: number) {
  const advance = ticks > 0;
  if (!entry.meshRef.current) return;
  const mesh = entry.meshRef.current;
  const particles = entry.pool.particles;
  const shelterDust = fieldDust.value > 0;
  let light = 0;
  if (entry.isDaytime && !useGraphicsStore.getState().graphics.perfDebug.disableLightingPolish) {
    const { gameDay, gameTime, weather } = useGameSimulationStore.getState();
    const sky = sampleAtmosphere(gameDay, gameTime, weather, flourSky);
    const sun = sampleCelestial(sky, flourSun);
    light = beamTransmission(sun, getOvercastWeight(sky.cloudCoverage));
    if (light > 0) flourLight.aim(sun.sunDirection);
  }

  for (let i = 0; i < entry.count; i++) {
    const particle = particles[i];

    if (!particle.active) {
      mesh.setMatrixAt(i, entry.hiddenMatrix);
      continue;
    }

    // Motes advance in 60 Hz ticks of elapsed time (see `dustTicks`), so the
    // drift and cycle rate hold on every quality tier and refresh rate.
    if (advance) {
      particle.lifetime += ticks;

      if (particle.lifetime > particle.maxLifetime) {
        particle.t = Math.random() * 100;
        particle.xFactor = randomMoteX();
        particle.yFactor = randomMoteYFactor();
        particle.zFactor = randomMoteZ();
        particle.lifetime = 0;
        particle.maxLifetime = 200 + Math.random() * 300;
      }
    }

    const { factor, speed, xFactor, yFactor, zFactor } = particle;
    if (advance) particle.t += speed * ticks;
    const t = particle.t;

    const s = Math.max(0.3, Math.cos(t) * 0.5 + 0.5);

    const x = xFactor + Math.cos((t / 10) * factor) * 2;
    let y = yFactor + Math.sin((t / 10) * factor) * 2 + MOTE_BASE_Y;
    const z = zFactor + Math.cos((t / 10) * factor) * 2;

    if (y < 1) y = MOTE_MAX_Y - 2;
    if (y > MOTE_MAX_Y) y = MOTE_BASE_Y;

    const lightIntensity = light > 0 ? light * flourLight.at(x, y, z) : 0;

    // Motes swell AND brighten inside a shaft. With additive blending
    // brightness IS presence, so the old +0.004/+0.047/+0.22 colour nudge made
    // the shafts effectively invisible.
    const scaleMultiplier = 1 + lightIntensity * 2.5;
    const clearance = shelterDust ? hallDistance(x, y, z) : 4;
    const finalScale = s * 0.8 * scaleMultiplier * THREE.MathUtils.smoothstep(clearance, 0, 0.55);

    tempPosition.set(x, y, z);
    // Divert the visible mote around static equipment without integrating
    // extra state into its path. A held frame always has the same offset.
    if (clearance > 0 && clearance < 0.8) {
      const push = (0.8 - clearance) * 0.52;
      tempPosition.x += push * (hallDistance(x + 0.2, y, z) - hallDistance(x - 0.2, y, z));
      tempPosition.y += push * (hallDistance(x, y + 0.2, z) - hallDistance(x, y - 0.2, z));
      tempPosition.z += push * (hallDistance(x, y, z + 0.2) - hallDistance(x, y, z - 0.2));
    }
    tempScale.setScalar(finalScale);
    tempMatrix.compose(tempPosition, tempQuaternion, tempScale);

    mesh.setMatrixAt(i, tempMatrix);

    const gain = entry.isGoldenWindow ? 0.28 + 3.25 * lightIntensity : 0.18 + 1.9 * lightIntensity;
    if (entry.isGoldenWindow) {
      entry.colorArray[i * 3] = 1.0 * gain;
      entry.colorArray[i * 3 + 1] = 0.8 * gain;
      entry.colorArray[i * 3 + 2] = 0.44 * gain;
    } else {
      entry.colorArray[i * 3] = 0.996 * gain;
      entry.colorArray[i * 3 + 1] = 0.953 * gain;
      entry.colorArray[i * 3 + 2] = 0.78 * gain;
    }
  }

  mesh.instanceMatrix.needsUpdate = true;

  if (entry.colorAttr.current) {
    entry.colorAttr.current.needsUpdate = true;
  }
}

function animateMachineSteam(entry: MachineSteamEntry, delta: number) {
  if (!entry.particlesRef.current) return;
  const pos = entry.particlesRef.current.geometry.attributes.position.array as Float32Array;

  for (let i = 0; i < entry.count; i++) {
    entry.lifetimes[i] += delta * (entry.steamType === 'steam' ? 1.5 : 1);

    if (entry.lifetimes[i] > 1) {
      entry.lifetimes[i] = 0;
      const { position, velocity } = seedVentPuff(entry.steamType, false);
      pos.set(position, i * 3);
      entry.velocities.set(velocity, i * 3);
    }

    pos[i * 3] += entry.velocities[i * 3] * delta;
    pos[i * 3 + 1] += entry.velocities[i * 3 + 1] * delta;
    pos[i * 3 + 2] += entry.velocities[i * 3 + 2] * delta;

    entry.velocities[i * 3] += (Math.random() - 0.5) * delta * 0.5;
    entry.velocities[i * 3 + 2] += (Math.random() - 0.5) * delta * 0.5;

    if (entry.steamType === 'steam') {
      entry.velocities[i * 3 + 1] *= 0.98;
    }
  }

  entry.particlesRef.current.geometry.attributes.position.needsUpdate = true;
  // `lifetimes` is bound directly as the `aLife` attribute: the shader grows and
  // fades each puff over its own life, so puffs no longer pop in at full opacity.
  if (entry.lifeAttr.current) entry.lifeAttr.current.needsUpdate = true;
}

interface DustParticlesProps {
  count: number;
}

// Particle pool for reuse
interface PooledParticle {
  t: number;
  factor: number;
  speed: number;
  xFactor: number;
  yFactor: number;
  zFactor: number;
  active: boolean;
  lifetime: number;
  maxLifetime: number;
}

// Use the same sloped openings as the light rig. A vertical cone left
// the flour glittering under dark roof panels in the afternoon.
const flourSky = createAtmosphereState();
const flourSun = createCelestialState();
const flourLight = new RoofDaylight();

// The mote field fills the hall below the roof deck. Each mote wanders up to
// 2 m about its anchor, so anchors are inset 4 m to keep the field 2 m clear of
// the walls.
const MOTE_WANDER = 2;
const MOTE_WALL_INSET = 2 + MOTE_WANDER;
const MOTE_BASE_Y = 5;
const MOTE_MAX_Y = 20;
const MOTE_MIN_X = FACTORY_BOUNDS.minX + MOTE_WALL_INSET;
const MOTE_SPAN_X = FACTORY_BOUNDS.maxX - FACTORY_BOUNDS.minX - MOTE_WALL_INSET * 2;
const MOTE_MIN_Z = FACTORY_BOUNDS.minZ + MOTE_WALL_INSET;
const MOTE_SPAN_Z = FACTORY_BOUNDS.maxZ - FACTORY_BOUNDS.minZ - MOTE_WALL_INSET * 2;
/** Anchor heights keep the mote (base + anchor + wander) at or below MOTE_MAX_Y. */
const MOTE_SPAN_Y_FACTOR = MOTE_MAX_Y - MOTE_BASE_Y - MOTE_WANDER;
const randomMoteX = (): number => MOTE_MIN_X + Math.random() * MOTE_SPAN_X;
const randomMoteYFactor = (): number => Math.random() * MOTE_SPAN_Y_FACTOR;
const randomMoteZ = (): number => MOTE_MIN_Z + Math.random() * MOTE_SPAN_Z;
/** Culling volume for the whole mote field, wander included. */
const MOTE_BOUNDING_SPHERE = new THREE.Box3(
  new THREE.Vector3(FACTORY_BOUNDS.minX, 0, FACTORY_BOUNDS.minZ),
  new THREE.Vector3(FACTORY_BOUNDS.maxX, MOTE_MAX_Y, FACTORY_BOUNDS.maxZ)
).getBoundingSphere(new THREE.Sphere());

// Cached vectors for performance
const tempPosition = new THREE.Vector3();
const tempMatrix = new THREE.Matrix4();
const tempScale = new THREE.Vector3();
const tempQuaternion = new THREE.Quaternion();

// Particle pool class for efficient memory management
class ParticlePool {
  particles: PooledParticle[];
  maxCount: number;
  activeCount: number;

  constructor(maxCount: number) {
    this.maxCount = maxCount;
    this.activeCount = 0;
    this.particles = [];

    // Pre-allocate all particles
    for (let i = 0; i < maxCount; i++) {
      this.particles.push(this.createParticle(false));
    }
  }

  createParticle(active = true): PooledParticle {
    return {
      t: Math.random() * 100,
      factor: 20 + Math.random() * 80,
      speed: 0.005 + Math.random() / 300,
      xFactor: randomMoteX(),
      yFactor: randomMoteYFactor(),
      zFactor: randomMoteZ(),
      active,
      lifetime: 0,
      maxLifetime: 200 + Math.random() * 300, // Particles live 200-500 frames
    };
  }

  activateParticle(index: number): void {
    if (index < this.maxCount && !this.particles[index].active) {
      const p = this.particles[index];
      p.active = true;
      p.lifetime = 0;
      p.t = Math.random() * 100;
      p.factor = 20 + Math.random() * 80;
      p.speed = 0.005 + Math.random() / 300;
      p.xFactor = randomMoteX();
      p.yFactor = randomMoteYFactor();
      p.zFactor = randomMoteZ();
      p.maxLifetime = 200 + Math.random() * 300;
      this.activeCount++;
    }
  }

  deactivateParticle(index: number): void {
    if (index < this.maxCount && this.particles[index].active) {
      this.particles[index].active = false;
      this.activeCount--;
    }
  }

  // Ensure we have the right number of active particles
  setActiveCount(count: number): void {
    count = Math.min(count, this.maxCount);

    // Activate particles if needed
    while (this.activeCount < count) {
      for (let i = 0; i < this.maxCount; i++) {
        if (!this.particles[i].active) {
          this.activateParticle(i);
          break;
        }
      }
    }

    // Deactivate particles if needed
    while (this.activeCount > count) {
      for (let i = this.maxCount - 1; i >= 0; i--) {
        if (this.particles[i].active) {
          this.deactivateParticle(i);
          break;
        }
      }
    }
  }
}

// ============================================================
// Dust mote material
// ============================================================

/** FIXED literal, never a timestamp - a changing cache key recompiles the
 *  program every frame (see CLAUDE.md, "Shader Cache Key Bug"). */
const DUST_MOTE_CACHE_KEY = 'millos-dust-mote-v1';

/**
 * Camera-facing additive mote.
 *
 * Two triangles instead of a 36-vertex dodecahedron, always facing the camera,
 * with a radial alpha falloff so it reads as an out-of-focus speck rather than
 * a polygon. `depthTest` stays ON (motes are correctly occluded by geometry);
 * `depthWrite` is off so they never occlude each other.
 */
const createDustMoteMaterial = (): THREE.MeshBasicMaterial => {
  const material = new THREE.MeshBasicMaterial({
    // White. The instance colours below are authoritative; a tint here would
    // multiply the same hue in twice.
    color: '#ffffff',
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  // B4: a mote a few steps from the eye was a hard white dot. ART B4: the first span goes.
  const soft = artOn('B4');
  const nearEye = soft ? '2.4, 8.0' : '0.6, 2.5';
  // In a sunbeam a mote was drawn at twice white, so its soft edge burnt out to a hard disc.
  // From about three pixels across it is held to a faint, round-shouldered glow.
  const glow = soft
    ? `float motePixels = 1.0 / max( fwidth( vMoteUv.x ), 1e-4 );
        float moteLarge = smoothstep( 2.0, 7.0, motePixels );
        moteFalloff = mix( moteFalloff, moteFalloff * moteFalloff, moteLarge );
        diffuseColor.rgb = min( diffuseColor.rgb, vec3( mix( 2.5, 0.3, moteLarge ) ) );`
    : '';

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vMoteUv;
        varying float vMoteViewZ;`
      )
      .replace(
        '#include <project_vertex>',
        `// Billboard around the instance's translation. The instance SCALE is
        // read back explicitly: it carries both the light-shaft size response
        // and the zero-scale used to hide pooled-but-inactive motes, so
        // dropping it would make every inactive particle visible.
        float moteScale = length( instanceMatrix[ 0 ].xyz );
        vec4 mvPosition = modelViewMatrix * vec4( ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz, 1.0 );
        mvPosition.xy += position.xy * moteScale;
        gl_Position = projectionMatrix * mvPosition;
        vMoteUv = uv;
        vMoteViewZ = - mvPosition.z;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vMoteUv;
        varying float vMoteViewZ;`
      )
      .replace(
        '#include <opaque_fragment>',
        `float moteFalloff = 1.0 - smoothstep( 0.16, 0.5, length( vMoteUv - 0.5 ) );
        // Near-camera ramp. This is an APPROXIMATION of a soft particle: it
        // removes the near-clip pop, but without a scene depth texture a mote
        // still terminates where it meets geometry. The radial falloff above is
        // what keeps that seam from reading as a hard edge.
        moteFalloff *= smoothstep( ${nearEye}, vMoteViewZ );
        ${glow}
        diffuseColor.a *= moteFalloff;
        #include <opaque_fragment>`
      );
  };

  material.customProgramCacheKey = () =>
    soft ? `${DUST_MOTE_CACHE_KEY}-soft` : DUST_MOTE_CACHE_KEY;
  return material;
};

// Hidden matrix for inactive particles (scaled to 0)
const HIDDEN_MOTE_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

export const DustParticles: React.FC<DustParticlesProps> = ({ count }) => {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const idRef = useRef(`dustParticles-${Math.random().toString(36).slice(2, 9)}`);
  const context = useDustAnimation();
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const prefersReducedMotion = useReducedMotion();

  // PERF: Only re-render when daytime or golden-hour window changes, not every tick
  const { isDaytime, isGoldenWindow } = useGameSimulationStore(
    useShallow((state) => ({
      isDaytime: state.gameTime >= 6 && state.gameTime < 18.5,
      isGoldenWindow:
        (state.gameTime >= 6 && state.gameTime < 8.5) ||
        (state.gameTime >= 15.5 && state.gameTime < 18.5),
    }))
  );

  const { dustParticleCount, enableDustParticles, quality } = useGraphicsStore(
    useShallow((state) => ({
      dustParticleCount: state.graphics.dustParticleCount,
      enableDustParticles: state.graphics.enableDustParticles,
      quality: state.graphics.quality,
    }))
  );

  // Use graphics setting for particle count
  const effectiveCount = Math.min(count, dustParticleCount);

  // Create particle pool with max count
  const pool = useMemo(() => new ParticlePool(count), [count]);

  // Ensure correct number of active particles
  useEffect(() => {
    pool.setActiveCount(effectiveCount);
  }, [pool, effectiveCount]);

  // Pre-allocated color array for vertex colors
  const colorArray = useMemo(() => new Float32Array(count * 3).fill(0), [count]);
  const colorAttr = useRef<THREE.InstancedBufferAttribute | null>(null);

  const material = useMemo(() => createDustMoteMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);

  // Check if dust particles are enabled (after all hooks)
  const isEnabled = enableDustParticles;

  // Throttle particle updates based on graphics quality (200+ particles is expensive)
  const throttleLevel = getThrottleLevel(quality);

  // Seed matrices and colours BEFORE the first frame, and pin the culling
  // volume.
  //
  // `InstancedMesh` carries its own `boundingSphere` field, and
  // `Frustum.intersectsObject` prefers it over the geometry's - so the old
  // `mesh.geometry.boundingSphere = ...` assignment did nothing for culling,
  // and three instead auto-computed a sphere from the (then all-zero) instance
  // matrices: radius 0 at the world origin. Assign the object-level sphere.
  useLayoutEffect(() => {
    const instanced = mesh.current;
    if (!instanced) return;

    pool.setActiveCount(effectiveCount);
    animateDustParticles(
      {
        type: 'dustParticles',
        meshRef: mesh,
        pool,
        colorArray,
        colorAttr,
        hiddenMatrix: HIDDEN_MOTE_MATRIX,
        count,
        isDaytime,
        isGoldenWindow,
        throttleLevel,
      },
      0
    );

    // Particles fill the factory hall below MOTE_MAX_Y.
    instanced.boundingSphere = MOTE_BOUNDING_SPHERE.clone();
  }, [count, effectiveCount, pool, colorArray, isDaytime, isGoldenWindow, throttleLevel]);

  // Register with manager if available
  useEffect(() => {
    if (context && isEnabled) {
      context.register(idRef.current, {
        type: 'dustParticles',
        meshRef: mesh,
        pool,
        colorArray,
        colorAttr,
        hiddenMatrix: HIDDEN_MOTE_MATRIX,
        count,
        isDaytime,
        isGoldenWindow,
        throttleLevel,
      });
      return () => context.unregister(idRef.current);
    }
  }, [context, isEnabled, pool, colorArray, count, isDaytime, isGoldenWindow, throttleLevel]);

  // Fallback useFrame when not in manager context
  useFrame((_, delta) => {
    if (context) return; // Manager handles animation
    if (!mesh.current || !isEnabled || !isTabVisible || prefersReducedMotion) return;
    if (!shouldRunThisFrame(throttleLevel)) return;
    animateDustParticles(
      {
        type: 'dustParticles',
        meshRef: mesh,
        pool,
        colorArray,
        colorAttr,
        hiddenMatrix: HIDDEN_MOTE_MATRIX,
        count,
        isDaytime,
        isGoldenWindow,
        throttleLevel,
      },
      dustTicks(throttleLevel, delta)
    );
  });

  // Return null if disabled (after all hooks have been called)
  if (!isEnabled) {
    return null;
  }

  // Use key to force remount when count changes, preventing buffer resize error
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, count]}
      material={material}
      frustumCulled={true}
      key={`dust-particles-${count}`}
    >
      {/* Two triangles per mote, billboarded in the vertex shader - the old
          dodecahedron was 36 vertices and still read as a hard polygon. */}
      <planeGeometry args={[0.09, 0.09]}>
        <instancedBufferAttribute
          ref={colorAttr}
          attach="attributes-color"
          count={count}
          array={colorArray}
          itemSize={3}
          args={[colorArray, 3]}
        />
      </planeGeometry>
    </instancedMesh>
  );
};

const HAZE_BOX_MAIN = new THREE.BoxGeometry(100, 30, 80);
const HAZE_BOX_LOWER = new THREE.BoxGeometry(100, 8, 80);
const HAZE_BOX_WARM = new THREE.BoxGeometry(60, 12, 20);

// Atmospheric haze for depth and industrial atmosphere
export const AtmosphericHaze: React.FC = () => {
  const enableAtmosphericHaze = useGraphicsStore((state) => state.graphics.enableAtmosphericHaze);
  const isEnabled = enableAtmosphericHaze;

  // Pre-created materials for better performance - depthTest false to prevent flickering
  const materials = useMemo(
    () => ({
      main: new THREE.MeshBasicMaterial({
        color: '#fef3c7',
        transparent: true,
        opacity: 0.012,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      }),
      lower: new THREE.MeshBasicMaterial({
        color: '#e2e8f0',
        transparent: true,
        opacity: 0.018,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      }),
      accent: new THREE.MeshBasicMaterial({
        color: '#fcd34d',
        transparent: true,
        opacity: 0.008,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      }),
    }),
    []
  );

  // Return null if disabled (after all hooks have been called)
  if (!isEnabled) {
    return null;
  }

  return (
    <group>
      {/* Main atmospheric volume - subtle golden industrial haze */}
      <mesh position={[0, 15, 0]} material={materials.main}>
        <primitive object={HAZE_BOX_MAIN} attach="geometry" dispose={null} />
      </mesh>

      {/* Lower haze layer - denser near floor */}
      <mesh position={[0, 4, 0]} material={materials.lower}>
        <primitive object={HAZE_BOX_LOWER} attach="geometry" dispose={null} />
      </mesh>

      {/* Accent haze near machinery zones */}
      <mesh position={[0, 8, -15]} material={materials.accent}>
        <primitive object={HAZE_BOX_WARM} attach="geometry" dispose={null} />
      </mesh>
    </group>
  );
};

// ============================================================
// Machine steam / dust vents
// ============================================================

/** Device-pixel cap on a dust or exhaust puff; steam uses STEAM_PUFF's. */
const VENT_MAX_POINT_PIXELS = 64;

/**
 * Camera distance over which every vent puff fades out, in metres, set by
 * `MachineSteamVents` from its quality's cull distance. Each puff fades by its
 * own distance in the vertex shader, so a plume thins away as the camera pulls
 * back and is already clear when the vent is culled, rather than vanishing
 * whole at the cull line. One shared pair of uniforms for every vent.
 */
export const VENT_FADE_UNIFORMS = {
  uVentFadeStart: { value: 30 },
  uVentFadeEnd: { value: 40 },
};

/** The fade band for a cull distance: the last quarter of it. */
export function ventFadeBand(cullDistance: number): { start: number; end: number } {
  return { start: cullDistance * 0.75, end: cullDistance };
}

/**
 * Steam material with per-point life response.
 *
 * `lifetimes` is bound straight to the geometry as `aLife`, so the shader can
 * grow each puff as it rises and fade it in and out over its own life. Before
 * this, `lifetimes` only decided when to respawn: every puff popped to full
 * opacity the instant it recycled.
 */
export const createMachineSteamMaterial = (
  color: string,
  size: number,
  opacity: number,
  sprite: THREE.Texture,
  maxPointPixels: number
): THREE.PointsMaterial => {
  const maxPoint = Math.max(1, Math.round(maxPointPixels)).toFixed(1);
  const material = new THREE.PointsMaterial({
    color,
    size,
    opacity,
    map: sprite,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, VENT_FADE_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aLife;
        uniform float uVentFadeStart;
        uniform float uVentFadeEnd;
        varying float vLifeAlpha;`
      )
      .replace(
        '#include <logdepthbuf_vertex>',
        `// Puffs expand as they rise - the single strongest cue that reads as
        // vapour rather than dots. Clamped because gl_PointSize above the
        // driver's ALIASED_POINT_SIZE_RANGE is silently clamped anyway.
        gl_PointSize *= 1.0 + 1.6 * aLife;
        gl_PointSize = clamp( gl_PointSize, 1.0, ${maxPoint} );
        vLifeAlpha = smoothstep( 0.0, 0.12, aLife ) * ( 1.0 - smoothstep( 0.55, 1.0, aLife ) );
        float ventDistance = distance( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz, cameraPosition );
        vLifeAlpha *= 1.0 - smoothstep( uVentFadeStart, uVentFadeEnd, ventDistance );
        #include <logdepthbuf_vertex>`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vLifeAlpha;`
      )
      .replace(
        '#include <alphatest_fragment>',
        `diffuseColor.a *= vLifeAlpha;
        #include <alphatest_fragment>`
      );
  };

  // Stable per configuration: the cap is the only thing that changes the source.
  material.customProgramCacheKey = () => `millos-machine-steam-v3-${maxPoint}`;
  return material;
};

// Machine steam/dust effect for industrial atmosphere
interface MachineSteamProps {
  position: [number, number, number];
  /** Install scale of the vent's machine: positions, drift and puff size. */
  scale?: number;
  type: 'steam' | 'dust' | 'exhaust';
  intensity?: number;
}

/** Flour in the air is pale and hardly there; it hung over the sifters as orange dots. */
const FLOUR_DUST = floorOn(11);

const MachineSteamParticle: React.FC<MachineSteamProps> = ({
  position,
  scale = 1,
  type,
  intensity = 1,
}) => {
  const particlesRef = useRef<THREE.Points>(null);
  const lifeAttrRef = useRef<THREE.BufferAttribute>(null);
  const idRef = useRef(`machineSteam-${Math.random().toString(36).slice(2, 9)}`);
  const context = useDustAnimation();
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const prefersReducedMotion = useReducedMotion();
  const isSteam = type === 'steam';
  const flour = FLOUR_DUST && type === 'dust';
  const count = isSteam ? STEAM_PUFF.count : flour ? 12 : type === 'dust' ? 30 : 20;

  const { positions, velocities, lifetimes } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const life = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const { position, velocity } = seedVentPuff(type, true);
      life[i] = Math.random(); // Random starting lifetime
      // Already that far along its path, so a held clock (the plant paused,
      // or an art capture) shows a formed plume rather than every puff
      // stacked at the vent mouth at its mature size.
      const travelled = type === 'dust' && !FLOUR_DUST ? 0 : life[i] / (type === 'steam' ? 1.5 : 1);
      for (let axis = 0; axis < 3; axis++) {
        pos[i * 3 + axis] = position[axis] + velocity[axis] * travelled;
        vel[i * 3 + axis] = velocity[axis];
      }
    }

    return { positions: pos, velocities: vel, lifetimes: life };
  }, [count, type]);

  // ART finFloor: '#d4a574' goes when finFloor is on for good
  const color =
    type === 'steam' ? '#e2e8f0' : flour ? '#efe9da' : type === 'dust' ? '#d4a574' : '#9ca3af';
  const baseOpacity = isSteam ? STEAM_PUFF.opacity : flour ? 0.14 : 0.44;
  const baseSize = isSteam ? STEAM_PUFF.size : flour ? 0.35 : 0.2;

  const material = useMemo(
    () =>
      createMachineSteamMaterial(
        color,
        baseSize * intensity * scale,
        baseOpacity * intensity,
        isSteam || flour ? getVapourSprite() : getParticleSprite(),
        isSteam || flour ? STEAM_PUFF.maxPointPixels : VENT_MAX_POINT_PIXELS
      ),
    [color, baseSize, baseOpacity, flour, intensity, isSteam, scale]
  );
  useEffect(() => () => material.dispose(), [material]);

  const entry = useMemo<MachineSteamEntry>(
    () => ({
      type: 'machineSteam',
      particlesRef,
      velocities,
      lifetimes,
      lifeAttr: lifeAttrRef,
      count,
      steamType: type,
    }),
    [velocities, lifetimes, count, type]
  );

  // Register with manager if available
  useEffect(() => {
    if (context) {
      context.register(idRef.current, entry);
      return () => context.unregister(idRef.current);
    }
  }, [context, entry]);

  // Fallback useFrame when not in manager context
  useFrame((_, delta) => {
    if (context) return; // Manager handles animation
    if (!particlesRef.current || !isTabVisible || prefersReducedMotion) return;
    if (!shouldRunThisFrame(3)) return;
    // Plant motion, as in the manager: held with the clock, scaled by pace.
    const plantScale = plantTimeScale(useGameSimulationStore.getState().gameSpeed);
    if (plantScale <= 0) return;
    animateMachineSteam(entry, Math.min(delta * 3 * plantScale, 0.2));
  });

  // Use key to force remount when count changes, preventing buffer resize error
  return (
    <points
      ref={particlesRef}
      position={position}
      scale={scale}
      material={material}
      key={`steam-${count}-${type}`}
    >
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
          args={[positions, 3]}
        />
        <bufferAttribute
          ref={lifeAttrRef}
          attach="attributes-aLife"
          count={count}
          array={lifetimes}
          itemSize={1}
          args={[lifetimes, 1]}
        />
      </bufferGeometry>
    </points>
  );
};

// Vents are anchored to SITE_LAYOUT.machines and sit just outside a real
// surface of each CompactMachines part, so every puff leaves the casing:
// - roller mills: beside the louvred vent face on the west side (x - 2.4),
// - plansifters: at the front corner of the cap deck opposite the status
//   beacon (MACHINE_BEACON_MOUNTS), clear of the central inlet,
// - packers: on the hopper lid (HOPPER is 1.5 m tall at y 5.72), off its centre.
type SteamSource = {
  /** The machine this vent belongs to; it vents only while that machine works. */
  machineId: string;
  position: [number, number, number];
  /** The machine's install scale, which the plume shares. */
  scale: number;
  type: 'steam' | 'dust' | 'exhaust';
  intensity: number;
};

/** Grinding heat: alternate steam and exhaust along the mill row. */
const MILL_VENTS: readonly Pick<SteamSource, 'type' | 'intensity'>[] = [
  { type: 'steam', intensity: 0.8 },
  { type: 'exhaust', intensity: 0.6 },
  { type: 'steam', intensity: 0.9 },
  { type: 'exhaust', intensity: 0.7 },
];
const SIFTER_DUST_INTENSITY = [1, 0.9, 0.8] as const;
const PACKER_DUST_INTENSITY = [0.7, 0.8, 0.6] as const;

const SIFTER_VENT_OFFSET: [number, number, number] = [
  -2.2,
  SIFTER_LAYOUT.capCentreY + SIFTER_LAYOUT.capHeight / 2 + 0.1,
  1.9,
];
const PACKER_VENT_OFFSET: [number, number, number] = [0.45, 5.72 + 1.5 / 2 + 0.1, 0.45];

/**
 * Vent offsets are in each machine's authored metres; install them with it.
 * The plume is installed with it too: its puffs, their drift and their sprite
 * size are authored against the authored casing (ventPlume.test.ts pins the
 * mill plume's clearance from the louvres in those metres), so a mill
 * installed at 0.4 vents a 0.4 plume rather than an authored-size one that
 * would stand 0.17 m off its louvres and dwarf the machine.
 */
const ventOn = (
  type: MachineType,
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  offset: readonly [number, number, number]
): { position: [number, number, number]; scale: number } => ({
  position: installMachinePoint({ type, size, position }, offset),
  scale: getMachineAssemblyScale({ type, size })[0],
});

export const STEAM_SOURCES: readonly SteamSource[] = [
  ...SITE_LAYOUT.machines.rollerMills.map(({ id, position }, i) => ({
    machineId: id,
    ...ventOn(
      MachineType.ROLLER_MILL,
      SITE_LAYOUT.machineDimensions.rollerMill,
      position,
      MILL_VENT_OFFSET
    ),
    ...MILL_VENTS[i % MILL_VENTS.length],
  })),
  ...SITE_LAYOUT.machines.sifters.map(({ id, position }, i) => ({
    machineId: id,
    ...ventOn(
      MachineType.PLANSIFTER,
      SITE_LAYOUT.machineDimensions.sifter,
      position,
      SIFTER_VENT_OFFSET
    ),
    type: 'dust' as const,
    intensity: SIFTER_DUST_INTENSITY[i % SIFTER_DUST_INTENSITY.length],
  })),
  ...SITE_LAYOUT.machines.packers.map(({ id, position }, i) => ({
    machineId: id,
    ...ventOn(
      MachineType.PACKER,
      SITE_LAYOUT.machineDimensions.packer,
      position,
      PACKER_VENT_OFFSET
    ),
    type: 'dust' as const,
    intensity: PACKER_DUST_INTENSITY[i % PACKER_DUST_INTENSITY.length],
  })),
];

// Steam vents component - renders multiple steam sources near machines.
//
// Distance culling used to write the camera position into React state twice a
// second. Each write re-rendered this component, changed the child key set and
// remounted every `<points>` - a fresh BufferGeometry and Float32Array upload,
// forever. The vents are now permanently mounted and culled by toggling
// `.visible` inside the frame loop: zero React renders, zero reallocation.
export const MachineSteamVents: React.FC = () => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const isEnabled = quality !== 'low';
  const groupRef = useRef<THREE.Group>(null);
  // Machines stop under a fire drill or emergency stop, and so do their vents.
  const safetyHold = useGameSimulationStore(selectSafetyHoldActive);

  // Distance threshold for culling steam sources (in world units). The puffs
  // have faded out by here (`VENT_FADE_UNIFORMS`), so the cull draws nothing
  // different; it only stops paying for invisible plumes.
  const cullDistance = quality === 'ultra' ? 60 : quality === 'high' ? 50 : 40;
  useEffect(() => {
    const band = ventFadeBand(cullDistance);
    VENT_FADE_UNIFORMS.uVentFadeStart.value = band.start;
    VENT_FADE_UNIFORMS.uVentFadeEnd.value = band.end;
  }, [cullDistance]);

  // On medium quality, render half the sources. Depends on `quality` only, so
  // the child list is stable between renders.
  const activeSources = useMemo(
    () => (quality === 'medium' ? STEAM_SOURCES.filter((_, i) => i % 2 === 0) : STEAM_SOURCES),
    [quality]
  );

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group) return;
    // Visibility only; cheap enough to leave un-throttled, but there is no
    // reason to run it at full rate.
    if (!shouldRunThisFrame(10)) return;

    group.visible = !safetyHold;
    if (safetyHold) return;

    // A vent breathes only while its own machine is working, read from the
    // state the machine animates from: a critical, idle or starved mill stops
    // venting along with its rollers.
    const machines = useProductionStore.getState().machines;
    const buffers = useMaterialFlowStore.getState().machineBuffers;
    const cullDistSq = cullDistance * cullDistance;
    for (let i = 0; i < group.children.length; i++) {
      const child = group.children[i];
      const source = activeSources[i];
      const dx = child.position.x - camera.position.x;
      const dz = child.position.z - camera.position.z;
      child.visible =
        dx * dx + dz * dz < cullDistSq &&
        (!source || isMachineDischarging(machineFlowState(source.machineId, machines, buffers)));
    }
  });

  // Return null if disabled (after all hooks have been called)
  if (!isEnabled) {
    return null;
  }

  return (
    <group ref={groupRef}>
      {activeSources.map((source) => (
        <MachineSteamParticle
          key={`steam-${source.position[0]}-${source.position[2]}`}
          position={source.position}
          scale={source.scale}
          type={source.type}
          intensity={source.intensity}
        />
      ))}
    </group>
  );
};
