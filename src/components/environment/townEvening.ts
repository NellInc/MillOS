/**
 * THE HILL TOWN'S EVENING (E12). After dark the town was a scatter of pale grey
 * chips: moonlit render, and the glow of every second window spread thin over its
 * whole bay, then washed grey by the haze. A far window is not a grey bay, it is
 * a small warm point in a dark wall.
 *
 * Here each lit window keeps its place and its colour however far off it is, the
 * walls round it go down into the dusk, and a lamp here and there warms the foot of
 * a street. How many windows are lit follows the hour: most at supper, one in four
 * at ten, hardly one in the small hours, a few early risers before dawn. A window
 * has its own moment, so they go on and out one by one.
 *
 * A coat over the town's own material: no draw, no light, nothing by day.
 */
import type * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';

const EVENING = visualTerm('artE12town');
// ART E12: this and its two tests go when E12 is on for good.
const ON = artOn('E12');

/** Hour (past midnight counted on from 24) and the share of windows lit at it. */
const WAKE: ReadonlyArray<readonly [number, number]> = [
  [4.5, 0.05],
  [6, 0.26],
  [7.5, 0.16],
  [16.5, 0.1],
  [18.75, 0.42],
  [20.5, 0.42],
  [22, 0.3],
  [23.5, 0.13],
  [25, 0.05],
  [28.5, 0.05],
];

/** The share of the town's windows that are lit at an hour of the day. */
export function windowsLit(gameTime: number): number {
  const hour = (((Number.isFinite(gameTime) ? gameTime : 12) % 24) + 24) % 24;
  const at = hour < WAKE[0][0] ? hour + 24 : hour;
  for (let i = 1; i < WAKE.length; i++) {
    const [to, share] = WAKE[i];
    const [from, before] = WAKE[i - 1];
    if (at <= to) return before + ((share - before) * (at - from)) / (to - from);
  }
  return WAKE[0][1];
}

const uTownWake = { value: 0.3 };
/** Written by the town when the clock moves. */
export function setTownHour(gameTime: number): void {
  if (ON) uTownWake.value = windowsLit(gameTime);
}

/**
 * endTown: none of it. The town has no lamp posts, and in its streets every pool of light
 * lay on a wall with nothing there to throw it. What is lit is a window or a shop.
 */
const STREET_LAMPS = artOn('endTown')
  ? ''
  : /* glsl */ `
      // STREET LAMPS: three plots in five, its light on the walls beside it.
      vec2 plot = floor(vTownPos.xz / 12.0);
      vec2 post = (plot + 0.5) * 12.0 + (vec2(townHash(plot), townHash(plot + 9.0)) - 0.5) * 3.0;
      float reach = length(vec3(vTownPos.xz - post, (tf.y - 2.6) * 0.9)) / 4.6;
      float lampPool = 1.0 - smoothstep(0.0, 1.0, reach);
      lampPool *= lampPool * step(0.38, townHash(plot + 21.0));
      townGlow += tAlbedo * vec3(2.1, 0.98, 0.34) * lampPool * uTownLamp;
      townPoint += vec3(0.30, 0.14, 0.05) * lampPool * uTownLamp;`;
const GLOW_LINE =
  'townGlow = glowTint * glowMask * uTownLamp * mix(0.6, 1.2, townHash(vec2(floorId, bayId * 2.3)));';

const EVENING_GLOW = /* glsl */ `
    if (uTownEvening > 0.5 && uTownLamp > 0.001) {
      float townDark = min(uTownLamp / 1.45, 1.0);
      // WINDOWS: never narrower than the pixel that has to carry them.
      float awake = step(1.0 - uTownWake, townHash(vec2(bayId * 1.7 + townSeed * 91.0, floorId * 3.1 + 7.0)));
      vec2 paneHalf = max(vec2(ww - 0.09, 0.635), tw * 0.62);
      float paneV = up >= 0.0 ? ly - 1.575 : tf.y - 1.6;
      float paneIn = up >= 0.0 ? step(gf + floorId * storey + 2.3, tH - 0.4) : step(townKind, 1.5);
      float pane = townIn(lx, paneHalf.x, tw.x * 0.5) * townIn(paneV, paneHalf.y, tw.y * 0.5) * paneIn;
      // SHOPS: most are lit at supper, a public house here and there at ten.
      if (townKind > 6.5) { pane = glassMask * 0.5; awake = 1.0; }
      if (townKind > 0.5 && townKind < 1.5 && up < 0.0) {
        pane = glassMask * 0.62;
        awake = step(1.0 - min(1.0, uTownWake * 1.7), townHash(vec2(townSeed * 57.0, 3.0)));
      }
      // Bays finer than two pixels settle to what they come to together.
      pane = mix(pane, 0.18 * step(tf.y, tH - 0.4), smoothstep(0.45, 0.9, tw.x / bay));
      float curtain = townHash(vec2(floorId, bayId * 2.3));
      townPoint = glowTint * vec3(1.05, 0.68, 0.32) * pane * awake
        * uTownLamp * mix(0.45, 1.25, curtain);
      townGlow = townPoint * 1.25;${STREET_LAMPS}
      // Render in starlight is not a lit sheet of paper.
      tAlbedo *= mix(vec3(1.0), vec3(0.42, 0.46, 0.56), townDark);
    }`;

/** The haze takes the wall behind a lit window, and only some of the window. */
const EVENING_HAZE = /* glsl */ `
  gl_FragColor.rgb += townPoint * 0.34 * smoothstep(160.0, 420.0, length(vFogViewPosition));`;

/** Put the evening over the town's material. Off, the material is not touched. */
export function applyTownEvening(material: THREE.Material): void {
  if (!ON) return;
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uTownEvening = EVENING;
    shader.uniforms.uTownWake = uTownWake;
    let text = shader.fragmentShader;
    const put = (anchor: string, next: string) => {
      if (!text.includes(anchor)) throw new Error(`townEvening: "${anchor.slice(0, 40)}" is gone`);
      text = text.replace(anchor, () => next);
    };
    put(
      'vec3 townGlow = vec3(0.0);',
      'uniform float uTownEvening;\nuniform float uTownWake;\nvec3 townGlow = vec3(0.0);\nvec3 townPoint = vec3(0.0);'
    );
    put(GLOW_LINE, `${GLOW_LINE}\n${EVENING_GLOW}`);
    // The town's own haze is written after three's: this comes behind both.
    const last = text.lastIndexOf('}');
    text = `${text.slice(0, last)}\n#ifdef USE_FOG\n${EVENING_HAZE}\n#endif\n${text.slice(last)}`;
    shader.fragmentShader = text;
  };
  material.customProgramCacheKey = () =>
    `${key.call(material)}|evening-e12-v1${artOn('endTown') ? '-gas3' : ''}`;
  material.needsUpdate = true;
}
