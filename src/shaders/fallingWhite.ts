/**
 * The canal's overflow as falling water (endWater): white strands that stretch as they gather
 * speed, dark wet stone in the gaps between them, and a ragged white roll at the foot. It was
 * one thin glassy curtain with a few threads in it.
 *
 * Runs inside the falling sheet's own branch: needs `across`, `drop`, `travel`, `airDetail`.
 * Working if the sheet has clear tears from halfway down and is all white at the foot.
 */
export const FALLING_WHITE_GLSL = /* glsl */ `{
              float speed = sqrt(drop + 0.02);
              float bend = millosWaterNoise(vec2(across * 1.3, 2.0)) * 2.2;
              float rope = millosWaterNoise(vec2(across * 2.3 + bend, speed * 2.6 - travel * 1.5));
              float cord = millosWaterNoise(vec2(across * 7.0 + bend * 2.0, speed * 5.0 - travel * 3.1 + 4.0));
              float hair = millosWaterNoise(vec2(across * 21.0, speed * 9.0 - travel * 5.3 + 8.0));
              float body = rope * 0.46 + cord * 0.34 + mix(0.5, hair, airDetail) * 0.20;
              float broken = smoothstep(0.54 - 0.32 * drop, 0.74 - 0.30 * drop, body);
              float roll = smoothstep(0.80, 0.97, drop + (cord - 0.5) * 0.22 + (rope - 0.5) * 0.16);
              float white = clamp(max(broken * smoothstep(0.0, 0.14, drop), roll), 0.0, 1.0);
              vec3 clear = mix(vec3(0.060, 0.105, 0.095), vec3(0.150, 0.215, 0.195), body);
              vec3 snow = vec3(0.66, 0.73, 0.72) * (0.72 + 0.42 * mix(0.5, hair, airDetail) * cord * 2.0);
              colour = mix(clear, snow, white);
              opticalFoam = max(white, 0.30 + 0.25 * body);
              // Where neither rope nor cord runs, the sheet has torn and the wall shows.
              float torn = (1.0 - smoothstep(0.20, 0.34, body + 0.10 * (1.0 - drop))) * smoothstep(0.30, 0.62, drop)
                * (1.0 - roll);
              filmCoverage *= 1.0 - 0.85 * torn;
              // Its two sides are ragged, more so the farther it has dropped.
              float hem = uWeirImpact.z - abs(across) - drop * 0.34 * millosWaterNoise(
                vec2(speed * 4.0 - travel * 2.0, across > 0.0 ? 3.0 : 13.0));
              filmCoverage *= smoothstep(0.0, 0.10, hem);
            }
            `;
