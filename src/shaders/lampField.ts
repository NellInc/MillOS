/**
 * THE LAMP FIELD (E11): every street, yard and station lamp lights what stands beside it.
 *
 * WHAT IT REPLACES. A lamp painted a glowing disc on the ground. The disc was drawn over whatever
 * stood in it, so the feet of a tub, a bench or a person turned orange to a hard line and the rest
 * stayed black. There are over three hundred such lamps, far too many for the renderer's own
 * lights, which every lit pixel in the frame pays for.
 *
 * HOW IT WORKS. The lamps never move, so they are sorted once into a grid of the valley, three
 * metres to a cell, and each cell lists the lamps that reach it. A pixel reads its own cell and
 * lights itself from those lamps alone, with the material's own response: the side of a bench that
 * faces a lamp is warm, its far side is dark, wet stone shines, and a pixel no lamp reaches pays
 * one read. There is no draw, no light and no new texture.
 *
 * WHERE IT LIVES. The terrain already uses every texture unit a shader may have, so the field is
 * written into the unused right-hand margin of the civic lamps' depth picture (x 768 and up), which
 * every lit material in the world already carries. `civicLampShadows.ts` includes this text.
 *
 * WALLS. Each lamp also keeps how far it sees in 32 directions before a building stops it, worked
 * out from the walking model's own list of buildings, so a lamp in the lane does not light the
 * mill's floor or the garden behind a house.
 *
 * ONE BY ONE. Each lamp has a place in the order of lighting. The clock's level (D-044, hours
 * unchanged) rises through the order, so dusk runs out from the village square across the valley.
 */
import { Vector4 } from 'three';
import { artOn } from '../runtime/artSwitches';
import { VALLEY_LAMP_SHADER } from './civicLampShadows';
import { CIVIC_SHADOW_ATLAS_SIZE, CIVIC_SOURCE_LOOKUP } from '../constants/civicSquareLighting';

export interface FieldLamp {
  /** The lit lens, in metres. */
  x: number;
  y: number;
  z: number;
  /** Candela, straight down and out. */
  candela: number;
  /** Metres at which its light has faded to nothing. */
  range: number;
  /** Closer than about this the light stops growing, so a wall beside the lamp is not burnt out. */
  near: number;
  /** Share of light sent above the lamp: a lantern's glass sends some, a yard head none. */
  up: number;
  /** 0 (deep amber) to 1 (pale), for lamps of different ages. */
  warmth: number;
  /** 0 to 1: when it comes on (`lampPhase`). */
  phase: number;
  /** How far it sees in each of `LAMP_SIGHT_BINS` directions, in metres; null for open ground. */
  sight: Float32Array | null;
  /** Half the width of its glass, in metres: how wide the hot heart in the glass is drawn. */
  glass: number;
}

export const LAMP_GRID = { cells: 256, metres: 3, min: -384 } as const;
/** Lamps a cell may list: up to half of them for the glasses in it, then the strongest. */
export const LAMP_CELL_LIMIT = 10;
/** Lamps the field can hold. Fixed, because the shaders are built before the lamps are counted. */
export const LAMP_CAPACITY = 1024;
export const LAMP_SIGHT_BINS = 32;
/** The margin of the civic picture: 256 wide, below the rows its own lookup uses. */
export const LAMP_FIELD_ORIGIN = [CIVIC_SOURCE_LOOKUP.origin[0], 8] as const;
export const LAMP_FIELD_WIDTH = CIVIC_SHADOW_ATLAS_SIZE[0] - LAMP_FIELD_ORIGIN[0];
const MAX_ROWS = CIVIC_SHADOW_ATLAS_SIZE[1] - LAMP_FIELD_ORIGIN[1];
const RECORD = 4;
const SIGHT_TEXELS = LAMP_SIGHT_BINS / 4;
const SIGHT_AT = LAMP_GRID.cells * LAMP_GRID.cells;
const RECORD_AT = SIGHT_AT + LAMP_CAPACITY * SIGHT_TEXELS;
const RANGE_UNIT = 0.25;
const HEIGHT = { min: -30, span: 131.07 } as const;
const CANDELA_MAX = 2400;
/** Sine of the angle above the lamp where its light begins to fall off, and where `up` is left. */
const LAMP_AIM = [-0.8, 0.4] as const;
/** The two ends of `warmth`, linear. Between them sits the square's own `CIVIC_LIGHT_COLOR`. */
export const LAMP_WARM = [1, 0.5, 0.155] as const;
export const LAMP_PALE = [1, 0.66, 0.29] as const;

