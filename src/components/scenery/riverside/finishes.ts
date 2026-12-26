import * as T from 'three';
import { createLinearDataTexture } from '../../../utils/textureGenerator';

type Finish = 'walnut' | 'runner' | 'linen' | 'velvet';

// A shared pair per weave, at half the albedo resolution. Follow the actual
// grain and embroidery, with a periodic warp and weft under the dyed threads.
export function surfaceMaps(kind: Finish, map: T.Texture, pixels: ImageData) {
  const n = pixels.width / 2;
  const height = new Float32Array(n * n);
  const normals = new Uint8Array(n * n * 4);
  const roughness = new Uint8Array(normals.length);
  const wood = kind === 'walnut';
  const base = kind === 'runner' ? 0.46 : kind === 'linen' ? 0.93 : 0.9;
  const pile = kind === 'runner' ? 0.09 : kind === 'linen' ? 0.06 : 0.035;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (2 * y * pixels.width + 2 * x) * 4;
      const j = i + 4 * pixels.width;
      const p = pixels.data;
      const dye = (p[i] + p[i + 4] + p[j] + p[j + 4]) / (4 * 255);
      const thread = Math.sin((x * Math.PI) / 2) * Math.cos((y * Math.PI) / 2);
      height[y * n + x] = wood ? (dye - 0.46) * 0.56 : pile * thread + 0.12 * (dye - base);
    }
  // Wrapped gradients. Canvas rows run down, while tangent V points up.
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = height[y * n + ((x + n - 1) % n)] - height[y * n + ((x + 1) % n)];
      const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
      const scale = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
      normals[4 * i] = Math.round(127.5 + scale * dx);
      normals[4 * i + 1] = Math.round(127.5 + scale * dy);
      normals[4 * i + 2] = Math.round(127.5 + scale);
      normals[4 * i + 3] = 255;
      // Raised threads and polished high grain catch a tighter highlight.
      const r = Math.round(255 * T.MathUtils.clamp(0.94 - height[i] * (wood ? 1.4 : 0.6), 0.76, 1));
      roughness.fill(r, 4 * i, 4 * i + 3);
      roughness[4 * i + 3] = 255;
    }
  const normalMap = createLinearDataTexture(normals, n, n);
  const roughnessMap = createLinearDataTexture(roughness, n, n);
  for (const texture of [normalMap, roughnessMap]) {
    texture.flipY = map.flipY;
    texture.repeat.copy(map.repeat);
    texture.anisotropy = 4;
  }
  return { map, normalMap, roughnessMap };
}

