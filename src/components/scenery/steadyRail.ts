import * as THREE from 'three';

/**
 * A rail's bright top seen from far away (A22).
 *
 * The running face is 72 mm wide: past some 40 m it is thinner than one point of
 * the picture. Bare metal in the sun is many times brighter than white, so
 * wherever one of the four smoothing samples met it the point went white, and
 * between two samples it went dark: a row of dots that also crawls when the
 * camera moves.
 *
 * So the face is never drawn thinner than `RAIL_LEAST_POINTS`. What it gains in
 * width it gives back in shine: by the share that is really steel its colour and
 * polish go over to the dull bed beside it, as they mix in the eye. Near the
 * camera the share is 1 and nothing changes.
 *
 * Painted handrails break up the same way, their 60 mm tops flashing white in the
 * sun; those only lose their gloss with distance (`dullFrom`), which costs a
 * wider thing on the same material nothing. Both share one shader.
 *
 * Working if the four lines to the tunnel stay whole and steady while the camera
 * moves, and a rail at a walker's feet looks as it did.
 */
export const RAIL_LEAST_POINTS = 1.05;
/** What lies beside the running face: rusted steel, oak and stone, mixed. */
export const RAIL_BESIDE = { colour: '#5f564c', roughness: 0.86 } as const;
/** Metres the widened face is drawn nearer, so that the stones in front do not cut it. */
const RAIL_LIFT = 0.35;

/** Size of the picture in points; one object, written by whoever draws the rails. */
export const RAIL_VIEW = { value: new THREE.Vector2(1280, 720) };

/**
 * Tells every point of the swept strips how far it stands from the middle of its
 * own strip (`railHalf`, x and z in metres). The two edges of a strip alternate.
 */
export function measureRailFace(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = geometry.getAttribute('position');
  const half = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i += 2) {
    const x = (at.getX(i + 1) - at.getX(i)) / 2;
    const z = (at.getZ(i + 1) - at.getZ(i)) / 2;
    half.set([-x, -z, x, z], i * 2);
  }
  geometry.setAttribute('railHalf', new THREE.BufferAttribute(half, 2));
  return geometry;
}

/** The same stations with none further apart than `most` metres. */
export function closerStations(stations: readonly number[], most: number): number[] {
  const out = [stations[0]];
  for (let i = 1; i < stations.length; i++) {
    const from = stations[i - 1];
    const parts = Math.max(1, Math.ceil((stations[i] - from) / most));
    for (let k = 1; k <= parts; k++) out.push(from + ((stations[i] - from) * k) / parts);
  }
  return out;
}

const VERTEX = /* glsl */ `
  vRailSteel = 1.0;
  if ( dot( railHalf, railHalf ) > 1e-6 ) {
    vec3 railEdge = mvPosition.xyz;
    vec3 railOut = ( modelViewMatrix * vec4( railHalf.x, 0.0, railHalf.y, 0.0 ) ).xyz;
    vec3 railAlong = normalize( ( modelViewMatrix * vec4( -railHalf.y, 0.0, railHalf.x, 0.0 ) ).xyz );
    vec3 railMid = railEdge - railOut;
    if ( railMid.z < -6.0 ) {
      vec4 midClip = projectionMatrix * vec4( railMid, 1.0 );
      vec4 nextClip = projectionMatrix * vec4( railMid + railAlong, 1.0 );
      vec2 toPoints = 0.5 * uRailView;
      vec2 mid = toPoints * midClip.xy / midClip.w;
      vec2 across = toPoints * gl_Position.xy / gl_Position.w - mid;
      vec2 along = normalize( toPoints * nextClip.xy / nextClip.w - mid );
      vec2 square = vec2( -along.y, along.x );
      float reach = dot( across, square );
      float least = 0.5 * ${RAIL_LEAST_POINTS.toFixed(3)};
      float real = abs( reach );
      if ( real < least ) {
        vRailSteel = real / least;
        across += square * ( ( reach < 0.0 ? -least : least ) - reach );
        // Along the line of sight, so the place on the screen stays.
        vec4 near = projectionMatrix * vec4( railEdge * ( 1.0 - ${RAIL_LIFT} * ( 1.0 - vRailSteel ) / length( railEdge ) ), 1.0 );
        gl_Position = vec4( ( mid + across ) / toPoints * near.w, near.zw );
      }
    }
  }
`;

const BESIDE = new THREE.Color(RAIL_BESIDE.colour);
const vec3 = (c: THREE.Color) => `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;

/** Metres over which a painted rail's gloss fades out. */
const DULL = { over: 24, roughness: 0.95 } as const;
/** For a material whose gloss does not depend on distance. */
const NEVER = 1e6;

/**
 * Puts the rule into a material's shader, over what it already does. Only a mesh
 * with `railHalf` has faces that are kept wide; `dullFrom` is where gloss begins
 * to fade, in metres from the camera.
 */
export function keepSteady<T extends THREE.Material>(material: T, dullFrom = NEVER): T {
  const host = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const from = { value: dullFrom };
  material.onBeforeCompile = (shader, renderer) => {
    host.call(material, shader, renderer);
    shader.uniforms.uRailView = RAIL_VIEW;
    shader.uniforms.uDullFrom = from;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 railHalf;\nuniform vec2 uRailView;\nvarying float vRailSteel;'
      )
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uDullFrom;\nvarying float vRailSteel;'
      )
      .replace(
        '#include <lights_physical_fragment>',
        `diffuseColor.rgb = mix( ${vec3(BESIDE)}, diffuseColor.rgb, vRailSteel );
        metalnessFactor *= vRailSteel;
        roughnessFactor = mix( ${RAIL_BESIDE.roughness}, roughnessFactor, smoothstep( 0.45, 1.0, vRailSteel ) );
        roughnessFactor = mix( roughnessFactor, max( roughnessFactor, ${DULL.roughness} ),
          clamp( ( length( vViewPosition ) - uDullFrom ) / float( ${DULL.over} ), 0.0, 1.0 ) );
        #include <lights_physical_fragment>`
      );
  };
  material.customProgramCacheKey = () => `steady_rail_v1_${key}`;
  // A batch would merge into a clone, and a clone loses this.
  material.userData.millosWorldSurfaceComposed = true;
  material.needsUpdate = true;
  return material;
}
