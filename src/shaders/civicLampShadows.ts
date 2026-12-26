import * as THREE from 'three';
import { trackLampHost, rowSuffix, supplyLampRows } from './lampRows';
import {
  CIVIC_WORLD_LIGHTS,
  CIVIC_SHADOW_FACE_SIZE,
  CIVIC_SHADOW_ATLAS_SIZE,
  CIVIC_CUBE_FACE_BASES,
  CIVIC_SHADOW_CONVENTION,
  CIVIC_SOURCE_LOOKUP,
} from '../constants/civicSquareLighting';

export const CIVIC_SHADOW_KEY = 'millos-civic-lamp-visibility-v5';
export const CIVIC_SHADOW_STRENGTH = { value: 1 };
export const CIVIC_SHADOW_ATLAS: { value: THREE.Texture | null } = {
  value: null,
};
// These are world-space bake coordinates, independent of camera and time.
export const CIVIC_SOURCE_VECTORS = Object.freeze(
  CIVIC_WORLD_LIGHTS.map((l) => Object.freeze(new THREE.Vector4(...l.position, l.distance)))
);
const sources = { value: CIVIC_SOURCE_VECTORS };
// Source origins, not receiver bounds. Moving a fixture must never silently
// bypass occlusion through an old hand-copied village envelope.
// Working if every manifest origin clears this early-out, including grove lamps.
const sourceBounds = [0, 2].map((axis) => ({
  min: Math.min(...CIVIC_WORLD_LIGHTS.map((l) => l.position[axis])) - 0.05,
  max: Math.max(...CIVIC_WORLD_LIGHTS.map((l) => l.position[axis])) + 0.05,
}));
const postSourceExpr =
  CIVIC_WORLD_LIGHTS.map((l, idx) => (l.kind === 'post' ? `i == ${idx}` : null))
    .filter(Boolean)
    .join(' || ') || 'false';
/**
 * THE VALLEY'S OTHER LAMPS (E11). `lampField.ts` fills this as it loads, when E11 is on: its text
 * rides in the same injection, because the lamps are written in this picture's empty margin. With
 * them the square's own shadow edges are smooth. Null, this file is what it was before.
 */
export interface ValleyLampShader {
  key: string;
  /** Declarations, after the shadow functions they use. */
  declarations: string;
  /** Statements after the material's other direct lights. */
  lights: string;
  uniforms: Record<string, THREE.IUniform>;
  /** For a material whose `userData.lampGlass` is set: the lit burner behind its glass. */
  glassDeclarations: string;
  glass: string;
}
export const VALLEY_LAMP_SHADER: { value: ValleyLampShader | null } = { value: null };
type Hook = THREE.Material['onBeforeCompile'];
type Key = THREE.Material['customProgramCacheKey'];
const hooks = new WeakMap<
  THREE.Material,
  { before: Hook; key: Key; installed: Hook; installedKey: Key }
>();

export function validateCivicShadowBake(data: {
  convention?: string;
  faceBases?: unknown;
  sourceLookup?: unknown;
  faceSize?: number;
  atlasSize?: readonly number[];
  sources?: { id: string; position: readonly number[]; distance: number }[];
}): void {
  if (
    data.convention !== CIVIC_SHADOW_CONVENTION ||
    JSON.stringify(data.sourceLookup) !== JSON.stringify(CIVIC_SOURCE_LOOKUP) ||
    JSON.stringify(data.faceBases) !== JSON.stringify(CIVIC_CUBE_FACE_BASES) ||
    data.faceSize !== CIVIC_SHADOW_FACE_SIZE ||
    data.atlasSize?.some((v, i) => v !== CIVIC_SHADOW_ATLAS_SIZE[i]) ||
    data.atlasSize?.length !== 2 ||
    data.sources?.length !== CIVIC_WORLD_LIGHTS.length
  )
    throw new Error('Stale civic lamp visibility atlas: dimensions/source inventory changed');
  for (const [i, light] of CIVIC_WORLD_LIGHTS.entries()) {
    const baked = data.sources![i];
    if (
      baked.id !== light.id ||
      baked.distance !== light.distance ||
      baked.position.length !== 3 ||
      baked.position.some((v, k) => Math.abs(v - light.position[k]) > 0.00001)
    )
      throw new Error(`Stale civic lamp visibility atlas: ${light.id} moved`);
  }
}

/** Exact wrapper identity, never a cache-key/name heuristic. */
export function civicUnderlyingHooks(material: THREE.Material) {
  const entry = hooks.get(material);
  return entry &&
    material.onBeforeCompile === entry.installed &&
    material.customProgramCacheKey === entry.installedKey
    ? entry
    : undefined;
}

