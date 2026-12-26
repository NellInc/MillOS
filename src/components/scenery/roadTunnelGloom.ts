import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { createColorDataTexture, smoothNoise } from '../../utils/textureGenerator';

/**
 * What it is like inside a road tunnel (art A9): daylight dies a few metres in,
 * a row of wall lamps burns all day on both sides, and past them the road goes
 * into the dark.
 *
 * It is one skin laid over the bore's plain lining, road and kerbs, in one
 * draw and with no light of its own. The skin is blended premultiplied
 * (one, one minus alpha), so a texel can take the outdoor light off a wall
 * (alpha) and put the lamps' light on it (colour) at once. Across the bore
 * stand thin veils, a sixth of the light each, and at the end a black one that
 * nothing shows through: a lorry fades out between them well before it is
 * reset, 68 m in, and the hill behind the bore is never seen.
 *
 * Local frame of a `RoadTunnel`: the mouth at z 0, the bore along -z.
 */

/** Metres in at which it is quite black. */
export const GLOOM_END = 54;
/** The first veil, their spacing, and the light each takes. */
const VEIL_START = 8;
const VEIL_STEP = 2;
/**
 * endFarm: the lamps light the road as far as they can be seen, in a warm haze that thickens
 * with distance, and past the last of them the row goes on in a painted end. A black wall behind
 * lit lamps read as a block set across the road.
 */
const LIT_THROUGH = artOn('endFarm');
const VEIL_TAKES = LIT_THROUGH ? 0.105 : 0.16;
/** Linear light of the haze where it is thick, and how far a lamp's light carries in it, metres. */
const HAZE = 0.05;
const CARRY = 30;
/** The lamps: metres in, height over the road, distance from the axis. */
export const TUNNEL_LAMPS = Array.from({ length: 9 }, (_, i) => 3 + i * 5.5);
const LAMP_Y = 4.55;
const LAMP_X = 5.62;

/** Half width of the carriageway, of the bore between its walls, the walkway's height, the soffit's. */
const ROAD = 5;
const WALL = 5.85;
export const WALKWAY_HEIGHT = 0.2;
const SOFFIT = 6.85;
const ROAD_Y = 0.065;

const SIZE = [512, 256] as const;
/** Rows of the picture: one strip a surface, unrolled across the bore, with room round it. */
const STRIPS = {
  wall: [4, 72],
  soffit: [84, 54],
  road: [146, 50],
  kerb: [204, 12],
} as const;
type Strip = keyof typeof STRIPS;
/** Solid patches: a lit lens, one veil, the black end, a lamp's glow. */
const PATCH = { lens: 8, veil: 24, black: 40, glow: 80 } as const;
/** endFarm: the picture on the far end, its first column and row, columns and rows. */
const FAR_END = { x: 112, y: 220, w: 72, h: 34 } as const;
const PATCH_ROW = 236;

/** The edge line from the road's middle. endFarm: clear of the gullies outside, so it is one line all the way. */
const EDGE_LINE = LIT_THROUGH ? 4.5 : 4.72;

const smooth = THREE.MathUtils.smoothstep;
const LAMP = new THREE.Color('#ffd2a0');
/** Linear light of a full texel: the lamps burn brighter than white paint. */
const RANGE = 2.6;

/** Light left by the veils in front of a point `d` metres in, as steps and as a smooth curve. */
const throughVeils = (d: number) =>
  d < VEIL_START ? 1 : (1 - VEIL_TAKES) ** (Math.floor((d - VEIL_START) / VEIL_STEP) + 1);
const falling = (d: number) =>
  LIT_THROUGH
    ? Math.exp(-Math.max(0, d - VEIL_START) / CARRY)
    : (1 - VEIL_TAKES) ** Math.max(0, (d - VEIL_START) / VEIL_STEP + 0.5) *
      (1 - smooth(d, GLOOM_END - 14, GLOOM_END - 1));

/** Lamplight on a surface point, both rows, linear and before its albedo. */
function lampLight(x: number, y: number, d: number, n: readonly [number, number]): number {
  let light = 0.012;
  for (const at of TUNNEL_LAMPS) {
    for (const side of [-1, 1]) {
      const lx = side * LAMP_X - x;
      const ly = LAMP_Y - y;
      const lz = at - d;
      const square = lx * lx + ly * ly + lz * lz + 0.22;
      light += Math.max(0, lx * n[0] + ly * n[1]) / (square * Math.sqrt(square));
    }
  }
  return light;
}

