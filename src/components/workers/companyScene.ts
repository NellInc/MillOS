/**
 * The residents' company (company.ts), stepped once a frame by CommunityLife after
 * everybody has this frame's pose: what each may do now, who gave way to whom, and
 * what they look at in a stop.
 */
import type { Object3D } from 'three';
import { FORKLIFT_CREW_SITES } from '../../constants/forkliftCrewLayout';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import { forkliftCrewLive } from '../../stores/forkliftCrewStore';
import { flourTestEase } from './flourTest';
import {
  createCompany,
  createVisitor,
  raiseHand,
  stepCompany,
  stepVisitor,
  type Company,
  type Place,
} from './company';
import { WALK_VISITOR } from './workerPose';
import type { WorkerAppearance, WorkerMotionState } from './workerTypes';

interface Resident {
  readonly person: CommunityPerson;
  readonly pose: CommunityPose;
  readonly motion: WorkerMotionState;
  readonly appearance: WorkerAppearance;
  readonly hour: number;
  readonly rain: { readonly open: number; readonly mounted?: boolean } | null;
}
export interface CompanyFrame {
  /** Render seconds; the game's own time may be held by a stop. */
  delta: number;
  moving: boolean;
  stopped: boolean;
  cut: boolean;
  eye: Place;
  coach: { visible: boolean; doorsOpen: boolean; x: number; z: number };
  /** The tag of the machine that stopped, or what else the stop is called. */
  machineId: string | null;
  machines: readonly { id: string; position: readonly [number, number, number] }[];
  /** B7: what everybody in the hall can see of the trouble, in place of a machine. */
  sight?: Place | null;
}
/** Whoever stands so near a stop looks at it; past that they only stand and breathe. */
const HEARD = 48;
const WAITS_FOR_COACH = 'Waiting for Route 42';

/** Two at the kerb have come with something to carry. */
const LUGGAGE: Readonly<Record<string, NonNullable<WorkerAppearance['bag']>>> = {
  'bus-arriving': { cut: 'rucksack', dye: '#3f5a66' },
  'bus-departing': { cut: 'satchel', dye: '#7c4a2c' },
};
export const withLuggage = (id: string, appearance: WorkerAppearance): WorkerAppearance =>
  LUGGAGE[id] && !appearance.bag ? { ...appearance, bag: LUGGAGE[id] } : appearance;

const place = () => ({ x: 0, y: 0, z: 0 });

