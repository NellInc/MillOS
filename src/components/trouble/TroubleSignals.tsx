import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import type { Vec3Tuple } from '../../constants/siteLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useT } from '../../i18n';
import {
  useOperationsCampaignStore,
  type IncidentKind,
  type IncidentPhase,
  type OperationalIncident,
} from '../../stores/operationsCampaignStore';
import { useUIStore } from '../../stores/uiStore';
import { registerIncidentBeacon } from '../incidentOnFoot';
import { MACHINE_MATERIALS } from '../machines/machineSurfaces';
import {
  getOperationalSignalLabel,
  openOperationalSignalWorkspace,
} from '../OperationalWorldSignals';
import { operationalWorldSignalsMessages } from '../OperationalWorldSignals.messages';
import {
  BOARD,
  createAnswerCardGeometry,
  createGaugePostGeometry,
  createSignBoardGeometry,
  createSignGlassGeometry,
  createSignLampGeometry,
  GAUGE,
  signPlace,
} from './signBoard';
import { LENS_PAINT } from './stackLamp';
import { troubleBlink, troubleSeed, type TroubleLamp } from './troubleState';

/** `incidentOnFoot` aims 1.55 m over the place it is given; a board's own middle is lower. */
const AIM_DROP = 0.85;

const PHASE_LAMP: Record<Exclude<IncidentPhase, 'resolved'>, TroubleLamp> = {
  raised: 'red',
  acknowledged: 'amber',
  mitigated: 'green',
};

const boards = new Map<IncidentKind, THREE.BufferGeometry>();
const boardFor = (kind: IncidentKind) => {
  let board = boards.get(kind);
  if (!board) {
    board = kind === 'severe_rain' ? createGaugePostGeometry() : createSignBoardGeometry(kind);
    boards.set(kind, board);
  }
  return board;
};
const cards = new Map<string, THREE.BufferGeometry>();
const cardFor = (kind: IncidentKind, phase: IncidentPhase) => {
  if (phase !== 'acknowledged' && phase !== 'mitigated') return null;
  const gauge = kind === 'severe_rain';
  const key = `${phase}-${gauge}`;
  let card = cards.get(key);
  if (!card) cards.set(key, (card = createAnswerCardGeometry(phase, gauge)));
  return card;
};
let lamp: THREE.BufferGeometry | null = null;
/** The lenses, lit in each colour or dark, with the shade under a board's feet. */
const glasses = new Map<string, THREE.BufferGeometry>();
const glassFor = (lit: TroubleLamp | null, board: boolean) => {
  const key = `${lit}-${board}`;
  let glass = glasses.get(key);
  if (!glass) glasses.set(key, (glass = createSignGlassGeometry(lit, board)));
  return glass;
};
/** Generous, and never drawn: a pointer finds the board without having to thread its legs. */
const HIT = new THREE.BoxGeometry(1.1, 1.5, 1.1).translate(0, 0.7, 0);

const lensPaint = (colour: THREE.Color) =>
  new THREE.MeshBasicMaterial({
    name: 'sign-lamp',
    vertexColors: true,
    color: colour,
    transparent: true,
    depthWrite: false,
  });
let lenses: Record<
  TroubleLamp,
  { on: THREE.MeshBasicMaterial; off: THREE.MeshBasicMaterial }
> | null = null;
const lensPaints = () =>
  (lenses ??= {
    red: { on: lensPaint(LENS_PAINT.red.on), off: lensPaint(LENS_PAINT.red.off) },
    amber: { on: lensPaint(LENS_PAINT.amber.on), off: lensPaint(LENS_PAINT.amber.off) },
    green: { on: lensPaint(LENS_PAINT.green.on), off: lensPaint(LENS_PAINT.green.off) },
  });

function Sign({ incident }: { readonly incident: OperationalIncident }) {
  const { id, kind, title, affectedMachineId } = incident;
  // Re-reads the label for screen tools and tests when the language changes.
  useT(operationalWorldSignalsMessages);
  const still = useReducedMotion();
  const place = useMemo(() => signPlace(kind, affectedMachineId), [kind, affectedMachineId]);
  const lens = useRef<THREE.Mesh>(null);
  const seed = useMemo(() => troubleSeed(id), [id]);
  const phase = incident.phase as Exclude<IncidentPhase, 'resolved'>;
  const colour = PHASE_LAMP[phase];
  const [hovered, setHovered] = useState(false);
  const card = cardFor(kind, phase);
  const body = (lamp ??= createSignLampGeometry());
  const board = kind !== 'severe_rain';

  useEffect(() => {
    const aim: Vec3Tuple = [place[0], place[1] - AIM_DROP, place[2]];
    return registerIncidentBeacon({ id, kind, title, affectedMachineId, phase }, aim);
  }, [id, kind, title, affectedMachineId, phase, place]);
  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  // Only a fault nobody has answered blinks, and under once a second.
  useFrame(({ clock }) => {
    if (!lens.current) return;
    const dark = phase === 'raised' && !still && !hovered && !troubleBlink(clock.elapsedTime, seed);
    lens.current.material = lensPaints()[colour][dark ? 'off' : 'on'];
    lens.current.geometry = glassFor(dark ? null : colour, board);
  });

  return (
    <group
      name={`operations-signal-${kind}`}
      position={place}
      userData={{
        operationalIncidentId: id,
        incidentKind: kind,
        phase,
        label: getOperationalSignalLabel(kind, phase, affectedMachineId),
      }}
      dispose={null}
      onClick={(event) => {
        if (openOperationalSignalWorkspace(id)) event.stopPropagation();
      }}
      onPointerOver={() => {
        if (!useUIStore.getState().fpsMode) setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh
        geometry={boardFor(kind)}
        material={MACHINE_MATERIALS.packerGuardPost}
        castShadow
        receiveShadow
      />
      {card && <mesh geometry={card} material={MACHINE_MATERIALS.packerGuardPost} />}
      <group position={[0, kind === 'severe_rain' ? GAUGE.lampY : BOARD.lampY, 0]}>
        <mesh geometry={body} material={MACHINE_MATERIALS.packerGuardPost} />
        <mesh ref={lens} geometry={glassFor(colour, board)} material={lensPaints()[colour].on} />
      </group>
      <mesh geometry={HIT} visible={false} scale={kind === 'severe_rain' ? [1.6, 2.4, 1.6] : 1} />
    </group>
  );
}

/**
 * THE SIGN BY AN INCIDENT (B5), in place of the glowing post. Same name, same
 * record and the same press as the marker it replaces, so a click still opens
 * the response and a walker's E still answers it.
 */
export function TroubleSignals() {
  const live = useOperationsCampaignStore(
    useShallow((state) => state.incidents.filter((incident) => incident.phase !== 'resolved'))
  );
  if (live.length === 0) return null;
  return (
    <group name="operational-world-signals">
      {live.map((incident) => (
        <Sign key={incident.id} incident={incident} />
      ))}
    </group>
  );
}

export default TroubleSignals;
