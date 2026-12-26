import type { CoatRecipe, Colour, MutableColour, Swatch } from './coatPaint';

/**
 * What colour each animal is (art entry G7). Painted, never a photograph (D-005),
 * and every one a coat an English farm has. The delivered animal stays the
 * first of its kind, so the farm is still the farm people know (D-004).
 *
 * Places are metres on the standing, delivered animal, facing +z.
 */
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const step = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function lattice(x: number, y: number, z: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Soft chance in space, 0 to 1. */
export function cloud(x: number, y: number, z: number, seed: number) {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];
  const [u, v, w] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)];
  const row = (dy: number, dz: number) => {
    const a = lattice(ix, iy + dy, iz + dz, seed);
    return a + (lattice(ix + 1, iy + dy, iz + dz, seed) - a) * u;
  };
  const near = row(0, 0) + (row(1, 0) - row(0, 0)) * v;
  return near + (row(0, 1) + (row(1, 1) - row(0, 1)) * v - near) * w;
}

const mix = (out: MutableColour, a: Colour, b: Colour, t: number) => {
  for (let i = 0; i < 3; i += 1) out[i] = a[i] + (b[i] - a[i]) * t;
};
const set = (out: MutableColour, c: Colour, k = 1) => {
  for (let i = 0; i < 3; i += 1) out[i] = c[i] * k;
};
const keep: CoatRecipe = (_x, _y, _z, from, out) => set(out, from);

/** The eyes on the delivered animals: painted over in the skin's own colour, for the real ones. */
export interface EyePair {
  left: Colour;
  right: Colour;
  size: number;
}
/** Dark skin round both eyes, with nothing left of the painted one. */
function aroundEyes(own: CoatRecipe, { left, right, size }: EyePair, skin: Colour): CoatRecipe {
  return (x, y, z, from, out) => {
    own(x, y, z, from, out);
    const e = x > (left[0] + right[0]) / 2 ? left : right;
    const away = Math.hypot(x - e[0], y - e[1], z - e[2]) / size;
    if (away > 2.6) return;
    mix(out, out, skin, 1 - step(away, 1.35, 2.3));
  };
}

// ---- cows ---------------------------------------------------------------------------------

export const COW_EYES: EyePair = {
  left: [0.174, 1.033, 0.676],
  right: [-0.064, 1.041, 0.733],
  size: 0.027,
};
/** How far past the poll a place is: 0 on the neck, 1 on the head. */
const cowHead = (y: number, z: number) => step((y - 1) * 0.35 + (z - 0.5) * 0.94, -0.06, 0.04);
const pink = (c: Colour) => step(c[0] - c[1], 0.1, 0.2) * step(c[0], 0.5, 0.65);

const RED: Colour = [0.46, 0.2, 0.105];
const MILK: Colour = [0.9, 0.89, 0.865];
/** Red and white, with the ragged edges an Ayrshire has. */
const ayrshire: CoatRecipe = (x, y, z, from, out) => {
  const light = (from[0] + from[1] + from[2]) / 3;
  const grain = 0.86 + 0.24 * cloud(x * 9, y * 9, z * 9, 3);
  const h = cowHead(y, z);
  // The head keeps its blaze, its muzzle and the inside of its ears.
  const dark = 1 - step(light, 0.3, 0.55);
  const own = pink(from);
  const rag =
    0.13 * (cloud(x * 16, y * 16, z * 16, 5) - 0.5) +
    0.05 * (cloud(x * 44, y * 44, z * 44, 6) - 0.5);
  let red =
    0.62 * cloud(x * 3.1 + 9.2, y * 3.4 + 1.7, z * 2.9 + 4.3, 11) +
    0.38 * cloud(x * 6.4, y * 6.4, z * 6.4, 12) +
    rag;
  // Neck and shoulder red, legs and belly white.
  red += 0.28 * step(z, 0.16, 0.42) - 0.34 * (1 - step(y, 0.44, 0.68)) + 0.05;
  const patch = step(red, 0.515, 0.55) * (1 - h) + dark * h;
  mix(out, MILK, RED, patch);
  for (let i = 0; i < 3; i += 1) out[i] *= grain;
  if (y < 0.09) mix(out, out, [0.2, 0.15, 0.12], 1 - step(y, 0.075, 0.09));
  mix(out, out, from, Math.max(own, h * (1 - dark) * 0.9));
};

