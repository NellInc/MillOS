import * as THREE from 'three';
import { installEmitterField } from './emitterField';
import { bindHallReturn } from './hallReturn';
import { HALL_ALARM, HALL_ALARM_END, HALL_ALARM_PARS } from './hallAlarmLight';
import { pavingBounceText } from './pavingBounce';
import { visualTerm } from '../runtime/visualTerms';
import { artOn } from '../runtime/artSwitches';
import { SUN_ROOF_TERM } from './sunReach';
import {
  HALL_GLASS,
  HALL_PLAN_BANK,
  HALL_PLAN_BEGIN,
  HALL_PLAN_END,
  HALL_PLAN_PARS,
  HALL_PLAN_SUN,
} from './hallLightPlan';
import orbitCache from './hallOrbit.b64?raw';
import hallCache from './hallLight.b64?raw';
import { CONTROL_ROOM, GALLERY_DECK_TOP } from '../constants/galleryLayout';
import { SITE_LAYOUT } from '../constants/siteLayout';

/**
 * Two global edits to three's light assembly, both about the covered hall.
 *
 * 1. THE FLUORESCENT ROWS ARE LINES, NOT BULBS.
 *
 *    `InteriorLightRig` approximates each row of five ceiling fittings with one
 *    point light on the hall centre-line (x = 0). An isotropic point lights a
 *    face only when the face looks back at x = 0, so of three identical
 *    plansifters standing at x = -14, 0, 14 only sifter C's west face - the one
 *    the interior and milling cameras look at - was lit; A and B went black at
 *    night while C stayed cream (19:00 / 22:00 captures). No placement of one or
 *    two points can light three faces in a row alike. A row of fittings can, so
 *    the rig's broad banks (marked by `decay === 0`, which no other light in the
 *    scene uses) are now evaluated as a finite line along world X with the
 *    exact irradiance integral of an isotropic line, clipped to the receiver's
 *    horizon, then shaped by a down-facing optic with a small uplight fraction.
 *    Same uniforms, same light count, no new program define: the reference arm
 *    (`perfDebug.disableInteriorLightBanks`, decay 2) still gets three's stock
 *    point light, so the two arms are one toggle apart.
 *
 * 2. NO SHADOW MAP, NO SUN UNDER THE ROOF.
 *
 *    `low` renders without a shadow pass, so the noon key lit the interior slab
 *    as if the roof were not there: interior floor luma 172 against Medium's 86
 *    (base-low-12 vs base-med-12). Every program compiled without
 *    `USE_SHADOWMAP` - which is exactly the shadowless tier - now scales each
 *    directional light by an analytic roof term. Tiers with a shadow map compile
 *    the term out entirely, so their pixels cannot change.
 */

/** Line-source profile shared by the GLSL and its TypeScript mirror. */
export const BANK_LINE = {
  /**
   * Half-length along X. The outermost fittings are at +-28 with 3.1 m
   * housings; at 31.1 the walkway between them and the side walls (x 31 to
   * 40) and the hall's ends stood unlit at 22:00, and that strip is what the
   * overview and yard sight lines meet through the side glazing, so the lit
   * hall read dark from outside. 37 stands for the perimeter wall packs a real
   * hall carries there; the floor under a row's centre is unchanged (the
   * radiance is normalised there, `lambdaScale`).
   */
  halfLength: 37,
  /** Floor drop the under-fixture radiance is matched at. */
  floorDrop: 0,
  /** Near-field clamp, metres. Bounds the 1/d growth beside the tube. */
  minDistance: 5,
  /**
   * Fade-out beyond each end of the row, metres. Keeps the outdoor silos dark:
   * 18 with the longer line, so the reach past the hall (55 m) is unchanged.
   */
  endRange: 18,
  /** Fraction of the optic's output that is not directed downward. */
  uplight: 0.15,
  /**
   * Share of the slab's irradiance a down-facing surface above it receives
   * back: the concrete's albedo (~0.4) times the large view factor of a hall
   * floor seen from its deck. Without it the deck took only the uplight and
   * read black at night.
   */
  floorBounce: 0.3,
  /** Receivers lower than this above the slab take no bounce, metres. */
  bounceMinHeight: 0.5,
  /**
   * A deck sees the whole slab, not the patch under it: the slab is sampled
   * under the receiver and this many receiver-heights either side, across the
   * rows, weighted 1:2:1 (a 3-tap fit to the Lambertian view kernel). Under a
   * row that softens the bounce; at the hall's ends, far from any row, it
   * roughly doubles it.
   */
  bounceSpread: 0.7,
} as const;

const ROOF = {
  minX: SITE_LAYOUT.factory.bounds.minX,
  maxX: SITE_LAYOUT.factory.bounds.maxX,
  minZ: SITE_LAYOUT.factory.bounds.minZ,
  maxZ: SITE_LAYOUT.factory.bounds.maxZ,
  underside: SITE_LAYOUT.factory.bounds.maxY - 0.4,
  /** Light that still arrives through glazing and skylights on Low. */
  residual: 0.1,
};

/**
 * 3. THE SKY'S INDIRECT LIGHT UNDER THE ROOF (D-063; ON since D-124).
 *
 *    The energy contract raised the open-sky fill to carry the contract's shade, and
 *    every bit of it reached the middle of the hall through an opaque roof.
 *    The term is now compiled into every program (off only under
 *    `MILLOS_INDOOR_SKY_OFF`, the `litIndoorSky` control), and the banks hold
 *    their D-063 level by day. D-063's recorded failure, a brown `packing`
 *    floor under warm banks, is answered by the neutral bank colour in
 *    `InteriorLightRig`. The original experiment note follows.
 *
 *    Ambient, hemisphere and diffuse IBL reach every fragment at the open
 *    sky's strength, so at noon the hall took most of its light from a sky it
 *    can only see through its walls: removing the sky fill changed 97.7% of the
 *    `interior` frame, removing the sun 31% (layer ablation, 2026-11-09). The
 *    fill also flattened the skylight sun patches, the hall's one directional
 *    read. With `MILLOS_INDOOR_SKY` defined (`IndoorSkyOcclusion` tags the
 *    materials), that indirect diffuse is scaled by a sky-visibility term: 1 at
 *    the glazed wall planes, falling over `ramp` metres to `floor` in the
 *    middle of the hall, and 1 anywhere outside the footprint or above the roof
 *    underside, so no exterior pixel can change.
 *
 *    Diffuse only. Metals that adopted the PMREM have no diffuse term, and
 *    darkening their sky reflection indoors is a separate experiment. The
 *    skylights are not modelled: the sun through them is direct light under
 *    the shadow map already, and six 9 x 11 m apertures are ~7% of the roof.
 *    `indoorBounce` divides `indirectDiffuse` by albedo after this chunk; the
 *    scale is linear, so that division stays exact.
 */
export const INDOOR_SKY = {
  /** Share of the open sky's indirect diffuse reaching the middle of the hall. */
  floor: 0.3,
  /**
   * The roof is pitched (0.05 rad from a ridge at x 0) and its top face is at
   * the flat `ROOF.underside` only at the eaves, so a flat height gate counted
   * the plant and skylight kerbs standing on the deck near the eaves as
   * indoors. The gate follows the deck instead: these mirror `ROOF_DECK_TOP`,
   * `ROOF_HALF_CENTRE` and `ROOF_PITCH` in `OptimizedFactoryInfrastructure`
   * (pinned equal by `indoorSky.test.ts`), and anything on or above the top
   * face is outdoors.
   */
  deckTop: SITE_LAYOUT.factory.bounds.maxY + 0.63,
  deckHalfCentre: SITE_LAYOUT.factory.floor.width / 4,
  deckPitch: 0.05,
  /** Metres inside the wall plane where the ramp starts: clear of the outer face and glazing. */
  inset: 0.6,
  /** Metres over which visibility falls from the walls to `floor`. */
  ramp: 12,
} as const;

/**
 * Ceiling-bank multiplier at night (`zoneWorkLightIntensity` ramps to it
 * from the day gain as daylight goes). Night hall glow (D-124): at 1.85
 * the night floor read 21-23% display (`milling` at night), dimmer than the yard
 * lamp pools, and from outside the hall was a grey box (crop luma 40). A
 * working hall is lit to 300-500 lux against 20-50 under a yard lamp, so at
 * night the lit interior, seen through the glass, is the brightest large area.
 * At 3.2 the night floor sits near the day floor's shaded level and the
 * fixtures' pools stay well under clipping.
 */
export const INDOOR_SKY_BANK_GAIN = 3.2;

/**
 * The define the experiment used to compile the term in. Since D-124 the
 * term is compiled into every program and this define does nothing; it is kept
 * because the perfDebug flag still names it.
 */
export const INDOOR_SKY_DEFINE = 'MILLOS_INDOOR_SKY';
/**
 * The define that compiles the indoor sky term OUT: the same-page control
 * (`litIndoorSky` at 0, applied by `IndoorSkyOcclusion`).
 */
export const INDOOR_SKY_OFF_DEFINE = 'MILLOS_INDOOR_SKY_OFF';

/**
 * 4. NIGHT POOLS (term `litNightPools`, compiled out by
 *    `MILLOS_NIGHT_POOLS_OFF`). The night blind read found the hall lit as a
 *    broad wash: the line integral is uniform along each row, so the floor
 *    was as bright between fittings as under them, and the uplight plus a 0.3
 *    floor bounce made the roof deck as bright as the floor.
 *
 *    Under the term, a receiver well below the fitting plane takes the row's
 *    direct light times 1 + depth x cos(2 pi x / pitch) on the real fitting
 *    grid (`FIXTURE_GRID_X`, pitch 14), whose mean over a bay is exactly 1, so
 *    the floor mean holds; past the outer fittings it is not modulated (the
 *    row's end window already falls). A receiver above the fitting plane takes
 *    no direct bank light: the roof is lit by `bounce` of the slab's light
 *    alone. At 0.15 the deck sat 4.6 stops under the floor (display luma 17
 *    against 73 in `interior`) and a blind read lost the trusses in it; a pale
 *    liner over a lit concrete floor stands 2.5 to 3 stops under, and a real
 *    fitting spills a little upward as well, which this share stands for.
 *
 *    Left open: dark roof steel above the fittings. A blind read found the
 *    main beam in `sifting` at 8,8,8 (44 with the term off, where the direct
 *    light reaches it). What the camera sees there is the beam's underside,
 *    which takes the same bounce as the deck on a far darker paint. Two
 *    answers were built and withdrawn on their frames: the slab's bounce by a
 *    face's form factor, (1 - n.up) / 2, moved that patch from 8 to 10 while
 *    the liner's ribs lit up, the deck's mean rose 45% and its relief went
 *    flat; half the row's direct light kept on upright faces left the patch
 *    at 8 and raised the deck 13%. The steel needs a paint that answers the
 *    bounce, or a term of its own, not more light on everything up there.
 *
 *    Night only, with no uniform: the bank colour itself carries the hour
 *    (`ZONE_LIGHT_DAY_COLOR` linear b/r 0.94, night 0.55), so the weight is
 *    1 - smoothstep(nightBlueRatio, dayBlueRatio, b/r), exactly 0 at noon.
 */
