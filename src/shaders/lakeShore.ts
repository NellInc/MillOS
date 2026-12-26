/**
 * The far shore in the lake (ART E5): what a ray that leaves the water meets on
 * its way up. The windmill with its sails turning, the barn, the farmhouse, the
 * silos and the hall behind them, the trees and the low bank, each as the plain
 * shape it has at that distance, in the light of the hour. Nothing is drawn
 * twice: it is worked out in the lake's own draw, once for each point of water.
 *
 * The numbers are the standing places and sizes of the real things in metres.
 * `lakeShore.test.ts` holds them against the scene's own layout.
 */
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';
import { visualTerm } from '../runtime/visualTerms';

/** x, z, half the crown's width, foot and top of the crown, as the trees are drawn. */
export const LAKE_SHORE_TREES = {
  /** ART E2: the round trees go when E2 is on for good. */
  round: [
    [67, 111, 2.7, 2.5, 7.4],
    [88, 180.5, 3.7, 3.4, 10.4],
    [98.6, 171, 3.6, 3, 9],
    [171, 136, 3.7, 3.2, 9.6],
    [169.4, 110, 3.7, 3.2, 9.6],
    [86.5, 99.5, 2.6, 2.5, 7.3],
    [98, 153, 4, 3.6, 11],
    [100, 145, 2.6, 2.4, 7.2],
    [95, 126, 3.5, 3.4, 10.3],
    [133.3, 141, 3.1, 2.9, 8.8],
    [123, 101, 3.9, 2.4, 8.4],
  ],
  branching: [
    [67, 111, 2.4, 2.5, 7.4],
    [88, 180.5, 2.8, 2.6, 8.2],
    [98.6, 171, 2.8, 1.5, 4.4],
    [171, 136, 2.5, 2.2, 6.9],
    [169.4, 110, 3.1, 1.6, 4.7],
    [86.5, 99.5, 1.7, 1.7, 5],
    [98, 153, 2.4, 2.4, 7.1],
    [100, 145, 1.8, 1.7, 5],
    [95, 126, 3.4, 1.6, 7.7],
    [133.3, 141, 2.2, 2.7, 7.6],
    [123, 101, 2.9, 1.5, 7.2],
  ],
} as const;

const ELEVATOR = SITE_LAYOUT.bulkStorage.elevator.position;
export const LAKE_SHORE_THINGS = {
  /** Middle, then half the long side that faces the lake, eaves and ridge. */
  barn: { at: [75, 120], half: 5.3, eaves: 4.2, ridge: 8.3, deep: 4.6 },
  /** Its gable faces the lake. */
  farmhouse: { at: [85, 108], half: 3.7, eaves: 2.6, ridge: 6.1 },
  /** The sails turn in the plane `sailX`, behind the tower as the lake sees it. */
  windmill: {
    at: [60, 135],
    foot: 2.75,
    neck: 2.05,
    neckY: 6.2,
    top: 8.4,
    sailX: 57,
    hubY: 6.7,
    reach: 6.2,
  },
  hall: { half: [40, 50], walls: 22, clock: { at: [4, 50], half: 5, top: 43 } },
  /** The grain elevator's lattice and green head, and the gallery from it over the silos (endWater). */
  elevator: { at: [ELEVATOR[0], ELEVATOR[2]], half: 3.3, floor: 43, top: 50, gallery: 36.4 },
  silos: { x: 65, z: [7, 20, 33, 46, 59], radius: 6, walls: 33.5, top: 35.2, band: 28.7 },
  trees: artOn('E2') ? LAKE_SHORE_TREES.branching : LAKE_SHORE_TREES.round,
} as const;

/**
 * endWater: the shape is read along a calmer ray and wavers sideways a little at each line of
 * ripples, so the mill stands whole in the water and no wall in it has a ruled edge.
 * ART endWater: always, when it is on for good.
 */
const WHOLE = artOn('endWater');
/** How much of the ripples the ray that finds the shore keeps, and its least blur. */
export const LAKE_SHORE_RAY = WHOLE
  ? { ripple: 0.17, soft: 0.0036 }
  : { ripple: 0.62, soft: 0.0035 };

/** How strongly the shore stands in the lake; 0 takes it out between two held frames. */
export const LAKE_SHORE_STRENGTH = visualTerm('artE5shore');
/** The turn of the windmill's sails, written by the windmill itself. */
export const WINDMILL_TURN = { value: 0 };

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const v2 = (p: readonly number[]) => `vec2(${f(p[0])}, ${f(p[1])})`;
const { barn, elevator, farmhouse, windmill, hall, silos, trees } = LAKE_SHORE_THINGS;