const noise = (a: number, b: number) => smoothNoise(a, b);

/** Albedo of each surface: `across` in metres from the strip's first edge. */
function paintOf(strip: Strip, across: number, d: number): number {
  const soot = 0.72 + 0.4 * noise(d * 0.45 + 3, across * 0.7 + 11);
  // Cast in 4 m lengths.
  const joint = Math.abs((((d + 2) % 4) + 4) % 4) < 0.12 ? 0.55 : 1;
  if (strip === 'wall') {
    const streaks = 0.75 + 0.35 * noise(d * 2.3, across * 0.25 + 5);
    // A pale washable lining to head height and a half, sprayed concrete over it.
    if (across < 2.95) {
      const splash = smooth(across, 0, 1.1);
      return 0.5 * joint * soot * streaks * (0.45 + 0.55 * splash);
    }
    if (across < 3.1) return 0.08;
    // The cable tray, and its shade under it.
    if (across > 5.45 && across < 5.75) return 0.05;
    return 0.17 * joint * soot * streaks;
  }
  if (strip === 'soffit') return 0.14 * joint * soot;
  if (strip === 'kerb') return 0.26 * joint * soot;
  // The road, from its middle out. The dashes keep the valley road's step.
  const dash = Math.abs(((((d + 5) % 10) + 10) % 10) - 5) < 2.5;
  if (across < 0.14 && dash) return 0.42;
  if (Math.abs(across - EDGE_LINE) < 0.07) return 0.5;
  const wheel = Math.exp(-(((Math.abs(across - 2.5) - 0.95) / 0.35) ** 2));
  return (0.075 + 0.03 * wheel) * soot;
}

/** Where a texel of a strip is, across the bore, and the way it faces. */
function placeOf(
  strip: Strip,
  across: number
): readonly [number, number, readonly [number, number]] {
  if (strip === 'wall') return [-WALL, ROAD_Y + across, [1, 0]];
  if (strip === 'soffit') return [-WALL + across, SOFFIT, [0, -1]];
  if (strip === 'kerb') return [-WALL + across, WALKWAY_HEIGHT, [0, 1]];
  return [-across, ROAD_Y, [0, 1]];
}

const WIDTHS: Record<Strip, number> = {
  wall: SOFFIT - ROAD_Y,
  soffit: WALL,
  road: ROAD,
  kerb: WALL - ROAD,
};

/** Lamps throw most of their light down: a surface's share of it, over the plain sum. */
const THROWN: Record<Strip, number> = LIT_THROUGH
  ? { road: 3.1, kerb: 1.5, soffit: 1.7, wall: 1.15 }
  : { road: 1, kerb: 1, soffit: 1, wall: 1 };

/** endFarm: the bore beyond the last veil, as it looks from half way in: linear light at a point of its end. */
function beyond(x: number, y: number): number {
  const eye = 1.9,
    from = 44;
  // How many times further than the end each surface is met.
  const wall = WALL / Math.max(1e-3, Math.abs(x)),
    floor = y < eye ? (eye - ROAD_Y) / Math.max(1e-3, eye - y) : Infinity,
    roof = y > eye ? (SOFFIT - eye) / Math.max(1e-3, y - eye) : Infinity;
  const times = Math.max(1, Math.min(wall, floor, roof));
  const d = GLOOM_END + from * (times - 1);
  const px = x * times,
    py = eye + (y - eye) * times;
  const strip: Strip = times === floor ? 'road' : times === roof ? 'soffit' : 'wall';
  const across =
    // Its lines are finer than a row of the picture here, and came out as pale specks.
    strip === 'road'
      ? THREE.MathUtils.clamp(Math.abs(px), 0.3, 4.2)
      : strip === 'soffit'
        ? WALL - Math.abs(px)
        : py;
  // The row of lamps goes on in the same step.
  const step = ((((d - TUNNEL_LAMPS[0]) % 5.5) + 5.5) % 5.5) - 2.75;
  const lens =
    strip === 'wall' && Math.abs(py - LAMP_Y) < 0.05 + 0.1 * times && Math.abs(step) > 2
      ? 1.1 / Math.sqrt(times)
      : 0;
  const normal = placeOf(strip, 0)[2];
  const near = TUNNEL_LAMPS[4] + step + 2.75;
  const lit = lampLight(-Math.min(WALL, Math.abs(px)), py, near, normal);
  return (
    (lit * paintOf(strip, across, d) * 5.5 * THROWN[strip] + lens * 1.8) *
      Math.exp(-(GLOOM_END - 8) / CARRY - (d - GLOOM_END) / (CARRY * 1.8)) +
    // Counted from the end's rim, where the walls run on into it: more there, and it is a frame.
    0.42 * HAZE * (1 - Math.exp((GLOOM_END - d) / CARRY))
  );
}