export function createCompanyScene(
  residents: readonly Resident[],
  switches: { manners: boolean; stops: boolean }
) {
  const visitor = createVisitor();
  const all: Company[] = residents.map(({ person, appearance }) =>
    createCompany(person.id, appearance.heightScale, appearance.bodyScale)
  );
  const machine = residents.map(place);
  const colleague = residents.map(place);
  const coach = place();
  const spot = place();
  const gave = new Map<string, boolean>();
  let stopped = false;
  let seen: Place | null = null;

  /** What each looks at: the smoke under the roof, the machine that is named, or the nearest one. */
  function stopBegins(
    { machineId, machines, sight }: CompanyFrame,
    roots: readonly (Object3D | null)[]
  ) {
    const named = machines.find(({ id }) => id === machineId);
    residents.forEach((resident, i) => {
      const { now } = all[i];
      const root = roots[i];
      now.stoppedAt = now.colleague = null;
      if (!root || !resident.pose.visible) return;
      let best = HEARD;
      for (const { id, position } of machines) {
        if (named && id !== named.id) continue;
        const away = Math.hypot(position[0] - root.position.x, position[2] - root.position.z);
        if (away >= best) continue;
        best = away;
        machine[i].x = position[0];
        // Upstairs they are looked up at, and never at their feet.
        machine[i].y = position[1] + 1.9;
        machine[i].z = position[2];
        now.stoppedAt = machine[i];
      }
      if (
        sight &&
        resident.person.district === 'mill' &&
        Math.hypot(sight.x - root.position.x, sight.z - root.position.z) < HEARD
      )
        now.stoppedAt = Object.assign(machine[i], { x: sight.x, y: sight.y, z: sight.z });
      best = 11;
      residents.forEach((other, k) => {
        const there = roots[k];
        if (k === i || !there || !other.pose.visible) return;
        const away = there.position.distanceTo(root.position);
        if (away >= best || away < 0.6) return;
        best = away;
        colleague[i].x = there.position.x;
        colleague[i].y = there.position.y + (other.pose.seated ? 1.2 : 1.6);
        colleague[i].z = there.position.z;
        now.colleague = colleague[i];
      });
    });
  }

  /** A forklift that has just stopped for somebody: its driver's hand, then theirs. */
  function giveWay(roots: readonly (Object3D | null)[]) {
    for (const { forkliftId, operatorId } of FORKLIFT_CREW_SITES) {
      const { controls, vehicle } = forkliftCrewLive(forkliftId);
      const giving = !!controls?.giving;
      const before = gave.get(forkliftId) ?? giving;
      if (giving !== before || !gave.has(forkliftId)) gave.set(forkliftId, giving);
      if (!giving || before || !vehicle) continue;
      const driver = residents.findIndex(({ person }) => person.id === operatorId);
      if (driver < 0 || !residents[driver].motion.drive) continue;
      const ahead = (x: number, z: number) => {
        const dx = x - vehicle.x;
        const dz = z - vehicle.z;
        const away = Math.hypot(dx, dz);
        const forward = dx * Math.sin(vehicle.heading) + dz * Math.cos(vehicle.heading);
        return away < 8 && forward > 0.2 * away ? away : Infinity;
      };
      let nearest = ahead(visitor.x, visitor.z) + Number(Math.abs(visitor.y - 1.7) > 1.2) * 99;
      let who = -1;
      residents.forEach((other, k) => {
        const root = roots[k];
        if (k === driver || !root || !other.pose.visible || other.motion.drive) return;
        const away = ahead(root.position.x, root.position.z);
        if (away >= nearest) return;
        nearest = away;
        who = k;
      });
      if (!(nearest < 99)) continue;
      const walker = who < 0 ? null : roots[who];
      spot.x = walker ? walker.position.x : visitor.x;
      spot.y = walker ? walker.position.y + 1.6 : visitor.y;
      spot.z = walker ? walker.position.z : visitor.z;
      if (!raiseHand(all[driver], spot, 0.1) || who < 0) continue;
      spot.x = vehicle.x;
      spot.y = vehicle.y + 1.7;
      spot.z = vehicle.z;
      raiseHand(all[who], spot, 0.7);
    }
  }

  return {
    all,
    /** Before a frame places its own work in somebody's hands. */
    release(i: number) {
      const { motion } = residents[i];
      if (motion.labTest === all[i].hands) motion.labTest = undefined;
    },
    clear() {
      residents.forEach(({ motion }, i) => {
        motion.bearing = undefined;
        if (motion.labTest === all[i].hands) motion.labTest = undefined;
      });
    },
    step(frame: CompanyFrame, roots: readonly (Object3D | null)[]) {
      const time = Number.isFinite(frame.delta) ? Math.max(0, Math.min(0.1, frame.delta)) : 0;
      const runs = frame.moving || frame.stopped;
      stepVisitor(visitor, frame.eye, time);
      const sight = frame.sight ?? null;
      if (frame.stopped && (!stopped || sight !== seen)) stopBegins(frame, roots);
      stopped = frame.stopped;
      seen = sight;
      if (switches.manners && frame.moving) giveWay(roots);
      coach.x = frame.coach.x;
      coach.y = 2;
      coach.z = frame.coach.z;
      const comes = frame.coach.visible && !frame.coach.doorsOpen;
      for (let i = 0; i < residents.length; i++) {
        const { person, pose, motion, hour, rain } = residents[i];
        const company = all[i];
        const root = roots[i];
        if (!root) continue;
        const { now } = company;
        const wheels = person.mobility === 'wheelchair';
        const work = motion.labTest;
        const rides = !!pose.aboard || !!motion.cartGrip || (!!motion.cycling && !wheels);
        now.dt = runs ? time : 0;
        now.cut = frame.cut;
        now.shown = motion.enabled && !rides;
        now.clock = hour * 120;
        now.x = root.position.x;
        now.y = root.position.y;
        now.z = root.position.z;
        now.yaw = root.rotation.y;
        const seated = !!motion.seated || (motion.seat?.support ?? 0) > 0.5;
        now.stance = wheels
          ? 'wheels'
          : seated
            ? 'sitting'
            : person.mobility === 'long-cane'
              ? 'cane'
              : 'standing';
        now.driving = !!motion.drive;
        now.walking = motion.activity === 'walking' || motion.groundSpeed > 0.1;
        now.planted = !!motion.steps && !seated && !now.walking && !motion.seat;
        now.work = work ? flourTestEase(work) : motion.activity === 'working' ? 0.7 : 0;
        now.workLean = work ? work.state.lean : 0;
        now.workTwist = work ? work.state.twist : 0;
        now.waiting =
          !work &&
          !now.driving &&
          !motion.briefing &&
          !motion.greeting &&
          !(rain && rain.open > 0 && !rain.mounted) &&
          (motion.activity === 'idle' || motion.activity === 'break');
        now.engaged = !!motion.greeting || !!motion.briefing || motion.encounterId === WALK_VISITOR;
        now.stopped = frame.stopped;
        now.coach =
          comes && person.district === 'bus' && pose.task === WAITS_FOR_COACH ? coach : null;
        stepCompany(company, visitor, switches);
        const { bearing, hands } = company;
        motion.bearing = bearing;
        // Their eyes are on you, not on whoever goes by.
        if (company.met >= 0 && motion.encounterId !== WALK_VISITOR) motion.encounterId = null;
        if (!work && ((hands.left ?? 0) > 0 || (hands.right ?? 0) > 0)) motion.labTest = hands;
        if (motion.drive) {
          const { drive } = motion;
          drive.lookYaw += (bearing.yaw - drive.lookYaw) * bearing.look;
          drive.lookPitch = (bearing.pitch - 0.06) * bearing.look + bearing.nod;
        }
      }
    },
  };
}
export type CompanyScene = ReturnType<typeof createCompanyScene>;
