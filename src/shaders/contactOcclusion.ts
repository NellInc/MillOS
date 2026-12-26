/**
 * Contact occlusion without a screen-space pass (`shdContact`).
 *
 * A top-down survey of the static world is rendered ONCE after load
 * (`ContactOcclusionBake.tsx`), turned into an occlusion map of the GROUND,
 * and sampled by every lit built-in material in `aomap_fragment`. Per frame it
 * costs one bilinear fetch per up-facing lit fragment and no pass, no render
 * target and no draw.
 *
 * The map holds, per texel: R = how much of the sky the ground there loses to
 * the things standing on or hanging over it, G = the ground's own height. Only
 * up-facing receivers within a few centimetres of G take R: the slab round a
 * pallet's foot and under a tank on its saddles darkens, the pallet's top, a
 * wall, a tank's shell and a mezzanine do not.
 *
 * HOW THE GROUND IS FOUND. The top surface, opened (eroded then dilated) by a
 * 6 m square, keeps every surface wider than that (slabs, decks, roads, the hall
 * floor, terrain) and drops everything narrower (pallets, drums, bollards,
 * machines, tanks, posts). What was dropped stands on the ground. A second
 * survey from below, kept only above the ground, finds each thing's underside,
 * so a tank on saddles or a table is an overhang and a rail at hand height is
 * neither.
 *
 * HOW IT DARKENS. Each texel's occupancy is blurred with two Gaussians: a
 * narrow one for things standing on the ground (the contact line) and a wide
 * one for tall things and broad overhangs (the open sky they take). A blur is
 * a smooth function of what is there, so a texel-wide rail or post that the
 * survey catches in beads is weighed by its area and fades out, and an outline
 * cannot cut the darkening off along a texel staircase. The first build of
 * this term (2026-12-09) gated the receiver against the texel's TOP: the slab
 * under a tank took nothing and the slab beside it took full occlusion, a
 * second wavy edge inside every tank shadow, and it read hand rails as grounded
 * walls (dark bands along every railing in `tank-farm`).
 *
 * Unbaked, or with the term off, the shared texture binds nothing; a sampler
 * with nothing bound reads 0, which is "open", so the receiver is inert.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';
import { sunReachPars } from './sunReach';

export const CONTACT_BAKE = {
  /** World x of the region's west edge (the village sits at x -190). */
  originX: -250,
  /** World z of the region's north edge. */
  originZ: -200,
  /** Region side, metres: 440 m over 2048 texels is 21.5 cm a texel. */
  size: 440,
  resolution: 2048,
  /** Height window. Above 19 m is the hall roof (underside 21.6 m) and is cut. */
  yMin: -20,
  yMax: 19,
  /**
   * Opening radius, texels: a 29-texel (6.2 m) square. Wider surfaces are
   * ground; narrower ones stand on it. The tank-farm tanks (about 5 m) stand.
   */
  groundRadius: 14,
  /**
   * Second opening, texels (a 2.4 m square), of what stands: a surface that
   * survives it and lies within `slabRise` of the ground is a slab, a pad or a
   * path, not a thing standing, so its edge never reads as a kerb-high wall.
   */
  slabRadius: 5,
  slabRise: 0.6,
  /** The survey from below keeps only what lies at least this far above the ground. */
  peelGap: 0.08,
  /** Top and underside this close: no underside of its own, a solid column. */
  solidEps: 0.03,
  /** A ground receiver takes the full term within this of the ground, none past `gateFar`. */
  gateNear: 0.12,
  gateFar: 0.3,
  /** Below this the occlusion is dropped, so open ground reads exactly unchanged. */
  floor: 0.015,
  max: 0.8,
} as const;

/**
 * What one texel contributes to the two blurs. All heights in metres; `under`
 * is null when the survey from below found nothing above the ground there.
 * `groundNear` is the highest ground within the opening radius: a top no
 * higher than that is the clipped corner of a surface the opening kept (a
 * building's corner that a square cannot reach), not a thing standing.
 */
