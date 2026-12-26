import * as THREE from 'three';
import { shadowNearDepth, shadowNearShare, shadowNearShareText } from './shadowEdge';

/**
 * The sun's shadow lookup: two cascades in one map, and a smooth filter.
 *
 * WHY TWO CASCADES IN ONE MAP. One 1024 map over an 80 to 92 m half extent is
 * 16 to 18 cm a texel, so pallets, bollards, people, railings and a forklift's
 * guard threw sub-texel mush. The scene keeps exactly one shadow-casting light
 * (D-014), so the second cascade cannot be a second light: it is a second
 * viewport of the SAME light's map. `sunCascades.ts` gives the sun's
 * `DirectionalLightShadow` a 2 x 1 atlas: tile 0 is the OUTER cascade (the
 * coverage box `SunShadowRig` always fitted, interior envelope rule intact),
 * tile 1 the INNER cascade, a box around what the camera is looking at, at a
 * fraction of the outer's extent and so several times its resolution.
 *
 * HOW THE SHADER LEARNS THE INNER CASCADE WITHOUT A NEW UNIFORM. Built-in
 * materials take their uniforms from three's light state, and a uniform added to
 * `ShaderLib` is deep-cloned per material, so a shared per-frame value cannot be
 * added that way. Both cascades share the light's orientation and depth range,
 * so the inner tile's coordinates are an affine function of the outer's in XY:
 * `inner.xy = outer.xy * s + b`. Those three numbers ride in the fourth row of
 * `directionalShadowMatrix[0]`, which for an orthographic shadow matrix is
 * always (0, 0, 0, 1) and carries no information. `shdStripStash` restores it
 * before the matrix is used. Element 15 carries mode flags. Row 3 only affects
 * w, so a reader that takes `.xyz` (the sun shafts) is unaffected.
 *
 * Stash, by `Matrix4.elements` index:
 *   [3]  s: inner scale (outer extent / inner extent), 0 when there is one cascade
 *   [7]  b.u, [11] b.v: inner offset in atlas coordinates
 *   [15] 1 + 2 * (filter off) + 0.5 * edge, edge in [0, 1) (`shdEdge`)
 *
 * THE EDGE. The tent's penumbra is a fixed three texels, 20-30 cm on medium,
 * wide and even whatever the distance from the caster, where the sun's own
 * half-degree disc gives a few centimetres within a metre of the foot. A
 * smoothstep on the filtered visibility (`SHADOW_EDGE`) narrows it to about
 * half and, being low-weighted, lets a caster one texel wide (a rail, a wire,
 * whose tent value sits near 0.5) keep most of its darkness instead of half.
 *
 * THE FILTER. three r186's PCF path is five Vogel-disc taps rotated per pixel by
 * interleaved gradient noise. With no temporal resolve that noise is a fixed
 * dither on every penumbra. `shdPCF` is the 4-tap bilinear-weighted kernel
 * (a 3 x 3 texel tent from four hardware-filtered comparisons, after Castano),
 * which is smooth, one tap cheaper, and gives a penumbra that is a known
 * number of texels wide. Each tap's hardware footprint is fixed at 2 x 2
 * texels, so spreading the four taps apart for a wider `shadow.radius` (1,
 * rising to 4 under an overcast deck) left gaps between them and a moving edge
 * stepped in four stages. Above `TENT_MAX_RADIUS` the stock Vogel kernel,
 * which scales its disc continuously, takes over.
 *
 * MAP SIZE. For a `DirectionalLight` three binds the `shadowMapSize` uniform to
 * `shadow.mapSize`, the TILE size (WebGLLights.js; only the sun-light path
 * multiplies in the frame extents). The atlas test and every texel size are
 * therefore taken from `textureSize( shadowMap, 0 )`, the texture actually
 * bound: 4096 x 2048 with two cascades, square without.
 */

/** Above this `shadow.radius` the smooth tent gives way to the stock disc. */
export const TENT_MAX_RADIUS = 1.5;

/** Stash slots in `Matrix4.elements`. */
export const SHADOW_STASH = { scale: 3, offsetU: 7, offsetV: 11, mode: 15 } as const;

/** Mode value in element 15 when the stock five-tap filter is selected. */
export const STOCK_FILTER_MODE = 3;

