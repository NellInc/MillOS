/**
 * DOORS THAT OPEN (C15): who goes through which door, and when it swings.
 *
 * A villager's day begins and ends on a doorstep at `day.open` and `day.close`.
 * Those hours, and every stop between them, stay where they are. This lays the
 * few steps before the first and after the last: out from the back of a real
 * room, a hand on the door, over the sill; and the same way home.
 *
 * Each door's angle is a function of the hour, worked out once from the same
 * steps, so pause, rewind and a safety stop hold leaf and person together.
 *
 * Data and arithmetic only: no three.js, and nothing is worked out until C15 is on.
 */
import { COMMUNITY_ANCHORS } from '../constants/communityLayout';
import { TOWN_HALL_ENTRANCE, TOWN_HALL_FRAME } from '../constants/accessibilityLayout';
import { MEADOW_ROW } from '../constants/meadowWay';
import { EXTERIOR_LAYERS } from '../constants/renderLayers';
import {
  SITE_LAYOUT,
  VILLAGE_ALLOTMENT,
  VILLAGE_HOME_PLOTS,
  landmarkLocalToWorld,
  type Vec3Tuple,
} from '../constants/siteLayout';
import {
  onHouse,
  SQUARE_DOORS,
  SQUARE_HOUSES,
  type SquareHouseId,
} from '../components/village/square/squarePlan';
import { artOn } from '../runtime/artSwitches';
import { pubOn } from '../constants/pubFinish';
import type { CommunityPerson, CommunityStop } from './communityLife';
import { walkingLegMetres } from './millCommute';
import { STANDARD_GAME_SPEED } from './pace';

/** The shops' leaves hang in the square's joined fronts, so C15 needs F2. */
export const DOORS_OPEN = artOn('C15') && artOn('F2');

/** Hours of the day in a second at the standard pace. */
export const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;
const HOURS_PER_METRE = HOURS_PER_SECOND / 1.25;

export type DoorwayId =
  | SquareHouseId
  | 'pub'
  | 'hall'
  | 'shed'
  | 'rose-gable'
  | 'bluebell-house'
  | 'fruiterer'
  | 'daily-loaf';

/**
 * A doorway's own frame: x runs to the right as you stand outside and look at
 * it, z comes out of it towards you, and y 0 is the floor behind the sill.
 */
type Spot = readonly [x: number, z: number];
type Step = readonly [x: number, y: number, z: number];

export interface Doorway {
  readonly id: DoorwayId;
  /** The sill's middle, under the shut leaf, in the world. */
  readonly foot: Vec3Tuple;
  /** The way somebody faces who comes out. */
  readonly yaw: number;
  /** The clear opening. */
  readonly width: number;
  readonly height: number;
  /** Which jamb carries the leaf, seen from outside; `pair` has one on each. */
  readonly hung: 'left' | 'right' | 'pair' | 'none';
  /** Opened by hand, or by a push pad on the wall (D-143). */
  readonly powered?: boolean;
  /** Opens for somebody on foot who walks up to it. */
  readonly open?: boolean;
  /** Clear floor behind the sill for somebody on foot, metres; only with `open`. */
  readonly lobby?: number;
  /** Where people come from: out of sight, or behind a leaf that shuts before they are gone. */
  readonly end: Spot;
  /** A corner on the way from there. */
  readonly by?: Spot;
  /** ...and a second one, nearer the end. */
  readonly round?: Spot;
  /** Where they stand to pull the door open, clear of its swing. */
  readonly hold?: Spot;
  /** The way over the doorstep, from the sill outwards. */
  readonly steps?: readonly Step[];
  /** The way off the doorstep where it runs along the wall: round the corner, not on it. */
  readonly corner?: readonly Step[];
  /** Where they stand to push it. Without one, that is their own doorstep. */
  readonly stand?: Step;
  /** The doorstep people use, in the world. */
  readonly doorstep?: Vec3Tuple;
}

const village = SITE_LAYOUT.landmarks.village;
const inVillage = (x: number, y: number, z: number) => landmarkLocalToWorld(village, [x, y, z]);
/** A point of a frame turned by `yaw` about (x, z). */
function turned(x: number, z: number, yaw: number, [u, w]: Spot): Spot {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [x + u * c + w * s, z - u * s + w * c];
}