export const OCCUPANCY = {
  /** Height above the ground over which a thing goes from nothing to a full contact line. */
  contactRise: [0.08, 0.5],
  /** Lift of the underside over which a thing stops counting as standing. */
  groundedLift: [0.25, 0.45],
  /** Height over which a standing thing reaches full broad occlusion. */
  wideRise: [0.4, 2.0],
  /** Lift over which an overhang's broad occlusion fades out. */
  overhangLift: [1.5, 5.0],
  /** Body thickness over which an overhang counts: rails and wires are not roofs. */
  overhangBody: [0.1, 0.6],
  /**
   * endNight: what hangs low over the floor (a belt, a bench, a table) covers it like something
   * standing there. The broad blur alone spread a belt a metre wide so thin that the floor right
   * under it lost a seventh of its light, where a lit ceiling leaves about half. Share of the tight
   * blur it takes, and the lift over which that goes.
   */
  lowCover: artOn('endNight') ? 0.85 : 0,
  lowLift: [0.95, 1.7],
  /** A top within this of the nearby ground is a clipped surface, not a thing. */
  surfaceEps: 0.15,
  /**
   * Gaussian sigmas, metres, and the weight of each blur in the final
   * occlusion. The contact sigma is as tight as the 21.5 cm texel allows: a
   * bollard or a drum covers one to three texels, and a wider blur spread its
   * area so thin that it took 1-2% at its foot.
   */
  contactSigma: 0.3,
  wideSigma: 1.6,
  contactGain: 0.8,
  wideGain: 0.6,
} as const;

/**
 * Share of the occlusion applied to DIRECT light (`shdContactDirect`). Fill
 * alone moved a sunlit foot by 1-2% at noon (`c1`: drum and sack bases in
 * `logistics-close`), because the sun is most of the light there; the slab under
 * the tanks, in shade, moved 16-32%. A part of the occlusion on direct light is
 * what URP's SSAO calls its direct-lighting strength (0.25 by default): a
 * stand-in for the occlusion a shadow map 7-10 cm a texel cannot resolve at a
 * foot, not a second sun shadow.
 */
export const CONTACT_DIRECT = 0.35;

/**
 * The silos' feet (`shdSiloFoot`). The survey cuts everything above 19 m and a
 * vertical wall has no area seen from above, so a 32 m silo leaves nothing in
 * the bake and its foot met the paving bare. Five known cylinders get an
 * analytic ring instead: half the sky lost at the wall, falling off over about
 * a metre, exactly zero beyond `reach` and outside the silo row's box.
 */
export const SILO_FOOT = {
  centres: SITE_LAYOUT.machines.silos.map(({ position }) => [position[0], position[2]] as const),
  radius: SITE_LAYOUT.machineDimensions.silo[0] / 2,
  baseY: 0,
  peak: 0.5,
  falloff: 1.2,
  fade: [3, 5] as const,
  /** Receivers this far above or below the base take none. */
  gate: 0.3,
} as const;

/** The silo foot occlusion at a ground point, on the CPU (tests). */
export function siloFootOcclusion(x: number, y: number, z: number): number {
  if (Math.abs(y - SILO_FOOT.baseY) > SILO_FOOT.gate) return 0;
  let occ = 0;
  for (const [cx, cz] of SILO_FOOT.centres) {
    const d = Math.hypot(x - cx, z - cz) - SILO_FOOT.radius;
    if (d < -0.2 || d >= SILO_FOOT.fade[1]) continue;
    const t = Math.min(
      1,
      Math.max(0, (d - SILO_FOOT.fade[0]) / (SILO_FOOT.fade[1] - SILO_FOOT.fade[0]))
    );
    const fade = 1 - t * t * (3 - 2 * t);
    occ = Math.max(occ, SILO_FOOT.peak * Math.exp(-Math.max(d, 0) / SILO_FOOT.falloff) * fade);
  }
  return occ;
}

const siloBox = (() => {
  const xs = SILO_FOOT.centres.map(([x]) => x);
  const zs = SILO_FOOT.centres.map(([, z]) => z);
  const pad = SILO_FOOT.radius + SILO_FOOT.fade[1];
  return [
    Math.min(...xs) - pad,
    Math.max(...xs) + pad,
    Math.min(...zs) - pad,
    Math.max(...zs) + pad,
  ];
})();

