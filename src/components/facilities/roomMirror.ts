/**
 * THE MIRRORS IN THE STAFF ROOMS (`finRooms`).
 *
 * They were grey boards, one with two painted strokes for a shine. Each now
 * carries a still, darkened picture of the room in front of it, drawn once from
 * the room's own furniture as seen from the glass. Where the picture is read
 * follows the eye: the reflected ray runs to the room's wall, floor or ceiling
 * and the picture is looked up in that direction, so walking past a mirror moves
 * the room in it. No second view of the scene is drawn. People are not in it.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import {
  FACILITY_CEILING,
  facilityRoom,
  roomInterior,
  type FacilityRoomId,
} from './facilityLayout';
import { ROOM_LIGHT } from './roomLight';

type V3 = readonly [number, number, number];
interface RoomMirror {
  readonly room: FacilityRoomId;
  /** The middle of the glass. */
  readonly at: V3;
  /** The way it faces. */
  readonly facing: V3;
  /** Half its picture's width at a distance of 1: more for a glass close to a corner. */
  readonly reach: number;
}

/** `endHall`: a picture sharp enough to stand before. */
const SHARP = artOn('endHall');

const lockers = roomInterior(facilityRoom('lockers'));
const toilets = roomInterior(facilityRoom('toilets'));
const accessible = roomInterior(facilityRoom('accessible-wc'));

/** The four, as `facilityGeometry.ts` hangs them. */
export const ROOM_MIRRORS: readonly RoomMirror[] = [
  { room: 'lockers', at: [lockers.maxX - 0.038, 1.2, -33.05], facing: [-1, 0, 0], reach: 1.6 },
  { room: 'lockers', at: [-20.44, 1.03, lockers.minZ + 0.062], facing: [0, 0, 1], reach: 1.6 },
  {
    room: 'toilets',
    at: [toilets.maxX - 0.75, 1.55, toilets.minZ + 0.036],
    facing: [0, 0, 1],
    // Beyond 65 degrees off its face the picture's edge is drawn out: nobody stands there.
    reach: SHARP ? 2.1 : 3.6,
  },
  {
    room: 'accessible-wc',
    at: [accessible.maxX - 0.03, 1.4, -30.275],
    facing: [-1, 0, 0],
    reach: 1.6,
  },
];

/** The wall's lower and upper colours with the height between them, the floor and the ceiling. */
const SHELL: Partial<Record<FacilityRoomId, readonly [string, number, string, string]>> = {
  lockers: ['#a7bcc0', 1.2, '#e3eaeb', '#aab8b1'],
  toilets: ['#e6e4de', 2.0, '#f4f1ea', '#aba69d'],
  'accessible-wc': ['#e6e4de', 2.0, '#f4f1ea', '#8398a3'],
};

/**
 * The wash room's glass hangs 0.75 m from a side wall, and what hangs on that wall close to the
 * glass lies far beyond the edge of a flat picture: a notice was folded along it. So this one is
 * drawn in together towards its edge: `far` is the slope there, `half` how soon it draws in.
 */
const BENT = { far: 8, half: 2 } as const;
const isBent = ({ room }: RoomMirror) => SHARP && room === 'toilets';
const bend = (slope: number) =>
  (slope * (BENT.far + BENT.half)) / (BENT.far * (Math.abs(slope) + BENT.half));
const unbend = (at: number) =>
  (at * BENT.far * BENT.half) / (BENT.far + BENT.half - Math.abs(at) * BENT.far);

/** The wall tiles (`metroTile` in `facilityTextures.ts`): metres, and how bright a joint is beside its tile. */
const TILE = { wide: 0.15, high: 0.075, joint: 0.0047, shade: 0.6, paint: '#f4f2ec' } as const;
/** How much of a span `foot` wide about `x` is joint, with one at every `step`. */
const jointAt = (x: number, step: number, foot: number) => {
  const d = Math.abs(x - Math.round(x / step) * step);
  const half = TILE.joint / 2;
  const span = Math.max(foot, 1e-4) / 2;
  return Math.max(0, Math.min(d + span, half) - Math.max(d - span, -half)) / (2 * span);
};

const SIZE = SHARP ? 768 : 384;
const NEAR = 0.12;

const _colour = new THREE.Color();
const linear = (hex: string): V3 => _colour.set(hex).toArray() as unknown as V3;

/** Clear things, and finishes whose colour is in their texture: `SHELL` has those. */
const UNSEEN = new Set(
  'glass mirror rug tile metro vinyl carpet oakBoards stipple ceilingGrid'.split(' ')
);
/** What a print looks like from across a room, in a mirror. */
const PAPER = linear('#cfc8b6');

const GLAZE = linear(TILE.paint);

