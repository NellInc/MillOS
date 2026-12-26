/**
 * Fallen leaves (E17), drawn leaf by leaf in the shader on the world's own plan,
 * so two skirts that cross share their leaves and no picture repeats. Close to,
 * three layers of small pointed leaves, each tilted its own way; far off, where a
 * leaf is smaller than a pixel, the colour and cover they come to, still in clumps.
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { SEASON_PARS_ALWAYS, SEASON_UNIFORMS } from '../../shaders/seasonShade';

/** Written by the driver: how much has fallen, 0 to 1. */
export const LITTER = { value: 0 };

const VERTEX_PARS = /* glsl */ `
attribute vec2 litterShape;
varying vec4 vLitter;
varying vec2 vLitterAt;
`;
/** A heap: steep at the foot, round on top, lopsided and lumpy as the rake left it. */
const HEAP = /* glsl */ `
float litterHeap( vec2 p ) {
  float seed = litterShape.y * 9.0;
  float out2 = dot( p, p ) * ( 1.0 + 0.22 * sin( atan( p.y, p.x + 1e-5 ) * 3.0 + seed ) );
  float lumps = 0.86 + 0.26 * sin( p.x * 3.1 + seed ) * sin( p.y * 2.7 + seed * 0.6 )
    + 0.1 * sin( p.x * 7.3 - seed ) * sin( p.y * 8.1 + seed * 1.7 );
  return litterShape.x * pow( max( 0.0, 1.0 - out2 ), 0.8 ) * lumps;
}
`;
/** The heap's own faces, for the light: a skirt keeps the ground's. */
const NORMAL = /* glsl */ `
  if ( litterShape.x > 0.01 ) {
    vec2 litterP = position.xz * 0.94;
    float litterY = litterHeap( litterP );
    objectNormal = vec3( ( litterY - litterHeap( litterP + vec2( 0.06, 0.0 ) ) ) / 0.06, 1.0,
      ( litterY - litterHeap( litterP + vec2( 0.0, 0.06 ) ) ) / 0.06 );
  }
`;
const VERTEX = /* glsl */ `
  transformed.y += litterHeap( position.xz );
  vLitterAt = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xz;
  vLitter = vec4( position.xz, step( 0.01, litterShape.x ), litterShape.y );
`;
const PARS = /* glsl */ `
${SEASON_PARS_ALWAYS}
uniform float uLitter;
varying vec4 vLitter;
varying vec2 vLitterAt;
vec3 litterTilt = vec3( 0.0 );
/* One layer: a leaf to a cell, of its own size, turn and cut. Gives cover, the leaf's own number, and
   its light and dark: a pale rib, one half turned from the sky, the rim curled up as it dries. */
vec3 litterLayer( vec2 at, float size, float density, float edge ) {
  vec2 cell = floor( at / size );
  float own = seasonHash( cell + size * 311.0 );
  float turn = own * 43.0;
  float grown = 0.62 + 0.38 * fract( own * 61.0 );
  vec2 q = at / size - cell - 0.5 - 0.24 * ( 1.12 - grown ) * vec2( cos( own * 91.0 ), sin( own * 57.0 ) ) * 2.0;
  q = mat2( cos( turn ), - sin( turn ), sin( turn ), cos( turn ) ) * q * 2.0 / grown;
  // Bent as it dried.
  q.y += 0.34 * ( fract( own * 23.0 ) - 0.5 ) * ( 1.0 - q.x * q.x );
  // Drawn out to a point at one end, round at the other, on a stalk.
  float along = clamp( ( q.x + 0.86 ) / 1.72, 0.0, 1.0 );
  float cut = fract( own * 7.9 );
  float wide = ( cut < 0.4 ? 1.9 : 1.35 ) * pow( along, 1.3 ) * sqrt( 1.0 - along );
  // A third are lobed, oak and maple.
  if ( cut > 0.66 ) wide *= 1.42 * ( 0.72 + 0.34 * cos( along * 21.0 + 0.8 ) );
  wide = max( wide, 0.05 * step( along, 0.2 ) );
  float leaf = ( 1.0 - smoothstep( - edge, edge, abs( q.y ) - wide ) ) * step( abs( q.x + 0.05 ), 0.93 );
  float crisp = 1.0 - smoothstep( 0.1, 0.5, edge );
  float form = 1.0 + crisp * ( ( q.y > 0.0 ? 0.13 : -0.17 ) + 0.34 * ( 1.0 - smoothstep( 0.02, 0.09, abs( q.y ) ) )
    + 0.22 * smoothstep( 0.55, 1.0, abs( q.y ) / max( wide, 0.05 ) ) );
  return vec3( leaf * step( fract( own * 17.3 ), density ), own, form );
}
`;
const COLOUR = /* glsl */ `
  {
    float out2 = dot( vLitter.xy, vLitter.xy );
    float heap = vLitter.z;
    // Blown: thick by the trunk, thinning unevenly to the open.
    float drift = seasonNoise( vLitterAt * 0.55 + 9.0 ) * 0.65 + seasonNoise( vLitterAt * 1.9 ) * 0.35;
    float skirt = ( 1.0 - smoothstep( 0.12, 1.0, out2 + ( drift - 0.5 ) * 0.7 ) ) * ( 0.25 + 0.95 * drift );
    // They lie deepest against the trunk or the wall they were blown to.
    skirt += 0.5 * drift * ( 1.0 - smoothstep( 0.02, 0.2, out2 ) );
    float density = clamp( mix( skirt * 0.8, 1.0 - smoothstep( 0.8, 1.0, out2 + ( drift - 0.5 ) * 0.3 ), heap ) * uLitter, 0.0, 1.0 );
    // Seen along the ground a pixel is long and thin: its longer side alone would blur the leaves at six metres.
    vec2 foot = vec2( length( dFdx( vLitterAt ) ), length( dFdy( vLitterAt ) ) );
    float pixel = pow( max( foot.x, foot.y ), 0.65 ) * pow( max( min( foot.x, foot.y ), 1e-5 ), 0.35 );
    float far = smoothstep( 0.026, 0.085, pixel );
    vec3 tint = diffuseColor.rgb;
    float cover = 0.0;
    vec3 seen = tint;
    if ( far < 1.0 ) {
      // The wind sorts them: thick here, a few there.
      float lain = clamp( density * ( 0.06 + 1.9 * smoothstep( 0.28, 0.8, seasonNoise( vLitterAt * 2.6 + 17.0 ) ) ), 0.0, 1.0 );
      float edge = clamp( pixel / 0.045, 0.02, 0.8 );
      mat2 aslant = mat2( 0.8, 0.6, -0.6, 0.8 );
      vec3 lower = litterLayer( vLitterAt + 3.7, 0.096, lain, edge );
      vec3 middle = litterLayer( aslant * vLitterAt, 0.082, lain, edge );
      vec3 upper = litterLayer( aslant * aslant * vLitterAt + 8.1, 0.108, lain * 0.8, edge );
      vec3 leaf = upper.x > 0.4 ? upper : middle.x > 0.4 ? middle : lower;
      cover = max( upper.x, max( middle.x, lower.x ) );
      float own = fract( leaf.y * 7.7 );
      // Gold, russet and brown, a few still green; one in three shows its paler back.
      vec3 hue = own < 0.34 ? vec3( 1.42, 1.36, 1.0 ) : own < 0.62 ? vec3( 1.28, 0.92, 0.72 )
        : own < 0.88 ? vec3( 0.68, 0.52, 0.46 ) : vec3( 0.78, 1.08, 0.72 );
      seen = tint * hue * ( 0.82 + 0.4 * fract( leaf.y * 3.3 ) ) * leaf.z;
      seen = mix( seen, vec3( dot( seen, SEASON_LUMA ) ) * vec3( 1.5, 1.32, 1.05 ), 0.5 * step( 0.67, fract( leaf.y * 29.0 ) ) );
      // Those below lie in the shade of those on top.
      seen *= upper.x > 0.4 ? 1.08 : middle.x > 0.4 ? 0.86 : 0.62;
      seen = mix( seen, tint * vec3( 0.42, 0.34, 0.3 ), heap * ( 1.0 - step( 0.4, cover ) ) );
      cover = max( cover, heap * step( 0.45, density ) );
      litterTilt = vec3( fract( leaf.y * 13.1 ) - 0.5, 0.0, fract( leaf.y * 29.7 ) - 0.5 ) * step( 0.4, cover ) * ( 1.0 - far );
    }
    // Clumps a hand and a stride across, each until it is under a pixel in its turn.
    float hand = mix( seasonNoise( vLitterAt * 6.7 + 31.0 ), 0.5, smoothstep( 0.05, 0.13, pixel ) );
    float stride = mix( seasonNoise( vLitterAt * 2.6 + 17.0 ), 0.5, smoothstep( 0.13, 0.35, pixel ) );
    float clump = clamp( ( hand - 0.5 ) * 2.6 + ( stride - 0.5 ) * 1.7, -0.95, 0.95 );
    float mean = 1.0 - pow( 1.0 - 0.52 * clamp( density * ( 0.85 + 1.35 * clump ), 0.0, 1.0 ), 3.0 );
    // Thinner and browner than the leaves close to: seen along the ground they were an orange band across the trunks.
    mean *= 0.72;
    diffuseColor.rgb = mix( seen, tint * mix( vec3( 0.5, 0.42, 0.37 ), vec3( 0.92, 0.82, 0.68 ), 0.5 + 0.55 * clump ), far );
    diffuseColor.a = mix( cover, max( mean, heap * smoothstep( 0.3, 0.55, density + 0.25 * clump ) ), far );
    diffuseColor.rgb = mix( diffuseColor.rgb, SEASON_RIME, 0.4 * uSeasonCold.x );
    if ( diffuseColor.a < 0.004 ) discard;
  }
`;