const smooth = (edge: readonly [number, number], x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge[0]) / (edge[1] - edge[0])));
  return t * t * (3 - 2 * t);
};

/** The occupancy pass, on the CPU, for tests and for reasoning about a case. */
export function contactOccupancy(
  top: number,
  ground: number,
  under: number | null,
  groundNear = ground,
  slab = ground
): { contact: number; wide: number } {
  const base = Math.max(ground, Math.min(slab, ground + CONTACT_BAKE.slabRise));
  const height = top - base;
  if (!(height > CONTACT_BAKE.peelGap) || top <= groundNear + OCCUPANCY.surfaceEps) {
    return { contact: 0, wide: 0 };
  }
  const solid = under === null || under > top - CONTACT_BAKE.solidEps;
  const lift = solid ? 0 : Math.max(0, under - ground);
  const grounded = 1 - smooth(OCCUPANCY.groundedLift, lift);
  const body = solid ? height : top - (under as number);
  const overhang =
    (1 - smooth(OCCUPANCY.overhangLift, lift)) * smooth(OCCUPANCY.overhangBody, body);
  return {
    contact:
      grounded * smooth(OCCUPANCY.contactRise, height) +
      (1 - grounded) *
        OCCUPANCY.lowCover *
        (1 - smooth(OCCUPANCY.lowLift, lift)) *
        smooth(OCCUPANCY.overhangBody, body),
    wide: grounded * smooth(OCCUPANCY.wideRise, height) + (1 - grounded) * overhang,
  };
}

/** Final occlusion from the two blurred occupancies (what the last bake pass writes). */
export function contactOcclusionFrom(contact: number, wide: number): number {
  const occ = 1 - (1 - OCCUPANCY.contactGain * contact) * (1 - OCCUPANCY.wideGain * wide);
  const lifted = (occ - CONTACT_BAKE.floor) / (1 - CONTACT_BAKE.floor);
  return Math.min(CONTACT_BAKE.max, Math.max(0, lifted));
}

const f = (value: number) => (Number.isInteger(value) ? `${value}.0` : `${value}`);
const edge = (pair: readonly [number, number]) => `${f(pair[0])}, ${f(pair[1])}`;

/**
 * `ShaderLib` uniforms are deep-cloned into every material at compile time,
 * and `cloneUniforms` drops render-target textures. One texture whose clone is
 * itself survives that, so every material shares the one bound below.
 */
class SharedExternalTexture extends THREE.ExternalTexture {
  clone(): this {
    return this;
  }
}

export const shdContactTexture = new SharedExternalTexture(null);
shdContactTexture.name = 'shdContactMap';

/** The same trick for numbers. */
class SharedVector2 extends THREE.Vector2 {
  clone(): this {
    return this;
  }
}

/** x = the direct-light share (`shdContactDirect`), y = the silo foot strength (`shdSiloFoot`). */
export const shdContactParams = new SharedVector2(CONTACT_DIRECT, 1);

/** Region uv of a world point (what the receiver computes). */
export function contactUv(x: number, z: number): [number, number] {
  return [
    (x - CONTACT_BAKE.originX) / CONTACT_BAKE.size,
    (z - CONTACT_BAKE.originZ) / CONTACT_BAKE.size,
  ];
}

const SILO_RINGS = SILO_FOOT.centres
  .map(
    ([x, z]) =>
      `shdFoot = max( shdFoot, shdSiloRing( length( shdWorld.xz - vec2( ${f(x)}, ${f(z)} ) ) - ${f(SILO_FOOT.radius)} ) );`
  )
  .join('\n\t');

const RECEIVER_GUARD = 'defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )';

