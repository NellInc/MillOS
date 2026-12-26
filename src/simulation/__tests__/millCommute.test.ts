import { expect, it } from 'vitest';
import { COACH_ROWS } from '../../components/scenery/coachSeats';
import {
  BUS_PORTAL,
  CANAL_FOOTBRIDGE_ACCESS,
  WORLD_REALM_PATHS,
  busShelterBlocks,
  canalBridgeWalkingHeight,
} from '../../constants/publicRealmLayout';
import { walkingObstacleAt } from '../../utils/walkingObstacles';
import {
  COMMUNITY_ROSTER,
  sampleCommunityPerson,
  passingNeighbour,
  walkingAside,
  sampleCommunityBus,
  placeShuttleRider,
  createCommunityPose,
  communityStillHour,
  WALK_HOURS_PER_METRE,
  STANDARD_HOURS_PER_REAL_SECOND,
  routineDuration,
} from '../communityLife';
import { atDoorway, doorwayOf, indoorDay } from '../doorways';

const workers = COMMUNITY_ROSTER.filter((p) => p.district === 'commute');

it('takes both duty periods away from the cabinet for inspections without borrowing tea or travel time', () => {
  for (const person of workers) {
    const breaks = person.stops.findIndex((s) => s.task === 'Tea break');
    const posts = person.stops.filter(
      (s) => s.task === 'Checking the first aid cabinet' && s.hours > 0
    );
    expect(posts.reduce((total, s) => total + s.hours, 0)).toBeLessThanOrEqual(0.25);
    const cabinet = posts[0].position;
    for (const leg of [person.stops.slice(0, breaks), person.stops.slice(breaks + 1)]) {
      const stops = leg.filter(
        (s) => s.activity === 'working' && s.hours > 0 && Math.abs(s.position[2] - cabinet[2]) >= 5
      );
      expect(stops.length).toBeGreaterThanOrEqual(2);
      for (const s of stops) {
        expect(s.position[1]).toBe(0);
        expect(Math.sign(s.rotation)).toBe(-Math.sign(cabinet[0]));
      }
    }
  }
});

it('takes each maintenance round from its own threshold to work and tea, and back', () => {
  expect(workers.filter((p) => p.shuttle)).toHaveLength(2);
  expect(new Set(workers.filter((p) => !p.shuttle).map((p) => p.day!.door[2]))).toEqual(
    new Set([-35, -50])
  );
  for (const worker of workers) {
    const { open, close, door } = worker.day!;
    expect(routineDuration(worker)).toBeCloseTo(close - open, 9);
    expect(worker.stops.every((s) => s.hours >= 0)).toBe(true);
    // Whoever lives here is seen a few steps earlier and later (C15): behind their own shut door.
    const day = indoorDay(worker, worker.stops);
    const home = day && doorwayOf(door)!;
    expect(!!day).toBe(!worker.shuttle);
    const [x, , z] = home ? atDoorway(home, home.end[0], 0, home.end[1]) : door;
    for (const at of [open - (day?.before ?? 0), close + (day?.after ?? 0)]) {
      const before = sampleCommunityPerson(worker, at - 1e-8);
      const after = sampleCommunityPerson(worker, at + 1e-8);
      expect(before.visible).not.toBe(after.visible);
      expect(Math.hypot(after.position[0] - x, after.position[2] - z)).toBeLessThan(0.001);
      if (worker.shuttle)
        expect(sampleCommunityBus(at)).toMatchObject({ doorsOpen: true, visible: true });
    }
    const tasks = new Set<string>();
    let crossed = false;
    for (let h = open + 1e-8; h < close; h += 0.0006) {
      const pose = sampleCommunityPerson(worker, h);
      const [x, y, z] = pose.position;
      tasks.add(pose.task);
      if (pose.activity !== 'walking') continue;
      if (pose.task === 'Waiting for Route 42') throw Error('Waiting while still walking');
      if (worker.shuttle && z >= 50 && x < 26.8 - 1e-8) throw Error('Entered the freight lane');
      if (z > 105 && z < 118 && (x < 34.5 || x > 34.85)) throw Error('Left the weighbridge verge');
      // In their own doorway (C15) they are between its jambs.
      const own = home && Math.hypot(x - home.foot[0], z - home.foot[2]) < 0.6;
      const hit =
        !own && (walkingObstacleAt(x, z) ?? (busShelterBlocks(x, z, y, 0.4) && 'shelter'));
      if (hit) throw Error(JSON.stringify({ hit, x, z, h }));
      if (
        pose.activity === 'walking' &&
        x > 26 &&
        x < 29 &&
        z > 137 &&
        !sampleCommunityBus(h).doorsOpen
      )
        throw Error('Boarding away from the bus');
      if (x < -138 && x > -152) {
        crossed = true;
        if (y !== canalBridgeWalkingHeight(x, z)) throw Error('Lost the bridge deck');
      }
    }
    expect(crossed).toBe(!worker.shuttle);
    expect(tasks).toContain('Checking the first aid cabinet');
    expect(tasks).toContain('Tea break');
    expect(tasks).toContain(worker.shuttle ? 'Waiting for Route 42' : 'Heading home');
  }
});

