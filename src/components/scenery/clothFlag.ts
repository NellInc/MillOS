/**
 * Flags of real cloth (art entry E6): the parish flag on the town hall's pole
 * and the two pennants on the castle's gatehouse. Each is one moving sheet that
 * reads the valley's gust field at its own pole: it sinks in a lull, by how
 * much is its spec's `airy`, streams in a gust, and lies out flat in a storm.
 *
 * A flag that `rolls` (the mill's, art entry C14) also goes from a bundle against
 * its pole to a flying cloth, by the `uOpen` its material keeps in `userData.open`.
 *
 * The sheet is a flat grid, u from the pole to the free end and v from foot to
 * top; the shape is worked out in the vertex shader. Its waves run on the
 * gust's own travel, a whole number of them in `GUST_SPAN`, so a held frame
 * holds the flag and the wrap is not seen.
 */
import * as THREE from 'three';
import { bindGust, GUST_GLSL, GUST_SPAN } from '../../shaders/gustField';
import { flagPicture, type FlagSpec } from './flagPicture';
import { WIND_UNIFORMS } from './WindDriver';

export { CASTLE_PENNANTS, PARISH_FLAG, type FlagSpec } from './flagPicture';

/** Bump by hand when the GLSL below changes. */
const CLOTH_VERSION = 'cloth2';
const runs = (waves: number) => ((2 * Math.PI * waves) / GUST_SPAN).toFixed(6);
const f = (n: number) => n.toFixed(4);

/**
 * At 0 rolled up on its halyard, the free end outermost. From there the cloth falls out of
 * the roll in folds, and then the wind fills it from the pole to the free end.
 */
const rolled = ({ tall }: FlagSpec) => /* glsl */ `
uniform float uOpen;
vec3 clothAt( vec2 at ) {
  float out_ = smoothstep( 0.0, 1.0, uOpen * 3.4 - 0.9 * ( 1.0 - at.x ) );
  float fill = smoothstep( 0.0, 1.0, uOpen * 1.9 - 0.45 - 0.45 * at.x );
  float turns = at.x * 13.0 + at.y * 2.4;
  float thick = ( 0.12 + 0.12 * sin( 3.1416 * at.y ) ) * ( 0.55 + 0.45 * at.x ) + 0.016 * sin( at.x * 31.0 + at.y * 5.0 );
  vec3 roll = vec3( cos( turns ) * thick + 0.27, ( at.y - 1.0 ) * ${f(tall * 0.5)}, sin( turns ) * thick );
  float full = clothLift;
  clothLift = full * mix( 0.42, 1.0, fill );
  vec3 flies = flyingAt( at );
  clothLift = full;
  // Not yet filled it hangs in upright folds, drawn in toward the pole.
  flies -= clothWay * at.x * ( 1.0 - fill ) * 1.1;
  flies += clothSide * 0.3 * at.x * ( 1.0 - fill ) * sin( at.x * 19.0 + at.y * 1.4 );
  return mix( roll, flies, out_ );
}
`;

