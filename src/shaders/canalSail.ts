/**
 * What a moving boat and a working lock do to the canal's water (ART E8): the bow
 * wave and its arms, the cross waves astern, the wash of the propeller, the boil
 * where a filling chamber takes the water in, and the two jets where it lets it
 * out. All of it is slope and froth on the water's own draw, in the boat's frame.
 *
 * `CANAL_SAIL` is written once a frame by `CanalLockWorks`; the water reads it.
 */
import { Vector2, Vector4 } from 'three';
import { CANAL_GATES, CANAL_LEVELS, CANAL_X } from '../constants/canalLockLayout';
import { CANAL_BOAT_BUILT } from '../constants/canalBoatShape';
import { CANAL_BERTH } from '../simulation/canalVoyage';

export const CANAL_SAIL = {
  /** The boat's middle x and z, then the sine and cosine of its heading (0 is bow to +z). */
  uBoat: { value: new Vector4(CANAL_BERTH.x, CANAL_BERTH.z, 0, 1) },
  /** Metres a second ahead, radians a second, the height of its water, the boat's rise. */
  uBoatWay: { value: new Vector4(0, 0, CANAL_LEVELS.low, 0) },
  /** How hard the lock is filling, and emptying, 0 to 1. */
  uSluice: { value: new Vector2(0, 0) },
};

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * Where the bow wave leaves her side, and how white it and her wash are. ART E8boat: a slim
 * boat at a walking pace lifts a smooth wave with little broken water; the broad one's
 * numbers go when E8boat is on for good.
 */
const SLIM = CANAL_BOAT_BUILT
  ? { stem: '0.20', curl: '0.30', wash: '0.42', soft: '0.17' }
  : { stem: '0.42', curl: '0.85', wash: '0.80', soft: '0.05' };

/**
 * `millosSail(world, footprint)`: x and y the slope to add, world x and z; z the
 * froth, 0 to 1. Needs `millosWaterNoise`, `uTime`, and the mirror's `uBoat`, `uBoatWay`.
 */
