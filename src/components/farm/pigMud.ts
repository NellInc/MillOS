import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';

/**
 * Mud on the pigs (art entry G8): wet up the legs, drying in a ragged line on
 * the belly, a few splashes above it, and the end of the snout. A layer over
 * whatever coat the pig wears, placed on the body as it was modelled, so it
 * walks, turns and lies down with the animal. Every pig has its own.
 */

/** Takes the mud off between two held frames; 1 as authored. */
const PIG_MUD = visualTerm('pigMud');

const VERTEX = /* glsl */ `
varying vec3 vPigRest;
#include <common>`;
const VERTEX_REST = /* glsl */ `
#include <begin_vertex>
vPigRest = ( position - uPigFrame.xyz ) / uPigFrame.w;`;

const FRAGMENT = /* glsl */ `
uniform float uPigMud;
uniform float uPigSeed;
varying vec3 vPigRest;
float pigWet = 0.0;
float pigMudAt = 0.0;
float pigHash( vec3 p ) {
	p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
	p += dot( p, p.yxz + 33.33 );
	return fract( ( p.x + p.y ) * p.z );
}
float pigNoise( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( mix( pigHash( i ), pigHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ),
			mix( pigHash( i + vec3( 0.0, 1.0, 0.0 ) ), pigHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
		mix( mix( pigHash( i + vec3( 0.0, 0.0, 1.0 ) ), pigHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ),
			mix( pigHash( i + vec3( 0.0, 1.0, 1.0 ) ), pigHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ),
		f.z
	);
}
#include <common>`;

const FRAGMENT_COLOUR = /* glsl */ `
#include <color_fragment>
{
	vec3 pigAt = vPigRest + vec3( uPigSeed, 0.0, uPigSeed * 1.7 );
	float broad = pigNoise( pigAt * 5.0 );
	float fine = pigNoise( pigAt * 19.0 );
	float grit = pigNoise( pigAt * 55.0 );
	// The tide line lies at the belly, higher on one flank than the other.
	float line = 0.55 + 0.16 * ( broad - 0.5 ) + 0.09 * ( fine - 0.5 ) + 0.02 * vPigRest.x;
	float tide = 1.0 - smoothstep( line - 0.035, line + 0.03, vPigRest.y );
	float splash = smoothstep( 0.67, 0.74, pigNoise( pigAt * 13.0 + 7.0 ) )
		* ( 1.0 - smoothstep( 0.6, 0.95, vPigRest.y ) );
	float snout = smoothstep( uPigSnout - 0.12, uPigSnout - 0.02, vPigRest.z + 0.05 * ( fine - 0.5 ) );
	pigMudAt = uPigMud * clamp( max( max( tide * ( 0.86 + 0.14 * grit ), splash * 0.8 ), snout * 0.75 ), 0.0, 1.0 );
	// Fresh and dark on the legs, dried and pale towards the line.
	pigWet = 1.0 - smoothstep( 0.2, 0.46, vPigRest.y + 0.14 * ( broad - 0.5 ) );
	vec3 dried = vec3( 0.168, 0.107, 0.062 ) * ( 0.72 + 0.5 * fine );
	vec3 fresh = vec3( 0.05, 0.031, 0.018 ) * ( 0.8 + 0.4 * grit );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( dried, fresh, pigWet ), pigMudAt );
}`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, mix( 0.95, 0.34, pigWet ), pigMudAt );`;

/** One seed for each pig in the order they are made; they differ, that is all. */
let made = 0;

/**
 * The pig's own material with the mud over it, on a copy that belongs to this
 * pig alone: dispose of it with the animal. Any coat that is already a shader
 * of its own keeps its work and gets the mud on top.
 */
export function muddyPigMaterial(mesh: THREE.SkinnedMesh): THREE.MeshStandardMaterial | null {
  const source = mesh.material;
  if (Array.isArray(source) || !(source instanceof THREE.MeshStandardMaterial)) return null;
  const { geometry } = mesh;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const height = box.max.y - box.min.y;
  const frame = new THREE.Vector4(
    (box.min.x + box.max.x) / 2,
    box.min.y,
    (box.min.z + box.max.z) / 2,
    height
  );
  const snout = (box.max.z - frame.z) / height;
  const material = source.clone();
  const coat = source.onBeforeCompile;
  const coatKey = source.customProgramCacheKey();
  const seed = { value: 3.7 * (made++ % 8) };
  material.onBeforeCompile = (shader, renderer) => {
    coat.call(material, shader, renderer);
    shader.uniforms.uPigFrame = { value: frame };
    shader.uniforms.uPigSnout = { value: snout };
    shader.uniforms.uPigSeed = seed;
    shader.uniforms.uPigMud = PIG_MUD;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `uniform vec4 uPigFrame;\n${VERTEX}`)
      .replace('#include <begin_vertex>', VERTEX_REST);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `uniform float uPigSnout;\n${FRAGMENT}`)
      .replace('#include <color_fragment>', FRAGMENT_COLOUR)
      .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGHNESS);
  };
  material.customProgramCacheKey = () => `pig_mud_v1|${coatKey}`;
  return material;
}