/** A Belted Galloway: black all over, with one broad white band. */
const belted: CoatRecipe = (x, y, z, from, out) => {
  const grain = 0.8 + 0.5 * cloud(x * 11, y * 11, z * 11, 21);
  const wave = 0.035 * (cloud(x * 7, y * 7, 3.1, 22) - 0.5) * 2 + 0.012 * Math.sin(y * 31 + x * 17);
  const middle = -0.17 + wave,
    half = 0.205 + 0.03 * (1 - step(y, 0.45, 0.95));
  const band = 1 - step(Math.abs(z - middle), half - 0.008, half + 0.008);
  set(out, [0.115, 0.1, 0.095], grain);
  // Bare skin on the nose and the udder is grey, not pink.
  const bare = pink(from);
  mix(out, out, [0.3, 0.255, 0.25], bare * 0.8);
  mix(out, out, MILK, band * step(y, 0.12, 0.2) * (1 - bare * step(0.46 - y, 0, 0.06)));
};

/** A red calf with a white face, socks and belly. */
const calf: CoatRecipe = (x, y, z, from, out) => {
  const light = (from[0] + from[1] + from[2]) / 3;
  const h = cowHead(y, z);
  const rag = 0.06 * (cloud(x * 14, y * 14, z * 14, 31) - 0.5);
  const low = 1 - step(y + rag, 0.36, 0.5);
  const star = step(cloud(x * 4.2, y * 4.2, z * 3.4, 33) + rag, 0.7, 0.74) * step(-z, -0.2, 0);
  const white = Math.max(low, star) * (1 - h) + step(light, 0.4, 0.6) * h;
  mix(out, [0.53, 0.25, 0.13], [0.93, 0.91, 0.88], white);
  const grain = 0.9 + 0.2 * cloud(x * 12, y * 12, z * 12, 32);
  for (let i = 0; i < 3; i += 1) out[i] *= grain;
  if (y < 0.09) mix(out, out, [0.22, 0.17, 0.14], 1 - step(y, 0.07, 0.09));
  mix(out, out, from, pink(from) * h);
};

// ---- pigs ---------------------------------------------------------------------------------

export const PIG_EYES: EyePair = {
  left: [0.109, 0.549, 0.502],
  right: [-0.107, 0.54, 0.502],
  size: 0.021,
};
const INK: Colour = [0.15, 0.125, 0.13];
/** A Gloucestershire Old Spots. */
const spotted: CoatRecipe = (x, y, z, from, out) => {
  const pale: Colour = [from[0] * 1.06, from[1] * 1.16, from[2] * 1.12];
  const rag = 0.05 * (cloud(x * 26, y * 26, z * 26, 41) - 0.5);
  const big = cloud(x * 5.2 + 3.3, y * 5.2 + 0.4, z * 4.6 + 7.1, 43) + rag;
  const small = cloud(x * 11 + 1.1, y * 11, z * 11, 44) + rag;
  const spot = step(
    Math.max(big, small - 0.12) - 0.3 * (1 - step(y, 0.2, 0.36)) - 0.3 * step(z, 0.4, 0.5),
    0.715,
    0.735
  );
  mix(out, pale, INK, spot * 0.94);
};
/** A British Saddleback: black, with white over the shoulders and down both forelegs. */
const saddleback: CoatRecipe = (x, y, z, from, out) => {
  const wave = 0.03 * (cloud(x * 8, y * 8, 1.7, 51) - 0.5) * 2;
  const band = 1 - step(Math.abs(z - 0.13 + wave), 0.1, 0.112);
  const grain = 0.85 + 0.4 * cloud(x * 18, y * 18, z * 18, 52);
  set(out, INK, grain);
  mix(out, out, from, 0.12 + 0.4 * step(z, 0.56, 0.6));
  mix(out, out, [from[0] * 1.08, from[1] * 1.2, from[2] * 1.16], band);
};

