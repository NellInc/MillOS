/**
 * THIN THINGS ON THE GROUND, FAR AWAY (endGround): no more black and white dots.
 *
 * With several samples a pixel, a triangle thinner than a pixel is drawn wherever it covers
 * one sample, but its colour is worked out at the pixel's middle, which lies outside it. A
 * strength that runs from 0 at a stripe's edge to 0.9 in its middle was carried on past the
 * edge to -3 or +5 there, and blended as that: a painted line became a row of pure black and
 * pure white dots. `centroid` works the value out inside the triangle instead.
 *
 * For flat, thin geometry that carries its colour, strength or texture place on its corners.
 */
import * as THREE from 'three';

const CARRIED = /\bvarying (vec[24]) (vColor|vMapUv|vNormalMapUv|vRoughnessMapUv)\b/g;

/** The chunk, with what it carries from corner to corner held inside the triangle. */
const held = (chunk: string): string => chunk.replace(CARRIED, 'centroid varying $1 $2');

/** Holds a material's corner values inside its triangles; call it after any other patch. */
export function keepInsideTheEdge<T extends THREE.Material>(material: T): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    for (const chunk of ['uv_pars', 'color_pars'] as const) {
      shader.vertexShader = shader.vertexShader.replace(
        `#include <${chunk}_vertex>`,
        held(THREE.ShaderChunk[`${chunk}_vertex`])
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <${chunk}_fragment>`,
        held(THREE.ShaderChunk[`${chunk}_fragment`])
      );
    }
  };
  material.customProgramCacheKey = () => `${key}|inside-the-edge-v1`;
  return material;
}