it('allows a step per tread on both flights without delaying the gate, tea or home', () => {
  for (const worker of workers.filter((w) => !w.shuttle)) {
    let hour = worker.day!.open,
      flights = 0;
    // Walk the published route with its original distance budget. Each
    // outward and return leg between front door and gate must still fit.
    const b = CANAL_FOOTBRIDGE_ACCESS;
    const flight = b.going * b.steps;
    const originalHours = worker.stops.reduce((sum, stop, i) => {
      const to = worker.stops[(i + 1) % worker.stops.length].position;
      return (
        sum +
        stop.hours +
        Math.hypot(stop.position[0] - to[0], stop.position[2] - to[2]) * WALK_HOURS_PER_METRE
      );
    }, 0);
    expect(routineDuration(worker)).toBeCloseTo(originalHours, 9);
    const dt = 0.02 * WALK_HOURS_PER_METRE;
    let inside = false;
    for (; hour < worker.day!.close; hour += 4 * dt) {
      const [x, y, z] = sampleCommunityPerson(worker, hour).position;
      if (
        z !== b.z ||
        x < b.minX - flight ||
        x > b.maxX + flight ||
        y < 0.04 ||
        y > b.deckY - 0.04
      ) {
        inside = false;
        continue;
      }
      if (inside) continue;
      const next = sampleCommunityPerson(worker, hour + dt);
      const speed = (Math.abs(next.position[0] - x) * STANDARD_HOURS_PER_REAL_SECOND) / dt;
      expect(speed).toBeGreaterThan(0.55);
      expect(speed).toBeLessThan(0.77);
      flights++;
      inside = true;
    }
    expect(flights).toBe(4);
  }
});

it('keeps the walking exchange on the actual pair outside the canal gate', () => {
  const a = workers.find((p) => p.id === 'mill-west-round')!,
    b = workers.find((p) => p.id === 'mill-west-relief')!;
  const at = (hour: number) =>
    [a, b].map((person) => ({ person, pose: sampleCommunityPerson(person, hour) }));
  const [one, two] = at(16.58);
  expect(walkingAside(a, one.pose, two)).toBe('tell');
  expect(walkingAside(b, two.pose, one)).toBe('reply');
  expect(walkingAside(a, one.pose, { ...two, person: { ...b, id: 'neighbour' } })).toBeUndefined();
  expect(
    walkingAside(a, one.pose, { ...two, pose: { ...two.pose, seated: true } })
  ).toBeUndefined();
  for (const h of [15, 16.54, 16.92, 17.2]) {
    const [lead, mate] = at(h);
    expect(walkingAside(a, lead.pose, mate)).toBeUndefined();
  }
});