// ---- sheep --------------------------------------------------------------------------------

export const SHEEP_EYES: EyePair = {
  left: [0.081, 0.789, 0.457],
  right: [-0.074, 0.779, 0.453],
  size: 0.017,
};
const isWool = (c: Colour) => step((c[0] + c[1] + c[2]) / 3, 0.42, 0.56);
const fleece =
  (wool: Colour, face: Colour | null): CoatRecipe =>
  (x, y, z, from, out) => {
    const w = isWool(from);
    const light = (from[0] + from[1] + from[2]) / 3 / 0.74;
    // Softer: half of the picture's blotches, a little dust low down.
    const soft = 0.55 + 0.45 * light;
    const dust = (1 - step(y, 0.24, 0.5)) * 0.16;
    if (face) {
      const grain = 0.94 + 0.12 * cloud(x * 22, y * 22, z * 22, 61);
      set(out, face, grain);
      // Nose and hooves stay dark.
      mix(out, out, [0.2, 0.17, 0.165], Math.max(1 - step(y, 0.05, 0.075), step(z, 0.545, 0.565)));
    } else set(out, from, 0.92);
    const colour: MutableColour = [wool[0] * soft, wool[1] * soft, wool[2] * soft];
    mix(colour, colour, [0.52, 0.45, 0.35], dust);
    mix(out, out, colour, w);
  };

// ---- hens ---------------------------------------------------------------------------------

export const HEN_EYES: EyePair = {
  left: [0.023, 0.347, 0.176],
  right: [-0.021, 0.35, 0.176],
  size: 0.0078,
};
/** Comb, wattles, beak and shanks keep their picture. */
const henBare = (y: number, z: number, c: Colour) => {
  const red = step(c[0], 0.6, 0.72) * (1 - step(c[1], 0.2, 0.3)) * step(y, 0.27, 0.3);
  const legs = 1 - step(y, 0.054, 0.066);
  const beak = step(z, 0.188, 0.194) * step(y, 0.3, 0.32) * step(c[1], 0.45, 0.55);
  return Math.max(red, legs, beak, step(y, 0.372, 0.384));
};
const hackle = (y: number, z: number) => step(y + z * 0.4, 0.268, 0.3) * step(z, 0.0, 0.05);
const henTail = (y: number, z: number) => step(-z, 0.125, 0.155) * step(y, 0.2, 0.25);
type HenColour = (x: number, y: number, z: number, vane: number, out: MutableColour) => void;
const hen =
  (own: HenColour): CoatRecipe =>
  (x, y, z, from, out) => {
    // The picture's feathering, without its red.
    const vane = Math.min(1.5, (from[0] * 0.5 + from[1] * 0.9) / 0.5);
    own(x, y, z, vane, out);
    mix(out, out, from, henBare(y, z, from));
  };
