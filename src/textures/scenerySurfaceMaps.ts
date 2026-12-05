/**
 * Pure-TS procedural RGBA DataTexture generators for canal lock gates and
 * village allotment crops. Kept free of React, Three.js materials, and
 * top-level execution so the startup texture bake worker pool can import and
 * pre-bake these maps off-thread.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
  hash,
  smoothNoise,
} from '../utils/textureGenerator';

export const ALLOTMENT_TILES = {
  crown: [136, 8, 247, 119],
  leaf: [8, 136, 119, 247],
  root: [136, 136, 247, 247],
} as const;
export type AllotmentSurface = keyof typeof ALLOTMENT_TILES;
export const ALLOTMENT_ATLAS_SIZE = 256;

/** Seven vertical oak boards and one iron tile, shared by both canal lock gate leaves. */
export function getLockGateTextures(): {
  map: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
} {
  const width = 512;
  const height = 256;
  let baked: { albedo: Uint8Array; relief: Uint8Array } | null = null;
  const bake = () => {
    if (baked) return baked;
    const albedo = new Uint8Array(width * height * 4);
    const relief = new Uint8Array(albedo.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = Math.floor(x / 64);
        const u = (x % 64) / 63;
        const v = y / (height - 1);
        const noise = smoothNoise(x * 0.18, y * 0.11);
        let r: number;
        let g: number;
        let b: number;
        let h: number;
        if (tile < 7) {
          const warp = smoothNoise(tile * 7 + u * 2, v * 3) * 1.8;
          const grain = Math.sin(u * 68 + warp + tile * 3.1);
          const split = Math.pow(Math.max(0, Math.sin(u * 39 + warp * 0.7 + tile)), 18);
          const fibre = 0.86 + grain * 0.065 + noise * 0.15 - split * 0.3;
          const damp = 1 - THREE.MathUtils.smoothstep(v + (noise - 0.5) * 0.09, 0.34, 0.46);
          r = fibre * (1 - damp * 0.36);
          g = fibre * (1 - damp * 0.19);
          b = fibre * (1 - damp * 0.43);
          h = 0.5 + grain * 0.06 + noise * 0.035 - split * 0.15;
        } else {
          r = g = b = 0.84 + noise * 0.16;
          h = 0.5 + (noise - 0.5) * 0.12;
        }
        const i = (y * width + x) * 4;
        albedo.set(
          [r, g, b, 1].map((value) => Math.round(THREE.MathUtils.clamp(value, 0, 1) * 255)),
          i
        );
        relief.set([h * 255, h * 255, h * 255, 255], i);
      }
    }
    baked = { albedo, relief };
    return baked;
  };

  const configure = (texture: THREE.DataTexture, name: string) => {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    texture.name = name;
    return texture;
  };

  return {
    map: getTexture('lock-gate-oak-iron-albedo-v1-512x256', () =>
      configure(createColorDataTexture(bake().albedo, width, height), 'lock-oak-iron-albedo')
    ),
    bumpMap: getTexture('lock-gate-oak-iron-relief-v1-512x256', () =>
      configure(createLinearDataTexture(bake().relief, width, height), 'lock-oak-iron-relief')
    ),
  };
}