// ART E11: goes when E11 is on for good. Five taps, each all or nothing: a shadow edge moved in
// steps of a whole texel, 12 cm at 8 m from the lamp.
const CROSS_TAPS = `  for (int tap = 0; tap < 5; tap++) {
    vec2 offset = tap == 1 ? vec2(1.0, 0.0) : tap == 2 ? vec2(-1.0, 0.0)
      : tap == 3 ? vec2(0.0, 1.0) : tap == 4 ? vec2(0.0, -1.0) : vec2(0.0);
    float tapFace;
    vec2 tapP;
    civicProject(civicFaceDirection(face, p + offset * (2.0 / ${CIVIC_SHADOW_FACE_SIZE}.0)), tapFace, tapP);
    vec2 origin = vec2(tapFace, float(i)) * ${CIVIC_SHADOW_FACE_SIZE}.0;
    vec2 cell = clamp(floor((tapP * 0.5 + 0.5) * ${CIVIC_SHADOW_FACE_SIZE}.0),
      vec2(0.0), vec2(${CIVIC_SHADOW_FACE_SIZE - 1}.0));
    vec2 sampleP = (cell + 0.5) * (2.0 / ${CIVIC_SHADOW_FACE_SIZE}.0) - 1.0;
    vec3 tapDirection = normalize(civicFaceDirection(tapFace, sampleP));
    float tapCosine = dot(tapDirection, receiverNormal);
    float tapReceiver = receiver;
    // Compare the baker's actual texel-centre ray against the receiver plane.
    // Centre-distance comparisons stripe sloping walls even with no blocker.
    // Geometric normals avoid inventing relief from a normal/bump finish.
    // Working if planar self-shadow stripes disappear while blockers remain.
    if (abs(tapCosine) > 0.0001) {
      float projected = planeDistance / tapCosine;
      // Grazing, sign-crossing or out-of-range planes retain the old comparison,
      // never an unconditional visibility escape or an enlarged shadow bias.
      if (projected > 0.0 && projected <= civicSources[i].w) tapReceiver = projected;
    }
    vec2 uv = (origin + cell + 0.5) / size;
    if (isPost) {
      // Ignore the post lamp's own 8-sided lantern base plate and cap (< 0.45 m)
      // while preserving all real building, stall, fountain, and wall shadows.
      float d = civicAtlasDepth(uv, civicSources[i].w);
      visibility += d < 0.45 ? 1.0 : step(tapReceiver - bias, d);
    } else {
      visibility += civicDepthPass(uv, tapReceiver, civicSources[i].w, bias);
    }
  }
`;
// Nine texels weighted by where among them the pixel lies (a quadratic B-spline), so the edge slides
// across the texels instead of stepping. The weights always sum to one. The face's axes are put to
// the receiver's plane once, not at every tap, which makes nine taps cheaper than the five were.
const SMOOTH_TAPS = `  vec2 texel = (p * 0.5 + 0.5) * ${CIVIC_SHADOW_FACE_SIZE}.0;
  vec2 within = fract(texel) - 0.5;
  vec3 faceBase = civicFaceDirection(face, vec2(0.0));
  vec3 plane = vec3(dot(faceBase, receiverNormal),
    dot(civicFaceDirection(face, vec2(1.0, 0.0)) - faceBase, receiverNormal),
    dot(civicFaceDirection(face, vec2(0.0, 1.0)) - faceBase, receiverNormal));
  for (int tap = 0; tap < 9; tap++) {
    vec2 offset = vec2(float(tap % 3 - 1), float(tap / 3 - 1));
    vec2 side = 0.5 + within * offset;
    vec2 share = mix(0.75 - within * within, 0.5 * side * side, abs(offset));
    // Past the edge of a face its last texel stands in for the neighbour's first.
    vec2 cell = clamp(floor(texel) + offset, vec2(0.0), vec2(${CIVIC_SHADOW_FACE_SIZE - 1}.0));
    vec2 sampleP = (cell + 0.5) * (2.0 / ${CIVIC_SHADOW_FACE_SIZE}.0) - 1.0;
    // The baker's own ray through the middle of this texel, met with the receiver's plane.
    float tapCosine = (plane.x + sampleP.x * plane.y + sampleP.y * plane.z)
      * inversesqrt(1.0 + dot(sampleP, sampleP));
    float projected = abs(tapCosine) > 0.0001 ? planeDistance / tapCosine : 0.0;
    float tapReceiver = projected > 0.0 && projected <= civicSources[i].w ? projected : receiver;
    vec2 stored = texelFetch(civicDepthAtlas, ivec2(vec2(face, float(i)) * ${CIVIC_SHADOW_FACE_SIZE}.0 + cell), 0).rg;
    float d = (stored.r * 65280.0 + stored.g * 255.0) / 65535.0 * civicSources[i].w;
    // A post lamp's own base plate and cap (< 0.45 m) throw no shadow.
    visibility += share.x * share.y * (isPost && d < 0.45 ? 1.0 : step(tapReceiver - bias, d));
  }
`;