export const NIGHT_POOLS = {
  pitch: 14,
  gridHalf: 28,
  depth: 0.45,
  bounce: 0.36,
  /** Receivers this far below the fitting plane get full pools, metres. */
  fullDepthBelow: 3,
  /** Linear b/r of the bank colour at which the weight is 1 (night). */
  nightBlueRatio: 0.6,
  /** Linear b/r at and above which the weight is 0 (day). */
  dayBlueRatio: 0.92,
} as const;
export const NIGHT_POOLS_OFF_DEFINE = 'MILLOS_NIGHT_POOLS_OFF';

/**
 * Item 3 of the same term, by day: the noon hall read found roof steel at
 * luma 0-8 (`sifting` truss band 13.3% at luma 8 or less; 9.8% with
 * `halRoofAO` off, 0.0% with `litIndoorSky` off). The indoor sky visibility
 * (0.3 deep inside) is a floor-level figure: steel up at the fitting plane
 * looks out through the glazed walls over the machines and down onto the lit
 * floor. In the roof zone (world height `zoneLow` to `zoneHigh`, below the
 * fitting plane at 17.5 and above every machine) a face that does not look
 * up at the deck takes `share` of the way back to the open fill, in diffuse
 * and reflection alike. Up-facing faces, which see only the deck, keep it.
 */
export const HALL_BOUNCE = { zoneLow: 14, zoneHigh: 17, share: 0.75 } as const;

/**
 * 5. THE HALL IS ITS OWN ENVIRONMENT (term `litHallEnv`, compiled out by
 *    `MILLOS_HALL_ENV_OFF`). Under the roof the indoor sky term leaves 0.3 of
 *    the open sky, and nothing stood for what fills the rest of a surface's
 *    view: the lit floor. So at night the steel pipes mirrored only a dimmed
 *    sky (cyan bands) and every face turned from the rows read black (the right
 *    third of `interior` at 22:00, 18% under luma 8); by day machines sat flat
 *    between the sun patches. Each bank's line integral already gives the
 *    slab's irradiance under any receiver (`millosBankSlab`); summed over the
 *    banks, in their colour, it is accumulated while the banks are evaluated,
 *    and the end chunk uses it inside the shell (`litHallInside`, to the wall's
 *    inner face, so the near columns and mullions take it too):
 *    - diffuse: a face below the fittings takes the floor's radiance over the
 *      lower half of its view, `floorAlbedo` x E x (1 - |n.up|) / 2. Up faces
 *      see the roof and down faces already take the banks' floor bounce, so
 *      both are left as they were; under the deck ribs only (`sideCeiling`; D-140:
 *      lighting the roof zone flattened the deck);
 *    - reflection: the indoor share of what a surface mirrors is the hall, not
 *      the sky: the floor where its reflected ray points down, the dimmer deck
 *      (`roofShare`) where it points up, their mean as roughness blurs the view,
 *      weighted by the indoor share (1 - sky visibility): by the glazing the
 *      sky is what a pipe sees.
 *    It follows the hour by construction: the banks' colour and strength are
 *    the hour's. Exactly 0 outside the footprint.
 */
export const HALL_ENV = {
  /** Albedo of the hall slab (sealed concrete), as the bounce returns it. */
  floorAlbedo: 0.35,
  /**
   * Receivers above this world height take no added diffuse. 20, under the
   * deck's ribs (about 21.6), so the trusses' side faces take the floor's
   * light (night truss luma 16 under hall's lighter paint) while the liner,
   * which faces down, and its ribs do not (D-140's failed form lit the ribs).
   */
  sideCeiling: 20,
  /**
   * The roof deck's radiance as a share of the floor's, for an upward ray:
   * lit by the floor's bounce (`NIGHT_POOLS.bounce`) on a paler liner, about
   * two stops under the slab.
   */
  roofShare: 0.25,
} as const;
export const HALL_ENV_OFF_DEFINE = 'MILLOS_HALL_ENV_OFF';

/**
 * 6. THE GALLERY SHADES THE ROWS (term `litMezzanine`, compiled out by
 *    `MILLOS_MEZZANINE_OFF`). The banks are unshadowed lines, so the floor and
 *    machines under the sifter gallery took the rows' light as if its deck were
 *    not there: nothing darkened under the mezzanine. A receiver below the deck
 *    loses the row's direct light when its ray toward the row crosses the
 *    deck's plane inside the deck's footprint (`buildProcessGallery`: 43 x 11 m
 *    at the sifting zone), softened over a metre either side for the length of
 *    the source. With the rows 10 and 16 m off the deck's centre line that
 *    takes little: most of what a deck hides is the light from above that is
 *    not the rows, the roof's bounce, the sky through the glazing and the hall
 *    around. So a receiver under the footprint also keeps only `indirect` of
 *    its indirect light (diffuse and reflected), easing back to 1 over
 *    `soft` metres past the deck's edge.
 */
export const MEZZANINE_SHADE = {
  halfX: 21.5,
  halfZ: 5.5,
  z: SITE_LAYOUT.factory.zones.sifting,
  /** Underside of the deck plate (deck top 8.85, plate 0.16). */
  underside: SITE_LAYOUT.datum.mezzanine - 0.31,
  soft: 1,
  /**
   * Share of the indirect light a receiver deep under the deck keeps. Second
   * form: at 0.5, with the rows' direct light cut whole, the floor under the
   * deck in `sifting` at 22:00 went near black (10.7% of the patch under luma
   * 8; linear 0.10 against 0.24 without the term). A grated, open-edged
   * gallery lets light round it: 0.7, and the rows keep `direct`.
   */
  indirect: 0.7,
  /** Share of a row's direct light that still reaches a receiver the deck covers. */
  direct: 0.4,
} as const;
export const MEZZANINE_OFF_DEFINE = 'MILLOS_MEZZANINE_OFF';

/**
 * 8. A GROUND UPLIGHTER LIGHTS UPWARD (term `litUplight`, authored off and
 *    compiled in only by `MILLOS_UPLIGHT_ON`). The village's garden lamps are point lights 0.44 m
 *    up at 12 to 50 candela, so the lawn beside each took tens of times the
 *    lit level and read as a lime-green disc at 22:00, while a real uplighter's
 *    cowl sends nothing below its lens. A lamp marked with `UPLIGHT_DECAY` (2
 *    to the eye; the mark costs no uniform and no recompile, as `decay === 0`
 *    marks the banks) gives a receiver only the share of its light that rises
 *    toward it: 0 for a ray 9 degrees or more below the lens, 1 from 12 up.
 */
export const UPLIGHT_DECAY = 1.999;
export const UPLIGHT_ON_DEFINE = 'MILLOS_UPLIGHT_ON';

/**
 * 9. THE HALL DOES NOT TAKE THE LOW SUN'S ARM (term `litHallLowSun`).
 *    `litLowSun` raises the key x2.4 at 17.25 and turns the open sky's fill
 *    blue; both are for the ground outdoors. Through the facade the raised key
 *    pushed the hall's saturated paint over the display shoulder, which
 *    desaturates toward white: the milling barrier went from b/r 0.24 to 0.35
 *    and safety red read salmon (blind read). Measured on one page: giving
 *    back the fill's hue alone left that patch unchanged; the key is the cause.
 *    So inside the shell (`litHallInside`) the key is divided back by the
 *    applied gain (`key.x` = 1 / gain - 1, so 0 is a no-op), and the fill's
 *    hue step is given back (sky and ground, before minus after). All zero by
 *    day, at night and with either term off. Plain {x, y, z} objects, so
 *    three's uniform cloning shares them with every built-in lit material
 *    instead of copying them; a material declaring its own uniforms reads 0,
 *    which is the no-op.
 */
export const HALL_FILL_UNDO = {
  sky: { x: 0, y: 0, z: 0 },
  ground: { x: 0, y: 0, z: 0 },
  /** `y`: how far the evening's lamps are on, for the hall's light plan (`hallLightPlan.ts`). */
  key: { x: 0, y: 0 },
};

/** JS mirror: share of an uplighter's light reaching a receiver at this offset from the lens. */
export function uplightOptic(toReceiver: THREE.Vector3): number {
  const length = Math.max(toReceiver.length(), 1e-4);
  return smoothstep(-0.15, 0.2, toReceiver.y / length);
}

/** JS mirror: share of a row's direct light that passes the gallery deck. */
export function mezzanineDeckPass(
  receiver: THREE.Vector3,
  rowHeight: number,
  rowZ: number
): number {
  const m = MEZZANINE_SHADE;
  if (!(receiver.y < m.underside)) return 1;
  const t = (m.underside - receiver.y) / Math.max(rowHeight - receiver.y, 0.1);
  if (!(t > 0)) return 1;
  const crossZ = receiver.z + t * (rowZ - receiver.z);
  const under =
    (1 - smoothstep(m.halfZ - m.soft, m.halfZ + m.soft, Math.abs(crossZ - m.z))) *
    (1 - smoothstep(m.halfX - m.soft, m.halfX + m.soft, Math.abs(receiver.x)));
  return 1 - (1 - m.direct) * under;
}

/** TypeScript mirror of the floor modulation at world x (weight 1, deep below). */
export function nightPoolFactor(worldX: number, weight = 1): number {
  const inside = 1 - smoothstep(NIGHT_POOLS.gridHalf, NIGHT_POOLS.gridHalf + 7, Math.abs(worldX));
  const w = Math.min(1, Math.max(0, weight)) * inside;
  return 1 + NIGHT_POOLS.depth * w * Math.cos((2 * Math.PI * worldX) / NIGHT_POOLS.pitch);
}

/** Night weight from a bank colour's linear blue/red ratio. */
export function nightPoolWeight(blueOverRed: number): number {
  return 1 - smoothstep(NIGHT_POOLS.nightBlueRatio, NIGHT_POOLS.dayBlueRatio, blueOverRed);
}

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Directional-light multiplier at a world point when no shadow map exists. */
export function roofSunOcclusion(x: number, y: number, z: number): number {
  const inX = smoothstep(ROOF.maxX + 0.5, ROOF.maxX - 1, Math.abs(x));
  const inZ = smoothstep(ROOF.maxZ + 0.5, ROOF.maxZ - 1, Math.abs(z));
  const under = smoothstep(ROOF.underside + 0.3, ROOF.underside - 0.3, y);
  return 1 - (1 - ROOF.residual) * inX * inZ * under;
}

/** World height of the roof deck's top face above world x. */
export function indoorSkyDeckTop(x: number): number {
  return (
    INDOOR_SKY.deckTop - (Math.abs(x) - INDOOR_SKY.deckHalfCentre) * Math.tan(INDOOR_SKY.deckPitch)
  );
}

/**
 * 1 for a receiver the banks can reach, 0 for one on or above the roof deck
 * inside the hall footprint. The banks are unshadowed points under the roof,
 * so without this the rooftop plant and skylight kerbs took the hall's light
 * through the deck (brighter by up to 3 luma at night, and by day once the
 * indoor sky experiment holds the banks at their night level). Outside the
 * footprint it is 1: light through the glazing onto the yard is real.
 */
export function bankDeckPass(x: number, y: number, z: number): number {
  const inside = Math.abs(x) < ROOF.maxX && Math.abs(z) < ROOF.maxZ ? 1 : 0;
  const deckTop = indoorSkyDeckTop(x);
  return 1 - inside * smoothstep(deckTop - 0.2, deckTop, y);
}

