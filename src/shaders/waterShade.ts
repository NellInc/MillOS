/**
 * Where the sun reaches the water (ART E5): the sun's own shadow map, read once
 * in the water's draw. A wall, a bridge, a boat or a tree takes the net of light
 * off the shallows and the glitter off the ripples, as it takes the sun off the
 * bank beside it. Outside the map, or on a setting without shadows, all water
 * counts as sunlit, as before.
 */
import * as THREE from 'three';
import { SHADOW_STASH } from './sunShadowChunks';
import { visualTerm } from '../runtime/visualTerms';

const SUN_LIGHT_NAME = 'sun-key-light';

/** Stands in when the sun has no map (Low). It must be a depth texture that is really
 * uploaded: for an empty one three binds a plain colour texture, a shadow sampler may not
 * read that, and WebGL then refuses the whole draw, so the water would not be there at all. */
const NO_MAP = new THREE.DepthTexture(1, 1);
NO_MAP.name = 'water-shade-no-map';
NO_MAP.compareFunction = THREE.LessEqualCompare;
NO_MAP.needsUpdate = true;

export const WATER_SHADE = {
  uShadeMap: { value: NO_MAP },
  uShadeMatrix: { value: new THREE.Matrix4() },
  /** 1 while there is a map to read, else 0. */
  uShadeKnown: { value: 0 },
  uShadeBias: { value: 0 },
  uShadeStrength: visualTerm('artE5shade'),
};

let light: THREE.DirectionalLight | null = null;

/** Once a frame, before the water is drawn. Map and matrix are the sun's own, not copies: three
 * draws a new map and moves the matrix with it between this and the water's draw. */
export function updateWaterShade(scene: THREE.Scene): void {
  if (!light?.parent) {
    const found = scene.getObjectByName(SUN_LIGHT_NAME);
    light = found instanceof THREE.DirectionalLight ? found : null;
  }
  const map = light?.visible && light.castShadow ? light.shadow.map?.depthTexture : null;
  if (!light || !map || map.compareFunction === null) {
    WATER_SHADE.uShadeKnown.value = 0;
    WATER_SHADE.uShadeMap.value = NO_MAP;
    return;
  }
  WATER_SHADE.uShadeKnown.value = 1;
  WATER_SHADE.uShadeMap.value = map;
  WATER_SHADE.uShadeMatrix.value = light.shadow.matrix;
  WATER_SHADE.uShadeBias.value = light.shadow.bias;
}

/** `millosWaterSun(world, ripple)`: 1 in the sun, 0 where something stands before it. */
export const WATER_SHADE_GLSL = /* glsl */ `
        uniform sampler2DShadow uShadeMap;
        uniform mat4 uShadeMatrix;
        uniform float uShadeKnown;
        uniform float uShadeBias;
        uniform float uShadeStrength;
        float millosWaterSun(vec3 world, vec2 ripple) {
          if (uShadeKnown < 0.5 || uSunDirection.y < 0.04) return 1.0;
          // The edge of a shadow breaks up on the ripples; a hand's breadth up keeps
          // the water's own bed and rim out of it.
          vec3 p = world + vec3(ripple.x * 2.2, 0.06, ripple.y * 2.2);
          vec3 s = (uShadeMatrix * vec4(p, 1.0)).xyz;
          // Two tiles side by side when the second cascade is there; the outer one is the first.
          float limit = uShadeMatrix[0][${SHADOW_STASH.scale}] > 0.5 ? 0.5 : 1.0;
          vec2 margin = min(s.xy, vec2(limit, 1.0) - s.xy);
          float known = smoothstep(0.0, 0.02, min(margin.x, margin.y)) * step(s.z, 1.0);
          if (known <= 0.0) return 1.0;
          float lit = 0.0;
          for (int i = 0; i < 4; i++) {
            vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 3) ? -1.0 : 1.0) * 0.0009;
            lit += texture(uShadeMap, vec3(s.xy + o * vec2(limit, 1.0), s.z + uShadeBias)) * 0.25;
          }
          return mix(1.0, lit, known * min(uShadeStrength, 1.0));
        }
        // Sunlight gathered by the ripples on the bed: soft bright threads that swell where
        // they meet, part and drift. Two lenses over each other, so no cell is ever drawn.
        float millosLens(vec2 p, float time) {
          vec2 cell = floor(p);
          vec2 at = p - cell;
          float first = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y));
            float seed = millosWaterHash(cell + o);
            vec2 d = o + 0.5 + 0.42 * sin(vec2(seed, fract(seed * 57.0)) * 6.283 + time * vec2(0.9, 0.75)) - at;
            first = min(first, dot(d, d));
          }
          return sqrt(first);
        }
        float millosSunNet(vec2 p, float time) {
          p += 0.16 * vec2(millosWaterNoise(p * 5.0 + time * 0.31), millosWaterNoise(p * 5.0 + 7.0 - time * 0.27));
          float near = millosLens(p * 4.2, time) * millosLens(p.yx * 5.6 + 3.7, -time * 0.8);
          float thread = smoothstep(0.16, 0.62, near);
          return thread * thread * (0.35 + 0.95 * millosWaterNoise(p * 1.3 + time * 0.05));
        }`;
