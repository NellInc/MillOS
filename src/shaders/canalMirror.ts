import { CANAL_LAMPS, lampTrails } from './lampTrail';
import { CANAL_FOOTBRIDGE_ACCESS } from '../constants/publicRealmLayout';
import { CANAL_BOAT_BUILT, CANAL_BOAT_HALF } from '../constants/canalBoatShape';
import { STEERER_STAND } from '../simulation/canalWork';
import { CANAL_BOAT_BERTH, SITE_LAYOUT } from '../constants/siteLayout';

/** A single reflected ray in the existing water draw. The four bents, rail bays,
 * cabin and apertures are silhouette approximations of the delivered meshes.
 * Working if only the main canal mirrors them, the coping occludes each lamp,
 * and Low, the weir capture, and the reduced-motion clock remain independent.
 *
 * With `sail` (ART E8) the boat is not at its berth but at `uBoat`, turned and lifted
 * with its water (`CANAL_SAIL`, shaders/canalSail.ts), and only that water mirrors it.
 *
 * With `soft` (ART E5) the bridge's image has no cut end: it runs out into the water where
 * the deck meets the bank, and its thin rails blur into each other with distance.
 *
 * With `ruffled` (endWater) the boat stands whole in the water beside its hull, its panels, roof
 * and steerer in their places, and wavers at the edges with each wavelet, more and softer the
 * farther from the hull. It was the sharp picture seen along each ripple's own ray, and stood
 * in the canal as outlined blots; cut into level bars it read as a venetian blind.
 */
/** ART E8boat: this one goes when E8boat is on for good. */
const OLD_CABIN = /* glsl */ `  // Delivered cabin centre, coachlines and four portholes per side. The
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
`;
/** Her short cabin aft, two portholes a side, and the black sheets over the fore hold. */
const builtCabin = (
  fine: (metres: number) => string
) => /* glsl */ `  vec2 sheet = millosBoatSpan(delta - vec2(0.0, 2.79), inv, vec2(0.58, 1.17));
  if (sheet.x >= 0.0 && sheet.y > sheet.x - blur) {
    float cloth = millosTimber(max(p.y + ray.y * sheet.x - 1.30, sheet.x - sheet.y), blur);
    paint = mix(paint, vec3(0.020, 0.026, 0.027) * light, cloth * (1.0 - cover));
    cover = max(cover, cloth);
  }
  vec2 cabin = millosBoatSpan(delta + vec2(0.0, 3.08), inv, vec2(0.91, 1.70));
  if (cabin.x >= 0.0 && cabin.y > cabin.x - blur) {
    vec3 q = vec3(delta.x, p.y, delta.y + 3.08) + ray * cabin.x;
    float coach = millosTimber(max(abs(q.y - 1.12) - 0.57, cabin.x - cabin.y), blur);
    float along = abs(q.z);
    // Red panels edged with cream in a green side, three to a side as she is painted.
    float panel = max(abs(q.y - 1.06) - 0.40, abs(along < 0.90 ? along : along - 1.29) - (along < 0.90 ? 0.85 : 0.33));
    vec3 enamel = mix(vec3(0.011, 0.050, 0.030), vec3(0.275, 0.024, 0.013), millosTimber(panel, blur));
    enamel = mix(enamel, vec3(0.80, 0.69, 0.42), 0.8 * millosTimber(abs(panel) - 0.018, blur)${fine(0.018)} + 0.8 * millosTimber(abs(q.y - 1.63) - 0.025, blur)${fine(0.025)});
    float port = length(vec2(along - 1.29, q.y - 1.22));
    enamel = mix(enamel, vec3(0.55, 0.315, 0.05), millosTimber(port - 0.185, blur)${fine(0.06)});
    vec3 glass = vec3(0.046, 0.083, 0.115) * light
      + vec3(1.12, 0.60, 0.19) * uCanalLamps * uCanalCabin * uCanalBow.w;
    vec3 finish = mix(enamel * light, glass, millosTimber(port - 0.14, blur));
    paint = mix(paint, finish, coach * (1.0 - cover));
    cover = max(cover, coach);
  }
`;

/**
 * The ray off flat water, rocked a little by whole wavelets lying across the line of sight: a
 * hand's breadth up and down in the picture beside the hull, more with every metre away from it.
 * Taken from each pixel's own ripple it broke the lines on her side into outlined rings.
 */
