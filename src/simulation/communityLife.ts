import type { Object3D } from 'three';
import type { RuntimeWeather } from '../runtime/runtimeMode';
import type { CustomerOrder } from '../stores/operationsCampaignStore';
import { CAMPAIGN_MASS_EPSILON_KG } from './operationsPlay';
import type { MaintenanceWorkOrder } from '../stores/breakdownStore';
import type { ProductionBatch } from '../stores/materialFlowStore';
import type { MachineData } from '../types';
import {
  COMMUNITY_ACTIVITY_HOURS,
  COMMUNITY_ANCHORS as A,
  COMMUNITY_OPENING_HOURS,
  getCommunityHours,
} from '../constants/communityLayout';
import { SITE_LAYOUT, SOUTH_ROAD_LANES, type Vec3Tuple } from '../constants/siteLayout';
import { BUS_STOP, BUS_PORTAL, BUS_TURNAROUND, LIFT_SILL } from '../constants/publicRealmLayout';
import { SHELTER_STEP, shelterStepMetres } from '../constants/stepFreePaths';
import { MEADOW_ROW, MEADOW_ROW_SOLIDS } from '../constants/meadowWay';
import type { BusRoadUse } from './vehicles/southRoadTraffic';
import { FORKLIFT_CREW_SITES } from '../constants/forkliftCrewLayout';
import type { WorkplaceState } from '../types/workplace';
import { improvementArrangement } from './workplaceImprovement';
import { mondayHolds } from './workplaceCampaign';
import { FACILITY_DOOR_APPROACHES } from '../components/facilities/facilityLayout';
import { translate } from '../i18n';
import { communityAgreementMessages } from './communityLife.messages';
import { STANDARD_GAME_SPEED } from './pace';
import { millCommuters, walkingLegMetres, walkTogether } from './millCommute';
import { CLEAR_WAYS, faultWays } from './faultWays';
import { padSteps, SCALE_WAY, WORK_POSTS, WORK_POSTS_ON } from '../constants/workPosts';
import { BAKER_STAND, BAKER_WAY, LOAF_ON } from '../constants/loafPlaces';
import {
  SAMPLE_FACING,
  SAMPLE_ROUND_ON,
  SAMPLE_SECONDS,
  SAMPLE_STAND,
  SAMPLE_WAY,
} from './sampleRound';
import {
  PACKING_VACUUM_ON,
  VACUUM_AWAY_TASK,
  VACUUM_SPELLS,
  VACUUM_START,
  VACUUM_TASK,
  VACUUM_WAY,
} from '../constants/packingVacuum';
import { hallFloorHeight, hallFootHeight } from './hallFloor';
import { placeOnPlan, walkRoute, type PoseSteps } from './routeWalking';
import { createWalkState } from './footsteps';
import { WALKING } from './walkStyles';
import { courierSecond, createCourierWalk } from './courierWalking';
import { walkInspection, type InspectionTrip } from './inspectionWalking';
import { layPassengerTrips, placePassenger, type PassengerTrips } from './passengerWalking';
import { marketRoster } from './marketDay';
import { DOORS_OPEN, indoorDay, passageOpen, setPassages } from './doorways';
import {
  CART_REACH,
  CART_X,
  courierRound,
  cyclistRound,
  lastStop,
  ROUNDS_ON,
  type CourierRound,
  type CyclistRound,
} from './villageRounds';
import type { MobilityAid } from './agreedAdjustments';
import { QUIET_ROOM_BOOKINGS } from './agreedAdjustments';
import {
  QC_BENCH,
  QC_BREAK_TABLE,
  QUIET_ROOM,
  TOWN_HALL_CHAIR_ROUTE,
  TOWN_HALL_DOOR_LOCAL,
  TOWN_HALL_STEP_FREE_ROUTE,
  townHallToWorld,
} from '../constants/accessibilityLayout';
import { FLOUR_LAB_ON, FLOUR_LAB_TO_TEA, STAFF_TEA_TABLE } from '../constants/flourLab';
import { TEA_ARRIVES, TEA_BREAK_ON, TEA_ROOTS, teaWay } from '../constants/teaBreak';
import { PILLAR_BOX } from '../constants/villageStreets';

export type CommunityActivity = 'working' | 'walking' | 'break' | 'idle';
export interface CommunityStop {
  position: Vec3Tuple;
  rotation: number;
  hours: number;
  activity: CommunityActivity;
  task: string;
  /** What the walker is doing on the way here, when different from the dwell. */
  approachTask?: string;
  seated?: boolean;
}
export interface CommunityPerson {
  id: string;
  role: string;
  district: 'mill' | 'village' | 'bus' | 'commute' | 'meadow';
  /** Route 42 workers share the vehicle clock, including truck holds. */
  shuttle?: boolean;
  phase: number;
  /** A mobility aid the person uses (agreedAdjustments.ts); absent for most people. */
  mobility?: MobilityAid;
  machineId?: string;
  stops: readonly CommunityStop[];
  /** Out of `door` at `open`, back in at `close`. Village days repeat the
   * routine between approaches; a commute has one complete door-to-door run. */
  day?: {
    readonly open: number;
    readonly close: number;
    readonly door: Vec3Tuple;
    readonly approach: readonly Vec3Tuple[];
  };
}
export interface CommunityPose {
  position: [number, number, number];
  rotation: number;
  activity: CommunityActivity;
  task: string;
  seated: boolean;
  visible: boolean;
  /** Distance on the engineer's current out-and-back, retained across holds and replay. */
  inspectionTrip?: InspectionTrip;
  /** Lift and saloon poses are off the street, even with the doors open. */
  aboard?: boolean;
  /** Distance along the front-row transfer, 0 on lift to 1 seated. */
  coachStep?: number;
  coachPace?: number;
  coachSide?: number;
  bellReach?: number;
  lapel?: number;
  /** Cosmetic release only; operational observations still describe the duty. */
  departingDuty?: boolean;
  /** Cosmetic support cue; route positions and dwell times are unchanged. */
  seat?: { amount: number; support: number; position: Vec3Tuple; rotation: number };
  /** C2: where each boot is, in the world (`routeWalking.ts`); absent for a chair user. */
  steps?: PoseSteps;
  /** C2: `rotation` is the body's own heading, turned in steps, not a heading to ease to. */
  ownTurn?: boolean;
}

/** The west relief and the colleague who caught up. The catch-up point is
 * staggered, so the first look is answered about half a second later. */
export function walkingAside(
  person: CommunityPerson,
  pose: CommunityPose,
  other: { person: CommunityPerson; pose: CommunityPose }
): 'tell' | 'reply' | undefined {
  const tell = person.id === 'mill-west-round' && other.person.id === 'mill-west-relief';
  if (!tell && !(person.id === 'mill-west-relief' && other.person.id === 'mill-west-round')) return;
  const p = other.pose;
  if (
    !pose.visible ||
    !p.visible ||
    pose.aboard ||
    p.aboard ||
    pose.seated ||
    p.seated ||
    pose.seat ||
    p.seat
  )
    return;
  const dx = p.position[0] - pose.position[0],
    dz = Math.abs(p.position[2] - pose.position[2]);
  if (
    pose.task === 'Heading home' &&
    p.task === pose.task &&
    pose.activity === 'walking' &&
    p.activity === 'walking' &&
    dz > 1 &&
    dz < 1.4 &&
    Math.abs(dx) < 0.45 &&
    Math.sin(pose.rotation) < -0.99 &&
    Math.sin(p.rotation) < -0.99 &&
    Math.max(pose.position[0], p.position[0]) < SITE_LAYOUT.perimeter.minX - (dx < 0 ? 0.4 : 1.04)
  )
    return tell ? 'tell' : 'reply';
}

/** A passing glance, distinct from the shopkeeper's full wave. Use the
 * completed placement pass, never the camera. Only acknowledge faces that
 * could see one another and at the same street or hall level. */
export function passingNeighbour(
  person: CommunityPerson,
  pose: CommunityPose,
  actors: readonly { person: CommunityPerson; pose: CommunityPose }[],
  previous?: string | null
) {
  if (
    !pose.visible ||
    pose.aboard ||
    (pose.activity !== 'walking' && pose.activity !== 'idle') ||
    person.role === 'Cyclist' ||
    pose.seat ||
    (pose.seated && person.mobility !== 'wheelchair')
  )
    return;
  let best: (typeof actors)[number] | undefined;
  let nearest = Infinity;
  const sin = Math.sin(pose.rotation),
    cos = Math.cos(pose.rotation);
  for (const other of actors) {
    const p = other.pose;
    if (
      person === other.person ||
      !p.visible ||
      p.aboard ||
      p.seat ||
      p.activity === 'working' ||
      other.person.role === 'Cyclist' ||
      (p.seated && other.person.mobility !== 'wheelchair')
    )
      continue;
    const dx = p.position[0] - pose.position[0],
      dz = p.position[2] - pose.position[2];
    const distance = dx * dx + dz * dz;
    const retained = other.person.id === previous;
    if (
      distance < 0.49 ||
      distance > (retained ? 12.25 : 9) ||
      Math.abs(p.position[1] - pose.position[1]) > 0.18
    )
      continue;
    const beside = walkingAside(person, pose, other);
    if (
      !beside &&
      (dx * sin + dz * cos < Math.sqrt(distance) * (retained ? 0.25 : 0.42) ||
        dx * Math.sin(p.rotation) + dz * Math.cos(p.rotation) > -0.25)
    )
      continue;
    const rank = retained ? distance * 0.6 : distance;
    if (rank < nearest) {
      best = other;
      nearest = rank;
    }
  }
  return best;
}

export const createCommunityGreeting = () => ({ targetId: null as string | null, yaw: 0 });

/** On the long benches a neighbour can acknowledge someone settling beside
 * them. The seated guest answers last. Neither looks through a partition
 * into the quiet room or at somebody still walking up the aisle. */
export function teaNeighbour(
  person: CommunityPerson,
  pose: CommunityPose,
  actors: readonly { person: CommunityPerson; pose: CommunityPose }[]
) {
  if (
    person.district !== 'mill' ||
    !pose.visible ||
    pose.task !== 'Tea break' ||
    pose.activity !== 'break' ||
    !pose.seated ||
    !pose.seat ||
    pose.seat.amount < 0.96
  )
    return;
  for (const actor of actors) {
    const p = actor.pose;
    if (
      actor.person !== person &&
      actor.person.district === 'mill' &&
      p.visible &&
      p.seated &&
      p.activity === 'break' &&
      p.task === pose.task &&
      p.seat &&
      p.seat.amount > 0.49 &&
      Math.abs(p.position[0] - pose.position[0]) < 0.1 &&
      Math.abs(p.position[2] - pose.position[2]) < 1.1
    )
      return actor;
  }
}

/** Resolve actual company after every resident has its current pose. No camera
 * impersonation or periodic waves into empty space. Working if only visible,
 * nearby people in the shopkeeper's forward view can receive the authored hello.
 */
export function sampleCommunityGreeting(
  person: CommunityPerson,
  pose: CommunityPose,
  actors: readonly { person: CommunityPerson; pose: CommunityPose }[],
  out: ReturnType<typeof createCommunityGreeting>
) {
  const previousTarget = out.targetId;
  out.targetId = null;
  out.yaw = 0;
  if (
    person.role !== 'Shopkeeper' ||
    !pose.visible ||
    pose.seated ||
    pose.activity !== 'idle' ||
    pose.task !== 'Greeting a neighbour'
  )
    return out;
  let closest = 36,
    heldDistance = Infinity,
    heldYaw = 0;
  for (const actor of actors) {
    if (actor.person.id === person.id || !actor.pose.visible || actor.pose.aboard) continue;
    const dx = actor.pose.position[0] - pose.position[0],
      dz = actor.pose.position[2] - pose.position[2];
    const distance = dx * dx + dz * dz;
    const bearing = Math.atan2(dx, dz) - pose.rotation;
    const yaw = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    if (distance < 0.16 || distance >= 36 || Math.abs(yaw) > 0.9) continue;
    if (actor.person.id === previousTarget) {
      heldDistance = distance;
      heldYaw = yaw;
    }
    if (distance < closest) {
      closest = distance;
      out.targetId = actor.person.id;
      out.yaw = Math.max(-0.3, Math.min(0.3, yaw));
    }
  }
  // A meaningful distance advantage can change the recipient; centimetre
  // jitter cannot repeatedly restart the existing one-shot wave.
  // Working if current eligible company survives a1.2 distance-ratio tie.
  if (previousTarget && heldDistance <= closest * 1.44) {
    out.targetId = previousTarget;
    out.yaw = Math.max(-0.3, Math.min(0.3, heldYaw));
  }
  return out;
}

/** A waiting passenger acknowledges the actual approaching shuttle, with a
 * bounded head turn only. Working if distant/hidden buses, walking/boarding,
 * seats and non-passenger work never receive this cosmetic attention.
 */
export function communityPassengerAttention(
  person: CommunityPerson,
  pose: CommunityPose,
  bus: { x: number; z: number; phase: number; visible: boolean }
) {
  if (
    (!(person.district === 'bus' && person.role === 'Passenger') &&
      !(person.shuttle && pose.task === 'Waiting for Route 42')) ||
    !pose.visible ||
    pose.aboard ||
    (pose.seated && person.mobility !== 'wheelchair') ||
    pose.activity !== 'idle' ||
    !bus.visible ||
    bus.phase >= 1.9
  )
    return 0;
  const dx = bus.x - pose.position[0],
    dz = bus.z - pose.position[2];
  if (Math.hypot(dx, dz) > 22) return 0;
  const angle = Math.atan2(dx, dz) - pose.rotation;
  const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
  return Math.abs(yaw) <= 1.4 ? Math.max(-0.26, Math.min(0.26, yaw)) : 0;
}

/** Describe the mounted service, never predict an arrival from a different clock.
 * Working if a held bus keeps the same notice and the quiet phase between runs
 * is still an operating service rather than a false closed sign.
 */
export function communityBusNotice(
  pose: { serviceOpen?: boolean; doorsOpen?: boolean | number } | null
) {
  if (pose?.serviceOpen === undefined) return 'ROUTE INFORMATION';
  if (!pose.serviceOpen) return 'SERVICE HOURS\n06:00 TO 22:00';
  return pose.doorsOpen ? 'BUS AT THE STOP' : 'BUS ON ROUTE';
}

// The west operator represents coordination; the east operator remains unbound.
export const COMMUNITY_AGREEMENT_MEMBERS: Readonly<Record<string, string>> = {
  'mill-packer': 'packing',
  'mill-quality': 'quality',
  'mill-engineer': 'maintenance',
  'mill-operator-west': 'coordinator',
};
export interface CommunityAgreementCue {
  memberId: string;
  state: 'duty' | 'cover' | 'rest' | 'recovery' | 'briefing';
  label: string;
  task: string;
  offDuty: boolean;
  /**
   * 5.11: where the season puts this person for a moment, over their routine
   * (placeCommunityAgreement): the team gathered at the staff block as an
   * agreement starts, or Quality at the packer with Monday's sample. Absent
   * otherwise. Their own hour runs on meanwhile, so their routine is unchanged.
   */
  placement?: { position: Vec3Tuple; rotation: number; task: string };
}

/** 5.11: game minutes the four mapped people stand together at the staff block once an agreement starts. */
export const AGREEMENT_GATHER_MINUTES = 3;
const STAFF_DOOR: Vec3Tuple = FACILITY_DOOR_APPROACHES.find((a) => a.door === 'staff-room-door')
  ?.outside ?? [0, 0, 0];
/**
 * 5.11: the gathering, on the open hall floor a metre north of the staff
 * room's door (D-057), one place each, 0.9 m apart, facing the door.
 */
