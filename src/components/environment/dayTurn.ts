/**
 * The two ends of the day, each with its own light (art E12).
 *
 * The sun's path is the same either side of noon, so everything drawn from its
 * height alone made dawn a dusk played backwards. Here is what tells them apart:
 * how far we are into the morning half of the day, dawn's own rose and pale
 * lemon in place of dusk's orange, and the gold that comes into the sky from
 * about a quarter to five, an hour before the burning clouds.
 *
 * All of it is a pure function of the clock. Both shares are exactly 0 at noon
 * and at midnight, where the two halves of the day meet, and deep night and full
 * day are the ones they were.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { getOvercastWeight, lowSunShare, type AtmosphereState } from '../../simulation/atmosphere';
import { STREAK, STREAK_BLOCK, STREAK_DECLARATIONS, updateSkyStreak } from './skyStreak';

/** Dawn's colours and the early gold can be taken away one at a time, on top of E12. */
const DAWN_COLOURS = visualTerm('artE12dawn');
const EARLY_GOLD = visualTerm('artE12gold');

const smoothstep = THREE.MathUtils.smoothstep;

/** 1 through the morning, 0 from noon to midnight, and 0 at the seams. */
export const morningShare = (solarAngle: number): number =>
  Number.isFinite(solarAngle) ? smoothstep(Math.cos(solarAngle), 0, 0.35) : 0;

/**
 * How much gold is in an afternoon sky: none until four, a third at a
 * quarter to five, most of it by five, and gone when the sun is down and the clouds burn.
 */
export function eveningGold(
  atmosphere: Pick<AtmosphereState, 'solarAngle' | 'solarElevation' | 'cloudCoverage'>
): number {
  const { solarAngle, solarElevation, cloudCoverage } = atmosphere;
  if (!Number.isFinite(solarAngle) || !Number.isFinite(solarElevation)) return 0;
  return (
    smoothstep(-Math.cos(solarAngle), 0, 0.35) *
    (1 - smoothstep(solarElevation, 0.17, 0.5)) *
    smoothstep(solarElevation, -0.02, 0.1) *
    (1 - getOvercastWeight(cloudCoverage))
  );
}

/** The warm colours of a low sun, as the sky's frame loop uses them. */
export interface LowSunTones {
  readonly horizon: THREE.Color;
  readonly core: THREE.Color;
  readonly halo: THREE.Color;
  readonly sunwardAir: THREE.Color;
  readonly awayAir: THREE.Color;
  readonly ridge: THREE.Color;
}
/** Dawn has a night's clean air in front of it: rose and pale lemon, not amber. */
const DAWN_TONES: LowSunTones = {
  horizon: new THREE.Color('#e6a9b0'),
  core: new THREE.Color('#ffe9c4'),
  halo: new THREE.Color('#ffcb94'),
  sunwardAir: new THREE.Color('#ffd8cb'),
  awayAir: new THREE.Color('#94a9da'),
  ridge: new THREE.Color('#ffb8a4'),
};
const DUSK_AFTERGLOW = new THREE.Color('#ff9068');
const DAWN_AFTERGLOW = new THREE.Color('#f58b9c');
/** What the wide water takes of the gold sky it lies under. */
const GOLD_WATER = new THREE.Color('#e9c08f');

/** One set: the dome draws with it, and the water reads the gold. */
export const DAY_TURN = { uDawn: { value: 0 }, uGold: { value: 0 }, ...STREAK };

export interface DayTurn {
  readonly tones: LowSunTones;
  /** `moving` is false for a visitor who asks for less motion. */
  readonly update: (atmosphere: AtmosphereState, afterglow: THREE.Color, moving: boolean) => void;
}

