/**
 * OUT OF THE RAIN (art entry C11). The neighbour outside the pub gets up, puts the mug
 * back on the table and goes to stand under the eaves by the inn's door; the gardener
 * leaves the beds and stands with their back to the tool shed. Both come back when it is
 * dry and their own day has them there long enough to walk to it.
 *
 * Their hours are not touched: the walk is laid over the pose the roster has given, on the
 * steps everybody walks with (`footsteps.ts`), and a jump of the clock finds them already
 * there or already back.
 */
import {
  createCommunityPose,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
  type CommunityPerson,
  type CommunityPose,
} from '../../simulation/communityLife';
import { SEAT_STAND, WalkPlan, type Standing } from '../../simulation/footsteps';
import { placeOnPlan } from '../../simulation/routeWalking';
import { walkStyleOf } from '../../simulation/walkStyles';
import { helpingsOf, PUB_SITTER } from '../../simulation/pubBread';
import { WET_DAY, wetAnswer } from './wetDayPlan';

type Spot = readonly [x: number, z: number];
interface Refuge {
  /** World metres, and which way they look out. */
  readonly at: Spot;
  readonly yaw: number;
  readonly task: string;
  /** From where the rain finds them. */
  readonly from: (x: number, z: number, seated: boolean) => readonly Spot[];
  /** Whether they are on their own ground, and not on the way in or out of a door. */
  readonly out: (x: number, z: number) => boolean;
}
const EAST = Math.PI / 2;
const VX = -190;
const REFUGES: Readonly<Record<string, Refuge>> = {
  'village-neighbour': {
    // Between the door and the first of the two barrels, under the thatch.
    at: [VX - 21.4, -14.52],
    yaw: EAST - 0.12,
    task: 'Sheltering by the inn door',
    from: (_x, _z, seated) =>
      seated
        ? [
            [VX - 18.1, -15],
            [VX - 19.9, -14.9],
          ]
        : [
            [VX - 16, -12.3],
            [VX - 16, -14.4],
            [VX - 18.1, -15],
            [VX - 19.9, -14.9],
          ],
    out: (x, z) => x > VX - 18.3 && z > -13.4,
  },
  'village-gardener': {
    at: [VX - 27.47, 11.35],
    yaw: EAST,
    task: 'Pausing garden work in the rain',
    from: () => [
      [VX - 25.35, 9],
      [VX - 27.1, 9],
    ],
    out: (x) => x > VX - 25.6,
  },
};
/** Seconds: to stand up from a seat, to sit down, and stood at home before the work begins again. */
const RISE = 1.3;
const SIT = 1.1;
const SETTLED = 4;
/** The mug is put back in the last of the sitting: `mugAtPub.ts` has it 0.75 s after they are up. */
const PUTTING_BACK = 1.6;
const SECOND = STANDARD_HOURS_PER_REAL_SECOND;
const ease = (t: number) => {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
};

export interface ShelterNow {
  readonly wet: boolean;
  /** The person's own hour. */
  readonly hour: number;
  /** Seconds since the last call, none while the clock is held. */
  readonly elapsed: number;
  /** No walk: they are where the weather would have them. */
  readonly cut: boolean;
  /** The clock stands: a change of weather now is one of the place, not of the day. */
  readonly held: boolean;
}

export class WetShelter {
  phase: 'home' | 'rising' | 'going' | 'there' | 'back' | 'sitting' = 'home';
  private second = 0;
  /** Seconds of the last weather. */
  private since = 0;
  private wet: boolean | null = null;
  private plan: WalkPlan | null = null;
  private readonly ahead = createCommunityPose();
  private readonly refuge: Refuge;
  private readonly after: number;
  private readonly stays: readonly { readonly from: number; readonly until: number }[];

  constructor(private readonly person: CommunityPerson) {
    this.refuge = REFUGES[person.id];
    this.after = wetAnswer(person.id)?.after ?? 1;
    this.stays = person.id === PUB_SITTER ? helpingsOf(person) : [];
  }

  private walk(points: readonly Spot[], from: Standing, to: Standing) {
    let at = 0;
    const kept = points.filter(
      ([x, z], i) =>
        !i || i === points.length - 1 || Math.hypot(x - points[0][0], z - points[0][1]) > 0.45
    );
    this.plan = new WalkPlan({
      points: kept.map(([x, z], i) => {
        if (i) at += Math.hypot(x - kept[i - 1][0], z - kept[i - 1][1]) / 1.25;
        return { x, y: 0, z, at };
      }),
      from,
      to,
      style: walkStyleOf(this.person.id),
      free: true,
    });
    this.second = 0;
    return this.plan;
  }

