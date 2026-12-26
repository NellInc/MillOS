/**
 * THE HALL'S LIGHT IN AN EMERGENCY STOP (art entry B6, the lights).
 *
 * Two things happen to the light when the line is stopped. The work lights go
 * down a little, and stay down until the line is started again. And an amber
 * beacon turns on each bank of mills and on each packer, where whoever minds the
 * machine sees it: two opposed beams that go over the machine, its pipes and the
 * floor before it, and are gone a few metres on, as a lamp of that size would be.
 * (The first version lit the whole hall from four beacons on the gallery. Two
 * blind judges out of two saw orange light with no lamp to it.)
 *
 * The beams are painted light: arithmetic inside the light every surface already
 * takes, so its own colour and shape answer them. No light, shadow or pass is
 * added. A place is lit by the nearest beacon only, which is why each reach ends
 * by the middle between two of them. The machine's own body hides what is under it.
 *
 * `HALL_ALARM` is shared by every lit built-in material as `litAlarm`: x how strong
 * the beacons are, y the angle they have turned to, z how far the work lights
 * are down, w how much of the beams is spread evenly (reduced motion: nothing
 * turns, the lamps just burn). All zero in normal running. With the entry off
 * none of this is in any shader. Written by `HallAlarm.tsx`.
 */
import { MILL_BANK } from '../constants/millBank';
import { PROCESS_MACHINE_INSTALL_SCALE, SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';

export const HALL_ALARM = { x: 0, y: 0, z: 0, w: 0 };

/** One row of machines with a beacon each: `first` stands west, the next `pitch` metres on. */
interface BeaconRow {
  readonly first: readonly [number, number, number];
  readonly pitch: number;
  readonly count: number;
  /** Metres at which its light has gone. */
  readonly reach: number;
  /** The machine under it, as a box that hides the floor: middle z, half sizes, top. */
  readonly body: {
    readonly z: number;
    readonly halfX: number;
    readonly halfZ: number;
    readonly top: number;
  };
}

const { rollerMills, packers } = SITE_LAYOUT.machines;
const P = PROCESS_MACHINE_INSTALL_SCALE.packer;

/** From the mill's anchor: on an arm off the front of the east post under the duct. */
export const MILL_BEACON = { x: MILL_BANK.pitch / 2, y: 4.06, z: 0.74 } as const;
/** From the packer's anchor: on the casing's front corner, across from its status lights. */
export const PACKER_BEACON = { x: -1.25 * P, y: 3.24, z: 1.4 * P } as const;

const row = (
  machines: readonly { readonly position: readonly number[] }[],
  at: { readonly x: number; readonly y: number; readonly z: number },
  reach: number,
  body: { halfX: number; halfZ: number; top: number }
): BeaconRow => {
  const [x, , z] = machines[0].position;
  return {
    first: [x + at.x, at.y, z + at.z],
    pitch: machines[1].position[0] - x,
    count: machines.length,
    reach,
    body: { ...body, z },
  };
};

export const HALL_BEACONS = {
  mills: row(rollerMills, MILL_BEACON, 7.6, {
    halfX: MILL_BANK.plinth.length / 2,
    halfZ: MILL_BANK.casing.front,
    top: 2.1,
  }),
  packers: row(packers, PACKER_BEACON, 4.7, { halfX: 1.5, halfZ: 1.2, top: 2.6 }),
  /** The aisle under the gallery: south of it the mills' beacons, north of it the packers'. */
  between: 9,
  /** Radians one beacon starts ahead of its neighbour, so the hall never turns in step. */
  step: 1.9,
  /** Seconds for a whole turn. Two beams each: see `beamsPerSecond`. */
  period: 4.4,
  /** Sine of the angle off the beam at which it has gone, and at which it is full. */
  edge: 0.62,
  core: 0.1,
  /** Off the beam the amber lens still glows on what is next to it. */
  spill: 0.2,
  /** Metres over which the light falls to half. */
  near: 5,
  /** By day it has the sunlit floor to stand beside, at night a dimmer hall. */
  gain: { day: 8, night: 6.5 },
  colour: [1, 0.47, 0.07],
  /** What a face turned away still gets, off the dust and the floor. */
  wrap: 0.08,
} as const;

/** The share of the work lights that goes out in a stop, and in a drill or while the line waits. */
export const HALL_DIP = { stopped: 0.24, waiting: 0.12 } as const;

/** How often a beam passes a place: one beacon's two beams. Flashing starts to harm at 3. */
export const beamsPerSecond = () => 2 / HALL_BEACONS.period;

const rows = [HALL_BEACONS.mills, HALL_BEACONS.packers] as const;
export const BEACON_COUNT = rows.reduce((sum, { count }) => sum + count, 0);

/** Where beacon `i` hangs: the four mills' from the west, then the packers'. */
export function beaconAt(i: number): [number, number, number] {
  const mills = rows[0].count;
  const at = i < mills ? rows[0] : rows[1];
  const k = i < mills ? i : i - mills;
  return [at.first[0] + k * at.pitch, at.first[1], at.first[2]];
}

/** The way beacon `i`'s first beam points when the drums stand at `turn`. */
export const beaconAngle = (i: number, turn: number) => {
  const mills = rows[0].count;
  return turn + (i < mills ? i : i - mills) * HALL_BEACONS.step;
};

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** What each lamp gives all round instead of its beams for reduced motion. */
const EVEN = 0.5;

/** JS mirror of the shader: the share of the beacons' light that `p` gets on a face with normal `n`. */
export function alarmLightAt(
  p: readonly [number, number, number],
  n: readonly [number, number, number],
  turn: number,
  even = 0
): number {
  const { between, edge, core, spill, near, wrap } = HALL_BEACONS;
  const { first, pitch, count, reach, body } = p[2] > between ? rows[0] : rows[1];
  const k = Math.min(count - 1, Math.max(0, Math.floor((p[0] - first[0]) / pitch + 0.5)));
  const at = [first[0] + k * pitch, first[1], first[2]];
  const to = [at[0] - p[0], at[1] - p[1], at[2] - p[2]];
  const d2 = to[0] ** 2 + to[1] ** 2 + to[2] ** 2;
  const left = Math.max(1 - d2 / reach ** 2, 0);
  const a = turn + k * HALL_BEACONS.step;
  const off =
    Math.abs(to[0] * Math.sin(a) - to[2] * Math.cos(a)) / Math.max(Math.hypot(to[0], to[2]), 0.1);
  const beam = Math.max(1 - smooth(core, edge, off), spill) * (1 - even) + EVEN * even;
  const facing = Math.max(
    ((n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / Math.max(Math.sqrt(d2), 0.03)) * (1 - wrap) +
      wrap,
    0
  );
  let open = 1;
  if (p[1] < body.top) {
    const t = (at[1] - body.top) / (at[1] - p[1]);
    const anchor = at[0] - (p[2] > between ? MILL_BEACON.x : PACKER_BEACON.x);
    const x = Math.abs(at[0] - to[0] * t - anchor) - body.halfX;
    const z = Math.abs(at[2] - to[2] * t - body.z) - body.halfZ;
    open = smooth(-0.15, 0.1, Math.max(x, z));
  }
  return (beam * facing * left * left * open) / (1 + d2 / near ** 2);
}

const f = (value: number) => value.toFixed(4);
const B = HALL_BEACONS;
const pick = (of: (row: BeaconRow) => number[]) =>
  `mills ? vec${of(rows[0]).length}( ${of(rows[0]).map(f).join(', ')} ) : vec${of(rows[1]).length}( ${of(rows[1]).map(f).join(', ')} )`;
const on = artOn('B6lights');
/** The hall's light plan has worked out the place, the way and how far inside by then. */
const planned = artOn('B22') || artOn('B16');

/** Declarations: before the hall's light plan, which dims its own lamps by `litAlarm.z`. */
export const HALL_ALARM_PARS = on
  ? /* glsl */ `
uniform vec4 litAlarm;
// ART B6: the beacon on the nearest machine of the row, two beams, as a share of its full light.
float litBeacons( const in vec3 p, const in vec3 n ) {
  bool mills = p.z > ${f(B.between)};
  vec3 first = ${pick((r) => [...r.first])};
  // pitch, last, 1 / reach squared, from the lamp back to its machine's middle
  vec4 row = ${pick((r) => [r.pitch, r.count - 1, 1 / r.reach ** 2, r === rows[0] ? -MILL_BEACON.x : -PACKER_BEACON.x])};
  // the machine: middle z, half sizes, top
  vec4 body = ${pick(({ body }) => [body.z, body.halfX, body.halfZ, body.top])};
  float k = clamp( floor( ( p.x - first.x ) / row.x + 0.5 ), 0.0, row.y );
  vec3 at = first + vec3( k * row.x, 0.0, 0.0 );
  vec3 to = at - p;
  float d2 = dot( to, to );
  float left = max( 1.0 - d2 * row.z, 0.0 );
  float a = litAlarm.y + k * ${f(B.step)};
  float off = abs( to.x * sin( a ) - to.z * cos( a ) ) / max( length( to.xz ), 0.1 );
  float beam = mix( max( 1.0 - smoothstep( ${f(B.core)}, ${f(B.edge)}, off ), ${f(B.spill)} ), ${f(EVEN)}, litAlarm.w );
  beam *= max( dot( n, to ) / max( sqrt( d2 ), 0.03 ) * ${f(1 - B.wrap)} + ${f(B.wrap)}, 0.0 );
  // The machine hides the floor behind and beside it.
  if ( p.y < body.w ) {
    vec2 past = abs( at.xz - to.xz * ( ( at.y - body.w ) / to.y ) - vec2( at.x + row.w, body.x ) ) - body.yz;
    beam *= smoothstep( -0.15, 0.1, max( past.x, past.y ) );
  }
  return beam * left * left / ( 1.0 + d2 * ${f(1 / B.near ** 2)} );
}
`
  : '';

/** What is left of the hall's own lamps: a factor for the night plan. */
export const HALL_ALARM_DIM = on ? ` * ( 1.0 - ${f(HALL_DIP.stopped)} * litAlarm.z )` : '';

/** Last of the indirect light: the beams, on everything inside the hall. */
export const HALL_ALARM_END = on
  ? /* glsl */ `
#if defined( RE_IndirectDiffuse )
	if ( litAlarm.x > 0.0 ) {${
    planned
      ? ''
      : `
		vec3 litP = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
		vec3 litN = geometryNormal * mat3( viewMatrix );
		float litIn = litHallInside( geometryPosition, geometryNormal );`
  }
	#ifdef STANDARD
		vec3 litAmber = material.diffuseContribution;
	#else
		vec3 litAmber = diffuseColor.rgb;
	#endif
		litAmber *= vec3( ${B.colour.map((c) => f(c / Math.PI)).join(', ')} ) * ( litAlarm.x * litIn * litBeacons( litP, litN ) );
		// Pale things beside a beacon would burn out and outshine its lens.
		reflectedLight.directDiffuse += litAmber / ( 1.0 + 0.6 * litAmber.r * litAmber.r );
	}
#endif
`
  : '';
