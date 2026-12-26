/**
 * A front in the sky dome (art E10): the sheet of cloud of `weatherCalendar.ts`
 * drawn where it stands, the rain under it, the bow opposite the sun, and the
 * light of a flash inside it.
 *
 * The sheet is level, so a direction meets it at `d.xz / d.y` cloud heights
 * from overhead. Its straight edge is therefore low and bowed while it is far
 * off, climbs slowly, and crosses the zenith quickly, as real ones do.
 *
 * With the calendar off (`uFrontLive` 0, every benchmark and picture page that
 * does not ask for it) the dome is the one it was.
 */
import * as THREE from 'three';
import { FRONT } from '../simulation/weatherCalendar';

export const createWeatherFrontUniforms = () => ({
  uFrontLive: { value: 0 },
  /** Edge in, edge out, strength, darkness: the calendar's sheet, then the storm's. */
  uFrontA: { value: new THREE.Vector4(99, 99, 0, 0) },
  uFrontB: { value: new THREE.Vector4(99, 99, 0, 0) },
  /** How hard it rains under each. */
  uFrontRain: { value: new THREE.Vector2() },
  uBankLit: { value: new THREE.Color(0.6, 0.64, 0.68) },
  uBankShade: { value: new THREE.Color(0.2, 0.23, 0.27) },
  uBow: { value: 0 },
  /** Where in the cloud the flash is, and how bright. */
  uBolt: { value: new THREE.Vector4(0, 0.3, 1, 0) },
});
export type WeatherFrontUniforms = ReturnType<typeof createWeatherFrontUniforms>;

/** One set, shared by the dome and by whoever writes it (`WeatherDriver`). */
export const WEATHER_FRONT = createWeatherFrontUniforms();

export const WEATHER_FRONT_KEY = '|front-e10-v3';

