import { afterEach, describe, expect, it, vi } from 'vitest';
import { playLorryNotes } from '../../audio/lorryNotes';
import {
  createTruckController,
  stepTruckController,
} from '../../components/truckbay/truckController';
import { BREAD_RACK_SOLID } from '../../constants/breadRackPlace';
import { breadGeometry, loavesLeft } from '../../components/goodShift/breadRack';
import {
  useOperationsCampaignStore,
  type CustomerOrder,
} from '../../stores/operationsCampaignStore';
import { audioManager } from '../../utils/audioManager';
import { MARKET_PEOPLE } from '../marketDay';
import { STANDARD_GAME_SPEED } from '../pace';
import { createFlourTestState, type FlourTestCue } from '../../components/workers/flourTest';
import { thumbUp } from '../../components/goodShift/thumbUp';
import { DOCK_THANKS, soundsTwoNotes, stepDockThanks } from './dockThanks';
import {
  DRIVE_OUT_MINUTES,
  flagAt,
  goodDeparture,
  JUST_IN_TIME,
  programmeDeliveredAt,
} from './goodShift';

const [pattern] = useOperationsCampaignStore.getState().orders;
const order = (id: string, over: Partial<CustomerOrder> = {}): CustomerOrder => ({
  ...pattern,
  id,
  status: 'active',
  requiredKg: 1000,
  shippedKg: 0,
  dueAtMinute: 9000,
  completedAtMinute: null,
  ...over,
});
const gone = (id: string, at: number) =>
  order(id, { status: 'fulfilled', shippedKg: 1000, completedAtMinute: at });
const load = (loadedKg: number, status: 'ready' | 'loading' = 'ready') => ({
  status,
  loadedKg,
  materialType: pattern.recipe.finishedMaterial,
});

describe('a programme delivered', () => {
  it('is one with every order gone, and none given up', () => {
    expect(programmeDeliveredAt([gone('p1-order-1', 60), order('p1-order-2')], 90)).toBeNull();
    const lost = order('p1-order-2', { status: 'cancelled' });
    expect(programmeDeliveredAt([gone('p1-order-1', 60), lost], 90)).toBeNull();
    const all = [gone('p1-order-1', 60), gone('p1-order-2', 80), order('p2-order-1')];
    expect(programmeDeliveredAt(all, 90)).toBe(80);
    // Before that minute it has not happened yet.
    expect(programmeDeliveredAt(all, 70)).toBeNull();
  });
});

describe('the flag', () => {
  const orders = [gone('p1-order-1', 100)];
  /** The flag at an hour, the order having gone at `went`. */
  const at = (went: number, hour: number) => {
    const { climb, open } = flagAt(orders, 100 + (hour - went) * 60, hour, { climb: 9, open: 9 });
    return [climb, open];
  };
  const second = STANDARD_GAME_SPEED / 3600;

  it('goes up rolled, is broken out at the top and flies until midnight', () => {
    expect(at(34, 33.9)).toEqual([0, 0]);
    expect(at(34, 34)).toEqual([0, 0]);
    const half = at(34, 34 + 5 * second);
    expect(half[0]).toBeGreaterThan(0.3);
    expect(half[0]).toBeLessThan(0.7);
    expect(half[1]).toBe(0);
    expect(at(34, 34 + 14 * second)).toEqual([1, 1]);
    expect(at(34, 47.5)).toEqual([1, 1]);
    // Rolled again before it comes down.
    const down = at(34, 48 - 4 * second);
    expect(down[0]).toBeLessThan(1);
    expect(down[1]).toBe(0);
    expect(at(34, 48)).toEqual([0, 0]);
  });

  it('flies six hours at least, for a programme delivered late in the evening', () => {
    expect(at(47, 52)).toEqual([1, 1]);
    expect(at(47, 53)).toEqual([0, 0]);
  });
});

