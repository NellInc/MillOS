import { Vector4, type MeshStandardMaterial } from 'three';
import { WAY_LAMPS, WAY_TREES } from '../../constants/meadowWay';
import { visualTerm } from '../../runtime/visualTerms';
import { LIVE_SKY } from '../../simulation/liveSky';

const way = visualTerm('journeyWay');
const lights = visualTerm('journeyLight');
const rain = new Vector4();
const wipe = new Vector4();
// Same oak crown dimensions as InstancedFoliage. Centre and relative
// scale suffice for the reflection; no second scene or cube capture.
export const crownFade = new Vector4(0, 0, 0, 0);
export const crowns = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0));
const lanterns = [new Vector4(), new Vector4()];

// Only the two nearest lantern heads can fall inside the short reflection
// radius along the avenue. Fade before exchanging them at a midpoint.
export function updateCoachGlass(
  x: number,
  z: number,
  level: number,
  weather: string,
  seconds: number
) {
  const named = weather === 'storm' ? 1 : weather === 'rain' ? 0.66 : 0;
  rain.set(LIVE_SKY.on ? Math.min(1, LIVE_SKY.precipitation) : named, seconds, 0, 0);
  // Park against the outside posts. The simulation clock stops both the
  // actual blade and its track; reduced motion supplies zero seconds.
  const phase = rain.x ? seconds * (weather === 'storm' ? 5.2 : 3.2) : 0;
  const angle = 0.46 * Math.cos(phase);
  wipe.set(Math.sin(angle), Math.cos(angle), -Math.sin(phase), angle);
  lanterns[0].w = lanterns[1].w = 0;
  let count = 0;
  crownFade.set(0, 0, 0, 0);
  if (way.value > 0)
    for (const tree of WAY_TREES) {
      const dx = x - tree[0],
        dz = z - tree[1];
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq >= 144) continue;
      const t = Math.min(1, (144 - distanceSq) / 63);
      crownFade.setComponent(count, t * t * (3 - 2 * t));
      crowns[count++].set(tree[0], 3.3 * tree[2], tree[1], tree[2]);
      if (count === crowns.length) break;
    }
  while (count < crowns.length) crowns[count++].w = 0;
  const power = level * way.value * lights.value;
  if (power > 0) {
    for (const [post, along, sign] of WAY_LAMPS) {
      const head = post + sign * 0.89;
      const distance = (x - head) ** 2 + (z - along) ** 2;
      if (distance >= 64) continue;
      const weight = power * (1 - distance / 64) ** 2;
      if (weight > lanterns[0].w) {
        lanterns[1].copy(lanterns[0]);
        lanterns[0].set(head, 3.48, along, weight);
      } else if (weight > lanterns[1].w) lanterns[1].set(head, 3.48, along, weight);
    }
  }
  return angle;
}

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