const BOAT_RAY = /* glsl */ `    vec2 fore = normalize(vec2(1e-5) - viewDirection.xz);
    vec2 side = vec2(-fore.y, fore.x);
    vec2 wavelet = vec2((p.x - p.z) * 0.42, distance(p.xz, cameraPosition.xz) * 2.6);
    float slow = millosWaterNoise(wavelet + vec2(uTime * 0.23, -uTime * 0.7)) - 0.5;
    float quick = millosWaterNoise(wavelet * vec2(1.9, 2.7) + vec2(7.3, -uTime * 1.3)) - 0.5;
    quick *= 1.0 - smoothstep(0.06, 0.22, pixel);
    vec3 drawn = vec3(-viewDirection.x, viewDirection.y, -viewDirection.z);
    drawn.y = max(drawn.y + slow * 0.055 + quick * 0.035, 0.02);
    drawn.xz += side * (quick * 0.060 + slow * 0.045);
    drawn = normalize(drawn);
    image = millosNarrowboat(p, drawn, pixel, lit);`;
/** Under way the steerer stands at the tiller: dark trousers, a blue shirt, a dark head. */
const STEERER = /* glsl */ `  if (uBoatWay.x > 0.05) {
    vec2 to = vec2(${STEERER_STAND.x.toFixed(2)}, ${STEERER_STAND.z.toFixed(2)}) - delta;
    float level = max(dot(ray.xz, ray.xz), 1e-4);
    float t = dot(to, ray.xz) / level;
    float off = abs(to.x * ray.z - to.y * ray.x) / sqrt(level);
    float high = p.y + ray.y * t;
    // Legs, a body broadest at the shoulders, and a round head; her side of the hull hides her feet.
    float slim = mix(0.13, mix(0.17, 0.24, smoothstep(1.35, 1.75, high)), smoothstep(1.22, 1.34, high))
      * (1.0 - 0.8 * smoothstep(1.78, 1.95, high));
    float head = length(vec2(off, (high - 2.06) * 0.8)) - 0.125;
    float shape = millosTimber(min(max(off - slim, high - 1.98), head), blur * 0.8) * step(0.0, t)
      * (1.0 - millosTimber(y - 0.50, blur));
    vec3 cloth = mix(vec3(0.030, 0.026, 0.022), vec3(0.027, 0.063, 0.125), millosTimber(1.32 - high, blur));
    cloth = mix(cloth, vec3(0.075, 0.040, 0.027), millosTimber(1.93 - high, blur));
    // The cabin stands before her where the ray meets it first.
    float seen = shape * (1.0 - cover * step(max(cabin.x, 0.0), t) * step(cabin.x, cabin.y));
    paint = mix(paint, cloth * light, seen);
    cover = max(cover, shape);
  }
`;
/** Farthest off, streaks of open water lie across it. It is never cut through. */
const BOAT_SLIVERS = /* glsl */ `  float far = max(hull.x, 0.0);
  vec2 lie = vec2((p.x - p.z) * 0.6, distance(p.xz, cameraPosition.xz) * 3.4);
  float open = millosWaterNoise(lie + vec2(uTime * 0.35, uTime * 0.6)) * 0.6
    + millosWaterNoise(lie * 2.3 - vec2(uTime * 0.5, 0.0)) * 0.4;
  cover *= 1.0 - smoothstep(1.2, 4.5, far) * mix(0.35, smoothstep(0.45, 0.78, open), 1.0 - smoothstep(0.05, 0.16, pixel)) * 0.30;
`;

/** ART endWater: these two go when endWater is on for good. */
const POST_GLINTS = /* glsl */ `    if (lamps > 0.001) {
      int side = ray.x > 0.0 ? 1 : 0;
      glow += millosCanalGlint(p, ray, uCanalLights[side], pixel);
      glow += millosCanalGlint(p, ray, uCanalLights[side + 2], pixel);
    }
`;
const TOWPATH_GLINTS = /* glsl */ `  if (lamps > 0.001 && ray.x < 0.0) {
    for (int i = 4; i < 8; i++) {
      if (abs(p.z - uCanalLights[i].z) < 25.0)
        glow += millosCanalGlint(p, ray, uCanalLights[i], pixel);
    }
  }
`;
/** Every lamp of both banks and the bridges, near side as well as far, as streaks (lampTrail.ts). */
const TRAILS = /* glsl */ `  if (uCanalLamps > 0.001) {
    glow += uWaterCraft * 1.9 * (0.0${lampTrails(CANAL_LAMPS, 45, 75)});
  }
`;

