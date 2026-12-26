/**
 * What the birds do to the water they swim on (art entry G5): the V behind each, the
 * rings where one dabbles, the dark under it and its image in the surface.
 *
 * The disturbance picture (WaterDisturbance.tsx) has three squares of 12 m for birds.
 * They used to lie still; here each goes with a party of birds, the three nearest the
 * eye, by whole texels so that the crests stay where they are in the world.
 */
import * as THREE from 'three';
import type { Bird, BirdPlace } from '../Waterfowl';
import type { WakePatch } from '../waterfowlWake';
import { createFowlPlace, fowlAt, fowlStill, type FowlBird, type FowlPlace } from './fowlCourse';
import { fowlFlocks } from './fowlFlocks';
import { FOWL_CLOCK } from './fowlClock';

const TILES = 3;
/** How many birds stand in the water's mirror at once. */
const MIRRORED = 6;

export const FOWL_WATER = {
  /** x, z of a square's middle, and whether it is in use. */
  uFowlTile: { value: Array.from({ length: TILES }, () => new THREE.Vector4(0, 0, 0, 0)) },
  /** x, z, sine and cosine of the heading. */
  uFowl: { value: Array.from({ length: MIRRORED }, () => new THREE.Vector4(0, -1e4, 0, 1)) },
  /** Size (1 a swan), how far the neck stands up, height of the water, plumage: 1 white, 0 brown. */
  uFowlLook: { value: Array.from({ length: MIRRORED }, () => new THREE.Vector4(1, 0, 0, 1)) },
};

export const FOWL_WATER_UNIFORMS_GLSL = /* glsl */ `
        uniform vec4 uFowlTile[${TILES}];
        uniform vec4 uFowl[${MIRRORED}];
        uniform vec4 uFowlLook[${MIRRORED}];
        // A bird as the ray that leaves the water meets it: an oval body, a neck and a head.
        vec4 millosFowl(vec3 from, vec3 ray, float pixel, vec3 lit) {
          vec4 seen = vec4(0.0);
          for (int i = 0; i < ${MIRRORED}; i++) {
            vec4 bird = uFowl[i], look = uFowlLook[i];
            vec2 p = from.xz - bird.xy;
            float size = look.x;
            float on = -dot(p, ray.xz);
            if (dot(p, p) > 30.0 * size * size || on < -0.7 * size || abs(from.y - look.z) > 0.12) continue;
            // Metres of a swan, in the bird's own frame: right, up, ahead.
            vec3 o = vec3(p.x * bird.w - p.y * bird.z, 0.0, p.x * bird.z + p.y * bird.w) / size;
            vec3 r = vec3(ray.x * bird.w - ray.z * bird.z, max(ray.y, 0.02), ray.x * bird.z + ray.z * bird.w);
            float soft = 0.035 + (0.6 * pixel + 0.05 * max(on, 0.0)) / size;
            vec3 radii = vec3(0.24, 0.23, 0.56);
            vec3 c = (o - vec3(0.0, 0.13, -0.07)) / radii, d = r / radii;
            float t = max(-dot(c, d) / dot(d, d), 0.0);
            vec3 hit = c + d * t;
            float cover = 1.0 - smoothstep(1.0 - soft * 2.4, 1.0 + soft * 2.4, length(hit));
            vec3 white = mix(vec3(0.20, 0.13, 0.075), vec3(0.80, 0.78, 0.71), look.w);
            // The underside is what the water sees: greyer than the back.
            vec3 body = white * lit * (0.52 + 0.34 * clamp(hit.y + 0.4, 0.0, 1.0));
            seen = vec4(mix(seen.rgb, body, cover), max(seen.a, cover));
            // Neck and head: a post that thickens at its top, bill ahead.
            vec2 q = o.xz - vec2(0.0, look.y > 0.5 ? 0.27 : 0.33);
            float run = max(dot(r.xz, r.xz), 1e-4);
            float s = max(-dot(q, r.xz) / run, 0.0);
            vec3 at = vec3(q.x, 0.0, q.y) + r * s;
            float tall = 0.42 + 0.42 * look.y;
            float head = smoothstep(tall - 0.17, tall - 0.11, at.y);
            float reach = max(abs(at.x) , abs(at.z - 0.07 * head)) - mix(0.055, 0.085, head) - 0.07 * (1.0 - look.y);
            float neck = (1.0 - smoothstep(-soft, soft, reach)) * (1.0 - smoothstep(-soft, soft, at.y - tall))
              * step(0.0, at.y);
            seen = vec4(mix(seen.rgb, white * lit * 0.8, neck), max(seen.a, neck));
            float bill = (1.0 - smoothstep(-soft, soft, length(vec3(at.x, at.y - tall + 0.075, (at.z - 0.2) * 0.6)) - 0.05));
            seen = vec4(mix(seen.rgb, vec3(0.62, 0.20, 0.035) * lit, bill * 0.9), max(seen.a, bill * 0.9));
          }
          return seen;
        }
`;