/** Share of the sky's indirect diffuse a world point receives with the experiment on. */
export function indoorSkyVisibility(x: number, y: number, z: number): number {
  const startX = ROOF.maxX - INDOOR_SKY.inset;
  const startZ = ROOF.maxZ - INDOOR_SKY.inset;
  const inX = smoothstep(startX, startX - INDOOR_SKY.ramp, Math.abs(x));
  const inZ = smoothstep(startZ, startZ - INDOOR_SKY.ramp, Math.abs(z));
  const deckTop = indoorSkyDeckTop(x);
  const under = smoothstep(deckTop - 0.1, deckTop - 0.45, y);
  return 1 - (1 - INDOOR_SKY.floor) * inX * inZ * under;
}

/**
 * Height the row's radiance is normalised against: the old point light gave
 * exactly its intensity to the slab directly beneath it (decay 0, N.L = 1).
 */
function lambdaScale(height: number): number {
  const L = BANK_LINE.halfLength;
  return (height * Math.sqrt(L * L + height * height)) / (2 * L);
}

const _w = new THREE.Vector3();
const _toLight = new THREE.Vector3();

function bankLineTerms(
  light: THREE.Vector3,
  intensity: number,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  cutoff: number,
  includeBounce: boolean
): BankTerms {
  const L = BANK_LINE.halfLength;
  const w = _w.copy(light).sub(point);
  const b = w.x;
  const c = w.lengthSq();
  const perp2 = Math.max(c - b * b, 0);
  const D = Math.max(perp2, BANK_LINE.minDistance ** 2);
  const nw = normal.dot(w);
  const nd = normal.x;
  const height = light.y - BANK_LINE.floorDrop;
  const lambda = lambdaScale(height);
  const overshoot = Math.max(Math.abs(b) - L, 0);
  const endWindow = Math.max(0, 1 - (overshoot / BANK_LINE.endRange) ** 4) ** 2;
  const window = (p2: number) => Math.max(0, 1 - (Math.sqrt(p2) / cutoff) ** 4) ** 2;

  // Floor bounce: the slab under and around the receiver, lit by this row,
  // returned to a down-facing receiver. The slab's normal is up, so its line
  // integral has no clipping and nd = 0.
  const slab = (wx: number, wy: number, wz: number): number => {
    const cf = wx * wx + wy * wy + wz * wz;
    const perpF = Math.max(cf - wx * wx, 0);
    const DF = Math.max(perpF, BANK_LINE.minDistance ** 2);
    const rf1 = Math.sqrt(Math.max(L * L + 2 * wx * L + cf, 1e-4));
    const rf0 = Math.sqrt(Math.max(L * L - 2 * wx * L + cf, 1e-4));
    const floorE = (height * ((L + wx) / rf1 + (L - wx) / rf0)) / DF;
    const tsF = Math.min(L, Math.max(-L, -wx));
    const toF = Math.hypot(wx + tsF, wy, wz);
    const emitF =
      BANK_LINE.uplight + (1 - BANK_LINE.uplight) * Math.max(wy / Math.max(toF, 1e-4), 0);
    const overshootF = Math.max(Math.abs(wx) - L, 0);
    const endF = Math.max(0, 1 - (overshootF / BANK_LINE.endRange) ** 4) ** 2;
    return floorE * lambda * emitF * endF * window(perpF);
  };
  let bounce = 0;
  const facingDown = Math.max(-normal.y, 0);
  const above = point.y;
  if (includeBounce && facingDown > 0 && above > BANK_LINE.bounceMinHeight) {
    const wy = w.y + above;
    const spread = BANK_LINE.bounceSpread * above;
    bounce =
      BANK_LINE.floorBounce *
      facingDown *
      (0.25 * slab(b, wy, w.z - spread) +
        0.5 * slab(b, wy, w.z) +
        0.25 * slab(b, wy, w.z + spread));
  }

  let t0: number = -L;
  let t1: number = L;
  if (Math.abs(nd) > 1e-5) {
    const tz = -nw / nd;
    if (nd > 0) t0 = Math.max(t0, tz);
    else t1 = Math.min(t1, tz);
  } else if (nw <= 0) t1 = t0;
  const facing = { facingDown, bounce: intensity * bounce };
  if (t1 <= t0) return { ...facing, received: intensity * bounce, line: null };
  // The clipped segment's VECTOR irradiance, w * A - d * B: its dot with the
  // normal is the scalar integral, and its direction is where the light
  // arrives from on average.
  const r = (t: number) => Math.sqrt(Math.max(t * t + 2 * b * t + c, 1e-4));
  const A = (t1 + b) / (D * r(t1)) - (t0 + b) / (D * r(t0));
  const B = (b * t1 + c) / (D * r(t1)) - (b * t0 + c) / (D * r(t0));
  // d is world X here.
  const vector = new THREE.Vector3(w.x * A - B, w.y * A, w.z * A).multiplyScalar(lambda);
  const E = Math.max(nw * A - nd * B, 0) * lambda;
  const ts = Math.min(t1, Math.max(t0, -b));
  _toLight.set(w.x + ts, w.y, w.z);
  const distance = Math.max(_toLight.length(), 1e-4);
  const emit = BANK_LINE.uplight + (1 - BANK_LINE.uplight) * Math.max(_toLight.y / distance, 0);
  const scale = intensity * emit * endWindow * window(perp2);
  return {
    ...facing,
    received: E * scale + intensity * bounce,
    line: { vector, scale },
  };
}

interface BankTerms {
  facingDown: number;
  /** Floor bounce reaching the receiver, already times intensity. */
  bounce: number;
  /** Total irradiance on a surface with exactly this normal. */
  received: number;
  /** The direct row: vector irradiance and the scalar it is weighted by. */
  line: { vector: THREE.Vector3; scale: number } | null;
}

/**
 * World-space mirror of `millosBankIncident`'s irradiance, for tests and
 * design numbers. `light` is the row centre, the line runs along world X.
 */
export function bankLineIrradiance(
  light: THREE.Vector3,
  intensity: number,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  cutoff = 44,
  includeBounce = true
): number {
  return bankLineTerms(light, intensity, point, normal, cutoff, includeBounce).received;
}

/** What `millosBankIncident` hands three's `RE_Direct`: one direction and its radiance. */
export interface BankIncident {
  direction: THREE.Vector3;
  /** Scalar on `light.color`; RE_Direct multiplies it by saturate(N.L). */
  radiance: number;
}

/**
 * World-space mirror of the incident the shader builds for a receiver whose
 * INTERPOLATED (not normal-mapped) normal is `normal`.
 *
 * The row and the floor bounce are each turned into an equivalent directional
 * light - the row along its clipped segment's vector irradiance, the bounce
 * straight up from the slab - and the two are summed as vectors. On the
 * geometric normal that reproduces `bankLineIrradiance` exactly; a normal map
 * then shades by N.L against that one direction, as it does under a point
 * light, instead of re-clipping the row on every bevel.
 */
export function bankLineIncident(
  light: THREE.Vector3,
  intensity: number,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  cutoff = 44
): BankIncident {
  const terms = bankLineTerms(light, intensity, point, normal, cutoff, true);
  const total = new THREE.Vector3(0, -terms.bounce / Math.max(terms.facingDown, 0.05), 0);
  if (terms.line) total.addScaledVector(terms.line.vector, terms.line.scale);
  const radiance = total.length() * bankDeckPass(point.x, point.y, point.z);
  return {
    direction: radiance > 1e-8 ? total.normalize() : new THREE.Vector3(0, 1, 0),
    radiance,
  };
}

/**
 * Diffuse irradiance three actually delivers from one row to a fragment whose
 * interpolated normal is `geometricNormal` and whose normal-mapped shading
 * normal is `shadingNormal`: the incident's radiance times saturate(N.L).
 */
export function bankLineDelivered(
  light: THREE.Vector3,
  intensity: number,
  point: THREE.Vector3,
  geometricNormal: THREE.Vector3,
  shadingNormal: THREE.Vector3,
  cutoff = 44
): number {
  const incident = bankLineIncident(light, intensity, point, geometricNormal, cutoff);
  return incident.radiance * Math.min(1, Math.max(0, shadingNormal.dot(incident.direction)));
}

const f = (value: number) => value.toFixed(4);

const PARS_MARKER = 'millosBankIncident';

// The glass starts on the brick walls (B15): 4.36 m up at the back and west, 1.18 m elsewhere.
const GLASS_FOOT = artOn('B15')
  ? `((side ? hit.x : hit.z) < 0. ? ${f(HALL_GLASS.foot.solid)} : ${f(HALL_GLASS.foot.front)})`
  : '.85';