/**
 * `millosLakeShore(from, bounce, spread, illumination)`: the colour of the shore
 * a reflected ray meets, premultiplied, and how much of the sky it hides.
 * Needs `millosWaterNoise` and the water's light uniforms.
 */
export const LAKE_SHORE_GLSL = /* glsl */ `
        uniform float uShoreMirror;
        uniform float uShoreTurn;
        float shoreEdge(float inside, float soft) { return smoothstep(-soft, soft, inside); }
        void shorePut(inout vec4 seen, vec3 colour, float cover) {
          seen = vec4(mix(seen.rgb, colour, cover), mix(seen.a, 1.0, cover));
        }
        // Lit matter: the sky's fill, and the sun on the side that faces it.
        vec3 shoreLit(vec3 matter, vec3 n, float light) {
          return matter * (light * (0.40 + 0.16 * n.y)
            + uSunColour * 0.92 * max(dot(n, uSunDirection) * 0.86 + 0.14, 0.0));
        }
        // x: metres on to the middle of a thing, y: metres right of it, z: height there.
        vec3 shoreAim(vec2 at, vec3 from, vec2 h, float climb, float nearer) {
          vec2 p = from.xz - at;
          float on = -dot(p, h) - nearer;
          return vec3(on, dot(p, vec2(-h.y, h.x)), from.y + on * climb);
        }
        void shoreTree(inout vec4 seen, vec2 at, vec3 crown, vec3 from, vec2 h, float climb,
            float spread, float leafy, float light) {
          vec3 q = shoreAim(at, from, h, climb, 0.0);
          if (q.x < 1.0 || abs(q.y) > crown.x * 1.5 || q.z > crown.z * 1.15) return;
          float soft = 0.10 + q.x * spread;
          float half_ = (crown.z - crown.y) * 0.5;
          vec2 r = vec2(q.y / crown.x, (q.z - crown.y - half_) / half_);
          float lumps = millosWaterNoise(vec2(q.y, q.z) * 0.95 + at) - 0.5;
          float twigs = millosWaterNoise(vec2(q.y, q.z) * 2.6 - at) - 0.5;
          float inside = (1.0 - length(r) + lumps * 0.43 + twigs * 0.34 + (leafy - 0.5) * 0.14) * crown.x;
          shorePut(seen, shoreLit(vec3(0.075, 0.055, 0.038), vec3(-h.x, 0.0, -h.y), light),
            shoreEdge(0.26 - abs(q.y), soft) * step(q.z, crown.y + 1.0));
          vec3 n = normalize(vec3(-h.y * r.x - h.x * 0.55, r.y + 0.25 + lumps, h.x * r.x - h.y * 0.55));
          vec3 leaf = mix(vec3(0.036, 0.066, 0.016), vec3(0.092, 0.142, 0.034), leafy * 0.6 + lumps * 0.5 + 0.2);
          shorePut(seen, shoreLit(leaf, n, light), shoreEdge(inside, soft));
        }
        vec4 millosLakeShore(vec3 from, vec3 bounce, float spread, float light) {
          vec4 seen = vec4(0.0);
          float run = max(length(bounce.xz), 1e-4);
          vec2 h = bounce.xz / run;
          ${
            WHOLE
              ? `// Each line of ripples draws the picture a little to one side.
          float reachOut = length(from.xz - cameraPosition.xz);
          float line = millosWaterNoise(vec2(reachOut * 1.9, dot(from.xz, vec2(-h.y, h.x)) * 0.22)) - 0.5;
          float fineLine = millosWaterNoise(vec2(reachOut * 5.3 + 7.0, dot(from.xz, vec2(-h.y, h.x)) * 0.5)) - 0.5;
          float resolved = 1.0 - smoothstep(0.05, 0.3, fwidth(reachOut));
          h = normalize(h + vec2(-h.y, h.x) * (line * 0.016 + fineLine * 0.006 * resolved));`
              : ''
          }
          float climb = max(bounce.y, 0.0) / run;
          if (climb > 1.4) return seen;
          float leafy = millosWaterNoise(vec2(atan(h.y, h.x) * 46.0, climb * 70.0) + from.xz * 0.02);
          vec3 back = vec3(-h.x, 0.0, -h.y);
          // The country behind: a far ridge in the haze, then hedges and copses.
          float bearing = millosWaterNoise(h * 3.1 + 5.0);
          float copse = millosWaterNoise(h * 13.0 + 2.0);
          float air = 0.004 + spread;
          vec3 wood = shoreLit(vec3(0.062, 0.104, 0.030), normalize(back + vec3(0.0, 0.8, 0.0)), light);
          shorePut(seen, mix(wood, uSkyHorizon, 0.52), shoreEdge(0.030 + 0.045 * bearing - climb, air));
          shorePut(seen, mix(wood * (0.75 + 0.5 * leafy), uSkyHorizon, 0.16),
            shoreEdge(0.012 + 0.062 * copse * bearing + 0.012 * leafy - climb, air));
          float lamps = clamp(uMillLampLevel, 0.0, 1.0);
          // The hall: brick between tall glass, three gables to the south, and the clock.
          {
            vec3 q = shoreAim(vec2(0.0), from, h, climb, 44.0);
            vec2 size = ${v2(hall.half)};
            float wide = abs(h.y) * size.x + abs(h.x) * size.y;
            if (q.x > 1.0 && abs(q.y) < wide + 1.0 && q.z < 34.0) {
              float soft = 0.12 + q.x * spread;
              vec2 way = vec2(h.x < 0.0 ? -1.0 : 1.0, h.y < 0.0 ? -1.0 : 1.0);
              float corner = way.x * size.x * h.y - way.y * size.y * h.x;
              float east = step(0.0, (q.y - corner) * way.y * h.x);
              // Metres along the wall that is seen, from its middle.
              float along = east > 0.5
                ? (q.y - corner) / max(abs(h.x), 0.05) - size.y
                : (q.y - corner) / max(abs(h.y), 0.05) + size.x;
              vec3 n = east > 0.5 ? vec3(-way.x, 0.0, 0.0) : vec3(0.0, 0.0, -way.y);
              // One great glazed arch to each gable, with an iron frame in it.
              float bay = abs(mod(along + 40.0, 26.7) - 13.35);
              float gable = east > 0.5 ? 0.0 : 6.0 * ${WHOLE ? 'max(1.0 - bay / 9.0, 0.0)' : '(1.0 - bay / 13.35)'};
              float pane = shoreEdge(11.6 - bay, soft) * shoreEdge(q.z - 1.6, soft)
                * shoreEdge(${WHOLE ? '20.6 - bay * bay * 0.040' : '20.0 - bay * bay * 0.055'} - q.z, soft);
              float bar = shoreEdge(0.35 - abs(bay - 5.2), soft) + shoreEdge(0.35 - abs(q.z - 12.0), soft);
              ${
                WHOLE
                  ? `// Pale stone round each arch, green iron in the glass and along the eaves.
              float arch = 20.6 - bay * bay * 0.040 - q.z;
              float ring = shoreEdge(0.75 - abs(arch + 0.5), soft) * shoreEdge(12.6 - bay, soft);
              float eaves = shoreEdge(0.8 - abs(q.z - ${f(hall.walls - 0.6)} - gable), soft);
              pane *= 1.0 - 0.75 * min(bar, 1.0);
              vec3 brick = shoreLit(vec3(0.235, 0.098, 0.056), n, light);
              brick = mix(brick, shoreLit(vec3(0.44, 0.35, 0.25), n, light), ring * 0.8);
              brick = mix(brick, shoreLit(vec3(0.055, 0.135, 0.120), n, light), max(eaves, pane < 0.9 ? min(bar, 1.0) * step(0.2, pane) : 0.0));
              vec3 glass = mix(vec3(0.05, 0.075, 0.085) * light, uSkyHorizon, 0.52)`
                  : `pane *= 1.0 - 0.55 * min(bar, 1.0);
              vec3 brick = shoreLit(vec3(0.215, 0.092, 0.052), n, light);
              vec3 glass = mix(vec3(0.05, 0.062, 0.066) * light, uSkyHorizon, 0.22)`
              }
                + vec3(1.0, 0.62, 0.28) * lamps
                  * (0.06 + 0.40 * smoothstep(0.25, 0.85, millosWaterNoise(vec2(along, q.z) * 0.55)));
              shorePut(seen, mix(brick, glass, pane * 0.85),
                shoreEdge(wide - abs(q.y), soft) * shoreEdge(${f(hall.walls)} + gable - q.z, soft));
            }
            vec3 c = shoreAim(${v2(hall.clock.at)}, from, h, climb, 4.0);
            float soft = 0.12 + c.x * spread;
            float slate = shoreEdge(c.z - 31.5, soft);
            float cap = min(${f(hall.clock.half + 0.6)} - max(c.z - 32.0, 0.0) * 0.72, max(1.7 - max(c.z - 40.0, 0.0) * 0.6, 0.0) * step(c.z, 42.8));
            float tower = c.x > 1.0 ? shoreEdge(max(cap, ${f(hall.clock.half + 0.6)} - max(c.z - 32.0, 0.0) * 0.72) - abs(c.y), soft) : 0.0;
            shorePut(seen, shoreLit(mix(vec3(0.225, 0.09, 0.052), vec3(0.075, 0.098, 0.105), slate), back, light), tower);
            float face = shoreEdge(1.7 - length(vec2(c.y + 1.2, c.z - 27.0)), soft) * tower;
            shorePut(seen, vec3(0.62, 0.58, 0.46) * (light * 0.6 + lamps * 0.7), face);
          }
${
  WHOLE
    ? `          // In one plane over the silos: the gallery on their roofs, and the elevator it climbs to.
          if (h.x < -0.05) {
            float t = (${f(elevator.at[0])} - from.x) / h.x;
            vec2 s = vec2(from.z + h.y * t, from.y + climb * t);
            float soft = 0.10 + t * spread;
            float slope = clamp((${f(silos.z[0])} - s.x) / ${f(silos.z[0] - elevator.at[1])}, 0.0, 1.0);
            float over = shoreEdge(0.85 - abs(s.y - mix(${f(elevator.gallery)}, ${f(elevator.floor)}, slope)), soft)
              * shoreEdge(s.x - ${f(elevator.at[1])}, soft) * shoreEdge(${f(silos.z[silos.z.length - 1])} - s.x, soft);
            vec3 steel = shoreLit(vec3(0.25, 0.29, 0.30), back, light);
            shorePut(seen, steel, over);
            float side = abs(s.x - ${f(elevator.at[1])});
            float brace = abs(fract(s.y / 6.0) * 2.0 - 1.0) * ${f(elevator.half)};
            float lattice = max(shoreEdge(0.35 - abs(side - ${f(elevator.half)}), soft),
              max(shoreEdge(0.9 - abs(side - 1.2), soft) * 0.8, shoreEdge(0.3 - abs(side - brace), soft)));
            shorePut(seen, steel, lattice * shoreEdge(${f(elevator.half + 0.4)} - side, soft) * shoreEdge(${f(elevator.floor)} - s.y, soft));
            shorePut(seen, shoreLit(vec3(0.045, 0.17, 0.145), back, light),
              shoreEdge(${f(elevator.half + 1.2)} - side, soft) * shoreEdge(s.y - ${f(elevator.floor)}, soft) * shoreEdge(${f(elevator.top)} - s.y, soft));
          }
