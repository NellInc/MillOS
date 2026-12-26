import * as THREE from 'three';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';
import { millOn } from '../../constants/millFinish';

/**
 * MOVING STOCK (B3): one picture and one material for the wheat, meal and flour
 * behind every pane of glass in the mill, and for the lamp-lit rolls beside them.
 *
 * The picture is eight strips side by side, each seamless both ways and drawn
 * 3 mm to a texel. An instance says which strip it wears and how far that has
 * run (`stockRun`), so each machine starts and stops its own stock with no
 * texture upload and no second material.
 */
export const STOCK_STRIP = {
  wheat: 0,
  meal: 1,
  flour: 2,
  looseWheat: 3,
  looseMeal: 4,
  looseFlour: 5,
  /** Wheat falling as a sheet: drawn solid, its gaps in shade, so no hole can sparkle. */
  fallingWheat: 6,
  /** Nothing drawn: the part's own colours show. */
  plain: 7,
} as const;
const STRIPS = 8;
const ACROSS = 128;
const DOWN = 256;
/** Metres of falling stock in one height of the picture, and in the width of a strip. */
export const STOCK_METRES = { down: 0.768, across: 0.384 } as const;

type Rgb = readonly [number, number, number];
/** sRGB, as the eye reads them on a sack: a red English wheat, a branny meal, a cream flour. */
const BRIGHT = {
  wheatGap: [104, 70, 36],
  wheat: [200, 150, 82],
  wheatLight: [232, 196, 128],
  mealGap: [214, 186, 134],
  meal: [236, 214, 168],
  bran: [158, 102, 50],
  fallingGap: [112, 76, 40],
  falling: [186, 138, 76],
  fallingLight: [212, 170, 104],
  flour: [247, 240, 222],
} as const satisfies Record<string, Rgb>;
/**
 * The same stock as dull as grain is: little between its light and its dark, so that
 * twenty metres away it is one quiet column and not torn bark. What falls past the rolls
 * has the dark inside of the mill behind it for its gaps.
 */
const DULL: Record<keyof typeof BRIGHT, Rgb> = {
  wheatGap: [134, 108, 72],
  wheat: [172, 142, 96],
  wheatLight: [194, 168, 122],
  mealGap: [196, 182, 152],
  meal: [216, 206, 182],
  bran: [160, 122, 80],
  fallingGap: [47, 43, 35],
  falling: [166, 137, 92],
  fallingLight: [190, 164, 120],
  flour: [210, 204, 190],
};
// ART finMills: BRIGHT and the choice go when finMills is on for good
const CALM = millOn(2);
const TONE: Record<keyof typeof BRIGHT, Rgb> = CALM ? DULL : BRIGHT;

