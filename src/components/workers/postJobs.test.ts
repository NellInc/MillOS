/** C1: hands that work the thing in front of them (`postJobs.ts`, `galleryStretch.ts`). */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ROUND_LANE, ROUND_POST, ROUND_STOPS, WORK_POSTS } from '../../constants/workPosts';
import {
  CHAIR_BACK,
  createGalleryStretch,
  stepGalleryStretch,
  STRETCH_FOR,
  STRETCH_FROM,
  STRETCH_ROUND,
  stretchSecond,
} from './galleryStretch';
import {
  CHEER_SECONDS,
  createPostCue,
  POST_JOBS,
  postJobAt,
  ROUND_REACH,
  samplePostJob,
  stepPost,
  type PostJobName,
  type PostMoment,
} from './postJobs';

const jobs = Object.keys(POST_JOBS) as PostJobName[];
const STEP = 0.05;

describe('jobs at the posts', () => {
  it('has a hand on something real for more than half of every job', () => {
    for (const name of jobs.filter((job) => job !== 'cheer')) {
      const { busy, seconds } = POST_JOBS[name];
      let on = 0;
      for (let t = 0; t < seconds; t += STEP)
        if (busy.some(([a, b]) => t >= a && t < b)) on += STEP;
      expect(on / seconds, name).toBeGreaterThan(0.5);
    }
  });

  it('asks nobody to reach further than an arm, or to jump, all the way round', () => {
    for (const name of jobs) {
      const job = POST_JOBS[name];
      const sitting = name === 'roundSeated';
      const cue = createPostCue();
      const before = { left: [NaN, 0, 0], right: [NaN, 0, 0] };
      for (let t = 0; t <= job.seconds * 1.1; t += STEP) {
        samplePostJob(job, t, cue.state);
        const shoulder = sitting ? 1.02 : 1.42;
        for (const side of ['left', 'right'] as const) {
          const { x, y, z, curl } = cue.state[side];
          const across = side === 'left' ? 0.17 : -0.17;
          // The back brings the shoulders forward by its lean.
          const ahead = 0.42 * Math.sin(cue.state.lean);
          const far = Math.hypot(x - across, y - shoulder, z - ahead);
          expect(far, `${name} ${side} at ${t.toFixed(2)}`).toBeLessThan(0.77);
          expect(curl).toBeGreaterThanOrEqual(0);
          const [px, py, pz] = before[side];
          if (Number.isFinite(px))
            expect(Math.hypot(x - px, y - py, z - pz), `${name} ${side} ${t}`).toBeLessThan(0.13);
          before[side] = [x, y, z];
        }
      }
    }
  });

  it('keeps the work of somebody seated in front of them, off the hips and the chair', () => {
    const cue = createPostCue();
    const { seconds } = POST_JOBS.roundSeated;
    for (let t = 0; t < seconds; t += STEP) {
      samplePostJob(POST_JOBS.roundSeated, t, cue.state);
      for (const side of ['left', 'right'] as const) {
        expect(cue.state[side].z).toBeGreaterThan(0.15);
        expect(cue.state[side].y).toBeGreaterThan(0.6);
      }
    }
  });

  it('puts the instrument post where the rounds reach for it', () => {
    expect(ROUND_REACH.foot).toBeCloseTo(ROUND_LANE - ROUND_POST.x, 6);
    for (const part of [ROUND_REACH.gauge, ROUND_REACH.valve, ROUND_REACH.drain])
      expect(part[2]).toBeLessThan(ROUND_REACH.foot);
  });
});

describe('taking the work up', () => {
  const [x, , z] = WORK_POSTS.millWest.stand;
  const now: PostMoment = {
    id: 'mill-operator-west',
    x,
    z,
    hour: 13,
    working: true,
    own: 0,
    delta: 0.1,
    cut: false,
    stopped: false,
    reach: 1,
    wheels: false,
  };

  it('starts only at the stand, eases in, and lets go in time for a safety stop', () => {
    const cue = createPostCue();
    expect(stepPost(cue, { ...now, x: x + 1 })).toBeUndefined();
    expect(stepPost(cue, now)!.weight).toBeCloseTo(0.1 / 1.1, 5);
    for (let i = 0; i < 20; i++) stepPost(cue, now);
    expect(cue.weight).toBe(1);
    for (let i = 0; i < 4; i++) stepPost(cue, { ...now, working: false, stopped: true });
    expect(cue.weight).toBe(0);
    expect(cue.job).toBeNull();
  });

  it('gives a wheelchair user the seated job, once the hands are off the rims', () => {
    const side = ROUND_STOPS.relief[0];
    expect(postJobAt('mill-east-relief', ROUND_LANE, side, true)).toBe('roundSeated');
    const at = { ...now, id: 'mill-east-relief', x: ROUND_LANE, z: side, wheels: true };
    const cue = createPostCue();
    expect(stepPost(cue, { ...at, reach: 0.4 })).toBeUndefined();
    expect(stepPost(cue, at)!.job).toBe('roundSeated');
  });

  it('is glad of the flour once, and then has the hands free for the bread', () => {
    const cue = createPostCue();
    const baker = { ...now, id: 'village-baker', job: 'cheer' as const };
    for (let t = 0; t < CHEER_SECONDS; t += 0.1) stepPost(cue, { ...baker, since: t });
    expect(cue.weight).toBe(1);
    for (let i = 0; i < 12; i++) stepPost(cue, { ...baker, job: null });
    expect(cue.job).toBeNull();
  });
});

describe('the gallery staff on their feet', () => {
  it('never leaves the screens with nobody at them', () => {
    for (let t = 0; t < STRETCH_ROUND; t++)
      expect(stretchSecond(1, t) >= 0 && stretchSecond(-1, t) >= 0).toBe(false);
  });

  it('sits back down at an alarm, hands on the desk first, and jumps nowhere', () => {
    const s = createGalleryStretch();
    const start = STRETCH_FROM[1];
    let last = { y: NaN, back: 0, amount: 1 };
    for (let t = 0; t < STRETCH_FOR + 12; t += STEP) {
      const away = stepGalleryStretch(s, 1, start + t, t < 14, STEP, false);
      if (away && s.taken === 1) {
        if (Number.isFinite(last.y))
          expect(Math.abs(s.hands.state.right.y - last.y)).toBeLessThan(0.13);
        last.y = s.hands.state.right.y;
      }
      expect(Math.abs(s.back - last.back)).toBeLessThan(0.03);
      expect(Math.abs(s.seat.amount - last.amount)).toBeLessThan(0.06);
      if (s.seat.amount > 0.01 && s.seat.amount < 0.99) expect(s.free).toBe(0);
      last = { ...last, back: s.back, amount: s.seat.amount };
      if (t > 8 && t < 14) expect([s.seat.amount, s.back]).toEqual([0, CHAIR_BACK]);
    }
    expect([s.taken, s.back, s.seat.amount]).toEqual([0, 0, 1]);
  });
});

describe('with C1 off', () => {
  let off: { postActor: typeof import('./postActors').postActor; solids: number; on: boolean };
  beforeAll(async () => {
    window.history.replaceState({}, '', '/?terms=none');
    vi.resetModules();
    const { postActor } = await import('./postActors');
    const posts = await import('../../constants/workPosts');
    off = { postActor, solids: posts.WORK_POST_SOLIDS.length, on: posts.WORK_POSTS_ON };
  });
  it('changes nobody and puts nothing on the floor', () => {
    expect(off.postActor({ id: 'mill-packer' } as never)).toBeNull();
    expect([off.solids, off.on]).toEqual([0, false]);
  });
});
