import * as THREE from 'three';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import type { NearCityBuildingSpec, NearCityTreeSpec } from './NearHorizonCity';

// Half-metre texels. R: top of a blocker, G: near-ground occlusion,
// B: surface grain, A: altitude of the receiver at the shaded foot.
// Local sector only. There is no need to fit the main sun map to the town.
export const TOWN_MAP = { x: 224, z: -320, width: 512, height: 1024, scale: 2 };

export function bakeTownLight(
  lots: readonly NearCityBuildingSpec[],
  trees: readonly NearCityTreeSpec[]
) {
  const { width, height, scale, x, z } = TOWN_MAP;
  const data = new Uint8Array(width * height * 4);
  const byte = (metres: number) => Math.min(255, Math.max(0, Math.round(metres * 3)));
  let seed = 917;
  for (let i = 2; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  function stamp(
    px: number,
    pz: number,
    base: number,
    top: number,
    w: number,
    d: number,
    yaw: number,
    tree: boolean
  ) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const r = Math.hypot(w, d) + 6;
    for (
      let j = Math.max(0, Math.floor((pz - z - r) * scale));
      j < Math.min(height, (pz - z + r) * scale);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor((px - x - r) * scale));
        i < Math.min(width, (px - x + r) * scale);
        i++
      ) {
        const dx = x + (i + 0.5) / scale - px,
          dz = z + (j + 0.5) / scale - pz;
        const dist = tree
          ? Math.sqrt(dx * dx + dz * dz)
          : Math.hypot(
              Math.max(0, Math.abs(c * dx - s * dz) - w),
              Math.max(0, Math.abs(s * dx + c * dz) - d)
            );
        const t = dist / (tree ? w * 1.6 : 5.5);
        if (t >= 1) continue;
        const k = 4 * (j * width + i);
        if (tree ? dist < w : dist === 0) {
          const crown = tree ? Math.sqrt(1 - (dist / w) ** 2) : 1;
          data[k] = Math.max(data[k], byte(base + (top - base) * crown));
        }
        const shade = Math.round(255 * (1 - t) * (1 - t) * (tree ? 0.94 : 0.86));
        if (shade > data[k + 1]) {
          data[k + 1] = shade;
          data[k + 3] = byte(base);
        }
      }
    }
  }
  for (const b of lots)
    stamp(b.x, b.z, b.baseY, b.baseY + b.height, b.width / 2, b.depth / 2, b.yaw, false);
  for (const t of trees)
    stamp(t.x, t.z, t.y - t.height * 0.8, t.y + t.height, t.radius, t.radius, 0, true);
  const atlas = createLinearDataTexture(data, width, height);
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true;
  return atlas;
}

