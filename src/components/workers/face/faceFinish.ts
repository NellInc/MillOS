import * as THREE from 'three';
import { artTerm } from '../../../runtime/artSwitches';
import { composeWorldSurface } from '../../../utils/worldSurface';

/**
 * The finish of a sculpted face (C6). Lips, lids, nostrils and folds are shape and
 * vertex colour now, so nothing of a feature is painted here: only the warmth of thin
 * places, the shade under the jaw, and the soft light skin gives itself.
 */
export function sculptedSkin(
  material: THREE.MeshPhysicalMaterial,
  frame: THREE.Matrix4,
  /** The coach's saloon solves its own windows: no second return from the sky. */
  saloon = false,
  /** 1 under a brim, 0 bare. */
  brim = 0
) {
  const key = saloon ? 'millos-sculpted-skin-saloon-v3' : 'millos-sculpted-skin-v3';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.portraitFrame = { value: frame };
    // The room's light reads this under MILLOS_PORTRAIT.
    shader.uniforms.uArtA3 = artTerm('A3');
    shader.uniforms.portraitBrim = { value: brim };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mat4 portraitFrame;
varying vec3 vPortrait;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vPortrait=(portraitFrame*vec4(position,1.)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define MILLOS_PORTRAIT
varying vec3 vPortrait;
uniform float uArtA3;
uniform float portraitBrim;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// Head metres. Blood shows through the ears; no sky reaches under the jaw or a brim.
float earP=smoothstep(.086,.1,abs(vPortrait.x))*(1.-smoothstep(.1,.13,vPortrait.y));
float underP=1.-smoothstep(-.036,.012,vPortrait.y);
float brimP=portraitBrim*smoothstep(.118,.165,vPortrait.y);
float shadeP=max(.26*underP,.05*brimP);
diffuseColor.rgb*=(1.-shadeP*vec3(1.,.97,.9))*(1.+earP*vec3(.05,-.07,-.05));`
      )
      .replace(
        '#include <lights_fragment_end>',
        saloon
          ? `#include <lights_fragment_end>
vec3 portraitN=normal*mat3(viewMatrix);
float turnP=saturate(.48+.61*portraitN.y+.22*portraitN.x);
vec3 glassP=min(irradiance+.23*iblIrradiance,vec3(2.2));
reflectedLight.indirectSpecular+=glassP*vec3(.006,.0066,.007)*(.2+.8*turnP)*(1.-underP);`
          : `#include <lights_fragment_end>
// It scales light that is there already; a dark room cannot acquire luminous faces.
vec3 portraitN=normal*mat3(viewMatrix);
float planeP=smoothstep(-.67,.67,portraitN.y+.42*portraitN.x-.25*portraitN.z);
float dimP=1.-smoothstep(.025,.41,dot(reflectedLight.directDiffuse,vec3(.23,.67,.1)));
// The return is for shade. A room that lights people by its own lamps (the station's
// hall) has no need of it: there it bleached the face and left the arms alone.
float litP=smoothstep(.2,.62,dot(reflectedLight.indirectDiffuse,vec3(.23,.67,.1)));
// The floor and a bright vest send a little more back up under a brim.
reflectedLight.indirectDiffuse*=1.+(mix(.12,.79,planeP)+.18*portraitBrim)*dimP*(1.-.6*underP)*(1.-litP);
// Light from all round has no side to it: the turn of the head has to show in the shade.
reflectedLight.indirectDiffuse*=1.-litP*(.06+.24*(1.-planeP)+.14*underP);
vec3 bounceP=min(irradiance+.23*iblIrradiance,vec3(2.4));
reflectedLight.indirectSpecular+=bounceP*.0065*planeP*planeP*(1.-underP)*dimP;`
      );
  };
  material.customProgramCacheKey = () => key;
  return composeWorldSurface(material, 'skin', { cacheKey: key });
}