const PARS_GLSL = /* glsl */ `
#if defined( MILLOS_HALL_CACHE ) && !defined( PHYSICAL ) && !defined( MILLOS_NO_HALL_CACHE )
#ifdef MILLOS_ORBIT
varying vec2 vHallLight;
uniform vec2 millHallGain;
#else
uniform highp sampler3D hallRadiance;
#endif
#endif
#if defined(MILLOS_ORBIT) && !defined(PHYSICAL) && !defined(MILLOS_NO_HALL_CACHE)
// Return the open fraction of the light. Match the two 9.4 m openings,
// three subdivisions and five rows of a full structural bay. Filter the
// ironwork in metres as the penumbra or the reflection cone grows.
float millosGlassGrid(vec3 hit, bool side, float blur) {
  float along = side ? hit.z : hit.x+10.;
  float bay = abs(fract(along*.05+.5)-.5)*20.;
  float sill = !side && abs(hit.x)<15. ? 14.25 : ${GLASS_FOOT};
  vec2 span = vec2(9.4/3.,sill>14.?2.975:3.87);
  vec2 edge = abs(fract((vec2(bay,hit.y)-vec2(.15,sill))/span+.5)-.5)*span;
  float frame = min(min(bay-.15,9.55-bay),min(hit.y-sill,20.2-hit.y));
  float bars = 1.-smoothstep(0.,.055+blur,min(edge.x,edge.y));
  return smoothstep(-blur,blur,frame)*(1.-bars*.085/(.095+blur));
}
#endif
float millosRoofOcclusion( const in vec3 viewPosition ) {
  vec3 world = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  float inX = smoothstep( ${f(ROOF.maxX + 0.5)}, ${f(ROOF.maxX - 1)}, abs( world.x ) );
  float inZ = smoothstep( ${f(ROOF.maxZ + 0.5)}, ${f(ROOF.maxZ - 1)}, abs( world.z ) );
  float under = smoothstep( ${f(ROOF.underside + 0.3)}, ${f(ROOF.underside - 0.3)}, world.y );
  return 1.0 - ${f(1 - ROOF.residual)} * inX * inZ * under;
}
float millosIndoorSkyVisibility( const in vec3 viewPosition ) {
  vec3 world = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  float inX = smoothstep( ${f(ROOF.maxX - INDOOR_SKY.inset)}, ${f(ROOF.maxX - INDOOR_SKY.inset - INDOOR_SKY.ramp)}, abs( world.x ) );
  float inZ = smoothstep( ${f(ROOF.maxZ - INDOOR_SKY.inset)}, ${f(ROOF.maxZ - INDOOR_SKY.inset - INDOOR_SKY.ramp)}, abs( world.z ) );
  float deckTop = ${f(INDOOR_SKY.deckTop)} - ( abs( world.x ) - ${f(INDOOR_SKY.deckHalfCentre)} ) * ${f(Math.tan(INDOOR_SKY.deckPitch))};
  float under = smoothstep( deckTop - 0.1, deckTop - 0.45, world.y );
  return 1.0 - ${f(1 - INDOOR_SKY.floor)} * inX * inZ * under;
}
// Mirror of bankDeckPass: no bank light on or above the deck inside the hall.
float millosBankDeckPass( const in vec3 viewPosition ) {
  vec3 world = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  float inside = ( abs( world.x ) < ${f(ROOF.maxX)} && abs( world.z ) < ${f(ROOF.maxZ)} ) ? 1.0 : 0.0;
  float deckTop = ${f(INDOOR_SKY.deckTop)} - ( abs( world.x ) - ${f(INDOOR_SKY.deckHalfCentre)} ) * ${f(Math.tan(INDOOR_SKY.deckPitch))};
  return 1.0 - inside * smoothstep( deckTop - 0.2, deckTop, world.y );
}
// litHallEnv: the slab's irradiance under this receiver, summed over the banks.
vec3 litHallFloor = vec3( 0.0 );
// litHallEnv: 1 when the banks carry their night colour (the night pools' weight), else 0.
float litHallNight = 0.0;
// litHallLowSun: what the low sun's arm added to the key and took from the fill (HALL_FILL_UNDO).
uniform vec3 litHallFillSky;
uniform vec3 litHallFillGround;
uniform vec2 litHallKey;
// litHallEnv: 1 inside the shell and under the deck, 0 from the wall's outer skin out.
// Out to 0.6 m past the wall line, for faces turned into the hall: the wall's
// columns and mullions stand on that line, and their inner faces see the floor.
float litHallInside( const in vec3 viewPosition, const in vec3 viewNormal ) {
  vec3 world = ( viewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  vec3 normal = viewNormal * mat3( viewMatrix );
  float inX = 1.0 - smoothstep( ${f(ROOF.maxX + 0.2)}, ${f(ROOF.maxX + 0.6)}, abs( world.x ) );
  float inZ = 1.0 - smoothstep( ${f(ROOF.maxZ + 0.2)}, ${f(ROOF.maxZ + 0.6)}, abs( world.z ) );
  float wallX = smoothstep( ${f(ROOF.maxX - 2)}, ${f(ROOF.maxX - 0.5)}, abs( world.x ) );
  float wallZ = smoothstep( ${f(ROOF.maxZ - 2)}, ${f(ROOF.maxZ - 0.5)}, abs( world.z ) );
  inX *= mix( 1.0, clamp( 0.5 - 2.0 * sign( world.x ) * normal.x, 0.0, 1.0 ), wallX );
  inZ *= mix( 1.0, clamp( 0.5 - 2.0 * sign( world.z ) * normal.z, 0.0, 1.0 ), wallZ );
  return inX * inZ * millosBankDeckPass( viewPosition );
}
${HALL_ALARM_PARS}${HALL_PLAN_PARS}
#if NUM_POINT_LIGHTS > 0
// The slab's irradiance from one row at a floor point, given light - point.
float millosBankSlab( const in PointLight light, const in vec3 wf, const in vec3 d, const in vec3 up, const in float height, const in float lambda ) {
  float b = dot( wf, d );
  float cf = dot( wf, wf );
  float perpF = max( cf - b * b, 0.0 );
  float DF = max( perpF, ${f(BANK_LINE.minDistance ** 2)} );
  float rf1 = sqrt( max( ${f(BANK_LINE.halfLength ** 2)} + ${f(2 * BANK_LINE.halfLength)} * b + cf, 1e-4 ) );
  float rf0 = sqrt( max( ${f(BANK_LINE.halfLength ** 2)} - ${f(2 * BANK_LINE.halfLength)} * b + cf, 1e-4 ) );
  float floorE = height * ( ( ${f(BANK_LINE.halfLength)} + b ) / rf1 + ( ${f(BANK_LINE.halfLength)} - b ) / rf0 ) / DF;
  vec3 toF = wf + clamp( -b, -${f(BANK_LINE.halfLength)}, ${f(BANK_LINE.halfLength)} ) * d;
  float emitF = ${f(BANK_LINE.uplight)} + ${f(1 - BANK_LINE.uplight)} * max( dot( toF, up ) / max( length( toF ), 1e-4 ), 0.0 );
  float overshootF = max( abs( b ) - ${f(BANK_LINE.halfLength)}, 0.0 );
  float endF = pow2( saturate( 1.0 - pow4( overshootF / ${f(BANK_LINE.endRange)} ) ) );
  float perpWindowF = light.distance > 0.0
    ? pow2( saturate( 1.0 - pow4( sqrt( perpF ) / light.distance ) ) )
    : 1.0;
  return floorE * lambda * emitF * endF * perpWindowF;
}
void millosBankIncident( const in PointLight light, const in vec3 x, const in vec3 n, inout IncidentLight incident ) {
  if ( light.decay > 0.0 ) return;
  vec3 d = viewMatrix[ 0 ].xyz;
  vec3 w = light.position - x;
  float b = dot( w, d );
  float overshoot = max( abs( b ) - ${f(BANK_LINE.halfLength)}, 0.0 );
  // Outside the row's axial falloff both direct radiance and all three floor
  // bounce taps multiply by endWindow == 0.0; skip the rest of the integral.
  if ( overshoot >= ${f(BANK_LINE.endRange)} ) {
    incident.color = vec3( 0.0 );
    incident.visible = false;
    return;
  }
  vec3 up = viewMatrix[ 1 ].xyz;
  float c = dot( w, w );
  float perp2 = max( c - b * b, 0.0 );
  float facingDown = max( -dot( n, up ), 0.0 );
  float above = dot( x - viewMatrix[ 3 ].xyz, up );
  bool hasBounce = facingDown > 0.0 && above > ${f(BANK_LINE.bounceMinHeight)};
  // Beyond the row's perpendicular cutoff with no floor bounce, perpWindow is
  // exact 0.0 and bounce is 0.0; skip the line integral and deck pass.
  if ( light.distance > 0.0 && perp2 >= light.distance * light.distance && !hasBounce ) {
    incident.color = vec3( 0.0 );
    incident.visible = false;
    return;
  }
  float D = max( perp2, ${f(BANK_LINE.minDistance ** 2)} );
  float nw = dot( n, w );
  float nd = dot( n, d );
  // Height of the row above the slab is its view-space offset along world up.
  float height = dot( light.position - ( viewMatrix[ 3 ].xyz ), up ) - ${f(BANK_LINE.floorDrop)};
  float lambda = height * sqrt( ${f(BANK_LINE.halfLength ** 2)} + height * height ) / ${f(2 * BANK_LINE.halfLength)};
  float endWindow = pow2( saturate( 1.0 - pow4( overshoot / ${f(BANK_LINE.endRange)} ) ) );
  // Night pools (litNightPools): see NIGHT_POOLS in interiorLighting.ts.
  float poolDirect = 1.0;
  float poolBounce = 1.0;
#ifndef ${NIGHT_POOLS_OFF_DEFINE}
  {
    float poolNight = 1.0 - smoothstep( ${f(NIGHT_POOLS.nightBlueRatio)}, ${f(NIGHT_POOLS.dayBlueRatio)}, light.color.b / max( light.color.r, 1e-5 ) );
    if ( poolNight > 0.0 ) {
      float poolX = dot( x - viewMatrix[ 3 ].xyz, d );
      float poolBelow = height - above;
      float poolInside = 1.0 - smoothstep( ${f(NIGHT_POOLS.gridHalf)}, ${f(NIGHT_POOLS.gridHalf + 7)}, abs( poolX ) );
      float poolDeep = smoothstep( 0.5, ${f(NIGHT_POOLS.fullDepthBelow)}, poolBelow );
      poolDirect = 1.0 + ${f(NIGHT_POOLS.depth)} * poolNight * poolInside * poolDeep * cos( ${f((2 * Math.PI) / NIGHT_POOLS.pitch)} * poolX );
      poolDirect *= 1.0 - poolNight * smoothstep( -0.3, 0.3, -poolBelow );
      poolBounce = mix( 1.0, ${f(NIGHT_POOLS.bounce / BANK_LINE.floorBounce)}, poolNight );
    }
  }
#endif
  // Floor bounce: the slab under and around the receiver, lit by this row,
  // returned to a down-facing receiver (the roof deck, gantry and platform
  // undersides). Three slab taps across the rows, weighted 1:2:1.
  float bounce = 0.0;
#ifndef ${HALL_ENV_OFF_DEFINE}
  litHallFloor += light.color * millosBankSlab( light, w + above * up, d, up, height, lambda );
  litHallNight = max( litHallNight, 1.0 - smoothstep( ${f(NIGHT_POOLS.nightBlueRatio)}, ${f(NIGHT_POOLS.dayBlueRatio)}, light.color.b / max( light.color.r, 1e-5 ) ) );
#endif
  if ( hasBounce ) {
    vec3 across = viewMatrix[ 2 ].xyz * ( ${f(BANK_LINE.bounceSpread)} * above );
    vec3 wf = w + above * up;
    bounce = ${f(BANK_LINE.floorBounce)} * poolBounce * facingDown * (
      0.25 * millosBankSlab( light, wf - across, d, up, height, lambda ) +
      0.5 * millosBankSlab( light, wf, d, up, height, lambda ) +
      0.25 * millosBankSlab( light, wf + across, d, up, height, lambda ) );
  }
  float t0 = -${f(BANK_LINE.halfLength)};
  float t1 = ${f(BANK_LINE.halfLength)};
  if ( abs( nd ) > 1e-5 ) {
    float tz = -nw / nd;
    if ( nd > 0.0 ) t0 = max( t0, tz ); else t1 = min( t1, tz );
  } else if ( nw <= 0.0 ) {
    t1 = t0;
  }
  if ( t1 <= t0 ) {
    // Only the bounce reaches this face; it arrives from the slab below.
    incident.direction = -up;
    incident.color = light.color * ( bounce / max( facingDown, 0.05 ) ) * millosBankDeckPass( x );
    incident.visible = bounce > 0.0;
    return;
  }
  float r0 = sqrt( max( t0 * t0 + 2.0 * b * t0 + c, 1e-4 ) );
  float r1 = sqrt( max( t1 * t1 + 2.0 * b * t1 + c, 1e-4 ) );
  // Vector irradiance of the clipped segment, w * A - d * B. Its dot with n is
  // the exact scalar integral; its direction is where the light arrives from
  // on average, so RE_Direct's N.L against the NORMAL-MAPPED normal shades a
  // bevel as it would under a point light.
  float lineA = ( t1 + b ) / ( D * r1 ) - ( t0 + b ) / ( D * r0 );
  float lineB = ( b * t1 + c ) / ( D * r1 ) - ( b * t0 + c ) / ( D * r0 );
  vec3 lineVector = ( w * lineA - d * lineB ) * lambda;
  float ts = clamp( -b, t0, t1 );
  vec3 toLight = w + ts * d;
  float emit = ${f(BANK_LINE.uplight)} + ${f(1 - BANK_LINE.uplight)} * max( dot( toLight, up ) / max( length( toLight ), 1e-4 ), 0.0 );
  float perpWindow = light.distance > 0.0
    ? pow2( saturate( 1.0 - pow4( sqrt( perp2 ) / light.distance ) ) )
    : 1.0;
  // The row and the floor bounce as two directional equivalents, summed.
  float litDeckPass = 1.0;
#ifndef ${MEZZANINE_OFF_DEFINE}
  {
    // litMezzanine: see MEZZANINE_SHADE in interiorLighting.ts.
    vec3 litWorld = ( x - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
    float litT = ( ${f(MEZZANINE_SHADE.underside)} - litWorld.y ) / max( height - litWorld.y, 0.1 );
    if ( litT > 0.0 ) {
      float litRowZ = ( ( light.position - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) ).z;
      float litCrossZ = litWorld.z + litT * ( litRowZ - litWorld.z );
      litDeckPass = 1.0 - ${f(1 - MEZZANINE_SHADE.direct)} * ( 1.0 - smoothstep( ${f(MEZZANINE_SHADE.halfZ - MEZZANINE_SHADE.soft)}, ${f(MEZZANINE_SHADE.halfZ + MEZZANINE_SHADE.soft)}, abs( litCrossZ - ${f(MEZZANINE_SHADE.z)} ) ) )
        * ( 1.0 - smoothstep( ${f(MEZZANINE_SHADE.halfX - MEZZANINE_SHADE.soft)}, ${f(MEZZANINE_SHADE.halfX + MEZZANINE_SHADE.soft)}, abs( litWorld.x ) ) );
    }
  }
#endif
  vec3 arriving = lineVector * ( emit * endWindow * perpWindow * poolDirect * litDeckPass )
    - up * ( bounce / max( facingDown, 0.05 ) );
  float radiance = length( arriving );
  incident.direction = radiance > 1e-8 ? arriving / radiance : up;
  incident.color = light.color * radiance * millosBankDeckPass( x );${HALL_PLAN_BANK}
  incident.visible = radiance > 0.0;
}
#endif
#if NUM_POINT_LIGHTS > 0
void litUplightOptic( const in PointLight light, const in vec3 x, inout IncidentLight incident ) {
#ifdef ${UPLIGHT_ON_DEFINE}
  if ( abs( light.decay - ${UPLIGHT_DECAY.toFixed(4)} ) > 1e-4 ) return;
  vec3 toX = x - light.position;
  float rise = dot( toX, viewMatrix[ 1 ].xyz ) / max( length( toX ), 1e-4 );
  incident.color *= smoothstep( -0.15, 0.2, rise );
#endif
}
#endif
`;

