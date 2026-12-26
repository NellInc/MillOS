import * as THREE from 'three';
import { useGraphicsStore } from '../stores/graphicsStore';
import { FACTORY_BOUNDS, PROCESS_GALLERY_POST_X, SITE_LAYOUT } from '../constants/siteLayout';
import {
  buildGalleryDeck,
  buildProcessPads,
  hallDressingSolids,
  PROCESS_PAD_TOP,
} from '../components/infrastructure/hallDressingLayout';
import { distanceFieldsEnabled, distanceTerm } from './distanceFields';
import { millFloorSize } from '../constants/millBank';
import { artOn } from '../runtime/artSwitches';

// Metres, positive in air. The first layer passes through the 16 cm pads,
// and layer 35 cuts the thin gallery plates. Leave out the receivers (floor,
// walls), moving kit and the outdoor silo yard. This never drives collision.
const CELL = 0.25,
  REACH = 4,
  BASE = PROCESS_PAD_TOP / 2;
const { minX, minZ, maxX, maxZ } = FACTORY_BOUNDS;
const W = (maxX - minX) / CELL,
  H = 56,
  D = (maxZ - minZ) / CELL;

function bakeHall() {
  const data = new Uint8Array(W * H * D).fill(255);
  // Rasterise each box only within the truncation band. Union is min, so
  // assembly order cannot imprint seams on neighbouring solids.
  function box(x: number, y: number, z: number, w: number, h: number, d: number) {
    const x0 = Math.max(0, Math.floor((x - w / 2 - REACH - minX) / CELL));
    const x1 = Math.min(W, Math.ceil((x + w / 2 + REACH - minX) / CELL));
    const z0 = Math.max(0, Math.floor((z - d / 2 - REACH - minZ) / CELL));
    const z1 = Math.min(D, Math.ceil((z + d / 2 + REACH - minZ) / CELL));
    const y0 = Math.max(0, Math.floor((y - h / 2 - REACH - BASE) / CELL));
    const y1 = Math.min(H, Math.ceil((y + h / 2 + REACH - BASE) / CELL));
    for (let k = z0; k < z1; k++) {
      const dz = Math.abs(minZ + (k + 0.5) * CELL - z) - d / 2;
      for (let j = y0; j < y1; j++) {
        const dy = Math.abs(BASE + j * CELL - y) - h / 2;
        const yz = Math.max(0, dy) ** 2 + Math.max(0, dz) ** 2;
        if (yz >= REACH * REACH) continue;
        let n = (k * H + j) * W + x0;
        for (let i = x0; i < x1; i++, n++) {
          const dx = Math.abs(minX + (i + 0.5) * CELL - x) - w / 2;
          const signed = Math.sqrt(yz + Math.max(0, dx) ** 2) + Math.min(0, Math.max(dx, dy, dz));
          data[n] = Math.min(data[n], Math.max(0, Math.round((signed / REACH + 1) * 127.5)));
        }
      }
    }
  }

  const { machines, machineDimensions: size, factory, datum } = SITE_LAYOUT;
  for (const { position: p, scale: s } of [...buildProcessPads(), ...buildGalleryDeck()])
    box(...p, ...s);
  for (const [row, dimensions] of [
    [machines.rollerMills, millFloorSize(size.rollerMill)],
    [machines.packers, size.packer],
    [machines.sifters, size.sifter],
  ] as const) {
    for (const {
      position: [x, y, z],
    } of row)
      box(x, y + dimensions[1] / 2, z, ...dimensions);
  }
  for (const x of PROCESS_GALLERY_POST_X)
    for (const side of [-1, 1]) {
      const z = factory.zones.sifting + 4.8 * side;
      box(x, 0.06, z, 0.62, 0.12, 0.62);
      box(x, datum.mezzanine / 2, z, 0.36, datum.mezzanine, 0.36);
    }
  for (const b of hallDressingSolids()) {
    box(
      (b.minX + b.maxX) / 2,
      (b.minY + b.maxY) / 2,
      (b.minZ + b.maxZ) / 2,
      b.maxX - b.minX,
      b.maxY - b.minY,
      b.maxZ - b.minZ
    );
  }
  const t = new THREE.Data3DTexture(data, W, H, D);
  t.format = THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let volume: THREE.Data3DTexture | undefined;
export function hallDistanceTexture() {
  return (volume ??= bakeHall());
}

// Trilinear CPU equivalent of the floor and lighting sampler. The volume
// stays immutable and shared between all consumers, including airborne flour.
export function hallDistance(x: number, y: number, z: number) {
  const u = (x - minX) / CELL - 0.5,
    v = (y - BASE) / CELL,
    w = (z - minZ) / CELL - 0.5;
  if (u < 0 || u >= W - 1 || v < -0.5 || v >= H - 1 || w < 0 || w >= D - 1) return REACH;
  const data = hallDistanceTexture().image.data as Uint8Array;
  const i = Math.floor(u),
    j = Math.max(0, Math.floor(v)),
    k = Math.floor(w);
  const a = u - i,
    b = Math.max(0, v - j),
    c = w - k,
    n = (k * H + j) * W + i,
    m = n + W * H;
  const lo =
    (1 - b) * ((1 - a) * data[n] + a * data[n + 1]) +
    b * ((1 - a) * data[n + W] + a * data[n + W + 1]);
  const hi =
    (1 - b) * ((1 - a) * data[m] + a * data[m + 1]) +
    b * ((1 - a) * data[m + W] + a * data[m + W + 1]);
  return ((lo * (1 - c) + hi * c) / 127.5 - 1) * REACH;
}

export const HALL_DISTANCE_GLSL = `
uniform highp sampler3D uHallDistance;
float hallDistance(vec3 p){
  vec3 uvw=(p-vec3(${minX.toFixed(2)},${(BASE - CELL / 2).toFixed(3)},${minZ.toFixed(2)}))
    /vec3(${(W * CELL).toFixed(1)},${(H * CELL).toFixed(1)},${(D * CELL).toFixed(1)});
  if(any(lessThan(uvw,vec3(0.)))||any(greaterThan(uvw,vec3(1.)))) return ${REACH.toFixed(1)};
  return (textureLod(uHallDistance,uvw,0.).r*2.-1.)*${REACH.toFixed(1)};
}
`;

// A short cone to the celestial key. Visibility softens with the clearance /
// distance ratio, so a contact stays tight while a raised deck casts a soft edge.
const fieldShadowGLSL = `
uniform float uFieldAO;
uniform float uFieldShadow;
float flourSeed(vec2 tile){
  vec3 p=fract(tile.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float flourPatch(vec2 p){
  vec2 corner=floor(p), t=smoothstep(vec2(0.),vec2(1.),fract(p));
  return mix(mix(flourSeed(corner),flourSeed(corner+vec2(1.,0.)),t.x),
             mix(flourSeed(corner+vec2(0.,1.)),flourSeed(corner+1.),t.x),t.y);
}
float hallVisibility(vec3 p, vec3 dir) {
  float visibility=1., t=.16;
  for(int i=0;i<8;i++){
    float gap=hallDistance(p+vec3(0.,.19,0.)+dir*t);
    visibility=min(visibility,smoothstep(.015,.08+.19*t,gap));
    t+=max(.14,gap*.93);
    if(visibility<.01||t>11.)break;
  }
  return visibility;
}
`;

const ambient = distanceTerm('sdfAO');
export const fieldDust = distanceTerm('sdfDust');
const shadow = distanceTerm('sdfShadow');
const fieldUniforms = {
  uHallDistance: {
    get value() {
      return distanceFieldsEnabled() ? hallDistanceTexture() : null;
    },
  },
  uFieldWear: distanceTerm('sdfWear'),
  uFieldFlour: distanceTerm('sdfFlour'),
  uFieldAO: {
    get value() {
      const g = useGraphicsStore.getState().graphics;
      if (g.perfDebug.disableAmbientOcclusion || g.perfDebug.disableDepthPolish) return 0;
      return ambient.value * (g.enableAmbientOcclusion ? 0.55 : 1);
    },
  },
  uFieldShadow: {
    get value() {
      const { perfDebug } = useGraphicsStore.getState().graphics;
      return perfDebug.disableSunLight || perfDebug.disableSunShadows ? 0 : shadow.value;
    },
  },
};

// These two receivers already have different onBeforeCompile finishes. Add
// a distinct Three program define and preserve both original hooks and keys.
export function applyHallDistance(material: THREE.MeshStandardMaterial) {
  const finish = material.onBeforeCompile;
  material.defines = { ...material.defines, MILLOS_HALL_DISTANCE: 1 };
  material.onBeforeCompile = function (shader, renderer) {
    finish.call(this, shader, renderer);
    Object.assign(shader.uniforms, fieldUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${HALL_DISTANCE_GLSL}
${fieldShadowGLSL}
uniform float uFieldWear;
uniform float uFieldFlour;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
vec3 fieldPoint=(-vViewPosition-viewMatrix[3].xyz)*mat3(viewMatrix);
float clearance=4.;
if (uFieldWear>0. || uFieldFlour>0.) {
  // Scrubbers polish the open concrete and miss a hand's width around
  // plinths and posts. Sample just above the receiving surface.
  clearance=hallDistance(fieldPoint+vec3(0.,fieldPoint.y > .1 ? .74 : .09,0.));
  float rim=(1.-smoothstep(.02,.32,clearance))*uFieldWear;
  diffuseColor.rgb*=mix(vec3(1.),vec3(.84,.815,.78),rim);
  roughnessFactor=mix(roughnessFactor,.87,rim);
  // Airflow carries flour into sheltered pockets at the foot of the
  // equipment. Leave grazing faces and the open, swept lanes clean.
  if(uFieldFlour>0. && clearance<.7){
    vec2 q=fieldPoint.xz;
    float pockets=smoothstep(.33,.79,.62*flourPatch(q*1.55)+.38*flourPatch(q*7.7));
    #ifdef FLAT_SHADED
      float top=1.;
    #else
      float top=max(0.,(vNormal*mat3(viewMatrix)).y);
    #endif
    float powder=uFieldFlour*top*pockets*(1.-smoothstep(.04,.68,clearance));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.736,.56),powder*${artOn('B17') ? '.34' : '.23'});
    roughnessFactor=mix(roughnessFactor,.96,powder*.52);
  }
}
float fieldShade=0.;
#if NUM_DIR_LIGHTS > 0
if(uFieldShadow>0.){
  vec3 key=directionalLights[0].direction*mat3(viewMatrix);
  if(key.y>.04) fieldShade=(1.-hallVisibility(fieldPoint,key))*uFieldShadow*smoothstep(.04,.24,key.y);
}
#endif`
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
// Sky blocked at three scales, after the material AO. Never attenuate a
// local lamp, emissive paint or a specular reflection with this term.
if(uFieldAO>0.){
  float nearBlock=1.-smoothstep(.03,.49,hallDistance(fieldPoint+vec3(0.,.52,0.)));
  float midBlock=1.-smoothstep(.1,1.35,hallDistance(fieldPoint+vec3(0.,1.42,0.)));
  float farBlock=1.-smoothstep(.2,2.8,hallDistance(fieldPoint+vec3(0.,3.,0.)));
  reflectedLight.indirectDiffuse*=1.-uFieldAO*dot(vec3(nearBlock,midBlock,farBlock),vec3(.18,.15,.12));
}
// A cone of sky is also hidden when the key itself is in the roof shadow.
reflectedLight.indirectDiffuse*=1.-.23*fieldShade;`
      );
  };
}
