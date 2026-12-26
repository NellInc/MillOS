import { RenderPass } from 'postprocessing';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  selectInAppReducedMotion,
  useMotionPreferenceStore,
} from '../../stores/motionPreferenceStore';
import { useMillTour } from '../millTourPath';
import { EyeCompany, MOST_PARTS, PART_SLACK, type Part } from './eyeCompany';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

// Where a pixel was in the last picture. Most of the world stands still. What goes
// along with the eye (eyeCompany.ts) does not, and lies in one of a few boxes, each
// with its own movement; but so may a pallet the forks are nearing. So the last
// picture is asked which it was: the pixel and its four neighbours are compared with
// both places, and a tie goes to the box. `goes` says that it went along.
const beforeShader = `
uniform int parts;
uniform vec4 reach;
uniform mat4 partNow[${MOST_PARTS}], partLast[${MOST_PARTS}];
uniform vec3 partMin[${MOST_PARTS}], partMax[${MOST_PARTS}];
float unlike(vec4 old, vec4 centre, sampler2D now, vec2 gap) {
  vec2 uv = old.xy / max(old.w, .00001) * .5 + .5;
  if (old.w <= 0. || any(greaterThan(abs(uv - .5), vec2(.5)))) return 9.;
  vec4 back = texture2D(history, uv);
  float off = length(back.rgb - centre.rgb);
  for (int i = 0; i < 4; ++i) {
    vec2 side = (i < 2 ? vec2(1., 0.) : vec2(0., 1.)) * (i % 2 == 0 ? gap : -gap);
    off += length(texture2D(history, uv + side).rgb - texture2D(now, vUv + side).rgb);
  }
  return off / (.1 + length(centre.rgb) + length(back.rgb))
       + min(1., abs(back.a - old.w) / max(.04, old.w * .012));
}
vec4 before(vec4 still, vec4 world, vec4 centre, sampler2D now, vec2 gap, out bool goes) {
  goes = false;
  if (parts == 0 || distance(world.xyz, reach.xyz) > reach.w) return still;
  float nearest = ${PART_SLACK};
  vec4 along = vec4(0.);
  for (int i = 0; i < parts; ++i) {
    vec4 at = partNow[i] * world;
    float away = length(max(max(partMin[i] - at.xyz, at.xyz - partMax[i]), 0.));
    if (away < nearest) {
      nearest = away;
      along = partLast[i] * at;
    }
  }
  if (along.w <= 0.) return still;
  goes = unlike(along, centre, now, gap) < 1.3 * unlike(still, centre, now, gap) + .05;
  return goes ? along : still;
}`;

// Reproject in scene-linear HDR before bloom or grading. The history's alpha
// stores eye depth in metres, not non-linear clip depth rounded to half float.
// Clip retained history to the current cross neighbourhood.
const resolveShader = `
varying vec2 vUv;
uniform sampler2D colour, depthMap, history;
uniform mat4 inverseClip, previousClip;
uniform vec2 texel;
uniform bool valid;
${beforeShader}
void main() {
  vec3 c = texture2D(colour, vUv).rgb;
  float z = texture2D(depthMap, vUv).x;
  vec4 p = inverseClip * vec4(vUv * 2. - 1., z * 2. - 1., 1.);
  float eye = 1. / max(p.w, .00001);
  vec4 old = previousClip * (p * eye);
  bool along = false;
  if (valid) old = before(old, p * eye, vec4(c, eye), colour, texel, along);
  vec2 uv = old.xy / max(old.w, .00001) * .5 + .5;
  vec3 result = c;
  if (valid && old.w > 0. && all(lessThan(abs(uv - .5), vec2(.5)))) {
    vec4 back = texture2D(history, uv);
    float speed = length((vUv - uv) / texel);
    bool still = speed < .15;
    // What goes along was compared already, and its outline is as good as still.
    if (still || along || (z < 1. && abs(back.a - old.w) < max(.04, old.w * .012))) {
      vec3 a = texture2D(colour, vUv + vec2(texel.x, 0.)).rgb;
      vec3 b = texture2D(colour, vUv - vec2(texel.x, 0.)).rgb;
      vec3 d = texture2D(colour, vUv + vec2(0., texel.y)).rgb;
      vec3 e = texture2D(colour, vUv - vec2(0., texel.y)).rgb;
      vec3 lo = min(c, min(min(a,b), min(d,e)));
      vec3 hi = max(c, max(max(a,b), max(d,e)));
      vec3 safe = clamp(back.rgb, lo, hi);
      float error = length(safe - c) / (.1 + length(hi));
      float weight = still ? .875 : .86 * (1. - .72 * smoothstep(.12, .85, error))
                                        * (1. - .65 * smoothstep(1., 14., speed));
      // A still camera can see both moving loads and subpixel trusses.
      // Jitter can change depth at an edge. Reject old coverage only if
      // the new colour is missing from the previous footprint as well.
      if (still && error > .2) {
        vec2 diagonal = vec2(texel.x, -texel.y);
        vec3 nw = texture2D(history,uv-texel).rgb;
        vec3 se = texture2D(history,uv+texel).rgb;
        vec3 ne = texture2D(history,uv+diagonal).rgb;
        vec3 sw = texture2D(history,uv-diagonal).rgb;
        vec3 oldLo = min(back.rgb,min(min(nw,se),min(ne,sw)));
        vec3 oldHi = max(back.rgb,max(max(nw,se),max(ne,sw)));
        float change = length(c-clamp(c,oldLo,oldHi))/(.1+length(hi));
        weight *= 1.-smoothstep(.4,.71,change);
      }
      result = mix(c, safe, weight);
    }
  }
  gl_FragColor = vec4(result, eye);
}`;

