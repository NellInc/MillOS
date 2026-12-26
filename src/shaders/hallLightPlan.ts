/**
 * THE HALL'S LIGHT PLAN (art entries B22 by day, B16 by night).
 *
 * `interiorLighting.ts` lights the hall with two rows of lamps, the sun and the
 * sky, all of them the same everywhere under the roof. So the noon hall was an
 * even grey whose brightest part was the bare slab beside the glass, and at
 * night it was a dim box with black steel. This file says WHERE that light goes.
 *
 * B22, by day. The sun lights the hall twice: where it lands, and from there
 * again. The slab behind the front glass and the six patches under the roof
 * lanterns throw its light back at whatever faces them, so the mills' fronts,
 * their headers and signs stand in the light of the floor before them, strongest
 * next to it and gone in the storage behind. It follows the sun by the hour and
 * weakens with it under a grey sky. The rows lean a little to the machines, and the
 * shade beside the patches is deeper; the sun itself is left as it was. (The
 * first plan lifted the machines evenly and dimmed the sun on the slab: two
 * blind judges out of two saw machines lit "apart from the room".) The lamps'
 * colour is untouched (D-063: a warmer one turned the packing floor brown).
 *
 * B16, by night. Warm light stands on the wall columns and climbs the roof
 * steel in pools, one at each foot of the trusses, and the windows throw their
 * own shape on the yard: a lamp behind the wall, the glass, its iron and its
 * arched head, worked out for each point outside. The rows' own wash through the
 * walls, which had no shape, gives way to it. The bays come on one by one.
 *
 * No light, shadow or pass is added: it is all arithmetic inside the light a
 * surface already takes, so the surface's own colour multiplies it. How far the
 * evening has got is `litHallKey.y` (`HALL_FILL_UNDO.key.y`), which every lit
 * built-in material shares already: 0 by day, 1 from 18:30 to 5:30. A material
 * with uniforms of its own reads 0 and is left as it was.
 */
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artConst, artOn } from '../runtime/artSwitches';
import { HALL_ALARM_DIM } from './hallAlarmLight';

type Triple = readonly [number, number, number];
const { maxX, maxY, maxZ } = SITE_LAYOUT.factory.bounds;

/** A stretch of the hall that stands in the light: middle, half size, soft edge (metres). */
export interface LitPlace {
  readonly at: Triple;
  readonly half: Triple;
  readonly soft: number;
}

export const HALL_DAY_PLAN = {
  mills: { at: [-3, 2.4, 30.1], half: [26.4, 4.4, 2], soft: 6 },
  sifters: { at: [0, 11.4, 20], half: [18.6, 2.5, 3.6], soft: 1.9 },
  packers: { at: [0, 2.4, -11.6], half: [10.8, 4.4, 2.6], soft: 7 },
  packerGain: 1.1,
  /** The lamp rows' share at a machine and away from one. */
  bank: { lit: 1.2, quiet: 0.9 },
  /** Open sky and its sheen kept by the bare slab in the shade, so the sun patches stand out. */
  slabSky: 0.85,
  slabSheen: 0.6,
  /** The sunlit concrete: its colour, and how much more than one bounce comes back from it. */
  slab: [0.42, 0.385, 0.34],
  bounce: 1.5,
  /** Heights of the front glass, and the sunlit share of the slab behind the dock and beside it. */
  glass: { from: 1.18, to: 19.4, dock: 0.5, open: 0.8 },
  /**
   * A roof lantern's patch: middles (as SKYLIGHT_* in roofDaylight.ts), deck height, lit area,
   * and how much more it gives than its floor alone, for the bright shaft of air above it.
   */
  lantern: { x: 15, z: 26, y: 22.6, area: 62, gain: 2 },
  /** The sun's share on Low, which has no shadow map and so no sun patches to give it back. */
  unshadowed: 0.5,
  /** What the wall's glass passes of a low sun (held equal to GLAZING by the test). */
  glazing: { low: 0.4, lowAt: 0.12, fullAt: 0.55 },
} as const satisfies Record<string, unknown>;

