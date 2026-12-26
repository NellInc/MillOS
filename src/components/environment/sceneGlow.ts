import { BlendFunction, type BloomEffect } from 'postprocessing';
import { type ShaderMaterial, Uniform } from 'three';
import { BLOOM } from '../../constants/colorGrade';
import { artOn } from '../../runtime/artSwitches';
import { onVisualTerm } from '../../runtime/visualTerms';

/**
 * The glow round lamps and the low sun (High and Ultra; Medium has none), and
 * what may go into it.
 *
 * WHY IT IS ADDED (A1). SCREEN is `a + b - min(a * b, 1)`, channel by channel.
 * That is a soft limit for values up to 1, but the glow runs before the tone
 * curve, where a sunlit cream wall is about (2.4, 1.4, 0.9). There the taken
 * share is capped in red and not in green or blue, so red gained and green lost:
 * the castle's stone, the clock's face and the sun's own disc came out pink.
 * Plain adding keeps every colour's own proportions.
 *
 * WHY IT HAS A MOST. A sunlit castle front is as bright as a lamp's lens, and it
 * fills the picture where the lens is a dot. The blur hands a broad bright wall
 * nearly all of its own light back, and that lay as fog over its joints, banners
 * and dark doorways, whatever the threshold. A halo round a dot is faint. So the
 * glow may pass while it is faint and closes softly on `hazeMost`: lamps and the
 * sun keep their halo, walls keep their stone. An eye used to daylight sees less
 * of a glare than one used to the dark, so the most follows the daylight.
 *
 * Working if at 17.25 the castle's joints and black doorways read as with the
 * glow off, and at 22 a street lamp still stands in a gold halo.
 */
export const SCENE_GLOW = {
  intensity: 0.8,
  luminanceThreshold: 1.0,
  luminanceSmoothing: 0.5,
} as const;

/** The most the glow may add, in scene light, in the dark and by full day. */
export const HAZE_MOST = { night: 0.45, day: 0.035 } as const;
const hazeMost = new Uniform<number>(HAZE_MOST.night);

/** Called with the sky the picture is drawn under. */
export function setGlowDaylight(daylight: number): void {
  const d = Math.min(1, Math.max(0, daylight));
  hazeMost.value = HAZE_MOST.night + (HAZE_MOST.day - HAZE_MOST.night) * d;
}

/** One share for all three channels, so the halo keeps its colour. The shader's twin. */
export function heldGlow(glow: readonly number[], most: number): number[] {
  const share = most / (most + Math.max(...glow, 0));
  return glow.map((v) => v * share);
}
const HELD_GLOW = `
uniform mediump sampler2D map;
uniform float intensity;
uniform float hazeMost;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 glow = max(texture2D(map, uv).rgb * intensity, vec3(0.0));
  outputColor = vec4(glow * hazeMost / (hazeMost + max(glow.r, max(glow.g, glow.b))), inputColor.a);
}`;

/** The glow's settings for this page. */
export const SCENE_GLOW_SETTINGS = artOn('A1')
  ? { ...BLOOM, ...SCENE_GLOW, blendFunction: BlendFunction.ADD }
  : { ...BLOOM, blendFunction: BlendFunction.SCREEN }; // ART A1: goes when A1 is on for good

const READ = 'glowSource(';
/**
 * Reads the picture and leaves out a pixel that is not a number or is infinite
 * (A2). One such pixel, from a triangle with no area, is spread by the blur over
 * a block of half the screen, black on NVIDIA cards.
 *
 * It looks at the bits, exponent all ones, and not at `isnan` or `x != x`: a
 * compiler that assumes ordinary numbers may remove both.
 */
const GUARDED_READ = `
vec4 ${READ}sampler2D source, vec2 at) {
  highp vec4 texel = texture2D(source, at);
  uvec3 exponent = floatBitsToUint(texel.rgb) & uvec3(0x7f800000u);
  return any(equal(exponent, uvec3(0x7f800000u))) ? vec4(0.0) : texel;
}
`;

/**
 * Puts the guard on the pass that picks what glows, ahead of every blur.
 * Returns false and changes nothing if the installed library no longer reads
 * the picture the way this expects.
 */
export function guardGlowSource(material: Pick<ShaderMaterial, 'fragmentShader' | 'needsUpdate'>) {
  const source = material.fragmentShader;
  if (source.includes(READ)) return true;
  const main = source.indexOf('void main');
  if (main < 0 || !/texture2D\(inputBuffer\s*,/.test(source)) return false;
  material.fragmentShader =
    source.slice(0, main).replace(/uniform (lowp|mediump) sampler2D/g, 'uniform highp sampler2D') +
    GUARDED_READ +
    source.slice(main).replace(/texture2D\(inputBuffer\s*,/g, `${READ}inputBuffer,`);
  material.needsUpdate = true;
  return true;
}

/** For the `ref` of either glow: guards what it reads. */
export function tendGlow(effect: BloomEffect | null): void {
  if (effect && artOn('A2') && !guardGlowSource(effect.luminanceMaterial)) {
    console.warn('[sceneGlow] the glow reads its picture differently now; invalid pixels get in');
  }
}

/**
 * For the `ref` of the scene's glow, which runs before the pass is put together:
 * the guard, the most, and the strength `sceneGlow`, 1 as authored. At 0 the same
 * page gives the same picture without the glow, which is how A1 was measured.
 */
export function tendSceneGlow(effect: BloomEffect | null): (() => void) | void {
  tendGlow(effect);
  if (!effect) return;
  if (artOn('A1')) {
    effect.uniforms.set('hazeMost', hazeMost);
    // Protected in the library's types only; it also tells the pass to compile again.
    (effect as unknown as { setFragmentShader(s: string): void }).setFragmentShader(HELD_GLOW);
  }
  return onVisualTerm('sceneGlow', (strength) => {
    effect.intensity = SCENE_GLOW_SETTINGS.intensity * Math.max(0, strength);
  });
}
