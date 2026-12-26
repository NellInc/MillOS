import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleAtmosphere } from '../../simulation/atmosphere';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { withWeatherFront } from '../../shaders/weatherFront';
import { createDayTurn, eveningGold, morningShare, withDayTurn, type LowSunTones } from './dayTurn';
import { withNightSky } from './nightSky';
import { OPTIMIZED_SKY_FRAGMENT_SHADER } from './OptimizedSkySystem';
import { createSkyStreak, sampleSkyStreak } from './skyStreak';

const clear = (hour: number) => sampleAtmosphere(1, hour, 'clear');

describe("the day's two ends (E12)", () => {
  it('tells morning from evening at one height of the sun, and meets itself at noon and midnight', () => {
    expect(morningShare(clear(6).solarAngle)).toBe(1);
    expect(morningShare(clear(18).solarAngle)).toBe(0);
    for (const hour of [0, 12, 11.99, 23.99])
      expect(morningShare(clear(hour).solarAngle)).toBeLessThan(0.001);
  });

  it('warms the sky from a quarter to five, in the evening only and only under a clear sky', () => {
    expect(eveningGold(clear(15.5))).toBe(0);
    expect(eveningGold(clear(16.75))).toBeGreaterThan(0.25);
    expect(eveningGold(clear(17.4))).toBeGreaterThan(0.9);
    expect(eveningGold(clear(18.4))).toBe(0);
    for (const hour of [6, 6.6, 7.25]) expect(eveningGold(clear(hour))).toBe(0);
    expect(eveningGold(sampleAtmosphere(1, 17.4, 'storm'))).toBe(0);
  });

  it('fits the dome with and without the night sky and the weather fronts, in one draw', () => {
    const dome = OPTIMIZED_SKY_FRAGMENT_SHADER;
    for (const text of [dome, withNightSky(dome), withWeatherFront(dome)]) {
      const turned = withDayTurn(text);
      expect(turned.split('mix( vec3(').length).toBeGreaterThan(9);
      expect(turned).toContain('uniform float uDawn;');
    }
    // The order the sky itself uses.
    expect(withNightSky(withWeatherFront(withDayTurn(dome)))).toContain('uStreakHead');
  });

  it("hands back dusk's own colours and leaves the glow alone while its terms are at nought", () => {
    const colour = () => new THREE.Color('#e8a66d');
    const dusk: LowSunTones = {
      horizon: colour(),
      core: colour(),
      halo: colour(),
      sunwardAir: colour(),
      awayAir: colour(),
      ridge: colour(),
    };
    for (const term of ['artE12dawn', 'artE12gold']) visualTerm(term).value = 0;
    const turn = createDayTurn(dusk);
    const glow = new THREE.Color('#ff9068');
    turn.update(clear(6), glow, true);
    if (!artOn('E12')) expect(turn.tones).toBe(dusk);
    for (const tone of Object.values(turn.tones)) expect(tone.getHexString()).toBe('e8a66d');
    expect(glow.getHexString()).toBe('ff9068');
  });
});

describe('the line in the sky (E12)', () => {
  const at = (hour: number, moving = true, weather: 'clear' | 'rain' = 'clear') =>
    sampleSkyStreak(hour, sampleAtmosphere(1, hour, weather), moving, createSkyStreak());

  it('is a trail at first light that only grows, and is gone in daylight', () => {
    expect(at(5.2).strength).toBe(0);
    expect(at(6).strength).toBeGreaterThan(0.9);
    const reach = (hour: number) => at(hour).head.angleTo(at(hour).tail);
    expect(reach(6)).toBeGreaterThan(reach(5.7));
    expect(at(7).strength).toBe(0);
    expect(at(6, true, 'rain').strength).toBeLessThan(0.05);
  });

  it('is a falling star a few times a night, seldom and always downward', () => {
    let lit = 0;
    let steps = 0;
    for (let hour = 21.7; hour < 27.3; hour += 0.001, steps++) {
      const star = at(hour % 24);
      if (star.strength <= 0) continue;
      lit += 1;
      expect(star.head.y).toBeLessThan(star.tail.y);
      expect(star.head.y).toBeGreaterThan(0);
      expect(at(hour % 24, false).strength).toBe(0);
    }
    expect(lit).toBeGreaterThan(30);
    expect(lit / steps).toBeLessThan(0.05);
    expect(at(13).strength).toBe(0);
  });
});
