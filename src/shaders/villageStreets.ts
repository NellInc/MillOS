import {
  CHURCHYARD_GRAVEL,
  PAVING_MENDS,
  ROAD_BANDS,
  SQUARE_RING,
  SQUARE_SETTS,
  STREETS_PAVED,
  VILLAGE_ROADS,
  type PlanRect,
} from '../constants/villageStreets';

/**
 * STREETS, FLAGS AND KERBS ON THE VILLAGE'S ONE SHEET OF PAVING (finStreets).
 *
 * The sheet had one picture of setts from wall to wall, and its edge faded into the
 * grass over 60 cm. Here the shader reads the plan and lays it as a mason would:
 *
 * - the roadway in dark setts, worn paler and smoother under two wheels;
 * - on each side a channel of long dark stones, then a pale kerb course;
 * - flags on the house side and up to every door;
 * - the square's own warm setts, with a ring of long stones round the fountain;
 * - gravel in the churchyard;
 * - an edging stone where paving meets grass, its outer edge ragged by a hand's width;
 * - a few mends in another stone, and moss in the joints where nobody walks.
 *
 * All of it is flush: colour, roughness and the lie of the light, never height (D-058).
 * The plan is written into the program as numbers, so there is one uniform fewer to
 * read for each stone. Off, every function here returns the text it stands in for.
 */
const f = (value: number) => value.toFixed(3);
const v2 = (x: number, z: number) => `vec2(${f(x)}, ${f(z)})`;
const box = ({ x, z, halfX, halfZ }: PlanRect) => `vsBox(vsAt, ${v2(x, z)}, ${v2(halfX, halfZ)})`;

const nearest = (areas: readonly PlanRect[]) =>
  areas.map(box).reduce((all, one) => `min(${all}, ${one})`);

/** The word this adds to the material's cache key. */
export const villageStreetsKey = () => (STREETS_PAVED ? '_streets1' : '');

const road = () =>
  VILLAGE_ROADS.flatMap((line) =>
    line.slice(1).map((to, i) => {
      const from = line[i];
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      return `vsLength(vsAt, ${v2(from[0], from[1])}, ${v2(ux, uz)}, ${f(length)}, vsRoad);`;
    })
  ).join('\n      ');

const mends = () =>
  PAVING_MENDS.map(
    ([x, z, halfX, halfZ, turn, tone]) =>
      `vsMend(vsAt, ${v2(x, z)}, ${v2(halfX, halfZ)}, ${v2(Math.cos(turn), Math.sin(turn))}, ${f(tone)}, vsMended);`
  ).join('\n      ');

