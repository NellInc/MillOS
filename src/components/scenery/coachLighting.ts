import * as THREE from 'three';
import { hasWorldSurface } from '../../utils/worldSurface';

// The same three shallow ceiling lights that appear in the optics mesh.
// An analytic fill local to the coach, no extra Three lights or shadow maps.
export const SALOON_LENSES = [-2.4, -0.7, 1] as const;
const frame = { value: new THREE.Vector4() };
const dimmer = { value: -1 };
export function updateCoachFrame(x: number, z: number, yaw: number, night: number) {
  frame.value.set(x, z, Math.cos(yaw), Math.sin(yaw));
  dimmer.value = THREE.MathUtils.clamp(night, 0, 1);
}
export function clearCoachFrame() {
  dimmer.value = -1;
}

const MOQUETTE = /* glsl */ `
// Negative U belongs to upholstery only. Yarn is filtered in physical cm,
// so the same repeat sits on backrests and squabs, including curved returns.
float clothSpan=length(fwidth(vCoachSeat));
if(vCoachSeat.x < -1.){
  vec2 st=vec2(vCoachSeat.x+2.,vCoachSeat.y);
  vec2 motif=st/vec2(.103,.135);
  float row=floor(motif.y+.5);
  motif.x+=.5*mod(row,2.);
  vec2 d=fract(motif+.5)-.5;
  float variant=mod(row+floor(motif.x+.5),2.);
  float stripe=fract((d.y-.56*abs(d.x))*3.+.13);
  float crown=1.-smoothstep(.27,.31,abs(d.x));
  float shield=1.-smoothstep(.34,.37,abs(d.y-.08)+.36*abs(d.x));
  float grain=(1.-smoothstep(.066,.178,abs(stripe-.5)))*crown*shield;
  float stem=(1.-smoothstep(.015,.044,abs(d.x)))*(1.-smoothstep(.33,.39,abs(d.y)));
  float dash=1.-smoothstep(.038,.092,length(abs(d)-vec2(.417,.247)));
  float reed=1.-smoothstep(.25,.46,abs(d.x));
  vec3 pile=diffuseColor.rgb*vec3(.56,.69,1.03)*(.74+.44*reed);
  vec3 ear=mix(vec3(.73,.33,.08),vec3(.47,.68,.42),variant);
  vec3 yarn=mix(pile,ear,max(grain,.78*stem));
  yarn=mix(yarn,vec3(.71,.159,.048),dash);
  float nap=abs(fract(st.x*8.+.5)-.5);
  float tuck=1.-.34*(1.-smoothstep(.0,.089,nap))+.084*(1.-smoothstep(.01,.25,nap));
  float warp=1.+.115*cos(st.x*1780.)*cos(st.y*1380.)*(1.-smoothstep(.0009,.0028,clothSpan));
  diffuseColor.rgb=mix(diffuseColor.rgb,yarn*warp*tuck,1.-smoothstep(.006,.024,clothSpan));
}`;

