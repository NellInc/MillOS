import { afterEach, describe, expect, it } from 'vitest';
import { sampleAtmosphere, sampleCelestial } from '../atmosphere';
import { LIVE_SKY, STORM_FRONT, resetLiveSky, shownWeather, stepLiveSky } from '../liveSky';
import {
  FRONT,
  calendarSky,
  combineHours,
  createSkyState,
  skyWord,
  sunOnSheet,
  weatherDay,
} from '../weatherCalendar';

const sky = createSkyState();
/** Every ten game minutes of a day. */
const HOURS = Array.from({ length: 144 }, (_, i) => i / 6);

afterEach(resetLiveSky);

describe('the weather calendar', () => {
  it('shows cloud, rain and a clearing sky in any three days running', () => {
    const days = Array.from({ length: 80 }, (_, day) =>
      HOURS.map((hour) => {
        const { cloudCoverage } = calendarSky(day, hour, sky);
        return { word: skyWord(sky), closed: cloudCoverage > 0.6 };
      })
    );
    const words = days.map((day) => day.map(({ word }) => word));
    for (let day = 0; day + 3 <= days.length; day += 1) {
      const run = days.slice(day, day + 3).flat();
      const rain = run.findIndex(({ word }) => word === 'rain');
      expect(rain, `rain in days ${day} to ${day + 2}`).toBeGreaterThan(-1);
      // With the sun in the east a front's first rain falls through sunshine.
      expect(run.slice(0, rain + 4).some(({ closed }) => closed)).toBe(true);
      expect(run.slice(rain).some(({ word, closed }) => word === 'clear' && !closed)).toBe(true);
    }
    // A new game opens fair, and most of the hours of a month stay dry.
    expect(words[0].slice(0, 80)).not.toContain('rain');
    const wet = words.flat().filter((word) => word === 'rain').length / words.flat().length;
    expect(wet).toBeGreaterThan(0.03);
    expect(wet).toBeLessThan(0.2);
  });

  it('is the same for the same day and hour, whatever was asked before', () => {
    const first = structuredClone(calendarSky(10, 15.3, createSkyState()));
    for (let day = 0; day < 40; day += 1) calendarSky(day, 9, sky);
    expect(calendarSky(10, 15.3, createSkyState())).toEqual(first);
  });

  it('never jumps: a minute changes the light by a few parts in a hundred, midnight too', () => {
    let last = { ...calendarSky(0, 0, sky) };
    for (let minute = 1; minute < 20 * 1440; minute += 1) {
      const now = calendarSky(Math.floor(minute / 1440), (minute % 1440) / 60, sky);
      const where = `day ${Math.floor(minute / 1440)}, ${((minute % 1440) / 60).toFixed(2)}`;
      expect(Math.abs(now.cloudCoverage - last.cloudCoverage), where).toBeLessThan(0.05);
      expect(Math.abs(now.lightMultiplier - last.lightMultiplier), where).toBeLessThan(0.05);
      expect(Math.abs(now.precipitation - last.precipitation), where).toBeLessThan(0.15);
      expect(Math.abs(now.wetness - last.wetness), where).toBeLessThan(0.12);
      last = { ...now };
    }
  });

  it('keeps its fronts inside their day and out of each other', () => {
    for (let day = 0; day < 200; day += 1) {
      const { fronts } = weatherDay(day);
      fronts.forEach(({ start, end }, i) => {
        expect(start - FRONT.far[1] / FRONT.speed).toBeGreaterThan(0);
        expect(end + FRONT.gone[1] / FRONT.speed).toBeLessThan(24.05);
        expect(end).toBeGreaterThan(start);
        if (i) expect(start - fronts[i - 1].end).toBeGreaterThan(2.4);
      });
    }
  });

  it('puts the sun where the sky puts it', () => {
    for (const hour of [8, 10, 12, 14, 16]) {
      const [x, y, z] = sampleCelestial(sampleAtmosphere(0, hour, 'clear')).sunDirection;
      const along = (x * FRONT.from[0] + z * FRONT.from[1]) / y;
      expect(sunOnSheet(hour)).toBeCloseTo(Math.min(7, Math.max(-4, along)), 5);
    }
  });
});

