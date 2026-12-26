import { crowns, crownFade } from './vehicleOptics';
import * as THREE from 'three';
import { artTerm } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { hasWorldSurface } from '../../utils/worldSurface';

// The same three shallow ceiling lights that appear in the optics mesh.
// An analytic fill local to the coach, no extra Three lights or shadow maps.
export const SALOON_LENSES = [-2.4, -0.7, 1] as const;
const frame = { value: new THREE.Vector4() };
const dimmer = { value: -1 };
const paneLight = visualTerm('journeyPanes');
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
// Only the battery-fed request lens carries over-range red vertices.
// Read them before the reflected-light result so it remains visible at night.
#if defined(USE_COLOR) && !defined(MILLOS_COACH_BODY)
  // ART A10: goes to plain uRequestLamp when A10 is on for good. A lace or a
  // button carries its dye divided by the cloth it is sewn to, which passes 3.5
  // on dark shoes and shirts, so redness alone also lit those.
  totalEmissiveRadiance += vColor.rgb * step(3.5,vColor.r) * mix(1.,uRequestLamp,uArtA10);
#endif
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

    // In mobile and Low the moving coach cannot rely on a shadow atlas.
    // Intersect the key ray in carriage metres. The split windscreens are
    // 1.60..2.40 high, the waist and clerestory frame 1.56..2.63. The
    // pattern travels with the sun, even while the chassis turns beneath it.
    if (shelter > .001 && uJourneyPanes > 0.) {
      float amount = uJourneyPanes * shelter;
      float day = 1. - uCoachNight;
      float high = smoothstep(.68,1.78,p.y);
      float endWall = 1.-smoothstep(2.76,3.82,abs(p.z));
      float reveal = smoothstep(1.26,1.91,p.y)*(1.-smoothstep(2.29,2.71,p.y));
      float toSide = saturate(.51+.34*cn.x*p.x+.23*cn.y);
      // Keep the light from the broad windows cool, interrupted by
      // jambs. Green under the handrail comes from the return off the
      // enamel. Leave a dark pocket below each row of seats.
      // Window reveals occlude diffuse sky too. Match the side posts
      // and the rear of the cab, softening with distance into the aisle.
      float jamb = p.z<1.38 ? abs(mod(p.z+.9,1.2)-.6) : 1.;
      jamb = min(jamb,abs(abs(p.z-2.4)-.627));
      float skyAccess = 1.-.52*nextToPane*(1.-smoothstep(.037,.34,jamb));
      float returnLight = (.22+.78*reveal) * (.51+.49*nextToPane) * toSide * skyAccess;
      float pocket = (1.-smoothstep(.63,1.17,p.y)) * smoothstep(.19,.52,abs(p.x)) *
                     (1.-smoothstep(1.44,1.86,p.z));
      float shade = high*(.79+.15*endWall)+.42*(1.-high)-.25*pocket;
      reflectedLight.indirectDiffuse *= mix(1.,shade,amount*day);
      vec3 daylight = vec3(.33,.46,.59)*returnLight;
      // Soft green return from the moquette below each seated rider,
      // fading across the aisle and above the face. No extra light pass.
      float cushion = smoothstep(.18,.53,abs(p.x))*(1.-smoothstep(1.34,1.73,p.z));
      float lap = cushion*smoothstep(.98,1.22,p.y)*(1.-smoothstep(1.24,1.94,p.y));
      vec3 upholstery=vec3(.026,.083,.067)*lap*max(0.,-cn.y);
      daylight+=upholstery;
      daylight += vec3(.027,.069,.053)*high*max(0.,-cn.y);
      #if NUM_DIR_LIGHTS > 0
        if(day > .001) {
          vec3 keyRay = directionalLights[0].direction * mat3(viewMatrix);
          vec3 toKey = vec3(dot(keyRay.xz,side),keyRay.y,dot(keyRay.xz,forward));
          vec2 hit = (vec2(1.048,3.946)-sign(toKey.xz)*p.xz)/max(abs(toKey.xz),vec2(.0001));
          float run = max(0.,min(hit.x,hit.y));
          vec3 pane = p+toKey*run;
          float feather = .012+.018*min(run,5.);
          float opening;
          if(hit.x<hit.y) {
            float stud = pane.z<1.38 ? abs(mod(pane.z+.9,1.2)-.6) : 1.;
            stud = min(stud,abs(abs(pane.z-2.4)-.627));
            float rail = pane.z<1.77 ? abs(pane.y-2.422)-.017 : 1.;
            opening = min(min(min(pane.y-1.566,2.632-pane.y),3.64-abs(pane.z)),min(rail,stud-.037));
          } else {
            opening = min(min(pane.y-1.60,2.397-pane.y),.777-abs(pane.x));
            if(pane.z>0.)opening=min(opening,abs(pane.x)-.02);
          }
          float beam = smoothstep(-feather,feather,opening);
          // Project the narrow amber penumbra from the actual window
          // reveal. The same intersection clips the light at every stud.
          float grazingSun=1.-smoothstep(.09,.56,toKey.y);
          float fringe=(1.-smoothstep(0.,feather*2.7,abs(opening)))*grazingSun;
          daylight+=vec3(.19,.077,.019)*fringe*min(directionalLights[0].color,vec3(2.))*
             max(0.,dot(cn,toKey));
          // Broad, warm return off the opposite reveal. Use the actual
          // key colour and aperture; keep direct light out of the seat well.
          float rake = 1.-smoothstep(.16,.8,toKey.y);
          float wrap = saturate(.46-.47*dot(cn,toKey)-.24*cn.y);
          float spill = smoothstep(-.42,.18,opening)*endWall*high;
          daylight += min(directionalLights[0].color,vec3(3.)) *
            vec3(.19,.122,.067)*wrap*spill*(.48+.52*rake);
          // Grazing reflection from the sky strip on curved varnish and
          // the opaque trims. Modulate existing radiance, preserving nights.
          float grazing=1.-saturate(abs(dot(normal,geometryViewDir)));
          float sheen=grazing*grazing*reveal*nextToPane;
          reflectedLight.indirectSpecular *= 1.+amount*day*(.52*sheen-.32*pocket);
          daylight+=vec3(.056,.084,.12)*sheen*endWall;
          daylight+=vec3(.097,.044,.017)*rake*spill*max(0.,-cn.y);
          // Filter the real direct light; never replace a tree's cast
          // shadow with a synthetic lit stripe.
          // Trace the same crowns as the glass along the incoming sun ray.
          // The leaf pattern stays on the tree as the coach passes it.
          float cover=0.;
          if (beam>0. && keyRay.y>0. && uSaloonOaks[0].w>0.) {
            for(int i=0;i<4;i++) {
              vec4 tree = uSaloonOaks[i];
              if(tree.w<=0.)break;
              vec3 axis = tree.xyz-w;
              float depth = dot(axis,keyRay);
              if(depth<=run)continue;
              vec3 d = axis-depth*keyRay;
              d.y *= 1.19355;
              float r=1.85*tree.w;
              float mass=1.-smoothstep(.22,1.14,dot(d,d)/(r*r));
              if(mass>0.) {
                float gap = sin(dot(d,vec3(5.,3.,7.)))*sin(dot(d,vec3(9.,-6.,-4.)));
                cover=max(cover,mass*uSaloonLeaves[i]*(.65+.31*gap));
              }
            }
          }
          daylight *= 1.-.44*cover;
          float filterKey = mix(1.,.062+.91*beam*(1.-cover),amount*day);
          reflectedLight.directDiffuse *= filterKey;
          reflectedLight.directSpecular *= filterKey;
          reflectedLight.directDiffuse *= 1. + amount*day*.115*beam;
        }
      #endif
      // Three amber panels and a much cooler strip of glazing. A soft
      // shoulder light falls off across the aisle and on the end wall.
      float pool = panel*panel;
      float shoulderLight = saturate(.51+.61*cn.y-.81*p.x*cn.x);
      vec3 honey = vec3(1.,.54,.21)*pool*(.12+.51*shoulderLight);
      vec3 glassReturn = vec3(.068,.105,.156)*returnLight;
      // A strip of cool glazing reflected along the seat rails and hair.
      // Clip it at the end walls; metal and cloth retain their own BRDF.
      float stripReflection = reveal * nextToPane * endWall * skyAccess;
      reflectedLight.indirectSpecular *= 1. + amount * stripReflection *
        vec3(.18,.31,.46) * saturate(cn.x*p.x+.22);
      #ifndef MILLOS_COACH_BODY
        // Keep the light on the window side of hair and cloth. The rim
        // vanishes under the sill and follows the rider's turn, including
        // between lamps. Tint existing radiance rather than bleaching skin.
        float edgeView = 1. - saturate(abs(dot(normal,geometryViewDir)));
        float rimWindow = edgeView*edgeView*returnLight*endWall;
        float lampEdge = edgeView*pool*shoulderLight*high;
        daylight += vec3(.084,.145,.205)*rimWindow;
        glassReturn += vec3(.06,.114,.186)*rimWindow;
        honey += vec3(.29,.146,.046)*lampEdge;
      #endif
      reflectedLight.indirectDiffuse += diffuseColor.rgb * amount *
        (daylight*day + (honey+glassReturn+upholstery*pool)*uCoachNight);
    }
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
 * a shared uniform, so turning a corner never changes the program key.
 * `requestLamp` marks the one material whose mesh carries the lit STOPPING
 * lens (CoachCabin's `setStopLamp`). Nothing else in the saloon gives light. */
export function lightInCoach(
  material: THREE.MeshStandardMaterial,
  body = false,
  requestLamp = false
) {
  const previous = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.uCoachAt = frame;
    shader.uniforms.uSaloonOaks = { value: crowns };
    shader.uniforms.uSaloonLeaves = { value: crownFade };
    shader.uniforms.uCoachNight = dimmer;
    shader.uniforms.uJourneyPanes = paneLight;
    shader.uniforms.uRequestLamp = { value: requestLamp ? 1 : 0 };
    shader.uniforms.uArtA10 = artTerm('A10');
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
uniform vec4 uCoachAt, uSaloonOaks[4], uSaloonLeaves;
uniform float uJourneyPanes;
uniform float uRequestLamp;
uniform float uArtA10;
uniform float uCoachNight;`
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`);
  };
  material.customProgramCacheKey = () => `${key}_coach_indirect_v10_${body ? 'body' : 'rider'}`;
  if (hasWorldSurface(material)) material.userData.millosWorldSurfaceComposed = true;
  material.needsUpdate = true;
}