const DECLARATIONS = /* glsl */ `
uniform float uFrontLive;
uniform vec4 uFrontA;
uniform vec4 uFrontB;
uniform vec2 uFrontRain;
uniform vec3 uBankLit;
uniform vec3 uBankShade;
uniform float uBow;
uniform vec4 uBolt;

// How much of the sheet covers a point: x upwind of overhead, in cloud heights.
float frontSheet( vec4 front, float x, float ragged ) {
  float soft = 0.5 + 0.10 * abs( x );
  return front.z * smoothstep( -soft, soft, x + ragged - front.x )
    * ( 1.0 - smoothstep( -soft, soft, x - ragged * 0.8 - front.y ) );
}

// x: the cloud. y: rain hanging under it. z: how lit, 0 belly to 1 the leading edge.
vec4 frontAt( vec4 front, float rain, vec2 p, vec3 dir, float height ) {
  if ( front.z <= 0.001 ) return vec4( 0.0 );
  float along = dot( p, vec2( ${FRONT.from[0].toFixed(3)}, ${FRONT.from[1].toFixed(3)} ) );
  float across = dot( p, vec2( ${(-FRONT.from[1]).toFixed(3)}, ${FRONT.from[0].toFixed(3)} ) );
  // The pattern rides with the sheet, so it comes on as cloud and not as a wipe.
  vec2 q = vec2( along - front.x, across );
  float far = clamp( length( p ) * 0.06, 0.0, 1.0 );
  float roll = texture2D( uCloudNoise, q * vec2( 0.075, 0.034 ) + 0.13 ).r;
  float lump = texture2D( uCloudNoise, q * vec2( 0.21, 0.13 ) + vec2( 0.4, 0.7 ) ).r;
  float curl = texture2D( uCloudNoise, q * 0.52 + vec2( 0.9, 0.2 ) ).r;
  float body = roll * 0.5 + lump * 0.32 + curl * 0.18;
  float ragged = ( body - 0.5 ) * ( 5.0 + 0.5 * abs( along ) );
  float cloud = frontSheet( front, along, ragged );
  float inside = min( along + ragged - front.x, front.y - along );
  // The first of it is thin and stands in the sun; behind that hang the bellies.
  float edge = 1.0 - smoothstep( 0.0, 2.6 + 0.3 * abs( along ), inside );
  float belly = smoothstep( 0.34, 0.68, lump * 0.55 + curl * 0.25 + roll * 0.2 );
  float lit = clamp( edge * 0.72 + ( 1.0 - belly ) * ( 0.52 - 0.24 * front.w ), 0.0, 1.0 );
  // Rain in the distance: slanting grey skirts between the cloud and the hills.
  float bearing = atan( dir.x, dir.z );
  float skirt = texture2D( uCloudNoise, vec2( bearing * 1.9 + height * 0.55, 0.37 + front.x * 0.004 ) ).r;
  float fringe = 6.0 + 0.4 * abs( along );
  float within = along + ( skirt - 0.5 ) * 5.0;
  float under = front.z * smoothstep( -fringe, fringe, within - 2.5 - front.x )
    * ( 1.0 - smoothstep( -fringe, fringe, along - ( skirt - 0.5 ) * 4.0 - 2.5 - front.y ) );
  float hang = rain * under * ( 1.0 - smoothstep( 0.02, 0.34, height ) )
    * smoothstep( -0.1, 1.1, skirt );
  return vec4( cloud, hang, lit, far );
}

vec3 weatherFront( vec3 sky, vec3 dir, float height, vec3 deck, vec3 sun ) {
  float up = smoothstep( -0.05, 0.004, height );
  vec2 p = dir.xz / ( max( height, 0.0 ) + 0.022 );
  vec4 a = frontAt( uFrontA, uFrontRain.x, p, dir, height );
  vec4 b = frontAt( uFrontB, uFrontRain.y, p, dir, height );
  vec4 near = b.x * uFrontB.z > a.x * uFrontA.z ? b : a;
  float dark = max( a.x * uFrontA.w, b.x * uFrontB.w ) / max( max( a.x, b.x ), 0.001 );
  float cloud = max( a.x, b.x );
  vec3 shade = mix( mix( uBankLit, uBankShade, 0.45 ), uBankShade, dark );
  vec3 bank = mix( shade, uBankLit, near.z );
  // Far cloud stands behind more air.
  bank = mix( bank, horizonColor, near.w * 0.46 );
  // Once the sheet is closed overhead the dome's own deck carries it.
  bank = mix( bank, deck, uOvercastDeck * 0.55 );
  sky = mix( sky, bank, cloud * up );
  float hang = max( a.y, b.y );
  vec3 rain = mix( uBankShade, horizonColor, 0.42 ) * 0.92;
  sky = mix( sky, rain, clamp( hang, 0.0, 0.72 ) * up );

  // THE BOW: 42 degrees round the point opposite the sun, red outside, and a
  // faint second one at 52 the other way round. Only where rain still falls.
  if ( uBow > 0.001 ) {
    float turn = degrees( acos( clamp( dot( dir, -sun ), -1.0, 1.0 ) ) );
    vec4 wet = uFrontB.z * uFrontRain.y > uFrontA.z * uFrontRain.x ? uFrontB : uFrontA;
    float along = dot( p, vec2( ${FRONT.from[0].toFixed(3)}, ${FRONT.from[1].toFixed(3)} ) );
    float falls = wet.z * smoothstep( wet.x - 2.0, wet.x + 3.0, along )
      * ( 1.0 - smoothstep( wet.y - 0.5, wet.y + 6.0, along ) );
    float first = ( turn - 40.1 ) / 2.5;
    float second = ( 53.9 - turn ) / 3.7;
    vec3 band = exp( -pow( ( vec3( first ) - vec3( 0.86, 0.56, 0.24 ) ) / vec3( 0.21, 0.19, 0.20 ), vec3( 2.0 ) ) );
    band.r += 0.22 * exp( -pow( ( first - 0.06 ) / 0.13, 2.0 ) );
    vec3 faint = exp( -pow( ( vec3( second ) - vec3( 0.86, 0.56, 0.24 ) ) / vec3( 0.24 ), vec3( 2.0 ) ) );
    float within = ( 1.0 - smoothstep( 33.0, 40.6, turn ) ) * smoothstep( 8.0, 40.0, turn );
    // Brighter where the rain is thicker, so it is not one even ribbon.
    falls *= 0.72 + 0.5 * texture2D( uCloudNoise, dir.xz * 0.9 + height * 0.3 ).r;
    vec3 light = uSunTint * ( band * 0.34 + faint * 0.085 + vec3( 0.055 ) * within );
    sky += light * uBow * falls * up;
  }

  // A FLASH LIGHTS THE CLOUD FROM INSIDE. No bolt is drawn.
  if ( uBolt.w > 0.001 ) {
    float off = acos( clamp( dot( dir, uBolt.xyz ), -1.0, 1.0 ) );
    float heart = exp( -off * off * 5.5 ) * 0.95 + exp( -off * off * 0.9 ) * 0.30 + 0.05;
    sky += vec3( 0.70, 0.78, 1.0 ) * uBolt.w * heart * ( 0.35 + 0.95 * near.z ) * max( cloud, 0.25 ) * up;
  }
  return sky;
}
`;

const VOID_MAIN = 'void main() {';
const DECK = 'sky = mix( sky, overcastDeck, uOvercastDeck * smoothstep( -0.06, 0.0, height ) );';

/** The dome's shader with the front in it. Throws if the dome has lost a line this one needs. */
export function withWeatherFront(domeFragmentShader: string): string {
  for (const anchor of [VOID_MAIN, DECK])
    if (domeFragmentShader.split(anchor).length !== 2)
      throw new Error(`Weather front: the dome shader no longer has one "${anchor.trim()}"`);
  return domeFragmentShader
    .replace(VOID_MAIN, () => `${DECLARATIONS}\n${VOID_MAIN}`)
    .replace(
      DECK,
      () => `if ( uFrontLive > 0.5 ) sky = weatherFront( sky, direction, height, overcastDeck, sunDir );
  else ${DECK}`
    );
}
