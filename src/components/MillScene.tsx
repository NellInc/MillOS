import { createConveyorObstacles, DOCK_PLATFORM_OBSTACLES } from '../constants/factoryObstacles';
import React, { useMemo, useEffect, useRef, Suspense, useCallback, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import { SceneText as Text } from './shared/SceneText';
import * as THREE from 'three';
import { formatFixed } from '../i18n';

// Import static assets so Vite handles base path correctly
import warehouseHdrUrl from '/hdri/warehouse.hdr?url';
import { CompactMachinesContainer as MachinesContainer } from './machines/CompactMachines';
import { MachineSimulationController } from './machines/MachineSimulationController';
import { DustParticles, MachineSteamVents, DustAnimationManager } from './DustParticles';
import { OptimizedFactoryInfrastructure } from './infrastructure/OptimizedFactoryInfrastructure';
import { ProcessConsoles } from './infrastructure/ProcessScreen';
import { HallDressing } from './infrastructure/HallDressing';
import { WheatCleaner } from './machines/WheatCleaner';
import { StaffFacilities } from './facilities/StaffFacilities';
import type { ForkliftData } from './ForkliftSystem';
import { OptimizedFactoryEnvironment } from './environment/OptimizedFactoryEnvironment';
import { getTerrainGridSegments } from './terrain/terrainTypes';
import { ENVIRONMENT_INTENSITY } from './environment/SceneEnvironmentIBL';
import { CentralTickProvider, useUnifiedGameTick } from '../systems';
import { registerEgressDrillSequencer } from '../systems/egressDrillSequencer';
import { ProductionFlowVisualization } from './ProductionFlowVisualization';
import { useAIConfigStore } from '../stores/aiConfigStore';
import ErrorBoundary from './ErrorBoundary';
import { StaticMeshBatch } from './performance/StaticMeshBatch';
import { PunctualLightIsolation } from './performance/PunctualLightIsolation';
import { SurfaceTreatmentIsolation } from './performance/SurfaceTreatmentIsolation';
import { DISTANCE_LOD, DistanceLodIsolation } from './performance/DistanceLod';
import { useArtSwitch } from '../runtime/useArtSwitch';
import { visualTerm } from '../runtime/visualTerms';
import { firstPersonPose } from '../utils/firstPersonPose';
import { LightingLayerIsolation } from './performance/LightingLayerIsolation';
import { IndoorSkyOcclusion } from './performance/IndoorSkyOcclusion';
import { applyBatchWorldSurface } from '../utils/worldSurface';
import {
  DISTANT_FACTORY_INTERIOR_LOD,
  resolveFactoryInteriorDetailVisibility,
} from './performance/distantFactoryInteriorLod';
// Lazy layers live beside their preload (started by App when this chunk is
// requested), so every chunk the first render reaches is already in flight.
import {
  AuthoredCastle,
  AuthoredDockOpening,
  AuthoredFactoryExterior,
  AuthoredFarm,
  AuthoredTerrain,
  AuthoredVillage,
  CommunityLife,
  EnhancedHolographicDisplays,
  HighDetailSpoutingSystem,
  MoverShade,
  YardPigeons,
  SheepField,
  RiverLife,
  SmallWings,
  RareDays,
  VillageLife,
  OperationalConveyors,
  OperationalForklifts,
  OperationalWorldSignals,
  OptionalBlueprintMode,
  OptionalCascadeVisualization,
  OptionalStrategicOverlay,
  PostProcessing,
  TroubleSignals,
  DuctFire,
  TruckBay,
} from './millSceneDeferredLayers';

/**
 * Keep the unified factory mounted while omitting sub-pixel service detail
 * behind the distant shell and glazing. Machine bodies remain visible through
 * the windows. The hysteresis avoids visibility chatter near the boundary, and
 * the named contract groups remain visible so this is a conventional detail
 * LOD rather than an alternate world.
 */
const interiorLod = visualTerm('journeyInterior');
const DistantFactoryInteriorDetail: React.FC<React.PropsWithChildren> = ({ children }) => {
  const groupRef = useRef<THREE.Group>(null);
  const visibleRef = useRef(true);
  const sampleFrameRef = useRef(0);

  useFrame(({ camera, gl }) => {
    sampleFrameRef.current =
      (sampleFrameRef.current + 1) % DISTANT_FACTORY_INTERIOR_LOD.sampleEveryFrames;
    if (!firstPersonPose.active && sampleFrameRef.current !== 0) return;

    const focalPixels =
      firstPersonPose.active &&
      interiorLod.value > 0 &&
      (camera as THREE.PerspectiveCamera).isPerspectiveCamera
        ? gl.domElement.height * camera.projectionMatrix.elements[5] * 0.5
        : undefined;
    const nextVisible =
      !DISTANCE_LOD.enabled ||
      resolveFactoryInteriorDetailVisibility(
        visibleRef.current,
        camera.position.x,
        camera.position.z,
        focalPixels
      );
    if (nextVisible === visibleRef.current) return;

    visibleRef.current = nextVisible;
    if (groupRef.current) groupRef.current.visible = nextVisible;
  });

  return <group ref={groupRef}>{children}</group>;
};
import { MachineData, MachineType } from '../types';
import { useMillTour } from './millTourPath';
import { useGraphicsStore, isPostProcessingActive } from '../stores/graphicsStore';
import { useProductionStore } from '../stores/productionStore';
import { useSafetyStore } from '../stores/safetyStore';
import { useGameSimulationStore, SERVICE_EGRESS_POINTS } from '../stores/gameSimulationStore';
import { useCameraPositionStore } from '../stores/useCameraPositionStore';
import { positionRegistry, Obstacle } from '../utils/positionRegistry';
import { useShallow } from 'zustand/react/shallow';
import { CameraBoundsTracker } from './CameraController';
import { FLOOR_LAYERS, RENDER_ORDER, POLYGON_OFFSET } from '../constants/renderLayers';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useT } from '../i18n';
import { millSceneMessages } from './MillScene.messages';
import { AccessFittings } from './accessibility/AccessFittings';
import { EgressRouteFloor } from './accessibility/EgressRouteFloor';