`
    : ''
}          // The silos, far to near.
          for (int i = 0; i < ${silos.z.length}; i++) {
            float z = ${f(silos.z[0])} + ${f(silos.z[1] - silos.z[0])} * float(i);
            vec3 q = shoreAim(vec2(${f(silos.x)}, z), from, h, climb, 3.0);
            float side = q.y / ${f(silos.radius)};
            if (q.x < 1.0 || abs(side) > 1.1) continue;
            float soft = 0.10 + q.x * spread;
            float top = ${f(silos.walls)} + ${f(silos.top - silos.walls)} * max(0.0, 1.0 - abs(side));
            vec3 n = normalize(vec3(-h.y * side, 0.0, h.x * side) + back * sqrt(max(0.0, 1.0 - side * side)));
            float band = min(shoreEdge(q.z - ${f(silos.band)}, soft) * step(q.z, ${f(silos.walls)})
              + shoreEdge(0.5 - abs(q.z - 6.3), soft), 1.0);
            // Bright tin: a streak of sky down each, dark where it turns away, a hoop every seven metres.
            float turn = side * side;
            vec3 tin = vec3(${WHOLE ? '0.44, 0.48, 0.52' : '0.60, 0.64, 0.68'}) * (1.0 - 0.66 * turn * turn + 0.22 * exp(-9.0 * (side + 0.3) * (side + 0.3)))
              * (1.0 - 0.34 * shoreEdge(0.32 - abs(mod(q.z, 7.0) - 3.5), soft));
            shorePut(seen, shoreLit(mix(tin, vec3(0.030, 0.115, 0.075), band), n, light),
              shoreEdge((1.0 - abs(side)) * ${f(silos.radius)}, soft) * shoreEdge(top - q.z, soft));
          }
          ${trees
            .slice(0, 6)
            .map(
              ([x, z, r, low, top]) =>
                `shoreTree(seen, vec2(${f(x)}, ${f(z)}), vec3(${f(r)}, ${f(low)}, ${f(top)}), from, h, climb, spread, leafy, light);`
            )
            .join('\n          ')}
          // The windmill: four sails in their own plane, the tower and its cap before them.
          {
            vec3 q = shoreAim(${v2(windmill.at)}, from, h, climb, 2.0);
            float soft = 0.05 + q.x * spread;
            if (q.x > 1.0 && abs(q.y) < 9.0 && q.z < 14.5) {
              if (h.x < -0.05) {
                float t = (${f(windmill.sailX)} - from.x) / h.x;
                vec2 s = vec2(from.y + climb * t - ${f(windmill.hubY)},
                  from.z + h.y * t - ${f(windmill.at[1])});
                float cs = cos(uShoreTurn), sn = sin(uShoreTurn);
                vec2 a = vec2(s.x * cs - s.y * sn, s.x * sn + s.y * cs);
                a = abs(a.x) > abs(a.y) ? a * sign(a.x) : vec2(a.y, -a.x) * sign(a.y);
                float cloth = shoreEdge(0.62 - abs(a.y - 0.42), soft)
                  * shoreEdge(a.x - 1.2, soft) * shoreEdge(${f(windmill.reach)} - a.x, soft);
                float spar = shoreEdge(0.13 - abs(a.y), soft) * shoreEdge(${f(windmill.reach + 0.1)} - a.x, soft);
                shorePut(seen, shoreLit(vec3(0.56, 0.50, 0.38), back, light), max(cloth * 0.88, spar));
              }
              float taper = mix(${f(windmill.foot)}, ${f(windmill.neck)}, clamp(q.z / ${f(windmill.neckY)}, 0.0, 1.0));
              float side = clamp(q.y / taper, -1.0, 1.0);
              vec3 n = normalize(vec3(-h.y * side, 0.12, h.x * side) + back * sqrt(1.0 - side * side));
              float up = (q.z - ${f(windmill.neckY)}) / ${f(windmill.top - windmill.neckY)};
              float cap = (1.0 - length(vec2(q.y / ${f(windmill.neck + 0.2)}, max(up, 0.0)))) * 2.0;
              shorePut(seen, shoreLit(vec3(0.095, 0.055, 0.036), normalize(n + vec3(0.0, 0.7, 0.0)), light),
                shoreEdge(cap, soft) * step(0.0, up));
              float pane = shoreEdge(0.42 - abs(q.y - 0.2), soft) * shoreEdge(0.55 - abs(q.z - 3.9), soft);
              vec3 wall = shoreLit(vec3(0.55, 0.50, 0.41), n, light);
              shorePut(seen, mix(wall, vec3(0.04, 0.035, 0.03) * light + vec3(1.0, 0.6, 0.25) * lamps * 0.5, pane),
                shoreEdge(taper - abs(q.y), soft) * shoreEdge(-up * 2.0, soft));
            }
          }
          // The barn, long side on: red boards, two pale windows, a grey roof, the cupola.
          {
            vec3 q = shoreAim(${v2(barn.at)}, from, h, climb, ${f(barn.deep)});
            float wide = abs(h.x) * ${f(barn.half)} + abs(h.y) * ${f(barn.deep)};
            if (q.x > 1.0 && abs(q.y) < wide + 1.2 && q.z < 11.0) {
              float soft = 0.05 + q.x * spread;
              float side = abs(q.y);
              vec3 board = vec3(0.27, 0.030, 0.026) * (0.84 + 0.30 * leafy);
              float frame = shoreEdge(0.95 - abs(side - 2.5), soft) * shoreEdge(0.75 - abs(q.z - 2.6), soft);
              float pane = shoreEdge(0.45 - abs(side - 2.5), soft) * shoreEdge(0.52 - abs(q.z - 2.6), soft);
              vec3 front = mix(mix(board, vec3(0.60, 0.58, 0.52), frame), vec3(0.055, 0.065, 0.06), pane);
              shorePut(seen, shoreLit(front, back, light),
                shoreEdge(wide - side, soft) * shoreEdge(${f(barn.eaves + 0.2)} - q.z, soft));
              shorePut(seen, shoreLit(vec3(0.27, 0.275, 0.28), normalize(back + vec3(0.0, 0.9, 0.0)), light),
                shoreEdge(wide + 0.3${WHOLE ? ` - max(q.z - ${f(barn.eaves)}, 0.0) * 0.42` : ''} - side, soft) * shoreEdge(${f(barn.ridge)} - q.z, soft)
                  * shoreEdge(q.z - ${f(barn.eaves)}, soft));
              float cap = shoreEdge(1.45 - (q.z - 9.4) * 1.1 - side, soft) * shoreEdge(q.z - 9.3, soft)
                * shoreEdge(10.4 - q.z, soft);
              shorePut(seen, shoreLit(board, back, light),
                shoreEdge(1.05 - side, soft) * shoreEdge(9.4 - q.z, soft) * step(${f(barn.ridge - 0.2)}, q.z));
              shorePut(seen, shoreLit(vec3(0.25, 0.255, 0.26), normalize(back + vec3(0.0, 0.9, 0.0)), light), cap);
            }
          }
          // The farmhouse, gable on: cream walls under two slopes of tiles.
          {
            vec3 q = shoreAim(${v2(farmhouse.at)}, from, h, climb, 3.0);
            float soft = 0.05 + q.x * spread;
            float side = abs(q.y);
            if (q.x > 1.0 && side < 5.0 && q.z < 7.5) {
              // How far under the slope of the roof, and the tiles' own thickness there.
              float under = ${f(farmhouse.ridge)} - side * ${f(+((farmhouse.ridge - farmhouse.eaves) / farmhouse.half).toFixed(3))} - q.z;
              float pane = shoreEdge(0.42 - abs(side - 1.9), soft) * shoreEdge(0.55 - abs(q.z - 1.45), soft)
                + shoreEdge(0.40 - side, soft) * shoreEdge(0.45 - abs(q.z - 4.0), soft);
              vec3 wall = shoreLit(vec3(0.60, 0.53, 0.40), back, light);
              shorePut(seen, mix(wall, vec3(0.04, 0.045, 0.05) * light + vec3(1.0, 0.6, 0.25) * lamps * 0.8, min(pane, 1.0)),
                shoreEdge(${f(farmhouse.half - 0.3)} - side, soft) * shoreEdge(under - 0.2, soft));
              shorePut(seen, shoreLit(vec3(0.33, 0.095, 0.042), normalize(back + vec3(0.0, 1.0, 0.0)), light),
                shoreEdge(0.36 - abs(under - 0.2), soft) * shoreEdge(${f(farmhouse.half + 0.35)} - side, soft));
              shorePut(seen, shoreLit(vec3(0.30, 0.10, 0.055), back, light),
                shoreEdge(0.42 - abs(q.y + 1.9), soft) * shoreEdge(6.7 - q.z, soft) * shoreEdge(q.z - 4.6, soft));
            }
          }
          ${trees
            .slice(6)
            .map(
              ([x, z, r, low, top]) =>
                `shoreTree(seen, vec2(${f(x)}, ${f(z)}), vec3(${f(r)}, ${f(low)}, ${f(top)}), from, h, climb, spread, leafy, light);`
            )
            .join('\n          ')}
          return seen;
        }
        // The near bank: grass and reeds a few hands high, standing on the waterline.
        void millosLakeBank(inout vec4 seen, float rise, vec2 h, vec2 foot, float spread, float light) {
          float tuft = millosWaterNoise(foot * 0.8 + 3.0);
          float blade = millosWaterNoise(foot * 7.0);
          float top = 0.22 + 0.34 * tuft + 0.9 * smoothstep(0.62, 0.86, tuft) * blade;
          vec3 grass = mix(vec3(0.060, 0.098, 0.022), vec3(0.150, 0.130, 0.046), blade * 0.7);
          grass = mix(vec3(0.060, 0.050, 0.034), grass, smoothstep(0.02, 0.20, rise));
          shorePut(seen, shoreLit(grass, normalize(vec3(-h.x, 0.7, -h.y)), light),
            shoreEdge(top - rise, 0.10 + spread));
        }`;