function shop(id: SquareHouseId, doorstep?: Vec3Tuple): Doorway {
  const door = SQUARE_DOORS[id];
  const house = SQUARE_HOUSES[id];
  const [x, z] = onHouse(house, door.x, door.z);
  // The latch is across from the hinge: pull from beside it, clear of the leaf.
  const latch = door.hinge === 'left' ? 1 : -1;
  return {
    id,
    foot: inVillage(x, 0.014, z),
    yaw: village.rotation[1] + house.yaw,
    width: door.width * house.scale,
    height: door.height * house.scale,
    hung: door.hinge,
    open: true,
    lobby: door.lobby,
    // Through the opening in the back wall, 2.5 m in, and round its corner.
    end: [0.95, -2.95],
    by: [0, -2.95],
    hold: [latch * 0.5, -0.66],
    stand: [latch * 0.08, -0.014, 0.5],
    doorstep,
  };
}

function cottage(id: 'rose-gable' | 'bluebell-house', index: 1 | 2, depth: number): Doorway {
  const plot = VILLAGE_HOME_PLOTS[index];
  const { position, rotation } = plot;
  const front = depth / 2 + 0.16;
  const [x, z] = turned(position[0], position[2], rotation, [0, front]);
  const [dx, dz] = turned(position[0], position[2], rotation, [0, depth / 2 + 0.46]);
  return {
    id,
    foot: inVillage(x, 0.09, z),
    yaw: village.rotation[1] + rotation,
    width: 0.94,
    height: 1.97,
    hung: 'left',
    end: [0.15, -1.75],
    hold: [0.5, -0.66],
    doorstep: inVillage(dx, 0.09, dz),
  };
}

const [shedX, shedZ] = turned(VILLAGE_ALLOTMENT.x, VILLAGE_ALLOTMENT.z, Math.PI / 2, [-3.3, -3.07]);
const [pubX, pubZ] = turned(-25, -15, Math.PI / 2, [0, 3.06]);

/** The Daily Loaf is an open bakehouse: its people come through the wall to the house next door. */
export const LOAF_PASSAGE = { x: MEADOW_ROW.front - 2.75, width: 0.86, height: 2.02 } as const;

/** ART finPub: the inn's door at night. */
const PUB_DOOR = DOORS_OPEN && pubOn('door');
/** The inn's doorstone in the door's own frame: half its width, its edge and its top, m. */
const PUB_STONE = { half: 0.93, edge: 0.53, top: -0.007 } as const;

