/**
 * The sun's shade on Low, without a shadow map (art entry B13).
 *
 * Low draws no shadow pass, so outdoors nothing stood in the sun's way: trees, stalls and
 * houses rose from evenly lit ground. Low already surveys the world from above once for the
 * contact shade (`contactOcclusion.ts`). This takes that survey a second time with roofs and
 * crowns in it, and works out from it, over the plan, how high the shade reaches at every spot:
 *
 *   H( p ) = the greatest, over the way t towards the sun, of  top( p + t ) - t * tan( sun )
 *
 * A point lower than H stands in shade. Doubling finds it in a handful of passes: once H is
 * known for the first n texels of the way, one more look n texels further on makes it 2n. The
 * passes are plain quads, one a frame and only while the sun moves; the world is not drawn again.
 *
 * The answer goes into the two free channels of the contact map, which every lit material reads
 * already: B = 1 + the ground's shade, softened over about half a metre, and A = H. With B below
 * a half nothing has been written, as on every other tier, and the reader changes nothing.
 *
 * What stands counts as solid down to the ground: the plan holds one height a spot. So what
 * hangs high over open ground (the grain galleries, the dock's canopy, the hall's cornices) is
 * left out: as a solid wall it would darken the front it hangs on.
 *
 * THE HALL. Seen from outside it is one solid block. Its floor has a plan of its own, without the
 * roof and with only what stands on the floor, and there the sun comes in by the glass: the last
 * pass follows the ray from each spot of the floor to the wall or the roof and asks whether glass
 * is there. Indoors A holds that share. A thing over the floor finds its own ray where it would
 * have landed, so the light on a machine's side goes on across the floor beside it.
 *
 * A LOOK INSIDE cuts a silo open, and the plan has it whole: its inside would lie in the silo's
 * own shade. Where the way to the sun goes out by the cut, only what stands beyond the silo
 * counts. The henhouse and the windmill stay whole: they open to the north, and a shadow map
 * has hardly any sun in them either.
 */
import { ROOF_MASK_GLSL, roofPlane } from '../components/infrastructure/roofMask';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';
import { HALL_GLASS } from './hallLightPlan';

export const SUN_REACH = {
  /** Metres. The survey for the sun sees spires, silos and the hall's roof. */
  yMax: 75,
  /** Nothing casts from higher than this above the ground, so the way ends where it has sunk that far. */
  tallest: 42,
  /** Looks along the way at most: 2^10 texels is 220 m. */
  passes: 11,
  /** A receiver looks this far towards the sun, clear of the wall it lies against. Metres. */
  step: 0.35,
  /** And this far out of its own face. */
  out: 0.2,
  /** Or this far, if it is upright: a roof hangs over its own wall, and the plan has it solid. */
  wall: 0.9,
  /** Height over the ground a thing needs before its shade shows, and has all of it. */
  rise: [0.12, 0.4] as const,
  /** Depth below H over which a wall, a crown or a person passes into shade. */
  sink: [0.06, 0.5] as const,
  /**
   * A crown is no wall: the sun is lost leaf by leaf on the way in. The most its own leaves
   * take, and the metres of crown that take two thirds of that.
   */
  crown: [0.82, 1.5] as const,
  /** What stands higher than this in the hall is a deck, a pipe or a sifter, with light under it. */
  indoors: 7,
  /** A canopy with more room under it than this throws nothing. An awning or a porch does. */
  overhead: 4,
  /** Cornices and gutters stand this far out from the hall's walls, metres: the glass is under them. */
  eaves: 4,
  /** Radius of the soft edge on the ground, texels. */
  soft: 2.3,
  /** A silo's eaves, ladder and badge stand out no further than this from its wall, metres. */
  fittings: 0.8,
} as const;

