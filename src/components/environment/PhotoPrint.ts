import { wrapEffect } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { Uniform } from 'three';
import { useGraphicsStore } from '../../stores/graphicsStore';

// Meter in stops before tone mapping. Read the control in update() so a
// slider drag never tears down the composer or its temporal history.
export class ExposureEffect extends Effect {
  constructor() {
    super(
      'PhotoExposure',
      `
      uniform float stops;
      void mainImage(const in vec4 colour, const in vec2 uv, out vec4 result) {
        result = vec4(colour.rgb * exp2(stops), colour.a);
      }`,
      { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['stops', new Uniform(0)]]) }
    );
  }
  override update() {
    this.uniforms.get('stops')!.value = useGraphicsStore.getState().graphics.photoExposure;
  }
}

// A warm print with cool shadows or a silver print. Fixed grain keeps a
// held photograph identical across redraws and honours reduced motion.
export class PrintEffect extends Effect {
  constructor() {
    super(
      'PhotoPrint',
      `
      uniform float silver;
      void mainImage(const in vec4 colour, const in vec2 uv, out vec4 result) {
        vec3 c = max(vec3(0.), colour.rgb);
        float y = dot(c, vec3(.2126, .7152, .0722));
        vec3 ink = mix(vec3(.91, .99, 1.07), vec3(1.07, 1., .89), smoothstep(.02,.54,y));
        vec3 printColour = mix(mix(c, vec3(y), .13) * ink, vec3(y), silver);
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))) - .5;
        vec2 p = uv - .5;
        float falloff = 1. - .21 * smoothstep(.09,.49,dot(p,p));
        result = vec4(clamp((printColour + .003) * falloff + .021 * grain * sqrt(y),0.,1.),colour.a);
      }`,
      { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['silver', new Uniform(0)]]) }
    );
  }
  override update() {
    this.uniforms.get('silver')!.value = useGraphicsStore.getState().graphics.photoSilver ? 1 : 0;
  }
}
export const PhotoExposure = wrapEffect(ExposureEffect);
export const PhotoPrint = wrapEffect(PrintEffect);
