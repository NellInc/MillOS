import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { route42, routeAvailable } from '../stores/route42Ride';
import { useWorldCardStore } from './worldCard/worldCardStore';
import {
  acknowledgeVisitor,
  forwardTransfer,
  noticeDoor,
  passingSails,
  COACH_PHASE,
  welcomeAboard,
} from './workers/workerPose';
import { CoachCabin, createCoachDrive, steerCoach } from './scenery/CoachCabin';
import { coachSeat } from './scenery/coachSeats';
import { MeadowWay } from './scenery/MeadowWay';
import { MILL_BOARDING_MARK } from '../constants/meadowWay';
import { exposeKit, rainKit } from './workers/showerCanopy';
import { meadowPad, millPad } from '../simulation/route42';
import { useWheelchairMode } from '../stores/wheelchairMode';
import { WHEELCHAIR } from '../constants/accessibilityLayout';
import {
  isWorkplaceReplayActive,
  registerReplayParticipant,
} from '../simulation/workplaceReplayRuntime';
import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import { WorkerModel, type WorkerMotionState } from './models/WorkerModel';
import { getWorkerAppearance } from './workers/workerTypes';
import { workerContacts } from './workers/workerContacts';
import { tyreShade } from './scenery/vehicleFootprint';
import { getTerrainGridSegments } from './terrain/terrainTypes';
import {
  createHeldRootRecord,
  placeHeldPose,
  releaseHeldPose,
  SELF_PLACED,
  shieldHeldChildren,
} from './workers/poseHold';
import { CommunityDetails } from './scenery/CommunityDetails';
import { CommunityBus, DeliveryHandcart, CommunityBicycle } from './scenery/CommunityTransit';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useBreakdownStore } from '../stores/breakdownStore';
import { getRecalledStock, useMaterialFlowStore } from '../stores/materialFlowStore';
import { useGraphicsStore, isPostProcessingActive } from '../stores/graphicsStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import { SceneText } from './shared/SceneText';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  COMMUNITY_ROSTER,
  createCommunityGreeting,
  passingNeighbour,
  teaNeighbour,
  walkingAside,
  communityPassengerAttention,
  sampleCommunityGreeting,
  createCommunityPose,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
  sampleCommunityCyclist,
  sampleCommunityBus,
  placeShuttleRider,
  shuttleCrossing,
  scheduledBell,
  sampleCommunityDelivery,
  advanceCommunityBusClock,
  advanceCommunityPeopleClock,
  advanceCommunityPresentationClock,
  hasCommunityBakerySupply,
  communityWorkResponse,
  inspectionOrder,
  followInspection,
  communityAgreementCue,
  communityAgreementResponse,
  placeCommunityAgreement,
  advanceCommunityAgreementClock,
  COMMUNITY_WALK_SPEED_MPS,
  communityRootYaw,
  communityStillHour,
  COMMUNITY_BAKERY_SERVING_TASK,
  type CommunityOperationsSnapshot,
} from '../simulation/communityLife';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../constants/renderLayers';
import { BUS_TURNAROUND, shuttleFootY } from '../constants/publicRealmLayout';
import { PROCEDURAL_TEXTURES } from '../utils/sharedMaterials';
import { VALLEY_ROAD_TONE } from './exterior/railwayRoadGeometry';
import { useT } from '../i18n';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { communityLifeMessages } from './CommunityLife.messages';
import { FORKLIFT_CREW_SITES, type ForkliftCrewSite } from '../constants/forkliftCrewLayout';
import type { Vec3Tuple } from '../constants/siteLayout';
import {
  advanceForkliftCrew,
  createForkliftDriveCue,
  forkliftDriveCue,
  initialForkliftCrewState,
  isOperatorInCab,
  FORKLIFT_OPERATOR_SCALE,
  operatorSeatPosition,
  operatorStandPose,
  sampleOperatorBoardingWalk,
  type ForkliftCrewHandover,
  type ForkliftParkedAt,
  type ForkliftCrewState,
} from '../simulation/forkliftCrew';
import { forkliftCrewLive, forkliftCrewNow, isForkliftRunning } from '../stores/forkliftCrewStore';
import type { TruckPhase } from './truckbay/useTruckPhysics';
import {
  publishBusRoadUse,
  truckHoldsBusApproach,
  truckHoldsBusDeparture,
} from '../simulation/vehicles/southRoadTraffic';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import {
  AlertPager,
  MobilityAidProp,
  advanceMobility,
  placeChairOnTownHallRamp,
  createMobilityState,
} from './accessibility/MobilityAids';
import { hasAgreedAdjustment } from '../simulation/agreedAdjustments';

const COLOURS = ['#596e72', '#53637c', '#9a7654', '#6b8568', '#bdad82', '#6b5871'];
/** Real seconds a safety stop lets bodies blend into the held stance. */
const SAFETY_SETTLE_SECONDS = 0.4;

/**
 * The shuttle turnaround is paved in the valley road's own tarmac. It was a
 * flat untextured #34393a, which read as a near-black disc on the road's
 * shoulders and the verge beyond (Nell, 2026-11-07: "Not sure why this black
 * dot is there?"). The circle's UVs span its diameter, so the repeat is the
 * diameter over a 10/3 m tile. The road's 16 m strip now covers all of it but
 * the bay on the west verge, which must read as that strip: untinted at this
 * roughness the disc read 79 grey against the strip's 82-85 in a noon top-down
 * `shipping` capture, so it takes the side roads' gain, `VALLEY_ROAD_TONE`.
 */
const turnaroundTexture = (source: THREE.Texture) => {
  const texture = source.clone();
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const repeat = (BUS_TURNAROUND.apronRadius * 2) / (10 / 3);
  texture.repeat.set(repeat, repeat);
  return texture;
};
const TURNAROUND_MAP = turnaroundTexture(PROCEDURAL_TEXTURES.tarmacColor);
const TURNAROUND_ROUGHNESS = turnaroundTexture(PROCEDURAL_TEXTURES.tarmacRoughness);
const TURNAROUND_TINT = new THREE.Color(VALLEY_ROAD_TONE, VALLEY_ROAD_TONE, VALLEY_ROAD_TONE);
const CYCLIST = COMMUNITY_ROSTER.find((person) => person.role === 'Cyclist')!;
const COURIER = COMMUNITY_ROSTER.find((person) => person.id === 'village-courier')!;
const CREW_SITE_BY_OPERATOR = new Map(FORKLIFT_CREW_SITES.map((site) => [site.operatorId, site]));
/** Built once: these are written into the frame loop's userData. */
const CREW_TASKS = new Map(
  FORKLIFT_CREW_SITES.map((site) => [
    site.operatorId,
    {
      driving: `Driving ${site.tag}`,
      boarding: `Climbing into ${site.tag}`,
      alighting: `Climbing out of ${site.tag}`,
      waiting: `Waiting for ${site.tag}`,
    },
  ])
);

