/** Value noise with its slope, `wideNoise( metres )`: x is 0 to 1, yz its gradient. No sampler. */
export const WHEAT_NOISE = /* glsl */ `
float wideHash( vec2 p ) {
  vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
// Value noise and its slope.
vec3 wideNoise( vec2 p ) {
  vec2 i = floor( p ), f = p - i;
  vec2 u = f * f * ( 3.0 - 2.0 * f ), du = 6.0 * f * ( 1.0 - f );
  float a = wideHash( i ), b = wideHash( i + vec2( 1.0, 0.0 ) ),
    c = wideHash( i + vec2( 0.0, 1.0 ) ), d = wideHash( i + vec2( 1.0 ) );
  float k = a - b - c + d;
  return vec3( a + ( b - a ) * u.x + ( c - a ) * u.y + k * u.x * u.y,
    du * vec2( b - a + k * u.y, c - a + k * u.x ) );
}`;

const fract = (n: number) => n - Math.floor(n);
function hash21(x: number, y: number): number {
  let a = fract(x * 0.1031),
    b = fract(y * 0.103),
    c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
/** `wideNoise( ... ).x` on the CPU, for plants that must match the field they stand in. */
export function wideNoiseAt(x: number, y: number): number {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const top = hash21(ix, iy) * (1 - u) + hash21(ix + 1, iy) * u,
    low = hash21(ix, iy + 1) * (1 - u) + hash21(ix + 1, iy + 1) * u;
  return top + (low - top) * v;
}
/** How far behind a place in a wide field ripens, 0 to 1. The same sum as the shader's. */
export const wideLateness = (x: number, z: number): number =>
  Math.min(
    1,
    Math.max(
      0,
      0.5 +
        1.1 * (wideNoiseAt(x / 23 + 7, z / 23 + 7) - 0.5) +
        0.55 * (wideNoiseAt(x / 8.5 + 31, z / 8.5 + 31) - 0.5)
    )
  );