/**
 * Authored `wireframe` values of the materials the toggle has overridden, so
 * turning it off restores deliberate wireframe grilles instead of making them
 * solid. Weak keys: a disposed material is never pinned here.
 */
const ORIGINAL_WIREFRAME = new WeakMap<THREE.Material, boolean>();

/**
 * WireframeController - Applies wireframe mode to all scene materials when enabled
 * Reads enableWireframe from graphics store and traverses scene to toggle wireframe
 * OPTIMIZED: Only traverses scene when enableWireframe changes, not every frame
 */
const WireframeController: React.FC = () => {
  const enableWireframe = useGraphicsStore((state) => state.graphics.enableWireframe);
  const sceneRef = useRef<THREE.Scene | null>(null);
  // Starts false: with the setting off at load there is nothing to restore, so
  // the first frame skips a whole-scene traversal. A persisted `true` still
  // traverses once.
  const lastWireframeState = useRef<boolean>(false);

  useFrame(({ scene }) => {
    if (!sceneRef.current) sceneRef.current = scene;

    // Only traverse scene when wireframe state actually changes
    if (lastWireframeState.current === enableWireframe) return;
    lastWireframeState.current = enableWireframe;

    scene.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((mat) => {
          if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
            if (enableWireframe) {
              if (!ORIGINAL_WIREFRAME.has(mat)) ORIGINAL_WIREFRAME.set(mat, mat.wireframe);
              mat.wireframe = true;
            } else {
              const original = ORIGINAL_WIREFRAME.get(mat);
              if (original === undefined) return;
              mat.wireframe = original;
              ORIGINAL_WIREFRAME.delete(mat);
            }
            // three's program key reads `wireframe` only through flat shading;
            // every other material picks the change up without a recompile.
            if (mat instanceof THREE.MeshStandardMaterial && mat.flatShading) {
              mat.needsUpdate = true;
            }
          }
        });
      }
    });
  });

  return null;
};

const HEAT_CIRCLE_UNIT_GEO = new THREE.CircleGeometry(1, 32);
const HEAT_COLUMN_UNIT_GEO = new THREE.CylinderGeometry(0.3, 0.5, 1, 16);

// Single heat map point with ref-based animation (throttled to reduce CPU load)
// Memoized to prevent re-renders when parent updates
const HeatMapPoint = React.memo<{
  point: { x: number; z: number; intensity: number; type: string };
  registerAnimation: (
    id: string,
    refs: {
      circle: React.RefObject<THREE.MeshBasicMaterial | null>;
      ring: React.RefObject<THREE.MeshBasicMaterial | null>;
      column: React.RefObject<THREE.MeshBasicMaterial | null>;
      intensityRef: React.MutableRefObject<number>;
    }
  ) => void;
  unregisterAnimation: (id: string) => void;
}>(({ point, registerAnimation, unregisterAnimation }) => {
  const circleMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const ringMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const columnMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const id = `${point.x}-${point.z}`;

  // Memoize derived values to prevent recalculation
  const intensity = point.intensity / 10;
  // Use a ref for intensity to avoid re-running the registration effect when it changes
  const intensityRef = useRef(intensity);
  // Update ref on every render
  intensityRef.current = intensity;

  const radius = useMemo(() => 1 + intensity * 2, [intensity]);
  const color = useMemo(
    () =>
      point.type === 'emergency'
        ? '#ef4444'
        : point.type === 'near_miss'
          ? '#f97316'
          : point.type === 'stop'
            ? '#eab308'
            : '#3b82f6',
    [point.type]
  );

  // Memoize position arrays to prevent Three.js re-renders
  // Use FLOOR_LAYERS.heatMap for consistent z-ordering
  const groupPosition = useMemo<[number, number, number]>(
    () => [point.x, FLOOR_LAYERS.heatMap, point.z],
    [point.x, point.z]
  );
  const columnPosition = useMemo<[number, number, number]>(
    () => [0, intensity * 2, 0],
    [intensity]
  );

  // Static positions/rotations defined outside render
  const floorRotation = useMemo<[number, number, number]>(() => [-Math.PI / 2, 0, 0], []);
  const labelPosition = useMemo<[number, number, number]>(() => [0, 0.5, 0], []);

  // Register the ref OBJECTS with the parent manager, not their current
  // values: the column mounts only once intensity passes 0.5, long after this
  // effect has run, and a captured `null` would leave it static for good.
  useEffect(() => {
    registerAnimation(id, {
      circle: circleMaterialRef,
      ring: ringMaterialRef,
      column: columnMaterialRef,
      intensityRef, // Pass the ref instead of the value
    });
    return () => unregisterAnimation(id);
  }, [id, registerAnimation, unregisterAnimation]); // No intensity dependency!

  return (
    <group position={groupPosition} renderOrder={RENDER_ORDER.heatMap}>
      {/* Heat circle on floor */}
      <mesh rotation={floorRotation} scale={[radius, radius, 1]}>
        <primitive object={HEAT_CIRCLE_UNIT_GEO} attach="geometry" dispose={null} />
        <meshBasicMaterial
          ref={circleMaterialRef}
          color={color}
          transparent
          opacity={0.3 * intensity}
          depthWrite={false}
        />
      </mesh>
      {/* Outer ring - raised slightly for z-separation */}
      <mesh rotation={floorRotation} position={[0, 0.02, 0]}>
        <ringGeometry args={[radius - 0.1, radius, 32]} />
        <meshBasicMaterial
          ref={ringMaterialRef}
          color={color}
          transparent
          opacity={0.6}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
          polygonOffsetUnits={POLYGON_OFFSET.standard.units}
        />
      </mesh>
      {/* Rising column for high-intensity spots */}
      {intensity > 0.5 && (
        <mesh position={columnPosition} scale={[1, intensity * 4, 1]}>
          <primitive object={HEAT_COLUMN_UNIT_GEO} attach="geometry" dispose={null} />
          <meshBasicMaterial ref={columnMaterialRef} color={color} transparent opacity={0.2} />
        </mesh>
      )}
      {/* Intensity label for significant hotspots */}
      {point.intensity >= 3 && (
        <Text
          position={labelPosition}
          fontSize={0.4}
          color={color}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.02}
          outlineColor="#000"
        >
          {formatFixed(point.intensity, 0)}x
        </Text>
      )}
    </group>
  );
});