export function canalMirrorGLSL(
  copingTop: number,
  sail = false,
  soft = false,
  ruffled = false
): string {
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  const centreX = SITE_LAYOUT.exteriorFeatures.canal.position[0].toFixed(2);
  const coping = copingTop.toFixed(2);
  const bridgeX = ((bridge.minX + bridge.maxX) * 0.5).toFixed(2);
  const bridgeZ = bridge.z.toFixed(2);
  const bridgeHalf = ((bridge.maxX - bridge.minX) * 0.5).toFixed(2);
  const deckY = bridge.deckY.toFixed(3);
  const boatX = CANAL_BOAT_BERTH.position[0].toFixed(4);
  const boatZ = CANAL_BOAT_BERTH.position[2].toFixed(2);
  // ART E8: the `else` of these four goes when E8 is on for good.
  const boatUniforms = sail ? '\nuniform vec4 uBoat;\nuniform vec4 uBoatWay;' : '';
  const boatFrame = sail
    ? `vec2 delta = p.xz - uBoat.xy;
  delta = vec2(delta.x * uBoat.w - delta.y * uBoat.z, delta.x * uBoat.z + delta.y * uBoat.w);
  ray.xz = vec2(ray.x * uBoat.w - ray.z * uBoat.z, ray.x * uBoat.z + ray.z * uBoat.w);
  p.y -= uBoatWay.w;`
    : `vec2 delta = p.xz - vec2(${boatX}, ${boatZ});`;
  const boatAway = sail
    ? 'abs(p.y - uBoatWay.z) < 0.12 ? distance(p.xz, uBoat.xy) : 99.0'
    : `abs(p.z - (${boatZ}))`;
  // ART E5: the `else` of these, and of `paint` below, goes when E5 is on for good.
  const spread = soft
    ? 'clamp(0.024 + 0.8 * pixel + 0.030 * t, 0.024, 0.34)'
    : 'clamp(0.016 + 0.6 * pixel + 0.003 * t, 0.016, 0.23)';
  const end = soft
    ? `(1.0 - smoothstep(-1.5, 0.35, abs(q.x) - ${bridgeHalf}))`
    : `millosTimber(abs(q.x) - ${bridgeHalf}, blur)`;
  const underEnd = soft
    ? `\n  cover *= 1.0 - smoothstep(-1.5, 0.2, underside.x - ${bridgeHalf});`
    : '';
  const built = sail && CANAL_BOAT_BUILT;
  const [half, bow, gunwale, strake] = built
    ? [(CANAL_BOAT_HALF - 0.02).toFixed(2), '0.62', '0.50', '0.46']
    : ['1.30', '0.69', '0.65', '0.59'];
  // ART endWater: the sharp boat goes when endWater is on for good.
  const fine = (metres: number) => (ruffled ? ` * min(1.0, ${metres.toFixed(3)} / blur)` : '');
  const upper = built ? builtCabin(fine) : OLD_CABIN;
  const boatBlur = ruffled
    ? 'clamp(0.022 + 0.65 * pixel + 0.017 * max(hull.x, 0.0), 0.022, 0.30)'
    : 'clamp(0.020 + 0.65 * pixel, 0.02, 0.22)';
  const beforeLantern = sail ? 'dot(p.xz - uCanalBow.xz, uBoat.zw) > 0.0' : 'p.z > uCanalBow.z';
  return /* glsl */ `
// The dimmer is the very same object as the glass. Crossing lights occupy slots
// 0,1, coping lanterns 2,3 (both west first), and the four towpath posts 4..7.
uniform float uCanalLamps;
uniform vec3 uCanalLights[8];
uniform vec4 uCanalBow;
uniform float uCanalCabin;${boatUniforms}${ruffled ? '\nfloat millosWaterNoise(vec2 p);' : ''}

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
  float cover = millosTimber(max(underside.x - ${bridgeHalf}, underside.y - 1.5), 0.035 + pixel);${underEnd}
  vec3 paint = ${soft ? 'vec3(0.046, 0.031, 0.022)' : 'vec3(0.015, 0.009, 0.007)'};
  float wall = 1.4 * (abs(b.z) < 1.4 ? sign(ray.z) : sign(b.z));
  if ((wall - b.z) * ray.z > 0.0 && abs(ray.z) > 0.001) {
    float t = (wall - b.z) / ray.z;
    if (underT < t && cover >= 0.999) return vec4(paint * light, cover);
    vec2 q = b.xy + ray.xy * t;
    float blur = ${spread};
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
    float face = max(wood, rail) * ${end};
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
  ${boatFrame}
  vec2 inv = (2.0 * step(vec2(0.0), ray.xz) - 1.0) / max(abs(ray.xz), vec2(0.001));
  vec2 hull = millosBoatSpan(delta, inv, vec2(${half}, 6.43));
  float blur = ${boatBlur};
  if (hull.y <= max(0.0, hull.x - blur)) return vec4(0.0);
  // Trim the two forward corners and the blunter counter. Keep divisions
  // off the common broadside path; the deck line narrows only at the ends.
  float station = delta.y + max(0.0, hull.x) * ray.z;
  if (abs(station) > 4.3) {
    float rake = station > 0.0 ? ${bow} : 1.23;
    vec2 rel = vec2(-delta.x, delta.x) + rake * delta.y;
    vec2 dir = vec2(-ray.x, ray.x) + rake * ray.z;
    vec2 invEnd = (2.0 * step(vec2(0.0), dir) - 1.0) / max(abs(dir), vec2(0.001));
    vec2 ends = millosBoatSpan(rel, invEnd, vec2(rake * 6.57));
    hull = vec2(max(hull.x, ends.x), min(hull.y, ends.y));
    if (hull.y <= max(0.0, hull.x - blur)) return vec4(0.0);
  }
  float y = p.y + ray.y * max(0.0, hull.x);
  float cover = millosTimber(max(y - ${gunwale}, hull.x - hull.y), blur);
  vec3 paint = mix(${built ? 'vec3(0.012, 0.014, 0.015), vec3(0.045, 0.048, 0.05)' : 'vec3(0.018, 0.038, 0.064), vec3(0.39, 0.205, 0.055)'},
    millosTimber(abs(y - ${strake}) - 0.035, blur)${fine(0.035)}) * light;
${upper}${ruffled && built ? STEERER : ''}${ruffled ? BOAT_SLIVERS : ''}  return vec4(paint, cover);
}

vec3 millosCanalScene(vec3 water, vec3 body, vec3 ray, vec3 viewDirection,
                      float reflectance, float bodyLight) {
  if (uRippleDetail <= 0.0 || uWaterFinish <= 0.0 || uBankDetail <= 0.0) return water;
  vec3 p = vWorldPosition;
  float pixel = length(fwidth(p.xz));
${ruffled ? '  vec2 trailRows = vec2(0.0);\n  if (uCanalLamps > 0.001) trailRows = millosTrailRows(p);\n' : ''}  if (viewDirection.y <= 0.0) return water;
  float deck = abs(p.z - (${bridgeZ}));
  float boat = ${boatAway};
  float upward = smoothstep(0.0, 0.035, ray.y);
  float lamps = uCanalLamps * upward;
  if (deck >= 29.0 && boat >= 29.0 && (lamps <= 0.001${ruffled ? '' : ' || ray.x >= 0.0'})) return water;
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
${ruffled ? '' : POST_GLINTS}  }
  if (boat < 29.0 && uCanalBow.y > p.y) {
${ruffled ? BOAT_RAY : '    if (ray.y > 0.0) image = millosNarrowboat(p, ray, pixel, lit);'}
    image.a *= upward * (1.0 - smoothstep(20.0, 29.0, boat));
    if (lamps > 0.001 && ${beforeLantern})
      glow += millosCanalGlint(p, ray, uCanalBow.xyz, pixel);
  }
${ruffled ? TRAILS : TOWPATH_GLINTS}  float mirror = max(0.24, reflectance);
  vec3 result = mix(water * shade, mix(body * shade, image.rgb, mirror), image.a);
  result += vec3(1.26, 0.72, 0.26) * glow * lamps * (1.0 - image.a);
  return mix(water, result, uWaterFinish * uBankDetail);
}
`;
}
