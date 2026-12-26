import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { TARMAC_NORMAL_PER_TILE, generateTarmacNormal } from '../../textures/tarmacNormal';
import { generateConcrete } from '../../textures/concrete';
import { artOn } from '../../runtime/artSwitches';
import { YARD_PAVING_TINT } from '../terrain/terrainTypes';
import { markSurfaceSubstrate, markWetGround, PINNED_PROFILE_KEY } from '../../utils/worldSurface';

/**
 * THE TRUCK-YARD GROUND STACK. Yard, dock apron and approach road all sit on
 * `EXTERIOR_LAYERS.ground` with the terrain, so polygonOffset alone decides
 * which is drawn where they overlap:
 *
 *   terrain `exteriorBase` +6  >  shuttle turnaround `exteriorMid` +3
 *     >  yard 0  >  apron = road `exteriorTop` -1  >  paint `exteriorOverlay` -4
 *
 * All three were at 0 once their offsets were lost in a refactor, so the apron
 * and the road tied with the yard they lie on and z-fought across the whole
 * dock front. The yard is left UNBIASED on purpose rather than restored to
 * `exteriorMid`: the village shuttle turnaround in `CommunityLife.tsx` was
 * added afterwards at `exteriorMid` and overlaps the shipping yard, so a +3
 * yard would tie with it. Apron and road share -1 because they never overlap.
 *
 * Anything painted ON the apron or the road must be biased in front of -1:
 * a label 1 cm up with no bias of its own loses to a -1 surface beyond about
 * 5.5 m. `SceneText surface="painted-ground"` is that material.
 *
 * `yardGroundStack.test.ts` pins this ordering against the real terrain and
 * turnaround sources.
 */
export const YARD_GROUND_DEPTH = {
  yard: { polygonOffset: false },
  apron: {
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorTop.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorTop.units,
  },
  road: {
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorTop.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorTop.units,
  },
} as const;

/**
 * Tyre tracks and oil stains (`YardWearMarks.tsx`) are paint-class: they cross
 * yard, apron and the paint already there, so they take the paint's bias and
 * never write depth, which lets them blend over a guide line rather than tie
 * with it.
 */
export const YARD_WEAR_DEPTH = {
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  depthWrite: false,
  transparent: true,
} as const;

const cloneYardTexture = (
  source: THREE.Texture,
  repeatX: number,
  repeatY: number
): THREE.Texture => {
  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = Math.max(source.anisotropy, 8);
  return texture;
};

// The yard and the dock apron are poured slabs: their TILINGS opt into the
// `slab` world-surface profile (joints and per-pour tone, `concreteSlab.ts`).
// The shared sources stay `paving`, because they also tile the roads.
const YARD_TARMAC_NORMAL_BASE = generateTarmacNormal(512);
const YARD_TARMAC_MAP = markSurfaceSubstrate(
  cloneYardTexture(PROCEDURAL_TEXTURES.yardTarmacColor, 18, 18),
  'slab'
);
// The yard's concrete: the kept aggregate map lifted to #9a968d by
// `YARD_PAVING_TINT` (= `YARD_CONCRETE_GAIN`). The terrain's hardstanding
// channel uses the same map and the same colour object, so the two never seam.
const YARD_TARMAC_ROUGHNESS = cloneYardTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 18, 18);
// endGround: broomed and worn concrete is flat to a few tenths of a millimetre, so the
// slab takes a third of what the chippings of a road do.
// ART endGround: the 1 and the 0.32 go when endGround is on for good.
const FINER = TARMAC_NORMAL_PER_TILE;
const YARD_RELIEF = artOn('endGround') ? 0.13 : 0.32;
const YARD_TARMAC_NORMAL = cloneYardTexture(YARD_TARMAC_NORMAL_BASE, 18 * FINER, 18 * FINER);
const YARD_TARMAC_NORMAL_SCALE = new THREE.Vector2(YARD_RELIEF, YARD_RELIEF);
// ART A8: the terrain's road channel holds water as well as this.
const ROAD_TARMAC_MAP = markWetGround(
  cloneYardTexture(PROCEDURAL_TEXTURES.tarmacColor, 4, 28),
  0.62
);
const ROAD_TARMAC_ROUGHNESS = cloneYardTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 4, 28);
const ROAD_TARMAC_NORMAL = cloneYardTexture(
  YARD_TARMAC_NORMAL_BASE,
  // A stone is as long as it is wide: the tile is 4 m by 4.3 m.
  FINER === 1 ? 4 : 14,
  FINER === 1 ? 28 : 105
);
const ROAD_TARMAC_NORMAL_SCALE = new THREE.Vector2(0.4, 0.4);
const APRON_CONCRETE_MAP = markSurfaceSubstrate(
  // finPaving: the shared concrete is drawn as tiles 40 cm across. An apron is poured,
  // and its real joints are the slab profile's.
  // ART finPaving: the tiled one goes when finPaving is on for good.
  cloneYardTexture(
    artOn('finPaving')
      ? generateConcrete(256, 256, false, false)
      : PROCEDURAL_TEXTURES.concreteColor,
    6,
    5
  ),
  'slab'
);
const APRON_CONCRETE_ROUGHNESS = cloneYardTexture(PROCEDURAL_TEXTURES.concreteRoughness, 6, 5);

