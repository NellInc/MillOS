/**
 * LAMPLIGHT IN THE STAFF ROOMS (`finRooms`).
 *
 * The rooms had one even warm emission, the same on a table under a lamp as in
 * the corner behind the door, over the hall's light, which comes through their
 * walls. So no lamp lit anything, and no chair stood on a shadow. Adding real
 * lights is not open to them (D-057: "No light source is added"; a light count
 * goes into every material's program). Their lamps are worked out here instead,
 * where the pixel is drawn, inside the shader the rooms already share:
 *
 * - each room's own lamps, from where its fittings hang: a pendant is a round
 *   pool with an edge and nothing above its lip, a ceiling panel a plain cosine,
 *   a strip its nearest point;
 * - table tops that keep that light off the floor under them;
 * - a small even part, less in corners, under cupboards and where walls meet;
 * - daylight from the windows onto the hall, which goes with the day, while the
 *   lamps look stronger as it goes;
 * - the lamps and the windows in what shines, by its roughness;
 * - the shade each piece of furniture stands on, from one small plan drawn from
 *   the furniture itself.
 *
 * It is cut off by the room a point stands in, so nothing outside these rooms
 * changes, and the quiet room, which shares the shader, keeps its own weights.
 */
import * as THREE from 'three';
import { STAFF_TEA_TABLE, FLOUR_LAB_ON } from '../../constants/flourLab';
import { shownHour } from '../../runtime/openingHour';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  FACILITY_CEILING,
  FACILITY_ROOMS,
  FACILITY_WALLS,
  MANAGER_OFFICE,
  MEETING_ROOM,
  STAFF_ROOM,
  TOILETS,
  roomInterior,
  type FacilityRoomId,
} from './facilityLayout';

export const ROOM_LIGHT_CACHE_KEY = 'facility-room-light-v1';

/** Pendant: a cone. Panel: a flat face looking down. Stand: a cone each way. Strip: a bar. */
type LampKind = 'pendant' | 'panel' | 'stand' | 'strip';
interface RoomLamp {
  readonly room: FacilityRoomId;
  readonly kind: LampKind;
  /** The bulb, or the middle of the face. */
  readonly at: readonly [number, number, number];
  /** Half its length along x and z. */
  readonly half: readonly [number, number];
  readonly power: number;
}
const KIND: Record<LampKind, number> = { pendant: 0, panel: 1, stand: 2, strip: 3 };

const TOP = FACILITY_CEILING - 0.02;
/** A pendant's cone starts a little over its lip, so the lip is what cuts it. */
const PENDANT_Y = FACILITY_CEILING - 0.6 + 0.14;
const counter = STAFF_ROOM.counter;
const vanity = TOILETS.vanity;
const desk = MANAGER_OFFICE.desk;

