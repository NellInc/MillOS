/**
 * The duck pond's wall in brick of a real size (ART finPub, village-14). As delivered it
 * is 192 blocks in three courses, each about two bricks long and two high, in a drum of
 * mortar. Here it is one plain ring, inside and out, and the pond's own shader draws the
 * bricks on it from metres: 225 by 75 mm with their joints, as on the houses round it.
 *
 * The model's smooth grey skirt is left out: the bricks go down into the ground behind one
 * course of dressed stone. So are its water plants, whose stalks were posts on brown discs;
 * the lake's own grow there (`createDuckPondCraftGeometry`).
 */
import * as THREE from 'three';
import { MeshMend, type Corner, type Vec } from './meshMend';

/** Slots of the pond's sheet, six by six from the bottom left: mortar and the two bricks. */
const OLD_WALL = new Set([10, 12, 27]);
const SKIRT = 33;
/** Bulrush heads, the discs they stood on, and four greens of leaf and stalk. */
const PLANTS = [2, 13, 17, 18, 19, 31];
const LEFT_OUT = new Set([...OLD_WALL, SKIRT, ...PLANTS]);
/** The sheet's plain clay, which only this wall draws with now. */
const CLAY = 12;
export const POND_WALL = { outer: 5.12, inner: 4.63, foot: 0.4, top: 1.05, bricks: 143 } as const;
const AROUND = 96;
/** The stone course at the foot: its face, its shaved edge, and where it ends, the ground at 0.45. */
const PLINTH = { stones: 48, out: 5.25, low: 0.4, face: 0.55, top: 0.578, edge: 0.03 } as const;
/** The coping's own picture. */
const COPING = 11;
const picture = (slot: number, u: number, v: number) =>
  [((slot % 6) + 0.1 + 0.8 * u) / 6, 1 - (Math.floor(slot / 6) + 0.1 + 0.8 * v) / 6] as const;

const sheet = (uv: { getX(i: number): number; getY(i: number): number }, corners: number[]) => {
  const u = corners.reduce((sum, i) => sum + uv.getX(i) / 3, 0);
  const v = corners.reduce((sum, i) => sum + uv.getY(i) / 3, 0);
  return Math.floor(u * 6) + 6 * (5 - Math.floor(v * 6));
};

export function mendPond(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const { index } = source;
  if (!index || !source.getAttribute('uv')) return source;
  const old: number[] = [];
  for (let t = 0; t < index.count / 3; t += 1)
    if (
      LEFT_OUT.has(
        sheet(
          source.attributes.uv,
          [0, 1, 2].map((k) => index.getX(t * 3 + k))
        )
      )
    )
      old.push(t);
  if (!old.length) return source;
  const mesh = new MeshMend(source);
  mesh.drop(old);
  const uv = [((CLAY % 6) + 0.5) / 6, 1 - (Math.floor(CLAY / 6) + 0.5) / 6] as const;
  for (const [radius, out] of [
    [POND_WALL.outer, 1],
    [POND_WALL.inner, -1],
  ] as const) {
    const corner = (k: number, y: number): Corner => {
      const angle = (k / AROUND) * Math.PI * 2;
      const way: Vec = [Math.sin(angle), 0, Math.cos(angle)];
      return {
        at: [way[0] * radius, y, way[2] * radius],
        normal: [way[0] * out, 0, way[2] * out],
        uv,
      };
    };
    const { foot, top } = POND_WALL;
    for (let k = 0; k < AROUND; k += 1) {
      const [a, b] = out > 0 ? [k, k + 1] : [k + 1, k];
      mesh.face([corner(a, foot), corner(b, foot), corner(b, top), corner(a, top)]);
    }
  }
  // Mortar under the coping: through its joints one saw the water on the other side.
  const { inner, outer, top } = POND_WALL;
  for (let k = 0; k < AROUND; k += 1)
    mesh.face(
      (
        [
          [k, inner],
          [k, outer],
          [k + 1, outer],
          [k + 1, inner],
        ] as const
      ).map(([n, r]) => {
        const angle = (n / AROUND) * Math.PI * 2;
        return {
          at: [Math.sin(angle) * r, top - 0.004, Math.cos(angle) * r],
          normal: [0, 1, 0],
          uv: picture(COPING, 0.5, 0.5),
          tint: [0.3, 0.29, 0.25],
        };
      })
    );
  plinth(mesh);
  return mesh.finish(source);
}

/** Dressed stones a pace long, each a shade apart, with a finger's joint between them. */
function plinth(mesh: MeshMend) {
  const { stones, out, low, face, top, edge } = PLINTH;
  const back = POND_WALL.outer - 0.01;
  for (let k = 0; k < stones; k += 1) {
    const shift = Math.sin(k * 12.9898) * 43758.5453;
    const tone = 0.6 + 0.2 * (shift - Math.floor(shift));
    const joint = 0.007 / out;
    const [a, b] = [k, k + 1].map((n, i) => (n / stones) * Math.PI * 2 + (i ? -joint : joint));
    const at = (angle: number, r: number, y: number, normal: (way: Vec) => Vec): Corner => {
      const way: Vec = [Math.sin(angle), 0, Math.cos(angle)];
      // Greener and darker towards the ground.
      const damp = 0.72 + (0.28 * (y - low)) / (top - low);
      return {
        at: [way[0] * r, y, way[2] * r],
        normal: normal(way),
        uv: picture(COPING, (angle - a) / (b - a), (y - low + out - r) / 0.3),
        tint: [tone * damp, tone * (0.3 + 0.7 * damp), tone * damp * 0.94],
      };
    };
    const profile = [
      [out, low],
      [out, face],
      [out - edge, top],
      [back, top],
    ] as const;
    const normals = [
      (w: Vec): Vec => w,
      (w: Vec): Vec => [w[0] * 0.68, 0.73, w[2] * 0.68],
      (): Vec => [0, 1, 0],
    ];
    normals.forEach((normal, i) => {
      const [[r0, y0], [r1, y1]] = [profile[i], profile[i + 1]];
      mesh.face([
        at(a, r0, y0, normal),
        at(b, r0, y0, normal),
        at(b, r1, y1, normal),
        at(a, r1, y1, normal),
      ]);
    });
    // Its two ends, seen in the joints.
    const end = [[back, low] as const, ...[...profile].reverse()];
    mesh.face(end.map(([r, y]) => at(b, r, y, (w) => [w[2], 0, -w[0]])));
    mesh.face([...end].reverse().map(([r, y]) => at(a, r, y, (w) => [-w[2], 0, w[0]])));
  }
}