/** With E12 off the tones are dusk's own colour objects, and nothing is written. */
export function createDayTurn(dusk: LowSunTones): DayTurn {
  if (!artOn('E12')) return { tones: dusk, update: () => undefined };
  const names = Object.keys(dusk) as (keyof LowSunTones)[];
  const tones = Object.fromEntries(
    names.map((name) => [name, dusk[name].clone()])
  ) as unknown as LowSunTones;
  return {
    tones,
    update(atmosphere, afterglow, moving) {
      const dawn = morningShare(atmosphere.solarAngle) * DAWN_COLOURS.value;
      DAY_TURN.uDawn.value = dawn;
      DAY_TURN.uGold.value = eveningGold(atmosphere) * EARLY_GOLD.value;
      for (const name of names) tones[name].copy(dusk[name]).lerp(DAWN_TONES[name], dawn);
      afterglow.copy(DUSK_AFTERGLOW).lerp(DAWN_AFTERGLOW, dawn);
      updateSkyStreak((atmosphere.simulationMinutes % 1440) / 60, atmosphere, moving);
    },
  };
}

/**
 * The first sun through clean air is pale gold and a little weaker than the
 * evening's: it has not yet a day's dust to come through. Keeps red as the
 * measure, so the low sun's gain (`LOW_SUN_KEY_GAIN`) stays in the colour.
 */
export function dawnKeyColour(key: THREE.Color, solarElevation: number): THREE.Color {
  const share = DAY_TURN.uDawn.value * lowSunShare(solarElevation) ** 2;
  if (share <= 0) return key;
  const { r } = key;
  key.r += (r * 0.82 - r) * share;
  key.g += (Math.max(key.g * 0.82, r * 0.5) - key.g) * share;
  key.b += (Math.max(key.b * 0.82, r * 0.32) - key.b) * share;
  return key;
}

/** What is left of the film grade's amber at this hour. */
export const dawnGradeShare = (): number => 1 - 0.7 * DAY_TURN.uDawn.value;

/** The early gold reaches the water by the sky it mirrors, and dawn leaves it silver. */
export function goldenWater(horizon: THREE.Color): THREE.Color {
  const silver = 0.4 * DAY_TURN.uDawn.value * (horizon.r > horizon.b ? 1 : 0);
  if (silver > 0) {
    const light = 0.2126 * horizon.r + 0.7152 * horizon.g + 0.0722 * horizon.b;
    horizon.r += (light - horizon.r) * silver;
    horizon.g += (light - horizon.g) * silver;
    horizon.b += (light * 1.12 - horizon.b) * silver;
    return horizon;
  }
  const gold = DAY_TURN.uGold.value;
  if (gold <= 0) return horizon;
  const light = 0.2126 * horizon.r + 0.7152 * horizon.g + 0.0722 * horizon.b;
  const own = 0.2126 * GOLD_WATER.r + 0.7152 * GOLD_WATER.g + 0.0722 * GOLD_WATER.b;
  const share = (0.42 * gold * light) / own;
  const keep = 1 - 0.42 * gold;
  return horizon.setRGB(
    horizon.r * keep + GOLD_WATER.r * share,
    horizon.g * keep + GOLD_WATER.g * share,
    horizon.b * keep + GOLD_WATER.b * share
  );
}

export const DAY_TURN_KEY = '|turn-e12-v5';

