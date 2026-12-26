/**
 * What stands over the river, in the river (endWater): the arch it comes out of, the walls of
 * the canal's overflow with the fall between them, and the grass bank on either side. Each is
 * the plain shape it has, worked out in the river's own draw for each point of water, as the
 * lake does with its shore (lakeShore.ts). High and Ultra lay their own picture over it.
 *
 * Working if the arch and the wall stand upside down below themselves at a low eye, wavering,
 * and the water under them is darker than the water under the sky.
 */
import { CANAL_OUTLET } from '../components/exterior/canalOutletGeometry';
import { getRiverCenterZ, MILLOS_RIVER_CONFIG } from '../components/terrain/splatMapGenerator';

const { position, length, meander, width } = MILLOS_RIVER_CONFIG;
/** The arch's front stands 0.8 m before its middle, which is 2 m beyond the river's end. */
const ARCH_X = (length / 2 + 2 - 0.8).toFixed(2);
const archZ = (x: number) => getRiverCenterZ(x, MILLOS_RIVER_CONFIG).toFixed(2);
const WEST = position[0] - length / 2,
  EAST = position[0] + length / 2;
const f = (metres: number) => metres.toFixed(2);

export const RIVER_MIRROR_GLSL = /* glsl */ `
/** The walls' brown stone in its courses, green and wet at the foot. */
vec3 millosRiverStone(vec2 q, float edge) {
  float course = q.y / 0.79;
  float block = millosWaterNoise(vec2(q.x * 0.55 + floor(course) * 7.3, floor(course) * 3.1));
  float joint = (1.0 - smoothstep(0.05, 0.16, abs(fract(course) - 0.5) * 0.79)) * (1.0 - smoothstep(0.08, 0.3, edge));
  vec3 stone = vec3(0.128, 0.098, 0.056) * (0.78 + 0.44 * block) * (1.0 - 0.45 * joint);
  return mix(vec3(0.030, 0.036, 0.016), stone, smoothstep(0.15, 0.5, q.y + 2.0));
}
vec4 millosRiverMirror(vec3 p, vec3 ray, float soft, float light) {
  // Under the arches there is no sky to show.
  if (abs(p.x) > ${ARCH_X}) return vec4(vec3(0.004), 1.0);
  float level = max(length(ray.xz), 1e-3);
  float climb = max(ray.y, 0.0) / level;
  vec4 seen = vec4(0.0);
  // The bank: long grass over a dark foot, uneven along its top.
  float middle = ${f(position[1])} + ${f(meander)} * sin((p.x - (${f(position[0] - length / 2)})) * ${((Math.PI * 2.5) / length).toFixed(6)});
  float across = p.z - middle;
  float toBank = max(${f(width / 2 + 0.6)} - sign(ray.z) * across, 0.0) * level / max(abs(ray.z), 1e-3);
  float tuft = millosWaterNoise(vec2((p.x + ray.x / level * toBank) * 0.9, 3.0));
  float top = 1.15 + 0.9 * tuft;
  float rise = climb * toBank;
  float blur = 0.10 + soft * toBank;
  seen.a = (1.0 - smoothstep(top - blur, top + blur, rise)) * (1.0 - smoothstep(55.0, 95.0, toBank));
  seen.rgb = mix(vec3(0.066, 0.074, 0.040), vec3(0.120, 0.172, 0.054), smoothstep(0.05, 0.7, rise) * (0.75 + 0.5 * tuft)) * light;
  // The arch at the end it looks toward, a wall with sloping shoulders and the dark under it.
  if (abs(ray.x) > 0.02) {
    float t = (sign(ray.x) * ${ARCH_X} - p.x) / ray.x;
    vec2 q = vec2(abs(p.z + ray.z * t - (ray.x < 0.0 ? ${archZ(WEST)} : ${archZ(EAST)})), p.y + ray.y * t);
    float edge = 0.08 + soft * t * level;
    float roof = min(4.46, 0.30 + (18.0 - q.x) * 0.693);
    float wall = (1.0 - smoothstep(-edge, edge, q.x - 18.0)) * (1.0 - smoothstep(-edge, edge, q.y - roof));
    float ring = length(vec2(q.x, q.y + 7.0));
    vec3 stone = mix(vec3(0.004), millosRiverStone(q, edge), smoothstep(-edge, edge, ring - 10.0));
    stone *= 1.0 + 0.3 * smoothstep(-edge, edge, ring - 10.0) * (1.0 - smoothstep(-edge, edge, ring - 11.15));
    float shown = step(0.0, t) * wall;
    seen = vec4(mix(seen.rgb, stone * light, shown), max(seen.a, shown));
  }
  // The long outer face of the overflow's wall.
  if (ray.x < -0.02) {
    float t = (p.x - (${f(CANAL_OUTLET.east + 0.8)})) / -ray.x;
    vec2 q = vec2(p.z + ray.z * t, p.y + ray.y * t);
    float edge = 0.05 + soft * t * level;
    float shown = step(0.0, t) * smoothstep(-edge, edge, q.x - (${f(CANAL_OUTLET.north)}))
      * (1.0 - smoothstep(-edge, edge, q.y - ${f(CANAL_OUTLET.wallTop + 0.18)}));
    seen = vec4(mix(seen.rgb, millosRiverStone(q, edge) * light, shown), max(seen.a, shown));
  }
  // Its two ends and the white fall between them.
  if (ray.z > 0.02 && p.z < ${f(CANAL_OUTLET.north)}) {
    float t = (${f(CANAL_OUTLET.north)} - p.z) / ray.z;
    vec2 q = vec2(p.x + ray.x * t - (${f(CANAL_OUTLET.east - CANAL_OUTLET.width / 2)}), p.y + ray.y * t);
    float edge = 0.05 + soft * t * level;
    float fall = 1.0 - smoothstep(-edge, edge, abs(q.x) - ${f(CANAL_OUTLET.width / 2)});
    float high = mix(${f(CANAL_OUTLET.wallTop + 0.18)}, ${f(CANAL_OUTLET.upperLevel)}, fall);
    float shown = (1.0 - smoothstep(-edge, edge, abs(q.x) - ${f(CANAL_OUTLET.width / 2 + 0.8)}))
      * (1.0 - smoothstep(-edge, edge, q.y - high));
    vec3 paint = mix(millosRiverStone(q, edge), vec3(0.24, 0.29, 0.28), fall);
    seen = vec4(mix(seen.rgb, paint * light, shown), max(seen.a, shown));
  }
  return seen;
}
/** The current: long uneven ruffles that go by, and smooth water between them. */
vec2 millosRiverRun(vec2 at, float footprint) {
  float t = uTime * 0.55;
  float weave = millosWaterNoise(vec2(at.x * 0.13 - t * 0.12, at.y * 0.21));
  vec2 lie = vec2(at.x * 0.62 - t, at.y * 1.9 + weave * 3.0);
  float broad = millosWaterNoise(lie) - 0.5;
  float fine = millosWaterNoise(lie * vec2(2.9, 2.3) + vec2(-t * 1.3, 4.7)) - 0.5;
  float cross = millosWaterNoise(lie * vec2(2.1, 3.1) + vec2(-t, 9.1)) - 0.5;
  float ruffled = 0.25 + 0.75 * smoothstep(0.35, 0.65, weave);
  return ruffled * (vec2(broad * 0.05, broad * 0.10) * (1.0 - smoothstep(0.25, 1.1, footprint))
    + vec2(cross, fine) * 0.12 * (1.0 - smoothstep(0.08, 0.34, footprint)));
}
`;
