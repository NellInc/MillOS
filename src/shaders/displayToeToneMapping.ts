/**
 * Display toe on the tone curve: Khronos PBR Neutral plus the night lift for
 * pixels dark in every channel. The design, the numbers and the TypeScript
 * mirror (`darkPixelLift`, `neutralToneMap`) are in `constants/colorGrade.ts`
 * under DISPLAY TOE; `colorGrade.test.ts` locks this text to that mirror.
 *
 * ONE GLSL SOURCE, TWO PATHS. The function is appended to three's
 * `tonemapping_pars_fragment`, which both paths include:
 *
 * - `low` (no composer): three's `CustomToneMapping` placeholder is replaced
 *   with a call at strength 1, and `RENDERER_TONE_MAPPING` selects it. Built-in
 *   materials carry no per-frame uniform, so the lift applies at all hours; by
 *   construction it touches only pixels dark in every channel.
 * - composer tiers: `DisplayToneMappingEffect` points its NEUTRAL tone mapping
 *   define at the same function with the shared `DISPLAY_TOE_STRENGTH`
 *   uniform, which is `nightToeStrength(daylight)` and exactly 0 by day.
 *
 * `NeutralToneMapping` itself is left verbatim, so every other caller keeps the
 * stock curve, and the lift is a literal `+` on its result: at strength 0 the
 * output is the stock value bit for bit. Adding after Neutral equals the
 * mirror's adding before Neutral's shoulder because the lift is zero wherever
 * any channel reaches `liftCeiling`, far below the shoulder at 0.76.
 *
 * Must be installed before any program compiles: three snapshots chunk text at
 * compile time. Called at module scope from `App.tsx`. Idempotent. The shader
 * cache key is three's own (`three-source-default`), derived from the source.
 */
import * as THREE from 'three';
import { DISPLAY_SHOULDER, DISPLAY_SHOULDER_SCALE, DISPLAY_TOE } from '../constants/colorGrade';

const STOCK_CUSTOM = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

const glslFloat = (value: number): string =>
  Number.isInteger(value) ? value.toFixed(1) : String(value);

/**
 * The lifted operator. `strength`, `hueTrue` and `shoulder` are clamped to
 * [0, 1]. `hueTrue` mixes stock Neutral (0) toward the hue-true toe (1), whose
 * design and TypeScript mirror are in `constants/colorGrade.ts`
 * (`neutralToneMap`); `shoulder` mixes that operator's peak from Neutral's
 * shoulder toward the long log shoulder (DISPLAY SHOULDER, `litShoulder`).
 */
export const LIFTED_NEUTRAL_GLSL = `
vec3 litHueTrueNeutral( vec3 color, float shoulder ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	float k = max( color.r, max( color.g, color.b ) );
	float toe = k * k / ( k + ${glslFloat(DISPLAY_TOE.hueTrueOffset)} );
	color *= toe / max( k, 1e-5 );
	float peak = max( color.r, max( color.g, color.b ) );
	float litStart = shoulder > 0.0 ? ${glslFloat(DISPLAY_SHOULDER.start)} : StartCompression;
	if ( peak < litStart ) return color;
	float d = 1. - StartCompression;
	float newPeak = peak < StartCompression ? peak : 1. - d * d / ( peak + d - StartCompression );
	float litLong = min( 1.0, ${glslFloat(DISPLAY_SHOULDER.start)} + ${glslFloat(DISPLAY_SHOULDER_SCALE)} * log( 1.0 + max( peak - ${glslFloat(DISPLAY_SHOULDER.start)}, 0.0 ) / ${glslFloat(DISPLAY_SHOULDER_SCALE)} ) );
	newPeak = mix( newPeak, litLong, clamp( shoulder, 0.0, 1.0 ) );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}

vec3 LiftedNeutralToneMapping( vec3 color, float strength, float hueTrue, float shoulder ) {
	vec3 exposed = max( color * toneMappingExposure, vec3( 0.0 ) );
	float peak = max( exposed.r, max( exposed.g, exposed.b ) );
	float u = clamp( 1.0 - peak / ${glslFloat(DISPLAY_TOE.liftCeiling)}, 0.0, 1.0 );
	vec3 lift = exposed * ( ${glslFloat(DISPLAY_TOE.liftAmount)} * u * u * clamp( strength, 0.0, 1.0 ) );
	vec3 stock = NeutralToneMapping( color );
	if ( hueTrue <= 0.0 ) return stock + lift;
	return mix( stock, litHueTrueNeutral( exposed, shoulder ), clamp( hueTrue, 0.0, 1.0 ) ) + lift;
}
`;

const LIFTED_CUSTOM =
  'vec3 CustomToneMapping( vec3 color ) { return LiftedNeutralToneMapping( color, 1.0, 1.0, 1.0 ); }';

let installed = false;

export function installDisplayToeToneMapping(): void {
  if (installed) return;
  const source = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (source.split(STOCK_CUSTOM).length !== 2 || !source.includes('vec3 NeutralToneMapping(')) {
    throw new Error('three tonemapping_pars_fragment changed shape; review the display toe.');
  }
  installed = true;
  THREE.ShaderChunk.tonemapping_pars_fragment = source.replace(
    STOCK_CUSTOM,
    `${LIFTED_NEUTRAL_GLSL}\n${LIFTED_CUSTOM}`
  );
}

/** Test seam: whether the chunk currently carries the lifted operator. */
export function displayToeToneMappingInstalled(): boolean {
  return THREE.ShaderChunk.tonemapping_pars_fragment.includes(LIFTED_CUSTOM);
}