/** 256px allotment crop atlas (sRGB colour + linear height/roughness detail). */
export function getAllotmentTextures(): {
  map: THREE.DataTexture;
  detail: THREE.DataTexture;
} {
  const size = ALLOTMENT_ATLAS_SIZE;
  let baked: { colour: Uint8Array; finish: Uint8Array } | null = null;
  const bake = () => {
    if (baked) return baked;
    const colour = new Uint8Array(size * size * 4);
    const finish = new Uint8Array(colour.length);
    for (let i = 0; i < colour.length; i += 4) {
      colour.set([255, 255, 255, 255], i);
      finish.set([128, 214, 214, 255], i);
    }
    for (const [kind, [left, bottom, right, top]] of Object.entries(ALLOTMENT_TILES)) {
      for (let y = bottom - 4; y <= top + 4; y++) {
        for (let x = left - 4; x <= right + 4; x++) {
          const u = (THREE.MathUtils.clamp(x, left, right) - left) / (right - left);
          const v = (THREE.MathUtils.clamp(y, bottom, top) - bottom) / (top - bottom);
          const wave = u * Math.PI * 2;
          const mottle = Math.sin(wave * 4 + Math.sin(v * 13)) * Math.cos(v * 19 + wave);
          const fold = Math.pow(0.5 + 0.5 * Math.cos(wave * 3 + Math.sin(v * Math.PI) * 1.3), 18);
          const midrib = Math.exp(-Math.pow((u - 0.5) * 36, 2));
          const branch = Math.exp(
            -Math.pow(Math.sin((v - Math.abs(u - 0.5) * 0.72) * Math.PI * 8) * 10, 2)
          );
          const fibers = Math.pow(0.5 + 0.5 * Math.cos(wave * 12 + Math.sin(v * 7)), 5);
          const vein = kind === 'crown' ? branch * (1 - fold) : midrib + branch * 0.25;
          const stain = THREE.MathUtils.smoothstep(0.6 - v + mottle * 0.15, 0, 0.5);
          const tone =
            kind === 'root'
              ? 239 - stain * 48 + mottle * 5
              : kind === 'crown'
                ? 220 + vein * 17 - fold * 28 + mottle * 5
                : 225 + midrib * 22 + fibers * 5 + mottle * 4;
          const height =
            kind === 'root' ? 128 + mottle * 3 : 128 + vein * 9 - fold * 8 + fibers * 2;
          const roughness = kind === 'root' ? 238 : 208 - vein * 14 + mottle * 4;
          const i = (y * size + x) * 4;
          colour.set(
            [tone, tone + (kind === 'root' ? -6 : 3), tone - (kind === 'root' ? 15 : 2), 255].map(
              (value) => Math.round(THREE.MathUtils.clamp(value, 0, 255))
            ),
            i
          );
          finish.set([Math.round(height), Math.round(roughness), Math.round(roughness), 255], i);
        }
      }
    }
    baked = { colour, finish };
    return baked;
  };

  const configure = (texture: THREE.DataTexture, name: string) => {
    texture.name = name;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 8;
    return texture;
  };

  return {
    map: getTexture('allotment-leaf-albedo-v1-256', () =>
      configure(createColorDataTexture(bake().colour, size, size), 'allotment-leaf-wax-and-veins')
    ),
    detail: getTexture('allotment-leaf-detail-v1-256', () =>
      configure(createLinearDataTexture(bake().finish, size, size), 'allotment-linear-leaf-relief')
    ),
  };
}

/** Crossing periodic wave trains for the village square fountain (4 x 128px RGBA). */
export function getFountainWaterTextures(): {
  water: THREE.DataTexture;
  normal: THREE.DataTexture;
  fall: THREE.DataTexture;
  ripple: THREE.DataTexture;
} {
  const size = 128;
  const tau = Math.PI * 2;
  let baked: {
    water: Uint8Array;
    normal: Uint8Array;
    fall: Uint8Array;
    ripple: Uint8Array;
  } | null = null;
  const bake = () => {
    if (baked) return baked;
    const deep = [91, 135, 139];
    const highlight = [157, 187, 178];
    const water = new Uint8Array(size * size * 4);
    const normal = water.slice();
    const fall = water.slice();
    const ripple = water.slice();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        const v = y / (size - 1);
        const i = (y * size + x) * 4;
        const a = tau * (3 * u + 2 * v) + 0.55 * Math.sin(tau * v);
        const b = tau * (-2 * u + 5 * v) + 0.4 * Math.sin(tau * u);
        const crest = Math.max(0, 1 - Math.abs(Math.sin(a)) / 0.35) ** 2;
        const tint = 0.16 + 0.2 * (0.5 + 0.5 * Math.cos(b)) + 0.2 * crest;
        for (let c = 0; c < 3; c++) {
          water[i + c] = Math.round(deep[c] + (highlight[c] - deep[c]) * tint);
        }
        water[i + 3] = 255;
        const du =
          0.006 * Math.cos(a) * tau * 3 +
          0.0035 * Math.cos(b) * tau * (-2 + 0.4 * Math.cos(tau * u));
        const dv =
          0.006 * Math.cos(a) * tau * (2 + 0.55 * Math.cos(tau * v)) +
          0.0035 * Math.cos(b) * tau * 5;
        const nx = -du / 2.56;
        const ny = -dv / 2.56;
        const length = Math.hypot(nx, ny, 1);
        normal.set(
          [
            Math.round(((nx / length) * 0.5 + 0.5) * 255),
            Math.round(((ny / length) * 0.5 + 0.5) * 255),
            Math.round((0.5 / length + 0.5) * 255),
            255,
          ],
          i
        );
        const filament = (0.5 + 0.5 * Math.cos(tau * (6 * v) + 0.65 * Math.sin(tau * 2 * u))) ** 3;
        const flow = 0.5 + 0.5 * Math.sin(tau * (3 * u + v) + 0.35 * Math.sin(tau * v));
        fall.set(
          [
            172 + 38 * filament,
            199 + 25 * filament,
            202 + 24 * filament,
            100 + 105 * filament + 32 * flow,
          ],
          i
        );
        const rx = u * 2 - 1;
        const ry = v * 2 - 1;
        const radius = Math.hypot(rx, ry);
        const angle = Math.atan2(ry, rx);
        const feather =
          Math.exp(-(((radius - 0.87) / 0.065) ** 2)) *
          THREE.MathUtils.clamp((1 - radius) / 0.04, 0, 1);
        const broken = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(7 * angle + 0.7 * Math.sin(3 * angle)));
        ripple.set([215, 232, 225, Math.round(210 * feather * broken)], i);
      }
    }
    for (const data of [water, normal, fall, ripple]) {
      for (let y = 0; y < size; y++) {
        for (let c = 0; c < 4; c++) data[(y * size + size - 1) * 4 + c] = data[y * size * 4 + c];
      }
      for (let x = 0; x < size; x++) {
        for (let c = 0; c < 4; c++) data[((size - 1) * size + x) * 4 + c] = data[x * 4 + c];
      }
    }
    baked = { water, normal, fall, ripple };
    return baked;
  };

  const configure = (texture: THREE.DataTexture) => {
    texture.anisotropy = 8;
    return texture;
  };

  return {
    water: getTexture('fountain-water-albedo-v1-128', () =>
      configure(createColorDataTexture(bake().water, size, size))
    ),
    normal: getTexture('fountain-water-normal-v1-128', () =>
      configure(createLinearDataTexture(bake().normal, size, size))
    ),
    fall: getTexture('fountain-water-fall-v1-128', () =>
      configure(createColorDataTexture(bake().fall, size, size))
    ),
    ripple: getTexture('fountain-water-ripple-v1-128', () =>
      configure(createColorDataTexture(bake().ripple, size, size))
    ),
  };
}