/**
 * Where a forklift operator is when they are not simply following their
 * routine: in the cab (carried there by the forklift, which also writes the
 * root after it moves, so the body never trails the vehicle by a frame), or
 * standing beside it at the stand or a handover spot. Returns whether the pose
 * was replaced. Working if an operator is only ever on foot on their own strip,
 * at the stand, at a handover spot, or seated in their own forklift's cab.
 */
const boardingWalk = { x: 0, z: 0, rotation: 0 };
function applyForkliftCrewPose(
  site: ForkliftCrewSite,
  state: ForkliftCrewState | null,
  vehicle: { x: number; y: number; z: number; heading: number } | null,
  pose: ReturnType<typeof createCommunityPose>,
  cabSeat: NonNullable<ReturnType<typeof createCommunityPose>['seat']>
): boolean {
  if (!state || state.phase === 'off') return false;
  pose.visible = true;
  if (isOperatorInCab(state) && vehicle) {
    const tier = useGraphicsStore.getState().graphics.quality === 'low' ? 'compact' : 'authored';
    operatorSeatPosition(vehicle, tier, pose.position);
    pose.rotation = vehicle.heading;
    pose.activity = 'working';
    pose.task = CREW_TASKS.get(site.operatorId)!.driving;
    pose.seated = true;
    cabSeat.amount = 1;
    cabSeat.support = 1;
    cabSeat.position = pose.position;
    cabSeat.rotation = vehicle.heading;
    pose.seat = cabSeat;
    return true;
  }
  const tasks = CREW_TASKS.get(site.operatorId)!;
  pose.seated = false;
  pose.seat = undefined;
  // Walking back to a forklift that stopped a little way along from them.
  if (sampleOperatorBoardingWalk(state, boardingWalk)) {
    pose.position[0] = boardingWalk.x;
    pose.position[1] = 0;
    pose.position[2] = boardingWalk.z;
    pose.rotation = boardingWalk.rotation;
    pose.activity = 'walking';
    pose.task = tasks.boarding;
    return true;
  }
  const stand = operatorStandPose(site, state);
  pose.position[0] = stand.x;
  pose.position[1] = 0;
  pose.position[2] = stand.z;
  pose.rotation = stand.rotation;
  pose.activity = 'idle';
  pose.task =
    state.phase === 'boarding'
      ? tasks.boarding
      : state.phase === 'alighting'
        ? tasks.alighting
        : tasks.waiting;
  return true;
}

/** Convert after the actor's real eased heading, not the route's target yaw.
 * Working if fully supported feet survive the existing incoming half-turn.
 */
function updateSeatCue(
  motion: WorkerMotionState,
  pose: ReturnType<typeof createCommunityPose>,
  yaw: number
) {
  if (pose.aboard && pose.coachStep && pose.coachStep >= 0.54) {
    const cue = motion.seat ?? (motion.seat = { amount: 0, support: 0, x: 0, z: 0, yaw: 0 });
    cue.amount = THREE.MathUtils.smoothstep(pose.coachStep, 0.65, 1);
    cue.support = THREE.MathUtils.smoothstep(pose.coachStep, 0.54, 0.65);
    cue.x = cue.yaw = 0;
    cue.z = -0.45 * (1 - cue.amount);
    cue.coach = true;
    cue.side = pose.coachSide;
    cue.bellReach = pose.bellReach;
    cue.lapel = pose.lapel;
    return;
  }
  if (!pose.seat) {
    motion.seat = undefined;
    return;
  }
  const cue = motion.seat ?? (motion.seat = { amount: 0, support: 0, x: 0, z: 0, yaw: 0 });
  const dx = pose.seat.position[0] - pose.position[0],
    dz = pose.seat.position[2] - pose.position[2];
  cue.coach = false;
  cue.side = cue.bellReach = cue.lapel = undefined;
  cue.amount = pose.seat.amount;
  cue.support = pose.seat.support;
  cue.x = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  cue.z = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  cue.yaw = Math.atan2(Math.sin(pose.seat.rotation - yaw), Math.cos(pose.seat.rotation - yaw));
}

function AgreementLabel({ personId }: { personId: string }) {
  const t = useT(communityLifeMessages);
  const label = useWorkplaceStore((s) => communityAgreementCue(personId, s.workplace)?.label);
  const emergency = useGameSimulationStore((s) => s.emergencyActive || s.emergencyDrillMode);
  if (!label) return null;
  return (
    <Billboard position={[0, 2.15, 0]}>
      <SceneText
        fontSize={0.18}
        maxWidth={4.5}
        textAlign="center"
        anchorX="center"
        anchorY="bottom"
        color="#f4edda"
        outlineWidth={0.025}
        outlineColor="#172c32"
      >
        {emergency ? t('siteSafetyStop') : label}
      </SceneText>
    </Billboard>
  );
}

/** Initial presentation and admitted frames read the same domain truth.
 * Working if an unstocked shop or rain hold cannot briefly render as work.
 */
function readCommunityOperations(out: CommunityOperationsSnapshot) {
  const campaign = useOperationsCampaignStore.getState();
  out.machines = useProductionStore.getState().machines;
  out.workOrders = useBreakdownStore.getState().workOrders;
  const flow = useMaterialFlowStore.getState();
  out.batches = flow.productionBatches;
  // Memoised on the flow state, so this per-frame read walks it once per tick.
  out.recalledStockKg = getRecalledStock(flow).kg;
  out.bakeryStocked = hasCommunityBakerySupply(campaign.orders, campaign.elapsedMinutes);
  out.weather = useGameSimulationStore.getState().weather;
}

/** One schedule update feeds bodies, vehicles and the props they use. It never
 * changes production inventory or reintroduces the retired worker-voice system.
 * Working if pausing freezes movement, bodies keep their pose, and unload props
 * never imply a grocer delivery without a real order.
 */
function resolveShownHour(
  person: (typeof COMMUNITY_ROSTER)[number],
  hour: number,
  reducedMotion: boolean
): number {
  return reducedMotion ? communityStillHour(person, hour) : hour;
}