/** Draws one mirror's view of its room into a square of the strip: linear colour. */
function drawView(
  mirror: RoomMirror,
  merged: ReadonlyMap<string, THREE.BufferGeometry>,
  out: Float32Array,
  size: number
) {
  const { at, facing, room, reach } = mirror;
  const box = roomInterior(facilityRoom(room));
  const right: V3 = [facing[2], 0, -facing[0]];
  const depth = new Float32Array(size * size);
  const bent = isBent(mirror);
  // Where a direction falls in the picture, in pixels, and the direction of each pixel's middle in
  // the units the triangles are filled in: pixels, or for a bent picture plain slopes made as large.
  const place = (slope: number) => ((bent ? bend(slope) : slope / reach) + 1) * 0.5 * size;
  const flatly = (slope: number) => (bent ? slope * size * 0.5 : place(slope));
  const slopes = Float64Array.from({ length: size }, (_, i) => {
    const at1 = ((i + 0.5) / size) * 2 - 1;
    return bent ? unbend(at1) : at1 * reach;
  });
  const middles = slopes.map((slope, i) => (bent ? flatly(slope) : i + 0.5));
  // The bare room: where each pixel's ray meets its walls, floor or ceiling.
  const [low, band, high, floor] = SHELL[room]!;
  const paint = {
    low: linear(low),
    high: linear(high),
    floor: linear(floor),
    top: linear('#f1ede4'),
  };
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = slopes[i],
        y = slopes[j];
      const ray = [facing[0] + right[0] * x, y, facing[2] + right[2] * x];
      const walls = [
        ((ray[0] > 0 ? box.maxX : box.minX) - at[0]) / (ray[0] || 1e-6),
        ((ray[1] > 0 ? FACILITY_CEILING : 0) - at[1]) / (ray[1] || 1e-6),
        ((ray[2] > 0 ? box.maxZ : box.minZ) - at[2]) / (ray[2] || 1e-6),
      ];
      const t = Math.min(...walls.map((d) => (d > 0 ? d : Infinity)));
      const up = at[1] + ray[1] * t;
      const flat = t === walls[1];
      const colour = flat
        ? ray[1] > 0
          ? paint.top
          : paint.floor
        : up < band
          ? paint.low
          : paint.high;
      // Walls gather shade toward the floor and the corners.
      const along = Math.min(
        Math.abs(at[0] + ray[0] * t - box.minX),
        Math.abs(at[0] + ray[0] * t - box.maxX),
        9
      );
      const tone = flat
        ? ray[1] > 0
          ? 0.62
          : 0.6
        : 0.55 + 0.25 * Math.min(1, along) * Math.min(1, up);
      // The room's own linings lie on these bare walls: let them win.
      depth.set([t + 0.02], j * size + i);
      out.set([colour[0] * tone, colour[1] * tone, colour[2] * tone], (j * size + i) * 3);
    }
  const middle = [(box.minX + box.maxX) / 2, FACILITY_CEILING, (box.minZ + box.maxZ) / 2];
  const px = [0, 0, 0],
    py = [0, 0, 0],
    pz = [0, 0, 0],
    ends = [0, 0, 0, 0, 0, 0];
  // Spot by spot: with one tone to a triangle each large wall was cut in two from corner to corner.
  const toneAt = (i: number, j: number, away: number, nx: number, ny: number, nz: number) => {
    const across = slopes[i] * away;
    const lx = middle[0] - at[0] - right[0] * across - facing[0] * away,
      ly = middle[1] - at[1] - slopes[j] * away,
      lz = middle[2] - at[2] - right[2] * across - facing[2] * away;
    return 0.34 + (0.46 * Math.max(0, nx * lx + ny * ly + nz * lz)) / Math.hypot(lx, ly, lz);
  };
  /** The tiles' joints at a spot of a wall, softened to the width of a pixel there. */
  const jointsAt = (i: number, j: number, away: number, nx: number, nz: number) => {
    const across = slopes[i] * away;
    const up = at[1] + slopes[j] * away;
    const run = Math.abs(nx) > Math.abs(nz) ? 2 : 0;
    const spot = at[run] + right[run] * across + facing[run] * away;
    // A wall straight across from the glass, or one beside it, seen aslant.
    const aslant = Math.abs(nx * facing[0] + nz * facing[2]) > 0.5 ? 1 : Math.abs(slopes[i]);
    const [wide, high] = [i, j].map((k) => {
      const next = Math.min(k + 1, size - 1);
      return away * (slopes[next] - slopes[next - 1]);
    });
    const course = Math.floor(up / TILE.high);
    const joint = Math.max(
      jointAt(up, TILE.high, high),
      jointAt(spot + (course % 2) * TILE.wide * 0.5, TILE.wide, wide / Math.max(aslant, 0.05))
    );
    return 1 - (1 - TILE.shade) * joint;
  };
  for (const [id, geometry] of merged) {
    const key = id.split(':')[1];
    const tiles = bent && key === 'metro';
    if (UNSEEN.has(key) && !tiles) continue;
    const p = geometry.getAttribute('position').array,
      n = geometry.getAttribute('normal').array,
      c = geometry.getAttribute('color').array;
    for (let i = 0; i < p.length; i += 9) {
      const cx = (p[i] + p[i + 3] + p[i + 6]) / 3,
        cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3,
        cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      if (cx < box.minX - 0.1 || cx > box.maxX + 0.1 || cz < box.minZ - 0.1 || cz > box.maxZ + 0.1)
        continue;
      // Cut off what comes nearer the glass than the picture can hold.
      const corners = [0, 3, 6].map((k): V3 => {
        const x = p[i + k] - at[0],
          z = p[i + k + 2] - at[2];
        return [x * right[0] + z * right[2], p[i + k + 1] - at[1], x * facing[0] + z * facing[2]];
      });
      const kept: V3[] = [];
      corners.forEach((a, k) => {
        const b = corners[(k + 1) % 3];
        if (a[2] >= NEAR) kept.push(a);
        if (a[2] < NEAR === b[2] < NEAR) return;
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      });
      if (kept.length < 3) continue;
      // Its face turned away from the glass is not seen, and would hide what is.
      const nx = n[i],
        ny = n[i + 1],
        nz = n[i + 2];
      if (nx * (at[0] - cx) + ny * (at[1] - cy) + nz * (at[2] - cz) <= 0 && key !== 'foliage')
        continue;
      const lx = middle[0] - cx,
        ly = middle[1] - cy,
        lz = middle[2] - cz;
      const faced = (nx * lx + ny * ly + nz * lz) / Math.hypot(lx, ly, lz);
      const lamp = key === 'lamp';
      const tone = lamp ? 3 : key === 'obscured' ? 1.2 : 0.34 + 0.46 * Math.max(0, faced);
      for (let v = 1; v + 1 < kept.length; v++) {
        [kept[0], kept[v], kept[v + 1]].forEach(([x, y, away], k) => {
          pz[k] = away;
          px[k] = flatly(x / away);
          py[k] = flatly(y / away);
          ends[k] = place(x / away);
          ends[k + 3] = place(y / away);
        });
        const area = (px[1] - px[0]) * (py[2] - py[0]) - (py[1] - py[0]) * (px[2] - px[0]);
        if (Math.abs(area) < 1e-3) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ends[0], ends[1], ends[2]))),
          x1 = Math.min(size - 1, Math.floor(Math.max(ends[0], ends[1], ends[2]))),
          y0 = Math.max(0, Math.floor(Math.min(ends[3], ends[4], ends[5]))),
          y1 = Math.min(size - 1, Math.floor(Math.max(ends[3], ends[4], ends[5])));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const a =
              ((px[1] - middles[x]) * (py[2] - middles[y]) -
                (py[1] - middles[y]) * (px[2] - middles[x])) /
              area;
            const b =
              ((px[2] - middles[x]) * (py[0] - middles[y]) -
                (py[2] - middles[y]) * (px[0] - middles[x])) /
              area;
            const w = 1 - a - b;
            if (a < 0 || b < 0 || w < 0) continue;
            const away = 1 / (a / pz[0] + b / pz[1] + w / pz[2]);
            const at1 = y * size + x;
            if (away > depth[at1]) continue;
            depth[at1] = away;
            const lit =
              bent && !lamp && key !== 'obscured'
                ? toneAt(x, y, away, nx, ny, nz) * (tiles ? jointsAt(x, y, away, nx, nz) : 1)
                : tone;
            for (let k = 0; k < 3; k++)
              out[at1 * 3 + k] = (key === 'print' ? PAPER[k] : tiles ? GLAZE[k] : c[i + k]) * lit;
          }
      }
    }
  }
}