export const CANAL_SAIL_GLSL = /* glsl */ `
        uniform vec2 uSluice;
        // Broken water: ragged white patches that close up to a sheet where it is
        // strong and thin out to torn threads where it dies away.
        float millosSailFroth(vec2 p, float strong, float footprint) {
          p += 0.45 * vec2(millosWaterNoise(p * 1.3 + 11.0), millosWaterNoise(p * 1.3 + 23.0));
          float near = 1.0 - smoothstep(0.03, 0.13, footprint);
          float thin = millosWaterNoise(p * 2.3 + 5.0);
          float bead = mix(0.5, millosWaterNoise(p * 8.7 + 31.0), near);
          float n = millosWaterNoise(p) * 0.36 + thin * 0.26 + millosWaterNoise(p * 5.3 + 9.0) * 0.22
            + bead * 0.16;
          float level = mix(0.72, 0.31, smoothstep(0.0, 0.95, strong));
          float soft = ${SLIM.soft} + min(footprint, 0.3);
          float patches = smoothstep(level - soft, level + soft, n);
          // Holes open in it, more of them as it thins out, and its top is not flat.
          float lace = smoothstep(0.30, 0.52, bead + (n - level) * 1.7 + 0.16 * strong);
          float lumps = 0.50 + 0.62 * mix(n, millosWaterNoise(p * 3.9 - 17.0), 0.6);
          float thread = (1.0 - smoothstep(0.02, 0.09, abs(thin - 0.5)))
            * (1.0 - smoothstep(0.05, 0.2, footprint));
          return smoothstep(0.03, 0.35, strong)
            * clamp(patches * mix(1.0, lace, 0.8 * near) * lumps + thread * 0.20 * n, 0.0, 1.0);
        }
        vec3 millosSail(vec3 world, float footprint) {
          vec3 sail = vec3(0.0);
          float fine = 1.0 - smoothstep(0.10, 0.34, footprint);
          vec2 d = world.xz - uBoat.xy;
          float under = abs(uBoatWay.x) + abs(uBoatWay.y) * 4.0;
          if (under > 0.02 && abs(world.y - uBoatWay.z) < 0.12 && dot(d, d) < 1300.0) {
            float ahead = uBoatWay.x < 0.0 ? -1.0 : 1.0;
            // The boat's frame: x across, y toward where it is going.
            float lz = d.x * uBoat.z + d.y * uBoat.w;
            vec2 q = vec2(d.x * uBoat.w - d.y * uBoat.z, lz * ahead);
            float beam = q.x < 0.0 ? -1.0 : 1.0;
            float wide = abs(q.x);
            float power = clamp(uBoatWay.x * uBoatWay.x * 0.64, 0.0, 1.15);
            float behind = 6.35 - q.y;
            vec2 g = vec2(0.0);
            if (behind > -0.5) {
              // Two arms spread from the stem, each a few crests deep.
              float off = wide - ${SLIM.stem} - behind * 0.36;
              float arm = exp(-off * off * 1.25) * exp(-behind * 0.05)
                * smoothstep(-0.5, 0.9, behind)
                * (0.35 + 0.95 * millosWaterNoise(vec2(wide * 0.8, behind * 1.1 - uTime * 0.4)));
              float crest = off * 5.4 + 0.5 * sin(behind * 1.15);
              g -= vec2(beam, 0.36) * sin(crest) * arm * power * 0.12;
              // Only the first crest curls over, close to the stem, and it does so in tufts.
              float curl = arm * power * smoothstep(0.15, 1.0, cos(crest))
                * exp(-off * off * 3.0) * (1.0 - smoothstep(0.4, 4.6, behind));
              sail.z += millosSailFroth(vec2(off * 4.6 + beam * 7.0, behind * 2.1 - uTime * 1.3),
                curl * 0.95, footprint) * ${SLIM.curl};
              // Cross waves run after the stern, between the arms.
              float astern = behind - 12.4;
              if (astern > 0.0) {
                float between = 1.0 - smoothstep(0.55, 1.0, wide / (1.1 + behind * 0.33));
                g.y += sin(astern * 5.6 + wide * 0.35) * between * power * 0.075
                  * exp(-astern * 0.085) * smoothstep(0.0, 1.2, astern);
              }
            }
            // The propeller's wash, always at the stern, thrown over by the rudder.
            float push = min(1.0, max(power, abs(uBoatWay.y) * 5.0));
            float wash = -5.9 - lz;
            if (wash > 0.0 && wash < 13.0) {
              float swing = clamp(uBoatWay.y * 7.0, -1.0, 1.0) * wash * 0.22;
              float lane = d.x * uBoat.w - d.y * uBoat.z - swing;
              float reach = 0.42 + wash * 0.085;
              float strip = exp(-lane * lane / (reach * reach)) * exp(-wash * 0.23)
                * smoothstep(0.0, 0.5, wash) * push;
              vec2 churn = vec2(lane * 2.6, wash * 1.5 - uTime * 0.9);
              float froth = millosWaterNoise(churn * 2.7 + vec2(4.0, uTime * 0.7));
              sail.z += millosSailFroth(churn, strip, footprint) * ${SLIM.wash};
              g += (vec2(millosWaterNoise(churn * 1.4 + 9.0), froth) - 0.5) * strip * 0.34;
            }
            g *= fine;
            sail.xy = vec2(g.x * uBoat.w + g.y * ahead * uBoat.z,
              -g.x * uBoat.z + g.y * ahead * uBoat.w);
          }
          // Filling: the water comes up under the upper gates in a slow boil.
          if (uSluice.x > 0.002 && world.z > ${f(CANAL_GATES.heels[0] + 1)}
              && world.z < ${f(CANAL_GATES.heels[1] + 0.8)}) {
            vec2 b = world.xz - vec2(${f(CANAL_X)}, ${f(CANAL_GATES.heels[1] - 1.7)});
            float reach = exp(-dot(b * vec2(0.50, 0.36), b * vec2(0.50, 0.36))) * uSluice.x;
            float r = length(b);
            vec2 churn = world.xz * 1.5 + vec2(0.0, uTime * 1.5);
            float froth = millosWaterNoise(churn * 2.6 - vec2(uTime * 0.8, 0.0));
            // It wells up and spreads: two turns of the same swelling, one always hidden.
            float swell = fract(uTime * 0.42);
            float again = fract(swell + 0.5);
            sail.z += mix(millosSailFroth(b * (2.5 - swell), reach, footprint),
              millosSailFroth(b * (2.5 - again) + 9.0, reach, footprint), abs(swell * 2.0 - 1.0));
            sail.xy += (b / max(r, 0.2)) * sin(r * 4.2 - uTime * 5.0) * reach * 0.16 * fine
              + (vec2(froth, millosWaterNoise(churn + 6.0)) - 0.5) * reach * 0.42 * fine;
          }
          // Emptying: two jets from the lower paddles, joining as they go north.
          if (uSluice.y > 0.002 && world.z < ${f(CANAL_GATES.heels[0] + 0.8)}
              && world.z > ${f(CANAL_GATES.heels[0] - 17)}) {
            float run = ${f(CANAL_GATES.heels[0])} - world.z;
            float across = abs(world.x - (${f(CANAL_X)}));
            float wide = 0.34 + max(run, 0.0) * 0.17;
            float lane = (across - 1.12) / wide;
            float jet = exp(-lane * lane) * exp(-max(run, 0.0) * 0.14) * uSluice.y;
            vec2 churn = vec2(world.x * 2.7, world.z * 1.3 + uTime * 2.6);
            float froth = millosWaterNoise(churn * 2.3 + vec2(3.0, uTime * 1.3));
            sail.z += millosSailFroth(churn, jet, footprint);
            sail.xy += (vec2(millosWaterNoise(churn + 5.0), froth) - 0.5) * jet * 0.5 * fine;
          }
          sail.z = clamp(sail.z, 0.0, 1.0);
          return sail;
        }`;