export const DOORWAYS: Readonly<Record<DoorwayId, Doorway>> = {
  butcher: shop('butcher'),
  books: shop('books'),
  post: shop('post'),
  ironmonger: shop('ironmonger'),
  tearooms: shop('tearooms'),
  baker: shop('baker', COMMUNITY_ANCHORS.bakeryDoor.position),
  provisions: shop('provisions', COMMUNITY_ANCHORS.shopDoor.position),
  pub: {
    id: 'pub',
    foot: inVillage(pubX, 0.167, pubZ),
    yaw: village.rotation[1] + Math.PI / 2,
    width: 1.22,
    height: 2.27,
    hung: 'pair',
    end: [0, -2.1],
    hold: [0, -0.74],
    ...(PUB_DOOR
      ? {
          // The stone before the sill is level with the floor and ends 53 cm out.
          steps: [
            [0, 0, 0.12],
            [0, PUB_STONE.top, 0.34],
            [0, -0.167, 0.78],
          ],
          stand: [0, PUB_STONE.top, 0.34],
        }
      : {
          // ART finPub: goes when finPub is on for good.
          steps: [
            [0, 0, 0.2],
            [0, -0.085, 0.48],
            [0, -0.167, 0.8],
          ],
          stand: [0, -0.085, 0.48],
        }),
    doorstep: COMMUNITY_ANCHORS.pubDoor.position,
  },
  hall: {
    id: 'hall',
    foot: [TOWN_HALL_FRAME.x, TOWN_HALL_ENTRANCE.door.thresholdTop, TOWN_HALL_FRAME.z - 5.05],
    yaw: TOWN_HALL_FRAME.yaw,
    width: TOWN_HALL_ENTRANCE.door.halfOpening * 2,
    height: 3.4,
    hung: 'pair',
    powered: true,
    end: [0, -3.1],
    hold: [0, -1.85],
    // The last point of the step-free way up to it.
    stand: [0, -0.0425, 0.7],
  },
  shed: {
    id: 'shed',
    foot: inVillage(shedX, 0.02, shedZ),
    yaw: village.rotation[1] + Math.PI / 2,
    width: 0.86,
    height: 1.86,
    hung: 'left',
    end: [0.1, -1.3],
    hold: [0.52, -0.62],
    corner: [
      [0.05, -0.02, 0.32],
      [0.3, -0.02, 0.52],
    ],
    doorstep: COMMUNITY_ANCHORS.allotmentShedDoor.position,
  },
  'rose-gable': cottage('rose-gable', 1, 4.5),
  'bluebell-house': cottage('bluebell-house', 2, 4.2),
  fruiterer: {
    id: 'fruiterer',
    foot: [MEADOW_ROW.front + 0.09, EXTERIOR_LAYERS.ground + 0.03, MEADOW_ROW.start + 13],
    yaw: Math.PI / 2,
    width: 1.02,
    height: 2.2,
    hung: 'right',
    end: [-0.2, -1.9],
    hold: [-0.52, -0.68],
    doorstep: [MEADOW_ROW.front + 0.53, 0, MEADOW_ROW.start + 13],
  },
  'daily-loaf': {
    id: 'daily-loaf',
    foot: [MEADOW_ROW.front, 0, MEADOW_ROW.start + 1],
    yaw: Math.PI / 2,
    width: 1.24,
    height: 2.4,
    hung: 'none',
    // The house next door is on the right, seen from the street; there they turn out of sight.
    end: [1.5, -1.5],
    by: [0, LOAF_PASSAGE.x - MEADOW_ROW.front],
    round: [1.5, LOAF_PASSAGE.x - MEADOW_ROW.front],
    doorstep: [MEADOW_ROW.front + 0.53, 0, MEADOW_ROW.start + 1],
  },
};
const PUB = DOORWAYS.pub;
export const atPubStep = ([x, , z]: Vec3Tuple) =>
  Math.hypot(x - PUB.foot[0], z - PUB.foot[2]) < 0.5;
/** How far out of the inn's door a place is, and how far to its side. */
const outOfPub = (x: number, z: number) =>
  turned(0, 0, -PUB.yaw, [x - PUB.foot[0], z - PUB.foot[2]]);
/** How boots take the inn's step (`footsteps.ts`), or null where it is walked as a slope. */
export const PUB_STEP = PUB_DOOR
  ? {
      short: [0.4, 0.6] as const,
      ground(x: number, z: number) {
        const [side, out] = outOfPub(x, z);
        const level = out > PUB_STONE.edge || Math.abs(side) > PUB_STONE.half;
        return PUB.foot[1] + (level ? -0.167 : out > 0.16 ? PUB_STONE.top : 0);
      },
      /** A boot is 27 cm long, 20 of them before the ankle: whole on the stone, or whole off it. */
      clear(print: { x: number; z: number; readonly yaw: number }) {
        const [side, out] = outOfPub(print.x, print.z);
        if (Math.abs(side) > PUB_STONE.half) return;
        const inward = Math.cos(print.yaw - PUB.yaw) < 0;
        const [least, most] = inward ? [-0.08, 0.22] : [-0.04, 0.09];
        const off = out - PUB_STONE.edge;
        if (off <= least || off >= most) return;
        const to = off - least < most - off ? least : most;
        print.x += Math.sin(PUB.yaw) * (to - off);
        print.z += Math.cos(PUB.yaw) * (to - off);
      },
    }
  : null;
export const DOORWAY_IDS = Object.keys(DOORWAYS) as DoorwayId[];

/** A point of a doorway's frame, in the world. */
export function atDoorway(door: Doorway, x: number, y: number, z: number): Vec3Tuple {
  const [wx, wz] = turned(door.foot[0], door.foot[2], door.yaw, [x, z]);
  return [wx, door.foot[1] + y, wz];
}

