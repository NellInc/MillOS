/**
 * The last touches to the sky (art endView), laid over the finished dome: E10, E11, E12 and finSky.
 *
 *   EVENING CLOUD. A low sun gilds the side of a heap that faces it. The rest is lit by the
 *   blue overhead, so its underside is a cool grey. The whole cloud used to be multiplied by
 *   the sun's colour, shade and all, and shade times orange is brown.
 *   AFTER SUNSET. The high cloud is grey violet and glows on its underside; it had a flat purple
 *   middle inside a pink rim all round, like marbled paper. A heap keeps its own relief and no longer shows as an outline.
 *   ROWS. More small clouds among the big ones, and feet at less even heights.
 *   EDGES. Near clouds break into billows and wisps, and the one photograph that ended in a
 *   cut corner (the first) loses that corner.
 *   MOONLIGHT. The moon lights a heap as the sun does by day: the side that faces it, and a rim.
 *   STARS. Points, not discs: few bright ones, most of them faint, and gone toward the horizon.
 *   THE DAWN TRAIL. A quarter as wide, ragged where it is old, with an aeroplane at its head.
 *   THE BOW. As wide as a real one, thin enough to see the sky through, and fading out in the
 *   haze over the hills instead of stopping at their edge.
 */
export const END_SKY_KEY = '|end-v4';

const EVENING = 'lowSunSky * uSunOpacity * uAtmDusk';
/** 0 in a cloud's shade, 1 where the sun is on it. */
const sunlit = (cloud: string) =>
  `clamp( ( ${cloud}.g - uCloudShadow.g ) / max( uCloudLit.g - uCloudShadow.g, 0.02 ), 0.0, 1.0 )`;
const gild = (cloud: string) => `{
    float gilt = smoothstep( 0.22, 0.86, ${sunlit(cloud)} );
    ${cloud}.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.80, 0.83, 0.98 ), mix( vec3( 1.0 ), atmCloudWarm, 0.74 ) * 1.08, gilt ), ${EVENING} );
  }`;

