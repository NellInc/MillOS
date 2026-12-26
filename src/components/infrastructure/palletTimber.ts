/**
 * The wood of the hall's pallets (`finFloor`, part 5): each pallet weathered grey,
 * reddish, new or brown, with grain along every board and nail heads over the
 * runners. All of them are still one instanced draw; every one used to be the same
 * flat brown.
 */
import * as THREE from 'three';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';

/** sRGB, and how many of a hundred pallets are of it. */
export const PALLET_WOODS = [
  { colour: '#9b9384', share: 34 },
  { colour: '#8f6c4e', share: 24 },
  { colour: '#bfa077', share: 20 },
  { colour: '#836a4b', share: 22 },
] as const;

const chance = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The wood of pallet `index`, always the same one, no two quite alike. */
export function palletWood(index: number, out: THREE.Color): THREE.Color {
  let left = chance(index, 7) * 100;
  let wood: (typeof PALLET_WOODS)[number] = PALLET_WOODS[0];
  for (const one of PALLET_WOODS) {
    wood = one;
    left -= one.share;
    if (left < 0) break;
  }
  return out.set(wood.colour).multiplyScalar(0.88 + 0.24 * chance(index, 11));
}

const [W, H] = [512, 256];
/** The deck boards' top lies here in v (`timberPrism`: the fourth of six sides). */
const DECK = { from: 0.5, to: 0.6667 } as const;
/** The runners cross under a deck board at these shares of its length. */
const RUNNERS = [0.0625, 0.5, 0.9375] as const;

/** Grain along u, sRGB, light enough to take a pallet's own colour. */
export function paintPalletGrain(): Uint8Array {
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    // A line of grain keeps its own shade for the length of the board and wanders a little.
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const bend = 1.7 * Math.sin(u * 5.1 + v * 9) + 0.9 * Math.sin(u * 13.7 + v * 31);
      const line = y + bend;
      const i = Math.floor(line);
      const t = line - i;
      const fine = chance(i, 1) * (1 - t) + chance(i + 1, 1) * t;
      const j = Math.floor(line / 5);
      const s = line / 5 - j;
      const broad = chance(j, 2) * (1 - s) + chance(j + 1, 2) * s;
      const speck = chance(x, y);
      let tone = 222 - 46 * fine * fine - 34 * broad - 12 * speck;
      // Scuffs from forks and sacks: patches where the grain is rubbed pale.
      tone += 14 * Math.max(0, Math.sin(u * 17 + Math.floor(v * 6) * 2.1)) * broad;
      if (v > DECK.from && v < DECK.to)
        for (const run of RUNNERS)
          for (const across of [0.045, 0.122]) {
            const d = Math.hypot((u - run) * 1.12, ((v - DECK.from - across) / 0.1667) * 0.224);
            // The head, and the rust that has run into the grain round it.
            if (d < 0.0052) tone = 74;
            else tone -= 60 * Math.exp(-(d - 0.0052) / 0.007);
          }
      const o = (y * W + x) * 4;
      out[o] = Math.max(0, Math.min(255, tone));
      out[o + 1] = Math.max(0, Math.min(255, tone * 0.985));
      out[o + 2] = Math.max(0, Math.min(255, tone * 0.96));
      out[o + 3] = 255;
    }
  }
  return out;
}

let material: THREE.MeshStandardMaterial | null = null;
/** White, for `palletWood`'s colour to come from each instance; painted on first use. */
export function getPalletWoodMaterial(): THREE.MeshStandardMaterial {
  return (material ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'hall-pallet-wood',
      map: getTexture('hall-pallet-grain-v1', () => {
        const map = createColorDataTexture(paintPalletGrain(), W, H);
        map.anisotropy = 4;
        return map;
      }),
      roughness: 0.84,
      vertexColors: true,
    }),
    'masonry',
    { grime: 0.12, edge: 0, indoorBounce: 0.85, lichen: 0 }
  ));
}