/**
 * A house's block with the floor behind its door left free (C15): what is beside the
 * lobby and what is behind it. `front` is where its front wall is in the block's frame.
 * A block the doorway is not in comes back whole.
 */
export function roundTheLobby<
  Box extends { id: string; minX: number; maxX: number; minZ: number; maxZ: number },
>(house: SquareHouseId, box: Box, front = 0): Box[] {
  const { x, width, z, lobby } = SQUARE_DOORS[house];
  const [left, right, back] = [x - width / 2, x + width / 2, front + z - lobby];
  if (box.minX > left || box.maxX < right || box.minZ > back || box.maxZ < front) return [box];
  return [
    { ...box, id: `${box.id}-left`, maxX: left },
    { ...box, id: `${box.id}-right`, minX: right },
    { ...box, minX: left, maxX: right, maxZ: back },
  ];
}

const near = (a: Vec3Tuple, b: Vec3Tuple, most: number) =>
  Math.hypot(a[0] - b[0], a[2] - b[2]) < most;

/** The door somebody's doorstep belongs to. */
export function doorwayOf(step: Vec3Tuple): Doorway | undefined {
  const { hall } = DOORWAYS;
  // One of the two from the hall has the sill itself for a doorstep, the chair user the landing.
  if (near(step, atDoorway(hall, 0, 0, 0.5), 0.8)) return hall;
  return DOORWAY_IDS.map((id) => DOORWAYS[id]).find(
    ({ doorstep }) => doorstep && near(step, doorstep, 0.05)
  );
}

/**
 * Seconds of standard pace. They stop and turn to the door, a hand is on it before it
 * moves, and the leaf leads the body.
 */
const PULL = { stay: 2.35, opens: 1.05, takes: 0.95 } as const;
const PUSH = { stay: 1.75, opens: 0.9, takes: 0.9 } as const;
const POWER = { stay: 2, opens: 0.15, takes: 1.8 } as const;
/** After somebody is over the sill: when the closer has the leaf back, and how long it takes. */
const SHUTS = { out: 0.62, in: 1.05, takes: 1.7 } as const;
const POWER_SHUTS = { out: 1.2, in: 1.75, takes: 2.6 } as const;

/** One person, once through one door. All in hours of the day. */
export interface Passage {
  readonly door: Doorway;
  readonly who: string;
  readonly out: boolean;
  /** Stands at the door from here. */
  readonly stands: number;
  readonly opens: number;
  readonly opened: number;
  /** Over the sill. */
  readonly sill: number;
  readonly shuts: number;
  readonly shut: number;
}

/** A day with its steps indoors: `stops` runs from `open - before` to `close + after`. */
export interface IndoorDay {
  readonly stops: readonly CommunityStop[];
  readonly before: number;
  readonly after: number;
  readonly passages: readonly Passage[];
}

const HOME = 'At home';
const node = (
  position: Vec3Tuple,
  rotation: number,
  seconds: number,
  task: string
): CommunityStop => ({
  position,
  rotation,
  hours: seconds * HOURS_PER_SECOND,
  task,
  activity: seconds > 0 ? 'idle' : 'walking',
  seated: false,
});
const legHours = (a: CommunityStop, b: CommunityStop) =>
  walkingLegMetres(a.position, b.position) * HOURS_PER_METRE;
const spanOf = (stops: readonly CommunityStop[]) =>
  stops.reduce((sum, stop, i) => sum + stop.hours + (i ? legHours(stops[i - 1], stop) : 0), 0);