const cloth = ({ long, tall, airy, rolls }: FlagSpec) => /* glsl */ `
uniform vec2 uWindDir;
uniform float uWindStrength;
${GUST_GLSL}
vec3 clothWay, clothSide;
float clothLift, clothTurn;
void clothSet() {
  mat4 frame = modelMatrix;
  #ifdef USE_INSTANCING
    frame = modelMatrix * instanceMatrix;
  #endif
  vec2 foot = frame[ 3 ].xz;
  // Cloth takes a moment to fill and to fall: the short fronts only stir it.
  float push = 0.7 * millosBlowAt( foot + uWindDir * 1.5 ) + 0.3 * millosGustAt( foot + uWindDir * 0.8 );
  clothLift = clamp( ${f(airy)} + ( 0.22 + push ) * uWindStrength * 2.5, 0.0, 1.0 );
  clothLift = clothLift * ( 1.7 - 0.7 * clothLift );
  // The wind veers a little, so the flag swings about its pole.
  float veer = 0.32 * sin( uGustTravel * ${runs(31)} + foot.x ) * ( 1.2 - clothLift );
  vec2 way = mat2( cos( veer ), sin( veer ), - sin( veer ), cos( veer ) ) * normalize( uWindDir );
  clothWay = normalize( vec3( dot( frame[ 0 ].xz, way ), 0.0, dot( frame[ 2 ].xz, way ) ) );
  clothSide = vec3( - clothWay.z, 0.0, clothWay.x );
  clothTurn = foot.x * 0.7 + foot.y;
}
vec3 ${rolls ? 'flyingAt' : 'clothAt'}( vec2 at ) {
  float along = at.x * ${f(long)};
  float down = mix( 1.3, ${rolls ? '0.13' : '0.07'}, clothLift ) * ( 0.72 + 0.28 * at.x );
  float loose = pow( at.x, 0.75 );
  float wave = 0.68 * sin( at.x * 8.4 - uGustTravel * ${runs(151)} + at.y * 0.9 + clothTurn )
    + 0.32 * sin( at.x * 17.0 - uGustTravel * ${runs(263)} - at.y * 1.6 + clothTurn * 2.0 );
  float swing = loose * ${f(long)} * mix( 0.085, ${rolls ? '0.1' : '0.07'}, clothLift ) * wave;
  // Slack cloth gathers to its pole and its foot trails behind its top.
  return vec3( 0.0, ( at.y - 1.0 ) * ${f(tall)} - along * sin( down ), 0.0 )
    + clothWay * along * ( cos( down ) + 0.05 * ( 1.0 - clothLift ) * wave )
    + clothSide * ( swing + ( 1.0 - at.y ) * at.x * 0.12 * ( 1.0 - clothLift ) );
}
`;

function bend(material: THREE.Material, spec: FlagSpec, lit: boolean) {
  const open = spec.rolls ? { value: 1 } : null;
  if (open) material.userData.open = open;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindDir = WIND_UNIFORMS.uWindDir;
    bindGust(shader);
    if (open) shader.uniforms.uOpen = open;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${cloth(spec)}${spec.rolls ? rolled(spec) : ''}`
      )
      .replace(
        '#include <begin_vertex>',
        `${lit ? '' : 'clothSet();'}\n  vec3 transformed = clothAt( position.xy );`
      );
    if (lit)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `clothSet();
  vec3 clothMid = clothAt( position.xy );
  vec3 objectNormal = normalize( cross( clothAt( position.xy + vec2( 0.02, 0.0 ) ) - clothMid, clothAt( position.xy + vec2( 0.0, 0.04 ) ) - clothMid ) );`
      );
  };
  material.customProgramCacheKey = () =>
    `millos_flag_${CLOTH_VERSION}${spec.rolls ? 'b' : ''}_${spec.name}_${lit ? 'lit' : 'depth'}`;
}

export function buildFlags(spec: FlagSpec): THREE.InstancedMesh {
  const [across, up] = spec.rolls ? [30, 8] : [18, 6];
  const geometry = new THREE.PlaneGeometry(1, 1, across, up).translate(0.5, 0.5, 0);
  // Where the cloth can be, whichever way it flies.
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, -spec.tall / 2, 0),
    spec.long + spec.tall
  );
  const map = flagPicture(spec);
  const alphaTest = spec.paint === 'castle' ? 0.5 : 0;
  const material = new THREE.MeshStandardMaterial({
    map,
    alphaTest,
    side: THREE.DoubleSide,
    roughness: 0.82,
  });
  bend(material, spec, true);
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest,
    side: THREE.DoubleSide,
  });
  bend(depth, spec, false);
  const mesh = new THREE.InstancedMesh(geometry, material, spec.poles.length);
  spec.poles.forEach((pole, i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(...pole)));
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = `flag-${spec.name}`;
  return mesh;
}