const POINT_INCIDENT = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const BANK_CALL =
  ' millosBankIncident( pointLight, geometryPosition, nonPerturbedNormal, directLight );';
const UPLIGHT_CALL = ' litUplightOptic( pointLight, geometryPosition, directLight );';
const DIRECTIONAL_INCIDENT = 'getDirectionalLightInfo( directionalLight, directLight );';
const ROOF_TERM = `
		#ifndef USE_SHADOWMAP
		${SUN_ROOF_TERM}
		#endif
#if defined(MILLOS_HALL_DISTANCE) && UNROLLED_LOOP_INDEX == 0
    directLight.color *= 1. - .48 * fieldShade;
#endif
#if defined(MILLOS_ORBIT) && defined(USE_SHADOWMAP) && !defined(PHYSICAL) && !defined(MILLOS_NO_HALL_CACHE)
    {
      vec3 hp = (geometryPosition-viewMatrix[3].xyz)*mat3(viewMatrix);
      vec2 extent = vec2(40.,50.) - abs(hp.xz);
      if(min(extent.x,extent.y)>0. && hp.z>14. && hp.y<20.2) {
        vec3 hd = directLight.direction*mat3(viewMatrix);
        vec2 travel = (vec2(40.,50.)-sign(hd.xz)*hp.xz)/max(abs(hd.xz),vec2(.001));
        float path = min(travel.x,travel.y);
        vec3 glassHit = hp + hd * path;
        if(glassHit.y<20.2) {
          float clear = millosGlassGrid(glassHit,travel.x<travel.y,.04+.0046*path);
          float zone = smoothstep(14.,18.,hp.z)*smoothstep(0.,1.,min(extent.x,extent.y));
          directLight.color *= mix(vec3(1.),vec3(1.,.96,.88)*(.23+.77*clear),zone*millHallGain.x);
        }
      }
    }
#endif
		#ifdef MILLOS_CLOUD_RECEIVER
		directLight.color *= millosCloudSun( geometryPosition );
		#ifdef USE_SHADOWMAP
		// Only the celestial key. Covered points already have the roof, banks
		// and hall field. Leave their sky, PMREM and all local lights alone.
		if ( uRidgeSun.w > 0.0 ) {
			vec3 ridgeP = ( geometryPosition - viewMatrix[3].xyz ) * mat3( viewMatrix );
			// Only the playable disc has the measured high-sun clearance.
			// Terrain still needs the sky channel, and the castle sits beyond it.
			bool checkRidge = true;
			#ifndef MILLOS_RIDGE_TERRAIN
			checkRidge = uRidgeSun.y < 0.72 || dot(ridgeP.xz, ridgeP.xz) > ${f(SITE_LAYOUT.world.radius ** 2)};
			#endif
			float deckY = ${f(INDOOR_SKY.deckTop)} - ( abs( ridgeP.x ) - ${f(INDOOR_SKY.deckHalfCentre)} ) * ${f(Math.tan(INDOOR_SKY.deckPitch))};
			if ( checkRidge && ( abs(ridgeP.x) >= ${f(ROOF.maxX)} || abs(ridgeP.z) >= ${f(ROOF.maxZ)} || ridgeP.y >= deckY ) ) {
				vec2 ridgeExposure = millosRidgeLight( ridgeP );
				directLight.color *= ridgeExposure.x;
				#ifdef MILLOS_RIDGE_TERRAIN
				millosTerrainSky = ridgeExposure.y;
				#endif
			}
		}
		#endif
		#endif`;

// High, cloudy farm at noon: one MSAA sample on the hall roof yielded a NaN
// tangent-space normal with a finite geometric normal. Bloom spread that one
// texel across the frame. Check IEEE exponents before the lighting equations;
// the derivative-free materials and all valid mapped normals stay untouched.
const MAPPED_NORMAL_GUARD = /* glsl */ `
#if defined( USE_NORMALMAP_TANGENTSPACE ) && !defined( USE_TANGENT )
  if ( any( greaterThanEqual( floatBitsToUint( abs( normal ) ), uvec3( 0x7f800000u ) ) ) ) {
    normal = nonPerturbedNormal;
  }
#endif
`;
/**
 * SUN-FACING GATE (D-125). three shades direct light with the PERTURBED
 * normal, so relief (worldSurface ribs) on a surface facing AWAY from the sun
 * tilts some texels toward it, and the shadow map cannot stop it: a back-facing
 * surface is its own nearest caster. Measured at 17.25 it removes
 * specks on building edges, 0.06-0.21% of a frame; it does NOT touch the
 * ceiling's orange dashes, which are the purlins' sun-facing sides (see the
 * purlin rule below). Gated on the geometric normal, symmetric about zero so flat ground keeps full
 * sun down to an elevation of 1.7 degrees. It only ever removes light.
 * `MILLOS_SUN_BACKLIT` is foliage's opt-out (wrap and transmitted light);
 * `MILLOS_SUN_FACING_OFF` is the `litSunFacing` control's.
 */
export const SUN_BACKLIT_DEFINE = 'MILLOS_SUN_BACKLIT';
export const SUN_FACING_OFF_DEFINE = 'MILLOS_SUN_FACING_OFF';
export const SUN_FACING_BAND = 0.03;
const SUN_FACING_GATE = `
		#if !defined( ${SUN_BACKLIT_DEFINE} ) && !defined( ${SUN_FACING_OFF_DEFINE} )
		directLight.color *= smoothstep( -${f(SUN_FACING_BAND)}, ${f(SUN_FACING_BAND)}, dot( nonPerturbedNormal, directLight.direction ) );
		#endif`;

/**
 * ROOF BUILD-UP (D-125). A part that hangs in a roof's build-up defines
 * `MILLOS_SUN_OCCLUDED` as its own sun factor (the hall's purlins: 0 while the
 * roof-space term is on). No sun reaches such a part: a ray that lands 17 cm
 * under the deck crossed the deck's plane within 0.8 m of it, even at 12
 * degrees of elevation. The shadow map cannot say so. At that elevation the
 * deck is nearly edge-on to the light and its stored depth steps by more than
 * a purlin is deep, which lit the purlins' sun-facing sides in orange dashes at
 * 17.25, on the baseline too. The facing gate above cannot help: those sides
 * do face the sun.
 */
export const SUN_OCCLUDED_DEFINE = 'MILLOS_SUN_OCCLUDED';
const SUN_OCCLUDED_GATE = `
		#ifdef ${SUN_OCCLUDED_DEFINE}
		directLight.color *= ${SUN_OCCLUDED_DEFINE};
		#endif`;

/**
 * FACADE GLAZING PASSES LESS SUN THAN THE ROOFLIGHTS (term `litGlazing`,
 * authored off and compiled in only by `MILLOS_GLAZING_ON`). Proven on one page at 17.25: the key
 * off took `interior` from luma 108.8 to 75.9 and `milling` from 111.9 to
 * 81.0, so the hall stood brighter at dusk than at noon (95.3, 104.5) because a
 * 7 degree sun crossed the whole floor through the facade at full strength;
 * the banks' evening warmth moved it 3. A high sun enters through the
 * rooflights; a low one only through the facade, whose tinted, mullioned
 * solar-control glazing passes about `low`. Inside the shell (`litHallInside`)
 * the key takes `low` at a sun height (sine) of `lowAt` and below, rising to 1
 * by `fullAt`, so noon (0.62) is exact. Second form 0.4: at 0.55 `interior`
 * stood at linear luma 0.171 against noon's 0.160 (`milling` 0.183 against
 * 0.188); the low sun's whole share inside was about 0.062 of it.
 */
export const GLAZING = { low: 0.4, lowAt: 0.12, fullAt: 0.55 } as const;
export const GLAZING_ON_DEFINE = 'MILLOS_GLAZING_ON';
const GLAZING_GATE = `
		#ifdef ${GLAZING_ON_DEFINE}
		directLight.color *= mix( 1.0, mix( ${f(GLAZING.low)}, 1.0, smoothstep( ${f(GLAZING.lowAt)}, ${f(GLAZING.fullAt)}, dot( directLight.direction, viewMatrix[ 1 ].xyz ) ) ), litHallInside( geometryPosition, geometryNormal ) );
		#endif
		// litHallLowSun: the low sun's key gain is for the ground outdoors (HALL_FILL_UNDO.key).
		if ( litHallKey.x != 0.0 ) directLight.color *= 1.0 + litHallKey.x * litHallInside( geometryPosition, geometryNormal );${HALL_PLAN_SUN}`;

/** JS mirror of the gate: 0 at -0.03, 0.5 at 0, 1 at 0.03. */
export function sunFacingGate(nDotL: number): number {
  return THREE.MathUtils.smoothstep(nDotL, -SUN_FACING_BAND, SUN_FACING_BAND);
}

/** Declarations, appended so `PointLight` and `IncidentLight` already exist. */
export function patchInteriorLightingPars(source: string): string {
  if (source.includes(PARS_MARKER)) return source;
  return `${source}\n${PARS_GLSL}`;
}

/**
 * The point incident runs inside a single-line `#define` once punctual
 * compaction is installed, so the bank call is appended on that same line.
 * Without compaction it is appended after the stock call. Either way the
 * canonical call still occurs exactly once, which is what civic lamp shadows
 * split on.
 */
