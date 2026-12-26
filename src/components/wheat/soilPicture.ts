/**
 * The painted ground of the wheat plots (`wheatSoil.ts`): worked earth and straw litter,
 * worn wheelings, and a soft edge in its alpha. A startup worker paints it
 * (`utils/startupTextureRecipes.ts`), so keep React, materials and stores out of here.
 */
import * as THREE from 'three';
import {
  createHarvestSample,
  FIELD_CENTRE_Z,
  HALF_CROP,
  HARVEST_LANES,
  sampleFarmHarvest,
} from '../../simulation/farmHarvest';
import {
  createColorDataTexture,
  getTexture,
  hash,
  smoothNoise,
} from '../../utils/textureGenerator';
import { MEADOW_MEAN } from '../terrain/meadowColour';

/** Metres covered, about the middle of the crop. */
export const GROUND = { width: 36, depth: 27, x: 0.075, z: FIELD_CENTRE_Z } as const;
const W = 720,
  H = 540;
/** The outer edges of the outer drills. */
export const LEFT = HARVEST_LANES[0] - 1.5 - GROUND.x,
  RIGHT = HARVEST_LANES[HARVEST_LANES.length - 1] + 1.5 - GROUND.x;
/** The refuge round the scarecrow, between the fourth lane and the fifth. */
export const GAP = [HARVEST_LANES[3] + 1.5 - GROUND.x, HARVEST_LANES[4] - 1.5 - GROUND.x] as const;

const ease = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

/**
 * Where the wheels run on the headlands, 0 to 1, pixel by pixel, and the bars
 * their tyres pressed there, -1 to 1.
 */
function wheelings() {
  const worn = new Float32Array(W * H),
    bars = new Float32Array(W * H);
  const pose = createHarvestSample();
  const perMetre = W / GROUND.width;
  // One circuit of the combine, a step every 7 cm or so.
  for (let i = 0; i < 3600; i++) {
    sampleFarmHarvest(1.25 + (2 * i) / 3600, pose);
    if (Math.abs(pose.z - GROUND.z) < HALF_CROP - 1.4) continue;
    const c = Math.cos(pose.yaw),
      s = Math.sin(pose.yaw);
    for (const side of [-1, 1]) {
      const cx = (pose.x - GROUND.x + c * side * 1.05 + GROUND.width / 2) * perMetre,
        cy = (pose.z - GROUND.z - s * side * 1.05 + GROUND.depth / 2) * perMetre;
      for (let y = Math.max(0, Math.floor(cy - 7)); y <= Math.min(H - 1, cy + 7); y++)
        for (let x = Math.max(0, Math.floor(cx - 7)); x <= Math.min(W - 1, cx + 7); x++) {
          const near = 1 - ease(Math.hypot(x - cx, y - cy), 2.5, 7);
          const at = y * W + x;
          if (near <= worn[at]) continue;
          worn[at] = near;
          const lateral = ((x - cx) * c - (y - cy) * s) / perMetre;
          bars[at] = Math.sin((pose.distance / 0.24 + Math.abs(lateral) * 2.6) * Math.PI * 2);
        }
    }
  }
  return { worn, bars };
}

function paint(): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(W * H * 4);
  const { worn, bars } = wheelings();
  const earth = [128, 110, 82],
    damp = [99, 85, 63],
    straw = [204, 180, 132],
    // The meadow's own olive (A4), whatever the lawn round the plot is drawn as.
    weed = MEADOW_MEAN.clone()
      .convertLinearToSRGB()
      .toArray()
      .map((v) => v * 255);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const x = ((px + 0.5) / W - 0.5) * GROUND.width,
        z = ((py + 0.5) / H - 0.5) * GROUND.depth;
      const broad = smoothNoise(x * 0.42 + 31, z * 0.42 + 7),
        mid = smoothNoise(x * 1.7 + 5, z * 1.7 + 53),
        fine = smoothNoise(x * 6.3 + 71, z * 6.3 + 13);
      const grain = hash(px, py);
      // Metres outside the crop, ragged at a stride and at a hand.
      const past = Math.max(LEFT - x, x - RIGHT, Math.abs(z) - HALF_CROP);
      const edge = past + (broad - 0.5) * 0.9 + (mid - 0.5) * 0.75 + (fine - 0.5) * 0.4;
      const crop = 1 - ease(edge, 0.05, 0.6);
      const refuge =
        ease(x, GAP[0] - 0.1, GAP[0] + 0.5) * (1 - ease(x, GAP[1] - 0.5, GAP[1] + 0.1));
      const track = worn[py * W + px] * ease(broad * 0.45 + mid * 0.35 + fine * 0.2, 0.22, 0.62);
      // The headland is trodden thin between the wheelings, and clears by the fence.
      const across = Math.max(LEFT - x, x - RIGHT);
      const headland =
        ease(Math.abs(z), HALF_CROP - 0.6, HALF_CROP + 0.4) *
        (1 - ease(Math.abs(z) + (mid - 0.5) * 1.2, 11.2, 12.9)) *
        (1 - ease(across + (broad - 0.5) * 1.6, 0.4, 2.1));
      let cover = Math.max(
        crop * (1 - refuge * (0.25 + 0.75 * ease(mid * 0.6 + fine * 0.4, 0.42, 0.6))),
        headland * ease(broad * 0.5 + mid * 0.3 + fine * 0.2, 0.2, 0.5) * 0.9,
        track * 0.7
      );
      // Grass comes through in tufts, not as a wash.
      cover = ease(cover + (fine - 0.5) * 0.36 + (grain - 0.5) * 0.14, 0.16, 0.8);
      // Nothing may reach the edge of the picture.
      cover *= 1 - ease(Math.abs(x), GROUND.width / 2 - 1.2, GROUND.width / 2 - 0.2);
      cover *= 1 - ease(Math.abs(z), GROUND.depth / 2 - 0.9, GROUND.depth / 2 - 0.15);

      const wet = 0.25 + 0.6 * broad * mid + 0.35 * track;
      // Straw lies along the drills under the crop, thinner on the headland.
      const strand = smoothNoise(x * 11 + mid * 3, z * 3.1 + 17) * 0.6 + grain * 0.4;
      const litter =
        ease(strand, 0.36, 0.8) * (0.3 + 0.7 * crop) * (1 - 0.6 * track) * (0.6 + 0.6 * mid);
      const green = refuge * 0.5 * (1 - fine) + (1 - crop) * (1 - track) * 0.35 * fine;
      const light =
        (0.88 + 0.16 * fine + 0.1 * (grain - 0.5)) * (1 + 0.24 * track * bars[py * W + px]);
      for (let k = 0; k < 3; k++) {
        let v = mix(earth[k], damp[k], Math.min(1, wet));
        v = mix(v, weed[k], green);
        v = mix(v, straw[k], litter * 0.85);
        data[(py * W + px) * 4 + k] = Math.min(255, v * light);
      }
      data[(py * W + px) * 4 + 3] = 255 * cover;
    }
  return data;
}

export const wheatGroundPicture = (): THREE.DataTexture =>
  getTexture('wheat-ground-v1', () => {
    const map = createColorDataTexture(paint(), W, H);
    map.name = 'wheat-ground';
    // Clear at every edge, so it may repeat: the shader lays it over itself, small.
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = 8;
    return map;
  });
