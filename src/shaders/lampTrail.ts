/**
 * One way of drawing a lamp in water, for the canal, the lake and the ponds (endWater).
 *
 * A lamp stands in small ripples as a thin upright streak below itself, not as a cone: each
 * wavelet that happens to lean the right way shows it for a moment, so the streak is a stack of
 * short level dashes, close together at the true mirror point and scattered above and below it.
 * It was the lamp's smooth lobe about the reflected ray, which widens toward the eye and lay on
 * the pond as a cream cone.
 */
import { WATER_GLINT } from '../utils/waterAppearance';

type Lamp = readonly [number, number, number];

/** The three lit bollards on the canal's own stone: their panes, 1.12 m over the coping's 1.05. */
const WHARF_BOLLARDS: readonly Lamp[] = [
  [-151.12, 2.17, 4.8],
  [-151.12, 2.17, 26.6],
  [-139.0, 2.17, 17.6],
];
const besideCanal = ([x]: Lamp) => x < -100;
/** Lamps the canal can hold: both towpaths, the bridges and the wharf's own bollards. */
export const CANAL_LAMPS: readonly Lamp[] = [
  ...WATER_GLINT.lamps.filter(besideCanal),
  ...WHARF_BOLLARDS,
];
/** Lamps about the lake and the ponds. */
export const LAKE_LAMPS: readonly Lamp[] = WATER_GLINT.lamps.filter((lamp) => !besideCanal(lamp));

/**
 * `millosTrailRows` once a pixel: x moves the streak sideways, y opens the gaps. The rows are as
 * deep on the water as they must be to stay a few pixels high on the picture.
 * Working if a streak keeps one width from its lamp's foot to its end, and is never a solid shape.
 */
export const LAMP_TRAIL_GLSL = /* glsl */ `
float millosWaterNoise(vec2 p);
vec2 millosTrailRows(vec3 p) {
  float away = distance(p.xz, cameraPosition.xz);
  float level = clamp(log2(0.17 / max(fwidth(away), 1e-4)), -3.0, 2.4);
  float coarse = floor(level);
  vec2 lie = vec2((p.x - p.z) * 0.7 + uTime * 0.7, away);
  vec2 rows = lie * vec2(1.0, exp2(coarse));
  float gaps = mix(millosWaterNoise(rows), millosWaterNoise(rows * vec2(1.0, 2.0) + 5.3), level - coarse);
  // Each wavelet stands a little to one side of the last, and no two are of a length.
  float sway = millosWaterNoise(vec2(uTime * 0.45 + 3.0, rows.y * 1.3)) - 0.5
    + 0.7 * (millosWaterNoise(vec2(uTime * 0.21, rows.y * 0.31 + 7.0)) - 0.5);
  return vec2(sway, gaps);
}
float millosLampTrail(vec3 p, vec3 view, vec3 lamp, vec2 rows) {
  vec2 to = lamp.xz - p.xz;
  float flatView = max(length(view.xz), 1e-3);
  vec2 fore = -view.xz / flatView;
  float reach = dot(to, fore);
  if (reach < 0.05) return 0.0;
  float eye = distance(p.xz, cameraPosition.xz);
  float width = 0.045 + 0.0052 * eye + 0.004 * reach;
  float miss = (to.x * fore.y - to.y * fore.x) / width + rows.x * 1.9;
  // How far a wavelet has to lean here to show the lamp to this eye, in its usual lean.
  float lean = 0.5 * (atan(lamp.y - p.y, reach) - atan(view.y, flatView)) / 0.105;
  // Looked down on, the streak is short and its dashes close up.
  float steep = smoothstep(0.22, 0.60, view.y / flatView);
  float open = 0.13 + 0.24 * min(abs(lean), 1.7) + 0.10 * miss * miss - 0.32 * steep;
  // A dash has no edge of its own: it swells out of the dark and sinks back, and a faint
  // thread of light runs on between them.
  return exp(-miss * miss * 0.8 - lean * lean * 1.05) * (0.10 + 0.90 * smoothstep(open - 0.06, open + 0.38, rows.y));
}
`;

/** The sum of a list of lamps, faded where a wall or a wood would stand between. */
export const lampTrails = (lamps: readonly Lamp[], from: number, to: number) =>
  lamps
    .map((lamp) => {
      const [x, y, z] = lamp.map((v) => v.toFixed(2));
      return `
        + millosLampTrail(vWorldPosition, viewDirection, vec3(${x}, ${y}, ${z}), trailRows)
          * (1.0 - smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, distance(vec2(${x}, ${z}), vWorldPosition.xz)))`;
    })
    .join('');