export const HALL_NIGHT_PLAN = {
  /** Uplighters at the trusses' feet: every 20 m both ways, from ±10. */
  pitch: 20,
  uplightY: 15.6,
  /** Peak irradiance on the lining over an uplighter, and its colour. */
  uplight: 4.8,
  warm: [1, 0.64, 0.33],
  /** The same on the wall columns, brightest at this height. */
  columnY: 11,
  column: 4.2,
  /**
   * Seen from far off the haze over the fields takes most of it, so the steel is lit this much
   * more by the time the camera stands `far.to` metres outside the walls (the towpath is 114).
   */
  far: { gain: 3.9, from: 20, to: 80 },
  /**
   * The third row of fittings hangs over the mills (`FIXTURE_GRID_Z`) and lit nothing, so the
   * floor by the front glass stayed night blue: its height, its pools' pitch and its light.
   */
  row: { y: 17.5, z: 30, pitch: 14, gain: 2.6, warm: [1, 0.76, 0.5] },
  /** The windows' lamp: height, and how far it hangs behind the glass. */
  lampY: 17.5,
  lampBack: 20,
  /** The shapes fan out from the wall's middle by this length. */
  fan: 70,
  window: 9.5,
  windowWarm: [1, 0.62, 0.3],
  reach: 21,
  /** What the lit paving gives back to the things beside the wall. */
  yardBack: 0.4,
} as const;

/** The hall's glass as the windows' shapes need it; `hallLightPlan.test.ts` holds it to the walls. */
export const HALL_GLASS = {
  bay: 20,
  /** Half an arcade opening, its springing and its rise. */
  half: 9.2,
  spring: 6.31,
  rise: 2.35,
  upper: { from: 9.1, to: 19.4 },
  /** Foot of the glass over a glazed plinth and over a solid wall (B15). */
  foot: artOn('B15') ? { front: 1.18, solid: 4.36 } : { front: 1.18, solid: 1.18 },
  low: { half: 1.12, sill: 0.96, head: 2.6 },
  /** The folding dock doors' glazed heads (B14). */
  dockHead: { from: 4.9, to: 6.9, shipping: 14.65, receiving: 8.65 },
} as const;

/** The roof deck's top face, as `INDOOR_SKY` in `interiorLighting.ts` has it (held equal by the test). */
export const HALL_DECK = {
  top: maxY + 0.63,
  halfCentre: SITE_LAYOUT.factory.floor.width / 4,
  pitch: 0.05,
} as const;

/** Which bay comes on when, 0 (the back wall's) to 4 (the front's): first the front, last the middle. */
export function bayTurn(bay: number): number {
  return (3 * bay + 3) % 5;
}

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** JS mirror of `litBay`: how far on the bay at `z` is, when the evening has got to `level`. */
export function bayLevel(z: number, level: number): number {
  const bay = Math.min(4, Math.max(0, Math.floor((z + maxZ) / HALL_GLASS.bay)));
  const start = bayTurn(bay) * 0.18;
  return smooth(start, start + 0.26, level);
}

/** JS mirror of `litAt`: 1 at a mill, a sifter or a packer, 0 in the storage. */
export function stationLight(x: number, y: number, z: number): number {
  const p = [x, y, z];
  let most = 0;
  for (const place of [HALL_DAY_PLAN.mills, HALL_DAY_PLAN.sifters, HALL_DAY_PLAN.packers]) {
    let share = 1;
    for (let i = 0; i < 3; i++)
      share *= 1 - smooth(0, place.soft, Math.abs(p[i] - place.at[i]) - place.half[i]);
    most = Math.max(
      most,
      place === HALL_DAY_PLAN.packers ? share * HALL_DAY_PLAN.packerGain : share
    );
  }
  return most;
}

/** JS mirror of the ray in `litWindow`: height on the wall that lights a point `out` metres off it. */
export function windowHeightFor(out: number, y = 0): number {
  const { lampY, lampBack } = HALL_NIGHT_PLAN;
  return y + ((lampY - y) * out) / (lampBack + out);
}

const f = (value: number) => value.toFixed(4);
const v = (at: Triple) => `vec3( ${at.map(f).join(', ')} )`;
const place = ({ at, half, soft }: LitPlace) =>
  `litPlace( litP, ${v(at)}, ${v(half)}, ${f(soft)} )`;
const D = HALL_DAY_PLAN;
const N = HALL_NIGHT_PLAN;
const G = HALL_GLASS;