// Receiver notes (kept out of the GLSL, which ships):
// - One bilinear fetch carries both the occlusion and the ground height. The
//   ground is continuous except at real steps (a deck's edge, a kerb), where
//   nothing stands by construction and the occlusion is already 0.
// - World from view: view = R * world + t, so world = R^T * ( view - t ).
// - Fill in full; direct light by `shdContactParams.x` (`CONTACT_DIRECT`). A
//   material compiled without the uniform reads 0 there: fill only.
// - Up-facing receivers only (normal y above about 0.95): walls, tank shells and
//   silo shoulders sample the plan-view field along a near-vertical line and
//   drew sawtooth teeth at its texel edges.
const RECEIVER_PARS = /* glsl */ `
#if ${RECEIVER_GUARD}
uniform sampler2D shdContactMap;
uniform vec2 shdContactParams;
float shdSiloRing( float d ) {
	if ( d < -0.2 || d >= ${f(SILO_FOOT.fade[1])} ) return 0.0;
	return ${f(SILO_FOOT.peak)} * exp( - max( d, 0.0 ) / ${f(SILO_FOOT.falloff)} ) * ( 1.0 - smoothstep( ${f(SILO_FOOT.fade[0])}, ${f(SILO_FOOT.fade[1])}, d ) );
}
float shdSiloFoot( vec3 shdWorld ) {
	if ( shdWorld.x < ${f(siloBox[0])} || shdWorld.x > ${f(siloBox[1])} || shdWorld.z < ${f(siloBox[2])} || shdWorld.z > ${f(siloBox[3])} ) return 0.0;
	if ( abs( shdWorld.y - ${f(SILO_FOOT.baseY)} ) > ${f(SILO_FOOT.gate)} ) return 0.0;
	float shdFoot = 0.0;
	${SILO_RINGS}
	return shdFoot * shdContactParams.y;
}
float shdContactOcclusion( vec3 shdWorld, vec3 shdWorldNormal ) {
	float shdUp = smoothstep( 0.93, 0.98, shdWorldNormal.y );
	if ( shdUp <= 0.0 ) return 0.0;
	vec2 shdUv = ( shdWorld.xz - vec2( ${f(CONTACT_BAKE.originX)}, ${f(CONTACT_BAKE.originZ)} ) ) / ${f(CONTACT_BAKE.size)};
	if ( any( lessThan( shdUv, vec2( 0.0 ) ) ) || any( greaterThan( shdUv, vec2( 1.0 ) ) ) ) return 0.0;
	vec2 shdMap = texture2D( shdContactMap, shdUv ).rg;
	float shdBaked = shdMap.r * ( 1.0 - smoothstep( ${f(CONTACT_BAKE.gateNear)}, ${f(CONTACT_BAKE.gateFar)}, abs( shdWorld.y - shdMap.g ) ) );
	return ( 1.0 - ( 1.0 - shdBaked ) * ( 1.0 - shdSiloFoot( shdWorld ) ) ) * shdUp;
}
${sunReachPars(CONTACT_BAKE)}#endif
`;

const RECEIVER_APPLY = /* glsl */ `
#if ${RECEIVER_GUARD}
	{
		vec3 shdWorld = ( - vViewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
		float shdOcc = shdContactOcclusion( shdWorld, normal * mat3( viewMatrix ) );
		reflectedLight.indirectDiffuse *= 1.0 - shdOcc;
		#if defined( STANDARD )
		reflectedLight.indirectSpecular *= 1.0 - shdOcc * 0.6;
		#endif
		float shdDirect = 1.0 - shdContactParams.x * shdOcc;
		reflectedLight.directDiffuse *= shdDirect;
		reflectedLight.directSpecular *= shdDirect;
	}
#endif
`;

const RECEIVER_MARK = 'shdContactOcclusion';

/** Append the receiver to three's ambient-occlusion chunks and share the map. Idempotent. */
export function installContactOcclusion(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  if (!chunks.aomap_pars_fragment.includes(RECEIVER_MARK)) {
    chunks.aomap_pars_fragment = `${chunks.aomap_pars_fragment}\n${RECEIVER_PARS}`;
  }
  if (!chunks.aomap_fragment.includes(RECEIVER_MARK)) {
    chunks.aomap_fragment = `${chunks.aomap_fragment}\n${RECEIVER_APPLY}`;
  }
  // `physical` is a merged copy of `standard`, so each needs its own entry.
  for (const id of ['standard', 'physical', 'lambert', 'phong'] as const) {
    THREE.ShaderLib[id].uniforms.shdContactMap = { value: shdContactTexture };
    THREE.ShaderLib[id].uniforms.shdContactParams = { value: shdContactParams };
  }
}