/** 0 to 4 round the compass without trigonometry: +x is 0, +z is 1, -x is 2, -z is 3. */
export function sightTurn(dx: number, dz: number): number {
  const sum = Math.abs(dx) + Math.abs(dz);
  if (!(sum > 0)) return 0;
  const p = dx / sum;
  return dz >= 0 ? 1 - p : 3 + p;
}
/** The unit direction at the middle of a sight bin. */
export function sightDirection(bin: number): [number, number] {
  const turn = ((bin + 0.5) / LAMP_SIGHT_BINS) * 4;
  const x = turn < 2 ? 1 - turn : turn - 3;
  const z = turn < 2 ? 1 - Math.abs(x) : Math.abs(x) - 1;
  const length = Math.hypot(x, z);
  return [x / length, z / length];
}

/** The share of its light a lamp of this phase gives at the clock's lamp level. */
export const LAMP_PHASE_SPAN = 0.035;
export function lampLevelAt(level: number, phase: number): number {
  const t = (level - phase * (1 - LAMP_PHASE_SPAN)) / LAMP_PHASE_SPAN;
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export interface LampFieldData {
  /** RGBA bytes, `LAMP_FIELD_WIDTH` to a row, laid from `LAMP_FIELD_ORIGIN`. */
  data: Uint8Array;
  rows: number;
  /** Lamps a full cell had to leave out, summed over the cells. 0 in the shipped valley. */
  crowded: number;
  /** The most lamps any cell lists. */
  most: number;
  /** The most light, in lux, that any cell had to leave out at its middle, and where. */
  lost: { lux: number; x: number; z: number };
}

/** Sort the lamps into the grid and write the bytes the shader reads. */
export function buildLampField(lamps: readonly FieldLamp[]): LampFieldData {
  const { cells, metres, min } = LAMP_GRID;
  const lists: number[][] = Array.from({ length: cells * cells }, () => []);
  lamps.forEach((lamp, index) => {
    const at = (value: number) =>
      Math.min(cells - 1, Math.max(0, Math.floor((value - min) / metres)));
    for (let row = at(lamp.z - lamp.range); row <= at(lamp.z + lamp.range); row += 1)
      for (let column = at(lamp.x - lamp.range); column <= at(lamp.x + lamp.range); column += 1) {
        const [x0, z0] = [min + column * metres, min + row * metres];
        const dx = Math.max(x0 - lamp.x, 0, lamp.x - x0 - metres);
        const dz = Math.max(z0 - lamp.z, 0, lamp.z - z0 - metres);
        if (dx * dx + dz * dz < lamp.range * lamp.range) lists[row * cells + column].push(index);
      }
  });
  let crowded = 0;
  let most = 0;
  const lost = { lux: 0, x: 0, z: 0 };
  lists.forEach((list, cell) => {
    if (list.length > LAMP_CELL_LIMIT) {
      const x = min + ((cell % cells) + 0.5) * metres;
      const z = min + (Math.floor(cell / cells) + 0.5) * metres;
      const away = (i: number) => (lamps[i].x - x) ** 2 + (lamps[i].z - z) ** 2;
      const reach = (i: number) => {
        const l = lamps[i];
        return l.candela / Math.max(l.near * l.near, away(i) + 12);
      };
      // A glass looks its own lamp up here, so the nearest few come first; then the strongest.
      const own = list
        .filter((i) => away(i) < (metres * 1.2) ** 2)
        .sort((a, b) => away(a) - away(b))
        .slice(0, LAMP_CELL_LIMIT / 2);
      const first = (i: number) => (own.includes(i) ? 1e9 : 0) + reach(i);
      list.sort((a, b) => first(b) - first(a));
      crowded += list.length - LAMP_CELL_LIMIT;
      const lux = list.slice(LAMP_CELL_LIMIT).reduce((sum, i) => sum + reach(i), 0);
      if (lux > lost.lux) Object.assign(lost, { lux, x, z });
      list.length = LAMP_CELL_LIMIT;
    }
    most = Math.max(most, list.length);
  });
  const records = lists.reduce((sum, list) => sum + list.length, 0);
  const recordAt = RECORD_AT;
  const rows = Math.ceil((recordAt + records * RECORD) / LAMP_FIELD_WIDTH);
  if (rows > MAX_ROWS || records > 65535 || lamps.length > LAMP_CAPACITY)
    throw new Error(`Lamp field: ${lamps.length} lamps need ${rows} rows of ${MAX_ROWS}`);
  const data = new Uint8Array(rows * LAMP_FIELD_WIDTH * 4);
  const byte = (value: number) => Math.min(255, Math.max(0, Math.round(value)));
  const two = (offset: number, share: number) => {
    const value = Math.min(65535, Math.max(0, Math.round(share * 65535)));
    data[offset] = value >> 8;
    data[offset + 1] = value & 255;
  };
  lamps.forEach((lamp, index) => {
    for (let bin = 0; bin < LAMP_SIGHT_BINS; bin += 1)
      data[(SIGHT_AT + index * SIGHT_TEXELS) * 4 + bin] = lamp.sight
        ? byte(lamp.sight[bin] / RANGE_UNIT)
        : 255;
  });
  const span = cells * metres;
  let next = 0;
  lists.forEach((list, cell) => {
    if (list.length === 0) return;
    data[cell * 4] = next >> 8;
    data[cell * 4 + 1] = next & 255;
    data[cell * 4 + 2] = list.length;
    data[cell * 4 + 3] = 255;
    for (const index of list) {
      const lamp = lamps[index];
      const o = (recordAt + next * RECORD) * 4;
      two(o, (lamp.x - min) / span);
      two(o + 2, (lamp.z - min) / span);
      two(o + 4, (lamp.y - HEIGHT.min) / HEIGHT.span);
      data[o + 6] = byte(lamp.range / RANGE_UNIT);
      data[o + 7] = byte(Math.sqrt(Math.min(1, lamp.candela / CANDELA_MAX)) * 255);
      data[o + 8] = byte(lamp.warmth * 255);
      data[o + 9] = byte(lamp.phase * 255);
      data[o + 10] = byte(lamp.up * 255);
      data[o + 11] = byte(lamp.near * 20);
      data[o + 12] = index >> 8;
      data[o + 13] = index & 255;
      data[o + 14] = lamp.sight ? 255 : 0;
      data[o + 15] = byte(lamp.glass * 100);
      next += 1;
    }
  });
  return { data, rows, crowded, most, lost };
}

/**
 * What the shader reads: x the field's strength (0 until the field is in the picture, and by day),
 * y the clock's lamp level, z unused, w the strength of the glass's own look. ONE object, shared by
 * reference by every lit material.
 */
export const LAMP_FIELD_UNIFORM = { value: new Vector4(0, 0, 0, 0) };

const f = (value: number, digits = 4) => {
  const text = value.toFixed(digits);
  return text.includes('.') ? text : `${text}.0`;
};
const [OX, OY] = LAMP_FIELD_ORIGIN;

/** A lamp's share of its light at the clock's level; needs `uLampField`. Twin: `lampLevelAt`. */
export const LAMP_ON_GLSL = /* glsl */ `float lampOn(float phase) {
  return smoothstep(0.0, 1.0, (uLampField.y - phase * ${f(1 - LAMP_PHASE_SPAN)}) / ${f(LAMP_PHASE_SPAN)});
}
`;

/** Needs `civicDepthAtlas` and `civicToWorld` (civicLampShadows.ts) above it. */
export const LAMP_FIELD_GLSL = /* glsl */ `
uniform vec4 uLampField;
vec4 lampTexel(int at) {
  return texelFetch(civicDepthAtlas, ivec2(${OX} + (at & ${LAMP_FIELD_WIDTH - 1}), ${OY} + (at >> 8)), 0) * 255.0;
}
int lampCell(vec2 world) {
  vec2 cell = floor((world - ${f(LAMP_GRID.min, 1)}) / ${f(LAMP_GRID.metres, 1)});
  if (any(lessThan(cell, vec2(0.0))) || any(greaterThan(cell, vec2(${f(LAMP_GRID.cells - 1, 1)})))) return 0;
  vec4 head = floor(lampTexel(int(cell.x) + int(cell.y) * ${LAMP_GRID.cells}) + 0.5);
  return min(int(head.b), ${LAMP_CELL_LIMIT}) + (int(head.r) * 256 + int(head.g)) * 256;
}
${LAMP_ON_GLSL}
// How much of a lamp gets past the buildings to a point \`away\` metres off, sideways.
float lampSight(int lamp, vec2 away) {
  float metres = length(away);
  vec2 p = away / max(abs(away.x) + abs(away.y), 0.0001);
  float turn = (p.y >= 0.0 ? 1.0 - p.x : 3.0 + p.x) * ${f(LAMP_SIGHT_BINS / 4, 1)} - 0.5;
  int bin = int(floor(turn)) & ${LAMP_SIGHT_BINS - 1};
  int other = (bin + 1) & ${LAMP_SIGHT_BINS - 1};
  int base = ${SIGHT_AT} + lamp * ${SIGHT_TEXELS};
  vec4 a = lampTexel(base + (bin >> 2));
  vec4 b = (other >> 2) == (bin >> 2) ? a : lampTexel(base + (other >> 2));
  vec2 reach = vec2(a[bin & 3], b[other & 3]) * ${f(RANGE_UNIT, 2)};
  vec2 seen = 1.0 - smoothstep(reach + 0.45, reach + 1.1, vec2(metres));
  return mix(seen.x, seen.y, smoothstep(0.0, 1.0, fract(turn)));
}
vec3 lampPlace(vec4 a, vec4 b) {
  return vec3((a.r * 256.0 + a.g) * ${f((LAMP_GRID.cells * LAMP_GRID.metres) / 65535, 8)} + ${f(LAMP_GRID.min, 1)},
    (b.r * 256.0 + b.g) * ${f(HEIGHT.span / 65535, 8)} + ${f(HEIGHT.min, 1)},
    (a.b * 256.0 + a.a) * ${f((LAMP_GRID.cells * LAMP_GRID.metres) / 65535, 8)} + ${f(LAMP_GRID.min, 1)});
}
vec3 lampColour(float warmth) {
  return mix(vec3(${LAMP_WARM.map((n) => f(n)).join(', ')}), vec3(${LAMP_PALE.map((n) => f(n)).join(', ')}), warmth / 255.0);
}
// The light of one lamp at a point: its colour and strength in rgb, and the way to it.
vec3 lampLight(int record, vec3 world, out vec3 toLamp) {
  int at = ${RECORD_AT} + record * ${RECORD};
  vec4 b = lampTexel(at + 1);
  vec3 way = lampPlace(lampTexel(at), b) - world;
  float range = b.b * ${f(RANGE_UNIT, 2)};
  float square = dot(way, way);
  toLamp = way / sqrt(max(square, 0.0001));
  if (square >= range * range || b.a < 0.5) return vec3(0.0);
  vec4 c = lampTexel(at + 2);
  float on = lampOn(c.g / 255.0);
  if (on <= 0.0) return vec3(0.0);
  float edge = square / (range * range);
  float window = (1.0 - edge * edge) * (1.0 - edge * edge);
  float near = c.a * 0.05;
  float strength = b.a / 255.0;
  // Most light goes down on the way; level with the lamp there is about half, and above it only
  // what its glass sends up. A street lamp is hung to light the street, not the house front.
  float aim = mix(1.0, c.b / 255.0, smoothstep(${f(LAMP_AIM[0], 2)}, ${f(LAMP_AIM[1], 2)}, -toLamp.y));
  float light = strength * strength * ${f(CANDELA_MAX, 1)} * window * aim * on / sqrt(square * square + near * near * near * near);
  vec4 d = lampTexel(at + 3);
  if (d.b > 0.5) light *= lampSight(int(d.r + 0.5) * 256 + int(d.g + 0.5), -way.xz);
  return lampColour(c.r) * light;
}
`;

/**
 * THE GLASS OF A LAMP. One flat cream patch lit all together read as a block, not a light. Each
 * glass now follows its own lamp's turn in the order, and has a hot heart where the view passes the
 * burner, amber toward the edge. `emission` is the material's own; at strength 0 it is untouched.
 */
export const LAMP_GLASS_GLSL = /* glsl */ `
vec3 lampGlass(vec3 emission, vec3 glassView) {
  vec3 world = civicToWorld(glassView) + cameraPosition;
  int list = lampCell(world.xz);
  int first = list >> 8;
  float nearest = 4.0;
  int found = -1;
  vec3 burner = world;
  for (int i = 0; i < (list & 255); i++) {
    int at = ${RECORD_AT} + (first + i) * ${RECORD};
    vec3 place = lampPlace(lampTexel(at), lampTexel(at + 1));
    vec3 away = place - world;
    float square = dot(away, away);
    if (square < nearest) { nearest = square; found = at; burner = place; }
  }
  if (found < 0) return emission;
  vec4 c = lampTexel(found + 2);
  float on = lampOn(c.g / 255.0);
  vec3 ray = normalize(world - cameraPosition);
  vec3 way = burner - cameraPosition;
  float miss = length(way - ray * dot(way, ray)) / max(lampTexel(found + 3).a * 0.01, 0.04);
  float heart = exp(-2.6 * miss * miss);
  vec3 lit = lampColour(c.r) * (0.85 + 5.5 * heart * heart) + vec3(1.0, 0.82, 0.55) * 2.6 * heart;
  return mix(emission, emission * 0.03 + lit * on, uLampField.w);
}
`;
export const LAMP_GLASS_LOOK =
  'if (uLampField.w > 0.0 && totalEmissiveRadiance.r > 0.01) totalEmissiveRadiance = lampGlass(totalEmissiveRadiance, -vViewPosition);';

/** After the material's other direct lights. */
export const LAMP_FIELD_LIGHTS = /* glsl */ `
#if defined( RE_Direct )
if (uLampField.x > 0.0) {
  vec3 lampWorld = civicToWorld(geometryPosition) + cameraPosition;
  int lampList = lampCell(lampWorld.xz);
  int lampCount = lampList & 255;
  int lampFirst = lampList >> 8;
  // A lamp close to a wall rakes along it. At full depth the relief made for the sun reads as rock.
  vec3 lampNormal = normalize(mix(nonPerturbedNormal, geometryNormal, 0.55));
  // Leaves' normals are set for the sun, so a lamp above a crown lit all of it lime; most of a lamp's
  // light goes in among the leaves and is lost there. A sign or a flag cut from a picture is no leaf.
  #if defined( USE_ALPHATEST ) && defined( MILLOS_SUN_BACKLIT )
  float lampShare = uLampField.x * 0.34;
  #else
  float lampShare = uLampField.x;
  #endif
  for (int lampIndex = 0; lampIndex < lampCount; lampIndex++) {
    vec3 toLamp;
    vec3 lampLit = lampLight(lampFirst + lampIndex, lampWorld, toLamp);
    if (lampLit.r <= 0.0) continue;
    IncidentLight lampIncident;
    lampIncident.color = lampLit * lampShare;
    lampIncident.direction = normalize((viewMatrix * vec4(toLamp, 0.0)).xyz);
    lampIncident.visible = true;
    RE_Direct( lampIncident, geometryPosition, lampNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
}
#endif
`;

/** Give the lit materials the field. Done as this file loads, before any material is built. */
export function installLampShader(): void {
  VALLEY_LAMP_SHADER.value = {
    key: 'lamp-field-v6',
    declarations: LAMP_FIELD_GLSL,
    lights: LAMP_FIELD_LIGHTS,
    uniforms: { uLampField: LAMP_FIELD_UNIFORM },
    glassDeclarations: LAMP_GLASS_GLSL,
    glass: LAMP_GLASS_LOOK,
  };
}
if (artOn('E11')) installLampShader();

/** TypeScript twin of `lampLight`, read back from the bytes, for tests and tuning. */
export function sampleLampField(
  field: Pick<LampFieldData, 'data'>,
  level: number,
  world: readonly [number, number, number]
): { light: number; toLamp: [number, number, number]; warmth: number }[] {
  const texel = (at: number) => field.data.subarray(at * 4, at * 4 + 4);
  const { cells, metres, min } = LAMP_GRID;
  const column = Math.floor((world[0] - min) / metres);
  const row = Math.floor((world[2] - min) / metres);
  if (column < 0 || row < 0 || column >= cells || row >= cells) return [];
  const head = texel(row * cells + column);
  const out = [];
  for (let i = 0; i < head[2]; i += 1) {
    const at = RECORD_AT + (head[0] * 256 + head[1] + i) * RECORD;
    const [a, b, c, d] = [texel(at), texel(at + 1), texel(at + 2), texel(at + 3)];
    const span = cells * metres;
    const way = [
      ((a[0] * 256 + a[1]) / 65535) * span + min - world[0],
      ((b[0] * 256 + b[1]) / 65535) * HEIGHT.span + HEIGHT.min - world[1],
      ((a[2] * 256 + a[3]) / 65535) * span + min - world[2],
    ];
    const square = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
    const range = b[2] * RANGE_UNIT;
    if (square >= range * range) continue;
    const toLamp = way.map((v) => v / Math.sqrt(Math.max(square, 1e-4))) as [
      number,
      number,
      number,
    ];
    const edge = square / (range * range);
    const near = c[3] * 0.05;
    const t = Math.min(1, Math.max(0, (-toLamp[1] - LAMP_AIM[0]) / (LAMP_AIM[1] - LAMP_AIM[0])));
    const aim = 1 + (c[2] / 255 - 1) * t * t * (3 - 2 * t);
    let light =
      ((b[3] / 255) ** 2 *
        CANDELA_MAX *
        (1 - edge * edge) ** 2 *
        aim *
        lampLevelAt(level, c[1] / 255)) /
      Math.sqrt(square * square + near ** 4);
    if (d[2]) {
      const [dx, dz] = [-way[0], -way[2]];
      const turn = sightTurn(dx, dz) * (LAMP_SIGHT_BINS / 4) - 0.5;
      const bin = ((Math.floor(turn) % LAMP_SIGHT_BINS) + LAMP_SIGHT_BINS) % LAMP_SIGHT_BINS;
      const base = (SIGHT_AT + (d[0] * 256 + d[1]) * SIGHT_TEXELS) * 4;
      const seen = (which: number) => {
        const reach = field.data[base + (which % LAMP_SIGHT_BINS)] * RANGE_UNIT;
        const s = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - reach - 0.45) / 0.65));
        return 1 - s * s * (3 - 2 * s);
      };
      const part = turn - Math.floor(turn);
      const mix = part * part * (3 - 2 * part);
      light *= seen(bin) * (1 - mix) + seen(bin + 1) * mix;
    }
    out.push({ light, toLamp, warmth: c[0] / 255 });
  }
  return out;
}