/**
 * With neither entry on, none of this is in any shader: a slip in it stays with whoever switched
 * it on, and nobody's finished shaders have to be compiled again when it changes.
 */
const planText = (text: string) => (artOn('B22') || artOn('B16') ? text : '');

/** Declarations: after `litHallInside`, before the lamp rows. */
export const HALL_PLAN_PARS = planText(/* glsl */ `
${artConst('uArtB22', 'B22')}
${artConst('uArtB16', 'B16')}
// Worked out once for a point, by litPlanAt, and read by every light after it. The lamp rows are
// called once for each point light, so nothing here may be worked out inside them.
vec3 litP = vec3( 0.0 );
vec3 litN = vec3( 0.0, 1.0, 0.0 );
float litIn = 0.0;
float litAt = 0.0;
float litRows = 1.0;
// The sun as the loop over the lights finds it: the way to it, and its light.
vec3 litSunRay = vec3( 0.0, 1.0, 0.0 );
vec3 litSunLight = vec3( 0.0 );
float litPlace( const in vec3 p, const in vec3 at, const in vec3 size, const in float soft ) {
  vec3 k = clamp( 1.0 - ( abs( p - at ) - size ) / soft, 0.0, 1.0 );
  k *= k * ( 3.0 - 2.0 * k );
  return k.x * k.y * k.z;
}
void litPlanAt( const in vec3 viewPosition, const in vec3 viewNormal ) {
  litP = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  litN = viewNormal * mat3( viewMatrix );
  vec2 o = abs( litP.xz ) - vec2( ${f(maxX)}, ${f(maxZ)} );
  float out1 = max( o.x, o.y );
  if ( out1 < 0.7 ) {
    // The gables stand on the wall line, where litHallInside forgets the roof between.
    float deck = ${f(HALL_DECK.top)} - ( abs( litP.x ) - ${f(HALL_DECK.halfCentre)} ) * ${f(Math.tan(HALL_DECK.pitch))};
    litIn = litHallInside( viewPosition, viewNormal ) * ( 1.0 - smoothstep( deck - 0.2, deck, litP.y ) );
  }
  if ( uArtB22 > 0.5 && out1 < 0.0 ) {
    // ART B22: 1 at a mill, a sifter or a packer, 0 in the storage. The rows light the machines
    // first; at night they are as they were.
    litAt = max( max( ${place(D.mills)}, ${place(D.sifters)} ), ${f(D.packerGain)} * ${place(D.packers)} );
    litRows = mix( mix( ${f(D.bank.quiet)}, ${f(D.bank.lit)}, litAt ), 1.0, litHallKey.y );
  }
  // ART B16: outside, the windows' own shapes take over from the rows' wash.
  if ( uArtB16 > 0.5 ) litRows *= 1.0 - 0.9 * litHallKey.y * clamp( out1 * 2.0 - 0.6, 0.0, 1.0 );
}
// ART B22: the sun's light off the floor, as irradiance.
vec3 litSunBack() {
  vec2 run = litSunRay.xz / max( litSunRay.y, 0.05 );
  float h = max( litP.y, 0.05 );
  // The slab behind the front glass, a strip along x: the vector irradiance of a strip is half
  // the difference of the directions to its edges, turned by a right angle.
  float deep = max( ${f(maxZ)} - ${f(D.glass.to)} * max( run.y, 0.0 ), ${f(-maxZ)} );
  float shallow = ${f(maxZ)} - ${f(D.glass.from)} * max( run.y, 0.0 );
  // A machine hides the part of the strip behind its own front.
  deep = mix( deep, max( deep, litP.z + 1.0 ), smoothstep( 0.0, 0.4, litN.z ) );
  shallow = mix( shallow, min( shallow, litP.z - 1.0 ), smoothstep( 0.0, 0.4, - litN.z ) );
  vec2 a = normalize( vec2( min( deep, shallow ) - litP.z, - h ) );
  vec2 b = normalize( vec2( shallow - litP.z, - h ) );
  vec2 strip = 0.5 * vec2( b.y - a.y, a.x - b.x );
  float back = ( max( dot( litN.zy, strip ), 0.0 ) + 0.35 * abs( litN.x ) * length( strip ) )
    * mix( ${f(D.glass.dock)}, ${f(D.glass.open)}, smoothstep( 14.0, 22.0, abs( litP.x ) ) )
    * mix( ${f(D.glazing.low)}, 1.0, smoothstep( ${f(D.glazing.lowAt)}, ${f(D.glazing.fullAt)}, litSunRay.y ) );
  // The nearest roof lantern's patch, a small lamp lying on the floor.
  run *= ${f(D.lantern.y)};
  vec2 seat = litP.xz + run;
  vec2 patchAt = vec2( seat.x > 0.0 ? ${f(D.lantern.x)} : ${f(-D.lantern.x)}, clamp( floor( seat.y / ${f(D.lantern.z)} + 0.5 ), -1.0, 1.0 ) * ${f(D.lantern.z)} ) - run;
  vec2 inHall = clamp( ( vec2( ${f(maxX)}, ${f(maxZ)} ) - abs( patchAt ) ) / 6.0 + 0.3, 0.0, 1.0 );
  vec3 to = vec3( patchAt.x - litP.x, - h, patchAt.y - litP.z );
  float d2 = dot( to, to );
  vec2 edge = 1.0 - smoothstep( vec2( 9.0, 8.0 ), vec2( 15.0, 13.0 ), abs( to.xz ) );
  back += ${f(D.lantern.area * D.lantern.gain)} * h * max( dot( litN, to ), 0.0 ) / ( d2 * ( 3.1416 * d2 + ${f(D.lantern.area)} ) )
    * edge.x * edge.y * inHall.x * inHall.y;
  return litSunLight * ${v(D.slab)} * ( ${f(D.bounce)} * max( litSunRay.y, 0.0 ) * back );
}
// ART B16: how far on the bay at z is. The front bay first, the middle one last.
float litBay( const in float z ) {
  float bay = clamp( floor( ( z + ${f(maxZ)} ) / ${f(G.bay)} ), 0.0, 4.0 );
  float start = mod( 3.0 * bay + 3.0, 5.0 ) * 0.18;
  return smoothstep( start, start + 0.26, litHallKey.y );
}
// Lamps at the trusses' feet: a pool on the lining over each, the steel between.
float litSteel() {
  vec2 cell = ( fract( litP.xz / ${f(N.pitch)} ) - 0.5 ) * ${f(N.pitch)};
  vec3 toLamp = vec3( - cell.x, ${f(N.uplightY)} - litP.y, - cell.y );
  float d2 = dot( toLamp, toLamp ) + 0.01;
  float facing = max( dot( litN, toLamp ) * inversesqrt( d2 ) * 0.8 + 0.2, 0.0 );
  float roof = facing * ${f(N.uplight * 48)} / ( d2 * 0.95 + 7.0 ) * clamp( - toLamp.y * 0.5, 0.0, 1.0 );
  // The columns stand every 20 m on the wall line; each has its own lamp.
  vec2 toWall = vec2( ${f(maxX)}, ${f(maxZ)} ) - abs( litP.xz );
  float along = toWall.x < toWall.y ? cell.y : cell.x;
  float up = ( litP.y - ${f(N.columnY)} ) / 4.6;
  // Not what faces the yard: the docks' brick fronts stand within reach of the wall line too.
  float away = toWall.x < toWall.y ? litN.x * sign( litP.x ) : litN.z * sign( litP.z );
  float column = clamp( ( 2.2 - min( toWall.x, toWall.y ) ) / 1.3, 0.0, 1.0 )
    * exp( - along * along * 0.5 - up * up ) * ( 1.0 - 0.6 * abs( litN.y ) ) * clamp( 1.0 - 2.0 * away, 0.0, 1.0 );
  vec2 off = abs( cameraPosition.xz ) - vec2( ${f(maxX)}, ${f(maxZ)} );
  float far1 = clamp( ( max( off.x, off.y ) - ${f(N.far.from)} ) / ${f(N.far.to - N.far.from)}, 0.0, 1.0 );
  return ( roof + ${f(N.column)} * column ) * ( 1.0 + ${f(N.far.gain - 1)} * far1 );
}
// The row of fittings over the mills: a pool on the floor under each.
float litOverMills() {
  vec2 to = vec2( ${f(N.row.z)} - litP.z, ${f(N.row.y)} - litP.y );
  float d2 = dot( to, to ) + 1.0;
  float down = max( to.y, 0.0 ) * inversesqrt( d2 );
  float pool = 1.0 + 0.3 * cos( litP.x * ${f((2 * Math.PI) / N.row.pitch)} ) * ( 1.0 - smoothstep( 28.0, 35.0, abs( litP.x ) ) );
  return max( dot( litN.zy, to ) * inversesqrt( d2 ), 0.0 ) * down * down * pool * ${f(N.row.y)} * inversesqrt( d2 );
}
// The light the nearest side's windows throw on a point outside: from a lamp behind the wall,
// through the glass where the ray crosses it.
float litWindow() {
  vec2 off = abs( litP.xz ) - vec2( ${f(maxX)}, ${f(maxZ)} );
  // Past a corner only the side the point is further from can reach it: the other shines past.
  bool end = off.y > off.x;
  float o = end ? off.y : off.x;
  float u = end ? litP.x : litP.z;
  float v = end ? litP.z : litP.x;
  vec3 ray = vec3( 0.0, ${f(N.lampY)} - litP.y, 0.0 );
  float inward = - sign( v ) * ( ${f(N.lampBack)} + o );
  if ( end ) ray.z = inward; else ray.x = inward;
  float cosine = dot( litN, ray ) * inversesqrt( dot( ray, ray ) );
  if ( cosine <= 0.0 ) return 0.0;
  bool solid = v < 0.0;
  float h = litP.y + ray.y * o / ( ${f(N.lampBack)} + o );
  float mid = abs( u ) / ( 1.0 + o / ${f(N.fan)} );
  // A row of lamps is a wide source: what it shows of the iron softens with distance.
  float blur = 0.04 + 0.036 * o;
  float sharp = 0.5 / blur;
  float d = abs( fract( mid / ${f(G.bay)} + ( end ? 0.0 : 0.5 ) ) - 0.5 ) * ${f(G.bay)};
  float foot = solid ? ${f(G.foot.solid)} : ${f(G.foot.front)};
  float head = ${f(G.spring)} + ${f(G.rise)} * sqrt( max( 1.0 - d * d / ${f(G.half ** 2)}, 0.0 ) );
  // Each opening is the least of its distances to the frame: the arcade's arch, and the glass above it.
  float open = min( ${f(G.half)} - d, max( min( h - foot, head - h ), min( h - ${f(G.upper.from)}, ${f(G.upper.to)} - h ) ) );
  float post = min( min( d, abs( d - 3.3 ) ), abs( d - 6.8 ) );
  float bar = abs( fract( ( h - foot ) / 1.6 + 0.5 ) - 0.5 ) * 1.6;
  float iron = max( 1.0 - max( post - 0.12, 0.0 ) / blur, 0.7 - max( bar - 0.05, 0.0 ) / blur );
  float dark = max( iron, 0.0 ) * 0.17 / ( 0.12 + blur * 0.5 );
  if ( end && mid < 20.0 ) {
    // Between the end bays stands the dock: only its doors' glazed heads let light out.
    open = ${artOn('B14') ? `min( ( solid ? ${f(G.dockHead.receiving)} : ${f(G.dockHead.shipping)} ) - mid, min( h - ${f(G.dockHead.from)}, ${f(G.dockHead.to)} - h ) )` : '-9.0'};
    dark = 0.2;
  }
  if ( solid ) {
    float at = end ? min( abs( mid - 12.35 ), min( min( abs( mid - 25.7 ), abs( mid - 30.0 ) ), abs( mid - 34.3 ) ) )
      : min( d, abs( d - 4.3 ) );
    open = max( open, min( ${f(G.low.half)} - at, min( h - ${f(G.low.sill)}, ${f(G.low.head)} - h ) ) );
  }
  // Past the hall's corner there is no wall to shine through. A row of lamps lets go of it slowly.
  float corner = clamp( ( ( end ? ${f(maxX - 0.6)} : ${f(maxZ - 0.6)} ) - mid ) / ( 0.3 + 0.3 * o ) + 0.5, 0.0, 1.0 );
  float reach = clamp( ( ${f(N.reach)} - o ) / ${f(N.reach * 0.5)}, 0.0, 1.0 );
  return clamp( open * sharp + 0.5, 0.0, 1.0 ) * ( 1.0 - min( dark, 0.85 ) ) * cosine * corner * reach / ( 1.0 + o * o / 121.0 );
}
vec3 litNightPlan() {
  float out1 = max( abs( litP.x ) - ${f(maxX)}, abs( litP.z ) - ${f(maxZ)} );
  if ( out1 < 0.7 ) return litIn > 0.0
    ? ( ${v(N.warm)} * litSteel() + ${v(N.row.warm)} * ( ${f(N.row.gain)} * litOverMills() ) ) * ( litIn * litBay( litP.z ) )${HALL_ALARM_DIM}
    : vec3( 0.0 );
  if ( out1 > ${f(N.reach)} || litP.y > 14.0 ) return vec3( 0.0 );
  return ${v(N.windowWarm)} * ( litBay( litP.z ) * ( ${f(N.window)} * litWindow() + ${f(N.yardBack)} * clamp( 1.0 - out1 / 9.0, 0.0, 1.0 ) ) )${HALL_ALARM_DIM};
}
`);