export function createStockPicture(): THREE.DataTexture {
  const width = STRIPS * ACROSS;
  const data = new Uint8Array(width * DOWN * 4);
  let seed = 97;
  const unit = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const put = (strip: number, x: number, y: number, [r, g, b]: Rgb, gain = 1, alpha = 255) => {
    const i = 4 * (width * ((y + DOWN) % DOWN) + strip * ACROSS + ((x + ACROSS) % ACROSS));
    data[i] = Math.min(255, r * gain);
    data[i + 1] = Math.min(255, g * gain);
    data[i + 2] = Math.min(255, b * gain);
    data[i + 3] = alpha;
  };
  const S = STOCK_STRIP;
  for (let y = 0; y < DOWN; y++)
    for (let x = 0; x < ACROSS; x++) {
      const a = (2 * Math.PI * x) / ACROSS;
      const b = (2 * Math.PI * y) / DOWN;
      put(S.wheat, x, y, TONE.wheatGap);
      // Meal and flour hang in the air stream in soft folds, never in a flat sheet.
      const fold = 0.5 * Math.sin(3 * a + 2 * b) + 0.3 * Math.sin(7 * a - 5 * b) + 0.2 * unit();
      put(S.meal, x, y, TONE.meal, 0.9 + 0.1 * fold);
      put(S.flour, x, y, TONE.flour, 0.93 + 0.07 * fold);
      for (const [strip, tone] of [
        [S.looseWheat, TONE.wheat],
        [S.looseMeal, TONE.meal],
        [S.looseFlour, TONE.flour],
      ] as const)
        put(strip, x, y, tone, 0.9, 0);
      put(S.fallingWheat, x, y, TONE.fallingGap);
      put(S.plain, x, y, [255, 255, 255]);
    }

  /**
   * How thick the stock lies at a place, 0 to 1: long clumps with thin places
   * between, seamless both ways, so that the eye has something to follow down.
   */
  const thick = (x: number, y: number) => {
    const a = (2 * Math.PI * x) / ACROSS;
    const b = (2 * Math.PI * y) / DOWN;
    return (
      0.5 + 0.3 * Math.sin(2 * b + 1.1 * Math.sin(a)) + 0.2 * Math.sin(3 * a - 3 * b + Math.sin(b))
    );
  };
  /** One grain or flake: an oval, leaning, lit from its upper left, creased if it is wheat. */
  const fleck = (
    strip: number,
    tone: (shade: number) => [Rgb, number],
    rx: number,
    ry: number,
    lean: number,
    crease: number,
    clumped = 0
  ) => {
    const cx = unit() * ACROSS;
    const cy = unit() * DOWN;
    if (clumped > 0 && unit() < clumped * (1 - thick(cx, cy))) return;
    const slant = (unit() - 0.5) * lean;
    const shade = unit();
    const reach = Math.ceil(ry + 1);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const u = (Math.floor(cx) + dx - cx + slant * dy) / rx;
        const v = (Math.floor(cy) + dy - cy) / ry;
        const round = 1 - u * u - v * v;
        if (round <= 0) continue;
        const [colour, gain] = tone(shade);
        const lit = 0.72 + 0.4 * round - 0.14 * u - (Math.abs(u) < 0.16 ? crease : 0);
        put(strip, Math.floor(cx) + dx, Math.floor(cy) + dy, colour, gain * lit);
      }
  };
  const wheat = (shade: number): [Rgb, number] =>
    shade > 0.7 ? [TONE.wheatLight, 0.94 + 0.1 * shade] : [TONE.wheat, 0.8 + 0.4 * shade];
  // ART finMills: 3.4, 3.6 and 0.7 go when finMills is on for good. Falling, a grain is drawn out.
  const [long, lean] = CALM ? [5.2, 0.3] : [3.4, 0.7];
  for (let i = 0; i < 4200; i++) fleck(S.wheat, wheat, 1.7, long, lean, 0.16);
  for (let i = 0; i < 2600; i++)
    fleck(S.looseWheat, wheat, 1.7, CALM ? long : 3.6, lean, 0.16, 1.45);
  // Falling, a grain is drawn out along its way; none is as pale as the light or as dark as a hole.
  const falling = (shade: number): [Rgb, number] =>
    shade > 0.62 ? [TONE.fallingLight, 0.9 + 0.06 * shade] : [TONE.falling, 0.84 + 0.2 * shade];
  // A loose curtain: streaks with the roll's steel between them.
  // ART finMills: the other goes when finMills is on for good
  if (CALM) for (let i = 0; i < 3400; i++) fleck(S.fallingWheat, falling, 1.4, 10, 0.03, 0, 1);
  else for (let i = 0; i < 3000; i++) fleck(S.fallingWheat, falling, 1.9, 6.5, 0.1, 0, 1.15);
  const branny = (shade: number): [Rgb, number] =>
    shade > 0.4 ? [TONE.bran, 0.8 + 0.5 * shade] : [TONE.mealGap, 0.9];
  for (let i = 0; i < 620; i++) fleck(S.meal, branny, 1.1, 1.9, 0.9, 0);
  const mealy = (shade: number): [Rgb, number] =>
    shade > 0.8 ? [TONE.bran, 1.1] : [TONE.meal, 0.86 + 0.16 * shade];
  for (let i = 0; i < 2600; i++) fleck(S.looseMeal, mealy, 1.8, 4.2, 0.6, 0, 1.45);
  for (let i = 0; i < 2600; i++)
    fleck(S.looseFlour, (shade) => [TONE.flour, 0.9 + 0.1 * shade], 1.9, 4.6, 0.5, 0, 1.45);
  return createColorDataTexture(data, width, DOWN);
}

