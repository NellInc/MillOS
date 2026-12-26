import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { incidentPlace, incidentUnitId, millDesignation } from '../constants/incidentPlaces';
import type { Vec3Tuple } from '../constants/siteLayout';
import { POLYGON_OFFSET, RENDER_ORDER } from '../constants/renderLayers';
import {
  useOperationsCampaignStore,
  type IncidentKind,
  type IncidentPhase,
  type OperationalIncident,
} from '../stores/operationsCampaignStore';
import { useGraphicsStore, type GraphicsQuality } from '../stores/graphicsStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useUIStore } from '../stores/uiStore';
import { SceneText } from './shared/SceneText';
import { translate, useT } from '../i18n';
import { operationalWorldSignalsMessages } from './OperationalWorldSignals.messages';
import { registerIncidentBeacon } from './incidentOnFoot';

type SignalPlacement = {
  readonly position: Vec3Tuple;
  readonly shortLabel: string;
};

/** The label's first line per kind; `{machine}` is the mill a hot bearing is on. */
const SIGNAL_LABEL_KEYS = {
  bearing_overheat: 'hotBearing',
  dust_filter_pressure: 'filterPressureHigh',
  power_sag: 'sitePowerDip',
  delayed_truck: 'shippingTruckDelay',
  supplier_contamination: 'grainLotHold',
  packaging_shortage: 'packagingLow',
  severe_rain: 'highRiverLevel',
  control_network_degraded: 'networkDegraded',
} as const satisfies Record<IncidentKind, keyof typeof operationalWorldSignalsMessages.en>;

/**
 * Authored operational markers use the canonical site layout rather than a
 * second coordinate system. Each marker sits beside the affected asset, not
 * through it, so live incidents enrich the same world without creating the
 * central-factory pile-up that earlier scene variants caused. A kind that
 * names a machine stands beside the one that failed (`incidentPlace`).
 * Working if a bearing incident on RM103 stands by RM103 and is named for it.
 */
export function operationalIncidentPlacement(
  kind: IncidentKind,
  machineId?: string | null
): SignalPlacement {
  return {
    position: incidentPlace(kind, machineId),
    shortLabel: translate(operationalWorldSignalsMessages, SIGNAL_LABEL_KEYS[kind], {
      machine: millDesignation(incidentUnitId(kind, machineId)) ?? '',
    }),
  };
}

/** Each kind's place when its record names no machine. A getter, so the label
 * resolves in the language active when read. */
export const OPERATIONAL_INCIDENT_PLACEMENTS = Object.defineProperties(
  {},
  Object.fromEntries(
    Object.keys(SIGNAL_LABEL_KEYS).map((kind) => [
      kind,
      { enumerable: true, get: () => operationalIncidentPlacement(kind as IncidentKind) },
    ])
  )
) as Readonly<Record<IncidentKind, SignalPlacement>>;

/** Readable phase text complements the existing colours, without changing state.
 * Working if Medium can identify a live incident and Low retains its cheap symbol.
 */
export function shouldLabelOperationalSignals(quality: GraphicsQuality): boolean {
  return quality !== 'low';
}

export function getOperationalSignalLabel(
  kind: IncidentKind,
  phase: IncidentPhase,
  machineId?: string | null
): string {
  const phases: Record<IncidentPhase, string> = {
    raised: translate(operationalWorldSignalsMessages, 'phaseRaised'),
    acknowledged: translate(operationalWorldSignalsMessages, 'phaseAcknowledged'),
    mitigated: translate(operationalWorldSignalsMessages, 'phaseMitigated'),
    resolved: translate(operationalWorldSignalsMessages, 'phaseResolved'),
  };
  return `${operationalIncidentPlacement(kind, machineId).shortLabel}\n${phases[phase]}`;
}

/** Scene inspection opens the existing response workspace, without acting on an incident.
 * Working if a live beacon opens controls while FPS clicks and stale markers do nothing.
 */
export function openOperationalSignalWorkspace(incidentId: string): boolean {
  if (
    useUIStore.getState().fpsMode ||
    !useOperationsCampaignStore
      .getState()
      .incidents.some((incident) => incident.id === incidentId && incident.phase !== 'resolved')
  )
    return false;
  useUIStore.getState().setOperationalFocusId(incidentId);
  window.dispatchEvent(new CustomEvent('millos:open-operations-workspace', { detail: 'overview' }));
  return true;
}

const POST_GEOMETRY = new THREE.CylinderGeometry(0.1, 0.14, 1.35, 10);
const BEACON_GEOMETRY = new THREE.SphereGeometry(0.24, 12, 8);
const RING_GEOMETRY = new THREE.RingGeometry(1.05, 1.25, 32);
const BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const SPHERE_GEOMETRY = new THREE.SphereGeometry(0.25, 10, 8);
const CYLINDER_GEOMETRY = new THREE.CylinderGeometry(0.22, 0.22, 1, 10);
const TORUS_GEOMETRY = new THREE.TorusGeometry(0.42, 0.08, 8, 20);