/** Before the first light. */
export const HALL_PLAN_BEGIN = planText(/* glsl */ `
if ( uArtB22 > 0.5 || uArtB16 > 0.5 ) litPlanAt( - vViewPosition, normal );
`);

/** Last line of `millosBankIncident`: where the two rows' light goes. */
export const HALL_PLAN_BANK = planText(/* glsl */ `
  if ( uArtB22 > 0.5 || uArtB16 > 0.5 ) incident.color *= litRows;`);

/** On each directional light, after the glazing gate: what `litSunBack` needs of the sun. */
export const HALL_PLAN_SUN = planText(/* glsl */ `
		if ( uArtB22 > 0.5 && litIn > 0.0 ) {
			litSunRay = directLight.direction * mat3( viewMatrix );
			litSunLight = directionalLight.color;
			#ifndef USE_SHADOWMAP
			litSunLight *= ${f(D.unshadowed)};
			#endif
		}`);

/** After everything else that shapes the indirect light. */
export const HALL_PLAN_END = planText(/* glsl */ `
#if defined( RE_IndirectDiffuse )
	if ( uArtB22 > 0.5 && litIn > 0.0 ) {
		float litDay = litIn * ( 1.0 - max( litHallNight, litHallKey.y ) );
		float litSlab = litDay * clamp( 1.0 - litAt, 0.0, 1.0 ) * clamp( litN.y * 3.0 - 2.0, 0.0, 1.0 ) * clamp( 1.4 - litP.y, 0.0, 1.0 );
	#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct ) && defined( USE_SHADOWMAP )
		// Only the shade: where the sun lands the floor keeps all it has. After the loop over the
		// lights directLight is still the sun, shadow and all.
		litSlab *= 1.0 - smoothstep( 0.03, 0.3, directLight.color.g / max( litSunLight.g, 1e-4 ) );
	#endif
		irradiance *= 1.0 - ${f(1 - D.slabSky)} * litSlab;
		iblIrradiance *= 1.0 - ${f(1 - D.slabSky)} * litSlab;
	#if defined( RE_IndirectSpecular )
		radiance *= 1.0 - ${f(1 - D.slabSheen)} * litSlab;
	#endif
	}
	// Both are light from somewhere, not fill: worldSurface greys the fill indoors (indoorBounce),
	// which took the warmth out of it. So they are added to the direct light.
	if ( ( uArtB22 > 0.5 && litIn > 0.0 ) || ( uArtB16 > 0.5 && litHallKey.y > 0.0 ) ) {
		#ifdef STANDARD
		vec3 litColour = material.diffuseContribution;
		#else
		vec3 litColour = diffuseColor.rgb;
		#endif
		vec3 litMore = vec3( 0.0 );
		if ( uArtB22 > 0.5 && litIn > 0.0 ) litMore += litSunBack() * ( litIn * ( 1.0 - litHallKey.y ) );
		if ( uArtB16 > 0.5 && litHallKey.y > 0.0 ) litMore += litNightPlan();
		reflectedLight.directDiffuse += litMore * BRDF_Lambert( litColour );
	}
#endif
`);
