/**
 * How standing wheat is lit and how it moves (E7). One material draws every
 * stage of the crop at every distance, with a depth twin for its shadow.
 *
 * It sways on the valley's shared wind, gathers at the reel of whichever
 * combine works its plot, takes that combine's lamps at night, and is green
 * while it is short, so new growth ripens as it rises.
 */
import * as THREE from 'three';
import { FEED_REACH, GRAIN_FEED } from '../scenery/harvestStraw';
import { receiveHarvestLight } from '../scenery/harvestLights';
import { artOn } from '../../runtime/artSwitches';
import { applyWindShader } from '../scenery/WindDriver';
import { WHEAT_CUTOFF, wheatAtlas } from './wheatAtlas';

/** The height that takes the whole sway, and its share of the valley's wind there. ART E6: the second of each pair goes when E6 is on for good. */
const BEND = { heightRef: 1.25, strengthScale: artOn('E6') ? 1.2 : 0.62 };
/** Most the tips can lean from the wind, metres, for bounds. */
export const WHEAT_SWAY = artOn('E6') ? 0.7 : 0.35;

/** Ripeness of the crop as `WheatPlot` last coloured it: only among gold is short growth painted green. */
export const WHEAT_RIPE = { value: 1 };

/** `millosOffset` is the shared wind's push on this vertex, already in patch space. */
const REEL = `  // Short growth stands stiffer than a ripe crop.
  float wheatRise = length( millosM1 ) * length( millosCol1 );
  millosOffset *= min( wheatRise, 1.0 );
  // The shared bend takes one scale for all three axes; a narrow patch has two.
  millosOffset *= millosScaleSq / max( vec3( millosScaleSq, dot( millosCol1, millosCol1 ), dot( millosCol2, millosCol2 ) ), 1e-5 );
  // The rows just ahead of the knife lean into the reel. Both plots share this
  // draw's order of roots; anything else in this material stands clear of it.
  vec4 feed = abs( modelMatrix[ 3 ].z - uFeedNorth.w ) < 0.01 ? uFeedNorth : uFeedSouth;
  if ( abs( modelMatrix[ 3 ].z - feed.w ) < 0.01 && float( gl_InstanceID ) >= feed.x && feed.z != 0.0 ) {
    float reach = abs( ( instanceMatrix * vec4( position, 1.0 ) ).z - feed.y );
    float pull = feed.z * ( 1.0 - smoothstep( 0.0, ${FEED_REACH.toFixed(4)}, reach ) );
    float gathering = abs( pull );
    millosOffset *= 1.0 - gathering;
    float lift = position.y * wheatRise;
    millosOffset.xz += -0.24 * pull * lift * vec2( millosCol0.z, millosCol2.z ) / millosScaleSq;
    transformed.y *= 1.0 - 0.6 * gathering;
  }
  transformed += millosOffset;`;

/**
 * The crop looks for its shadows just above its ears: trees and the combine shade
 * it, and its own sheaves do not. At its full height every sheaf stands in the
 * shadow of the next, and the whole field goes brown in sunshine. The dark
 * between real straws is in the plants' own colours, by height.
 */
const ABOVE_EARS = `#ifdef USE_SHADOWMAP
          // Low has no shadows, and without them three.js declares no worldPosition.
          worldPosition.y += max( 0.0, 1.42 - position.y ) * vWheatRise;
        #endif
        #include <shadowmap_vertex>`;

function bend(material: THREE.Material, cacheKey: string) {
  applyWindShader(material, { ...BEND, cacheKey });
  const sway = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    sway.call(material, shader, renderer);
    shader.uniforms.uFeedNorth = GRAIN_FEED.north;
    shader.uniforms.uFeedSouth = GRAIN_FEED.south;
    shader.vertexShader =
      'uniform vec4 uFeedNorth, uFeedSouth;\n' +
      shader.vertexShader.replace('  transformed += millosOffset;', REEL);
  };
}

/**
 * Dry straw lets light through: what faces away from the sun is dim, not black.
 * Turns `normal` toward the sun until it takes at least `least` of it.
 */
const lightThrough = (least: number) => /* glsl */ `
        #if NUM_DIR_LIGHTS > 0
          normal = normalize( normal + directionalLights[ 0 ].direction
            * max( 0.0, ${least.toFixed(2)} - dot( normal, directionalLights[ 0 ].direction ) ) );
        #endif`;

/** ART finFields: the first of each pair goes when finFields is on for good. */
const EVENING = artOn('finFields');
/**
 * ART endFarm: straw keeps its own colour in the shade. The evening takes the gold out
 * of the straw because the sun brings it; what stands in shade has only the blue sky,
 * and came out the grey of ash. There the straw's own colour is given back, and the
 * light that comes through the sunlit ears beside it is warm.
 */
const WARM_SHADE = EVENING && artOn('endFarm');
/**
 * At the rim of a straw thinner than a pixel its colour is read from beyond its edge and can be
 * less than nothing: a black speck, and a white one as soon as something is divided by it.
 */
const NO_DARKER_THAN_SOIL =
  'diffuseColor.rgb = max( diffuseColor.rgb, vec3( 0.03, 0.022, 0.01 ) ); ';
