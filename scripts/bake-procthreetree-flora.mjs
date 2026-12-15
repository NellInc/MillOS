#!/usr/bin/env node
/**
 * Bake curated ProcThreeTree (threejs-tree-gen v2.2.0, MIT) flora and rock
 * models into grounded, self-contained glTF 2.0 (.glb) assets under
 * `public/models/world/`.
 *
 * Usage:
 *   node scripts/bake-procthreetree-flora.mjs
 *   node scripts/bake-procthreetree-flora.mjs --update-manifest
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { deflateSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { createMeshLOD, createTree } from 'threejs-tree-gen';

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, 'public', 'models', 'world');
const MANIFEST_PATH = path.join(ROOT, 'public', 'models', 'asset-manifest.json');
const SOURCE_URL =
  'https://github.com/SamG-Coder/ProcThreeTree/releases/tag/v2.2.0 (threejs-tree-gen-2.2.0.tgz)';

export const MILLOS_FLORA_RECIPES = [
  // =========================================================================
  // Trees & multi-seed / growth-habit variations
  // barkLodFactor >= 0.03 preserves level-3 twigs; leafLodFactor 0.12-0.15
  // keeps 33%-38% of leaf sprays at natural ~1.55x scale for lush canopies.
  // =========================================================================
  {
    id: 'world-ptg-english-oak',
    file: 'world/ptg-english-oak.glb',
    nodeName: 'PtgEnglishOakBody',
    recipe: { species: 'English Oak', seed: 334, height: 9.0, detail: 'balanced', resolution: 256 },
    barkLodFactor: 0.035,
    leafLodFactor: 0.12,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-english-oak-old',
    file: 'world/ptg-english-oak-old.glb',
    nodeName: 'PtgEnglishOakOldBody',
    recipe: {
      species: 'English Oak',
      habit: 'old',
      seed: 712,
      height: 10.2,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.12,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-silver-birch',
    file: 'world/ptg-silver-birch.glb',
    nodeName: 'PtgSilverBirchBody',
    recipe: {
      species: 'Silver Birch',
      seed: 101,
      height: 8.5,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-silver-birch-tall',
    file: 'world/ptg-silver-birch-tall.glb',
    nodeName: 'PtgSilverBirchTallBody',
    recipe: {
      species: 'Silver Birch',
      seed: 247,
      height: 9.4,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-weeping-willow',
    file: 'world/ptg-weeping-willow.glb',
    nodeName: 'PtgWeepingWillowBody',
    recipe: {
      species: 'Weeping Willow',
      seed: 415,
      height: 8.5,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.13,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-apple-tree',
    file: 'world/ptg-apple-tree.glb',
    nodeName: 'PtgAppleTreeBody',
    recipe: {
      species: 'Apple Tree',
      seed: 208,
      height: 5.2,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-european-beech',
    file: 'world/ptg-european-beech.glb',
    nodeName: 'PtgEuropeanBeechBody',
    recipe: {
      species: 'European Beech',
      seed: 519,
      height: 10.0,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.12,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-european-rowan',
    file: 'world/ptg-european-rowan.glb',
    nodeName: 'PtgEuropeanRowanBody',
    recipe: {
      species: 'European Rowan',
      seed: 623,
      height: 6.4,
      detail: 'balanced',
      resolution: 256,
    },
    barkLodFactor: 0.035,
    leafLodFactor: 0.15,
    normalizeColor: true,
    matteRoughness: true,
  },

  // =========================================================================
  // Shrubs & woodland floor
  // =========================================================================
  {
    id: 'world-ptg-common-hazel',
    file: 'world/ptg-common-hazel.glb',
    nodeName: 'PtgCommonHazelBody',
    recipe: { species: 'Common Hazel', seed: 31, detail: 'balanced', resolution: 128 },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-dog-rose',
    file: 'world/ptg-dog-rose.glb',
    nodeName: 'PtgDogRoseBody',
    recipe: { species: 'Dog Rose', seed: 44, detail: 'balanced', resolution: 128 },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-blackthorn',
    file: 'world/ptg-blackthorn.glb',
    nodeName: 'PtgBlackthornBody',
    recipe: { species: 'Blackthorn', seed: 73, detail: 'balanced', resolution: 128 },
    barkLodFactor: 0.035,
    leafLodFactor: 0.14,
    normalizeColor: true,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-lady-fern',
    file: 'world/ptg-lady-fern.glb',
    nodeName: 'PtgLadyFernBody',
    recipe: { species: 'Lady Fern', seed: 15, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-autumn-fern',
    file: 'world/ptg-autumn-fern.glb',
    nodeName: 'PtgAutumnFernBody',
    recipe: { species: 'Autumn Fern', seed: 29, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-fallen-oak-log',
    file: 'world/ptg-fallen-oak-log.glb',
    nodeName: 'PtgFallenOakLogBody',
    recipe: { species: 'Fallen Oak Log', seed: 88, detail: 'balanced', resolution: 256 },
    lodFactor: 0.08,
  },
  {
    id: 'world-ptg-mossy-fallen-timber',
    file: 'world/ptg-mossy-fallen-timber.glb',
    nodeName: 'PtgMossyFallenTimberBody',
    recipe: { species: 'Mossy Fallen Timber', seed: 114, detail: 'balanced', resolution: 256 },
    lodFactor: 0.05,
  },
  {
    id: 'world-ptg-fly-agaric',
    file: 'world/ptg-fly-agaric.glb',
    nodeName: 'PtgFlyAgaricBody',
    recipe: { species: 'Fly Agaric', seed: 61, detail: 'balanced', resolution: 128 },
    lodFactor: 0.04,
  },

  // =========================================================================
  // Wetland & meadow wildflowers
  // =========================================================================
  {
    id: 'world-ptg-yellow-flag-iris',
    file: 'world/ptg-yellow-flag-iris.glb',
    nodeName: 'PtgYellowFlagIrisBody',
    recipe: { species: 'Yellow Flag Iris', seed: 22, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-marsh-marigold',
    file: 'world/ptg-marsh-marigold.glb',
    nodeName: 'PtgMarshMarigoldBody',
    recipe: { species: 'Marsh Marigold', seed: 37, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-oxeye-daisy',
    file: 'world/ptg-oxeye-daisy.glb',
    nodeName: 'PtgOxeyeDaisyBody',
    recipe: { species: 'Oxeye Daisy', seed: 7, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-english-bluebell',
    file: 'world/ptg-english-bluebell.glb',
    nodeName: 'PtgEnglishBluebellBody',
    recipe: { species: 'English Bluebell', seed: 19, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-common-poppy',
    file: 'world/ptg-common-poppy.glb',
    nodeName: 'PtgCommonPoppyBody',
    recipe: { species: 'Common Poppy', seed: 9, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-wild-daffodil',
    file: 'world/ptg-wild-daffodil.glb',
    nodeName: 'PtgWildDaffodilBody',
    recipe: { species: 'Wild Daffodil', seed: 53, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-cornflower',
    file: 'world/ptg-cornflower.glb',
    nodeName: 'PtgCornflowerBody',
    recipe: { species: 'Cornflower', seed: 41, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },
  {
    id: 'world-ptg-common-yarrow',
    file: 'world/ptg-common-yarrow.glb',
    nodeName: 'PtgCommonYarrowBody',
    recipe: { species: 'Common Yarrow', seed: 64, detail: 'balanced', resolution: 128 },
    lodFactor: null,
    matteRoughness: true,
  },

  // =========================================================================
  // Rocks & riverbank stones
  // =========================================================================
  {
    id: 'world-ptg-granite-boulder',
    file: 'world/ptg-granite-boulder.glb',
    nodeName: 'PtgGraniteBoulderBody',
    recipe: { species: 'Granite Boulder', seed: 56, detail: 'balanced', resolution: 256 },
    lodFactor: 0.02,
  },
  {
    id: 'world-ptg-river-basalt',
    file: 'world/ptg-river-basalt.glb',
    nodeName: 'PtgRiverBasaltBody',
    recipe: {
      species: 'River Basalt',
      seed: 92,
      height: 0.65,
      detail: 'balanced',
      resolution: 256,
    },
    lodFactor: 0.02,
  },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePngRgba(rgba, width, height, opaqueAlpha = false) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    raw[rowOut] = 0;
    const rowIn = y * stride;
    if (opaqueAlpha) {
      for (let x = 0; x < stride; x += 4) {
        raw[rowOut + 1 + x] = rgba[rowIn + x];
        raw[rowOut + 1 + x + 1] = rgba[rowIn + x + 1];
        raw[rowOut + 1 + x + 2] = rgba[rowIn + x + 2];
        raw[rowOut + 1 + x + 3] = 255;
      }
    } else {
      raw.set(rgba.subarray(rowIn, rowIn + stride), rowOut + 1);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const MATTE_ROUGHNESS_RANGE = {
  leaf: [0.78, 0.92],
  bark: [0.82, 0.94],
};

/**
 * Remap ProcThreeTree's studio ORM green (roughness) channel into velvety
 * outdoor matte ranges while preserving micro-variation and preventing glossy
 * zero-roughness bleed across alpha-cutout leaf fringes.
 */
