/**
 * THE HALL WINDOWS' LIGHT ON THE SETTS (art entry D20).
 *
 * `MillFrontage` throws the windows' light on the ground as one additive sheet:
 * the same amber on whatever lies under it. That was tuned on pale concrete. On
 * granite half as bright it outweighed the stone, so at night the setts turned
 * into one orange sheet and their joints filled up.
 *
 * With D20 on, the sheet leaves the setts alone and their own material is lit by
 * the same light, worked out here from the sheet's own terms and multiplied by
 * the stone's own colour, so a dark joint stays dark.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { SETT_RUNS } from '../truckbay/yardGroundLayout';
import { yardLight } from './hallWalls';

const { maxX, maxZ } = SITE_LAYOUT.factory.bounds;
const { smoothstep } = THREE.MathUtils;

/** The hall's four sides as `MillFrontage` turns them: outward, and where the bays stand. */
const SIDES = [0, Math.PI, Math.PI / 2, -Math.PI / 2].map((yaw) => {
  const end = Math.abs(Math.cos(yaw)) > 0.5;
  return {
    yaw,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    reach: end ? maxZ : maxX,
    bays: end ? [-30, 30] : [-40, -20, 0, 20, 40],
  };
});

/**
 * How strongly the windows light the ground at a point, on the sheet's own scale
 * (`buildWindowSpill`). It dies away against the wall, where the sheet stops short.
 */
export function windowSpillAt(x: number, z: number, solidWalls: boolean): number {
  let sum = 0;
  for (const { yaw, cos, sin, reach, bays } of SIDES) {
    const along = x * cos - z * sin;
    const out = x * sin + z * cos - reach;
    if (out <= 0 || out >= 18) continue;
    const falloff = (solidWalls ? yardLight(yaw, along, out) : 1) * (1 - smoothstep(out, 2, 18));
    const level = (1 - Math.exp(-out * 0.78)) * (0.057 + 0.165 * Math.exp(-out * 0.45)) * falloff;
    for (const bay of bays) {
      const f = (along - bay) / (10.15 + 0.46 * out);
      if (Math.abs(f) >= 1) continue;
      const mullion = Math.pow(Math.cos((f + 1) * Math.PI * 4), 8) * 0.66 * Math.exp(-out * 0.34);
      sum += smoothstep(1 - Math.abs(f), 0, 0.26) * (1 - mullion) * level;
    }
  }
  return sum;
}

/** The sheet's amber over the mean linear colour of the concrete it was tuned on (#9a968d). */
const LIGHT = new THREE.Vector3(1 / 0.323, 0.595 / 0.305, 0.238 / 0.266);

/**
 * The sheet is all but lost on Low, which adds it after the tone curve instead of
 * before; the setts keep step. `YardGround` sets it.
 */
export const WINDOW_LIGHT_GAIN = { value: 1 };
export const LOW_WINDOW_LIGHT = 0.35;

/**
 * Light a ground material from the hall's windows, by its geometry's `windowLight`
 * attribute. Applied before `composeWorldSurface`, which keeps it.
 */
export function lightFromWindows<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindowLevel = EXTERIOR_LAMP_LEVEL;
    shader.uniforms.uWindowGain = WINDOW_LIGHT_GAIN;
    shader.uniforms.uWindowLight = { value: LIGHT };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float windowLight;\nvarying float vWindowLight;'
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWindowLight = windowLight;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uWindowLevel;\nuniform float uWindowGain;\nuniform vec3 uWindowLight;\nvarying float vWindowLight;'
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWindowLight * (vWindowLight * uWindowLevel * uWindowGain);'
      );
  };
  return material;
}

/** A copy of the additive sheet's material that leaves the setts to their own light. */
export function clearOfSetts(sheet: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  const material = sheet.clone();
  const setts = SETT_RUNS.map((r) => new THREE.Vector4(r.minX, r.minZ, r.maxX, r.maxZ));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSetts = { value: setts };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSheetAt;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSheetAt = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vSheetAt;\nuniform vec4 uSetts[${setts.length}];`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  // The halos round the windows and the clock hang in the air: only the ground is cleared.
  if (vSheetAt.y < 0.5)
    for (int i = 0; i < ${setts.length}; i++)
      if (all(greaterThan(vSheetAt.xz, uSetts[i].xy)) && all(lessThan(vSheetAt.xz, uSetts[i].zw)))
        discard;`
      );
  };
  material.customProgramCacheKey = () => 'window-spill-clear-of-setts-v1';
  return material;
}