/** The rust-red hen the farm always had, a shade brighter. */
const redHen: CoatRecipe = (_x, _y, _z, from, out) => {
  out[0] = from[0] * 1.12;
  out[1] = from[1] * 1.1;
  out[2] = from[2] * 1.02;
};
/** Light Sussex: white, with a laced black collar and a black tail. */
const sussex = hen((x, y, z, vane, out) => {
  // Narrow quills, each of its own depth, that come out of the white and go back into it.
  const lace = step(
    Math.sin(Math.atan2(x, z - 0.06) * 34 + y * 70 + 7 * cloud(x * 60, y * 40, z * 60, 73)),
    0.15,
    1.05
  );
  const collar =
    step(y + z * 0.4, 0.262, 0.318) * step(z, -0.015, 0.06) * (1 - step(y, 0.306, 0.336));
  const deep = 0.42 + 0.3 * cloud(x * 45, y * 22, z * 45, 74);
  const dark = Math.max(collar * lace * deep, henTail(y, z));
  mix(out, [0.93, 0.91, 0.86], [0.09, 0.09, 0.1], dark);
  const k = 0.72 + 0.28 * vane;
  for (let i = 0; i < 3; i += 1) out[i] *= k;
});
/** A Speckledy: grey, barred feather by feather. */
const speckled = hen((x, y, z, vane, out) => {
  const bar =
    0.5 + 0.5 * Math.sin((y * 1.2 - z * 0.75) * 560 + 9 * cloud(x * 60, y * 60, z * 60, 71));
  const k = (0.7 + 0.3 * vane) * (1 - 0.3 * henTail(y, z));
  mix(
    out,
    [0.24, 0.24, 0.26],
    [0.7, 0.69, 0.67],
    0.3 + 0.36 * step(bar + 1.5 * (cloud(x * 110, y * 110, z * 110, 72) - 0.5), 0.2, 0.8)
  );
  for (let i = 0; i < 3; i += 1) out[i] *= k;
});
/** A Black Rock: black with a green light in it, and copper about the neck. */
const blackRock = hen((x, y, z, vane, out) => {
  const copper = hackle(y, z) * step(cloud(x * 90, y * 26, z * 90, 81), 0.35, 0.6);
  mix(out, [0.115, 0.135, 0.13], [0.62, 0.33, 0.12], copper * 0.85);
  const k = 0.65 + 0.45 * vane;
  for (let i = 0; i < 3; i += 1) out[i] *= k;
});
/** A Buff Orpington. */
const buff = hen((_x, y, z, vane, out) => {
  mix(out, [0.86, 0.6, 0.3], [0.62, 0.36, 0.15], henTail(y, z) * 0.8);
  const k = 0.66 + 0.34 * vane;
  for (let i = 0; i < 3; i += 1) out[i] *= k;
});

// ---- horse --------------------------------------------------------------------------------

export const HORSE_EYES: EyePair = {
  left: [0.123, 1.476, 0.957],
  right: [-0.125, 1.483, 0.943],
  size: 0.027,
};
/** The bay he always was, with no harness painted on: he wears a real one. */
const bay: CoatRecipe = (_x, y, z, from, out) => {
  set(out, from);
  const head = step(z, 0.62, 0.72) * step(y, 1.18, 1.24);
  const brass = step(from[1] - from[2], 0.12, 0.17) * step(from[1], 0.3, 0.38);
  const light = (from[0] + from[1] + from[2]) / 3;
  // The painted straps go: the cheek is one colour, down to the dark of the muzzle.
  const strap = Math.max(brass, 1 - step(light, 0.27, 0.36)) * head * (1 - step(z, 0.99, 1.03));
  mix(out, out, [0.6, 0.33, 0.2], strap);
};

// ---- the list -----------------------------------------------------------------------------

/** The plain colours every coat has room for, in the order the parts name them. */
export const SWATCH = {
  iris: 0,
  pupil: 1,
  glint: 2,
  lid: 3,
  hair: 4,
  hairLight: 5,
  hairDark: 6,
  leather: 7,
  brass: 8,
} as const;
const swatches = (
  iris: Colour,
  lid: Colour,
  more: Partial<Record<keyof typeof SWATCH, Swatch>> = {}
) => {
  const all: Record<keyof typeof SWATCH, Swatch> = {
    iris: { colour: iris, rough: 0.12 },
    pupil: { colour: [0.03, 0.025, 0.03], rough: 0.1 },
    glint: { colour: [1, 1, 1], rough: 0.2 },
    lid: { colour: lid, rough: 0.8 },
    hair: { colour: [0.1, 0.078, 0.076], rough: 0.8 },
    hairLight: { colour: [0.145, 0.108, 0.098], rough: 0.8 },
    hairDark: { colour: [0.07, 0.056, 0.058], rough: 0.8 },
    leather: { colour: [0.34, 0.2, 0.12], rough: 0.5 },
    brass: { colour: [0.86, 0.66, 0.32], rough: 0.32 },
    ...more,
  };
  return Object.values(all);
};