// Incident Heat Map 3D Visualization
const IncidentHeatMap: React.FC = () => {
  const incidentHeatMap = useSafetyStore((state) => state.incidentHeatMap);
  const showIncidentHeatMap = useSafetyStore((state) => state.showIncidentHeatMap);
  const reducedMotion = useReducedMotion();

  // Registry for animated materials
  interface AnimatedMaterialRefs {
    circle: React.RefObject<THREE.MeshBasicMaterial | null>;
    ring: React.RefObject<THREE.MeshBasicMaterial | null>;
    column: React.RefObject<THREE.MeshBasicMaterial | null>;
    intensityRef: React.MutableRefObject<number>;
  }

  const animatedRefs = useRef<Map<string, AnimatedMaterialRefs>>(new Map());

  const registerAnimation = useCallback((id: string, refs: AnimatedMaterialRefs) => {
    animatedRefs.current.set(id, refs);
  }, []);

  const unregisterAnimation = useCallback((id: string) => {
    animatedRefs.current.delete(id);
  }, []);

  // Single centralized animation loop
  useFrame((state) => {
    if (
      !showIncidentHeatMap ||
      animatedRefs.current.size === 0 ||
      !useGameSimulationStore.getState().isTabVisible
    ) {
      return;
    }

    // Runs every frame for a smooth pulse. Under reduced motion every hotspot
    // holds its authored resting opacity (pulse 1); colour and size still
    // convey severity.
    const pulse = reducedMotion ? 1 : Math.sin(state.clock.elapsedTime * 2) * 0.3 + 0.7;

    for (const refs of animatedRefs.current.values()) {
      // Use the ref value for intensity
      const circle = refs.circle.current;
      const ring = refs.ring.current;
      const column = refs.column.current;
      const targetCircleOpacity = 0.3 * pulse * refs.intensityRef.current;
      const targetRingOpacity = 0.6 * pulse;
      const targetColumnOpacity = 0.2 * pulse;
      if (circle && circle.opacity !== targetCircleOpacity) circle.opacity = targetCircleOpacity;
      if (ring && ring.opacity !== targetRingOpacity) ring.opacity = targetRingOpacity;
      if (column && column.opacity !== targetColumnOpacity) column.opacity = targetColumnOpacity;
    }
  });

  if (!showIncidentHeatMap || incidentHeatMap.length === 0) return null;

  return (
    <group>
      {incidentHeatMap.map((point) => (
        // PERFORMANCE: Use stable position-based key instead of array index to prevent unnecessary re-renders
        <HeatMapPoint
          key={`${point.x}-${point.z}`}
          point={point}
          registerAnimation={registerAnimation}
          unregisterAnimation={unregisterAnimation}
        />
      ))}
    </group>
  );
};

const EGRESS_PENDING_COLOR = '#f59e0b';
const EGRESS_VERIFIED_COLOR = '#22c55e';
const EGRESS_RING_REST = { emissiveIntensity: 1.5, opacity: 0.8 } as const;
const EGRESS_RING_GEO = new THREE.RingGeometry(2, 3.5, 32);
const EGRESS_CIRCLE_GEO = new THREE.CircleGeometry(2, 32);
const EGRESS_ARROW_GEO = new THREE.ConeGeometry(0.5, 1, 8);

