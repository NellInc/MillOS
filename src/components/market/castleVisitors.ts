/**
 * The castle's guide with company, and the few who came up to look (art entry
 * F5). They stand where `keepers.ts` puts everybody at their work, in the same
 * way: no names, no numbers. The guide is C10's keeper of the castle, moved from
 * inside the gate to the fountain.
 */
import { artOn } from '../../runtime/artSwitches';
import { CASTLE_COURT_HEIGHT } from '../../constants/castleAccess';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { castleWorldPosition } from '../../utils/castleNavigation';
import type { FlourTestState } from '../workers/flourTest';
import type { WorkerAppearance } from '../workers/workerTypes';
import type { Keeper } from './keepers';
import { bump, ease, mirror, put, SIDE, telling, wave, type Grip } from './marketHands';

const LEFT_SIDE = mirror(SIDE);
const RING_DOWN: Grip = [0.27, 0.86, 0.09, 0.05, -0.97, 0.2, -1, 0, 0, 0.8];
/** An open hand toward what is being told of, first the swan, then the tower behind. */
const OFFER: Grip = [-0.42, 1.16, 0.36, -0.45, 0.1, 0.86, 0.35, 0.9, 0, 0.1];
const POINT_UP: Grip = [-0.42, 1.72, 0.26, -0.42, 0.88, 0.2, 0.6, 0.2, -0.75, 0.3];
export function guideHands(out: FlourTestState, seconds: number) {
  const t = seconds % 26;
  put(out.left, RING_DOWN, RING_DOWN, 0);
  put(out.right, SIDE, SIDE, 0);
  const offers = bump(t, 1, 8, 0.8) + bump(t, 17.4, 23, 0.8);
  ease(out.right, OFFER, Math.min(1, offers));
  out.right.y += offers * 0.05 * wave(t, 1.8);
  out.right.x -= offers * 0.05 * (0.5 + 0.5 * wave(t, 3.1));
  const up = bump(t, 9.4, 15.6, 1);
  ease(out.right, POINT_UP, up);
  out.lean = 0.02;
  out.twist = -0.1 * offers - 0.16 * up;
  // From one listener to the other, up along the arm, and back.
  out.lookYaw = 0.3 * bump(t, 2.4, 5.4, 0.7) - 0.3 * bump(t, 18, 21, 0.7) - 0.45 * up;
  out.lookPitch = 0.03 - 0.36 * up;
}

const FOLDED: Grip = [-0.02, 1.1, 0.27, 0.93, -0.06, 0.2, 0.1, -0.95, -0.2, 0.4];
/** Listens with folded hands; looks up where the guide points. */
function listening(late: number, side: number) {
  return (out: FlourTestState, seconds: number) => {
    const t = (seconds + 26 - late) % 26;
    put(out.right, FOLDED, FOLDED, 0);
    put(out.left, mirror(FOLDED), mirror(FOLDED), 0);
    out.left.y -= 0.045;
    out.lean = 0.02;
    const up = bump(t, 9.8, 15.4, 0.8);
    out.twist = 0.08 * side * up;
    out.lookYaw = 0.5 * side * up;
    out.lookPitch =
      0.02 - 0.42 * up + 0.1 * bump(t, 6, 6.8, 0.3) + 0.09 * bump(t, 20.4, 21.1, 0.28);
  };
}

const BROW: Grip = [-0.09, 1.555, 0.17, 0.95, 0.12, 0.24, 0, -0.9, 0.35, 0.12];
const ON_RAIL: Grip = [0.24, 1.03, 0.36, -0.15, -0.2, 0.96, 0, -1, -0.15, 0.4];
const OUT_THERE: Grip = [-0.26, 1.42, 0.56, -0.12, 0.08, 0.99, 0.75, 0.6, 0, 0.35];
/** At the balustrade: a hand to the sun, then something pointed out far off. */
function lookout(late: number) {
  return (out: FlourTestState, seconds: number) => {
    const t = (seconds + late) % 22;
    put(out.left, ON_RAIL, ON_RAIL, 0);
    put(out.right, mirror(ON_RAIL), mirror(ON_RAIL), 0);
    ease(out.right, BROW, bump(t, 2, 9.4, 1));
    const points = bump(t, 11, 15.6, 0.8);
    ease(out.right, OUT_THERE, points);
    out.lean = 0.1 - 0.05 * points;
    out.twist = 0.08 * points;
    out.lookYaw = 0.32 * bump(t, 5, 10.4, 1.4) - 0.3 * bump(t, 17, 21.4, 1.2);
    out.lookPitch = 0.04;
  };
}
/** By the water: one tells, the other looks at the swan and back. */
const byTheWater = (first: boolean) => (out: FlourTestState, seconds: number) => {
  put(out.left, first ? LEFT_SIDE : mirror(FOLDED), LEFT_SIDE, 0);
  put(out.right, SIDE, SIDE, 0);
  out.lean = out.twist = 0;
  telling(out, seconds + 3, first);
  const up = bump(seconds % 17, 9, 13.6, 0.9);
  out.lookYaw += (first ? -0.7 : 0.7) * up;
  out.lookPitch -= 0.26 * up;
};

