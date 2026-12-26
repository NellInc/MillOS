/**
 * The sun in the water, seen from where one stands: a scatter of small glints
 * that runs towards the viewer, over a soft glow. The ripples of the water
 * shader are straight trains of waves, and a sun read through them is a patch
 * crossed by hatching. So the sun has facets of its own here: three sizes of
 * wavelets, each turned and bent by the one above it, so no row runs straight.
 *
 * A size that a pixel can no longer tell apart is taken out of the facets and
 * given to the width of the glint (`dull`), so far water holds a sheen and
 * never flickers. Only the sun and the moon read this; what else the water
 * mirrors keeps its own ripples. The same program as before.
 */
export const SUN_GLINTS_GLSL = /* glsl */ `
vec3 millosGlintRay(vec2 p, vec2 slope, vec3 view, float pixel, float wind, float time, out float dull) {
  vec2 bend = vec2(millosWaterNoise(p * 0.6 + vec2(9.2 + time * 0.10, 3.7)),
    millosWaterNoise(p * 0.6 + vec2(3.7, 9.2 - time * 0.12))) - 0.5;
  vec3 seen = 1.0 - smoothstep(vec3(0.3), vec3(0.9), pixel * vec3(1.3, 4.7, 14.0));
  vec3 high = vec3(0.10, 0.14, 0.17) * (0.6 + 0.6 * wind);
  vec2 a = mat2(0.83, 0.55, -0.55, 0.83) * (p * vec2(1.3, 1.7)) + bend * 1.8 + vec2(time * 0.35, -time * 0.25);
  vec2 facet = (vec2(millosWaterNoise(a), millosWaterNoise(a + vec2(31.7, 11.3))) - 0.5) * high.x * seen.x;
  vec2 b = mat2(0.34, -0.94, 0.94, 0.34) * (p * vec2(4.7, 6.3)) + bend * 4.0 + facet * 9.0 + vec2(-time * 0.7, time * 0.8);
  facet += (vec2(millosWaterNoise(b), millosWaterNoise(b + vec2(17.1, 47.9))) - 0.5) * high.y * seen.y;
  vec2 c = mat2(0.97, 0.26, -0.26, 0.97) * (p * vec2(14.0, 18.0)) + bend * 9.0 + facet * 14.0 + vec2(time * 1.5, time * 1.2);
  facet += (vec2(millosWaterNoise(c), millosWaterNoise(c + vec2(5.9, 23.3))) - 0.5) * high.z * seen.z;
  // Close by, creases a finger wide cut each glint up, or it lies on the water as a white blot.
  float near = 1.0 - smoothstep(0.25, 0.8, pixel * 41.0);
  if (near > 0.0) {
    vec2 d = mat2(0.62, -0.78, 0.78, 0.62) * (p * vec2(41.0, 53.0)) + bend * 13.0 + facet * 22.0 + vec2(-time * 2.6, time * 2.1);
    facet += (vec2(millosWaterNoise(d), millosWaterNoise(d + vec2(12.7, 3.9))) - 0.5) * high.z * 1.15 * near;
  }
  dull = 0.55 * dot(high, 1.0 - seen);
  return reflect(-view, normalize(vec3(slope.x * 0.18 + facet.x, 1.0, slope.y * 0.18 + facet.y)));
}
`;