const VOID_MAIN = 'void main() {';
const BEFORE_NIGHT = '  // NIGHT SKY (uAtmNightSky)';
/** Dusk's own radiance on the left, dawn's on the right. */
const RADIANCE: readonly (readonly [string, string])[] = [
  ['vec3(.034,.061,.169)', 'vec3(.036,.110,.240)'],
  ['vec3(.465,.143,.207)', 'vec3(.400,.250,.420)'],
  ['vec3(1.164,.415,.161)', 'mix( vec3(.800,.560,.690), vec3(1.160,.720,.480), .5 + .5*bearing )'],
  ['vec3(.92,.43,.19)', 'vec3(1.050,.800,.250)'],
  ['vec3(1.38,.536,.188)', 'vec3(1.420,.720,.640)'],
  ['vec3(.188,.078,.163)', 'vec3(.170,.150,.310)'],
  ['vec3(.087,.066,.158)', 'vec3(.100,.120,.250)'],
  ['vec3(.361,.115,.108)', 'vec3(.480,.250,.340)'],
  ['vec3(1.27,.421,.131)', 'vec3(1.420,.740,.600)'],
];
/** The Earth's own shadow, blue along the west under the rose while the sun is still down. */
const BEFORE_MOONLIGHT = '  float moonlight = openSky*';
const EARTH_SHADOW = /* glsl */ `
  float dawnShade = uDawn * embers * ( 1.0 - smoothstep( -0.75, 0.25, bearing ) )
    * ( 1.0 - smoothstep( 0.035, 0.135, airHeight ) );
  sky = mix( sky, vec3( .215, .275, .470 ), dawnShade * 0.62 );
`;
/** A night's still air has fewer combed clouds in it than the end of a warm day. */
const COMBED = 'openSky*strand*(.37+.37*embers)';
const CLOUDS = '  vec4 clouds = millosSkyClouds(';
const CLOUD_WARMTH = 'lowSunSky * uSunOpacity * 0.42 * uAtmDusk);';

const GOLD_BLOCK = /* glsl */ `
  // THE GOLD BEFORE SUNSET (uGold, dayTurn.ts). The sky kept noon's pale blue over
  // ground that had been warm for an hour. It climbs as the sun sinks: honey round the
  // sun, a thinner peach the other way, and the blue overhead goes a little deeper for it.
  if ( uGold > 0.001 ) {
    float goldSide = 0.5 + 0.5 * dot( normalize( direction.xz + vec2( 0.0001 ) ),
      normalize( sunDir.xz + vec2( 0.0001 ) ) );
    float goldLow = 1.0 - smoothstep( 0.0,
      ( 0.20 + 0.26 * goldSide ) * ( 0.45 + 0.55 * uGold ), height );
    vec3 honey = mix( vec3( 1.10, 0.78, 0.55 ), vec3( 1.46, 0.88, 0.36 ), goldSide )
      * max( horizonLuma, 0.3 ) * 1.35;
    sky = mix( sky, honey, uGold * goldLow * ( 0.58 + 0.32 * goldSide ) );
    sky *= mix( vec3( 1.0 ), vec3( 0.88, 0.92, 1.0 ), uGold * smoothstep( 0.1, 0.7, height ) );
  }
`;

/** The dome's shader with a dawn of its own. Throws if the dome has lost a line this one needs. */
export function withDayTurn(domeFragmentShader: string): string {
  const once = (text: string, anchor: string, replacement: string) => {
    if (text.split(anchor).length !== 2)
      throw new Error(`Day's turn: the dome shader no longer has one "${anchor.trim()}"`);
    return text.replace(anchor, () => replacement);
  };
  let dome = once(
    domeFragmentShader,
    VOID_MAIN,
    `uniform float uDawn;\nuniform float uGold;${STREAK_DECLARATIONS}${VOID_MAIN}`
  );
  for (const [dusk, dawn] of RADIANCE) dome = once(dome, dusk, `mix( ${dusk}, ${dawn}, uDawn )`);
  dome = once(dome, COMBED, `openSky*strand*(.37+.37*embers)*(1.0-.42*uDawn*embers)`);
  dome = once(dome, BEFORE_MOONLIGHT, `${EARTH_SHADOW}${BEFORE_MOONLIGHT}`);
  dome = once(dome, CLOUD_WARMTH, `lowSunSky * uSunOpacity * (0.42 + 0.50 * uGold) * uAtmDusk);`);
  dome = once(dome, CLOUDS, `${STREAK_BLOCK}${CLOUDS}`);
  return once(dome, BEFORE_NIGHT, `${GOLD_BLOCK}${BEFORE_NIGHT}`);
}
