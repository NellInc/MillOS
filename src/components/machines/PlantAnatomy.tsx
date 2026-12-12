import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { MachineData } from '../../types';
import { getMachineAssemblyScale, getSiloAssemblyScale } from '../../constants/siteLayout';
import { onVisualTerm } from '../../runtime/visualTerms';
import { MACHINE_MATERIALS as MATERIALS } from './machineSurfaces';
import {
  createMillAnatomyGeometry,
  createSiloAccessGeometry,
  createSiloLadderGeometry,
  createSiloPlinthGeometry,
  createSiloStructureGeometry,
  MILL_ANATOMY_VARIANTS,
} from './plantAnatomyGeometry';

/** Built once: shared by every mount, like the other machine geometries. */
const SILO_STRUCTURE = createSiloStructureGeometry();
const SILO_ACCESS = createSiloAccessGeometry();
const SILO_LADDER = createSiloLadderGeometry();
const SILO_PLINTH = createSiloPlinthGeometry();
const MILL_ANATOMY = Array.from({ length: MILL_ANATOMY_VARIANTS }, (_, variant) =>
  createMillAnatomyGeometry(variant)
);

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _rotation = new THREE.Quaternion();

/** One assembly-frame instance at the machine's anchor; scale 0 while it is opened up. */
function writeAnchor(
  mesh: THREE.InstancedMesh | null,
  index: number,
  machine: MachineData,
  scale: readonly [number, number, number],
  hidden: boolean
) {
  if (!mesh) return;
  _position.set(...machine.position);
  if (hidden) _scale.setScalar(0);
  else _scale.set(...scale);
  mesh.setMatrixAt(index, _matrix.compose(_position, _rotation, _scale));
}

/** Show a group while its visual term is above 0 (same-page on/off control). */
function useTermVisibility(name: string, ref: RefObject<THREE.Group | null>) {
  useEffect(
    () =>
      onVisualTerm(name, (value) => {
        if (ref.current) ref.current.visible = value > 0;
      }),
    [name, ref]
  );
}

/**
 * The plant's added anatomy (`plantAnatomyGeometry.ts`): silo stiffeners and roof
 * ribs, ladder cages and roof ladders, ring footings, and each roller mill's
 * fittings in one of four service histories. Static: nothing here runs per
 * frame. Seven draws across the whole plant, plus one shadow draw for the
 * cages, the only part slender and tall enough to throw a shadow the bin's
 * shadow map resolves.
 */
export function PlantAnatomy({
  silos,
  mills,
  inspectionId,
}: {
  silos: readonly MachineData[];
  mills: readonly MachineData[];
  inspectionId: string | null;
}) {
  const structureRef = useRef<THREE.InstancedMesh>(null);
  const accessRef = useRef<THREE.InstancedMesh>(null);
  const ladderRef = useRef<THREE.InstancedMesh>(null);
  const plinthRef = useRef<THREE.InstancedMesh>(null);
  const millRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const structureGroup = useRef<THREE.Group>(null);
  const accessGroup = useRef<THREE.Group>(null);
  const ladderGroup = useRef<THREE.Group>(null);
  const plinthGroup = useRef<THREE.Group>(null);
  const millGroup = useRef<THREE.Group>(null);
  useTermVisibility('mchSiloStructure', structureGroup);
  useTermVisibility('mchSiloAccess', accessGroup);
  useTermVisibility('mchSiloLadder', ladderGroup);
  useTermVisibility('mchSiloPlinth', plinthGroup);
  useTermVisibility('mchMillAnatomy', millGroup);

  // Each mill keeps its place in the bank's four service histories.
  const millVariants = useMemo(() => {
    const byVariant: MachineData[][] = Array.from({ length: MILL_ANATOMY_VARIANTS }, () => []);
    mills.forEach((mill, index) => byVariant[index % MILL_ANATOMY_VARIANTS].push(mill));
    return byVariant;
  }, [mills]);

  useLayoutEffect(() => {
    silos.forEach((silo, index) => {
      // Rings, ladders and legs stay up while a bin is opened; so do these.
      const scale = getSiloAssemblyScale(silo.size);
      writeAnchor(structureRef.current, index, silo, scale, false);
      writeAnchor(accessRef.current, index, silo, scale, false);
      writeAnchor(ladderRef.current, index, silo, scale, false);
      writeAnchor(plinthRef.current, index, silo, scale, false);
    });
    for (const mesh of [
      structureRef.current,
      accessRef.current,
      ladderRef.current,
      plinthRef.current,
    ]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    millVariants.forEach((group, variant) => {
      const mesh = millRefs.current[variant];
      if (!mesh) return;
      group.forEach((mill, index) =>
        writeAnchor(mesh, index, mill, getMachineAssemblyScale(mill), mill.id === inspectionId)
      );
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [silos, millVariants, inspectionId]);

  return (
    <>
      {silos.length > 0 && (
        <>
          <group ref={structureGroup}>
            <instancedMesh
              name="silo-stiffeners-and-roof-ribs"
              ref={structureRef}
              args={[SILO_STRUCTURE, MATERIALS.siloStiffener, silos.length]}
              receiveShadow
            />
          </group>
          <group ref={accessGroup}>
            <instancedMesh
              name="silo-ladder-cages"
              ref={accessRef}
              args={[SILO_ACCESS, MATERIALS.siloCage, silos.length]}
              castShadow
              receiveShadow
            />
          </group>
          <group ref={ladderGroup}>
            <instancedMesh
              name="silo-wall-ladders"
              ref={ladderRef}
              args={[SILO_LADDER, MATERIALS.siloCage, silos.length]}
              receiveShadow
            />
          </group>
          <group ref={plinthGroup}>
            <instancedMesh
              name="silo-ring-footings"
              ref={plinthRef}
              args={[SILO_PLINTH, MATERIALS.siloPlinth, silos.length]}
              receiveShadow
            />
          </group>
        </>
      )}
      <group ref={millGroup}>
        {millVariants.map((group, variant) =>
          group.length > 0 ? (
            <instancedMesh
              key={`${variant}-${group.length}`}
              name={`mill-anatomy-${variant}`}
              ref={(mesh) => {
                millRefs.current[variant] = mesh;
              }}
              args={[MILL_ANATOMY[variant], MATERIALS.packerGuardPost, group.length]}
              receiveShadow
            />
          ) : null
        )}
      </group>
    </>
  );
}
