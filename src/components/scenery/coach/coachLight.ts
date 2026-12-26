import * as THREE from 'three';
import { createLinearDataTexture } from '../../../utils/textureGenerator';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { LAMP, SKY, type HallParts } from '../stationHallLight';
import { COACH } from './coachLayout';
import { FORECOURT_FINISH } from '../../exterior/forecourtFinish';

/**
 * The light inside the coaches (D15), worked out once at each corner, as in the
 * station's rooms: what the lamps give along u of a two-by-two light map, what
 * the sky gives through the windows along v. Turning either up or down is four
 * texels; no lamp is added to the scene and no shader is new.
 */
export type LightAt = (at: THREE.Vector3, n: THREE.Vector3) => readonly [lamp: number, sky: number];

/** The paint is held down: the open sky's fill reaches in here as if there were no roof. */
const FILL = 0.4;

const { smoothstep } = THREE.MathUtils;
/** Squared distance to a light, how far the surface faces it, and how far it is overhead. */
const seen = { d2: 0, facing: 0, up: 0 };
function look(x: number, y: number, z: number, at: THREE.Vector3, n: THREE.Vector3) {
  const dx = x - at.x;
  const dy = y - at.y;
  const dz = z - at.z;
  seen.d2 = dx * dx + dy * dy + dz * dz;
  const d = Math.sqrt(seen.d2 + 0.0004);
  seen.facing = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d);
  seen.up = dy / d;
}
/** Metres along the coach past which one bay's lamp or window tells no more. */
const REACH = 3;

/** Opal bowls down the middle of the ceiling, metres along the coach. */
export const CEILING_LAMPS = [-6.28, -3.8, 0, 3.8, 6.28] as const;

/** Light in a coach, in its own metres. */
export const saloonLight: LightAt = (at, n) => {
  const saloon = Math.abs(at.z) < COACH.partition;
  let lamp = 0.045;
  for (const z of CEILING_LAMPS) {
    if (Math.abs(z) < COACH.partition !== saloon) continue;
    look(0, 3.6, z, at, n);
    lamp += (0.42 * (0.12 + seen.facing) * (seen.up > 0 ? 1 : 0.5)) / (1 + seen.d2);
  }
  let sky = 0.03;
  for (const z of COACH.bays) {
    if (Math.abs(z - at.z) > REACH) continue;
    for (let side = -1; side <= 1; side += 2) {
      if (saloon) {
        look(side * COACH.lamp.x, COACH.lamp.y + 0.3, z, at, n);
        // A shaded lamp: down on the cloth and up on the wall, less to the sides.
        if (seen.d2 < 5)
          lamp +=
            (0.085 * (0.4 + 0.6 * Math.abs(seen.up)) * (0.15 + seen.facing)) / (0.09 + seen.d2);
      }
      look(side * COACH.side, 2.65, z, at, n);
      const leaves = Math.abs(side * COACH.side - at.x) / Math.sqrt(seen.d2 + 0.0004);
      sky += (1.2 * leaves * (seen.facing + 0.07)) / (3.2 * seen.d2 + 1.2);
    }
  }
  // Less in the angles of the floor, under the seats and tables, and below the sill.
  let open = 0.55 + 0.45 * smoothstep(at.y - COACH.floor, 0, 0.75);
  if (n.y < -0.5 && at.y < COACH.floor + 1) open *= 0.45;
  if (at.y < COACH.floor + 0.42 && Math.abs(at.x) > COACH.seat.x0) open *= 0.5;
  return [lamp * open, sky * open];
};

/** Lights finished parts. `lit` answers for the place; a part's own `glow` and `fire` win. */
export function lightInside(
  parts: HallParts,
  lit: LightAt,
  name: string,
  fill = FILL
): THREE.BufferGeometry {
  const geometry = parts.finish({ keepIndices: true });
  geometry.setAttribute('uv1', lightOf(geometry, lit, fill));
  geometry.name = name;
  return geometry;
}

const half = (value: number) => 0.25 + 0.5 * Math.min(1, value);