export function createGloomPicture(): THREE.DataTexture {
  const [w, h] = SIZE;
  const data = new Uint8Array(w * h * 4);
  const rgb = new THREE.Color();
  const put = (i: number, r: number, g: number, b: number, a: number) => {
    // The transfer curve, so dim light keeps its steps.
    rgb.setRGB(Math.min(1, r), Math.min(1, g), Math.min(1, b)).convertLinearToSRGB();
    data[i] = Math.round(rgb.r * 255);
    data[i + 1] = Math.round(rgb.g * 255);
    data[i + 2] = Math.round(rgb.b * 255);
    data[i + 3] = Math.round(a * 255);
  };
  for (const strip of Object.keys(STRIPS) as Strip[]) {
    const [first, rows] = STRIPS[strip];
    for (let row = -3; row < rows + 3; row += 1) {
      const across = (THREE.MathUtils.clamp(row + 0.5, 0, rows) / rows) * WIDTHS[strip];
      const [x, y, normal] = placeOf(strip, across);
      for (let column = 0; column < w; column += 1) {
        const d = ((column + 0.5) / w) * GLOOM_END;
        // Daylight reaches in along the floor, and least under the roof.
        const reach = strip === 'soffit' ? 3.2 : strip === 'wall' ? 5.4 - 0.32 * y : 6;
        const day = 1 / (1 + (d / reach) ** 2.2);
        const dark = Math.min(1, (1 - day) * smooth(d, 0, 2.5) + smooth(d, 14, 22) * day);
        const lamp =
          (lampLight(x, y, d, normal) *
            paintOf(strip, across, d) *
            5.5 *
            THROWN[strip] *
            falling(d)) /
          throughVeils(d) /
          RANGE;
        const lit = lamp * smooth(d, 0, 1.5);
        put(((first + row) * w + column) * 4, lit * LAMP.r, lit * LAMP.g, lit * LAMP.b, dark);
      }
    }
  }
  // A veil gives back its share of the haze's own light.
  const hazy = (share: number): [number, number, number] => {
    const light = LIT_THROUGH ? (HAZE * share) / RANGE : 0;
    return [light * LAMP.r, light * LAMP.g, light * LAMP.b];
  };
  if (LIT_THROUGH)
    for (let row = 0; row < FAR_END.h; row += 1)
      for (let column = 0; column < FAR_END.w; column += 1) {
        const light =
          beyond(
            ((column + 0.5) / FAR_END.w - 0.5) * 2 * WALL,
            Math.max(0.02, ((row + 0.5) / FAR_END.h) * SOFFIT)
          ) /
          RANGE /
          throughVeils(GLOOM_END);
        put(
          ((FAR_END.y + row) * w + FAR_END.x + column) * 4,
          light * LAMP.r,
          light * LAMP.g,
          light * LAMP.b,
          1
        );
      }
  for (let y = PATCH_ROW - 14; y < PATCH_ROW + 14; y += 1) {
    for (let x = 0; x < 100; x += 1) {
      const i = (y * w + x) * 4;
      if (x < 16) put(i, LAMP.r, LAMP.g * 0.98, LAMP.b, 1);
      else if (x < 32) put(i, ...hazy(VEIL_TAKES), VEIL_TAKES);
      else if (x < 52) put(i, 0, 0, 0, 1);
      else {
        const r = Math.hypot(x + 0.5 - PATCH.glow, y + 0.5 - PATCH_ROW) / 13;
        const glow = 0.11 * Math.max(0, 1 - r) ** 2.4;
        put(i, glow * LAMP.r, glow * LAMP.g, glow * LAMP.b, 0);
      }
    }
  }
  const texture = createColorDataTexture(data, w, h);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  return texture;
}

type Corner = readonly [x: number, y: number, d: number, u: number, v: number];

