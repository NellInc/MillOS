/**
 * THE FLATS' WINDOWS, LIVED BEHIND (endStreet).
 *
 * The delivered picture has near-white frames, and the facade's lift took them past the
 * white of paper, so in the shade they glared like lamps. And every pane had one grey room
 * and one curtain. This text goes after the facade's own bay rhythm in the same shader: it
 * brings the bright stone and frames down to painted timber in the light they stand in,
 * hangs a blind, a pair of curtains, a net or nothing in each window, sets a plant or a lamp
 * on some sills, and lets the glass take the sky and the line of trees across the way.
 * No map, no draw, one program as before.
 */
import { artOn } from '../../runtime/artSwitches';

export const FLATS_LIVED = artOn('endStreet');

/** Goes before the shader. three fills this one in for every program that names it. */
export const FLATS_HEAD = FLATS_LIVED ? 'uniform mat3 normalMatrix;\n' : '';

/** What `applyApartmentWindows` leaves in scope: pane, storey, column, sideFacade, apartmentGlass, apartmentGlassMask. */
export const FLATS_WINDOWS = /* glsl */ `
       {
         // Frames, sills and pale stone: nothing here is whiter than old paint.
         float flatsTop = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
         float flatsCalm = (0.30 + 0.24 * (1.0 - exp(-max(0.0, flatsTop - 0.30) * 1.4))) / max(flatsTop, 0.001);
         diffuseColor.rgb *= mix(1.0, min(1.0, flatsCalm), 1.0 - apartmentGlassMask);

         vec3 flatsHome = vec3(column + 11.0 * sideFacade, storey,
           step(0.0, mix(vOfficePosition.z, vOfficePosition.x, sideFacade)));
         float flatsA = fract(sin(dot(flatsHome, vec3(127.1, 311.7, 74.7))) * 43758.5453);
         float flatsB = fract(flatsA * 57.31 + 0.137 * storey);
         float flatsC = fract(flatsA * 173.7 + 0.291 * column);
         vec2 q = pane;
         float soft = max(0.012, 1.5 * max(abs(dFdx(q.x)) + abs(dFdy(q.x)), abs(dFdx(q.y)) + abs(dFdy(q.y))));
         // The cloth of each home: linen, clay, sage, mustard, slate blue.
         vec3 cloth = vec3(0.56, 0.50, 0.39);
         cloth = mix(cloth, vec3(0.42, 0.17, 0.11), step(0.36, flatsB));
         cloth = mix(cloth, vec3(0.22, 0.30, 0.20), step(0.52, flatsB));
         cloth = mix(cloth, vec3(0.50, 0.33, 0.10), step(0.68, flatsB));
         cloth = mix(cloth, vec3(0.14, 0.21, 0.30), step(0.82, flatsB));
         float folds = 0.80 + 0.20 * sin(q.x * 58.0 + 1.2 * sin(q.y * 4.0 + flatsC * 6.0))
           * (1.0 - smoothstep(0.03, 0.08, soft));
         float cover = 0.0;
         // Two curtains, never drawn alike; one in three pulled half across.
         float left = 0.10 + 0.16 * flatsC + 0.34 * step(0.72, flatsC);
         float right = 0.10 + 0.14 * fract(flatsC * 7.3) + 0.30 * step(0.80, fract(flatsC * 7.3));
         float hung = max(1.0 - smoothstep(left - soft, left + soft, q.x + 0.02 * sin(q.y * 5.0)),
           smoothstep(1.0 - right - soft, 1.0 - right + soft, q.x));
         float curtains = step(0.22, flatsA) * (1.0 - step(0.66, flatsA));
         cover = max(cover, hung * curtains);
         // A roller blind, let down as far as each likes it.
         float blindEnd = 0.16 + 0.50 * flatsC;
         float blind = (1.0 - step(0.22, flatsA)) * (1.0 - smoothstep(blindEnd - soft, blindEnd + soft, q.y));
         cover = max(cover, blind);
         vec3 dressed = mix(cloth * folds, mix(cloth, vec3(0.62, 0.58, 0.47), 0.75)
           * (1.0 - 0.35 * smoothstep(blindEnd - 0.05, blindEnd - 0.02, q.y)), blind);
         // A net over the lower half.
         float net = step(0.66, flatsA) * (1.0 - step(0.82, flatsA)) * smoothstep(0.46 - soft, 0.46 + soft, q.y);
         dressed = mix(dressed, vec3(0.60, 0.60, 0.56) * (0.88 + 0.12 * folds), net);
         cover = max(cover, net * 0.72);
         // On the sill of a bare or curtained window: a plant, or a lamp with a shade.
         float bare = 1.0 - max(blind, net);
         float sillX = 0.32 + 0.36 * flatsC;
         vec2 leaf = (q - vec2(sillX, 0.72)) * vec2(1.0, 1.15);
         float ragged = 0.115 + 0.035 * sin(atan(leaf.y, leaf.x) * 7.0 + flatsB * 20.0);
         float plant = step(0.58, flatsB) * bare
           * (1.0 - smoothstep(ragged - soft, ragged + soft, length(leaf)));
         float pot = step(0.58, flatsB) * bare * (1.0 - smoothstep(0.055 - soft, 0.055 + soft, abs(q.x - sillX)))
           * smoothstep(0.82 - soft, 0.82 + soft, q.y);
         float shadeWide = 0.05 + 0.32 * max(0.0, q.y - 0.52);
         float lampShade = step(0.30, flatsB) * (1.0 - step(0.58, flatsB)) * bare
           * (1.0 - smoothstep(shadeWide - soft, shadeWide + soft, abs(q.x - sillX)))
           * smoothstep(0.52 - soft, 0.52 + soft, q.y) * (1.0 - smoothstep(0.70 - soft, 0.70 + soft, q.y));

         float glass = apartmentGlassMask;
         float entrance = (1.0 - step(1.0, storey)) * sideFacade * (1.0 - step(0.22, abs(horizontal)));
         float hangs = glass * (1.0 - entrance) * step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
         float flatsDay = 1.0 - clamp(villageNight, 0.0, 1.0);
         // By day the room behind is a dim brown, a little lighter by the far wall.
         vec3 dimRoom = vec3(0.075, 0.066, 0.056) * (0.7 + 0.7 * q.y);
         diffuseColor.rgb = mix(diffuseColor.rgb, mix(dimRoom, diffuseColor.rgb, 0.30), glass * flatsDay);
         diffuseColor.rgb = mix(diffuseColor.rgb, dressed * 0.62, cover * hangs);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.13, 0.07), pot * hangs);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.15, 0.05), plant * hangs);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.46, 0.31), lampShade * hangs);

         // What stands across the way, as the pane sees it.
         // The panes in the delivered mesh are lumpy: the wall's own plane gives a clean picture.
         vec3 flatsPlane = normalize(normalMatrix * mix(vec3(0.0, 0.0, sign(vOfficePosition.z)), vec3(sign(vOfficePosition.x), 0.0, 0.0), sideFacade));
         vec3 flatsRay = inverseTransformDirection(reflect(-normalize(vViewPosition), flatsPlane), viewMatrix);
         float turn = atan(flatsRay.z, flatsRay.x);
         float trees = 0.055 + 0.035 * sin(turn * 11.0 + 0.7) + 0.022 * sin(turn * 29.0) + 0.012 * sin(turn * 71.0);
         float open = smoothstep(trees - 0.012, trees + 0.02, flatsRay.y);
         vec3 across = mix(vec3(0.055, 0.075, 0.040), mix(vec3(0.50, 0.58, 0.62), apartmentSky, smoothstep(0.05, 0.6, flatsRay.y)), open);
         float flatsFacing = clamp(abs(dot(normalize(vViewPosition), flatsPlane)), 0.0, 1.0);
         float takes = 0.20 + 0.62 * pow(1.0 - flatsFacing, 2.2);
         // A reflection is not lit by the sun on the pane: it is as bright in the shade as out of it.
         diffuseColor.rgb *= 1.0 - takes * glass * flatsDay;
         totalEmissiveRadiance += across * 0.5 * takes * glass * flatsDay;

         // After dark cloth takes its share of the room's light and gives it its own colour.
         vec3 through = mix(vec3(1.0), 0.35 + 1.1 * dressed, cover);
         totalEmissiveRadiance *= mix(vec3(1.0), through, hangs * (1.0 - flatsDay));
         totalEmissiveRadiance *= 1.0 - 0.8 * max(plant, pot) * hangs * (1.0 - flatsDay);
         totalEmissiveRadiance += villageGlow * 1.5 * lampShade * hangs * villageNight * occupiedFloor;
       }`;