export function lightOf(
  geometry: THREE.BufferGeometry,
  lit: LightAt,
  fill: number
): THREE.BufferAttribute {
  const { position, normal, color, uv } = geometry.attributes;
  const light = new Float32Array(position.count * 2);
  const at = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const glow = uv?.getX(i) ?? 0;
    const fire = uv?.getY(i) ?? 0;
    if (glow > 0 || fire > 0) {
      light[2 * i] = half(Math.max(glow, fire));
      light[2 * i + 1] = half(fire > 0 ? fire * 1.5 : glow * 0.16);
      continue;
    }
    const [lamp, sky] = lit(at.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i));
    color.setXYZ(i, color.getX(i) * fill, color.getY(i) * fill, color.getZ(i) * fill);
    light[2 * i] = half(lamp);
    light[2 * i + 1] = half(sky);
  }
  return new THREE.BufferAttribute(light, 2);
}

const texels = new Uint8Array(16).fill(255);
export const COACH_LIGHT_MAP = createLinearDataTexture(texels, 2, 2);
COACH_LIGHT_MAP.wrapS = COACH_LIGHT_MAP.wrapT = THREE.ClampToEdgeWrapping;
COACH_LIGHT_MAP.minFilter = COACH_LIGHT_MAP.magFilter = THREE.LinearFilter;
COACH_LIGHT_MAP.generateMipmaps = false;
COACH_LIGHT_MAP.channel = 1;
export const COACH_LIGHT_STRENGTH = 58;

/**
 * The coaches' and the goods wagon's paint: the train's own, washed, so without the
 * rain's run-off that streaks a standing wall.
 */
export const WASHED_PAINT = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'railway-coach-paint',
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.14,
    envMapIntensity: 1.32,
  }),
  'painted',
  { objectSpace: 1, weatherWet: true, streak: 0 }
);

/** Everything built into a coach or a wagon, from inside. */
export const COACH_INSIDE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'railway-coach-inside',
    vertexColors: true,
    roughness: 0.62,
    lightMap: COACH_LIGHT_MAP,
    lightMapIntensity: COACH_LIGHT_STRENGTH,
  }),
  'painted',
  { objectSpace: 1, streak: 0 }
);

/** Whoever and whatever travels: skin, cloth and leather, with no paint's wear on them. */
export const PASSENGER_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'railway-passengers',
  vertexColors: true,
  roughness: 0.74,
  side: THREE.DoubleSide,
  lightMap: COACH_LIGHT_MAP,
  lightMapIntensity: COACH_LIGHT_STRENGTH,
});

let lampNow = -1;
let skyNow = -1;
/** How far the lamps are turned up and how bright the sky is, each 0 to 1. */
export function setCoachLight(lamps: number, sky: number): void {
  const lamp = Math.round(THREE.MathUtils.clamp(lamps, 0, 1) * 200);
  const day = Math.round(THREE.MathUtils.clamp(sky, 0, 1) * 200);
  if (lamp === lampNow && day === skyNow) return;
  lampNow = lamp;
  skyNow = day;
  // Halved, so that the corner where both are full still fits in a byte.
  for (let i = 0; i < 4; i++)
    for (let c = 0; c < 3; c++)
      texels[4 * i + c] = Math.round(
        ((i & 1 ? (LAMP[c] * lamp) / 200 : 0) + (i & 2 ? (SKY[c] * day) / 200 : 0)) / 2
      );
  COACH_LIGHT_MAP.needsUpdate = true;
}
/** Lamps burn low by day and are turned up as the sky goes. */
// ART finForecourt: 0.2 goes when finForecourt is on for good.
const LAMPS_BY_DAY = FORECOURT_FINISH.lanterns ? 0.06 : 0.2;
const SKY_SHARE = 0.62;
export function lightCoachAt(hour: number, lampLevel: number): void {
  const safe = Number.isFinite(hour) ? hour : 12;
  const sky = smoothstep(safe, 5.2, 8) * (1 - smoothstep(safe, 16.6, 19.6));
  const lit = LAMPS_BY_DAY + (1 - LAMPS_BY_DAY) * Math.max(lampLevel, 1 - sky);
  setCoachLight(lit, sky * SKY_SHARE);
}
lightCoachAt(12, 0);