// Beads stay anchored to the sliding leaves. Each larger drop descends in
// its own lane, accelerating out of a pinning point. Filter below a pixel.
const coachPanes =
  panes.replace(
    '  float face =',
    /* glsl */ `
  // Trace only the outgoing reflection. Transmitted passengers and
  // fields remain visible, including from the accessible bay.
  if(gl_FrontFacing && mirror.y>-.25) {
    float grove=0.;
    for(int j=0;j<4;j++){
      vec4 oak=uWayCrowns[j];
      if(oak.w<=0.)break;
      vec3 toTree=oak.xyz-vPaneWorld;
      float run=dot(toTree,mirror);
      vec3 miss=toTree-mirror*max(0.,run);
      miss.y*=1.19355;
      float radius=1.85*oak.w;
      float fade=uCrownFade[j]*smoothstep(.2,1.2,run);
      grove=max(grove,fade*(1.-smoothstep(.43,1.13,dot(miss,miss)/(radius*radius))));
    }
    landscape=mix(landscape,vec3(.063,.127,.066)+.06*horizon,grove);
    glint*=1.-grove;
  }
  float face =`
  ) +
  /* glsl */ `
  vec2 paneMetres = vec2(vVehicleRest.z + vVehicleRest.x, vVehicleRest.y);
  float resolution = 1.0 - smoothstep(.002, .011, length(fwidth(paneMetres)));
  float bead = 0., sparkle = 0.;
  if (uCoachRain.x > 0. && resolution > 0.) {
    vec2 grid = paneMetres * vec2(28., 14.);
    vec2 cell = floor(grid);
    vec3 seed = fract(cell.xyx * vec3(.1031,.103,.0973));
    seed += dot(seed,seed.yzx + 33.33);
    seed = fract((seed.xxy + seed.yzz) * seed.zyx);
    float fall = fract(uCoachRain.y * (.29 + .41 * seed.z) + seed.x);
    float drift = smoothstep(.38,1.,fall);
    vec2 d = fract(grid) - vec2(.24 + .52*seed.y, .78 - .56*drift);
    d.y *= 1.52 - .5*drift;
    float r = length(d);
    float body = .06 + .095*seed.z;
    float wet = uCoachRain.x * resolution * smoothstep(0.,.09,fall)
      * (1. - smoothstep(.85,1.,fall));
    if(vVehicleRest.z > 3.9 && abs(vVehicleRest.x) < .81) {
      // Same rake and spindle centres as the rubber edges. Clear only
      // the sector each blade can physically reach, not the side windows.
      vec2 arm = vec2(abs(vVehicleRest.x) - .407, (vVehicleRest.y - 1.58)*1.0016);
      float radius = length(arm);
      float sector = smoothstep(.145,.16,radius)*(1.-smoothstep(.752,.765,radius)) *
        (1.-smoothstep(.49,.51,abs(arm.x)/max(.001,arm.y)));
      float deltaBlade = arm.x*uCoachWipe.y - arm.y*uCoachWipe.x;
      float recovery = smoothstep(.02,.4,abs(deltaBlade) + deltaBlade*uCoachWipe.z*.75);
      wet *= 1.-sector*(.96-.54*recovery);
    }
    // A thinning wake behind the descending drop. Confine the run to
    // the same wiped sector and soften before a thread becomes subpixel.
    float wakeWidth = .026+.021*seed.z;
    float thread = abs(d.x+.019*sin(19.*d.y+seed.x*6.28));
    float trail = wet*drift*smoothstep(.01,.12,d.y)*
      (1.-smoothstep(.15,.66,d.y))*(1.-smoothstep(wakeWidth,wakeWidth+.09,thread));
    float meniscus = (1.-smoothstep(.012,.057,abs(r-body)))*wet;
    bead = wet * (1. - smoothstep(body*.6,body+.045,r));
    bead=max(bead,.61*trail);
    reflectedLight.indirectSpecular+=vehicleFill*vec3(.72,.88,1.)*
      (.43*meniscus*(.5-.5*clamp(d.y/body,-1.,1.))+.31*trail);
    sparkle = bead * smoothstep(.0,.09,d.y-.45*d.x);
    diffuseColor.a += (1. - diffuseColor.a) * .53 * bead;
    reflectedLight.indirectSpecular += vehicleFill * (.11 * bead + 1.8 * sparkle);
  }
  for (int i=0; i<2; i++) {
    vec4 head = uWayHeads[i];
    if (head.w > 0.) {
      vec3 toHead = head.xyz - vPaneWorld;
      vec3 ray = gl_FrontFacing ? mirror : -geometryViewDir * mat3(viewMatrix);
      vec3 offset = toHead - ray * max(0.,dot(ray,toHead));
      float blur = dot(offset.xz,offset.xz) + offset.y*offset.y*.085;
      float streak = head.w / (1. + 15.*blur);
      reflectedLight.indirectSpecular += vec3(1.,.56,.19) * streak *
        (.6 + 1.25*uCoachRain.x + 4.*bead);
    }
  }
`;

const finish = { panes, coachPanes, lenses, wheels };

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
    if (style === 'coachPanes') {
      shader.uniforms.uCoachRain = { value: rain };
      shader.uniforms.uCoachWipe = { value: wipe };
      shader.uniforms.uCrownFade = { value: crownFade };
      shader.uniforms.uWayCrowns = { value: crowns };
      shader.uniforms.uWayHeads = { value: lanterns };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPaneWorld;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvPaneWorld = (modelMatrix * vec4(position,1.)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPaneWorld;\nuniform vec4 uCrownFade, uCoachRain, uCoachWipe, uWayHeads[2], uWayCrowns[4];'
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
  material.customProgramCacheKey = () => `millos_vehicle_optics_v5_${style}`;
  return material;
}