const HOUSING_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#1f2937',
  metalness: 0.68,
  roughness: 0.32,
});
const WATER_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#38bdf8',
  emissive: '#0284c7',
  emissiveIntensity: 0.85,
  roughness: 0.28,
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
});

const PHASE_COLOURS: Record<Exclude<IncidentPhase, 'resolved'>, string> = {
  raised: '#fb4934',
  acknowledged: '#f59e0b',
  mitigated: '#22d3ee',
};

const createSignalMaterial = (colour: string) =>
  new THREE.MeshStandardMaterial({
    color: colour,
    emissive: colour,
    emissiveIntensity: 1.25,
    roughness: 0.3,
    metalness: 0.15,
  });

const createRingMaterial = (colour: string) =>
  new THREE.MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  });

const PHASE_MATERIALS = {
  raised: createSignalMaterial(PHASE_COLOURS.raised),
  acknowledged: createSignalMaterial(PHASE_COLOURS.acknowledged),
  mitigated: createSignalMaterial(PHASE_COLOURS.mitigated),
} satisfies Record<Exclude<IncidentPhase, 'resolved'>, THREE.MeshStandardMaterial>;

const RING_MATERIALS = {
  raised: createRingMaterial(PHASE_COLOURS.raised),
  acknowledged: createRingMaterial(PHASE_COLOURS.acknowledged),
  mitigated: createRingMaterial(PHASE_COLOURS.mitigated),
} satisfies Record<Exclude<IncidentPhase, 'resolved'>, THREE.MeshBasicMaterial>;

const SignalSymbol: React.FC<{
  kind: IncidentKind;
  material: THREE.MeshStandardMaterial;
}> = ({ kind, material }) => {
  switch (kind) {
    case 'bearing_overheat':
      return (
        <group>
          <mesh geometry={TORUS_GEOMETRY} material={material} rotation={[Math.PI / 2, 0, 0]} />
          <mesh
            geometry={CYLINDER_GEOMETRY}
            material={HOUSING_MATERIAL}
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.6, 1, 0.6]}
          />
        </group>
      );
    case 'dust_filter_pressure':
      return (
        <group>
          {[-0.32, 0, 0.32].map((x, index) => (
            <mesh
              key={x}
              geometry={SPHERE_GEOMETRY}
              material={material}
              position={[x, index * 0.24, 0]}
              scale={0.75 + index * 0.28}
            />
          ))}
        </group>
      );
    case 'power_sag':
      return (
        <group rotation={[0, 0, -0.2]}>
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            position={[-0.18, 0.25, 0]}
            scale={[0.28, 0.58, 0.18]}
          />
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            position={[0.08, -0.05, 0]}
            scale={[0.5, 0.22, 0.18]}
            rotation={[0, 0, -0.65]}
          />
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            position={[0.2, -0.35, 0]}
            scale={[0.25, 0.55, 0.18]}
          />
        </group>
      );
    case 'delayed_truck':
      return (
        <group>
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            position={[-0.18, 0, 0]}
            scale={[0.95, 0.42, 0.42]}
          />
          <mesh
            geometry={BOX_GEOMETRY}
            material={HOUSING_MATERIAL}
            position={[0.46, -0.06, 0]}
            scale={[0.34, 0.3, 0.4]}
          />
        </group>
      );
    case 'supplier_contamination':
      return (
        <group>
          <mesh geometry={BOX_GEOMETRY} material={HOUSING_MATERIAL} scale={[0.72, 0.72, 0.72]} />
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            scale={[0.9, 0.12, 0.12]}
            rotation={[0, 0, Math.PI / 4]}
          />
          <mesh
            geometry={BOX_GEOMETRY}
            material={material}
            scale={[0.9, 0.12, 0.12]}
            rotation={[0, 0, -Math.PI / 4]}
          />
        </group>
      );
    case 'packaging_shortage':
      return (
        <group>
          <mesh
            geometry={BOX_GEOMETRY}
            material={HOUSING_MATERIAL}
            position={[-0.42, 0, 0]}
            scale={[0.12, 0.9, 0.6]}
          />
          <mesh
            geometry={BOX_GEOMETRY}
            material={HOUSING_MATERIAL}
            position={[0.42, 0, 0]}
            scale={[0.12, 0.9, 0.6]}
          />
          <mesh
            geometry={CYLINDER_GEOMETRY}
            material={material}
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.35, 0.65, 0.35]}
          />
        </group>
      );
    case 'severe_rain':
      return (
        <group>
          {[-0.35, 0, 0.35].map((x, index) => (
            <mesh
              key={x}
              geometry={SPHERE_GEOMETRY}
              material={WATER_MATERIAL}
              position={[x, index === 1 ? 0.2 : -0.08, 0]}
              scale={[0.7, 1.45, 0.7]}
            />
          ))}
        </group>
      );
    case 'control_network_degraded':
      // Two network nodes joined by a link with a visible break at the centre.
      return (
        <group>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh
                geometry={BOX_GEOMETRY}
                material={HOUSING_MATERIAL}
                position={[side * 0.42, 0, 0]}
                scale={[0.26, 0.26, 0.26]}
              />
              <mesh
                geometry={BOX_GEOMETRY}
                material={material}
                position={[side * 0.2, 0, 0]}
                scale={[0.22, 0.12, 0.12]}
              />
            </group>
          ))}
        </group>
      );
  }
};

