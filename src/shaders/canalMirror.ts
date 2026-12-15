import { CANAL_FOOTBRIDGE_ACCESS } from '../constants/publicRealmLayout';
import { CANAL_BOAT_BERTH, SITE_LAYOUT } from '../constants/siteLayout';

/** A single reflected ray in the existing water draw. The four bents, rail bays,
 * cabin and apertures are silhouette approximations of the delivered meshes.
 * Working if only the main canal mirrors them, the coping occludes each lamp,
 * and Low, the weir capture, and the reduced-motion clock remain independent.
 */
export function canalMirrorGLSL(copingTop: number): string {
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  const centreX = SITE_LAYOUT.exteriorFeatures.canal.position[0].toFixed(2);
  const coping = copingTop.toFixed(2);
  const bridgeX = ((bridge.minX + bridge.maxX) * 0.5).toFixed(2);
  const bridgeZ = bridge.z.toFixed(2);
  const bridgeHalf = ((bridge.maxX - bridge.minX) * 0.5).toFixed(2);
  const deckY = bridge.deckY.toFixed(3);
  const boatX = CANAL_BOAT_BERTH.position[0].toFixed(4);
  const boatZ = CANAL_BOAT_BERTH.position[2].toFixed(2);
  return /* glsl */ `
// The dimmer is the very same object as the glass. Crossing lights occupy slots
// 0,1, coping lanterns 2,3 (both west first), and the four towpath posts 4..7.
uniform float uCanalLamps;
uniform vec3 uCanalLights[8];
uniform vec4 uCanalBow;
uniform float uCanalCabin;

float millosCanalGlint(vec3 p, vec3 ray, vec3 lamp, float pixel) {
  vec3 d = lamp - p;
  float along = dot(ray, d);
  if (along <= 0.0 || along >= 25.0) return 0.0;
  float visibility = 1.0;
  float across = lamp.x - (${centreX});
  if (abs(across) > uBankRadii.x) {
    float gap = uBankRadii.x - sign(across) * (p.x - (${centreX}));
    float clearance = p.y + d.y * gap / max(abs(d.x), 0.01) - ${coping};
    visibility = smoothstep(-0.11, 0.11, clearance);
  }
  // Project the aperture around the reflected ray. The pixel cone broadens
  // the lobe with distance, so a narrow streak cannot flash to full intensity.
  vec3 offset = d - ray * along;
  float size = 0.022 + along * along * 0.0019;
  float lobe = size / (size + dot(offset, offset) + 0.28 * pixel * pixel);
  return lobe * (lobe + 0.07) * visibility * (1.0 - smoothstep(14.0, 25.0, along))
    / (1.0 + along * along * 0.011);
}

float millosTimber(float edge, float blur) {
  return 1.0 - smoothstep(-blur, blur, edge);
}

// The stringers span 3 m, the rail is inset 10 cm. Separate the underside
// from the nearest forward fascia so a low eye can look under the bridge.
vec4 millosCrossing(vec3 p, vec3 ray, float pixel, float light) {
  vec3 b = p - vec3(${bridgeX}, ${deckY}, ${bridgeZ});
  float underT = (0.90 - p.y) / max(ray.y, 0.001);
  vec2 underside = abs(b.xz + ray.xz * underT);
  float cover = millosTimber(max(underside.x - ${bridgeHalf}, underside.y - 1.5), 0.035 + pixel);
  vec3 paint = vec3(0.015, 0.009, 0.007);
  float wall = 1.4 * (abs(b.z) < 1.4 ? sign(ray.z) : sign(b.z));
  if ((wall - b.z) * ray.z > 0.0 && abs(ray.z) > 0.001) {
    float t = (wall - b.z) / ray.z;
    if (underT < t && cover >= 0.999) return vec4(paint * light, cover);
    vec2 q = b.xy + ray.xy * t;
    float blur = clamp(0.016 + 0.6 * pixel + 0.003 * t, 0.016, 0.23);
    // Project stock depth as well as width. Each brace is set 34 mm off
    // the rail centre, on opposite faces, and rises 0.73 m in 1.43 m.
    vec2 slope = clamp(ray.xy / ray.z, -3.0, 3.0);
    vec2 run = abs(slope);
    float pier = min(abs(abs(q.x) - 1.60), abs(abs(q.x) - 4.75));
    float timber = min(abs(q.y + 0.205) - 0.232 - 0.08 * run.y,
      max(pier - 0.20 - 0.08 * run.x, q.y + 0.40));
    float span = (fract((q.x + 6.5) / 1.50) - 0.5) * 1.50;
    float post = 0.685 - abs(span) - run.x * 0.065;
    float bars = min(abs(q.y - 0.945) - 0.055 - run.y * 0.065,
      abs(q.y - 0.105) - 0.0325 - run.y * 0.04);
    vec2 slip = slope.y + vec2(-0.51, 0.51) * slope.x;
    vec2 braces = abs(q.y - 0.495 - vec2(1.0, -1.0) *
      (span * 0.51 + sign(wall) * 0.034 * slip)) - 0.034 - abs(slip) * 0.03;
    float rail = millosTimber(max(min(min(bars, post), min(braces.x, braces.y)),
      abs(q.y - 0.50) - 0.50 - run.y * 0.065), blur);
    float cap = max(post - 0.035, abs(q.y - 1.045) - 0.055);
    float wood = millosTimber(min(min(timber, cap), abs(q.y - 0.655) - 0.06 - run.y * 0.06), blur);
    float face = max(wood, rail) * millosTimber(abs(q.x) - ${bridgeHalf}, blur);
    vec3 tint = mix(vec3(0.125, 0.055, 0.019), vec3(0.76, 0.71, 0.55), smoothstep(0.0, 0.70, rail));
    paint = mix(paint, tint, face / max(max(cover, face), 0.001));
    cover = max(cover, face);
  }
  return vec4(paint * light, cover);
}

// Horizontal entry and exit of a box in front of this fragment.
vec2 millosBoatSpan(vec2 delta, vec2 inverseRay, vec2 extent) {
  vec2 t = -delta * inverseRay;
  vec2 r = extent * abs(inverseRay);
  return vec2(max(t.x - r.x, t.y - r.y), min(t.x + r.x, t.y + r.y));
}

vec4 millosNarrowboat(vec3 p, vec3 ray, float pixel, float light) {
  vec2 delta = p.xz - vec2(${boatX}, ${boatZ});
  vec2 inv = (2.0 * step(vec2(0.0), ray.xz) - 1.0) / max(abs(ray.xz), vec2(0.001));
  vec2 hull = millosBoatSpan(delta, inv, vec2(1.30, 6.43));
  float blur = clamp(0.020 + 0.65 * pixel, 0.02, 0.22);
  if (hull.y <= max(0.0, hull.x - blur)) return vec4(0.0);
  // Trim the two forward corners and the blunter counter. Keep divisions
  // off the common broadside path; the deck line narrows only at the ends.
  float station = delta.y + max(0.0, hull.x) * ray.z;
  if (abs(station) > 4.3) {
    float rake = station > 0.0 ? 0.69 : 1.23;
    vec2 rel = vec2(-delta.x, delta.x) + rake * delta.y;
    vec2 dir = vec2(-ray.x, ray.x) + rake * ray.z;
    vec2 invEnd = (2.0 * step(vec2(0.0), dir) - 1.0) / max(abs(dir), vec2(0.001));
    vec2 ends = millosBoatSpan(rel, invEnd, vec2(rake * 6.57));
    hull = vec2(max(hull.x, ends.x), min(hull.y, ends.y));
    if (hull.y <= max(0.0, hull.x - blur)) return vec4(0.0);
  }
  float y = p.y + ray.y * max(0.0, hull.x);
  float cover = millosTimber(max(y - 0.65, hull.x - hull.y), blur);
  vec3 paint = mix(vec3(0.018, 0.038, 0.064), vec3(0.39, 0.205, 0.055),
    millosTimber(abs(y - 0.59) - 0.035, blur)) * light;
  // Delivered cabin centre, coachlines and four portholes per side. The
  // roof light on the fallback replaces the bow glass; it has no lit rooms.
  vec2 cabin = millosBoatSpan(delta + vec2(0.0, 0.28), inv, vec2(1.09, 3.68));
  if (cabin.x >= 0.0 && cabin.y > cabin.x - blur) {
    vec3 q = vec3(delta.x, p.y, delta.y) + ray * cabin.x;
    float coach = millosTimber(max(abs(q.y - 1.36) - 0.79, cabin.x - cabin.y), blur);
    float trim = min(abs(abs(q.y - 1.31) - 0.59) - 0.024, 2.01 - q.y);
    vec3 enamel = mix(vec3(0.28, 0.046, 0.029), vec3(0.69, 0.53, 0.31), millosTimber(trim, blur));
    float z = clamp(floor((q.z + 3.6) / 1.6), 0.0, 3.0) * 1.6 - 2.8;
    float port = length(q.zy - vec2(z, 1.53));
    enamel = mix(enamel, vec3(0.55, 0.315, 0.05), millosTimber(port - 0.265, blur));
    vec3 glass = vec3(0.046, 0.083, 0.115) * light
      + vec3(1.12, 0.60, 0.19) * uCanalLamps * uCanalCabin * uCanalBow.w;
    vec3 finish = mix(enamel * light, glass, millosTimber(port - 0.205, blur));
    paint = mix(paint, finish, coach * (1.0 - cover));
    cover = max(cover, coach);
  }
  return vec4(paint, cover);
}

vec3 millosCanalScene(vec3 water, vec3 body, vec3 ray, vec3 viewDirection,
                      float reflectance, float bodyLight) {
  if (uRippleDetail <= 0.0 || uWaterFinish <= 0.0 || uBankDetail <= 0.0) return water;
  vec3 p = vWorldPosition;
  float pixel = length(fwidth(p.xz));
  if (viewDirection.y <= 0.0) return water;
  float deck = abs(p.z - (${bridgeZ}));
  float boat = abs(p.z - (${boatZ}));
  float upward = smoothstep(0.0, 0.035, ray.y);
  float lamps = uCanalLamps * upward;
  if (deck >= 29.0 && boat >= 29.0 && (lamps <= 0.001 || ray.x >= 0.0)) return water;
  float lit = 0.72 * bodyLight + 0.07 * uCanalLamps;
  vec4 image = vec4(0.0);
  float shade = 1.0;
  float glow = 0.0;
  if (deck < 29.0) {
    vec2 shadow = p.xz - vec2(${bridgeX}, ${bridgeZ})
      + uSunDirection.xz * ((0.90 - p.y) / max(uSunDirection.y, 0.035));
    float deckShadow = millosTimber(max(abs(shadow.x) - ${bridgeHalf}, abs(shadow.y) - 1.5), 0.16 + pixel);
    float under = 1.0 - smoothstep(1.05, 2.1, deck);
    shade = (1.0 - under * 0.50) * (1.0 - 0.47 * deckShadow * uDaylight * uSunColour.g);
    if (ray.y > 0.0) image = millosCrossing(p, ray, pixel, lit);
    image.a *= upward * (1.0 - smoothstep(20.0, 29.0, deck));
    if (lamps > 0.001) {
      int side = ray.x > 0.0 ? 1 : 0;
      glow += millosCanalGlint(p, ray, uCanalLights[side], pixel);
      glow += millosCanalGlint(p, ray, uCanalLights[side + 2], pixel);
    }
  }
  if (boat < 29.0 && uCanalBow.y > p.y) {
    if (ray.y > 0.0) image = millosNarrowboat(p, ray, pixel, lit);
    image.a *= upward * (1.0 - smoothstep(20.0, 29.0, boat));
    if (lamps > 0.001 && p.z > uCanalBow.z)
      glow += millosCanalGlint(p, ray, uCanalBow.xyz, pixel);
  }
  if (lamps > 0.001 && ray.x < 0.0) {
    for (int i = 4; i < 8; i++) {
      if (abs(p.z - uCanalLights[i].z) < 25.0)
        glow += millosCanalGlint(p, ray, uCanalLights[i], pixel);
    }
  }
  float mirror = max(0.24, reflectance);
  vec3 result = mix(water * shade, mix(body * shade, image.rgb, mirror), image.a);
  result += vec3(1.26, 0.72, 0.26) * glow * lamps * (1.0 - image.a);
  return mix(water, result, uWaterFinish * uBankDetail);
}
`;
}