export const AGREEMENT_GATHER_SPOTS: Readonly<Record<string, Vec3Tuple>> = Object.fromEntries(
  ['packing', 'quality', 'maintenance', 'coordinator'].map((id, i) => [
    id,
    [STAFF_DOOR[0] + (i - 1.5) * 0.9, 0, STAFF_DOOR[2] + 1] as Vec3Tuple,
  ])
);

/**
 * 5.11: the season's moment for one mapped member now, if any. The gathering:
 * the first AGREEMENT_GATHER_MINUTES of an agreement just activated (from its
 * `activated` receipt), for a member at work in it, not resting, recovering,
 * briefed or covering. Monday: Quality at the packer while its sample holds
 * the line and the inspection runs. Derived from saved state; nothing saved.
 */
function agreementPlacement(
  workplace: WorkplaceState,
  memberId: string,
  state: CommunityAgreementCue['state']
): CommunityAgreementCue['placement'] {
  if (workplace.phase !== 'active' || state !== 'duty') return undefined;
  const c = workplace.campaign;
  if (
    memberId === 'quality' &&
    c?.shift === 1 &&
    c.decision === 'inspect' &&
    mondayHolds(workplace)
  )
    return {
      position: [...A.millInspection.position] as Vec3Tuple,
      rotation: A.millInspection.rotation,
      // A task the world card already words in both languages.
      task: 'Taking a flour sample',
    };
  let activatedAt: number | null = null;
  for (let i = workplace.events.length - 1; i >= 0; i--)
    if (workplace.events[i].kind === 'activated') {
      activatedAt = workplace.events[i].minute;
      break;
    }
  const spot = Object.prototype.hasOwnProperty.call(AGREEMENT_GATHER_SPOTS, memberId)
    ? AGREEMENT_GATHER_SPOTS[memberId]
    : undefined;
  return spot &&
    activatedAt !== null &&
    workplace.minute >= activatedAt &&
    workplace.minute < activatedAt + AGREEMENT_GATHER_MINUTES
    ? { position: [...spot] as Vec3Tuple, rotation: Math.PI, task: 'Reviewing the shift' }
    : undefined;
}

/**
 * 5.11: put a person where the season's moment has them, over their routine
 * pose. A person's own time comes first (D-058): nobody on a break, seated, or
 * away from the floor is moved. Working if the gathering and the Monday
 * position show in a placement test and a break is never interrupted.
 */
export function placeCommunityAgreement(
  cue: CommunityAgreementCue | null,
  pose: CommunityPose
): void {
  const placement = cue?.placement;
  if (!placement || !pose.visible || pose.seated || pose.activity === 'break') return;
  pose.position[0] = placement.position[0];
  pose.position[1] = placement.position[1];
  pose.position[2] = placement.position[2];
  pose.rotation = placement.rotation;
  pose.activity = 'idle';
  pose.task = placement.task;
  pose.departingDuty = undefined;
  pose.seat = undefined;
}

/** Fictional agreement presentation, never evidence of a repair or QC release.
 * Working if only four mapped residents respond to an engaged game agreement,
 * qualified choices remain observational, and review without debt releases them.
 */
export function communityAgreementCue(
  personId: string,
  workplace: WorkplaceState
): CommunityAgreementCue | null {
  if ((!workplace.campaign && !workplace.improvement) || workplace.mode !== 'game') return null;
  const agreementMemberId = Object.prototype.hasOwnProperty.call(
    COMMUNITY_AGREEMENT_MEMBERS,
    personId
  )
    ? COMMUNITY_AGREEMENT_MEMBERS[personId]
    : undefined;
  const member = agreementMemberId
    ? workplace.members.find((m) => m.id === agreementMemberId)
    : undefined;
  if (!member || !['active', 'review'].includes(workplace.phase)) return null;
  const covering =
    workplace.phase === 'active' &&
    workplace.activeCoverMemberId === member.id &&
    member.coverConsent === true &&
    workplace.coverRemainingMinutes > 0 &&
    workplace.coverRemainingMinutes <= 10 &&
    member.eligibleTasks.some((task) => task === 'Packing' || task === 'Pallet checks');
  const recovering = !covering && member.recoveryOwedMinutes > 0;
  if (workplace.phase === 'review' && !recovering) return null;
  const resting = workplace.phase === 'active' && workplace.minute >= 75;
  const briefing =
    workplace.phase === 'active' &&
    workplace.improvement?.funded &&
    !workplace.improvement.stopped &&
    workplace.minute < (improvementArrangement(workplace)?.briefingMinutes ?? 0);
  const state = recovering
    ? 'recovery'
    : resting
      ? 'rest'
      : covering
        ? 'cover'
        : briefing
          ? 'briefing'
          : 'duty';
  const qualifiedTask = member.eligibleTasks.includes(member.chosenTask)
    ? member.chosenTask
    : 'Awaiting a qualified assignment';
  const label =
    state === 'recovery'
      ? 'Protected recovery'
      : state === 'rest'
        ? 'Protected rest'
        : state === 'cover'
          ? 'Voluntary cover'
          : state === 'briefing'
            ? 'Paid handoff briefing'
            : `Agreed: ${qualifiedTask}`;
  // The billboard label resolves in the active language; `task` stays English
  // diagnostic data read by scene inspection.
  const displayTask = member.eligibleTasks.includes(member.chosenTask)
    ? translate(communityAgreementMessages, 'task', { value: member.chosenTask })
    : translate(communityAgreementMessages, 'awaitingAssignment');
  const displayLabel =
    state === 'recovery'
      ? translate(communityAgreementMessages, 'protectedRecovery')
      : state === 'rest'
        ? translate(communityAgreementMessages, 'protectedRest')
        : state === 'cover'
          ? translate(communityAgreementMessages, 'voluntaryCover')
          : state === 'briefing'
            ? translate(communityAgreementMessages, 'paidBriefing')
            : translate(communityAgreementMessages, 'agreed', { task: displayTask });
  const displayRole = translate(communityAgreementMessages, 'role', { value: member.role });
  const placement = agreementPlacement(workplace, member.id, state);
  return {
    ...(placement ? { placement } : {}),
    memberId: member.id,
    state,
    label: `${displayRole}\n${displayLabel}`,
    task:
      state === 'briefing'
        ? 'Attending a paid handoff briefing at the existing safe observation post'
        : state === 'duty'
          ? `Representing the qualified ${qualifiedTask} agreement at a safe observation post`
          : `${label} under the fictional shift agreement`,
    offDuty: state === 'rest' || state === 'recovery',
  };
}

/** Hold the existing safe pose, rather than teleporting to a distant seat.
 * Paid briefings also hold position, without counting as protected rest.
 * Working if rest/briefings stop the route clock, keep seated false in transit, and
 * resumption advances from that same point without changing the work ledger.
 */
export function advanceCommunityAgreementClock(
  hour: number,
  elapsed: number,
  cue: CommunityAgreementCue | null
): number {
  return cue?.offDuty || cue?.state === 'briefing' || !Number.isFinite(elapsed)
    ? hour
    : hour + elapsed;
}

export function communityAgreementResponse(
  cue: CommunityAgreementCue | null,
  pose: CommunityPose,
  response: Pick<CommunityPose, 'activity' | 'task'>
): void {
  if (!cue) return;
  if (cue.state === 'briefing') {
    response.activity = 'idle';
    response.task = cue.task;
  } else if (cue.offDuty) {
    response.activity = 'break';
    response.task = cue.task;
  } else if (pose.activity === 'walking') {
    response.task = `Walking the safe route; ${cue.task}`;
  } else if (pose.activity === 'working' || pose.departingDuty) {
    response.task = cue.task;
  }
}
/** A cosmetic signal of a verified local customer's completed flour order.
 * It never allocates flour or marks an order complete. Working if clocks alone
 * cannot stock the counter, and the signal expires after one campaign day.
 */
export function hasCommunityBakerySupply(orders: readonly CustomerOrder[], elapsedMinutes: number) {
  return (
    Number.isFinite(elapsedMinutes) &&
    orders.some((order) => {
      const completed = order.completedAtMinute;
      return (
        order.customer === "Riverside Bakers' Cooperative" &&
        order.recipe.finishedMaterial === 'flour' &&
        order.status === 'fulfilled' &&
        Number.isFinite(order.requiredKg) &&
        order.requiredKg > 0 &&
        Number.isFinite(order.shippedKg) &&
        order.shippedKg + CAMPAIGN_MASS_EPSILON_KG >= order.requiredKg &&
        order.qualityFailureKg === 0 &&
        order.manifestIds.length > 0 &&
        completed !== null &&
        Number.isFinite(completed) &&
        completed >= 0 &&
        elapsedMinutes >= completed &&
        elapsedMinutes - completed < 1440
      );
    })
  );
}

/** A safety stop wins over art-directed time jumps; paused clock changes may
 * intentionally reframe the world, ordinary paused frames retain their pose.
 */
export function advanceCommunityPeopleClock(
  hour: number,
  worldHour: number,
  elapsed: number,
  moving: boolean,
  emergency: boolean
) {
  if (emergency || !Number.isFinite(worldHour) || !Number.isFinite(elapsed)) return hour;
  if (Math.abs(elapsed) > 0.5 || (!moving && elapsed !== 0)) return worldHour;
  return moving ? hour + elapsed : hour;
}

/** Consume only time already admitted by the simulation, on the authored routes.
 * The cursor is a display anchor, not a second plant clock. Holds rebase its anchor
 * without advancing people; pause preserves an unfinished segment. Working if
 * half-second ticks become continuous motion without extrapolation or catch-up.
 */
export function advanceCommunityPresentationClock(
  hour: number,
  worldHour: number,
  observedElapsed: number,
  deltaSeconds: number,
  speed: number,
  tabVisible: boolean,
  emergency: boolean
) {
  if (!Number.isFinite(worldHour) || !Number.isFinite(observedElapsed)) return hour;
  // A non-finite presentation clock never recovers by stepping; reframe it.
  if (emergency || !tabVisible || !Number.isFinite(hour)) return worldHour;
  // Preserve the existing explicit art-time reframe contract.
  if (
    observedElapsed < 0 ||
    Math.abs(observedElapsed) > 0.5 ||
    (speed <= 0 && observedElapsed !== 0)
  )
    return worldHour;
  if (!Number.isFinite(deltaSeconds) || !Number.isFinite(speed) || deltaSeconds <= 0 || speed <= 0)
    return hour;
  const authorizedGap = Math.max(0, worldHour - hour);
  return hour + Math.min(authorizedGap, (speed * Math.min(deltaSeconds, 0.075)) / 3600);
}

/** A resident body's yaw this frame. Moving bodies ease into the route's heading;
 * a held body (paused, safety stop, hidden tab) keeps whatever heading it had
 * reached; a cut (a clock jump or reframe, or reduced motion) and a coupled prop
 * take the heading exactly. Working if pausing mid-turn never snaps the body. */
export function communityRootYaw(
  current: number,
  target: number,
  delta: number,
  state: { moving: boolean; cut?: boolean; coupled?: boolean }
): number {
  if (state.cut || state.coupled) return target;
  if (!state.moving) return current;
  const turn = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + turn * (1 - Math.exp(-delta * 8));
}

export interface CommunityOperationsSnapshot {
  machines: readonly Pick<MachineData, 'id' | 'status'>[];
  workOrders: readonly Pick<MaintenanceWorkOrder, 'machineId' | 'phase'>[];
  batches: readonly Pick<ProductionBatch, 'packerId' | 'availableKg' | 'disposition'>[];
  /** Recalled-lot material still in the plant (getRecalledStock); absent reads as none. */
  recalledStockKg?: number;
  bakeryStocked: boolean;
  weather?: RuntimeWeather;
}

export function inspectionOrder(person: CommunityPerson, operations: CommunityOperationsSnapshot) {
  // Keep the assigned mill first; a completed order must never mask a live one.
  return (
    operations.workOrders.find(
      (order) => order.machineId === person.machineId && order.phase !== 'returned_to_service'
    ) ??
    (person.role === 'Engineer'
      ? operations.workOrders.find((order) => order.phase !== 'returned_to_service')
      : undefined)
  );
}

// Separate the inspection from the repair. Follow the roller fronts and
// the gap west of 102 to the sifter sightline or the packing aisle. Outside
// silos retain the remote inspection post; never walk through the shell.
// ART A21: this table goes when A21 is on for good (ENGINEER_WAYS takes its place).
const inspectionRoutes = new Map<string, { points: number[][]; length: number }>();
for (const bank of [
  SITE_LAYOUT.machines.rollerMills,
  SITE_LAYOUT.machines.sifters,
  SITE_LAYOUT.machines.packers,
]) {
  for (const {
    id,
    position: [x, , z],
  } of bank) {
    if (id === 'rm-102') continue;
    const points = [
      [-10, 34.05],
      [-10, 32.9],
    ];
    if (bank === SITE_LAYOUT.machines.rollerMills) points.push([x + 1.6, 32.9], [x + 1.6, 34.05]);
    else {
      const aisle = bank === SITE_LAYOUT.machines.sifters ? z + 6.4 : z + 3.5;
      points.push([-16, 32.9], [-16, aisle], [x, aisle]);
    }
    let length = 0;
    for (let i = 1; i < points.length; i++)
      length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    inspectionRoutes.set(id, { points, length });
  }
}

/** C2: the same rounds, with the way each is looked at. */
const plainRounds = new Map<string, { points: number[][]; length: number; turn: number }>();
function plainInspectionRoute(id: string) {
  const path = inspectionRoutes.get(id);
  if (path && !plainRounds.has(id))
    plainRounds.set(id, { ...path, turn: id.startsWith('rm-') ? Math.atan2(-1.6, -4.05) : PI });
  return plainRounds.get(id);
}

/** Another round to follow in place of the open work order's (B5, `troubleVisit.ts`). */
export interface InspectionVisit {
  readonly target: string | undefined;
  route(
    id: string
  ): { readonly points: number[][]; readonly length: number; readonly turn: number } | undefined;
  /** The floor under a walker, m. */
  floor(x: number, z: number): number;
  /** C2: the floor under one boot, m; the hall's own when left out. */
  foot?(x: number, z: number): number;
}
/** The engineer's own ways to a fault, clear of everything on the floor (`faultWays.ts`). */
// ART C1: the stand on the floor behind the pad (z 34.05) goes when C1 is on for good.
const ENGINEER_WAYS = CLEAR_WAYS
  ? faultWays([-10, WORK_POSTS_ON ? WORK_POSTS.engineer.stand[2] : 34.05])
  : null;
const ENGINEER_VISIT: { -readonly [K in keyof InspectionVisit]: InspectionVisit[K] } | null =
  ENGINEER_WAYS && {
    target: undefined,
    route: (id) => ENGINEER_WAYS.get(id),
    floor: hallFloorHeight,
  };