/** Every lamp in the rooms, where `facilityGeometry.ts` hangs it. */
export const ROOM_LAMPS: readonly RoomLamp[] = [
  ...STAFF_ROOM.tables.map(
    ({ x, z }): RoomLamp => ({
      room: 'staff-room',
      kind: 'pendant',
      at: [x, PENDANT_Y, z],
      half: [0, 0],
      power: 1,
    })
  ),
  ...(FLOUR_LAB_ON
    ? [
        {
          room: 'staff-room',
          kind: 'pendant',
          at: [STAFF_TEA_TABLE.centre[0], PENDANT_Y, STAFF_TEA_TABLE.centre[2]],
          half: [0, 0],
          power: 1,
        } as RoomLamp,
      ]
    : []),
  { room: 'staff-room', kind: 'panel', at: [-12.3, TOP, -30.8], half: [0.45, 0.15], power: 1.05 },
  { room: 'staff-room', kind: 'panel', at: [-15.6, TOP, -35.4], half: [0.45, 0.15], power: 1.05 },
  { room: 'staff-room', kind: 'stand', at: [-11.05, 1.44, -29.25], half: [0, 0], power: 0.34 },
  // Under the wall cupboards, either side of the sink window.
  {
    room: 'staff-room',
    kind: 'strip',
    at: [(counter.minX - 15.9) / 2, 1.43, counter.minZ + 0.26],
    half: [(-15.9 - counter.minX) / 2 - 0.05, 0],
    power: 0.05,
  },
  {
    room: 'staff-room',
    kind: 'strip',
    at: [(counter.maxX - 14.1) / 2, 1.43, counter.minZ + 0.26],
    half: [(counter.maxX + 14.1) / 2 - 0.05, 0],
    power: 0.05,
  },
  { room: 'lockers', kind: 'panel', at: [-22.9, TOP, -34], half: [0.6, 0.125], power: 1.5 },
  { room: 'lockers', kind: 'panel', at: [-19.6, TOP, -34], half: [0.6, 0.125], power: 1.5 },
  { room: 'toilets', kind: 'panel', at: [-23.4, TOP, -29.3], half: [0.08, 0.08], power: 1.2 },
  { room: 'toilets', kind: 'panel', at: [-21.3, TOP, -30.4], half: [0.08, 0.08], power: 0.9 },
  {
    room: 'toilets',
    kind: 'strip',
    at: [(vanity.minX + vanity.maxX) / 2, 2.0, TOILETS.interior.minZ + 0.07],
    half: [(vanity.maxX - vanity.minX) / 2 - 0.18, 0],
    power: 0.12,
  },
  { room: 'accessible-wc', kind: 'panel', at: [-18.9, TOP, -29.9], half: [0.09, 0.09], power: 1.3 },
  {
    room: 'accessible-wc',
    kind: 'strip',
    at: [-17.54, 1.95, -30.275],
    half: [0, 0.21],
    power: 0.08,
  },
  {
    room: 'manager-office',
    kind: 'panel',
    at: [12.3, TOP, -31.3],
    half: [0.29, 0.29],
    power: 1.15,
  },
  {
    room: 'manager-office',
    kind: 'panel',
    at: [14.7, TOP, -32.6],
    half: [0.29, 0.29],
    power: 1.15,
  },
  {
    room: 'manager-office',
    kind: 'pendant',
    at: [desk.x - 0.7, desk.top + 0.37, desk.z + 0.04],
    half: [0, 0],
    power: 0.07,
  },
  { room: 'meeting-room', kind: 'panel', at: [19, TOP, -32.6], half: [0.29, 0.29], power: 1.25 },
  { room: 'meeting-room', kind: 'panel', at: [19, TOP, -30.4], half: [0.29, 0.29], power: 1.25 },
  { room: 'first-aid', kind: 'panel', at: [23.2, TOP, -31.6], half: [0.29, 0.29], power: 1.9 },
];

/** Tops that stand between a lamp and the floor: middle, half sizes and rounding. */
const tableTop = (
  room: FacilityRoomId,
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  top: number,
  round = 0.02
) => ({ room, x, z, halfX, halfZ, top, round });
const [tableX, tableZ] = STAFF_ROOM.tableHalf;
export const ROOM_TABLES = [
  ...STAFF_ROOM.tables.map(({ x, z }) => tableTop('staff-room', x, z, tableX, tableZ, 0.74)),
  ...(FLOUR_LAB_ON
    ? [
        tableTop(
          'staff-room',
          STAFF_TEA_TABLE.centre[0],
          STAFF_TEA_TABLE.centre[2],
          STAFF_TEA_TABLE.radius,
          STAFF_TEA_TABLE.radius,
          STAFF_TEA_TABLE.height,
          STAFF_TEA_TABLE.radius
        ),
      ]
    : []),
  tableTop('staff-room', STAFF_ROOM.coffeeTable.x, STAFF_ROOM.coffeeTable.z, 0.45, 0.27, 0.42),
  tableTop('manager-office', desk.x, desk.z, desk.halfX, desk.halfZ, desk.top),
  tableTop(
    'meeting-room',
    MEETING_ROOM.table.x,
    MEETING_ROOM.table.z,
    MEETING_ROOM.table.halfX,
    MEETING_ROOM.table.halfZ,
    MEETING_ROOM.table.top
  ),
];