/** Texels each cascade's viewport is inset from its tile edge (filter reach at radius 4). */
export const CASCADE_TILE_INSET_TEXELS = 6;

/**
 * Inner-cascade selection band, in tile-local units: the inner cascade is used
 * from `edge` inside its tile and fades from the outer over the next `blend`.
 * At a 2048 tile, 0.01 is 20 texels, clear of the inset and the filter reach.
 */
export const CASCADE_EDGE = { edge: 0.01, blend: 0.05, outerEdge: 0.004 } as const;

/**
 * Depth bias on the inner cascade relative to the outer. The constant bias is
 * a normalised depth, about 8 cm in world at the outer box's depth range, and
 * it is what detaches a shadow from its caster's foot (more so as the sun
 * drops). The inner cascade's texels are several times smaller, so its normal
 * offset already clears acne and it needs only part of the depth offset.
 */
export const INNER_DEPTH_BIAS_SCALE = 0.35;

/** Visibility remap of the tent: below `lo` is full shadow, above `hi` full sun. */
export const SHADOW_EDGE = { lo: 0.2, hi: 0.9 } as const;

/** Element 15 of the shadow matrix for a filter and an edge strength (0 to 1). */
export function encodeShadowMode(smoothFilter: boolean, edge: number): number {
  if (!smoothFilter) return STOCK_FILTER_MODE;
  const strength = Number.isFinite(edge) ? Math.min(1, Math.max(0, edge)) : 0;
  return 1 + 0.5 * strength;
}

const f = (value: number): string => value.toFixed(4);

const PARS_VERTEX_ANCHOR = 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];';
const PARS_VERTEX_ADDITION = /* glsl */ `
		varying vec3 shdInnerCoord;
		varying float shdShadowMode;
		varying float shdShadowEdge;
		mat4 shdStripStash( mat4 m ) {
			m[ 0 ][ 3 ] = 0.0;
			m[ 1 ][ 3 ] = 0.0;
			m[ 2 ][ 3 ] = 0.0;
			m[ 3 ][ 3 ] = 1.0;
			return m;
		}
		float shdOuterScale( mat4 m ) {
			return max( m[ 0 ][ 3 ], 1.0 );
		}`;

// three's build collapses blank lines in chunk source, so multi-line anchors
// match any whitespace run.
const VERTEX_DIRECTIONAL_STOCK =
  /shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias, 0 \);\s+vDirectionalShadowCoord\[ i \] = directionalShadowMatrix\[ i \] \* shadowWorldPosition;/g;
const VERTEX_DIRECTIONAL_PATCHED =
  'shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias * shdOuterScale( directionalShadowMatrix[ i ] ), 0 );\n\t\t\tvDirectionalShadowCoord[ i ] = shdStripStash( directionalShadowMatrix[ i ] ) * shadowWorldPosition;';
const VERTEX_DIRECTIONAL_LOOP_END =
  /#pragma unroll_loop_end\s+#endif\s+#if NUM_POINT_LIGHT_SHADOWS > 0/g;
const VERTEX_CASCADE = /* glsl */ `#pragma unroll_loop_end

		{
			mat4 shdMatrix = directionalShadowMatrix[ 0 ];
			vec4 shdStash = vec4( shdMatrix[ 0 ][ 3 ], shdMatrix[ 1 ][ 3 ], shdMatrix[ 2 ][ 3 ], shdMatrix[ 3 ][ 3 ] );${shadowNearShareText()}
			vec4 shdInner = shdStripStash( shdMatrix ) * ( worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ 0 ].shadowNormalBias${shadowNearShare()}, 0.0 ) );
			shdInnerCoord = vec3( shdInner.xy * shdStash.x + shdStash.yz, shdInner.z${shadowNearDepth('vertex', f(INNER_DEPTH_BIAS_SCALE))} );
			shdShadowMode = step( 0.5, shdStash.x ) + ( shdStash.w > 2.0 ? 2.0 : 0.0 );
			shdShadowEdge = fract( shdStash.w ) * 2.0;
		}

	#endif

	#if NUM_POINT_LIGHT_SHADOWS > 0`;

const PCF_FUNCTION_START = 'float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize,';
const PCF_FUNCTION_END = '#elif defined( SHADOWMAP_TYPE_VSM )';