export function patchInteriorLightingBegin(source: string): string {
  if (source.includes(BANK_CALL.trim())) return source;
  if (source.split(POINT_INCIDENT).length !== 2 || source.split(DIRECTIONAL_INCIDENT).length !== 2)
    throw new Error(
      'Three light assembly changed; review interior line lights and roof occlusion.'
    );
  return (MAPPED_NORMAL_GUARD + HALL_PLAN_BEGIN + source)
    .replace(POINT_INCIDENT, `${POINT_INCIDENT}${BANK_CALL}${UPLIGHT_CALL}`)
    .replace(
      DIRECTIONAL_INCIDENT,
      `${DIRECTIONAL_INCIDENT}${ROOF_TERM}${SUN_FACING_GATE}${SUN_OCCLUDED_GATE}${GLAZING_GATE}`
    );
}

const INDOOR_SKY_MARKER = 'millosIndoorSkyVisibility( geometryPosition )';
const INDIRECT_DIFFUSE_CALL = 'RE_IndirectDiffuse( irradiance,';
const INDOOR_SKY_TERM = /* glsl */ `
#if defined( MILLOS_HALL_PROBE ) && defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
    vec3 localHallRadiance = radiance;
#endif
vec3 litHallReflect = vec3( 0.0 );
#if !defined( ${INDOOR_SKY_OFF_DEFINE} ) && defined( RE_IndirectDiffuse )
	{
		float millosSkyVisibility = ${INDOOR_SKY_MARKER};
		float litIndoor = 1.0 - millosSkyVisibility;
	#ifndef ${NIGHT_POOLS_OFF_DEFINE}
		// Roof-zone bounce (litNightPools item 3): see HALL_BOUNCE.
		{
			vec3 millosUp = viewMatrix[ 1 ].xyz;
			float millosHeight = dot( geometryPosition - viewMatrix[ 3 ].xyz, millosUp );
			float millosRoofZone = smoothstep( ${f(HALL_BOUNCE.zoneLow)}, ${f(HALL_BOUNCE.zoneHigh)}, millosHeight );
			float millosSees = 1.0 - max( dot( geometryNormal, millosUp ), 0.0 );
			millosSkyVisibility = mix( millosSkyVisibility, 1.0, ${f(HALL_BOUNCE.share)} * millosRoofZone * millosSees );
		}
	#endif
		irradiance *= millosSkyVisibility;
		iblIrradiance *= millosSkyVisibility;
	#if NUM_HEMI_LIGHTS > 0
		// litHallLowSun: indoors, give back the fill the low sun's hue step took (HALL_FILL_UNDO).
		if ( dot( abs( litHallFillSky ) + abs( litHallFillGround ), vec3( 1.0 ) ) > 0.0 ) {
			float litFillUp = 0.5 * dot( geometryNormal, hemisphereLights[ 0 ].direction ) + 0.5;
			irradiance += mix( litHallFillGround, litHallFillSky, litFillUp ) * ( millosSkyVisibility * litHallInside( geometryPosition, geometryNormal ) );
		}
	#endif
	#if defined( RE_IndirectSpecular )
		// D-124: under the roof the environment is the hall, not the open
		// sky. Dim what surfaces reflect by the same visibility as the fill
		// (0.3 deep inside), metals included.
		radiance *= millosSkyVisibility;
	#endif
	#ifndef ${HALL_ENV_OFF_DEFINE}
		// litHallEnv: the lit floor fills the lower half of an indoor view (HALL_ENV).
		float litInside = litHallInside( geometryPosition, geometryNormal );
		// At night what fill reaches indoors is not the night sky's blue: grey it
		// (the pale cyan bands on the milling pipes rode this, through the metals'
		// multiple-scattering term below, which takes the irradiance).
		irradiance = mix( irradiance, vec3( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), litIndoor * litHallNight );
	#if defined( RE_IndirectSpecular )
		// Nor does a pipe deep in the hall mirror the night sky: there its
		// reflection is the lit hall alone (litHallReflect, below).
		radiance *= 1.0 - litIndoor * litHallNight;
	#endif
		if ( litInside > 0.0 ) {
			vec3 litUp = viewMatrix[ 1 ].xyz;
			vec3 litFloorRadiance = litHallFloor * ${f(HALL_ENV.floorAlbedo / Math.PI)};
			float litHeight = dot( geometryPosition - viewMatrix[ 3 ].xyz, litUp );
			float litSide = 1.0 - abs( dot( geometryNormal, litUp ) );
			irradiance += litFloorRadiance * ( ${f(Math.PI / 2)} * litInside * litSide * ( 1.0 - smoothstep( ${f(HALL_ENV.sideCeiling - 1.5)}, ${f(HALL_ENV.sideCeiling)}, litHeight ) ) );
		#if defined( STANDARD ) && defined( USE_ENVMAP )
			vec3 litRay = reflect( -geometryViewDir, geometryNormal );
			float litSeesFloor = 1.0 - smoothstep( -0.5, 0.25, dot( litRay, litUp ) );
			litSeesFloor = mix( litSeesFloor + ${f(HALL_ENV.roofShare)} * ( 1.0 - litSeesFloor ), ${f((1 + HALL_ENV.roofShare) / 2)}, material.roughness );
			litHallReflect = litFloorRadiance * ( min( litIndoor, litInside ) * litSeesFloor );
		#endif
		}
	#endif
	#ifndef ${MEZZANINE_OFF_DEFINE}
		{
			// litMezzanine: what the gallery deck hides from a receiver under it.
			vec3 litDeckWorld = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
			float litUnderDeck = ( 1.0 - smoothstep( ${f(MEZZANINE_SHADE.underside - 0.3)}, ${f(MEZZANINE_SHADE.underside)}, litDeckWorld.y ) )
				* ( 1.0 - smoothstep( ${f(MEZZANINE_SHADE.halfX)}, ${f(MEZZANINE_SHADE.halfX + MEZZANINE_SHADE.soft)}, abs( litDeckWorld.x ) ) )
				* ( 1.0 - smoothstep( ${f(MEZZANINE_SHADE.halfZ)}, ${f(MEZZANINE_SHADE.halfZ + MEZZANINE_SHADE.soft)}, abs( litDeckWorld.z - ${f(MEZZANINE_SHADE.z)} ) ) );
			float litDeckKeep = 1.0 - ${f(1 - MEZZANINE_SHADE.indirect)} * litUnderDeck;
			irradiance *= litDeckKeep;
		#if defined( RE_IndirectSpecular )
			radiance *= litDeckKeep;
			litHallReflect *= litDeckKeep;
		#endif
		}
	#endif
	}
#endif
#if defined( STANDARD ) && defined( RE_IndirectSpecular )
	// D-124: the PMREM no longer feeds diffuse irradiance (see
	// patchDiffuseEnvironment), so a metal's multiple-scattering compensation,
	// which three weights by iblIrradiance, would have lost its light. Give it
	// the sky fill, weighted so dielectrics (whose diffuse already took that
	// fill) gain almost nothing: m^4 is 1 for a metal, 0.06 at 0.5, 0 at 0.15.
	iblIrradiance += irradiance * pow4( metalnessFactor );
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	{
		// D-124: dielectrics reflect at scene.environmentIntensity, which
		// SceneEnvironmentIBL sets so a ROUGH surface's sheen matches the
		// hemisphere fill (about 0.5 by day). A SMOOTH one is a mirror and must
		// show the sky at the brightness the bands (and the dome) have, level 1:
		// litDomeGain lifts it there, blended in by smoothness. Matte surfaces
		// (roughness >= 0.92) and metals (adopted at their own envMapIntensity)
		// are left exact. Replaces a fixed 1 + 1.55 lift (to 0.77).
		float millosDielectricSpec = ( 1.0 - metalnessFactor ) * ( 1.0 - smoothstep( 0.45, 0.92, roughnessFactor ) );
		float litDomeGain = metalnessFactor < 0.6 ? clamp( 1.0 / max( envMapIntensity, 1e-3 ), 1.0, 4.0 ) : 1.0;
		radiance *= mix( 1.0, litDomeGain, millosDielectricSpec );
	}
#endif
#if defined( RE_IndirectSpecular )
	radiance += litHallReflect;
#endif

// The long windows, roof lanterns and shadow under the sifting floor give the
// room its own indirect field. Weight the sky and PMREM already present (zero
// in, zero out). No second sun, unshadowed additive light or exposure change.
// MILLOS_PLAIN_HALL isolates this term on a held frame. D-063 stays independent.
#if defined( STANDARD ) && ( !defined( PHYSICAL ) || defined( MILLOS_PORTRAIT ) ) && defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular ) && NUM_DIR_LIGHTS > 0 && !defined( MILLOS_PLAIN_HALL ) && !defined( ${INDOOR_SKY_DEFINE} )
	{
		vec3 p = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
		vec2 wall = vec2( ${f(ROOF.maxX - INDOOR_SKY.inset)}, ${f(ROOF.maxZ - INDOOR_SKY.inset)} ) - abs( p.xz );
		float ceiling = ${f(INDOOR_SKY.deckTop)} - ( abs( p.x ) - ${f(INDOOR_SKY.deckHalfCentre)} ) * ${f(Math.tan(INDOOR_SKY.deckPitch))};
		float inside = min( min( wall.x, wall.y ), ceiling - 0.18 - p.y );
		if ( inside > 0.0 ) {
			float room = smoothstep( 0.0, 1.6, inside );
			vec3 n = geometryNormal * mat3( viewMatrix );
			float day = smoothstep( 0.16, 1.8, directionalLights[ 0 ].color.g );
#ifndef PHYSICAL
			// Six roof lights. Broader penumbra at the slab than on the top deck.
			vec2 sky = vec2( abs( abs( p.x ) - 15.0 ), min( abs( p.z ), abs( abs( p.z ) - 26.0 ) ) );
			float blur = 1.0 + 0.24 * ( ceiling - p.y );
			vec2 aperture = vec2( 4.5, 5.5 ) - sky;
			float lantern = smoothstep( -blur, 0.6 * blur, min( aperture.x, aperture.y ) );
			float reach = max( abs( p.x ) - 21.5, abs( p.z - ${f(SITE_LAYOUT.factory.zones.sifting)} ) - 5.5 );
			float cover = ( 1.0 - smoothstep( -2.4, 2.5, reach ) ) * ( 1.0 - smoothstep( 8.45, 8.85, p.y ) );
			float up = saturate( 0.55 + 0.45 * n.y );
			// Raking light across the enamel, cool shade in the gallery, warm
			// reflected light on the working faces of the mill and packing rows.
			float window = saturate( 0.45 + dot( n, vec3( 0.52, 0.14, 0.3 ) ) );
			// Separate banks of four mills and three packers. The remaining
			// spill into the aisle fades before the next station's centre.
			bool mills = p.z > 0.0;
			float row = mills ? ${f(SITE_LAYOUT.factory.zones.milling)} : ${f(SITE_LAYOUT.factory.zones.packing)};
			float start = mills ? ${f(SITE_LAYOUT.machines.rollerMills[0].position[0])} : ${f(SITE_LAYOUT.machines.packers[0].position[0])};
			float pitch = mills ? ${f(SITE_LAYOUT.machines.rollerMills[1].position[0] - SITE_LAYOUT.machines.rollerMills[0].position[0])} : ${f(SITE_LAYOUT.machines.packers[1].position[0] - SITE_LAYOUT.machines.packers[0].position[0])};
			float number = clamp( floor( ( p.x - start ) / pitch + 0.5 ), 0.0, mills ? 3.0 : 2.0 );
			vec2 delta = p.xz - vec2( start + pitch * number, row + 0.75 );
			float apron = ( 1.0 - smoothstep( 3.5, 15.8, dot( delta, delta ) ) ) * ( 1.0 - smoothstep( 3.0, 5.7, p.y ) );
			vec3 northLight = vec3( 0.42, 0.57, 0.84 ) + vec3( 0.61, 0.65, 0.63 ) * window;
			northLight += vec3( 0.68, 0.79, 0.96 ) * ( lantern * up );
			vec3 bounce = mix( vec3( 0.52, 0.74, 1.02 ), northLight, day );
			bounce += mix( vec3( 9.4, 7.95, 6.15 ), vec3( 0.94, 0.76, 0.59 ), day )
				* ( apron * ( 1.0 - abs( n.y ) ) * ( 0.58 + 0.42 * window ) );
			bounce *= mix( vec3( 1.0 ), vec3( 0.43, 0.54, 0.66 ), cover * up );
			vec3 fill = mix( vec3( 1.0 ), bounce, room );
#if defined( MILLOS_HALL_CACHE ) && !defined( MILLOS_NO_HALL_CACHE )
#ifdef MILLOS_ORBIT
            // Preserve the key spectrum, including lunar blue. Occlusion only
            // intercepts sky fill, never direct lamps or the bounced key itself.
            float shield = room * vHallLight.y * millHallGain.x;
            fill *= mix(vec3(1.),vec3(.31,.43,.61),shield);
            vec3 sourceLight = directionalLights[0].color;
            float moon = smoothstep(.0,.20,sourceLight.b-sourceLight.r);
            vec3 tint = mix(vec3(1.,.90,.76),vec3(.57,.79,1.),moon);
            float facing = clamp(.67 - .49*n.y + .28*dot(n,directionalLights[0].direction*mat3(viewMatrix)),.12,1.);
            vec3 orbitBounce = millHallGain.x * room * vHallLight.x * sourceLight * tint * facing;
#else
            // The bake is tied to the western glazing at 17:00. Fade into
            // the analytic sky outside that solar arc, even if time jumps.
            vec3 key = directionalLights[0].direction * mat3(viewMatrix);
            float solar = smoothstep(0.94,0.997,dot(key, vec3(-0.838396,0.161119,0.520704)));
            vec3 uvw = (p + vec3(40.,0.,16. - ${f(SITE_LAYOUT.factory.zones.milling)})) / vec3(80.,12.,32.);
            float edge = min(12. - p.y,16. - abs(p.z - ${f(SITE_LAYOUT.factory.zones.milling)}));
            float blend = room * solar * smoothstep(0.,3.,edge) * smoothstep(0.06,0.6,directionalLights[0].color.r);
            if(blend>0.0){
                // Offset towards open space to keep occupied voxels out of the gather.
                vec4 gather = texture(hallRadiance,uvw + n * vec3(.009,.06,.022));
                float skyBlock = smoothstep(.18,.85,gather.a);
                fill *= mix(vec3(1.),vec3(.49,.61,.79),blend*skyBlock);
                vec3 sunlit = gather.rgb * directionalLights[0].color * vec3(1.0,.79,.52);
                float receive = clamp(.63 - .46*n.y - .24*n.x, .12, 1.);
                irradiance += sunlit * (blend * receive * 2.65);
            }
#endif
#endif
			irradiance *= fill;
			iblIrradiance *= fill;
#if defined(MILLOS_ORBIT) && !defined(MILLOS_NO_HALL_CACHE)
            irradiance += orbitBounce;
#endif
#endif
            // The enclosed gallery has its own ceiling below the roof lights.
            // Fold both consoles onto one half-desk. These are diffuse area
            // returns, evaluated only inside the glazing, including on skin.
            vec3 booth = p - vec3(${f(CONTROL_ROOM.x)}, ${f(GALLERY_DECK_TOP)}, ${f(CONTROL_ROOM.z)});
            if (all(lessThan(abs(booth-vec3(0.,1.51,2.30)), vec3(2.72,1.52,2.30)))) {
                vec3 localNormal = vec3(booth.x < 0. ? -n.x : n.x, n.yz);
                booth.x = abs(booth.x);
                // Dark cabinet recess and a soft contact band below the desk.
                float desk = (1.-smoothstep(2.35,2.58,booth.x)) *
                    (1.-smoothstep(.43,.69,abs(booth.z-3.045)));
                float shield = 1.-desk*(1.-smoothstep(.72,.855,booth.y));
                float coverGain = mix(.24,.62,shield);
#ifdef MILLOS_PORTRAIT
                // ART A3: this shade is not taken from the neck and hands, so not from the face.
                coverGain = mix(coverGain,1.,uArtA3);
#endif
                irradiance *= coverGain;
                iblIrradiance *= coverGain;
                // The side panes see the hall roof lanterns above the sill.
                // Blend both sides at the aisle instead of flipping a hard
                // directional light at x=0. The rear wall faces the mill.
                float sideSky = .5*(abs(n.x)+localNormal.x*smoothstep(.0,2.55,booth.x));
                float glassSky = smoothstep(.25,1.26,booth.y)*(.22+.78*day);
                float glazing = max(0.,.19+.56*sideSky+.31*n.z+.33*n.y);
                vec3 stripRay = vec3(booth.x<.8?0.:1.6,2.905,clamp(booth.z,.68,3.92))-booth;
                float invRange = inversesqrt(1.+dot(stripRay,stripRay));
                float batten = max(0.,dot(localNormal,stripRay))*max(0.,stripRay.y)
                    * invRange*invRange*invRange;
                vec3 field = vec3(4.35,4.07,3.78)*batten;
                field += vec3(1.02,1.47,2.08)*glassSky*glazing;
                field += vec3(.94,.86,.76)*day*max(0.,.48*sideSky+.33*n.y-.75*n.z);
                // A screened panel emits forward, never through its back.
                // Integrate over a broad source so the keys pick up the glass.
                float col = booth.x < .76 ? 0. : ${f(CONTROL_ROOM.wing)};
                vec3 panel = vec3(col, col==0.?1.21:1.39,col==0.?3.19:3.075)-booth;
                float frontal = max(0.,dot(localNormal,panel))*smoothstep(0.,.18,panel.z);
                float screenLight = frontal/(.24+dot(panel,panel));
                field += vec3(.39,1.71,2.12)*screenLight;
                // Upper moisture and scale glass sits above the wing
                // stations. Its cool return reaches upward-facing cheeks,
                // rims and sleeves. The lower monitor screens the desk.
                vec3 upperPanel = vec3(${f(CONTROL_ROOM.wing)},1.766,3.213)-booth;
                float upperFace = max(0.,dot(localNormal,upperPanel))
                    *smoothstep(.0,.19,upperPanel.z)*smoothstep(.91,1.26,booth.y);
                field += vec3(.48,1.47,2.06)*upperFace/(.28+dot(upperPanel,upperPanel));
                // Oak return on wrists and the underside of the jaw. The
                // receiver must face down towards the lit writing surface.
                vec3 oakRay = vec3(0.,.85,clamp(booth.z,2.56,3.5))-booth*vec3(0.,1.,1.);
                float oakReturn = max(0.,dot(localNormal,oakRay))*smoothstep(.0,.16,-oakRay.y)
                    / (.24+dot(oakRay,oakRay));
                field += vec3(.94,.59,.35)*oakReturn*(1.-smoothstep(2.2,2.54,booth.x));
                // Project the specular ray onto the actual three diffusers.
                // Their reflected widths broaden with roughness and distance.
                #ifdef USE_ENVMAP
                if (roughnessFactor < .83) {
                    vec3 reflected = reflect(-geometryViewDir,geometryNormal)*mat3(viewMatrix);
                    // The gallery glass starts at the sill and ends below
                    // the pelmet. Resolve its transom on polished hardware,
                    // averaging the thin line away on brushed finishes.
                    if (metalnessFactor > .1) {
                        vec2 origin = p.xz - vec2(${f(CONTROL_ROOM.x)},${f(CONTROL_ROOM.z + CONTROL_ROOM.depth * 0.5)});
                        vec2 toPane = vec2(${f(CONTROL_ROOM.width * 0.5 - 0.07)},${f(CONTROL_ROOM.depth * 0.5 - 0.07)})-sign(reflected.xz)*origin;
                        vec2 dist = toPane/max(abs(reflected.xz),vec2(.001));
                        float path = max(.0,min(dist.x,dist.y));
                        float h = booth.y+path*reflected.y;
                        float width = .014+roughnessFactor*roughnessFactor*path;
                        float opening = smoothstep(-width,width,min(h-.51,2.76-h));
                        float rail = (1.-smoothstep(.0,.035+width,abs(h-2.38)))*.035/(.035+width);
                        float gain = shield*metalnessFactor*(1.-smoothstep(.35,.83,roughnessFactor));
                        radiance += vec3(.54,.79,1.07)*gain*opening*(1.-rail)*(.12+.88*day);
                    }
                    if (reflected.y > .025 && stripRay.y > .02) {
                        float travel = stripRay.y/reflected.y;
                        vec2 ceilingHit = abs(p.xz-vec2(${f(CONTROL_ROOM.x)},${f(CONTROL_ROOM.z + 2.3)})+reflected.xz*travel);
                        float dx = min(ceilingHit.x,abs(ceilingHit.x-1.6));
                        float blurWidth = .012+roughnessFactor*roughnessFactor*travel;
                        float edge = max(dx-.1275,ceilingHit.y-1.62);
                        float strip = (1.-smoothstep(-blurWidth,blurWidth,edge))/(1.+6.*blurWidth);
                        // Thirteen brass dividers at 270 mm centres. Resolve
                        // them in glass; blend to their coverage in enamel.
                        float web = abs(fract(ceilingHit.y/.27+.5)-.5)*.27;
                        float bar = 1.-smoothstep(.0,.015+blurWidth,web);
                        strip *= 1.-mix(bar,.0556,smoothstep(.01,.12,blurWidth));
                        radiance += vec3(3.8,3.15,2.29)*strip*shield*(1.-smoothstep(.55,.83,roughnessFactor));
                    }
                }
                #endif
                vec3 lamp = vec3(.672,1.314,2.95)-booth;
                float cone = max(0.,dot(localNormal,lamp))*smoothstep(.04,.31,lamp.y);
                field += vec3(2.6,1.57,.62)*cone/(.061+dot(lamp,lamp)*2.6);
                #ifdef MILLOS_PORTRAIT
                // Portrait diffusion and the world skin wrap both scatter
                // this irradiance again. Keep the local return single-pass.
                // ART A3: its strength without its green, which the hands do not have.
                irradiance += mix(field,vec3(dot(field,vec3(.2126,.7152,.0722))),uArtA3)*(.32*shield);
                #else
                irradiance += field*shield;
                #endif
            }
			#if defined(USE_ENVMAP) && !defined(PHYSICAL)
				// Intersect the reflected ray with the first wall. The glazing is
				// broken up by iron piers and diffuses as the finish roughens.
				if ( roughnessFactor < 0.87 ) {
					vec3 ray = reflect( -geometryViewDir, geometryNormal ) * mat3( viewMatrix );
					vec2 t = ( vec2( ${f(ROOF.maxX)}, ${f(ROOF.maxZ)} ) - sign( ray.xz ) * p.xz ) / max( abs( ray.xz ), vec2( 0.001 ) );
					vec3 hit = p + min( t.x, t.y ) * ray;
					float along = t.x < t.y ? hit.z + 50.0 : hit.x + 40.0;
					float bay = abs( fract( along * 0.05 ) - 0.5 );
					float spread = roughnessFactor * roughnessFactor;
					float pane = smoothstep( 0.0, 0.065 + 0.32 * spread, 0.49 - bay );
					float glass = smoothstep( -8.0 * spread, 1.7 + 9.0 * spread, min( hit.y - 0.8, 20.5 - hit.y ) );
					float band = 1.0 - smoothstep( 0.35, 1.55 + 6.0 * spread, abs( hit.y - 15.6 ) );
					vec3 light = mix( vec3( 0.39, 0.81, 1.4 ), vec3( 1.94, 2.23, 2.63 ), day );
					vec3 reflection = vec3( 0.34, 0.38, 0.44 ) + light * ( pane * glass );
					reflection += mix( vec3( 3.15, 2.25, 1.6 ), vec3( 1.43, 1.33, 1.25 ), day ) * ( pane * band );
					// The polished steel already resolves the outdoor PMREM. Give
					// that return less gain, particularly at grazing angles on the slab.
					float peak = max( max( radiance.r, radiance.g ), radiance.b );
					float gloss = ( 1.0 - smoothstep( 0.29, 0.87, roughnessFactor ) ) * ( 1.0 - 0.68 * metalnessFactor );
					float weight = room * gloss * ( 0.93 - 0.67 * abs( n.y ) ) / ( 1.0 + peak );
					radiance *= mix( vec3( 1.0 ), reflection, weight );
#if defined(MILLOS_ORBIT) && !defined(MILLOS_NO_HALL_CACHE)
                    // Glazing in the reflected view, including the warm/cool
                    // split between key-facing windows and the opposite wall.
                    float hall = millHallGain.x * room * gloss * smoothstep(14.,20.,p.z);
                    float crossbar = millosGlassGrid(hit,t.x<t.y,.09+spread*2.4);
                    float alignment = max(dot(ray,directionalLights[0].direction*mat3(viewMatrix)),0.);
                    float streak = alignment*alignment;
                    vec3 glint = mix(vec3(.11,.19,.36),vec3(.48,.72,1.14),day)
                        + sourceLight * tint * (streak + 3.*streak*streak*streak);
                    float steel = hall * (.22+.78*metalnessFactor);
                    radiance *= 1.-.46*steel*glass*(1.-crossbar);
                    radiance += steel*(crossbar*glint + orbitBounce*.26);
#endif
				}
			#endif
		}
	}
#endif
#if defined( MILLOS_HALL_PROBE ) && defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
    // The local PMREM already contains the roof, glazing and lit deck.
    // Keep the hall's diffuse lighting and skip the synthetic sky correction.
    radiance = localHallRadiance;
#endif
${HALL_PLAN_END}${HALL_ALARM_END}`;

