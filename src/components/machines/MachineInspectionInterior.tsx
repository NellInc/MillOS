import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { MachineData } from '../../types';
import type { MachineOperationalState } from '../../simulation/machineMotion';
import { getMachineAssemblyScale } from '../../constants/siteLayout';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  gateClears,
  gateTravel,
  modelGateCycle,
  sampleTravel,
} from '../../simulation/inspectionSample';
import { useCameraStore } from '../CameraController';
import { taskLitMaterial, type WindmillTaskLight } from '../models/WindmillInterior';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import {
  createMachineInspectionGeometry,
  fineStock,
  inspectionKernel,
  kernelScale,
  STOCK_COUNT,
  machineInspectionKind,
  sampleMachineInspectionGrain,
  machineInspectionLampPosition,
  millBackRollAngle,
  millFrontRollAngle,
} from './machineInspectionGeometry';
import {
  borrowInspectionLens,
  machineInspectionCamera,
  machineInspectionYaw,
  type MachineInspectionCameraPose,
} from './machineInspectionCamera';

function WalkInspectionLens({ pose }: { pose: MachineInspectionCameraPose }) {
  const {
    camera,
    size: { width, height },
  } = useThree();
  useLayoutEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera && width > 0 && height > 0)
      return borrowInspectionLens(camera, pose, width, height);
  }, [camera, pose, width, height]);
  return null;
}

/** Mutated by the incumbent assembly owner before this frame callback. */
export interface MachineInspectionPose {
  phase: number | null;
  offset: THREE.Vector3Tuple;
  state: MachineOperationalState;
  fill: number;
  cycle: number;
}