/** Neutral micro-fibre maps for station shop souvenirs (3 x size RGBA). */
export function getSouvenirFabricTextures(size = 128): {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  let baked: { colour: Uint8Array; normal: Uint8Array; roughness: Uint8Array } | null = null;
  const bake = () => {
    if (baked) return baked;
    const colour = new Uint8Array(size * size * 4);
    const normal = new Uint8Array(size * size * 4);
    const roughness = new Uint8Array(size * size * 4);
    const height = (x: number, y: number) =>
      0.38 * Math.sin((x * Math.PI) / 4) * Math.sin((y * Math.PI) / 4) +
      (hash(
        Math.floor((((x % size) + size) % size) / 4),
        Math.floor((((y % size) + size) % size) / 4)
      ) -
        0.5) *
        0.3;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const h = height(x, y);
        const shade = Math.round(241 + h * 16);
        const r = Math.round(228 + h * 14);
        colour.set([shade, shade, shade, 255], i);
        roughness.set([r, r, r, 255], i);
        const n = new THREE.Vector3(
          -(height(x + 1, y) - height(x - 1, y)) * 0.35,
          -(height(x, y + 1) - height(x, y - 1)) * 0.35,
          1
        ).normalize();
        normal.set(
          [
            Math.round((n.x * 0.5 + 0.5) * 255),
            Math.round((n.y * 0.5 + 0.5) * 255),
            Math.round((n.z * 0.5 + 0.5) * 255),
            255,
          ],
          i
        );
      }
    }
    baked = { colour, normal, roughness };
    return baked;
  };

  const configure = (texture: THREE.DataTexture) => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.anisotropy = 8;
    return texture;
  };

  return {
    map: getTexture(`souvenir-fabric-albedo-v1-${size}`, () =>
      configure(createColorDataTexture(bake().colour, size, size))
    ),
    normalMap: getTexture(`souvenir-fabric-normal-v1-${size}`, () =>
      configure(createLinearDataTexture(bake().normal, size, size))
    ),
    roughnessMap: getTexture(`souvenir-fabric-roughness-v1-${size}`, () =>
      configure(createLinearDataTexture(bake().roughness, size, size))
    ),
  };
}