/** The windows onto the hall, each with the room it lights and the way into it. */
export const ROOM_WINDOWS = FACILITY_WALLS.flatMap((wall) =>
  wall.openings
    .filter(({ kind }) => kind !== 'door')
    .flatMap(({ from, to, sill, head }) => {
      const along = (from + to) / 2;
      return ([-1, 1] as const).flatMap((into) => {
        const [x, z] =
          wall.runs === 'x' ? [along, wall.at + into * 0.2] : [wall.at + into * 0.2, along];
        const room = FACILITY_ROOMS.find(
          (r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ
        );
        return room
          ? [
              {
                room: room.id,
                alongX: wall.runs === 'x',
                at: [
                  wall.runs === 'x' ? along : wall.at + into * 0.08,
                  (sill + head) / 2,
                  wall.runs === 'x' ? wall.at + into * 0.08 : along,
                ] as const,
                halfAlong: (to - from) / 2,
                halfUp: (head - sill) / 2,
                into,
              },
            ]
          : [];
      });
    })
);

// ---------------------------------------------------------------------------
// The shade under the furniture
// ---------------------------------------------------------------------------

/** Texels a metre, and the two blocks' plans, one over the other in one picture. */
const PLAN_SCALE = 50;
const PLAN = [
  { x: -25, z: -36.6, width: 720, height: 400 },
  { x: 10.6, z: -34.6, width: 720, height: 300 },
] as const;
const PLAN_WIDTH = 720,
  PLAN_HEIGHT = 700;
/** What stands up to these heights shades the floor: how far it spreads, how much, how fully. */
const BANDS = [
  { to: 0.12, spread: 1, dark: 0.78, fills: 3 },
  { to: 0.5, spread: 4, dark: 0.7, fills: 1.4 },
  { to: 1.0, spread: 9, dark: 0.45, fills: 1.3 },
] as const;

/** Things that have no body to stand on the floor with. */
const WEIGHTLESS = new Set(['glass', 'obscured', 'print', 'screen', 'lamp', 'rug']);

function blur(mask: Float32Array, spread: number) {
  const pass = (
    from: Float32Array,
    to: Float32Array,
    step: number,
    lines: number,
    count: number,
    jump: number
  ) => {
    const share = 1 / (2 * spread + 1);
    for (let line = 0; line < lines; line++) {
      const start = line * jump;
      let sum = 0;
      for (let i = 0; i < Math.min(count, spread + 1); i++) sum += from[start + i * step];
      for (let i = 0; i < count; i++) {
        to[start + i * step] = sum * share;
        if (i + spread + 1 < count) sum += from[start + (i + spread + 1) * step];
        if (i - spread >= 0) sum -= from[start + (i - spread) * step];
      }
    }
  };
  const other = new Float32Array(mask.length);
  for (let i = 0; i < 2; i++) {
    pass(mask, other, 1, PLAN_HEIGHT, PLAN_WIDTH, PLAN_WIDTH);
    pass(other, mask, PLAN_WIDTH, PLAN_WIDTH, PLAN_HEIGHT, 1);
  }
}

/** The furniture's plan, blurred by its height over the floor: 255 is full shade. */
export function drawFloorShade(
  merged: ReadonlyMap<string, THREE.BufferGeometry>
): Uint8Array<ArrayBuffer> {
  const masks = BANDS.map(() => new Float32Array(PLAN_WIDTH * PLAN_HEIGHT));
  for (const [id, geometry] of merged) {
    const [layer, key] = id.split(':');
    if (layer === 'shell' || WEIGHTLESS.has(key)) continue;
    const at = geometry.getAttribute('position').array;
    for (let i = 0; i < at.length; i += 9) {
      const low = Math.min(at[i + 1], at[i + 4], at[i + 7]);
      const high = Math.max(at[i + 1], at[i + 4], at[i + 7]);
      // Rugs, mats and lines on the floor lie in it; what hangs over 1 m is a lamp's business.
      if (high < 0.04 || low >= 1) continue;
      const block = at[i] < 0 ? 0 : 1;
      const plan = PLAN[block];
      // What hangs out in the hall is not in the plan.
      if (at[i + 2] < plan.z) continue;
      const row0 = block ? PLAN[0].height : 0;
      const px = [0, 3, 6].map((k) => (at[i + k] - plan.x) * PLAN_SCALE);
      const pz = [2, 5, 8].map((k) => (at[i + k] - plan.z) * PLAN_SCALE);
      const x0 = Math.max(0, Math.floor(Math.min(...px))),
        x1 = Math.min(plan.width - 1, Math.floor(Math.max(...px))),
        z0 = Math.max(0, Math.floor(Math.min(...pz))),
        z1 = Math.min(plan.height - 1, Math.floor(Math.max(...pz)));
      const band = BANDS.findIndex(({ to }) => low < to);
      const side = (a: number, b: number, x: number, z: number) =>
        (px[b] - px[a]) * (z - pz[a]) - (pz[b] - pz[a]) * (x - px[a]);
      // A leg is one texel wide, so a triangle that small marks the whole of its box.
      const small = x1 - x0 < 3 && z1 - z0 < 3;
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          if (!small) {
            const s = [0, 1, 2].map((k) => side(k, (k + 1) % 3, x + 0.5, z + 0.5));
            if (Math.min(...s) < 0 && Math.max(...s) > 0) continue;
          }
          masks[band][(row0 + z) * PLAN_WIDTH + x] = 1;
        }
    }
  }
  masks.forEach((mask, i) => blur(mask, BANDS[i].spread));
  const out = new Uint8Array(new ArrayBuffer(PLAN_WIDTH * PLAN_HEIGHT));
  for (let i = 0; i < out.length; i++) {
    let left = 1;
    for (let b = 0; b < BANDS.length; b++)
      left *= 1 - BANDS[b].dark * Math.min(1, masks[b][i] * BANDS[b].fills);
    out[i] = Math.round(255 * (1 - left));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The shader
// ---------------------------------------------------------------------------

/** What the shader is given: shared by every room material. */
export const ROOM_LIGHT = {
  /** The plan of the shade under the furniture; clear until the rooms are built. */
  uFacilityShade: { value: null as THREE.DataTexture | null },
  /** Daylight in the hall, 0 to 1, by the clock on the wall. */
  uFacilityDay: { value: 1 },
};

/** The rooms' furniture has been built: draw the shade it stands on. */
export function setFloorShade(merged: ReadonlyMap<string, THREE.BufferGeometry>): void {
  if (ROOM_LIGHT.uFacilityShade.value) return;
  const plan = new THREE.DataTexture(
    drawFloorShade(merged),
    PLAN_WIDTH,
    PLAN_HEIGHT,
    THREE.RedFormat
  );
  plan.name = 'facility-floor-shade';
  plan.minFilter = plan.magFilter = THREE.LinearFilter;
  plan.needsUpdate = true;
  ROOM_LIGHT.uFacilityShade.value = plan;
}

const _air = createAtmosphereState();
/** Reads the day off the game's clock; from a frame loop, every few frames. */
export function readRoomDay(): void {
  const { gameDay, gameTime, weather } = useGameSimulationStore.getState();
  const air = sampleAtmosphere(gameDay, shownHour(gameTime), weather, _air);
  ROOM_LIGHT.uFacilityDay.value = air.daylight * (0.4 + 0.6 * air.lightMultiplier);
}

const f = (value: number) => {
  const text = String(+value.toFixed(4));
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const vec4 = (...v: number[]) => `vec4(${v.map(f).join(', ')})`;
const list = (name: string, rows: readonly string[]) =>
  `const vec4 ${name}[${rows.length}] = vec4[${rows.length}](\n  ${rows.join(',\n  ')}\n);`;
const roomIndex = (id: FacilityRoomId) => FACILITY_ROOMS.findIndex((room) => room.id === id);

const DECLARE = /* glsl */ `
uniform sampler2D uFacilityShade;
uniform float uFacilityDay;
uniform vec2 uFacilityTile;
${list(
  'ROOM_AT',
  FACILITY_ROOMS.map((room) => {
    const i = roomInterior(room);
    return vec4(i.minX, i.minZ, i.maxX, i.maxZ);
  })
)}
${list(
  'LAMP_AT',
  ROOM_LAMPS.map(({ at, kind }) => vec4(...at, KIND[kind]))
)}
${list(
  'LAMP_IS',
  ROOM_LAMPS.map(({ half, power, room }) => vec4(...half, power, roomIndex(room)))
)}
${list(
  'TABLE_AT',
  ROOM_TABLES.map((t) => vec4(t.x, t.z, t.top, roomIndex(t.room)))
)}
${list(
  'TABLE_IS',
  ROOM_TABLES.map((t) => vec4(t.halfX - t.round, t.halfZ - t.round, t.round, 0))
)}
${list(
  'PANE_AT',
  ROOM_WINDOWS.map((w) => vec4(...w.at, roomIndex(w.room)))
)}
${list(
  'PANE_IS',
  ROOM_WINDOWS.map((w) => vec4(w.halfAlong, w.halfUp, w.alongX ? 0 : 1, w.into))
)}
const vec3 LAMP_TINT = vec3(1.0, 0.83, 0.59);
const float ROOM_TOP = ${f(FACILITY_CEILING)};

int facilityRoomOf(vec3 P) {
  for (int i = 0; i < ${FACILITY_ROOMS.length}; i++) {
    vec4 r = ROOM_AT[i];
    if (P.x > r.x - 0.12 && P.x < r.z + 0.12 && P.z > r.y - 0.12 && P.z < r.w + 0.12) return i;
  }
  return -1;
}

// How much of a light at L reaches P past the table tops: soft by how far below the top P is.
float facilityUnderTable(vec3 P, vec3 L, int room, float wide) {
  float lit = 1.0;
  for (int i = 0; i < ${ROOM_TABLES.length}; i++) {
    vec4 at = TABLE_AT[i];
    if (int(at.w) != room || P.y > at.z - 0.03 || L.y < at.z) continue;
    float t = (at.z - P.y) / (L.y - P.y);
    vec4 is = TABLE_IS[i];
    vec2 q = abs(mix(P.xz, L.xz, t) - at.xy) - is.xy;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - is.z;
    float soft = 0.012 + wide * (at.z - P.y);
    lit *= smoothstep(-soft, soft, edge);
  }
  return lit;
}

struct FacilityLight { vec3 diffuse; vec3 shine; float even; };

FacilityLight facilityLight(int room, vec3 P, vec3 N, vec3 shineN, vec3 V, float rough, vec3 F0) {
  FacilityLight o;
  o.diffuse = vec3(0.0);
  o.shine = vec3(0.0);
  vec3 R = reflect(-V, shineN);
  float a = max(rough * rough, 0.02);
  float ndv = max(dot(shineN, V), 0.08);
  float fres = pow(1.0 - ndv, 5.0);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * fres;
  // Evening: the same lamps, to eyes that have lost the daylight.
  float lampPower = mix(1.32, 1.0, uFacilityDay);
  for (int i = 0; i < ${ROOM_LAMPS.length}; i++) {
    vec4 is = LAMP_IS[i];
    if (int(is.w) != room) continue;
    vec4 at = LAMP_AT[i];
    vec3 L = at.xyz;
    L.xz += clamp(P.xz - L.xz, -is.xy, is.xy);
    vec3 l = L - P;
    float d2 = dot(l, l) + 0.004;
    l *= inversesqrt(d2);
    float leaves;
    float pool = 0.0;
    if (at.w < 0.5) {
      float slope = l.y > 0.001 ? length(l.xz) / l.y : 99.0;
      pool = 1.0 - smoothstep(0.188, 0.226, slope);
      leaves = 0.3 * (1.0 - smoothstep(0.8, 1.35, slope)) + 2.4 * pool;
    } else if (at.w < 1.5) {
      leaves = max(l.y, 0.0);
    } else if (at.w < 2.5) {
      float slope = length(l.xz) / max(abs(l.y), 0.001);
      leaves = 0.16 + 0.84 * (1.0 - smoothstep(0.7, 1.35, slope));
    } else leaves = 0.35 + 0.65 * max(l.y, 0.0);
    if (leaves <= 0.0) continue;
    float reach = is.z * lampPower * leaves / d2;
    if (P.y < 0.72) reach *= facilityUnderTable(P, L, room, at.w < 0.5 ? 0.05 : 0.16);
    // A little light bends round a face's edge: the lamp is a face, not a point.
    float ndl = dot(N, l);
    o.diffuse += LAMP_TINT * reach * (at.w < 0.5 ? max(ndl, 0.0) : max((ndl + 0.12) / 1.12, 0.0));
    // The lamp itself in what shines: the point of it nearest to the reflected ray.
    if (rough < 0.62) {
      vec3 S = at.xyz;
      if (R.y > 0.01 && at.y > P.y) {
        vec2 hit = P.xz + R.xz * ((at.y - P.y) / R.y);
        S.xz += clamp(hit - S.xz, -is.xy, is.xy);
      }
      vec3 s = S - P;
      float away = length(s);
      s /= away;
      float ndh = max(dot(shineN, normalize(s + V)), 0.0);
      float wide = min(1.0, a + 0.035 / away);
      float w2 = wide * wide;
      float k = ndh * ndh * (w2 - 1.0) + 1.0;
      float glint = 0.25 / max(ndv, 0.25) * a * a / (k * k);
      o.shine += LAMP_TINT * F * min(1.4 / max(F.g, 0.3), is.z * lampPower * step(0.0, dot(N, s)) * glint / (0.15 + away * away));
    }
  }
  // The windows: soft daylight into the room, and their own shape in what shines.
  float day = uFacilityDay;
  float smoothness = (1.0 - rough) * (1.0 - rough);
  for (int i = 0; i < ${ROOM_WINDOWS.length}; i++) {
    vec4 at = PANE_AT[i];
    if (int(at.w) != room) continue;
    vec4 is = PANE_IS[i];
    bool alongX = is.z < 0.5;
    vec3 into = alongX ? vec3(0.0, 0.0, is.w) : vec3(is.w, 0.0, 0.0);
    vec3 half3 = alongX ? vec3(is.x, is.y, 0.0) : vec3(0.0, is.y, is.x);
    vec3 l = at.xyz + clamp(P - at.xyz, -half3, half3) - P;
    float d2 = dot(l, l) + 0.35;
    l *= inversesqrt(d2);
    float falls = max(dot(-l, into), 0.0) * max((dot(N, l) + 0.2) / 1.2, 0.0) / d2;
    if (P.y < 0.72) falls *= facilityUnderTable(P, at.xyz, room, 0.3);
    o.diffuse += vec3(0.86, 0.93, 1.0) * (0.3 * day * is.x * falls);
    float toward = -dot(R, into);
    if (smoothness > 0.02 && toward > 0.02) {
      float t = dot(P - at.xyz, into) / toward;
      vec3 hit = P + R * t - at.xyz;
      vec2 q = abs(vec2(alongX ? hit.x : hit.z, hit.y)) - is.xy;
      float soft = 0.02 + rough * t * 0.55;
      float seen = (1.0 - smoothstep(-soft, soft, q.x)) * (1.0 - smoothstep(-soft, soft, q.y));
      // Its bars.
      float along = (alongX ? hit.x : hit.z) / is.x;
      float bars = max(1.0, floor(is.x * 2.0 / 1.2 + 0.5));
      float bar = abs(fract((along * 0.5 + 0.5) * bars + 0.5) - 0.5) * is.x * 2.0 / bars;
      seen *= 1.0 - (1.0 - smoothstep(0.02, 0.03 + soft, bar)) * 0.7;
      o.shine += vec3(0.88, 0.94, 1.0) * F * seen * smoothness * (0.05 + 0.95 * day) * (t > 0.0 ? 1.5 : 0.0);
    }
  }
  // The even part, and how little of it finds its way into a corner.
  vec4 r = ROOM_AT[room];
  vec4 gap = max(vec4(P.x - r.x, r.z - P.x, P.z - r.y, r.w - P.z), 0.0);
  vec4 other = 1.0 - clamp(vec4(N.x, -N.x, N.z, -N.z), 0.0, 1.0);
  vec4 near4 = 1.0 - other * (0.34 * exp(-gap / 0.55) + 0.16 * exp(-gap / 0.12));
  float corner = near4.x * near4.y * near4.z * near4.w;
  corner *= 1.0 - (1.0 - max(N.y, 0.0)) * (0.3 * exp(-max(P.y, 0.0) / 0.28));
  corner *= 1.0 - (1.0 - max(-N.y, 0.0)) * (0.32 * exp(-max(ROOM_TOP - P.y, 0.0) / 0.4));
  if (N.y < -0.4 && P.y < 2.5) corner *= 0.45;
  if (P.y < 0.72) corner *= 0.5 + 0.5 * facilityUnderTable(P, vec3(P.x, 9.0, P.z), room, 0.35);
  o.even = corner;
  return o;
}
`;

const APPLY = /* glsl */ `
{
  vec3 roomAt = (-vViewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
  vec3 roomN = normalize(normal * mat3(viewMatrix));
  int room = vFacilityGlow > 0.0 ? facilityRoomOf(roomAt + roomN * 0.05) : -1;
  if (room < 0 || vFacilityGlow > 2.5) {
    totalEmissiveRadiance += uFacilityRoomGlow * diffuseColor.rgb * vFacilityGlow;
  } else {
    vec3 roomV = normalize(cameraPosition - roomAt);
    vec3 shineN = roomN;
    if (uFacilityTile.x > 0.0) {
      // No two tiles sit quite true, and each is a little full in the middle.
      vec2 across = abs(roomN.y) > 0.5 ? roomAt.xz : vec2(abs(roomN.x) > 0.5 ? roomAt.z : roomAt.x, roomAt.y);
      vec2 cell = across / uFacilityTile;
      if (uFacilityTile.x > uFacilityTile.y * 1.5) cell.x += 0.5 * mod(floor(cell.y), 2.0);
      vec2 id = floor(cell);
      vec2 tilt = fract(sin(vec2(dot(id, vec2(12.99, 78.23)), dot(id, vec2(39.35, 11.14)))) * 43758.5) - 0.5;
      tilt = tilt * 0.022 + (fract(cell) - 0.5) * 0.03;
      shineN += abs(roomN.y) > 0.5 ? vec3(tilt.x, 0.0, tilt.y)
        : abs(roomN.x) > 0.5 ? vec3(0.0, tilt.y, tilt.x) : vec3(tilt.x, tilt.y, 0.0);
      shineN = normalize(shineN);
    }
    float metal = metalnessFactor;
    vec3 F0 = mix(vec3(0.045), diffuseColor.rgb, metal);
    FacilityLight fall = facilityLight(room, roomAt, roomN, shineN, roomV, roughnessFactor, F0);
    // What the furniture keeps off the floor it stands on.
    float shade = 1.0;
    if (roomN.y > 0.7 && roomAt.y < 0.05) {
      bool east = roomAt.x > 0.0;
      vec2 plan = vec2(roomAt.x - (east ? ${f(PLAN[1].x)} : ${f(PLAN[0].x)}), roomAt.z - (east ? ${f(PLAN[1].z)} : ${f(PLAN[0].z)})) * ${f(PLAN_SCALE)};
      plan.y += east ? ${f(PLAN[0].height)} : 0.0;
      shade = 1.0 - texture2D(uFacilityShade, plan / vec2(${f(PLAN_WIDTH)}, ${f(PLAN_HEIGHT)})).r;
    }
    // The ceiling only ever sees light that has been to the floor and back.
    float ceiling = roomN.y < -0.6 && roomAt.y > ${f(FACILITY_CEILING - 0.12)} ? 1.0 : 0.0;
    vec3 lampLight = fall.diffuse * 2.6
      + vec3(1.0, 0.86, 0.68) * fall.even * mix(0.07, 0.15, ceiling);
    // The hall's rows of lamps have no walls in them: most of what they send here is not true.
    float hall = mix(0.26, 0.05, ceiling);
    reflectedLight.directDiffuse *= hall * shade;
    reflectedLight.indirectDiffuse *= hall * fall.even * shade;
    reflectedLight.directSpecular *= hall;
    reflectedLight.indirectSpecular *= mix(0.55, 0.85, metal) * mix(1.0, shade, 0.6);
    reflectedLight.indirectDiffuse += lampLight * shade * diffuseColor.rgb * (1.0 - 0.6 * metal);
    reflectedLight.directSpecular += fall.shine * mix(1.0, shade, 0.7);
  }
}
`;

/** Puts the rooms' lamps into a material's shader, in place of the even glow. */
export function injectRoomLight(
  shader: THREE.WebGLProgramParametersWithUniforms,
  glow: { value: THREE.Color },
  tile: THREE.Vector2
): void {
  shader.uniforms.uFacilityRoomGlow = glow;
  shader.uniforms.uFacilityTile = { value: tile };
  Object.assign(shader.uniforms, ROOM_LIGHT);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      'attribute float glow;\nvarying float vFacilityGlow;\n#include <common>'
    )
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacilityGlow = glow;');
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `uniform vec3 uFacilityRoomGlow;\nvarying float vFacilityGlow;\n#include <common>\n${DECLARE}`
    )
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${APPLY}`);
}