/** After `<common>`. */
export const villageStreetsCommon = () =>
  STREETS_PAVED
    ? /* glsl */ `
    float vsPaved = 1000.0;
    float vsSmooth = 0.0;
    float vsHash(vec2 p) {
      p = fract(p * vec2(0.1031, 0.1137));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.x * 7.13);
    }
    float vsNoise(vec2 p) {
      vec2 i = floor(p), t = fract(p);
      t = t * t * (3.0 - 2.0 * t);
      return mix(mix(vsHash(i), vsHash(i + vec2(1.0, 0.0)), t.x),
        mix(vsHash(i + vec2(0.0, 1.0)), vsHash(i + vec2(1.0, 1.0)), t.x), t.y);
    }
    float vsBox(vec2 p, vec2 middle, vec2 halves) {
      vec2 q = abs(p - middle) - halves;
      return max(q.x, q.y);
    }
    // x: metres from the middle of the road. y: metres along it.
    void vsLength(vec2 p, vec2 from, vec2 along, float reach, inout vec2 nearest) {
      vec2 q = p - from;
      float t = dot(q, along);
      float d = length(q - along * clamp(t, 0.0, reach));
      if (d < nearest.x) nearest = vec2(d, t);
    }
    // x: how much of a mend. y: its tone. z: its seam.
    void vsMend(vec2 p, vec2 middle, vec2 halves, vec2 turn, float tone, inout vec3 mended) {
      vec2 q = p - middle;
      q = abs(vec2(q.x * turn.x + q.y * turn.y, q.y * turn.x - q.x * turn.y)) - halves;
      float d = max(q.x, q.y);
      if (d < 0.05) mended = vec3(1.0 - smoothstep(-0.01, 0.01, d), tone, 1.0 - smoothstep(0.0, 0.03, abs(d)));
    }
    // Stones laid in courses: x, how much joint; y, this stone's own shade, 0 to 1.
    // A joint is never drawn thinner than the pixel it falls in, only fainter.
    vec2 vsCourses(vec2 p, vec2 stone, float joint, float seen) {
      float row = floor(p.y / stone.y);
      float shift = vsHash(vec2(row, 7.0)) * 0.36 + mod(row, 2.0) * 0.5;
      float x = p.x / stone.x + shift;
      vec2 cell = vec2(floor(x), row);
      vec2 edge = vec2(abs(fract(x) - 0.5), abs(fract(p.y / stone.y) - 0.5));
      edge = (0.5 - edge) * stone;
      float gap = max(joint, seen);
      float line = 1.0 - smoothstep(gap * 0.4, gap, min(edge.x, edge.y));
      return vec2(line * min(1.0, joint / gap), vsHash(cell + 3.7));
    }`
    : '';

/**
 * Once the stone's own colour and roughness are known, before the rain is laid on it.
 * `pavingCount` is how many boxes the plan has.
 */