let made: THREE.MeshStandardMaterial | undefined;
/** Made on first use. Its colour is the instance's: what its tree let fall. */
export function litterMaterial(): THREE.MeshStandardMaterial {
  if (made) return made;
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    // Enough for the laid paths; a stronger one draws it over the feet of trunks and grass.
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  });
  material.name = 'fallen-leaves';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SEASON_UNIFORMS, { uLitter: LITTER });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}${HEAP}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${NORMAL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n  normal = normalize( normal + mat3( viewMatrix ) * litterTilt * 0.9 );'
      );
  };
  material.customProgramCacheKey = () => 'millos_fallen_leaves_v8';
  made = material;
  return material;
}

/** A disc of rings on the plan, one unit across its half: a skirt lies flat, a heap rises in it. */
export function litterDisc(rings: number, sides: number): THREE.BufferGeometry {
  const position: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r++)
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      position.push((Math.cos(a) * r) / rings, 0, (Math.sin(a) * r) / rings);
      const at = 1 + (r - 1) * sides + s,
        next = 1 + (r - 1) * sides + ((s + 1) % sides);
      if (r === 1) index.push(0, next, at);
      else index.push(at - sides, next - sides, next, at - sides, next, at);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3
    )
  );
  geometry.setIndex(index);
  return geometry;
}