/**
 * Prepended to `lights_fragment_end`, before anything reads the indirect
 * diffuse. The `#include <lights_fragment_end>` line that six material hooks
 * anchor on is untouched, so they still land after it.
 */
export function patchIndoorSkyEnd(source: string): string {
  if (source.includes(INDOOR_SKY_MARKER)) return source;
  if (source.split(INDIRECT_DIFFUSE_CALL).length !== 2)
    throw new Error('Three light assembly changed; review the indoor sky visibility term.');
  return `${pavingBounceText()}${INDOOR_SKY_TERM}${source}`;
}

const IBL_DIFFUSE_LINE = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
const IBL_DIFFUSE_MARKER = 'litDiffuseEnvironment';

/**
 * D-124: THE PMREM IS A REFLECTION, NOT A FILL.
 *
 * three draws a standard material's diffuse sky light from the PMREM at
 * `scene.environmentIntensity`, the SAME number that sets what it reflects. So
 * the scene could not have reflections without flooding every shadow: the
 * intensity was held at 0.3 and the fill topped up with an ambient and a
 * hemisphere stacked on it (three fills, sun/shade 3.4 at noon). The diffuse
 * read is removed here for every program; the hemisphere light, whose colours
 * `SceneEnvironmentIBL` derives from the same sky, is the only daylight fill.
 * It also saves one cube-UV fetch per lit fragment. `getIBLIrradiance` stays
 * defined for injections that call it (the hall glazing does).
 */
