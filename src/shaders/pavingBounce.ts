import { artOn } from '../runtime/artSwitches';
import { SITE_LAYOUT } from '../constants/siteLayout';

/**
 * WHAT BRIGHT PAVING THROWS ON THE SHADED WALLS BESIDE IT (E13).
 *
 * All the light in the shade comes from one sky-and-ground light, whose ground
 * is the whole valley's: mostly grass. In the village square the ground a wall
 * looks at is pale stone in full sun, so its shaded side is lit warm from below
 * and the cream of the town hall stays cream. This adds that light, in the
 * shade only, from the sun that is really shining on the stones: nothing by
 * night, nothing under cloud, nothing indoors and nothing away from the paving.
 *
 * It is a few sums on a pixel in the village and one comparison anywhere else.
 * There is no light, no draw, no texture and no uniform.
 */
export const PAVING_BOUNCE = {
  /** The village's streets and square, in the village's own frame. */
  half: [16, 60],
  /** How far in front of a wall the paving is looked for, and how softly its edge ends. */
  ahead: 3,
  soft: 3,
  /** Share of the sun on the ground that comes back to a face looking straight down. */
  strength: 0.3,
  /** The stones' own colour, brightest channel 1. */
  tint: [1, 0.95, 0.88],
  /** Height at which half of it is left. */
  fade: 9,
  /** A face takes all of it turned from the sun and none once turned this far toward it (cosine). */
  shade: 0.3,
  /** Strength of the key (green) from which it counts as the sun. */
  sun: [0.7, 1.8],
} as const;

const B = PAVING_BOUNCE;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const [cx, , cz] = SITE_LAYOUT.landmarks.village.position;

/** Share of the ground's light that reaches a point with this normal, for tests: the sum in the shader. */
export function pavingShare(
  x: number,
  y: number,
  z: number,
  normal: readonly [number, number, number],
  sun: readonly [number, number, number]
): number {
  const inX = B.half[0] - Math.abs(x + normal[0] * B.ahead - cx);
  const inZ = B.half[1] - Math.abs(z + normal[2] * B.ahead - cz);
  const near = smooth(-B.soft, B.soft, Math.min(inX, inZ));
  const facing = normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2];
  const up = Math.max(y, 0) / B.fade;
  return (
    (near * (0.5 - 0.5 * normal[1]) * (1 - smooth(0, B.shade, facing)) * Math.max(sun[1], 0)) /
    (1 + up * up)
  );
}

const f = (value: number) => value.toFixed(3);

/** Goes before the indoor share of the sky's light, so a room takes none of it. */
export const pavingBounceText = () =>
  artOn('E13')
    ? /* glsl */ `
#if defined( RE_IndirectDiffuse ) && NUM_DIR_LIGHTS > 0
	{
		vec3 pavAt = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) - vec3( ${f(cx)}, 0.0, ${f(cz)} );
		vec2 pavIn = vec2( ${f(B.half[0] + B.ahead + B.soft)}, ${f(B.half[1] + B.ahead + B.soft)} ) - abs( pavAt.xz );
		if ( min( pavIn.x, pavIn.y ) > 0.0 ) {
			vec3 pavN = geometryNormal * mat3( viewMatrix );
			vec2 pavEdge = vec2( ${f(B.half[0])}, ${f(B.half[1])} ) - abs( pavAt.xz + pavN.xz * ${f(B.ahead)} );
			float pavUp = max( pavAt.y, 0.0 ) * ${f(1 / B.fade)};
			float pavShare = smoothstep( -${f(B.soft)}, ${f(B.soft)}, min( pavEdge.x, pavEdge.y ) )
				* ( 0.5 - 0.5 * pavN.y ) / ( 1.0 + pavUp * pavUp )
				* ( 1.0 - smoothstep( 0.0, ${f(B.shade)}, dot( geometryNormal, directionalLights[ 0 ].direction ) ) )
				* max( dot( directionalLights[ 0 ].direction, viewMatrix[ 1 ].xyz ), 0.0 )
				* smoothstep( ${f(B.sun[0])}, ${f(B.sun[1])}, directionalLights[ 0 ].color.g );
			irradiance += directionalLights[ 0 ].color * vec3( ${B.tint.map((c) => f(c * B.strength)).join(', ')} ) * pavShare;
		}
	}
#endif
`
    : '';