// Apply the shutter only to the output. Feeding blurred radiance back to
// the next frame compounds trails. Alpha already carries linear eye depth.
const copyShader = `
varying vec2 vUv;
uniform sampler2D result, depthMap, history;
uniform mat4 reprojection, inverseClip;
uniform vec2 pixel;
uniform float shutter;
float mismatch(vec4 a, vec4 b) {
  return length(a.rgb-b.rgb)/(.15+length(a.rgb)+length(b.rgb))
       + min(1.,abs(a.a-b.a)/max(.08,.03*a.a));
}
${beforeShader}
vec3 expose(vec4 centre, float depth) {
  vec4 here = vec4(vUv*2.-1., depth*2.-1., 1.);
  vec4 last = reprojection * here;
  if (parts > 0) {
    bool along;
    vec4 world = inverseClip * here;
    last = before(last/world.w, world/world.w, centre, result, pixel, along) * world.w;
  }
  if (last.w <= 0.) return centre.rgb;
  vec2 prev = last.xy/last.w*.5+.5;
  if (any(greaterThan(abs(prev-.5),vec2(.5)))) return centre.rgb;
  vec2 velocity = (prev-vUv)/pixel;
  // Account for camera translation in the depth comparison. Where
  // reprojection fails, search only changed pixels for independently
  // moving detail. Require a close colour AND depth match in the old frame.
  vec4 expected = vec4(centre.rgb,centre.a*last.w);
  vec4 back = texture2D(history,prev);
  if (mismatch(expected,back) > .22) {
    if (back.a < expected.a*.97) return centre.rgb;
    float best = .10;
    vec2 offset = vec2(0.);
    for (int i=0; i<8; ++i) {
      float angle = float(i)*.78539816;
      vec2 axis = vec2(cos(angle),sin(angle));
      for (int j=0; j<2; ++j) {
        vec2 stepPx = axis * (j==0 ? 3. : 7.);
        float score = mismatch(expected,texture2D(history,prev+stepPx*pixel)) + .02*float(j);
        if (score < best) {best=score; offset=stepPx;}
      }
    }
    if (best >= .10) return centre.rgb;
    velocity += offset;
  }
  float speed = length(velocity);
  float span = min(8.,speed*shutter);
  if (span < .75) return centre.rgb;
  vec2 stride = pixel*velocity*(span/(6.*speed));
  vec3 c = centre.rgb;
  float sum = 1.;
  for(int i=-3; i<=3; ++i) {
    if(i==0) continue;
    vec4 tap = texture2D(result,vUv+float(i)*stride);
    float weight = 1.-smoothstep(.015,.06,abs(tap.a-centre.a)/max(centre.a,.1));
    c += tap.rgb*weight;
    sum += weight;
  }
  return c/sum;
}
void main() {
  float depth = texture2D(depthMap,vUv).x;
  vec4 centre = texture2D(result,vUv);
  gl_FragDepth = depth;
  gl_FragColor = vec4(shutter>0. && depth<1. ? expose(centre,depth) : centre.rgb,1.);
}`;

// 180 degree shutter at 60 Hz. Never integrate a stall or a held frame.
export function shutterFraction(delta: number) {
  return delta > 0 && delta <= 0.1 ? Math.min(0.5, 1 / (120 * delta)) : 0;
}

