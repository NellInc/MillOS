/**
 * ART E1. Farmed country at the foot of the far range.
 *
 * From the castle and the other high places the low ground in front of the
 * mountains was one smooth blue band, and read as sea. It is dark forest and rock
 * by altitude, under the thickest haze of the scene. With E1 on it is a patchwork
 * of far fields with hedges and woods, up to where the forest starts, and the air
 * over it is thin enough to tell that it is land.
 *
 * GLSL for the range's fragment shader (`OptimizedSkySystem.tsx`), which supplies
 * `atmNoise` and `atmHash`. No texture; nothing is computed while `uArtE1` is 0.
 */
import { artConst, artTerm } from '../../runtime/artSwitches';
import { MOOR_RANGE } from './moorRange';
import {
  SEASON_FAR,
  SEASON_HILL_PARS,
  SEASON_PARS,
  SEASON_UNIFORMS,
  SEASONS,
} from '../../shaders/seasonShade';

export const farFieldsUniforms = () => ({
  uArtE1: artTerm('E1'),
  ...(SEASONS ? SEASON_UNIFORMS : {}),
});

export const FAR_FIELDS_PARS = /* glsl */ `
${artConst('uArtE1', 'E1')}
${SEASON_PARS}${SEASON_HILL_PARS}float artLow = 0.0;
// Its fields, each with two numbers of its own and how much of a hedge is here. The
// range's foot is a wall, so a grid on the map stood up on it like paving. These
// lie as level ground does from a height: long, low strips, thinner the further
// up (so the further off) they are, their ends at a slant and never in line.
vec3 artFarField(vec3 p, float pixel) {
  float along = atan(p.x, p.z) * 520.0;
  float up = p.y + 9.0 + 7.0 * (atmNoise(vec2(along * 0.012, p.y * 0.085)) - 0.5)
    + 2.4 * (atmNoise(vec2(along * 0.034, p.y * 0.16 + 5.0)) - 0.5);
  float y = up * (1.0 + up * 0.022) / 5.2;
  float tall = 5.2 / (1.0 + up * 0.044);
  float row = floor(y), in01 = fract(y);
  float wide = 46.0 + 58.0 * atmHash(vec2(row, 2.3));
  float x = (along + (in01 - 0.5) * 60.0 * (atmHash(vec2(row, 8.9)) - 0.3)) / wide + 7.0 * atmHash(vec2(row, 4.7));
  x += 0.22 * sin(floor(x) * 2.7 + row);
  vec2 cell = vec2(floor(x), row);
  float side = min(fract(x), 1.0 - fract(x)) * wide;
  float foot = min(in01, 1.0 - in01) * tall;
  float hedge = max(1.0 - smoothstep(1.2, 1.2 + max(1.6, pixel), side),
    (1.0 - smoothstep(0.18, 0.18 + max(0.3, pixel), foot)) * min(1.0, 0.7 / max(pixel, 0.01)));
  return vec3(atmHash(cell + 0.37), atmHash(cell.yx + 9.1), hedge);
}
`;

/** After the range's own albedo is finished. */
export const FAR_FIELDS_COLOUR = /* glsl */ `
  if (uArtE1 > 0.0) {
    artLow = (1.0 - smoothstep(${MOOR_RANGE ? '17.0, 40.0' : '15.0, 33.0'}, p.y + (blot - 0.5) * 16.0)) * uArtE1;
    if (artLow > 0.002) {
      vec3 field = artFarField(p, footprint);
      vec3 crop = field.x < 0.46 ? vec3(0.088, 0.112, 0.036)
        : field.x < 0.66 ? vec3(0.150, 0.150, 0.056)
        : field.x < 0.86 ? vec3(0.190, 0.165, 0.074) : vec3(0.112, 0.098, 0.052);
      crop *= 0.84 + 0.32 * field.y + 0.12 * (blot - 0.5);
      crop = mix(crop, vec3(0.026, 0.038, 0.017), field.z * 0.8);
      float wood = smoothstep(0.60, 0.67, atmNoise(p.xz * 0.0135 + 17.0) + (blot - 0.5) * 0.12);
      crop = mix(crop, vec3(0.024, 0.036, 0.018), wood);
${SEASON_FAR}      albedo = mix(albedo, crop, artLow);
    }
  }
`;

/** Once the air in front is known: thinner over the fields. */
export const FAR_FIELDS_AIR = /* glsl */ `
  atmAerial *= 1.0 - 0.42 * artLow;
`;
/** What the valley haze and the mist are multiplied by. */
export const FAR_FIELDS_CLEAR = '(1.0 - 0.72 * artLow)';