// Fragment notes (kept out of the GLSL, which ships): `shdStockPCF` is three's
// own r186 kernel, the reference arm of `shdFilter`; `shdPCF` weights four
// hardware 2 x 2 comparisons into a smooth 3 x 3 texel tent. Only the sun's
// atlas is twice as wide as it is tall (a spot map is square); tile 0 (x 0 to
// 0.5) is the outer cascade, tile 1 the inner. In the vertex addition,
// `shdOuterScale` is the outer cascade's normal offset in units of the inner's.
const FRAGMENT_PCF = /* glsl */ `#if NUM_DIR_LIGHT_SHADOWS > 0
			varying vec3 shdInnerCoord;
			varying float shdShadowMode;
			varying float shdShadowEdge;
		#endif

		float shdStockPCF( sampler2DShadow shadowMap, vec2 uv, float z, vec2 shadowMapSize, float shadowRadius ) {
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 radius = shadowRadius * texelSize;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			return (
				texture( shadowMap, vec3( uv + vogelDiskSample( 0, 5, phi ) * radius, z ) ) +
				texture( shadowMap, vec3( uv + vogelDiskSample( 1, 5, phi ) * radius, z ) ) +
				texture( shadowMap, vec3( uv + vogelDiskSample( 2, 5, phi ) * radius, z ) ) +
				texture( shadowMap, vec3( uv + vogelDiskSample( 3, 5, phi ) * radius, z ) ) +
				texture( shadowMap, vec3( uv + vogelDiskSample( 4, 5, phi ) * radius, z ) )
			) * 0.2;
		}

		float shdPCF( sampler2DShadow shadowMap, vec2 uv, float z, vec2 shadowMapSize, float shadowRadius, bool stock ) {
			if ( stock || shadowRadius > ${f(TENT_MAX_RADIUS)} ) return shdStockPCF( shadowMap, uv, z, shadowMapSize, shadowRadius );
			vec2 inv = 1.0 / shadowMapSize;
			vec2 st = uv * shadowMapSize;
			vec2 base = floor( st + 0.5 );
			vec2 t = st + 0.5 - base;
			base = ( base - 0.5 ) * inv;
			vec2 w0 = 3.0 - 2.0 * t;
			vec2 w1 = 1.0 + 2.0 * t;
			vec2 o0 = ( ( 2.0 - t ) / w0 - 1.0 ) * inv;
			vec2 o1 = ( t / w1 + 1.0 ) * inv;
			return (
				w0.x * w0.y * texture( shadowMap, vec3( base + vec2( o0.x, o0.y ), z ) ) +
				w1.x * w0.y * texture( shadowMap, vec3( base + vec2( o1.x, o0.y ), z ) ) +
				w0.x * w1.y * texture( shadowMap, vec3( base + vec2( o0.x, o1.y ), z ) ) +
				w1.x * w1.y * texture( shadowMap, vec3( base + vec2( o1.x, o1.y ), z ) )
			) * ( 1.0 / 16.0 );
		}

		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			float shadow = 1.0;

			shadowCoord.xyz /= shadowCoord.w;
			shadowCoord.z += shadowBias;

			float shdMode = 0.0;
			float shdEdge = 0.0;
			vec3 shdInner = vec3( 0.0 );
			#if NUM_DIR_LIGHT_SHADOWS > 0
				shdMode = shdShadowMode;
				shdEdge = shdShadowEdge;
				shdInner = shdInnerCoord;
			#endif
			bool stock = shdMode > 1.5;
			vec2 shdMapSize = vec2( textureSize( shadowMap, 0 ) );
			bool atlas = mod( shdMode, 2.0 ) > 0.5 && shdMapSize.x > 1.5 * shdMapSize.y;

			if ( atlas ) {

				vec2 innerLocal = vec2( shdInner.x * 2.0 - 1.0, shdInner.y );
				vec2 innerEdge = min( innerLocal, 1.0 - innerLocal );
				float innerWeight = smoothstep( ${f(CASCADE_EDGE.edge)}, ${f(CASCADE_EDGE.edge + CASCADE_EDGE.blend)}, min( innerEdge.x, innerEdge.y ) ) * step( shdInner.z, 1.0 );
				float innerShadow = 1.0;
				if ( innerWeight > 0.0 ) {
					innerShadow = shdPCF( shadowMap, shdInner.xy, shdInner.z${shadowNearDepth('fragment', f(INNER_DEPTH_BIAS_SCALE))}, shdMapSize, shadowRadius, stock );
				}
				float outerShadow = 1.0;
				if ( innerWeight < 1.0 ) {
					vec2 outerLocal = vec2( shadowCoord.x * 2.0, shadowCoord.y );
					vec2 outerEdge = min( outerLocal, 1.0 - outerLocal );
					if ( min( outerEdge.x, outerEdge.y ) > ${f(CASCADE_EDGE.outerEdge)} && shadowCoord.z <= 1.0 ) {
						outerShadow = shdPCF( shadowMap, shadowCoord.xy, shadowCoord.z, shdMapSize, shadowRadius, stock );
					}
				}
				shadow = mix( outerShadow, innerShadow, innerWeight );

			} else {

				bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
				bool frustumTest = inFrustum && shadowCoord.z <= 1.0;

				if ( frustumTest ) {

					shadow = shdPCF( shadowMap, shadowCoord.xy, shadowCoord.z, shdMapSize, shadowRadius, stock );

				}

			}

			if ( ! stock ) shadow = mix( shadow, smoothstep( ${f(SHADOW_EDGE.lo)}, ${f(SHADOW_EDGE.hi)}, shadow ), shdEdge );

			return mix( 1.0, shadow, shadowIntensity );

		}

	`;

