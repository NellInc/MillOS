import { artOn } from '../runtime/artSwitches';

/** ART endWater: `AIR` goes, and so do the `else` halves below, when endWater is on for good. */
const CHURNED = artOn('endWater');
const AIR = /* glsl */ `        // How much air the water still holds at a place below the fall, 0 to 1: whole at the
        // foot, then in rafts that drift off, thin out and leave the edges first.
        float millosWeirAir(vec2 world) {
          vec2 at = world - uWeirImpact.xy;
          float run = -at.y;
          if (run < -0.3 || run > uWeirImpact.w * 2.2) return 0.0;
          float t = uTime * (0.6 + uFlowSpeed);
          float off = at.x - max(run, 0.0) * smoothstep(0.6, uWeirImpact.w * 2.0, run) * 0.42;
          float width = uWeirImpact.z + max(run, 0.0) * 0.20;
          vec2 p = vec2(off, run - t * 0.85);
          float raft = millosWaterNoise(p * 0.62) * 0.6 + millosWaterNoise(p * 1.45 + 5.4) * 0.4;
          float gone = clamp(run / (uWeirImpact.w * 2.0), 0.0, 1.0);
          float side = 1.0 - smoothstep(width - 0.9, width + 0.3, abs(off) + (raft - 0.5) * 1.2);
          float roller = 1.0 - smoothstep(0.25, 1.5, run);
          float drift = smoothstep(0.30 + 0.34 * gone, 0.62 + 0.30 * gone, raft) * (1.0 - gone) * 0.85;
          return clamp(max(roller * 0.95, drift), 0.0, 1.0) * side * smoothstep(-0.3, 0.0, run);
        }
`;
/**
 * endWater: a churned white band stands right against the foot of the fall, and what leaves it
 * is drawn out into lines that turn away with the river. Patches used to lie about the pool
 * with clear water between them and the fall they came from.
 */
const CHURNED_AIR = /* glsl */ `        float millosWeirAir(vec2 world) {
          vec2 at = world - uWeirImpact.xy;
          float run = -at.y;
          float t = uTime * (0.6 + uFlowSpeed);
          float air = 0.0;
          if (run > -0.35 && run < 11.0) {
            // Out of the pool the water swings round to run with the river.
            float off = at.x - max(run, 0.0) * run * 0.055;
            float width = uWeirImpact.z + max(run, 0.0) * 0.12;
            vec2 p = vec2(off, run - t * 0.85);
            float raft = millosWaterNoise(p * 0.62) * 0.6 + millosWaterNoise(p * 1.45 + 5.4) * 0.4;
            float gone = clamp(run / 9.5, 0.0, 1.0);
            float side = 1.0 - smoothstep(width - 0.5, width + 0.4, abs(off) + (raft - 0.5) * 1.1);
            float boil = 1.0 - smoothstep(0.7, 2.3, run + (raft - 0.5) * 1.6);
            float string = millosWaterNoise(vec2(off * 2.6 + raft * 3.4, p.y * 0.62));
            float lines = smoothstep(0.52 + 0.20 * gone, 0.96, 1.0 - abs(2.0 * string - 1.0))
              * smoothstep(0.34, 0.66, millosWaterNoise(vec2(off * 1.7 + 4.0, p.y * 1.3)));
            air = max(boil, max(lines * 0.8, smoothstep(0.42, 0.74, raft) * 0.6) * (1.0 - gone)) * side;
          }
          // Farther down the last of it goes by in long broken threads.
          float down = at.x - 3.0;
          if (down > -3.0 && down < 30.0 && run > 1.0 && run < 15.0) {
            float weave = millosWaterNoise(vec2(world.x * 0.16 - t * 0.1, world.y * 0.3)) * 3.4;
            float thread = millosWaterNoise(vec2(world.x * 0.30 - t * 0.24, world.y * 1.5 + weave));
            float here = smoothstep(-3.0, 3.0, down) * (1.0 - smoothstep(7.0, 30.0, down))
              * smoothstep(2.0, 5.0, run) * (1.0 - smoothstep(8.0, 15.0, run));
            air = max(air, smoothstep(0.90, 0.99, 1.0 - abs(2.0 * thread - 1.0))
              * smoothstep(0.40, 0.62, millosWaterNoise(vec2(world.x * 0.42 - t * 0.35, world.y * 0.8 + 11.0))) * here * 0.30);
          }
          return clamp(air, 0.0, 1.0);
        }
`;