const LIGHT = /* glsl */ `
#ifndef MILLOS_PLAIN_COACH
if(uCoachNight>=0.0){
  vec3 w = (geometryPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
  vec2 offset = w.xz - uCoachAt.xy;
  vec2 side = vec2(uCoachAt.z,-uCoachAt.w);
  vec2 forward = uCoachAt.wz;
  vec3 p=vec3(dot(offset,side), w.y, dot(offset,forward));
  if(abs(p.z)<4.05 && abs(p.x)<1.16 && p.y<3.01 && p.y>0.0) {
    vec3 wn = normal * mat3(viewMatrix);
    vec3 cn = vec3(dot(wn.xz,side),wn.y,dot(wn.xz,forward));
    float along = p.z - (${SALOON_LENSES[1].toFixed(2)});
    float pitch=${(SALOON_LENSES[1] - SALOON_LENSES[0]).toFixed(2)};
    float nearest = min(abs(along),abs(abs(along)-pitch));
    float overhead = max(0.,2.68-p.y);
    float shelter = (1.-smoothstep(.993,1.085,abs(p.x))) *
       (1.-smoothstep(3.67,3.94,abs(p.z))) * smoothstep(.41,.59,p.y);
    float nextToPane=smoothstep(.33,.96,abs(p.x));
    float panel = 1./(.92+dot(vec3(p.x,overhead,nearest),vec3(p.x,overhead,nearest)));
    float skylight = smoothstep(.52,1.99,p.y);
    // Window light falls away below the waist. Warm fittings and
    // seat handles stay readable after dusk under each opal shade.
    vec3 sun = vec3(.81,.95,1.0)*( .31+.45*nextToPane ) * skylight;
    reflectedLight.indirectDiffuse *= 1. + shelter*(1.-uCoachNight)*sun;
    // Incoming light is directional. Darken the outward cheek, shade below
    // the seat backs and retain a much cooler reflection near the windows.
    float acrossCab = max(0.,(.46+.57*cn.y-.71*cn.x*p.x));
    vec3 bounce = vec3(1.,.759,.484)*(.057+panel*(.127+.98*acrossCab));
    bounce+=vec3(.029,.048,.085)*nextToPane*skylight*max(.0,cn.x*p.x);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * shelter * bounce * uCoachNight;
    #ifdef MILLOS_COACH_BODY
      float inner = 1.-smoothstep(.94,1.024,abs(p.x));
      float floorMask=inner*(1.-smoothstep(.003,.02,abs(p.y-.58)))*smoothstep(.86,.99,cn.y);
      float edgeOfAisle = abs(p.x)-.279;
      float rubber=abs(fract(p.x*45.+.5)-.5);
      float rib=1.-smoothstep(.05,.19,rubber);
      float track=1.-smoothstep(.006,.012,abs(edgeOfAisle));
      float aa=1.-smoothstep(.004,.015,fwidth(p.x));
      vec3 runner=vec3(.76,.84,.89)*(.79+.46*aa*(.29-rib));
      vec3 tread=mix(runner,vec3(4.7,2.51,.94),track*aa);
      float endShade=1.-.53*smoothstep(.23,.48,abs(p.x))*(1.-smoothstep(.41,.94,p.z-1.25));
      reflectedLight.indirectDiffuse *= mix(vec3(1.),tread*endShade*2.11,floorMask);
      // Oiled ash slats in the roof, laid lengthways. The lamp's
      // underside is a separate physical lens, never shaded as wood.
      float ceiling = smoothstep(2.67,2.70,p.y)*(1.-smoothstep(-.95,-.85,cn.y));
      float ash=abs(fract(p.x*8.2+.5)-.5);
      float seam=1.-smoothstep(.012,.055,ash);
      float grain=smoothstep(.18,.37,ash);
      vec3 wood = vec3(.46,.273,.108)*(.95+.14*grain-.39*seam);
      reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,
        wood*(.15+panel*(.12+uCoachNight*.48)),ceiling*shelter);
      // The sill throws a soft line down the captive panels. A long
      // broken reflection follows the pressed shoulder of the body.
      float outside = smoothstep(1.055,1.095,abs(p.x)) + smoothstep(3.93,3.998,abs(p.z));
      float shoulder=1.-smoothstep(.02,.284,abs(p.y-1.274));
      float rim=1.-saturate(dot(geometryViewDir,normal));
      float sky = clamp(outside,0.,1.) * (1.-.69*uCoachNight);
      reflectedLight.indirectDiffuse *= 1.+sky*(.42+.64*shoulder+.6*rim);
      reflectedLight.indirectSpecular *= 1.+sky*(1.63*rim+1.05*shoulder);
    #endif
  }
}
#endif`;

/** Compose with the actual eye, hair, cloth and paint programs. Only materials
 * whose wearer can enter the bus require a variant. The route's frame is
 * a shared uniform, so turning a corner never changes the program key. */
export function lightInCoach(material: THREE.MeshStandardMaterial, body = false) {
  const previous = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.uCoachAt = frame;
    shader.uniforms.uCoachNight = dimmer;
    if (body) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vCoachSeat;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vCoachSeat=uv;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vCoachSeat;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
${MOQUETTE}`
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${body ? '#define MILLOS_COACH_BODY' : ''}
uniform vec4 uCoachAt;
uniform float uCoachNight;`
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`);
  };
  material.customProgramCacheKey = () => `${key}_coach_indirect_v2_${body ? 'body' : 'rider'}`;
  if (hasWorldSurface(material)) material.userData.millosWorldSurfaceComposed = true;
  material.needsUpdate = true;
}