/** The skin, its triangles from the far end to the mouth, so they blend in order. */
export function createGloomGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const quad = (...corners: [Corner, Corner, Corner, Corner]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [x, y, d, u, v] = corners[k];
      position.push(x, y, -d);
      uv.push(u / SIZE[0], v / SIZE[1]);
    }
  };
  const along = (d: number) => (d / GLOOM_END) * SIZE[0];
  const lift = 0.02;
  /** A strip of the bore's skin from `near` to `far` metres in, both sides. */
  const skin = (strip: Strip, near: number, far: number) => {
    const [first, rows] = STRIPS[strip];
    const [a, b] = [first, first + rows];
    const [n, f] = [along(near), along(far)];
    for (const side of [1, -1]) {
      const at = (x: number, y: number, d: number, u: number, v: number): Corner => [
        side * x,
        y,
        d,
        u,
        v,
      ];
      const lines = {
        wall: [
          [-WALL + lift, ROAD_Y],
          [-WALL + lift, SOFFIT],
        ],
        soffit: [
          [-WALL, SOFFIT - lift],
          [0, SOFFIT - lift],
        ],
        road: [
          [0, ROAD_Y + lift],
          [-ROAD, ROAD_Y + lift],
        ],
        kerb: [
          [-WALL, WALKWAY_HEIGHT + lift],
          [-ROAD, WALKWAY_HEIGHT + lift],
        ],
      }[strip];
      const [[x0, y0], [x1, y1]] = lines;
      quad(
        at(x0, y0, near, n, a),
        at(x0, y0, far, f, a),
        at(x1, y1, far, f, b),
        at(x1, y1, near, n, b)
      );
      if (strip === 'kerb') {
        // Its upstand, in the same paint.
        const x = -ROAD + lift;
        quad(
          at(x, ROAD_Y, near, n, b),
          at(x, ROAD_Y, far, f, b),
          at(x, WALKWAY_HEIGHT + lift, far, f, b - 4),
          at(x, WALKWAY_HEIGHT + lift, near, n, b - 4)
        );
      }
    }
  };
  const solid = (corners: readonly (readonly [number, number, number])[], patch: number) => {
    const c = corners.map(([x, y, d]): Corner => [x, y, d, patch, PATCH_ROW]);
    quad(c[0], c[1], c[2], c[3]);
  };
  /** A veil across the whole bore. */
  const across = (d: number, patch: number) =>
    solid(
      [
        [-WALL, 0, d],
        [WALL, 0, d],
        [WALL, SOFFIT, d],
        [-WALL, SOFFIT, d],
      ],
      patch
    );
  const lamp = (d: number) => {
    for (const side of [-1, 1]) {
      const x = side * LAMP_X;
      const back = side * (WALL - 0.03);
      const [y0, y1] = [LAMP_Y - 0.11, LAMP_Y + 0.09];
      const [near, far] = [d - 0.62, d + 0.62];
      const glow = 1.5;
      const [gu, gv] = [PATCH.glow, PATCH_ROW];
      // Its glow in the air, then the lens: its face, its underside and its near end.
      quad(
        [x - glow, LAMP_Y - glow, near, gu - 13, gv - 13],
        [x + glow, LAMP_Y - glow, near, gu + 13, gv - 13],
        [x + glow, LAMP_Y + glow, near, gu + 13, gv + 13],
        [x - glow, LAMP_Y + glow, near, gu - 13, gv + 13]
      );
      const face = (corners: readonly (readonly [number, number, number])[]) =>
        solid(corners, PATCH.lens);
      face([
        [x, y0, near],
        [x, y0, far],
        [x, y1, far],
        [x, y1, near],
      ]);
      face([
        [x, y0, near],
        [back, y0, near],
        [back, y0, far],
        [x, y0, far],
      ]);
      face([
        [x, y0, near],
        [back, y0, near],
        [back, y1, near],
        [x, y1, near],
      ]);
    }
  };

  if (LIT_THROUGH) {
    const { x, y, w, h } = FAR_END;
    quad(
      [-WALL, 0, GLOOM_END, x + 0.5, y + 0.5],
      [WALL, 0, GLOOM_END, x + w - 0.5, y + 0.5],
      [WALL, SOFFIT, GLOOM_END, x + w - 0.5, y + h - 0.5],
      [-WALL, SOFFIT, GLOOM_END, x + 0.5, y + h - 0.5]
    );
  } else across(GLOOM_END, PATCH.black);
  const cuts = [0];
  for (let d = VEIL_START; d < GLOOM_END; d += VEIL_STEP) cuts.push(d);
  for (let i = cuts.length - 1; i >= 0; i -= 1) {
    const near = cuts[i];
    const far = cuts[i + 1] ?? GLOOM_END;
    for (const strip of Object.keys(STRIPS) as Strip[]) skin(strip, near, far);
    // A lamp belongs to the slice its near end is in.
    for (const d of [...TUNNEL_LAMPS].reverse()) if (d - 0.62 >= near && d - 0.62 < far) lamp(d);
    if (near > 0) across(near, PATCH.veil);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * finHills: the air in front of the dark. The skin took no fog while the stone round
 * it did, so from 150 m off the mouth was a black box hung in blue air. It is blended
 * premultiplied, so each layer takes only its own share of the air's colour: however
 * many veils lie over one another, the pixel ends as `dark x (1 - fog) + air x fog`,
 * once. From `from` metres the hill behind stands in a little more air than the chunk's
 * (`HILL_BACKDROP_AIR`) and so does its mouth. Driving in, nothing changes: nearer
 * than 45 m there is no air in it at all.
 */
const GLOOM_AIR = artOn('finHills');
const GLOOM_AIR_FAR = { from: 90, to: 320, share: 0.2 } as const;
export const GLOOM_AIR_KEY = 'millos-road-tunnel-gloom-air-v1';
/** The skin lies 2 cm over the lining, less than the depth buffer tells apart from afar. */
const GLOOM_NEARER = { from: 80, to: 160, share: 0.001 } as const;

function airOverGloom(material: THREE.MeshBasicMaterial): void {
  material.fog = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  mvPosition.xyz *= 1.0 - ${GLOOM_NEARER.share.toFixed(4)}
    * smoothstep(${GLOOM_NEARER.from.toFixed(1)}, ${GLOOM_NEARER.to.toFixed(1)}, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
  vec3 gloomLight = gl_FragColor.rgb;
#endif
#include <fog_fragment>
#ifdef USE_FOG
  vec3 gloomAir = 1.0 - (1.0 - fogFactor) * (1.0 - ${GLOOM_AIR_FAR.share.toFixed(2)}
    * smoothstep(${GLOOM_AIR_FAR.from.toFixed(1)}, ${GLOOM_AIR_FAR.to.toFixed(1)}, vFogDepth));
  gloomAir *= smoothstep(45.0, 100.0, vFogDepth);
  gl_FragColor.rgb = gloomLight * (1.0 - gloomAir) + fogColor * gloomAir * gl_FragColor.a;
#endif`
    );
  };
  material.customProgramCacheKey = () => GLOOM_AIR_KEY;
}

