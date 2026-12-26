import {
  deckPoint,
  skylightLocalX,
  SKYLIGHT_SIZE,
  SKYLIGHT_Z,
  SKYLIGHT_TIE_HEIGHT,
} from './roofDaylight';

// The two banks are mirror images. Use the same six real apertures for the
// ray through the flour and the view reflected in the polished floor.
export const aperture = deckPoint(1, skylightLocalX(1));
export const roofPlane = aperture.y + SKYLIGHT_TIE_HEIGHT;
const f = (n: number) => n.toFixed(5);
export const ROOF_MASK_GLSL = `
float millRoofMask(vec2 hit, float blur) {
  float x = abs(abs(hit.x) - ${f(aperture.x)});
  float z = min(abs(hit.y - ${f(SKYLIGHT_Z[1])}), min(abs(hit.y - (${f(SKYLIGHT_Z[0])})), abs(hit.y - ${f(SKYLIGHT_Z[2])})));
  vec2 edge = vec2(x, z) - vec2(${f(SKYLIGHT_SIZE.x / 2)}, ${f(SKYLIGHT_SIZE.z / 2)});
  return 1. - smoothstep(-blur, blur, max(edge.x, edge.y));
}`;

export const ROOF_REFLECTION_GLSL = `
if (uFloorReflection > 0. && cameraPosition.y > .01) {
  vec3 eye = normalize(cameraPosition - vec3(halW.x, 0., halW.y));
  // Reflect the view in the horizontal slab. Filter the image of the
  // glazing by roughness and mask it out wherever flour has settled.
  vec2 hit = halW - eye.xz * (${f(roofPlane)} / max(eye.y, .02));
  float blur = .4 + 5. * roughnessFactor * roughnessFactor;
  float mask = millRoofMask(hit, blur) * (1. - smoothstep(.04,.55,halWork.r));
  float fresnel = .04 + .96 * pow(1. - clamp(eye.y,0.,1.), 5.);
  float gloss = 1. - smoothstep(.45, 1., roughnessFactor);
  outgoingLight += vec3(.83,.91,1.) * mask * fresnel * gloss * (1. - uFloorNight) * uFloorReflection;
}`;