export function followInspection(
  person: CommunityPerson,
  pose: CommunityPose,
  operations: CommunityOperationsSnapshot,
  hour: number,
  elapsedHours: number,
  cut = false,
  visit?: InspectionVisit | null
) {
  if (person.id !== 'mill-engineer' && !visit) return;
  if (!visit && ENGINEER_VISIT) {
    ENGINEER_VISIT.target = inspectionOrder(person, operations)?.machineId;
    visit = ENGINEER_VISIT;
  }
  if (cut || pose.activity !== 'working' || pose.departingDuty) {
    pose.inspectionTrip = undefined;
    return;
  }
  const step = Math.max(0, elapsedHours) / WALK_HOURS_PER_METRE;
  const target = visit ? visit.target : inspectionOrder(person, operations)?.machineId;
  const period = MILL_ROUTINE_HOURS;
  const into = (((hour + person.phase) % period) + period) % period;
  if (WALKING.value > 0) {
    walkInspection(person, pose, {
      target,
      available: (person.stops[0].hours - into) / STANDARD_HOURS_PER_REAL_SECOND - 5,
      elapsed: Math.max(0, elapsedHours) / STANDARD_HOURS_PER_REAL_SECOND,
      route: visit ? (id) => visit.route(id) : plainInspectionRoute,
      floor: visit ? visit.floor : undefined,
      foot: visit ? (visit.foot ?? hallFootHeight) : undefined,
    });
    return;
  }
  // ART C2: the rest of this goes when C2 is on for good.
  // Back at the post before the normal four-second release-of-duty turn.
  const available = (person.stops[0].hours - into - standardSeconds(5)) / WALK_HOURS_PER_METRE;
  if (!pose.inspectionTrip && target && step > 0) {
    const path = visit ? visit.route(target) : inspectionRoutes.get(target);
    if (path && available > 2 * path.length) pose.inspectionTrip = { id: target, metres: 0 };
  }
  const trip = pose.inspectionTrip;
  if (!trip) return;
  const own = visit?.route(trip.id);
  const path = visit ? own : inspectionRoutes.get(trip.id);
  if (!path) {
    pose.inspectionTrip = undefined;
    return;
  }
  const outbound = trip.id === target && available >= path.length;
  trip.metres = Math.min(path.length, trip.metres + (outbound ? step : -step));
  if (trip.metres <= 0) {
    pose.inspectionTrip = undefined;
    return;
  }
  let distance = trip.metres;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1],
      b = path.points[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (distance > length && i < path.points.length - 1) {
      distance -= length;
      continue;
    }
    pose.position[0] = a[0] + (dx * distance) / length;
    pose.position[2] = a[1] + (dz * distance) / length;
    if (visit) pose.position[1] = visit.floor(pose.position[0], pose.position[2]);
    if (trip.metres === path.length && outbound) {
      pose.rotation = own ? own.turn : trip.id.startsWith('rm-') ? Math.atan2(-1.6, -4.05) : PI;
    } else {
      pose.activity = 'walking';
      pose.task = 'Walking between duties';
      pose.rotation = outbound ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    }
    break;
  }
}

const MAINTENANCE_TASKS: Record<MaintenanceWorkOrder['phase'], string> = {
  diagnosed: 'Reviewing the diagnosed fault from the safe inspection post',
  awaiting_parts: 'Waiting for maintenance parts',
  repairing: 'Monitoring maintenance work from the safe inspection post',
  verification: 'Reviewing post-repair verification',
  ready_to_restart: 'Waiting for the authorized line restart',
  restart_requested: 'Monitoring the requested line restart',
  returned_to_service: 'Checking the restored line',
};

const sampleStock = (batch: CommunityOperationsSnapshot['batches'][number]) =>
  Number.isFinite(batch.availableKg) && batch.availableKg > 0;

/** Responses are observations at authored safe posts, never physical repairs.
 * Working if open work orders and held batches alter work cues without stealing
 * tea breaks, changing pedestrian routes or consuming production inventory.
 * Wet weather pauses the existing gardener's work pose at the current post.
 */
export function communityWorkResponse(
  person: CommunityPerson,
  pose: CommunityPose,
  operations: CommunityOperationsSnapshot,
  out: Pick<CommunityPose, 'activity' | 'task'> = { activity: pose.activity, task: pose.task }
): Pick<CommunityPose, 'activity' | 'task'> {
  resolveCommunityWorkResponse(person, pose, operations, out);
  // Release changes animation only, never the observation's operational meaning.
  // Working if recalls/agreements retain their text while hands stay released.
  if (pose.departingDuty) out.activity = 'idle';
  return out;
}

function resolveCommunityWorkResponse(
  person: CommunityPerson,
  pose: CommunityPose,
  operations: CommunityOperationsSnapshot,
  out: Pick<CommunityPose, 'activity' | 'task'>
) {
  out.activity = pose.activity;
  out.task = pose.task;
  if (pose.activity !== 'working' && !pose.departingDuty) return out;
  if (
    person.role === 'Gardener' &&
    (operations.weather === 'rain' || operations.weather === 'storm')
  ) {
    out.activity = 'idle';
    out.task =
      operations.weather === 'rain'
        ? 'Pausing garden work in the rain'
        : 'Pausing garden work during the storm';
    return out;
  }
  if (person.role === 'Baker' && !operations.bakeryStocked) {
    out.activity = 'idle';
    out.task = 'Waiting for the cooperative flour order';
    return out;
  }
  // Recalled product is written off as it is recalled or packed, so a recall
  // is still being dealt with while its lot's material remains in the plant.
  if (
    person.role === 'Quality' &&
    ((operations.recalledStockKg ?? 0) > 0 ||
      operations.batches.some((batch) => sampleStock(batch) && batch.disposition === 'recalled'))
  ) {
    out.task = 'Reviewing recalled stock from the quality inspection post';
    return out;
  }
  if (
    person.role === 'Quality' &&
    operations.batches.some((batch) => sampleStock(batch) && batch.disposition === 'hold')
  ) {
    out.task = 'Reviewing flour held for quality investigation';
    return out;
  }
  const workOrder = inspectionOrder(person, operations);
  if (workOrder) {
    out.activity =
      workOrder.phase === 'awaiting_parts' ||
      workOrder.phase === 'ready_to_restart' ||
      workOrder.phase === 'restart_requested'
        ? 'idle'
        : 'working';
    out.task = Object.prototype.hasOwnProperty.call(MAINTENANCE_TASKS, workOrder.phase)
      ? MAINTENANCE_TASKS[workOrder.phase]
      : out.task;
    return out;
  }
  const machine = operations.machines.find((candidate) => candidate.id === person.machineId);
  if (machine?.status === 'critical' || machine?.status === 'warning')
    out.task = 'Inspecting a reported equipment fault';
  else if (
    person.role === 'Quality' &&
    !operations.batches.some((batch) => sampleStock(batch) && batch.disposition === 'released')
  ) {
    out.activity = 'idle';
    out.task = 'Waiting for a production batch to sample';
  } else if (machine?.status === 'idle' && person.role === 'Operator') {
    // A stopped line is observed, never operated by cosmetic personnel.
    // Working if ordinary operators wait, while fault/quality/maintenance and
    // breaks above retain priority, and no production state is written here.
    out.activity = 'idle';
    out.task = 'Line stopped: waiting for production to resume';
  } else if (machine?.status === 'idle') out.task = 'Checking the idle line';
  return out;
}

const stop = (
  position: Vec3Tuple,
  rotation: number,
  hours: number,
  task: string,
  activity: CommunityActivity = 'working',
  seated = false
): CommunityStop => ({ position, rotation, hours, task, activity, seated });
const via = (position: Vec3Tuple) => stop(position, 0, 0, 'Walking between duties', 'walking');
const rest = (position: Vec3Tuple, rotation: number, hours = 0.8) =>
  stop(position, rotation, hours, 'Tea break', 'break', true);
const PI = Math.PI;
/** An unhurried adult walk, in metres per REAL second at standard pace. */
export const COMMUNITY_WALK_SPEED_MPS = 1.25;
/** Game hours that pass in one real second at standard pace. */
export const STANDARD_HOURS_PER_REAL_SECOND = STANDARD_GAME_SPEED / 3600;
/** Game hours for a span authored as real seconds at standard pace. */
const standardSeconds = (seconds: number) => seconds * STANDARD_HOURS_PER_REAL_SECOND;
// People live on the one game clock with the trucks and forklifts (pace.ts): at
// standard pace they walk at real speed, and a faster pace is a time-lapse of
// the same routes. Authoring a sub-hour duration as `standardSeconds(n)` keeps
// the number and its on-screen meaning from drifting apart again; these were
// once written for a 180x default and played six times too slowly at 30x.
// Working if every walking segment plays at COMMUNITY_WALK_SPEED_MPS at pace 30.
export const WALK_HOURS_PER_METRE = standardSeconds(1 / COMMUNITY_WALK_SPEED_MPS);
/** Sitting down, standing up and the standing pause before walking away, in game hours. */
export const COMMUNITY_SEAT_RAMP = Object.freeze({
  down: standardSeconds(1.1),
  up: standardSeconds(1.3),
  standing: standardSeconds(0.3),
});
/** Every mill routine repeats on this one period, so routes that cross stay
 * apart in time for ever instead of drifting into each other days later. */
export const MILL_ROUTINE_HOURS = 4;
/** Lengthen or shorten the first (working) stop so the loop takes `period`. */
function fitPeriod(stops: CommunityStop[], period = MILL_ROUTINE_HOURS): CommunityStop[] {
  const walking = stops.reduce((total, node, i) => {
    const next = stops[(i + 1) % stops.length].position;
    return (
      total +
      node.hours +
      Math.hypot(node.position[0] - next[0], node.position[2] - next[2]) * WALK_HOURS_PER_METRE
    );
  }, 0);
  return [{ ...stops[0], hours: stops[0].hours + period - walking }, ...stops.slice(1)];
}
const millLoop = (
  work: Vec3Tuple,
  aisle: number,
  lane: number,
  seat: Vec3Tuple,
  job: string
): CommunityStop[] => {
  // The way on to the pad; its outer point only where the aisle leaves room to turn into it.
  const up = padSteps(work).filter(([, y, z]) => y > 0 || aisle - z > 0.6);
  return fitPeriod([
    stop(work, PI, 0, job),
    ...up.map(via),
    via([work[0], 0, aisle]),
    via([lane, 0, aisle]),
    via([lane, 0, seat[2]]),
    rest(seat, PI / 2),
    via([lane, 0, seat[2]]),
    via([lane, 0, aisle]),
    via([work[0], 0, aisle]),
    ...[...up].reverse().map(via),
  ]);
};

/** A forklift operator's day: the driving spell at the crew point (stops[0], the
 * stand beside the cab, where the forklift collects them), then a walk to their
 * own bench and back. While the spell runs they are in the cab, not at the
 * stand: CommunityLife seats them there, and their personal hour holds at both
 * ends of the spell until the forklift is parked at the crew point
 * (forkliftCrew.ts). Their strip is used by no one else, because a held hour
 * puts them out of step with everyone, so only distance keeps them apart.
 */
export const FORKLIFT_OPERATOR_REST_HOURS = 0.6;
const forkliftOperatorRoutine = (site: (typeof FORKLIFT_CREW_SITES)[number]): CommunityStop[] =>
  fitPeriod([
    stop(site.stand, site.standRotation, 0, `Driving ${site.tag}`),
    rest(site.bench, site.benchRotation, FORKLIFT_OPERATOR_REST_HOURS),
  ]);

/**
 * B4: the packer goes over the floor with the vacuum before his tea. `there` leads from
 * his post to the drum; from the drum it is down off the pad and into his own lane.
 */
const vacuumRound = (there: readonly Vec3Tuple[], lane: number): CommunityStop[] =>
  PACKING_VACUUM_ON
    ? [
        ...there.map(via),
        ...VACUUM_SPELLS.map(([position, rotation, hours], i) => ({
          ...stop(position, rotation, hours, VACUUM_TASK),
          ...(i === 0 && { approachTask: 'Walking between duties' }),
        })),
        {
          ...stop(VACUUM_START, VACUUM_SPELLS[0][1], standardSeconds(14), VACUUM_AWAY_TASK),
          approachTask: VACUUM_AWAY_TASK,
        },
        // Its point on the floor only where the lane leaves room to turn into it, as at the mills.
        ...[...VACUUM_WAY]
          .reverse()
          .filter(([, y, z]) => y > 0 || Math.abs(lane - z) > 0.6)
          .map(via),
        via([VACUUM_WAY[0][0], 0, lane]),
      ]
    : [];

/** Closed, authored pedestrian circuits stay on the mill side of conveyors.
 * Working if sampled segments clear machine/belt footprints and vehicle lanes.
 *
 * Every mill resident has a lane of their own, 0.7 m from the next, so nobody
 * shares a line with anyone or stands on anyone else's route. The order is what
 * makes that possible: the roller-mill aisles step north (34.2, 34.9, 35.6) as
 * their west lanes step west (-30.9, -31.6, -32.3) and their seats step north,
 * and the supervisor keeps the westmost lane (-33) to the northmost seat. The two
 * packing routes come in from the east, packer (-6.4) south of quality (-5.2),
 * each to the seat on its own side. What is left are square crossings of an east
 * route with a west lane; one shared period and the phases keep those apart in time.
 * Milling workposts stand 0.55 m beyond the raised pad edge; the aisle and
 * bench waypoints stay fixed. Only the short terminal approaches change.
 * Working if the pairwise separation test finds every pair at least 0.6 m apart.
 */
/** The baker's street stop, with no counter in front: it has its own loop
 * (offering the tray to passers-by), chosen by this task in CommunityLife. */
export const COMMUNITY_BAKERY_SERVING_TASK = 'Serving at the bakery';

/** The longer way to the staff room meets nobody at this phase (flourLab.test.ts). */
const FLOUR_TESTER_PHASE = 2.2;
/** The quality technician works from a wheelchair at a bench set to seated
 * height, and takes tea at a table with no fixed chair at their place. Every
 * leg is on the level hall floor, clear of the raised process pads. */
// ART B18: the walk to the table on the hall floor goes when B18 is on for good.
const QUALITY_BENCH_ROUTINE = fitPeriod(
  FLOUR_LAB_ON
    ? [
        stop(QC_BENCH.post, 0, 0, 'Testing flour samples at the quality bench'),
        ...FLOUR_LAB_TO_TEA.map((point) => via(point)),
        stop(STAFF_TEA_TABLE.place, STAFF_TEA_TABLE.facing, 0.8, 'Tea break', 'break', true),
        ...[...FLOUR_LAB_TO_TEA].reverse().map((point) => via(point)),
      ]
    : [
        stop(QC_BENCH.post, 0, 0, 'Testing flour samples at the quality bench'),
        via([QC_BENCH.post[0], 0, 0.4]),
        via([QC_BREAK_TABLE.place[0], 0, 0.4]),
        stop(QC_BREAK_TABLE.place, 0, 0.8, 'Tea break', 'break', true),
        via([QC_BREAK_TABLE.place[0], 0, 0.4]),
        via([QC_BENCH.post[0], 0, 0.4]),
      ]
);
/** A packing operator who asked for a quiet room for breaks, in place of the
 * busy benches by the west wall. */
/** A metre short of the room's door, on the open floor in front of it. */
const QUIET_ROOM_APPROACH_Z = QUIET_ROOM.centre[2] - QUIET_ROOM.depth / 2 - 1;
/** From the packing line to that floor: a metre off the inspection desk (its edge
 * is at z -4.77) between the crews' two lanes, then north of the spill station. */
const QUIET_ROOM_WAY: readonly Vec3Tuple[] = CLEAR_WAYS
  ? [
      ...(WORK_POSTS_ON ? padSteps(WORK_POSTS.packingQuiet.stand) : []),
      [WORK_POSTS_ON ? WORK_POSTS.packingQuiet.stand[0] : 1, 0, -5.9],
      [-7.6, 0, -5.9],
      [-9.4, 0, -4.4],
      [QUIET_ROOM.doorX, 0, -4.4],
    ]
  : // ART A21: goes when A21 is on for good (it runs through the desk)
    [
      [1, 0, -4.4],
      [QUIET_ROOM.doorX, 0, -4.4],
    ];
const QUIET_ROOM_ROUTINE = fitPeriod([
  // ART C1: the stand on the floor before the pad goes when C1 is on for good.
  stop(
    WORK_POSTS_ON ? WORK_POSTS.packingQuiet.stand : [1, 0, -6.95],
    PI,
    0,
    'Checking the packing line'
  ),
  ...QUIET_ROOM_WAY.map(via),
  via([QUIET_ROOM.doorX, 0, QUIET_ROOM_APPROACH_Z]),
  stop(QUIET_ROOM.seat, PI, 0.5, 'Break in the quiet room', 'break', true),
  via([QUIET_ROOM.doorX, 0, QUIET_ROOM_APPROACH_Z]),
  ...[...QUIET_ROOM_WAY].reverse().map(via),
]);
/** Game hours from the start of a loop to the dwell at `index` (no `distance`
 * yet: it is declared after the roster). */
