import { CANAL_FOOTBRIDGE_ACCESS as bridge } from '../constants/publicRealmLayout';
import {
  SITE_LAYOUT,
  VILLAGE_HOME_PLOTS,
  landmarkLocalToWorld,
  type Vec3Tuple,
} from '../constants/siteLayout';
import { roundStops } from '../constants/workPosts';
import { mobilityAidFor } from './agreedAdjustments';
import type { CommunityPerson, CommunityPose, CommunityStop } from './communityLife';

const flight = bridge.steps * bridge.going;
const eastTurn = -65;
const serviceZ = -20;
// Recover three of the stair metres on the preceding 30 m straight on the
// walk home. This leaves room to change lanes below 1.4 m/s without
// borrowing time from the steps or changing a door, work or home time.
const recovery = 3;
const approach = flight + 0.78;
const westLanding = bridge.minX - approach;
const eastLanding = bridge.maxX + approach;

/** Metres at the standard pace. Allow two beats per step and on the approach, recovering the
 * extra time on the level approaches. Both directions keep their original
 * cottage, gate and duty times, including the two workers' stagger. */
export function walkingLegMetres(a: Vec3Tuple, b: Vec3Tuple): number {
  const metres = Math.hypot(a[0] - b[0], a[2] - b[2]);
  if (a[0] === eastTurn && b[0] === eastTurn && a[2] === serviceZ && b[2] === bridge.z)
    return metres - recovery;
  if (a[2] !== bridge.z || b[2] !== bridge.z) return metres;
  const west = Math.min(a[0], b[0]),
    east = Math.max(a[0], b[0]);
  if (west === eastLanding && east === eastTurn)
    return metres - 2 * approach + (a[0] === eastTurn ? recovery : 0);
  if ((west >= westLanding && east <= bridge.minX) || (west >= bridge.maxX && east <= eastLanding))
    return metres * 2;
  return metres;
}

/** Two colleagues share the 2.6 m canal path. Trade a little of the two
 * metre stagger for lateral space, then file back before either flight.
 * The derivative supplies the heading, so their boots stay on the curve.
 * A route sample is sufficient, even when rewound or stepping slowly. */
export function walkTogether(person: CommunityPerson, pose: CommunityPose) {
  const [x, , z] = pose.position;
  if (z !== bridge.z || x >= eastTurn || x <= eastLanding || pose.task !== 'Heading home') return;
  const side = person.id === 'mill-west-relief' ? -1 : person.id === 'mill-west-round' ? 1 : 0;
  if (!side) return;
  const into = eastTurn - x,
    left = x - eastLanding;
  const t = Math.min(1, Math.max(0, (Math.min(into, left) - 1.5) / 26));
  const blend = side * t * t * (3 - 2 * t);
  const slope = (side * (into < left ? 1 : -1) * 6 * t * (1 - t)) / 26;
  const gain = 0.97,
    lane = 0.62;
  pose.position[0] -= gain * blend;
  pose.position[2] += lane * blend;
  pose.rotation += Math.atan2(lane * slope, 1 + gain * slope);
}

// The two east-street gardens face west. Follow the lane to its north end,
// round the back hedge on the paved link, then down the towpath to the steps.
function cottageWalk(index: 1 | 2): Vec3Tuple[] {
  const [x, , z] = VILLAGE_HOME_PLOTS[index].position;
  const paving = SITE_LAYOUT.datum.terrain;
  const depth = index === 1 ? 4.5 : 4.2;
  const village = (u: number, v: number, y = 0) =>
    landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [u, y, v]);
  return [
    village(x - depth / 2 - 0.46, z, 0.09),
    village(x - depth / 2 - 0.85, z),
    village(13, z),
    village(13, -59),
    [westLanding, paving, -59],
    [westLanding, paving, bridge.z],
    // Interpolate up the nosings, rather than popping up a tread every stride.
    [bridge.minX - flight, paving, bridge.z],
    [bridge.minX, bridge.deckY, bridge.z],
    [bridge.maxX, bridge.deckY, bridge.z],
    [bridge.maxX + flight, paving, bridge.z],
    [eastLanding, paving, bridge.z],
    [eastTurn, paving, bridge.z],
    [eastTurn, paving, serviceZ],
    [-37, 0, -20],
  ];
}

// Outside the shelter glass, between the north bed and the railway road,
// behind the weighbridge office, through the gate east of the freight lane,
// then straight through the step-free personnel door, not the dock.
const waitingSpot: Vec3Tuple = [30, 0, 135];
const fromKerb: Vec3Tuple[] = [
  [27.45, 0, 137.34],
  [28.75, 0, 137.32],
  [30, 0, 137.32],
  waitingSpot,
  [34.7, 0, 135],
  [34.7, 0, 96],
  [30.8, 0, 88],
  [30.8, 0, 82],
  [37, 0, 76],
  [37, 0, 48],
];

const walk = (position: Vec3Tuple, task: string): CommunityStop => ({
  position,
  hours: 0,
  rotation: 0,
  task,
  activity: 'walking',
});

/** One day per maintenance round, timed once. The two local colleagues meet
 * at the canal gate after work. The other two ride successive pairs of runs,
 * leaving the doorway clear for the shelter passengers at phases 1.16 and 1.52.
 * Each attends one of buildSafetyStations' cabinets and takes tea on the
 * corresponding service apron bench. No part of the personnel simulation
 * authorises a safety check or changes the plant. */