  /** Lay the shelter over a pose just sampled. Gives true while it holds the person. */
  apply(pose: CommunityPose, now: ShelterNow): boolean {
    const { refuge } = this;
    const { wet } = now;
    const cut = now.cut || this.wet === null || (now.held && wet !== this.wet);
    this.since = wet === this.wet && !cut ? this.since + now.elapsed : 0;
    this.wet = wet;
    const [x, , z] = pose.position;
    const own = refuge.out(x, z) && pose.visible;
    if (cut || !pose.visible) {
      this.phase = wet && own ? 'there' : 'home';
      if (this.phase === 'there') this.walk(this.way(pose), { yaw: null }, { yaw: refuge.yaw });
      this.second = Infinity;
    } else this.second += now.elapsed;
    if (this.phase === 'home') {
      if (!wet || !own || this.since < this.after) return false;
      const seat = pose.seated;
      this.walk(this.way(pose), { yaw: pose.rotation, seat }, { yaw: refuge.yaw });
      this.phase = seat ? 'rising' : 'going';
    }
    if (this.phase === 'rising') {
      if (this.second < PUTTING_BACK) {
        const up = ease((this.second - (PUTTING_BACK - RISE)) / RISE);
        this.lift(pose, 1 - up);
        return true;
      }
      this.second -= PUTTING_BACK;
      this.phase = 'going';
    }
    const plan = this.plan!;
    if (this.phase === 'going' && this.second >= plan.seconds) this.phase = 'there';
    if (
      this.phase === 'there' &&
      !wet &&
      this.since > this.after + 2.5 &&
      this.mayReturn(pose, now)
    ) {
      this.phase = 'back';
      const home = [...this.way(pose)].reverse();
      this.walk(home, { yaw: refuge.yaw }, { yaw: pose.rotation, seat: pose.seated });
    }
    if (this.phase === 'back' && this.second >= this.plan!.seconds) {
      this.second -= this.plan!.seconds;
      this.phase = pose.seated ? 'sitting' : 'home';
      if (this.phase === 'home') return false;
    }
    if (this.phase === 'sitting') {
      if (this.second >= SIT) {
        this.phase = 'home';
        return false;
      }
      this.lift(pose, ease(this.second / SIT));
      return true;
    }
    const there = this.phase === 'there';
    pose.seated = false;
    pose.seat = undefined;
    placeOnPlan(pose, this.plan!, there ? Infinity : this.second);
    pose.activity = there ? 'idle' : 'walking';
    pose.task = there ? refuge.task : 'Walking between duties';
    return true;
  }

  /** The hour their mug and bread go by: put away as they rise, taken again once they sit. */
  mugHour(hour: number): number {
    const day = ((hour % 24) + 24) % 24;
    const stay = this.stays.find(({ from, until }) => day >= from && day < until);
    if (!stay || this.phase === 'home') return hour;
    if (this.phase === 'rising') return stay.until + (this.second - 0.9) * SECOND;
    if (this.phase === 'sitting') return stay.from + this.second * SECOND;
    // Between two sittings the mug stands on the table.
    return stay.until + 60 * SECOND;
  }

  private way({ position: [x, , z], rotation, seated }: CommunityPose): Spot[] {
    const start: Spot = seated
      ? [x + SEAT_STAND * Math.sin(rotation), z + SEAT_STAND * Math.cos(rotation)]
      : [x, z];
    return [start, ...this.refuge.from(x, z, seated), this.refuge.at];
  }

  /** Between the seat (1) and standing before it (0). */
  private lift(pose: CommunityPose, amount: number) {
    if (!pose.seat) return;
    const { position, rotation } = pose.seat;
    pose.position[0] = position[0] + SEAT_STAND * Math.sin(rotation) * (1 - amount);
    pose.position[2] = position[2] + SEAT_STAND * Math.cos(rotation) * (1 - amount);
    pose.seat.amount = amount;
  }

  /** Home is where they would be now, and still are when they have walked there and settled. */
  private mayReturn(pose: CommunityPose, now: ShelterNow): boolean {
    const [x, , z] = pose.position;
    if (!this.refuge.out(x, z) || pose.activity === 'walking') return false;
    const back = this.way(pose);
    let metres = 0;
    for (let i = 1; i < back.length; i++)
      metres += Math.hypot(back[i][0] - back[i - 1][0], back[i][1] - back[i - 1][1]);
    const seconds = metres / 1.25 + 5 + SIT + SETTLED;
    const then = sampleCommunityPerson(this.person, now.hour + seconds * SECOND, this.ahead);
    return (
      then.visible &&
      then.seated === pose.seated &&
      Math.hypot(then.position[0] - x, then.position[2] - z) < 0.01
    );
  }
}

/** For whoever goes in out of the rain; null for everybody else. */
export const wetShelterOf = (person: CommunityPerson) =>
  WET_DAY && wetAnswer(person.id)?.shelters ? new WetShelter(person) : null;