function remapOrmRoughness(ormRgba, albedoRgba, isLeaf) {
  const [targetMin, targetMax] = isLeaf ? MATTE_ROUGHNESS_RANGE.leaf : MATTE_ROUGHNESS_RANGE.bark;
  const out = new Uint8Array(ormRgba);
  const hasMatchingAlpha = Boolean(albedoRgba && albedoRgba.length === ormRgba.length);
  let minR = 1;
  let maxR = 0;
  let opaqueCount = 0;
  for (let i = 0; i < ormRgba.length; i += 4) {
    if (isLeaf && hasMatchingAlpha && albedoRgba[i + 3] < 10) continue;
    const r = ormRgba[i + 1] / 255;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    opaqueCount++;
  }
  const span = opaqueCount > 0 ? maxR - minR : 0;
  const midByte = Math.round((targetMin + targetMax) * 0.5 * 255);
  for (let i = 0; i < ormRgba.length; i += 4) {
    if (isLeaf && hasMatchingAlpha && albedoRgba[i + 3] < 10) {
      out[i + 1] = midByte;
      continue;
    }
    const r = ormRgba[i + 1] / 255;
    const t = span > 1e-3 ? Math.min(1, Math.max(0, (r - minR) / span)) : 0.5;
    out[i + 1] = Math.round((targetMin + t * (targetMax - targetMin)) * 255);
  }
  return out;
}