/** All the mirrors' pictures side by side: sRGB bytes. */
export function drawMirrorViews(
  merged: ReadonlyMap<string, THREE.BufferGeometry>
): Uint8Array<ArrayBuffer> {
  const count = ROOM_MIRRORS.length;
  const bytes = new Uint8Array(new ArrayBuffer(SIZE * count * SIZE * 4)).fill(255);
  ROOM_MIRRORS.forEach((mirror, m) => {
    // Only the one people stand before is drawn at the strip's full size.
    const every = SHARP && mirror.room !== 'toilets' ? 2 : 1;
    const size = SIZE / every;
    const view = new Float32Array(size * size * 3);
    drawView(mirror, merged, view, size);
    const small = new Uint8Array(size * size * 4).fill(255);
    for (let from = 0, to = 0; from < view.length; from += 3, to += 4) {
      _colour.setRGB(view[from], view[from + 1], view[from + 2]).convertLinearToSRGB();
      small[to] = Math.round(255 * Math.min(1, _colour.r));
      small[to + 1] = Math.round(255 * Math.min(1, _colour.g));
      small[to + 2] = Math.round(255 * Math.min(1, _colour.b));
    }
    for (let j = 0; j < SIZE; j++)
      for (let i = 0; i < SIZE; i++) {
        const from = (Math.floor(j / every) * size + Math.floor(i / every)) * 4;
        const to = (j * SIZE * count + m * SIZE + i) * 4;
        for (let k = 0; k < 4; k++) bytes[to + k] = small[from + k];
      }
  });
  return bytes;
}