const OperationalSignalMarker: React.FC<{
  incident: OperationalIncident;
  detailed: boolean;
  labelled: boolean;
  registerAnimated: (id: string, group: THREE.Group | null) => void;
}> = ({ incident, detailed, labelled, registerAnimated }) => {
  const [hovered, setHovered] = useState(false);
  const fpsMode = useUIStore((state) => state.fpsMode);
  // Subscribes to the language, so the translate()-based label below re-resolves on a switch.
  const t = useT(operationalWorldSignalsMessages);
  const position = useMemo(
    () => incidentPlace(incident.kind, incident.affectedMachineId),
    [incident.kind, incident.affectedMachineId]
  );
  // On foot, a beacon the player can walk up to answers E like the school bell.
  // Registered while it stands, so nothing is built or looked up per frame.
  const { id, kind, title, affectedMachineId, phase } = incident;
  useEffect(
    () =>
      phase === 'resolved'
        ? undefined
        : registerIncidentBeacon({ id, kind, title, affectedMachineId, phase }, position),
    [id, kind, title, affectedMachineId, phase, position]
  );
  if (incident.phase === 'resolved') return null;

  const label = getOperationalSignalLabel(
    incident.kind,
    incident.phase,
    incident.affectedMachineId
  );
  const material = PHASE_MATERIALS[incident.phase];
  const ringMaterial = RING_MATERIALS[incident.phase];

  return (
    <group
      name={`operations-signal-${incident.kind}`}
      position={position}
      userData={{
        operationalIncidentId: incident.id,
        incidentKind: incident.kind,
        phase: incident.phase,
        label,
      }}
      dispose={null}
      onClick={(event) => {
        if (openOperationalSignalWorkspace(incident.id)) event.stopPropagation();
      }}
      onPointerOver={() => {
        if (!useUIStore.getState().fpsMode) setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh
        geometry={RING_GEOMETRY}
        material={ringMaterial}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={RENDER_ORDER.dynamicOverlay}
      />
      <mesh geometry={POST_GEOMETRY} material={HOUSING_MATERIAL} position={[0, 0.68, 0]} />
      <group ref={(group) => registerAnimated(incident.id, group)} position={[0, 1.55, 0]}>
        <mesh geometry={BEACON_GEOMETRY} material={material} />
        {detailed && (
          <group position={[0, 0.85, 0]} scale={0.8}>
            <SignalSymbol kind={incident.kind} material={material} />
          </group>
        )}
      </group>
      {labelled && (
        <Billboard position={[0, 3.25, 0]}>
          <SceneText
            fontSize={0.42}
            color={PHASE_COLOURS[incident.phase]}
            anchorX="center"
            anchorY="bottom"
            outlineWidth={0.025}
            outlineColor="#020617"
            maxWidth={6}
          >
            {hovered && !fpsMode ? t('hoverOpenResponse', { label }) : label}
          </SceneText>
        </Billboard>
      )}
    </group>
  );
};

/**
 * One cheap animation loop drives every active marker. There are no point
 * lights, shadow casters, runtime geometries, or per-frame allocations.
 */
export const OperationalWorldSignals: React.FC = () => {
  const activeIncidents = useOperationsCampaignStore(
    useShallow((state) => state.incidents.filter((incident) => incident.phase !== 'resolved'))
  );
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const reducedMotion = useReducedMotion();
  const animatedGroups = useRef(new Map<string, THREE.Group>());

  const registerAnimated = useCallback((id: string, group: THREE.Group | null) => {
    if (group) {
      group.userData.phaseOffset = id.length * 0.47;
      animatedGroups.current.set(id, group);
    } else {
      animatedGroups.current.delete(id);
    }
  }, []);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    animatedGroups.current.forEach((group) => {
      const phaseOffset = Number(group.userData.phaseOffset) || 0;
      // Reduced motion: beacons hold still; phase colour and label carry state.
      if (reducedMotion) {
        group.scale.setScalar(1);
        group.rotation.y = phaseOffset;
        return;
      }
      const pulse = 1 + Math.sin(time * 3.2 + phaseOffset) * 0.1;
      group.scale.setScalar(pulse);
      group.rotation.y = time * 0.35 + phaseOffset;
    });
  });

  if (activeIncidents.length === 0) return null;

  const detailed = quality !== 'low';
  const labelled = shouldLabelOperationalSignals(quality);

  return (
    <group name="operational-world-signals">
      {activeIncidents.map((incident) => (
        <OperationalSignalMarker
          key={incident.id}
          incident={incident}
          detailed={detailed}
          labelled={labelled}
          registerAnimated={registerAnimated}
        />
      ))}
    </group>
  );
};

export default OperationalWorldSignals;