function encodeTextureImage(rgba, width, height, opaqueAlpha, highQualityData) {
  const png = encodePngRgba(rgba, width, height, opaqueAlpha);
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'millos-cwebp-'));
  const inPath = path.join(tmpDir, 'input.png');
  const outPath = path.join(tmpDir, 'output.webp');
  try {
    writeFileSync(inPath, png);
    const args = highQualityData
      ? ['-quiet', '-q', '85', '-m', '6', inPath, '-o', outPath]
      : ['-quiet', '-q', '82', '-m', '6', inPath, '-o', outPath];
    execFileSync('cwebp', args);
    const webp = readFileSync(outPath);
    return { bytes: webp, mimeType: 'image/webp' };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

function softShoulder(x, knee = 0.74, span = 0.48) {
  if (x <= 0) return 0;
  if (x <= knee) return x;
  const headroom = 1 - knee;
  return knee + headroom * (1 - Math.exp(-(x - knee) / span));
}

/**
 * Normalize and softly lift ProcThreeTree's deeply darkened linear vertex AO
 * into [0.46, 1.0] with a smooth highlight shoulder so trunks and canopies
 * retain sunlit depth and tip tinting without double-darkening under MillOS's
 * standard sun + hemisphere lighting.
 */
function packVertexColors(colorAttr, count, normalizeColor, isLeaf) {
  const colors = new Float32Array(count * 3);
  if (!normalizeColor || count === 0) {
    for (let i = 0; i < count; i++) {
      colors[i * 3] = Math.min(1, Math.max(0, colorAttr.getX(i)));
      colors[i * 3 + 1] = Math.min(1, Math.max(0, colorAttr.getY(i)));
      colors[i * 3 + 2] = Math.min(1, Math.max(0, colorAttr.getZ(i)));
    }
    return colors;
  }

  let sumL = 0;
  for (let i = 0; i < count; i++) {
    const r = Math.max(0, colorAttr.getX(i));
    const g = Math.max(0, colorAttr.getY(i));
    const b = Math.max(0, colorAttr.getZ(i));
    sumL += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const meanL = sumL / count;
  const floor = 0.46;
  const targetMean = isLeaf ? 0.82 : 0.8;
  const range = 1 - floor;
  let gain = (targetMean - floor) / range / Math.max(meanL, 1e-4);

  // Two-step gain refinement accounts for soft-shoulder compression on bright tips
  // so every species lands right on targetMean (~0.82 leaf / ~0.80 bark).
  for (let pass = 0; pass < 2; pass++) {
    let outSumL = 0;
    for (let i = 0; i < count; i++) {
      const r = floor + range * softShoulder(Math.max(0, colorAttr.getX(i)) * gain);
      const g = floor + range * softShoulder(Math.max(0, colorAttr.getY(i)) * gain);
      const b = floor + range * softShoulder(Math.max(0, colorAttr.getZ(i)) * gain);
      outSumL += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const outMean = outSumL / count;
    if (outMean > 1e-4) {
      const ratio = (targetMean - floor) / Math.max(outMean - floor, 1e-4);
      gain = Math.min(6, Math.max(0.4, gain * ratio));
    }
  }

  for (let i = 0; i < count; i++) {
    const r = floor + range * softShoulder(Math.max(0, colorAttr.getX(i)) * gain);
    const g = floor + range * softShoulder(Math.max(0, colorAttr.getY(i)) * gain);
    const b = floor + range * softShoulder(Math.max(0, colorAttr.getZ(i)) * gain);
    colors[i * 3] = Math.min(1, Math.max(floor, r));
    colors[i * 3 + 1] = Math.min(1, Math.max(floor, g));
    colors[i * 3 + 2] = Math.min(1, Math.max(floor, b));
  }
  return colors;
}

function packGlbFromParts(spec, parts) {
  // Compute combined bounding box to ground (minY = 0) and horizontally centre (cx = cz = 0).
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const part of parts) {
    const pos = part.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const shiftX = (minX + maxX) * 0.5;
  const shiftY = minY;
  const shiftZ = (minZ + maxZ) * 0.5;

  const binChunks = [];
  let binLength = 0;
  const bufferViews = [];
  const accessors = [];
  const images = [];
  const samplers = [
    { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }, // repeat (bark/stone)
    { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }, // clamp (foliage/cutout)
  ];
  const textures = [];
  const materials = [];
  const primitives = [];

  function pushBin(bytes, target) {
    const pad = (4 - (binLength % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      binLength += pad;
    }
    const byteOffset = binLength;
    const buf = Buffer.isBuffer(bytes)
      ? bytes
      : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    binChunks.push(buf);
    binLength += buf.length;
    const view = { buffer: 0, byteOffset, byteLength: buf.length };
    if (target !== undefined) view.target = target;
    bufferViews.push(view);
    return bufferViews.length - 1;
  }

  function addTexture(
    dataTex,
    samplerIndex,
    opaqueAlpha,
    nearLossless = false,
    overrideRgba = null
  ) {
    const img = dataTex.image;
    const rgba = overrideRgba ?? img.data;
    const encoded = encodeTextureImage(rgba, img.width, img.height, opaqueAlpha, nearLossless);
    const viewIndex = pushBin(encoded.bytes, undefined);
    const imageIndex = images.length;
    images.push({ bufferView: viewIndex, mimeType: encoded.mimeType });
    const texIndex = textures.length;
    textures.push({
      sampler: samplerIndex,
      extensions: { EXT_texture_webp: { source: imageIndex } },
    });
    return texIndex;
  }

  let totalRenderVertices = 0;
  for (let pIndex = 0; pIndex < parts.length; pIndex++) {
    const { name, geometry, material, isLeaf } = parts[pIndex];
    const posAttr = geometry.getAttribute('position');
    const normAttr = geometry.getAttribute('normal');
    const uvAttr = geometry.getAttribute('uv');
    const colorAttr = geometry.getAttribute('color');
    const indexAttr = geometry.getIndex();
    const count = posAttr.count;

    const positions = new Float32Array(count * 3);
    const pMin = [Infinity, Infinity, Infinity];
    const pMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i) - shiftX;
      const y = posAttr.getY(i) - shiftY;
      const z = posAttr.getZ(i) - shiftZ;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      if (x < pMin[0]) pMin[0] = x;
      if (y < pMin[1]) pMin[1] = y;
      if (z < pMin[2]) pMin[2] = z;
      if (x > pMax[0]) pMax[0] = x;
      if (y > pMax[1]) pMax[1] = y;
      if (z > pMax[2]) pMax[2] = z;
    }

    const normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const nx = normAttr ? normAttr.getX(i) : 0;
      const ny = normAttr ? normAttr.getY(i) : 1;
      const nz = normAttr ? normAttr.getZ(i) : 0;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6 && Number.isFinite(len)) {
        normals[i * 3] = nx / len;
        normals[i * 3 + 1] = ny / len;
        normals[i * 3 + 2] = nz / len;
      } else {
        normals[i * 3] = 0;
        normals[i * 3 + 1] = 1;
        normals[i * 3 + 2] = 0;
      }
    }

    const uvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uvs[i * 2] = uvAttr ? uvAttr.getX(i) : 0;
      uvs[i * 2 + 1] = uvAttr ? uvAttr.getY(i) : 0;
    }

    const posView = pushBin(positions, 34962);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count,
      type: 'VEC3',
      min: pMin,
      max: pMax,
    });

    const normView = pushBin(normals, 34962);
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count, type: 'VEC3' });

    const uvView = pushBin(uvs, 34962);
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count, type: 'VEC2' });

    const attributes = {
      POSITION: posAcc,
      NORMAL: normAcc,
      TEXCOORD_0: uvAcc,
    };

    if (colorAttr) {
      const colors = packVertexColors(colorAttr, count, Boolean(spec.normalizeColor), isLeaf);
      const colorView = pushBin(colors, 34962);
      const colorAcc = accessors.length;
      accessors.push({ bufferView: colorView, componentType: 5126, count, type: 'VEC3' });
      attributes.COLOR_0 = colorAcc;
    }

    const idxCount = indexAttr.count;
    totalRenderVertices += idxCount;
    const useUint32 = count >= 65535;
    const indices = useUint32 ? new Uint32Array(idxCount) : new Uint16Array(idxCount);
    for (let i = 0; i < idxCount; i++) {
      indices[i] = indexAttr.getX(i);
    }
    const idxView = pushBin(indices, 34963);
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: useUint32 ? 5125 : 5123,
      count: idxCount,
      type: 'SCALAR',
    });

    const samplerIndex = isLeaf ? 1 : 0;
    const albedoTex = addTexture(material.map, samplerIndex, !isLeaf, false);
    const normalTex = addTexture(material.normalMap, samplerIndex, true, false);
    const ormOverride = spec.matteRoughness
      ? remapOrmRoughness(material.roughnessMap.image.data, material.map?.image?.data, isLeaf)
      : null;
    const ormTex = addTexture(material.roughnessMap, samplerIndex, true, true, ormOverride);

    const matIndex = materials.length;
    const gltfMat = {
      name: `${spec.nodeName}_${name}_${pIndex}`,
      pbrMetallicRoughness: {
        baseColorTexture: { index: albedoTex },
        metallicRoughnessTexture: { index: ormTex },
        metallicFactor: 0,
        roughnessFactor: 1,
      },
      normalTexture: { index: normalTex },
      occlusionTexture: { index: ormTex },
      doubleSided: isLeaf,
    };
    if (isLeaf) {
      gltfMat.alphaMode = 'MASK';
      gltfMat.alphaCutoff = 0.43;
    }
    materials.push(gltfMat);
    primitives.push({ attributes, indices: idxAcc, material: matIndex });
  }

  const binPad = (4 - (binLength % 4)) % 4;
  if (binPad > 0) {
    binChunks.push(Buffer.alloc(binPad));
    binLength += binPad;
  }
  const binBuffer = Buffer.concat(binChunks);

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'ProcThreeTree (threejs-tree-gen 2.2.0, MIT) -> MillOS baker',
    },
    extensionsUsed: ['EXT_texture_webp'],
    extensionsRequired: ['EXT_texture_webp'],
    scene: 0,
    scenes: [{ name: spec.nodeName, nodes: [0] }],
    nodes: [{ name: spec.nodeName, mesh: 0 }],
    meshes: [{ name: spec.nodeName, primitives }],
    materials,
    textures,
    images,
    samplers,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuffer.length }],
  };

  let jsonBuffer = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuffer.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuffer = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLength = 12 + 8 + jsonBuffer.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuffer.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // BIN\0

  const glb = Buffer.concat([header, jsonHeader, jsonBuffer, binHeader, binBuffer]);
  return {
    glb,
    metrics: {
      bytes: glb.length,
      materials: materials.length,
      textures: textures.length,
      renderVertices: totalRenderVertices,
      width: maxX - minX,
      height: maxY - minY,
      length: maxZ - minZ,
    },
  };
}