const f = (value: number) => value.toFixed(4);
const vec3 = (v: readonly number[]) => `vec3(${v.map(f).join(', ')})`;
const count = ROOM_MIRRORS.length;
const array = (name: string, type: string, rows: readonly string[]) =>
  `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.join(', ')});`;

const LOOK = /* glsl */ `
uniform sampler2D uMirrorViews;
uniform float uFacilityDay;
varying vec3 vMirrorAt;
${array(
  'MIRROR_AT',
  'vec3',
  ROOM_MIRRORS.map(({ at }) => vec3(at))
)}
${array(
  'MIRROR_OUT',
  'vec3',
  ROOM_MIRRORS.map(({ facing }) => vec3(facing))
)}
${array(
  'MIRROR_ROOM',
  'vec4',
  ROOM_MIRRORS.map(({ room }) => {
    const r = roomInterior(facilityRoom(room));
    return `vec4(${[r.minX, r.minZ, r.maxX, r.maxZ].map(f).join(', ')})`;
  })
)}
${array(
  'MIRROR_REACH',
  'float',
  ROOM_MIRRORS.map(({ reach }) => f(reach))
)}
vec3 facilityMirror() {
  int which = 0;
  float best = 1e9;
  for (int i = 0; i < ${count}; i++) {
    vec3 d = MIRROR_AT[i] - vMirrorAt;
    float far = dot(d, d);
    if (far < best) { best = far; which = i; }
  }
  vec3 face = MIRROR_OUT[which];
  vec3 ray = reflect(normalize(vMirrorAt - cameraPosition), face);
  ray += vec3(1e-5);
  vec4 r = MIRROR_ROOM[which];
  vec3 wall = vec3(ray.x > 0.0 ? r.z : r.x, ray.y > 0.0 ? ${f(FACILITY_CEILING)} : 0.0, ray.z > 0.0 ? r.w : r.y);
  vec3 t = (wall - vMirrorAt) / ray;
  // The wall behind the glass is no wall to stop at.
  t = mix(t, vec3(1e3), step(t, vec3(0.02)));
  vec3 q = vMirrorAt + ray * min(t.x, min(t.y, t.z)) - MIRROR_AT[which];
  float away = max(dot(q, face), 0.05);
  vec2 at = vec2(dot(q, vec3(face.z, 0.0, -face.x)), q.y) / away / MIRROR_REACH[which];
${
  SHARP
    ? `  if (which == ${ROOM_MIRRORS.findIndex(isBent)}) {
    at *= MIRROR_REACH[which];
    at *= ${f(1 + BENT.half / BENT.far)} / (abs(at) + ${f(BENT.half)});
  }`
    : ''
}
  at = clamp(at * 0.5 + 0.5, ${f(0.5 / SIZE)}, ${f(1 - 0.5 / SIZE)});
  vec3 seen = texture2D(uMirrorViews, vec2((at.x + float(which)) / ${f(count)}, at.y)).rgb;
  // Old silvering: a little dimmer and greener than the room.
  return seen * ${SHARP ? 'vec3(0.9, 0.9, 0.83) * mix(0.4, 0.6, uFacilityDay)' : 'vec3(0.84, 0.91, 0.87) * mix(0.36, 0.5, uFacilityDay)'};
}
`;

/** The glass. Its picture is drawn once, when the rooms are first shown. */
export function createMirrorMaterial(
  merged: ReadonlyMap<string, THREE.BufferGeometry>
): THREE.MeshBasicMaterial {
  const views = new THREE.DataTexture(drawMirrorViews(merged), SIZE * count, SIZE);
  views.name = 'facility-mirror-views';
  views.colorSpace = THREE.SRGBColorSpace;
  views.minFilter = views.magFilter = THREE.LinearFilter;
  views.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ name: 'facility-mirror' });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMirrorViews = { value: views };
    shader.uniforms.uFacilityDay = ROOM_LIGHT.uFacilityDay;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'varying vec3 vMirrorAt;\n#include <common>')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvMirrorAt = (modelMatrix * vec4(position, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LOOK}`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = facilityMirror();');
  };
  material.customProgramCacheKey = () => 'facility-mirror-v1';
  return material;
}
