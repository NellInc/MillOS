/**
 * Slates on the school's roof (ART F8).
 *
 * The delivered roof is seven smooth lapped bands. This lays three courses of
 * slates on each, a third of a metre wide and broken by half a slate, from the
 * roof's own metres: a tone to every slate, a thin joint, and the shade the
 * course above throws. Colour and a little tilt only: no geometry, no picture,
 * no draw. It goes over whatever the school's material already does.
 */
import * as THREE from 'three';

/** The hipped roof as `school()` in `rebuild_village_architecture.py` built it, metres. */
export const SCHOOL_ROOF = { eave: 6.1, peak: 9.03, bands: 7 } as const;
const COURSES = SCHOOL_ROOF.bands * 3;
const COURSE = (SCHOOL_ROOF.peak - SCHOOL_ROOF.eave) / COURSES;
const SLATE = 0.33;

const HEAD = `
varying vec3 vSlateAt;
varying vec3 vSlateOut;
varying vec2 vSlateUv;
`;

const LAY = `
#include <color_fragment>
float slateTilt = 0.0;
vec2 slateLean = vec2( 0.0 );
{
  float along = abs( vSlateOut.z ) > abs( vSlateOut.x ) ? vSlateAt.x : vSlateAt.z;
  float up = ( vSlateAt.y - ${SCHOOL_ROOF.eave.toFixed(2)} ) / ${COURSE.toFixed(5)};
  float row = floor( up );
  float place = along / ${SLATE.toFixed(2)} + 0.5 * mod( row, 2.0 );
  // Taken before the branch: how much of a slate one pixel covers.
  float acrossPixel = fwidth( along ) / ${SLATE.toFixed(2)};
  float upPixel = fwidth( vSlateAt.y ) / ${COURSE.toFixed(5)};
  // The slate square of the sheet, facing the sky, between eaves and peak.
  if ( vSlateUv.x > 0.75 && vSlateUv.y > 0.75 && vSlateOut.y > 0.3 && up > 0.0 && up < ${COURSES.toFixed(1)} ) {
    vec2 cell = vec2( floor( place ), row );
    float one = fract( sin( dot( cell, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    float two = fract( sin( dot( cell, vec2( 39.346, 11.135 ) ) ) * 24634.6345 );
    float near = 1.0 - smoothstep( 0.25, 0.8, max( acrossPixel, upPixel ) );
    vec3 tone = mix( vec3( 0.074, 0.100, 0.124 ), vec3( 0.128, 0.142, 0.158 ), one );
    tone = mix( tone, vec3( 0.112, 0.096, 0.122 ), step( 0.80, two ) * 0.75 );
    tone = mix( tone, vec3( 0.090, 0.118, 0.092 ), step( two, 0.10 ) * 0.8 );
    tone = mix( vec3( 0.100, 0.120, 0.139 ), tone, near );
    float across = abs( fract( place ) - 0.5 );
    float joint = smoothstep( 0.5 - 0.022 - acrossPixel, 0.5 - 0.022 + acrossPixel, across )
      * min( 1.0, 0.044 / max( acrossPixel, 0.001 ) );
    float lap = fract( up );
    float shade = smoothstep( 0.70, 0.97, lap ) * 0.58;
    float tail = ( 1.0 - smoothstep( 0.03, 0.10 + upPixel, lap ) ) * 0.28;
    float calm = 1.0 - smoothstep( 0.5, 1.1, upPixel );
    tone *= ( 1.0 - 0.70 * joint ) * ( 1.0 + ( tail - shade ) * calm );
    // Rain streaks and a little moss toward the eaves.
    float streak = 0.5 + 0.5 * sin( along * 5.3 + 1.7 * sin( along * 1.9 ) );
    tone *= 0.92 + 0.16 * streak;
    tone = mix( tone, vec3( 0.085, 0.105, 0.048 ), 0.35 * near * step( 0.86, one ) * ( 1.0 - up / ${COURSES.toFixed(1)} ) );
    diffuseColor.rgb = tone;
    slateLean = ( vec2( one, two ) - 0.5 ) * 0.09 * near;
    slateTilt = 1.0;
  }
}
`;

const FINISH = `
#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, 0.62 + 2.0 * slateLean.x, slateTilt );
`;

const LEAN = `
#include <normal_fragment_maps>
normal = normalize( normal + vec3( slateLean, 0.0 ) );
`;

/** Lay the slates over the school's material, after its own shader. */
export function applySchoolSlates(material: THREE.MeshStandardMaterial): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = (HEAD + shader.vertexShader).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSlateAt = position;\nvSlateOut = normal;\nvSlateUv = uv;'
    );
    shader.fragmentShader = (HEAD + shader.fragmentShader)
      .replace('#include <color_fragment>', LAY)
      .replace('#include <roughnessmap_fragment>', FINISH)
      .replace('#include <normal_fragment_maps>', LEAN);
  };
  material.customProgramCacheKey = () => `millos-school-slates-v1:${key()}`;
}
