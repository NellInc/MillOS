/**
 * The shops keep hours (finShops): lit while they trade, and after closing dark but for
 * one small bulb at the back. The flats above, the windows' own rooms and the lantern
 * under the arch go by the street lamps as before.
 *
 * What stands in a shop is lit from the lamps over it, so a loaf has a bright top and a
 * dark side, and the back of the room is darker than the window. Every corner carries how
 * much of that light it gets, and where it is from the bulb.
 */
import * as THREE from 'three';
import { COMMUNITY_OPENING_HOURS } from '../../../constants/communityLayout';
import { artOn } from '../../../runtime/artSwitches';

export const SHOPS_KEEP_HOURS = artOn('finShops');

/** What a corner of the square's printed finish belongs to. */
export const MARK = { flat: 0, goods: 1, shell: 2, lamp: 3, shelf: 4 } as const;

/** Hours before opening that the lamps go on, and the ten minutes the last of them take. */
const LAMPS_ON = 0.3;
const FALL = 1 / 6;
const ease = (t: number) => {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
};

/** How far a shop's lamps are up at an hour of the day, 0 to 1. A pure function of the clock. */
export function shopLampsAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const { open, close } = COMMUNITY_OPENING_HOURS.shops;
  return Math.min(ease((h - open + LAMPS_ON) / 0.1), 1 - ease((h - close - 0.05) / FALL));
}

/** One number for every shop's room, whoever draws it. */
export const SHOP_LAMPS = { value: 1 };
/** By day the lamps have the street to hold up against; at night less will do. */
const SHOP_GLOW = { value: 1 };
export const setShopGlow = (streetLamps: number, wetSky = 0) => {
  SHOP_GLOW.value = 1.7 - 0.65 * streetLamps + 0.75 * wetSky;
};

/** A room in its own frame, the street side at z 0. */
export interface ShopRoom {
  readonly x0: number;
  readonly x1: number;
  readonly top: number;
  readonly back: number;
  /** Where the bulb hangs that is left on. */
  readonly bulb: readonly [number, number, number];
}

/** How far in from the street the lamps hang. */
const LAMP_ROW = -1.1;

const p = new THREE.Vector3(),
  lamp = new THREE.Vector3(),
  n = new THREE.Vector3(),
  turn = new THREE.Matrix3();

/**
 * Give a finished mesh its shop light: `shopLit` (lamplight, shade, 1 inside a shop),
 * `shopAt` (metres from the bulb) and `shopFront` (the way the window looks). `mark` says which corners are inside; `place` is where
 * the room's frame went.
 */
export function lightShopRoom(
  g: THREE.BufferGeometry,
  place: THREE.Matrix4,
  room: ShopRoom | undefined
): THREE.BufferGeometry {
  const { position, normal } = g.attributes;
  const mark = g.getAttribute('mark');
  const lit = new Float32Array(position.count * 3),
    at = new Float32Array(position.count * 3);
  const home = place.clone().invert();
  turn.getNormalMatrix(home);
  const front = new Float32Array(position.count * 2);
  p.set(0, 0, 1).transformDirection(place);
  for (let i = 0; i < front.length; i += 2) front.set([p.x, p.z], i);
  for (let i = 0; i < position.count; i++) {
    const kind = mark ? mark.getX(i) : MARK.flat;
    if (!room || kind === MARK.flat) {
      lit.set([1, 1, 0], i * 3);
      continue;
    }
    p.fromBufferAttribute(position, i).applyMatrix4(home);
    n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    if (kind === MARK.lamp) {
      // The shades and their bulbs go out with the shop.
      lit.set([1.15, 1, 1], i * 3);
      at.set([9, 9, 9], i * 3);
      continue;
    }
    const deep = Math.max(0, Math.min(1, p.z / room.back));
    const up = n.y > 0 ? 0.52 + 0.63 * n.y : 0.52 + 0.36 * n.y;
    let light = kind === MARK.shell ? 1.02 - 0.3 * deep : up * (1.18 - 0.5 * deep);
    if (kind === MARK.shelf) {
      // On the walls: lit from the row of lamps, which hangs a stride before them.
      lamp.set(p.x * 0.45, room.top - 0.5, LAMP_ROW).sub(p);
      const away = lamp.length();
      const faces = Math.max(0, n.dot(lamp) / away);
      light = (0.34 + 1.05 * faces) * Math.min(1.15, 1.75 / (0.75 + 0.5 * away));
    }
    // Daylight comes in at the window, and least of all to what faces down or in.
    const day = (1 - 0.5 * deep) * (0.72 + 0.28 * Math.max(-0.6, n.y) + 0.16 * Math.max(0, n.z));
    lit.set([light, Math.min(1, day), 1], i * 3);
    at.set([p.x - room.bulb[0], p.y - room.bulb[1], p.z - room.bulb[2]], i * 3);
  }
  g.setAttribute('shopLit', new THREE.BufferAttribute(lit, 3));
  g.setAttribute('shopAt', new THREE.BufferAttribute(at, 3));
  g.setAttribute('shopFront', new THREE.BufferAttribute(front, 2));
  g.deleteAttribute('mark');
  return g;
}

/** The shop's light on a material whose glow is a picture. Its geometry has been through `lightShopRoom`. */
export function keepShopHours(
  material: THREE.MeshStandardMaterial,
  lamps: THREE.IUniform<number> = SHOP_LAMPS
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShopLamps = lamps;
    shader.uniforms.uShopGlow = SHOP_GLOW;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 shopLit;
attribute vec3 shopAt;
attribute vec2 shopFront;
varying vec3 vShopLit;
varying vec3 vShopAt;
varying vec2 vShopFront;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShopLit = shopLit;
vShopAt = shopAt;
vShopFront = shopFront;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uShopLamps;
uniform float uShopGlow;
varying vec3 vShopLit;
varying vec3 vShopAt;
varying vec2 vShopFront;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// With its lamps out a shop is a dark room behind glass, whatever the street has.
diffuseColor.rgb *= mix( 1.0, vShopLit.y * mix( 0.5, 1.0, uShopLamps ), vShopLit.z );`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  // After closing: next to nothing, and a warm patch round the bulb.
  float shut = 0.045 + 0.62 * exp( -1.9 * dot( vShopAt, vShopAt ) );
  float glow = mix( shut * min( 1.0, vShopLit.x + 0.3 ), vShopLit.x * uShopGlow, uShopLamps );
  // Lamps of a warm white, so that bread is brown and paper is not orange.
  totalEmissiveRadiance *= mix( vec3( 1.0 ), glow * vec3( 0.92, 1.0, 1.24 ), vShopLit.z );
}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  // The sun comes in at the window or not at all: the walls behind cast no shadow in here.
  vec3 sun = inverseTransformDirection( directionalLights[ 0 ].direction, viewMatrix );
  float comesIn = 0.75 * smoothstep( 0.05, 0.4, dot( sun.xz, vShopFront ) );
  float inside = mix( 1.0, comesIn, vShopLit.z );
  reflectedLight.directDiffuse *= inside;
  reflectedLight.directSpecular *= inside;
}
#endif`
      );
  };
  material.customProgramCacheKey = () => 'shop-hours-2';
  return material;
}