/** Running bond on the clay slot, softened to its mean where a joint is under a pixel. */
export const POND_BRICK = /* glsl */ `
  if (vMapUv.x < 0.16667 && vMapUv.y > 0.5 && vMapUv.y < 0.66667) {
    float wallGrain = max(length(fwidth(vPondPosition.xz)), fwidth(vPondPosition.y));
    float course = (${POND_WALL.top.toFixed(3)} - vPondPosition.y) / 0.075;
    float row = floor(course);
    float turn = atan(vPondPosition.x, vPondPosition.z) / 6.2831853 + 0.5;
    float along = turn * ${POND_WALL.bricks.toFixed(1)} + 0.5 * mod(row, 2.0);
    float brick = mod(floor(along), ${POND_WALL.bricks.toFixed(1)});
    vec2 edge = vec2(min(fract(along), 1.0 - fract(along)) * 0.225,
      min(fract(course), 1.0 - fract(course)) * 0.075);
    float soft = max(wallGrain, 0.0015);
    float joint = 1.0 - smoothstep(0.005 - soft * 0.5, 0.005 + soft, min(edge.x, edge.y));
    float far = smoothstep(0.02, 0.055, wallGrain);
    float tone = fract(sin(dot(vec2(brick, row), vec2(12.9898, 78.233))) * 43758.5453);
    float burnt = step(0.9, fract(tone * 7.13));
    float grit = 0.94 + 0.12 * fract(sin(dot(floor(vec2(along * 45.0, course * 15.0)),
      vec2(39.35, 11.13))) * 24634.63);
    vec3 clay = mix(vec3(0.235, 0.082, 0.047), vec3(0.36, 0.155, 0.088), tone);
    clay = mix(clay, vec3(0.13, 0.066, 0.055), burnt * 0.75) * mix(grit, 1.0, far);
    vec3 wall = mix(clay, vec3(0.36, 0.33, 0.27), joint * 0.9);
    wall = mix(wall, vec3(0.292, 0.142, 0.092), far);
    // Damp and green where it meets the water and the ground.
    float low = 1.0 - smoothstep(0.0, 0.16, vPondPosition.y - 0.55);
    diffuseColor.rgb = wall * mix(vec3(1.0), vec3(0.62, 0.68, 0.56), low * 0.7);
  }
`;

/**
 * What lies on the still water from where one stands (after `pondEye`, `pondFlat`, `pondFall`
 * and `pondMirror`): the wall across the pond with its coping, over it a line of trees, then
 * the sky. The ray meets the round wall by one square root; no picture is taken for it.
 */
export const POND_MIRROR = /* glsl */ `{
            vec3 pondRay = reflect(pondEye, pondFlat);
            float pondLevel = max(length(pondRay.xz), 1e-3);
            vec2 pondWay = pondRay.xz / pondLevel;
            float pondRise = max(pondRay.y, 0.02) / pondLevel;
            float pondBack = dot(vPondPosition.xz, pondWay);
            float pondTo = sqrt(max(pondBack * pondBack - dot(vPondPosition.xz, vPondPosition.xz)
              + ${(POND_WALL.inner * POND_WALL.inner).toFixed(3)}, 0.0)) - pondBack;
            float pondHigh = pondTo * pondRise;
            float pondEdge = 0.015 + 0.02 * pondTo;
            vec3 pondSoft = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.004));
            float pondTurn = atan(pondWay.y, pondWay.x);
            float pondTops = 0.27 + 0.07 * sin(pondTurn * 3.0 + 1.0) + 0.05 * sin(pondTurn * 7.0 + 2.3)
              + 0.025 * sin(pondTurn * 23.0);
            vec3 pondSeen = mix(vec3(0.035, 0.05, 0.02) * (0.5 * pondFall + 0.5 * pondSoft),
              pondSoft * vec3(0.92, 1.0, 1.08), smoothstep(pondTops - 0.05, pondTops + 0.05, pondRise));
            vec3 pondStone = mix(vec3(0.19, 0.09, 0.058), vec3(0.4, 0.38, 0.32),
              smoothstep(0.24 - pondEdge, 0.24 + pondEdge, pondHigh));
            pondSeen = mix(pondStone * (0.35 * pondFall + 0.65 * pondSoft), pondSeen,
              smoothstep(0.35 - pondEdge, 0.35 + pondEdge, pondHigh));
            outgoingLight = mix(outgoingLight, pondSeen, pondMirror * pondWater);
          }`;