// ---------------------------------------------------------------------------
// Bake shaders. Positions are placed directly in clip space from world xz, so
// the camera passed to `render` serves only for culling.

const BAKE_DEFINES = `
#define SHD_BAKE_ORIGIN vec2( ${f(CONTACT_BAKE.originX)}, ${f(CONTACT_BAKE.originZ)} )
#define SHD_BAKE_SIZE ${f(CONTACT_BAKE.size)}
#define SHD_BAKE_YMIN ${f(CONTACT_BAKE.yMin)}
#define SHD_BAKE_YMAX ${f(CONTACT_BAKE.yMax)}
#define SHD_BAKE_RES ${CONTACT_BAKE.resolution}
`;

export const HEIGHT_VERTEX = /* glsl */ `
${BAKE_DEFINES}
#include <common>
#include <batching_pars_vertex>
varying float shdBakeY;
void main() {
	#include <batching_vertex>
	vec4 shdW = vec4( position, 1.0 );
	#ifdef USE_BATCHING
		shdW = batchingMatrix * shdW;
	#endif
	#ifdef USE_INSTANCING
		shdW = instanceMatrix * shdW;
	#endif
	shdW = modelMatrix * shdW;
	shdBakeY = shdW.y;
	vec2 shdUv = ( shdW.xz - SHD_BAKE_ORIGIN ) / SHD_BAKE_SIZE;
	float shdDepth = ( shdW.y - SHD_BAKE_YMIN ) / ( SHD_BAKE_YMAX - SHD_BAKE_YMIN );
	#ifndef SHD_FROM_BELOW
		shdDepth = 1.0 - shdDepth;
	#endif
	gl_Position = vec4( shdUv * 2.0 - 1.0, shdDepth * 2.0 - 1.0, 1.0 );
}
`;

// `SHD_PEEL`: keep only what lies above the ground below; no ground, nothing kept.
export const HEIGHT_FRAGMENT = /* glsl */ `
varying float shdBakeY;
#ifdef SHD_PEEL
uniform sampler2D shdBakeBelow;
#endif
void main() {
	#ifdef SHD_PEEL
		vec2 shdBelow = texelFetch( shdBakeBelow, ivec2( gl_FragCoord.xy ), 0 ).rg;
		if ( shdBelow.g < 0.5 || shdBakeY < shdBelow.r + ${f(CONTACT_BAKE.peelGap)} ) discard;
	#endif
	gl_FragColor = vec4( shdBakeY, 1.0, 0.0, 1.0 );
}
`;