describe('the lorry that is seen off', () => {
  it('finishes a programme', () => {
    const orders = [gone('p1-order-1', 60), order('p1-order-2'), order('p2-order-1')];
    expect(goodDeparture(orders, load(1000), 100, 13)).toBe('last');
    expect(goodDeparture(orders, load(900), 100, 13)).toBeNull();
    expect(goodDeparture(orders, load(1000, 'loading'), 100, 13)).toBeNull();
    expect(goodDeparture([order('p1-order-1'), order('p1-order-2')], load(1000), 100, 13)).toBe(
      null
    );
  });

  it('or gets an order away just in time, not late and not early', () => {
    const due = (dueAtMinute: number) => [
      order('p1-order-1', { dueAtMinute }),
      order('p1-order-2'),
    ];
    expect(goodDeparture(due(100 + 13 + JUST_IN_TIME - 1), load(1000), 100, 13)).toBe(
      'just-in-time'
    );
    expect(goodDeparture(due(100 + 13 + JUST_IN_TIME + 1), load(1000), 100, 13)).toBeNull();
    expect(goodDeparture(due(100 + 12), load(1000), 100, 13)).toBeNull();
  });

  it('is credited as long after it gets ready as the forecast says', () => {
    let lorry = createTruckController('shipping', true);
    let ready = -1;
    let seconds = 0;
    for (; seconds < 400 && lorry.active; seconds += 1 / 30) {
      if (ready < 0 && lorry.phase === 'preparing_to_leave') ready = seconds;
      lorry = stepTruckController(lorry, {
        deltaSeconds: 1 / 30,
        arrivalReady: false,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      }).state;
    }
    expect(lorry.active).toBe(false);
    const minutes = ((seconds - ready) * STANDARD_GAME_SPEED) / 60;
    expect(Math.abs(minutes - DRIVE_OUT_MINUTES)).toBeLessThan(0.5);
  });
});

describe('the goodbye at the dock', () => {
  const before = useOperationsCampaignStore.getState();
  afterEach(() => useOperationsCampaignStore.setState(before, true));
  const lorry = {
    phase: 'docked',
    x: 0,
    z: 62.3,
    rotation: 0,
    leftSignal: false,
    rightSignal: false,
  };
  const leave = (kg: number) => {
    useOperationsCampaignStore.setState({
      orders: [order('p1-order-1')],
      execution: {
        ...before.execution,
        dispatchLoad: { ...before.execution.dispatchLoad, ...load(kg) },
      },
    });
    let blinks = 0;
    for (const phase of ['docked', 'preparing_to_leave', 'pulling_out', 'turning_out']) {
      lorry.phase = phase;
      let lit = false;
      for (let i = 0; i < 100; i++) {
        lorry.leftSignal = lorry.rightSignal = false;
        stepDockThanks(lorry, 0.05);
        if (lorry.leftSignal && !lit) blinks++;
        lit = lorry.leftSignal;
        if (i === 20 && phase === 'preparing_to_leave') expect(DOCK_THANKS.since).toBe(-1);
        if (i === 20 && phase === 'pulling_out')
          expect(DOCK_THANKS.since > 0).toBe(kg >= 1000 && soundsTwoNotes());
      }
    }
    return blinks;
  };

  it('is for a lorry worth it only, begins as it moves, and ends', () => {
    expect(leave(500)).toBe(0);
    expect(leave(1000)).toBe(2);
    expect(DOCK_THANKS.since).toBe(-1);
    // The plant standing still holds the moment where it is.
    lorry.phase = 'preparing_to_leave';
    stepDockThanks(lorry, 0);
    lorry.phase = 'pulling_out';
    stepDockThanks(lorry, 0);
    stepDockThanks(lorry, 0);
    expect(DOCK_THANKS.since).toBe(0);
  });
});

describe('the dock hand', () => {
  afterEach(() => {
    DOCK_THANKS.since = -1;
  });

  it('lifts his hand off the page, and never jumps from one place to the next', () => {
    const cue: FlourTestCue = { state: createFlourTestState(), seconds: 0, weight: 1 };
    const who = { at: [8.35, 0, 54.3], yaw: -0.55 } as const;
    let last: number[] | null = null;
    let thumb = 0;
    let highest = 0;
    let fastest = 0;
    Object.assign(DOCK_THANKS, { x: 0, y: 2.75, z: 66 });
    for (let since = 0; since < 7.5; since += 1 / 60) {
      DOCK_THANKS.since = since;
      thumbUp(cue, who, 1);
      const { x, y, z } = cue.state.right;
      if (last && cue.right)
        fastest = Math.max(fastest, 60 * Math.hypot(x - last[0], y - last[1], z - last[2]));
      last = [x, y, z];
      thumb = Math.max(thumb, cue.thumb ?? 0);
      highest = Math.max(highest, y);
      // An arm on its way belongs to him alone, not half to the page.
      if (y > 1.35) expect([cue.right, cue.offPage]).toEqual([1, 1]);
    }
    // Well out of the fist, whose fingers stay loose enough to be seen.
    expect(thumb).toBeCloseTo(0.7, 5);
    expect(highest).toBeGreaterThan(1.75);
    expect(fastest).toBeLessThan(2.6);
    // The page has him again before the goodbye is over, and he looks down to it.
    expect([cue.right, cue.offPage, cue.eyes, cue.thumb]).toEqual([0, 0, 0, 0]);
  });
});