// Mounted after the workers: CommunityLife positions the roots at -1, then
// the animation mixers pose the boots before this priority-zero callback.
function WorkerContacts({
  roots,
  residents,
}: {
  roots: RefObject<Array<THREE.Group | null>>;
  residents: readonly { motion: WorkerMotionState }[];
}) {
  const draw = useRef<THREE.Mesh>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  const batch = useMemo(() => workerContacts(residents.length), [residents.length]);
  useEffect(() => () => batch.geometry.dispose(), [batch]);
  useFrame(({ camera }) => {
    if (!draw.current) return;
    const { graphics: g } = useGraphicsStore.getState();
    if (
      g.perfDebug.disableCommunityLife ||
      g.perfDebug.disableDepthPolish ||
      g.perfDebug.disableAmbientOcclusion
    ) {
      draw.current.visible = false;
      return;
    }
    const strength = isPostProcessingActive(g) && g.enableAmbientOcclusion ? 0.63 : 1;
    draw.current.visible =
      batch.update(
        roots.current,
        residents,
        camera.parent ? camera.getWorldPosition(eye) : camera.position,
        getTerrainGridSegments(g.quality),
        strength
      ) > 0;
  });
  return (
    <mesh
      ref={draw}
      name="worker-footfalls"
      geometry={batch.geometry}
      material={tyreShade}
      frustumCulled={false}
      raycast={noContactHit}
      renderOrder={RENDER_ORDER.floorDeposits}
      dispose={null}
    />
  );
}
const noContactHit = () => {};