const offsets = [
  [0, -1 / 6],
  [-1 / 4, 1 / 6],
  [1 / 4, -7 / 18],
  [-3 / 8, -1 / 18],
  [1 / 8, 5 / 18],
  [-1 / 8, -5 / 18],
  [3 / 8, 1 / 18],
  [-7 / 16, 7 / 18],
];
export function temporalExtent(size: number, upscale: boolean) {
  return Math.max(1, Math.round(size * (upscale ? 0.75 : 1)));
}

const middle = new THREE.Vector3();

class TemporalHistory {
  readonly scene = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  front = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  back = this.front.clone();
  readonly current = new THREE.Matrix4();
  readonly projection = new THREE.Matrix4();
  readonly inverse = new THREE.Matrix4();
  readonly lastPosition = new THREE.Vector3();
  readonly lastRotation = new THREE.Quaternion();
  readonly uniforms = {
    colour: { value: this.scene.texture },
    depthMap: { value: this.scene.depthTexture },
    history: { value: this.back.texture },
    inverseClip: { value: new THREE.Matrix4() },
    previousClip: { value: new THREE.Matrix4() },
    texel: { value: new THREE.Vector2() },
    valid: { value: false },
  };
  /** What goes along with the eye: how many boxes, a ball round them all, and each box. */
  readonly company = {
    parts: { value: 0 },
    reach: { value: new THREE.Vector4() },
    partNow: { value: Array.from({ length: MOST_PARTS }, () => new THREE.Matrix4()) },
    partLast: { value: Array.from({ length: MOST_PARTS }, () => new THREE.Matrix4()) },
    partMin: { value: Array.from({ length: MOST_PARTS }, () => new THREE.Vector3()) },
    partMax: { value: Array.from({ length: MOST_PARTS }, () => new THREE.Vector3()) },
  };
  /** Where each of them was in the last picture that showed it. */
  readonly were = new WeakMap<Part, { picture: number; at: THREE.Matrix4 }>();
  picture = 0;
  readonly resolve = new THREE.ShaderMaterial({
    uniforms: { ...this.uniforms, ...this.company },
    vertexShader,
    fragmentShader: resolveShader,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  readonly copy = new THREE.ShaderMaterial({
    uniforms: {
      result: { value: this.front.texture },
      depthMap: this.uniforms.depthMap,
      history: this.uniforms.history,
      reprojection: { value: new THREE.Matrix4() },
      inverseClip: this.uniforms.inverseClip,
      ...this.company,
      pixel: { value: new THREE.Vector2() },
      shutter: { value: 0 },
    },
    vertexShader,
    fragmentShader: copyShader,
    depthFunc: THREE.AlwaysDepth,
    blending: THREE.NoBlending,
  });
  readonly quad = new FullScreenQuad(this.resolve);
  frame = 0;

  prepare(camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, upscale: boolean) {
    const { width, height } = target;
    const w = temporalExtent(width, upscale),
      h = temporalExtent(height, upscale);
    if (
      this.front.width !== width ||
      this.front.height !== height ||
      this.scene.width !== w ||
      this.scene.height !== h ||
      this.lastPosition.distanceToSquared(camera.position) > 9 ||
      Math.abs(this.lastRotation.dot(camera.quaternion)) < 0.98 ||
      // 10 and 14 hold only near and far. History is compared in metres, so it outlives a
      // ride that brings the near distance in beside somebody. The lens is worked out from
      // that distance, so it comes back different in its last digit.
      this.projection.elements.some(
        (value, i) =>
          i !== 10 && i !== 14 && Math.abs(value - camera.projectionMatrix.elements[i]) > 1e-9
      )
    )
      this.frame = 0;
    this.scene.setSize(w, h);
    this.front.setSize(width, height);
    this.back.setSize(width, height);
    this.uniforms.texel.value.set(1 / w, 1 / h);
    this.uniforms.valid.value = this.frame > 0;
    this.projection.copy(camera.projectionMatrix);
    this.inverse.copy(camera.projectionMatrixInverse);
    this.lastPosition.copy(camera.position);
    this.lastRotation.copy(camera.quaternion);
    const offset = offsets[this.frame % offsets.length];
    camera.projectionMatrix.elements[8] += (2 * offset[0]) / w;
    camera.projectionMatrix.elements[9] += (2 * offset[1]) / h;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /** Tells both shaders where each part is now and where the last picture had it. */
  private tell(company: readonly Part[]) {
    const { parts, reach, partNow, partLast, partMin, partMax } = this.company;
    let count = 0;
    this.picture++;
    for (const part of company) {
      if (part.min.x > part.max.x) continue;
      const { matrixWorld } = part.at;
      let was = this.were.get(part);
      if (!was) this.were.set(part, (was = { picture: -1, at: new THREE.Matrix4() }));
      if (this.frame > 0 && was.picture === this.picture - 1) {
        partNow.value[count].copy(matrixWorld).invert();
        partLast.value[count].multiplyMatrices(this.uniforms.previousClip.value, was.at);
        partMin.value[count].copy(part.min);
        partMax.value[count].copy(part.max);
        middle.addVectors(part.min, part.max).multiplyScalar(0.5).applyMatrix4(matrixWorld);
        if (count === 0) reach.value.set(middle.x, middle.y, middle.z, 0);
        const away = middle.distanceTo(reach.value as unknown as THREE.Vector3);
        reach.value.w = Math.max(
          reach.value.w,
          away + part.min.distanceTo(part.max) / 2 + PART_SLACK
        );
        count++;
      }
      was.at.copy(matrixWorld);
      was.picture = this.picture;
    }
    parts.value = count;
  }

  finish(
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    target: THREE.WebGLRenderTarget,
    shutter: number,
    company: readonly Part[]
  ) {
    this.current.multiplyMatrices(this.projection, camera.matrixWorldInverse);
    this.uniforms.inverseClip.value.copy(this.current).invert();
    this.tell(company);
    this.uniforms.history.value = this.back.texture;
    this.quad.material = this.resolve;
    renderer.setRenderTarget(this.front);
    this.quad.render(renderer);
    this.copy.uniforms.result.value = this.front.texture;
    this.copy.uniforms.shutter.value = this.frame > 0 ? shutter : 0;
    if (this.copy.uniforms.shutter.value > 0) {
      this.copy.uniforms.pixel.value.set(1 / target.width, 1 / target.height);
      this.copy.uniforms.reprojection.value.multiplyMatrices(
        this.uniforms.previousClip.value,
        this.uniforms.inverseClip.value
      );
    }
    this.quad.material = this.copy;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
    this.uniforms.previousClip.value.copy(this.current);
    const previous = this.back;
    this.back = this.front;
    this.front = previous;
    this.frame++;
  }

  dispose() {
    this.scene.dispose();
    this.front.dispose();
    this.back.dispose();
    this.quad.dispose();
    this.resolve.dispose();
    this.copy.dispose();
  }
}

class TemporalRenderPass extends RenderPass {
  private history?: TemporalHistory;
  private readonly company = new EyeCompany();
  private readonly reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');
  constructor(
    scene: THREE.Scene,
    private readonly view: THREE.Camera
  ) {
    super(scene, view);
  }

  override render(...args: Parameters<RenderPass['render']>) {
    const [renderer, input, output, delta, stencil] = args;
    const settings = useGraphicsStore.getState().graphics;
    const camera = this.view;
    if (
      !settings.enableTemporalAA ||
      !(camera instanceof THREE.PerspectiveCamera) ||
      !input ||
      this.renderToScreen
    ) {
      this.history?.dispose();
      this.history = undefined;
      super.render(...args);
      return;
    }
    const history = (this.history ??= new TemporalHistory());
    history.prepare(camera, input, settings.enableTemporalUpscale);
    try {
      super.render(renderer, history.scene, output, delta, stencil);
    } finally {
      camera.projectionMatrix.copy(history.projection);
      camera.projectionMatrixInverse.copy(history.inverse);
    }
    const tour = useMillTour.getState();
    const blur =
      settings.enableMotionBlur &&
      !settings.enablePhotoMode &&
      !(tour.shot >= 0 && tour.lens) &&
      !(this.reduced && this.reduced.matches) &&
      !selectInAppReducedMotion(useMotionPreferenceStore.getState());
    history.finish(
      renderer,
      camera,
      input,
      blur ? shutterFraction(delta ?? 0) : 0,
      this.company.now(this.scene)
    );
  }

  override dispose() {
    this.history?.dispose();
    this.history = undefined;
    super.dispose();
  }
}

export function createTemporalRenderPass(scene: THREE.Scene, camera: THREE.Camera) {
  return new TemporalRenderPass(scene, camera);
}