export function MachineInspectionInterior({
  machine,
  pose,
  onSelect,
}: {
  machine: MachineData;
  pose: RefObject<MachineInspectionPose>;
  onSelect: (machine: MachineData) => void;
}) {
  const stage = useProcessInspectionStore((s) => s.stage);
  const fromWalk = useProcessInspectionStore((s) => s.fromWalk);
  const kind = machineInspectionKind(machine.type)!;
  const root = useRef<THREE.Group>(null),
    mechanism = useRef<THREE.Group>(null);
  // A: the back (slow) roll at -z; B: the front (fast) roll, nearer the camera.
  const rollA = useRef<THREE.Mesh>(null),
    rollB = useRef<THREE.Mesh>(null),
    gate = useRef<THREE.Mesh>(null);
  const column = useRef<THREE.Mesh>(null),
    particles = useRef<THREE.InstancedMesh>(null);
  const { type, size } = machine;
  const scale = useMemo(() => getMachineAssemblyScale({ type, size }), [type, size]);
  const geometry = useMemo(() => createMachineInspectionGeometry({ type, size }), [type, size]);
  const direct = useGraphicsStore(
    (s) =>
      !s.graphics.perfDebug.disablePunctualLights && !s.graphics.perfDebug.disableLightingPolish
  );
  const light = useMemo<WindmillTaskLight>(
    () => ({
      position: { value: new THREE.Vector3() },
      color: { value: new THREE.Color('#ffdfa9') },
      strength: { value: 0 },
      gain: { value: 1 },
    }),
    []
  );
  const materials = useMemo(
    () => ({
      shell: taskLitMaterial(
        kind === 'mill' ? '#28636b' : kind === 'sifter' ? '#c7ad7c' : '#a7b8b5',
        'painted',
        light
      ),
      lining: taskLitMaterial(kind === 'mill' ? '#749396' : '#b2c2c0', 'metal', light, 0.28),
      metal: taskLitMaterial(
        kind === 'mill' ? '#384b52' : kind === 'silo' ? '#22625f' : '#354f55',
        'metal',
        light,
        0.55
      ),
      brass: Object.assign(taskLitMaterial('#d39b4a', 'metal', light, 0.52), { roughness: 0.43 }),
      screens: taskLitMaterial('#8b9c9a', 'metal', light, 0.45),
      roller: Object.assign(taskLitMaterial('#c3d5db', 'metal', light, 0.6), {
        roughness: 0.37,
        vertexColors: true,
      }),
      gate: taskLitMaterial('#acbabb', 'metal', light, 0.5),
      grain: Object.assign(
        taskLitMaterial(kind === 'silo' ? '#d5a350' : '#ffffff', 'fabric', light),
        {
          vertexColors: kind === 'silo',
        }
      ),
    }),
    [kind, light]
  );
  const particleBounds = useMemo(
    () =>
      new THREE.Sphere(
        new THREE.Vector3(0, 3.1 * scale[1], 0.5 * scale[2]),
        4.6 * Math.max(...scale)
      ),
    [scale]
  );
  const kernel = useMemo(inspectionKernel, []);
  // Fixed grades, one instanced draw. The pale particles are the fraction
  // that fits through the mesh, rather than a tint changing with time.
  const grades = useMemo(() => {
    const rgb = new Float32Array(3 * STOCK_COUNT);
    const color = new THREE.Color();
    for (let i = 0; i < STOCK_COUNT; i++) {
      const fine = fineStock(kind, i);
      color
        .set(fine ? '#fff0ca' : '#edaf49')
        .multiplyScalar(0.76 + (i % 5) * 0.06)
        .toArray(rgb, i * 3);
    }
    return new THREE.InstancedBufferAttribute(rgb, 3);
  }, [kind]);
  const scratch = useMemo(
    () => ({
      point: new THREE.Vector3(),
      scale: new THREE.Vector3(...scale),
      matrix: new THREE.Matrix4(),
      particleSize: new THREE.Vector3(),
    }),
    [scale]
  );
  useEffect(
    () => () => {
      Object.values(geometry).forEach((g) => g?.dispose());
    },
    [geometry]
  );
  useEffect(() => () => useProcessInspectionStore.getState().setLiveFillPercent(null), []);
  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose());
      kernel.dispose();
    },
    [materials, kernel]
  );
  // Keyed by where the machine is and how big, never by its object: the host
  // hands a new one on any status change, and re-flying then pulled a player
  // who had orbited the cutaway back to the lesson framing.
  const [px, py, pz] = machine.position;
  const [sx, sy, sz] = scale;
  const framing = useMemo(
    () => machineInspectionCamera(kind, stage, [px, py, pz], [sx, sy, sz]),
    [kind, stage, px, py, pz, sx, sy, sz]
  );
  useEffect(() => {
    if (fromWalk) return;
    const { eye, target, fov } = framing;
    useCameraStore.getState().focusOn(eye, target);
    useCameraStore.setState({ targetFov: fov });
    const owned = useCameraStore.getState().targetPosition;
    return () => {
      // Closing never fights a newer player/preset flight, and hands the
      // narrow detail lens back to the ordinary one.
      useCameraStore.getState().releaseFocus(owned);
    };
  }, [fromWalk, framing]);
  // The key carries the mesh and the scale vector too: either can be rebuilt
  // while the clock is still.
  const lastParticleStateRef = useRef({
    phase: Number.NaN,
    sample: null as number | null,
    stage: -1,
    kind: '',
    mesh: null as THREE.InstancedMesh | null,
    scale: null as THREE.Vector3 | null,
  });
  useFrame(() => {
    const p = pose.current;
    if (!p || !root.current) return;
    // The slider turns only the open teaching model. Never write its angle,
    // sample kernels or apparent motion into the machine, inventory or SCADA.
    const lesson = useProcessInspectionStore.getState();
    const sample = lesson.active?.id === machine.id ? lesson.modelProgress : null;
    const cycle = kind === 'packer' && sample !== null ? modelGateCycle(sample) : p.cycle;
    const t =
      sample === null
        ? (p.phase ?? 0)
        : kind === 'mill'
          ? (sample * 2 * Math.PI) / millBackRollAngle(1)
          : sample;
    if (mechanism.current) mechanism.current.position.set(...p.offset);
    if (rollA.current) rollA.current.rotation.x = millBackRollAngle(t);
    if (rollB.current) rollB.current.rotation.x = millFrontRollAngle(t);
    if (gate.current) gate.current.position.x = gateTravel(cycle) * scale[0];
    if (column.current) {
      column.current.visible = p.fill > 0;
      column.current.scale.y = p.fill * 11.9;
      // The silo lesson asks how full this is: publish the level it draws,
      // to the nearest 10%. The store only changes when the band does.
      useProcessInspectionStore
        .getState()
        .setLiveFillPercent(Math.round(THREE.MathUtils.clamp(p.fill, 0, 1) * 10) * 10);
    }
    machineInspectionLampPosition(kind, stage, scale, p.fill, light.position.value);
    root.current.localToWorld(light.position.value);
    light.strength.value = direct ? 2 + EXTERIOR_LAMP_LEVEL.value * 12 : 0;
    root.current.userData.phase = p.phase;
    root.current.userData.state = p.state;
    root.current.userData.fill = p.fill;
    if (particles.current) {
      const showParticles =
        (p.phase !== null || sample !== null) &&
        kind !== 'silo' &&
        (kind !== 'packer' || stage < 2 || gateClears(cycle));
      particles.current.visible = showParticles;
      const last = lastParticleStateRef.current;
      if (
        showParticles &&
        (t !== last.phase ||
          sample !== last.sample ||
          stage !== last.stage ||
          kind !== last.kind ||
          particles.current !== last.mesh ||
          scratch.scale !== last.scale)
      ) {
        last.phase = t;
        last.sample = sample;
        last.stage = stage;
        last.kind = kind;
        last.mesh = particles.current;
        last.scale = scratch.scale;
        for (let i = 0; i < STOCK_COUNT; i++) {
          // Trace the same handful from edge to edge, without wrapping it
          // back into the feed at the last notch of the control.
          const progress =
            kind === 'sifter' && sample !== null
              ? sampleTravel(sample, i)
              : (t * (kind === 'sifter' ? 0.36 : 0.75) + i * 0.61803398875) % 1;
          sampleMachineInspectionGrain(kind, stage, progress, scratch.point, i);
          scratch.point.multiply(scratch.scale);
          const radius = kernelScale(kind, i);
          // Stock skims the cloth lengthwise rather than tumbling through it.
          const angle =
            kind === 'sifter'
              ? 0.21 * Math.sin(progress * 16 + i)
              : progress * (i % 2 ? 8 : -6) + i;
          scratch.particleSize.set(radius, radius, kind === 'mill' ? radius * 0.45 : radius);
          scratch.matrix
            .makeRotationZ(angle)
            .scale(scratch.particleSize)
            .setPosition(scratch.point);
          particles.current.setMatrixAt(i, scratch.matrix);
        }
        particles.current.instanceMatrix.needsUpdate = true;
      }
    }
  });
  const pick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (!fromWalk && event.delta <= 4) onSelect(machine);
  };
  const at = (x: number, y: number, z: number): THREE.Vector3Tuple => [
    x * scale[0],
    y * scale[1],
    z * scale[2],
  ];
  return (
    <group
      ref={root}
      name={`machine-inspection-${machine.id}`}
      position={machine.position}
      rotation={[0, machineInspectionYaw(kind), 0]}
      userData={{ noStaticBatch: true, kind }}
      dispose={null}
      onClick={pick}
    >
      {fromWalk && <WalkInspectionLens pose={framing} />}
      <group ref={mechanism}>
        {(['shell', 'lining', 'metal', 'brass', 'screens'] as const).map(
          (key) =>
            geometry[key] && (
              <mesh
                key={key}
                geometry={geometry[key]}
                material={materials[key]}
                receiveShadow
                castShadow
              />
            )
        )}
        {geometry.roller && (
          <>
            <mesh
              ref={rollA}
              geometry={geometry.roller}
              material={materials.roller}
              position={at(0, 2.28, -0.49)}
              castShadow
            />
            <mesh
              ref={rollB}
              geometry={geometry.roller}
              material={materials.roller}
              position={at(0, 2.28, 0.49)}
              castShadow
            />
          </>
        )}
        {geometry.gate && (
          <mesh ref={gate} geometry={geometry.gate} material={materials.gate} castShadow />
        )}
        {geometry.grain && (
          <mesh
            ref={column}
            geometry={geometry.grain}
            material={materials.grain}
            position={at(0, 2.55, 0)}
            receiveShadow
          />
        )}
        <instancedMesh
          ref={particles}
          args={[kernel, materials.grain, STOCK_COUNT]}
          instanceColor={grades}
          boundingSphere={particleBounds}
        />
      </group>
    </group>
  );
}
