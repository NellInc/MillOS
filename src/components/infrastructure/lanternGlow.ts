/**
 * THE ROOF LANTERNS GLOW AT NIGHT (art entry B16).
 *
 * A second skin on the lanterns' own glass, seen from outside only: the lit hall
 * under it warms the foot of the panes, the lamps along the crown rails their
 * heads, and the middle stays clear glass, so the glow keeps the lantern's shape. Each
 * pair comes on with the hall's bay below it (`bayLevel`).
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { INDOOR_SKY } from '../../shaders/interiorLighting';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';

const { maxZ } = SITE_LAYOUT.factory.bounds;
const f = (value: number) => value.toFixed(4);

/** The glow's colour (linear) at the foot of the glass. */
const GLOW = new THREE.Color().setRGB(0.95, 0.52, 0.2);

export function lanternGlowMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    name: 'roof-lantern-glow',
    color: GLOW,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.subtle.factor,
    polygonOffsetUnits: POLYGON_OFFSET.subtle.units,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLampLevel = EXTERIOR_LAMP_LEVEL;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vGlowAt;\nvarying float vGlowEnd;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGlowAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGlowEnd = abs(normal.z);'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uLampLevel;\nvarying vec3 vGlowAt;\nvarying float vGlowEnd;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float lift = max(vGlowAt.y - ${f(INDOOR_SKY.deckTop)} + (abs(vGlowAt.x) - ${f(INDOOR_SKY.deckHalfCentre)}) * ${f(Math.tan(INDOOR_SKY.deckPitch))}, 0.0);
  float bay = clamp(floor((vGlowAt.z + ${f(maxZ)}) / 20.0), 0.0, 4.0);
  float turn = mod(3.0 * bay + 3.0, 5.0) * 0.18;
  float lit = smoothstep(turn, turn + 0.26, uLampLevel);
  float foot = exp(-lift * 1.25);
  float crown = exp(-abs(3.85 - lift) * 1.9);
  // The end panes look along the lamps, not across them, and take less.
  diffuseColor.rgb *= lit * (0.035 + 0.62 * foot + 0.26 * crown) * (1.0 - 0.45 * vGlowEnd);`
      );
  };
  material.customProgramCacheKey = () => 'roof-lantern-glow-v3';
  return material;
}
