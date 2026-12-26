/**
 * TWO SMALL THINGS THAT HAPPEN IN THE SKY (art E12), and never at one time: at
 * first light an aeroplane draws a rose trail over the north, and now and then
 * in the small hours a star falls. Both are one bright line on the dome, drawn
 * before its clouds, so cloud passes in front of it. No draw of its own.
 *
 * Where the line is follows from the clock alone.
 */
import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';
import { getOvercastWeight, type AtmosphereState } from '../../simulation/atmosphere';

/** The small events of the day, here and in `exterior/HourFlocks.tsx`. */
export const HOUR_EVENTS = visualTerm('artE12hours');

const smoothstep = THREE.MathUtils.smoothstep;
const chance = (n: number, salt: number): number => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export interface SkyStreak {
  /** 0 when there is nothing to draw. */
  strength: number;
  /** 1 for the aeroplane's trail, which widens behind it; 0 for a star, which tapers. */
  trail: number;
  readonly head: THREE.Vector3;
  readonly tail: THREE.Vector3;
}
export const createSkyStreak = (): SkyStreak => ({
  strength: 0,
  trail: 0,
  head: new THREE.Vector3(0, 1, 0),
  tail: new THREE.Vector3(1, 0, 0),
});

/** Out of the haze in the north-east, up and over to the north-west. */
const TRAIL_FROM = new THREE.Vector3(0.62, 0.05, -0.78).normalize();
const TRAIL_TO = new THREE.Vector3(-0.78, 0.5, -0.38).normalize();
const FIRST = 5.35;
const LAST = 6.25;
/** Hours between two chances of a falling star, and how long one burns. */
const STAR_SLOT = 0.25;
const STAR_LIFE = 0.013;

export function sampleSkyStreak(
  hour: number,
  sky: Pick<AtmosphereState, 'cloudCoverage' | 'precipitation'>,
  moving: boolean,
  out: SkyStreak
): SkyStreak {
  out.strength = 0;
  const clear =
    (1 - getOvercastWeight(sky.cloudCoverage)) * (1 - smoothstep(sky.precipitation, 0, 0.15));
  if (clear <= 0) return out;
  if (hour > FIRST && hour < 6.8) {
    const flown = Math.min(1, (hour - FIRST) / (LAST - FIRST));
    out.trail = 1;
    out.tail.copy(TRAIL_FROM);
    // Slow while it is far off, quicker as it comes over.
    out.head.lerpVectors(TRAIL_FROM, TRAIL_TO, 0.02 + 0.98 * flown ** 1.6).normalize();
    out.strength = clear * smoothstep(hour, FIRST, 5.5) * (1 - smoothstep(hour, 6.2, 6.8));
    return out;
  }
  if (!moving || (hour >= 3.4 && hour <= 21.6)) return out;
  const slot = Math.floor(hour / STAR_SLOT);
  if (chance(slot, 1) > 0.7) return out;
  const age = (hour - (slot + 0.2 + 0.6 * chance(slot, 2)) * STAR_SLOT) / STAR_LIFE;
  if (age <= 0 || age >= 1) return out;
  const bearing = chance(slot, 3) * Math.PI * 2;
  const high = 0.32 + 0.42 * chance(slot, 4);
  const across = bearing + (0.16 + 0.14 * chance(slot, 5)) * (chance(slot, 6) < 0.5 ? -1 : 1);
  const at = (share: number, target: THREE.Vector3) =>
    target
      .set(
        Math.sin(bearing + (across - bearing) * share),
        high - 0.24 * share,
        Math.cos(bearing + (across - bearing) * share)
      )
      .normalize();
  out.trail = 0;
  at(Math.min(1, age * 1.35 + 0.02), out.head);
  at(Math.max(0, age * 1.35 - 0.38), out.tail);
  out.strength = clear * smoothstep(age, 0, 0.12) * (1 - smoothstep(age, 0.62, 1));
  return out;
}

export const STREAK = {
  uStreak: { value: new THREE.Vector2() },
  uStreakHead: { value: new THREE.Vector3(0, 1, 0) },
  uStreakTail: { value: new THREE.Vector3(1, 0, 0) },
};

const streak = createSkyStreak();
export function updateSkyStreak(hour: number, sky: AtmosphereState, moving: boolean): void {
  sampleSkyStreak(hour, sky, moving, streak);
  STREAK.uStreak.value.set(streak.strength * HOUR_EVENTS.value, streak.trail);
  STREAK.uStreakHead.value.copy(streak.head);
  STREAK.uStreakTail.value.copy(streak.tail);
}

export const STREAK_DECLARATIONS = /* glsl */ `
uniform vec2 uStreak;
uniform vec3 uStreakHead;
uniform vec3 uStreakTail;
`;

export const STREAK_BLOCK = /* glsl */ `
  // A TRAIL AT DAWN, A FALLING STAR BY NIGHT (uStreak, skyStreak.ts).
  if ( uStreak.x > 0.001 ) {
    vec3 streakRun = uStreakHead - uStreakTail;
    float streakAt = dot( direction - uStreakTail, streakRun ) / max( dot( streakRun, streakRun ), 1e-6 );
    float streakOff = dot( direction, normalize( cross( uStreakTail, uStreakHead ) ) );
    float streakPixel = max( length( vec2( dFdx( streakOff ), dFdy( streakOff ) ) ), 1e-5 );
    float streakBehind = 1.0 - streakAt;
    float streakTorn = texture2D( uCloudNoise, vec2( streakAt * 1.7, streakOff * 9.0 ) ).r;
    float streakWide = mix( 0.0011 * ( 0.3 + 0.7 * streakAt ),
      0.0013 + 0.0050 * smoothstep( 0.05, 1.0, streakBehind ) * ( 0.5 + streakTorn ), uStreak.y );
    streakWide = max( streakWide, streakPixel * 0.9 );
    float streakBody = exp( -pow( streakOff / streakWide, 2.0 ) )
      * step( 0.0, dot( direction, uStreakTail + uStreakHead ) )
      * ( 1.0 - smoothstep( 0.985, 1.0, streakAt ) );
    streakBody *= mix( smoothstep( 0.0, 0.9, streakAt ),
      smoothstep( 0.0, 0.10, streakAt ) * mix( 0.95, 0.05 + 0.85 * streakTorn, streakBehind ), uStreak.y );
    // High up, the trail is in the sun before the ground is.
    vec3 streakLight = mix( vec3( 1.7, 1.75, 1.9 ), vec3( 1.62, 0.92, 0.80 ), uStreak.y );
    sky = mix( sky, streakLight, clamp( streakBody * uStreak.x * mix( 1.0, 0.64, uStreak.y ), 0.0, 1.0 ) );
  }
`;