// All dimensions in world metres. Shade reflected light before the emission
// term so the clock still controls every lit window. No second sun or pass.
export const townShading = /* glsl */ `
vec3 townP = vTownPosition;
vec2 townUV = (townP.xz - vec2(${TOWN_MAP.x}.0, ${TOWN_MAP.z}.0)) *
  vec2(${TOWN_MAP.scale / TOWN_MAP.width}, ${TOWN_MAP.scale / TOWN_MAP.height});
float inTown = smoothstep(0.0,0.035,min(min(townUV.x,townUV.y),min(1.0-townUV.x,1.0-townUV.y)));
vec4 groundMask = texture2D(uTownLight,townUV);
vec3 townN = transformDirectionByInverseViewMatrix(normal,viewMatrix);
vec2 stoneUV = mix(townP.zy,townP.xy,step(abs(townN.x),abs(townN.z)));
stoneUV = mix(stoneUV,townP.xz,step(0.65,abs(townN.y)));
float mottling=texture2D(uTownLight,stoneUV*vec2(.0017,.00085)).b;
float grain=texture2D(uTownLight,stoneUV*vec2(.024,.012)).b;
float weathering=(mottling-.5)*.32+(grain-.5)*.38;
float shade=groundMask.g*(1.0-smoothstep(.45,4.2,townP.y-groundMask.a*85.0));
float shadeSun=0.0;
vec3 lowLight=vec3(0.);
float horizonVeil=0.;
#if NUM_DIR_LIGHTS > 0
  vec3 sunward=transformDirectionByInverseViewMatrix(directionalLights[0].direction,viewMatrix);
  // A short widening cone samples only the facing district, never shadowing
  // an orchard with the opposite side of a repeated atlas.
  vec3 startTown=townP+townN*.42;
  for(int k=0;k<8;k++){
    float run=1.3+float(k)*(1.52+float(k)*.38);
    vec3 q=startTown+sunward*run;
    float blocker=textureLod(uTownLight,townUV+(q.xz-townP.xz)*vec2(${TOWN_MAP.scale / TOWN_MAP.width},${TOWN_MAP.scale / TOWN_MAP.height}),float(k)*.19).r*85.0;
    shadeSun=max(shadeSun,smoothstep(.05,1.25+run*.065,blocker-q.y)*(1.-.012*run));
  }
  // Forward scatter through leaf cards and warm return from the
  // street at grazing sun. Reuse the existing visibility samples.
  float lowKey=smoothstep(.015,.22,sunward.y)*(1.-smoothstep(.25,.74,sunward.y))*uCityClearAir;
  float clearRay=1.-shadeSun*inTown;
  float towards=max(0.,dot(normalize(townP-cameraPosition),sunward));
  float through=uTownKind==3.0?(.14+.66*towards*towards):.0;
  lowLight=lowKey*clearRay*vec3(1.,.54,.19)*(through+.22*max(0.,-townN.y));
  horizonVeil=lowKey*towards*towards*smoothstep(65.,350.,distance(townP,cameraPosition));
  shadeSun*=smoothstep(.005,.17,sunward.y)*smoothstep(.0,.32,dot(townN,sunward))*uCityClearAir;
#endif
vec3 bounce=mix(vec3(1.0),vec3(.20,.31,.48),shadeSun*inTown);
vec3 finishTown=vec3(1.0+weathering);
if(uTownKind==1.0){
  // Cool the narrow area tucked below the projecting roof and return
  // the lighter lime dust on the exposed render.
  // Running bond in metres. Integrate out the beds before subpixel shimmer.
  vec2 course=stoneUV*vec2(3.8,10.);
  float width=max(fwidth(course.x),fwidth(course.y));
  course.x+=.5*mod(floor(course.y),2.);
  float joint=1.-smoothstep(.035,.12,min(fract(course.x),fract(course.y)));
  float fired=1.-smoothstep(.42,.78,diffuseColor.g/max(.01,diffuseColor.r));
  float kiln=texture2D(uTownLight,(floor(course)+.5)/vec2(512.,1024.)).b;
  finishTown*=mix(vec3(1.),vec3(.89+.29*kiln)+vec3(.28,.51,.59)*joint,
    fired*(1.-smoothstep(.46,1.5,width)));
  float soffit=1.-smoothstep(1.06,1.98,vTownHead);
  finishTown*=mix(vec3(1.06,1.17,1.28),vec3(.28,.34,.42),soffit);
  finishTown*=1.0+.13*(mottling-.5);
}else if(uTownKind==2.0){
  // Staggered slate courses, filtered away below a pixel.
  vec2 tile=vec2(stoneUV.x+stoneUV.y*.48,townP.y*4.8);
  tile.x=tile.x*2.35+.5*mod(floor(tile.y),2.);
  float seam=smoothstep(.0,.12,min(fract(tile.x),fract(tile.y)));
  finishTown*=mix(1.,.58+.52*seam,1.-smoothstep(.45,1.4,fwidth(tile.y)));
}else if(uTownKind==3.0){
  finishTown*=mix(vec3(.55,.67,.64),vec3(1.38,1.35,1.04),smoothstep(-.48,.8,0.5-vTownHead));
  shade*=.3;
}else if(uTownKind==5.0){
  #ifdef USE_MAP
  finishTown*=mix(vec3(.30,.44,.56),vec3(1.58,1.47,1.02),smoothstep(.20,.92,vMapUv.y));
  #endif
}else if(uTownKind==4.0 && abs(townN.y)<.55 && diffuseColor.r>diffuseColor.g){
  vec2 block=stoneUV*vec2(1.12,2.3);
  block.x+=.5*mod(floor(block.y),2.);
  float bed=smoothstep(.01,.09,min(fract(block.x),fract(block.y)));
  finishTown*=mix(1.,.48+.59*bed,1.-smoothstep(.42,1.3,fwidth(block.y)));
}
// Negative relief in the wheel beds, with an uncut crown down the
// middle. Filter across a pixel before the two ruts collapse together.
float rutX=vBank.x-512.;
float footprintTown=min(.8,fwidth(rutX));
float bankWet=0.;
if (uTownKind==4. && vBank.x>850.) {
  float bank=abs(vBank.x-900.);
  float ripple=.5+.5*sin(townP.x*3.5+townP.z*1.72);
  finishTown*=mix(vec3(.93,1.09,1.15),vec3(.36,.51,.31),smoothstep(.61,1.,bank));
  bankWet=(1.-.67*bank*bank)*(.83+.17*ripple);
}else if (uTownKind==4. && vBank.x>256.) {
  float v=vBank.y;
  float lane=smoothstep(37.,42.,v)*(1.-smoothstep(65.,70.,v));
  // Sown rows bend with the contour and fade ahead of the pixel limit.
  float stubble=sin(rutX*3.25+.15*v);
  float crop=lane*smoothstep(4.,6.,abs(rutX))*(1.-smoothstep(.24,.69,footprintTown));
  finishTown*=1.+crop*.106*stubble;
  float groove=abs(rutX+.044*sin(v*1.43))-.48;
  float rut=(1.-smoothstep(.066,.16+footprintTown,abs(groove)))*lane;
  float centre=(1.-smoothstep(.16,.39,abs(rutX)))*lane;
  float reed=(1.-smoothstep(.18,.52,abs(rutX-2.5)))*lane;
  reed*=smoothstep(.28,.94,abs(v-62.));
  finishTown*=mix(vec3(1.),vec3(.56,.83,.46),centre);
  finishTown*=mix(vec3(1.),vec3(.51,.4,.31),rut);
  finishTown*=1.+lane*.035*sin(7.4*rutX+.34*v)*(1.-smoothstep(.18,.46,footprintTown));
  bankWet=max(reed,rut*uTownRain);
}
float rainFilm=uTownRain*smoothstep(.54,.95,townN.y)*(.36+.64*mottling);
finishTown*=1.-.29*rainFilm;
vec3 naturalTown=(bounce+lowLight)*finishTown*mix(vec3(1.),vec3(.18,.24,.30),shade*inTown);
naturalTown=mix(naturalTown,vec3(1.12,1.,.89),.19*horizonVeil);
vec3 towardEye=normalize(cameraPosition-townP);
float fresnelTown=pow(1.-clamp(dot(towardEye,townN),0.,1.),3.);
vec3 reflectedTown=(bankWet+.34*rainFilm)*vec3(.57,.81,1.12)*(.25+fresnelTown);
outgoingLight=totalEmissiveRadiance+(outgoingLight-totalEmissiveRadiance)*mix(vec3(1.),naturalTown+reflectedTown,uTownStrength);
`;