function hoursToDwell(stops: readonly CommunityStop[], index: number): number {
  let hours = 0;
  for (let i = 0; i < index; i++) {
    const a = stops[i].position,
      b = stops[i + 1].position;
    hours += stops[i].hours + Math.hypot(a[0] - b[0], a[2] - b[2]) * WALK_HOURS_PER_METRE;
  }
  return hours;
}
/** The quiet-room break begins as the room's booking does (QUIET_ROOM_BOOKINGS). */
const QUIET_ROOM_PHASE = (() => {
  const breakAt = hoursToDwell(
    QUIET_ROOM_ROUTINE,
    QUIET_ROOM_ROUTINE.findIndex((s) => s.task === 'Break in the quiet room')
  );
  const booked = QUIET_ROOM_BOOKINGS[0].start;
  return (((breakAt - booked) % MILL_ROUTINE_HOURS) + MILL_ROUTINE_HOURS) % MILL_ROUTINE_HOURS;
})();

/** C4: the same day at the mill, with tea at the round table in the staff room. */
const teaLoop = (
  work: Vec3Tuple,
  aisle: number,
  lane: number,
  seat: 'n' | 'e' | 's',
  job: string
): CommunityStop[] => {
  const up = padSteps(work).filter(([, y, z]) => y > 0 || aisle - z > 0.6);
  const there = [...up, [work[0], 0, aisle] as Vec3Tuple, [lane, 0, aisle], ...teaWay(seat, lane)];
  const { x, z, yaw } = TEA_ROOTS[seat];
  return fitPeriod([
    stop(work, PI, 0, job),
    ...(there as Vec3Tuple[]).map(via),
    rest([x, 0, z], yaw),
    ...(there as Vec3Tuple[]).reverse().map(via),
  ]);
};

const TEA_DAYS: Readonly<Record<'n' | 'e' | 's', readonly CommunityStop[]>> = {
  n: teaLoop(
    WORK_POSTS_ON ? WORK_POSTS.millWest.stand : [-24, 0, 34.05],
    34.2,
    WORK_POSTS_ON ? -31.1 : -30.9,
    'n',
    'Checking the roller mill'
  ),
  e: teaLoop(
    WORK_POSTS_ON ? WORK_POSTS.millEast.stand : [18, 0, 34.05],
    35.6,
    WORK_POSTS_ON ? -32.32 : -32.3,
    'e',
    'Adjusting the milling controls'
  ),
  s: teaLoop(
    WORK_POSTS_ON ? WORK_POSTS.engineer.stand : [-10, 0, 34.05],
    34.9,
    WORK_POSTS_ON ? -31.71 : -31.6,
    's',
    'Equipment inspection'
  ),
};
const teaAt = (stops: readonly CommunityStop[]) =>
  hoursToDwell(
    stops,
    stops.findIndex((s) => s.task === 'Tea break')
  );
/** They come in file, the flour tester among them at the hour the laboratory sets. */
const teaPhase = (seat: 'n' | 'e' | 's') => {
  const sits =
    teaAt(QUALITY_BENCH_ROUTINE) - FLOUR_TESTER_PHASE + standardSeconds(TEA_ARRIVES[seat]);
  return (teaAt(TEA_DAYS[seat]) - sits + 2 * MILL_ROUTINE_HOURS) % MILL_ROUTINE_HOURS;
};

/** The two town hall clerks' lunch: out of the front door, along the landing,
 * down the ramp on the east side, off its foot landing behind the hall and up
 * the street.
 * Village frame: village (x, z) is world (-190 + x, z). */
const villagePoint = (x: number, y: number, z: number): Vec3Tuple => [-190 + x, y, z];
const hallStreet = (z: number) => villagePoint(10.5, 0, z);
const HALL_DOOR = townHallToWorld(...TOWN_HALL_DOOR_LOCAL);
function hallApproach(route: readonly Vec3Tuple[]) {
  const path = route.map(([x, y, z]) => townHallToWorld(x, y, z));
  path.push(hallStreet(path[path.length - 1][2]), hallStreet(12));
  return path;
}
// The chair starts at the deeper left landing. Approaching the central
// sill and reversing there used to leave the casters over the top step.
const [HALL_DOOR_WHEELCHAIR, ...HALL_CHAIR_APPROACH] = hallApproach(TOWN_HALL_CHAIR_ROUTE);
const HALL_POSTBOX_STOP = villagePoint(PILLAR_BOX.stand[0], 0, PILLAR_BOX.stand[1]);
// From the stall to the post office across the road, or up the street as it was.
const HALL_POSTBOX_WAY = PILLAR_BOX.way
  ? villagePoint(PILLAR_BOX.way[0], 0, PILLAR_BOX.way[1])
  : hallStreet(12);
/** The front doorway (COMMUNITY_BUS_LAYOUT.doorway, 1.1 m to its right, 2.4 m ahead) at the stop. */
const PASSENGER_DOOR: Vec3Tuple = [SHELTER_STEP.x, 0, SHELTER_STEP.z];

// Follow the display edges, leaving the through line at x = -2 clear.
// A round ends back inside a real shop doorway, never out on the pavement.
function meadowErrand(
  id: string,
  bay: number,
  open: number,
  close: number,
  first: string,
  second: string
): CommunityPerson {
  const doorZ = MEADOW_ROW.start + bay * MEADOW_ROW.bay + 1;
  const door: Vec3Tuple = [MEADOW_ROW.front + 0.53, 0, doorZ];
  const turn = {
    ...via([MEADOW_ROW_SOLIDS[bay + 1].maxX + 0.51, 0, doorZ]),
    approachTask: 'Walking along the shopfronts',
  };
  const counter = (i: number, hours: number, task: string) => {
    const edge = MEADOW_ROW_SOLIDS[i + 1];
    return {
      ...stop([edge.maxX + 0.51, 0, (edge.minZ + edge.maxZ) / 2], -PI / 2, hours, task, 'idle'),
      approachTask: 'Walking along the shopfronts',
    };
  };
  return {
    id,
    role: 'Resident',
    district: 'meadow',
    phase: 0,
    stops: [
      { ...stop(door, 0, 0.61, 'At home', 'idle'), approachTask: 'Heading home' },
      turn,
      counter(bay, 0.24, first),
      counter(bay + 1, 0.31, second),
      turn,
    ],
    day: { open, close, door, approach: [] },
  };
}
export const COMMUNITY_ROSTER: readonly CommunityPerson[] = [
  {
    id: 'mill-operator-west',
    role: 'Operator',
    district: 'mill',
    phase: TEA_BREAK_ON ? teaPhase('n') : 0,
    machineId: 'rm-101',
    // ART C1: the three stands behind the mill pad (z 34.05) go when C1 is on for good.
    // ART C4: the three with tea on the benches by the west wall, and their phases, go when
    // C4 is on for good.
    stops: TEA_BREAK_ON
      ? TEA_DAYS.n
      : millLoop(
          WORK_POSTS_ON ? WORK_POSTS.millWest.stand : [-24, 0, 34.05],
          34.2,
          WORK_POSTS_ON ? -31.1 : -30.9,
          [-34, 0, -12.45],
          'Checking the roller mill'
        ),
  },
  {
    id: 'mill-operator-east',
    role: 'Operator',
    district: 'mill',
    phase: TEA_BREAK_ON ? teaPhase('e') : 2.3,
    machineId: 'rm-104',
    stops: TEA_BREAK_ON
      ? TEA_DAYS.e
      : millLoop(
          WORK_POSTS_ON ? WORK_POSTS.millEast.stand : [18, 0, 34.05],
          35.6,
          WORK_POSTS_ON ? -32.32 : -32.3,
          [-34, 0, -8.45],
          'Adjusting the milling controls'
        ),
  },
  {
    id: 'mill-engineer',
    role: 'Engineer',
    district: 'mill',
    phase: TEA_BREAK_ON ? teaPhase('s') : 4.2,
    machineId: 'rm-102',
    stops: TEA_BREAK_ON
      ? TEA_DAYS.s
      : millLoop(
          WORK_POSTS_ON ? WORK_POSTS.engineer.stand : [-10, 0, 34.05],
          34.9,
          WORK_POSTS_ON ? -31.71 : -31.6,
          [-34, 0, -11.55],
          'Equipment inspection'
        ),
  },
  {
    id: 'mill-quality',
    role: 'Quality',
    district: 'mill',
    phase: 0.4,
    machineId: 'packer-2',
    // ART C1: the first of the two goes when C1 is on for good.
    stops: !WORK_POSTS_ON
      ? fitPeriod([
          stop(A.millInspection.position, PI, 0, 'Taking a flour sample'),
          via([8, 0, -5.2]),
          via([-33, 0, -5.2]),
          rest([-34, 0, -4.45], PI / 2),
          via([-33, 0, -5.2]),
          via([8, 0, -5.2]),
        ])
      : fitPeriod([
          stop(WORK_POSTS.quality.stand, PI, 0, 'Taking a flour sample'),
          ...padSteps(WORK_POSTS.quality.stand).map(via),
          via([WORK_POSTS.quality.stand[0], 0, -5.2]),
          ...(SAMPLE_ROUND_ON
            ? [
                ...SAMPLE_WAY.map(via),
                stop(
                  SAMPLE_STAND,
                  SAMPLE_FACING,
                  standardSeconds(SAMPLE_SECONDS),
                  'Testing flour samples at the quality bench'
                ),
                ...[...SAMPLE_WAY].reverse().map(via),
              ]
            : []),
          via([-33, 0, -5.2]),
          rest([-34, 0, -4.45], PI / 2),
          via([-33, 0, -5.2]),
          via([WORK_POSTS.quality.stand[0], 0, -5.2]),
          ...padSteps(WORK_POSTS.quality.stand).reverse().map(via),
        ]),
  },
  {
    id: 'mill-packer',
    role: 'Operator',
    district: 'mill',
    phase: 1.8,
    machineId: 'packer-0',
    // ART C1: the first of the two goes when C1 is on for good.
    stops: !WORK_POSTS_ON
      ? fitPeriod([
          stop(A.millPacking.position, PI, 0, 'Checking the packing line'),
          ...vacuumRound(VACUUM_WAY, -6.9),
          via([-8, 0, -6.4]),
          via([-33, 0, -6.4]),
          rest([-34, 0, -7.55], PI / 2),
          via([-33, 0, -6.4]),
          via([-8, 0, -6.4]),
        ])
      : fitPeriod([
          stop(WORK_POSTS.packing.stand, PI, 0, 'Checking the packing line'),
          ...(PACKING_VACUUM_ON
            ? vacuumRound([SCALE_WAY[0], VACUUM_WAY[VACUUM_WAY.length - 1]], -6.9)
            : SCALE_WAY.map(via)),
          via([-11.3, 0, -6.4]),
          via([-33, 0, -6.4]),
          rest([-34, 0, -7.55], PI / 2),
          via([-33, 0, -6.4]),
          via([-11.3, 0, -6.4]),
          ...[...SCALE_WAY].reverse().map(via),
        ]),
  },
  {
    id: 'mill-supervisor',
    role: 'Supervisor',
    district: 'mill',
    phase: 0.7,
    // ART C1: the first of the two goes when C1 is on for good.
    stops: !WORK_POSTS_ON
      ? fitPeriod([
          stop([-33, 0, 8], PI / 2, 0, 'Reviewing the shift'),
          // Overlooks the floor from its own lane rather than stepping across the others.
          stop([-33, 0, 25], PI / 2, 1.1, 'Inspecting the milling floor'),
          via([-33, 0, -3.55]),
          rest([-34, 0, -3.55], PI / 2),
          via([-33, 0, -3.55]),
        ])
      : fitPeriod([
          stop(WORK_POSTS.shiftDesk.stand, WORK_POSTS.shiftDesk.facing, 0, 'Reviewing the shift'),
          via([-33, 0, WORK_POSTS.barrier.stand[2]]),
          stop(WORK_POSTS.barrier.stand, PI / 2, 1.1, 'Inspecting the milling floor'),
          via([-33, 0, WORK_POSTS.barrier.stand[2]]),
          via([-33, 0, -3.55]),
          rest([-34, 0, -3.55], PI / 2),
          via([-33, 0, -3.55]),
        ]),
  },
  {
    id: 'village-baker',
    role: 'Baker',
    district: 'village',
    phase: 0.1,
    stops: LOAF_ON
      ? // Behind the counter all day, face to the square, for whoever comes to buy.
        [stop(BAKER_STAND.stand, BAKER_STAND.facing, 14, 'Setting out fresh bread')]
      : // ART C13: these stops, and the approach below, go when C13 is on for good.
        [
          stop(
            WORK_POSTS_ON ? WORK_POSTS.counter.stand : A.bakeryCustomer.position,
            PI / 2,
            1.4,
            'Setting out fresh bread'
          ),
          stop([-175.1, 0, 5], PI / 2, 0.7, COMMUNITY_BAKERY_SERVING_TASK),
          stop([-177, 0, 5], PI, 0.3, 'A moment outside', 'idle'),
          via([-175.1, 0, 5]),
        ],
    day: {
      ...COMMUNITY_OPENING_HOURS.shops,
      door: A.bakeryDoor.position,
      approach: [LOAF_ON ? BAKER_WAY : [-175.1, 0, 5]],
    },
  },
  {
    id: 'village-shopkeeper',
    role: 'Shopkeeper',
    district: 'village',
    phase: 1.2,
    stops: [
      stop(A.shopCustomer.position, -PI / 2, 1.4, 'Tending the village shop'),
      stop([-204.4, 0, 31.6], -PI / 2, 0.6, 'Checking the delivery crates'),
      // Clear of the courier's parked cart (body z 31.1 to 32.1), looking up the street.
      stop([-202.7, 0, 30.4], 0, 0.4, 'Greeting a neighbour', 'idle'),
      via([-202.7, 0, 30]),
    ],
    // Off the step, south of the opening board that stands in line with the door.
    day: {
      ...COMMUNITY_OPENING_HOURS.shops,
      door: A.shopDoor.position,
      approach: [[-206.6, 0, 30.75]],
    },
  },
  {
    id: 'village-gardener',
    role: 'Gardener',
    district: 'village',
    phase: 0.3,
    stops: [
      stop(A.allotmentGardener.position, 0, 1.2, 'Tending the vegetables'),
      via([-215.35, 0, 9]),
      via(A.allotmentGate.position),
      // ART C12: facing the street, to see the cyclist by. The -1 goes when C12 is on for good.
      stop(
        [-206, 0, 9],
        ((ROUNDS_ON ? 1 : -1) * PI) / 2,
        0.4,
        'Resting beside the allotment',
        'idle'
      ),
      via(A.allotmentGate.position),
      via([-215.35, 0, 9]),
    ],
    // Out of the tool shed, between it and the beds, onto the central path.
    day: {
      ...COMMUNITY_ACTIVITY_HOURS.gardening,
      door: A.allotmentShedDoor.position,
      approach: [
        [-217.5, 0, 9],
        [-215.35, 0, 9],
      ],
    },
  },
  {
    id: 'village-neighbour',
    role: 'Resident',
    district: 'village',
    phase: 1.3,
    stops: [
      rest(A.pubSeatSouth.position, A.pubSeatSouth.rotation, 1.5),
      via([-208.1, 0, -12.15]),
      stop([-203, 0, -12.15], -PI / 2, 0.7, 'A stroll through the square', 'idle'),
      via([-208.1, 0, -12.15]),
    ],
    // Out of the pub door, between the two outdoor seats, to the south one.
    day: { ...COMMUNITY_OPENING_HOURS.pub, door: A.pubDoor.position, approach: [[-208.1, 0, -15]] },
  },
  {
    id: 'village-courier',
    role: 'Logistics',
    district: 'village',
    phase: 0,
    stops: [],
  },
  { id: 'village-cyclist', role: 'Cyclist', district: 'village', phase: 0, stops: [] },
  { id: 'bus-arriving', role: 'Passenger', district: 'bus', phase: 0, stops: [] },
  { id: 'bus-departing', role: 'Passenger', district: 'bus', phase: 0.4, stops: [] },
  // Last: personnel saves restore residents by index, so new people go at the end.
  ...FORKLIFT_CREW_SITES.map(
    (site): CommunityPerson => ({
      id: site.operatorId,
      role: 'Operator',
      district: 'mill',
      phase: site.phase,
      stops: forkliftOperatorRoutine(site),
    })
  ),
  // Agreed adjustments (D-058, agreedAdjustments.ts). Appended after the crews
  // for the same reason: saves restore residents by index.
  {
    id: 'mill-quality-bench',
    role: 'Quality',
    district: 'mill',
    phase: FLOUR_LAB_ON ? FLOUR_TESTER_PHASE : 1.15,
    mobility: 'wheelchair',
    stops: QUALITY_BENCH_ROUTINE,
  },
  {
    id: 'mill-packing-quiet',
    role: 'Operator',
    district: 'mill',
    phase: QUIET_ROOM_PHASE,
    machineId: 'packer-1',
    stops: QUIET_ROOM_ROUTINE,
  },
  {
    id: 'village-hall-clerk',
    role: 'Resident',
    district: 'village',
    phase: 0,
    mobility: 'wheelchair',
    stops: [
      stop(villagePoint(9.6, 0, 9.6), -PI / 2, 0.3, 'Buying lunch at the market stall', 'idle'),
      via(HALL_POSTBOX_WAY),
      stop(HALL_POSTBOX_STOP, PI / 2, 0.12, "Posting the council's letters"),
      via(HALL_POSTBOX_WAY),
    ],
    day: {
      open: 12,
      close: 13.5,
      door: HALL_DOOR_WHEELCHAIR,
      approach: HALL_CHAIR_APPROACH,
    },
  },
  {
    id: 'village-hall-officer',
    role: 'Resident',
    district: 'village',
    phase: 0,
    mobility: 'long-cane',
    // The way to the stall and back takes half of the hour and a half: there was never time
    // for a round by the fountain, whose way now leads through the hall's privet.
    stops: [
      stop(villagePoint(9.45, 0, 10.6), -PI / 2, 0.6, 'Buying lunch at the market stall', 'idle'),
    ],
    day: {
      open: 13.75,
      close: 15.25,
      door: HALL_DOOR,
      approach: hallApproach(TOWN_HALL_STEP_FREE_ROUTE),
    },
  },
  // Append only: older recordings restore every existing resident by index.
  ...millCommuters(PASSENGER_DOOR, WALK_HOURS_PER_METRE),
  meadowErrand('meadow-bread', 0, 7, 16.5, 'Choosing a loaf', 'Looking over the bicycle'),
  meadowErrand('meadow-fruit', 2, 8.7, 18, 'Choosing fruit', 'Comparing the cheeses'),
  // The market in the square (C10): at the end, like everybody new.
  ...marketRoster(HALL_DOOR_WHEELCHAIR, HALL_CHAIR_APPROACH),
];