/** Each line is in the dome once, and what takes its place. */
const SWAPS: ReadonlyArray<readonly [string, string]> = [
  // Evening.
  ['clouds.rgb *= atmCloudWarm;', gild('clouds')],
  ['banks.rgb *= atmCloudWarm;', gild('banks')],
  // After sunset.
  [
    'silk = mix(silk, mix(mix( vec3(1.38,.536,.188), vec3(1.420,.720,.640), uDawn ), mix( vec3(.188,.078,.163), vec3(.170,.150,.310), uDawn ), wetEdge), embers);',
    `float duskUnder = sheet - veil * .54 - .46 * textureLod( uCloudNoise, combed - vec2( 0.0, 0.085 ), 0.0 ).r;
  float duskLit = clamp( 0.30 + duskUnder * 5.5, 0.0, 1.0 ) * mix( 0.42, 1.0, sunward );
  vec3 duskBody = mix( mix( vec3( .150, .118, .225 ), vec3( .520, .215, .235 ), gold ), vec3( .30, .27, .42 ), uDawn );
  silk = mix( silk, mix( duskBody, mix( vec3( 1.32, .50, .235 ), vec3( 1.42, .72, .64 ), uDawn ), duskLit * duskLit ), embers );`,
  ],
  ['openSky*strand*(.37+.37*embers)', 'openSky*strand*(.37+.36*embers)'],
  [
    'belt * bankRim * (0.32 + 0.68 * rose);',
    'belt * ( 0.10 + 0.22 * bankRim ) * (0.32 + 0.68 * rose);',
  ],
  [
    'mix(bankShade, litFringe, clamp(bankGlow*(.35+.60*sunward) + bankRim*.18, 0.0, 1.0))',
    'mix(bankShade * 1.25 + vec3( 0.030, 0.034, 0.040 ), litFringe, clamp( bankGlow * ( 0.42 + 0.53 * sunward ) + bankRim * 0.06, 0.0, 1.0 ))',
  ],
  // Rows and edges.
  [
    'size = mix( 0.16, 1.0, size ) * mix( 0.62, 1.0, other );',
    'size = mix( 0.16, 1.0, size ) * mix( 0.36, 1.0, sqrt( other ) );',
  ],
  ['( 1.0 + 0.42 * fract( other * 9.1 ) )', '( 1.0 + 0.62 * fract( other * 9.1 ) )'],
  [
    'float body = cloud.a * smoothstep( 0.42, 0.98, inside + ragged * 0.35 + fine * 0.75 );',
    `float wisps = k > 1 ? textureLod( uCloudNoise, torn * 10.0 + seed, 0.0 ).r - 0.5 : 0.0;
    float cut = whichOne == 0.0 ? smoothstep( 0.72, 0.90, at.x + ragged * 0.22 + fine * 0.14 ) : 0.0;
    float body = cloud.a * smoothstep( 0.42, 0.98, inside - cut * 1.1 + ragged * 0.35 + fine * 0.75 + wisps * 0.34 );`,
  ],
  // Moonlight. `endLamp` is the sun by day and the moon by night, `endSilver` nothing by day.
  [
    'vec4 millosCumulusBanks( vec3 dir,',
    'vec3 endLamp;\nvec3 endSilver;\nvec4 millosCumulusBanks( vec3 dir,',
  ],
  [
    'float sunSide = ( dir.x * sunDir.z - dir.z * sunDir.x ) / level;',
    `float sunSide = ( dir.x * endLamp.z - dir.z * endLamp.x ) / level;
  float moonNear = max( dot( dir, endLamp ), 0.0 );`,
  ],
  [
    'float air = exp( -FAIR_BASE[ k ] * 9.0 );',
    `if ( endSilver.g > 0.001 ) {
      float moonSide = clamp( light + side * 0.9, 0.0, 1.0 );
      colour *= mix( 0.55, 1.12, moonSide );
      colour += endSilver * ( moonSide * moonSide * ( 0.030 + 0.20 * pow( moonNear, 24.0 ) )
        + rim * smoothstep( 0.25, 0.9, moonSide ) * 0.34 * pow( moonNear, 40.0 ) );
    }
    float air = exp( -FAIR_BASE[ k ] * 9.0 );`,
  ],
  [
    'vec4 banks = millosCumulusBanks(',
    `float endNight = uNightShown.z * openSky * ( 1.0 - smoothstep( 0.0, 0.2, daylight ) );
  endLamp = endNight > 0.0 ? uNightMoonDirection : sunDir;
  endSilver = vec3( 0.72, 0.86, 1.10 ) * endNight * ( 0.35 + 0.65 * uNightMoonPhase.z );
  vec4 banks = millosCumulusBanks(`,
  ],
  // The edge light went all round a cloud, base and all, and read as a drawn outline.
  [
    '(0.22 * exp(-rim * 9.0) + 0.028 * exp(-rim * 2.6))',
    '(0.07 * exp(-rim * 9.0) + 0.010 * exp(-rim * 2.6))',
  ],
  // Stars.
  ['float width = 0.66 + 0.75 * light;', 'float width = 0.52 + 0.50 * light;'],
  ['mix(19.0, 5.0, sqrt(light))', 'mix(10.0, 5.2, sqrt(light))'],
  // Not one of them through the thick of a high cloud.
  [
    'nightStars(starDir, pixel) * drowned;',
    'nightStars(starDir, pixel) * drowned * ( 1.0 - openSky * strand );',
  ],
  ['float airy = smoothstep(0.0, 0.2, height);', 'float airy = smoothstep(0.03, 0.40, height);'],
  // The dawn trail.
  [
    '0.0013 + 0.0050 * smoothstep( 0.05, 1.0, streakBehind ) * ( 0.5 + streakTorn )',
    '0.0004 + 0.0021 * smoothstep( 0.02, 1.0, streakBehind ) * smoothstep( 0.15, 0.75, streakLump )',
  ],
  [
    'float streakTorn = texture2D(',
    'float streakLump = texture2D( uCloudNoise, vec2( streakAt * 6.0, streakOff * 30.0 ) ).r;\n    float streakTorn = texture2D(',
  ],
  [
    'mix( 0.95, 0.05 + 0.85 * streakTorn, streakBehind )',
    'mix( 1.0, 0.75 * streakLump * streakTorn, smoothstep( 0.0, 0.9, streakBehind ) )',
  ],
  ['vec3( 1.62, 0.92, 0.80 )', 'vec3( 1.42, 1.16, 1.00 )'],
  [
    'sky = mix( sky, streakLight, clamp(',
    `float streakPlane = length( direction - uStreakHead ) / streakPixel;
    sky = mix( sky, vec3( 1.5, 1.42, 1.30 ), uStreak.y * smoothstep( 0.85, 1.0, uStreak.x ) * exp( -streakPlane * streakPlane * 0.45 ) );
    sky = mix( sky, streakLight, clamp(`,
  ],
  // The bow.
  ['float first = ( turn - 40.1 ) / 2.5;', 'float first = ( turn - 40.5 ) / 1.9;'],
  [
    'vec3 light = uSunTint * ( band * 0.34 + faint * 0.085 + vec3( 0.055 ) * within );',
    `float clearOfHaze = mix( 0.12, 1.0, smoothstep( 0.02, 0.24, height ) );
    band = mix( vec3( dot( band, vec3( 0.34 ) ) ), band, 0.66 );
    vec3 light = uSunTint * ( ( band * 0.235 + faint * 0.045 ) * clearOfHaze + vec3( 0.05 ) * within );`,
  ],
];

/** The finished dome's shader, night and all, with these in it. Throws if it has lost a line this one needs. */
export function withEndSky(domeFragmentShader: string): string {
  return SWAPS.reduce((dome, [from, to]) => {
    if (dome.split(from).length !== 2)
      throw new Error(`End sky: the dome shader no longer has one "${from.slice(0, 60)}"`);
    return dome.replace(from, () => to);
  }, domeFragmentShader);
}