const at = (x: number, z: number, facing: number): Pick<Keeper, 'at' | 'yaw'> => ({
  at: castleWorldPosition(x, CASTLE_COURT_HEIGHT, z),
  yaw: SITE_LAYOUT.landmarks.castle.rotation[1] + facing,
});
const COURT_HOURS = [[9, 18]] as const;
/** Some stay on the terrace for the evening light. */
const TERRACE_HOURS = [[9.5, 20]] as const;

/** Where the guide stands with F5 on, over what `keepers.ts` says of him. */
export const GUIDE: Partial<Keeper> = artOn('F5')
  ? { ...at(5.55, 4.95, 0.4), hands: guideHands }
  : {};
export const CASTLE_VISITORS: readonly Keeper[] = artOn('F5')
  ? [
      {
        id: 'castle-listener',
        role: 'Resident',
        ...at(6.65, 6.15, -2.4),
        hours: COURT_HOURS,
        hands: listening(0.3, -1),
      },
      {
        id: 'castle-listener-friend',
        role: 'Resident',
        ...at(5.6, 6.8, 3.05),
        hours: COURT_HOURS,
        hands: listening(0.9, 1),
      },
      {
        id: 'castle-water-teller',
        role: 'Resident',
        ...at(8.05, -1.35, -2.75),
        hours: COURT_HOURS,
        hands: byTheWater(true),
      },
      {
        id: 'castle-water-friend',
        role: 'Resident',
        ...at(7.85, -2.15, 0.25),
        hours: COURT_HOURS,
        hands: byTheWater(false),
      },
      {
        id: 'castle-lookout',
        role: 'Resident',
        ...at(9.85, 17.8, 0.25),
        hours: TERRACE_HOURS,
        hands: lookout(0),
      },
      {
        id: 'castle-lookout-lake',
        role: 'Resident',
        ...at(15.02, 17.82, 0.62),
        hours: TERRACE_HOURS,
        hands: lookout(9),
      },
    ]
  : [];

export const CASTLE_VISITOR_LOOKS: Readonly<
  Record<
    string,
    {
      readonly look: Partial<WorkerAppearance>;
      readonly figure?: Pick<Partial<WorkerAppearance>, 'build' | 'stoop' | 'beard'>;
    }
  >
> = {
  'castle-listener': {
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#7a4d38',
      hairColor: '#1b1512',
      hairStyle: 'curly',
      eyeColor: '#2c1f19',
      uniformColor: '#d9a441',
      pantsColor: '#2f4858',
      heightScale: 0.99,
      bodyScale: 1.0,
    },
  },
  'castle-listener-friend': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#efc7ae',
      hairColor: '#c9c4bb',
      hairStyle: 'short',
      eyeColor: '#54708a',
      uniformColor: '#7d3b34',
      pantsColor: '#5b5a4e',
      heightScale: 1.03,
      bodyScale: 1.04,
    },
    figure: { build: 'broad', beard: 'short' },
  },
  'castle-water-teller': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#b57c58',
      hairColor: '#2a1f19',
      hairStyle: 'short',
      eyeColor: '#33251c',
      uniformColor: '#4f7f6a',
      pantsColor: '#cbbd9c',
      heightScale: 1.01,
      bodyScale: 0.98,
    },
    figure: { build: 'rangy' },
  },
  'castle-water-friend': {
    look: {
      kerchief: '#e9dfc9',
      bodyType: 'feminine',
      skinTone: '#f2d0bd',
      hairColor: '#a4602e',
      hairStyle: 'ponytail',
      eyeColor: '#5a7360',
      uniformColor: '#c8566a',
      pantsColor: '#3b4260',
      heightScale: 0.97,
      bodyScale: 0.97,
    },
  },
  'castle-lookout': {
    look: {
      kerchief: '#c74b3a',
      bodyType: 'feminine',
      skinTone: '#e0ab8d',
      hairColor: '#3a2a20',
      hairStyle: 'medium',
      eyeColor: '#4a3a2b',
      uniformColor: '#e8e0cd',
      pantsColor: '#44618a',
      heightScale: 0.98,
      bodyScale: 0.99,
    },
  },
  'castle-lookout-lake': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#8a5a41',
      hairColor: '#8b8580',
      hairStyle: 'short',
      moustache: 'natural',
      eyeColor: '#2c211b',
      uniformColor: '#3f6f8c',
      pantsColor: '#8d8069',
      heightScale: 1.0,
      bodyScale: 1.03,
    },
    figure: { stoop: 0.06 },
  },
};