function roundDim(v) {
  return Math.round(v * 10000) / 10000;
}

function boundRange(v) {
  const margin = Math.max(0.01, v * 0.015);
  return [roundDim(Math.max(0.001, v - margin)), roundDim(v + margin)];
}

async function bakeAll(updateManifest) {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const dracoEncoder = await draco3d.createEncoderModule();
  const dracoDecoder = await draco3d.createDecoderModule();
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.encoder': dracoEncoder,
    'draco3d.decoder': dracoDecoder,
  });
  const manifestEntries = [];

  for (const spec of MILLOS_FLORA_RECIPES) {
    const source = createTree(spec.recipe);
    const disposables = [];
    let selectedChildren;
    if (spec.barkLodFactor !== undefined && spec.leafLodFactor !== undefined) {
      const barkLod = createMeshLOD(source, spec.barkLodFactor);
      const leafLod = createMeshLOD(source, spec.leafLodFactor);
      disposables.push(barkLod, leafLod);
      selectedChildren = [barkLod.children[0], leafLod.children[1]].filter(Boolean);
    } else if (spec.lodFactor !== null && spec.lodFactor !== undefined) {
      const active = createMeshLOD(source, spec.lodFactor);
      disposables.push(active);
      selectedChildren = active.children;
    } else {
      selectedChildren = source.children;
    }

    const parts = [];
    for (const child of selectedChildren) {
      if (!(child instanceof THREE.Mesh)) continue;
      const idx = child.geometry.getIndex();
      if (!idx || idx.count === 0) continue;
      const isLeaf = child.name === 'leaf';
      parts.push({
        name: child.name,
        geometry: child.geometry,
        material: child.material,
        isLeaf,
      });
    }
    const { glb: rawGlb, metrics } = packGlbFromParts(spec, parts);
    let finalGlb = rawGlb;
    if (metrics.renderVertices > 300) {
      const doc = await io.readBinary(new Uint8Array(rawGlb));
      doc
        .createExtension(KHRDracoMeshCompression)
        .setRequired(true)
        .setEncoderOptions({
          method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
          encodeSpeed: 0,
          decodeSpeed: 5,
          quantizationBits: {
            POSITION: 12,
            NORMAL: 8,
            TEX_COORD: 10,
            COLOR: 8,
          },
        });
      finalGlb = Buffer.from(await io.writeBinary(doc));
    }
    metrics.bytes = finalGlb.length;
    const outPath = path.join(ROOT, 'public', 'models', spec.file);
    await writeFile(outPath, finalGlb);

    for (const lod of disposables) {
      lod.dispose();
    }
    source.dispose();

    console.log(
      `${spec.id}: ${metrics.bytes} B | ${metrics.renderVertices / 3} tris | ${metrics.materials} mat | ${metrics.textures} tex | ${metrics.width.toFixed(2)}x${metrics.height.toFixed(2)}x${metrics.length.toFixed(2)} m`
    );

    manifestEntries.push({
      id: spec.id,
      file: spec.file,
      role: 'generated-prop',
      source: SOURCE_URL,
      license: 'MIT',
      attribution: `Procedural ${spec.recipe.species} generated with ProcThreeTree (threejs-tree-gen 2.2.0, MIT) by SamG-Coder`,
      selfContained: true,
      maxFileBytes: Math.ceil(metrics.bytes * 1.15),
      maxMaterials: metrics.materials,
      maxTextures: metrics.textures,
      maxRenderVertices: metrics.renderVertices,
      bounds: {
        width: boundRange(metrics.width),
        height: boundRange(metrics.height),
        length: boundRange(metrics.length),
        groundTolerance: 0.005,
        centreTolerance: 0.01,
      },
      requiredNodes: [spec.nodeName],
      requiredAnimations: [],
    });
  }

  if (updateManifest) {
    const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    const byId = new Map(manifestEntries.map((entry) => [entry.id, entry]));
    const retained = manifest.assets.filter((asset) => !byId.has(asset.id));
    manifest.assets = [...retained, ...manifestEntries];
    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Updated ${MANIFEST_PATH} with ${manifestEntries.length} ProcThreeTree entries.`);
  }
}

const updateManifest = process.argv.includes('--update-manifest');
bakeAll(updateManifest).catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