// Radial depth, RG16 linear bytes. Each source owns one row of six faces.
// Receiver UV0/UV1, albedo, normals, wind and window shaders are untouched.
const shadowText = (smooth: boolean) => `
uniform sampler2D civicDepthAtlas;
uniform float civicShadowStrength;
uniform vec4 civicSources[${CIVIC_WORLD_LIGHTS.length}];
vec3 civicToWorld(vec3 v) {
  return vec3(dot(viewMatrix[0].xyz, v), dot(viewMatrix[1].xyz, v), dot(viewMatrix[2].xyz, v));
}
float civicAtlasDepth(vec2 uv, float range) {
  vec2 rg = texture2D(civicDepthAtlas, uv).rg;
  return (rg.r * 65280.0 + rg.g * 255.0) / 65535.0 * range;
}
float civicDepthPass(vec2 uv, float receiver, float range, float bias) {
  return step(receiver - bias, civicAtlasDepth(uv, range));
}
vec3 civicFaceDirection(float face, vec2 p) {
  ${CIVIC_CUBE_FACE_BASES.map((axes, i) => `if (face < ${i + 0.5}) return vec3(${axes[0].map((v) => `${v}.0`).join(',')}) + p.x * vec3(${axes[1].map((v) => `${v}.0`).join(',')}) + p.y * vec3(${axes[2].map((v) => `${v}.0`).join(',')});`).join('\n  ')}
  return vec3(0.0, 0.0, -1.0);
}
void civicProject(vec3 direction, out float face, out vec2 p) {
  vec3 a = abs(direction);
  if (a.x >= a.y && a.x >= a.z) {
    face = direction.x > 0.0 ? 0.0 : 1.0;
    p = vec2(direction.x > 0.0 ? -direction.z : direction.z, -direction.y) / max(a.x, 0.0001);
  } else if (a.y >= a.z) {
    face = direction.y > 0.0 ? 2.0 : 3.0;
    p = vec2(direction.x, direction.y > 0.0 ? direction.z : -direction.z) / max(a.y, 0.0001);
  } else {
    face = direction.z > 0.0 ? 4.0 : 5.0;
    p = vec2(direction.z > 0.0 ? direction.x : -direction.x, -direction.y) / max(a.z, 0.0001);
  }
}
float civicVisibility(vec3 lightView, vec3 receiverView, vec3 receiverNormalView) {
  if (civicShadowStrength < 0.001) return 1.0;
  // Back-facing fragments receive zero direct light from this source; skip the
  // world transform, atlas slot lookup, and 5-tap cube-face PCF loop early.
  // A 0.25 grazing margin preserves normal-mapped edges near the terminator.
  vec3 viewDelta = receiverView - lightView;
  if (dot(viewDelta, receiverNormalView) > 0.25 * length(viewDelta)) return 1.0;
  vec3 source = civicToWorld(lightView) + cameraPosition;
  // Distant unrelated sources take no atlas samples. Matched positions are
  // derived from the actual landmark transform, not a duplicate world offset.
  if (source.x < ${sourceBounds[0].min.toFixed(3)} || source.x > ${sourceBounds[0].max.toFixed(3)} || source.z < ${sourceBounds[1].min.toFixed(3)} || source.z > ${sourceBounds[1].max.toFixed(3)}) return 1.0;
  vec2 size = vec2(${CIVIC_SHADOW_ATLAS_SIZE[0]}.0, ${CIVIC_SHADOW_ATLAS_SIZE[1]}.0);
  float slot = mod(dot(floor(source * ${CIVIC_SOURCE_LOOKUP.quantization}.0 + ${CIVIC_SOURCE_LOOKUP.bias}), vec3(${CIVIC_SOURCE_LOOKUP.coefficients.map((v) => `${v}.0`).join(',')})), ${CIVIC_SOURCE_LOOKUP.slots}.0);
  vec2 lookup = vec2(${CIVIC_SOURCE_LOOKUP.origin[0]}.0 + mod(slot, ${CIVIC_SOURCE_LOOKUP.width}.0), floor(slot / ${CIVIC_SOURCE_LOOKUP.width}.0));
  float encoded = floor(texture2D(civicDepthAtlas, (lookup + 0.5) / size).r * 255.0 + 0.5);
  // Zero means no civic source. Bounds precede dynamic uniform indexing.
  if (encoded < 1.0 || encoded > ${CIVIC_WORLD_LIGHTS.length}.0) return 1.0;
  int i = int(encoded) - 1;
  vec3 delta = source - civicSources[i].xyz;
  if (dot(delta, delta) >= 0.0004) return 1.0;
  vec3 direction = civicToWorld(receiverView - lightView);
  float receiver = length(direction);
  vec3 receiverNormal = civicToWorld(receiverNormalView);
  float planeDistance = dot(direction, receiverNormal);
  // Keep the retained bias tied to this fragment, not an extrapolated tap.
  float bias = 0.035 + receiver * 0.003;
  float face;
  vec2 p;
  civicProject(direction, face, p);
  // Reproject edge-crossing PCF taps into the neighboring cube face.
  // Half-texel bounds then prevent sampling another lamp's atlas row.
  bool isPost = ${postSourceExpr};
  float visibility = 0.0;
${smooth ? SMOOTH_TAPS : CROSS_TAPS}  return mix(1.0, visibility${smooth ? '' : ' * 0.2'}, civicShadowStrength);
}
`;
const shadowGLSL = shadowText(false);
const smoothShadowGLSL = shadowText(true);