// Automated egress verification markers. A pending egress point pulses amber;
// once the sequencer verifies it, the marker turns steady green and its label
// says so, so the world tracks the Safety panel's "X/Y zones verified".
// Memoized since it receives stable props from store selectors
const ServiceEgressMarkers = React.memo(() => {
  const emergencyDrillMode = useGameSimulationStore((state) => state.emergencyDrillMode);
  const drillMetrics = useGameSimulationStore((state) => state.drillMetrics);
  const reducedMotion = useReducedMotion();
  const signsSpeak = useArtSwitch('A16');
  // Also subscribes to the language, so the egress labels re-resolve on a switch.
  const t = useT(millSceneMessages);
  const materialRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  // A drill may cover fewer zones than there are egress points. Only the zones
  // in the drill are marked and verified, so none is left pending when it ends.
  const drillPoints = useMemo(
    () => SERVICE_EGRESS_POINTS.slice(0, drillMetrics.totalZones),
    [drillMetrics.totalZones]
  );
  const verified = useMemo(
    () => drillPoints.map((exit) => drillMetrics.verifiedZoneIds.includes(exit.id)),
    [drillPoints, drillMetrics.verifiedZoneIds]
  );

  // The verification sequence itself. Nothing else calls markZoneVerified, so
  // without this a started drill could never complete. It runs on the central
  // tick in game seconds, so it holds with the shift clock and follows pace.
  useEffect(() => registerEgressDrillSequencer(), []);

  // Pending markers pulse during the automated verification sequence. Verified
  // markers, and every marker under reduced motion, hold their resting glow.
  useFrame((state) => {
    if (!emergencyDrillMode || !useGameSimulationStore.getState().isTabVisible) return;
    const pulse = Math.sin(state.clock.elapsedTime * 4) * 0.3 + 0.7;
    const mats = materialRefs.current;
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      if (reducedMotion || verified[i]) {
        if (mat.emissiveIntensity !== EGRESS_RING_REST.emissiveIntensity) {
          mat.emissiveIntensity = EGRESS_RING_REST.emissiveIntensity;
        }
        if (mat.opacity !== EGRESS_RING_REST.opacity) {
          mat.opacity = EGRESS_RING_REST.opacity;
        }
        continue;
      }
      mat.emissiveIntensity = pulse * 2;
      mat.opacity = 0.6 + pulse * 0.4;
    }
  });

  // Only show during an active egress test. With A16 the signs over the doors say it
  // (accessibility/DrillExitSigns.tsx).
  // ART A16: discs, words and wedges go when A16 is on for good; the sequencer above stays.
  if (signsSpeak || !emergencyDrillMode || !drillMetrics.active) return null;

  return (
    <group>
      {drillPoints.map((exit, i) => {
        const color = verified[i] ? EGRESS_VERIFIED_COLOR : EGRESS_PENDING_COLOR;
        return (
          <group
            key={exit.id}
            position={[exit.position.x, FLOOR_LAYERS.exitIndicator, exit.position.z]}
            renderOrder={RENDER_ORDER.exitIndicator}
          >
            {/* Glowing circle on floor */}
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <primitive object={EGRESS_RING_GEO} attach="geometry" dispose={null} />
              <meshStandardMaterial
                ref={(el) => {
                  materialRefs.current[i] = el;
                }}
                color={color}
                emissive={color}
                emissiveIntensity={EGRESS_RING_REST.emissiveIntensity}
                transparent
                opacity={EGRESS_RING_REST.opacity}
                side={THREE.DoubleSide}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
                polygonOffsetUnits={POLYGON_OFFSET.standard.units}
              />
            </mesh>
            {/* Inner solid circle - raised slightly for z-separation */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <primitive object={EGRESS_CIRCLE_GEO} attach="geometry" dispose={null} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={0.5}
                transparent
                opacity={0.4}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
                polygonOffsetUnits={POLYGON_OFFSET.standard.units}
              />
            </mesh>
            {/* Exit label */}
            <Text
              position={[0, 2, 0]}
              fontSize={1.2}
              color={color}
              anchorX="center"
              anchorY="middle"
              outlineWidth={0.05}
              outlineColor="#000000"
            >
              {verified[i]
                ? t('egressVerified', { label: exit.label.toUpperCase() })
                : exit.label.toUpperCase()}
            </Text>
            {/* Pointing arrow above */}
            <mesh position={[0, 3.5, 0]} rotation={[0, 0, Math.PI]}>
              <primitive object={EGRESS_ARROW_GEO} attach="geometry" dispose={null} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
});

interface MillSceneProps {
  productionSpeed: number;
  showZones: boolean;
  onSelectMachine: (data: MachineData) => void;
  onSelectForklift?: (data: ForkliftData) => void;
}

export const MillScene: React.FC<MillSceneProps> = ({
  productionSpeed,
  showZones,
  onSelectForklift,
  onSelectMachine,
}) => {
  const [authoredSiteReady, setAuthoredSiteReady] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.sceneReady === 'true'
  );

  // Paint the operational factory first, then mount the complete authored site
  // once. This keeps the village, farms, water, yards, and landmarks continuously
  // present during play without making their initial construction block the first
  // useful frame.
  useEffect(() => {
    if (document.documentElement.dataset.sceneReady === 'true') {
      setAuthoredSiteReady(true);
      return;
    }
    const revealAuthoredSite = (): void => setAuthoredSiteReady(true);
    window.addEventListener('millos:first-frame', revealAuthoredSite, { once: true });
    return () => window.removeEventListener('millos:first-frame', revealAuthoredSite);
  }, []);

  // PERF DEBUG: Track renders
  // trackRender('MillScene');

  const { setMachines } = useProductionStore(
    useShallow((state) => ({
      setMachines: state.setMachines,
      // Removed subscriptions that cause re-renders
    }))
  );

  // CENTRALIZED TICK SYSTEM - Single source of truth for all game ticks
  // Replaces scattered tickGameTime, tickMetrics, and various intervals
  useUnifiedGameTick();

  const machines = useMemo(() => {
    const _machines: MachineData[] = [];

    // ZONE 1: Raw Material Storage (Silos) - Back Row
    const siloNames = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
    SITE_LAYOUT.machines.silos.forEach((anchor, idx) => {
      _machines.push({
        id: anchor.id,
        name: `Silo ${siloNames[idx]}`,
        type: MachineType.SILO,
        position: [...anchor.position],
        size: [...SITE_LAYOUT.machineDimensions.silo],
        rotation: 0,
        status: 'running',
        metrics: {
          rpm: 0,
          temperature: 20 + idx * 0.4, // Deterministic: 20-21.6°C
          vibration: 0.8 + idx * 0.04, // Deterministic: 0.8-0.96
          load: 60 + idx * 3, // Deterministic: 60-72%
          // Silo Alpha starts part-worn, so a first standard-pace shift meets
          // one wear warning (about 3.8 game hours in, before the 14:00
          // handover) and with it Maintain. No unit wears faster and no line
          // warns together (see WEAR_PACE in UnifiedGameTick). A silo's slow
          // rate keeps this breakdown ~67 game hours out, after the first
          // mill's, and it is off the product path, so first-shift flour is
          // unaffected. The first tick derives its efficiency from this wear.
          // Working if exactly one predictive alert arrives in the first shift.
          wear: anchor.id === 'silo-0' ? 68.5 : 0,
          efficiency: 100,
        },
        lastMaintenance: '2024-01-15',
        nextMaintenance: '2024-04-15',
      });
    });

    // ZONE 2: Milling Floor (Roller Mills)
    // Names use "R.M." format for proper TTS pronunciation in PA announcements
    // Exactly 4 roller mills are placed (the loop below skips the centre x=0 for the
    // central spine conveyor), so the name/id arrays are 4 long. (Were 6; rm-105/106
    // were never built.)
    const millNames = ['R.M. 101', 'R.M. 102', 'R.M. 103', 'R.M. 104'];
    SITE_LAYOUT.machines.rollerMills.forEach((anchor, idx) => {
      _machines.push({
        id: anchor.id,
        name: millNames[idx],
        type: MachineType.ROLLER_MILL,
        position: [...anchor.position],
        size: [...SITE_LAYOUT.machineDimensions.rollerMill],
        rotation: 0,
        status: 'running',
        metrics: {
          rpm: 1200 + idx * 8, // Deterministic: 1200-1240
          temperature: 42 + idx * 0.8, // Deterministic: 42-46°C
          vibration: 1.5 + idx * 0.08, // Deterministic: 1.5-1.9
          load: 70 + idx * 1.6, // Deterministic: 70-80%
          // R.M. 101 starts part-worn, so a later programme meets a wear
          // decision on the product path: its warning lands about 16:29, after
          // the first shift's silo warning and its 14:00 handover, and left
          // unserviced it breaks down about 06:22 on day 2. Working if
          // UnifiedGameTick.firstShiftWear.test.ts still sees one first-shift
          // warning and pins this mill's warning and breakdown times.
          wear: anchor.id === 'rm-101' ? 46 : 0,
          efficiency: 100, // Start at full efficiency
        },
        lastMaintenance: '2024-02-01',
        nextMaintenance: '2024-05-01',
      });
    });

    // ZONE 3: Sifting (Plansifters) - Elevated
    const sifterNames = ['Sifter A', 'Sifter B', 'Sifter C'];
    SITE_LAYOUT.machines.sifters.forEach((anchor, idx) => {
      _machines.push({
        id: anchor.id,
        name: sifterNames[idx],
        type: MachineType.PLANSIFTER,
        position: [...anchor.position],
        size: [...SITE_LAYOUT.machineDimensions.sifter],
        rotation: 0,
        status: 'running',
        metrics: {
          rpm: 200 + idx * 6, // Deterministic: 200-212
          temperature: 28 + idx * 1.3, // Deterministic: 28-30.6°C
          // Deterministic: 1.2-1.4 mm/s, near MachineSimulationController's
          // running steady state and SCADA's mapped amplitude band. A 5.5+ seed
          // tipped every sifter into 'warning' on its first simulation tick.
          vibration: 1.2 + idx * 0.1,
          load: 75 + idx * 3, // Deterministic: 75-81%
          wear: 0, // Start with no wear
          efficiency: 100, // Start at full efficiency
        },
        lastMaintenance: '2024-01-20',
        nextMaintenance: '2024-04-20',
      });
    });

    // ZONE 4: Packaging (Packers)
    const packerNames = ['Pack Line 1', 'Pack Line 2', 'Pack Line 3'];
    SITE_LAYOUT.machines.packers.forEach((anchor, idx) => {
      _machines.push({
        id: anchor.id,
        name: packerNames[idx],
        type: MachineType.PACKER,
        position: [...anchor.position],
        size: [...SITE_LAYOUT.machineDimensions.packer],
        rotation: Math.PI,
        status: 'running',
        metrics: {
          rpm: 60,
          temperature: 28 + idx * 1.6, // Deterministic: 28-31.2°C
          vibration: 1 + idx * 0.3, // Deterministic: 1.0-1.6
          load: 85 + idx * 3, // Deterministic: 85-91%
          wear: 0, // Start with no wear
          efficiency: 100, // Start at full efficiency
        },
        lastMaintenance: '2024-02-10',
        nextMaintenance: '2024-05-10',
      });
    });

    return _machines;
  }, []);

  // Define obstacle regions for autonomous mobile-equipment pathfinding
  const obstacles = useMemo<Obstacle[]>(() => {
    const obs: Obstacle[] = [];
    const CLEARANCE_PADDING = 1.0;

    SITE_LAYOUT.machines.silos.forEach((anchor) => {
      const [x, , z] = anchor.position;
      obs.push({
        id: `${anchor.id}-obstacle`,
        minX: x - SITE_LAYOUT.machineDimensions.silo[0] / 2 - CLEARANCE_PADDING,
        maxX: x + SITE_LAYOUT.machineDimensions.silo[0] / 2 + CLEARANCE_PADDING,
        minZ: z - SITE_LAYOUT.machineDimensions.silo[2] / 2 - CLEARANCE_PADDING,
        maxZ: z + SITE_LAYOUT.machineDimensions.silo[2] / 2 + CLEARANCE_PADDING,
      });
    });

    SITE_LAYOUT.machines.rollerMills.forEach((anchor) => {
      const [x, , z] = anchor.position;
      obs.push({
        id: `${anchor.id}-obstacle`,
        minX: x - SITE_LAYOUT.machineDimensions.rollerMill[0] / 2 - CLEARANCE_PADDING,
        maxX: x + SITE_LAYOUT.machineDimensions.rollerMill[0] / 2 + CLEARANCE_PADDING,
        minZ: z - SITE_LAYOUT.machineDimensions.rollerMill[2] / 2 - CLEARANCE_PADDING,
        maxZ: z + SITE_LAYOUT.machineDimensions.rollerMill[2] / 2 + CLEARANCE_PADDING,
      });
    });

    // PLANSIFTERS, elevated at the shared mezzanine datum, have hanging cables
    // Mobile units can pass beneath these, but the cable anchors remain obstacles.
    SITE_LAYOUT.machines.sifters.forEach((anchor) => {
      const [x, , z] = anchor.position;
      // Just mark small cable anchor points at corners (not full machine footprint)
      const cablePositions = [
        [-3.2, -3.2],
        [-3.2, 3.2],
        [3.2, -3.2],
        [3.2, 3.2],
      ];
      cablePositions.forEach(([dx, dz], idx) => {
        obs.push({
          id: `${anchor.id}-cable-${idx}`,
          minX: x + dx - 0.3,
          maxX: x + dx + 0.3,
          minZ: z + dz - 0.3,
          maxZ: z + dz + 0.3,
        });
      });
    });

    SITE_LAYOUT.machines.packers.forEach((anchor) => {
      const [x, , z] = anchor.position;
      obs.push({
        id: `${anchor.id}-obstacle`,
        minX: x - 2 - CLEARANCE_PADDING,
        maxX: x + 2 + CLEARANCE_PADDING,
        minZ: z - 2 - CLEARANCE_PADDING,
        maxZ: z + 2 + CLEARANCE_PADDING,
      });
    });

    obs.push(...createConveyorObstacles());

    obs.push(...DOCK_PLATFORM_OBSTACLES);

    return obs;
  }, []);

  // Register obstacles with position registry on mount
  useEffect(() => {
    positionRegistry.registerObstacles(obstacles);
  }, [obstacles]);

  // Sync machines with store on mount
  useEffect(() => {
    // Only set if store is empty
    if (useProductionStore.getState().machines.length === 0) {
      setMachines(machines);
    }
  }, [machines, setMachines]);

  // Use store machines if available, otherwise use local machines
  // PERFORMANCE: MillScene NO LONGER subscribes to storeMachines updates to prevent full scene re-renders
  // MachinesContainer handles live updates internally
  const displayMachines = machines;

  // PERFORMANCE: Consolidated store subscriptions with useShallow to prevent unnecessary re-renders
  const { graphicsQuality, perfDebug, postProcessingEnabled, enableAnisotropicReflections } =
    useGraphicsStore(
      useShallow((state) => ({
        graphicsQuality: state.graphics.quality,
        perfDebug: state.graphics.perfDebug,
        enableAnisotropicReflections: state.graphics.enableAnisotropicReflections,
        // Shared with PostProcessing.tsx's own mount check. These two must
        // agree exactly: if this says mount and the component returns null,
        // the composer never forces NoToneMapping and the grade silently
        // does not apply. A tier that only tone maps and grades still counts.
        postProcessingEnabled: isPostProcessingActive(state.graphics),
      }))
    );
  const tourLens = useMillTour((s) => s.shot >= 0 && s.lens);
  const useUltraQualityLayers = graphicsQuality === 'ultra';
  const isLowGraphics = graphicsQuality === 'low';
  // ART B14: the dock ends are walls on every tier (the old steel opening is not drawn on Low).
  const dockWall = useArtSwitch('B14');
  // ART B9: the sifters' sleeves end in these pipes, so they are drawn on every tier.
  const greatFan = useArtSwitch('B9');
  const wheatCleaner = useArtSwitch('B24');
  const troubleShown = useArtSwitch('B5');
  const ductFire = useArtSwitch('B7');
  const moverShade = useArtSwitch('A25');
  const animalShade = useArtSwitch('G8');
  const yardPigeons = useArtSwitch('G2');
  const sheepField = useArtSwitch('G4');
  const riverLife = useArtSwitch('G6');
  const smallWings = useArtSwitch('G9');
  const rareDays = useArtSwitch('E18');
  const villageLife = useArtSwitch('endLife');
  // Static batching must not rebuild at the live day/night boundary. Every
  // time-reactive mesh opts out locally, so the large authored batches can
  // remain stable while windows, lamps, and clocks update in place.
  const staticBatchRevision = graphicsQuality;
  const terrainResolution =
    graphicsQuality === 'ultra' || graphicsQuality === 'high'
      ? 1024
      : graphicsQuality === 'medium'
        ? 512
        : 256;
  const terrainSegments = getTerrainGridSegments(graphicsQuality);
  const { isCameraInside, isCameraInDockZone } = useCameraPositionStore(
    useShallow((state) => ({
      isCameraInside: state.isCameraInside,
      isCameraInDockZone: state.isCameraInDockZone,
    }))
  );

  // AI Visualization toggles (all default OFF)
  const showCascadeVisualization = useAIConfigStore((state) => state.showCascadeVisualization);

  return (
    <group name="world-root">
      {/* Wireframe mode controller - responds to enableWireframe toggle */}
      <WireframeController />

      {/* Internal dock openings remain mounted with the exterior site so the
          factory reads as one continuous navigable world. Optional lazy scenery
          below sits in `ErrorBoundary fallback={null}` so one failed chunk drops
          that piece instead of App's Canvas boundary stopping the whole world.
          This boundary sits OUTSIDE the low-tier branch: a fresh boundary per
          remount is a fresh recovery generation, i.e. a fresh lazy payload that
          would re-suspend the world on every low/medium round trip. Working if a
          rejected chunk leaves the rest of the site rendering. */}
      {authoredSiteReady && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          {(!isLowGraphics || dockWall) && (
            <StaticMeshBatch
              name="authored-dock-openings"
              revision={staticBatchRevision}
              surface={applyBatchWorldSurface}
            >
              <>
                <AuthoredDockOpening
                  position={[0, 0, 48]}
                  rotation={0}
                  width={30}
                  height={14}
                  label="SHIPPING"
                  dock="shipping"
                />
                <AuthoredDockOpening
                  position={[0, 0, -48]}
                  rotation={Math.PI}
                  width={18}
                  height={14}
                  label="RECEIVING"
                  dock="receiving"
                />
              </>
            </StaticMeshBatch>
          )}
        </ErrorBoundary>
      )}

      {/* The local HDRI is an explicit cinematic reflection option. Keeping it
          behind the reflection toggle avoids a multi-second PMREM compile and
          whole-site shading cost in the ordinary Ultra preset. */}
      {useUltraQualityLayers && enableAnisotropicReflections && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            {/* Shares the default rig's weight rather than carrying its own
                0.28. The two paths write the same `scene.environmentIntensity`
                and swapping between them should change WHAT is reflected, not
                how much of the scene's fill comes from reflection. */}
            <Environment
              files={warehouseHdrUrl}
              background={false}
              environmentIntensity={ENVIRONMENT_INTENSITY}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* CENTRALIZED TICK SYSTEM - Replaces CoreGameTimeSystem */}
      {/* Single source of truth for game time, machine metrics, and all periodic updates */}
      {/* See src/systems/CentralTickSystem.ts for architecture */}
      <CentralTickProvider />
      {/* OLD: <CoreGameTimeSystem /> - disabled, replaced by CentralTickProvider */}

      {/* Environment & Lighting */}
      <group name="world-environment">
        {!perfDebug?.disableEnvironment && <OptimizedFactoryEnvironment />}
      </group>
      {/* A/B instrument, inert unless the perfDebug flag is set. Mounted
          unconditionally so the toggle can be flipped at runtime in one page
          load rather than across two builds. */}
      <PunctualLightIsolation />
      <SurfaceTreatmentIsolation />
      <DistanceLodIsolation />
      <LightingLayerIsolation />
      <IndoorSkyOcclusion />

      {/* Camera bounds remain useful to controls and UI, but never gate scene existence. */}
      <CameraBoundsTracker />

      {/* Main Systems - Respect perfDebug toggles for A/B testing */}
      <ProcessConsoles>
        <group name="world-factory-process">
          {!perfDebug?.disableMachines && (
            <MachinesContainer initialMachines={displayMachines} onSelect={onSelectMachine} />
          )}
          <DistantFactoryInteriorDetail>
            {(!isLowGraphics || greatFan) && !perfDebug?.disableMachines && (
              <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
                <Suspense fallback={null}>
                  <HighDetailSpoutingSystem machines={displayMachines} />
                </Suspense>
              </ErrorBoundary>
            )}
            {!isLowGraphics && <ProductionFlowVisualization />}
            {/* Between the silos and the first rolls: the wheat is cleaned (B24). */}
            {wheatCleaner && !perfDebug?.disableMachines && <WheatCleaner />}
          </DistantFactoryInteriorDetail>
        </group>
        <group name="world-factory-infrastructure">
          <OptimizedFactoryInfrastructure showZones={showZones} />
          <HallDressing revision={staticBatchRevision} />
          <StaffFacilities />
        </group>
      </ProcessConsoles>

      {/* Dynamic Elements - Respect perfDebug toggles */}
      <group name="world-conveyors">
        <DistantFactoryInteriorDetail>
          {authoredSiteReady && !perfDebug?.disableConveyorSystem && (
            <OperationalConveyors productionSpeed={productionSpeed} />
          )}
        </DistantFactoryInteriorDetail>
      </group>
      <group name="world-forklifts">
        {authoredSiteReady && !perfDebug?.disableForkliftSystem && (
          <OperationalForklifts showSpeedZones={showZones} onSelectForklift={onSelectForklift} />
        )}
      </group>
      {/* Truck controllers own physical dispatch and opaque replay checkpoints.
          Quality changes must keep that owner mounted. Working if low/medium
          round trips retain its checkpoint and actual shipping continues.
          Explicit debug isolation may still remove the complete subsystem. */}
      <group name="world-logistics">
        {authoredSiteReady && !perfDebug?.disableTruckBay && (
          <StaticMeshBatch
            name="authored-truck-yard"
            revision={staticBatchRevision}
            surface={applyBatchWorldSurface}
          >
            <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
              <Suspense fallback={null}>
                <TruckBay />
              </Suspense>
            </ErrorBoundary>
          </StaticMeshBatch>
        )}
      </group>

      {/* The complete authored exterior remains present from every camera position. */}
      <group name="world-terrain">
        {authoredSiteReady && !perfDebug?.disableTerrain && (
          <AuthoredTerrain
            debug={false}
            resolution={terrainResolution}
            segments={terrainSegments}
            enableRiverChannel
          />
        )}
      </group>
      {/* Startup-loaded optional site layers: boundary only, no new Suspense,
          so their first load still holds App's Suspense and the world-ready
          barrier exactly as before. Terrain, machines, conveyors and forklifts
          stay unguarded on purpose so their failure is visible. */}
      {authoredSiteReady && (
        <>
          <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
            <CommunityLife />
          </ErrorBoundary>
          <StaticMeshBatch
            name="authored-factory-exterior"
            revision={staticBatchRevision}
            surface={applyBatchWorldSurface}
          >
            <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
              <AuthoredFactoryExterior showFactoryShell={false} />
            </ErrorBoundary>
          </StaticMeshBatch>
          <StaticMeshBatch
            name="authored-castle"
            revision={staticBatchRevision}
            surface={applyBatchWorldSurface}
          >
            <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
              <AuthoredCastle
                position={SITE_LAYOUT.landmarks.castle.position}
                scale={SITE_LAYOUT.landmarks.castle.scale}
                rotation={SITE_LAYOUT.landmarks.castle.rotation}
              />
            </ErrorBoundary>
          </StaticMeshBatch>
          <StaticMeshBatch
            name="authored-farm"
            revision={staticBatchRevision}
            surface={applyBatchWorldSurface}
          >
            <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
              <AuthoredFarm />
            </ErrorBoundary>
          </StaticMeshBatch>
          <StaticMeshBatch
            name="authored-village"
            revision={staticBatchRevision}
            surface={applyBatchWorldSurface}
          >
            <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
              <AuthoredVillage />
            </ErrorBoundary>
          </StaticMeshBatch>
        </>
      )}

      {/* Incident Heat Map Visualization */}
      <IncidentHeatMap />

      {/* Operational campaign incidents become legible in the same authored
          site. The marker layer adds no lights or shadows and keeps one shared
          animation loop for all active incidents. */}
      {authoredSiteReady && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            {/* ART B5: the markers go when B5 is on for good. */}
            {troubleShown ? <TroubleSignals /> : <OperationalWorldSignals />}
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART B7: the duct under the roof smoulders while the Chronicle says so. */}
      {authoredSiteReady && ductFire && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <DuctFire />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Fire Drill Exit Markers - shown during active drill */}
      <ServiceEgressMarkers />
      <EgressRouteFloor />

      {/* Ramps, tactile paving, visual alarms, the quiet room and the
          accessible bay (D-058, accessibility/AccessFittings.tsx). */}
      {authoredSiteReady && <AccessFittings />}

      {/* AI Cascade Visualization - shows production flow stress (default OFF, toggle with 'K').
          Its chunk is first fetched on demand after the world is ready, so it
          gets a local Suspense (the first K press must not swap the world for
          the core preview) and a boundary INSIDE the toggle, so K off/on is a
          fresh recovery generation and a real retry. Working if a failed fetch
          leaves the factory on screen with no cascade layer. */}
      {authoredSiteReady && showCascadeVisualization && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <OptionalCascadeVisualization />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Strategic Overlay 3D - floating priority text above factory (default OFF, toggle with 'J') */}
      {authoredSiteReady && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <OptionalStrategicOverlay />
        </ErrorBoundary>
      )}

      {/* Blueprint Mode - architectural overlay (toggle with Ctrl+B) */}
      {authoredSiteReady && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <OptionalBlueprintMode />
        </ErrorBoundary>
      )}

      {/* ART G2: the mill's pigeons, on the silos and beside the docks. */}
      {authoredSiteReady && yardPigeons && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <YardPigeons />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART G4: the sheep on the green behind the barn, their fold and the collie. */}
      {authoredSiteReady && sheepField && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <SheepField />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART G6: the river sign's heron, kingfisher and otter, the ponds' frogs, rising fish. */}
      {authoredSiteReady && riverLife && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <RiverLife />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART G9: bees, butterflies, moths by the lamps and fireflies by the water. */}
      {authoredSiteReady && smallWings && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <SmallWings />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART endLife: neighbours out in the village and at the station, and cars at the kerb. */}
      {authoredSiteReady && villageLife && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <VillageLife />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART E18: harvest supper,balloon, fair or wild geese; nothing on any other day. */}
      {authoredSiteReady && rareDays && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <RareDays />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ART A25, G8: the shade under feet and wheels, after all that moves. */}
      {authoredSiteReady && (moverShade || animalShade) && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            <MoverShade />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* The composer now mounts on medium and above, so this subtree survives
          tier changes rather than being absent at every tier. `graphicsQuality`
          stays in `resetKeys` deliberately: ErrorBoundary only acts on it when
          `state.hasError` is already true, and it puts no key on its children,
          so a tier change cannot remount the N8AO pass on the healthy path. In
          the error path PostProcessing is unmounted anyway, which makes a
          quality change a legitimate recovery trigger. */}
      {(postProcessingEnabled || tourLens) && (
        <ErrorBoundary fallback={null} resetKeys={[postProcessingEnabled, graphicsQuality]}>
          <Suspense fallback={null}>
            <PostProcessing />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Physics Simulation Controller - Isolated from render tree */}
      <MachineSimulationController />

      {/* Atmospheric Effects - heavily reduced for performance */}
      {graphicsQuality !== 'low' && (
        <DustAnimationManager>
          {/* This prop is the POOL SIZE, and `DustParticles` activates
              `Math.min(count, graphics.dustParticleCount)` of it. Medium's
              store value is 30, so raising 30 here alone buys nothing and
              leaves the extra instances allocated and permanently hidden -
              move `GRAPHICS_PRESETS.medium.dustParticleCount` with it or not
              at all. High and ultra are the other way round: the store's 180
              and 500 leave these numbers as the binding cap. */}
          <DustParticles
            count={graphicsQuality === 'ultra' ? 150 : graphicsQuality === 'high' ? 80 : 30}
          />
          {/* Product is shown at the ports inside SpoutingSystem, under the
              same distance, quality and machine gates as its steel. */}
          <MachineSteamVents />
        </DustAnimationManager>
      )}

      {/* First fetched when the camera enters the building on Ultra, after the
          world is ready: local Suspense plus boundary, both outside the camera
          condition so walking in and out reuses one resolved payload. */}
      {authoredSiteReady && useUltraQualityLayers && (
        <ErrorBoundary fallback={null} resetKeys={[graphicsQuality]}>
          <Suspense fallback={null}>
            {(isCameraInside || isCameraInDockZone) && <EnhancedHolographicDisplays />}
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Legacy environment, maintenance and ambient-detail worlds stay
          quarantined. Mounting them here duplicated the authored site and
          collapsed Ultra frame pacing. Ultra enriches the same world through
          HDRI, holograms, texture filtering and longer LOD distances instead. */}
    </group>
  );
};
