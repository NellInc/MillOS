import { tourFocus, tourShutter } from '../millTourPath';
import { wrapEffect } from '@react-three/postprocessing';
import { BlendFunction, BloomEffect, Effect, EffectAttribute } from 'postprocessing';
import { type Camera, Matrix4, Uniform, Vector3, type WebGLRenderTarget } from 'three';
import {
  type AtmosphereState,
  createCelestialState,
  sampleCelestial,
} from '../../simulation/atmosphere';
import { dawnGradeShare } from './dayTurn';

// postprocessing invalidates its two targets when adding a float depth texture,
// but only detaches it when removing the last depth pass. Three then resolves
// MSAA float depth into a 24-bit renderbuffer (INVALID_OPERATION on Metal).
// Recreate both attachments once on that edge, before the next beauty draw.
export function syncComposerDepth(
  previous: WebGLRenderTarget | null,
  input: WebGLRenderTarget,
  output: WebGLRenderTarget
) {
  if (input.depthTexture) return input;
  if (previous === input && input.samples > 0) {
    input.dispose();
    output.dispose();
  }
  return null;
}

// The sky and the grade share a solar orbit, including weather occlusion.
// Keep the same uniforms when a shot changes or the player scrubs the clock.
const sun = createCelestialState();
const filmBalance = new Uniform(new Vector3());
const lampStrength = new Uniform(0);

export function updateFilmLight(sky: AtmosphereState) {
  const { goldenHour, sunOpacity } = sampleCelestial(sky, sun);
  // The two halves meet at solar noon, where goldenHour is already zero.
  // E12 takes most of the morning's amber out: dawn is rose (dayTurn.ts).
  const amber =
    goldenHour * sunOpacity * (sky.solarAngle < Math.PI / 2 ? 0.62 * dawnGradeShare() : 1);
  const night = 1 - sky.daylight;
  filmBalance.value.set(0.16 + 0.84 * night, 0.2 + 0.5 * night + 0.3 * amber, amber);
  // In daylight retain a trace of glow on lit fittings inside the hall.
  lampStrength.value = 0.145 * (1 - 0.94 * sky.daylight * sky.lightMultiplier);
}

// Grade scene radiance before the display shoulder. Preserve black, fade
// the split tone off paper white and protect saturated signals and signage.
export class FilmicGradeEffect extends Effect {
  constructor() {
    super(
      'FilmicGrade',
      `
      uniform vec3 filmBalance;
      void mainImage(const in vec4 colour, const in vec2 uv, out vec4 result) {
        vec3 c = max(colour.rgb, vec3(0.0));
        float y = dot(c, vec3(.2126, .7152, .0722));
        float lo = min(c.r, min(c.g, c.b));
        float hi = max(c.r, max(c.g, c.b));
        float protect = 1.0 - smoothstep(.65, .98, (hi-lo)/max(.001,hi));
        float shadow = 1.0 - smoothstep(.016, .17, y);
        float sun = smoothstep(.24, .88, y);
        vec3 balance = shadow * filmBalance.x * vec3(-.072, .004, .138)
                     + (1.0-shadow-sun) * filmBalance.y * vec3(-.032, .017, -.041)
                     + sun * filmBalance.z * vec3(.077, -.009, -.101);
        float gain = 1.0 + .105*shadow + .046*smoothstep(.14, .55, y)
                          - .121*smoothstep(.72, 3.5, y);
        result = vec4(c * gain * (1.0+balance*protect*(1.0-smoothstep(.92,2.4,lo))), colour.a);
      }`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map([['filmBalance', filmBalance]]),
      }
    );
  }
}

export const FilmicGrade = wrapEffect(FilmicGradeEffect);

// Diffuse only warm practicals and very bright neutral lamps. Reject the
// blue sky and cap hot emitters before the blur, independent of the regular
// bloom threshold. This also reaches windows and lanterns in the village.
export class LampGlowEffect extends BloomEffect {
  constructor() {
    super({
      blendFunction: BlendFunction.ADD,
      mipmapBlur: true,
      levels: 5,
      radius: 0.79,
    });
    this.uniforms.set('intensity', lampStrength);
    this.luminanceMaterial.fragmentShader = `
      uniform highp sampler2D inputBuffer;
      varying vec2 vUv;
      void main() {
        vec3 c = max(texture2D(inputBuffer, vUv).rgb, vec3(0.));
        float y = dot(c, vec3(.2126,.7152,.0722));
        float warm = smoothstep(.065, .38, (c.r-c.b)/max(.01,y));
        float emit = mix(smoothstep(1.35, 2.3, y), smoothstep(.43, 1.22, y), warm);
        emit *= smoothstep(.22, .52, c.g / max(.01,c.r));
        vec3 halo = c * vec3(1.,.89,.73) * (emit / (1.+.44*y));
        gl_FragColor = vec4(halo, 1.);
      }`;
  }
}

