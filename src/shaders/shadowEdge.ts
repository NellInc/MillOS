import { artOn } from '../runtime/artSwitches';

/**
 * STRAIGHT SHADOW EDGES UNDER EAVES AND LEDGES (E14).
 *
 * The edge of a shadow under a ledge came out as a row of teeth, from two causes.
 *
 * THE GRID. The map's rows lay square to the sun, so they crossed a level ledge
 * at a slant and its edge climbed them in steps. The rows are now slanted along
 * the walls' own level edges. The map's columns already stand upright on a wall,
 * so posts, corners and ledges all run with the grid and come out straight, at
 * any size of texel. The area of a texel does not change, nor does its cost.
 *
 * THE OFFSETS. Against a surface shading itself, a wall was moved 1.06 texels off
 * its face and a further 3 cm toward the sun before it was looked up. Near the
 * camera that ate most of the shadow of a window ledge, by another amount in every
 * texel. But three draws a caster by the faces turned AWAY from the sun, so a lit
 * face is not in the map at all; only the back of a thin plate, or of a ledge let
 * into a wall, lies near enough to scratch it, and the more so the flatter the sun
 * strikes. So in the near map of High and Ultra the offset follows the sun: a small
 * share where it strikes squarely, all of it where it grazes. A two-sided surface
 * (a leaf, an awning) is in the map itself and always keeps the whole of it; a
 * one-sided material with `shadowSide: FrontSide` says so with `inTheMap`.
 *
 * The far map, which is Medium's only one, keeps its offsets: with texels of 14 cm
 * anything less scratches the wall under every sign (seen 25 Dec on the petrol shop).
 */
export const SHADOW_EDGE_NEAR = {
  /**
   * Share of both offsets where the sun strikes a surface squarely. Less, and a ledge of
   * two centimetres (a notice board's cap) throws a shadow thinner than a texel, in dots.
   */
  share: 0.4,
  /** Cosine between sun and surface: whole offset up to the first, `share` from the second. */
  facing: [0.5, 0.7],
} as const;

/**
 * How far the map's rows are slanted (its y grows by this for each unit of x) to
 * run along the world's x or z, whichever faces the sun more squarely. `axisX`
 * and `axisY` are the light's own axes in the world. 0 while the entry is off.
 *
 * It changes over once in a morning and once in an afternoon, when the sun
 * stands diagonal to the walls, and dies away by itself as the sun goes down.
 */
export function shadowRowSlant(
  axisXx: number,
  axisXz: number,
  axisYx: number,
  axisYz: number
): number {
  if (!artOn('E14')) return 0;
  const alongX = Math.abs(axisXx) >= Math.abs(axisXz);
  const across = alongX ? axisXx : axisXz;
  if (!(Math.abs(across) > 1e-3)) return 0;
  return -(alongX ? axisYx : axisYz) / across;
}

/** Slants an orthographic projection's rows. After `updateProjectionMatrix`, which undoes it. */
export function slantShadowRows(
  camera: {
    projectionMatrix: { elements: number[] };
    projectionMatrixInverse: { copy(m: never): { invert(): unknown } };
  },
  slant: number
): void {
  if (slant === 0) return;
  camera.projectionMatrix.elements[1] = slant * camera.projectionMatrix.elements[5];
  camera.projectionMatrixInverse.copy(camera.projectionMatrix as never).invert();
}

const f = (value: number) => value.toFixed(3);

/** For a one-sided material that casts by the faces it shows: it keeps its whole offset. */
export function inTheMap(material: { defines?: Record<string, unknown> }): void {
  if (artOn('E14')) material.defines = { ...material.defines, SHD_IN_MAP: '' };
}

/** Declares `shdShare` in the vertex shader; no text at all while the entry is off. */
export const shadowNearShareText = () =>
  artOn('E14')
    ? `
			#if defined( DOUBLE_SIDED ) || defined( FLIP_SIDED ) || defined( SHD_IN_MAP )
				float shdShare = 1.0;
			#else
				float shdShare = mix( 1.0, ${f(SHADOW_EDGE_NEAR.share)}, smoothstep( ${SHADOW_EDGE_NEAR.facing.map(f).join(', ')}, abs( dot( shadowWorldNormal, normalize( vec3( shdMatrix[ 0 ][ 2 ], shdMatrix[ 1 ][ 2 ], shdMatrix[ 2 ][ 2 ] ) ) ) ) ) );
			#endif`
    : '';
export const shadowNearShare = () => (artOn('E14') ? ' * shdShare' : '');
/** The near map's depth offset: in the pixel as before, or in the corner with its share. */
export const shadowNearDepth = (where: 'vertex' | 'fragment', scale: string) => {
  if (where === 'fragment') return artOn('E14') ? '' : ` + shadowBias * ${scale}`;
  return artOn('E14') ? ` + directionalLightShadows[ 0 ].shadowBias * shdShare * ${scale}` : '';
};