/** Added to the cache key of whatever takes `standingLight`. */
export const EVENING_KEY = EVENING ? (WARM_SHADE ? '_evening_warm2' : '_evening') : '';
/**
 * The light in a stand, after `normal` is set. Ripe straw is pale and waxy: a low sun
 * already brings the gold, and gold ears under it burnt like embers. So as the sun goes
 * down the straw gives its own colour up, and lets less of the sun round to the far side,
 * which leaves each ear a lit edge and a shaded one. Nothing changes under a high sun.
 */
export const standingLight = (least: number) =>
  EVENING
    ? /* glsl */ `
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 toSun = directionalLights[ 0 ].direction;
          float lowSun = ( 1.0 - smoothstep( 0.2, 0.56, dot( toSun, viewMatrix[ 1 ].xyz ) ) )
            * smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) );
          normal = normalize( normal + toSun
            * max( 0.0, mix( ${least.toFixed(2)}, ${(least * 0.45).toFixed(3)}, lowSun ) - dot( normal, toSun ) ) );
          vec3 straw = dot( diffuseColor.rgb, vec3( 0.34, 0.52, 0.14 ) ) * vec3( 1.02, 1.08, 0.84 );
          ${WARM_SHADE ? NO_DARKER_THAN_SOIL + 'strawKept = diffuseColor.rgb;' : ''}
          diffuseColor.rgb = mix( diffuseColor.rgb, straw, 0.7 * lowSun );
          ${WARM_SHADE ? 'strawKept = min( strawKept / diffuseColor.rgb, vec3( 4.0 ) );' : ''}
        }
        #endif`
    : lightThrough(least);
/** The open sky on the ears that stand in shade, under the same low sun. */
export const strawSky = (fragment: string) =>
  EVENING
    ? (WARM_SHADE ? 'vec3 strawKept = vec3( 1.0 );\n' + fragment : fragment).replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.indirectDiffuse *= ${WARM_SHADE ? 'strawKept + vec3( 1.05, 0.5, 0.02 )' : '1.0 + vec3( 0.5, 0.24, 0.04 )'}
            * ( 1.0 - smoothstep( 0.2, 0.56, dot( directionalLights[ 0 ].direction, viewMatrix[ 1 ].xyz ) ) )
            * smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) );
        #endif`
      )
    : fragment;

/**
 * What a gust does to the light on the ears. With the gust field (E6) it runs from
 * a lull to a front, so it is counted from the middle. ART E6: the second goes when E6 is on for good.
 */
const GUST_LIGHT = artOn('E6')
  ? '( millosPush - 0.36 ) * min( 0.85 + uWindStrength, 1.2 )'
  : 'millosGust * uWindStrength';

let crop: THREE.MeshLambertMaterial | undefined;
let shade: THREE.MeshDepthMaterial | undefined;

export function wheatMaterial(): THREE.MeshLambertMaterial {
  if (crop) return crop;
  crop = new THREE.MeshLambertMaterial({
    name: 'standing-wheat',
    map: wheatAtlas(),
    alphaTest: WHEAT_CUTOFF,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  bend(crop, 'millos_standing_wheat_v1');
  const bent = crop.onBeforeCompile;
  crop.onBeforeCompile = (shader, renderer) => {
    bent.call(crop!, shader, renderer);
    shader.uniforms.uWheatRipe = WHEAT_RIPE;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWheatRise, vWheatGust;')
      .replace(
        '#include <project_vertex>',
        `vWheatRise = length( modelMatrix[ 1 ].xyz );
        #include <project_vertex>`
      )
      .replace(
        '  transformed += millosOffset;',
        `  transformed += millosOffset;
  // Ears laid over by a gust turn their pale sides up, and the light runs with it.
  vWheatGust = ${GUST_LIGHT};`
      )
      .replace('#include <shadowmap_vertex>', ABOVE_EARS);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vWheatRise, vWheatGust;\nuniform float uWheatRipe;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // New growth is green whatever the field around it has turned to.
        float wheatFresh = uWheatRipe * ( 1.0 - smoothstep( 0.34, 0.97, vWheatRise ) );
        // Only seedlings are drawn taller than they were made. As they close up they
        // shade each other, down to the leafy crop that takes their place.
        diffuseColor.rgb *= 1.0 - 0.52 * smoothstep( 1.0, 1.85, vWheatRise );
        diffuseColor.rgb = mix( diffuseColor.rgb,
          vec3( 0.21, 0.40, 0.075 ) * dot( diffuseColor.rgb, vec3( 0.7, 0.9, 0.3 ) ), wheatFresh );
        diffuseColor.rgb *= 1.0 + 0.6 * vWheatGust;`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        // Straw is as bright from behind as from in front: both faces of a sheaf
        // take the light its ears stand in.
        // The sun's facing gate (interiorLighting.ts) reads the unperturbed one.
        normal = normalize( vNormal );
        ${standingLight(0.34)}
        nonPerturbedNormal = normal;`
      );
    shader.fragmentShader = strawSky(shader.fragmentShader);
  };
  receiveHarvestLight(crop, `millos_standing_wheat_v1${EVENING_KEY}`);
  return crop;
}

export function wheatDepthMaterial(): THREE.MeshDepthMaterial {
  if (shade) return shade;
  shade = new THREE.MeshDepthMaterial({ map: wheatAtlas(), alphaTest: WHEAT_CUTOFF });
  bend(shade, 'millos_standing_wheat_depth_v1');
  return shade;
}