/** Foam is white in the shade of a wall too: tall lumps bright, the hollows between them grey-green. */
const CHURNED_LIGHT = /* glsl */ `          float heap = smoothstep(0.24, 0.72, top);
          lit = max(lit, mix(vec3(0.20, 0.29, 0.28), vec3(0.80, 0.86, 0.85), heap) * light * (0.80 + 0.35 * (relief - 0.5)));
`;

/** What little air is left lies on the water as a film one sees through, not as a white chip. */
const THIN_FOAM = `
          cover *= mix(0.30, 1.0, smoothstep(0.26, 0.62, strong));`;

/**
 * The foam below the weir as broken water with a top and holes (ART E5). It was one
 * pale film laid over the pool. The amount of air is worked out as before; this
 * gives it lumps that catch the sun, dark water between them, bubbles that thin out
 * as it runs off, and the green of water full of air underneath.
 *
 * Needs `millosWaterNoise`, `uTime`, `uFlowSpeed`, `uWeirImpact` and the light uniforms.
 */
export const WEIR_FROTH_GLSL = /* glsl */ `
        // How high the foam stands at p, 0 to 1. The first scale rolls over in the pool,
        // the finer ones ride on it and overtake it, so it never slides as one sheet.
        float millosFrothTop(vec2 p, float near, float t) {
          vec2 roll = p + 0.38 * vec2(millosWaterNoise(p * 1.1 + vec2(3.0, t * 0.35)),
            millosWaterNoise(p * 1.1 + vec2(17.0, -t * 0.30)));
          float lump = millosWaterNoise(roll * 1.9);
          float knob = millosWaterNoise(roll * 4.7 + vec2(0.0, t * 0.55) + 9.0);
          float bead = mix(0.5, millosWaterNoise(roll * 13.0 + vec2(5.0, t * 0.9)), near);
          return lump * 0.46 + knob * 0.34 + bead * 0.20;
        }
${CHURNED ? CHURNED_AIR : AIR}        // rgb: the foam's own light, a: how much of the water it covers.
        vec4 millosWeirFroth(vec2 world, float air, float footprint, float light, float sun) {
          if (air < 0.004) return vec4(0.0);
          vec2 at = world - uWeirImpact.xy;
          float run = max(-at.y, 0.0);
          float t = uTime * (0.6 + uFlowSpeed);
          // Downstream: straight off the foot, then round with the river.
          vec2 p = vec2(at.x - run * run * ${CHURNED ? '0.055' : '0.035'}, -at.y * 0.82 - t * 0.85);
          float near = 1.0 - smoothstep(0.02, 0.09, footprint);
          float top = millosFrothTop(p, near, t);
          float lee = millosFrothTop(p + vec2(uSunDirection.x, -uSunDirection.z * 0.82) * 0.11, near, t);
          float strong = clamp(air * 1.12, 0.0, 1.0);
          float level = mix(0.70, ${CHURNED ? '0.20' : '0.25'}, strong);
          float soft = 0.045 + min(footprint * 1.4, 0.25)${CHURNED ? ' + 0.16 * (1.0 - strong)' : ''};
          float cover = smoothstep(level - soft, level + soft, top);
          // It opens in bubbles where it is thin.
          float hole = millosWaterNoise(p * 9.5 + vec2(t * 0.4, 2.0));
          cover *= mix(1.0, smoothstep(0.24, 0.46, hole + (top - level) * 2.2), near * 0.9);${CHURNED ? THIN_FOAM : ''}
          float relief = clamp(0.5 + (top - lee) * 5.0, 0.0, 1.0);
          float thick = clamp((top - level) * 3.0, 0.0, 1.0);
          vec3 lit = vec3(0.60, 0.67, 0.66) * light * (0.46 + 0.30 * thick)
            + uSunColour * vec3(0.74, 0.75, 0.70) * (0.08 + 0.68 * relief) * sun;
${CHURNED ? CHURNED_LIGHT : ''}          // From afar it is a pale patch on the water, not a handful of white chips.
          float far = smoothstep(0.04, 0.22, footprint);
          return vec4(lit, mix(cover, ${CHURNED ? 'strong * (0.42 + 0.4 * smoothstep(0.7, 1.0, strong))' : 'strong * 0.42'}, far * 0.75) * smoothstep(0.0, 0.10, air) * 0.96);
        }`;
