/**
 * Rain rings on still water.
 *
 * Adapted from gokayfem/glsl-studies (MIT, https://github.com/gokayfem/glsl-studies),
 * liquids/lib/14_rain_rings_on_a_pond: drop events hashed per cell and per
 * cycle, each a capillary wave packet expanding from its impact point with a
 * short-lived central crater, filtered against the pixel footprint.
 *
 * WHAT IT REPLACES. The unified water shader's rain was one ring per 5.3 m tile,
 * every tile in phase, and its slope was added along one fixed diagonal, so
 * every "ring" tilted the reflection the same way. Here each event has its own
 * place, time and wavelength and its slope is RADIAL, so a ring catches the sky
 * on all sides.
 *
 * UNITS. `p` is world XZ in METRES and `time` is render seconds (the shaders'
 * `uTime`, which reduced motion freezes and the frame hold pins: D-122).
 * Drops land in cells `RAIN_RING_CELL` metres across, one candidate per cell
 * per `RAIN_RING_PERIOD` seconds; `precipitation` 0-1 decides how many of the
 * candidates actually fall. A ring travels `RAIN_RING_SPEED` m/s and lives one
 * period.
 *
 * FILTERING. The capillary wavelength is a few centimetres. Once the footprint
 * passes about a twentieth of a cell the wave train cannot be drawn without
 * glitter, so it fades on `exp(-(footprint * k)^2)`, as the study does, and the
 * rings are a near-field effect only. Inside the shaders' `uPrecipitation > 0`
 * uniform branch, so derivatives are defined and dry weather pays nothing.
 */

/**
 * Same-page A/B lever, shared by reference into every water material that
 * draws rings: 0 lets no drop fall. Written from `perfDebug.disableRainRings`.
 */
export const RAIN_RING_STRENGTH = { value: 1 };

/** Metres between candidate drop sites. */
export const RAIN_RING_CELL = 0.32;
/** Seconds between candidate drops in one cell. */
export const RAIN_RING_PERIOD = 1.1;
/** Metres a second a ring's front travels: a few-millimetre capillary wave. */
export const RAIN_RING_SPEED = 0.26;

/**
 * Unresolved rain, for the site cameras: past ~50 m a ring covers a pixel or
 * two and both terms above have faded (the first build measured EXACTLY zero
 * changed pixels in water, village and square). What rain still does to water
 * at that range is break its mirror: the glint spreads and the reflection
 * weakens. `millosRainUnresolved(footprintMetres)` is the share of the ring
 * field that cannot be drawn, 0 near the camera and 1 far away; the water
 * shader adds `roughness` x that to the glint and removes `reflectanceLoss`
 * x that from the reflectance, both times precipitation.
 */
export const RAIN_FAR = { roughness: 0.12, reflectanceLoss: 0.18 } as const;

/** Slope gain of a ring's envelope, the part that survives past a few metres. */
export const RAIN_RING_ENVELOPE = 0.012;

const f = (v: number) => v.toFixed(4);

/**
 * `vec3 millosRainRings( vec2 p, float time, float precipitation )`:
 * xy = surface slope (dh/dx, dh/dz), z = surface height, both dimensionless.
 * Self-contained: declares its own hash.
 */
export const RAIN_RINGS_GLSL = /* glsl */ `
float millosRainHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float millosRainUnresolved( float footprintMetres ) {
  return 1.0 - exp( -pow( footprintMetres / ${f(RAIN_RING_CELL)} * 4.0, 2.0 ) );
}
vec3 millosRainRings( vec2 p, float time, float precipitation ) {
  vec2 g = p / ${f(RAIN_RING_CELL)};
  float footprint = max( length( dFdx( g ) ), length( dFdy( g ) ) );
  // The capillary train (a few cm) resolves only near the camera; the ring's
  // envelope (5-10 cm wide, the dimple a drop leaves) holds to ~50 m.
  float resolve = exp( -pow( footprint * 22.0, 2.0 ) );
  float resolveEnvelope = exp( -pow( footprint * 4.0, 2.0 ) );
  // Derivatives are already evaluated above; past ~50 m both resolve terms are
  // below 0.001 so the 3x3 ring loop contributes nothing visible.
  if ( resolveEnvelope < 0.001 ) return vec3( 0.0 );
  vec2 slope = vec2( 0.0 );
  float height = 0.0;
  // One unit of g is one cell; a ring's front moves this many cells a cycle.
  float reach = ${f((RAIN_RING_SPEED * RAIN_RING_PERIOD) / RAIN_RING_CELL)};
  for ( int j = -1; j <= 1; j++ ) {
    for ( int i = -1; i <= 1; i++ ) {
      vec2 id = floor( g ) + vec2( float( i ), float( j ) );
      float tick = time / ${f(RAIN_RING_PERIOD)} + millosRainHash( id + 9.7 );
      vec2 event = id + floor( tick ) * 13.37;
      float t = fract( tick );
      // Light rain drops only some of the candidates; skip empty cells early.
      float falls = step( millosRainHash( event + 4.4 ), precipitation );
      if ( falls <= 0.0 ) continue;
      vec2 delta = g - id - 0.13 - 0.74 * vec2( millosRainHash( event + 1.1 ), millosRainHash( event + 7.8 ) );
      float r = length( delta );
      float wave = r - reach * t;
      float packetWidth = 0.08 + 0.07 * t;
      float packet = exp( -pow( ( wave + 0.086 ) / packetWidth, 2.0 ) );
      float packetSlope = -2.0 * ( wave + 0.086 ) / ( packetWidth * packetWidth ) * packet;
      float phase = ( 59.0 + 12.0 * millosRainHash( event ) ) * wave + 24.0 * wave * wave;
      float life = smoothstep( 0.0, 0.09, t ) * ( 1.0 - smoothstep( 0.51, 0.97, t ) );
      float crater = exp( -pow( ( r - 0.062 * t / 0.13 ) / 0.035, 2.0 ) ) * exp( -21.0 * t );
      vec2 radial = delta / max( r, 0.001 );
      slope += radial * ( ( 0.15 * life * packet * cos( phase ) + 0.33 * crater ) * resolve
        + ${f(RAIN_RING_ENVELOPE)} * life * packetSlope * resolveEnvelope ) * falls;
      height += life * ( packet * sin( phase ) * resolve + 0.3 * packet * resolveEnvelope ) * falls;
    }
  }
  return vec3( slope, height );
}
`;