export const communityHour = (hour: number): number =>
  Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
const distance = (a: Vec3Tuple, b: Vec3Tuple) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export function routineDuration(person: CommunityPerson): number {
  return person.stops.reduce(
    (duration, node, i) =>
      duration +
      node.hours +
      walkingLegMetres(node.position, person.stops[(i + 1) % person.stops.length].position) *
        WALK_HOURS_PER_METRE,
    0
  );
}
export function createCommunityPose(): CommunityPose {
  return {
    position: [0, 0, 0],
    rotation: 0,
    activity: 'idle',
    task: '',
    seated: false,
    visible: true,
  };
}

export const BUS_DOORS_OPEN = 1.1;
export const BUS_DOORS_CLOSE = 1.9;
/** Out of service hours there is no bus on the road; see `visible` below. */
const busInService = (h: number) => h >= 6 && h < 22;
/** 115 m out of the tunnel, braking evenly from about 12 m/s to the stop. */
export const BUS_APPROACH_HOURS = standardSeconds(19);
const BUS_APPROACH_START = BUS_DOORS_OPEN - BUS_APPROACH_HOURS;
/**
 * The bus keeps right: down the middle of the southbound lane, then it eases
 * across to the kerb (BUS_STOP) on a 30 m smooth step whose steepest heading
 * is 9 degrees, and runs its last 8 m (its own length) in straight. Angled in
 * any later, its front corner swung within 0.87 m of the shelter roof. It
 * stops square to the kerb with the lane behind it clear for a truck.
 */
const BUS_LANE_X = SOUTH_ROAD_LANES.southbound;
const BUS_PULL_IN_METRES = 30;
const BUS_PULL_IN_END_Z = BUS_STOP.z + 8;
const BUS_PULL_IN_SHIFT = BUS_STOP.x - BUS_LANE_X;
/** Out of the stop to the turn's east tangent, half round it, back to the lane. */
const BUS_TURN_EAST = BUS_TURNAROUND.centre[0] + BUS_TURNAROUND.radius;
const BUS_TURN_WEST = BUS_TURNAROUND.centre[0] - BUS_TURNAROUND.radius;
const BUS_TURN_Z = BUS_TURNAROUND.centre[1];
const [BUS_REJOIN_X, BUS_REJOIN_Z] = BUS_TURNAROUND.rejoin;
/**
 * Out of the stop the bus draws straight ahead until its tail is 1.3 m past
 * the shelter (z 137.8), then eases left onto the turn's east tangent on a
 * smooth step, square to the kerb at one end and to the turn at the other.
 * Angled from the kerb at once, as it was from the old in-lane stop, its tail
 * swung out within 0.87 m of the shelter roof. The leg is laid out along z.
 */
const BUS_PULL_OUT_Z = BUS_STOP.z - 7.5;
const BUS_PULL_OUT_SHIFT = BUS_TURN_EAST - BUS_STOP.x;
const BUS_TURN_LEGS = [
  BUS_STOP.z - BUS_TURN_Z,
  BUS_TURNAROUND.radius * PI,
  Math.hypot(BUS_REJOIN_X - BUS_TURN_WEST, BUS_REJOIN_Z - BUS_TURN_Z),
] as const;
export const BUS_TURN_METRES = BUS_TURN_LEGS[0] + BUS_TURN_LEGS[1] + BUS_TURN_LEGS[2];
export const BUS_DEPARTURE_METRES = BUS_TURN_METRES + (255 - BUS_REJOIN_Z);
/** Turnaround and return, accelerating evenly from the stop into the tunnel. */
export const BUS_DEPARTURE_HOURS = standardSeconds(40);
const BUS_DEPARTURE_END = BUS_DOORS_CLOSE + BUS_DEPARTURE_HOURS;
const BUS_TURN_END =
  BUS_DOORS_CLOSE + BUS_DEPARTURE_HOURS * Math.sqrt(BUS_TURN_METRES / BUS_DEPARTURE_METRES);

/** A four-hour village shuttle: tunnel approach, stop, turnaround, tunnel return.
 * The .8h dwell is about a minute and a half at standard pace, enough to board;
 * the bus waits out of sight in the tunnel for the rest of each cycle.
 * Working if the bus drives at road speed and stops and starts without a jump.
 */
export function sampleCommunityBus(hour: number) {
  const h = communityHour(hour),
    phase = (((h - 6) % 4) + 4) % 4;
  let x = BUS_LANE_X,
    z = 255,
    rotation = PI;
  if (phase < BUS_APPROACH_START) z = 255;
  else if (phase < BUS_DOORS_OPEN) {
    const u = (phase - BUS_APPROACH_START) / BUS_APPROACH_HOURS;
    z = 255 - (255 - BUS_STOP.z) * (1 - (1 - u) * (1 - u));
    const t = Math.min(
      1,
      Math.max(0, (BUS_PULL_IN_END_Z + BUS_PULL_IN_METRES - z) / BUS_PULL_IN_METRES)
    );
    x = BUS_LANE_X + BUS_PULL_IN_SHIFT * t * t * (3 - 2 * t);
    // Heading -z with dx/d(-z) the step's slope; turning toward +x is a turn right.
    rotation = PI - Math.atan((BUS_PULL_IN_SHIFT * 6 * t * (1 - t)) / BUS_PULL_IN_METRES);
  } else if (phase < BUS_DOORS_CLOSE) {
    x = BUS_STOP.x;
    z = BUS_STOP.z;
  } else {
    const u = Math.min(1, (phase - BUS_DOORS_CLOSE) / BUS_DEPARTURE_HOURS);
    let s = BUS_DEPARTURE_METRES * u * u;
    if (s < BUS_TURN_LEGS[0]) {
      z = BUS_STOP.z - s;
      const span = BUS_PULL_OUT_Z - BUS_TURN_Z;
      const t = Math.min(1, Math.max(0, (BUS_PULL_OUT_Z - z) / span));
      x = BUS_STOP.x + BUS_PULL_OUT_SHIFT * t * t * (3 - 2 * t);
      // Heading -z; drifting toward -x turns it past PI (a turn left).
      rotation = PI - Math.atan((BUS_PULL_OUT_SHIFT * 6 * t * (1 - t)) / span);
    } else if ((s -= BUS_TURN_LEGS[0]) < BUS_TURN_LEGS[1]) {
      const angle = -PI * (s / BUS_TURN_LEGS[1]);
      x = BUS_TURNAROUND.centre[0] + BUS_TURNAROUND.radius * Math.cos(angle);
      z = BUS_TURN_Z + BUS_TURNAROUND.radius * Math.sin(angle);
      rotation = PI - angle;
    } else if ((s -= BUS_TURN_LEGS[1]) < BUS_TURN_LEGS[2]) {
      const t = s / BUS_TURN_LEGS[2];
      // Tangent to the semicircle and the lane at both ends. A straight
      // diagonal snapped the coach around its centre, throwing anyone at
      // the door sideways by more than half a metre in one frame.
      const dx = BUS_REJOIN_X - BUS_TURN_WEST;
      x = BUS_TURN_WEST + dx * smoothSeat(t);
      z = BUS_TURN_Z + (BUS_REJOIN_Z - BUS_TURN_Z) * t;
      rotation = Math.atan2(6 * t * (1 - t) * dx, BUS_REJOIN_Z - BUS_TURN_Z);
    } else {
      x = BUS_REJOIN_X;
      z = BUS_REJOIN_Z + Math.min(255 - BUS_REJOIN_Z, s - BUS_TURN_LEGS[2]);
      rotation = 0;
    }
  }
  const visible = busInService(h) && phase >= BUS_APPROACH_START && phase < BUS_DEPARTURE_END;
  const road: BusRoadUse = !visible
    ? 'none'
    : phase < BUS_DOORS_OPEN
      ? 'southbound'
      : phase < BUS_DOORS_CLOSE
        ? 'kerb'
        : phase < BUS_TURN_END
          ? 'turning'
          : 'northbound';
  return {
    x,
    z,
    rotation,
    phase,
    doorsOpen: phase >= BUS_DOORS_OPEN && phase < BUS_DOORS_CLOSE,
    // Resolve the leaves on the same service clock as the passengers. A
    // seek to the boarding step must not start with the door shut.
    // Interlock the platform with fully open leaves. It is flush with the
    // road for every crossing, and locked at floor height before departure.
    liftHeight:
      BUS_PORTAL.floor *
      (1 -
        smoothSeat(
          (Math.min(phase - BUS_DOORS_OPEN, BUS_DOORS_CLOSE - phase) - standardSeconds(1.2)) /
            standardSeconds(2.4)
        )),
    doorProgress: smoothSeat(
      Math.min(phase - BUS_DOORS_OPEN, BUS_DOORS_CLOSE - phase) / standardSeconds(1.2)
    ),
    serviceOpen: busInService(h),
    visible,
    /** Which part of the south road it is using, for the trucks (southRoadTraffic). */
    road,
  };
}
/** The street sampler stops at the threshold. Continue the same body in
 * coach space, on the service clock (including traffic holds). A borrowed
 * player trip uses the empty middle of the dwell and has its own lift cue. */
export function placeShuttleRider(
  person: CommunityPerson,
  hour: number,
  bus: ReturnType<typeof sampleCommunityBus>,
  pose: CommunityPose,
  reducedMotion = false
) {
  if (!bus.visible || (!person.shuttle && person.district !== 'bus')) return false;
  const h = communityHour(hour);
  const trip = shuttleBays[Math.floor((h - 6) / 4)]?.get(person.id);
  if (!trip) return false;
  const elapsed = trip.arriving ? trip.hour - h : h - trip.hour;
  // The phase and wall-hour subtractions can differ by a few ulps.
  if (elapsed < -1e-10) return false;
  const travel = reducedMotion
    ? trip.depth
    : Math.min(trip.depth, Math.max(0, elapsed) / WALK_HOURS_PER_METRE);
  // The lift is flush with the deck before either transfer. The two
  // walking commuters take opposite seats in the empty foremost row;
  // the chair stays on its registered bay throughout. Reverse this
  // same path on approach, completing it before the leaves move.
  const seconds =
    (trip.arriving ? BUS_DOORS_OPEN - bus.phase : bus.phase - BUS_DOORS_CLOSE) /
    STANDARD_HOURS_PER_REAL_SECOND;
  const step =
    person.mobility !== 'wheelchair' &&
    !bus.doorsOpen &&
    bus.liftHeight === BUS_PORTAL.floor &&
    travel === trip.depth &&
    seconds > 0
      ? reducedMotion
        ? 1
        : Math.min(1, seconds / 2.6)
      : 0;
  const reach = smoothSeat(step / 0.61);
  const sit = smoothSeat((step - 0.65) / 0.35);
  const bayX = BUS_PORTAL.x + travel;
  const x = bayX + ((bayX < 0 ? -0.65 : 0.65) - bayX) * smoothSeat(step / 0.42);
  pose.coachSide = bayX < 0 ? -1 : 1;
  // A regular alerts the driver on approach. The mill is a scheduled
  // stop, so a missed signal never strands anyone or cancels the lift.
  pose.bellReach =
    trip.signals && !reducedMotion && step === 1
      ? smoothSeat((10 - seconds) / 0.75) * smoothSeat((seconds - 7.9) / 0.78)
      : 0;
  // Smooth the jacket once after boarding, or before standing. Offset
  // seatmates and keep the hand free for the stop request and the rail.
  const beat = seconds - (bayX < 0 ? 0 : 0.71);
  pose.lapel =
    !reducedMotion && step === 1
      ? smoothSeat((beat - 3.2) / 0.74) * smoothSeat((5.34 - beat) / 0.78)
      : 0;
  const z = BUS_PORTAL.z - (BUS_PORTAL.z - 1.43) * reach - 0.45 * sit;
  pose.coachStep = step;
  const stride = Math.min(1, step / 0.61);
  pose.coachPace =
    step > 0 && !reducedMotion
      ? (6 * stride * (1 - stride) * (BUS_PORTAL.z - 1.43)) / (0.61 * 2.6)
      : 0;
  const c = Math.cos(bus.rotation),
    s = Math.sin(bus.rotation);
  pose.position[0] = bus.x + c * x + s * z;
  pose.position[1] = bus.liftHeight;
  pose.position[2] = bus.z - s * x + c * z;
  // Match the real approach angle at the kerb. Both turn straight across
  // before their boots or wheels reach the inside end of the platform.
  pose.rotation =
    bus.rotation + (trip.arriving ? -PI / 2 : PI / 2) + trip.turn * (1 - smoothSeat(travel / 0.51));
  if (step > 0) {
    const turn = smoothSeat(step / 0.22);
    const faceSeat = smoothSeat((step - 0.31) / 0.28);
    const heading = trip.arriving ? (-PI / 2) * (1 - turn) : (PI / 2) * (1 + turn) - PI * faceSeat;
    pose.rotation = bus.rotation + heading;
  }
  pose.visible = true;
  pose.aboard = true;
  pose.seat = undefined;
  pose.seated = person.mobility === 'wheelchair';
  if (step > 0) {
    pose.seated = step >= 0.61;
    pose.activity = pose.seated ? 'idle' : 'walking';
    pose.task =
      step === 1 ? 'Riding Route 42' : trip.arriving ? 'Leaving the bus' : 'Boarding the bus';
    return true;
  }
  const parked = travel === trip.depth;
  pose.activity = parked || pose.seated ? 'idle' : 'walking';
  pose.task = parked ? 'Riding Route 42' : trip.arriving ? 'Leaving the bus' : 'Boarding the bus';
  return true;
}