it('stands the combines still in the rain, and has them where the plant counts them afterwards', () => {
  let last = combineHours(0).hours;
  let stood = 0;
  for (let i = 1; i <= 30 * 240; i += 1) {
    const hours = i / 240;
    const at = { ...combineHours(hours) };
    const lag = hours - at.hours;
    const step = at.hours - last;
    // Whole circuits are dropped at once where they show nothing; else no jump, never backwards.
    const jumped = Math.round(step / 2) * 2;
    expect(step - jumped).toBeGreaterThan(-1e-9);
    expect(step - jumped).toBeLessThan(1 / 240 + 1e-9);
    if (jumped) expect(lag).toBe(0);
    const { precipitation } = calendarSky(Math.floor(hours / 24), hours % 24, sky);
    if (precipitation > 0.3) expect(at.still).toBe(true);
    if (at.still) stood += 1;
    last = at.hours;
  }
  expect(stood).toBeGreaterThan(300);
});

describe('the sky as it stands now', () => {
  it('leaves every sample as it was until it is switched on', () => {
    expect(sampleAtmosphere(0, 15.4, 'clear').precipitation).toBe(0);
    stepLiveSky(0, 15.4, false);
    expect(sampleAtmosphere(0, 15.4, 'clear').precipitation).toBeGreaterThan(0.4);
    // Another hour is not the present: a made-up sample keeps the weather it names.
    expect(sampleAtmosphere(0, 12, 'clear').cloudCoverage).toBe(0.2);
    // The day has turned but a smoothed hour still says midnight is to come: no flash of another sky.
    const { cloudCoverage } = stepLiveSky(1, 0.001, false);
    expect(sampleAtmosphere(1, 23.999, 'clear').cloudCoverage).toBe(cloudCoverage);
    resetLiveSky();
    expect(sampleAtmosphere(0, 15.4, 'clear').precipitation).toBe(0);
  });

  it('builds an incident storm over minutes and lets it leave the same way', () => {
    const at = (minute: number, open: boolean) => stepLiveSky(0, 10 + minute / 60, open);
    at(0, false);
    expect(at(1, true).cloudCoverage).toBeLessThan(0.35);
    let last = LIVE_SKY.cloudCoverage;
    for (let m = 1.25; m <= 30; m += 0.25) {
      const now = at(m, true).cloudCoverage;
      expect(now - last).toBeLessThan(0.16);
      last = now;
    }
    expect(LIVE_SKY.cloudCoverage).toBeCloseTo(0.9, 2);
    expect(LIVE_SKY.stormHere).toBeGreaterThan(0.9);
    // Closed: it still rains for a while, and the game's word for that is rain.
    expect(at(31, false).word).toBe('rain');
    for (let m = 32; m < 31 + STORM_FRONT.leaves + 20; m += 1) at(m, false);
    expect(LIVE_SKY.word).toBe('clear');
    expect(LIVE_SKY.cloudCoverage).toBeLessThan(0.35);
    expect(LIVE_SKY.wetness).toBeGreaterThan(0.3);
  });

  it("brings a storm's cloud up over the hills and takes the last of it down by degrees", () => {
    // A quarter of a game minute: one tick at the standard pace.
    const at = (tick: number, open: boolean) => stepLiveSky(1, 13 + tick / 240, open).storm;
    let last = at(0, false).strength;
    for (let tick = 1; tick <= 160; tick += 1) {
      const { strength } = at(tick, true);
      expect(Math.abs(strength - last)).toBeLessThan(0.15);
      last = strength;
    }
    expect(last).toBe(1);
    // Beyond 45 heights the dome shows none of the sheet, so its back starts out of sight.
    expect(at(161, false).edgeOut).toBeGreaterThan(45);
    expect(at(180, false).edgeOut).toBeCloseTo((STORM_FRONT.leaves - 19 / 4) * (80 / 60), 6);
  });

  it('calls it rain and storm when they are here, not when the incident opens', () => {
    expect(shownWeather('storm')).toBe('storm');
    const at = (minute: number) => stepLiveSky(1, 13 + minute / 60, minute > 0);
    at(0);
    at(1);
    expect(shownWeather('storm')).toBe('clear');
    const words = new Set<string>();
    for (let minute = 1.25; minute <= 40; minute += 0.25) {
      const { precipitation } = at(minute);
      const word = shownWeather('storm');
      words.add(word);
      expect(word === 'rain' || word === 'storm').toBe(precipitation >= 0.12);
    }
    expect([...words].at(-1)).toBe('storm');
  });

  it('has a storm that was open when the game was loaded stand overhead at once', () => {
    expect(stepLiveSky(4, 13, true).stormHere).toBeGreaterThan(0.9);
  });
});