/** The plan the contact map lies on (`CONTACT_BAKE`), handed in: that module reads this one. */
export interface ReachPlan {
  readonly originX: number;
  readonly originZ: number;
  readonly size: number;
  readonly resolution: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** One look along the way: the offset in texels, and what the ray has sunk by there. */
export interface ReachLook {
  x: number;
  z: number;
  drop: number;
}

/**
 * The looks for a sun in the (x, y, z) direction over texels of this size in metres, or none
 * when it is down or overhead. The first covers one texel; each later one doubles the way.
 */
export function reachLooks(
  x: number,
  y: number,
  z: number,
  texel: number,
  into: ReachLook[] = []
): ReachLook[] {
  into.length = 0;
  const run = Math.hypot(x, z);
  if (y <= 0.01 || run < 1e-3) return into;
  const sink = (y / run) * texel;
  for (let k = 0; k < SUN_REACH.passes; k++) {
    const way = k === 0 ? 1 : 2 ** (k - 1);
    if (k > 0 && way * sink > SUN_REACH.tallest) break;
    into.push({ x: Math.round((x / run) * way), z: Math.round((z / run) * way), drop: way * sink });
  }
  return into;
}

const f = (value: number) => (Number.isInteger(value) ? `${value}.0` : `${value}`);

// The receiver. `shdRoof` is the share of the sun `millosRoofOcclusion` leaves indoors, taken
// already: where the sun comes in by the glass, the reader gives back the rest.
const { bounds } = SITE_LAYOUT.factory;
const reader = (plan: ReachPlan) => /* glsl */ `
#ifndef USE_SHADOWMAP
#define SHD_SUN_REACH
// One read of the map and no way out before the end: each branch round a texture costs the
// compiler dear, and this stands in every lit shader of the game.
float shdSunReach( vec3 viewPosition, vec3 viewNormal, vec3 viewSun, float shdRoof ) {
	vec3 shdSun = viewSun * mat3( viewMatrix );
	float shdRun = max( length( shdSun.xz ), 1e-3 );
	vec3 shdAt = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
	vec3 shdFace = viewNormal * mat3( viewMatrix );
	vec2 shdHall = vec2( ${f(bounds.maxX)}, ${f(bounds.maxZ)} );
	vec2 shdFar = abs( shdAt.xz );
	float shdInside = step( max( shdFar.x - shdHall.x, shdFar.y - shdHall.y ), 0.0 ) * step( shdAt.y, ${f(bounds.maxY - 0.4)} );
	// The outer face of a wall, a door or a window set back in the opening: the sun is on it,
	// and what could keep it off stands outside.
	float shdOuter = shdInside * step( 0.5, dot( shdFace.xz * sign( shdAt.xz ), step( shdHall - 2.0, shdFar ) ) );
	shdInside -= shdOuter;
	shdAt.xz += shdOuter * sign( shdFace.xz ) * step( vec2( 0.5 ), abs( shdFace.xz ) ) * 2.2;
	vec2 shdOff = shdSun.xz * ( ${f(SUN_REACH.step)} / shdRun ) + shdFace.xz * mix( ${f(SUN_REACH.wall)}, ${f(SUN_REACH.out)}, smoothstep( 0.3, 0.7, abs( shdFace.y ) ) );
	// Indoors, the spot of the floor where the ray would have landed.
	shdOff = mix( shdOff, - shdSun.xz * ( max( shdAt.y, 0.0 ) / max( shdSun.y, 0.05 ) ), shdInside );
	vec2 shdSpot = shdAt.xz + shdOff;
	vec2 shdUv = ( shdSpot - vec2( ${f(plan.originX)}, ${f(plan.originZ)} ) ) / ${f(plan.size)};
	vec4 shdMap = textureLod( shdContactMap, shdUv, 0.0 );
	// Indoors: the share of the sun the glass lets through, given back over what the roof took.
	float shdOnFloor = smoothstep( 0.6, 0.8, shdFace.y ) * ( 1.0 - smoothstep( 0.25, 0.45, shdAt.y ) );
	float shdOpen = clamp( mix( shdMap.a, 2.0 - shdMap.b, shdOnFloor ), 0.0, 1.0 );
	vec2 shdPast = step( shdHall - 0.3, abs( shdSpot ) );
	float shdIndoors = mix( mix( shdRoof, 1.0, shdOpen ) / shdRoof, 1.0, max( shdPast.x, shdPast.y ) );
	// Outdoors: below the height the shade reaches there, or on the ground itself.
	float shdUnder = shdMap.a - shdAt.y - dot( shdOff, shdSun.xz ) * shdSun.y / ( shdRun * shdRun );
	#ifdef SHD_IN_CROWN
	float shdShade = ${f(SUN_REACH.crown[0])} * ( 1.0 - exp( - max( shdUnder, 0.0 ) / ${f(SUN_REACH.crown[1])} ) );
	#else
	float shdShade = smoothstep( ${f(SUN_REACH.sink[0])}, ${f(SUN_REACH.sink[1])}, shdUnder );
	#endif
	float shdGround = smoothstep( 0.6, 0.8, shdFace.y ) * ( 1.0 - smoothstep( 0.25, 0.45, abs( shdAt.y - shdMap.g ) ) );
	shdShade = mix( shdShade, clamp( shdMap.b - 1.0, 0.0, 1.0 ), shdGround );
	vec2 shdRim = min( shdUv, 1.0 - shdUv );
	float shdOutdoors = mix( 1.0, 1.0 / shdRoof, shdOuter ) * ( 1.0 - shdShade * smoothstep( 0.0, 0.02, min( shdRim.x, shdRim.y ) ) );
	return mix( 1.0, mix( shdOutdoors, shdIndoors, shdInside ), step( 0.5, shdMap.b ) * step( 1e-4, shdSun.y ) );
}
#endif
`;

/** Said by a tree's own shader, before the reader: see `SUN_REACH.crown`. */
export const IN_CROWN = '#define SHD_IN_CROWN';

// ART B13: the two tests go when B13 is on for good.
export const SUN_REACH_ON = artOn('B13');
/** Declared beside the contact shade's own reader, inside its guard. */
export const sunReachPars = (plan: ReachPlan): string =>
  SUN_REACH_ON ? reader(plan).replace(/^\s*\/\/.*\n/gm, '') : '';
/** In the sun's own light, where no shadow map is read. */
const ROOF_ALONE = 'directLight.color *= millosRoofOcclusion( geometryPosition );';
export const SUN_ROOF_TERM = SUN_REACH_ON
  ? `
		#ifdef SHD_SUN_REACH
		{
			float shdRoof = millosRoofOcclusion( geometryPosition );
			directLight.color *= shdRoof * shdSunReach( geometryPosition, nonPerturbedNormal, directLight.direction, shdRoof );
		}
		#else
		${ROOF_ALONE}
		#endif`
  : ROOF_ALONE;

// ---------------------------------------------------------------------------
// The passes.

/**
 * The tops, seen from above. With `SHD_LEAVES` it draws the valley's trees: their sheet cuts
 * the sprays out, and a spray that has fallen by now (`leafSeason.ts`) is left out.
 */
export const surveyVertex = (plan: ReachPlan) => /* glsl */ `
#include <common>
#include <batching_pars_vertex>
varying float vTop;
#ifdef SHD_LEAVES
attribute float leafSeed;
uniform float leavesLeft;
varying vec2 vLeaf;
#endif
void main() {
	#include <batching_vertex>
	vec4 at = vec4( position, 1.0 );
	#ifdef USE_BATCHING
		at = batchingMatrix * at;
	#endif
	#ifdef USE_INSTANCING
		at = instanceMatrix * at;
	#endif
	at = modelMatrix * at;
	vTop = at.y;
	vec2 plan = ( at.xz - vec2( ${f(plan.originX)}, ${f(plan.originZ)} ) ) / ${f(plan.size)};
	float up = ( at.y - ${f(plan.yMin)} ) / ${f(SUN_REACH.yMax - plan.yMin)};
	gl_Position = vec4( plan * 2.0 - 1.0, 1.0 - 2.0 * up, 1.0 );
	#ifdef SHD_LEAVES
		vLeaf = uv;
		if ( leafSeed >= leavesLeft ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
	#endif
}
`;

export const SURVEY_FRAGMENT = /* glsl */ `
varying float vTop;
#ifdef SHD_LEAVES
uniform sampler2D leafSheet;
varying vec2 vLeaf;
#endif
void main() {
	#ifdef SHD_LEAVES
		if ( texture2D( leafSheet, vLeaf ).a < 0.4 ) discard;
	#endif
	#ifdef SHD_LEAVES
		gl_FragColor = vec4( vTop, 2.0, 0.0, 1.0 );
	#else
		gl_FragColor = vec4( vTop, 1.0, 0.0, 1.0 );
	#endif
}
`;

const SILOS = SITE_LAYOUT.machines.silos
  .map(
    ({ position: [x, , z] }) =>
      `distance( at, vec2( ${f(x)}, ${f(z)} ) ) < ${f(SITE_LAYOUT.machineDimensions.silo[0] / 2)}`
  )
  .join(' || ');
const IN_HALL = (margin: number) =>
  `abs( at.x ) < ${f(bounds.maxX + margin)} && abs( at.y ) < ${f(bounds.maxZ + margin)}`;

/**
 * R = the top of what stands there, the hall as one solid block; G = the ground; B = the same
 * for the hall's own floor, where the roof is away and only what stands on the floor counts.
 */
export const columnFragment = (plan: ReachPlan) => /* glsl */ `
uniform sampler2D tops;
uniform sampler2D under;
uniform sampler2D undersides;
uniform sampler2D ground;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	vec2 top = texelFetch( tops, p, 0 ).rg;
	float floorY = texelFetch( ground, p, 0 ).r;
	float y = top.g < 0.5 ? floorY : top.r;
	vec2 at = vec2( ${f(plan.originX)}, ${f(plan.originZ)} ) + gl_FragCoord.xy * ${f(plan.size / plan.resolution)};
	vec2 low = texelFetch( under, p, 0 ).rg;
	// 2 is a tree, whose crown the two other surveys do not know.
	if ( top.g < 1.5 ) {
		vec2 lift = texelFetch( undersides, p, 0 ).rg;
		if ( top.r < ${f(plan.yMax)} ) {
			if ( lift.g > 0.5 && lift.r - floorY > ${f(SUN_REACH.overhead)} ) y = floorY;
		} else if ( low.g > 0.5 && low.r - floorY < 1.0 && ! ( ${SILOS} ) ) y = floorY;
		if ( ${IN_HALL(SUN_REACH.eaves)} && y - floorY > ${f(SUN_REACH.indoors)} ) y = floorY;
	}
	float inside = y;
	if ( ${IN_HALL(0)} ) {
		inside = low.g > 0.5 && low.r < ${f(SUN_REACH.indoors)} ? low.r : 0.0;
		y = max( y, ${f(bounds.maxY)} );
	}
	gl_FragColor = vec4( y, floorY, inside, 1.0 );
}
`;

/** One look along the way. The first reads the tops, one texel on: a spot never shades itself. */
export const reachFragment = (plan: ReachPlan) => /* glsl */ `
uniform sampler2D reach;
uniform ivec2 look;
uniform float drop;
uniform bool first;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	ivec2 q = p + look;
	bool inside = all( greaterThanEqual( q, ivec2( 0 ) ) ) && all( lessThan( q, ivec2( ${plan.resolution} ) ) );
	vec2 there = vec2( -1000.0 );
	if ( inside ) {
		vec4 at = texelFetch( reach, q, 0 );
		there = ( first ? at.rb : at.rg ) - drop;
	}
	if ( ! first ) there = max( there, texelFetch( reach, p, 0 ).rg );
	gl_FragColor = vec4( there, 0.0, 1.0 );
}
`;

/**
 * The share of the sun that comes through the hall's shell to a spot on its floor: the lanterns
 * in the roof, or the arcade and the arched windows over it (`HALL_GLASS`), less their ironwork.
 * The bays, the panes and the closed dock bay are those of `millosGlassGrid`.
 */
const HALL_LIGHT = /* glsl */ `
${ROOF_MASK_GLSL}
float hallGlass( vec2 at ) {
	if ( sun.y <= 0.01 ) return 0.0;
	vec2 up = at + sun.xz * ( ${f(roofPlane)} / sun.y );
	float open = abs( up.x ) < ${f(bounds.maxX)} && abs( up.y ) < ${f(bounds.maxZ)} ? millRoofMask( up, 0.2 ) : 0.0;
	vec2 travel = ( vec2( ${f(bounds.maxX)}, ${f(bounds.maxZ)} ) - sign( sun.xz ) * at ) / max( abs( sun.xz ), vec2( 0.001 ) );
	bool side = travel.x < travel.y;
	float path = min( travel.x, travel.y );
	vec3 hit = vec3( at.x, 0.0, at.y ) + sun * path;
	if ( hit.y > 20.2 ) return open;
	float blur = 0.04 + 0.0046 * path;
	bool dock = ! side && abs( hit.x ) < 15.0;
	// Metres from the middle of its bay. Over the dock one arch takes the width of the doors.
	float bay = dock ? abs( hit.x ) : abs( fract( ( side ? hit.z : hit.x + 10.0 ) * 0.05 + 0.5 ) - 0.5 ) * 20.0;
	float foot = ( side ? hit.x : hit.z ) < 0.0 ? ${f(HALL_GLASS.foot.solid)} : ${f(HALL_GLASS.foot.front)};
	float round_ = sqrt( max( 1.0 - bay * bay / ${f(HALL_GLASS.half ** 2)}, 0.0 ) );
	float arcade = min( ${f(HALL_GLASS.half)} - bay, min( hit.y - foot, ${f(HALL_GLASS.spring)} + ${f(HALL_GLASS.rise)} * round_ - hit.y ) );
	float upper = min( 9.55 - bay, min( hit.y - ${f(HALL_GLASS.upper.from)}, 16.6 + 3.4 * round_ - hit.y ) );
	float fan = min( hit.y - 14.25, 14.25 + 6.0 * sqrt( max( 1.0 - bay * bay / 210.0, 0.0 ) ) - hit.y );
	float pane = dock ? fan : max( arcade, upper );
	vec2 span = vec2( 9.4 / 3.0, dock ? 2.975 : 3.87 );
	vec2 bar = abs( fract( ( vec2( bay, hit.y ) - vec2( 0.15, dock ? 14.25 : foot ) ) / span + 0.5 ) - 0.5 ) * span;
	// Transom and mullion with their flanges, 12 cm either side, over a texel of 21.
	float bars = 1.0 - smoothstep( 0.07, 0.17 + blur, min( bar.x, bar.y ) );
	return max( open, smoothstep( - blur, blur, pane ) * ( 1.0 - 0.78 * bars ) );
}`;

/**
 * Softens the ground's shade and writes B and A of the contact map. A texel is averaged only
 * with those whose ground lies level with its own, so a roof lends nothing to the pavement.
 * The reader looks a step towards the sun; the disc is moved back by as much.
 *
 * `opened`: x, z and radius of the silo a look inside has cut open, or radius 0. Its cut faces +x.
 */
export const reachWriteFragment = (plan: ReachPlan) => /* glsl */ `
uniform sampler2D columns;
uniform sampler2D reach;
uniform vec2 back;
uniform vec3 sun;
uniform float strength;
uniform float hallSun;
uniform vec3 opened;
${HALL_LIGHT}
/** The hall's floor: B as outside, with what the glass lets through; A = the glass alone. */
vec4 floorIndoors( vec2 at ) {
	float open = hallGlass( at ) * hallSun;
	float sum = 0.0;
	for ( int i = 0; i < 16; i ++ ) {
		float r = sqrt( ( float( i ) + 0.5 ) / 16.0 ) * ${f(SUN_REACH.soft)};
		float a = float( i ) * 2.39996;
		ivec2 q = clamp( ivec2( gl_FragCoord.xy + r * vec2( cos( a ), sin( a ) ) ), ivec2( 0 ), ivec2( ${plan.resolution - 1} ) );
		sum += smoothstep( ${f(SUN_REACH.rise[0])}, ${f(SUN_REACH.rise[1])}, texelFetch( reach, q, 0 ).g );
	}
	return vec4( 0.0, 0.0, 2.0 - open * ( 1.0 - sum / 16.0 ), open );
}
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	vec2 at = vec2( ${f(plan.originX)}, ${f(plan.originZ)} ) + gl_FragCoord.xy * ${f(plan.size / plan.resolution)};
	if ( ${IN_HALL(0)} ) {
		gl_FragColor = strength > 0.0 ? floorIndoors( at ) : vec4( 0.0 );
		return;
	}
	float level = texelFetch( columns, p, 0 ).g;
	float sum = 0.0;
	float all_ = 0.0;
	for ( int i = 0; i < 16; i ++ ) {
		float r = sqrt( ( float( i ) + 0.5 ) / 16.0 ) * ${f(SUN_REACH.soft)};
		float a = float( i ) * 2.39996;
		ivec2 q = ivec2( gl_FragCoord.xy + back + r * vec2( cos( a ), sin( a ) ) );
		q = clamp( q, ivec2( 0 ), ivec2( ${plan.resolution - 1} ) );
		float here = texelFetch( columns, q, 0 ).g;
		float w = abs( here - level ) < 0.5 ? 1.0 : 0.001;
		sum += w * smoothstep( ${f(SUN_REACH.rise[0])}, ${f(SUN_REACH.rise[1])}, texelFetch( reach, q, 0 ).r - here );
		all_ += w;
	}
	float shade = sum / all_;
	float high = texelFetch( reach, p, 0 ).r;
	vec2 off = at - opened.xy;
	if ( opened.z > 0.0 && length( off ) < opened.z + step( 0.0, off.x ) * ${f(SUN_REACH.fittings)} ) {
		float run = length( sun.xz );
		vec2 way = sun.xz / run;
		float mid = dot( off, way );
		float past = opened.z + ${f(SUN_REACH.fittings)};
		// Metres along the way to where it is clear of the silo.
		float clear_ = sqrt( past * past - dot( off, off ) + mid * mid ) - mid;
		if ( off.x + way.x * clear_ > 0.0 ) {
			ivec2 q = ivec2( gl_FragCoord.xy + way * ( clear_ / ${f(plan.size / plan.resolution)} ) );
			high = texelFetch( reach, q, 0 ).r - clear_ * sun.y / run;
			shade = smoothstep( ${f(SUN_REACH.rise[0])}, ${f(SUN_REACH.rise[1])}, high - level );
		}
	}
	gl_FragColor = strength > 0.0 ? vec4( 0.0, 0.0, 1.0 + strength * shade, high ) : vec4( 0.0 );
}
`;