/** Root height of a commuter seated on the shelter bench. */
const BENCH_ROOT_Y = A.busSeat.seatHeight! - 0.46;
const PLATFORM_Y = SHELTER_STEP.top;
/** Each commuter's own place on the shelter bench, and the kerb spot in front of it. */
const COMMUTERS: Readonly<
  Record<string, { seat: CommunityStop; kerb: Vec3Tuple; round?: Vec3Tuple }>
> = {
  'bus-arriving': {
    seat: stop([29.55, BENCH_ROOT_Y, 140.5], -PI / 2, 0, 'Resting at the shelter', 'break', true),
    kerb: [28.4, PLATFORM_Y, 140.5],
  },
  'bus-departing': {
    seat: stop([29.55, BENCH_ROOT_Y, 139], -PI / 2, 0, 'Resting at the shelter', 'break', true),
    kerb: [28.4, PLATFORM_Y, 139],
    // The straight line from the door to this seat runs through the shelter's front post.
    round: CLEAR_WAYS ? [27.7, PLATFORM_Y, 138.7] : undefined,
  },
};
/** Bus phases: the alighting commuter steps off once the doors have opened; the
 * boarding one stands up as the shuttle comes out of the tunnel, and boards
 * after the other has stepped clear. */
const ALIGHT_AT = 1.16;
const BOARD_AT = 1.52;
const STAND_AT = BUS_APPROACH_START;
// Short acceleration/braking ramps preserve the path and timing with a bounded steady walk.
// Working if endpoints have zero velocity and the middle remains a steady walk.
const PASSENGER_RAMP = 0.12;
const metresRound = (from: Vec3Tuple, to: Vec3Tuple, round?: Vec3Tuple) =>
  round ? distance(from, round) + distance(round, to) : distance(from, to);
const easedWalkHours = (from: Vec3Tuple, to: Vec3Tuple, round?: Vec3Tuple) =>
  (metresRound(from, to, round) * WALK_HOURS_PER_METRE) / (1 - PASSENGER_RAMP);
/** Game hours a commuter takes from the bus door to the bench, or from the kerb
 * to the door. The steady middle of the eased walk runs at 1 / (1 - ramp) of
 * the mean pace, which is the walking speed. */
export function communityPassengerWalkHours(id: string, leg: 'alight' | 'board') {
  const commuter = COMMUTERS[id] ?? COMMUTERS['bus-arriving'];
  return leg === 'alight'
    ? easedWalkHours(PASSENGER_DOOR, commuter.seat.position, commuter.round)
    : easedWalkHours(commuter.kerb, PASSENGER_DOOR);
}
function easePassenger(t: number) {
  const ramp = PASSENGER_RAMP;
  return t < ramp
    ? (t * t) / (2 * ramp * (1 - ramp))
    : t > 1 - ramp
      ? 1 - ((1 - t) * (1 - t)) / (2 * ramp * (1 - ramp))
      : (t - ramp / 2) / (1 - ramp);
}
/** Which way a commuter uses this run. Two commuters share the rota: the first run
 * of the day only brings one in, the last only takes one away, and between them
 * whoever came in on the previous run waits on the bench for the next one. */
function commuterRole(id: string, hour: number): 'alight' | 'board' | 'away' {
  const h = communityHour(hour);
  if (h < 6 || h >= 22) return 'away';
  const run = Math.floor((h - 6) / 4),
    index = id === 'bus-arriving' ? 0 : 1;
  if (run <= 2 && run % 2 === index) return 'alight';
  if (run >= 1 && (run - 1) % 2 === index) return 'board';
  return 'away';
}
// At seven the shelter passenger is first off; at eleven it is the
// engineer in the chair. The first to board and the last to alight use
// the inner place. Resolve once from the actual rota, not from a skin or ID.
const shuttleBays = Array.from({ length: 4 }, (_, run) => {
  const start = 6 + run * 4;
  const bays = new Map<
    string,
    { arriving: boolean; hour: number; turn: number; depth: number; signals: boolean }
  >();
  for (const arriving of [true, false]) {
    const riders = [];
    for (const person of COMMUNITY_ROSTER) {
      let hour: number, next: Vec3Tuple;
      if (person.shuttle && person.day) {
        hour = arriving ? person.day.open : person.day.close;
        if (hour < start || hour >= start + 4) continue;
        next = person.stops[arriving ? 1 : person.stops.length - 2].position;
      } else if (
        person.district === 'bus' &&
        commuterRole(person.id, start) === (arriving ? 'alight' : 'board')
      ) {
        hour =
          start +
          (arriving ? ALIGHT_AT : BOARD_AT + communityPassengerWalkHours(person.id, 'board'));
        const stop = COMMUTERS[person.id];
        next = arriving ? (stop.round ?? stop.seat.position) : stop.kerb;
      } else continue;
      const turn = Math.atan2(next[0] - PASSENGER_DOOR[0], next[2] - PASSENGER_DOOR[2]) - PI / 2;
      riders.push({ id: person.id, hour, turn, walking: person.mobility !== 'wheelchair' });
    }
    riders.sort((a, b) => (arriving ? a.hour - b.hour : b.hour - a.hour));
    const caller = arriving ? riders.find((r) => r.walking)?.id : undefined;
    for (const [i, { id, hour, turn }] of riders.entries()) {
      // A moving boot can extend 56 cm either side of the root.
      const depth =
        riders.length === 1 ? BUS_PORTAL.bayTravel : i === 0 ? 0.64 : BUS_PORTAL.liftWidth - 0.63;
      bays.set(id, { arriving, hour, turn, depth, signals: caller === id });
    }
  }
  return bays;
});
// A crossing is a physical event on the traffic-delayed service clock.
// The reader and carrier see the same boots or wheels as the lift does.
export function scheduledBell(hour: number) {
  const h = communityHour(hour);
  const run = Math.floor((h - 6) / 4);
  const lead = (BUS_DOORS_OPEN - (h - 6 - 4 * run)) / STANDARD_HOURS_PER_REAL_SECOND;
  if (lead <= 1e-9 || lead > 9.25 + 1e-9) return false;
  const trips = shuttleBays[run];
  if (!trips) return false;
  for (const trip of trips.values()) if (trip.signals) return true;
  return false;
}

export function shuttleCrossing(hour: number) {
  const h = communityHour(hour);
  const bays = shuttleBays[Math.floor((h - 6) / 4)];
  if (!bays) return 0;
  let peak = 0;
  for (const trip of bays.values()) {
    const distance = (trip.arriving ? trip.hour - h : h - trip.hour) / WALK_HOURS_PER_METRE;
    peak = Math.max(
      peak,
      smoothSeat((distance + 0.62) / 0.62) * (1 - smoothSeat(distance / trip.depth))
    );
  }
  return peak;
}

/** Off the lift the two shelter passengers already walk at world height. */
function shelterFloor(x: number, z: number) {
  const rise = shelterStepMetres(x, z);
  return LIFT_SILL + (PLATFORM_Y - LIFT_SILL) * smoothSeat(0.5 + rise / SHELTER_STEP.going);
}

const passengerTrips = new Map<string, PassengerTrips>();
function passengerTripsOf(id: string): PassengerTrips {
  let trips = passengerTrips.get(id);
  if (!trips) {
    trips = layPassengerTrips({
      id,
      door: PASSENGER_DOOR,
      ...(COMMUTERS[id] ?? COMMUTERS['bus-arriving']),
      boarding: communityPassengerWalkHours(id, 'board'),
      off: ALIGHT_AT,
      risen: STAND_AT + COMMUNITY_SEAT_RAMP.up + COMMUNITY_SEAT_RAMP.standing,
      board: BOARD_AT,
      floor: shelterFloor,
    });
    passengerTrips.set(id, trips);
  }
  return trips;
}
/** C2: the same two, their walks in steps (`passengerWalking.ts`). True when they are on one, or
 * sitting down from it; riding, `samplePassenger` has them. */
function walkPassenger(
  id: string,
  hour: number,
  out: CommunityPose,
  previousSeat: CommunityPose['seat']
): boolean {
  const p = sampleCommunityBus(hour).phase;
  const role = commuterRole(id, hour);
  const { alight, kerb, enter, front } = passengerTripsOf(id);
  if (role === 'away' || (role === 'alight' && p < alight.begins)) return false;
  if (role === 'board' && p >= enter.ends) return false;
  const { seat } = COMMUTERS[id] ?? COMMUTERS['bus-arriving'];
  out.visible = true;
  out.seated = false;
  out.activity = 'walking';
  out.ownTurn = true;
  if (role === 'alight' ? p >= alight.ends : p < kerb.begins) {
    const { up, down } = COMMUNITY_SEAT_RAMP;
    const amount =
      role === 'alight'
        ? smoothSeat((p - alight.ends) / down)
        : 1 - smoothSeat((p - STAND_AT) / up);
    for (let axis = 0; axis < 3; axis += 2)
      out.position[axis] = front[axis] + (seat.position[axis] - front[axis]) * amount;
    out.position[1] = BENCH_ROOT_Y;
    out.rotation = seat.rotation;
    out.steps = undefined;
    out.seated = true;
    out.activity = 'break';
    out.task = seat.task;
    setSeatCue(out, previousSeat, seat, amount, 1);
    return true;
  }
  const trip = role === 'alight' ? alight : p < enter.begins ? kerb : enter;
  placePassenger(out, trip, p, shelterFloor);
  out.task =
    trip === alight
      ? 'Leaving the bus'
      : trip === enter
        ? 'Boarding the bus'
        : p < kerb.ends
          ? 'Walking to the kerb'
          : 'Waiting for Route 42';
  if (trip === kerb && p >= kerb.ends) out.activity = 'idle';
  return true;
}

/** Two commuters: each steps off one run, sits on the bench with the same seat
 * ramps as the mill rests, and boards the next. Working if they only appear or
 * disappear in the open bus doorway and never pop between standing and seated. */
function samplePassenger(
  id: string,
  hour: number,
  out: CommunityPose,
  previousSeat: CommunityPose['seat']
) {
  const commuter = COMMUTERS[id] ?? COMMUTERS['bus-arriving'];
  const { seat, kerb, round } = commuter;
  const p = sampleCommunityBus(hour).phase,
    role = commuterRole(id, hour);
  let from: Vec3Tuple = PASSENGER_DOOR,
    to: Vec3Tuple = seat.position,
    via: Vec3Tuple | undefined,
    t = 0,
    support = 0;
  out.visible = true;
  out.seated = false;
  out.rotation = seat.rotation;
  out.activity = 'idle';
  out.task = 'Waiting for Route 42';
  const walk = (a: Vec3Tuple, b: Vec3Tuple, start: number, bend?: Vec3Tuple) => {
    from = a;
    to = b;
    via = bend;
    t = Math.max(0, Math.min(1, (p - start) / easedWalkHours(a, b, bend)));
    out.rotation = Math.atan2(b[0] - a[0], b[2] - a[2]);
    out.activity = 'walking';
  };
  const seated = (amount: number) => {
    from = to = seat.position;
    out.seated = true;
    out.rotation = seat.rotation;
    out.activity = 'break';
    out.task = seat.task;
    support = 1;
    setSeatCue(out, previousSeat, seat, amount, 1);
  };
  const riseEnd = STAND_AT + COMMUNITY_SEAT_RAMP.up + COMMUNITY_SEAT_RAMP.standing;
  if (role === 'away' || (role === 'alight' && p < ALIGHT_AT)) {
    // Riding, or still on the bus: held in its doorway, out of sight.
    from = to = PASSENGER_DOOR;
    out.visible = false;
    out.rotation = Math.atan2(
      (round ?? seat.position)[0] - from[0],
      (round ?? seat.position)[2] - from[2]
    );
    out.task = 'Riding Route 42';
  } else if (role === 'alight') {
    walk(PASSENGER_DOOR, seat.position, ALIGHT_AT, round);
    out.task = 'Leaving the bus';
    if (t >= 1)
      seated(
        smoothSeat((p - ALIGHT_AT - easedWalkHours(from, to, round)) / COMMUNITY_SEAT_RAMP.down)
      );
    else {
      const segment = metresRound(from, to, round),
        window = Math.min(0.6, segment * 0.45),
        remaining = segment * (1 - easePassenger(t));
      if (remaining < window) {
        support = smoothSeat((window - remaining) / (window * 0.75));
        setSeatCue(out, previousSeat, seat, 0, support);
      }
    }
  } else if (p < STAND_AT) seated(1);
  else if (p < riseEnd) seated(1 - smoothSeat((p - STAND_AT) / COMMUNITY_SEAT_RAMP.up));
  else if (p < BOARD_AT) {
    walk(seat.position, kerb, riseEnd);
    if (t >= 1) {
      out.activity = 'idle';
      out.rotation = seat.rotation;
    } else {
      out.task = 'Walking to the kerb';
      const segment = distance(from, to),
        window = Math.min(0.55, segment * 0.45),
        travelled = segment * easePassenger(t);
      if (travelled < window) {
        support = 1 - smoothSeat((travelled - window * 0.4) / (window * 0.6));
        setSeatCue(out, previousSeat, seat, 0, support);
      }
    }
  } else {
    walk(kerb, PASSENGER_DOOR, BOARD_AT);
    out.task = 'Boarding the bus';
    // Through the doorway and on board.
    if (t >= 1) {
      out.visible = false;
      out.activity = 'idle';
      out.task = 'Riding Route 42';
    }
  }
  const eased = easePassenger(t);
  if (via && t < 1) {
    // Round a bend: the same eased metres, measured along the two sides of it.
    const first = distance(from, via),
      metres = eased * (first + distance(via, to)),
      past = metres > first,
      a = past ? via : from,
      b = past ? to : via,
      along = past ? (metres - first) / distance(via, to) : metres / first;
    for (let i = 0; i < 3; i++) out.position[i] = a[i] + (b[i] - a[i]) * along;
    out.rotation = Math.atan2(b[0] - a[0], b[2] - a[2]);
  } else for (let i = 0; i < 3; i++) out.position[i] = from[i] + (to[i] - from[i]) * eased;
  const platform = shelterFloor(out.position[0], out.position[2]);
  // Seat support settles the root onto the bench height (WorkerModel adds the
  // bus floor offset back to the soles).
  out.position[1] = platform - (PLATFORM_Y - BENCH_ROOT_Y) * support;
}

