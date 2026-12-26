/**
 * The finishing round at the station, the food truck and the petrol station, one
 * line for each fault put right. Setting a line to `false` brings back the old
 * version of that fault alone.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

const on = artOn('finForecourt');

export const FORECOURT_FINISH = {
  /** Lamp glass is clear, unlit glass by day. */
  lanterns: on,
  /** Window boxes, baskets, tubs and agaves with leaves in them. The plants need E3. */
  planting: on && artOn('E3'),
  /** A railway tunnel that is dark inside, under a wooded hill. */
  tunnel: on,
  /** Food, bottles, paper flags and light at the taco truck. */
  food: on,
  /** Hoses at hand height, grade labels and a used forecourt at the pumps. */
  pumps: on,
  /** Boards that can be read, and luggage that is not one trunk everywhere. */
  boards: on,
} as const;

/** What the exterior lamp glass is made of with the lamps out. */
const LENS_BY_DAY = {
  color: new THREE.Color('#aebbc0'),
  opacity: 0.45,
  roughness: 0.1,
  envMapIntensity: 1.35,
};
/** And with them full on: what it always was, taken from the material itself. */
type Glass = Pick<
  THREE.MeshStandardMaterial,
  'color' | 'opacity' | 'roughness' | 'envMapIntensity'
>;
const LIT = new WeakMap<Glass, typeof LENS_BY_DAY>();

/**
 * An unlit lantern is glass with the sky in it, not a cream lozenge. `level` is
 * how far the lamps are up, 0 to 1; at 1 the glass is exactly the old one.
 */
export function setLampGlass(glass: Glass, level: number): void {
  let lit = LIT.get(glass);
  if (!lit) {
    lit = {
      color: glass.color.clone(),
      opacity: glass.opacity,
      roughness: glass.roughness,
      envMapIntensity: glass.envMapIntensity,
    };
    LIT.set(glass, lit);
  }
  // Lit glass looks lit long before the lamp is at its brightest.
  const t = Math.min(1, level * 2.5);
  const { lerp } = THREE.MathUtils;
  glass.color.copy(LENS_BY_DAY.color).lerp(lit.color, t);
  glass.opacity = lerp(LENS_BY_DAY.opacity, lit.opacity, t);
  glass.roughness = lerp(LENS_BY_DAY.roughness, lit.roughness, t);
  glass.envMapIntensity = lerp(LENS_BY_DAY.envMapIntensity, lit.envMapIntensity, t);
}

/**
 * The generated lamp posts are one opaque mesh with cream glass in their picture:
 * by day that band is dark glass with the sky in it. For the fragment shader, after
 * `lens` says where the glass is and before the lights are worked out.
 */
export const LAMP_GLASS_BY_DAY = /* glsl */ `
       float unlit = lens * (1.0 - min(1.0, lampLensLevel * 2.5));
       diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.128, 0.138), unlit);
       roughnessFactor = mix(roughnessFactor, 0.12, unlit);
       metalnessFactor = mix(metalnessFactor, 0.0, unlit);`;