/** The one picture everything wears. */
export const stockPicture = (): THREE.DataTexture =>
  getTexture(CALM ? 'moving-stock-v3' : 'moving-stock-v1', createStockPicture);

/** Straight from a lamp tube behind the door's top rail: down and out, at every machine alike. */
const LAMP_FROM = 'vec3( 0.0, 0.64, 0.768 )';

export interface StockFinish {
  readonly metalness?: number;
  readonly roughness?: number;
  /** The task lamp's light on it, warm. */
  readonly lamp: number;
  /** How bright the lamp's own reflection is: bare steel has one, grain has none. */
  readonly gleam?: number;
}

/**
 * The material: the picture's strip times the part's own colours, in the hall's
 * light, and the small warm lamp that every machine keeps behind its glass.
 * A scene light would be one more for every surface in the game to count; this
 * is one line in the parts that lamp can reach.
 */
export function createStockMaterial(map: THREE.DataTexture, finish: StockFinish) {
  const material = new THREE.MeshStandardMaterial({
    name: 'mill-moving-stock',
    map,
    vertexColors: true,
    alphaTest: 0.5,
    roughness: finish.roughness ?? 0.86,
    metalness: finish.metalness ?? 0,
  });
  const uStockLamp = { value: new THREE.Color('#ffdda6').multiplyScalar(finish.lamp) };
  const uStockGleam = { value: finish.gleam ?? 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uStockLamp, uStockGleam });
    shader.vertexShader =
      'attribute vec2 stockRun;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
     vMapUv = vec2( ( vMapUv.x + stockRun.x ) / ${STRIPS}.0, vMapUv.y + stockRun.y );`
      );
    shader.fragmentShader =
      'uniform vec3 uStockLamp;\nuniform float uStockGleam;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
  {
    vec3 stockUp = inverseTransformDirection( geometryNormal, viewMatrix );
    vec3 stockEye = inverseTransformDirection( geometryViewDir, viewMatrix );
    float stockLit = max( dot( stockUp, ${LAMP_FROM} ), 0.0 );
    float stockShine = max( dot( stockUp, normalize( ${LAMP_FROM} + stockEye ) ), 0.0 );
    reflectedLight.directDiffuse += diffuseColor.rgb * uStockLamp * ( 0.3 + 0.7 * stockLit );
    reflectedLight.directSpecular += diffuseColor.rgb * uStockLamp * uStockGleam * pow( stockShine, 36.0 );
  }`
      );
    // The loose grains round a column thin out as they come down to a pixel, and leave the
    // plain column under them: cut out one by one they flickered like flame.
    // ART finMills: the condition goes when finMills is on for good
    if (CALM)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `{
    float stockStrip = floor( vMapUv.x * ${STRIPS}.0 );
    vec2 stockTexels = fwidth( vMapUv ) * vec2( ${STRIPS * ACROSS}.0, ${DOWN}.0 );
    if ( stockStrip > 2.5 && stockStrip < 5.5 )
      diffuseColor.a -= smoothstep( 1.1, 2.4, max( stockTexels.x, stockTexels.y ) );
  }
  #include <alphatest_fragment>`
      );
  };
  material.customProgramCacheKey = () =>
    CALM ? 'millos-moving-stock-v2' : 'millos-moving-stock-v1';
  return material;
}

/** The per-instance strip and run of `count` pieces, all plain and still to begin with. */
export function stockRunAttribute(count: number): THREE.InstancedBufferAttribute {
  const run = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  for (let i = 0; i < count; i++) run.setX(i, STOCK_STRIP.plain);
  run.setUsage(THREE.DynamicDrawUsage);
  return run;
}