export function CommunityLife() {
  const reducedMotion = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const roots = useRef<Array<THREE.Group | null>>([]);
  const labels = useRef<Array<THREE.Group | null>>([]);
  const personnel = useRef<THREE.Group>(null);
  /** Each root's x, y, z, yaw, scale and visibility as last placed (poseHold.ts). */
  const lastRoots = useRef<Array<Float64Array | undefined>>([]);
  const bakeryStocked = useOperationsCampaignStore((s) =>
    hasCommunityBakerySupply(s.orders, s.elapsedMinutes)
  );
  const initialHour = useRef(
    useGameSimulationStore.getState().gameDay * 24 + useGameSimulationStore.getState().gameTime
  ).current;
  const safetySettle = useRef({ emergency: false, left: 0 });
  const clocks = useRef({
    world: initialHour,
    presentation: initialHour,
    people: initialHour,
    bus: initialHour,
  });
  const operations = useRef<CommunityOperationsSnapshot>({
    machines: [],
    workOrders: [],
    batches: [],
    bakeryStocked: false,
  }).current;
  const residents = useMemo(() => {
    readCommunityOperations(operations);
    const game = useGameSimulationStore.getState();
    const emergency = game.emergencyActive || game.emergencyDrillMode;
    const workplace = useWorkplaceStore.getState().workplace;
    return COMMUNITY_ROSTER.map((person, i) => {
      const pose = sampleCommunityPerson(person, initialHour, createCommunityPose());
      const response = communityWorkResponse(person, pose, operations);
      const agreement = communityAgreementCue(person.id, workplace);
      placeCommunityAgreement(agreement, pose);
      communityAgreementResponse(agreement, pose, response);
      const activity = emergency && !pose.seated ? 'idle' : response.activity;
      const gaitScale = game.gameSpeed > 0 ? game.gameSpeed / STANDARD_GAME_SPEED : 1;
      const motion: WorkerMotionState = {
        activity,
        briefing: !emergency && agreement?.state === 'briefing',
        gaitScale,
        groundSpeed:
          !emergency && pose.activity === 'walking' ? COMMUNITY_WALK_SPEED_MPS * gaitScale : 0,
        seated: pose.seated,
        enabled: false,
        phase: i * 1.731,
        workVariant: pose.task === COMMUNITY_BAKERY_SERVING_TASK ? 'serve' : undefined,
      };
      updateSeatCue(motion, pose, pose.rotation);
      // A wheelchair or a long cane, and the cues that pose the body for it.
      const aid = createMobilityState(person.mobility);
      if (aid)
        advanceMobility(aid, motion, pose.position[0], pose.position[2], {
          delta: 0,
          moving: false,
          working: pose.activity === 'working',
          seated: pose.seated && person.mobility !== 'wheelchair',
          cut: true,
        });
      const crewSite = CREW_SITE_BY_OPERATOR.get(person.id);
      if (crewSite) {
        const live = forkliftCrewLive(crewSite.forkliftId);
        live.state ??= initialForkliftCrewState(person, initialHour);
      }
      const crewLiveEntry = crewSite ? forkliftCrewLive(crewSite.forkliftId) : null;
      return {
        person,
        crewSite,
        cabSeat: { amount: 1, support: 1, position: [0, 0, 0] as Vec3Tuple, rotation: 0 },
        driveCue: createForkliftDriveCue(),
        // Reused every frame. The handover is scratch the forklift rewrites, so
        // it is copied on the one frame it is kept.
        crewInputs: {
          parkedAt: null as ForkliftParkedAt,
          playerDriving: false,
          handover: (): ForkliftCrewHandover | null =>
            crewLiveEntry?.handover ? { ...crewLiveEntry.handover } : null,
        },
        hour: initialHour,
        pose,
        motion,
        response,
        // R3F retains this object. React must not replace frame-resolved duties
        // with a new object containing the unguarded scheduled task.
        userData: {
          communityId: person.id,
          activity,
          task: emergency ? 'Holding safely for the site safety stop' : response.task,
        },
        rain: rainKit(person.id),
        greeting: createCommunityGreeting(),
        appearance: getWorkerAppearance(person.role, COLOURS[i % COLOURS.length], person.id),
        aid,
        /** Alarms also reach this person as light and vibration (agreedAdjustments). */
        pager: hasAgreedAdjustment(person.id, 'visual-alerts'),
      };
    });
  }, [initialHour, operations]);
  const bus = useRef(sampleCommunityBus(initialHour)).current;
  const chairRoot = useRef<THREE.Group>(null);
  const chair = useWheelchairMode((s) => s.enabled);
  const playerAid = useMemo(() => createMobilityState('wheelchair')!, []);
  const saloon = useRef<THREE.Group>(null);
  const driver = useMemo(
    () => ({
      appearance: getWorkerAppearance('Passenger', '#163d4d', 'route-42-driver'),
      motion: {
        activity: 'break' as const,
        groundSpeed: 0,
        seated: true,
        phase: 3.63,
        saloonHidden: false,
        enabled: false,
        drive: createCoachDrive(),
      },
    }),
    []
  );
  const passengers = useMemo(
    () =>
      [-1, 1].map((side) => ({
        side,
        appearance: getWorkerAppearance(
          'Passenger',
          side > 0 ? '#a75637' : '#41767a',
          side > 0 ? 'meadow-post' : 'meadow-traveller'
        ),
        motion: {
          activity: 'break' as const,
          groundSpeed: 0,
          seated: true,
          enabled: false,
          phase: side > 0 ? COACH_PHASE.post : COACH_PHASE.reader,
          animationInterval: 1 / 30,
          saloonHidden: false,
          passenger: {
            side,
            bend: 0,
            brake: 0,
            door: 0,
            sails: 0,
            crossing: 0,
            arrival: 0,
            bell: false,
          },
        },
      })),
    []
  );
  const rideHistory = useRef({
    yaw: 0,
    x: 0,
    z: 0,
    speed: 0,
    visible: false,
    open: false,
    inside: false,
    doorAge: 4,
  });
  const bicycle = useRef(sampleCommunityCyclist(initialHour)).current;
  const delivery = sampleCommunityDelivery(initialHour);
  const cart = useRef({
    visible: delivery.cartVisible,
    position: [delivery.cartX, 0, delivery.cartZ] as [number, number, number],
    rotation: delivery.rotation,
    loaded: delivery.loaded,
  }).current;

  useEffect(
    () =>
      registerReplayParticipant('personnel', {
        capture: () => ({
          clocks: { ...clocks.current },
          residents: residents.map(({ hour, pose, motion, response }) => ({
            hour,
            pose,
            motion,
            response,
          })),
          bus: route42.active ? sampleCommunityBus(clocks.current.bus) : bus,
          bicycle,
          cart,
        }),
        restore: (saved) => {
          route42.reset();
          // Saves from before a clock existed lack it; a missing clock would turn
          // NaN on the next frame and make every later save fail. Working if an
          // older record restores with each absent clock on the saved world hour.
          const savedClocks: Partial<Record<keyof typeof clocks.current, unknown>> =
            saved.clocks ?? {};
          const finite = (value: unknown, fallback: number) =>
            typeof value === 'number' && Number.isFinite(value) ? value : fallback;
          const world = finite(savedClocks.world, clocks.current.world);
          clocks.current = {
            world,
            presentation: finite(savedClocks.presentation, world),
            people: finite(savedClocks.people, world),
            bus: finite(savedClocks.bus, world),
          };
          saved.residents.forEach((actor, index) => {
            const resident = residents[index];
            if (!resident) return;
            resident.hour = actor.hour;
            resident.pose.inspectionTrip = undefined;
            resident.pose.seat = undefined;
            resident.motion.seat = undefined;
            Object.assign(resident.pose, actor.pose);
            resident.motion.attentionYaw = actor.motion.attentionYaw ?? 0;
            resident.motion.encounterId = actor.motion.encounterId ?? null;
            resident.motion.encounterPitch = actor.motion.encounterPitch ?? 0;
            resident.motion.walkingAside = actor.motion.walkingAside;
            resident.motion.briefing = actor.motion.briefing ?? false;
            Object.assign(resident.motion, actor.motion);
            Object.assign(resident.response, actor.response);
          });
          // A crew follows its operator's hour unless a saved crew says otherwise
          // (the optional 'forklift-crew' participant, restored after this one).
          for (const resident of residents)
            if (resident.crewSite)
              forkliftCrewLive(resident.crewSite.forkliftId).state = initialForkliftCrewState(
                resident.person,
                resident.hour
              );
          Object.assign(bus, saved.bus);
          Object.assign(bicycle, saved.bicycle);
          Object.assign(cart, saved.cart);
        },
      }),
    [residents, bus, bicycle, cart]
  );

  // Optional. The personnel restore (always present, and restored first)
  // re-derives every crew from its operator's restored hour; this then puts
  // back the saved crew where the save has one.
  useEffect(
    () =>
      registerReplayParticipant('forklift-crew', {
        capture: () =>
          Object.fromEntries(
            FORKLIFT_CREW_SITES.map((site) => [
              site.forkliftId,
              forkliftCrewLive(site.forkliftId).state,
            ])
          ),
        restore: (saved: Record<string, ForkliftCrewState | null>) => {
          for (const resident of residents) {
            if (!resident.crewSite) continue;
            const live = forkliftCrewLive(resident.crewSite.forkliftId);
            live.state =
              saved?.[resident.crewSite.forkliftId] ??
              initialForkliftCrewState(resident.person, resident.hour);
          }
        },
      }),
    [residents]
  );

  // No mounted bus holds no truck (southRoadTraffic).
  useEffect(() => {
    routeAvailable(enabled);
    return () => {
      routeAvailable(false);
      publishBusRoadUse('none');
    };
  }, [enabled]);
  // Nobody stays held past this component (poseHold.ts).
  useEffect(() => () => residents.forEach((actor) => releaseHeldPose(actor.motion)), [residents]);
  // Without this, three's `force` from the scene would still multiply every
  // held matrix each frame (poseHold.ts shieldHeldChildren).
  useLayoutEffect(() => {
    const group = personnel.current;
    return group ? shieldHeldChildren(group) : undefined;
  }, []);

  const shippingTruckRef = useRef<THREE.Object3D | null>(null);
  const shippingTruckLookupRef = useRef(0);

  useFrame(({ scene, camera, clock }, delta) => {
    if (!enabled) {
      for (let i = 0; i < residents.length; i++) {
        residents[i].motion.enabled = false;
      }
      // The bus is hidden with the rest, so no truck waits for it.
      publishBusRoadUse('none');
      return;
    }
    const game = useGameSimulationStore.getState();
    const worldHour = game.gameDay * 24 + game.gameTime;
    const elapsed = worldHour - clocks.current.world;
    const jump = elapsed < 0 || Math.abs(elapsed) > 0.5;
    const emergency = game.emergencyActive || game.emergencyDrillMode;
    const held = emergency || !game.isTabVisible;
    const moving = !held && game.gameSpeed > 0;
    const gaitScale = moving ? game.gameSpeed / STANDARD_GAME_SPEED : 1;
    // A safety stop holds everyone where they stand, but the bodies keep animating
    // for a moment so a walking stride damps into the stance instead of snapping.
    // Working if a drill start blends walkers to idle and then freezes them.
    const blend = safetySettle.current;
    if (emergency && !blend.emergency) blend.left = SAFETY_SETTLE_SECONDS;
    blend.emergency = emergency;
    blend.left = emergency ? Math.max(0, blend.left - (Number.isFinite(delta) ? delta : 0)) : 0;
    const settling = emergency && game.isTabVisible && blend.left > 0;
    const previousPresentation = clocks.current.presentation;
    clocks.current.presentation = advanceCommunityPresentationClock(
      previousPresentation,
      worldHour,
      elapsed,
      delta,
      game.gameSpeed,
      game.isTabVisible,
      emergency
    );
    const presentedElapsed = held ? 0 : clocks.current.presentation - previousPresentation;
    const reframe = !held && (jump || (!moving && elapsed !== 0));
    const previousPeopleHour = clocks.current.people;
    clocks.current.people = advanceCommunityPeopleClock(
      clocks.current.people,
      clocks.current.presentation,
      presentedElapsed,
      moving,
      held
    );
    if (reframe) clocks.current.bus = worldHour;
    // The bus gives way to the shipping truck on the road they share, by the
    // truck's phase (southRoadTraffic). It used to wait only while the truck
    // stood between z 75 and 260, which let it start its U-turn as a truck
    // pulled away from the dock below z 75.
    if (!shippingTruckRef.current?.parent && shippingTruckLookupRef.current-- <= 0) {
      shippingTruckLookupRef.current = 120;
      shippingTruckRef.current = scene.getObjectByName('shipping-truck') ?? null;
    }
    const truck = shippingTruckRef.current?.parent ? shippingTruckRef.current : null;
    const truckPhase = truck?.visible
      ? (truck.userData.phase as TruckPhase | undefined)
      : undefined;
    const trafficBlocked = truckHoldsBusDeparture(truckPhase);
    const approachBlocked = truckHoldsBusApproach(truckPhase);
    if (reframe || isWorkplaceReplayActive()) route42.reset();
    if (!held && !route42.active)
      clocks.current.bus = advanceCommunityBusClock(
        clocks.current.bus,
        reframe ? 0 : moving ? presentedElapsed : 0,
        trafficBlocked,
        approachBlocked
      );
    if (reframe)
      clocks.current.bus = advanceCommunityBusClock(worldHour, 0, trafficBlocked, approachBlocked);
    clocks.current.world = worldHour;
    Object.assign(bus, sampleCommunityBus(clocks.current.bus));
    route42.step(
      bus,
      moving && !reframe ? presentedElapsed / STANDARD_HOURS_PER_REAL_SECOND : 0,
      trafficBlocked || approachBlocked
    );
    if (route42.active) Object.assign(bus, route42.bus);
    publishBusRoadUse(bus.road);
    if (chairRoot.current) {
      const root = chairRoot.current;
      root.visible = route42.riding;
      if (root.visible) {
        route42.rider(root.position, 0);
        root.rotation.y = route42.heading;
        playerAid.wheelAngle = route42.wheelMetres / WHEELCHAIR.wheelRadius;
        playerAid.wheelTurn = (route42.wheelTurn * WHEELCHAIR.wheelX) / WHEELCHAIR.wheelRadius;
      }
    }
    // Through passengers sit behind the accessible bay, never in the driver's
    // position. Sample lateral load on the same clock as the swept body.
    if (saloon.current) {
      const cabin = saloon.current,
        last = rideHistory.current;
      const dt = presentedElapsed / STANDARD_HOURS_PER_REAL_SECOND;
      const active = bus.visible && !reframe && last.visible && dt > 0;
      const speed = active ? Math.hypot(bus.x - last.x, bus.z - last.z) / dt : last.speed;
      const yaw = bus.rotation - last.yaw;
      const bend = active ? THREE.MathUtils.clamp((Math.sin(yaw) * speed) / (dt * 4), -1, 1) : 0;
      const brake = active ? THREE.MathUtils.clamp((last.speed - speed) / dt, -1, 1) : 0;
      cabin.visible = bus.visible;
      cabin.position.set(bus.x, 0, bus.z);
      cabin.rotation.y = bus.rotation;
      const close = camera.position.distanceToSquared(cabin.position) < 45 * 45;
      const reset = !last.visible || !bus.visible || reframe || reducedMotion || !close;
      const returning =
        route42.phase === 'travel' &&
        route42.stop === 'meadow' &&
        (game.weather === 'clear' || game.weather === 'cloudy') &&
        game.gameTime > 6 &&
        game.gameTime < 19.45;
      noticeDoor(
        last,
        bus.doorProgress,
        route42.riding && route42.transfer >= 0.28,
        reset ? -1 : dt
      );
      const crossing = route42.active
        ? route42.phase === 'board' || route42.phase === 'exit'
          ? Math.sin(Math.PI * route42.transfer)
          : 0
        : bus.doorsOpen && close
          ? shuttleCrossing(clocks.current.bus)
          : 0;
      const bell = bus.visible && !route42.active && scheduledBell(clocks.current.bus);
      for (const { motion, side } of passengers) {
        const cue = motion.passenger;
        cue.bell = bell;
        motion.saloonHidden = !cabin.visible;
        // A held sun or a gap between plant ticks can leave the bus stationary
        // while the game runs. Hands and eyes follow the render clock; only
        // the road cues and steering need a positive transport interval.
        motion.enabled = bus.visible && moving && !reducedMotion && close && delta > 0;
        if (reset) {
          cue.bend = cue.brake = cue.door = cue.sails = cue.crossing = cue.arrival = 0;
        } else if (motion.enabled && dt > 0) {
          // The carrier braces around the satchel; the reader follows the
          // corner a little later. Both ease back more slowly on release.
          const brace = side > 0;
          // A stop request gives the regulars time to gather their things.
          // Also react to the final braking phase on a player journey.
          const arrival = bell
            ? 1
            : route42.riding && route42.phase === 'travel'
              ? THREE.MathUtils.smoothstep(brake, 0.16, 0.72) *
                (1 - THREE.MathUtils.smoothstep(speed, 0.8, 4.2))
              : 0;
          cue.arrival = THREE.MathUtils.damp(cue.arrival, arrival, brace ? 3.1 : 1.83, dt);
          cue.crossing = THREE.MathUtils.damp(cue.crossing, crossing, brace ? 6 : 4, dt);
          cue.bend = THREE.MathUtils.damp(cue.bend, bend, brace ? 5.4 : 3.5, dt);
          cue.brake = THREE.MathUtils.damp(
            cue.brake,
            brake,
            Math.abs(brake) > Math.abs(cue.brake) ? (brace ? 5 : 3.8) : brace ? 3.1 : 2.6,
            dt
          );
          cue.door = THREE.MathUtils.damp(
            cue.door,
            bus.doorProgress * welcomeAboard(last.doorAge, side),
            side > 0 ? 4 : 3,
            dt
          );
          const sails = returning ? passingSails(bus.x, bus.z, bus.rotation, side) : 0;
          cue.sails = THREE.MathUtils.damp(cue.sails, sails, 6, dt);
        }
      }
      driver.motion.saloonHidden = !cabin.visible;
      driver.motion.enabled = passengers[0].motion.enabled && dt > 0;
      const drive = driver.motion.drive;
      if (reset) steerCoach(drive, 0, 0);
      else if (driver.motion.enabled) {
        // Steering follows the turn even at walking speed. Hold the mirror
        // check through the entire boarding cycle, including lift travel.
        const turn = THREE.MathUtils.clamp(Math.sin(yaw) / (dt * 0.72), -1, 1);
        steerCoach(drive, turn, bus.doorProgress, dt);
      }
      last.visible = bus.visible;
      last.speed = active ? speed : dt > 0 ? 0 : last.speed;
      last.yaw = bus.rotation;
      last.x = bus.x;
      last.z = bus.z;
    }
    // Under reduced motion people cut from stop to stop (communityStillHour);
    // the shuttle is a vehicle and keeps driving, like the plant's trucks.
    Object.assign(
      bicycle,
      sampleCommunityCyclist(resolveShownHour(CYCLIST, clocks.current.people, reducedMotion))
    );
    const drop = sampleCommunityDelivery(
      resolveShownHour(COURIER, clocks.current.people, reducedMotion)
    );
    const workplace = useWorkplaceStore.getState().workplace;
    const drivenForkliftId = useForkliftDriveStore.getState().drivenId;
    const graphicsQuality = useGraphicsStore.getState().graphics.quality;
    readCommunityOperations(operations);
    const frameNow = forkliftCrewNow(clock?.elapsedTime);
    for (let i = 0; i < residents.length; i++) {
      const actor = residents[i],
        root = roots.current[i];
      if (!root) continue;
      const oldX = actor.pose.position[0],
        oldZ = actor.pose.position[2];
      const agreement = communityAgreementCue(actor.person.id, workplace);
      // With its forklift not running (switched off, unmounted), an operator
      // simply follows their routine on foot; nothing waits for anything.
      const crewLive =
        actor.crewSite &&
        isForkliftRunning(forkliftCrewLive(actor.crewSite.forkliftId), frameNow, delta * 1000)
          ? forkliftCrewLive(actor.crewSite.forkliftId)
          : null;
      if (actor.crewSite && crewLive) {
        // An operator's hour holds at both ends of the driving spell until the
        // forklift is parked for them (forkliftCrew.ts).
        actor.crewInputs.parkedAt = crewLive.parkedAt;
        actor.crewInputs.playerDriving = drivenForkliftId === actor.crewSite.forkliftId;
        const stepped = advanceForkliftCrew(
          actor.person,
          crewLive.state ?? initialForkliftCrewState(actor.person, actor.hour),
          actor.hour,
          clocks.current.people - previousPeopleHour,
          actor.crewInputs,
          held
        );
        actor.hour = stepped.hour;
        crewLive.state = stepped.state;
        crewLive.heartbeat = frameNow;
      } else
        actor.hour = advanceCommunityAgreementClock(
          actor.hour,
          clocks.current.people - previousPeopleHour,
          agreement
        );
      sampleCommunityPerson(
        actor.person,
        resolveShownHour(
          actor.person,
          actor.person.district === 'bus' || actor.person.shuttle
            ? clocks.current.bus
            : actor.person.district === 'commute' || actor.person.district === 'meadow'
              ? clocks.current.people
              : actor.hour,
          reducedMotion
        ),
        actor.pose
      );
      if (actor.person.id === 'mill-engineer') {
        followInspection(
          actor.person,
          actor.pose,
          operations,
          actor.hour,
          moving ? clocks.current.people - previousPeopleHour : 0,
          reframe || reducedMotion || !!agreement?.placement
        );
      }
      const aboard =
        !route42.active &&
        placeShuttleRider(actor.person, clocks.current.bus, bus, actor.pose, reducedMotion);
      const onGround = !aboard || bus.doorsOpen;
      placeCommunityAgreement(agreement, actor.pose);
      const inCab =
        actor.crewSite && crewLive
          ? applyForkliftCrewPose(
              actor.crewSite,
              crewLive.state,
              crewLive.vehicle,
              actor.pose,
              actor.cabSeat
            ) && actor.pose.seated
          : false;
      const { pose, motion } = actor;
      root.position.set(...pose.position);
      if (aboard || actor.person.shuttle) root.position.y = shuttleFootY(...pose.position, aboard);
      // The authored cab seats its operator a little smaller (forkliftCrew.ts).
      if (actor.crewSite)
        root.scale.setScalar(
          inCab && graphicsQuality !== 'low' ? FORKLIFT_OPERATOR_SCALE.authored : 1
        );
      // Riders and held cart grips share their prop's exact heading. Easing only
      // the body breaks the hand/foot contacts during turns.
      // Working if rider and bicycle transforms agree on every moving frame.
      const coupled =
        aboard ||
        actor.person.role === 'Cyclist' ||
        (actor.person.id === 'village-courier' && !!drop.cartGrip) ||
        (!!crewLive && crewLive.state?.phase !== 'off');
      root.rotation.y = communityRootYaw(root.rotation.y, pose.rotation, delta, {
        moving,
        cut: reframe || reducedMotion,
        coupled,
      });
      if (actor.person.district === 'village' && actor.person.mobility === 'wheelchair')
        placeChairOnTownHallRamp(root);
      root.visible = pose.visible;
      if (actor.rain)
        exposeKit(actor.rain, game.weather === 'rain' || game.weather === 'storm', pose);
      motion.activity = emergency && !pose.seated ? 'idle' : pose.activity;
      motion.seated = pose.seated;
      // In the cab: hands on the wheel, eyes on the way it goes (forkliftCrew.ts).
      motion.drive =
        inCab && crewLive
          ? forkliftDriveCue(
              graphicsQuality === 'low' ? 'compact' : 'authored',
              crewLive.controls,
              actor.driveCue
            )
          : undefined;
      updateSeatCue(motion, pose, root.rotation.y);
      motion.seatFloorOffset = !aboard && actor.person.district === 'bus' ? 0.048 : 0;
      motion.cycling = actor.person.role === 'Cyclist';
      motion.cyclePhase = bicycle.pedalPhase;
      motion.cartGrip = actor.person.id === 'village-courier' ? drop.cartGrip : undefined;
      // Wheels, pushes and the cane's sweep follow the ground actually covered.
      if (actor.aid)
        advanceMobility(actor.aid, motion, pose.position[0], pose.position[2], {
          delta,
          moving: onGround && moving && !jump && !reducedMotion,
          working: pose.activity === 'working',
          seated: pose.seated && actor.person.mobility !== 'wheelchair',
          cut: reframe || jump || reducedMotion,
        });
      // The baker's street stop has no counter: it runs its own serving loop.
      motion.workVariant = pose.task === COMMUNITY_BAKERY_SERVING_TASK ? 'serve' : undefined;
      // A faster pace is a time-lapse of the same walk: the gait stays a walk
      // while its cadence follows the ground covered (WorkerModel.workerGaitRates).
      motion.gaitScale = gaitScale;
      // A body moved by its forklift or placed at a stand is not walking: no
      // stride from the jump between cab and stand.
      const crewStill =
        !!crewLive && crewLive.state?.phase !== 'off' && pose.activity !== 'walking';
      motion.groundSpeed =
        onGround && moving && !jump && !reducedMotion && delta > 0 && !inCab && !crewStill
          ? Math.min(
              4 * gaitScale,
              Math.hypot(pose.position[0] - oldX, pose.position[2] - oldZ) / delta
            )
          : 0;
      if (aboard && pose.coachStep && moving && !jump && !reducedMotion)
        motion.groundSpeed = (pose.coachPace ?? 0) * gaitScale;
      motion.forwardTransfer =
        motion.groundSpeed > 0 && !coupled && !reframe
          ? forwardTransfer(pose.position[0] - oldX, pose.position[2] - oldZ, root.rotation.y)
          : 0;
      // Cosmetic motion is omitted far away. Semantic poses still
      // update in WorkerModel when enabled is false.
      const distanceSquared = camera.position.distanceToSquared(root.position);
      const label = labels.current[i];
      if (label) label.visible = distanceSquared < 50 * 50;
      motion.animationInterval =
        distanceSquared < 18 * 18 ? 1 / 60 : distanceSquared < 50 * 50 ? 1 / 30 : 1 / 15;
      motion.enabled =
        ((moving && presentedElapsed > 0) || settling) &&
        !reducedMotion &&
        pose.visible &&
        distanceSquared < 150 * 150;
      // A person standing still costs no matrix work (poseHold.ts): held only
      // after a frame WorkerModel left alone, with this root where it was then,
      // and never a forklift operator, whose root the forklift places after
      // this. An aid, a pager or the label places itself (SELF_PLACED) and stays
      // live under the held body.
      const last = (lastRoots.current[i] ??= createHeldRootRecord());
      placeHeldPose(motion, root, last, !actor.crewSite);
      const response = communityWorkResponse(actor.person, pose, operations, actor.response);
      communityAgreementResponse(agreement, pose, response);
      const task = emergency ? 'Holding safely for the site safety stop' : response.task;
      if (!emergency) motion.activity = response.activity;
      // A trip shown from its doorway is a person standing there, not mid-stride.
      if (reducedMotion && motion.activity === 'walking') motion.activity = 'idle';
      motion.briefing = !emergency && agreement?.state === 'briefing';
      motion.inspection =
        actor.person.role === 'Engineer' &&
        pose.activity === 'working' &&
        !pose.departingDuty &&
        !emergency &&
        !agreement?.state
          ? inspectionOrder(actor.person, operations)?.phase
          : undefined;
      Object.assign(root.userData, {
        activity: motion.activity,
        task,
        // In their own wheelchair a person is not sitting on a seat: they are
        // moving through the plant, and forklifts give way to them.
        seated: pose.seated && actor.person.mobility !== 'wheelchair',
        aboard,
        mobility: actor.person.mobility ?? null,
        greeting: false,
        groundSpeed: motion.groundSpeed,
        agreementMemberId: agreement?.memberId ?? null,
        agreementState: agreement?.state ?? null,
        agreementPresentation: agreement ? 'representative' : null,
      });
    }
    // Second pass: all recipients now have this frame's pose, not a mixture of frames.
    const card = useWorldCardStore.getState().card;
    const visitor = !held && !jump && card?.kind === 'resident' ? card.personId : null;
    for (let i = 0; i < residents.length; i++) {
      const actor = residents[i],
        root = roots.current[i];
      if (!root) continue;
      // The replay already captures motion.greetingTargetId. Seed hysteresis
      // from that authoritative state, never an uncaptured future recipient.
      // Working if restoring old/null motion discards the stale scratch target.
      actor.greeting.targetId = actor.motion.greetingTargetId ?? null;
      const greeting = sampleCommunityGreeting(actor.person, actor.pose, residents, actor.greeting);
      actor.motion.greetingTargetId = greeting.targetId;
      actor.motion.greetingYaw = greeting.yaw;
      const motion = actor.motion;
      // The route already owns the desired direction. Look into its real turn,
      // relative to the eased root, without sampling a future simulation state.
      // Working if the head acknowledges turns while routes/prop contacts stay exact.
      const routeTurn = actor.pose.rotation - root.rotation.y;
      motion.attentionYaw =
        motion.activity === 'walking' &&
        motion.enabled &&
        !jump &&
        (!motion.seated || motion.mobility === 'wheelchair') &&
        !motion.seat &&
        (!motion.cycling || motion.mobility === 'wheelchair') &&
        !motion.cartGrip
          ? THREE.MathUtils.clamp(Math.atan2(Math.sin(routeTurn), Math.cos(routeTurn)), -0.6, 0.6)
          : communityPassengerAttention(actor.person, actor.pose, bus);
      // Check the step, then look into the saloon. Do not rotate a chair
      // away from its wheel contacts or steer the root with the glance.
      if (actor.pose.aboard && motion.enabled && !emergency && !jump && bus.doorsOpen) {
        motion.attentionYaw = (actor.pose.activity === 'walking' ? 0.29 : -0.21) * bus.doorProgress;
      }
      // The nearest passing colleague can receive a nod, not a work gesture.
      // The priority order keeps the turn, bus, tools and real greetings legible.
      const neighbour =
        motion.enabled &&
        !jump &&
        !emergency &&
        !greeting.targetId &&
        !motion.briefing &&
        !motion.cartGrip &&
        !motion.drive &&
        motion.activity === actor.pose.activity &&
        Math.abs(motion.attentionYaw) < 0.15 &&
        motion.animationInterval !== 1 / 15
          ? motion.seat
            ? teaNeighbour(actor.person, actor.pose, residents)
            : passingNeighbour(actor.person, actor.pose, residents, motion.encounterId)
          : undefined;
      motion.encounterId = neighbour?.person.id ?? null;
      motion.walkingAside = neighbour
        ? walkingAside(actor.person, actor.pose, neighbour)
        : undefined;
      motion.encounterPitch = 0;
      if (neighbour) {
        const dx = neighbour.pose.position[0] - actor.pose.position[0],
          dz = neighbour.pose.position[2] - actor.pose.position[2];
        const yaw = Math.atan2(dx, dz) - root.rotation.y;
        motion.attentionYaw = THREE.MathUtils.clamp(
          Math.atan2(Math.sin(yaw), Math.cos(yaw)),
          -0.58,
          0.58
        );
        motion.encounterPitch = Math.atan2(
          (motion.seated ? 1.22 : 1.63) - (neighbour.pose.seated ? 1.22 : 1.63),
          Math.hypot(dx, dz)
        );
      }
      root.userData.attentionYaw = actor.motion.attentionYaw;
      const addressed =
        visitor === actor.person.id &&
        acknowledgeVisitor(motion, root, actor.appearance.heightScale, camera.position);
      actor.motion.greeting =
        !addressed &&
        !emergency &&
        !actor.motion.briefing &&
        actor.motion.activity === 'idle' &&
        !!greeting.targetId;
      root.userData.greeting = actor.motion.greeting;
      root.userData.greetingTargetId = greeting.targetId;
      if (!emergency && actor.pose.task === 'Greeting a neighbour')
        root.userData.task = greeting.targetId
          ? 'Greeting a passing neighbour'
          : 'A moment outside the shop';
    }
    cart.visible = drop.cartVisible;
    cart.rotation = Math.PI;
    // Handles terminate at the courier's hands, with the cart trailing behind.
    cart.position[0] = drop.cartX;
    cart.position[2] = drop.cartZ;
    cart.loaded = drop.loaded;
  }, -1);

  return (
    <>
      <group
        ref={personnel}
        name="world-personnel"
        visible={enabled}
        userData={{ noStaticBatch: true }}
      >
        {residents.map(
          ({ person, appearance, motion, pose, userData, aid, pager, rain }, index) => (
            <group
              key={person.id}
              name={person.id}
              ref={(node) => {
                roots.current[index] = node;
                const site = CREW_SITE_BY_OPERATOR.get(person.id);
                if (site) forkliftCrewLive(site.forkliftId).operatorRoot = node;
              }}
              position={pose.position}
              rotation={[0, pose.rotation, 0]}
              visible={pose.visible}
              userData={userData}
            >
              <WorkerModel
                appearance={appearance}
                motion={motion}
                rain={rain}
                ridesShuttle={person.district === 'bus' || person.shuttle === true}
              />
              {aid && <MobilityAidProp state={aid} />}
              {pager && <AlertPager />}
              <group
                ref={(node) => {
                  labels.current[index] = node;
                }}
                userData={{ [SELF_PLACED]: true }}
              >
                <AgreementLabel personId={person.id} />
              </group>
            </group>
          )
        )}
      </group>
      <group name="world-community-details" visible={enabled} userData={{ noStaticBatch: true }}>
        <WorkerContacts roots={roots} residents={residents} />
        <CommunityDetails bakeryStocked={bakeryStocked} />
        <MeadowWay />
        <CommunityBus pose={bus} />
        {chair && (
          <group name="route-42-passenger-chair" ref={chairRoot} visible={false}>
            <MobilityAidProp state={playerAid} />
          </group>
        )}
        <group name="route-42-saloon" ref={saloon} visible={false}>
          <CoachCabin cue={passengers[0].motion.passenger} drive={driver.motion.drive}>
            <WorkerModel appearance={driver.appearance} motion={driver.motion} ridesShuttle />
          </CoachCabin>
          {passengers.map(({ side, appearance, motion }) => (
            <group key={side} position={coachSeat(side).origin}>
              <WorkerModel appearance={appearance} motion={motion} ridesShuttle />
            </group>
          ))}
        </group>
        {[millPad, meadowPad].map((pad) => (
          <group
            key={pad.x}
            position={
              pad === millPad ? MILL_BOARDING_MARK : [11.31, EXTERIOR_LAYERS.groundOverlay, pad.z]
            }
            rotation={[0, pad === millPad ? Math.PI : 0, 0]}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[0.9, 1.05]} />
              <meshStandardMaterial
                color="#165597"
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
                polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
              />
            </mesh>
            <SceneText
              surface="painted-ground"
              position={[0, 0.003, 0]}
              rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
              fontSize={0.56}
              color="#fff3cf"
              anchorX="center"
              anchorY="middle"
            >
              42
            </SceneText>
          </group>
        ))}
        <CommunityBicycle pose={bicycle} />
        <DeliveryHandcart pose={cart} />
        {/* Turnaround blends at the same datum as the existing approach road,
            centred on the U-turn it paves (publicRealmLayout BUS_TURNAROUND). */}
        <mesh
          name="village-shuttle-turnaround"
          position={[BUS_TURNAROUND.centre[0], EXTERIOR_LAYERS.ground, BUS_TURNAROUND.centre[1]]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <circleGeometry args={[BUS_TURNAROUND.apronRadius, 48]} />
          <meshStandardMaterial
            color={TURNAROUND_TINT}
            map={TURNAROUND_MAP}
            roughnessMap={TURNAROUND_ROUGHNESS}
            roughness={0.85}
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.exteriorMid.factor}
            polygonOffsetUnits={POLYGON_OFFSET.exteriorMid.units}
          />
        </mesh>
      </group>
    </>
  );
}
