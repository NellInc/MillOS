import type * as THREE from 'three';

/**
 * The lake's rim without its glassy lip (ART E5).
 *
 * The bank mesh starts under the water and comes up to the water line in 0.3 m. Lit
 * with that slope, and as glossy under the water as a wet stone above it, the strip
 * caught the sun and the sky as one bright band all round: the water seemed to curl up
 * its bank. Under water nothing is wet and shiny, and the strip is nearly level ground.
 */
const ROWS = 5;
const LEVEL = 0.85;

/** Turns the bank's two rows at the water line up, as the rows behind them already are. */
export function levelLakeLip(bank: THREE.BufferGeometry): THREE.BufferGeometry {
  const normal = bank.getAttribute('normal');
  for (let i = 0; i < normal.count; i += 1) {
    if (i % ROWS > 1) continue;
    const x = normal.getX(i) * (1 - LEVEL),
      y = normal.getY(i) * (1 - LEVEL),
      z = normal.getZ(i) * (1 - LEVEL) + LEVEL;
    const length = Math.hypot(x, y, z) || 1;
    normal.setXYZ(i, x / length, y / length, z / length);
  }
  return bank;
}

const GLOSS = /min\(roughnessFactor, [\d.]+\), watShoreWet\)/;

/** Leaves the wet band's gloss on the ground above the water, and there a damp earth's. */
export function matteLakeLip(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const wet = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    wet.call(material, shader, renderer);
    if (!GLOSS.test(shader.fragmentShader))
      console.warn('[lakeLip] the wet band is written differently now; the lake keeps its lip');
    shader.fragmentShader = shader.fragmentShader.replace(
      GLOSS,
      'min(roughnessFactor, 0.62), watShoreWet * smoothstep(-0.02, 0.05, vWatShore))'
    );
  };
  material.customProgramCacheKey = () => `${key}-matte-lip`;
  return material;
}