export function millCommuters(busDoor: Vec3Tuple, hoursPerMetre: number): CommunityPerson[] {
  const travel = (path: readonly Vec3Tuple[]) =>
    path.reduce(
      (total, point, i) =>
        i ? total + walkingLegMetres(path[i - 1], point) * hoursPerMetre : total,
      0
    );
  function round(shuttle: boolean, relief: boolean): CommunityPerson {
    const id = `mill-${shuttle ? 'east' : 'west'}-${relief ? 'relief' : 'round'}`;
    const mobility = mobilityAidFor(id);
    const wheels = mobility === 'wheelchair';
    const side = shuttle ? 1 : -1;
    const z = relief ? -30 : 10;
    const path: Vec3Tuple[] = shuttle ? [busDoor, ...fromKerb] : cottageWalk(relief ? 1 : 2);
    const door = path[0];
    const shift = relief ? 4 : 0;
    // Set the two west-gate passages two metres apart, irrespective of which
    // house is further from the gate. The second walker peels off at Bluebell.
    const outside = travel(path);
    const open = wheels
      ? 11.14
      : shuttle
        ? 7.24 + shift
        : 8 + (relief ? 2 * hoursPerMetre : 0) - outside;
    const close = shuttle ? 15.72 + shift : 16 + (relief ? 0 : 2 * hoursPerMetre) + outside;
    const post: Vec3Tuple = [side * 38.1, 0, z];
    const aisle: Vec3Tuple = [side * 37, 0, z];
    path.push(aisle, post);
    // The east bench is on a raised flagstone pad. Both seat heights are
    // measured to the top of the oak slats, less the worker's seated height.
    const tea: Vec3Tuple[] = shuttle
      ? [
          post,
          aisle,
          [37, 0, -20],
          [44.4, 0, -20],
          [44.4, 0, -9.95],
          [42, 0.044, -9.95],
          [41.14, 0.066, -9.95],
        ]
      : [
          post,
          aisle,
          [-37, 0, -20],
          [-42.45, 0, -20],
          [-42.45, 0, -14.25],
          [-41.12, 0.0425, -14.25],
        ];
    // Stay on the level apron facing the bench, without transferring.
    if (wheels) tea.splice(-2);
    const wait = shuttle ? 0.83 : 0;
    const pause = 0.5;
    const first = shuttle ? 2.4 : relief ? 4.35 : 3;
    const second = close - open - 2 * (travel(path) + travel(tea)) - wait - pause - first;
    // Each half-shift begins and ends at its own station. Stay on the
    // inside edge of the level pedestrian lane, facing the process. Leave
    // the centre line clear for the other round going to tea or the bus.
    const duty = (hours: number, returning: boolean): CommunityStop[] => {
      const lane = side * 35.95;
      // The receiving crew crosses the west walkway at z=-34, even
      // when a cab is held off its timetable. Stay south of that strip.
      const [nearZ, farZ] = roundStops(side, relief);
      const near: Vec3Tuple = [lane, 0, nearZ];
      const far: Vec3Tuple = [lane, 0, farZ];
      const turn: Vec3Tuple = [lane, 0, z];
      const route = returning ? [far, near] : [near, far];
      const laps = Math.max(1, Math.floor(hours / 1.5));
      const cabinet = 0.05;
      const lapTime = travel([turn, ...route, turn]);
      const dwell = (hours - cabinet - 2 * travel([post, turn]) - laps * lapTime) / (2 * laps);
      const stop = (position: Vec3Tuple, task: string, duration: number): CommunityStop => ({
        position,
        task,
        hours: duration,
        approachTask: 'Walking between duties',
        rotation: ((position === post ? side : -side) * Math.PI) / 2,
        activity: 'working',
      });
      const result = [
        stop(post, 'Checking the first aid cabinet', cabinet),
        walk(turn, 'Walking between duties'),
      ];
      for (let i = 0; i < laps; i++) {
        for (const point of route) {
          const task = relief
            ? point === far
              ? 'Checking the packing line'
              : 'Equipment inspection'
            : point === far
              ? 'Checking the roller mill'
              : 'Inspecting the milling floor';
          result.push(stop(point, task, dwell));
        }
        result.push(walk(turn, 'Walking between duties'));
      }
      result.push(walk(post, 'Walking between duties'));
      return result;
    };
    const outward = path.slice(0, -1).reverse();
    const stops: CommunityStop[] = [
      ...path.slice(0, -1).map((p) => walk(p, 'Walking to the mill')),
      ...duty(first, false),
      ...tea.slice(1, -1).map((p) => walk(p, 'Walking between duties')),
      {
        position: tea[tea.length - 1],
        rotation: wheels ? -Math.PI / 2 : (side * Math.PI) / 2,
        hours: pause,
        task: 'Tea break',
        activity: 'break',
        seated: !wheels,
      },
      ...tea
        .slice(1, -1)
        .reverse()
        .map((p) => walk(p, 'Walking between duties')),
      ...duty(second, true),
      ...outward.map((p) => walk(p, shuttle ? 'Catching Route 42 home' : 'Heading home')),
    ];
    if (shuttle) {
      const shelter = path.indexOf(waitingSpot);
      for (let i = 1; i <= shelter; i++) stops[i].task = 'Leaving the bus';
      const kerb = stops.length - 1 - shelter;
      Object.assign(stops[kerb], {
        activity: 'idle',
        rotation: -Math.PI / 4,
        approachTask: 'Catching Route 42 home',
        task: 'Waiting for Route 42',
        hours: wait,
      });
      for (let i = kerb + 1; i < stops.length; i++) stops[i].task = 'Boarding the bus';
    }
    return {
      id,
      mobility,
      district: 'commute',
      role: 'Engineer',
      phase: 0,
      shuttle,
      day: { open, close, door, approach: [] },
      stops,
    };
  }
  return [round(false, false), round(false, true), round(true, false), round(true, true)];
}