function smoothSeat(value: number) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}
function setSeatCue(
  out: CommunityPose,
  previous: CommunityPose['seat'],
  anchor: CommunityStop,
  amount: number,
  support: number
) {
  const cue = previous ?? {
    amount: 0,
    support: 0,
    position: anchor.position,
    rotation: anchor.rotation,
  };
  cue.amount = amount;
  cue.support = support;
  cue.position = anchor.position;
  cue.rotation = anchor.rotation;
  out.seat = cue;
}

export function sampleCommunityPerson(
  person: CommunityPerson,
  hour: number,
  out = createCommunityPose()
): CommunityPose {
  const previousSeat = out.seat;
  out.seat = undefined;
  out.departingDuty = undefined;
  out.aboard = undefined;
  out.coachStep = out.coachPace = out.coachSide = out.bellReach = out.lapel = undefined;
  out.ownTurn = undefined;
  if (WALKING.value <= 0) out.steps = undefined;
  if (person.role === 'Cyclist') {
    const cycle = sampleCommunityCyclist(hour);
    out.position[0] = cycle.x;
    out.position[1] = 0;
    out.position[2] = cycle.z;
    out.rotation = cycle.rotation;
    out.activity = 'walking';
    out.task = cycle.stopped >= 0 ? 'Stopping at the bakery' : 'Cycling along the village street';
    out.seated = false;
    out.visible = cycle.visible;
    return out;
  }
  if (person.id === 'village-courier') {
    const delivery = sampleCommunityDelivery(hour);
    if (ROUNDS_ON) return placeCourier(out, delivery);
    out.position[0] = delivery.x;
    out.position[1] = 0;
    out.position[2] = delivery.z;
    out.rotation = delivery.rotation;
    // Working only while gripping the cart or standing at it to check it; the
    // brief turn on the spot before taking the handle is a stance, not work.
    const sch = COMMUNITY_COURIER_SCHEDULE,
      at = communityHour(hour);
    out.activity = delivery.moving
      ? 'walking'
      : delivery.cartGrip || (at >= sch.inspect && at < sch.returning)
        ? 'working'
        : 'idle';
    out.seated = false;
    out.visible = delivery.visible;
    out.task = delivery.moving ? 'Moving the empty handcart' : 'Checking the empty return cart';
    const trip = WALKING.value > 0 ? courierTrip(at) : null;
    if (trip) {
      placeOnPlan(out, trip.plan, courierSecond(trip, at));
      // Hands off the cart before the turn away from it.
      if (!delivery.moving && !delivery.cartGrip && courierTrip(at + COURIER_LETS_GO) !== trip)
        out.activity = 'idle';
    } else out.steps = undefined;
    return out;
  }
  if (person.district === 'bus') {
    if (WALKING.value > 0 && walkPassenger(person.id, hour, out, previousSeat)) return out;
    out.steps = undefined;
    out.ownTurn = undefined;
    // ART C2: only the ride itself is left of this when C2 is on for good.
    samplePassenger(person.id, hour, out, previousSeat);
    return out;
  }
  const h = communityHour(hour);
  if (person.day) {
    // C15: a few steps indoors before the doorstep and after it, and the hours between them kept.
    const inside = DOORS_OPEN ? indoorDay(person, dayStops(person)) : null;
    const open = person.day.open - (inside?.before ?? 0);
    const close = person.day.close + (inside?.after ?? 0);
    out.visible = h >= open && h < close;
    const into = Math.max(0, Math.min(close - open, h - open));
    const stops = inside?.stops ?? dayStops(person);
    if (WALKING.value > 0) walkRoute(person, stops, into, false, out, previousSeat, routeTrip);
    // ART C2: goes when C2 is on for good.
    else sampleRoute(stops, into, false, out, previousSeat, person.district === 'commute');
    if (person.district === 'meadow' && out.task === 'At home')
      out.visible = !!inside?.passages.some((passage) => passageOpen(passage, h) > 0);
    if (!out.visible) {
      out.activity = 'idle';
      out.task = 'At home';
    }
    if (out.visible && person.district === 'commute' && !person.shuttle) walkTogether(person, out);
    if (person.mobility === 'wheelchair') seatInOwnChair(out);
    return out;
  }
  const hours = getCommunityHours(h);
  out.visible =
    person.district === 'mill' ||
    (person.role === 'Resident'
      ? hours.pubOpen
      : person.role === 'Gardener'
        ? hours.gardeningActive
        : person.role === 'Logistics'
          ? hours.deliveryActive
          : hours.shopsOpen);
  const period = routineDuration(person);
  const elapsed =
    ((((Number.isFinite(hour) ? hour : 12) + person.phase) % period) + period) % period;
  if (WALKING.value > 0)
    walkRoute(person, person.stops, elapsed, true, out, previousSeat, routeTrip);
  // ART C2: goes when C2 is on for good.
  else sampleRoute(person.stops, elapsed, true, out, previousSeat, person.district === 'mill');
  if (person.mobility === 'wheelchair') seatInOwnChair(out);
  return out;
}

/** A wheelchair user is seated in their own chair at every moment: at a table
 * they stay in it (no seat ramp onto a bench), and between stops they wheel.
 * Working if the route, its timing and its dwell activities are unchanged and
 * only the seat flags differ (agreedAdjustments.test.ts). */
function seatInOwnChair(out: CommunityPose) {
  out.seated = true;
  out.seat = undefined;
}

/** C12: the courier at a door, at the cart, or on the way from one to the other. */
function placeCourier(out: CommunityPose, delivery: CommunityDelivery) {
  const { round } = delivery;
  if (round) placeOnPlan(out, round.plan, round.on);
  else {
    out.position[0] = delivery.x;
    out.position[1] = 0;
    out.position[2] = delivery.z;
    out.rotation = delivery.rotation;
    out.steps = undefined;
    out.ownTurn = undefined;
  }
  out.activity = round?.walking ? 'walking' : 'idle';
  out.seated = false;
  out.visible = delivery.visible;
  out.task =
    !round || round.does === 'haul' || round.does === 'let-go' || round.does === 'grasp'
      ? 'On the round with the handcart'
      : 'Taking the post to a door';
  return out;
}

const villageDays = new WeakMap<CommunityPerson, readonly CommunityStop[]>();
/** Door, approach, as many whole loops of the routine as fit, the first stop
 * stretched to fill the rest, and back along the approach to arrive at the door
 * exactly at closing. Working if a resident only ever appears or leaves at a door. */
function villageDay(person: CommunityPerson): readonly CommunityStop[] {
  const cached = villageDays.get(person);
  if (cached) return cached;
  const { open, close, door, approach } = person.day!;
  const first = person.stops[0];
  const path = [door, ...approach, first.position];
  let legs = 0;
  for (let i = 1; i < path.length; i++) legs += distance(path[i - 1], path[i]);
  legs *= WALK_HOURS_PER_METRE;
  const period = routineDuration(person),
    available = close - open - 2 * legs;
  const loops = Math.max(0, Math.floor((available - first.hours) / period));
  const day = [
    stop(door, 0, 0, 'Heading out', 'walking'),
    ...approach.map(via),
    ...Array.from({ length: loops }, () => person.stops).flat(),
    { ...first, hours: available - loops * period },
    ...[...approach].reverse().map(via),
    stop(door, 0, Infinity, 'Heading home', 'idle'),
  ];
  villageDays.set(person, day);
  return day;
}

const dayStops = (person: CommunityPerson) =>
  person.district === 'commute' ? person.stops : villageDay(person);
/** Somebody's ways through their door, in and out, through the day (C15). */
export const doorsOf = (person: CommunityPerson) =>
  (person.day && indoorDay(person, dayStops(person))?.passages) || [];
/** Give the doors their day: who goes through each, and when. */
export const layOutDoors = () => setPassages(COMMUNITY_ROSTER.flatMap(doorsOf));

/** Walk `stops` at `elapsed` game hours in; `loop` routes wrap, others hold the last stop.
 * ART C2: goes, with its call sites, when C2 is on for good. */
function sampleRoute(
  stops: readonly CommunityStop[],
  elapsed: number,
  loop: boolean,
  out: CommunityPose,
  previousSeat: CommunityPose['seat'],
  anticipateDutyDeparture = false
) {
  let trip = 0,
    afterDwell = false,
    departureWindow = 0;
  routeTrip.departureInto = 0;
  for (let i = 0; i < stops.length; i++) {
    const node = stops[i],
      next = loop ? stops[(i + 1) % stops.length] : stops[i + 1];
    if (elapsed < node.hours || !next) {
      out.position[0] = node.position[0];
      out.position[1] = node.position[1];
      out.position[2] = node.position[2];
      out.rotation = node.rotation;
      out.activity = node.activity;
      out.task = node.task;
      out.seated = node.seated ?? false;
      // Release the operating pose before turning away, within the existing
      // dwell. The authored mill windows give duty blending .5 real seconds
      // at pace 120 before the turn starts. Routes, departure time and seats stay exact.
      // Working if mill duties relax in place and the first stride faces its travel.
      if (anticipateDutyDeparture && node.activity === 'working' && !node.seated && next) {
        const window = Math.min(standardSeconds(4), node.hours * 0.3);
        const remaining = node.hours - elapsed;
        if (window > 0 && remaining < window) {
          out.activity = 'idle';
          out.departingDuty = true;
          routeTrip.departureInto = window - remaining;
          const heading = Math.atan2(
            next.position[0] - node.position[0],
            next.position[2] - node.position[2]
          );
          const turn = Math.atan2(
            Math.sin(heading - node.rotation),
            Math.cos(heading - node.rotation)
          );
          out.rotation += turn * smoothSeat((window * 0.5 - remaining) / (window * 0.5));
        }
      }
      if (node.seated) {
        // At standard pace: 1.1 s down, 1.3 s up and 0.3 s standing before departure.
        // Short authored dwells reserve the same proportions without overlap.
        const down = Math.min(COMMUNITY_SEAT_RAMP.down, node.hours * 0.3);
        const up = Math.min(COMMUNITY_SEAT_RAMP.up, node.hours * 0.35);
        const margin = Math.min(COMMUNITY_SEAT_RAMP.standing, node.hours * 0.1);
        setSeatCue(
          out,
          previousSeat,
          node,
          smoothSeat(elapsed / down) *
            (1 - smoothSeat((elapsed - (node.hours - up - margin)) / up)),
          1
        );
      }
      return out;
    }
    elapsed -= node.hours;
    if (node.hours > 0) {
      trip = 0;
      afterDwell = true;
      departureWindow =
        anticipateDutyDeparture && node.activity === 'working' && !node.seated
          ? Math.min(standardSeconds(4), node.hours * 0.3)
          : 0;
    }
    const travel = walkingLegMetres(node.position, next.position) * WALK_HOURS_PER_METRE;
    if (elapsed < travel) {
      routeTrip.into = trip + elapsed;
      routeTrip.afterDwell = afterDwell;
      routeTrip.departureWindow = departureWindow;
      const t = elapsed / travel;
      for (let axis = 0; axis < 3; axis++)
        out.position[axis] = node.position[axis] + (next.position[axis] - node.position[axis]) * t;
      out.rotation = Math.atan2(
        next.position[0] - node.position[0],
        next.position[2] - node.position[2]
      );
      out.activity = 'walking';
      out.task = next.approachTask ?? next.task;
      out.seated = false;
      // Keep the original centreline and clock. Support is acquired/released
      // through visible steps around the seat, never a delayed seated slide.
      const segment = distance(node.position, next.position);
      if (next.seated && !node.seated) {
        const window = Math.min(0.6, segment * 0.45);
        const remaining = segment * (1 - t);
        if (remaining < window)
          setSeatCue(
            out,
            previousSeat,
            next,
            0,
            smoothSeat((window - remaining) / (window * 0.75))
          );
      } else if (node.seated && !next.seated) {
        const window = Math.min(0.55, segment * 0.45);
        const travelled = segment * t;
        if (travelled < window)
          setSeatCue(
            out,
            previousSeat,
            node,
            0,
            1 - smoothSeat((travelled - window * 0.4) / (window * 0.6))
          );
      }
      return out;
    }
    elapsed -= travel;
    trip += travel;
  }
  return out;
}

/** How far into its current trip the last walking route sample was, in game
 * hours, and whether that trip began at the end of a dwell. Waypoints with no
 * dwell (`via`) continue the same trip. */
const routeTrip = { into: 0, afterDwell: false, departureInto: 0, departureWindow: 0 };
/** A shown moment just inside the dwell a trip leaves from. */
const STILL_EPSILON = 1e-7;
const stillScratch = createCommunityPose();

/** The hour to show a resident at under reduced motion: the moment their current
 * trip began, until they arrive, so the body cuts from stop to stop instead of
 * gliding along a route with frozen limbs. A duty release and its trip show the
 * moment before release; other dwells show their end. A trip from a doorway (village door, bus door) or the street end
 * shows its first instant there. The cyclist waits at the street end. Vehicles
 * are not people and keep their own clocks.
 * Working if every value is at most `hour` and is constant through a trip. */
export function communityStillHour(person: CommunityPerson, hour: number): number {
  if (!Number.isFinite(hour)) return hour;
  const h = communityHour(hour);
  if (person.role === 'Cyclist') {
    const { open, close } = COMMUNITY_ACTIVITY_HOURS.cycling;
    // C12: on a foot at the bakery since the last stop there, not at the street end all day.
    if (ROUNDS_ON && h >= open && h < close) return hour - Math.max(0, h - lastStop(h) - 1e-9);
    return h >= open && h < close ? hour - (h - open) : hour;
  }
  if (ROUNDS_ON && person.id === 'village-courier') {
    const round = courierRound(h);
    if (!round) return hour;
    // At the end of what came before while she walks, and at the start of what she does standing:
    // a hair to that side of the moment between, or rounding would choose the side.
    const leaves = round.walking && round.begins > COMMUNITY_COURIER_SCHEDULE.start;
    return hour - Math.max(0, h - round.begins + (leaves ? STILL_EPSILON : -1e-9));
  }
  stillScratch.seat = undefined;
  const pose = sampleCommunityPerson(person, hour, stillScratch);
  // Frozen limbs keep the original duty heading through release and the trip.
  // Working if reduced motion cuts once at arrival, never swivels in place.
  if (pose.departingDuty) return hour - routeTrip.departureInto - STILL_EPSILON;
  if (pose.activity !== 'walking') return hour;
  // A reduced-motion passenger cannot stand at a vanished bus's threshold.
  if (person.shuttle && !routeTrip.afterDwell) return hour - routeTrip.into - STILL_EPSILON;
  if (person.id === 'village-courier') {
    const s = COMMUNITY_COURIER_SCHEDULE;
    const trip = WALKING.value > 0 ? courierTrip(h) : null;
    if (trip) return hour - (h - trip.begins) - (trip.rested ? STILL_EPSILON : 0);
    const [start, fromDwell] =
      h < s.parked
        ? [s.start, false]
        : h < s.inspect
          ? [s.stepAround, true]
          : h < s.turn
            ? [s.returning, true]
            : [s.pull, true];
    return hour - (h - start) - (fromDwell ? STILL_EPSILON : 0);
  }
  if (person.district === 'bus') {
    const p = sampleCommunityBus(hour).phase;
    const start =
      pose.task === 'Leaving the bus'
        ? ALIGHT_AT
        : pose.task === 'Boarding the bus'
          ? WALKING.value > 0
            ? passengerTripsOf(person.id).enter.begins
            : BOARD_AT
          : STAND_AT + COMMUNITY_SEAT_RAMP.up + COMMUNITY_SEAT_RAMP.standing;
    return hour - (p - start) - (start === ALIGHT_AT ? 0 : STILL_EPSILON);
  }
  return (
    hour - routeTrip.into - routeTrip.departureWindow - (routeTrip.afterDwell ? STILL_EPSILON : 0)
  );
}