/** In place of the one still square a fragment used to lie in: whatever squares it lies in now. */
export const FOWL_TILES_GLSL = /* glsl */ `
            for (int i = 0; i < ${TILES}; i++) {
              vec2 patchUV = (waterCoord - uFowlTile[i].xy) / 12.0;
              float reach = max(abs(patchUV.x), abs(patchUV.y));
              if (reach >= 0.49 || uFowlTile[i].z <= 0.0) continue;
              vec2 quadrant = vec2(i == 1 ? 1.0 : 0.0, i == 2 ? 1.0 : 0.0);
              vec4 wakeSample = textureLod(uWakeTile, (patchUV + 0.5 + quadrant) * 0.5, 0.0);
              float spread = tideGain * (1.0 - smoothstep(0.40, 0.49, reach))
                * (1.0 - smoothstep(0.08, 0.24, tideFootprint));
              slope += (wakeSample.rg - 128.0 / 255.0) * 0.44 * spread;
              birdShade = max(birdShade, wakeSample.a * spread);
              birdCrest = max(birdCrest, wakeSample.b * spread);
            }
`;

/** Over the finished water, before the crests catch their light. */
export const FOWL_MIRROR_GLSL = /* glsl */ `
          if (uRippleDetail > 0.0 && reflected.y > 0.0) {
            vec3 calmRay = normalize(mix(reflect(-viewDirection, normalize(vWorldNormal)), reflected, 0.55));
            vec4 bird = millosFowl(vWorldPosition, calmRay, length(fwidth(waterCoord)),
              vec3(bodyLight * 0.78) + uSunColour * 0.34 * uDaylight);
            colour = mix(colour, mix(colour * 0.82, bird.rgb, max(0.34, reflectance)), bird.a);
          }
`;

interface Party {
  readonly birds: readonly { readonly bird: FowlBird; readonly wake: Bird }[];
  x: number;
  z: number;
  far: number;
}

const read = createFowlPlace();
const where = (bird: FowlBird, time: number, out: FowlPlace) =>
  (FOWL_CLOCK.still ? fowlStill : fowlAt)(bird, time, out);
/** A bird as the wake asks for it: where, whither and how fast through the water. */
function swimmer(bird: FowlBird): Bird {
  return {
    x: 0,
    z: 0,
    yaw: 0,
    r: 0,
    phase: 0,
    rate: 0,
    atStart: 0,
    tall: bird.kind === 'swan',
    at(time: number, out: BirdPlace) {
      where(bird, time, read);
      out.x = read.x;
      out.z = read.z;
      out.heading = read.heading;
      out.speed = read.speed * (1 - read.ashore);
      return out;
    },
  };
}

let parties: Party[] | undefined;
function allParties(): Party[] {
  if (parties) return parties;
  parties = [];
  for (const { water, birds } of fowlFlocks()) {
    // The village's pond has a water of its own (NaturalDuckPond.tsx); geese graze.
    if (water === 'village') continue;
    for (const course of new Set(birds.map((bird) => bird.course))) {
      const those = birds.filter((bird) => bird.course === course && bird.kind !== 'goose');
      if (those.length)
        parties.push({
          birds: those.map((bird) => ({ bird, wake: swimmer(bird) })),
          x: 0,
          z: 0,
          far: 0,
        });
    }
  }
  return parties;
}

type Ring = (tile: number, x: number, z: number, r: number, energy: number, air: number) => void;
export interface FowlTide {
  /** Texels to a metre. */
  readonly scale: number;
  /** Middle of each square, which this moves, and the squares as the wake writes them. */
  readonly tiles: [number, number][];
  readonly patchOf: (tile: number) => WakePatch;
  readonly ring: Ring;
  readonly layWake: (patch: WakePatch, bird: Bird, time: number, gain: number) => void;
}