export function injectCivicLampShadows(
  shader: THREE.WebGLProgramParametersWithUniforms,
  glass = false
): void {
  const valley = VALLEY_LAMP_SHADER.value;
  const text = valley ? smoothShadowGLSL + valley.declarations : shadowGLSL;
  // Authored geometry clones retain their source callback. A later wrapper
  // may therefore reach the same shader twice. Exact owned uniform references
  // and the retained full helper prove this injection, never just a name/key.
  // Working if copied host callbacks preserve one declaration and one effect.
  if (
    shader.uniforms.civicDepthAtlas === CIVIC_SHADOW_ATLAS &&
    shader.uniforms.civicShadowStrength === CIVIC_SHADOW_STRENGTH &&
    shader.uniforms.civicSources === sources &&
    shader.fragmentShader.includes(text)
  )
    return;
  shader.uniforms.civicDepthAtlas = CIVIC_SHADOW_ATLAS;
  shader.uniforms.civicShadowStrength = CIVIC_SHADOW_STRENGTH;
  shader.uniforms.civicSources = sources;
  let chunk = THREE.ShaderChunk.lights_fragment_begin;
  for (const type of ['point', 'spot']) {
    const variable = `${type}Light`;
    const call = `get${type === 'point' ? 'Point' : 'Spot'}LightInfo( ${variable}, geometryPosition, directLight );`;
    if (chunk.split(call).length !== 2)
      throw new Error('Three civic shadow incident-light contract changed');
    chunk = chunk.replace(
      call,
      `${call} if (directLight.visible) directLight.color *= civicVisibility(${variable}.position, geometryPosition, nonPerturbedNormal);`
    );
  }
  if (!shader.fragmentShader.includes('#include <lights_fragment_begin>'))
    throw new Error('Civic shadows require the retained Standard light assembly');
  if (valley) {
    Object.assign(shader.uniforms, valley.uniforms);
    chunk += valley.lights;
  }
  shader.fragmentShader =
    text + shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
  if (valley && glass)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${valley.glassDeclarations}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `${valley.glass}\n$&`);
}

/** Compose the retained host once. Clones are rewired by the scene installer. */
export function applyCivicLampShadows(material: THREE.Material): boolean {
  // Troika's getter invokes the base, then its user callback. Assigning a
  // wrapper that calls that getter re-enters itself and expands shader caches.
  // Finish the retained base before derivation, preserving its accessor/host.
  // Working if real derived text compiles once and repeated sweeps stay inert.
  const derived = material as THREE.Material & {
    isDerivedMaterial?: boolean;
    baseMaterial?: THREE.Material;
  };
  if (derived.isDerivedMaterial) {
    return derived.baseMaterial && derived.baseMaterial !== material
      ? applyCivicLampShadows(derived.baseMaterial)
      : false;
  }
  if (!(material instanceof THREE.MeshStandardMaterial) || civicUnderlyingHooks(material))
    return false;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const baseKey = key.call(material);
  const rows = CIVIC_SHADOW_ATLAS.value !== null;
  if (rows) trackLampHost(material);
  const glass = material.userData.lampGlass === true;
  const valleyKey = VALLEY_LAMP_SHADER.value
    ? `|${VALLEY_LAMP_SHADER.value.key}${glass ? '-glass' : ''}`
    : '';
  const installed: Hook = function (this: THREE.Material, shader, renderer) {
    before.call(this, shader, renderer);
    injectCivicLampShadows(shader, glass);
    if (rows) supplyLampRows(shader, renderer);
  };
  const installedKey: Key = () =>
    `${baseKey}|${CIVIC_SHADOW_KEY}${valleyKey}${rows ? rowSuffix() : ''}`;
  hooks.set(material, { before, key, installed, installedKey });
  material.onBeforeCompile = installed;
  material.customProgramCacheKey = installedKey;
  material.needsUpdate = true;
  return true;
}