/** Tiled pale timber grain for station souvenir shelves/props (128px RGBA). */
export function getSouvenirWoodTexture(): THREE.DataTexture {
  return getTexture('souvenir-wood-albedo-v1-128', () => {
    const a = new Uint8Array(128 * 128 * 4);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const v = Math.round(
          222 + Math.sin((y * Math.PI) / 8 + Math.sin(x * 0.035)) * 12 + (hash(x, y) - 0.5) * 8
        );
        a.set([v, v, v, 255], (y * 128 + x) * 4);
      }
    }
    const t = createColorDataTexture(a, 128, 128);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
}

export const MARKET_FOOD_TILES = {
  crust: [36, 104],
  leaf: [110, 178],
  rind: [184, 252],
} as const;

/** 256px village market fruit/bread/produce finish atlas (colour + linear finish). */
export function getMarketFruitTextures(): {
  colour: THREE.DataTexture;
  finish: THREE.DataTexture;
} {
  const size = 256;
  let baked: { colour: Uint8Array; finish: Uint8Array } | null = null;
  const bake = () => {
    if (baked) return baked;
    const colour = new Uint8Array(size * size * 4);
    const finish = new Uint8Array(colour.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const u = (x - 32) / 223;
        const v = (y - 32) / 223;
        const cellX = Math.floor(u * 8);
        const cellY = Math.floor(v * 6);
        const seed = Math.sin(cellX * 127.1 + cellY * 311.7) * 43758.5453;
        const chosen = seed - Math.floor(seed);
        const spot = chosen > 0.67 && Math.hypot(u * 8 - cellX - 0.5, v * 6 - cellY - 0.5) < 0.22;
        const blush = 0.5 + 0.5 * Math.sin(u * Math.PI * 6 + Math.sin(v * Math.PI * 4));
        const grain = Math.sin(u * Math.PI * 78) * Math.sin(v * Math.PI * 66);
        const reserved = x < 32 || y < 32;
        colour.set(
          reserved
            ? [255, 255, 255, 255]
            : [
                Math.round(226 + blush * 29 - (spot ? 42 : 0)),
                Math.round(220 + blush * 32 - (spot ? 47 : 0)),
                Math.round(204 + blush * 48 - (spot ? 46 : 0)),
                255,
              ],
          i
        );
        const roughness = Math.round(142 + blush * 28 + (spot ? 24 : 0));
        finish.set(
          reserved
            ? [128, 214, 214, 255]
            : [Math.round(128 + grain * 9 - (spot ? 12 : 0)), roughness, roughness, 255],
          i
        );
      }
    }
    for (const [kind, [left, right]] of Object.entries(MARKET_FOOD_TILES)) {
      for (let y = 0; y < 32; y++) {
        for (let x = left - 3; x < Math.min(size, right + 3); x++) {
          const u = (THREE.MathUtils.clamp(x, left, right - 1) - left) / (right - left - 1);
          const v = (THREE.MathUtils.clamp(y, 4, 27) - 4) / 23;
          const patch = 0.5 + 0.5 * Math.sin(u * 18 + Math.sin(v * 9)) * Math.cos(v * 13);
          const vein = Math.exp(-Math.abs(Math.sin(u * 9 + Math.sin(v * 6) * 0.45)) * 5);
          const crust = kind === 'crust';
          const leaf = kind === 'leaf';
          const flour = crust
            ? THREE.MathUtils.smoothstep(
                Math.sin(u * 12 + Math.sin(v * 5) * 0.9) * Math.cos(v * 7),
                0.12,
                0.72
              ) * 0.52
            : 0;
          const tone = leaf ? 229 + vein * 26 : crust ? 231 + patch * 24 : 239 + patch * 16;
          const i = (y * size + x) * 4;
          colour.set(
            [
              Math.round(tone),
              Math.round(tone - (crust ? 9 * (1 - flour) : 0)),
              Math.round(tone - (crust ? 18 * (1 - flour) : leaf ? 3 : 8)),
              255,
            ],
            i
          );
          const roughness = Math.round(
            leaf ? 213 - vein * 15 : crust ? 240 - patch * 10 + flour * 10 : 188 - patch * 12
          );
          finish.set(
            [Math.round(128 + (leaf ? vein * 5 : (patch - 0.5) * 9)), roughness, roughness, 255],
            i
          );
        }
      }
    }
    baked = { colour, finish };
    return baked;
  };

  const configure = (texture: THREE.DataTexture) => {
    texture.anisotropy = 8;
    return texture;
  };

  return {
    colour: getTexture('market-fruit-colour-v1-256', () =>
      configure(createColorDataTexture(bake().colour, size, size))
    ),
    finish: getTexture('market-fruit-finish-v1-256', () =>
      configure(createLinearDataTexture(bake().finish, size, size))
    ),
  };
}