it('lets the homeward colleagues fall in beside one another, answer once and file back for the steps', () => {
  const pair = workers
    .filter((p) => !p.shuttle)
    .map((person) => ({ person, pose: createCommunityPose() }));
  const step = STANDARD_HOURS_PER_REAL_SECOND / 25;
  const prior: (string | null)[] = [null, null];
  const starts: number[][] = [[], []];
  let seconds = 0,
    peakSpeed = 0,
    tightest = Infinity,
    blocks = 0;
  const lane = WORLD_REALM_PATHS.find(
    (p) => p.start[1] === CANAL_FOOTBRIDGE_ACCESS.z && p.end[0] === -65
  )!;
  for (let h = 16; h < 17; h += step) {
    for (const a of pair) sampleCommunityPerson(a.person, h, a.pose);
    const [a, b] = pair.map((a) => a.pose.position);
    if (a[0] >= lane.end[0] || b[0] <= lane.start[0]) continue;
    if (Math.abs(a[0] - b[0]) < 0.36 && Math.abs(a[2] - b[2]) > 1) seconds += 1 / 25;
    for (const [i, { person, pose }] of pair.entries()) {
      const [x, , z] = pose.position;
      const next = sampleCommunityPerson(person, h + step).position;
      peakSpeed = Math.max(peakSpeed, Math.hypot(next[0] - x, next[2] - z) * 25);
      tightest = Math.min(tightest, lane.width / 2 - Math.abs(z - lane.start[1]));
      if (walkingObstacleAt(x, z, 0.5)) blocks++;
      const mate = passingNeighbour(person, pose, pair, prior[i]);
      if (mate && !prior[i]) starts[i].push(h);
      prior[i] = mate?.person.id ?? null;
    }
  }
  expect(peakSpeed).toBeLessThanOrEqual(1.4);
  expect(tightest).toBeGreaterThan(0.5);
  expect(blocks).toBe(0);
  expect(seconds).toBeGreaterThan(10);
  expect(starts.map((s) => s.length)).toEqual([1, 1]);
  const answer = Math.abs(starts[0][0] - starts[1][0]) / STANDARD_HOURS_PER_REAL_SECOND;
  expect(answer).toBeGreaterThan(0.25);
  expect(answer).toBeLessThan(0.75);
});

it('reports walking from the shelter and waits only once at the kerb', () => {
  for (const [id, hour] of [
    ['bus-arriving', 10.96],
    ['bus-departing', 14.96],
    ['bus-arriving', 18.96],
  ] as const) {
    const person = COMMUNITY_ROSTER.find((p) => p.id === id)!;
    expect(sampleCommunityPerson(person, hour)).toMatchObject({
      task: 'Walking to the kerb',
      activity: 'walking',
    });
    expect(communityStillHour(person, hour)).toBeLessThan(hour);
    expect(sampleCommunityPerson(person, hour + 0.01)).toMatchObject({
      task: 'Waiting for Route 42',
      activity: 'idle',
    });
  }
});

it('opens the shuttle before boarding, independent of elapsed render frames', () => {
  for (const arrival of [7, 11, 15, 19]) {
    const aperture = (minute: number) => sampleCommunityBus(arrival + minute / 60).doorProgress;
    expect(aperture(5)).toBe(0);
    expect(aperture(6.3)).toBeCloseTo(0.5);
    expect(aperture(14.4)).toBe(1);
    expect(aperture(43)).toBe(1);
    expect(aperture(53.7)).toBeCloseTo(0.5);
    expect(aperture(54.1)).toBe(0);
  }
});
it('keeps the two rounds apart on the walk and on the shared tea benches', () => {
  const others = COMMUNITY_ROSTER.map((p) => sampleCommunityPerson(p, 0));
  let min = Infinity,
    pair = '';
  for (let h = 6; h < 20; h += 0.25 * WALK_HOURS_PER_METRE) {
    COMMUNITY_ROSTER.forEach((p, i) => sampleCommunityPerson(p, h, others[i]));
    for (const worker of workers) {
      const a = others[COMMUNITY_ROSTER.indexOf(worker)];
      if (!a.visible) continue;
      others.forEach((b, i) => {
        if (!b.visible || b === a) return;
        const d = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
        if (d < min) {
          min = d;
          pair = worker.id + ' ' + COMMUNITY_ROSTER[i].id + ' ' + h + ' ' + a.position;
        }
      });
    }
  }
  expect(min, pair).toBeGreaterThan(0.75);
});