export const villageStreetsLay = (pavingCount: number) =>
  STREETS_PAVED
    ? /* glsl */ `
    {
      vec2 vsAt = vLocalPos;
      float vsSeen = max(length(dFdx(vsAt)), length(dFdy(vsAt)));
      float vsAlongEdge = 0.0;
      for (int i = 0; i < ${pavingCount}; i++) {
        vec4 region = uVillagePavingRegions[i];
        vec2 pavingEdge = abs(vLocalPos - region.xy) - region.zw;
        float reach = max(pavingEdge.x, pavingEdge.y);
        if (reach < vsPaved) {
          vsPaved = reach;
          vsAlongEdge = pavingEdge.x > pavingEdge.y ? vsAt.y : vsAt.x;
        }
      }
      float vsBroad = vsNoise(vsAt * 0.55);
      float vsFine = vsNoise(vsAt * 9.0);
      // The turf creeps over its edging stone here and stands off it there.
      vsPaved += (vsNoise(vsAt * 3.1 + 11.0) - 0.5) * 0.07 + (vsFine - 0.5) * 0.05;
      // Nothing of the sheet shows beyond this: the lawn below needs no second lighting.
      if (vsPaved > 0.16) discard;

      vec2 vsRoad = vec2(1000.0, 0.0);
      ${road()}
      float vsGravel = ${nearest(CHURCHYARD_GRAVEL)};
      float vsSquare = ${box(SQUARE_SETTS)};
      float vsSoft = max(0.012, vsSeen * 0.75);
      float isGravel = 1.0 - smoothstep(-0.03, 0.03, vsGravel);
      float isRoad = 1.0 - smoothstep(-vsSoft, vsSoft, vsRoad.x - ${f(ROAD_BANDS.kerb)});
      float isSquare = (1.0 - smoothstep(-vsSoft, vsSoft, vsSquare)) * (1.0 - isRoad);
      float isFlags = (1.0 - isRoad) * (1.0 - isSquare) * (1.0 - isGravel);

      vec3 vsSett = diffuseColor.rgb;
      // The joints of the setts' own picture: its matt mortar.
      float vsJoint = smoothstep(0.455, 0.505, roughnessFactor);

      // The roadway.
      float isBed = 1.0 - smoothstep(-vsSoft, vsSoft, vsRoad.x - ${f(ROAD_BANDS.setts)});
      float isKerb = isRoad * smoothstep(-vsSoft, vsSoft, vsRoad.x - ${f(ROAD_BANDS.channel)});
      float isChannel = isRoad * (1.0 - isBed) * (1.0 - isKerb);
      float vsTrack = (vsRoad.x - ${f(ROAD_BANDS.track)}) / 0.2;
      vsTrack = exp(-vsTrack * vsTrack) * (0.72 + 0.5 * vsBroad);
      vec3 vsRoadway = vsSett * vec3(0.66, 0.68, 0.72) * (0.86 + 0.26 * vsBroad);
      vsRoadway = mix(vsRoadway, vsSett * vec3(1.16, 1.13, 1.08), 0.8 * min(1.0, vsTrack));

      // The square, laid in the warmer stone of its houses.
      vec3 vsMarket = vsSett * vec3(1.2, 1.12, 1.0) * (0.9 + 0.2 * vsBroad);

      // Flags, in courses across the footway.
      vec2 vsFlag = vsCourses(vsAt, vec2(0.92, 0.61), 0.016, vsSeen);
      vec3 vsFlagged = mix(vec3(0.196, 0.183, 0.155), vec3(0.302, 0.281, 0.235), vsFlag.y);
      vsFlagged *= 0.86 + 0.16 * vsBroad + 0.12 * vsFine;
      vsFlagged *= 1.0 - 0.62 * vsFlag.x;

      // Long stones: the channel, the kerb course, the ring and the edging.
      vec2 vsRoadStone = vsCourses(vec2(vsRoad.y, 0.5), vec2(0.62, 1.0), 0.014, vsSeen);
      vec2 vsKerbStone = vsCourses(vec2(vsRoad.y + 0.3, 0.5), vec2(0.94, 1.0), 0.014, vsSeen);
      vec2 vsEdgeStone = vsCourses(vec2(vsAlongEdge, 0.5), vec2(0.78, 1.0), 0.014, vsSeen);
      vec2 vsFromRing = vsAt - ${v2(SQUARE_RING.x, SQUARE_RING.z)};
      float vsRingAt = abs(length(vsFromRing) - ${f(SQUARE_RING.radius)}) - ${f(SQUARE_RING.half)};
      vec2 vsRingStone = vsCourses(
        vec2((atan(vsFromRing.y, vsFromRing.x) + 3.14159) * ${f(SQUARE_RING.radius)}, 0.5),
        vec2(0.638, 1.0), 0.014, vsSeen);
      vec3 vsPale = vec3(0.335, 0.32, 0.28) * (0.88 + 0.2 * vsFine);
      vec3 vsDark = vec3(0.118, 0.118, 0.114) * (0.85 + 0.35 * vsFine);

      vec3 vsStone = mix(vsRoadway, vsMarket, isSquare);
      vsStone = mix(vsStone, vsFlagged, isFlags);
      vsStone = mix(vsStone, vsDark * (0.82 + 0.4 * vsRoadStone.y) * (1.0 - 0.6 * vsRoadStone.x), isChannel);
      vsStone = mix(vsStone, vsPale * (0.8 + 0.34 * vsKerbStone.y) * (1.0 - 0.6 * vsKerbStone.x), isKerb);
      float isRing = (1.0 - smoothstep(-vsSoft, vsSoft, vsRingAt)) * isSquare;
      // The square's setts end on the flags in a course of the same long stones.
      float vsHem = abs(${f(SQUARE_SETTS.halfZ)} - 0.13 - abs(vsAt.y - ${f(SQUARE_SETTS.z)})) - 0.13;
      float isHem = (1.0 - smoothstep(-vsSoft, vsSoft, vsHem)) * isSquare;
      vsStone = mix(vsStone, vsPale * (0.8 + 0.3 * vsRingStone.y) * (1.0 - 0.6 * vsRingStone.x), isRing);
      vec2 vsHemStone = vsCourses(vec2(vsAt.x, 0.5), vec2(0.7, 1.0), 0.014, vsSeen);
      vsStone = mix(vsStone, vsPale * (0.8 + 0.3 * vsHemStone.y) * (1.0 - 0.6 * vsHemStone.x), isHem);

      // Mends: the same bond in a stone that came later, with a dark seam round it.
      vec3 vsMended = vec3(0.0, 1.0, 0.0);
      ${mends()}
      float vsSetts = max(isRoad * isBed, isSquare * (1.0 - isRing) * (1.0 - isHem));
      vsStone = mix(vsStone, vsSett * vsMended.y * mix(vec3(1.1, 1.03, 0.95), vec3(0.76, 0.75, 0.74), isRoad), vsMended.x * vsSetts * 0.8);
      vsStone *= 1.0 - 0.4 * vsMended.z * vsSetts;

      // Moss, in the joints that no wheel and few feet reach.
      float vsQuiet = smoothstep(0.52, 0.8, vsBroad + 0.32 * smoothstep(0.9, 0.1, abs(vsPaved + 0.1)));
      float vsMoss = vsJoint * vsSetts * (1.0 - min(1.0, vsTrack)) * vsQuiet;
      vsMoss = max(vsMoss, vsFlag.x * isFlags * vsQuiet);
      vsMoss = max(vsMoss, isChannel * smoothstep(0.55, 0.85, vsNoise(vsAt * vec2(2.3, 2.3) + 4.0)) * 0.55);
      vsStone = mix(vsStone, vec3(0.072, 0.104, 0.036), vsMoss * 0.78);

      // Gravel: bound pea shingle, trodden paler along the middle.
      vec3 vsShingle = mix(vec3(0.235, 0.198, 0.142), vec3(0.4, 0.352, 0.265), vsNoise(vsAt * 46.0));
      vsShingle *= 0.84 + 0.28 * vsBroad + 0.1 * smoothstep(0.0, -0.4, vsGravel);
      vsStone = mix(vsStone, vsShingle, isGravel);

      // The edging stone, wherever paving meets grass.
      float isEdge = smoothstep(-0.15 - vsSoft, -0.15 + vsSoft, vsPaved) * (1.0 - isGravel);
      vsStone = mix(vsStone, vsPale * (0.66 + 0.34 * vsEdgeStone.y) * (1.0 - 0.6 * vsEdgeStone.x), isEdge);
      float vsDamp = smoothstep(-0.14, 0.03, vsPaved);
      vsStone = mix(vsStone, vec3(0.085, 0.108, 0.045), vsDamp * 0.6);

      diffuseColor.rgb = vsStone;
      float vsDressed = max(max(max(isFlags, isChannel), max(isKerb, isRing)), max(isHem, isEdge));
      vsSmooth = max(max(vsDressed, isGravel), 0.55 * isRoad * isBed * min(1.0, vsTrack));
      roughnessFactor = mix(roughnessFactor, 0.62 + 0.12 * vsFine, vsDressed);
      roughnessFactor = mix(roughnessFactor, 0.95, isGravel);
      roughnessFactor -= 0.07 * isRoad * isBed * min(1.0, vsTrack);
      roughnessFactor = mix(roughnessFactor, 0.95, vsMoss * 0.8);
    }`
    : '';

/** After the stone's normal map: dressed stone and gravel lie flat, wheel tracks are worn. */
export const villageStreetsLie = () =>
  STREETS_PAVED
    ? `
    normal = normalize(mix(normal, nonPerturbedNormal, vsSmooth * 0.92));`
    : '';

/** What is left of the sheet at its edge. */
export const villageStreetsEdge = () =>
  STREETS_PAVED ? 'gl_FragColor.a *= feather * (1.0 - smoothstep(-0.03, 0.05, vsPaved));' : '';