/** Inspect actual mounted roots, not an empty retired workforce store. */
export function inspectCommunityPresence(scene: Pick<Object3D, 'traverse'>) {
  const people: Array<{
    id: string;
    activity: string;
    task: string;
    visible: boolean;
    position: number[];
    bodyMeshes: number;
    agreementMemberId: string | null;
    agreementState: string | null;
    agreementPresentation: string | null;
  }> = [];
  const prohibited: string[] = [];
  scene.traverse((object) => {
    if (typeof object.userData.communityId === 'string') {
      let visible = object.visible;
      let parent = object.parent;
      while (parent) {
        visible &&= parent.visible;
        parent = parent.parent;
      }
      let bodyMeshes = 0;
      object.traverse((child) => {
        if (child.type === 'SkinnedMesh') bodyMeshes++;
      });
      people.push({
        bodyMeshes,
        id: object.userData.communityId,
        activity: String(object.userData.activity ?? ''),
        task: String(object.userData.task ?? ''),
        visible,
        position: object.position.toArray(),
        agreementMemberId: object.userData.agreementMemberId ?? null,
        agreementState: object.userData.agreementState ?? null,
        agreementPresentation: object.userData.agreementPresentation ?? null,
      });
    }
    if (/^(remote-player|seated-vehicle-operator|dock-spotter)/.test(object.name))
      prohibited.push(object.name);
  });
  const ids = people.map((p) => p.id);
  return {
    passed:
      COMMUNITY_ROSTER.every((p) => ids.includes(p.id)) &&
      new Set(ids).size === COMMUNITY_ROSTER.length &&
      people.length === COMMUNITY_ROSTER.length &&
      people.every(
        (p) => p.position.every(Number.isFinite) && p.activity.length > 0 && p.bodyMeshes > 0
      ) &&
      prohibited.length === 0,
    personCount: people.length,
    sceneObjects: ids.sort(),
    people,
    prohibited,
  };
}

/** Independent empty-cart routine. No grocer order exists in the campaign, so
 * a scheduled visit has no authority to create flour or claim a delivery.
 * Working if every clock sample keeps loaded and delivered false.
 */
/** Where the west village street leaves the paved village to the north. The
 * courier and the cyclist come and go here rather than appearing mid-street. */
export const COMMUNITY_STREET_END_Z = 62;
const COURIER_X = -202.8;
/** The cart's handle trails its body by this much; the cart always points south. */
const CART_HANDLE = 1.4;
/** Handle positions: just outside the street end with the cart at it, and parked. */
const COURIER_ENTRY_Z = COMMUNITY_STREET_END_Z + CART_HANDLE;
const COURIER_PARK_Z = 33;
const COURIER_HAUL_HOURS = (COURIER_ENTRY_Z - COURIER_PARK_Z) * WALK_HOURS_PER_METRE;
/** The step around the cart's left side: 0.75 m west, then 1.4 m south beside
 * it, standing 0.35 m off the near rail (cart sides at +-0.4) so both hands can
 * rest on it while she leans over the bed (workerPose cartcheck). */
const COURIER_SIDE_OFFSET = 0.75;
const COURIER_SIDE: Vec3Tuple = [COURIER_X - COURIER_SIDE_OFFSET, 0, COURIER_PARK_Z];
const COURIER_INSPECT: Vec3Tuple = [
  COURIER_X - COURIER_SIDE_OFFSET,
  0,
  COURIER_PARK_Z - CART_HANDLE,
];
const COURIER_STEP_HOURS = (COURIER_SIDE_OFFSET + CART_HANDLE) * WALK_HOURS_PER_METRE;
/** The courier's morning, in game hours. Every leg walks forwards at walking pace;
 * the cart is gripped only while the body already faces the way it will haul.
 * Working if the courier never backs up or crabs and never turns while coupled. */
export const COMMUNITY_COURIER_SCHEDULE = (() => {
  const start = 9;
  const parked = start + COURIER_HAUL_HOURS;
  const stepAround = parked + standardSeconds(1);
  const inspect = stepAround + COURIER_STEP_HOURS;
  const returning = 10.4;
  const turn = returning + COURIER_STEP_HOURS;
  const pull = turn + standardSeconds(0.9);
  return Object.freeze({
    start,
    parked,
    stepAround,
    inspect,
    returning,
    turn,
    pull,
    gone: pull + COURIER_HAUL_HOURS,
  });
})();

/** Walk a two-leg path (corner at `via`) over `hours`; returns the heading too. */
function walkCorner(from: Vec3Tuple, via: Vec3Tuple, to: Vec3Tuple, t: number) {
  const first = distance(from, via),
    total = first + distance(via, to);
  const s = Math.max(0, Math.min(1, t)) * total;
  const [a, b, u] = s < first ? [from, via, s / first] : [via, to, (s - first) / (total - first)];
  return {
    x: a[0] + (b[0] - a[0]) * u,
    z: a[2] + (b[2] - a[2]) * u,
    rotation: Math.atan2(b[0] - a[0], b[2] - a[2]),
  };
}

const courierTrip = createCourierWalk({
  ...COMMUNITY_COURIER_SCHEDULE,
  entry: [COURIER_X, 0, COURIER_ENTRY_Z],
  handle: [COURIER_X, 0, COURIER_PARK_Z],
  side: COURIER_SIDE,
  check: COURIER_INSPECT,
});
const courierSteps = createWalkState();
const COURIER_LETS_GO = standardSeconds(1.2);

export interface CommunityDelivery {
  x: number;
  z: number;
  rotation: number;
  cartX: number;
  cartZ: number;
  visible: boolean;
  cartVisible: boolean;
  moving: boolean;
  delivered: boolean;
  loaded: boolean;
  cartGrip: 'push' | 'pull' | undefined;
  /** C12: what the courier is at; null while away. */
  round: CourierRound | null;
}
export function sampleCommunityDelivery(hour: number): CommunityDelivery {
  const h = communityHour(hour),
    s = COMMUNITY_COURIER_SCHEDULE;
  // ART C12: the empty cart's one stand, and all below, goes when C12 is on for good.
  if (ROUNDS_ON) return sampleRound(h);
  let handleZ = COURIER_PARK_Z,
    x = COURIER_X,
    z = COURIER_PARK_Z,
    rotation = Math.PI,
    moving = false,
    cartGrip: 'push' | 'pull' | undefined;
  if (h < s.start || h >= s.gone) {
    // Out of the village: both held beyond the street end, as they left or will arrive.
    handleZ = z = COURIER_ENTRY_Z;
    rotation = h < s.start ? Math.PI : 0;
    cartGrip = h < s.start ? 'push' : 'pull';
  } else if (h < s.parked) {
    handleZ = z = COURIER_ENTRY_Z - (h - s.start) / WALK_HOURS_PER_METRE;
    moving = h > s.start;
    cartGrip = 'push';
  } else if (h < s.stepAround) {
    cartGrip = 'push';
  } else if (h < s.inspect) {
    ({ x, z, rotation } = walkCorner(
      [COURIER_X, 0, COURIER_PARK_Z],
      COURIER_SIDE,
      COURIER_INSPECT,
      (h - s.stepAround) / COURIER_STEP_HOURS
    ));
    moving = true;
  } else if (h < s.returning) {
    [x, , z] = COURIER_INSPECT;
    rotation = Math.PI / 2;
  } else if (h < s.turn) {
    ({ x, z, rotation } = walkCorner(
      COURIER_INSPECT,
      COURIER_SIDE,
      [COURIER_X, 0, COURIER_PARK_Z],
      (h - s.returning) / COURIER_STEP_HOURS
    ));
    moving = true;
  } else if (h < s.pull) {
    // Turn on the spot to face the street end before taking the handle.
    rotation = 0;
  } else {
    handleZ = z = COURIER_PARK_Z + (h - s.pull) / WALK_HOURS_PER_METRE;
    rotation = 0;
    moving = true;
    cartGrip = 'pull';
  }
  // C2: the same morning in steps, the cart starting and stopping with the hands on it.
  const trip = WALKING.value > 0 ? courierTrip(h) : null;
  if (trip) {
    const at = trip.plan.sample(courierSecond(trip, h), courierSteps);
    ({ x, z, yaw: rotation } = at);
    moving = h > s.start && courierSecond(trip, h) < trip.plan.seconds;
    if (cartGrip) handleZ = z;
  }
  const cartZ = handleZ - CART_HANDLE;
  const window = h >= s.start && h < s.gone;
  return {
    x,
    z,
    rotation,
    cartX: COURIER_X,
    cartZ,
    visible: window && z <= COMMUNITY_STREET_END_Z,
    cartVisible: window && cartZ <= COMMUNITY_STREET_END_Z,
    moving,
    delivered: false,
    loaded: false,
    cartGrip,
    round: null,
  };
}

const roundSteps = createWalkState();
/** C12: from door to door with letters, parcels and flowers. They stand for no order, so the
 * cart is never `loaded` and nothing is `delivered`; what is on it is in `round`. */
function sampleRound(h: number): CommunityDelivery {
  const round = courierRound(h);
  const away = COMMUNITY_STREET_END_Z;
  if (!round)
    return {
      x: CART_X,
      z: away,
      rotation: h < COMMUNITY_COURIER_SCHEDULE.start ? PI : 0,
      cartX: CART_X,
      cartZ: away,
      visible: false,
      cartVisible: false,
      moving: false,
      delivered: false,
      loaded: false,
      cartGrip: undefined,
      round,
    };
  const at = round.plan.sample(round.on, roundSteps);
  const hauls = round.does === 'haul';
  if (hauls) round.cartZ = at.z - CART_REACH[round.grip];
  return {
    x: at.x,
    z: at.z,
    rotation: at.yaw,
    cartX: CART_X,
    cartZ: round.cartZ,
    visible: true,
    cartVisible: true,
    moving: round.walking,
    delivered: false,
    loaded: false,
    cartGrip: hauls ? round.grip : undefined,
    round,
  };
}

/** Just short of the approach: still in the tunnel, out of sight. */
const BUS_APPROACH_HOLD = BUS_APPROACH_START - 1e-6;

/** Wait at the shelter, doors open, while a truck is coming down the road or
 * leaving by it (`trafficBlocked`, southRoadTraffic's truckHoldsBusDeparture):
 * the U-turn crosses both lanes and the way back out is the northbound lane.
 * Wait in the tunnel, out of sight, while a truck is coming down the
 * southbound lane (`approachBlocked`, truckHoldsBusApproach), which the bus
 * would otherwise drive into from behind. The passenger schedule uses this
 * same delayed clock, so a held bus never leaves its boarding pedestrians
 * behind. An already-started turn or approach is never rewound.
 */
export function advanceCommunityBusClock(
  hour: number,
  elapsed: number,
  trafficBlocked: boolean,
  approachBlocked = false
): number {
  const safeElapsed = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const next = hour + safeElapsed;
  const { phase, serviceOpen } = sampleCommunityBus(next);
  const previousPhase = sampleCommunityBus(hour).phase;
  if (trafficBlocked && previousPhase <= 1.860001 && phase >= 1.86 && phase < BUS_TURN_END)
    return next - phase + 1.86;
  if (
    approachBlocked &&
    serviceOpen &&
    previousPhase < BUS_APPROACH_START &&
    phase >= BUS_APPROACH_HOLD &&
    phase < BUS_DOORS_OPEN
  )
    return next - phase + BUS_APPROACH_HOLD;
  return next;
}

const CYCLE_RADIUS = 1.2,
  CYCLE_STRAIGHT = 21;
const CYCLE_LOOP = 2 * CYCLE_STRAIGHT + 2 * Math.PI * CYCLE_RADIUS;
/** In along the southbound lane from the street end to the loop's top (z 55),
 * joining where the southbound straight begins, and out the same way on the
 * northbound lane; both legs run straight on, with no turn to make. */
const CYCLE_LEG = COMMUNITY_STREET_END_Z - 55;
const CYCLE_JOIN = CYCLE_STRAIGHT + Math.PI * CYCLE_RADIUS;
const CYCLE_LEAVE = CYCLE_STRAIGHT;
const CYCLE_LAPS = 40;
const CYCLE_ROUTE = 2 * CYCLE_LEG + CYCLE_LAPS * CYCLE_LOOP - (CYCLE_JOIN - CYCLE_LEAVE);
/** A leisurely ride of about 8.5 km/h at standard pace, gentle enough for 1.2 m
 * turns, set so whole laps fill cycling hours exactly. */
export const COMMUNITY_CYCLE_SPEED_MPS =
  (CYCLE_ROUTE * STANDARD_HOURS_PER_REAL_SECOND) /
  (COMMUNITY_ACTIVITY_HOURS.cycling.close - COMMUNITY_ACTIVITY_HOURS.cycling.open);

/** Both lanes and both turn arcs fit the existing west village cobbled street.
 * The courier's morning cart stop ends before cycling hours begin. The rider
 * comes in from the street end at opening and leaves by it at closing.
 */
export function sampleCommunityCyclist(hour: number): CyclistRound {
  // ART C12: the 21 m up and down, and all below, goes when C12 is on for good.
  if (ROUNDS_ON) return cyclistRound(communityHour(hour));
  const h = communityHour(hour),
    radius = CYCLE_RADIUS,
    straight = CYCLE_STRAIGHT,
    { open, close } = COMMUNITY_ACTIVITY_HOURS.cycling;
  const travelled =
    (Math.max(0, Math.min(close - open, h - open)) * COMMUNITY_CYCLE_SPEED_MPS) /
    STANDARD_HOURS_PER_REAL_SECOND;
  let d = (CYCLE_JOIN + travelled - CYCLE_LEG) % CYCLE_LOOP;
  let x = -203.2,
    z = 34,
    rotation = 0;
  if (travelled < CYCLE_LEG) {
    x = -200.8;
    z = COMMUNITY_STREET_END_Z - travelled;
    rotation = Math.PI;
  } else if (travelled > CYCLE_ROUTE - CYCLE_LEG) {
    z = 55 + travelled - (CYCLE_ROUTE - CYCLE_LEG);
  } else if (d < straight) z += d;
  else if ((d -= straight) < Math.PI * radius) {
    const angle = Math.PI - d / radius;
    x = -202 + radius * Math.cos(angle);
    z = 55 + radius * Math.sin(angle);
    rotation = Math.PI - angle;
  } else if ((d -= Math.PI * radius) < straight) {
    x = -200.8;
    z = 55 - d;
    rotation = Math.PI;
  } else {
    d -= straight;
    const angle = -d / radius;
    x = -202 + radius * Math.cos(angle);
    z = 34 + radius * Math.sin(angle);
    rotation = Math.PI - angle;
  }
  return {
    x,
    z,
    rotation,
    visible: h >= open && h < close,
    pedalPhase: (travelled / 2.2) * Math.PI * 2,
    lean: 0,
    down: 0,
    stopped: -1,
    wave: 0,
    waved: 0,
    look: 0,
  };
}

/** Quiet hearth rhythms, staggered per house, without adding particles or lights.
 * Working if home smoke sleeps after bedtime and commercial chimneys follow hours.
 */
export function communityChimneyLevel(
  hour: number,
  offset = 0,
  kind: 'home' | 'pub' | 'forge' = 'home'
) {
  const h = communityHour(hour),
    shift = kind === 'home' ? (offset % 1) * 0.3 : 0;
  const window = (start: number, end: number) => {
    const ramp = (x: number) => {
      const t = Math.max(0, Math.min(1, x / 0.4));
      return t * t * (3 - 2 * t);
    };
    return ramp(h - start - shift) * ramp(end + shift - h);
  };
  return kind === 'pub'
    ? window(11, 23)
    : kind === 'forge'
      ? window(8, 18)
      : Math.max(window(5, 9), window(16, 23));
}
