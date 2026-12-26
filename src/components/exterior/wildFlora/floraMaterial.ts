/**
 * What the baked countryside plants wear over the material they came with.
 *
 * The loader's material stays as it is: each is copied once. E15 lights both
 * sides of a card alike; E6 lets the small ones bend with the grass they stand
 * in, and the bushes a little.
 */
import * as THREE from 'three';
import { artOn } from '../../../runtime/artSwitches';
import { applySeasonGrowth, SEASONS } from '../../../shaders/seasonShade';
import { lightBothSides } from '../../scenery/bothSides';
import { applyWindShader } from '../../scenery/WindDriver';

/** Height of full sway, and its share of the wind: a flower on its stalk, a bush by its size. */
const FLOWER = [0.6, 0.7] as const;
const BUSH = [3, 0.5] as const;
const STIFF = /Log|Timber|Agaric|Boulder|Basalt/;
const BUSHES = /Hazel|Rose|Blackthorn/;

/**
 * finFields: the cards were painted in pure pigment, and a blue bed shone at ten at night
 * with no lamp near. A petal keeps two thirds of its colour by day; where only the night
 * or a far lamp lights it the eye gets grey from it, as it does from everything.
 */
function quietPetals(material: THREE.Material) {
  const host = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    host.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float petal = smoothstep( 0.0, 0.08, max( diffuseColor.r - 1.15 * diffuseColor.g, diffuseColor.b - 1.05 * diffuseColor.g ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.3333 ) ) ), 0.33 * petal );`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          const vec3 eye = vec3( 0.2126, 0.7152, 0.0722 );
          float lit = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, eye ) / max( dot( diffuseColor.rgb, eye ), 0.004 );
          float night = 1.0;
          #if NUM_DIR_LIGHTS > 0
            // The moon is as strong as a dull day, but blue where the sun never is.
            vec3 key = directionalLights[ 0 ].color;
            night = max( 1.0 - smoothstep( 0.03, 0.3, dot( key, eye ) ), smoothstep( 1.0, 1.7, key.b / max( key.r, 0.0001 ) ) );
          #endif
          float grey = ( 0.25 + 0.5 * petal ) * night * ( 1.0 - smoothstep( 0.5, 2.0, lit ) );
          outgoingLight = mix( outgoingLight, dot( outgoingLight, eye ) * vec3( 0.95, 1.0, 1.08 ), grey );
          outgoingLight *= 1.0 - 0.3 * night;
        }
        #include <opaque_fragment>`
      );
  };
}

const dressed = new WeakMap<THREE.Material, THREE.Material>();

export function dressFlora(material: THREE.Material, asset: string): THREE.Material {
  const sides = artOn('E15') && material.side === THREE.DoubleSide;
  const wind = artOn('E6') && !STIFF.test(asset);
  // E17: leaf and flower keep the year; a log, a stone and a toadstool do not.
  const year = SEASONS && !STIFF.test(asset);
  const petals = artOn('finFields') && !STIFF.test(asset);
  if (!sides && !wind && !year && !petals) return material;
  const made = dressed.get(material);
  if (made) return made;
  const own = material.clone();
  if (wind) {
    const bush = BUSHES.test(asset);
    const [heightRef, strengthScale] = bush ? BUSH : FLOWER;
    applyWindShader(own, { heightRef, strengthScale, cacheKey: '', crown: bush });
  }
  if (sides) lightBothSides(own);
  if (year) applySeasonGrowth(own, BUSHES.test(asset) ? 'leaf' : 'flower');
  if (petals) quietPetals(own);
  const key = `millos_flora_v1_${wind ? (BUSHES.test(asset) ? 'bush' : 'flower') : 'still'}${sides ? '_sides' : ''}${year ? (BUSHES.test(asset) ? '_year_leaf' : '_year_flower') : ''}${petals ? '_petal4' : ''}`;
  own.customProgramCacheKey = () => key;
  dressed.set(material, own);
  return own;
}