export const LampGlow = wrapEffect(LampGlowEffect);

// A short contact term, complementary to the broad N8AO pass. Use the
// nearer depth derivative at silhouettes and fade before sub-pixel sampling.
export class ContactDetailEffect extends Effect {
  camera?: Camera;
  constructor() {
    super(
      'ContactDetail',
      `
      uniform mat4 invProjection;
      vec3 surfaceAt(vec2 uv, float depth) {
        vec4 h = invProjection * vec4(uv*2.-1.,depth*2.-1.,1.);
        return h.xyz / h.w;
      }
      vec3 neighbour(vec2 uv) { return surfaceAt(uv, readDepth(uv)); }
      void mainImage(const in vec4 colour, const in vec2 uv, const in float depth, out vec4 result) {
        vec3 p = surfaceAt(uv,depth);
        result = colour;
        if (depth>=.99999 || -p.z>62.) return;
        vec2 dx = vec2(texelSize.x,0.), dy = vec2(0.,texelSize.y);
        vec3 l = p-neighbour(uv-dx), r = neighbour(uv+dx)-p;
        vec3 b = p-neighbour(uv-dy), t = neighbour(uv+dy)-p;
        vec3 n = cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t);
        n /= max(length(n),1e-9);
        vec2 radius = .085 / (-p.z * vec2(invProjection[0][0],invProjection[1][1]));
        vec2 axis = vec2(.752,.659);
        float contact = 0.;
        for(int i=0;i<12;i++) {
          axis = mat2(-.73737,.67549,-.67549,-.73737) * axis;
          vec2 q = uv + axis*radius*(.12+.88*float(i)/11.);
          q = (floor(q*resolution)+.5)*texelSize;
          vec3 v = neighbour(q)-p;
          float d = length(v);
          contact += max(0.,dot(n,v)/max(d,.0001)-.115)*(1.-smoothstep(.025,.22,d));
        }
        float visible = smoothstep(1.,3.,radius.y*resolution.y) * (1.-smoothstep(40.,62.,-p.z));
        result.rgb *= 1. - visible * min(.27, contact*.066);
      }`,
      {
        attributes: EffectAttribute.DEPTH,
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map([['invProjection', new Uniform(new Matrix4())]]),
      }
    );
  }
  override update() {
    if (this.camera)
      this.uniforms.get('invProjection')!.value = this.camera.projectionMatrixInverse;
  }
}

export const ContactDetail = wrapEffect(ContactDetailEffect);

// Reproject the current depth into the start of this shot's exposure.
// Reject closer taps to stop a pillar bleeding across a distant landscape.
export class TourLensEffect extends Effect {
  constructor() {
    super(
      'TourLens',
      `
      uniform mat4 shutter;
      uniform float focusMetres;
      void mainImage(const in vec4 colour, const in vec2 uv, const in float depth, out vec4 result) {
        vec4 prev = shutter * vec4(uv*2.-1.,depth*2.-1.,1.);
        vec2 velocity = clamp(.5+.5*prev.xy/max(.001,prev.w)-uv,vec2(-.006),vec2(.006));
        float z = max(.1,-getViewZ(depth));
        float radius = min(.004, .019*abs(1./max(focusMetres,1.) - 1./z));
        vec3 c = colour.rgb;
        if (radius > .42*texelSize.y || length(velocity)>.42*texelSize.y) {
          float weight = 1.;
          vec2 axis = vec2(.9,.436);
          for (int i=0;i<12;i++) {
            axis = mat2(-.73737,.67549,-.67549,-.73737)*axis;
            float f = (float(i)+.5)/12.;
            vec2 q = uv+axis*vec2(1./aspect,1.)*sqrt(f)*radius+velocity*(f-.5);
            float tap = -getViewZ(readDepth(q));
            float w = 1.-smoothstep(.04,.16,(z-tap)/z);
            c += texture2D(inputBuffer,q).rgb * w;
            weight += w;
          }
          c /= weight;
        }
        result = vec4(c,colour.a);
      }`,
      {
        attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, Uniform>([
          ['shutter', new Uniform(tourShutter)],
          ['focusMetres', new Uniform(1)],
        ]),
      }
    );
  }
  override update() {
    this.uniforms.get('focusMetres')!.value = tourFocus.value;
  }
}
export const TourLens = wrapEffect(TourLensEffect);