// The shared linear gain keeps the authored yard and its terrain perimeter
// on the same weathered aggregate finish. Lighting alone governs the night.
export const YARD_TARMAC_SURFACE = {
  userData: { [PINNED_PROFILE_KEY]: 'exteriorSlab' },
  color: YARD_PAVING_TINT,
  map: YARD_TARMAC_MAP,
  normalMap: YARD_TARMAC_NORMAL,
  normalScale: YARD_TARMAC_NORMAL_SCALE,
  roughnessMap: YARD_TARMAC_ROUGHNESS,
  roughness: 1,
  metalness: 0,
  ...YARD_GROUND_DEPTH.yard,
} as const;
export const ROAD_TARMAC_SURFACE = {
  color: '#ffffff',
  map: ROAD_TARMAC_MAP,
  normalMap: ROAD_TARMAC_NORMAL,
  normalScale: ROAD_TARMAC_NORMAL_SCALE,
  roughnessMap: ROAD_TARMAC_ROUGHNESS,
  roughness: 1,
  metalness: 0,
  ...YARD_GROUND_DEPTH.road,
} as const;
export const APRON_CONCRETE_SURFACE = {
  userData: { [PINNED_PROFILE_KEY]: 'exteriorSlab' },
  // Held at white: the apron is the tone reference for the terrain's
  // concrete zone (blue/red 0.81, green/red 0.944).
  color: '#ffffff',
  map: APRON_CONCRETE_MAP,
  roughnessMap: APRON_CONCRETE_ROUGHNESS,
  roughness: 0.92,
  metalness: 0,
  ...YARD_GROUND_DEPTH.apron,
} as const;

/** One yard lane dash: width across the lane, length along it (`OptimizedStripeInstances`). */
export const YARD_LANE_STRIPE_SIZE = [0.15, 4] as const;

/**
 * The yard lanes' dashes, in yard space (each yard group sits on its dock's
 * wall line, `originZ`, and its lanes run outward from it).
 *
 * Every lane used to start with a dash at yard z = 0: centred ON the wall
 * line, so 2 m of it lay under the hall's plinth and slab, 1 cm below the slab
 * and carrying the paint's -4 bias. At grazing angles it beat the slab and
 * drew as bright dash fragments on the hall floor (final3 med-12 packing).
 * The lanes start at their second dash now. The shipping east lane has no 10
 * and 20 (the dispatch reservation in front of the flour-pallet bays).
 */
export const YARD_LANE_STRIPES = {
  shippingEast: { x: 18, originZ: 50, zs: [30, 40] },
  shippingWest: { x: -18, originZ: 50, zs: [10, 20, 30, 40] },
  receivingWest: { x: -18, originZ: -50, zs: [-10, -20, -30, -40] },
  receivingEast: { x: 18, originZ: -50, zs: [-10, -20, -30, -40] },
} as const;
