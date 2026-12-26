/**
 * Worked earth within a few strides (E7): lumps with dark between them, short
 * straws in drifts, a stone here and there. Works on `diffuseColor`, after
 * `WHEAT_NOISE`, where these are set: `soilAt` metres on the ground, `soilPixel`
 * metres under a pixel, `underfoot` 0 to 1 how far any of it is seen, `strawy`
 * 0 to 1 how much straw lies. Leaves its lumps in `grit`, 0 to 1.
 */
export const UNDERFOOT = /* glsl */ `if ( underfoot > 0.0 ) {
    // Within a few strides: crumbs, short straws, and here and there a stone.
    vec3 clod = wideNoise( soilAt / 0.041 ), crumb = wideNoise( soilAt / 0.013 + 9.0 );
    // Lumps with dark between them, not a haze of tone.
    clod.x = smoothstep( 0.22, 0.68, clod.x );
    crumb.x = smoothstep( 0.2, 0.75, crumb.x );
    grit = 0.55 * clod.x + 0.45 * crumb.x;
    float shade = 0.46 + 0.42 * clod.x + 0.40 * crumb.x + 0.30 * ( clod.y + clod.z ) + 0.22 * ( crumb.y + crumb.z );
    diffuseColor.rgb *= mix( 1.0, shade, underfoot );
    vec3 litter = vec3( 0.0 );
    float laid = 0.0;
    // It blows into drifts, and most of it is short.
    float drift = smoothstep( 0.30, 0.72, wideNoise( soilAt / 0.9 + 3.0 ).x * 0.65 + wideNoise( soilAt / 0.23 ).x * 0.35 );
    for ( int layer = 0; layer < 4; layer ++ ) {
      float across = layer < 2 ? 0.075 : 0.125;
      vec2 g = soilAt / across + float( layer ) * vec2( 3.37, 7.71 );
      vec2 cell = floor( g );
      float a = wideHash( cell + 0.5 ), b = wideHash( cell + 37.2 ), c = wideHash( cell - 11.7 );
      float turn = a * 6.2832;
      vec2 way = vec2( cos( turn ), sin( turn ) );
      vec2 from = fract( g ) - 0.5 - 0.16 * ( vec2( b, c ) - 0.5 );
      float run = abs( dot( from, way ) ) - ( 0.07 + 0.34 * b * b );
      float off = dot( from, vec2( -way.y, way.x ) ) + 0.9 * ( c - 0.5 ) * dot( from, way ) * dot( from, way );
      float thin = ( 0.0012 + 0.0012 * c ) / across;
      float edge = soilPixel / across * 0.7;
      float on = ( 1.0 - smoothstep( thin, thin + edge, abs( off ) ) ) * ( 1.0 - smoothstep( 0.0, 0.02 + edge, run ) )
        * step( 0.95 - 0.8 * drift * strawy, wideHash( cell + 91.0 ) ) * thin / ( thin + 0.4 * edge );
      // A straw is round: bright along its back, and it shades the soil beside it.
      litter = mix( litter, mix( vec3( 0.82, 0.64, 0.36 ), vec3( 0.46, 0.37, 0.23 ), c ) * ( 0.65 + 0.6 * b ) * ( 1.0 - 0.45 * smoothstep( 0.0, thin, off ) ), on );
      laid = max( laid, on );
      float beside = ( 1.0 - smoothstep( thin, thin * 2.6 + edge, abs( off - thin * 1.3 ) ) ) * ( 1.0 - smoothstep( 0.0, 0.05, run ) );
      diffuseColor.rgb *= 1.0 - 0.35 * beside * step( 0.95 - 0.8 * drift * strawy, wideHash( cell + 91.0 ) ) * underfoot;
    }
    vec2 pebble = soilAt / 0.31 + 4.0;
    vec2 bed = floor( pebble );
    vec2 to = fract( pebble ) - 0.5 - 0.5 * ( vec2( wideHash( bed + 2.0 ), wideHash( bed + 5.0 ) ) - 0.5 );
    float size = 0.022 + 0.05 * wideHash( bed + 8.0 ) * wideHash( bed + 3.0 );
    float round_ = length( to * vec2( 1.0, 1.35 ) ) / size + 0.25 * ( clod.x - 0.5 );
    float stone = ( 1.0 - smoothstep( 0.9, 1.0 + soilPixel / size * 3.0, round_ ) ) * step( 0.55, wideHash( bed + 21.0 ) );
    vec3 flint = vec3( 0.30, 0.27, 0.22 ) * ( 0.75 + 0.5 * wideHash( bed + 14.0 ) ) * ( 0.8 - 0.35 * dot( to / size, vec2( 0.7, 0.7 ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, flint, stone * underfoot );
    diffuseColor.rgb = mix( diffuseColor.rgb, litter, laid * underfoot );
  }`;
