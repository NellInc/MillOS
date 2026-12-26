/**
 * The light of the forge's fire (ART finPub, village-6): a heart no bigger than a loaf in
 * a bed of black coal, dull red round it, and its glow inside the hood, on the hearth's
 * jambs and on the near side of the anvil. No lamp is added: the forge is one mesh, so
 * its own shader works out what the heart lights, from metres in the forge's own frame.
 */
import type * as THREE from 'three';
import { WIND_UNIFORMS } from '../../scenery/WindDriver';
import { ANVIL, BLOCK, HEART } from './forgeModel';

const metres = (n: number) => n.toFixed(3);
const place = (v: readonly number[]) => `vec3(${v.map(metres).join(', ')})`;

export const FORGE_FIRE_DECLARATIONS = /* glsl */ `
  varying vec3 vForgePosition;
  varying vec3 vForgeNormal;
  uniform float forgeHeat;
  uniform float forgeHeatStrength;
  uniform float forgeClock;
  float forgeHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float forgeNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(forgeHash(i), forgeHash(i + vec3(1, 0, 0)), f.x),
        mix(forgeHash(i + vec3(0, 1, 0)), forgeHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(forgeHash(i + vec3(0, 0, 1)), forgeHash(i + vec3(1, 0, 1)), f.x),
        mix(forgeHash(i + vec3(0, 1, 1)), forgeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

/** Goes in where a material's own light is added. */
export const FORGE_FIRE_LIGHT = /* glsl */ `
  // Slow, as a bellows breathes, with a quicker unevenness over it.
  float breath = 1.0 + 0.09 * sin(forgeClock * 1.3) + 0.05 * sin(forgeClock * 3.1 + 1.7)
    + 0.03 * sin(forgeClock * 7.3 + 0.4);
  vec3 fromHeart = vForgePosition - ${place(HEART)};
  float inHearth = step(-0.93, vForgePosition.x) * step(vForgePosition.x, 0.13)
    * step(0.78, vForgePosition.y) * step(vForgePosition.y, 1.42)
    * step(2.42, vForgePosition.z) * step(vForgePosition.z, 2.86);
  bool ink = vVillageUV.x > 0.5 && vVillageUV.x < 0.75 && vVillageUV.y < 0.25;
  float fire = forgeHeat * forgeHeatStrength;
  if (inHearth > 0.5 && ink && vForgePosition.z > 2.44) {
    // The bed: hottest at the heart, going down through orange to a dull red between coals.
    float off = length(fromHeart * vec3(1.0, 0.8, 1.0));
    float crust = forgeNoise(vForgePosition * 46.0);
    float quick = forgeNoise(vForgePosition * 19.0 + vec3(0.0, -forgeClock * 0.3, 0.0));
    float heat = 1.3 * exp(-off * off / 0.0062) + 0.5 * exp(-off / 0.085);
    heat *= mix(1.0, 0.35 + 1.0 * smoothstep(0.25, 0.75, crust), smoothstep(0.02, 0.1, off));
    heat *= (0.86 + 0.28 * quick) * breath;
    heat = min(heat, 1.25);
    totalEmissiveRadiance += fire * vec3(2.7 * pow(heat, 1.6), 1.55 * pow(heat, 3.1),
      0.55 * pow(heat, 5.5));
  } else {
    // Soot on the fire's back.
    if (inHearth > 0.5 && ink) diffuseColor.rgb = vec3(0.014, 0.012, 0.011);
    // What the heart lights. The fire is seen from the porch through the arch's mouth.
    vec3 facing = normalize(vForgeNormal);
    vec3 way = -fromHeart;
    float reach = dot(way, way);
    float lit = 0.17 * inHearth * max(dot(facing, way) / sqrt(reach), 0.0) / (reach + 0.05);
    vec3 mouth = vec3(${metres(HEART[0])}, 1.02, 2.78) - vForgePosition;
    float out2 = dot(mouth, mouth);
    float onAnvil = step(${metres(ANVIL.x - 0.5)}, vForgePosition.x) * step(${metres(BLOCK.top - 0.004)}, vForgePosition.y)
      * step(vForgePosition.y, 1.3) * step(1.7, vForgePosition.z) * step(vForgePosition.z, 2.6);
    float porch = (1.0 - inHearth) * step(2.62, vForgePosition.z) * step(vForgePosition.y, 1.7);
    float spill = max(dot(facing, mouth) / sqrt(out2), 0.0) / (out2 + 0.12);
    lit += spill * (0.56 * onAnvil + 0.1 * porch);
    totalEmissiveRadiance += fire * breath * lit * vec3(1.0, 0.33, 0.07)
      * (diffuseColor.rgb + vec3(mix(0.03, 0.14, onAnvil)));
  }
`;

export function applyForgeFire(
  material: THREE.MeshStandardMaterial,
  forgeHeat: { value: number },
  forgeHeatStrength: { value: number }
) {
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      forgeHeat,
      forgeHeatStrength,
      forgeClock: WIND_UNIFORMS.uWindTime,
    });
    shader.vertexShader =
      `varying vec3 vForgePosition;\nvarying vec3 vForgeNormal;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvForgePosition = position;\nvForgeNormal = normal;'
      );
    shader.fragmentShader = `${FORGE_FIRE_DECLARATIONS}${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n${FORGE_FIRE_LIGHT}`
    );
  };
  material.customProgramCacheKey = () => `millos-forge-fire-v1:${beforeKey()}`;
}