export function patchDiffuseEnvironment(source: string): string {
  if (source.includes(IBL_DIFFUSE_MARKER)) return source;
  if (source.split(IBL_DIFFUSE_LINE).length !== 2)
    throw new Error('Three environment chunk changed; review the diffuse environment removal.');
  return source.replace(
    IBL_DIFFUSE_LINE,
    `// ${IBL_DIFFUSE_MARKER}: diffuse sky light comes from the hemisphere fill only.`
  );
}

// UniformsUtils clones the built-in uniform set for every material. This
// immutable volume is owned by the renderer, never by an individual machine.
class HallVolume extends THREE.Data3DTexture {
  override clone(): this {
    return this;
  }
}

// Project the key onto site east. Hour angle advances nonlinearly in
// this coordinate; the baker spaces the seven directions uniformly in it.
// Two trilinear vertex fetches, one interpolated pair, no per-pixel lookups.
const ORBIT_PARS = /* glsl */ `
#if defined(MILLOS_ORBIT) && !defined(PHYSICAL) && NUM_DIR_LIGHTS > 0 && !defined(MILLOS_NO_HALL_CACHE)
struct DirectionalLight { vec3 direction; vec3 color; };
uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
uniform highp sampler3D hallOrbit;
uniform vec2 millHallGain;
varying vec2 vHallLight;
#endif
`;
const ORBIT_GATHER = /* glsl */ `
#if defined(MILLOS_ORBIT) && !defined(PHYSICAL) && NUM_DIR_LIGHTS > 0 && !defined(MILLOS_NO_HALL_CACHE)
{
  vHallLight = vec2(0.);
  vec3 p = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
  p.z -= ${f(SITE_LAYOUT.factory.zones.milling)};
  vec3 edge = vec3(40.,12.,16.) - abs(p);
  if(millHallGain.x>0. && min(min(edge.x,edge.y),edge.z)>0. && p.y>-.1){
    vec3 n = normalize(transformedNormal)*mat3(viewMatrix);
    vec3 uv = clamp(p + .72*n + vec3(40.,0.,16.),vec3(.5),vec3(79.5,11.5,31.5)) / vec3(80.,12.,64.);
    vec4 a = textureLod(hallOrbit,uv,0.);
    vec4 b = textureLod(hallOrbit,uv+vec3(0.,0.,.5),0.);
    vec3 key = directionalLights[0].direction * mat3(viewMatrix);
    float u = clamp(3. - dot(key.xz,vec2(.93969262,-.34202014))*3.10582854,0.,6.);
    vec4 w = max(1.-abs(vec4(0.,1.,2.,3.)-u),0.);
    vec3 v = max(1.-abs(vec3(4.,5.,6.)-u),0.);
    float fade = smoothstep(0.,3.,min(edge.x,min(edge.y,edge.z)));
    // bake-hall-light.mjs packs return flux at 4x for UNORM8. Decode it
    // before lighting. The eighth channel is independent sky occlusion.
    float flux = .25 * (dot(w,a) + dot(v,b.xyz));
    vHallLight = fade*vec2(flux*smoothstep(.02,.14,key.y),smoothstep(.12,.72,b.w));
  }
}
#endif
`;

function hallTexture(encoded: string, depth: number): HallVolume {
  const data = Uint8Array.from(atob(encoded.trim()), (c) => c.charCodeAt(0));
  const texture = new HallVolume(data, 80, 12, depth);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function installHallVolume(mode: string): void {
  const standard = THREE.ShaderLib.standard;
  if (standard.uniforms.hallRadiance || standard.uniforms.hallOrbit) return;
  const reference = mode === 'vertex' ? null : hallTexture(hallCache, 32);
  const orbit = mode === '1' ? null : hallTexture(orbitCache, 64);
  if (orbit) bindHallReturn(orbit);
  // Plain vectors keep their identity across ShaderLib's per-material clones.
  const strength = visualTerm('hallBounce');
  const gain = {
    get x() {
      return strength.value;
    },
    y: 0,
  };
  const define = orbit ? '#ifndef MILLOS_REFERENCE_HALL\n#define MILLOS_ORBIT\n#endif\n' : '';
  // WebGLPrograms maps both material classes to physical in r186. Only
  // MeshPhysicalMaterial defines PHYSICAL, so it compiles the gather out.
  for (const lib of [standard, THREE.ShaderLib.physical]) {
    if (reference) lib.uniforms.hallRadiance = { value: reference };
    if (orbit) {
      lib.uniforms.hallOrbit = { value: orbit };
      lib.uniforms.millHallGain = { value: gain };
      const anchor = '#include <project_vertex>';
      lib.vertexShader =
        define + ORBIT_PARS + lib.vertexShader.replace(anchor, anchor + ORBIT_GATHER);
    }
    lib.fragmentShader = '#define MILLOS_HALL_CACHE\n' + define + lib.fragmentShader;
  }
}

/** Install after `installPunctualLightCulling`, before any program compiles. */
export function installInteriorLighting(hybrid = false): void {
  THREE.ShaderChunk.lights_fragment_maps = patchDiffuseEnvironment(
    THREE.ShaderChunk.lights_fragment_maps
  );
  // Choose the shader layout before the first compilation. Keep the single-hour
  // reference and independent emitter-only diagnostics available.
  const params = new URLSearchParams(globalThis.location?.search);
  const mode = params.get('hallGI') ?? (hybrid ? 'vertex' : null);
  if (mode === '1' || mode === 'vertex' || mode === 'compare') installHallVolume(mode);
  if ((params.get('spill') ?? (hybrid ? '1' : '0')) === '1') installEmitterField();
  const begin = patchInteriorLightingBegin(THREE.ShaderChunk.lights_fragment_begin);
  THREE.ShaderChunk.lights_pars_begin = patchInteriorLightingPars(
    THREE.ShaderChunk.lights_pars_begin
  );
  THREE.ShaderChunk.lights_fragment_begin = begin;
  THREE.ShaderChunk.lights_fragment_end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
  installHallFillUniforms();
}

/** Every lit built-in shader, and custom ones built later from `UniformsLib.lights`. */
const HALL_FILL_SHADERS = ['standard', 'physical', 'lambert', 'phong', 'toon'] as const;

/** Share `HALL_FILL_UNDO` (by reference) with every lit built-in material's uniforms. */
export function installHallFillUniforms(): void {
  const add = (uniforms: Record<string, THREE.IUniform> | undefined) => {
    if (!uniforms || uniforms.litHallFillSky) return;
    uniforms.litHallFillSky = { value: HALL_FILL_UNDO.sky };
    uniforms.litHallFillGround = { value: HALL_FILL_UNDO.ground };
    uniforms.litHallKey = { value: HALL_FILL_UNDO.key };
    if (artOn('B6lights')) uniforms.litAlarm = { value: HALL_ALARM };
  };
  for (const name of HALL_FILL_SHADERS) add(THREE.ShaderLib[name]?.uniforms);
  add(THREE.UniformsLib.lights as unknown as Record<string, THREE.IUniform>);
}