it('keeps each commuter on the actual moving lift until the street takes over', () => {
  const people = COMMUNITY_ROSTER.filter((p) => p.shuttle || p.district === 'bus');
  const poses = people.map(() => createCommunityPose());
  const trips: string[] = [];
  const seatedTrips = new Set<string>();
  let closest = Infinity;
  for (const start of [7, 11, 15, 19]) {
    const seen = new Set<string>();
    const visible = people.map(() => false);
    let running = false;
    for (let sample = -1000; sample <= 6300; sample++) {
      const h = start + sample * 0.0002;
      const bus = sampleCommunityBus(h);
      const c = Math.cos(bus.rotation),
        s = Math.sin(bus.rotation);
      for (let i = 0; i < people.length; i++) {
        const rider = people[i],
          p = sampleCommunityPerson(rider, h, poses[i]);
        const aboard = placeShuttleRider(rider, h, bus, p);
        const tag = rider.id + ' at ' + h;
        if (!!p.aboard !== aboard) throw Error('Stale bay: ' + tag);
        if (running && bus.visible && visible[i] !== p.visible)
          throw Error('Disappeared at the bus: ' + tag);
        visible[i] = p.visible;
        if (!aboard) continue;
        const step = p.coachStep ?? 0;
        const wheels = rider.mobility === 'wheelchair';
        if (!bus.visible || !p.visible || p.seat || p.seated !== (wheels || step >= 0.61))
          throw Error('Unsupported rider: ' + tag);
        if (bus.phase >= 1.34 && bus.phase <= 1.44) throw Error('Player bay occupied: ' + tag);
        const [x, y, z] = p.position;
        const across = (x - bus.x) * c - (z - bus.z) * s - BUS_PORTAL.x;
        const along = (x - bus.x) * s + (z - bus.z) * c;
        if (step > 0) {
          const sideX = across + BUS_PORTAL.x;
          if (
            wheels ||
            bus.doorsOpen ||
            bus.doorProgress !== 0 ||
            y !== BUS_PORTAL.floor ||
            y !== bus.liftHeight ||
            Math.abs(sideX) > 0.650001 ||
            along < COACH_ROWS[3] - 0.220001 ||
            along > BUS_PORTAL.z + 1e-6
          )
            throw Error('Invalid front row transfer: ' + tag);
          if (step === 1) {
            if (
              Math.abs(Math.abs(sideX) - 0.65) > 1e-6 ||
              Math.abs(along - (COACH_ROWS[3] - 0.22)) > 1e-6 ||
              p.rotation !== bus.rotation ||
              p.activity !== 'idle' ||
              !p.seated
            )
              throw Error('Missed seat: ' + tag);
            seatedTrips.add(start + ':' + rider.id);
          }
        } else {
          if (
            Math.abs(along - BUS_PORTAL.z) > 1e-6 ||
            across < -1e-6 ||
            across > BUS_PORTAL.liftWidth - 0.55 ||
            y !== bus.liftHeight
          )
            throw Error('Off the lift: ' + tag);
          if (across < 0.56 && (bus.doorProgress !== 1 || y !== 0))
            throw Error('Closed or raised threshold: ' + tag);
        }
        if (p.task === 'Riding Route 42' && p.activity !== 'idle')
          throw Error('Walking in transit: ' + tag);
        seen.add(rider.id);
      }
      running = bus.visible;
      for (let i = 0; i < poses.length; i++)
        for (let j = 0; j < i; j++) {
          const a = poses[i],
            b = poses[j];
          if (a.visible && b.visible && (a.aboard || b.aboard))
            closest = Math.min(
              closest,
              Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])
            );
        }
    }
    trips.push(...[...seen].sort().map((id) => start + ':' + id));
  }
  expect(closest).toBeGreaterThan(0.8);
  expect([...seatedTrips].sort()).toEqual(
    trips
      .filter(
        (tag) => people.find((person) => tag.endsWith(':' + person.id))!.mobility !== 'wheelchair'
      )
      .sort()
  );
  expect(trips).toEqual([
    '7:bus-arriving',
    '7:mill-east-round',
    '11:bus-arriving',
    '11:bus-departing',
    '11:mill-east-relief',
    '15:bus-arriving',
    '15:bus-departing',
    '15:mill-east-round',
    '19:bus-arriving',
    '19:mill-east-relief',
  ]);
});

