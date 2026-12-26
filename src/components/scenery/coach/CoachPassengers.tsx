import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import ErrorBoundary from '../../ErrorBoundary';
import { WorkerModel } from '../../models/WorkerModel';
import { createFlourTestState } from '../../workers/flourTest';
import {
  getWorkerAppearance,
  type WorkerAppearance,
  type WorkerMotionState,
} from '../../workers/workerTypes';
import { PASSENGER_MATERIAL } from './coachLight';
import {
  copyPassenger,
  JOINTS,
  poseSitter,
  gatherCompany,
  seatPassenger,
  type PassengerBody,
  type PassengerCompany,
  type SeatedPassenger,
} from './passengerBodies';
import { PASSENGERS, type Passenger } from './passengerPlan';

/** Frames a sitter is given to settle before they are copied. */
const SETTLE = 6;

/** Everybody as they sit, kept for as long as the page: they are only ever dressed once. */
const seated: SeatedPassenger[] = [];
const companies: PassengerCompany[] = [];

const COACHES = 3;
const _place = new THREE.Vector3();

/** Seats one passenger out of sight, copies them, and is done. */
export function Sitting({
  who,
  onCopied,
}: {
  who: Passenger;
  onCopied: (body: PassengerBody) => void;
}) {
  const root = useRef<THREE.Group>(null);
  const frames = useRef(0);
  const [appearance, motion] = useMemo(() => {
    const state = createFlourTestState();
    poseSitter(who, state);
    const looks: WorkerAppearance = {
      ...getWorkerAppearance('Passenger', who.coat, who.id),
      ...who.own,
      heightScale: 1,
      bodyScale: 1,
    };
    const moves: WorkerMotionState = {
      activity: 'break',
      groundSpeed: 0,
      seated: true,
      phase: 0.9,
      enabled: true,
      labTest: { state, seconds: 0, weight: 1 },
    };
    return [looks, moves] as const;
  }, [who]);
  useFrame(() => {
    if (!root.current?.getObjectByName('Head') || ++frames.current < SETTLE) return;
    const body = copyPassenger(root.current);
    if (body) onCopied(body);
  });
  return (
    <group ref={root}>
      <WorkerModel appearance={appearance} motion={motion} ridesShuttle />
    </group>
  );
}

/**
 * Dresses and seats the ten of them, one after another, and never draws them.
 * Then it makes up one coach a frame, so that nobody walking up feels it.
 */
function Boarding({ onAboard }: { onAboard: () => void }) {
  const [next, setNext] = useState(seated.length);
  const root = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    // Beside the camera, so that what a person leaves out from afar is all there.
    camera.getWorldPosition(_place);
    root.current?.position.set(_place.x, _place.y - 1.2, _place.z);
    if (seated.length < PASSENGERS.length) return;
    if (companies.length < COACHES) companies.push(gatherCompany(companies.length, seated));
    else onAboard();
  }, -1);
  const who = PASSENGERS[next];
  return (
    <group ref={root} name="railway-passengers-boarding" visible={false}>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          {who && (
            <Sitting
              key={who.id}
              who={who}
              onCopied={(body) => {
                if (seated.length > next) return;
                seated.push(seatPassenger(who, body));
                setNext(seated.length);
              }}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </group>
  );
}

const _hips = new THREE.Quaternion();
const _turn = new THREE.Euler();
const wander = (t: number, seed: number) =>
  0.6 * Math.sin(t * 0.21 + seed * 2.4) * Math.sin(t * 0.083 + seed) +
  0.4 * Math.sin(t * 0.37 + seed * 5.1);

/** One coach's people. They look about, breathe, and rock with the train. */
function Company({
  company,
  life,
}: {
  readonly company: PassengerCompany;
  readonly life: { readonly t: number; readonly rock: number };
}) {
  const [mesh, bones] = useMemo(() => {
    const made: THREE.Bone[] = [];
    const top = new THREE.Bone();
    for (const { hips, neck } of company.joints) {
      const hip = new THREE.Bone();
      hip.position.copy(hips);
      const head = new THREE.Bone();
      head.position.copy(neck).sub(hips);
      hip.add(head);
      top.add(hip);
      made.push(hip, head);
    }
    const still = new THREE.Bone();
    top.add(still);
    made.push(still);
    top.updateMatrixWorld(true);
    const skinned = new THREE.SkinnedMesh(company.geometry, PASSENGER_MATERIAL);
    skinned.name = company.geometry.name;
    skinned.receiveShadow = true;
    skinned.add(top);
    skinned.bind(new THREE.Skeleton(made), new THREE.Matrix4());
    // Known beforehand: worked out from the bones it costs a frame.
    company.geometry.computeBoundingSphere();
    skinned.boundingSphere = company.geometry.boundingSphere!.clone();
    skinned.boundingSphere.radius += 0.2;
    return [skinned, made] as const;
  }, [company]);
  useEffect(() => () => mesh.skeleton.dispose(), [mesh]);
  useFrame(() => {
    for (let i = 0; i < company.joints.length; i++) {
      const { who } = company.joints[i];
      const seed = i * 1.7 + who.bay + who.coach * 3.1;
      const reading = who.doing === 'book' || who.doing === 'newspaper';
      const hip = bones[JOINTS * i];
      const neck = bones[JOINTS * i + 1];
      const breath = 0.006 * Math.sin(life.t * 1.35 + seed * 3);
      const sway = 0.014 * life.rock * Math.sin(life.t * 5.3 + who.coach * 1.9 + who.bay * 0.05);
      _turn.set(who.ahead * breath, 0, sway);
      hip.quaternion.setFromEuler(_turn);
      const look = wander(life.t, seed) * (reading ? 0.08 : who.doing === 'window' ? 0.34 : 0.24);
      const nod = 0.05 * wander(life.t * 1.3, seed + 7) * (reading ? 0.4 : 1);
      _turn.set(who.ahead * nod, look, -0.6 * sway);
      neck.quaternion.copy(_hips.setFromEuler(_turn));
    }
  });
  return <primitive object={mesh} dispose={null} />;
}

/**
 * Whoever is aboard, one group to a coach for the train to place (D15). Nobody
 * is dressed until somebody comes near the line, and nobody is drawn from afar.
 */
export function CoachPassengers({
  groups,
  near,
  moving,
}: {
  /** The train puts each coach's group where the coach is. */
  readonly groups: (THREE.Group | null)[];
  /** Near enough for the passengers to be dressed. */
  readonly near: boolean;
  /** How hard the coaches rock, 0 to 1. */
  readonly moving: () => number;
}) {
  const wanted = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const reduced = useReducedMotion();
  const [aboard, setAboard] = useState(companies.length === COACHES);
  const life = useMemo(() => ({ t: 11, rock: 0 }), []);
  useFrame((_, delta) => {
    const game = useGameSimulationStore.getState();
    const alive =
      game.gameSpeed > 0 && game.isTabVisible && !game.emergencyActive && !game.emergencyDrillMode;
    if (!alive || reduced) return;
    life.t += Math.min(delta, 0.1);
    life.rock = moving();
  }, -1);
  const places = useRef<(THREE.Group | null)[]>([]);
  useLayoutEffect(() => {
    places.current.forEach((group, i) => (groups[i] = group));
  });
  return (
    <>
      {[0, 1, 2].map((i) => (
        <group key={i} ref={(group) => void (places.current[i] = group)}>
          {wanted && aboard && <Company company={companies[i]} life={life} />}
        </group>
      ))}
      {wanted && near && !aboard && <Boarding onAboard={() => setAboard(true)} />}
    </>
  );
}