/** From the back of the room to the sill, and over the doorstep. */
function outward(door: Doorway): CommunityStop[] {
  const way = (at: Step, seconds = 0) =>
    node(atDoorway(door, ...at), door.yaw, seconds, 'Heading out');
  const spots = [door.end, door.round, door.by].filter((spot) => !!spot);
  return [
    ...spots.map(([x, z]) => way([x, 0, z])),
    ...(door.hold
      ? [way([door.hold[0], 0, door.hold[1]], (door.powered ? POWER : PULL).stay)]
      : []),
    way([0, 0, 0]),
    ...(door.corner ?? door.steps ?? []).map((step) => way(step)),
  ];
}
/** From the doorstep to the back of the room; `last` is the stop there. */
function inward(door: Doorway, doorstep: CommunityStop, last: CommunityStop): CommunityStop[] {
  const facing = door.yaw + Math.PI;
  const stay = door.hung === 'none' ? 0 : (door.powered ? POWER : PUSH).stay;
  const way = (at: Vec3Tuple, seconds = 0) => node(at, facing, seconds, 'Heading home');
  const inside = ([x, z]: Spot) => way(atDoorway(door, x, 0, z));
  const steps = [...(door.steps ?? [])].reverse();
  // A chair keeps its own place on the landing, clear of the threshold ramp.
  const own = !door.stand || (door.powered && !onSill(door, doorstep.position));
  return [
    ...(own ? [way(doorstep.position, stay)] : steps.length ? [way(doorstep.position)] : []),
    ...(own || steps.length ? [] : [way(atDoorway(door, ...door.stand!), stay)]),
    ...steps.map((step) => way(atDoorway(door, ...step), step[2] === door.stand?.[2] ? stay : 0)),
    way(atDoorway(door, 0, 0, 0)),
    ...[door.by, door.round].filter((spot) => !!spot).map(inside),
    { ...inside(door.end), ...last, position: atDoorway(door, door.end[0], 0, door.end[1]) },
  ];
}
const onSill = (door: Doorway, at: Vec3Tuple) => near(at, door.foot, 0.05);

function passagesOf(
  door: Doorway,
  who: string,
  stops: readonly CommunityStop[],
  from: number
): Passage[] {
  if (door.hung === 'none') return [];
  const [sx, , sz] = door.foot;
  const found: Passage[] = [];
  let hour = from;
  let stands = from;
  stops.forEach((stop, i) => {
    if (i) hour += legHours(stops[i - 1], stop);
    const [x, , z] = stop.position;
    const out = stop.task === 'Heading out';
    if (stop.hours > 0 && Math.hypot(x - sx, z - sz) < 2.4) stands = hour;
    if (Math.hypot(x - sx, z - sz) < 1e-6) {
      const { opens, takes } = door.powered ? POWER : out ? PULL : PUSH;
      const back = door.powered ? POWER_SHUTS : SHUTS;
      const shuts = hour + (out ? back.out : back.in) * HOURS_PER_SECOND;
      found.push({
        door,
        who,
        out,
        stands,
        opens: stands + opens * HOURS_PER_SECOND,
        opened: stands + (opens + takes) * HOURS_PER_SECOND,
        sill: hour,
        shuts,
        shut: shuts + back.takes * HOURS_PER_SECOND,
      });
    }
    hour += stop.hours;
  });
  return found;
}

/** Between errands: in through the door, home for as long as before, and out again. */
function errandDay(door: Doorway, stops: readonly CommunityStop[]) {
  // The first and the last only mark the doorstep; the stay beside each is at home.
  return stops.slice(1, -1).flatMap((stop, i, all): readonly CommunityStop[] => {
    if (stop.task !== HOME) return [stop];
    const [first, last] = [i === 0, i === all.length - 1];
    const [start, ...out] = outward(door);
    const home = { ...stop, position: start.position };
    const leaving = [start, ...out];
    const step: CommunityStop = { ...stop, hours: 0, activity: 'walking', task: 'Heading out' };
    const away = spanOf([...leaving, step]);
    const coming = first ? [] : inward(door, stop, home);
    const back = first ? 0 : spanOf(coming.map((s) => (s.task === HOME ? { ...s, hours: 0 } : s)));
    // The hour they reach the door shifts with where they stand to open it.
    const early = first ? 0 : legHours(all[i - 1], coming[0]) - legHours(all[i - 1], stop);
    const stay = last ? Infinity : stop.hours - back - early - away;
    if (!(stay > 0)) throw new Error(`${door.id}: no time at home`);
    const here = { ...home, hours: stay };
    return [...coming.slice(0, -1), here, ...(last ? [] : [...out, step])];
  });
}