let made: { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial } | undefined;

/** Both tunnels' skin, made when the first of them is. */
export function roadTunnelGloom() {
  made ??= {
    geometry: createGloomGeometry(),
    material: new THREE.MeshBasicMaterial({
      map: createGloomPicture(),
      color: new THREE.Color(RANGE, RANGE, RANGE),
      side: THREE.DoubleSide,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
      polygonOffsetUnits: POLYGON_OFFSET.standard.units,
    }),
  };
  if (GLOOM_AIR && !made.material.fog) airOverGloom(made.material);
  return made;
}

/** The bore's centre dashes on its own raised road, in step with the valley road's. */
export function createBoreDashes(from: number, to: number): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const normal: number[] = [];
  // endFarm: the edge lines from the carriageway's lead to where the lit picture has them. They
  // ended at the approach and began again inside, a car's length further on.
  if (LIT_THROUGH)
    for (const side of [-1, 1])
      for (let near = -from - 2.5; near > -2.5; near -= 2.5)
        for (const [k, z] of [
          [-1, near],
          [1, near],
          [1, near - 2.5],
          [-1, near],
          [1, near - 2.5],
          [-1, near - 2.5],
        ]) {
          position.push(side * EDGE_LINE + k * 0.07, 0, z);
          uv.push(k * 0.28 + 0.5, (z + 2.5) / 5);
          normal.push(0, 1, 0);
        }
  for (let middle = Math.ceil((from - 2.5) / 10) * 10; middle - 2.5 < to; middle += 10) {
    const near = -Math.max(from, middle - 2.5);
    const far = -Math.min(to, middle + 2.5);
    if (near <= far) continue;
    for (const [x, z] of [
      [-0.125, near],
      [0.125, near],
      [0.125, far],
      [-0.125, near],
      [0.125, far],
      [-0.125, far],
    ]) {
      position.push(x, 0, z);
      uv.push(x * 4 + 0.5, (z + 2.5) / 5);
      normal.push(0, 1, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return geometry;
}
