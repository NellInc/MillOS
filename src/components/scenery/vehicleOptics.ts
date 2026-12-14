import type { MeshStandardMaterial } from 'three';

// The actual windows transmit the saloon. A thin coat reflects the sky above
// the valley, with a stronger return at grazing incidence. Use the incoming
// hemisphere and probe so the coat dims with weather, twilight and night.
const panes = /* glsl */ `
  vec3 mirror = reflect(-geometryViewDir, normal) * mat3(viewMatrix);
  float angle = 1.0 - saturate(dot(normal, geometryViewDir));
  float edge = angle * angle;
  float h = mirror.y + 0.025 * mirror.x - 0.035 * mirror.z;
  float horizon = smoothstep(0.014, 0.11, h);
  float glint = 1.0 - smoothstep(0.01, 0.11, abs(h - 0.138));
  float mist = 1.0 - smoothstep(0.06, 0.42, h);
  vec3 landscape = mix(vec3(0.055,0.109,0.098),
    mix(vec3(0.21,0.528,0.82),vec3(0.49,0.721,0.84),mist),horizon);
  float face = gl_FrontFacing ? 1.0 : 0.16;
  float film = face * (0.32 + 1.31 * edge);
  reflectedLight.indirectSpecular += vehicleFill * film *
    (landscape + vec3(0.34,0.32,0.291) * glint);
  diffuseColor.a += (1.0 - diffuseColor.a) * face * (0.43 * edge + 0.086 * horizon);
`;

// A shallow dished reflector, concentric glass returns and a fluted lens.
// The same draw carries the saloon ceiling lamps; only front discs lie here.
const lenses = /* glsl */ `
  vec2 lamp = (vec2(abs(vVehicleRest.x),vVehicleRest.y)-vec2(0.7,0.97))/0.099;
  float footprint = length(fwidth(lamp));
  if (vVehicleRest.z > 4.0 && vVehicleRest.y < 1.1) {
    float r = length(lamp);
    float rings = 1.0-smoothstep(0.01,0.074,abs(r-0.843));
    float grooves = (1.0-smoothstep(0.055,0.205,footprint))*cos(35.0*lamp.x);
    float shade = smoothstep(-0.76,-0.12,lamp.y) * (1.0-smoothstep(-0.1,0.47,lamp.y));
    float bowl = 1.0-smoothstep(0.69,0.98,r);
    float bulb = 1.0-smoothstep(0.08,0.234,r);
    float spark = 1.0-smoothstep(0.05,0.29,length(lamp-vec2(0.29,0.42)));
    reflectedLight.indirectDiffuse *= 0.36 + bowl * (0.99 - shade * 0.89 + 0.21*grooves);
    reflectedLight.indirectSpecular += vehicleFill * (vec3(0.68,0.827,1.0) *
      (rings*0.612 + 0.48*max(0.0,lamp.y) + spark) + vec3(1.,.65,.21)*bulb);
  }
`;

// Tyre beads and cream enamel follow the wheel as it turns. Filter the
// narrow bright rims away before they can flicker in the long view.
const wheels = /* glsl */ `
  float radius = length(vVehicleRest.yz);
  float span = fwidth(radius);
  float side = smoothstep(0.041,0.083,abs(vVehicleRest.x));
  float roll = 1.0-smoothstep(0.221,0.247,radius);
  float band = 1.0-smoothstep(0.013,0.019+0.27*span,abs(radius-0.297));
  float detail = 1.0-smoothstep(0.006,0.024,span);
  float bead = (1.0-smoothstep(0.002,0.006,abs(radius-0.249))) * detail;
  float rim = (1.0-smoothstep(0.005,0.011,abs(radius-0.206))) * detail;
  float dish = (1.0-smoothstep(0.072,0.09,abs(radius-0.124)));
  float up = (normal*mat3(viewMatrix)).y;
  float sheen = saturate(0.53+0.51*up);
  reflectedLight.indirectDiffuse *= 1.0 + 0.9*roll + 0.48*sheen;
  reflectedLight.indirectSpecular += vehicleFill * (vec3(0.68,0.58,0.385) *
    (band*0.44+bead*0.21) + vec3(0.75,0.87,0.94) * (0.24*rim+
    0.052*dish*sheen+0.024*sheen*sheen)) * side;
`;

const finish = { panes, lenses, wheels };

/** Apply to the dedicated optics and road wheel materials before first draw. */
export function vehicleOptics(material: MeshStandardMaterial, style: keyof typeof finish) {
  material.onBeforeCompile = (shader) => {
    const rest = style !== 'panes';
    if (rest) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vVehicleRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVehicleRest = position;');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vVehicleRest;'
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
#ifndef MILLOS_PLAIN_OPTICS
  vec3 vehicleFill = min(vec3(1.85), irradiance + 0.23 * iblIrradiance);
  ${finish[style]}
#endif`
    );
  };
  material.customProgramCacheKey = () => `millos_vehicle_optics_v1_${style}`;
  return material;
}