function weave(kind: Finish) {
  const canvas = document.createElement('canvas');
  const n = (canvas.width = canvas.height = 512);
  const g = canvas.getContext('2d')!;
  let seed = 861;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (kind === 'runner') {
    g.fillStyle = '#63212a';
    g.fillRect(0, 0, n, n);
    g.lineWidth = 4;
    for (let i = -1; i <= 4; i++)
      for (let j = -1; j <= 4; j++) {
        const x = i * 128 + 64,
          y = j * 128 + 64;
        g.save();
        g.translate(x, y);
        g.rotate(Math.PI / 4);
        g.strokeStyle = '#bb8051';
        g.strokeRect(-43, -43, 86, 86);
        g.fillStyle = '#132f32';
        g.fillRect(-36, -36, 72, 72);
        for (let k = 0; k < 4; k++) {
          g.rotate(Math.PI / 2);
          g.fillStyle = '#ced1a0';
          g.beginPath();
          g.ellipse(15, 0, 10, 5, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#d0a462';
          g.fillRect(-3, 43, 6, 18);
        }
        g.restore();
      }
    for (const x of [12, 484]) {
      g.fillStyle = '#182e34';
      g.fillRect(x - 8, 0, 32, n);
      g.fillStyle = '#ddad70';
      g.fillRect(x - 6, 0, 3, n);
      g.fillRect(x + 20, 0, 3, n);
      for (let y = 0; y < 512; y += 24) {
        g.beginPath();
        g.ellipse(x + 8, y, 7, 8, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else {
    g.fillStyle = kind === 'walnut' ? '#75391e' : '#ece8e0';
    g.fillRect(0, 0, n, n);
    if (kind === 'walnut')
      for (let j = 0; j < 1800; j++) {
        const y = random() * n,
          a = 1 + random() * 4;
        g.beginPath();
        g.strokeStyle = random() > 0.38 ? 'rgba(29,9,6,.14)' : 'rgba(243,176,97,.105)';
        g.lineWidth = random() * 2;
        for (let x = 0; x <= 512; x += 4) {
          const t = (x * Math.PI) / 256;
          g.lineTo(
            x,
            y +
              a * Math.sin(t * 2 + y * 0.05) +
              12 * Math.sin(t + y * 0.029) +
              4 * Math.sin(t * 3 + y * 0.068) +
              random()
          );
        }
        g.stroke();
      }
    if (kind === 'linen') {
      g.fillStyle = '#fffef8';
      for (let x = 0; x < n; x += 32)
        for (let y = 0; y < n; y += 32) {
          g.save();
          g.translate(x, y);
          g.rotate(0.785);
          g.fillRect(-7, -7, 14, 14);
          g.restore();
        }
      for (const x of [13, 18, 494, 499]) {
        g.fillStyle = '#b39562';
        g.fillRect(x, 0, 2, n);
      }
    }
  }
  const bytes = g.getImageData(0, 0, n, n);
  for (let i = 0; i < bytes.data.length; i += 4) {
    const gain = 0.89 + random() * 0.2 + (kind === 'velvet' ? 0.09 * Math.sin(i * 0.028) : 0);
    for (let k = 0; k < 3; k++) bytes.data[i + k] *= gain;
  }
  g.putImageData(bytes, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.name = kind;
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  if (kind === 'runner') texture.repeat.set(1, 18);
  return surfaceMaps(kind, texture, bytes);
}

// One bay of lights repeats every 1.9 m. Evaluate only the three nearby
// emitters, with a continuous fade to zero before the next bay. Keep Three's
// direct BRDF, including the roughness of the silver, china and textiles.
// Contact and diffuse penumbrae on the linen remain visible even with
// the casters off screen. Distances use the same table coordinates as place().
const contact = `
  vec2 p=vec2(abs(cabin.x),abs(dz));
  float cover=1.;
  vec2 plate=p-vec2(.81,.224);
  cover*=.24+.76*smoothstep(.117,.171,length(plate));
  cover*=.34+.66*smoothstep(.056,.099,length(p-vec2(.532,.224)));
  cover*=.27+.73*smoothstep(.026,.059,length(p-vec2(1.075,.282)));
  cover*=.24+.76*smoothstep(.003,.022,length(vec2(abs(plate.x)-.177,max(0.,abs(plate.y)-.104))));
  cover*=.28+.72*smoothstep(.038,.076,length(p-vec2(.647,0.)));
  cover*=.26+.74*smoothstep(.093,.147,length(vec2(p.x,dz)-vec2(1.117,-.155)));
  cover*=.29+.71*smoothstep(.036,.073,length(vec2(p.x,dz)-vec2(.91,.022)));
  vec2 vase=vec2(p.x,dz)-vec2(.82,.085);
  float shadow=length(vec2(dot(vase,vec2(.77,-.64))*.55,dot(vase,vec2(.64,.77))));
  cover*=.53+.47*smoothstep(.037,.112,shadow);
  outgoingLight*=cover;
`;
const lights = `
  vec3 cabin=cameraPosition-vViewPosition*mat3(viewMatrix);
  float dz=mod(cabin.z+.95,1.90)-.95;
  vec3 bay=vec3(cabin.xy,dz);
  // Trace the single sun/moon key back to the window openings in carriage.ts.
  // Only the directional contribution is in directDiffuse/Specular so far.
  vec3 keyDir=directionalLights[0].direction*mat3(viewMatrix);
  float run=(1.29-sign(keyDir.x)*cabin.x)/max(.001,abs(keyDir.x));
  vec2 pane=cabin.yz+keyDir.yz*run;
  float post=abs(mod(pane.y+.95,1.90)-.95);
  float opening=smoothstep(.93,1.02,pane.x)*(1.-smoothstep(1.82,1.93,pane.x))
              *(1.-smoothstep(.535,.645,post))*(1.-smoothstep(6.23,6.36,abs(pane.y)));
  reflectedLight.directDiffuse*=opening;
  reflectedLight.directSpecular*=opening;
  for (int j=0;j<5;j++){
    float side=(j==0||j==3)?-1.:1.;
    vec3 source=j==2?vec3(0.,2.125,0.):vec3(side*1.117,1.195,-.155);
    if (j>2) source=vec3(side*.647,.996,0.);
    vec3 diff=source-bay;
    float r2=dot(diff,diff);
    float lightFalloff=1.-smoothstep(.27,.9025,dz*dz);
    directLight.direction=mat3(viewMatrix)*normalize(diff);
    directLight.color=vec3(1.,.515,.184)*(j==2?1.03:.47)*lampPower*lightFalloff/(r2+.049);
    if(j>2)directLight.color=vec3(.046,.018,.003)*lightFalloff/(r2+.005);
    directLight.visible=true;
    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }
  float windowLight=(1.-smoothstep(.38,1.,abs(dz)))*smoothstep(.07,1.16,abs(cabin.x));
  directLight.direction=mat3(viewMatrix)*normalize(vec3(sign(cabin.x),.52,-.32));
  directLight.color=skyFill*windowLight;
  RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
`;

export function finishes() {
  const skyFill = new T.Uniform(new T.Color());
  const lampPower = new T.Uniform(1);
  const standard = (
    color: string,
    roughness: number,
    metalness = 0,
    maps?: ReturnType<typeof weave>
  ) => {
    const m = new T.MeshStandardMaterial({
      color,
      roughness: maps ? roughness / 0.94 : roughness,
      metalness,
      ...maps,
    });
    const cloth = maps?.map.name === 'linen';
    const porcelain = color === '#fff7e3';
    m.customProgramCacheKey = () =>
      cloth ? 'riverside-table-3' : porcelain ? 'riverside-china-2' : 'riverside-bay-3';
    m.onBeforeCompile = (s) => {
      s.uniforms.skyFill = skyFill;
      s.uniforms.lampPower = lampPower;
      s.fragmentShader =
        'uniform vec3 skyFill; uniform float lampPower;\n' +
        s.fragmentShader.replace(
          '#include <lights_fragment_begin>',
          '#include <lights_fragment_begin>\n' + lights
        );
      if (porcelain)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec2 dish=vec2(abs(cabin.x)-.81,abs(dz)-.224);
        vec2 uvNapkin=mat2(.958,.286,-.286,.958)*dish;
        float shadow=length(vec2(max(0.,abs(uvNapkin.x)-.077),uvNapkin.y));
        outgoingLight*=.58+.42*smoothstep(.018,.05,shadow);
        #include <opaque_fragment>
      `
        );
      if (cloth)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          contact + '\n#include <opaque_fragment>'
        );
    };
    return m;
  };
  const luminous = (hex: string, energy: number) =>
    new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(energy) });
  const velvet = weave('velvet'),
    walnut = weave('walnut');
  const glass = standard('#c3edef', 0.065, 0.68);
  glass.transparent = true;
  glass.opacity = 0.34;
  glass.depthWrite = false;
  glass.side = T.DoubleSide;
  const linen = standard('#ffefd3', 0.87, 0, weave('linen'));
  linen.side = T.DoubleSide;
  const shade = luminous('#ffb14f', 2.57);
  const opal = luminous('#ffd390', 2.47);
  const shadeLight = shade.color.clone(),
    opalLight = opal.color.clone();
  shade.side = T.DoubleSide;
  shade.customProgramCacheKey = () => 'riverside-pleats-1';
  shade.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 panel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n panel=uv;');
    shader.fragmentShader =
      'varying vec2 panel;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float fold=.78+.22*cos(panel.x*226.19467);
      outgoingLight*=fold*(.66+.68*sin(panel.y*3.14159));
      #include <opaque_fragment>
    `
      );
  };
  const curtain = standard('#196251', 0.69, 0.03, velvet);
  curtain.side = T.DoubleSide;
  const ceiling = standard('#cfae88', 0.54);
  ceiling.side = T.DoubleSide;
  const china = standard('#fff7e3', 0.215);
  china.side = T.DoubleSide;
  return {
    lightWindows(fill: T.Color, lamps: number) {
      skyFill.value.copy(fill);
      lampPower.value = lamps;
      shade.color.copy(shadeLight).multiplyScalar(lamps);
      opal.color.copy(opalLight).multiplyScalar(lamps);
    },
    oak: standard('#dcc6a9', 0.31, 0.06, walnut),
    dark: standard('#86462d', 0.28, 0.04, walnut),
    gold: standard('#efb95c', 0.25, 0.83),
    brass: standard('#b57a3d', 0.33, 0.79),
    silver: standard('#efe9d9', 0.17, 0.92),
    green: standard('#0f654e', 0.52, 0, velvet),
    piping: standard('#8eaa79', 0.45),
    curtain,
    ceiling,
    leather: standard('#173b33', 0.33, 0.02),
    under: standard('#321e1e', 0.63),
    linen,
    china,
    glass,
    red: standard('#a42737', 0.58),
    wine: standard('#6c0c18', 0.14, 0.09),
    leaf: standard('#477147', 0.58),
    napkin: standard('#fff4ea', 0.93, 0, velvet),
    carpet: standard('#fff3d7', 0.94, 0, weave('runner')),
    jade: standard('#158576', 0.165, 0.18),
    black: standard('#150e14', 0.22),
    opal,
    shade,
    flame: luminous('#ffcd68', 7),
  };
}