it('keeps a reduced-motion transfer planted and clears it before a borrowed trip', () => {
  const person = workers.find((p) => p.shuttle && !p.mobility)!;
  const pose = createCommunityPose();
  for (const h of [15.7201, 15.723, 15.777]) {
    const bus = sampleCommunityBus(h);
    sampleCommunityPerson(person, communityStillHour(person, h), pose);
    expect(placeShuttleRider(person, h, bus, pose, true)).toBe(true);
    expect(pose.activity).toBe('idle');
    expect(pose.position[0]).toBeCloseTo(person.day!.door[0] - 0.64);
  }
  for (const h of [7.35, 15.37]) {
    const bus = sampleCommunityBus(h);
    sampleCommunityPerson(person, communityStillHour(person, h), pose);
    expect(placeShuttleRider(person, h, bus, pose, true)).toBe(false);
    expect(pose.aboard).toBeFalsy();
  }
});

it('carries the relief engineer on the lift, keeping the wheels on the deck even around the turn', () => {
  const rider = workers.find((p) => p.shuttle && p.mobility === 'wheelchair')!;
  const { open, close, door } = rider.day!;
  for (const h of [11.108, 11.12, open - 1e-9, close + 1e-9, 19.88, 19.9, 19.98, 20.03]) {
    const bus = sampleCommunityBus(h);
    const pose = sampleCommunityPerson(rider, h);
    expect(placeShuttleRider(rider, h, bus, pose), String(h)).toBe(true);
    expect(pose.seated).toBe(true);
    const [x, y, z] = pose.position;
    expect(y).toBe(bus.liftHeight);
    expect((x - bus.x) * Math.sin(bus.rotation) + (z - bus.z) * Math.cos(bus.rotation)).toBeCloseTo(
      2.4
    );
    if (bus.doorProgress < 1) expect(y).toBeCloseTo(0.58);
    if (Math.min(Math.abs(h - open), Math.abs(h - close)) < 1e-6)
      expect(Math.hypot(x - door[0], y, z - door[2])).toBeLessThan(1e-5);
  }
});

it('carries the bay continuously from the turnaround into the lane', () => {
  const rider = workers.find((p) => p.shuttle && p.mobility === 'wheelchair')!;
  let last = sampleCommunityPerson(rider, 19.9);
  placeShuttleRider(rider, 19.9, sampleCommunityBus(19.9), last);
  let max = 0;
  for (let h = 19.9001; h < 20.23; h += 0.0001) {
    const pose = sampleCommunityPerson(rider, h);
    if (!placeShuttleRider(rider, h, sampleCommunityBus(h), pose))
      throw Error('Lost the rider at ' + h);
    max = Math.max(
      max,
      Math.hypot(pose.position[0] - last.position[0], pose.position[2] - last.position[2])
    );
    last = pose;
  }
  expect(max).toBeLessThan(0.15);
});
