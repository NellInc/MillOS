import { type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import {
  useProcessInspectionStore,
  type ProcessInspectionStage,
} from '../../stores/processInspectionStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { InspectionLens } from '../machines/InspectionLens';
import { EXTERIOR_LAMP_LEVEL, EXTERIOR_LAMP_LENS_MATERIAL } from '../exterior/ExteriorLighting';
import { artOn } from '../../runtime/artSwitches';
import { weatherHenhouse } from '../exterior/waysideThings';
import { GeneratedBody, GeneratedBoundary } from './GeneratedModel';
import { CreatureBody, type CreatureRigHandle } from './RiggedCreatureModel';
import { taskLitMaterial, type WindmillTaskLight } from './WindmillInterior';
import {
  createHenhouseInterior,
  FLOOR_HEN,
  prepareHenhouseSection,
  sampleHenhouseTime,
  sampleHenhouseGrain,
} from './henhouseSection';

function HenhouseInterior({
  frame,
  stage,
}: {
  frame: THREE.Matrix4;
  stage: ProcessInspectionStage;
}) {
  const root = useRef<THREE.Group>(null);
  const floorHen = useRef<THREE.Group>(null),
    perchHen = useRef<THREE.Group>(null);
  const floorRig = useRef<CreatureRigHandle>(null),
    perchRig = useRef<CreatureRigHandle>(null);
  const grains = useRef<THREE.InstancedMesh>(null);
  const reducedMotion = useReducedMotion();
  const directLight = useGraphicsStore(
    (state) =>
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );
  const placement = useMemo(() => {
    const origin = new THREE.Vector3(),
      quaternion = new THREE.Quaternion(),
      size = new THREE.Vector3();
    frame.decompose(origin, quaternion, size);
    if (Math.max(Math.abs(size.x - size.y), Math.abs(size.x - size.z)) > 1e-5)
      throw new Error('Henhouse needs the retained uniform normalization');
    return {
      scale: size.x,
      matrix: new THREE.Matrix4().compose(origin, quaternion, new THREE.Vector3(1, 1, 1)),
    };
  }, [frame]);
  const light = useMemo<WindmillTaskLight>(
    () => ({
      position: { value: new THREE.Vector3() },
      color: { value: new THREE.Color('#ffdda8') },
      strength: { value: 0 },
      gain: { value: 1 },
    }),
    []
  );
  const geometry = useMemo(() => createHenhouseInterior(placement.scale), [placement.scale]);
  const materials = useMemo(() => {
    const wood = taskLitMaterial('#d09962', 'painted', light);
    const straw = taskLitMaterial('#f8d886', 'fabric', light);
    const metal = taskLitMaterial('#e8e4d7', 'metal', light, 0.45);
    const water = taskLitMaterial('#5fa2ae', 'metal', light, 0.12);
    wood.vertexColors = straw.vertexColors = metal.vertexColors = true;
    water.roughness = 0.18;
    metal.roughness = 0.36;
    const egg = taskLitMaterial('#fff1d9', 'masonry', light, 0, { lichen: 0 });
    return { wood, straw, metal, water, egg };
  }, [light]);
  const kernel = useMemo(() => {
    const g = new THREE.SphereGeometry(0.006, 5, 3).scale(1, 0.65, 0.65);
    g.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3)
    );
    return g;
  }, []);
  const scratch = useMemo(() => ({ point: new THREE.Vector3(), matrix: new THREE.Matrix4() }), []);
  const time = useRef({ source: useMaterialFlowStore.getState().simulationTime, admitted: 0 });
  useEffect(
    () => () => {
      Object.values(geometry).forEach((g) => g.dispose());
    },
    [geometry]
  );
  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose());
      kernel.dispose();
    },
    [materials, kernel]
  );
  // Keyed on the mesh and scale too, so a rebuilt mesh is written while paused.
  const lastGrainRef = useRef({
    t: Number.NaN,
    mesh: null as THREE.InstancedMesh | null,
    scale: Number.NaN,
  });
  useFrame(() => {
    const simulation = useGameSimulationStore.getState();
    const running = !reducedMotion && simulation.isTabVisible && simulation.gameSpeed > 0;
    const sourceTime = useMaterialFlowStore.getState().simulationTime;
    const t = sampleHenhouseTime(time.current, sourceTime, running);
    time.current.source = sourceTime;
    time.current.admitted = t;
    if (root.current) {
      light.position.value.set(-0.18, 0.095, -0.21).multiplyScalar(placement.scale);
      root.current.localToWorld(light.position.value);
      light.strength.value = directLight
        ? EXTERIOR_LAMP_LEVEL.value * (stage === 2 ? 0.8 : 2.5)
        : 0;
    }
    // Existing licensed rig, local illustrative residents only. No actor store writes.
    const peck = Math.pow(Math.max(0, Math.cos(t * 3.5)), 6) * (0.82 + 0.18 * Math.sin(t * 1.17));
    floorRig.current?.setGraze(0.17 + 0.655 * peck);
    floorRig.current?.setHeadShake(Math.sin(t * 1.1) * 0.23 * (1 - peck));
    perchRig.current?.setGraze(0.07 + Math.sin(t * 1.37 + 1) * 0.048);
    perchRig.current?.setHeadShake(Math.tanh(3 * Math.sin(t * 0.85 + 2)) * 0.32);
    if (floorHen.current) floorHen.current.scale.y = 1 + Math.sin(t * 1.7) * 0.006;
    if (perchHen.current) perchHen.current.scale.y = 1 + Math.sin(t * 1.5 + 1) * 0.006;
    if (grains.current) {
      const showGrains = stage === 1;
      grains.current.visible = showGrains;
      const last = lastGrainRef.current;
      if (
        showGrains &&
        (t !== last.t || grains.current !== last.mesh || placement.scale !== last.scale)
      ) {
        last.t = t;
        last.mesh = grains.current;
        last.scale = placement.scale;
        for (let i = 0; i < 12; i++) {
          sampleHenhouseGrain(t * 0.1 + i / 12, scratch.point).multiplyScalar(placement.scale);
          scratch.matrix.makeTranslation(scratch.point);
          grains.current.setMatrixAt(i, scratch.matrix);
        }
        grains.current.instanceMatrix.needsUpdate = true;
      }
    }
  });
  const p = (x: number, y: number, z: number): THREE.Vector3Tuple => [
    x * placement.scale,
    y * placement.scale,
    z * placement.scale,
  ];
  return (
    <group
      ref={root}
      name="henhouse-interior"
      matrix={placement.matrix}
      matrixAutoUpdate={false}
      userData={{ noStaticBatch: true }}
      dispose={null}
    >
      {(['wood', 'straw', 'egg', 'metal', 'water'] as const).map((name) => (
        <mesh key={name} geometry={geometry[name]} material={materials[name]} receiveShadow />
      ))}
      <mesh geometry={geometry.lens} material={EXTERIOR_LAMP_LENS_MATERIAL} />
      <instancedMesh ref={grains} args={[kernel, materials.straw, 12]} frustumCulled={false} />
      <group ref={floorHen} position={p(...FLOOR_HEN)} rotation={[0, -0.58, 0]}>
        <CreatureBody ref={floorRig} creature="chicken" fallback={null} />
      </group>
      <group ref={perchHen} position={p(-0.19, -0.117, -0.045)} rotation={[0, 0.86, 0]}>
        <CreatureBody ref={perchRig} creature="chicken" fallback={null} />
      </group>
    </group>
  );
}

