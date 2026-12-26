import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { AtmosphereState } from '../../../simulation/atmosphere';
import { carriage } from './carriage';
import { coast, coastalLight } from './coast';

type Point = [number, number, number];
interface Shot {
  end: number;
  from: Point;
  to: Point;
  look: Point;
  toward: Point;
  lens: number;
  aperture: number;
  exposure: number;
  focus?: number;
}

// Full-frame focal lengths in mm. Cuts reset the shutter. The headland
// clears the right window as the camera reaches the fourth mark.
const shots: Shot[] = [
  {
    end: 6,
    from: [-0.086, 1.34, 5.51],
    to: [0.035, 1.307, 3.03],
    look: [0.065, 1.21, -2],
    toward: [0.0, 1.19, -3.2],
    lens: 21,
    aperture: 0.72,
    exposure: 1.12,
    focus: 3.4,
  },
  {
    end: 12,
    from: [-0.04, 1.286, 0.64],
    to: [0.087, 1.168, 0.282],
    look: [0.859, 0.994, -0.034],
    toward: [0.854, 0.994, -0.055],
    lens: 27,
    aperture: 3.5,
    exposure: 0.99,
  },
  {
    end: 17,
    from: [0.32, 1.248, 0.445],
    to: [0.395, 1.172, 0.274],
    look: [0.748, 0.858, 0.158],
    toward: [0.762, 0.834, 0.149],
    lens: 37,
    aperture: 3.76,
    exposure: 0.92,
  },
  {
    end: 24,
    from: [0.144, 1.314, 0.433],
    to: [1.055, 1.519, 0.027],
    look: [1.7, 1.38, -0.232],
    toward: [3.22, 1.535, -0.143],
    lens: 34,
    aperture: 1.4,
    exposure: 0.92,
    focus: 45,
  },
  {
    end: 30,
    from: [-0.185, 1.154, -3.878],
    to: [0, 1.454, -5.628],
    look: [-0.599, 1.163, -1.04],
    toward: [0, 1.214, 2.53],
    lens: 24,
    aperture: 1.35,
    exposure: 1.12,
    focus: 3.1,
  },
];
export const duration = shots[shots.length - 1].end;
const vertexShader = `varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const develop = `
  varying vec2 tex;
  uniform sampler2D raw,depth,light;
  uniform vec2 pixel,fov;
  uniform float focus,aperture,exposure,travel,toning;
  uniform mat4 shutter;
  uniform vec4 delta;
  float zAt(vec2 uv) {return .025/(1.-texture2D(depth,uv).r*(1.-.025/500.));}
  vec3 posAt(vec2 uv){return vec3((uv*2.-1.)*fov,-1.)*zAt(uv);}
  float noise(vec2 p){return fract(52.982*fract(.06711*p.x+.005837*p.y));}
  // Reconstruct a normal from the closest of each pair of neighbours.
  // This prevents the window frame from casting a dark contour on the view.
  float occlusion(vec3 p) {
    vec3 l=p-posAt(tex-vec2(pixel.x,0.)),r=posAt(tex+vec2(pixel.x,0.))-p;
    vec3 b=p-posAt(tex-vec2(0.,pixel.y)),t=posAt(tex+vec2(0.,pixel.y))-p;
    vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
    vec2 axis=vec2(.752,.659);
    float occ=0.;
    for(int i=0;i<24;i++) {
      axis=mat2(-.737,.676,-.676,-.737)*axis;
      float u=(float(i)+.5)/24.;
      vec2 q=tex+axis*(.0018+.065*u*u)/(-p.z*fov);
      vec3 v=posAt(q)-p;
      float dist=length(v);
      occ+=max(0.,dot(n,v)/max(dist,.0001)-.094)*(1.-smoothstep(.018,.178,dist));
    }
    return max(.40,1.-occ*.124);
  }
  vec3 film(vec3 c){
    // Soft shoulder, with a gentle return towards white as the brightest
    // filaments approach paper white. Preserve a little colour in the toe.
    c=max(c,vec3(0.));
    float Y=dot(c,vec3(.2126,.7152,.0722));
    vec3 split=mix(vec3(.858,1.03,1.21),vec3(1.052,1.,.909),smoothstep(.05,.88,Y));
    c*=mix(vec3(1.),split,toning);
    c*=1.+vec3(-.021,.042,.006)*smoothstep(.0,.14,Y)*(1.-smoothstep(.19,.63,Y));
    c=(c*(1.94*c+.184))/(c*(1.92*c+.823)+.193);
    c=mix(c,vec3(dot(c,vec3(.22,.71,.07))),.053+.13*smoothstep(2.,9.,Y));
    return c*.978+vec3(.0013,.0038,.0113)*(1.-smoothstep(.0,.19,Y));
  }
  void main() {
    vec3 p=posAt(tex);
    float z=-p.z;
    vec4 prev=shutter*vec4(p,1.);
    if (z>6.95 && z<210.) prev+=delta*travel;
    vec2 velocity=clamp((prev.xy/prev.w*.5+.5-tex),vec2(-.008),vec2(.008));
    float coc=min(.008,aperture*.0019*abs(1./focus-1./z));
    vec3 c=texture2D(raw,tex).rgb;
    if(coc>pixel.y*.42||length(velocity)>pixel.y*.46) {
      float weight=1.;
      vec2 axis=vec2(.9,.436);
      for(int i=0;i<20;i++) {
        axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
        float f=(float(i)+.5)/20.;
        vec2 q=tex+axis*vec2(pixel.x/pixel.y,1.)*sqrt(f)*coc+velocity*(f-.5);
        float s=zAt(q);
        float w=1.-smoothstep(.05,.17,(z-s)/max(z,.1));
        c+=texture2D(raw,q).rgb*w; weight+=w;
      }
      c/=weight;
    }
    if(z<7.) c*=occlusion(p);
    vec3 bloom=textureLod(light,tex,1.6).rgb*.07+textureLod(light,tex,3.35).rgb*.087
             +textureLod(light,tex,4.65).rgb*.075+textureLod(light,tex,5.92).rgb*.047;
    vec2 radial=tex-.5;
    float vignette=1.-.405*smoothstep(.028,.52,dot(radial,radial));
    c=film((c+bloom*toning)*exposure*vignette);
    c+=.006*(noise(gl_FragCoord.xy)-.5)*(.22+sqrt(c.g));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`;

export function createJourney(canvas: HTMLCanvasElement, departure: AtmosphereState) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 2, 0.025, 500);
  const previous = camera.clone();
  const view = new T.Vector3(),
    target = new T.Vector3();
  const train = coast(scene);
  const lightWindows = carriage(scene);
  const hemi = new T.HemisphereLight('#accfff', '#985e55');
  const key = new T.DirectionalLight();
  const toning = new T.Uniform(1);
  scene.add(hemi, key);
  // Refresh the filtered local reflections on weather or quarter-hour
  // changes only. Never capture the previous probe in the new one.
  const probe = new T.WebGLCubeRenderTarget(256, { type });
  const cube = new T.CubeCamera(0.025, 500, probe);
  cube.position.set(0.714, 1.065, 0.097);
  const pmrem = new T.PMREMGenerator(renderer);
  let env: T.WebGLRenderTarget | null = null;
  let lastQuarter = -1,
    lastCloud = -1;
  const sunset = new T.Color('#ffb467');
  function relight(sky: AtmosphereState) {
    const light = coastalLight(sky);
    const { sun, orbit, daylight, amber, cloud, lamps, fill } = light;
    train.illuminate(light);
    lightWindows(fill, lamps);
    hemi.intensity = 0.18 + 0.85 * daylight + 0.24 * orbit.ambientLightIntensity;
    const moon = orbit.moonLightIntensity > orbit.sunLightIntensity;
    key.position.copy(sun).multiplyScalar(moon ? -1 : 1);
    key.color.set(moon ? '#a4c8ff' : '#fff4e2').lerp(sunset, amber);
    key.intensity = moon ? orbit.moonLightIntensity : 0.61 * orbit.sunLightIntensity;
    toning.value = 0.26 + 0.74 * lamps;
    scene.environmentIntensity = 0.37 + 0.13 * daylight;
    const quarter = Math.floor(sky.simulationMinutes / 15);
    if (quarter === lastQuarter && cloud === lastCloud) return;
    lastQuarter = quarter;
    lastCloud = cloud;
    scene.environment = null;
    train.move(18);
    cube.update(renderer, scene);
    env = pmrem.fromCubemap(probe.texture, env);
    scene.environment = env.texture;
  }
  relight(departure);

  const frame = new T.WebGLRenderTarget(2, 2, {
    type,
    samples: Math.min(4, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType),
  });
  const light = new T.WebGLRenderTarget(1, 1, {
    type,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const extract = new T.ShaderMaterial({
    uniforms: { raw: { value: frame.texture } },
    vertexShader,
    fragmentShader: `
    varying vec2 tex;uniform sampler2D raw;
    void main(){
      vec3 c=texture2D(raw,tex).rgb;
      float l=dot(c,vec3(.22,.71,.07));
      gl_FragColor=vec4(min(c,vec3(4.))*smoothstep(.72,2.15,l),1.);
    }`,
  });
  const uniforms = {
    raw: { value: frame.texture },
    light: { value: light.texture },
    depth: { value: frame.depthTexture },
    fov: { value: new T.Vector2() },
    pixel: { value: new T.Vector2() },
    focus: { value: 0 },
    aperture: { value: 0 },
    exposure: { value: 1 },
    toning,
    shutter: { value: new T.Matrix4() },
    delta: { value: new T.Vector4() },
    travel: { value: 0 },
  };
  const grade = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: develop });
  const quad = new FullScreenQuad(grade);
  function resize(width: number, height: number) {
    renderer.setSize(width, height, false);
    camera.aspect = previous.aspect = width / height;
    uniforms.pixel.value.set(1 / width, 1 / height);
    frame.setSize(width, height);
    light.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  function pose(
    cam: T.PerspectiveCamera,
    shot: Shot,
    start: number,
    time: number,
    yaw: number,
    pitch: number
  ) {
    const f = T.MathUtils.clamp((time - start) / (shot.end - start), 0, 1);
    const u = f * (0.36 + 0.64 * f * (3 - 2 * f));
    cam.position.fromArray(shot.from).lerp(view.fromArray(shot.to), u);
    target.fromArray(shot.look).lerp(view.fromArray(shot.toward), u);
    cam.lookAt(target);
    cam.rotateY(yaw);
    cam.rotateX(pitch);
    cam.setFocalLength(shot.lens);
    cam.updateMatrixWorld();
    return cam.position.distanceTo(target);
  }
  function render(time: number, yaw = 0, pitch = 0, moving = true) {
    const i = shots.findIndex((s) => time < s.end);
    const index = i < 0 ? shots.length - 1 : i;
    const start = index === 0 ? 0 : shots[index - 1].end,
      shot = shots[index];
    const shutter = moving ? Math.min(1 / 48, Math.max(time - start, 0)) : 0;
    pose(previous, shot, start, time - shutter, yaw, pitch);
    const focus = pose(camera, shot, start, time, yaw, pitch);
    const transform = uniforms.shutter.value.multiplyMatrices(
      previous.projectionMatrix,
      previous.matrixWorldInverse
    );
    uniforms.delta.value.set(0, 0, -1, 0).applyMatrix4(transform);
    transform.multiply(camera.matrixWorld);
    uniforms.travel.value = shutter * 3.15;
    uniforms.focus.value = shot.focus ?? focus;
    uniforms.aperture.value = shot.aperture;
    uniforms.exposure.value = shot.exposure;
    uniforms.fov.value.set(
      1 / camera.projectionMatrix.elements[0],
      1 / camera.projectionMatrix.elements[5]
    );
    train.move(time);
    renderer.setRenderTarget(frame);
    renderer.render(scene, camera);
    quad.material = extract;
    renderer.setRenderTarget(light);
    quad.render(renderer);
    quad.material = grade;
    renderer.setRenderTarget(null);
    quad.render(renderer);
  }

  function dispose() {
    const materials = new Set<T.Material>();
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        if (o instanceof T.InstancedMesh) o.dispose();
        o.geometry.dispose();
        materials.add(o.material);
      }
    });
    const maps = new Set<T.Texture>();
    for (const mat of materials) {
      if (mat instanceof T.MeshStandardMaterial) {
        for (const map of [mat.map, mat.normalMap, mat.roughnessMap]) if (map) maps.add(map);
      }
      mat.dispose();
    }
    for (const map of maps) map.dispose();
    env?.dispose();
    pmrem.dispose();
    probe.dispose();
    frame.dispose();
    light.dispose();
    grade.dispose();
    extract.dispose();
    quad.dispose();
    renderer.dispose();
  }
  return { resize, render, relight, dispose };
}