const DARK_EYE: Colour = [0.085, 0.05, 0.04];
const COW_SKIN: Colour = [0.12, 0.095, 0.09];

export interface Coat {
  recipe: CoatRecipe;
  swatches: readonly Swatch[];
}
const coat = (recipe: CoatRecipe, own: readonly Swatch[]): Coat => ({ recipe, swatches: own });

export const COATS = {
  friesian: coat(aroundEyes(keep, COW_EYES, COW_SKIN), swatches(DARK_EYE, [0.15, 0.125, 0.12])),
  ayrshire: coat(
    aroundEyes(ayrshire, COW_EYES, [0.35, 0.16, 0.095]),
    swatches(DARK_EYE, [0.56, 0.27, 0.16])
  ),
  belted: coat(
    aroundEyes(belted, COW_EYES, [0.09, 0.08, 0.08]),
    swatches(DARK_EYE, [0.16, 0.14, 0.135])
  ),
  calf: coat(aroundEyes(calf, COW_EYES, [0.34, 0.17, 0.1]), swatches(DARK_EYE, [0.6, 0.31, 0.19])),
  welsh: coat(
    aroundEyes(keep, PIG_EYES, [0.7, 0.42, 0.42]),
    swatches([0.2, 0.12, 0.09], [0.86, 0.6, 0.59])
  ),
  spotted: coat(
    aroundEyes(spotted, PIG_EYES, [0.68, 0.42, 0.42]),
    swatches([0.2, 0.12, 0.09], [0.88, 0.64, 0.62])
  ),
  saddleback: coat(
    aroundEyes(saddleback, PIG_EYES, [0.13, 0.11, 0.11]),
    swatches([0.24, 0.14, 0.08], [0.24, 0.19, 0.19])
  ),
  suffolk: coat(
    aroundEyes(fleece([0.9, 0.865, 0.79], null), SHEEP_EYES, [0.14, 0.125, 0.125]),
    swatches([0.72, 0.52, 0.2], [0.2, 0.18, 0.18])
  ),
  mule: coat(
    aroundEyes(fleece([0.8, 0.765, 0.7], null), SHEEP_EYES, [0.14, 0.125, 0.125]),
    swatches([0.72, 0.52, 0.2], [0.2, 0.18, 0.18])
  ),
  cheviot: coat(
    aroundEyes(fleece([0.92, 0.89, 0.83], [0.87, 0.84, 0.8]), SHEEP_EYES, [0.62, 0.55, 0.51]),
    swatches([0.66, 0.47, 0.18], [0.76, 0.72, 0.68])
  ),
  red: coat(redHen, swatches([0.86, 0.5, 0.12], [0.62, 0.36, 0.28])),
  sussex: coat(sussex, swatches([0.86, 0.45, 0.1], [0.78, 0.44, 0.4])),
  speckled: coat(speckled, swatches([0.86, 0.5, 0.12], [0.6, 0.36, 0.33])),
  blackrock: coat(blackRock, swatches([0.84, 0.44, 0.1], [0.36, 0.2, 0.19])),
  buff: coat(buff, swatches([0.86, 0.5, 0.12], [0.76, 0.46, 0.34])),
  bay: coat(
    aroundEyes(bay, HORSE_EYES, [0.43, 0.235, 0.15]),
    swatches([0.12, 0.065, 0.04], [0.64, 0.365, 0.235])
  ),
} as const satisfies Record<string, Coat>;
export type StrainId = keyof typeof COATS;