function LoadedHenhouse({ fallback }: { fallback: ReactNode }) {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS.coop);
  useMemo(() => artOn('E16') && weatherHenhouse(scene), [scene]);
  const root = useRef<THREE.Group>(null);
  const open = useProcessInspectionStore((state) => state.active?.id === 'henhouse');
  const fromWalk = useProcessInspectionStore((state) => state.fromWalk);
  const stage = useProcessInspectionStore((state) => state.stage);
  const prepared = useMemo(() => (open ? prepareHenhouseSection(scene) : null), [scene, open]);
  useEffect(() => {
    let realMesh = false;
    scene.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) realMesh = true;
    });
    if (realMesh)
      return useProcessInspectionStore
        .getState()
        .register({ id: 'henhouse', kind: 'henhouse', name: 'Henhouse' });
  }, [scene]);
  useEffect(() => () => prepared?.dispose(), [prepared]);
  const framing = useCallback(() => {
    if (!prepared || !root.current) return null;
    root.current.updateWorldMatrix(true, false);
    const frame = root.current.matrixWorld.clone().multiply(prepared.frame);
    const targets: THREE.Vector3Tuple[] = [
      [-0.25, -0.19, -0.17],
      [-0.22, -0.222, 0.114],
      [-0.19, -0.065, -0.045],
      [-0.17, -0.198, -0.17],
    ];
    const target = new THREE.Vector3(...targets[stage]).applyMatrix4(frame);
    const direction = new THREE.Vector3(
      stage === 1 ? -0.12 : stage === 3 ? 0.22 : 0.08,
      stage === 1 ? 0.52 : 0.12,
      1
    ).transformDirection(frame);
    // Look through the open face from the verge. The orbit eye, which
    // must stay outside the 15 m limit, is across the cattle paddock.
    const eye = target.clone().addScaledVector(direction, fromWalk ? 4.4 : 15.5);
    const fov = fromWalk ? [23, 14, 18, 9][stage] : stage === 1 ? 12 : 14;
    return { eye: eye.toArray(), target: target.toArray(), fov };
  }, [fromWalk, prepared, stage]);
  return (
    <group ref={root} name="henhouse-inspection" userData={{ noStaticBatch: true }} dispose={null}>
      {prepared ? (
        <>
          <primitive object={prepared.model} />
          <InspectionLens fromWalk={fromWalk} pose={framing} />
          <HenhouseInterior frame={prepared.frame} stage={stage} />
        </>
      ) : (
        <GeneratedBody asset="coop" fallback={fallback} />
      )}
    </group>
  );
}

export function HenhouseInspection({ fallback }: { fallback: ReactNode }) {
  return (
    <GeneratedBoundary fallback={fallback}>
      <LoadedHenhouse fallback={fallback} />
    </GeneratedBoundary>
  );
}