describe('the two notes', () => {
  it('begin and end twice, and are never made while the sound is off or far away', () => {
    const levels: [number, number][] = [];
    const param = {
      value: 0,
      setValueAtTime: (v: number, t: number) => levels.push([t, v]),
      linearRampToValueAtTime: (v: number, t: number) => levels.push([t, v]),
    };
    const node = () => ({
      gain: param,
      frequency: { value: 0 },
      Q: { value: 0 },
      pan: { value: 0 },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    });
    const makes = vi.fn(node);
    const context = {
      state: 'running',
      currentTime: 5,
      createGain: makes,
      createBiquadFilter: makes,
      createStereoPanner: makes,
      createOscillator: makes,
    } as unknown as AudioContext;
    vi.spyOn(audioManager, 'getAudioContext').mockReturnValue(context);
    vi.spyOn(audioManager, 'getAnalyzerMasterGain').mockReturnValue(node() as unknown as GainNode);
    const wasMuted = audioManager.muted;
    const call = { pan: 0, indoors: false, apart: 0.38, long: 0.2 };
    audioManager.muted = true;
    expect(playLorryNotes({ ...call, distance: 10 })).toBe(false);
    audioManager.muted = false;
    expect(playLorryNotes({ ...call, distance: 500 })).toBe(false);
    expect(makes).not.toHaveBeenCalled();
    expect(playLorryNotes({ ...call, distance: 10 })).toBe(true);
    audioManager.muted = wasMuted;
    vi.restoreAllMocks();
    // Silent between the two, and at the end; never loud.
    const at = (t: number) => levels.filter(([when]) => when <= t + 5.011).at(-1)![1];
    expect([at(0.1), at(0.25), at(0.5), at(0.7)].map((v) => v > 0)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(Math.max(...levels.map(([, v]) => v))).toBeLessThan(0.1);
  });
});

describe('the bread at the market', () => {
  it('stands clear of everybody who walks the square', () => {
    const { minX, maxX, minZ, maxZ } = BREAD_RACK_SOLID;
    let nearest = Infinity;
    for (const { day, stops } of MARKET_PEOPLE) {
      const line = [...(day?.approach ?? []), ...stops.map((stop) => stop.position)].map((p) => [
        p[0],
        p[p.length - 1] as number,
      ]);
      line.push(line[line.length - stops.length]);
      for (let i = 1; i < line.length; i++)
        for (let t = 0; t <= 1; t += 0.02) {
          const x = line[i - 1][0] + t * (line[i][0] - line[i - 1][0]);
          const z = line[i - 1][1] + t * (line[i][1] - line[i - 1][1]);
          nearest = Math.min(
            nearest,
            Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ))
          );
        }
    }
    // The nearest are the buyer and the seller at the counter itself, beside it.
    expect(nearest).toBeGreaterThan(0.6);
  });

  it('is sold through the day, last loaf by last loaf', () => {
    const { geometry, ends } = breadGeometry();
    expect(ends[ends.length - 1]).toBe(geometry.index!.count);
    expect(loavesLeft(8, ends.length, 9, 17)).toBe(0);
    expect(loavesLeft(10, ends.length, 9, 17)).toBe(ends.length);
    const late = loavesLeft(16.5, ends.length, 9, 17);
    expect(late).toBeGreaterThan(8);
    expect(late).toBeLessThan(ends.length * 0.6);
    expect(loavesLeft(17, ends.length, 9, 17)).toBe(0);
  });
});