const _then: FowlPlace = createFowlPlace();
/** Puts the squares under the three nearest parties. A number for where they lie; 0 when none is near. */
export function moveFowlTiles(tide: FowlTide, camera?: THREE.Vector3): number {
  const all = allParties();
  const t = FOWL_CLOCK.seconds;
  for (const party of all) {
    party.x = party.z = 0;
    // Four seconds back: a wake lies behind its bird.
    for (const { bird } of party.birds) {
      where(bird, t - 4, _then);
      party.x += _then.x / party.birds.length;
      party.z += _then.z / party.birds.length;
    }
    party.far = camera
      ? Math.hypot(camera.x - party.x, camera.z - party.z, camera.y)
      : Math.abs(party.x) * 1e-3;
  }
  all.sort((a, b) => a.far - b.far);
  let laid = 0;
  for (let i = 0; i < TILES; i++) {
    const party = all[i];
    const on = party && party.far < 65;
    const uniform = FOWL_WATER.uFowlTile.value[i];
    uniform.z = on ? 1 : 0;
    if (!on) continue;
    tide.tiles[i][0] = uniform.x = Math.round(party.x * tide.scale) / tide.scale;
    tide.tiles[i][1] = uniform.y = Math.round(party.z * tide.scale) / tide.scale;
    laid = laid * 1.37 + 1e4 + uniform.x + uniform.y * 0.071;
  }
  return laid;
}

/** Strokes of the feet, and what a bird with its head down does to the water. */
const BEAT = 1.25;
/** Lays the wakes of those parties into the picture; the squares are clean before. */
export function layFowlTide(tide: FowlTide, vee: number): void {
  const t = FOWL_CLOCK.seconds;
  const all = allParties();
  for (let i = 0; i < TILES; i++) {
    if (!FOWL_WATER.uFowlTile.value[i].z) continue;
    const patch = tide.patchOf(i);
    for (const { bird, wake } of all[i].birds) {
      const big = bird.kind === 'swan';
      where(bird, t, _then);
      const afloat = 1 - _then.ashore;
      if (afloat > 0) {
        // The dark of the hull on the water, longer than wide.
        const sin = Math.sin(_then.heading),
          cos = Math.cos(_then.heading);
        for (const along of big ? [-0.22, 0.14] : [-0.09, 0.07])
          tide.ring(
            i,
            _then.x + sin * along,
            _then.z + cos * along,
            big ? 0.42 : 0.24,
            0,
            -240 * afloat
          );
      }
      const beat = t / BEAT + bird.who * 0.37;
      for (let n = 0; n < 4; n++) {
        const age = (beat - Math.floor(beat) + n) * BEAT;
        where(bird, t - age, _then);
        const busy =
          _then.act === 'upend' ? 104 : _then.act === 'dip' ? 72 : _then.act === 'preen' ? 34 : 0;
        const energy =
          (busy * Math.min(1, _then.into, _then.left) + 90 * Math.min(0.2, _then.speed)) *
          (1 - _then.ashore) *
          (big ? 1 : 0.8);
        if (energy < 1) continue;
        const fade = (1 - age / (4 * BEAT)) ** 2 * Math.min(1, age * 4);
        tide.ring(i, _then.x, _then.z, (big ? 0.26 : 0.15) + age * 0.42, energy * fade, 0);
      }
      if (vee > 0) tide.layWake(patch, wake, t, vee);
    }
  }
}

/** Sets the birds that the water mirrors now: the nearest that float, by the shown moment. */
export function mirrorFowl(camera: THREE.Vector3): void {
  let n = 0;
  const { uFowl, uFowlLook } = FOWL_WATER;
  for (const party of allParties()) {
    if (party.far > 70) continue;
    for (const { bird } of party.birds) {
      if (n === MIRRORED) break;
      where(bird, FOWL_CLOCK.seconds, _then);
      if (_then.ashore > 0.5) continue;
      if (Math.hypot(camera.x - _then.x, camera.z - _then.z) > 60) continue;
      const busy = _then.act === 'sleep' || _then.act === 'upend' || _then.act === 'dip';
      const down = busy ? Math.min(1, _then.into, _then.left) : 0;
      uFowl.value[n].set(_then.x, _then.z, Math.sin(_then.heading), Math.cos(_then.heading));
      uFowlLook.value[n].set(
        bird.kind === 'swan' ? 1 : 0.56,
        bird.kind === 'swan' ? 1 - down : 0,
        bird.course.level,
        bird.kind === 'swan' ? 1 : 0
      );
      n++;
    }
  }
  for (; n < MIRRORED; n++) uFowl.value[n].set(0, -1e4, 0, 1);
}