export const QUAD_VERTEX = /* glsl */ `
void main() {
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/** One axis of an erosion (min) or dilation (max); the first pass maps empty to far below. */
export const MORPH_FRAGMENT = /* glsl */ `
${BAKE_DEFINES}
uniform sampler2D shdSrc;
uniform ivec2 shdStep;
uniform float shdDilate;
uniform float shdFromTop;
uniform int shdRadius;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	float v = shdDilate > 0.5 ? -1.0e4 : 1.0e4;
	for ( int k = - ${CONTACT_BAKE.groundRadius}; k <= ${CONTACT_BAKE.groundRadius}; k ++ ) {
		if ( abs( k ) > shdRadius ) continue;
		ivec2 q = clamp( p + shdStep * k, ivec2( 0 ), ivec2( SHD_BAKE_RES - 1 ) );
		vec2 s = texelFetch( shdSrc, q, 0 ).rg;
		float y = ( shdFromTop > 0.5 && s.g < 0.5 ) ? -1000.0 : s.r;
		v = shdDilate > 0.5 ? max( v, y ) : min( v, y );
	}
	gl_FragColor = vec4( v, 1.0, 0.0, 1.0 );
}
`;

/** `contactOccupancy` in GLSL: R = the narrow (contact) channel, G = the broad one. */
export const OCCUPANCY_FRAGMENT = /* glsl */ `
uniform sampler2D shdTop;
uniform sampler2D shdGround;
uniform sampler2D shdGroundNear;
uniform sampler2D shdUnder;
uniform sampler2D shdSlab;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	vec2 t = texelFetch( shdTop, p, 0 ).rg;
	float g = texelFetch( shdGround, p, 0 ).r;
	float near = texelFetch( shdGroundNear, p, 0 ).r;
	vec2 u = texelFetch( shdUnder, p, 0 ).rg;
	float slab = texelFetch( shdSlab, p, 0 ).r;
	float h = t.r - max( g, min( slab, g + ${f(CONTACT_BAKE.slabRise)} ) );
	if ( t.g < 0.5 || h <= ${f(CONTACT_BAKE.peelGap)} || t.r <= near + ${f(OCCUPANCY.surfaceEps)} ) {
		gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
		return;
	}
	bool solid = u.g < 0.5 || u.r > t.r - ${f(CONTACT_BAKE.solidEps)};
	float lift = solid ? 0.0 : max( u.r - g, 0.0 );
	float grounded = 1.0 - smoothstep( ${edge(OCCUPANCY.groundedLift)}, lift );
	float body = solid ? h : t.r - u.r;
	float overhang = ( 1.0 - smoothstep( ${edge(OCCUPANCY.overhangLift)}, lift ) ) * smoothstep( ${edge(OCCUPANCY.overhangBody)}, body );
	float contact = grounded * smoothstep( ${edge(OCCUPANCY.contactRise)}, h )${
    OCCUPANCY.lowCover > 0
      ? ` + ( 1.0 - grounded ) * ${f(OCCUPANCY.lowCover)} * ( 1.0 - smoothstep( ${edge(OCCUPANCY.lowLift)}, lift ) ) * smoothstep( ${edge(OCCUPANCY.overhangBody)}, body )`
      : ''
  };
	float wide = grounded * smoothstep( ${edge(OCCUPANCY.wideRise)}, h ) + ( 1.0 - grounded ) * overhang;
	gl_FragColor = vec4( contact, wide, 0.0, 1.0 );
}
`;

const TEXEL = CONTACT_BAKE.size / CONTACT_BAKE.resolution;
/** Blur half-width in texels: three of the wide sigma. */
export const BLUR_RADIUS = Math.ceil((3 * OCCUPANCY.wideSigma) / TEXEL);

/**
 * One axis of the two Gaussians (R narrow, G broad). The second axis also
 * writes the final map: R = occlusion, G = the ground height.
 */
export const BLUR_FRAGMENT = /* glsl */ `
${BAKE_DEFINES}
uniform sampler2D shdSrc;
uniform sampler2D shdGround;
uniform ivec2 shdStep;
uniform float shdFinal;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy );
	vec2 shdInvSigma2 = vec2( ${f(1 / (OCCUPANCY.contactSigma / TEXEL) ** 2)}, ${f(1 / (OCCUPANCY.wideSigma / TEXEL) ** 2)} );
	vec2 sum = vec2( 0.0 );
	vec2 weight = vec2( 0.0 );
	for ( int k = - ${BLUR_RADIUS}; k <= ${BLUR_RADIUS}; k ++ ) {
		float x = float( k );
		vec2 w = exp( -0.5 * x * x * shdInvSigma2 );
		ivec2 q = clamp( p + shdStep * k, ivec2( 0 ), ivec2( SHD_BAKE_RES - 1 ) );
		sum += w * texelFetch( shdSrc, q, 0 ).rg;
		weight += w;
	}
	vec2 b = sum / weight;
	if ( shdFinal > 0.5 ) {
		float occ = 1.0 - ( 1.0 - ${f(OCCUPANCY.contactGain)} * b.x ) * ( 1.0 - ${f(OCCUPANCY.wideGain)} * b.y );
		occ = clamp( ( occ - ${f(CONTACT_BAKE.floor)} ) / ${f(1 - CONTACT_BAKE.floor)}, 0.0, ${f(CONTACT_BAKE.max)} );
		gl_FragColor = vec4( occ, texelFetch( shdGround, p, 0 ).r, 0.0, 1.0 );
	} else {
		gl_FragColor = vec4( b, 0.0, 1.0 );
	}
}
`;
