/**
 * The village pond's ducks in its water (art entry G5): the V behind each and the rings
 * where one dabbles, as slope, and the white bird itself in the mirror. The pond is one
 * finished model with a water of its own (NaturalDuckPond.tsx), so it has them as four
 * numbers a bird instead of a picture.
 */
import * as THREE from 'three';
import type { FowlPlace } from './fowlCourse';

const DUCKS = 4;
const four = () => ({
  value: Array.from({ length: DUCKS }, () => new THREE.Vector4(0, -1e4, 0, 1)),
});
export const POND_FOWL = {
  /** x, z, sine and cosine of the heading. */
  pondDuck: four(),
  /** Share of its speed, how busy its head is in the water, its own beat, 1 afloat. */
  pondDuckDoes: four(),
};

const BUSY: Partial<Record<FowlPlace['act'], number>> = {
  upend: 1,
  dip: 0.7,
  eat: 0.55,
  preen: 0.2,
};
export function rippleVillagePond(places: readonly FowlPlace[]): void {
  for (let i = 0; i < DUCKS; i++) {
    const place = places[i];
    if (!place) continue;
    POND_FOWL.pondDuck.value[i].set(
      place.x,
      place.z,
      Math.sin(place.heading),
      Math.cos(place.heading)
    );
    const busy =
      (BUSY[place.act] ?? 0) * Math.min(1, Math.max(0, place.into), Math.max(0, place.left));
    POND_FOWL.pondDuckDoes.value[i].set(
      Math.min(1.6, place.speed / 0.23),
      busy,
      // Rings go outwards one after another; the phase is the birds' clock, so a pause holds them.
      (place.into * 5.2) % (Math.PI * 2),
      1 - place.ashore
    );
  }
}

export const POND_FOWL_GLSL = /* glsl */ `
uniform vec4 pondDuck[${DUCKS}];
uniform vec4 pondDuckDoes[${DUCKS}];
vec2 millosPondFowl(vec2 p, float pixel) {
  vec2 slope = vec2(0.0);
  float fine = 1.0 - smoothstep(0.03, 0.10, pixel);
  if (fine <= 0.0) return slope;
  for (int i = 0; i < ${DUCKS}; i++) {
    vec4 duck = pondDuck[i], does = pondDuckDoes[i];
    vec2 d = p - duck.xy;
    float far = dot(d, d);
    if (far > 6.0 || does.w <= 0.0) continue;
    float back = -dot(d, duck.zw);
    float side = dot(d, vec2(duck.w, -duck.z));
    // Two arms that leave the breast and spread.
    float arm = 0.09 + 0.40 * max(back + 0.14, 0.0);
    float e = abs(side) - arm;
    float amp = does.x * smoothstep(-0.16, 0.06, back) * exp(-max(back, 0.0) * 1.15) * exp(-e * e * 42.0);
    slope += vec2(duck.w, -duck.z) * sign(side) * sin(e * 24.0) * amp * 0.34 * does.w;
    float r = sqrt(far);
    slope += d / max(r, 0.05) * sin(r * 25.0 - does.z) * exp(-r * 1.9) * smoothstep(0.08, 0.2, r)
      * (does.y * 0.26 + 0.03) * does.w;
  }
  return slope * fine;
}
// The bird's image: a white oval and a round head over it, softer the farther up it stands.
vec4 millosPondFowlImage(vec3 from, vec3 ray, float pixel) {
  vec4 seen = vec4(0.0);
  if (ray.y <= 0.02) return seen;
  for (int i = 0; i < ${DUCKS}; i++) {
    vec4 duck = pondDuck[i];
    vec2 p = from.xz - duck.xy;
    if (dot(p, p) > 5.0) continue;
    vec3 o = vec3(p.x * duck.w - p.y * duck.z, 0.0, p.x * duck.z + p.y * duck.w);
    vec3 r = vec3(ray.x * duck.w - ray.z * duck.z, ray.y, ray.x * duck.z + ray.z * duck.w);
    float s = max(-dot(o, r), 0.0);
    float soft = 0.10 + 2.4 * pixel + 0.12 * s;
    vec3 radii = vec3(0.145, 0.12, 0.29);
    vec3 c = (o - vec3(0.0, 0.07, -0.02)) / radii, d = r / radii;
    vec3 hit = c + d * max(-dot(c, d) / dot(d, d), 0.0);
    float body = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(hit));
    // Breast, neck and head in one: a rounded post that leans forward.
    float t = clamp(-dot(o.xz - vec2(0.0, 0.16), r.xz) / max(dot(r.xz, r.xz), 1e-3), 0.0, 6.0);
    vec3 at = o + r * t;
    vec3 post = vec3(0.0, clamp(at.y, 0.10, 0.26), 0.13 + 0.16 * clamp(at.y, 0.10, 0.26));
    float head = 1.0 - smoothstep(1.0 - 1.6 * soft, 1.0 + 1.6 * soft, length(at - post) / 0.062);
    float cover = max(body, head * 0.95) * smoothstep(0.6, 1.0, pondDuckDoes[i].w);
    seen = vec4(mix(seen.rgb, vec3(0.70, 0.68, 0.61) * (0.72 + 0.2 * clamp(hit.y, 0.0, 1.0)), cover), max(seen.a, cover));
  }
  return seen;
}
`;