function replaceOnce(
  source: string,
  anchor: string | RegExp,
  replacement: string,
  label: string
): string {
  const count =
    typeof anchor === 'string'
      ? source.split(anchor).length - 1
      : (source.match(anchor) ?? []).length;
  if (count !== 1) {
    throw new Error(
      `Three shadow chunk changed (${label}); review src/shaders/sunShadowChunks.ts.`
    );
  }
  // A function replacement, so `$` in GLSL is never read as a pattern token.
  return source.replace(anchor, () => replacement);
}

export function patchShadowParsVertex(source: string): string {
  if (source.includes('shdStripStash')) return source;
  return replaceOnce(
    source,
    PARS_VERTEX_ANCHOR,
    `${PARS_VERTEX_ANCHOR}${PARS_VERTEX_ADDITION}`,
    'shadowmap_pars_vertex'
  );
}

export function patchShadowVertex(source: string): string {
  if (source.includes('shdInnerCoord')) return source;
  const patched = replaceOnce(
    source,
    VERTEX_DIRECTIONAL_STOCK,
    VERTEX_DIRECTIONAL_PATCHED,
    'shadowmap_vertex directional'
  );
  return replaceOnce(
    patched,
    VERTEX_DIRECTIONAL_LOOP_END,
    VERTEX_CASCADE,
    'shadowmap_vertex loop end'
  );
}

export function patchShadowParsFragment(source: string): string {
  if (source.includes('shdStockPCF')) return source;
  const start = source.indexOf(PCF_FUNCTION_START);
  const end = start < 0 ? -1 : source.indexOf(PCF_FUNCTION_END, start);
  if (start < 0 || end < 0 || source.indexOf(PCF_FUNCTION_START, start + 1) >= 0) {
    throw new Error(
      'Three shadow chunk changed (shadowmap_pars_fragment PCF); review src/shaders/sunShadowChunks.ts.'
    );
  }
  return `${source.slice(0, start)}${FRAGMENT_PCF}${source.slice(end)}`;
}

/**
 * Install before any shadow-receiving program compiles. Idempotent. `shade`
 * owns these three chunk keys (anchors.md).
 */
export function installSunShadowChunks(): void {
  THREE.ShaderChunk.shadowmap_pars_vertex = patchShadowParsVertex(
    THREE.ShaderChunk.shadowmap_pars_vertex
  );
  THREE.ShaderChunk.shadowmap_vertex = patchShadowVertex(THREE.ShaderChunk.shadowmap_vertex);
  THREE.ShaderChunk.shadowmap_pars_fragment = patchShadowParsFragment(
    THREE.ShaderChunk.shadowmap_pars_fragment
  );
}