const indoorDays = new WeakMap<readonly CommunityStop[], IndoorDay | { none: true }>();
/** The day with its steps through the door, or null for somebody who has no such door. */
export function indoorDay(
  person: CommunityPerson,
  stops: readonly CommunityStop[]
): IndoorDay | null {
  let found = indoorDays.get(stops);
  if (!found) indoorDays.set(stops, (found = makeDay(person, stops) ?? { none: true }));
  return 'none' in found ? null : found;
}

function makeDay(person: CommunityPerson, stops: readonly CommunityStop[]): IndoorDay | null {
  const { open, door: doorstep } = person.day!;
  const door = person.shuttle ? undefined : doorwayOf(doorstep);
  if (!door) return null;
  if (person.district === 'meadow') {
    const day = errandDay(door, stops);
    return { stops: day, before: 0, after: 0, passages: passagesOf(door, person.id, day, open) };
  }
  const head = outward(door);
  const end = stops[stops.length - 1];
  const tail = inward(door, end, {
    ...end,
    hours: Infinity,
    activity: 'idle',
    task: 'Heading home',
  });
  // They stand as they walked in, out of sight.
  const [turn, back] = tail.slice(-2);
  back.rotation = Math.atan2(
    back.position[0] - turn.position[0],
    back.position[2] - turn.position[2]
  );
  const [first] = stops;
  // Every stop keeps its hour: what comes before the second one is what the day gains.
  const passed = onSill(door, first.position) || !!door.corner;
  const before = passed
    ? spanOf([...head, stops[1]]) - spanOf([first, stops[1]])
    : spanOf([...head, first]) - first.hours;
  const kept = stops.slice(passed ? 1 : 0, -1);
  // The way up to the hall already ends where they stand.
  if (near(kept[kept.length - 1].position, tail[0].position, 0.05)) kept.pop();
  const day = [...head, ...kept, ...tail];
  const passages = passagesOf(door, person.id, day, open - before);
  const length = (all: readonly CommunityStop[]) =>
    spanOf([...all.slice(0, -1), node(all[all.length - 1].position, 0, 0, '')]);
  // The latch closes before anybody behind it stops being there.
  const inside = length(day) - before - length(stops);
  const shut = passages[passages.length - 1].shut - person.day!.close;
  return { stops: day, before, after: Math.max(inside, shut), passages };
}

const ease = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};
/** A closer lets go gently, and takes its time over the last hand's breadth. */
const closing = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.sin((ease(u) * Math.PI) / 2) ** 1.25;
};

/** How far one passage has the door open, 0 to 1, at an hour of the day. */
export function passageOpen({ opens, opened, shuts, shut }: Passage, hour: number): number {
  if (hour <= opens || hour >= shut) return 0;
  return ease((hour - opens) / (opened - opens)) * closing((hour - shuts) / (shut - shuts));
}

/** What each door is doing: its passages, as `CommunityLife` lays them out. */
const passages = new Map<DoorwayId, Passage[]>();
/** Everybody's passages, once the roster is laid out (`communityLife.ts`). */
export function setPassages(all: readonly Passage[]) {
  passages.clear();
  for (const passage of all) {
    const { id } = passage.door;
    const list = passages.get(id);
    if (list) list.push(passage);
    else passages.set(id, [passage]);
  }
}
export const passagesAt = (id: DoorwayId): readonly Passage[] => passages.get(id) ?? [];

/** Somebody who is on no roster holds a door open: 0 to 1, asked every frame (C13). */
const guests = new Map<DoorwayId, () => number>();
export function setGuest(id: DoorwayId, open: () => number) {
  guests.set(id, open);
  return () => {
    if (guests.get(id) === open) guests.delete(id);
  };
}

/** How far a door stands open for the people of the village, 0 to 1. */
export function doorOpen(id: DoorwayId, hour: number): number {
  let most = guests.get(id)?.() ?? 0;
  for (const passage of passagesAt(id)) most = Math.max(most, passageOpen(passage, hour));
  return most;
}

/**
 * The hour the village's people are drawn at, for the doors they use. `CommunityLife`
 * writes it each frame; under reduced motion people cut from stop to stop and `still`
 * keeps the doors shut.
 */
export const DOORS_NOW = { hour: -1, still: false };
