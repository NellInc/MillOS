/** What the work at a mill post adds to a body the roster has placed (art entry C1). */
import { WORK_POSTS } from '../../constants/workPosts';
import { artOn } from '../../runtime/artSwitches';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import {
  CHEER_SECONDS,
  createPostCue,
  hasPost,
  postSecond,
  stepPost,
  type PostCue,
  type PostJobName,
} from './postJobs';
import type { WorkerMotionState } from './workerTypes';

export interface PostFrame {
  readonly delta: number;
  readonly cut: boolean;
  readonly emergency: boolean;
}
export interface PostActor {
  hands(
    pose: CommunityPose,
    motion: WorkerMotionState,
    response: { readonly activity: string; readonly task: string },
    hour: number,
    frame: PostFrame
  ): PostCue | undefined;
}

/** People at one kind of post start its job at different moments. */
const OWN: Readonly<Record<string, number>> = {
  'mill-west-relief': 9,
  'mill-east-round': 17,
  'mill-east-relief': 23,
};
const BAKER = 'village-baker';

export function postActor(person: CommunityPerson): PostActor | null {
  if (!artOn('C1') || !hasPost(person.id)) return null;
  const cue = createPostCue();
  const wheels = person.mobility === 'wheelchair';
  // The baker's flour: seen to be missing, and the second at which it came.
  let without = false;
  let came = -1;
  return {
    hands(pose, motion, response, hour, { delta, cut, emergency }) {
      const free =
        pose.visible &&
        !motion.inspection &&
        !motion.briefing &&
        !motion.seat &&
        !(pose.seated && !wheels) &&
        !emergency;
      let job: PostJobName | null | undefined;
      let since: number | undefined;
      if (person.id === BAKER) {
        const waiting = response.task.startsWith('Waiting for');
        const now = postSecond(hour);
        const [x, , z] = WORK_POSTS.counter.stand;
        const behind = Math.hypot(pose.position[0] - x, pose.position[2] - z) < 0.12;
        if (waiting) {
          without = true;
          came = -1;
        } else if (without) {
          without = false;
          came = cut ? -1 : now;
        }
        const glad = came >= 0 ? now - came : -1;
        if (glad > CHEER_SECONDS || glad < 0) came = -1;
        job = free && pose.activity !== 'walking' && came >= 0 ? 'cheer' : null;
        if (job) since = glad;
        else if (free && waiting && behind) job = 'waiting';
      }
      return stepPost(cue, {
        id: person.id,
        x: pose.position[0],
        z: pose.position[2],
        hour,
        working: free && motion.activity === 'working',
        own: OWN[person.id] ?? 0,
        delta,
        cut,
        stopped: emergency,
        wheels,
        reach: wheels ? (motion.wheelReach ?? 0) : 1,
        job,
        since,
      });
    },
  };
}
