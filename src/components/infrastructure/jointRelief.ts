// Six bounded steps through the recessed joint. The pixel footprint
// fades out the wall before it shimmers and limits the work to close views.
// Use explicit gradients inside the branch. Keep paint and wear on the slab.
export const JOINT_RELIEF_GLSL = `
vec2 slabUv = vMapUv * uFloorDetailRepeat;
vec2 slabDx = dFdx(slabUv), slabDy = dFdy(slabUv);
float slabRelief = uSlabRelief * (1. - smoothstep(.008, .035, halFoot));
float slabOcclusion = 0.;
if (slabRelief > 0. && cameraPosition.y > .02) {
  vec2 slope = (halW - cameraPosition.xz) * vec2(1.,-1.) / max(cameraPosition.y, .15);
  vec2 ray = clamp(slope, vec2(-4.), vec2(4.)) * (.012 / uJointPitch);
  float depth = 0.;
  for (int i = 0; i < 6; ++i) {
    vec2 delta = abs(fract(slabUv + ray * depth + .5) - .5);
    float recess = 1. - smoothstep(.25 * uFloorJointHalf, uFloorJointHalf, min(delta.x, delta.y));
    if (depth >= recess) break;
    depth += 1. / 6.;
  }
  slabUv += ray * depth * slabRelief;
  slabOcclusion = depth * slabRelief;
}
`;
