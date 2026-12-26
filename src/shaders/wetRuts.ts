/**
 * WHERE WHEELS HAVE PRESSED THE TARMAC DOWN (endGround), for the water that lies on it.
 *
 * Tarmac sinks under the wheels that always run on the same lines, so in rain a road wears
 * long broken strips of water where they go, and the crown between them drains. The lines
 * are the lorries' own: down the valley road's two lanes, round the turning circle, back to
 * the dock, and into the three trailer bays of the drop yard. World metres; the receiving
 * yard is the shipping one turned half round. `truckbay/endGround.switchedOn.test.ts` lays them
 * under the drawn tracks.
 *
 * Numbers only: it reaches the first file through `wetGround.ts`.
 */
export const WET_RUTS = {
  /** Half the distance between a lorry's wheels, tyre middle to tyre middle. */
  wheel: 1.2,
  /** Half the width of the hollow, metres: all of it to the first, none beyond the second. */
  half: [0.07, 0.34],
  /** How much lower the hollow lies, in the field's units (`wetPools`). */
  deep: 0.16,
  /** How much better the lanes hold water at all: they are old and have settled. */
  level: 0.035,
  /** The straight way back to the dock. */
  back: { from: 60, to: 112, reach: 2.4 },
  /** The turning circle: the lorry's own middle line, the half south of its centre. */
  turn: { x: 9.2, z: 88, radius: 12.4 },
  /** The valley road's middle, and its lanes' distance from it. */
  road: { x: 20, lane: 2.5, from: 108 },
  /** The drop yard: its bays' first middle and their pitch. */
  bays: { x: -84, pitch: 6, count: 3, from: 20, to: 58 },
} as const;

const R = WET_RUTS;
const f = (value: number): string => value.toFixed(3);
const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How far a place lies in a rut, 0 to 1: `millosWetRut`, line for line. */
export function wetRut(worldX: number, worldZ: number): number {
  const [x, z] = worldZ < 0 ? [-worldX, -worldZ] : [worldX, worldZ];
  let d = 9;
  if (z > R.back.from && z < R.back.to && Math.abs(x) < R.back.reach) d = Math.abs(x);
  if (z < R.turn.z)
    d = Math.min(d, Math.abs(Math.hypot(x - R.turn.x, z - R.turn.z) - R.turn.radius));
  if (z > R.road.from) d = Math.min(d, Math.abs(Math.abs(x - R.road.x) - R.road.lane));
  const { bays } = R;
  const pastBays = bays.x + (bays.count - 0.5) * bays.pitch;
  if (worldZ > bays.from && worldZ < bays.to && x < pastBays)
    d = Math.min(d, Math.abs(x - bays.x - bays.pitch * Math.round((x - bays.x) / bays.pitch)));
  return 1 - smooth(R.half[0], R.half[1], Math.abs(d - R.wheel));
}

export const WET_RUTS_GLSL = /* glsl */ `
float millosWetRut( vec2 at ) {
  vec2 p = at.y < 0.0 ? -at : at;
  float d = 9.0;
  if ( p.y > ${f(R.back.from)} && p.y < ${f(R.back.to)} && abs( p.x ) < ${f(R.back.reach)} ) d = abs( p.x );
  if ( p.y < ${f(R.turn.z)} ) d = min( d, abs( length( p - vec2( ${f(R.turn.x)}, ${f(R.turn.z)} ) ) - ${f(R.turn.radius)} ) );
  if ( p.y > ${f(R.road.from)} ) d = min( d, abs( abs( p.x - ${f(R.road.x)} ) - ${f(R.road.lane)} ) );
  if ( at.y > ${f(R.bays.from)} && at.y < ${f(R.bays.to)} && p.x < ${f(R.bays.x + (R.bays.count - 0.5) * R.bays.pitch)} )
    d = min( d, abs( p.x - ${f(R.bays.x)} - ${f(R.bays.pitch)} * floor( ( p.x - ${f(R.bays.x)} ) / ${f(R.bays.pitch)} + 0.5 ) ) );
  return 1.0 - smoothstep( ${f(R.half[0])}, ${f(R.half[1])}, abs( d - ${f(R.wheel)} ) );
}
`;
