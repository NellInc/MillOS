import * as THREE from 'three';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';

// Two crops share their materials, but their combines are 39 plant minutes
// apart. Publish the presented cab positions and local +Z axes in world XZ.
// A zero axis has no forward reach, including before mount and after cleanup.
const north = { value: new THREE.Vector4(0, 0, 0, 0) };
const south = { value: new THREE.Vector4(0, 0, 0, 0) };
export function aimHarvestLights(second: boolean, rig: THREE.Object3D | null) {
  const target = (second ? south : north).value;
  if (!rig) {
    target.set(0, 0, 0, 0);
    return;
  }
  rig.updateWorldMatrix(true, false);
  const m = rig.matrixWorld.elements;
  const inverse = 1 / Math.max(Math.hypot(m[8], m[10]), 1e-6);
  target.set(m[12], m[14], m[8] * inverse, m[10] * inverse);
}

const beam = /* glsl */ `
uniform vec4 uHarvestNorth;
uniform vec4 uHarvestSouth;
uniform float uHarvestNight;
// Each three-lens bank fans out over one half of the 3 m head. The
// outboard pairs light the standing ears nearer than they light the soil.
float harvestBeam(vec3 p, vec3 n) {
  vec4 cab = uHarvestNorth;
  vec2 d = p.xz - cab.xy;
  if (dot(d,d) > 100.) {
    cab = uHarvestSouth;
    d = p.xz - cab.xy;
  }
  float forward = dot(d,cab.zw);
  if (forward < 1.56 || forward > 8.6) return 0.;
  float across = abs(dot(d, vec2(cab.w,-cab.z)));
  float spread = abs(across - (.47 + .084*forward));
  float cone = 1.-smoothstep(.11,.62+.24*forward,spread);
  float aim = forward + 1.21*p.y;
  // Fade under the visor as the swaying tips reach the knife. A hard
  // cutoff can take almost the full beam off one ear in a centimetre.
  float pool = smoothstep(1.56,2.06,forward)*smoothstep(2.13,4.15,aim)
    * (1.-smoothstep(4.15,8.58,aim));
  // The crop transmits light through thin blades. Solid ground instead
  // takes the raking light across the actual windrows and plough ridges.
  vec2 toLamp = 1.6*cab.zw-d;
  float slope = dot(n, normalize(vec3(toLamp.x,2.69-p.y,toLamp.y)));
  return uHarvestNight*cone*pool*max(.05, 1.+slope-.62*n.y);
}
`;

const varying = 'varying float vHarvestLight;';
const end = '#include <lights_fragment_end>';
const project = '#include <project_vertex>';

// No light slots, shadows, opacity layers or time-dependent program keys.
// Keep the host bend, and attach the finish afterwards on the Standard hosts.
export function receiveHarvestLight<
  T extends THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
>(material: T, cacheKey = 'millos_cut_straw_lamps_v1', soil = false) {
  const host = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    host.call(material, shader, renderer);
    shader.uniforms.uHarvestNight = EXTERIOR_LAMP_LEVEL;
    shader.uniforms.uHarvestNorth = north;
    shader.uniforms.uHarvestSouth = south;
    if (!soil) {
      // project_vertex already includes the instance, stalk growth and
      // current gust. vSurfWorld on these meshes is deliberately the rest pose.
      shader.vertexShader =
        beam +
        varying +
        '\n' +
        shader.vertexShader.replace(
          project,
          `${project}
        vHarvestLight = 0.;
        if (uHarvestNight > .001) {
          vHarvestLight = harvestBeam(cameraPosition + mvPosition.xyz * mat3(viewMatrix), vec3(0.));
        }
        `
        );
    }
    // Each 24 m bed is only two rows of triangles. Evaluate per fragment
    // there, with the albedo and normal provided by composeWorldSurface.
    const light = soil
      ? '(uHarvestNight > .001 ? harvestBeam(vSurfWorld, normal * mat3(viewMatrix)) : 0.)'
      : 'vHarvestLight';
    shader.fragmentShader =
      (soil ? beam : varying) +
      '\n' +
      shader.fragmentShader.replace(
        end,
        `${end}
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.12,.87,.56) * ${light};`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}
